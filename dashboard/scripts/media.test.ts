import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaPlan } from "../lib/media-plan";
import { photobookEntries } from "../lib/media-references";
import { optimize } from "./media-export";
import { mkdtemp, rename, rm } from "node:fs/promises";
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
