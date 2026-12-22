"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { operatorsFor, postFields, type ListField } from "@/lib/list-schema";
import { button, input, popover, primaryButton } from "./ui";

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
      <div className="relative flex items-center justify-start gap-4 max-md:flex-col max-md:items-stretch text-sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go({
              search: String(new FormData(e.currentTarget).get("search") ?? ""),
            });
          }}
          className="flex gap-2"
        >
          <input
            className={`${input} w-[min(14rem,45vw)] py-2 max-md:w-full`}
            name="search"
            defaultValue={params.get("search") ?? ""}
            placeholder={`Search ${label}`}
          />
          <button className={button} onClick={closeOthers}>Search</button>
        </form>
        <span className="relative inline-block">
          <button
            className={`${button} bg-[#e9f2ff] text-[#2865d6] hover:bg-[#dceaff]`}
            onClick={() => {
              setFilterOpen(!filterOpen);
              setSortOpen(false);
              setColumnsOpen(false);
            }}
          >
            Filter
          </button>
          {filterOpen && (
            <div className={`${popover} right-0 top-[3.3rem] w-[min(20rem,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)] [&_label]:grid [&_label]:gap-1 [&_label]:text-[.82rem] [&_label]:text-[#71808a] [&_select]:w-full [&_select]:rounded-[.4rem] [&_select]:border [&_select]:border-[#dfe2e5] [&_select]:bg-transparent [&_select]:p-[.65rem] [&_input]:w-full [&_input]:rounded-[.4rem] [&_input]:border [&_input]:border-[#dfe2e5] [&_input]:bg-transparent [&_input]:p-[.65rem]`}>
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
        <button className={button}
          onClick={() => {
            closeOthers();
            router.push("?");
          }}
        >
          Reset to defaults
        </button>
        {canCreate && <Link
          className={primaryButton}
          onClick={closeOthers}
          href={`${pathname}/create`}
        >
          Create {singularLabel}
        </Link>}
      </div>
      {params.get("field") && (
        <div className="my-4 inline-flex items-center gap-2 rounded-full bg-[#edf0f3] px-3 py-1.5 text-[#71808a] [&_button]:border-0 [&_button]:bg-transparent [&_button]:font-inherit [&_button]:text-inherit">
          {field.label} {op} {params.get("value")}{" "}
          <button onClick={() => go({ field: "", op: "", value: "" })}>
            ×
          </button>
        </div>
      )}
      <div className="my-5 text-[1.05rem] [&_button]:border-0 [&_button]:bg-transparent [&_button]:p-0 [&_button]:font-inherit [&_button]:text-inherit [&_button]:opacity-50 [&_button]:transition-opacity [&_button:hover]:opacity-70">
        Showing{" "}
        <b>
          {total ? `${(page - 1) * 50 + 1}–${(page - 1) * 50 + shown}` : "0"}
        </b>{" "}
        of{" "}
        <b>
          {total} {label}
        </b>
        , sorted by{" "}
        <span className="relative inline-block">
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
            <div className={`${popover} right-0 top-full mt-2 min-w-56 p-2 [&_button]:rounded-[.35rem] [&_button]:p-2 [&_button]:text-left [&_button:hover]:bg-[#e9f2ff] [&_button:hover]:text-[#2865d6]`}>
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
        <span className="relative inline-block">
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
            <div className={`${popover} right-0 top-[3.3rem] max-h-[32rem] w-[min(18rem,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)] overflow-auto`}>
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
