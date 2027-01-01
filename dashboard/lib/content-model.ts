export type LegacyNode = {
  type?: string;
  text?: string;
  children?: LegacyNode[];
  component?: string;
  props?: Record<string, unknown>;
  [key: string]: unknown;
};

export type TextMark = {
  type:
    | "bold"
    | "italic"
    | "underline"
    | "strike"
    | "code"
    | "link"
    | "internalLink"
    | "footnoteReference"
    | "placeReference";
  attrs?: Record<string, string>;
};

export type EditorNode = {
  type: string;
  attrs?: Record<string, unknown>;
  content?: EditorNode[];
  text?: string;
  marks?: TextMark[];
};

export type Footnote = {
  id: string;
  text: string;
  url?: string;
  anchorBlockId?: string;
  position: number;
  legacyUnreferenced: boolean;
};

export type ConversionWarning = {
  code:
    | "legacy-inline-link"
    | "missing-place"
    | "unreferenced-footnote"
    | "read-only-component"
    | "unsupported-node";
  message: string;
  legacyIndex: number;
};

export type ConvertedDocument = {
  type: "doc";
  attrs: { contentVersion: 2 };
  content: EditorNode[];
  footnotes: Footnote[];
  warnings: ConversionWarning[];
};

function legacyNodes(input: unknown): LegacyNode[] {
  if (Array.isArray(input)) return input as LegacyNode[];
  if (
    input &&
    typeof input === "object" &&
    Array.isArray((input as { document?: unknown }).document)
  ) {
    return (input as { document: LegacyNode[] }).document;
  }
  return [];
}

function blockId(index: number, path = "") {
  return `legacy-block-${index}${path ? `-${path}` : ""}`;
}

function childText(node: LegacyNode | undefined) {
  return node?.children?.[0]?.text ?? "";
}

function textFrom(node: LegacyNode | undefined): string {
  if (!node) return "";
  if (typeof node.text === "string") return node.text;
  return (node.children ?? []).map(textFrom).join("");
}

function blockChildren(nodes: LegacyNode[] | undefined, index: number, path: string): EditorNode[] {
  const children = nodes ?? [];
  const blocks = children.flatMap((node, childIndex) => {
    const childPath = `${path}-${childIndex}`;
    if (node.type === "paragraph" || node.type === "list-item-content")
      return [paragraphFrom(node, index, childPath)];
    if (node.type === "heading")
      return [{ type: "heading", attrs: { blockId: blockId(index, childPath), level: node.level ?? 2 }, content: inlineNodes(node.children) }];
    if (node.type === "blockquote")
      return [{ type: "blockquote", attrs: { blockId: blockId(index, childPath) }, content: blockChildren(node.children, index, childPath) }];
    return node.children ? blockChildren(node.children, index, childPath) : [];
  });
  return blocks.length ? blocks : [{ type: "paragraph", attrs: { blockId: blockId(index, `${path}-empty`) }, content: [] }];
}

function componentNode(node: LegacyNode, index: number): EditorNode | null {
  const component = node.component;
  const children = node.children ?? [];
  const id = blockId(index);
  if (component === "codeBlock") {
    const code = children[1];
    const source = code?.children ? code.children.map(textFrom).join("\n") : textFrom(code);
    return { type: "codeBlock", attrs: { blockId: id }, content: source ? [{ type: "text", text: source }] : [] };
  }
  if (component === "quote") {
    const attribution = textFrom(children[1]);
    return { type: "quote", attrs: { blockId: id }, content: [...blockChildren(children[0]?.children, index, "quote"), { type: "quoteAttribution", content: attribution ? [{ type: "text", text: attribution }] : [] }] };
  }
  if (component === "notice") {
    const intent = node.props?.intent;
    return { type: "notice", attrs: { blockId: id, intent: intent === "warning" || intent === "error" || intent === "success" || intent === "explore" || intent === "question" ? intent : "info" }, content: blockChildren(children[0]?.children, index, "notice") };
  }
  if (component === "carousel") {
    const rawItems = Array.isArray(node.props?.items) ? node.props.items : [];
    return { type: "carousel", attrs: { blockId: id, items: rawItems.map((item, itemIndex) => {
      const value = item && typeof item === "object" ? item as Record<string, unknown> : {};
      return { id: String(value.id ?? `${id}-media-${itemIndex}`), alt: String(value.alt ?? ""), mediaId: String(value.mediaId ?? value.imageSrc ?? ""), type: ["image", "video", "audio"].includes(String(value.type)) ? value.type : "image", fit: value.fit === "hor" ? "hor" : "ver", isGif: Boolean(value.isGif) };
    }) } };
  }
  if (component === "iframe") {
    return { type: "embed", attrs: { blockId: id, src: textFrom(children[0]), title: "", aspectRatio: "video" } };
  }
  if (component === "componentPreview") {
    return { type: "componentPreview", attrs: { blockId: id, componentName: textFrom(children[0]) } };
  }
  return null;
}

