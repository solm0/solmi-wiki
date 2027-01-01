import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import dotenv from "dotenv";
import { mediaReferences } from "../lib/media-references";
dotenv.config({ path: ".env.local", quiet: true });
type FileRow = {
  id: string;
  key: string;
  name: string;
  source: string;
  part: number;
  kind: string;
  relativePath: string;
  checksum: string;
  size: number;
  mtimeMs: number;
};
async function migrate() {
  if (
    process.env.DASHBOARD_DATABASE_MODE !== "test" ||
    !process.env.DATABASE_URL
  )
    throw Error("Test database required");
  const files: FileRow[] = JSON.parse(
    await readFile(".media/copied.json", "utf8"),
  );
  const groups = new Map<string, FileRow[]>();
  for (const file of files)
    groups.set(file.key, [...(groups.get(file.key) ?? []), file]);
  const used = new Set<string>();
  const { refs } = JSON.parse(await readFile(".media/references.json", "utf8"));
  const homes = new Map<string, string>();
  for (const r of refs)
    if (
      r.source !== "historical" &&
      r.source !== "thumbnail" &&
      !homes.has(r.key)
    )
      homes.set(r.key, r.postId);
  for (const r of refs)
    if (r.source === "thumbnail" && !homes.has(r.key))
      homes.set(r.key, r.postId);
  function resolve(key: string) {
    const list = groups.get(key);
    if (!list?.length) throw Error("Unmatched media: " + key);
    used.add(key);
    return list;
  }
  function convert(value: unknown): unknown {
    if (!value || typeof value !== "object") return value;
    if (Array.isArray(value))
      return value.flatMap((item) => {
        if (!item?.imageSrc) return [convert(item)];
        const { imageSrc, ...rest } = item;
        return resolve(imageSrc).map((file, index) => ({
          ...rest,
          ...(file.part
            ? { id: randomUUID(), alt: index ? "" : rest.alt }
            : {}),
          mediaId: file.id,
          type: file.kind,
          isGif: file.relativePath.endsWith(".gif"),
        }));
      });
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, convert(v)]),
    );
  }
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query("BEGIN");
    await db.query(
      'LOCK TABLE "Media","Post","DashboardPostContent" IN SHARE ROW EXCLUSIVE MODE',
    );
    if ((await db.query('SELECT 1 FROM "Media" LIMIT 1')).rowCount)
      throw Error("Media registry already populated");
    await db.query(
      'ALTER TABLE "Media" ADD COLUMN IF NOT EXISTS "homePostId" text',
    );
    const { rows } = await db.query(
      `SELECT p.id,p.thumbnail,d.content IS NOT NULL AS edited,COALESCE(d.content,p.content) AS content FROM "Post" p LEFT JOIN "DashboardPostContent" d ON d."postId"=p.id`,
    );
    let count = 0;
    for (const post of rows) {
      const refs = mediaReferences(post.content, post.thumbnail);
      if (!refs.length) continue;
      const content = convert(post.content);
      const thumbnail = post.thumbnail
        ? resolve(post.thumbnail)[0].id
        : post.thumbnail;
      const after = mediaReferences(content, thumbnail);
      if (
        after.length !==
          refs.reduce(
            (n, r) => n + (r.thumbnail ? 1 : resolve(r.key).length),
            0,
          ) ||
        JSON.stringify(content).includes('"imageSrc":')
      )
        throw Error("Check post " + post.id);
      count += after.length;
      if (post.edited)
        await db.query(
          'UPDATE "DashboardPostContent" SET content=$1::jsonb WHERE "postId"=$2',
          [JSON.stringify(content), post.id],
        );
      else
        await db.query('UPDATE "Post" SET content=$1::jsonb WHERE id=$2', [
          JSON.stringify(content),
          post.id,
        ]);
      if (thumbnail !== post.thumbnail)
        await db.query('UPDATE "Post" SET thumbnail=$1 WHERE id=$2', [
          thumbnail,
          post.id,
        ]);
    }
    if (used.size !== groups.size)
      throw Error("Post references changed since audit");
    await db.query(
      `INSERT INTO "Media"(id,"relativePath","originalName","legacyPublicId",kind,checksum,size,"mtimeMs","homePostId")
 SELECT id,"relativePath","originalName",name,kind,checksum,size,"mtimeMs","homePostId" FROM jsonb_to_recordset($1) AS f(id uuid,"relativePath" text,"originalName" text,name text,kind text,checksum text,size bigint,"mtimeMs" float8,"homePostId" text)`,
      [
        JSON.stringify(
          files.map((f) => ({
            ...f,
            homePostId: homes.get(f.key),
            originalName: path.basename(f.source),
          })),
        ),
      ],
    );
    const apply = process.argv.includes("--apply");
    await db.query(apply ? "COMMIT" : "ROLLBACK");
    console.log(
      apply ? "Migrated" : "Dry run",
      files.length,
      "files",
      count,
      "references",
    );
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    await db.end();
  }
}
migrate().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
