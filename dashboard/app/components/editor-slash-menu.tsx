"use client";

export const slashCommands = [
  { type: "internalLink", label: "Internal link" },
  { type: "codeBlock", label: "Code block" },
  { type: "mermaid", label: "Mermaid diagram" },
  { type: "latex", label: "LaTeX" },
  { type: "place", label: "Place" },
  { type: "quote", label: "Quote" },
  { type: "notice", label: "Notice" },
  { type: "carousel", label: "Carousel" },
  { type: "embed", label: "Embed" },
  { type: "componentPreview", label: "Component preview" },
  { type: "layout", label: "Layout" },
  { type: "blockquote", label: "Block quote" },
  { type: "horizontalRule", label: "Divider" },
] as const;

export type SlashCommand = (typeof slashCommands)[number]["type"];
export type SlashPopover = { query: string; from: number; position: { left: number; top: number } };

export function matchingSlashCommands(query: string) {
  return slashCommands.filter(({ type, label }) =>
    type.toLowerCase().includes(query) || label.toLowerCase().replace(/\s/g, "").includes(query),
  );
}

export function EditorSlashMenu({ popover, onSelect }: { popover: SlashPopover; onSelect: (type: SlashCommand) => void }) {
  return <div className="slash-popover" style={{ left: popover.position.left, top: popover.position.top }} role="listbox">
    {matchingSlashCommands(popover.query).map(({ type, label }, index) =>
      <button type="button" className={index === 0 ? "active" : ""} key={type} onMouseDown={(event) => { event.preventDefault(); onSelect(type); }}>{label}</button>,
    )}
  </div>;
}
