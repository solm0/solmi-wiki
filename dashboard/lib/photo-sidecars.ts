import { randomUUID } from "node:crypto";
import {
  mkdir,
  lstat,
  readFile,
  readdir,
  rename,
  writeFile,
  unlink,
} from "node:fs/promises";
import path from "node:path";
import { lock } from "proper-lockfile";
import {
  cachedColor,
  inferColor,
  type PhotoSource,
  type PhotoColor,
} from "./photo-color";
import {
  applyLocation,
  emptyLocation,
  validLocation,
  type LocationEdit,
  type PhotoLocation,
} from "./photo-location";

export function metadataDirectory(root = process.env.MEDIA_ROOT) {
  if (!root) throw Error("Missing MEDIA_ROOT.");
  return path.resolve(root, "../metadata");
}
function filename(folder: string, id: string) {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))
    throw Error("Invalid media ID.");
  return path.join(folder, id + ".json");
}
type Sidecar = {
  mediaId?: string;
  manual?: Partial<PhotoLocation>;
  inferred?: { color?: unknown };
};
async function readSidecar(file: string, id: string) {
  const info = await lstat(file).catch((e) => {
    if (e.code !== "ENOENT") throw e;
    return null;
  });
  if (!info)
    return {
      doc: { mediaId: id, schemaVersion: 1 } as Sidecar,
      location: emptyLocation,
    };
  if (!info.isFile()) throw Error("Expected a regular sidecar file.");
  const doc = JSON.parse(await readFile(file, "utf8"));
  if (
    !doc ||
    typeof doc !== "object" ||
    Array.isArray(doc) ||
    (doc.mediaId !== undefined && doc.mediaId !== id) ||
    (doc.manual !== undefined &&
      (!doc.manual ||
        typeof doc.manual !== "object" ||
        Array.isArray(doc.manual)))
  )
    throw Error("Invalid sidecar: " + id);
  const location = {
    country: doc.manual?.country ?? null,
    city: doc.manual?.city ?? null,
  };
  if (!validLocation(location)) throw Error("Invalid location: " + id);
  return { doc: doc as Sidecar, location };
}
async function checkFolder(folder: string) {
  if (!(await lstat(folder)).isDirectory())
    throw Error("Expected a metadata directory.");
}
export async function readLocations(
  ids: Iterable<string>,
  folder = metadataDirectory(),
) {
  const result = new Map<string, PhotoLocation>();
  await checkFolder(folder);
  const files = new Set(await readdir(folder));
  const found = [...new Set(ids)].filter((id) => files.has(id + ".json"));
  for (let i = 0; i < found.length; i += 32)
    await Promise.all(
      found.slice(i, i + 32).map(async (id) => {
        const { location } = await readSidecar(filename(folder, id), id);
        result.set(id, location);
      }),
    );
  return result;
}
export async function saveLocations(
  ids: string[],
  patch: LocationEdit,
  fillOnly: boolean,
  folder = metadataDirectory(),
) {
  if (!validLocation({ ...emptyLocation, ...patch }))
    throw Error("Invalid location.");
  await mkdir(folder, { recursive: true });
  await checkFolder(folder);
  const release = await lock(folder, { retries: 3 });
  try {
    const changes = [];
    for (const id of new Set(ids)) {
      const file = filename(folder, id);
      const { doc, location } = await readSidecar(file, id);
      const next = applyLocation(location, patch, fillOnly);
      if (next.country === location.country && next.city === location.city)
        continue;
      changes.push({
        id,
        file,
        next,
        data: { ...doc, mediaId: id, manual: { ...doc.manual, ...next } },
      });
    }
    for (const { file, data } of changes) {
      await writeSidecar(file, data);
    }
    return changes.map(({ id, next }) => ({ id, location: next }));
  } finally {
    await release();
  }
}

async function writeSidecar(file: string, data: Sidecar) {
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    await writeFile(tmp, JSON.stringify(data, null, 2) + "\n", {
      flag: "wx",
    });
    await rename(tmp, file);
  } catch (error) {
    await unlink(tmp).catch(() => {});
    throw error;
  }
}

type PublicMetadata = PhotoLocation & { color: PhotoColor };
async function photoMetadata(
  id: string,
  source: PhotoSource,
  folder: string,
): Promise<{ metadata: PublicMetadata; generated: boolean }> {
  const file = filename(folder, id);
  const { doc, location } = await readSidecar(file, id);
  const color = cachedColor(doc.inferred?.color, source);
  if (color) return { metadata: { ...location, color }, generated: false };
  const next = await inferColor(source);
  // Decode without holding the dashboard lock. Merge into the latest document
  // under the same lock used by manual location edits.
  const release = await lock(folder, { retries: 3 });
  try {
    const latest = await readSidecar(file, id);
    const inferred = latest.doc.inferred;
    if (
      inferred !== undefined &&
      (!inferred || typeof inferred !== "object" || Array.isArray(inferred))
    )
      throw Error("Invalid inferred metadata: " + id);
    const existing = cachedColor(inferred?.color, source);
    if (existing)
      return {
        metadata: { ...latest.location, color: existing },
        generated: false,
      };
    await writeSidecar(file, {
      ...latest.doc,
      mediaId: id,
      inferred: { ...inferred, color: next },
    });
    return {
      metadata: { ...latest.location, color: cachedColor(next, source)! },
      generated: true,
    };
  } finally {
    await release();
  }
}

export async function publicPhotobook(
  book: {
    postId: string;
    title: string;
    images: { imageSrc: string; alt: string }[];
  }[],
  idsByUrl: ReadonlyMap<string, string>,
  imageSources: ReadonlyMap<string, PhotoSource>,
  folder = metadataDirectory(),
) {
  await mkdir(folder, { recursive: true });
  await checkFolder(folder);
  const idFor = (src: string) => {
    const id = idsByUrl.get(src);
    if (!id) throw Error("Missing photobook media ID: " + src);
    return id;
  };
  const ids = new Set(
    book.flatMap((post) => post.images.map((image) => idFor(image.imageSrc))),
  );
  const metadata = new Map<string, PublicMetadata>();
  let generated = 0;
  for (const id of ids) {
    const source = imageSources.get(id);
    if (!source) throw Error("Missing photobook image source: " + id);
    try {
      const result = await photoMetadata(id, source, folder);
      metadata.set(id, result.metadata);
      if (result.generated) generated++;
    } catch (error) {
      throw Error("Could not export photobook metadata for " + id, {
        cause: error,
      });
    }
  }
  console.log("Photobook colors:", { generated, reused: ids.size - generated });
  return book.map((post) => ({
    ...post,
    images: post.images.map((image) => ({
      ...image,
      ...metadata.get(idFor(image.imageSrc))!,
    })),
  }));
}
