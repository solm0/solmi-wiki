"use client";

import { useComboboxDismiss } from "./use-combobox-dismiss";

import { useMemo, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { IconButton } from "./icon-button";
import { control, input } from "./ui";

export type ComboboxOption = { id: string; label: string; detail?: string };
export type ComboboxOptionAction = { ariaLabel: string; onAction: () => void };
export type EnhancedComboboxOption = ComboboxOption & {
  connected?: boolean;
  action?: ComboboxOptionAction;
};

/** The option list shared by internal links, relationship pickers, and compact menus. */
export function ComboboxDropdown({ options, onChange, className = "" }: { options: EnhancedComboboxOption[]; onChange: (id: string) => void; className?: string }) {
  return <div className={`selector-options internal-combobox-options ${className}`.trim()} role="listbox">
    {options.map((option) => <div className="internal-combobox-option" key={option.id}><button type="button" onClick={() => onChange(option.id)}><span>{option.label}</span>{option.detail && <small>{option.detail}</small>}</button>{option.connected && <span className="combobox-connected-dot" aria-label="Connected to content" />}{option.action && <IconButton aria-label={option.action.ariaLabel} onMouseDown={(event) => event.preventDefault()} onClick={(event) => { event.stopPropagation(); option.action?.onAction(); }}><X size={16} /></IconButton>}</div>)}
  </div>;
}

export function SingleCombobox({
  options,
  selectedId,
  placeholder,
  onChange,
  onQueryChange,
  onSelectedClick,
  selectOnly = false,
  freeText,
}: {
  options: EnhancedComboboxOption[];
  selectedId?: string;
  placeholder: string;
  onChange: (id?: string) => void;
  onQueryChange?: (query: string) => void;
  /** Lets relationship fields retain navigation from a selected value. */
  onSelectedClick?: () => void;
  /** Reuses the dashboard's existing option-menu treatment for fixed choices. */
  selectOnly?: boolean;
  /** Keep typed values even when no existing option matches. */
  freeText?: { value: string; id: string; maxLength: number; disabled?: boolean };
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [search, setQuery] = useState("");
  const query = freeText?.value ?? search;
  const selected = options.find((option) => option.id === selectedId);
  const visible = useMemo(() => options.filter((option) => option.label.toLowerCase().includes(query.toLowerCase())), [options, query]);
  useComboboxDismiss(root, open, setOpen);
  return <div className="internal-combobox" ref={root}>
    {selectOnly ? <button type="button" className={`internal-combobox-selected ${control} flex items-center justify-between text-left focus:border-[#00b975] focus:outline-none focus:ring-3 focus:ring-[#00b975]/22`} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}><span>{selected?.label ?? placeholder}</span><ChevronDown size={17} aria-hidden="true" /></button> : selected ? <div className={`internal-combobox-selected ${control} flex items-center justify-between`}><span className="min-w-0 flex-1 truncate" role={onSelectedClick ? "button" : undefined} tabIndex={onSelectedClick ? 0 : undefined} onClick={onSelectedClick} onKeyDown={(event) => { if (onSelectedClick && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onSelectedClick(); } }}>{selected.label}</span><IconButton aria-label={`Clear selected ${placeholder}`} onClick={(event) => { event.stopPropagation(); setQuery(""); onChange(); }}><X size={17} /></IconButton></div> : <input id={freeText?.id} maxLength={freeText?.maxLength} disabled={freeText?.disabled} className={input} value={query} placeholder={placeholder} onClick={() => setOpen(true)} onFocus={() => { setOpen(true); onQueryChange?.(query); }} onChange={(event) => { if (freeText) onChange(event.target.value); else setQuery(event.target.value); setOpen(true); onQueryChange?.(event.target.value); }} />}
    {open && (!freeText || (!freeText.disabled && visible.length > 0)) && (selectOnly || !selected) && <ComboboxDropdown options={visible} onChange={(id) => { setQuery(""); setOpen(false); onChange(id); }} />}
  </div>;
}
