"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { IconButton } from "./icon-button";

export type ComboboxOption = { id: string; label: string; detail?: string };
export type ComboboxOptionAction = { ariaLabel: string; onAction: () => void };
export type EnhancedComboboxOption = ComboboxOption & {
  connected?: boolean;
  action?: ComboboxOptionAction;
};

export function SingleCombobox({
  options,
  selectedId,
  placeholder,
  onChange,
  onQueryChange,
}: {
  options: EnhancedComboboxOption[];
  selectedId?: string;
  placeholder: string;
  onChange: (id?: string) => void;
  onQueryChange?: (query: string) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((option) => option.id === selectedId);
  const visible = useMemo(() => options.filter((option) => option.label.toLowerCase().includes(query.toLowerCase())), [options, query]);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return <div className="internal-combobox" ref={root}>
    {selected ? <div className="internal-combobox-selected"><span>{selected.label}</span><IconButton aria-label={`Clear selected ${placeholder}`} onClick={() => { setQuery(""); onChange(); }}><X size={17} /></IconButton></div> : <input value={query} placeholder={placeholder} onFocus={() => { setOpen(true); onQueryChange?.(query); }} onChange={(event) => { setQuery(event.target.value); setOpen(true); onQueryChange?.(event.target.value); }} />}
    {open && !selected && <div className="selector-options internal-combobox-options">
      {visible.map((option) => <div className="internal-combobox-option" key={option.id}><button type="button" onClick={() => { setQuery(""); setOpen(false); onChange(option.id); }}><span>{option.label}</span>{option.detail && <small>{option.detail}</small>}</button>{option.connected && <span className="combobox-connected-dot" aria-label="Connected to content" />}{option.action && <IconButton aria-label={option.action.ariaLabel} onMouseDown={(event) => event.preventDefault()} onClick={(event) => { event.stopPropagation(); option.action?.onAction(); }}><X size={16} /></IconButton>}</div>)}
    </div>}
  </div>;
}
