"use client";

import { Extension, InputRule } from "@tiptap/core";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import StarterKit from "@tiptap/starter-kit";
import { EditorContent, useEditor } from "@tiptap/react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Asterisk, AlignCenter, AlignLeft, AlignRight, Bold, BracesSigma, ChevronDown, Code2, DiagramFlowHorizontal, Expand, FileSymlink, GripHorizontal, Heading, Italic, Link as LinkIcon, Link2Off, List, ListOrdered, Minimize2, Quote, Strikethrough, Subscript as SubscriptIcon, Superscript as SuperscriptIcon, Underline as UnderlineIcon } from "lucide-react";
import { type FocusEvent, type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { isValidUrl } from "@/lib/editor-validation";
import { linkableBlocks, type LinkableBlock } from "@/lib/internal-links";
import { legacyBlockExtensions } from "./legacy-block-nodes";
import { blockIds, FootnoteReference, InternalLink } from "./internal-link-extension";
import { PostCombobox } from "./post-combobox";
import { ComboboxDropdown, SingleCombobox, type EnhancedComboboxOption } from "./single-combobox";
import { ContentModal } from "./content-modal";
import { EditorSlashMenu, matchingSlashCommands, type SlashCommand, type SlashPopover } from "./editor-slash-menu";
import { EditorMoreMenu } from "./editor-more-menu";
import type { ContentFieldError, ContentErrorTarget } from "@/lib/content-errors";

type DocumentValue = {
  content?: unknown[];
  footnotes?: unknown[];
  warnings?: unknown[];
};

type Footnote = { id: string; text: string; url?: string; position: number; legacyUnreferenced?: boolean; anchorBlockId?: string };

type LinkPopover = {
  href: string;
  position: { left: number; top: number };
  existing: boolean;
};
type InternalLinkPopover = {
  position: { left: number; top: number };
  sourceBlockId?: string;
  targetPostId?: string;
  targetBlockId?: string;
  existing: boolean;
  insertion?: { from: number; to: number; postTitle?: string };
};
type FootnotePopover = {
  position: { left: number; top: number };
  footnoteId?: string;
  existing: boolean;
};

type TemporarySelection = { from: number; to: number } | null;
const editorFormatting = Extension.create({
  name: "editorFormatting",
  addKeyboardShortcuts() {
    return {
      "Mod-Shift-s": () => this.editor.commands.toggleStrike(),
      "Mod-e": () => this.editor.commands.toggleCode(),
      "Mod-Alt-0": () => this.editor.commands.setParagraph(),
      "Mod-Alt-1": () => this.editor.commands.toggleHeading({ level: 2 }),
      "Mod-Alt-2": () => this.editor.commands.toggleHeading({ level: 3 }),
      "Mod-Alt-3": () => this.editor.commands.toggleHeading({ level: 4 }),
    };
  },
  addInputRules() {
    return [new InputRule({ find: /(←>|<->|->|<-)$/, handler: ({ state, range, match }) => {
      if (state.selection.$from.parent.type.spec.code || state.selection.$from.marks().some(mark => mark.type.spec.code)) return null;
      state.tr.insertText(({ "←>": "↔", "<->": "↔", "->": "→", "<-": "←" } as Record<string, string>)[match[0]], range.from, range.to);
    } })];
  },
});
const shortcutLabels: Record<string, string> = { bold: "⌘ B", italic: "⌘ I", underline: "⌘ U", strike: "⌘ ⇧ S", code: "⌘ E", link: "⌘ K" };
const temporaryLinkSelectionKey = new PluginKey<TemporarySelection>(
  "temporaryLinkSelection",
);
const temporaryLinkSelection = Extension.create({
  name: "temporaryLinkSelection",
  addProseMirrorPlugins() {
    return [
      new Plugin<TemporarySelection>({
        key: temporaryLinkSelectionKey,
        state: {
          init: () => null,
          apply(transaction, selection) {
            const next = transaction.getMeta(temporaryLinkSelectionKey);
            if (next !== undefined) return next;
            return selection
              ? {
                  from: transaction.mapping.map(selection.from),
                  to: transaction.mapping.map(selection.to),
                }
              : null;
          },
        },
        props: {
          decorations(state) {
            const selection = temporaryLinkSelectionKey.getState(state);
            return selection && selection.from < selection.to
              ? DecorationSet.create(state.doc, [
                  Decoration.inline(selection.from, selection.to, {
                    class: "link-popover-selection",
                  }),
                ])
              : null;
          },
        },
      }),
    ];
  },
});

function linkActions(postId: string | undefined, navigate: (href: string) => void) {
  return Extension.create({ name: "linkActions", addProseMirrorPlugins() {
    return [new Plugin({ props: { decorations(state) {
      const decorations: Decoration[] = [];
      state.doc.descendants((node, pos) => {
        if (!node.isText) return;
        const mark = node.marks.find((item) => item.type.name === "link" || item.type.name === "internalLink");
        if (!mark) return;
        const end = pos + node.nodeSize;
        const next = state.doc.resolve(end).nodeAfter;
        if (next?.isText && next.marks.some((item) => item.eq(mark))) return;
        decorations.push(Decoration.widget(end, () => {
          const button = document.createElement("button");
          button.type = "button"; button.className = "editor-link-action"; button.contentEditable = "false";
          const internal = mark.type.name === "internalLink";
          button.setAttribute("aria-label", internal ? "Open linked post" : "Open link in new window");
          const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", "14"); svg.setAttribute("height", "14"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor"); svg.setAttribute("stroke-width", "2"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
          const paths = internal ? ["m10 18 3-3-3-3", "M14 2v4a2 2 0 0 0 2 2h4", "M4 11V4a2 2 0 0 1 2-2h9l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h7"] : ["M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71", "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"];
          for (const d of paths) { const path = document.createElementNS("http://www.w3.org/2000/svg", "path"); path.setAttribute("d", d); svg.append(path); }
          button.append(svg);
          button.onmousedown = (event) => event.preventDefault();
          button.onclick = (event) => { event.preventDefault(); event.stopPropagation(); if (internal) { const target = mark.attrs.targetPostId; if (target && target !== postId) navigate(`/posts/${encodeURIComponent(target)}`); } else if (isValidUrl(String(mark.attrs.href ?? ""))) window.open(mark.attrs.href, "_blank", "noopener,noreferrer"); };
          return button;
        }, { side: 1, stopEvent: () => true }));
      });
      return DecorationSet.create(state.doc, decorations);
    } } })];
  } });
}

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
  "mermaid",
  "latex",
  "quote",
  "quoteAttribution",
  "notice",
  "carousel",
  "embed",
  "componentPreview",
  "place",
  "layout",
  "layoutArea",
]);
const blockNodeTypes = new Set([
  "paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "horizontalRule",
  "codeBlock", "mermaid", "latex", "quote", "quoteAttribution", "notice", "carousel", "embed", "componentPreview", "place", "layout", "layoutArea",
]);
const editableMarks = new Set([
  "bold",
  "italic",
  "underline",
  "strike",
  "code",
  "link",
  "internalLink",
  "footnoteReference",
  "subscript",
  "superscript",
]);

