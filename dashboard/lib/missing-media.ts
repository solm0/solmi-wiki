import { createHash } from "node:crypto";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Pool, PoolClient } from "pg";
import { digest } from "../scripts/media-hash";
import { scanFiles } from "../scripts/media-sync";

export type Usage = {
  postId: string;
  title: string;
  status: string;
  label: string;
  revision: string;
};
export type Missing = { id: string; path: string; kind: string; uses: Usage[] };
export type Report = {
  files: Missing[];
  candidates: { path: string; kind: string }[];
};
export type Repair = {
  id: string;
  action: "locate" | "replace" | "remove";
  path?: string;
  postId?: string;
  label?: string;
  revision?: string;
  replacement?: string;
};
type Post = {
  id: string;
  title: string;
  status: string;
  content: unknown;
  thumbnail: string | null;
  edited: boolean;
};
export class MediaConflict extends Error {}
const conflict = () =>
  new MediaConflict("The file or post changed. Scan again before continuing.");

function fileKind(name: string) {
  const ext = path.extname(name).toLowerCase();
  if (/^\.(jpe?g|png|webp|gif|pdf)$/.test(ext)) return "image";
  if (/^\.(mp4|mov)$/.test(ext)) return "video";
  if (/^\.(mp3|wav|m4a)$/.test(ext)) return "audio";
  return "";
}
export function occurrences(post: Post) {
  const revision = createHash("sha256")
    .update(JSON.stringify([post.edited, post.content, post.thumbnail]))
    .digest("hex");
  const entries: {
    id: string;
    use: Usage;
    change: (asset?: { id: string; kind: string; path: string }) => void;
  }[] = [];
  const usage = (label: string) => ({
    postId: post.id,
    title: post.title,
    status: post.status,
    label,
    revision,
  });
  if (post.thumbnail)
    entries.push({
      id: post.thumbnail,
      use: usage("Thumbnail"),
      change: (asset) => {
        post.thumbnail = asset?.id ?? "";
      },
    });
  let count = 0;
  function visit(value: unknown) {
    if (!value || typeof value !== "object") return;
    const node = value as Record<string, unknown>;
    if (Array.isArray(node.items)) {
      const items = node.items;
      const number = ++count;
      items.forEach((item, i) => {
        if (!item?.mediaId) return;
        entries.push({
          id: item.mediaId,
          use: usage("Carousel " + number + " · Item " + (i + 1)),
          change: (asset) => {
            if (!asset) items.splice(i, 1);
            else {
              item.mediaId = asset.id;
              delete item.type;
              delete item.isGif;
            }
          },
        });
      });
    }
    Object.values(node).forEach(visit);
  }
  visit(post.content);
  return entries;
}
const postsSQL = `SELECT p.id,p.title,p.status,p.thumbnail,d.content IS NOT NULL AS edited, COALESCE(d.content,p.content) AS content FROM "Post" p LEFT JOIN "DashboardPostContent" d ON d."postId"=p.id`;
export async function missingReport(pool: Pool): Promise<Report> {
  const { unregistered } = await scanFiles(pool);
  const { rows } = await pool.query<Missing>(
    `SELECT id,kind,"relativePath" AS path FROM "Media" WHERE status='missing' ORDER BY "relativePath"`,
  );
  const byId = new Map(
    rows.map((row) => [row.id, { ...row, uses: [] as Usage[] }]),
  );
  if (rows.length) {
    const posts = await pool.query<Post>(postsSQL + " ORDER BY p.title");
    for (const post of posts.rows)
      for (const ref of occurrences(post)) byId.get(ref.id)?.uses.push(ref.use);
  }
  return {
    files: [...byId.values()],
    candidates: unregistered
      .map((file) => ({ path: file, kind: fileKind(file) }))
      .filter((f) => f.kind),
  };
}

