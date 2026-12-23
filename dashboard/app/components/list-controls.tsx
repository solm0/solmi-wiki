"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { operatorsFor, postFields } from "@/lib/list-schema";
import { button, input, popover, primaryButton } from "./ui";
import { SingleCombobox, type ComboboxOption } from "./single-combobox";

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
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  useEffect(() => {
    if (!field.relation) return;
    fetch(
      `/api/relations?type=${field.relation}&q=${encodeURIComponent(value)}`,
    )
      .then((r) => r.json())
      .then(setOptions)
      .catch(() => setOptions([]));
  }, [field.relation, value]);
  const closeOthers = () => {
    setFilterOpen(false);
    setSortOpen(false);
    setColumnsOpen(false);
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
            <div className={`${popover} right-0 top-[3.3rem] w-[min(20rem,calc(100vw-1.5rem))] max-w-[calc(100vw-1.5rem)]`}>
              <strong>Filter</strong>
              <div className="grid gap-1 text-[.82rem] text-[#71808a]">
                Field
                <SingleCombobox selectOnly placeholder="Select field" selectedId={fieldKey} options={postFields.map((item) => ({ id: item.key, label: item.label }))} onChange={(id) => {
                    const next = postFields.find((item) => item.key === id) ?? postFields[1];
                    setFieldKey(next.key);
                    setOp(operatorsFor(next.kind)[0].key);
                    setValue("");
                  }} />
              </div>
              <div className="grid gap-1 text-[.82rem] text-[#71808a]">
                Operator
                <SingleCombobox selectOnly placeholder="Select operator" selectedId={op} options={operatorsFor(field.kind).map((item) => ({ id: item.key, label: item.label }))} onChange={(id) => setOp(id ?? operatorsFor(field.kind)[0].key)} />
              </div>
              {field.kind === "boolean" ? (
                <div className="grid gap-1 text-[.82rem] text-[#71808a]">
                  Value
                  <SingleCombobox selectOnly placeholder="Select value" selectedId={value} options={[{ id: "true", label: "true" }, { id: "false", label: "false" }]} onChange={(id) => setValue(id ?? "")} />
                </div>
              ) : field.kind === "select" ? (
                <div className="grid gap-1 text-[.82rem] text-[#71808a]">
                  Value
                  <SingleCombobox selectOnly placeholder="Select value" selectedId={value} options={(field.options ?? []).map((option) => ({ id: option.value, label: option.label }))} onChange={(id) => setValue(id ?? "")} />
                </div>
              ) : field.kind === "relationship" ? (
                <div className="grid gap-1 text-[.82rem] text-[#71808a]">
                  {field.relation} search
                  <SingleCombobox placeholder={`Search ${field.relation}`} selectedId={options.find((option) => option.label === value)?.id} options={options as ComboboxOption[]} onQueryChange={(query) => setValue(query)} onChange={(id) => { const option = options.find((item) => item.id === id); setValue(option?.label ?? ""); }} />
                </div>
              ) : (
                <label className="relative grid gap-1 text-[.82rem] text-[#71808a]">
                  Value
                  <input
                    className={input}
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    placeholder="Enter value"
                  />
                </label>
              )}
              <button className={button}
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
