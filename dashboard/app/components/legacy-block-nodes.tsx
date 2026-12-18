"use client";

import { Node, mergeAttributes } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";
import type { ComponentType, ReactNode } from "react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { SingleCombobox, type ComboboxOption } from "./single-combobox";
import { IconButton } from "./icon-button";
import { editorSchemas } from "@/lib/editor-schema";
import { validateEditorField, type FieldError } from "@/lib/editor-validation";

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

function BlockFrame({ children, ...props }: ViewProps & { children: ReactNode }) {
  const duplicate = () => {
    const position = props.getPos();
    if (typeof position !== "number") return;
    props.editor.chain().focus().insertContentAt(position + props.node.nodeSize, props.node.toJSON()).run();
  };
  const remove = () => {
    if (window.confirm(`Delete ${labelFor(props.node)} block?`)) props.deleteNode();
  };
  return (
    <NodeViewWrapper className={`block-frame block-${props.node.type.name}`} data-drag-handle>
      <header className="block-frame-header" contentEditable={false}>
        <span className="block-drag" title="Drag to move" aria-label={`${labelFor(props.node)} drag handle`}>⠿</span>
        <strong>{labelFor(props.node)}</strong>
        <span className="block-frame-actions">
          <button type="button" onClick={duplicate}>Duplicate</button>
          <button type="button" className="block-remove" onClick={remove}>Remove</button>
        </span>
      </header>
      {children}
      <details className="block-advanced" contentEditable={false}>
        <summary>Advanced</summary>
        <code>blockId: {String(props.node.attrs.blockId ?? "")}</code>
      </details>
    </NodeViewWrapper>
  );
}

