"use client";

import { Extension, Node, mergeAttributes } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";
import type { ComponentType, ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { SingleCombobox, type ComboboxOption } from "./single-combobox";
import { IconButton } from "./icon-button";
import { editorSchemas } from "@/lib/editor-schema";
import { validateEditorField, type FieldError } from "@/lib/editor-validation";
import { ContentModal } from "./content-modal";

type MediaItem = {
  id: string;
  alt: string;
  imageSrc: string;
  type: "image" | "video" | "audio";
  fit: "ver" | "hor";
  isGif: boolean;
};

const intents = ["info", "warning", "error", "success"] as const;
const aspectRatios = ["video", "wide", "square"] as const;
const layoutPresets = [
  [1, 1],
  [1, 1, 1],
  [2, 1],
  [1, 2],
  [1, 2, 1],
];

type ViewProps = ReactNodeViewProps;

function labelFor(node: ViewProps["node"]) {
  return ({ codeBlock: "Code", quote: "Quote", notice: "Notice", carousel: "Carousel", embed: "Embed", componentPreview: "Component preview", layout: "Layout" } as Record<string, string>)[node.type.name] ?? node.type.name;
}

function selectComponent(props: ViewProps) {
  const position = props.getPos();
  if (typeof position !== "number") return;
  props.editor.view.dispatch(props.editor.state.tr.setSelection(NodeSelection.create(props.editor.state.doc, position)));
  props.editor.commands.focus();
}

function isControl(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest("input, select, button, textarea, a, iframe, summary"));
}

function removeComponent(props: ViewProps) {
  if (window.confirm(`Delete ${labelFor(props.node)} block?`)) props.deleteNode();
}

function BlockDropdown({ value, options, onChange }: { value: string; options: readonly string[]; onChange: (value: string) => void }) {
  const root = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as globalThis.Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return <span className="block-dropdown" ref={root} contentEditable={false}><button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}>{value}</button>{open && <span className="selector-options block-dropdown-options" role="listbox">{options.map((option) => <button type="button" key={option} role="option" aria-selected={option === value} onClick={() => { onChange(option); setOpen(false); }}>{option}</button>)}</span>}</span>;
}

function ComponentFrame({ children, ...props }: ViewProps & { children: ReactNode }) {
  const onFramePointerDown = (event: React.MouseEvent<HTMLElement>) => {
    if (event.shiftKey || isControl(event.target)) return;
    event.preventDefault();
    selectComponent(props);
  };
  return (
    <NodeViewWrapper className={`component-frame block-${props.node.type.name}${props.selected ? " is-component-selected" : ""}`} onMouseDown={onFramePointerDown}>
      <header className="component-frame-header" contentEditable={false}>
        <strong>{labelFor(props.node)}</strong>
        <IconButton aria-label={`Delete ${labelFor(props.node)} block`} onMouseDown={(event) => event.preventDefault()} onClick={() => removeComponent(props)}><X size={17} /></IconButton>
      </header>
      {children}
    </NodeViewWrapper>
  );
}

function TextComponent({ children, ...props }: ViewProps & { children: ReactNode }) {
  return <NodeViewWrapper className={`text-component block-${props.node.type.name}${props.selected ? " is-component-selected" : ""}`} onMouseDown={(event: React.MouseEvent<HTMLElement>) => {
    if (event.shiftKey || isControl(event.target) || event.target !== event.currentTarget) return;
    event.preventDefault();
    selectComponent(props);
  }}>{children}</NodeViewWrapper>;
}

