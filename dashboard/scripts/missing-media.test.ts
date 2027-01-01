import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { tmpdir } from "node:os";
import { Pool } from "pg";
import sharp from "sharp";
import { occurrences, missingReport, repairMedia } from "../lib/missing-media";

function fixture() {
  return {
    id: "post",
    title: "Test",
    thumbnail: "lost",
    status: "published",
    edited: false,
    content: [
      {
        component: "carousel",
        props: {
          items: [
            { mediaId: "lost", alt: "First" },
            { mediaId: "lost", alt: "Second" },
          ],
        },
      },
    ],
  };
}
test("Repeated carousel entries and thumbnail can be repaired independently", () => {
  const post = fixture();
  const refs = occurrences(post);
  assert.equal(refs.length, 3);
  refs[2].change({ id: "found", kind: "image", path: "found.gif" });
  assert.deepEqual(post.content[0].props.items[1], {
    mediaId: "found",
    alt: "Second",
  });
  refs[1].change();
  assert.equal(post.content[0].props.items.length, 1);
  assert.equal(post.thumbnail, "lost");
  assert.notEqual(occurrences(post)[0].use.revision, refs[0].use.revision);
});

test(
  "Repair missing references with isolated PostgreSQL tables",
  { skip: process.env.TEST_MEDIA_DB !== "1" },
  async () => {
    assert.equal(process.env.DASHBOARD_DATABASE_MODE, "test");
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 1,
      options: "-c search_path=pg_temp",
    });
    const root = await mkdtemp(path.join(tmpdir(), "missing-test-"));
    const previous = process.env.MEDIA_ROOT;
    process.env.MEDIA_ROOT = root;
    try {
      await pool.query(`CREATE TEMP TABLE "Media" (id text PRIMARY KEY,kind text DEFAULT 'image',status text DEFAULT 'available',"relativePath" text UNIQUE,checksum text,size bigint,"mtimeMs" float8,"updatedAt" timestamp);
 CREATE TEMP TABLE "Post"(id text PRIMARY KEY,title text,status text,thumbnail text,content jsonb);
 CREATE TEMP TABLE "DashboardPostContent"("postId" text PRIMARY KEY,content jsonb,"updatedAt" timestamp);
 INSERT INTO "Media"(id,"relativePath",checksum) VALUES ('lost','gone.png','abc'),('other','other.png','xyz');
 INSERT INTO "Post" VALUES ('a','One','published','lost',null),('b','Two','draft',null,null);
 INSERT INTO "DashboardPostContent" VALUES ('b','{"content":[{"type":"carousel","attrs":{"items":[{"mediaId":"lost"}]}}]}',now())`);
      await pool.query('UPDATE "Post" SET content=$1', [
        JSON.stringify(fixture().content),
      ]);
      const bytes = await sharp({
        create: { width: 4, height: 4, channels: 3, background: "red" },
      })
        .png()
        .toBuffer();
      await writeFile(path.join(root, "other.png"), bytes);
      await writeFile(path.join(root, "found.png"), bytes);
      await symlink(path.join(root, "other.png"), path.join(root, "link.png"));
      const scan = () => missingReport(pool);
      const { files, candidates } = await scan();
      assert.equal(files.length, 1);
      assert.equal(files[0].uses.length, 4);
      assert.deepEqual(candidates, [{ path: "found.png", kind: "image" }]);
      const [thumb, first, second, draft] = files[0].uses;
      const locate = (file: string) =>
        repairMedia(pool, { id: "lost", action: "locate", path: file });
      for (const file of ["other.png", "link.png", "../escape.png"])
        await assert.rejects(locate(file));
      await repairMedia(pool, {
        ...second,
        id: "lost",
        action: "replace",
        replacement: "other",
      });
      await assert.rejects(
        repairMedia(pool, { ...first, id: "lost", action: "remove" }),
        /changed/,
      );
      await repairMedia(pool, { ...draft, id: "lost", action: "remove" });
      assert.equal((await scan()).files[0].uses.length, 2);
      const refreshed = (await scan()).files[0].uses.find(
        (u) => u.label === thumb.label,
      )!;
      await repairMedia(pool, { ...refreshed, id: "lost", action: "remove" });
      assert.equal((await scan()).files[0].uses.length, 1);
      await locate("found.png");
      assert.equal((await scan()).files.length, 0);
      assert.equal(
        (
          await pool.query('SELECT "relativePath" FROM "Media" WHERE id=$1', [
            "lost",
          ])
        ).rows[0].relativePath,
        "found.png",
      );
    } finally {
      await pool.end();
      if (previous) process.env.MEDIA_ROOT = previous;
      else delete process.env.MEDIA_ROOT;
      await rm(root, { recursive: true, force: true });
    }
  },
);
