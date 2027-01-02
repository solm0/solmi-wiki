import type { PhotoSource } from "../lib/photo-color";
import { syncMedia } from "./media-sync";
import { digest } from "./media-hash";
import {
  mkdir,
  readFile,
  writeFile,
  realpath,
  rename,
  mkdtemp,
  rm,
  copyFile,
  stat,
} from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import sharp from "sharp";
import type { Pool } from "pg";
import { mediaReferences } from "../lib/media-references";

type Asset = {
  id: string;
  relativePath: string;
  kind: "image" | "audio" | "video";
  status: string;
};
type Output = { src: string; poster?: string; kind: Asset["kind"] };
export async function optimize(
  asset: Asset,
  root: string,
  publicRoot: string,
  cache: string,
  imageSources?: Map<string, PhotoSource>,
): Promise<Output> {
  const input = await realpath(path.resolve(root, asset.relativePath));
  if (
    !input.startsWith((await realpath(root)) + path.sep) ||
    asset.status !== "available"
  )
    throw Error("Invalid media path or status: " + asset.id);
  const fingerprint = await digest(input);
  if (asset.kind === "image")
    imageSources?.set(asset.id, { input, sourceSha256: fingerprint });
  const key = path.join(
    cache,
    asset.id + "-" + asset.kind + "-" + fingerprint + "-v1.json",
  );
  try {
    const result = JSON.parse(await readFile(key, "utf8")) as Output;
    await stat(path.join(publicRoot, result.src));
    if (result.poster) await stat(path.join(publicRoot, result.poster));
    return result;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  await mkdir(cache, { recursive: true });
  const tmp = await mkdtemp(path.join(cache, "convert-"));
  const ffmpeg = (...args: string[]) =>
    promisify(execFile)("ffmpeg", [
      "-v",
      "error",
      "-nostdin",
      "-i",
      input,
      ...args,
    ]);
  async function publish(file: string, extension: string) {
    const folder = { image: "images", video: "videos", audio: "audio" }[
      asset.kind
    ];
    const url =
      "/media/" +
      folder +
      "/" +
      asset.id +
      "." +
      (await digest(file)).slice(0, 16) +
      extension;
    await mkdir(path.dirname(path.join(publicRoot, url)), { recursive: true });
    await rename(file, path.join(publicRoot, url));
    return url;
  }
  try {
    const result: Output = { kind: asset.kind, src: "" };
    if (asset.kind === "image") {
      let source = input;
      if (path.extname(input).toLowerCase() === ".pdf") {
        source = path.join(tmp, "page.png");
        await promisify(execFile)("gs", [
          "-q",
          "-dSAFER",
          "-dBATCH",
          "-dNOPAUSE",
          "-sDEVICE=png16m",
          "-dFirstPage=1",
          "-dLastPage=1",
          "-dTextAlphaBits=4",
          "-dGraphicsAlphaBits=4",
          "-r144",
          "-sOutputFile=" + source,
          "-f",
          input,
        ]);
      }
      const image = sharp(source);
      const gif = (await image.metadata()).format === "gif";
      const file = path.join(tmp, gif ? "output.gif" : "output.webp");
      if (gif) await copyFile(input, file);
      else
        await image
          .rotate()
          .resize({ width: 2400, withoutEnlargement: true })
          .webp({ quality: 82 })
          .toFile(file);
      result.src = await publish(file, gif ? ".gif" : ".webp");
    } else if (asset.kind === "video") {
      const file = path.join(tmp, "output.mp4"),
        poster = path.join(tmp, "poster.webp");
      await ffmpeg(
        "-vf",
        "scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
        "-c:v",
        "libx264",
        "-pix_fmt",
        "yuv420p",
        "-crf",
        "23",
        "-c:a",
        "aac",
        "-map_metadata",
        "-1",
        "-movflags",
        "+faststart",
        file,
        "-frames:v",
        "1",
        "-c:v",
        "libwebp",
        poster,
      );
      result.src = await publish(file, ".mp4");
      result.poster = await publish(poster, ".poster.webp");
    } else {
      const file = path.join(tmp, "output.mp3");
      await ffmpeg(
        "-vn",
        "-map_metadata",
        "-1",
        "-c:a",
        "libmp3lame",
        "-q:a",
        "2",
        file,
      );
      result.src = await publish(file, ".mp3");
    }
    await writeFile(key, JSON.stringify(result));
    return result;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

export async function exportMedia(
  pool: Pool,
  posts: { content: unknown; thumbnail: string | null }[],
  publicRoot: string,
) {
  const keys = new Set(
    posts.flatMap((p) =>
      mediaReferences(p.content, p.thumbnail).map((r) => r.key),
    ),
  );
  const installed = await pool.query(`SELECT to_regclass('"Media"') AS name`);
  const excluded = new Set<string>();
  const idsByUrl = new Map<string,string>();
  const imageSources = new Map<string, PhotoSource>();
  if (!installed.rows[0].name) return { excluded, idsByUrl, imageSources };
  await syncMedia(pool);
  const { rows } = await pool.query<Asset & { legacyPublicId: string | null; excludeFromPhotobook: boolean }>(
    `SELECT * FROM "Media" WHERE id::text=ANY($1) OR "legacyPublicId"=ANY($1)`,
    [[...keys]],
  );
  const urls = new Map<string, Output>();
  for (const row of rows) {
    if (!process.env.MEDIA_ROOT) throw Error("Missing MEDIA_ROOT.");
    const output = await optimize(
      row,
      process.env.MEDIA_ROOT,
      publicRoot,
      ".media/cache",
      imageSources,
    );
    idsByUrl.set(output.src, row.id);
    if (row.excludeFromPhotobook) excluded.add(output.src);
    urls.set(row.id, output);
    if (row.legacyPublicId) urls.set(row.legacyPublicId, output);
  }
  function replace(value: unknown) {
    if (!value || typeof value !== "object") return;
    const item = value as Record<string, unknown>;
    const output = urls.get(String(item.mediaId || item.imageSrc));
    if (item.mediaId && !output)
      throw Error("Unregistered media: " + item.mediaId);
    if (output) {
      item.imageSrc = output.src;
      item.type = output.kind;
      delete item.isGif;
      if (output.poster) item.poster = output.poster;
      delete item.mediaId;
    }
    Object.values(item).forEach(replace);
  }
  for (const post of posts) {
    replace(post.content);
    if (post.thumbnail) {
      const thumb = urls.get(post.thumbnail);
      if (!thumb && rows.length)
        throw Error("Missing thumbnail: " + post.thumbnail);
      post.thumbnail = thumb?.src ?? post.thumbnail;
    }
  }
  return { excluded, idsByUrl, imageSources };
}