function layoutNode(node: LegacyNode, index: number): EditorNode {
  const columns = Array.isArray(node.layout) && node.layout.every((value) => typeof value === "number") ? node.layout as number[] : [1, 1];
  const areas = node.children ?? [];
  return {
    type: "layout",
    attrs: { blockId: blockId(index), columns },
    content: (areas.length ? areas : [{ children: [] }]).map((area, areaIndex) => ({
      type: "layoutArea",
      attrs: { blockId: blockId(index, `area-${areaIndex}`) },
      content: blockChildren(area.children, index, `area-${areaIndex}`),
    })),
  };
}

function toMarks(node: LegacyNode): TextMark[] | undefined {
  const marks: TextMark[] = [];
  if (node.bold) marks.push({ type: "bold" });
  if (node.italic) marks.push({ type: "italic" });
  if (node.underline) marks.push({ type: "underline" });
  if (node.strikethrough) marks.push({ type: "strike" });
  if (node.code) marks.push({ type: "code" });

  if (node.type === "link") {
    marks.push({ type: "link", attrs: { href: String(node.href ?? "") } });
  }
  return marks.length ? marks : undefined;
}

function inlineNodes(nodes: LegacyNode[] | undefined): EditorNode[] {
  return (nodes ?? []).flatMap((node) => {
    if (node.type === "link") {
      const marks: TextMark[] = [
        { type: "link", attrs: { href: String(node.href ?? "") } },
      ];
      return (node.children ?? []).map((child) => ({
        type: "text",
        text: child.text ?? "",
        marks,
      }));
    }
    if (typeof node.text === "string") {
      return [{ type: "text", text: node.text, marks: toMarks(node) }];
    }
    return [];
  });
}

function paragraphFrom(node: LegacyNode, index: number, path = ""): EditorNode {
  return {
    type: "paragraph",
    attrs: {
      blockId: blockId(index, path),
      textAlign: node.textAlign ?? "start",
    },
    content: inlineNodes(node.children),
  };
}

function convertListItem(
  node: LegacyNode,
  index: number,
  path: string,
): EditorNode {
  return {
    type: "listItem",
    attrs: { blockId: blockId(index, path) },
    content: (node.children ?? []).flatMap((child, childIndex) => {
      const childPath = `${path}-${childIndex}`;
      if (child.type === "list-item-content" || child.type === "paragraph")
        return [paragraphFrom(child, index, childPath)];
      if (child.type === "unordered-list")
        return [convertList(child, index, childPath, "bulletList")];
      if (child.type === "ordered-list")
        return [convertList(child, index, childPath, "orderedList")];
      return [
        {
          type: "legacyNode",
          attrs: {
            blockId: blockId(index, childPath),
            originalType: child.type ?? "unknown",
            readOnly: true,
            raw: child,
          },
        },
      ];
    }),
  };
}

function convertList(
  node: LegacyNode,
  index: number,
  path: string,
  type: "bulletList" | "orderedList",
): EditorNode {
  return {
    type,
    attrs: {
      blockId: blockId(index, path),
      start: type === "orderedList" ? Number(node.start ?? 1) : undefined,
    },
    content: (node.children ?? []).map((child, childIndex) =>
      convertListItem(child, index, `${path}-${childIndex}`),
    ),
  };
}

function isTextBlock(node: EditorNode | undefined) {
  return (
    node?.type === "paragraph" ||
    node?.type === "heading" ||
    node?.type === "blockquote"
  );
}

function internalLinkNode(node: LegacyNode): EditorNode | null {
  const post = node.props?.post as
    { id?: string; label?: string; title?: string } | undefined;
  const text =
    childText(node.children?.[0]) || post?.label || post?.title || "Link";
  if (!post?.id) return null;
  return {
    type: "text",
    text,
    marks: [{ type: "internalLink", attrs: { targetPostId: post.id } }],
  };
}

