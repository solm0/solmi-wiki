"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Missing, Report, Repair } from "@/lib/missing-media";
import { button, fieldError, input, primaryButton } from "./ui";
import { ContentModal, ModalHeading, ModalActions } from "./content-modal";
async function request(body: Repair | { action: "scan" }) {
  const response = await fetch("/api/media/missing", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.message);
  return data;
}
const MissingContext = createContext<{
  report: Report;
  busy: boolean;
  error: string;
  scan: () => Promise<void>;
  repair: (args: Repair) => Promise<void>;
} | null>(null);
export function useMissingMedia() {
  return useContext(MissingContext)!;
}
export function MissingProvider({ children }: { children: ReactNode }) {
  const [report, setReport] = useState<Report>({ files: [], candidates: [] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const pending = useRef<Promise<void> | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const scan = useCallback(() => {
    if (pending.current) return pending.current;
    setBusy(true);
    pending.current = request({ action: "scan" })
      .then((data) => {
        setReport(data);
        setError("");
      })
      .catch((e) => setError(e.message || "Scan failed."))
      .finally(() => {
        setBusy(false);
        pending.current = null;
      });
    return pending.current;
  }, []);
  useEffect(() => {
    void scan();
    window.addEventListener("focus", scan);
    return () => window.removeEventListener("focus", scan);
  }, [scan, pathname]);
  const repair = async (args: Repair) => {
    await pending.current;
    await request(args);
    await pending.current;
    await scan();
    if (args.action !== "locate") router.refresh();
  };
  return (
    <MissingContext.Provider value={{ report, busy, error, scan, repair }}>
      {children}
    </MissingContext.Provider>
  );
}
export function LocateFile({
  file,
  onDone,
}: {
  file: Missing;
  onDone?: () => void;
}) {
  const { report, repair, scan, busy } = useMissingMedia();
  const [open, setOpen] = useState(false);
  const [path, setPath] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const candidates = report.candidates.filter(
    (c) =>
      c.kind === file.kind &&
      c.path
        .normalize()
        .toLowerCase()
        .includes(query.normalize().toLowerCase()),
  );
  function close() {
    if (!saving) setOpen(false);
  }
  async function submit() {
    setSaving(true);
    setError("");
    try {
      await repair({ action: "locate", id: file.id, path });
      setOpen(false);
      onDone?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to locate file.");
    } finally {
      setSaving(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className={button}
        onClick={() => {
          setOpen(true);
          setPath("");
          setQuery("");
          setError("");
          void scan();
        }}
      >
        Locate file
      </button>
      {open && (
        <ContentModal
          label="Locate file"
          onClose={close}
          className="max-w-[42rem]"
        >
          <div className="grid gap-4">
            <ModalHeading
              title="Locate file"
              description="Choose an unregistered file in your media folder. This reconnects all uses of this media ID. No files will be moved."
            />
            <small className="break-all">{file.path}</small>
            <div className="flex gap-2">
              <input
                className={input}
                aria-label="Search files"
                autoFocus
                placeholder="Search by filename or folder"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPath("");
                }}
              />
              <button
                type="button"
                className={button}
                disabled={busy || saving}
                onClick={() => scan()}
              >
                Rescan
              </button>
            </div>
            <div className="max-h-[34vh] overflow-auto">
              {candidates.map((c) => (
                <label
                  key={c.path}
                  className="flex cursor-pointer items-center gap-3 rounded p-2 text-sm hover:bg-[#e9f8f1]"
                >
                  <input
                    type="radio"
                    name="candidate"
                    checked={path === c.path}
                    onChange={() => setPath(c.path)}
                  />
                  <span className="break-all">{c.path}</span>
                </label>
              ))}
              {!candidates.length && (
                <p className="text-sm text-[#71808a]">
                  {busy
                    ? "Scanning…"
                    : "No matching files. Move the file into your media folder in Finder, then rescan. For a registered file, use Replace."}
                </p>
              )}
            </div>
            {error && (
              <small className={fieldError} role="alert">
                {error}
              </small>
            )}
            <ModalActions>
              <button
                className={button}
                type="button"
                disabled={saving}
                onClick={close}
              >
                Cancel
              </button>
              <button
                type="button"
                className={primaryButton}
                disabled={
                  busy || saving || !candidates.some((c) => c.path === path)
                }
                onClick={submit}
              >
                Reconnect all uses
              </button>
            </ModalActions>
          </div>
        </ContentModal>
      )}
    </>
  );
}
