import type { RichTextNode } from "./type";
import { mergeInlineInternalLinks } from "./merge-inline-internal-link";

type Node = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: { type?: string; attrs?: Record<string, unknown> }[];
  content?: Node[];
};

type Footnote = { id?: string; text?: string; url?: string; anchorBlockId?: string; position?: number };

const mark = (node: Node, name: string) => node.marks?.find((item) => item.type === name);

let currentPostId = "";
function inline(node: Node): any {
  const text = node.text ?? "";
  const internal = mark(node, "internalLink");
  if (internal && (internal.attrs?.targetPostId || internal.attrs?.targetBlockId)) return {
    type: "internal-link",
    id: String(internal.attrs?.targetPostId || currentPostId),
    targetBlockId: typeof internal.attrs.targetBlockId === "string" ? internal.attrs.targetBlockId : undefined,
    children: [{ text }],
  };
  const external = mark(node, "link");
  const formatted = {
    text,
    bold: Boolean(mark(node, "bold")),
    italic: Boolean(mark(node, "italic")),
    underline: Boolean(mark(node, "underline")),
    strikethrough: Boolean(mark(node, "strike")),
    code: Boolean(mark(node, "code")),
    subscript: Boolean(mark(node, "subscript")),
    superscript: Boolean(mark(node, "superscript")) || Boolean(mark(node, "footnoteReference")),
  };
  return external?.attrs?.href
    ? { type: "link", href: String(external.attrs.href), children: [formatted] }
    : formatted;
}

function inlines(nodes: Node[] | undefined) {
  return (nodes ?? []).map(inline);
}

function textAlign(value: unknown) {
  if (value === "left") return "start";
  if (value === "right") return "end";
  return value === "center" ? "center" : undefined;
}

function blocks(nodes: Node[] | undefined): any[] {
  return (nodes ?? []).flatMap((node) => block(node).map((result) => ({ ...result, blockId: node.attrs?.blockId })));
}

function component(component: string, children: any[], props: Record<string, unknown> = {}) {
  return { type: "component-block", component, children, props };
}

function withLegacyPlaceBlockIds(nodes: RichTextNode[]): RichTextNode[] {
  let occurrence = 0;
  const visit = (node: any): any => {
    if (!node || typeof node !== "object") return node;
    const children = Array.isArray(node.children) ? node.children.map(visit) : node.children;
    if (node.type === "component-block" && node.component === "place") {
      return { ...node, children, props: { ...(node.props ?? {}), blockId: `legacy-place-${occurrence++}` } };
    }
    return { ...node, ...(children ? { children } : {}) };
  };
  return nodes.map(visit) as RichTextNode[];
}

function withLegacyBlockIds(nodes: RichTextNode[]): RichTextNode[] {
  return nodes.map((node: any, index) => {
    const id = `legacy-block-${index}`;
    const result = { ...node, blockId: node.type === 'unordered-list' || node.type === 'ordered-list' ? `${id}-list` : id };
    if (node.type === 'blockquote') result.children = (node.children ?? []).map((child: any, childIndex: number) => ({ ...child, blockId: `${id}-quote-${childIndex}` }));
    if (node.type === 'component-block' && (node.component === 'notice' || node.component === 'quote')) {
      result.children = (node.children ?? []).map((child: any, childIndex: number) => childIndex !== 0 ? child : { ...child, children: (child.children ?? []).map((block: any, blockIndex: number) => ({ ...block, blockId: `${id}-${node.component}-${blockIndex}` })) });
    }
    return result;
  });
}

