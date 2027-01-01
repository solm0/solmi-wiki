import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaPlan } from "../lib/media-plan";
import { Pool } from "pg";
import { randomUUID } from "node:crypto";
import { mediaLibrary, setPhotobookExclusion } from "../lib/media-library";
import { stripMediaFields, photobookEntries } from "../lib/media-references";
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
    await writeFile(
      file("data/manifest.json"),
      JSON.stringify({ posts: 1, photobookExclusions: [image, thumb] }),
    );
    await writeFile(file("data/photobook_images.json"), "[]");
    await writeFile(
      file("data/posts/post.json"),
      JSON.stringify({
        id: "post",
        tag: { name: "방랑" },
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

test("Editor strips stale client flags without disturbing carousel nodes", () => {
  const doc = {
    type: "carousel",
    attrs: {
      items: [
        {
          id: "i",
          mediaId: "m",
          alt: "title",
          fit: "hor",
          type: "video",
          isGif: false,
        },
      ],
    },
  };
  stripMediaFields(doc);
  assert.deepEqual(doc, {
    type: "carousel",
    attrs: { items: [{ id: "i", mediaId: "m", alt: "title", fit: "hor" }] },
  });
});

test(
  "Photobook changes are global per image and reversible without modifying posts",
  { skip: process.env.TEST_MEDIA_DB !== "1" },
  async () => {
    assert.equal(process.env.DASHBOARD_DATABASE_MODE, "test");
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
      options: "-c search_path=pg_temp",
    });
    const [shared, thumb, video, draft] = Array.from({ length: 4 }, () =>
      randomUUID(),
    );
    try {
      await pool.query(`CREATE TEMP TABLE "Media"(id uuid PRIMARY KEY,kind text,"relativePath" text,status text DEFAULT 'available',"excludeFromPhotobook" boolean DEFAULT false,"updatedAt" timestamp);
 CREATE TEMP TABLE "Post"(id text PRIMARY KEY,title text,tags text,status text,"publishedAt" timestamp,thumbnail text,content jsonb);
 CREATE TEMP TABLE "Tag"(id text,name text);
 CREATE TEMP TABLE "DashboardPostContent"("postId" text,content jsonb);
 INSERT INTO "Tag" VALUES ('t','방랑')`);
      await pool.query(
        `INSERT INTO "Media"(id,kind,"relativePath") VALUES ($1,'image','a.jpg'),($2,'image','b.png'),($3,'video','c.mp4'),($4,'image','d.png')`,
        [shared, thumb, video, draft],
      );
      const body = JSON.stringify([{ mediaId: shared }, { mediaId: video }]);
      await pool.query(
        `INSERT INTO "Post"(id,title,tags,status,thumbnail,content) VALUES ('a','A','t','published',$1,$2),('b','B','t','published',$3,$2),('c','C','t','draft',$4,NULL)`,
        [thumb, body, shared, draft],
      );
      const before = await mediaLibrary(pool);
      assert.deepEqual(
        before.groups.map((g) => g.ids),
        [[shared, thumb], [shared]],
      );
      assert.equal(
        await setPhotobookExclusion(pool, [shared, video], true),
        false,
      );
      assert.equal(await setPhotobookExclusion(pool, [draft], true), false);
      assert.equal(
        await setPhotobookExclusion(pool, [shared, thumb], true),
        true,
      );
      const after = await mediaLibrary(pool);
      assert.deepEqual(before.groups, after.groups);
      const excluded = new Set(
        after.assets.filter((a) => a.excludeFromPhotobook).map((a) => a.id),
      );
      const posts = [
        {
          ...post,
          content: [{ imageSrc: shared }, { imageSrc: video, type: "video" }],
          thumbnail: thumb,
        },
        { ...post, id: "other", content: [], thumbnail: shared },
      ];
      assert.deepEqual(photobookEntries(posts, excluded), []);
      assert.equal(
        await setPhotobookExclusion(pool, [shared, thumb], false),
        true,
      );
      assert.deepEqual(await mediaLibrary(pool), before);
      const saved = await pool.query(
        "SELECT content,thumbnail FROM \"Post\" WHERE id='a'",
      );
      assert.deepEqual(saved.rows[0], {
        content: JSON.parse(body),
        thumbnail: thumb,
      });
    } finally {
      await pool.end();
    }
  },
);