function CodeView(props: ViewProps) {
  return <BlockFrame {...props}><label className="block-field">Caption<input value={props.node.attrs.caption ?? ""} onChange={(e) => props.updateAttributes({ caption: e.target.value })} /></label><label className="block-field">Language<input value={props.node.attrs.language ?? ""} placeholder="e.g. typescript" onChange={(e) => props.updateAttributes({ language: e.target.value })} /></label><pre className="code-editor"><NodeViewContent className="code-content" /></pre></BlockFrame>;
}
function QuoteView(props: ViewProps) {
  return <BlockFrame {...props}><blockquote className="quote-editor"><NodeViewContent /></blockquote><label className="block-field">Attribution<input value={props.node.attrs.attribution ?? ""} onChange={(e) => props.updateAttributes({ attribution: e.target.value })} /></label></BlockFrame>;
}
function NoticeView(props: ViewProps) {
  return <BlockFrame {...props}><fieldset className="intent-control"><legend>Intent</legend>{intents.map((intent) => <label key={intent}><input type="radio" name={`intent-${props.node.attrs.blockId}`} checked={props.node.attrs.intent === intent} onChange={() => props.updateAttributes({ intent })} />{intent}</label>)}</fieldset><div className={`notice-editor notice-${props.node.attrs.intent}`}><NodeViewContent /></div></BlockFrame>;
}
function cloudinaryPreview(item: MediaItem) {
  if (!item.imageSrc) return "";
  if (/^https?:\/\//.test(item.imageSrc)) return item.imageSrc;
  return `https://res.cloudinary.com/dpqjfptr6/${item.type === "audio" ? "video" : item.type}/upload/f_auto,q_auto,w_400/${item.imageSrc}${item.isGif ? ".gif" : ".jpg"}`;
}
function CarouselView(props: ViewProps) {
  const items = (Array.isArray(props.node.attrs.items) ? props.node.attrs.items : []) as MediaItem[];
  const update = (next: MediaItem[]) => props.updateAttributes({ items: next });
  return <BlockFrame {...props}><div className="carousel-editor" contentEditable={false}>{items.map((item, index) => <section key={item.id} className="carousel-item"><div className="media-thumb">{cloudinaryPreview(item) ? <img src={cloudinaryPreview(item)} alt="" /> : "Media unavailable"}</div><label>Alt text<input value={item.alt} onChange={(e) => update(items.map((x, i) => i === index ? { ...x, alt: e.target.value } : x))} /></label><label>Public ID / URL<input value={item.imageSrc} onChange={(e) => update(items.map((x, i) => i === index ? { ...x, imageSrc: e.target.value } : x))} /></label><select value={item.type} onChange={(e) => update(items.map((x, i) => i === index ? { ...x, type: e.target.value as MediaItem["type"] } : x))}>{["image", "video", "audio"].map((type) => <option key={type}>{type}</option>)}</select><select value={item.fit} onChange={(e) => update(items.map((x, i) => i === index ? { ...x, fit: e.target.value as MediaItem["fit"] } : x))}><option value="ver">Vertical fit</option><option value="hor">Horizontal fit</option></select><label><input type="checkbox" checked={item.isGif} onChange={(e) => update(items.map((x, i) => i === index ? { ...x, isGif: e.target.checked } : x))} /> GIF</label><button type="button" onClick={() => update(items.filter((_, i) => i !== index))}>Remove item</button></section>)}</div><button type="button" contentEditable={false} onClick={() => update([...items, { id: crypto.randomUUID(), alt: "", imageSrc: "", type: "image", fit: "ver", isGif: false }])}>Add media</button></BlockFrame>;
}
function isAllowedEmbed(value: string) {
  try { return ["www.youtube.com", "youtube.com", "youtu.be", "player.vimeo.com", "vimeo.com", "open.spotify.com"].includes(new URL(value).hostname); } catch { return false; }
}
function EmbedView(props: ViewProps) {
  const src = String(props.node.attrs.src ?? ""); const allowed = isAllowedEmbed(src);
  return <BlockFrame {...props}><label className="block-field">Embed URL<input type="url" value={src} onChange={(e) => props.updateAttributes({ src: e.target.value })} /></label><label className="block-field">Title<input value={props.node.attrs.title ?? ""} onChange={(e) => props.updateAttributes({ title: e.target.value })} /></label><label className="block-field">Aspect ratio<select value={props.node.attrs.aspectRatio ?? "video"} onChange={(e) => props.updateAttributes({ aspectRatio: e.target.value })}>{aspectRatios.map((ratio) => <option key={ratio}>{ratio}</option>)}</select></label><div className="embed-preview" contentEditable={false}>{allowed ? <iframe title={props.node.attrs.title || "Embed preview"} src={src} sandbox="allow-scripts allow-same-origin" /> : src ? <a href={src} target="_blank" rel="noreferrer">This host cannot be embedded. Open link ↗</a> : "Enter an allowed URL to preview."}</div></BlockFrame>;
}
function ComponentPreviewView(props: ViewProps) {
  const name = String(props.node.attrs.componentName ?? "");
  return <BlockFrame {...props}><label className="block-field">Component name<input value={name} placeholder="kebab-case" onChange={(e) => props.updateAttributes({ componentName: e.target.value })} /></label><div className="component-preview" contentEditable={false}>{name ? <iframe title={`${name} preview`} sandbox="allow-scripts" src={`https://lib-comp-teal.vercel.app/${encodeURIComponent(name)}`} /> : "Select a component to preview."}</div></BlockFrame>;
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
  return <BlockFrame {...props}><label className="block-field">Layout<select value={columns.join(":")} onChange={(e) => changePreset(e.target.value.split(":").map(Number))}>{layoutPresets.map((preset) => <option key={preset.join(":")} value={preset.join(":")}>{preset.join(":")}</option>)}</select></label><div className="layout-editor" style={{ gridTemplateColumns: columns.map((column) => `${column}fr`).join(" ") }}><NodeViewContent /></div></BlockFrame>;
}
function AreaView(props: ViewProps) { return <NodeViewWrapper className="layout-area-editor"><NodeViewContent /></NodeViewWrapper>; }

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
  if (typeof document === "undefined") return null;
  return createPortal(<div className="modal-backdrop place-modal-backdrop" role="dialog" aria-modal="true" aria-label={draft.id ? "Edit place" : "Create place"} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><div className="modal place-modal" onMouseDown={(event) => event.stopPropagation()}><h2>{draft.id ? "Edit place" : "Create place"}</h2>{name && input(name)}<div className="field-row place-coordinate-row">{latitude && input(latitude)}{longitude && input(longitude)}</div>{error("form") && <p className="form-error">{error("form")}</p>}<div className="place-modal-actions">{draft.id && <button type="button" className="delete" disabled={saving} onClick={remove}>Delete</button>}<span /><button type="button" disabled={saving} onClick={onClose}>Cancel</button><button type="button" className="save" disabled={saving} onClick={save}>{saving ? "Saving…" : draft.id ? "Save changes" : "Create"}</button></div></div></div>, document.body);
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
  return <><NodeViewWrapper className={`place-block${placeId ? "" : " has-empty-place"}`} contentEditable={false}><div className="place-block-heading"><span className="place-block-label">Place</span><IconButton aria-label="Delete Place block" onClick={() => props.deleteNode()}><X size={17} /></IconButton></div><div className="place-block-controls"><SingleCombobox options={options} selectedId={placeId} placeholder="Search places" onQueryChange={load} onChange={(id) => props.updateAttributes({ placeId: id ?? null })} /><button type="button" className="media-library-button" onClick={() => setModal(placeId ? "edit" : "create")}>{placeId ? "Edit" : "Create new"}</button></div></NodeViewWrapper>{modal && <PlaceEditorModal place={modal === "edit" ? { id: placeId, collection: "places", name: selected?.label ?? "", lat: selected?.detail?.split(", ")[0] ?? "", lng: selected?.detail?.split(", ")[1] ?? "" } : undefined} onClose={() => setModal(null)} onSaved={saved} onDeleted={() => { props.updateAttributes({ placeId: null }); setModal(null); }} />}</>;
}

