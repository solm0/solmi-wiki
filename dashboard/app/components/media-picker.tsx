"use client";
import { useState, useRef } from "react";
import { useParams } from "next/navigation";
import { button, primaryButton, fieldError, input } from "./ui";

export type Asset = {
  id: string;
  kind: "image" | "video" | "audio";
  path: string;
  posts?: Record<string, string>;
};
export function mediaPreview(id: string) {
  return "/api/media?id=" + encodeURIComponent(id);
}
export function MediaPicker({
  value,
  error,
  disabled,
  multiple,
  onSelect,
  onError,
  previewClassName = "w-full",
}: {
  value: string;
  error?: string;
  disabled?: boolean;
  multiple?: boolean;
  onSelect: (assets: Asset[]) => void;
  onError: (message?: string) => void;
  previewClassName?: string;
}) {
  const file = useRef<HTMLInputElement>(null);
  const postId = String(useParams()?.id ?? "");
  const [library, setLibrary] = useState<Asset[]>();
  const [selection, setSelection] = useState<Asset[]>([]);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(48);
  const [busy, setBusy] = useState(false);
  function choose(items: Asset[]) {
    onError();
    onSelect(items);
    setLibrary(undefined);
    setSelection([]);
  }
  async function find() {
    setBusy(true);
    try {
      const res = await fetch("/api/media");
      if (!res.ok) throw Error();
      const assets: Asset[] = await res.json();
      setLibrary(
        assets
          .filter((a) => multiple || a.kind === "image")
          .sort(
            (a, b) => Number(!!b.posts?.[postId]) - Number(!!a.posts?.[postId]),
          ),
      );
      setQuery("");
      setLimit(48);
    } catch {
      onError("Cannot load the media library.");
    } finally {
      setBusy(false);
    }
  }
  async function upload(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    try {
      const imported = [];
      for (const item of files) {
        const body = new FormData();
        body.set("file", item);
        body.set("postId", postId);
        const res = await fetch("/api/media", { method: "POST", body });
        const asset = await res.json();
        if (!res.ok) {
          onError(asset.message);
          return;
        }
        imported.push(asset);
      }
      choose(imported);
    } catch {
      onError("Import failed. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const filtered = library?.filter((a) =>
    [a.path, ...Object.values(a.posts ?? {})]
      .join(" ")
      .normalize()
      .toLowerCase()
      .includes(query.normalize().trim().toLowerCase()),
  );
  return (
    <div className="grid gap-2">
      {!disabled && (
        <div className="flex gap-2">
          <button
            className={button}
            disabled={busy}
            type="button"
            onClick={() => (library ? setLibrary(undefined) : find())}
          >
            {library ? "Close" : "Find"}
          </button>
          <button
            className={button}
            disabled={busy}
            type="button"
            onClick={() => file.current?.click()}
          >
            Import
          </button>
          {value && !multiple && (
            <button type="button" className={button} onClick={() => choose([])}>
              Remove
            </button>
          )}
          <input
            ref={file}
            type="file"
            hidden
            accept={multiple ? "image/*,video/*,audio/*" : "image/*"}
            multiple={multiple}
            onChange={(e) => {
              upload(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </div>
      )}
      {busy && <small>Loading media…</small>}
      {filtered && (
        <>
          <input
            className={input}
            autoFocus
            placeholder="Search by post title, folder or filename"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLimit(48);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
            }}
          />
          <div className="grid max-h-[30vh] grid-cols-4 gap-2 overflow-auto">
            {filtered.slice(0, limit).map((asset) => {
              const index = selection.findIndex((i) => i.id === asset.id);
              return (
                <button
                  type="button"
                  className="relative rounded border border-[#dfe2e5] p-1 hover:bg-[#e9f8f1] aria-pressed:border-[#00b975]"
                  key={asset.id}
                  title={asset.path}
                  aria-pressed={index >= 0}
                  onClick={() =>
                    multiple
                      ? setSelection(
                          index < 0
                            ? [...selection, asset]
                            : selection.filter((a) => a.id !== asset.id),
                        )
                      : choose([asset])
                  }
                >
                  <img
                    loading="lazy"
                    className="aspect-square w-full object-cover"
                    src={mediaPreview(asset.id)}
                    alt=""
                  />
                  <small className="block truncate">
                    {asset.path.split("/").pop()}
                  </small>
                  {index >= 0 && (
                    <span className="absolute top-1 right-1 rounded bg-[#008754] px-1 text-white">
                      {index + 1}
                    </span>
                  )}
                </button>
              );
            })}
            {filtered.length > limit && (
              <button
                type="button"
                className={button}
                onClick={() => setLimit(limit + 48)}
              >
                More
              </button>
            )}
          </div>
          {!filtered.length && <small>No matching files.</small>}
          {multiple && (
            <button
              type="button"
              className={primaryButton}
              disabled={!selection.length}
              onClick={() => choose(selection)}
            >
              Use selected ({selection.length})
            </button>
          )}
        </>
      )}
      {value && !library && (
        <img
          key={value}
          className={
            previewClassName + " max-h-[24vh] object-contain object-left"
          }
          alt="Selected media"
          src={mediaPreview(value)}
          onError={() => onError("Media preview unavailable.")}
        />
      )}
      {error && <small className={fieldError}>{error}</small>}
    </div>
  );
}