/**
 * Converts Keystone Document JSON into the dashboard's version-2 shape without
 * writing to the database. The caller can show warnings before any migration.
 */
export function convertLegacyDocument(input: unknown): ConvertedDocument {
  const legacy = legacyNodes(input);
  const content: EditorNode[] = [];
  const footnotes: Footnote[] = [];
  const warnings: ConversionWarning[] = [];

  for (let index = 0; index < legacy.length; index += 1) {
    const node = legacy[index];

    if (node.type === "paragraph") {
      content.push(paragraphFrom(node, index));
      continue;
    }

    if (node.type === "heading") {
      content.push({
        type: "heading",
        attrs: { blockId: blockId(index), level: node.level ?? 2 },
        content: inlineNodes(node.children),
      });
      continue;
    }

    if (node.type === "unordered-list") {
      content.push(convertList(node, index, "list", "bulletList"));
      continue;
    }

    if (node.type === "ordered-list") {
      content.push(convertList(node, index, "list", "orderedList"));
      continue;
    }

    if (node.type === "blockquote") {
      content.push({
        type: "blockquote",
        attrs: { blockId: blockId(index) },
        content: (node.children ?? []).map((child, childIndex) =>
          paragraphFrom(child, index, `quote-${childIndex}`),
        ),
      });
      continue;
    }

    if (node.type === "divider") {
      content.push({
        type: "horizontalRule",
        attrs: { blockId: blockId(index) },
      });
      continue;
    }

    if (node.type === "layout") {
      content.push(layoutNode(node, index));
      continue;
    }

    if (node.type === "component-block") {
      const convertedComponent = componentNode(node, index);
      if (convertedComponent) {
        content.push(convertedComponent);
        continue;
      }
    }

    if (node.type === "component-block" && node.component === "internalLink") {
      const link = internalLinkNode(node);
      const previous = content.at(-1);
      if (link && previous?.type === "paragraph") {
        previous.content = [...(previous.content ?? []), link];
        const following = legacy[index + 1];
        if (following?.type === "paragraph") {
          previous.content = [...(previous.content ?? []), ...inlineNodes(following.children)];
          index += 1;
        }
      } else if (link) {
        content.push({
          type: "paragraph",
          attrs: { blockId: blockId(index) },
          content: [link],
        });
        warnings.push({
          code: "legacy-inline-link",
          legacyIndex: index,
          message: "This internal link has no preceding paragraph, so it is preserved in its own paragraph.",
        });
      } else {
        warnings.push({
          code: "legacy-inline-link",
          legacyIndex: index,
          message: "This internal link has no target post information.",
        });
      }
      continue;
    }

    if (node.type === "component-block" && node.component === "footnote") {
      const previous = [...content].reverse().find(isTextBlock);
      footnotes.push({
        id: `legacy-footnote-${index}`,
        text: childText(node.children?.[0]),
        url: childText(node.children?.[1]) || undefined,
        anchorBlockId: String(previous?.attrs?.blockId ?? ""),
        position: footnotes.length,
        legacyUnreferenced: true,
      });
      warnings.push({
        code: "unreferenced-footnote",
        legacyIndex: index,
        message:
          "This legacy footnote has no linked text range, so it is preserved as an unlinked footnote.",
      });
      continue;
    }

    if (node.type === "component-block" && node.component === "place") {
      const placeId = childText(node.children?.[0]);
      content.push({
        type: "place",
        attrs: { blockId: blockId(index), placeId: placeId || null },
      });
      if (!placeId) {
        warnings.push({
          code: "missing-place",
          legacyIndex: index,
          message: "The Place ID is empty.",
        });
      }
      continue;
    }

    const knownComponent =
      node.type === "component-block" || node.type === "layout";
    content.push({
      type: knownComponent ? "legacyNode" : "unsupportedLegacyNode",
      attrs: {
        blockId: blockId(index),
        originalType: node.type ?? "unknown",
        component: node.component,
        readOnly: true,
        raw: node,
      },
    });
    warnings.push({
      code: knownComponent ? "read-only-component" : "unsupported-node",
      legacyIndex: index,
      message: `${node.component ?? node.type ?? "Unknown node"} is currently preserved as read-only.`,
    });
  }

  return {
    type: "doc",
    attrs: { contentVersion: 2 },
    content,
    footnotes,
    warnings,
  };
}