function CodeView(props: ViewProps) {
  const plainField = (key: "caption" | "language", placeholder: string) => <span className="component-plain-input" role="textbox" aria-label={`Code ${key}`} contentEditable suppressContentEditableWarning data-placeholder={placeholder} onBlur={(event) => props.updateAttributes({ [key]: event.currentTarget.textContent ?? "" })}>{props.node.attrs[key] ?? ""}</span>;
  return <TextComponent {...props}><pre className="code-editor"><NodeViewContent className="code-content" /></pre><div className="code-meta" contentEditable={false}>{plainField("caption", "Caption")}{plainField("language", "Language")}</div></TextComponent>;
}
function QuoteView(props: ViewProps) {
  const exitAttribution = (event: React.KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Enter") return;
    const position = props.getPos();
    if (typeof position !== "number") return;
    event.preventDefault();
    const insertAt = position + props.node.nodeSize;
    const paragraph = props.editor.state.schema.nodes.paragraph.create();
    const transaction = props.editor.state.tr.insert(insertAt, paragraph);
    transaction.setSelection(TextSelection.create(transaction.doc, insertAt + 1));
    props.editor.view.dispatch(transaction);
    props.editor.commands.focus();
  };
  return <TextComponent {...props}><blockquote className="quote-editor"><NodeViewContent /><span className="component-plain-input quote-attribution" role="textbox" aria-label="Quote attribution" contentEditable suppressContentEditableWarning data-placeholder="From whom?" onBlur={(event) => props.updateAttributes({ attribution: event.currentTarget.textContent ?? "" })} onKeyDown={exitAttribution}>{props.node.attrs.attribution ?? ""}</span></blockquote></TextComponent>;
}
function NoticeView(props: ViewProps) {
  const intent = String(props.node.attrs.intent);
  return <TextComponent {...props}><div className={`notice-editor notice-${intent}`}><NodeViewContent /></div><div className="notice-meta"><BlockDropdown value={intent} options={intents} onChange={(next) => props.updateAttributes({ intent: next })} /></div></TextComponent>;
}

