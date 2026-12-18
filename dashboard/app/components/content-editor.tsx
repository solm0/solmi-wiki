"use client";

import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/react";
import { useEffect, useRef, useState } from "react";
import { legacyBlockExtensions } from "./legacy-block-nodes";

type DocumentValue = {
  content?: unknown[];
  footnotes?: unknown[];
  warnings?: unknown[];
};

const editableNodeTypes = new Set([
  "paragraph",
  "heading",
  "bulletList",
  "orderedList",
  "listItem",
  "blockquote",
  "horizontalRule",
  "text",
  "codeBlock",
  "quote",
  "notice",
  "carousel",
  "embed",
  "componentPreview",
  "layout",
  "layoutArea",
]);
const editableMarks = new Set([
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "link",
  "subscript",
  "superscript",
]);

function editableDocument(value: DocumentValue) {
  const clean = (node: any): any | null => {
    if (!editableNodeTypes.has(node?.type)) return null;
    if (node.type === "text" && typeof node.text !== "string") return null;
    if (node.type === "text" && node.text.length === 0) return null;
    const content = Array.isArray(node.content)
      ? node.content.map(clean).filter(Boolean)
      : undefined;
    const marks = Array.isArray(node.marks)
      ? node.marks.filter((mark: any) => editableMarks.has(mark.type))
      : undefined;
    const attrs =
      node.type === "heading"
        ? { level: node.attrs?.level ?? 2, textAlign: node.attrs?.textAlign }
        : node.type === "paragraph"
          ? { textAlign: node.attrs?.textAlign }
          : node.type === "orderedList"
            ? { start: node.attrs?.start ?? 1 }
            : ["codeBlock", "quote", "notice", "carousel", "embed", "componentPreview", "layout", "layoutArea"].includes(node.type)
              ? node.attrs
              : undefined;
    return {
      type: node.type,
      ...(attrs ? { attrs } : {}),
      ...(content ? { content } : {}),
      ...(node.text ? { text: node.text } : {}),
      ...(marks?.length ? { marks } : {}),
    };
  };
  const content = (value.content ?? []).map(clean).filter(Boolean);
  return {
    type: "doc",
    content: content.length ? content : [{ type: "paragraph" }],
  };
}

