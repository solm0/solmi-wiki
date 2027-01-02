import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  lstat,
  readFile,
  writeFile,
  rename,
  rm,
  readdir,
  stat,
} from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { PhotoColor } from "../lib/photo-color";

type Photo = { imageSrc: string; color: PhotoColor };
type Point = { src: string; anchor: number[]; pos: number[] };
const tile = 80,
  columns = 16;
function point({ imageSrc: src, color }: Photo): Point {
  const y = color.lightness * 2 - 1;
  const r = Math.cbrt(color.saturation) * Math.sqrt(Math.max(0, 1 - y * y));
  const theta = (color.hueDegrees * Math.PI) / 180;
  const anchor = [r * Math.cos(theta), y, r * Math.sin(theta)];
  return { src, anchor, pos: anchor.slice() };
}

// Split at the median of the widest axis. Equal-population bins retain the
// relative density of colour regions, including the hue wrap at red.
function bins(points: Point[], count: number): Point[][] {
  if (count === 1) return [points];
  const ranges = [0, 1, 2].map((axis) => {
    const values = points.map((p) => p.anchor[axis]);
    return Math.max(...values) - Math.min(...values);
  });
  const axis = ranges.indexOf(Math.max(...ranges));
  points.sort(
    (a, b) => a.anchor[axis] - b.anchor[axis] || a.src.localeCompare(b.src),
  );
  const left = Math.floor(count / 2),
    mid = Math.round((points.length * left) / count);
  return [
    ...bins(points.slice(0, mid), left),
    ...bins(points.slice(mid), count - left),
  ];
}

// Same 18-pass world-space relaxation as Color in Metadata Lab.
function relax(points: Point[], gap: number) {
  for (let pass = 0; pass < 18; pass++)
    for (const [i, p] of points.entries()) {
      const a = p.pos;
      for (let k = 0; k < 3; k++) a[k] += (p.anchor[k] - a[k]) * 0.05;
      for (let j = 0; j < i; j++) {
        const b = points[j].pos;
        let x = a[0] - b[0],
          y = a[1] - b[1],
          z = a[2] - b[2];
        if (x * x + y * y + z * z >= gap * gap) continue;
        if (!(x || y || z)) {
          x = 0.001 * Math.cos(i);
          y = 0.001 * Math.sin(i);
          z = 0.001 * Math.sin(j);
        }
        const f = 0.32 * (gap / Math.hypot(x, y, z) - 1);
        a[0] += x * f;
        a[1] += y * f;
        a[2] += z * f;
        b[0] -= x * f;
        b[1] -= y * f;
        b[2] -= z * f;
      }
    }
}
export function colorGroups(images: Photo[]) {
  const unique = Array.from(
    new Map(images.map((i) => [i.imageSrc, i])).values(),
  );
  if (!unique.length) return [];
  const groups = bins(unique.map(point), Math.min(300, unique.length));
  const primary = groups.map((group) => {
    const centre = [0, 1, 2].map(
      (k) => group.reduce((s, p) => s + p.anchor[k], 0) / group.length,
    );
    const distance = (p: Point) =>
      p.anchor.reduce((s, v, k) => s + (v - centre[k]) ** 2, 0);
    group.sort((a, b) => distance(a) - distance(b));
    return group[0];
  });
  relax(primary, 0.2 * 0.7 * 1.5);
  const pages = [primary];
  for (const group of groups) {
    const rep = group[0];
    for (const p of group.slice(1)) {
      // Keep neighbours close to their displaced representative.
      p.pos = p.anchor.map((v, k) => v + rep.pos[k] - rep.anchor[k]);
      if (pages.length === 1 || pages[pages.length - 1].length === 128)
        pages.push([]);
      pages[pages.length - 1].push(p);
    }
  }
  return pages;
}