function cloudinaryPreview(item: MediaItem) {
  if (!item.imageSrc) return "";
  if (/^https?:\/\//.test(item.imageSrc)) return item.imageSrc;
  return `https://res.cloudinary.com/dpqjfptr6/${item.type === "audio" ? "video" : item.type}/upload/f_auto,q_auto,w_400/${item.imageSrc}${item.isGif ? ".gif" : ".jpg"}`;
}
function CarouselView(props: ViewProps) {
  const items = (Array.isArray(props.node.attrs.items) ? props.node.attrs.items : []) as MediaItem[];
  const update = (next: MediaItem[]) => props.updateAttributes({ items: next });
  return <ComponentFrame {...props}><div className="carousel-editor" contentEditable={false}>{items.map((item, index) => <section key={item.id} className="carousel-item"><div className="media-thumb">{cloudinaryPreview(item) ? <img src={cloudinaryPreview(item)} alt="" /> : "Media unavailable"}</div><label>Alt text<input value={item.alt} onChange={(e) => update(items.map((x, i) => i === index ? { ...x, alt: e.target.value } : x))} /></label><label>Public ID / URL<input value={item.imageSrc} onChange={(e) => update(items.map((x, i) => i === index ? { ...x, imageSrc: e.target.value } : x))} /></label><BlockDropdown value={item.type} options={["image", "video", "audio"]} onChange={(type) => update(items.map((x, i) => i === index ? { ...x, type: type as MediaItem["type"] } : x))} /><BlockDropdown value={item.fit} options={["ver", "hor"]} onChange={(fit) => update(items.map((x, i) => i === index ? { ...x, fit: fit as MediaItem["fit"] } : x))} /><label><input type="checkbox" checked={item.isGif} onChange={(e) => update(items.map((x, i) => i === index ? { ...x, isGif: e.target.checked } : x))} /> GIF</label><button type="button" onClick={() => update(items.filter((_, i) => i !== index))}>Remove item</button></section>)}</div><button type="button" contentEditable={false} onClick={() => update([...items, { id: crypto.randomUUID(), alt: "", imageSrc: "", type: "image", fit: "ver", isGif: false }])}>Add media</button></ComponentFrame>;
}
function isAllowedEmbed(value: string) {
  try { return ["www.youtube.com", "youtube.com", "youtu.be", "player.vimeo.com", "vimeo.com", "open.spotify.com"].includes(new URL(value).hostname); } catch { return false; }
}
function EmbedView(props: ViewProps) {
  const src = String(props.node.attrs.src ?? ""); const allowed = isAllowedEmbed(src);
  return <ComponentFrame {...props}><label className="block-field">Embed URL<input type="url" value={src} onChange={(e) => props.updateAttributes({ src: e.target.value })} /></label><label className="block-field">Title<input value={props.node.attrs.title ?? ""} onChange={(e) => props.updateAttributes({ title: e.target.value })} /></label><div className="block-field">Aspect ratio<BlockDropdown value={props.node.attrs.aspectRatio ?? "video"} options={aspectRatios} onChange={(aspectRatio) => props.updateAttributes({ aspectRatio })} /></div><div className="embed-preview" contentEditable={false}>{allowed ? <iframe title={props.node.attrs.title || "Embed preview"} src={src} sandbox="allow-scripts allow-same-origin" /> : src ? <a href={src} target="_blank" rel="noreferrer">This host cannot be embedded. Open link ↗</a> : "Enter an allowed URL to preview."}</div></ComponentFrame>;
}
function ComponentPreviewView(props: ViewProps) {
  const name = String(props.node.attrs.componentName ?? "");
  return <ComponentFrame {...props}><label className="block-field">Component name<input value={name} placeholder="kebab-case" onChange={(e) => props.updateAttributes({ componentName: e.target.value })} /></label><div className="component-preview" contentEditable={false}>{name ? <iframe title={`${name} preview`} sandbox="allow-scripts" src={`https://lib-comp-teal.vercel.app/${encodeURIComponent(name)}`} /> : "Select a component to preview."}</div></ComponentFrame>;
}
function LayoutView(props: ViewProps) {
  const columns = (props.node.attrs.columns ?? [1, 1]) as number[];
  const changePreset = (next: number[]) => {
    if (next.length < props.node.childCount && !window.confirm("Extra layout areas will be merged into the last column. Continue?")) return;
    const position = props.getPos();
    if (typeof position !== "number") return;
    const areaType = props.editor.state.schema.nodes.layoutArea;
    const areas = Array.from({ length: next.length }, (_, index) => {
      const current = props.node.child(index);
      if (current) return current;
      return areaType.create(
        { blockId: crypto.randomUUID() },
        props.editor.state.schema.nodes.paragraph.createAndFill()!,
      );
    });
    if (props.node.childCount > next.length) {
      const retained = areas.at(-1)!;
      const merged: typeof areas = [];
      retained.forEach((child) => merged.push(child));
      for (let index = next.length; index < props.node.childCount; index += 1) props.node.child(index).forEach((child) => merged.push(child));
      areas[areas.length - 1] = areaType.create(retained.attrs, Fragment.fromArray(merged));
    }
    const replacement = props.node.type.create({ ...props.node.attrs, columns: next }, Fragment.fromArray(areas));
    props.editor.view.dispatch(props.editor.state.tr.replaceWith(position, position + props.node.nodeSize, replacement));
  };
  const layout = columns.join(":");
  const layouts = layoutPresets.map((preset) => preset.join(":"));
  return <TextComponent {...props}><NodeViewContent className={`layout-editor layout-${columns.join("-")}`} /><div className="layout-meta"><BlockDropdown value={layout} options={layouts} onChange={(next) => changePreset(next.split(":").map(Number))} /></div></TextComponent>;
}
function AreaView(props: ViewProps) { const empty = !props.node.textContent; return <NodeViewWrapper className="layout-area-editor"><NodeViewContent />{empty && <span className="layout-placeholder" contentEditable={false}>Empty layout area</span>}</NodeViewWrapper>; }

type PlaceDraft = { id?: string; name: string; lat: string; lng: string; collection: "places" };

function PlaceEditorModal({ place, onClose, onSaved, onDeleted }: { place?: PlaceDraft; onClose: () => void; onSaved: (place: PlaceDraft) => void; onDeleted: () => void }) {
  const [draft, setDraft] = useState<PlaceDraft>(place ?? { collection: "places", name: "", lat: "", lng: "" });
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [saving, setSaving] = useState(false);
  const fields = editorSchemas.places.fields.filter((field) => field.key !== "id");
  const error = (key: string) => errors.find((item) => item.field === key)?.message;
  const validate = (key: string, value: unknown) => {
    const field = fields.find((item) => item.key === key);
    const result = field ? validateEditorField(field, value) : undefined;
    setErrors((current) => [...current.filter((item) => item.field !== key), ...(result ? [result] : [])]);
  };
  const save = async () => {
    const nextErrors = fields.flatMap((field) => {
      const result = validateEditorField(field, draft[field.key as keyof PlaceDraft]);
      return result ? [result] : [];
    });
    setErrors(nextErrors);
    if (nextErrors.length) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/items/places${draft.id ? `/${draft.id}` : ""}`, { method: draft.id ? "PUT" : "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(draft) });
      const result = await response.json();
      if (!response.ok) { setErrors(result.errors ?? [{ field: "form", message: "Unable to save this place." }]); return; }
      onSaved(result.item);
    } catch { setErrors([{ field: "form", message: "Unable to save this place because of a network error." }]); }
    finally { setSaving(false); }
  };
  const remove = async () => {
    if (!draft.id || !window.confirm(`Delete ${draft.name || "this place"}?`)) return;
    setSaving(true);
    try {
      const response = await fetch(`/api/items/places/${draft.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) { setErrors(result.errors ?? [{ field: "form", message: result.dependency?.length ? "Remove this place from linked posts before deleting it." : "Unable to delete this place." }]); return; }
      onDeleted();
    } catch { setErrors([{ field: "form", message: "Unable to delete this place because of a network error." }]); }
    finally { setSaving(false); }
  };
  const input = (field: typeof fields[number]) => <label className="field" key={field.key}><span>{field.label}</span>{field.description && <small className="field-description">{field.description}</small>}<input type="text" value={String(draft[field.key as keyof PlaceDraft] ?? "")} placeholder={field.placeholder} aria-invalid={Boolean(error(field.key))} onChange={(event) => { const value = event.target.value; setDraft((current) => ({ ...current, [field.key]: value })); if (error(field.key)) validate(field.key, value); }} onBlur={(event) => validate(field.key, event.target.value)} />{error(field.key) && <small className="field-error">{error(field.key)}</small>}</label>;
  const name = fields.find((field) => field.key === "name");
  const latitude = fields.find((field) => field.key === "lat");
  const longitude = fields.find((field) => field.key === "lng");
  return <ContentModal label={draft.id ? "Edit place" : "Create place"} className="place-modal" onClose={onClose}><h2>{draft.id ? "Edit place" : "Create place"}</h2>{name && input(name)}<div className="field-row place-coordinate-row">{latitude && input(latitude)}{longitude && input(longitude)}</div>{error("form") && <p className="form-error">{error("form")}</p>}<div className="place-modal-actions">{draft.id && <button type="button" className="delete" disabled={saving} onClick={remove}>Delete</button>}<span /><button type="button" disabled={saving} onClick={onClose}>Cancel</button><button type="button" className="save" disabled={saving} onClick={save}>{saving ? "Saving…" : draft.id ? "Save changes" : "Create"}</button></div></ContentModal>;
}

