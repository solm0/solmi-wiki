import { NextRequest, NextResponse } from "next/server";
import { readFile, realpath, mkdir, stat, writeFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import path from "node:path";
import sharp from "sharp";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getPool } from "@/lib/db";
import { mediaLibrary, setPhotobookExclusion } from "@/lib/media-library";

import { readLocations } from "@/lib/photo-sidecars";
import { local } from "@/lib/media-local";
function fail(message: string, status = 400) {
  return NextResponse.json({ message }, { status });
}
export async function GET(req: NextRequest) {
  if (!local(req)) return fail("Local access required.", 403);
  const params = req.nextUrl.searchParams;
  const id = params.get("id");
  const pool = getPool();
  if (!id) {
    const library = await mediaLibrary(pool);
    if (params.has("locations")) {
      try {
        const included = new Set(library.groups.flatMap(group => group.ids));
        const photos = library.assets.filter(asset => included.has(asset.id) && !asset.excludeFromPhotobook);
        const locations = await readLocations(photos.map(asset => asset.id));
        for (const asset of photos) asset.location = locations.get(asset.id);
      } catch {
        return fail("Could not read locations. Check the metadata folder in Google Drive.", 500);
      }
    }
    return NextResponse.json(params.has("library") ? library : library.assets);
  }
  const {
    rows: [row],
  } = await pool.query(
    "SELECT * FROM \"Media\" WHERE id::text=$1 AND status='available'",
    [id],
  );
  if (!row) return fail("Media not found.", 404);
  try {
    const root = await realpath(process.env.MEDIA_ROOT!);
    const file = await realpath(path.resolve(root, row.relativePath));
    if (!file.startsWith(root + path.sep)) return fail("Invalid media path.");
    const headers = {
      "Cache-Control": "private, no-cache",
      "Content-Type": "image/webp",
    };
    if (row.kind === "audio")
      return new Response(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><text x="30" y="70" font-size="60">♪</text></svg>',
        { headers: { "Content-Type": "image/svg+xml" } },
      );
    const cache = path.resolve(".media/previews");
    const key = path.join(
      cache,
      id + "-" + (await stat(file)).mtimeMs + ".webp",
    );
    try {
      return new Response(new Uint8Array(await readFile(key)), { headers });
    } catch {}
    await mkdir(cache, { recursive: true });
    let input: string | Buffer = file;
    if (row.kind === "video")
      input = (
        await promisify(execFile)(
          "ffmpeg",
          [
            "-v",
            "error",
            "-i",
            file,
            "-frames:v",
            "1",
            "-vf",
            "scale=480:-1",
            "-f",
            "image2pipe",
            "-vcodec",
            "mjpeg",
            "pipe:1",
          ],
          { encoding: "buffer", maxBuffer: 8e6 },
        )
      ).stdout;
    if (file.toLowerCase().endsWith(".pdf"))
      input = (
        await promisify(execFile)(
          "gs",
          [
            "-dSAFER",
            "-q",
            "-dBATCH",
            "-dNOPAUSE",
            "-sDEVICE=png16m",
            "-dLastPage=1",
            "-r72",
            "-sOutputFile=-",
            "-f",
            file,
          ],
          { encoding: "buffer", maxBuffer: 32e6 },
        )
      ).stdout;
    if (file.toLowerCase().endsWith(".gif"))
      return new Response(new Uint8Array(await readFile(file)), {
        headers: { ...headers, "Content-Type": "image/gif" },
      });
    const image = await sharp(input)
      .rotate()
      .resize({ width: 600, withoutEnlargement: true })
      .webp()
      .toBuffer();
    await writeFile(key, image);
    return new Response(new Uint8Array(image), { headers });
  } catch {
    return fail("Preview unavailable.", 404);
  }
}

