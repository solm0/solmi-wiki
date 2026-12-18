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
export const legacyBlockExtensions = [CodeBlockNode, QuoteBlockNode, NoticeBlockNode, CarouselBlockNode, EmbedBlockNode, ComponentPreviewBlockNode, LayoutAreaNode, LayoutBlockNode];
