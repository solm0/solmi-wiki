import { Extension, Mark } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";

const blockNodes = new Set([
  "paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "horizontalRule",
]);

export const InternalLink = Mark.create({
  name: "internalLink",
  inclusive: false,
  addAttributes() {
    return {
      targetPostId: { default: null, parseHTML: (element) => element.getAttribute("data-target-post-id") },
      targetBlockId: { default: null, parseHTML: (element) => element.getAttribute("data-target-block-id") },
    };
  },
  parseHTML() { return [{ tag: "a[data-internal-link]" }]; },
  renderHTML({ HTMLAttributes }) {
    return ["a", { ...HTMLAttributes, "data-internal-link": "true", class: "internal-link-mark" }, 0];
  },
});

export const FootnoteReference = Mark.create({
  name: "footnoteReference",
  inclusive: false,
  addAttributes() {
    return {
      footnoteId: { default: null, parseHTML: (element) => element.getAttribute("data-footnote-id") },
    };
  },
  parseHTML() { return [{ tag: "span[data-footnote-reference]" }]; },
  renderHTML({ HTMLAttributes }) {
    return ["span", { ...HTMLAttributes, "data-footnote-reference": "true", class: "footnote-reference-mark" }, 0];
  },
});

export const blockIds = Extension.create({
  name: "blockIds",
  addGlobalAttributes() {
    return [{
      types: [...blockNodes],
      attributes: { blockId: { default: null } },
    }];
  },
  addProseMirrorPlugins() {
    return [new Plugin({
      key: new PluginKey("blockIds"),
      appendTransaction: (transactions, _oldState, state) => {
        if (!transactions.some((transaction) => transaction.docChanged)) return null;
        const transaction = state.tr;
        const seen = new Set<string>();
        state.doc.descendants((node, position) => {
          if (!blockNodes.has(node.type.name)) return;
          const blockId = typeof node.attrs.blockId === "string" ? node.attrs.blockId : "";
          if (blockId && !seen.has(blockId)) {
            seen.add(blockId);
            return;
          }
          const nextBlockId = crypto.randomUUID();
          seen.add(nextBlockId);
          transaction.setNodeMarkup(position, undefined, { ...node.attrs, blockId: nextBlockId });
        });
        return transaction.docChanged ? transaction : null;
      },
    })];
  },
});