export async function POST(req: NextRequest) {
  if (!local(req) || !req.headers.get("origin"))
    return fail("Local access required.", 403);
  const data = await req.formData();
  const file = data.get("file");
  if (!(file instanceof File) || !file.size)
    return fail("Choose a media file.");
  const ext = path.extname(file.name).toLowerCase();
  const kind = /^\.(jpg|jpeg|webp|png|gif)$/.test(ext)
    ? "image"
    : /^\.(mp4|mov)$/.test(ext)
      ? "video"
      : /^\.(mp3|wav|m4a)$/.test(ext)
        ? "audio"
        : null;
  if (!kind) return fail("Unsupported file format.");
  const bytes = Buffer.from(await file.arrayBuffer());
  try {
    if (kind === "image") {
      const { format } = await sharp(bytes).metadata();
      if (format !== (ext === ".jpg" ? "jpeg" : ext.slice(1)))
        return fail("Image extension does not match its format.");
    } else {
      const streams = await new Promise<string>((resolve, reject) => {
        const p = execFile(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type",
            "-of",
            "csv=p=0",
            "pipe:0",
          ],
          (err, out) => (err ? reject(err) : resolve(out)),
        );
        p.stdin?.on("error", () => {});
        p.stdin?.end(bytes);
      });
      if (!streams.split(/\s+/).includes(kind))
        return fail("Invalid media type.");
    }
    const checksum = createHash("sha256").update(bytes).digest("hex");
    const pool = getPool();
    const existing = await pool.query(
      `SELECT id,kind,"relativePath" AS path FROM "Media" WHERE checksum=$1 AND status='available' LIMIT 1`,
      [checksum],
    );
    if (existing.rowCount) return NextResponse.json(existing.rows[0]);
    const post = (
      await pool.query(
        `SELECT p.id,p.title,p.work,t.name FROM "Post" p LEFT JOIN "Tag" t ON p.tags=t.id WHERE p.id=$1`,
        [data.get("postId")],
      )
    ).rows[0];
    const root = await realpath(process.env.MEDIA_ROOT!);
    const id = randomUUID();
    const previous = post
      ? (
          await pool.query(
            `SELECT "relativePath" FROM "Media" WHERE "homePostId"=$1 AND status='available' ORDER BY "createdAt" DESC LIMIT 1`,
            [post.id],
          )
        ).rows[0]
      : null;
    const folder = previous
      ? path.dirname(previous.relativePath)
      : post
        ? path.join(
            post.name === "방랑" ? "travel" : post.work ? "work" : "",
            post.id +
              "_" +
              Array.from(
                post.title
                  .normalize()
                  .replace(/[/:\\\x00-\x1f]/g, "-")
                  .trim(),
              )
                .slice(0, 50)
                .join(""),
          )
        : "Inbox";
    const directory = path.resolve(root, folder);
    if (!directory.startsWith(root + path.sep))
      return fail("Invalid directory.");
    await mkdir(directory, { recursive: true });
    if (!(await realpath(directory)).startsWith(root + path.sep))
      return fail("Invalid directory.");
    let index = 0;
    const files = await import("node:fs/promises").then((fs) =>
      fs.readdir(directory),
    );
    for (const name of files)
      index = Math.max(index, Number(name.match(/^(\d+)\./)?.[1] ?? 0));
    const relativePath = path.join(
      folder,
      String(index + 1).padStart(3, "0") + ext,
    );
    const target = path.join(root, relativePath);
    await writeFile(target, bytes, { flag: "wx" });
    const { mtimeMs } = await stat(target);
    await pool.query(
      `INSERT INTO "Media" (id,"relativePath","originalName",kind,checksum,size,"mtimeMs","homePostId") VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [
        id,
        relativePath,
        file.name,
        kind,
        checksum,
        file.size,
        mtimeMs,
        post?.id ?? null,
      ],
    );
    return NextResponse.json({ id, kind, path: relativePath });
  } catch {
    return fail("Import failed. Check the file and media directory.");
  }
}

export async function PATCH(req: NextRequest) {
  if (!local(req) || !req.headers.get("origin"))
    return fail("Local access required.", 403);
  try {
    const body = await req.json().catch(() => null);
    if (
      !Array.isArray(body?.ids) ||
      !body.ids.length ||
      typeof body.excludeFromPhotobook !== "boolean"
    )
      return fail("Select images and a photobook action.");
    const ids = [...new Set<string>(body.ids)];
    if (
      !(await setPhotobookExclusion(getPool(), ids, body.excludeFromPhotobook))
    )
      return fail(
        "The selection changed. Refresh the library and try again.",
        409,
      );
    return NextResponse.json({ updated: ids.length });
  } catch {
    return fail("Could not update the photobook. Try again.", 500);
  }
}
