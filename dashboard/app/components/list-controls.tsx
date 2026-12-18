"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { operatorsFor, postFields, type ListField } from "@/lib/list-schema";

export function ListControls({
  label,
  singularLabel,
  total,
  page,
  sort,
  dir,
  columns,
  canCreate = true,
}: {
  label: string;
  singularLabel: string;
  total: number;
  page: number;
  sort: string;
  dir: string;
  columns: string[];
  canCreate?: boolean;
}) {
  const router = useRouter(),
    params = useSearchParams(),
    pathname = usePathname();
  const [filterOpen, setFilterOpen] = useState(false),
    [sortOpen, setSortOpen] = useState(false),
    [columnsOpen, setColumnsOpen] = useState(false),
    [relationOpen, setRelationOpen] = useState(false),
    [options, setOptions] = useState<{ id: string; label: string }[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const [fieldKey, setFieldKey] = useState(params.get("field") ?? "title");
  const field = postFields.find((x) => x.key === fieldKey) ?? postFields[1];
  const [op, setOp] = useState(
    params.get("op") ?? operatorsFor(field.kind)[0].key,
  );
  const [value, setValue] = useState(params.get("value") ?? "");
  const go = (next: Record<string, string>) => {
    const p = new URLSearchParams(params);
    Object.entries(next).forEach(([k, v]) => (v ? p.set(k, v) : p.delete(k)));
    p.set("page", "1");
    router.push(`?${p}`);
  };
  const selected = new Set(columns);
  const toggle = (key: string) => {
    const next = new Set(selected);
    next.has(key) ? next.delete(key) : next.add(key);
    go({ columns: [...next].join(",") });
  };
  const shown = Math.min(50, Math.max(total - (page - 1) * 50, 0));
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) {
        setFilterOpen(false);
        setSortOpen(false);
        setColumnsOpen(false);
        setRelationOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => {
    if (!relationOpen || !field.relation) return;
    fetch(
      `/api/relations?type=${field.relation}&q=${encodeURIComponent(value)}`,
    )
      .then((r) => r.json())
      .then(setOptions)
      .catch(() => setOptions([]));
  }, [relationOpen, field.relation, value]);
  const closeOthers = () => {
    setFilterOpen(false);
    setSortOpen(false);
    setColumnsOpen(false);
    setRelationOpen(false);
  };
  return (
    <div ref={root}>
      <div className="collection-toolbar">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go({
              search: String(new FormData(e.currentTarget).get("search") ?? ""),
            });
          }}
        >
          <input
            name="search"
            defaultValue={params.get("search") ?? ""}
            placeholder={`Search ${label}`}
          />
          <button onClick={closeOthers}>Search</button>
        </form>
        <span className="popup-anchor">
          <button
            className="filter-button"
            onClick={() => {
              setFilterOpen(!filterOpen);
              setSortOpen(false);
              setColumnsOpen(false);
            }}
          >
            Filter
          </button>
          {filterOpen && (
            <div className="filter-popover">
              <strong>Filter</strong>
              <label>
                Field
                <select
                  value={fieldKey}
                  onChange={(e) => {
                    const next = postFields.find(
                      (x) => x.key === e.target.value,
                    ) as ListField;
                    setFieldKey(next.key);
                    setOp(operatorsFor(next.kind)[0].key);
                    setValue("");
                  }}
                >
                  {postFields.map((x) => (
                    <option value={x.key} key={x.key}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Operator
                <select value={op} onChange={(e) => setOp(e.target.value)}>
                  {operatorsFor(field.kind).map((x) => (
                    <option value={x.key} key={x.key}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
              {field.kind === "boolean" ? (
                <label>
                  Value
                  <select
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  >
                    <option value="true">true</option>
                    <option value="false">false</option>
                  </select>
                </label>
              ) : field.kind === "select" ? (
                <label>
                  Value
                  <select
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                  >
                    <option value="">Select status</option>
                    {field.options?.map((option) => (
                      <option value={option.value} key={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className="relation-label">
                  {field.kind === "relationship"
                    ? `${field.relation} search`
                    : "Value"}
                  <input
                    value={value}
                    onFocus={() => setRelationOpen(true)}
                    onChange={(e) => {
                      setValue(e.target.value);
                      setRelationOpen(true);
                    }}
                    placeholder={
                      field.kind === "relationship"
                        ? "Search and select relation…"
                        : "Enter value"
                    }
                  />
                  {field.kind === "relationship" && relationOpen && (
                    <div className="relation-options">
                      {options.map((option) => (
                        <button
                          key={option.id}
                          onClick={() => {
                            setValue(option.label);
                            setRelationOpen(false);
                          }}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  )}
                </label>
              )}
              <button
                onClick={() => {
                  go({ field: field.key, op, value });
                  setFilterOpen(false);
                }}
              >
                Apply filter
              </button>
            </div>
          )}
        </span>
        <button
          onClick={() => {
            closeOthers();
            router.push("?");
          }}
        >
          Reset to defaults
        </button>
        {canCreate && <Link
          className="create"
          onClick={closeOthers}
          href={`${pathname}/create`}
        >
          Create {singularLabel}
        </Link>}
      </div>
      {params.get("field") && (
        <div className="filter-chip">
          {field.label} {op} {params.get("value")}{" "}
          <button onClick={() => go({ field: "", op: "", value: "" })}>
            ×
          </button>
        </div>
      )}
      <div className="list-status">
        Showing{" "}
        <b>
          {total ? `${(page - 1) * 50 + 1}–${(page - 1) * 50 + shown}` : "0"}
        </b>{" "}
        of{" "}
        <b>
          {total} {label}
        </b>
        , sorted by{" "}
        <span className="popup-anchor">
          <button
            onClick={() => {
              setSortOpen(!sortOpen);
              setColumnsOpen(false);
              setFilterOpen(false);
            }}
          >
            {postFields.find((x) => x.key === sort)?.label ?? sort}
          </button>
          {sortOpen && (
            <div className="sort-popover">
              {postFields
                .filter((x) => x.sortable)
                .map((x) => (
                  <button
                    key={x.key}
                    onClick={() => {
                      go({ sort: x.key });
                      setSortOpen(false);
                    }}
                  >
                    {x.label}
                  </button>
                ))}
            </div>
          )}
        </span>{" "}
        <button
          onClick={() => {
            closeOthers();
            go({ dir: dir === "asc" ? "desc" : "asc" });
          }}
        >
          {dir === "asc" ? "ascending" : "descending"}
        </button>{" "}
        with{" "}
        <span className="popup-anchor">
          <button
            onClick={() => {
              setColumnsOpen(!columnsOpen);
              setSortOpen(false);
              setFilterOpen(false);
            }}
          >
            {columns.length} columns
          </button>
          {columnsOpen && (
            <div className="filter-popover columns-popover">
              <strong>Columns</strong>
              {postFields.map((x) => (
                <label className="check" key={x.key}>
                  <input
                    type="checkbox"
                    checked={selected.has(x.key)}
                    onChange={() => toggle(x.key)}
                  />
                  {x.label}
                </label>
              ))}
            </div>
          )}
        </span>
      </div>
    </div>
  );
}
