import fs from "node:fs";
import path from "node:path";
import { rm } from "node:fs/promises";

type Node = { type?: string; text?: string; children?: Node[]; content?: Node[]; attrs?: Record<string, unknown>; level?: number };
type Post = { id: string; title: string; content?: Node | Node[] };
const dataRoot = path.join(process.cwd(), "public", "data");
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]!));
const children = (node: Node) => node.content ?? node.children ?? [];
const text = (node: Node): string => typeof node.text === "string" ? node.text : children(node).map(text).join(" ");

function documentHtml(nodes: Node[]) {
  return nodes.map((node) => {
    const content = children(node).map(text).join(" ").trim();
    if (!content) return "";
    const level = node.type === "heading" ? Number(node.attrs?.level ?? node.level ?? 2) : 0;
    const blockId = typeof node.attrs?.blockId === "string" ? ` id="${escapeHtml(node.attrs.blockId)}"` : "";
    return level >= 1 && level <= 6
      ? `<h${level}${blockId}>${escapeHtml(content)}</h${level}>`
      : `<p${blockId}>${escapeHtml(content)}</p>`;
  }).join("\n");
}

async function main() {
  const pagefind = await import("pagefind");
  const summaries = JSON.parse(fs.readFileSync(path.join(dataRoot, "posts-index.json"), "utf8")) as Pick<Post, "id" | "title">[];
  const outputPath = path.join(process.cwd(), "public", "pagefind");
  await rm(outputPath, { recursive: true, force: true });
  const { index, errors } = await pagefind.createIndex({ forceLanguage: "ko" });
  if (!index || errors.length) throw new Error(errors.join("\n") || "Unable to create the Pagefind index.");
  for (const summary of summaries) {
    const post = JSON.parse(fs.readFileSync(path.join(dataRoot, "posts", `${summary.id}.json`), "utf8")) as Post;
    const document = post.content;
    const nodes = Array.isArray(document) ? document : document?.content ?? [];
    const result = await index.addHTMLFile({
      url: `/${post.id}/`,
      content: `
        <html lang="ko">
          <body data-pagefind-body>
            <h1>
              ${escapeHtml(post.title)}
            </h1>
            ${documentHtml(nodes)}
          </body>
        </html>`,
    });
    if (result.errors.length) throw new Error(result.errors.join("\n"));
  }
  const written = await index.writeFiles({ outputPath });
  await pagefind.close();
  if (written.errors.length) throw new Error(written.errors.join("\n"));
  console.log(`Indexed ${summaries.length} posts for Pagefind.`);
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
