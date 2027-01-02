import { verifyColorAtlas } from "./photobook-atlas";
import { readdir, readFile, lstat, unlink } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { validColor } from "../lib/photo-color";
import { validLocation } from "../lib/photo-location";
import { mediaReferences, photobookEntries } from "../lib/media-references";
const generated =
  /^\/media\/(images|videos|audio)\/[a-f0-9-]+\.[a-f0-9]{16}\.(poster\.)?(webp|gif|mp4|mp3)$/;

export async function verifyMedia(root: string, cleanup = false) {
  const posts = [];
  const assets = new Set<string>();
  const posters = new Set<string>();
  function walk(v: unknown) {
    if (!v || typeof v !== "object") return;
    const item = v as Record<string, unknown>;
    if (typeof item.poster === "string") posters.add(item.poster);
    Object.values(item).forEach(walk);
  }
  const dir = path.join(root, "data/posts");
  for (const name of (await readdir(dir)).filter((n) => n.endsWith(".json"))) {
    const post = JSON.parse(await readFile(path.join(dir, name), "utf8"));
    for (const { key } of mediaReferences(post.content, post.thumbnail))
      assets.add(key);
    walk(post.content);
    posts.push({ ...post, tagName: post.tag?.name });
  }
  const manifest = JSON.parse(
    await readFile(path.join(root, "data/manifest.json"), "utf8"),
  );
  assert.equal(posts.length, manifest.posts, "Incomplete post export");
  const book = JSON.parse(
    await readFile(path.join(root, "data/photobook_images.json"), "utf8"),
  );
  const expected = photobookEntries(posts, new Set<string>(manifest.photobookExclusions ?? []));
  assert.equal(book.length, expected.length);
  for (const entry of expected) {
    const actual = book.find((p: { postId: string }) => p.postId === entry.postId);
    assert.ok(actual);
    const images = actual.images.map(({country, city, color, ...image}: Record<string, unknown>) => {
      assert.ok(validLocation({country, city}), "Invalid photobook location");
      assert.ok(validColor(color), "Invalid photobook color");
      assert.deepEqual(Object.keys(color).sort(), ["hueDegrees", "lightness", "saturation"]);
      return image;
    });
    assert.deepEqual({...actual, images}, entry);
  }
  // Scan only the directories owned by the media exporter. Never follow links.
  const disk: string[] = [];
  for (const dir of [
    "",
    "media",
    "media/images",
    "media/videos",
    "media/audio",
  ]) {
    const folder = path.join(root, dir);
    const info = await lstat(folder).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
    if (!info) continue;
    assert.ok(info.isDirectory(), "Expected a real directory: " + folder);
    if (!dir.startsWith("media/")) continue;
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const url = "/" + dir + "/" + entry.name;
      if (entry.isFile() && generated.test(url)) disk.push(url);
    }
  }
  let bytes = 0;
  const referenced = new Set([...assets, ...posters]);
  for (const url of referenced) {
    assert.match(url, generated);
    const s = await lstat(path.join(root, url));
    assert.ok(s.isFile() && s.size > 0, "Invalid public media: " + url);
    bytes += s.size;
  }
  await verifyColorAtlas(root, expected.flatMap(p=>p.images.map(i=>i.imageSrc)), cleanup);
  const unreferenced = disk.filter((url) => !referenced.has(url));
  if (cleanup) {
    for (const url of unreferenced) await unlink(path.join(root, url));
    console.log("Removed unused public media:", unreferenced.length);
  }
  console.log({
    posts: posts.length,
    assets: assets.size,
    posters: posters.size,
    bytes,
    photobook: book.reduce(
      (n: number, p: { images: unknown[] }) => n + p.images.length,
      0,
    ),
    unreferenced: cleanup ? 0 : unreferenced.length,
  });
  if (!cleanup && unreferenced.length)
    throw Error(
      "Unexpected public files. Review generated media before deployment.",
    );
}
if (process.argv[1]?.endsWith("media-verify.ts"))
  verifyMedia(path.resolve("../front/public")).catch((e) => {
    console.error(e.message.slice(0, 400));
    process.exitCode = 1;
  });
