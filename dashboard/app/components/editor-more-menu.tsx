"use client";

import { Ellipsis } from "lucide-react";
import type { ComponentProps } from "react";
import { slashCommands, type SlashCommand } from "./editor-slash-menu";

const moreCommands = slashCommands.filter(({ type }) => type !== "blockquote" && type !== "horizontalRule" && type !== "internalLink");

export function EditorMoreMenu({ open, position, onToggle, onSelect, tooltipProps }: {
  open: boolean;
  position: { left: number; top: number } | null;
  onToggle: (button: HTMLButtonElement) => void;
  onSelect: (type: SlashCommand) => void;
  tooltipProps: Pick<ComponentProps<"button">, "onMouseEnter" | "onMouseLeave" | "onFocus" | "onBlur">;
}) {
  return <div className="toolbar-menu">
    <button type="button" data-tooltip="more" aria-label="more" className={open ? "active" : ""} onMouseDown={(event) => { event.preventDefault(); onToggle(event.currentTarget); }} {...tooltipProps}><Ellipsis /></button>
    {open && <div className="toolbar-dropdown" style={position ?? undefined}>
      {moreCommands.map(({ type, label }) => <button key={type} type="button" className="toolbar-menu-item" onMouseDown={(event) => { event.preventDefault(); onSelect(type); }}>{label}</button>)}
    </div>}
  </div>;
}
