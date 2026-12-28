export type DocumentNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: unknown[];
  content?: DocumentNode[];
};

export type InternalLinkTarget = {
  targetPostId?: string;
  targetBlockId?: string;
};

export type LinkableBlock = {
  id: string;
  type: string;
  label: string;
  level?: number;
};

const linkableTypes = new Set([
  "paragraph", "heading", "bulletList", "orderedList", "blockquote",
  "horizontalRule", "codeBlock", "mermaid", "latex", "quote", "notice", "carousel", "embed",
  "componentPreview", "layout",
]);

function text(node: DocumentNode): string {
  if (typeof node.text === "string") return node.text;
  return (node.content ?? []).map(text).join(" ").replace(/\s+/g, " ").trim();
}

export function linkableBlocks(value: unknown, options: { includeNestedList?: boolean } = {}): LinkableBlock[] {
  const blocks: LinkableBlock[] = [];
  const visit = (node: unknown, insideLayout = false, insideList = false) => {
    if (Array.isArray(node)) return node.forEach((child) => visit(child, insideLayout, insideList));
    if (!node || typeof node !== "object") return;
    const current = node as DocumentNode;
    const id = typeof current.attrs?.blockId === "string" ? current.attrs.blockId : "";
    const isLayout = current.type === "layout";
    if (!insideLayout && (!insideList || options.includeNestedList) && id && current.type && linkableTypes.has(current.type)) {
      const level = current.type === "heading" ? Number(current.attrs?.level ?? 2) : undefined;
      const fallback = current.type === "heading" ? `Heading ${level}` : current.type.replace(/([A-Z])/g, " $1");
      blocks.push({ id, type: current.type, level, label: text(current) || fallback });
    }
    (current.content ?? []).forEach((child) => visit(child, insideLayout || isLayout, insideList || current.type === "bulletList" || current.type === "orderedList"));
  };
  visit(value);
  return blocks;
}

export function internalLinkTargets(value: unknown): InternalLinkTarget[] {
  const targets: InternalLinkTarget[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const current = node as DocumentNode;
    // v1 stores internal links as a standalone component block, whereas v2
    // stores them as an inline mark. Keep both forms in the graph export until
    // every published document has been migrated.
    const legacy = current as DocumentNode & {
      component?: unknown;
      props?: { post?: { id?: unknown }; targetPostId?: unknown; targetBlockId?: unknown };
    };
    if (legacy.type === "component-block" && legacy.component === "internalLink") {
      const post = legacy.props?.post?.id ?? legacy.props?.targetPostId;
      const block = legacy.props?.targetBlockId;
      targets.push({
        ...(typeof post === "string" && post ? { targetPostId: post } : {}),
        ...(typeof block === "string" && block ? { targetBlockId: block } : {}),
      });
    }
    for (const mark of current.marks ?? []) {
      if (!mark || typeof mark !== "object") continue;
      const candidate = mark as { type?: unknown; attrs?: Record<string, unknown> };
      if (candidate.type !== "internalLink") continue;
      const post = candidate.attrs?.targetPostId;
      const block = candidate.attrs?.targetBlockId;
      targets.push({
        ...(typeof post === "string" && post ? { targetPostId: post } : {}),
        ...(typeof block === "string" && block ? { targetBlockId: block } : {}),
      });
    }
    (current.content ?? []).forEach(visit);
  };
  visit(value);
  return targets;
}