function PlaceView(props: ViewProps) {
  const placeId = typeof props.node.attrs.placeId === "string" ? props.node.attrs.placeId : undefined;
  const [options, setOptions] = useState<ComboboxOption[]>([]);
  const [modal, setModal] = useState<"create" | "edit" | null>(null);
  const selected = options.find((option) => option.id === placeId);
  const load = (query = "") => fetch(`/api/relations?type=Place&q=${encodeURIComponent(query)}`).then((response) => response.ok ? response.json() : []).then((items) => setOptions((current) => {
    const next = (items as ComboboxOption[]);
    return placeId && selected && !next.some((item) => item.id === placeId) ? [selected, ...next] : next;
  })).catch(() => {});
  useEffect(() => { load(); }, []);
  useEffect(() => { if (!placeId || selected) return; fetch(`/api/relations?type=Place&ids=${encodeURIComponent(placeId)}`).then((response) => response.ok ? response.json() : []).then((items) => setOptions((current) => [...current, ...(items as ComboboxOption[]).filter((item) => !current.some((old) => old.id === item.id))])).catch(() => {}); }, [placeId, selected]);
  const saved = (place: PlaceDraft) => { const option = { id: String(place.id), label: place.name, detail: `${place.lat}, ${place.lng}` }; setOptions((current) => [option, ...current.filter((item) => item.id !== option.id)]); props.updateAttributes({ placeId: option.id }); setModal(null); };
  return <><NodeViewWrapper className={`place-block${placeId ? "" : " has-empty-place"}${props.selected ? " is-component-selected" : ""}`} contentEditable={false} onMouseDown={(event: React.MouseEvent<HTMLElement>) => { if (event.shiftKey || isControl(event.target)) return; event.preventDefault(); selectComponent(props); }}><div className="place-block-heading"><span className="place-block-label">Place</span><IconButton aria-label="Delete Place block" onMouseDown={(event) => event.preventDefault()} onClick={() => removeComponent(props)}><X size={17} /></IconButton></div><div className="place-block-controls"><SingleCombobox options={options} selectedId={placeId} placeholder="Search places" onQueryChange={load} onChange={(id) => props.updateAttributes({ placeId: id ?? null })} /><button type="button" className="media-library-button" onClick={() => setModal(placeId ? "edit" : "create")}>{placeId ? "Edit" : "Create new"}</button></div></NodeViewWrapper>{modal && <PlaceEditorModal place={modal === "edit" ? { id: placeId, collection: "places", name: selected?.label ?? "", lat: selected?.detail?.split(", ")[0] ?? "", lng: selected?.detail?.split(", ")[1] ?? "" } : undefined} onClose={() => setModal(null)} onSaved={saved} onDeleted={() => { props.updateAttributes({ placeId: null }); setModal(null); }} />}</>;
}