function block(node: Node): any[] {
  switch (node.type) {
    case "paragraph":
      return [{ type: "paragraph", textAlign: textAlign(node.attrs?.textAlign), children: inlines(node.content) }];
    case "heading":
      return [{ type: "heading", level: Number(node.attrs?.level ?? 2), children: inlines(node.content) }];
    case "bulletList":
    case "orderedList":
      return [{
        type: node.type === "bulletList" ? "unordered-list" : "ordered-list",
        children: (node.content ?? []).map((item) => ({
          type: "list-item",
          children: (item.content ?? []).flatMap((child) => child.type === "paragraph"
            ? [{ type: "list-item-content", textAlign: textAlign(child.attrs?.textAlign), children: inlines(child.content) }]
            : block(child)),
        })),
      }];
    case "blockquote":
      return [{ type: "blockquote", children: blocks(node.content) }];
    case "horizontalRule":
      return [{ type: "divider", children: [{ text: "" }] }];
    case "place":
      return [{ type: "place", attrs: { blockId: String(node.attrs?.blockId ?? ""), placeId: node.attrs?.placeId ?? null } }];
    case "codeBlock":
      return [component("codeBlock", [{ type: "component-block-prop", children: [{ type: "paragraph", children: [{ text: (node.content ?? []).map((item) => item.text ?? "").join("") }] }] }])];
    case "mermaid":
      return [component("mermaid", [{ type: "component-inline-prop", children: [{ text: (node.content ?? []).map((item) => item.text ?? "").join("") }] }])];
    case "latex":
      return [component("latex", [{ type: "component-inline-prop", children: [{ text: (node.content ?? []).map((item) => item.text ?? "").join("") }] }])];
    case "notice":
      return [component("notice", [{ type: "component-block-prop", children: blocks(node.content) }], { intent: node.attrs?.intent ?? "info" })];
    case "quote": {
      const body = (node.content ?? []).filter((child) => child.type !== "quoteAttribution");
      const attribution = (node.content ?? []).find((child) => child.type === "quoteAttribution");
      return [component("quote", [
        { type: "component-block-prop", children: blocks(body) },
        { type: "component-inline-prop", children: [{ text: (attribution?.content ?? []).map((item) => item.text ?? "").join("") }] },
      ])];
    }
    case "carousel":
      return [component("carousel", [], { items: Array.isArray(node.attrs?.items) ? node.attrs.items : [] })];
    case "embed":
      return [component("iframe", [{ type: "component-inline-prop", children: [{ text: String(node.attrs?.src ?? "") }] }])];
    case "componentPreview":
      return [component("componentPreview", [{ type: "component-inline-prop", children: [{ text: String(node.attrs?.componentName ?? "") }] }])];
    case "layout": {
      const areas = (node.content ?? []).filter((child) => child.type === "layoutArea");
      return [{ type: "layout", layout: Array.isArray(node.attrs?.columns) ? node.attrs.columns : [1, 1], children: areas.map((area) => ({ type: "layout-area", children: blocks(area.content) })) }];
    }
    // Legacy nodes intentionally remain in the v2 document without conversion.
    case "legacyNode":
    case "unsupportedLegacyNode":
      return Array.isArray(node.attrs?.legacy) ? node.attrs.legacy : [];
    default:
      return [];
  }
}

/** Converts dashboard TipTap JSON to the existing public Content contract. */
export function publicDocument(content: unknown, version: number, postId = ""): RichTextNode[] {
  // Only legacy v1 documents use component-block internal links that must be
  // folded into their adjacent paragraph for the public renderer.
  if (version !== 2)
    return Array.isArray(content) ? withLegacyPlaceBlockIds(mergeInlineInternalLinks(withLegacyBlockIds(content as RichTextNode[]))) : [];
  if (Array.isArray(content)) return content as RichTextNode[];
  if (!content || typeof content !== "object") return [];
  currentPostId = postId;
  const document = content as { content?: Node[]; footnotes?: Footnote[] };
  const footnotes = new Map((document.footnotes ?? []).filter((item) => item.id).map((item) => [item.id!, item]));
  const result: any[] = [];
  for (const node of document.content ?? []) {
    const converted = blocks([node]);
    result.push(...converted);
    const blockId = typeof node.attrs?.blockId === "string" ? node.attrs.blockId : undefined;
    if (!blockId) continue;
    for (const footnote of footnotes.values()) {
      if (footnote.anchorBlockId !== blockId) continue;
      result.push(component("footnote", [
        { type: "component-inline-prop", children: [{ text: footnote.text ?? "" }] },
        { type: "component-inline-prop", children: [{ text: footnote.url ?? "" }] },
      ]));
    }
  }
  return result as RichTextNode[];
}
