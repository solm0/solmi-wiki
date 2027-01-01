import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaPlan } from "../lib/media-plan";
import { photobookEntries } from "../lib/media-references";
import { optimize } from "./media-export";
import { exportFront } from "./export-front";
import { verifyMedia } from "./media-verify";
import {
  access,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const post = { id: "abc", title: "Berlin / 04", tagName: "방랑", work: false };
test("Photobook preserves order and excludes videos and unrelated tags", () => {
  const row = {
    ...post,
    thumbnail: "a",
    content: [
      {
        attrs: {
          items: [
            { imageSrc: "b" },
            { imageSrc: "a" },
            { imageSrc: "movie", type: "video" },
          ],
        },
      },
    ],
  };
  assert.deepEqual(
    photobookEntries([row, { ...row, tagName: "Other" }]).map((p) =>
      p.images.map((i) => i.imageSrc),
    ),
    [["b", "a"]],
  );
});
test("Initial paths use an underscore, skip ambiguous files and keep shared files once", () => {
  const refs = ["a", "b", "a"].map((key) => ({
    key,
    source: "edited",
    postId: post.id,
  }));
  assert.deepEqual(
    mediaPlan([post], refs, [
      { key: "a", paths: ["a.JPG"] },
      { key: "b", paths: ["b.png", "b.jpg"] },
    ]).map((i) => i.relativePath),
    ["travel/abc_Berlin - 04/001.jpg"],
  );
});
test("A rename preserves the public URL, content edits invalidate it", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "media-test-"));
  try {
    const make = (name: string, color: string) =>
      sharp({
        create: { width: 40, height: 40, channels: 3, background: color },
      })
        .png()
        .toFile(path.join(dir, name));
    const render = (relativePath: string) =>
      optimize(
        { id: "abc", kind: "image", status: "available", relativePath },
        dir,
        path.join(dir, "public"),
        path.join(dir, "cache"),
      );
    await make("a.png", "red");
    const before = await render("a.png");
    await rename(path.join(dir, "a.png"), path.join(dir, "b.png"));
    assert.deepEqual(await render("b.png"), before);
    await make("b.png", "green");
    assert.notDeepEqual(await render("b.png"), before);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Only a successful full export cleans generated public files", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "media-cleanup-"));
  const root = path.join(dir, "public");
  const file = (url: string) => path.join(root, url);
  const image = "/media/images/abc.0123456789abcdef.webp";
  const thumb = "/media/images/abc.1123456789abcdef.gif";
  const movie = "/media/videos/abc.2123456789abcdef.mp4";
  const poster = "/media/videos/abc.3123456789abcdef.poster.webp";
  const audio = "/media/audio/abc.4123456789abcdef.mp3";
  const old = [image, thumb, movie, poster, audio].map((url) =>
    url.replace("abcdef.", "abcdee."),
  );
  const keep = [
    image,
    thumb,
    movie,
    poster,
    audio,
    "/media/images/manual.webp",
  ];
  const source = path.join(dir, "original.png");
  const linked = "/media/images/abc.6123456789abcdef.webp";
  const noop = async () => {};
  const fail = async () => {
    throw Error("Failed step");
  };
  try {
    for (const folder of [
      "data/posts",
      "media/images",
      "media/audio",
      "media/videos",
    ])
      await mkdir(file(folder), { recursive: true });
    await writeFile(source, "original");
    await symlink(source, file(linked));
    for (const url of [...old, ...keep]) await writeFile(file(url), "file");
    await writeFile(file("data/manifest.json"), JSON.stringify({ posts: 1 }));
    await writeFile(file("data/photobook_images.json"), "[]");
    await writeFile(
      file("data/posts/post.json"),
      JSON.stringify({
        id: "post",
        thumbnail: thumb,
        content: [
          { imageSrc: image },
          { imageSrc: movie, type: "video", poster },
          { imageSrc: audio, type: "audio" },
        ],
      }),
    );
    await assert.rejects(
      exportFront("export", root, fail, noop),
      /Failed step/,
    );
    await assert.rejects(
      exportFront("export", root, noop, fail),
      /Failed step/,
    );
    await exportFront("watch", root, noop, noop);
    await assert.rejects(verifyMedia(root), /Unexpected public files/);
    await rename(file(poster), file("saved"));
    await assert.rejects(exportFront("export", root, noop, noop), /ENOENT/);
    await rename(file("saved"), file(poster));
    await rename(file("media/images"), file("images"));
    await symlink(file("images"), file("media/images"));
    await assert.rejects(
      exportFront("export", root, noop, noop),
      /real directory/,
    );
    await unlink(file("media/images"));
    await rename(file("images"), file("media/images"));
    for (const url of old) await access(file(url));
    await exportFront("export", root, noop, noop);
    for (const url of old) await assert.rejects(access(file(url)), /ENOENT/);
    for (const url of [...keep, linked]) await access(file(url));
    assert.equal(await readFile(source, "utf8"), "original");
    await verifyMedia(root);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
