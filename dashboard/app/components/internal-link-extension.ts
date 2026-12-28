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
      targetPostId: { default: null, parseHTML: (element) => element.getAttribute("data-target-post-id"), renderHTML: (attrs) => attrs.targetPostId ? { "data-target-post-id": attrs.targetPostId } : {} },
      targetBlockId: { default: null, parseHTML: (element) => element.getAttribute("data-target-block-id"), renderHTML: (attrs) => attrs.targetBlockId ? { "data-target-block-id": attrs.targetBlockId } : {} },
    };
  },
  parseHTML() { return [{ tag: "a[data-internal-link]" }]; },
  renderHTML({ HTMLAttributes }) {
    return ["a", { ...HTMLAttributes, "data-internal-link": "true", class: "internal-link-mark" }, 0];
  },
  addProseMirrorPlugins() {
    return [new Plugin({ appendTransaction(transactions, _oldState, state) {
      if (!transactions.some((transaction) => transaction.getMeta("uiEvent") === "paste")) return null;
      const transaction = state.tr;
      state.doc.descendants((node, position) => {
        if (!node.isText) return;
        for (const mark of node.marks) if (mark.type.name === "internalLink" && !mark.attrs.targetPostId && !mark.attrs.targetBlockId)
          transaction.removeMark(position, position + node.nodeSize, mark);
      });
      return transaction.docChanged ? transaction : null;
    } })];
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
          const $position = state.doc.resolve(position);
          for (let depth = $position.depth; depth > 0; depth--) {
            if (["bulletList", "orderedList"].includes($position.node(depth).type.name)) return;
          }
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
