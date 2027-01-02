"use client";
import {
  LocationDialog,
  locationLabel,
  type LocationChange,
} from "./location-dialog";
import Link from "next/link";
import { useEffect, useMemo, useState, useRef } from "react";
import type { Library, LibraryAsset } from "@/lib/media-library";
import { mediaPreview, MediaTile } from "../components/media-picker";
import { SingleCombobox } from "../components/single-combobox";
import {
  ContentModal,
  ModalHeading,
  ModalActions,
} from "../components/content-modal";
import { button, primaryButton, input, fieldError } from "../components/ui";
import { useMissingMedia } from "../components/missing-media";

const visibility = [
  { id: "all", label: "All images" },
  { id: "included", label: "Included" },
  { id: "excluded", label: "Excluded" },
  { id: "missing", label: "Missing location" },
  { id: "country", label: "Missing country" },
  { id: "city", label: "Missing city" },
  { id: "complete", label: "Has location" },
];
const kinds = [
  { id: "all", label: "All media" },
  { id: "image", label: "Images" },
  { id: "video", label: "Videos" },
  { id: "audio", label: "Audio" },
  { id: "unused", label: "Unreferenced" },
];

export function MediaBrowser({ photobook }: { photobook: boolean }) {
  const { report } = useMissingMedia();
  const [library, setLibrary] = useState<Library>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(photobook ? "included" : "all");
  const [post, setPost] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [reload, setReload] = useState(0);
  const [preview, setPreview] = useState<LibraryAsset>();
  const [limit, setLimit] = useState(96);
  const anchor = useRef<number | null>(null);
  function clear() {
    setSelected([]);
    anchor.current = null;
  }
  function reset() {
    clear();
    setLimit(96);
    setNotice("");
  }
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/media?library=1" + (photobook ? "&locations=1" : ""), {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const data: Library = await res.json();
        setLibrary(data);
        setError("");
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError("Could not load media. Reload to try again.");
      });
    return () => controller.abort();
  }, [report, photobook, reload]);
  const result = useMemo(() => {
    const assets = library?.assets ?? [];
    const byId = new Map(assets.map((a) => [a.id, a]));
    const q = query.trim().normalize().toLowerCase();
    const groups = photobook
      ? (library?.groups ?? []).filter((g) => !post || post === g.postId)
      : [{ title: "", postId: "", ids: assets.map((a) => a.id) }];
    const filtered = groups
      .map((group) => ({
        ...group,
        ids: group.ids.filter((id) => {
          const a = byId.get(id)!;
          if (
            photobook &&
            filter !== "all" &&
            a.excludeFromPhotobook !== (filter === "excluded")
          )
            return false;
          if (photobook) {
            if (filter === "country" && a.location?.country) return false;
            if (filter === "city" && a.location?.city) return false;
            const complete = !!(a.location?.country && a.location.city);
            if (
              (filter === "missing" && complete) ||
              (filter === "complete" && !complete)
            )
              return false;
          }
          if (
            !photobook &&
            filter !== "all" &&
            (filter === "unused"
              ? Object.keys(a.posts).length > 0
              : a.kind !== filter)
          )
            return false;
          return (
            !q ||
            [
              a.path,
              ...(photobook
                ? [group.title, locationLabel(a.location), a.location?.country]
                : Object.values(a.posts)),
            ]
              .join(" ")
              .normalize()
              .toLowerCase()
              .includes(q)
          );
        }),
      }))
      .filter((g) => g.ids.length);
    const ordered = filtered.flatMap((g) => g.ids);
    return { groups: filtered, ordered, ids: [...new Set(ordered)], byId };
  }, [library, photobook, query, filter, post]);
  function toggle(ids: string[]) {
    const next = new Set(selected);
    const remove = ids.every((id) => next.has(id));
    for (const id of ids)
      if (remove) next.delete(id);
      else next.add(id);
    setSelected([...next]);
    setNotice("");
  }
  function select(id: string, position: number, shift: boolean) {
    if (shift && anchor.current !== null) {
      setSelected([
        ...new Set([
          ...selected,
          ...result.ordered.slice(
            Math.min(position, anchor.current),
            Math.max(position, anchor.current) + 1,
          ),
        ]),
      ]);
    } else toggle([id]);
    anchor.current = position;
  }
  async function save(excludeFromPhotobook: boolean) {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/media", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selected, excludeFromPhotobook }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.message);
        return;
      }
      const ids = new Set(selected);
      setLibrary(
        (current) =>
          current && {
            ...current,
            assets: current.assets.map((a) =>
              ids.has(a.id) ? { ...a, excludeFromPhotobook } : a,
            ),
          },
      );
      setReload((n) => n + 1);
      setNotice(
        body.updated +
          " image" +
          (body.updated === 1 ? "" : "s") +
          (excludeFromPhotobook ? " excluded." : " included."),
      );
      clear();
    } catch {
      setError("Could not update the photobook. Try again.");
    } finally {
      setSaving(false);
    }
  }
  const editable = selected.flatMap((id) => {
    const a = result.byId.get(id);
    return a && !a.excludeFromPhotobook ? [a] : [];
  });
  function savedLocation(changes: LocationChange[]) {
    const values = new Map(changes.map((c) => [c.id, c.location]));
    setLibrary(
      (current) =>
        current && {
          ...current,
          assets: current.assets.map((a) =>
            values.has(a.id) ? { ...a, location: values.get(a.id) } : a,
          ),
        },
    );
    setEditing(false);
    clear();
    setNotice(
      "Location updated for " +
        changes.length +
        (changes.length === 1 ? " image." : " images."),
    );
    setReload((n) => n + 1);
  }
  const indexes = new Map(selected.map((id, i) => [id, i]));
  let offset = 0;
  return (
    <main className="flex min-h-0 flex-col gap-4 px-8 py-6 max-md:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="m-0 text-2xl font-semibold">
            {photobook ? "Photobook" : "Media library"}
          </h1>
          <p className="mt-1 text-sm text-[#71808a]">
            {photobook
              ? "Images from published 방랑 posts. Excluding an image hides it across the photobook and keeps it in posts."
              : "Browse available files and see where they are used."}
          </p>
        </div>
        <span className="text-sm text-[#71808a]">
          {library
            ? result.ids.length.toLocaleString("en") +
              " " +
              (photobook ? "images" : "files")
            : "Loading…"}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          aria-label="Search media"
          placeholder={
            photobook
              ? "Search by location, post or filename"
              : "Search by post title, folder or filename"
          }
          className={input + " flex-1 basis-56"}
          value={query}
          disabled={saving}
          onChange={(e) => {
            setQuery(e.target.value);
            reset();
          }}
        />
        {photobook && (
          <div className="w-72 max-w-full">
            <SingleCombobox
              options={
                library?.groups.map((g) => ({
                  id: g.postId,
                  label: g.title,
                })) ?? []
              }
              selectedId={post}
              placeholder="All posts"
              onChange={(v) => {
                setPost(v ?? "");
                reset();
              }}
            />
          </div>
        )}
        <div className="w-44">
          <SingleCombobox
            selectOnly
            selectedId={filter}
            placeholder="Filter"
            options={photobook ? visibility : kinds}
            onChange={(v) => {
              setFilter(v ?? "all");
              reset();
            }}
          />
        </div>
      </div>
      {photobook && (
        <div className="flex flex-wrap items-start gap-2 text-sm">
          <button
            type="button"
            className={button}
            disabled={saving || !result.ids.length}
            onClick={() => {
              setSelected(result.ids);
              anchor.current = null;
              setNotice("");
            }}
          >
            Select all ({result.ids.length})
          </button>
          <button
            type="button"
            className={button}
            disabled={saving || !selected.length}
            onClick={clear}
          >
            Clear
          </button>
          <span aria-live="polite" className="mr-auto py-2">
            {selected.length} selected
          </span>
          <div className="ml-auto flex flex-col items-end gap-2">
            <div className="flex gap-2" role="group" aria-label="Photobook visibility">
              <button
                className={button}
                disabled={
                  saving ||
                  !selected.some((id) => result.byId.get(id)?.excludeFromPhotobook)
                }
                onClick={() => save(false)}
              >
                Include
              </button>
              <button
                className={primaryButton}
                disabled={
                  saving ||
                  !selected.some((id) => !result.byId.get(id)?.excludeFromPhotobook)
                }
                onClick={() => save(true)}
              >
                Exclude from photobook
              </button>
            </div>
            <button
              className={button}
              disabled={saving || !editable.length}
              onClick={() => setEditing(true)}
            >
              Edit location
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className={fieldError} role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="text-sm text-[#057249]">
          {notice}
        </p>
      )}
      <div
        key={JSON.stringify([query, filter, post])}
        className="min-h-0 flex-1 overflow-auto"
      >
        {library && !result.ids.length && (
          <p className="p-6 text-center text-sm text-[#71808a]">
            No matching media.
          </p>
        )}
        {result.groups.map((g) => {
          const start = offset;
          offset += g.ids.length;
          if (start >= limit) return null;
          return (
            <section key={g.postId} className="mb-7">
              {photobook && (
                <div className="mb-3 flex items-center justify-between gap-3">
                  <Link
                    className="font-semibold hover:text-[#057249] hover:underline"
                    href={"/posts/" + g.postId}
                  >
                    {g.title}
                  </Link>
                  <button
                    className={button + " shrink-0 text-sm"}
                    disabled={saving}
                    onClick={() => {
                      toggle(g.ids);
                      anchor.current = null;
                    }}
                  >
                    {g.ids.every((id) => indexes.has(id))
                      ? "Deselect"
                      : "Select"}{" "}
                    group ({g.ids.length})
                  </button>
                </div>
              )}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-3">
                {g.ids.slice(0, limit - start).map((id, i) => {
                  const a = result.byId.get(id)!;
                  return (
                    <MediaTile
                      key={id}
                      asset={a}
                      caption={
                        photobook && !a.excludeFromPhotobook
                          ? locationLabel(a.location) || "No location"
                          : undefined
                      }
                      disabled={saving}
                      excluded={photobook && a.excludeFromPhotobook}
                      index={indexes.get(id)}
                      onClick={(e) =>
                        photobook
                          ? select(id, start + i, e.shiftKey)
                          : setPreview(a)
                      }
                    />
                  );
                })}
              </div>
            </section>
          );
        })}
        {result.ordered.length > limit && (
          <button
            className={button + " w-full"}
            onClick={() => setLimit(limit + 96)}
          >
            Show more
          </button>
        )}
      </div>
      {editing && library && (
        <LocationDialog
          photos={editable}
          assets={library.assets}
          skipped={selected.length - editable.length}
          onClose={() => setEditing(false)}
          onSave={savedLocation}
        />
      )}
      {preview && (
        <ContentModal
          label="Media details"
          onClose={() => setPreview(undefined)}
        >
          <div className="grid max-h-[80vh] gap-4 overflow-auto">
            <ModalHeading title="Media details" description={preview.kind} />
            <img
              className="max-h-[40vh] w-full object-contain"
              alt=""
              src={mediaPreview(preview.id)}
            />
            <small className="break-all">{preview.path}</small>
            <strong>Referenced by</strong>
            {!Object.keys(preview.posts).length && (
              <small>No saved posts.</small>
            )}
            {Object.entries(preview.posts).map(([id, title]) => (
              <Link
                key={id}
                href={"/posts/" + id}
                className="hover:text-[#057249] hover:underline"
              >
                {title}
              </Link>
            ))}
            <ModalActions>
              <button className={button} onClick={() => setPreview(undefined)}>
                Close
              </button>
            </ModalActions>
          </div>
        </ContentModal>
      )}
    </main>
  );
}