const toolbarIcons: Record<string, ReactNode> = {
  bold: <Bold strokeWidth={2.5} />, italic: <Italic />, underline: <UnderlineIcon />,
  strike: <Strikethrough />, code: <Code2 />, subscript: <SubscriptIcon />,
  superscript: <SuperscriptIcon />, "bullet list": <List />,
  "ordered list": <ListOrdered />, "block quote": <Quote />, link: <LinkIcon />,
  "align left": <AlignLeft />, "align center": <AlignCenter />, "align right": <AlignRight />,
  heading: <Heading />,
  "internal link": <FileSymlink />,
  footnote: <Asterisk />,
  mermaid: <DiagramFlowHorizontal />,
  latex: <BracesSigma />,
};

function footnoteReferenceCounts(value: unknown, counts = new Map<string, number>()) {
  if (Array.isArray(value)) value.forEach((item) => footnoteReferenceCounts(item, counts));
  else if (value && typeof value === "object") {
    const node = value as { marks?: unknown; content?: unknown };
    if (Array.isArray(node.marks)) for (const mark of node.marks as any[])
      if (mark?.type === "footnoteReference" && typeof mark.attrs?.footnoteId === "string")
        counts.set(mark.attrs.footnoteId, (counts.get(mark.attrs.footnoteId) ?? 0) + 1);
    footnoteReferenceCounts(node.content, counts);
  }
  return counts;
}

function FootnoteModal({ onClose, onCreate }: { onClose: () => void; onCreate: (footnote: Footnote) => void }) {
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState<{ text?: string; url?: string }>({});
  const create = () => {
    const nextText = text.trim();
    const nextUrl = url.trim();
    const nextErrors = {
      text: !nextText && !nextUrl ? "Enter footnote text or a link." : undefined,
      url: nextUrl && !isValidUrl(nextUrl) ? "Enter a valid URL." : undefined,
    };
    setErrors(nextErrors);
    if (nextErrors.text || nextErrors.url) return;
    onCreate({ id: crypto.randomUUID(), text: nextText, ...(nextUrl ? { url: nextUrl } : {}), position: 0, legacyUnreferenced: false });
  };
  return <ContentModal label="Create footnote" className="footnote-modal" onClose={onClose}><h2>Create footnote</h2><label className="field"><span>Text</span><input autoFocus value={text} onChange={(event) => setText(event.target.value)} aria-invalid={Boolean(errors.text)} />{errors.text && <small className="field-error">{errors.text}</small>}</label><label className="field"><span>Link</span><input type="url" placeholder="https://" value={url} onChange={(event) => setUrl(event.target.value)} aria-invalid={Boolean(errors.url)} />{errors.url && <small className="field-error">{errors.url}</small>}</label><div className="place-modal-actions"><span /><button type="button" onClick={onClose}>Cancel</button><button type="button" className="save" onClick={create}>Create and link</button></div></ContentModal>;
}

function editableDocument(value: DocumentValue) {
  const clean = (node: any, insideList = false): any | null => {
    if (node?.type === "legacyPlace") {
      return {
        type: "place",
        attrs: { blockId: node.attrs?.blockId ?? crypto.randomUUID(), placeId: node.attrs?.placeId ?? null },
      };
    }
    if (!editableNodeTypes.has(node?.type)) return null;
    if (node.type === "text" && typeof node.text !== "string") return null;
    if (node.type === "text" && node.text.length === 0) return null;
    let content = Array.isArray(node.content)
      ? node.content.map((child: any) => clean(child, insideList || node.type === "bulletList" || node.type === "orderedList")).filter(Boolean)
      : undefined;
    if (node.type === "quote") {
      const attribution = content?.find((child: any) => child.type === "quoteAttribution");
      if (!attribution) (content ??= []).push({ type: "quoteAttribution", content: node.attrs?.attribution ? [{ type: "text", text: String(node.attrs.attribution) }] : [] });
    }
    const marks = Array.isArray(node.marks)
      ? node.marks.filter((mark: any) => editableMarks.has(mark.type))
      : undefined;
    const preservedBlockId = typeof node.attrs?.blockId === "string" && node.attrs.blockId
      ? node.attrs.blockId
      : blockNodeTypes.has(node.type) && !insideList ? crypto.randomUUID() : null;
    const attrs =
      node.type === "heading"
        ? { blockId: preservedBlockId, level: node.attrs?.level ?? 2, textAlign: node.attrs?.textAlign }
        : node.type === "paragraph"
          ? { blockId: preservedBlockId, textAlign: node.attrs?.textAlign }
          : node.type === "orderedList"
            ? { blockId: preservedBlockId, start: node.attrs?.start ?? 1 }
            : ["bulletList", "listItem", "blockquote", "horizontalRule"].includes(node.type)
              ? { blockId: preservedBlockId }
            : ["codeBlock", "mermaid", "latex", "notice", "carousel", "embed", "componentPreview", "place", "layout", "layoutArea"].includes(node.type)
              ? { ...node.attrs, blockId: preservedBlockId }
              : node.type === "quote"
                ? { blockId: preservedBlockId }
              : undefined;
    return {
      type: node.type,
      ...(attrs ? { attrs } : {}),
      ...(content ? { content } : {}),
      ...(node.text ? { text: node.text } : {}),
      ...(marks?.length ? { marks } : {}),
    };
  };
  const content = (value.content ?? []).map((node) => clean(node)).filter(Boolean);
  return {
    type: "doc",
    content: content.length ? content : [{ type: "paragraph" }],
  };
}

function hasInvalidDocumentLink(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasInvalidDocumentLink);
  if (!value || typeof value !== "object") return false;
  const node = value as { marks?: unknown; content?: unknown };
  if (
    Array.isArray(node.marks) &&
    node.marks.some(
      (mark: any) => mark?.type === "link" && !isValidUrl(String(mark.attrs?.href ?? "")),
    )
  )
    return true;
  return hasInvalidDocumentLink(node.content);
}

