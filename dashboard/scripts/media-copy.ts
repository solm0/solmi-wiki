import {
  copyFile,
  constants,
  mkdir,
  stat,
  readFile,
  writeFile,
  realpath,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import path from "node:path";
import dotenv from "dotenv";
import { digest } from "./media-hash";

dotenv.config({ path: ".env.local", quiet: true });
async function copy() {
  const dest = await realpath(process.env.MEDIA_ROOT!);
  const { plan, root, counts } = JSON.parse(
    await readFile(".media/archive.json", "utf8"),
  ) as {
    plan: { key: string; file: string; relativePath: string }[];
    root: string;
    counts: { missing: number; ambiguous: number };
  };
  const { candidates } = JSON.parse(
    await readFile(".media/lanczos/results.json", "utf8"),
  ) as { candidates: { key: string; n: number }[] };
  if (counts.missing || counts.ambiguous || !plan.length || !candidates.length)
    throw Error("Incomplete audit.");
  const numbers = new Map<string, number>();
  const files = plan.flatMap(({ key, file, relativePath }) => {
    const folder = path.dirname(relativePath);
    const n = candidates.find((c) => c.key === key)?.n ?? 1;
    return Array.from({ length: n }, (_, i) => {
      const index = (numbers.get(folder) ?? 0) + 1;
      numbers.set(folder, index);
      const name = n === 1 ? key : key + "-separated-" + (i + 1);
      const source =
        n === 1
          ? path.join(root, file)
          : path.resolve(".media/berlin", name + ".png");
      const target = path.join(
        folder,
        String(index).padStart(3, "0") +
          (n === 1 ? path.extname(relativePath) : ".png"),
      );
      if (!path.resolve(dest, target).startsWith(dest + path.sep))
        throw Error("Invalid destination");
      return {
        key,
        name,
        id: randomUUID(),
        source,
        relativePath: target,
        part: n === 1 ? 0 : i + 1,
      };
    });
  });
  if (new Set(files.map((f) => f.relativePath)).size !== files.length)
    throw Error("Path collision");
  const manifest = ".media/copy-plan.json";
  try {
    await writeFile(manifest, JSON.stringify(files), { flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
  }
  const saved = JSON.parse(await readFile(manifest, "utf8")) as typeof files;
  if (
    saved.length !== files.length ||
    saved.some(
      (x, i) =>
        x.name !== files[i].name ||
        x.relativePath !== files[i].relativePath ||
        x.source !== files[i].source,
    )
  )
    throw Error("Copy plan changed");
  for (const f of saved) await stat(f.source);
  const results = [];
  for (const f of saved.sort((a, b) => a.part - b.part)) {
    const out = path.join(dest, f.relativePath);
    await mkdir(path.dirname(out), { recursive: true });
    if (!(await realpath(path.dirname(out))).startsWith(dest + path.sep))
      throw Error("Invalid folder");
    const checksum = await digest(f.source);
    try {
      await copyFile(f.source, out, constants.COPYFILE_EXCL);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
    }
    if ((await digest(out)) !== checksum)
      throw Error("Content mismatch: " + out);
    const { size, mtimeMs } = await stat(out);
    results.push({
      ...f,
      checksum,
      size,
      mtimeMs,
      kind: /\.(mp4|mov)$/i.test(out)
        ? "video"
        : /\.(mp3|wav|m4a)$/i.test(out)
          ? "audio"
          : "image",
    });
    if (results.length % 100 === 0) console.log(results.length);
  }
  await writeFile(".media/copied.json", JSON.stringify(results));
  console.log("Verified", results.length);
}
copy().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
