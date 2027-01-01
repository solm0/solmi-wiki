import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

async function run() {
  const { root, plan } = JSON.parse(
    await readFile(".media/archive.json", "utf8"),
  );
  await mkdir(".media/berlin", { recursive: true });
  let count = 0;
  for (const { key, file } of plan) {
    if (
      !/(^|\/)travel\/berlin(?:_[0-9_-]+)?\//i.test(file) ||
      !/\.(png|jpe?g|webp)$/i.test(file)
    )
      continue;
    const input = path.join(root, file);
    const { width, height } = await sharp(input).metadata();
    const n = [2, 3].find((parts) => Math.abs(width - parts * height) <= 3);
    if (!n) continue;
    for (let i = 0; i < n; i++) {
      const left = Math.round((i * width) / n);
      const side = Math.min(height, Math.round(((i + 1) * width) / n) - left);
      await sharp(input)
        .extract({ left, top: 0, width: side, height: side })
        .png()
        .toFile(
          path.join(".media/berlin", key + "-separated-" + (i + 1) + ".png"),
        );
      count++;
    }
  }
  console.log("Original Berlin crops:", count);
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