async function atomic(file: string, bytes: string | Buffer) {
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(tmp, bytes);
    await rename(tmp, file);
  } finally {
    await rm(tmp, { force: true });
  }
}
export async function exportColorAtlas(
  book: { images: Photo[] }[],
  root: string,
) {
  const dir = path.join(root, "data/photobook");
  await mkdir(dir, { recursive: true });
  if (!(await lstat(dir)).isDirectory()) throw Error("Invalid preview folder.");
  const pages = [];
  for (const points of colorGroups(book.flatMap((p) => p.images))) {
    const key = createHash("sha256")
      .update(JSON.stringify([1, tile, columns, points.map((p) => p.src)]))
      .digest("hex")
      .slice(0, 24);
    const src = "/data/photobook/" + key + ".webp",
      file = path.join(root, src);
    const cache = path.resolve(".media/cache", "atlas-" + key + ".json");
    let sizes: number[][] = [];
    try {
      await stat(file);
      sizes = JSON.parse(await readFile(cache, "utf8"));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    }
    if (sizes.length !== points.length) {
      sizes = [];
      const layers: sharp.OverlayOptions[] = [];
      for (const [i, p] of points.entries()) {
        if (
          !/^\/media\/images\/[a-f0-9-]+\.[a-f0-9]{16}\.(webp|gif)$/.test(p.src)
        )
          throw Error("Unexpected photobook image URL.");
        const { data, info } = await sharp(path.join(root, p.src))
          .resize(tile - 2, tile - 2, { fit: "inside" })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const { width, height } = info;
        sizes.push([width, height]);
        layers.push({
          input: data,
          raw: { width, height, channels: 4 },
          left: (i % columns) * tile + 1,
          top: Math.floor(i / columns) * tile + 1,
        });
      }
      const bytes = await sharp({
        create: {
          width: columns * tile,
          height: Math.ceil(points.length / columns) * tile,
          channels: 4,
          background: "#00000000",
        },
      })
        .composite(layers)
        .webp({ quality: 66 })
        .toBuffer();
      await atomic(file, bytes);
      await mkdir(path.dirname(cache), { recursive: true });
      await atomic(cache, JSON.stringify(sizes));
    }
    pages.push({
      src,
      tiles: points.map((p, i) => ({
        src: p.src,
        w: sizes[i][0],
        h: sizes[i][1],
        pos: p.pos.map((n) => +n.toFixed(6)),
      })),
    });
  }
  await atomic(
    path.join(root, "data/photobook_atlas.json"),
    JSON.stringify({ tile, columns, pages }),
  );
  console.log("Photobook preview sheets:", pages.length);
}

// Called only after the full public data and search export has succeeded.
export async function verifyColorAtlas(
  root: string,
  images: string[],
  cleanup: boolean,
) {
  const folder = path.join(root, "data/photobook");
  if (
    !images.length &&
    !(await lstat(folder).catch((error) => {
      if (error.code !== "ENOENT") throw error;
      return null;
    }))
  )
    return;
  if (!(await lstat(folder)).isDirectory())
    throw Error("Invalid preview folder.");
  const atlas = JSON.parse(
    await readFile(path.join(root, "data/photobook_atlas.json"), "utf8"),
  );
  const expected = new Set(images),
    keep = new Set<string>();
  for (const page of atlas.pages) {
    if (
      !/^\/data\/photobook\/[0-9a-f]{24}\.webp$/.test(page.src) ||
      !(await stat(path.join(root, page.src))).size
    )
      throw Error("Invalid photobook preview sheet.");
    keep.add(path.basename(page.src));
    for (const item of page.tiles)
      if (
        !expected.delete(item.src) ||
        !(item.w > 0 && item.h > 0) ||
        item.pos.length !== 3 ||
        !item.pos.every(Number.isFinite)
      )
        throw Error("Invalid photobook preview tile.");
  }
  if (expected.size) throw Error("Missing photobook previews.");
  if (cleanup) {
    for (const name of await readdir(folder))
      if (/^[0-9a-f]{24}\.webp$/.test(name) && !keep.has(name))
        await rm(path.join(folder, name));
  }
}
