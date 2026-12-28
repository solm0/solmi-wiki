"use client";

import { useEffect, useState } from "react";
import { SingleCombobox, type ComboboxOption } from "./single-combobox";

type Option = { id: string; label: string };

export function PostCombobox({
  selectedId,
  excludeId,
  onChange,
}: {
  selectedId?: string;
  excludeId?: string;
  onChange: (id?: string, label?: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedOptions, setSelectedOptions] = useState<Option[]>([]);
  const [searchOptions, setSearchOptions] = useState<Option[]>([]);
  useEffect(() => {
    if (!selectedId) {
      setSelectedOptions([]);
      return;
    }
    fetch(`/api/relations?type=Post&ids=${encodeURIComponent(selectedId)}`)
      .then((response) => response.ok ? response.json() : [])
      .then((items: Option[]) => setSelectedOptions(items))
      .catch(() => setSelectedOptions([]));
  }, [selectedId]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetch(`/api/relations?type=Post&q=${encodeURIComponent(query)}`)
        .then((response) => response.ok ? response.json() : [])
        .then(setSearchOptions)
        .catch(() => setSearchOptions([]));
    }, 120);
    return () => window.clearTimeout(timer);
  }, [query]);
  const visible: ComboboxOption[] = (selectedId ? selectedOptions : searchOptions).filter((option) => option.id !== excludeId);
  return <SingleCombobox options={visible} selectedId={selectedId} placeholder="Current post" onChange={(id) => onChange(id, visible.find((option) => option.id === id)?.label)} onQueryChange={setQuery} />;
}
