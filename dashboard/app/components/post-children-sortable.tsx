"use client";

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowUpRight, GripVertical, Link2Off, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IconButton } from "./icon-button";
import { field, fieldError, input, optionList } from "./ui";

type PostOption = { id: string; label: string };

function SortableChild({ child, onOpen, onDetach }: { child: PostOption; onOpen: () => void; onDetach: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: child.id });
  return <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`sortable-child${isDragging ? " is-dragging" : ""}`} {...attributes}>
    <button ref={setActivatorNodeRef} type="button" className="sortable-child-handle" aria-label={`Reorder ${child.label}`} {...listeners}><GripVertical size={17} aria-hidden="true" /></button>
    <span title={child.label}>{child.label}</span>
    <div className="sortable-child-actions">
      <IconButton aria-label={`Open ${child.label}`} onClick={onOpen}><ArrowUpRight size={16} aria-hidden="true" /></IconButton>
      <IconButton aria-label={`Detach ${child.label}`} onClick={onDetach}><Link2Off size={16} aria-hidden="true" /></IconButton>
    </div>
  </li>;
}

export function PostChildrenSortable({ ids, postId, onChange, onNavigate, error }: { ids: string[]; postId?: string; onChange: (ids: string[]) => void; onNavigate: (href: string) => void; error?: string }) {
  const [children, setChildren] = useState<PostOption[]>([]);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<PostOption[]>([]);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  useEffect(() => {
    if (!ids.length) { setChildren([]); return; }
    fetch(`/api/relations?type=Post&ids=${encodeURIComponent(ids.join(","))}`)
      .then((response) => response.ok ? response.json() : [])
      .then((items: PostOption[]) => setChildren(ids.flatMap((id) => items.find((item) => item.id === id) ?? [])))
      .catch(() => setChildren([]));
  }, [ids.join(",")]);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetch(`/api/relations?type=Post&q=${encodeURIComponent(query)}`)
        .then((response) => response.ok ? response.json() : [])
        .then((items: PostOption[]) => setOptions(items))
        .catch(() => setOptions([]));
    }, 120);
    return () => window.clearTimeout(timer);
  }, [query]);

  const reorder = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(String(active.id));
    const newIndex = ids.indexOf(String(over.id));
    if (oldIndex >= 0 && newIndex >= 0) onChange(arrayMove(ids, oldIndex, newIndex));
  };
  const add = (option: PostOption) => {
    onChange([...ids, option.id]);
    setQuery("");
    setOpen(false);
  };

  return <div className={`${field} post-children`} ref={root}>
    <span>Children</span>
    <div className="child-picker">
      <input className={input} value={query} placeholder="Search posts to add" onFocus={() => setOpen(true)} onChange={(event) => { setQuery(event.target.value); setOpen(true); }} />
      <Plus size={16} aria-hidden="true" />
      {open && <div className={`${optionList} inset-x-0 top-[calc(100%+.2rem)]`}>
        {options.filter((option) => option.id !== postId && !ids.includes(option.id)).map((option) => <button type="button" key={option.id} onClick={() => add(option)}>{option.label}</button>)}
      </div>}
    </div>
    {children.length ? <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorder}><SortableContext items={ids} strategy={verticalListSortingStrategy}><ul className="sortable-children">{children.map((child) => <SortableChild key={child.id} child={child} onOpen={() => onNavigate(`/posts/${child.id}`)} onDetach={() => onChange(ids.filter((id) => id !== child.id))} />)}</ul></SortableContext></DndContext> : <p className="relationship-empty">No child posts yet.</p>}
    {error && <small className={fieldError}>{error}</small>}
  </div>;
}
