export type ContentErrorTarget =
  | { kind: "block"; blockId: string }
  | {
      kind: "mark";
      blockId?: string;
      mark: "link" | "internalLink" | "footnoteReference";
      attrs: Record<string, string>;
      occurrence: number;
    }
  | { kind: "content" };

export type ContentFieldError = {
  field: string;
  message: string;
  code?: string;
  target?: ContentErrorTarget;
};

type ContentMarkName = "link" | "internalLink" | "footnoteReference";

type DocumentNode = {
  type?: unknown;
  attrs?: Record<string, unknown>;
  marks?: unknown[];
  content?: unknown[];
};

export function markErrorTargets(
  value: unknown,
  markName: ContentMarkName,
  matches: (attrs: Record<string, unknown>) => boolean = () => true,
) {
  const results: ContentErrorTarget[] = [];
  const occurrences = new Map<string, number>();
  const visit = (node: unknown, parentBlockId?: string) => {
    if (Array.isArray(node)) return node.forEach((child) => visit(child, parentBlockId));
    if (!node || typeof node !== "object") return;
    const current = node as DocumentNode;
    const blockId = typeof current.attrs?.blockId === "string" ? current.attrs.blockId : parentBlockId;
    for (const mark of current.marks ?? []) {
      if (!mark || typeof mark !== "object") continue;
      const candidate = mark as { type?: unknown; attrs?: Record<string, unknown> };
      if (candidate.type !== markName || !matches(candidate.attrs ?? {})) continue;
      const attrs = Object.fromEntries(Object.entries(candidate.attrs ?? {}).filter(([, item]) => typeof item === "string")) as Record<string, string>;
      const key = `${blockId ?? ""}:${markName}:${JSON.stringify(attrs)}`;
      const occurrence = occurrences.get(key) ?? 0;
      occurrences.set(key, occurrence + 1);
      results.push({ kind: "mark", blockId, mark: markName, attrs, occurrence });
    }
    current.content?.forEach((child) => visit(child, blockId));
  };
  visit(value);
  return results;
}

export function blockErrorTargets(value: unknown, matches: (node: DocumentNode) => boolean) {
  const results: ContentErrorTarget[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const current = node as DocumentNode;
    const blockId = current.attrs?.blockId;
    if (typeof blockId === "string" && matches(current)) results.push({ kind: "block", blockId });
    current.content?.forEach(visit);
  };
  visit(value);
  return results;
}
