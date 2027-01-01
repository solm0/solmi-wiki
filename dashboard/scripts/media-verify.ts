import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { mediaReferences, photobookEntries } from "../lib/media-references";
const root = path.resolve("../front/public");
async function verify() {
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
  const book = JSON.parse(
    await readFile(path.join(root, "data/photobook_images.json"), "utf8"),
  );
  const expected = photobookEntries(posts);
  assert.equal(book.length, expected.length);
  for (const entry of expected)
    assert.deepEqual(
      book.find((p: { postId: string }) => p.postId === entry.postId),
      entry,
    );
  let bytes = 0;
  for (const url of [...assets, ...posters]) {
    assert.match(
      url,
      /^\/media\/(images|videos|audio)\/[a-f0-9-]+\.[a-f0-9]{16}\.(poster\.)?(webp|gif|mp4|mp3)$/,
    );
    const s = await stat(path.join(root, url));
    assert.ok(s.size);
    bytes += s.size;
  }
  const disk = (
    await readdir(path.join(root, "media"), {
      recursive: true,
      withFileTypes: true,
    })
  ).filter((f) => f.isFile() && !f.name.startsWith("."));
  const unreferenced = disk
    .map((f) => "/" + path.relative(root, path.join(f.parentPath, f.name)))
    .filter((f) => !assets.has(f) && !posters.has(f));
  console.log({
    posts: posts.length,
    assets: assets.size,
    posters: posters.size,
    bytes,
    photobook: book.reduce(
      (n: number, p: { images: unknown[] }) => n + p.images.length,
      0,
    ),
    unreferenced: unreferenced.length,
  });
  if (unreferenced.length)
    throw Error(
      "Unexpected public files. Review generated media before deployment.",
    );
}
verify().catch((e) => {
  console.error(e.message.slice(0, 400));
  process.exitCode = 1;
});