export function ContentEditor({
  value,
  onChange,
  readOnly = false,
}: {
  value: object;
  onChange: (value: object) => void;
  readOnly?: boolean;
}) {
  const original = useRef(value as DocumentValue);
  const seeded = useRef(false);
  const readyForUserChanges = useRef(false);
  const [, setSelectionVersion] = useState(0);
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        link: false,
        underline: false,
        codeBlock: false,
      }),
      Underline,
      Subscript,
      Superscript,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Link.configure({ openOnClick: false }),
      Placeholder.configure({ placeholder: "Start writing…" }),
      ...legacyBlockExtensions,
    ],
    content: editableDocument(value as DocumentValue),
    editable: !readOnly,
    onSelectionUpdate: () => setSelectionVersion((version) => version + 1),
    onUpdate: ({ editor }) => {
      // Tiptap normalizes the initial document while it mounts. That is not a
      // user edit and must not mark the dashboard form as dirty.
      if (!readyForUserChanges.current) return;
      const json = editor.getJSON() as { content?: unknown[] };
      const legacy = (original.current.content ?? []).filter((node: any) =>
        ["legacyNode", "unsupportedLegacyNode", "legacyPlace"].includes(
          node.type,
        ),
      );
      onChange({
        type: "doc",
        attrs: { contentVersion: 2 },
        content: [...(json.content ?? []), ...legacy],
        footnotes: original.current.footnotes ?? [],
        warnings: original.current.warnings ?? [],
      });
    },
  });
  useEffect(() => {
    if (!editor || seeded.current) return;
    editor.commands.setContent(editableDocument(value as DocumentValue), {
      emitUpdate: false,
    });
    seeded.current = true;
    const frame = requestAnimationFrame(() => {
      readyForUserChanges.current = true;
    });
    return () => cancelAnimationFrame(frame);
  }, [editor, value]);
  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);
  if (!editor) return null;
  const button = (label: string, action: () => void, active = false) => (
    <button
      type="button"
      className={active ? "active" : ""}
      onMouseDown={(event) => {
        event.preventDefault();
        action();
      }}
    >
      {label}
    </button>
  );
  const legacy = (original.current.content ?? []).filter((node: any) =>
    ["legacyNode", "unsupportedLegacyNode", "legacyPlace"].includes(node.type),
  );
  const style = editor.isActive("heading", { level: 2 })
    ? "h2"
    : editor.isActive("heading", { level: 3 })
      ? "h3"
      : editor.isActive("heading", { level: 4 })
        ? "h4"
        : "paragraph";

  return (
    <div className="content-editor">
      {!readOnly && <div className="editor-tools" aria-label="Content editor toolbar">
        <select
          aria-label="Text style"
          value={style}
          onChange={(event) => {
            const value = event.target.value;
            if (value === "paragraph")
              editor.chain().focus().setParagraph().run();
            else
              editor
                .chain()
                .focus()
                .toggleHeading({ level: Number(value.slice(1)) as 2 | 3 | 4 })
                .run();
          }}
        >
          <option value="paragraph">Paragraph</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
          <option value="h4">Heading 4</option>
        </select>
        {button(
          "Bold",
          () => editor.chain().focus().toggleBold().run(),
          editor.isActive("bold"),
        )}
        {button(
          "Italic",
          () => editor.chain().focus().toggleItalic().run(),
          editor.isActive("italic"),
        )}
        {button(
          "Underline",
          () => editor.chain().focus().toggleUnderline().run(),
          editor.isActive("underline"),
        )}
        {button(
          "Strike",
          () => editor.chain().focus().toggleStrike().run(),
          editor.isActive("strike"),
        )}
        {button(
          "Code",
          () => editor.chain().focus().toggleCode().run(),
          editor.isActive("code"),
        )}
        {button(
          "Subscript",
          () => editor.chain().focus().toggleSubscript().run(),
          editor.isActive("subscript"),
        )}
        {button(
          "Superscript",
          () => editor.chain().focus().toggleSuperscript().run(),
          editor.isActive("superscript"),
        )}
        {button(
          "Bullet list",
          () => editor.chain().focus().toggleBulletList().run(),
          editor.isActive("bulletList"),
        )}
        {button(
          "Ordered list",
          () => editor.chain().focus().toggleOrderedList().run(),
          editor.isActive("orderedList"),
        )}
        {button(
          "Block quote",
          () => editor.chain().focus().toggleBlockquote().run(),
          editor.isActive("blockquote"),
        )}
        {button("Divider", () =>
          editor.chain().focus().setHorizontalRule().run(),
        )}
        <select
          aria-label="Text alignment"
          value={editor.getAttributes("paragraph").textAlign ?? "left"}
          onChange={(event) =>
            editor.chain().focus().setTextAlign(event.target.value).run()
          }
        >
          <option value="left">Align left</option>
          <option value="center">Align center</option>
          <option value="right">Align right</option>
        </select>
        {button(
          "Link",
          () => {
            const href = window.prompt("URL");
            if (href)
              editor
                .chain()
                .focus()
                .extendMarkRange("link")
                .setLink({ href })
                .run();
            else if (editor.isActive("link"))
              editor.chain().focus().unsetLink().run();
          },
          editor.isActive("link"),
        )}
        {button("Code block", () =>
          editor.chain().focus().insertContent({
            type: "codeBlock",
            attrs: { blockId: crypto.randomUUID() },
          }).run(),
        )}
        {button("Quote", () =>
          editor.chain().focus().insertContent({
            type: "quote",
            attrs: { blockId: crypto.randomUUID(), attribution: "" },
            content: [{ type: "paragraph" }],
          }).run(),
        )}
        {button("Notice", () =>
          editor.chain().focus().insertContent({
            type: "notice",
            attrs: { blockId: crypto.randomUUID(), intent: "info" },
            content: [{ type: "paragraph" }],
          }).run(),
        )}
        {button("Carousel", () =>
          editor.chain().focus().insertContent({ type: "carousel", attrs: { blockId: crypto.randomUUID(), items: [] } }).run(),
        )}
        {button("Embed", () =>
          editor.chain().focus().insertContent({ type: "embed", attrs: { blockId: crypto.randomUUID(), src: "", aspectRatio: "video" } }).run(),
        )}
        {button("Component preview", () =>
          editor.chain().focus().insertContent({ type: "componentPreview", attrs: { blockId: crypto.randomUUID(), componentName: "" } }).run(),
        )}
        {button("Layout", () =>
          editor.chain().focus().insertContent({ type: "layout", attrs: { blockId: crypto.randomUUID(), columns: [1, 1] }, content: [{ type: "layoutArea", attrs: { blockId: crypto.randomUUID() }, content: [{ type: "paragraph" }] }, { type: "layoutArea", attrs: { blockId: crypto.randomUUID() }, content: [{ type: "paragraph" }] }] }).run(),
        )}
      </div>}
      <EditorContent editor={editor} />
      {legacy.length > 0 && (
        <aside className="legacy-content">
          {legacy.length} legacy block{legacy.length === 1 ? " is" : "s are"} preserved as read-only.
        </aside>
      )}
    </div>
  );
}