async function checkedFile(root: string, relative: string) {
  const resolved = path.resolve(root, relative);
  if (
    !resolved.startsWith(root + path.sep) ||
    (await realpath(resolved)).normalize() !== resolved.normalize()
  )
    throw conflict();
  const info = await stat(resolved);
  if (!info.isFile() || !info.size) throw conflict();
  return { resolved, info };
}
async function locate(
  client: PoolClient,
  root: string,
  request: Repair,
  kind: string,
) {
  const file = request.path;
  if (
    !file ||
    fileKind(file) !== kind ||
    file.split("/").some((p) => !p || p.startsWith("."))
  )
    throw new MediaConflict(
      "Choose an unregistered file of the same media type.",
    );
  const { resolved, info } = await checkedFile(root, file);
  try {
    if (kind === "image") {
      if (file.toLowerCase().endsWith(".pdf"))
        await promisify(execFile)("gs", [
          "-q",
          "-dSAFER",
          "-dBATCH",
          "-dNOPAUSE",
          "-sDEVICE=nullpage",
          "-dLastPage=1",
          "-f",
          resolved,
        ]);
      else await sharp(resolved).metadata();
    } else {
      const { stdout } = await promisify(execFile)("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "stream=codec_type",
        "-of",
        "csv=p=0",
        resolved,
      ]);
      if (!stdout.split(/\s+/).includes(kind)) throw conflict();
    }
  } catch {
    throw new MediaConflict(
      "The selected file cannot be read as this media type.",
    );
  }
  const result = await client.query(
    `UPDATE "Media" SET "relativePath"=$2,checksum=$3,size=$4,"mtimeMs"=$5,status='available',"updatedAt"=now() WHERE id=$1 AND status='missing' AND NOT EXISTS (SELECT 1 FROM "Media" WHERE "relativePath"=$2)`,
    [
      request.id,
      file.normalize(),
      await digest(resolved),
      info.size,
      info.mtimeMs,
    ],
  );
  if (result.rowCount !== 1) throw conflict();
}
export async function repairMedia(pool: Pool, request: Repair) {
  const root = await realpath(process.env.MEDIA_ROOT!);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const {
      rows: [file],
    } = await client.query(
      `SELECT kind,"relativePath" FROM "Media" WHERE id::text=$1 AND status='missing' FOR UPDATE`,
      [request.id],
    );
    if (!file) throw conflict();
    const present = await stat(path.join(root, file.relativePath)).catch(
      (e) => {
        if (e.code !== "ENOENT") throw e;
        return null;
      },
    );
    if (present) throw conflict();
    if (request.action === "locate")
      await locate(client, root, request, file.kind);
    else {
      if (!["replace", "remove"].includes(request.action)) throw conflict();
      await client.query('SELECT id FROM "Post" WHERE id=$1 FOR UPDATE', [
        request.postId,
      ]);
      await client.query(
        'SELECT "postId" FROM "DashboardPostContent" WHERE "postId"=$1 FOR UPDATE',
        [request.postId],
      );
      const {
        rows: [post],
      } = await client.query<Post>(postsSQL + " WHERE p.id=$1", [
        request.postId,
      ]);
      const ref =
        post &&
        occurrences(post).find(
          (r) =>
            r.id === request.id &&
            r.use.label === request.label &&
            r.use.revision === request.revision,
        );
      if (!ref) throw conflict();
      if (request.action === "remove") ref.change();
      else {
        const {
          rows: [asset],
        } = await client.query(
          `SELECT id,kind,"relativePath" AS path FROM "Media" WHERE id::text=$1 AND status='available' FOR SHARE`,
          [request.replacement],
        );
        if (!asset || (request.label === "Thumbnail" && asset.kind !== "image"))
          throw new MediaConflict("Select an available replacement.");
        await checkedFile(root, asset.path);
        ref.change(asset);
      }
      if (request.label === "Thumbnail")
        await client.query('UPDATE "Post" SET thumbnail=$2 WHERE id=$1', [
          post.id,
          post.thumbnail,
        ]);
      else
        await client.query(
          post.edited
            ? 'UPDATE "DashboardPostContent" SET content=$2::jsonb,"updatedAt"=now() WHERE "postId"=$1'
            : 'UPDATE "Post" SET content=$2::jsonb WHERE id=$1',
          [post.id, JSON.stringify(post.content)],
        );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
