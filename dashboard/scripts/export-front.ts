import { execFile } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { lock } from "proper-lockfile";
import { exportPublicData } from "./export-public-data";
import { verifyMedia } from "./media-verify";

async function indexSearch() {
  const { stdout } = await promisify(execFile)("npm", ["run", "index:search"], {
    cwd: "../front",
  });
  process.stdout.write(stdout);
}

export async function exportFront(
  mode: "export" | "watch",
  root = path.resolve("../front/public"),
  generate = exportPublicData,
  index = indexSearch,
) {
  // Keep the watcher from replacing the posts while a full export checks references.
  await mkdir(root, { recursive: true });
  const release = await lock(root, {
    lockfilePath: path.join(root, "..", ".next-media-export.lock"),
    stale: 60000,
    retries: { retries: 60, minTimeout: 1000, maxTimeout: 1000 },
  });
  try {
    await generate();
    await index();
    if (mode === "export") await verifyMedia(root, true);
  } finally {
    await release();
  }
}

if (process.argv[1]?.endsWith("export-front.ts")) {
  exportFront("export").catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
