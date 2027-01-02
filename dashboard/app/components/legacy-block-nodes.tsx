"use client";
import { PlaceCountryField } from "./country-picker";

import { Extension, Node, mergeAttributes, textblockTypeInputRule } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { NodeSelection, Plugin, TextSelection } from "@tiptap/pm/state";
import {
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  type ReactNodeViewProps,
} from "@tiptap/react";
import type { ComponentType, ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { Bug, ChevronLeft, ChevronRight, CircleCheckBig, CircleQuestionMark, Info, Pencil, Plus, Search, TriangleAlert, X } from "lucide-react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { SingleCombobox, type ComboboxOption } from "./single-combobox";
import { IconButton } from "./icon-button";
import { useMissingMedia } from "./missing-media";
import { MediaPicker, mediaPreview, type Asset } from "./media-picker";
import { editorSchemas } from "@/lib/editor-schema";
import { validateEditorField, type FieldError } from "@/lib/editor-validation";
import { ConfirmModal, ContentModal, ModalActions, ModalHeading } from "./content-modal";
import { button, dangerButton, field, input, primaryButton } from "./ui";

type MediaItem = {
  id: string;
  alt: string;
  mediaId: string;
  fit: "ver" | "hor";
};
type CarouselTransfer = { sourceBlockId: string; item: MediaItem; targetBlockId?: string };
const carouselMediaMime = "application/x-solmi-carousel-media";
const carouselTransferEvent = "solmi:carousel-media-transfer";
const carouselDropEvent = "solmi:carousel-media-drop";

function readCarouselTransfer(dataTransfer: DataTransfer): CarouselTransfer | null {
  try {
    const value = JSON.parse(dataTransfer.getData(carouselMediaMime)) as CarouselTransfer;
    return value?.sourceBlockId && value.item?.id ? value : null;
  } catch {
    return null;
  }
}

const intents = ["info", "warning", "error", "success", "explore", "question"] as const;
const noticeIcons = { info: Info, warning: TriangleAlert, error: Bug, success: CircleCheckBig, explore: Search, question: CircleQuestionMark };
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

function clearComponentSelection(props: ViewProps) {
  const position = props.getPos();
  if (typeof position !== "number") return;
  const { doc } = props.editor.state;
  const resolved = doc.resolve(Math.min(position + props.node.nodeSize, doc.content.size));
  props.editor.view.dispatch(props.editor.state.tr.setSelection(TextSelection.near(resolved, -1)));
}

function isControl(target: EventTarget | null) {
  return target instanceof HTMLElement && Boolean(target.closest("input, select, button, textarea, a, iframe, summary"));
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

function ComponentFrame({ children, bare = false, ...props }: ViewProps & { children: ReactNode; bare?: boolean }) {
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const label = labelFor(props.node);
  const onFramePointerDown = (event: React.MouseEvent<HTMLElement>) => {
    if (event.shiftKey) return;
    if (isControl(event.target)) { event.stopPropagation(); return; }
    event.preventDefault();
    selectComponent(props);
  };
  return (
    <NodeViewWrapper className={`component-frame block-${props.node.type.name}${bare ? " relative min-w-0 max-w-full overflow-hidden" : ""}${props.selected ? " is-component-selected" : ""}`} onMouseDown={onFramePointerDown}>
      {!bare && <header className="component-frame-header" contentEditable={false}>
        <strong>{label}</strong>
        <IconButton aria-label={`Delete ${label} block`} onMouseDown={(event) => event.preventDefault()} onClick={() => setConfirmingDelete(true)}><X size={17} /></IconButton>
      </header>}
      {children}
      {confirmingDelete && <ConfirmModal label={`Delete ${label} block`} title={`Delete ${label} block?`} description="This component will be removed from the document." onClose={() => setConfirmingDelete(false)} onConfirm={() => props.deleteNode()} />}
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

function CodeInput() {
  return <pre className="code-editor"><NodeViewContent className="code-content" /></pre>;
}
function CodeView(props: ViewProps) {
  return <TextComponent {...props}><CodeInput /></TextComponent>;
}
function MermaidPreview({ source }: { source: string }) {
  const id = useId().replace(/:/g, "");
  const [svg, setSvg] = useState("");
  useEffect(() => {
    let active = true;
    if (!source.trim()) { setSvg(""); return; }
    import("mermaid").then(({ default: mermaid }) => {
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict" });
      return mermaid.render(`mermaid-${id}`, source);
    }).then(({ svg }) => { if (active) setSvg(svg); }).catch(() => { if (active) setSvg(""); });
    return () => { active = false; };
  }, [id, source]);
  return <div className="syntax-preview mermaid-preview" contentEditable={false} dangerouslySetInnerHTML={{ __html: svg }} />;
}
function LatexPreview({ source }: { source: string }) {
  const [html, setHtml] = useState("");
  useEffect(() => {
    let active = true;
    if (!source.trim()) { setHtml(""); return; }
    import("katex").then(({ default: katex }) => {
      if (!active) return;
      setHtml(katex.renderToString(source, { displayMode: true, throwOnError: false }));
    });
    return () => { active = false; };
  }, [source]);
  return <div className="syntax-preview latex-preview" contentEditable={false} dangerouslySetInnerHTML={{ __html: html }} />;
}
function SyntaxView({ kind, ...props }: ViewProps & { kind: "mermaid" | "latex" }) {
  const source = props.node.textContent;
  return <TextComponent {...props}><CodeInput />{kind === "mermaid" ? <MermaidPreview source={source} /> : <LatexPreview source={source} />}</TextComponent>;
}
function QuoteView(props: ViewProps) {
  return <TextComponent {...props}><blockquote><NodeViewContent /></blockquote></TextComponent>;
}
function QuoteAttributionView(props: ViewProps) {
  return <NodeViewWrapper className={`quote-attribution${props.node.content.size ? "" : " is-empty"}`} data-placeholder="From whom?"><NodeViewContent /></NodeViewWrapper>;
}
function NoticeView(props: ViewProps) {
  const intent = String(props.node.attrs.intent);
  const Icon = noticeIcons[intent as keyof typeof noticeIcons] ?? Info;
  return <TextComponent {...props}><div className={`notice-editor notice-${intent}`}><span contentEditable={false} className="notice-icon"><Icon size={16} aria-hidden="true" /></span><NodeViewContent className="notice-content" /></div><div className="notice-meta"><BlockDropdown value={intent} options={intents} onChange={(next) => props.updateAttributes({ intent: next })} /></div></TextComponent>;
}

function assetProps(asset: Asset) {
  return { mediaId: asset.id };
}
const emptyMedia = (): MediaItem => ({ id: crypto.randomUUID(), alt: "", mediaId: "", fit: "ver" });

function CarouselMediaModal({ item, onClose, onSave }: { item?: MediaItem; onClose: () => void; onSave: (item: MediaItem, additionalAssets: Asset[]) => void }) {
  const {report}=useMissingMedia();
  const [draft, setDraft] = useState<MediaItem>(item ?? emptyMedia());
  const [additionalAssets, setAdditionalAssets] = useState<Asset[]>([]);
  const [mediaError, setMediaError] = useState<string>();
  const update = (values: Partial<MediaItem>) => setDraft((current) => ({ ...current, ...values }));
  return <ContentModal label={item ? "Edit carousel media" : "Add carousel media"} className="max-w-[44rem]" onClose={onClose}>
    <div className="grid gap-4">
      <h2 className="m-0 text-lg font-semibold">{item ? "Edit media" : "Add media"}</h2>
      <MediaPicker value={draft.mediaId} error={mediaError} onError={setMediaError} multiple onSelect={(items) => { update(assetProps(items[0])); setAdditionalAssets(items.slice(1)); }} />
      {additionalAssets.length > 0 && <p className="m-0 text-sm text-[#71808a]">{additionalAssets.length} additional media item{additionalAssets.length === 1 ? "" : "s"} will be added.</p>}
      <label className={field}><span>Alternative text</span><input className={input} value={draft.alt} onChange={(event) => update({ alt: event.target.value })} /></label>
      <div className={field}><span>Fit</span><SingleCombobox selectOnly options={[{ id: "ver", label: "Vertical" }, { id: "hor", label: "Horizontal" }]} selectedId={draft.fit} placeholder="Select fit" onChange={(fit) => fit && update({ fit: fit as MediaItem["fit"] })} /></div>
      <div className="flex justify-between gap-2"><span>{item && <button type="button" className={dangerButton} onClick={() => onSave({ ...draft, id: "" }, [])}>Remove</button>}</span><div className="flex gap-2"><button type="button" className={button} onClick={onClose}>Cancel</button><button type="button" className={primaryButton} onClick={() => { if (report.files.some(f=>f.id===draft.mediaId)) { setMediaError("Locate or replace this file before saving."); return; } if (!draft.mediaId.trim()) { setMediaError("Choose a media item."); return; } if (!mediaError) onSave(draft, additionalAssets); }}>Save</button></div></div>
    </div>
  </ContentModal>;
}

function CarouselThumb({ item, active, dragging, onSelect, onEdit }: { item: MediaItem; active: boolean; dragging: boolean; onSelect: () => void; onEdit: () => void }) {
  const missing = useMissingMedia().report.files.some(f=>f.id===item.mediaId);
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: item.id });
  return <div ref={setNodeRef} className={`group relative aspect-[4/3] h-16 shrink-0 overflow-hidden rounded-[.35rem] bg-[#eef0f2] ${dragging ? "opacity-0" : ""}`} style={{ transform: CSS.Transform.toString(transform), transition }} onMouseDown={(event) => event.stopPropagation()} {...attributes} {...listeners}><button type="button" className="size-full" aria-label={`Preview ${item.alt || "media"}`} onClick={missing?onEdit:onSelect}>{missing?<span className="text-xs text-[#805e22]">Missing media</span>:<img className={`size-full object-cover transition-opacity ${active ? "opacity-100" : "opacity-70 group-hover:opacity-40"}`} src={mediaPreview(item.mediaId)} alt="" />}</button><IconButton className="pointer-events-none invisible absolute right-1 top-1 z-1 size-6 bg-white/90 opacity-0 transition-opacity group-hover:pointer-events-auto group-hover:visible group-hover:opacity-100" aria-label={`Edit ${item.alt || "media"}`} onMouseDown={(event) => event.stopPropagation()} onClick={onEdit}><Pencil size={14} /></IconButton></div>;
}

function CarouselView(props: ViewProps) {
  const {report,scan}=useMissingMedia();
  const items = (Array.isArray(props.node.attrs.items) ? props.node.attrs.items : []) as MediaItem[];
  const [activeId, setActiveId] = useState<string | undefined>(items[0]?.id);
  const [editingId, setEditingId] = useState<string | "new" | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const activeIndex = Math.max(0, items.findIndex((item) => item.id === activeId));
  const active = items[activeIndex];
  const missing = report.files.find(f=>f.id===active?.mediaId);
  const blockId = String(props.node.attrs.blockId ?? "");
  const update = (next: MediaItem[]) => { props.updateAttributes({ items: next }); if (!next.some((item) => item.id === activeId)) setActiveId(next[0]?.id); };
  const save = (next: MediaItem, additionalAssets: Asset[]) => {
    if (!next.id) { update(items.filter((item) => item.id !== editingId)); setEditingId(null); return; }
    const exists = items.some((item) => item.id === next.id);
    const additions = additionalAssets.map(asset => ({...emptyMedia(), ...assetProps(asset), fit: next.fit}));
    const result = exists ? items.map((item) => item.id === next.id ? next : item) : [...items, next];
    update([...result, ...additions]); setActiveId(next.id); setEditingId(null);
  };
  const clearDrag = () => { setDraggingId(null); document.body.classList.remove("carousel-copy-cursor"); };
  const pointFor = (active: { rect: { current: { initial: { left: number; top: number; width: number; height: number } | null } } }, delta: { x: number; y: number }) => {
    const rect = active.rect.current.initial;
    return rect ? { x: rect.left + rect.width / 2 + delta.x, y: rect.top + rect.height / 2 + delta.y } : null;
  };
  const updateDropCursor = (active: { rect: { current: { initial: { left: number; top: number; width: number; height: number } | null } } }, delta: { x: number; y: number }) => {
    const point = pointFor(active, delta);
    const targetId = point ? document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>("[data-carousel-id]")?.dataset.carouselId : blockId;
    document.body.classList.toggle("carousel-copy-cursor", Boolean(point && targetId !== blockId));
  };
  const reorder = ({ active, over, delta }: DragEndEvent) => {
    const item = items.find((current) => current.id === active.id);
    const point = pointFor(active, delta);
    const target = point ? document.elementFromPoint(point.x, point.y) : null;
    const targetId = target?.closest<HTMLElement>("[data-carousel-id]")?.dataset.carouselId;
    clearDrag();
    if (!item) return;
    if (targetId && targetId !== blockId) {
      dispatchEvent(new CustomEvent<CarouselTransfer>(carouselTransferEvent, { detail: { sourceBlockId: blockId, item, targetBlockId: targetId } }));
      return;
    }
    if (!targetId && point) {
      dispatchEvent(new CustomEvent(carouselDropEvent, { detail: { sourceBlockId: blockId, item, clientX: point.x, clientY: point.y } }));
      return;
    }
    if (!over || active.id === over.id) return;
    const oldIndex = items.findIndex((current) => current.id === active.id); const newIndex = items.findIndex((current) => current.id === over.id); if (oldIndex >= 0 && newIndex >= 0) update(arrayMove(items, oldIndex, newIndex));
  };
  useEffect(() => {
    const transfer = (event: Event) => {
      const detail = (event as CustomEvent<CarouselTransfer>).detail;
      if (!detail || detail.sourceBlockId === detail.targetBlockId) return;
      if (detail.sourceBlockId === blockId) update(items.filter((item) => item.id !== detail.item.id));
      if (detail.targetBlockId === blockId && !items.some((item) => item.id === detail.item.id)) update([...items, detail.item]);
    };
    addEventListener(carouselTransferEvent, transfer);
    return () => removeEventListener(carouselTransferEvent, transfer);
  }, [blockId, items]);
  return <><ComponentFrame bare {...props}><div data-carousel-id={blockId} className="min-w-0">
    <div className="relative grid aspect-video w-full min-w-0 min-h-0 place-items-center overflow-hidden rounded-[.45rem] bg-[#f1f2f3]">
      {missing ? <button type="button" className={button+" max-w-[75%] flex-col gap-1"} onClick={()=>setEditingId(active.id)}><strong>Missing media</strong><small className="break-all">{missing.path}</small><span>Resolve</span></button> : active?.mediaId ? <img onError={()=>void scan()} className="absolute inset-0 block size-full max-h-full max-w-full object-contain" src={mediaPreview(active.mediaId)} alt={active.alt} /> : <span className="text-sm text-[#71808a]">Add media to start this carousel.</span>}
      {activeIndex > 0 && <IconButton className="absolute left-3 top-1/2 -translate-y-1/2 bg-white/90 shadow" aria-label="Previous media" onMouseDown={(event) => event.stopPropagation()} onClick={() => setActiveId(items[activeIndex - 1].id)}><ChevronLeft size={18} /></IconButton>}
      {activeIndex < items.length - 1 && <IconButton className="absolute right-3 top-1/2 -translate-y-1/2 bg-white/90 shadow" aria-label="Next media" onMouseDown={(event) => event.stopPropagation()} onClick={() => setActiveId(items[activeIndex + 1].id)}><ChevronRight size={18} /></IconButton>}
    </div>
    <div className="relative h-18 pt-2 min-w-0">
      <DndContext sensors={sensors} autoScroll={false} collisionDetection={closestCenter} onDragStart={({ active }) => setDraggingId(String(active.id))} onDragMove={({ active, delta }) => updateDropCursor(active, delta)} onDragCancel={clearDrag} onDragEnd={reorder}><SortableContext items={items.map((item) => item.id)} strategy={horizontalListSortingStrategy}><div className="flex h-20 gap-2 overflow-x-auto pb-1 pr-44">{items.map((item) => <CarouselThumb key={item.id} item={item} active={item.id === activeId} dragging={draggingId === item.id} onSelect={() => setActiveId(item.id)} onEdit={() => { setActiveId(item.id); setEditingId(item.id); }} />)}<button type="button" className="grid aspect-[4/3] h-16 shrink-0 place-items-center rounded-[.35rem] bg-[#eef0f2] text-[#71808a] hover:bg-[#dfe2e5]" aria-label="Add media" onMouseDown={(event) => event.stopPropagation()} onClick={() => setEditingId("new")}><Plus size={20} /></button></div></SortableContext></DndContext>
      <button type="button" className={`${button} absolute right-0 bottom-1 w-auto whitespace-nowrap`} onMouseDown={(event) => event.stopPropagation()} onClick={() => setConfirmingDelete(true)}>Delete Carousel</button>
    </div></div>
  </ComponentFrame>{confirmingDelete && <ConfirmModal label="Delete carousel" title="Delete carousel?" description="This carousel and all of its media references will be removed from the document." onClose={() => setConfirmingDelete(false)} onConfirm={() => props.deleteNode()} />}{editingId && <CarouselMediaModal item={editingId === "new" ? undefined : items.find((item) => item.id === editingId)} onClose={() => setEditingId(null)} onSave={save} />}</>;
}
function isAllowedEmbed(value: string) {
  try { return ["www.youtube.com", "youtube.com", "youtu.be", "player.vimeo.com", "vimeo.com", "open.spotify.com"].includes(new URL(value).hostname); } catch { return false; }
}
function EmbedView(props: ViewProps) {
  const src = String(props.node.attrs.src ?? ""); const allowed = isAllowedEmbed(src);
  return <ComponentFrame {...props}><label className="block-field" contentEditable={false}>Embed URL<input type="url" value={src} onChange={(e) => props.updateAttributes({ src: e.target.value })} /></label><label className="block-field" contentEditable={false}>Title<input value={props.node.attrs.title ?? ""} onChange={(e) => props.updateAttributes({ title: e.target.value })} /></label><div className="block-field" contentEditable={false}>Aspect ratio<BlockDropdown value={props.node.attrs.aspectRatio ?? "video"} options={aspectRatios} onChange={(aspectRatio) => props.updateAttributes({ aspectRatio })} /></div><div className="embed-preview" contentEditable={false}>{allowed ? <iframe title={props.node.attrs.title || "Embed preview"} src={src} sandbox="allow-scripts allow-same-origin" /> : src ? <a href={src} target="_blank" rel="noreferrer">This host cannot be embedded. Open link ↗</a> : "Enter an allowed URL to preview."}</div></ComponentFrame>;
}
function ComponentPreviewView(props: ViewProps) {
  const name = String(props.node.attrs.componentName ?? "");
  return <ComponentFrame {...props}><label className="block-field" contentEditable={false}><input value={name} placeholder="component-name" onChange={(e) => props.updateAttributes({ componentName: e.target.value })} /></label><div className="component-preview" contentEditable={false}>{name ? <iframe title={`${name} preview`} sandbox="allow-scripts" src={`https://lib-comp-teal.vercel.app/${encodeURIComponent(name)}`} /> : "Select a component to preview."}</div></ComponentFrame>;
}
function LayoutView(props: ViewProps) {
  const columns = (props.node.attrs.columns ?? [1, 1]) as number[];
  const changePreset = (next: number[]) => {
    if (next.length < props.node.childCount && !window.confirm("Extra layout areas will be merged into the last column. Continue?")) return;
    const position = props.getPos();
    if (typeof position !== "number") return;
    const areaType = props.editor.state.schema.nodes.layoutArea;
    const areas = Array.from({ length: next.length }, (_, index) => {
      const current = index < props.node.childCount ? props.node.child(index) : null;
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
  return <TextComponent {...props}><NodeViewContent className="layout-editor" style={{ "--layout-columns": columns.map((column) => `minmax(0, ${column}fr)`).join(" ") } as React.CSSProperties} /><div className="layout-meta"><BlockDropdown value={layout} options={layouts} onChange={(next) => changePreset(next.split(":").map(Number))} /></div></TextComponent>;
}
function AreaView(props: ViewProps) { const empty = !props.node.textContent; return <NodeViewWrapper className={`layout-area-editor${empty ? " is-empty" : ""}`} data-placeholder="Empty layout area"><NodeViewContent /></NodeViewWrapper>; }

type PlaceOption = ComboboxOption & { country?: string | null; lat?: string; lng?: string };
type PlaceDraft = { country?: string | null; id?: string; name: string; lat: string; lng: string; collection: "places" };

function PlaceEditorModal({ place, onClose, onSaved }: { place?: PlaceDraft; onClose: () => void; onSaved: (place: PlaceDraft) => void }) {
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
      if (!draft.id) window.dispatchEvent(new Event("sidebar-counts-changed"));
      onSaved(result.item);
    } catch { setErrors([{ field: "form", message: "Unable to save this place because of a network error." }]); }
    finally { setSaving(false); }
  };
  const input = (field: typeof fields[number]) => <label className="field" key={field.key}><span>{field.label}</span>{field.description && <small className="field-description">{field.description}</small>}<input type="text" value={String(draft[field.key as keyof PlaceDraft] ?? "")} placeholder={field.placeholder} aria-invalid={Boolean(error(field.key))} onChange={(event) => { const value = event.target.value; setDraft((current) => ({ ...current, [field.key]: value })); if (error(field.key)) validate(field.key, value); }} onBlur={(event) => validate(field.key, event.target.value)} />{error(field.key) && <small className="field-error">{error(field.key)}</small>}</label>;
  const name = fields.find((field) => field.key === "name");
  const latitude = fields.find((field) => field.key === "lat");
  const longitude = fields.find((field) => field.key === "lng");
  const title = draft.id ? "Edit place" : "Create place";
  return <ContentModal label={title} className="max-w-[44rem]" onClose={onClose}><div className="grid gap-4"><ModalHeading title={title} description="Add a place for use in your content." />{name && input(name)}<PlaceCountryField value={draft.country} error={error("country")} onChange={(country) => { setDraft((current) => ({ ...current, country })); validate("country", country); }} /><div className="grid grid-cols-2 gap-5">{latitude && input(latitude)}{longitude && input(longitude)}</div>{error("form") && <p className="m-0 text-sm text-[#b63830]">{error("form")}</p>}<ModalActions><button type="button" className={button} disabled={saving} onClick={onClose}>Cancel</button><button type="button" className={primaryButton} disabled={saving} onClick={save}>{saving ? "Saving…" : draft.id ? "Save changes" : "Create"}</button></ModalActions></div></ContentModal>;
}

function PlaceView(props: ViewProps) {
  const placeId = typeof props.node.attrs.placeId === "string" ? props.node.attrs.placeId : undefined;
  const [options, setOptions] = useState<PlaceOption[]>([]);
  const [modal, setModal] = useState<"create" | "edit" | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const selected = options.find((option) => option.id === placeId);
  const load = (query = "") => fetch(`/api/relations?type=Place&q=${encodeURIComponent(query)}`).then((response) => response.ok ? response.json() : []).then((items) => setOptions((current) => {
    const next = (items as ComboboxOption[]);
    return placeId && selected && !next.some((item) => item.id === placeId) ? [selected, ...next] : next;
  })).catch(() => {});
  useEffect(() => { load(); }, []);
  useEffect(() => { if (!placeId || selected) return; fetch(`/api/relations?type=Place&ids=${encodeURIComponent(placeId)}`).then((response) => response.ok ? response.json() : []).then((items) => setOptions((current) => [...current, ...(items as ComboboxOption[]).filter((item) => !current.some((old) => old.id === item.id))])).catch(() => {}); }, [placeId, selected]);
  const saved = (place: PlaceDraft) => { const option = { id: String(place.id), label: place.name, country: place.country, lat: place.lat, lng: place.lng, detail: `${place.lat}, ${place.lng}` }; setOptions((current) => [option, ...current.filter((item) => item.id !== option.id)]); props.updateAttributes({ placeId: option.id }); setModal(null); };
  return <><NodeViewWrapper className={`place-block${placeId ? "" : " has-empty-place"}${props.selected ? " is-component-selected" : ""}`} contentEditable={false} onMouseDown={(event: React.MouseEvent<HTMLElement>) => { if (event.shiftKey) return; if (isControl(event.target)) { event.stopPropagation(); clearComponentSelection(props); return; } event.preventDefault(); selectComponent(props); }}><div className="place-block-heading"><span className="place-block-label">Place</span><IconButton aria-label="Delete Place block" onMouseDown={(event) => event.preventDefault()} onClick={() => setConfirmingDelete(true)}><X size={17} /></IconButton></div><div className="place-block-controls"><SingleCombobox options={options} selectedId={placeId} placeholder="Search places" onQueryChange={load} onChange={(id) => props.updateAttributes({ placeId: id ?? null })} /><button type="button" className="media-library-button" onClick={() => setModal(placeId ? "edit" : "create")}>{placeId ? "Edit" : "Create new"}</button></div></NodeViewWrapper>{confirmingDelete && <ConfirmModal label="Delete Place block" title="Delete Place block?" description="This component will be removed from the document." onClose={() => setConfirmingDelete(false)} onConfirm={() => props.deleteNode()} />}{modal && <PlaceEditorModal place={modal === "edit" ? { id: placeId, collection: "places", name: selected?.label ?? "", country: selected?.country, lat: selected?.lat ?? "", lng: selected?.lng ?? "" } : undefined} onClose={() => setModal(null)} onSaved={saved} />}</>;
}

function block(name: string, content: string, component: ComponentType<ViewProps>, attrs: Record<string, unknown>) {
  return Node.create({ name, group: "block", content, isolating: true, defining: true, selectable: true, draggable: false, addAttributes: () => attrs, parseHTML: () => [{ tag: `div[data-type="${name}"]` }], renderHTML: ({ HTMLAttributes }) => content ? ["div", mergeAttributes({ "data-type": name }, HTMLAttributes), 0] : ["div", mergeAttributes({ "data-type": name }, HTMLAttributes)], addNodeView: () => ReactNodeViewRenderer(component) });
}

export const CodeBlockNode = Node.create({ name: "codeBlock", group: "block", content: "text*", isolating: true, defining: true, selectable: true, draggable: false, code: true, whitespace: "pre", addAttributes: () => ({ blockId: { default: null } }), parseHTML: () => [{ tag: 'div[data-type="codeBlock"]' }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "codeBlock" }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer(CodeView), addInputRules() { return [textblockTypeInputRule({ find: /^```$/, type: this.type })]; }, addKeyboardShortcuts() { return { Backspace: () => { const { selection } = this.editor.state; if (!selection.empty || selection.$from.parent.type !== this.type || selection.$from.parent.content.size) return false; return this.editor.commands.setNode("paragraph"); } }; } });
export const MermaidBlockNode = Node.create({ name: "mermaid", group: "block", content: "text*", isolating: true, defining: true, selectable: true, draggable: false, code: true, whitespace: "pre", addAttributes: () => ({ blockId: { default: null } }), parseHTML: () => [{ tag: 'div[data-type="mermaid"]' }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "mermaid" }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer((props) => <SyntaxView {...props} kind="mermaid" />) });
export const LatexBlockNode = Node.create({ name: "latex", group: "block", content: "text*", isolating: true, defining: true, selectable: true, draggable: false, code: true, whitespace: "pre", addAttributes: () => ({ blockId: { default: null } }), parseHTML: () => [{ tag: 'div[data-type="latex"]' }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "latex" }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer((props) => <SyntaxView {...props} kind="latex" />) });
export const QuoteBlockNode = block("quote", "block+ quoteAttribution", QuoteView, { blockId: { default: null } });
export const QuoteAttributionNode = Node.create({ name: "quoteAttribution", content: "inline*", defining: true, parseHTML: () => [{ tag: 'span[data-type="quote-attribution"]' }], renderHTML: ({ HTMLAttributes }) => ["span", mergeAttributes({ "data-type": "quote-attribution" }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer(QuoteAttributionView) });
export const NoticeBlockNode = block("notice", "block+", NoticeView, { blockId: { default: null }, intent: { default: "info" } });
export const CarouselBlockNode = block("carousel", "", CarouselView, { blockId: { default: null }, items: { default: [] } });
export const EmbedBlockNode = block("embed", "", EmbedView, { blockId: { default: null }, src: { default: "" }, title: { default: "" }, aspectRatio: { default: "video" } });
export const ComponentPreviewBlockNode = block("componentPreview", "", ComponentPreviewView, { blockId: { default: null }, componentName: { default: "" } });
export const LayoutAreaNode = Node.create({ name: "layoutArea", content: "block+", defining: true, addAttributes: () => ({ blockId: { default: null } }), parseHTML: () => [{ tag: "div[data-type=layout-area]" }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "layout-area" }, HTMLAttributes), 0], addNodeView: () => ReactNodeViewRenderer(AreaView) });
export const LayoutBlockNode = block("layout", "layoutArea+", LayoutView, { blockId: { default: null }, columns: { default: [1, 1] } });
export const PlaceBlockNode = Node.create({ name: "place", group: "block", atom: true, isolating: true, defining: true, selectable: true, draggable: false, addAttributes: () => ({ blockId: { default: null }, placeId: { default: null } }), parseHTML: () => [{ tag: 'div[data-type="place"]' }], renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes({ "data-type": "place" }, HTMLAttributes)], addNodeView: () => ReactNodeViewRenderer(PlaceView) });
const selectableComponentNames = new Set(["codeBlock", "mermaid", "latex", "quote", "notice", "carousel", "embed", "componentPreview", "place", "layout"]);
const componentKeyboard = Extension.create({
  name: "componentKeyboard",
  priority: 1000,
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        handleKeyDown(view, event) {
          if (event.key === "Backspace" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && view.state.selection.empty && view.state.selection instanceof TextSelection) {
            const { $from } = view.state.selection;
            for (let depth = $from.depth; depth > 0; depth--) {
              const node = $from.node(depth);
              if (!["notice", "mermaid", "latex", "quote"].includes(node.type.name)) continue;
              let empty = true;
              node.descendants((child) => {
                if (!["paragraph", "quoteAttribution"].includes(child.type.name)) empty = false;
                return empty;
              });
              if (!empty) return false;
              const paragraph = view.state.schema.nodes.paragraph.create();
              const position = $from.before(depth);
              const transaction = view.state.tr.replaceWith(position, position + node.nodeSize, paragraph);
              transaction.setSelection(TextSelection.near(transaction.doc.resolve(position + 1)));
              event.preventDefault();
              view.dispatch(transaction.scrollIntoView());
              return true;
            }
          }
          if (event.key === "Enter" && ["codeBlock", "mermaid", "latex"].includes(view.state.selection.$from.parent.type.name)) {
            event.preventDefault();
            view.dispatch(view.state.tr.insertText("\n").scrollIntoView());
            return true;
          }
          if (event.key === "Tab" && ["codeBlock", "mermaid", "latex"].includes(view.state.selection.$from.parent.type.name)) {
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
export const legacyBlockExtensions = [CodeBlockNode, MermaidBlockNode, LatexBlockNode, QuoteBlockNode, QuoteAttributionNode, NoticeBlockNode, CarouselBlockNode, EmbedBlockNode, ComponentPreviewBlockNode, LayoutAreaNode, LayoutBlockNode, PlaceBlockNode, componentKeyboard];
