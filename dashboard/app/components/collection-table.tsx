"use client";

import Link from "next/link";
import { useState } from "react";
import type { Collection, CollectionRow } from "@/lib/db";
import { button } from "./ui";

export function CollectionTable({
  collection,
  columns,
  initialRows,
  total,
  initialPage,
  query,
}: {
  collection: Collection;
  columns: string[];
  initialRows: CollectionRow[];
  total: number;
  initialPage: number;
  query: Record<string, string | undefined>;
}) {
  const [rows, setRows] = useState(initialRows);
  const [page, setPage] = useState(initialPage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const loadMore = async () => {
    setLoading(true);
    setError(undefined);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) if (value && key !== "page") params.set(key, value);
    params.set("page", String(page + 1));
    try {
      const response = await fetch(`/api/items/${collection}?${params}`);
      if (!response.ok) throw new Error("Unable to load more items.");
      const result = await response.json() as { rows?: CollectionRow[] };
      const next = result.rows ?? [];
      setRows((current) => [...current, ...next.filter((row) => !current.some((existing) => existing.id === row.id))]);
      setPage((current) => current + 1);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load more items.");
    } finally {
      setLoading(false);
    }
  };
  return <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[.7rem] border border-[#dfe2e5] bg-white">
    <div className="min-h-0 flex-1 overflow-auto">
      <table className="w-full min-w-[44rem] border-collapse [&_td]:border-b [&_td]:border-[#dfe2e5] [&_td]:px-4 [&_td]:py-3.5 [&_td]:align-top [&_td:first-child]:w-[28%] [&_td:first-child]:font-semibold [&_td:nth-child(2)]:w-[20%] [&_td:nth-child(2)]:text-[#71808a] [&_td:nth-child(3)]:text-[#71808a] [&_th]:sticky [&_th]:top-0 [&_th]:z-2 [&_th]:border-b [&_th]:border-[#dfe2e5] [&_th]:bg-white [&_th]:px-4 [&_th]:py-3.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-semibold [&_th]:text-[#71808a] [&_a:hover]:text-[#057249]">
        <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={row.id}>{columns.map((column) => <td key={column}>{column === "title" ? <Link href={`/${collection}/${row.id}`}>{row.primary}</Link> : column === "content" ? row.preview : column === "publishedAt" ? row.secondary : row.id}</td>)}</tr>)}</tbody>
      </table>
      {rows.length < total && <div className="flex items-center justify-center border-t border-[#dfe2e5] p-3"><button type="button" className={button} disabled={loading} onClick={loadMore}>{loading ? "Loading…" : "Load more"}</button></div>}
      {error && <p className="m-0 px-4 pb-3 text-sm text-[#b63830]" role="alert">{error}</p>}
    </div>
  </div>;
}