function block(name: string, content: string, component: ComponentType<ViewProps>, attrs: Record<string, unknown>) {
  return Node.create({ name, group: "block", content, isolating: true, defining: true, selectable: true, draggable: false, addAttributes: () => attrs, parseHTML: () => [{ tag: `div[data-type="${name}"]` }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": name }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer(component) });
}

export const CodeBlockNode = Node.create({ name: "codeBlock", group: "block", content: "text*", isolating: true, defining: true, selectable: true, draggable: false, code: true, whitespace: "pre", addAttributes: () => ({ blockId: { default: null }, caption: { default: "" }, language: { default: "" } }), parseHTML: () => [{ tag: 'div[data-type="codeBlock"]' }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "codeBlock" }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer(CodeView) });
export const QuoteBlockNode = block("quote", "block+", QuoteView, { blockId: { default: null }, attribution: { default: "" } });
export const NoticeBlockNode = block("notice", "block+", NoticeView, { blockId: { default: null }, intent: { default: "info" } });
export const CarouselBlockNode = block("carousel", "", CarouselView, { blockId: { default: null }, items: { default: [] } });
export const EmbedBlockNode = block("embed", "", EmbedView, { blockId: { default: null }, src: { default: "" }, title: { default: "" }, aspectRatio: { default: "video" } });
export const ComponentPreviewBlockNode = block("componentPreview", "", ComponentPreviewView, { blockId: { default: null }, componentName: { default: "" } });
export const LayoutAreaNode = Node.create({ name: "layoutArea", content: "block+", defining: true, addAttributes: () => ({ blockId: { default: null } }), parseHTML: () => [{ tag: "div[data-type=layout-area]" }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "layout-area" }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer(AreaView) });
export const LayoutBlockNode = block("layout", "layoutArea+", LayoutView, { blockId: { default: null }, columns: { default: [1, 1] } });
export const PlaceBlockNode = Node.create({ name: "place", group: "block", atom: true, isolating: true, defining: true, selectable: true, draggable: false, addAttributes: () => ({ blockId: { default: null }, placeId: { default: null } }), parseHTML: () => [{ tag: 'div[data-type="place"]' }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "place" }, HTMLAttributes)], addNodeView: () => ReactNodeViewRenderer(PlaceView) });
const selectableComponentNames = new Set(["codeBlock", "quote", "notice", "carousel", "embed", "componentPreview", "place", "layout"]);
const componentKeyboard = Extension.create({
  name: "componentKeyboard",
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleKeyDown(view, event) {
          if (event.key === "Enter" && view.state.selection.$from.parent.type.name === "codeBlock") {
            event.preventDefault();
            view.dispatch(view.state.tr.insertText("\n").scrollIntoView());
            return true;
          }
          if (event.key === "Tab" && view.state.selection.$from.parent.type.name === "codeBlock") {
            event.preventDefault();
            view.dispatch(view.state.tr.insertText("\t").scrollIntoView());
            return true;
          }
          if (event.key !== "Backspace" && event.key !== "Delete") return false;
          const selection = view.state.selection;
          if (!(selection instanceof NodeSelection) || !selectableComponentNames.has(selection.node.type.name)) return false;
          view.dispatch(view.state.tr.deleteSelection().scrollIntoView());
          return true;
        },
      },
    })];
  },
});
export const legacyBlockExtensions = [CodeBlockNode, QuoteBlockNode, NoticeBlockNode, CarouselBlockNode, EmbedBlockNode, ComponentPreviewBlockNode, LayoutAreaNode, LayoutBlockNode, PlaceBlockNode, componentKeyboard];
