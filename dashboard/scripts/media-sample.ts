import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { homedir } from "node:os";

const magick = (...args: string[]) =>
  execFileSync("magick", args, { encoding: "utf8" }).trim();

async function sample() {
  const { root, matches } = JSON.parse(
    await readFile(".media/archive.json", "utf8"),
  ) as { root: string; matches: { key: string; paths: string[] }[] };
  const ai = process.argv.includes("--esrgan");
  const dir = ai ? ".media/esrgan" : ".media/lanczos";
  await mkdir(dir, { recursive: true });
  const candidates = [];
  const samples = [];
  for (const { key, paths } of matches.sort((a, b) =>
    a.key.localeCompare(b.key, "en", { numeric: true }),
  )) {
    if (
      paths.length !== 1 ||
      !/(^|\/)travel\/berlin(?:_[0-9_-]+)?\//i.test(paths[0]) ||
      !/\.(png|jpe?g|webp)$/i.test(paths[0])
    )
      continue;
    const input = path.join(root, paths[0]);
    const [w, h] = magick("identify", "-format", "%w %h", input)
      .split(" ")
      .map(Number);
    const n = [2, 3].find((parts) => Math.abs(w - parts * h) <= 3);
    if (!n) continue;
    candidates.push({ key, w, h, n });
    if (candidates.length > 5) continue;
    const name = path.parse(input).name;
    for (let i = 0; i < n; i++) {
      const left = Math.round((i * w) / n);
      const width = Math.round(((i + 1) * w) / n) - left;
      const side = Math.min(width, h);
      const stem = path.join(dir, name + "-separated-" + (i + 1));
      const source = stem + ".png";
      magick(
        input,
        "-crop",
        side + "x" + side + "+" + left + "+0",
        "+repage",
        source,
      );
      const enlarged = stem + "-ai.png";
      if (ai) {
        const cwd = path.join(
          homedir(),
          ".local/opt/realesrgan-ncnn-vulkan-20220424-macos",
        );
        execFileSync(
          path.join(cwd, "realesrgan-ncnn-vulkan"),
          [
            "-i",
            path.resolve(source),
            "-o",
            path.resolve(enlarged),
            "-n",
            "realesrgan-x4plus",
            "-s",
            "4",
          ],
          { cwd },
        );
      }
      for (const scale of [1, 2, 3, 4]) {
        const file = stem + "-x" + scale + ".webp";
        magick(
          ai && scale > 1 ? enlarged : source,
          "-filter",
          "Lanczos",
          "-resize",
          String(scale * side) + "x" + String(scale * side),
          "-strip",
          "-quality",
          "82",
          file,
        );
        samples.push({
          file,
          scale,
          pixels: scale * side,
          bytes: (await stat(file)).size,
        });
      }
    }
  }
  if (!samples.length)
    throw Error("No matched Berlin composites. Check the archive paths.");
  await writeFile(
    path.join(dir, "results.json"),
    JSON.stringify({ candidates, samples }, null, 2),
  );
  const cards = samples.map(
    (s) =>
      '<figure><a href="' +
      encodeURIComponent(path.basename(s.file)) +
      '"><img src="' +
      encodeURIComponent(path.basename(s.file)) +
      '"></a><figcaption>×' +
      s.scale +
      " · " +
      s.pixels +
      "px · " +
      Math.round(s.bytes / 1024) +
      " KB</figcaption></figure>",
  );
  await writeFile(
    path.join(dir, "index.html"),
    "<!doctype html><meta charset=utf-8><title>Berlin samples</title><style>body{display:grid;grid-template-columns:repeat(4,1fr);font:14px system-ui}figure{margin:6px}img{width:100%}</style>" +
      cards.join(""),
  );
  console.log(
    candidates.length,
    "composites,",
    samples.length,
    "comparison files",
  );
}
sample().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
