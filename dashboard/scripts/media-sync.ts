import { readdir, stat, realpath, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";
import { digest } from "./media-hash";
import { mediaReferences } from "../lib/media-references";

export async function scanFiles(pool: Pool) {
  const { rows } = await pool.query(
    `SELECT * FROM "Media" WHERE status <> 'archived'`,
  );
  if (!rows.length)
    return {
      missing: [] as string[],
      moved: [] as string[],
      unregistered: [] as string[],
    };
  const root = await realpath(process.env.MEDIA_ROOT!);
  const disk = new Map<string, string>();
  async function walk(dir: string) {
    for (const item of await readdir(path.join(root, dir), {
      withFileTypes: true,
    })) {
      if (item.name.startsWith(".")) continue;
      const file = path.join(dir, item.name);
      if (item.isDirectory()) await walk(file);
      else if (item.isFile()) {
        if (disk.has(file.normalize()))
          throw Error("Duplicate normalized path: " + file);
        disk.set(file.normalize(), file);
      }
    }
  }
  await walk("");
  if (!disk.size) throw Error("Media directory is empty. Check Google Drive.");
  const missing = rows.filter((r) => !disk.has(r.relativePath.normalize()));
  const registered = new Set(rows.map((r) => r.relativePath.normalize()));
  const extra = [...disk.values()].filter(
    (f) => !registered.has(f.normalize()),
  );
  const byHash = new Map<string, string[]>();
  if (missing.length)
    for (const file of extra) {
      const digestValue = await digest(path.join(root, file));
      byHash.set(digestValue, [...(byHash.get(digestValue) ?? []), file]);
    }
  const moved = new Set<string>();
  const unresolved: string[] = [];
  for (const row of rows) {
    let file = disk.get(row.relativePath.normalize());
    if (!file) {
      const options = byHash.get(row.checksum) ?? [];
      if (
        options.length !== 1 ||
        missing.filter((r) => r.checksum === row.checksum).length !== 1
      ) {
        unresolved.push(row.relativePath);
        if (row.status !== "missing")
          await pool.query(
            `UPDATE "Media" SET status='missing',"updatedAt"=now() WHERE id=$1 AND "relativePath"=$2`,
            [row.id, row.relativePath],
          );
        continue;
      }
      file = options[0];
      moved.add(file);
    }
    const abs = path.join(root, file);
    const s = await stat(abs);
    if (
      !moved.has(file) &&
      Number(row.size) === s.size &&
      row.mtimeMs === s.mtimeMs &&
      row.status === "available"
    )
      continue;
    await pool.query(
      `UPDATE "Media" SET "relativePath"=$2,size=$3,"mtimeMs"=$4,checksum=$5,status='available',"updatedAt"=now() WHERE id=$1 AND "relativePath"=$6`,
      [
        row.id,
        file.normalize(),
        s.size,
        s.mtimeMs,
        await digest(abs),
        row.relativePath,
      ],
    );
  }
  return {
    missing: unresolved,
    moved: [...moved],
    unregistered: extra.filter((f) => !moved.has(f)),
  };
}

export async function syncMedia(pool: Pool) {
  const scan = await scanFiles(pool);
  const { rows } = await pool.query(
    `SELECT id, "relativePath", "legacyPublicId" FROM "Media" WHERE status <> 'archived'`,
  );
  const posts = await pool.query(
    `SELECT COALESCE(d.content,p.content) AS content,p.thumbnail FROM "Post" p LEFT JOIN "DashboardPostContent" d ON d."postId"=p.id`,
  );
  const used = new Set(
    posts.rows.flatMap((p) =>
      mediaReferences(p.content, p.thumbnail).map((r) => r.key),
    ),
  );
  const unreferenced = rows
    .filter((r) => !used.has(r.id) && !used.has(r.legacyPublicId))
    .map((r) => r.relativePath);
  const report = { ...scan, unreferenced };
  await mkdir(".media", { recursive: true });
  await writeFile(".media/sync.json", JSON.stringify(report, null, 2));
  console.log(
    "Media scan",
    Object.fromEntries(Object.entries(report).map(([k, v]) => [k, v.length])),
  );
}