function block(name: string, content: string, component: ComponentType<ViewProps>, attrs: Record<string, unknown>) {
  return Node.create({ name, group: "block", content, isolating: true, defining: true, addAttributes: () => attrs, parseHTML: () => [{ tag: `div[data-type="${name}"]` }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": name }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer(component) });
}

export const CodeBlockNode = block("codeBlock", "text*", CodeView, { blockId: { default: null }, caption: { default: "" }, language: { default: "" } });
export const QuoteBlockNode = block("quote", "block+", QuoteView, { blockId: { default: null }, attribution: { default: "" } });
export const NoticeBlockNode = block("notice", "block+", NoticeView, { blockId: { default: null }, intent: { default: "info" } });
export const CarouselBlockNode = block("carousel", "", CarouselView, { blockId: { default: null }, items: { default: [] } });
export const EmbedBlockNode = block("embed", "", EmbedView, { blockId: { default: null }, src: { default: "" }, title: { default: "" }, aspectRatio: { default: "video" } });
export const ComponentPreviewBlockNode = block("componentPreview", "", ComponentPreviewView, { blockId: { default: null }, componentName: { default: "" } });
export const LayoutAreaNode = Node.create({ name: "layoutArea", content: "block+", defining: true, addAttributes: () => ({ blockId: { default: null } }), parseHTML: () => [{ tag: "div[data-type=layout-area]" }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "layout-area" }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer(AreaView) });
export const LayoutBlockNode = block("layout", "layoutArea+", LayoutView, { blockId: { default: null }, columns: { default: [1, 1] } });
export const PlaceBlockNode = Node.create({ name: "place", group: "block", atom: true, isolating: true, defining: true, addAttributes: () => ({ blockId: { default: null }, placeId: { default: null } }), parseHTML: () => [{ tag: 'div[data-type="place"]' }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "place" }, HTMLAttributes)], addNodeView: () => ReactNodeViewRenderer(PlaceView) });
export const legacyBlockExtensions = [CodeBlockNode, QuoteBlockNode, NoticeBlockNode, CarouselBlockNode, EmbedBlockNode, ComponentPreviewBlockNode, LayoutAreaNode, LayoutBlockNode, PlaceBlockNode];
