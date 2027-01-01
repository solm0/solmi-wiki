import { mediaPlan } from "../lib/media-plan";
import dotenv from "dotenv";
import { Pool } from "pg";
import path from "node:path";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { mediaReferences, photobookEntries } from "../lib/media-references";

dotenv.config({ path: ".env.local", quiet: true });
async function walk(root: string, dir = ""): Promise<string[]> {
  const files: string[] = [];
  for (const entry of await readdir(path.join(root, dir), {
    withFileTypes: true,
  })) {
    if (entry.name.startsWith(".") || entry.name === "__MACOSX") continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(root, file)));
    if (entry.isFile()) files.push(file);
  }
  return files.sort();
}

async function audit() {
  if (
    process.env.DASHBOARD_DATABASE_MODE !== "test" ||
    !process.env.DATABASE_URL
  )
    throw Error("Expected dashboard test DB.");
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  if (
    (await db.query(`SELECT to_regclass('"Media"') AS name`)).rows[0].name &&
    (await db.query('SELECT 1 FROM "Media" LIMIT 1')).rowCount
  ) {
    try {
      await (await import("./media-sync")).syncMedia(db);
    } finally {
      await db.end();
    }
    return;
  }
  const { rows } = await db
    .query(
      `SELECT p.id,p.title,p.status,p.thumbnail,p.work,t.name AS "tagName",
    p.content AS legacy,d.content AS edited,COALESCE(d.content,p.content) AS content
    FROM "Post" p LEFT JOIN "DashboardPostContent" d ON p.id=d."postId"
    LEFT JOIN "Tag" t ON t.id=p.tags ORDER BY p."publishedAt" DESC, p.id ASC`,
    )
    .finally(() => db.end());
  const refs = rows.flatMap((p) => [
    ...mediaReferences(p.content, p.thumbnail).map((r) => ({
      ...r,
      postId: p.id,
      status: p.status,
      source: r.thumbnail
        ? "thumbnail"
        : p.edited != null
          ? "edited"
          : "legacy",
    })),
    ...(p.edited == null
      ? []
      : mediaReferences(p.legacy).map((r) => ({
          ...r,
          postId: p.id,
          status: p.status,
          source: "historical",
        }))),
  ]);
  const current = refs.filter((r) => r.source !== "historical");
  const book = photobookEntries(rows.filter((p) => p.status === "published"));
  const keys = [...new Set(current.map((r) => r.key))];
  const summary = {
    posts: rows.length,
    active: current.length,
    uniqueActive: new Set(current.map((r) => r.key)).size,
    includingHistory: new Set(refs.map((r) => r.key)).size,
    photobookPosts: book.length,
    photobookImages: book.reduce((n, p) => n + p.images.length, 0),
  };
  await mkdir(".media", { recursive: true, mode: 0o700 });
  await writeFile(
    ".media/references.json",
    JSON.stringify(
      {
        summary,
        posts: rows.map(({ id, title, work, tagName, status }) => ({
          id,
          title,
          work,
          tagName,
          status,
        })),
        refs,
        book,
      },
      null,
      2,
    ),
  );
  console.log(summary);
  if (!process.env.MEDIA_ROOT) throw Error("Missing MEDIA_ROOT.");
  const root =
    process.env.MEDIA_ARCHIVE ||
    path.resolve(process.env.MEDIA_ROOT, "../archive");
  const files = await walk(root);
  const candidates = new Map<string, string[]>();
  for (const file of files) {
    const stem = path.parse(file).name.normalize();
    candidates.set(stem, [...(candidates.get(stem) ?? []), file]);
  }
  const used = new Set<string>();
  const matches = keys.map((key) => {
    let paths = candidates.get(path.basename(key).normalize()) ?? [];
    if (!paths.length && key.startsWith("gif")) {
      paths = (candidates.get(key.slice(3)) ?? []).filter((file) =>
        file.endsWith(".gif"),
      );
      // Verified the Ж Variable glyph and Cloudinary suffix against the downloaded GIF.
      if (key === "gif0_zlssy1" && !paths.length)
        paths = files.filter(
          (f) =>
            f.startsWith("work/zhe-variable/") && f.endsWith("_zlssy1.gif"),
        );
    }
    paths.forEach((file) => used.add(file));
    return { key, paths };
  });
  const unmatched = files.filter((file) => !used.has(file));
  const counts = {
    files: files.length,
    missing: matches.filter((m) => !m.paths.length).length,
    ambiguous: matches.filter((m) => m.paths.length > 1).length,
    unmatched: unmatched.length,
  };
  await writeFile(
    ".media/archive.json",
    JSON.stringify(
      {
        root,
        counts,
        matches,
        unmatched,
        plan: mediaPlan(rows, refs, matches),
      },
      null,
      2,
    ),
  );
  console.log(counts);
}
audit().catch((error) => {
  console.error(error.message || error.code || error);
  process.exitCode = 1;
});
