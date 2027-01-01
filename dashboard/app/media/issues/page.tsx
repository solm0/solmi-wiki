"use client";
import { useState } from "react";
import Link from "next/link";
import { LocateFile, useMissingMedia } from "../../components/missing-media";
import {
  ContentModal,
  ModalActions,
  ModalHeading,
} from "../../components/content-modal";
import { MediaPicker, type Asset } from "../../components/media-picker";
import {
  button,
  primaryButton,
  dangerButton,
  input,
  fieldError,
} from "../../components/ui";
import type { Missing, Usage } from "@/lib/missing-media";

type Edit = { file: Missing; use: Usage; action: "remove" | "replace" };
function RepairDialog({
  edit: { file, use, action },
  close,
}: {
  edit: Edit;
  close: () => void;
}) {
  const { repair } = useMissingMedia();
  const [replacement, setReplacement] = useState<Asset>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  const replace = action === "replace";
  const title = replace ? "Replace media" : "Remove reference?";
  async function submit() {
    if (replace && !replacement) {
      setError("Select a replacement.");
      return;
    }
    setSaving(true);
    try {
      await repair({
        id: file.id,
        action,
        postId: use.postId,
        label: use.label,
        revision: use.revision,
        replacement: replacement?.id,
      });
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this change.");
      setSaving(false);
    }
  }
  return (
    <ContentModal
      label={title}
      className="max-w-[42rem]"
      onClose={() => {
        if (!saving) close();
      }}
    >
      <div className="grid max-h-[82vh] gap-4 overflow-auto">
        <ModalHeading
          title={title}
          description="This updates only the selected reference in the saved post. Other uses and files are unchanged."
        />
        <div className="grid gap-1 text-sm">
          <strong>{use.title}</strong>
          {use.label}
          <small className="break-all">{file.path}</small>
        </div>
        {replace && (
          <MediaPicker
            forPost={use.postId}
            disabled={saving}
            value={replacement?.id ?? ""}
            imagesOnly={use.label === "Thumbnail"}
            onSelect={(items) => setReplacement(items[0])}
            onError={setError}
          />
        )}
        {error && (
          <small role="alert" className={fieldError}>
            {error}
          </small>
        )}
        <ModalActions>
          <button className={button} disabled={saving} onClick={close}>
            Cancel
          </button>
          <button
            className={replace ? primaryButton : dangerButton}
            disabled={saving || !!error || (replace && !replacement)}
            onClick={submit}
          >
            {replace ? "Replace" : "Remove"}
          </button>
        </ModalActions>
      </div>
    </ContentModal>
  );
}

export default function MissingMediaPage() {
  const { report, busy, error, scan } = useMissingMedia();
  const [query, setQuery] = useState("");
  const [edit, setEdit] = useState<Edit>();
  const used = report.files.filter((f) => f.uses.length);
  const posts = new Set(used.flatMap((f) => f.uses.map((u) => u.postId)));
  const files = used.filter((f) =>
    [f.path, ...f.uses.map((u) => u.title)]
      .join(" ")
      .normalize()
      .toLowerCase()
      .includes(query.normalize().trim().toLowerCase()),
  );
  const unused = report.files.filter((f) => !f.uses.length);
  return (
    <>
      <main className="flex min-h-0 flex-col gap-5 overflow-auto p-8 max-md:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="m-0 text-2xl font-semibold">Missing media</h1>
            <p aria-live="polite" className="mt-1 text-sm text-[#71808a]">
              {used.length} missing in use · {posts.size} affected posts ·{" "}
              {unused.length} unreferenced
            </p>
          </div>
          <div className="flex gap-2">
            <input
              type="search"
              className={input}
              placeholder="Search by path or post"
              aria-label="Search by path or post"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              className={button + " whitespace-nowrap"}
              disabled={busy}
              onClick={() => scan()}
            >
              {busy ? "Scanning…" : "Rescan"}
            </button>
          </div>
        </div>
        {error && (
          <p role="alert" className={fieldError}>
            {error}
          </p>
        )}
        <div className="rounded-[.7rem] border border-[#dfe2e5] bg-white">
          {files.map((file) => (
            <section
              key={file.id}
              className="grid gap-5 border-b border-[#dfe2e5] p-5 last:border-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]"
            >
              <div className="flex flex-col items-start gap-2">
                <strong className="break-all">
                  {file.path.split("/").pop()}
                </strong>
                <small className="break-all text-[#71808a]">{file.path}</small>
                <LocateFile file={file} />
              </div>
              <div>
                {file.uses.map((use) => (
                  <div
                    key={use.postId + use.label}
                    className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dfe2e5] py-3 first:pt-0 last:border-0"
                  >
                    <div className="grid min-w-0 flex-1 gap-1">
                      <Link
                        className="break-words font-semibold hover:text-[#057249] hover:underline"
                        href={"/posts/" + use.postId}
                      >
                        {use.title || "Untitled"}
                      </Link>
                      <small className="text-[#71808a]">
                        {use.status === "published" ? "Published" : "Draft"} ·{" "}
                        {use.label}
                      </small>
                    </div>
                    <div className="flex gap-2">
                      <button
                        className={button}
                        onClick={() =>
                          setEdit({ file, use, action: "replace" })
                        }
                      >
                        Replace
                      </button>
                      <button
                        className={dangerButton}
                        onClick={() => setEdit({ file, use, action: "remove" })}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
          {!files.length && (
            <p className="p-6 text-center text-sm text-[#71808a]">
              {busy
                ? "Scanning media…"
                : error
                  ? "Scan unavailable."
                  : query
                    ? "No matching references."
                    : "All referenced media files are available."}
            </p>
          )}
        </div>
        {!!unused.length && (
          <details>
            <summary className="cursor-pointer">
              Missing files with no references ({unused.length})
            </summary>
            {unused
              .filter((f) =>
                f.path
                  .normalize()
                  .toLowerCase()
                  .includes(query.normalize().toLowerCase()),
              )
              .map((file) => (
                <div
                  key={file.id}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <small className="break-all">{file.path}</small>
                  <LocateFile file={file} />
                </div>
              ))}
          </details>
        )}
      </main>
      {edit && <RepairDialog edit={edit} close={() => setEdit(undefined)} />}
    </>
  );
}