export function ContentEditor({
  value,
  onChange,
  onValidationChange,
  postId,
  postTitle,
  onNavigate,
  readOnly = false,
  validationErrors = [],
}: {
  value: object;
  onChange: (value: object) => void;
  onValidationChange?: (message?: string) => void;
  postId?: string;
  postTitle?: string;
  onNavigate: (href: string) => void;
  readOnly?: boolean;
  validationErrors?: ContentFieldError[];
}) {
  const original = useRef(value as DocumentValue);
  const navigateRef = useRef(onNavigate);
  navigateRef.current = onNavigate;
  const seeded = useRef(false);
  const readyForUserChanges = useRef(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const contentScrollRef = useRef<HTMLDivElement>(null);
  const [, setSelectionVersion] = useState(0);
  const [linkPopover, setLinkPopover] = useState<LinkPopover | null>(null);
  const [internalLinkPopover, setInternalLinkPopover] = useState<InternalLinkPopover | null>(null);
  const [footnotePopover, setFootnotePopover] = useState<FootnotePopover | null>(null);
  const [showFootnoteModal, setShowFootnoteModal] = useState(false);
  const [footnotes, setFootnotes] = useState<Footnote[]>(() => Array.isArray((value as DocumentValue).footnotes) ? (value as DocumentValue).footnotes as Footnote[] : []);
  const footnotesRef = useRef(footnotes);
  const [showAllBlocks, setShowAllBlocks] = useState(false);
  const [remoteBlocks, setRemoteBlocks] = useState<LinkableBlock[]>([]);
  const [toolbarMenu, setToolbarMenu] = useState<"heading" | "list" | "align" | "more" | null>(null);
  const [toolbarMenuPosition, setToolbarMenuPosition] = useState<{ left: number; top: number } | null>(null);
  const [toolbarTooltip, setToolbarTooltip] = useState<{ label: string; left: number; top: number } | null>(null);
  const [slashPopover, setSlashPopover] = useState<SlashPopover | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [contentHeight, setContentHeight] = useState<number>();
  const [scrollVersion, setScrollVersion] = useState(0);
  const [hasInvalidLink, setHasInvalidLink] = useState(() =>
    hasInvalidDocumentLink(value),
  );
  const [activeValidationError, setActiveValidationError] = useState(0);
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
      InternalLink,
      FootnoteReference,
      blockIds,
      Placeholder.configure({ placeholder: "Start writing…" }),
      temporaryLinkSelection,
      linkActions(postId, (href) => navigateRef.current(href)),
      editorFormatting,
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
      const invalidLink = hasInvalidDocumentLink(json);
      setHasInvalidLink(invalidLink);
      onValidationChange?.(invalidLink ? "Enter a valid URL." : undefined);
      const legacy = (original.current.content ?? []).filter((node: any) =>
        ["legacyNode", "unsupportedLegacyNode"].includes(
          node.type,
        ),
      );
      onChange({
        type: "doc",
        attrs: { contentVersion: 2 },
        content: [...(json.content ?? []), ...legacy],
        footnotes: footnotesRef.current,
        warnings: original.current.warnings ?? [],
      });
      const { $from, from } = editor.state.selection;
      const before = $from.parent.textBetween(0, $from.parentOffset, "\n", "\n");
      const match = before.match(/\/([^\s/]*)$/);
      if (match) {
        const coords = editor.view.coordsAtPos(from);
        setSlashPopover({ query: match[1].toLowerCase(), from: from - match[0].length, position: { left: Math.max(12, coords.left), top: coords.bottom + 8 } });
      } else setSlashPopover(null);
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
    if (!editor) return;
    const createCarouselAtDrop = (event: Event) => {
      const detail = (event as CustomEvent<{ sourceBlockId?: string; item?: Record<string, unknown>; clientX?: number; clientY?: number }>).detail;
      if (!detail?.sourceBlockId || !detail.item?.id || detail.clientX === undefined || detail.clientY === undefined) return;
      const target = document.elementFromPoint(detail.clientX, detail.clientY);
      if (!target || !editor.view.dom.contains(target) || target.closest(".block-carousel")) return;
      const position = editor.view.posAtCoords({ left: detail.clientX, top: detail.clientY })?.pos ?? editor.state.selection.from;
      editor.chain().focus().insertContentAt(position, { type: "carousel", attrs: { blockId: crypto.randomUUID(), items: [detail.item] } }).run();
      window.dispatchEvent(new CustomEvent("solmi:carousel-media-transfer", { detail: { sourceBlockId: detail.sourceBlockId, item: detail.item } }));
    };
    window.addEventListener("solmi:carousel-media-drop", createCarouselAtDrop);
    return () => window.removeEventListener("solmi:carousel-media-drop", createCarouselAtDrop);
  }, [editor]);
  useEffect(() => {
    const scrollArea = contentScrollRef.current;
    if (!scrollArea) return;
    const update = () => setScrollVersion((version) => version + 1);
    scrollArea.addEventListener("scroll", update, { passive: true });
    return () => scrollArea.removeEventListener("scroll", update);
  }, [editor]);
  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);
  useEffect(() => {
    if (!linkPopover) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (!popoverRef.current?.contains(event.target as Node)) saveLink();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  // saveLink deliberately reads the current editor selection when dismissal occurs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkPopover]);
  useEffect(() => {
    if (!internalLinkPopover?.targetPostId) {
      setRemoteBlocks([]);
      return;
    }
    let active = true;
    fetch(`/api/items/posts/${internalLinkPopover.targetPostId}`)
      .then((response) => response.ok ? response.json() : null)
      .then((result) => {
        if (active) setRemoteBlocks(linkableBlocks(result?.item?.content));
      })
      .catch(() => { if (active) setRemoteBlocks([]); });
    return () => { active = false; };
  }, [internalLinkPopover?.targetPostId]);
  useEffect(() => {
    if (!internalLinkPopover) return;
    const close = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest(".internal-link-popover, .internal-link-button")) closeInternalLinkPopover();
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  // closeInternalLinkPopover reads the active editor selection on dismissal.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [internalLinkPopover]);
  useEffect(() => {
    if (!footnotePopover || showFootnoteModal) return;
    const close = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest(".footnote-popover, .footnote-button")) closeFootnotePopover();
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  // closeFootnotePopover reads the active editor selection when dismissal occurs.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [footnotePopover, showFootnoteModal]);
  useEffect(() => {
    const closeMenus = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest(".toolbar-menu")) {
        setToolbarMenu(null);
        setToolbarMenuPosition(null);
      }
    };
    document.addEventListener("pointerdown", closeMenus);
    return () => document.removeEventListener("pointerdown", closeMenus);
  }, []);
  useEffect(() => {
    setActiveValidationError((current) => Math.min(current, Math.max(validationErrors.length - 1, 0)));
  }, [validationErrors.length]);
  useEffect(() => {
    if (!editor) return;
    const target = validationErrors[activeValidationError]?.target;
    if (!target || target.kind === "content") return;
    let position: number | undefined;
    let occurrence = 0;
    editor.state.doc.descendants((node, currentPosition) => {
      if (position !== undefined) return false;
      if (target.kind === "block" && node.attrs.blockId === target.blockId) { position = currentPosition; return false; }
      if (target.kind === "mark" && node.isText) {
        const $position = editor.state.doc.resolve(currentPosition);
        const blockId = Array.from({ length: $position.depth }, (_, index) => $position.node($position.depth - index).attrs.blockId).find((id) => typeof id === "string");
        for (const mark of node.marks) {
          if (mark.type.name !== target.mark || (target.blockId && blockId !== target.blockId)) continue;
          if (!Object.entries(target.attrs).every(([key, value]) => mark.attrs[key] === value)) continue;
          if (occurrence++ !== target.occurrence) continue;
          position = currentPosition;
          return false;
        }
      }
      return;
    });
    if (position === undefined) return;
    const element = editor.view.nodeDOM(position) ?? editor.view.domAtPos(position).node.parentElement;
    const highlighted = element instanceof HTMLElement ? element : element?.parentElement;
    highlighted?.classList.add("content-error-target");
    return () => highlighted?.classList.remove("content-error-target");
  }, [activeValidationError, editor, validationErrors]);
  if (!editor) return null;
  const openLinkPopover = () => {
    const { from, to } = editor.state.selection;
    if (from === to && !editor.isActive("link")) return;
    const coords = editor.view.coordsAtPos(to);
    const width = 288;
    const margin = 12;
    editor.view.dispatch(
      editor.state.tr.setMeta(temporaryLinkSelectionKey, { from, to }),
    );
    setLinkPopover({
      href: editor.getAttributes("link").href ?? "",
      existing: editor.isActive("link"),
      position: {
        left: Math.min(Math.max(margin, coords.left), window.innerWidth - width - margin),
        top: Math.min(Math.max(margin, coords.bottom + 8), window.innerHeight - 116),
      },
    });
  };
  const clearTemporaryLinkSelection = () => {
    editor.view.dispatch(editor.state.tr.setMeta(temporaryLinkSelectionKey, null));
  };
  const saveLink = () => {
    if (!linkPopover) return;
    const href = linkPopover.href.trim();
    if (!href) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      clearTemporaryLinkSelection();
      setLinkPopover(null);
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    clearTemporaryLinkSelection();
    setLinkPopover(null);
  };
  const removeLink = () => {
    editor.chain().focus().extendMarkRange("link").unsetLink().run();
    clearTemporaryLinkSelection();
    setLinkPopover(null);
  };
  const currentBlockId = () => {
    const { $from } = editor.state.selection;
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      const id = $from.node(depth).attrs.blockId;
      if (typeof id === "string" && id) return id;
    }
    return undefined;
  };
  const openInternalLinkPopover = () => {
    const { from, to } = editor.state.selection;
    if (from === to && !editor.isActive("internalLink")) return;
    const coords = editor.view.coordsAtPos(to);
    const attrs = editor.getAttributes("internalLink") as { targetPostId?: string; targetBlockId?: string };
    editor.view.dispatch(editor.state.tr.setMeta(temporaryLinkSelectionKey, { from, to }));
    setShowAllBlocks(false);
    setInternalLinkPopover({
      position: { left: Math.min(Math.max(12, coords.left), window.innerWidth - 336), top: Math.min(coords.bottom + 8, window.innerHeight - 360) },
      sourceBlockId: currentBlockId(),
      targetPostId: attrs.targetPostId || undefined,
      targetBlockId: attrs.targetBlockId || undefined,
      existing: editor.isActive("internalLink"),
    });
  };
  const closeInternalLinkPopover = () => {
    if (!internalLinkPopover) return;
    const { targetPostId, targetBlockId } = internalLinkPopover;
    if (internalLinkPopover.insertion) {
      const { from, to, postTitle: targetTitle } = internalLinkPopover.insertion;
      const blockLabel = blockOptions.find((block) => block.id === targetBlockId)?.label;
      const title = targetTitle ?? (postTitle || "Current post");
      if (targetPostId || targetBlockId) editor.chain().focus().insertContentAt({ from, to }, { type: "text", text: `${title}${blockLabel ? `#${blockLabel}` : ""}`, marks: [{ type: "internalLink", attrs: { targetPostId: targetPostId ?? null, targetBlockId: targetBlockId ?? null } }] }).run();
      else editor.chain().focus().deleteRange({ from, to }).run();
    } else if (targetPostId || targetBlockId) {
      editor.chain().focus().extendMarkRange("internalLink").setMark("internalLink", { targetPostId: targetPostId ?? null, targetBlockId: targetBlockId ?? null }).run();
    } else if (internalLinkPopover.existing) {
      editor.chain().focus().extendMarkRange("internalLink").unsetMark("internalLink").run();
    }
    clearTemporaryLinkSelection();
    setInternalLinkPopover(null);
  };
  const updateInternalLinkSelection = (targetPostId?: string, targetBlockId?: string, targetTitle?: string) => {
    if (!internalLinkPopover) return;
    let insertion = internalLinkPopover.insertion;
    if (insertion) {
      const blockLabel = blockOptions.find((block) => block.id === targetBlockId)?.label;
      const title = targetTitle ?? (postTitle || "Current post");
      const text = targetPostId || targetBlockId ? `${title}${blockLabel ? `#${blockLabel}` : ""}` : "\u200b";
      editor.chain().insertContentAt({ from: insertion.from, to: insertion.to }, { type: "text", text, ...((targetPostId || targetBlockId) ? { marks: [{ type: "internalLink", attrs: { targetPostId: targetPostId ?? null, targetBlockId: targetBlockId ?? null } }] } : {}) }).run();
      insertion = { from: insertion.from, to: insertion.from + text.length, postTitle: targetTitle };
    }
    setInternalLinkPopover({ ...internalLinkPopover, targetPostId, targetBlockId, insertion });
  };
  const removeInternalLink = () => {
    editor.chain().focus().extendMarkRange("internalLink").unsetMark("internalLink").run();
    clearTemporaryLinkSelection();
    setInternalLinkPopover(null);
  };
  const updateFootnotes = (next: Footnote[]) => {
    footnotesRef.current = next;
    setFootnotes(next);
  };
  const publishFootnotes = (next: Footnote[]) => {
    updateFootnotes(next);
    const json = editor.getJSON() as { content?: unknown[] };
    onChange({ type: "doc", attrs: { contentVersion: 2 }, content: [...(json.content ?? []), ...legacy], footnotes: next, warnings: original.current.warnings ?? [] });
  };
  const openFootnotePopover = () => {
    const { from, to } = editor.state.selection;
    if (from === to && !editor.isActive("footnoteReference")) return;
    const coords = editor.view.coordsAtPos(to);
    const attrs = editor.getAttributes("footnoteReference") as { footnoteId?: string };
    editor.view.dispatch(editor.state.tr.setMeta(temporaryLinkSelectionKey, { from, to }));
    setFootnotePopover({
      position: { left: Math.min(Math.max(12, coords.left), window.innerWidth - 336), top: Math.min(coords.bottom + 8, window.innerHeight - 300) },
      footnoteId: attrs.footnoteId || undefined,
      existing: editor.isActive("footnoteReference"),
    });
  };
  const closeFootnotePopover = () => {
    if (!footnotePopover) return;
    if (footnotePopover.footnoteId) editor.chain().focus().extendMarkRange("footnoteReference").setMark("footnoteReference", { footnoteId: footnotePopover.footnoteId }).run();
    else if (footnotePopover.existing) editor.chain().focus().extendMarkRange("footnoteReference").unsetMark("footnoteReference").run();
    clearTemporaryLinkSelection();
    setFootnotePopover(null);
  };
  const removeFootnoteReference = () => {
    editor.chain().focus().extendMarkRange("footnoteReference").unsetMark("footnoteReference").run();
    clearTemporaryLinkSelection();
    setFootnotePopover(null);
  };
  const createFootnote = (footnote: Footnote) => {
    const next = [...footnotesRef.current, { ...footnote, position: footnotesRef.current.reduce((max, item) => Math.max(max, item.position), -1) + 1 }];
    publishFootnotes(next);
    setShowFootnoteModal(false);
    setFootnotePopover((current) => current ? { ...current, footnoteId: footnote.id } : current);
    editor.chain().focus().setMark("footnoteReference", { footnoteId: footnote.id }).run();
  };
  const deleteFootnote = (id: string) => {
    const next = footnotesRef.current.filter((footnote) => footnote.id !== id);
    publishFootnotes(next);
    setFootnotePopover((current) => current?.footnoteId === id ? { ...current, footnoteId: undefined } : current);
  };
  const insertBlock = (type: SlashCommand) => {
    if (type === "internalLink") {
      if (!slashPopover) return;
      const from = slashPopover.from;
      editor.chain().focus().deleteRange({ from, to: editor.state.selection.from }).insertContent("\u200b").run();
      const coords = editor.view.coordsAtPos(from + 1);
      setSlashPopover(null);
      setShowAllBlocks(false);
      setInternalLinkPopover({ position: { left: Math.min(Math.max(12, coords.left), window.innerWidth - 336), top: Math.min(coords.bottom + 8, window.innerHeight - 360) }, sourceBlockId: currentBlockId(), existing: false, insertion: { from, to: from + 1 } });
      return;
    }
    if (type === "blockquote" || type === "horizontalRule") {
      const chain = editor.chain().focus();
      if (slashPopover) chain.deleteRange({ from: slashPopover.from, to: editor.state.selection.from });
      if (type === "blockquote") chain.toggleBlockquote().run();
      else chain.setHorizontalRule().run();
      setSlashPopover(null);
      setToolbarMenu(null);
      setToolbarMenuPosition(null);
      return;
    }
    const content = ["codeBlock", "mermaid", "latex"].includes(type) ? { type, attrs: { blockId: crypto.randomUUID() } }
      : type === "quote" ? { type, attrs: { blockId: crypto.randomUUID() }, content: [{ type: "paragraph" }, { type: "quoteAttribution" }] }
      : type === "notice" ? { type, attrs: { blockId: crypto.randomUUID(), intent: "info" }, content: [{ type: "paragraph" }] }
      : type === "carousel" ? { type, attrs: { blockId: crypto.randomUUID(), items: [] } }
      : type === "embed" ? { type, attrs: { blockId: crypto.randomUUID(), src: "", aspectRatio: "video" } }
      : type === "componentPreview" ? { type, attrs: { blockId: crypto.randomUUID(), componentName: "" } }
      : type === "place" ? { type, attrs: { blockId: crypto.randomUUID(), placeId: null } }
      : { type, attrs: { blockId: crypto.randomUUID(), columns: [1, 1] }, content: [{ type: "layoutArea", attrs: { blockId: crypto.randomUUID() }, content: [{ type: "paragraph" }] }, { type: "layoutArea", attrs: { blockId: crypto.randomUUID() }, content: [{ type: "paragraph" }] }] };
    const chain = editor.chain().focus();
    if (slashPopover) chain.deleteRange({ from: slashPopover.from, to: editor.state.selection.from });
    chain.insertContent(content).run();
    setSlashPopover(null);
    setToolbarMenu(null);
    setToolbarMenuPosition(null);
  };
  const startResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    const startY = event.clientY;
    const startHeight = event.currentTarget.closest(".content-editor")?.getBoundingClientRect().height ?? 0;
    const move = (moveEvent: PointerEvent) => setContentHeight(Math.max(260, startHeight + moveEvent.clientY - startY));
    const end = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", end); };
    addEventListener("pointermove", move); addEventListener("pointerup", end);
  };
  const button = (label: string, action: () => void, active = false) => (
    <button
      type="button"
      className={`${active ? "active " : ""}${label === "footnote" ? "footnote-button" : ""}`}
      data-tooltip={label}
      aria-label={label}
      onMouseDown={(event) => {
        event.preventDefault();
        action();
      }}
      onMouseEnter={(event) => showToolbarTooltip(label, event.currentTarget)}
      onMouseLeave={() => setToolbarTooltip(null)}
      onFocus={(event) => showToolbarTooltip(label, event.currentTarget)}
      onBlur={() => setToolbarTooltip(null)}
    >
      {toolbarIcons[label] ?? label}
    </button>
  );
  const menuItem = (label: string, action: () => void) => (
    <button type="button" className="toolbar-menu-item" onMouseDown={(event) => { event.preventDefault(); action(); setToolbarMenu(null); setToolbarMenuPosition(null); }}>{label}</button>
  );
  const toggleToolbarMenu = (
    menu: "heading" | "list" | "align" | "more",
    button: HTMLButtonElement,
  ) => {
    if (toolbarMenu === menu) {
      setToolbarMenu(null);
      setToolbarMenuPosition(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    setToolbarMenu(menu);
    setToolbarMenuPosition({
      left: Math.min(Math.max(12, rect.left), window.innerWidth - 172),
      top: rect.bottom + 6,
    });
  };
  const showToolbarTooltip = (label: string, button: HTMLButtonElement) => {
    const rect = button.getBoundingClientRect();
    setToolbarTooltip({
      label: shortcutLabels[label] ?? label,
      left: Math.min(Math.max(12, rect.left + rect.width / 2), window.innerWidth - 12),
      top: Math.max(8, rect.top - 8),
    });
  };
  const toolbarTooltipProps = (label: string) => ({
    onMouseEnter: (event: MouseEvent<HTMLButtonElement>) => showToolbarTooltip(label, event.currentTarget),
    onMouseLeave: () => setToolbarTooltip(null),
    onFocus: (event: FocusEvent<HTMLButtonElement>) => showToolbarTooltip(label, event.currentTarget),
    onBlur: () => setToolbarTooltip(null),
  });
  const legacy = (original.current.content ?? []).filter((node: any) =>
    ["legacyNode", "unsupportedLegacyNode"].includes(node.type),
  );
  const focusValidationTarget = (target?: ContentErrorTarget) => {
    if (!target || target.kind === "content") {
      editor.commands.focus("start");
      return;
    }
    let from: number | undefined;
    let to: number | undefined;
    let nodePosition: number | undefined;
    let matchingOccurrence = 0;
    editor.state.doc.descendants((node, position) => {
      if (from !== undefined) return false;
      if (target.kind === "block" && node.attrs.blockId === target.blockId) {
        nodePosition = position;
        from = position + (node.isAtom ? 0 : 1);
        to = from;
        return false;
      }
      if (target.kind === "mark" && node.isText) {
        const blockId = (() => {
          const $position = editor.state.doc.resolve(position);
          for (let depth = $position.depth; depth > 0; depth -= 1) {
            const id = $position.node(depth).attrs.blockId;
            if (typeof id === "string") return id;
          }
          return undefined;
        })();
        for (const mark of node.marks) {
          if (mark.type.name !== target.mark || (target.blockId && blockId !== target.blockId)) continue;
          const attributesMatch = Object.entries(target.attrs).every(([key, value]) => mark.attrs[key] === value);
          if (!attributesMatch) continue;
          if (matchingOccurrence++ !== target.occurrence) continue;
          from = position;
          to = position + node.nodeSize;
          return false;
        }
      }
      return;
    });
    if (from === undefined) return;
    if (nodePosition !== undefined && editor.state.doc.nodeAt(nodePosition)?.isAtom) editor.commands.setNodeSelection(nodePosition);
    else editor.commands.setTextSelection({ from, to: to ?? from });
    editor.commands.focus();
    editor.commands.scrollIntoView();
    window.setTimeout(() => {
      const element: Node | null = nodePosition === undefined
        ? editor.view.domAtPos(from!).node
        : editor.view.nodeDOM(nodePosition) as Node | null;
      const targetElement = element instanceof HTMLElement ? element : element?.parentElement;
      targetElement?.classList.add("content-error-target");
      window.setTimeout(() => targetElement?.classList.remove("content-error-target"), 1800);
    });
  };
  const style = editor.isActive("heading", { level: 2 })
    ? "h2"
    : editor.isActive("heading", { level: 3 })
      ? "h3"
      : editor.isActive("heading", { level: 4 })
        ? "h4"
        : "paragraph";
  const allAvailableBlocks = (internalLinkPopover?.targetPostId ? remoteBlocks : linkableBlocks(editor.getJSON()))
    .filter((block) => internalLinkPopover?.targetPostId || block.id !== internalLinkPopover?.sourceBlockId)
  const availableBlocks = allAvailableBlocks.filter((block) => showAllBlocks || block.type === "heading");
  const blockOptions = internalLinkPopover?.targetBlockId && !availableBlocks.some((block) => block.id === internalLinkPopover.targetBlockId)
    ? [allAvailableBlocks.find((block) => block.id === internalLinkPopover.targetBlockId), ...availableBlocks].filter((block): block is LinkableBlock => Boolean(block))
    : availableBlocks;
  const headings: { id: string; label: string; level: number; position: number }[] = [];
  editor.state.doc.descendants((node, position) => {
    if (node.type.name !== "heading" || typeof node.attrs.blockId !== "string") return;
    headings.push({ id: node.attrs.blockId, label: node.textContent || "Untitled heading", level: Number(node.attrs.level ?? 2), position });
  });
  const activeHeading = (() => {
    const scrollArea = contentScrollRef.current;
    if (!scrollArea) return [...headings].reverse().find((heading) => heading.position <= editor.state.selection.from)?.id;
    const top = scrollArea.getBoundingClientRect().top + 24;
    return headings.filter((heading) => {
      const element = editor.view.nodeDOM(heading.position);
      return element instanceof HTMLElement && element.getBoundingClientRect().top <= top;
    }).at(-1)?.id ?? headings[0]?.id;
  })();
  const goToHeading = (heading: typeof headings[number]) => {
    const element = editor.view.nodeDOM(heading.position);
    const scrollArea = contentScrollRef.current;
    if (element instanceof HTMLElement && scrollArea) scrollArea.scrollTo({ top: Math.max(0, scrollArea.scrollTop + element.getBoundingClientRect().top - scrollArea.getBoundingClientRect().top - 24), behavior: "smooth" });
    editor.commands.setTextSelection(heading.position + 1);
  };
  const footnoteCounts = footnoteReferenceCounts(editor.getJSON());
  const footnoteOptions: EnhancedComboboxOption[] = [...footnotes]
    .sort((left, right) => {
      const leftConnected = Boolean(footnoteCounts.get(left.id));
      const rightConnected = Boolean(footnoteCounts.get(right.id));
      return Number(leftConnected) - Number(rightConnected) || left.position - right.position;
    })
    .map((footnote) => {
      const connected = Boolean(footnoteCounts.get(footnote.id));
      return {
        id: footnote.id,
        label: footnote.text || footnote.url || "Untitled footnote",
        detail: footnote.url,
        connected,
        ...(connected ? {} : { action: { ariaLabel: "Delete unlinked footnote", onAction: () => deleteFootnote(footnote.id) } }),
      };
    });

  return (
    <>
      {toolbarTooltip && <div className="toolbar-tooltip" role="tooltip" style={{ left: toolbarTooltip.left, top: toolbarTooltip.top }}>{toolbarTooltip.label}</div>}
      {expanded && <div className="content-expand-backdrop" onClick={() => setExpanded(false)} />}
    <div className={`content-editor${hasInvalidLink || validationErrors.length ? " has-invalid-link" : ""}${validationErrors.length ? " has-place-error" : ""}${linkPopover ? " link-popover-open" : ""}${expanded ? " is-expanded" : ""}`} style={contentHeight && !expanded ? { height: contentHeight } : undefined}>
      {!readOnly && <div className="editor-tools" aria-label="Content editor toolbar"><div className="toolbar-group toolbar-primary">
        <div className="toolbar-menu"><button type="button" data-tooltip="heading" aria-label="heading" className={toolbarMenu === "heading" ? "active" : ""} onMouseDown={(event) => { event.preventDefault(); toggleToolbarMenu("heading", event.currentTarget); }} {...toolbarTooltipProps("heading")}><Heading /><ChevronDown className="toolbar-chevron" /></button>{toolbarMenu === "heading" && <div className="toolbar-dropdown" style={toolbarMenuPosition ?? undefined}>{menuItem("Paragraph", () => editor.chain().focus().setParagraph().run())}{menuItem("Heading 2", () => editor.chain().focus().toggleHeading({ level: 2 }).run())}{menuItem("Heading 3", () => editor.chain().focus().toggleHeading({ level: 3 }).run())}{menuItem("Heading 4", () => editor.chain().focus().toggleHeading({ level: 4 }).run())}</div>}</div>
        {button(
          "bold",
          () => editor.chain().focus().toggleBold().run(),
          editor.isActive("bold"),
        )}
        {button(
          "italic",
          () => editor.chain().focus().toggleItalic().run(),
          editor.isActive("italic"),
        )}
        {button(
          "underline",
          () => editor.chain().focus().toggleUnderline().run(),
          editor.isActive("underline"),
        )}
        {button(
          "strike",
          () => editor.chain().focus().toggleStrike().run(),
          editor.isActive("strike"),
        )}
        {button(
          "code",
          () => editor.chain().focus().toggleCode().run(),
          editor.isActive("code"),
        )}
        {button(
          "link",
          openLinkPopover,
          editor.isActive("link"),
        )}
        <button type="button" className={`internal-link-button${editor.isActive("internalLink") ? " active" : ""}`} data-tooltip="internal link" aria-label="internal link" onMouseDown={(event) => { event.preventDefault(); openInternalLinkPopover(); }} {...toolbarTooltipProps("internal link")}><FileSymlink /></button>
        {button("footnote", openFootnotePopover, editor.isActive("footnoteReference"))}
        {button("mermaid", () => insertBlock("mermaid"), editor.isActive("mermaid"))}
        {button("latex", () => insertBlock("latex"), editor.isActive("latex"))}
        <div className="toolbar-menu"><button type="button" data-tooltip="list" aria-label="list" className={editor.isActive("bulletList") || editor.isActive("orderedList") || toolbarMenu === "list" ? "active" : ""} onMouseDown={(event) => { event.preventDefault(); toggleToolbarMenu("list", event.currentTarget); }} {...toolbarTooltipProps("list")}><List /><ChevronDown className="toolbar-chevron" /></button>{toolbarMenu === "list" && <div className="toolbar-dropdown" style={toolbarMenuPosition ?? undefined}>{menuItem("Bullet list", () => editor.chain().focus().toggleBulletList().run())}{menuItem("Ordered list", () => editor.chain().focus().toggleOrderedList().run())}</div>}</div>
        {button(
          "subscript",
          () => editor.chain().focus().toggleSubscript().run(),
          editor.isActive("subscript"),
        )}
        {button(
          "superscript",
          () => editor.chain().focus().toggleSuperscript().run(),
          editor.isActive("superscript"),
        )}
        {button(
          "block quote",
          () => editor.chain().focus().toggleBlockquote().run(),
          editor.isActive("blockquote"),
        )}
        {button("—", () =>
          editor.chain().focus().setHorizontalRule().run(),
        )}
        </div><div className="toolbar-group toolbar-fixed"><div className="toolbar-menu"><button type="button" data-tooltip="text align" aria-label="text align" className={toolbarMenu === "align" ? "active" : ""} onMouseDown={(event) => { event.preventDefault(); toggleToolbarMenu("align", event.currentTarget); }} {...toolbarTooltipProps("text align")}><AlignLeft /><ChevronDown className="toolbar-chevron" /></button>{toolbarMenu === "align" && <div className="toolbar-dropdown toolbar-icon-dropdown" style={toolbarMenuPosition ?? undefined}>{button("align left", () => editor.chain().focus().setTextAlign("left").run(), editor.getAttributes("paragraph").textAlign === "left")}{button("align center", () => editor.chain().focus().setTextAlign("center").run(), editor.getAttributes("paragraph").textAlign === "center")}{button("align right", () => editor.chain().focus().setTextAlign("right").run(), editor.getAttributes("paragraph").textAlign === "right")}</div>}</div></div><div className="toolbar-group toolbar-fixed">
        <EditorMoreMenu open={toolbarMenu === "more"} position={toolbarMenuPosition} onToggle={(button) => toggleToolbarMenu("more", button)} onSelect={insertBlock} tooltipProps={toolbarTooltipProps("more")} /></div>
      </div>}
      {expanded && headings.length > 0 && <aside className="group/toc absolute right-4 top-16 z-11" aria-label="Table of contents"><div className="flex flex-col items-end gap-3 rounded-[.35rem] bg-white/80 p-1 backdrop-blur-sm group-hover/toc:hidden">{headings.map((heading) => <button key={heading.id} type="button" aria-label={heading.label} onClick={() => goToHeading(heading)} className={`h-0.5 rounded-full transition-colors duration-200 ${heading.level === 2 ? "w-5" : heading.level === 3 ? "mr-2 w-3" : "mr-4 w-2"} ${activeHeading === heading.id ? "bg-[#057249]" : "bg-[#dfe2e5]"}`} />)}</div><div className="hidden group-hover/toc:block"><ComboboxDropdown className="!static !mt-0 w-56 shadow-[0_12px_30px_#1d29391c]" options={headings.map((heading) => ({ id: heading.id, label: heading.label, detail: `H${heading.level}` }))} onChange={(id) => { const heading = headings.find((item) => item.id === id); if (heading) goToHeading(heading); }} /></div></aside>}
      <div className="content-scroll-area" ref={contentScrollRef} data-scroll-version={scrollVersion}>
        <EditorContent
          editor={editor}
          onKeyDownCapture={(event) => {
            if (!readOnly && (event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === "k") {
              event.preventDefault();
              openLinkPopover();
              return;
            }
            if (!slashPopover || event.key !== "Enter") return;
            const first = matchingSlashCommands(slashPopover.query)[0];
            if (!first) return;
            event.preventDefault();
            insertBlock(first.type);
          }}
          onDrop={(event) => {
            const target = event.target as HTMLElement;
            if (target.closest(".block-carousel")) return;
            try {
              const transfer = JSON.parse(event.dataTransfer.getData("application/x-solmi-carousel-media")) as { sourceBlockId?: string; item?: Record<string, unknown> };
              if (!transfer.sourceBlockId || !transfer.item?.id) return;
              event.preventDefault();
              const position = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos ?? editor.state.selection.from;
              editor.chain().focus().insertContentAt(position, { type: "carousel", attrs: { blockId: crypto.randomUUID(), items: [transfer.item] } }).run();
              window.dispatchEvent(new CustomEvent("solmi:carousel-media-transfer", { detail: transfer }));
            } catch {
              // Not a carousel-media transfer; let TipTap handle its normal drop.
            }
          }}
          onClick={(event) => {
            const target = event.target as HTMLElement;
            if (target.closest("[data-footnote-reference]")) requestAnimationFrame(openFootnotePopover);
            else {
              const link = target.closest("a");
              if (!link) return;
              requestAnimationFrame(link.hasAttribute("data-internal-link") ? openInternalLinkPopover : openLinkPopover);
            }
          }}
        />
      </div>
      <button type="button" className="content-expand" aria-label={expanded ? "Reduce content editor" : "Expand content editor"} onClick={() => setExpanded((value) => !value)}>{expanded ? <Minimize2 size={17} /> : <Expand size={17} />}</button>
      {!expanded && <button type="button" className="content-resize" aria-label="Resize content editor" onPointerDown={startResize}><GripHorizontal size={18} /></button>}
      {slashPopover && <EditorSlashMenu popover={slashPopover} onSelect={insertBlock} />}
      {linkPopover && (
        <div
          ref={popoverRef}
          className="link-popover"
          role="dialog"
          aria-label="Edit link"
          style={{ left: linkPopover.position.left, top: linkPopover.position.top }}
        >
          <label>
            <span>URL</span>
            <input
              autoFocus
              type="url"
              placeholder="https://"
              value={linkPopover.href}
              aria-invalid={linkPopover.href.trim() !== "" && !isValidUrl(linkPopover.href.trim())}
              onChange={(event) => {
                setLinkPopover({ ...linkPopover, href: event.target.value });
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  saveLink();
                }
                if (event.key === "Escape") {
                  clearTemporaryLinkSelection();
                  setLinkPopover(null);
                }
              }}
            />
          </label>
          {linkPopover.existing && (
            <button type="button" className="unlink-button" aria-label="Remove link" onClick={removeLink}>
              <Link2Off size={17} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
      {internalLinkPopover && (
        <div className="internal-link-popover" role="dialog" aria-label="Edit internal link" style={{ left: internalLinkPopover.position.left, top: internalLinkPopover.position.top }}>
          <section className="internal-link-field">
            <span>Post</span>
            <PostCombobox selectedId={internalLinkPopover.targetPostId} excludeId={postId} onChange={(targetPostId, label) => updateInternalLinkSelection(targetPostId, undefined, label)} />
          </section>
          <section className="internal-link-field">
            <div className="internal-link-block-heading"><span>Block</span><label className="check"><input type="checkbox" checked={showAllBlocks} onChange={(event) => setShowAllBlocks(event.target.checked)} /> All</label></div>
            <SingleCombobox options={blockOptions.map((block) => ({ id: block.id, label: block.label, detail: block.type === "heading" ? `H${block.level}` : undefined }))} selectedId={internalLinkPopover.targetBlockId} placeholder="Search blocks" onChange={(targetBlockId) => updateInternalLinkSelection(internalLinkPopover.targetPostId, targetBlockId, internalLinkPopover.insertion?.postTitle)} />
          </section>
          {internalLinkPopover.existing && <button type="button" className="unlink-button internal-unlink-button" aria-label="Remove internal link" onClick={removeInternalLink}><Link2Off size={17} aria-hidden="true" /></button>}
        </div>
      )}
      {footnotePopover && (
        <div className="internal-link-popover footnote-popover" role="dialog" aria-label="Edit footnote reference" style={{ left: footnotePopover.position.left, top: footnotePopover.position.top }}>
          <section className="internal-link-field">
            <span>Footnote</span>
            <SingleCombobox options={footnoteOptions} selectedId={footnotePopover.footnoteId} placeholder="Search footnotes" onChange={(footnoteId) => setFootnotePopover({ ...footnotePopover, footnoteId })} />
          </section>
          <button type="button" className="media-library-button footnote-create-button" onClick={() => setShowFootnoteModal(true)}>Create new</button>
          {footnotePopover.existing && <button type="button" className="unlink-button internal-unlink-button" aria-label="Remove footnote reference" onClick={removeFootnoteReference}><Link2Off size={17} aria-hidden="true" /></button>}
        </div>
      )}
      {legacy.length > 0 && (
        <aside className="legacy-content">
          {legacy.length} legacy block{legacy.length === 1 ? " is" : "s are"} preserved as read-only.
        </aside>
      )}
    </div>
    {validationErrors.length > 0 && <div className="content-error-navigator" role="status"><button type="button" onClick={() => focusValidationTarget(validationErrors[activeValidationError]?.target)}>{validationErrors[activeValidationError]?.message}</button>{validationErrors.length > 1 && <div><span>Issue {activeValidationError + 1} of {validationErrors.length}</span><button type="button" aria-label="Previous content issue" onClick={() => setActiveValidationError((current) => (current - 1 + validationErrors.length) % validationErrors.length)}>Previous</button><button type="button" aria-label="Next content issue" onClick={() => setActiveValidationError((current) => (current + 1) % validationErrors.length)}>Next</button></div>}</div>}
    {showFootnoteModal && <FootnoteModal onClose={() => setShowFootnoteModal(false)} onCreate={createFootnote} />}
    </>
  );
}
