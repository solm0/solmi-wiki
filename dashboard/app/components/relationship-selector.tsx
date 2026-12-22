"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { field, fieldDescription, fieldError, input, optionList } from "./ui";

type Kind = "Post" | "Tag" | "Keyword" | "Place";
type Option = { id: string; label: string };
const paths: Record<Kind, string> = {
  Post: "posts",
  Tag: "tags",
  Keyword: "keywords",
  Place: "places",
};
export function RelationshipSelector({
  label,
  description,
  type,
  ids,
  onChange,
  onBlur,
  error,
  multiple = true,
  onNavigate,
  readOnly = false,
}: {
  label: string;
  description?: string;
  type: Kind;
  ids: string[];
  onChange: (ids: string[]) => void;
  onBlur?: () => void;
  error?: string;
  multiple?: boolean;
  onNavigate?: (href: string) => void;
  readOnly?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<Option[]>([]);
  const [selected, setSelected] = useState<Option[]>([]);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLLabelElement>(null);
  useEffect(() => {
    if (!ids.length) {
      setSelected([]);
      return;
    }
    fetch(`/api/relations?type=${type}&ids=${ids.join(",")}`)
      .then((r) => r.json())
      .then(setSelected);
  }, [type, ids.join(",")]);
  useEffect(() => {
    if (readOnly) return;
    const timer = setTimeout(
      () =>
        fetch(`/api/relations?type=${type}&q=${encodeURIComponent(query)}`)
          .then((r) => r.json())
          .then(setOptions),
      120,
    );
    return () => clearTimeout(timer);
  }, [type, query, readOnly]);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  const add = (option: Option) => {
    const next = multiple ? [...new Set([...ids, option.id])] : [option.id];
    onChange(next);
    setQuery("");
  };
  return (
    <label className={`${field} relationship`} ref={root}>
      <span>{label}</span>
      {description && <small className={fieldDescription}>{description}</small>}
      {!readOnly && <input className={input}
        value={query}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${type}-relationship-error` : undefined}
        onFocus={() => setOpen(true)}
        onBlur={onBlur}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        placeholder={`Search ${label}`}
      />}
      <div className="chips">
        {selected.map((option) => (
          <span className="chip" key={option.id}>
            {!readOnly && (type === "Tag" || type === "Keyword") ? (
              <Link
                href={`/${paths[type]}/${option.id}`}
                onClick={(event) => {
                  if (!onNavigate) return;
                  event.preventDefault();
                  onNavigate(`/${paths[type]}/${option.id}`);
                }}
              >
                {option.label}
              </Link>
            ) : (
              <span>{option.label}</span>
            )}
            {!readOnly && <button
              type="button"
              aria-label={`Remove ${option.label}`}
              onClick={() => onChange(ids.filter((id) => id !== option.id))}
            >
              ×
            </button>}
          </span>
        ))}
      </div>
      {error && <small className={fieldError} id={`${type}-relationship-error`}>{error}</small>}
      {!readOnly && open && (
        <div className={`${optionList} inset-x-0 top-full max-h-52`}>
          {options
            .filter((option) => !ids.includes(option.id))
            .map((option) => (
              <button
                type="button"
                key={option.id}
                onClick={() => {
                  add(option);
                  setOpen(false);
                }}
              >
                {option.label}
              </button>
            ))}
        </div>
      )}
    </label>
  );
}
