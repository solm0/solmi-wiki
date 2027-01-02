import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import sharp from "sharp";

export type PhotoSource = { input: string; sourceSha256: string };
export type PhotoColor = {
  hueDegrees: number;
  saturation: number;
  lightness: number;
};
const algorithm = "weighted-hsl-v1";

export function validColor(value: unknown): value is PhotoColor {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const { hueDegrees, saturation, lightness } = value as PhotoColor;
  return (
    Number.isFinite(hueDegrees) &&
    hueDegrees >= 0 &&
    hueDegrees < 360 &&
    Number.isFinite(saturation) &&
    saturation >= 0 &&
    saturation <= 1 &&
    Number.isFinite(lightness) &&
    lightness >= 0 &&
    lightness <= 1
  );
}

export function cachedColor(
  value: unknown,
  source: PhotoSource,
): PhotoColor | null {
  if (
    !validColor(value) ||
    !("sourceSha256" in value) ||
    value.sourceSha256 !== source.sourceSha256 ||
    !("algorithm" in value) ||
    value.algorithm !== algorithm
  )
    return null;
  // Never send the entire sidecar or its provenance to public data.
  const { hueDegrees, saturation, lightness } = value;
  return { hueDegrees, saturation, lightness };
}

// Same circular mean as Metadata Lab, evaluated on full-resolution sRGB pixels.
export function weightedHsl(data: Uint8Array): PhotoColor {
  let x = 0,
    y = 0,
    saturation = 0,
    lightness = 0,
    n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    const r = data[i],
      g = data[i + 1],
      b = data[i + 2];
    const hi = Math.max(r, g, b),
      lo = Math.min(r, g, b),
      d = hi - lo;
    const s = d ? d / (255 - Math.abs(hi + lo - 255)) : 0;
    if (d) {
      const angle =
        (Math.PI / 3) *
        (hi === r ? (g - b) / d : hi === g ? 2 + (b - r) / d : 4 + (r - g) / d);
      x += Math.cos(angle) * s * d;
      y += Math.sin(angle) * s * d;
    }
    saturation += s;
    lightness += (hi + lo) / 510;
    n++;
  }
  if (!n) throw Error("No visible pixels in the image.");
  return {
    hueDegrees: ((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * 360,
    saturation: saturation / n,
    lightness: lightness / n,
  };
}

export async function inferColor(source: PhotoSource) {
  const bytes = await readFile(source.input);
  if (createHash("sha256").update(bytes).digest("hex") !== source.sourceSha256)
    throw Error("Source changed during export. Retry the export.");
  const rgba = await sharp(bytes, { animated: false })
    .toColourspace("srgb")
    .ensureAlpha()
    .raw()
    .toBuffer();
  return { ...weightedHsl(rgba), algorithm, sourceSha256: source.sourceSha256 };
}
