"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { ContentEditor } from "./content-editor";
import { RelationshipSelector } from "./relationship-selector";
import { Sidebar } from "./sidebar";
import {
  editorSchemas,
  isCollectionReadOnly,
  type EditorCollection,
  type EditorField,
} from "@/lib/editor-schema";

type Collection = EditorCollection;
type Item = Record<string, unknown> & {
  id?: string;
  collection: Collection;
  content?: object;
  keywordIds?: string[];
  placeIds?: string[];
  tagId?: string;
  categoryId?: string;
};
type FieldError = { field: string; message: string };
const labels: Record<Collection, string> = {
  posts: "Posts",
  tags: "Tags",
  keywords: "Keywords",
  places: "Places",
  categories: "Categories",
};
const copy = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

export function ItemEditor({
  initial,
  create,
}: {
  initial: Item;
  create: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<Item>(() => copy(initial));
  const [snapshot, setSnapshot] = useState(() => JSON.stringify(initial));
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dependency, setDependency] = useState<string[]>([]);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(
    null,
  );
  const dirty = JSON.stringify(draft) !== snapshot;
  const collection = draft.collection;
  const collectionReadOnly = isCollectionReadOnly(collection);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  const set = (key: string, value: unknown) =>
    setDraft(value === undefined ? draft : { ...draft, [key]: value });
  const fieldError = (key: string) =>
    errors.find((error) => error.field === key)?.message;
  const navigate = (href: string) => {
    if (dirty) setPendingNavigation(href);
    else router.push(href);
  };
  async function save() {
    setSaving(true);
    setErrors([]);
    try {
      const response = await fetch(
        `/api/items/${collection}${create ? "" : `/${draft.id}`}`,
        {
          method: create ? "POST" : "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(draft),
        },
      );
      const result = await response.json();
      if (!response.ok) {
        setErrors(
          result.errors ?? [{ field: "form", message: "저장하지 못했습니다." }],
        );
        return;
      }
      setDraft(result.item);
      setSnapshot(JSON.stringify(result.item));
      if (create) router.replace(`/${collection}/${result.item.id}`);
    } catch {
      setErrors([
        { field: "form", message: "네트워크 오류로 저장하지 못했습니다." },
      ]);
    } finally {
      setSaving(false);
    }
  }
  async function remove() {
    if (!draft.id) return;
    setSaving(true);
    setDependency([]);
    const response = await fetch(`/api/items/${collection}/${draft.id}`, {
      method: "DELETE",
    });
    const result = await response.json();
    setSaving(false);
    if (response.status === 409) {
      setDependency(result.dependency ?? []);
      return;
    }
    if (!response.ok) {
      setErrors(
        result.errors ?? [{ field: "form", message: "삭제하지 못했습니다." }],
      );
      return;
    }
    router.push(`/${collection}`);
  }
  const formError = errors.find((error) => error.field === "form")?.message;
  return (
    <div className="admin-shell editor-shell">
      <Sidebar active={collection} onNavigate={navigate} />
      <section className="admin-main editor-page">
        <header className="global-header">
          <strong>min3rd</strong>
          <nav className="breadcrumb" aria-label="경로">
            <Link
              href={`/${collection}`}
              onClick={(event) => {
                event.preventDefault();
                navigate(`/${collection}`);
              }}
            >
              {labels[collection]}
            </Link>
            <ChevronRight size={16} aria-hidden="true" />
            <span>
              {create ? "Create" : String(draft.title ?? draft.name ?? "")}
            </span>
          </nav>
        </header>
        <main className="editor-form">
          <SchemaFields
            draft={draft}
            create={create}
            collectionReadOnly={collectionReadOnly}
            set={set}
            error={fieldError}
            onNavigate={navigate}
          />
        </main>
        <div className="editor-toolbar">
          <span className={dirty ? "dirty" : "saved"}>
            {dirty ? "저장되지 않은 변경사항" : "저장됨"}
          </span>
          {formError && <span className="form-error">{formError}</span>}
          <div>
            {!collectionReadOnly && <button
              type="button"
              className="save"
              disabled={!dirty || saving}
              onClick={save}
            >
              {saving ? "저장 중…" : "Save changes"}
            </button>}
            {!create && !collectionReadOnly && (
              <button
                type="button"
                className="delete"
                disabled={saving}
                onClick={() => setConfirming(true)}
              >
                Delete
              </button>
            )}
          </div>
        </div>
        {confirming && (
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal">
              <h2>{String(draft.title ?? draft.name)}을 삭제할까요?</h2>
              <p>
                삭제하면 연결된 콘텐츠의 표시와 관계에 영향을 줄 수 있습니다.
              </p>
              {dependency.length > 0 && (
                <>
                  <p className="form-error">
                    먼저 다음 항목의 관계를 해제하세요.
                  </p>
                  <ul>
                    {dependency.map((name) => (
                      <li key={name}>{name}</li>
                    ))}
                  </ul>
                </>
              )}
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false);
                    setDependency([]);
                  }}
                >
                  Cancel
                </button>
                {!dependency.length && (
                  <button type="button" className="delete" onClick={remove}>
                    Delete
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
        {pendingNavigation && (
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal">
              <h2>변경사항을 버릴까요?</h2>
              <p>저장하지 않은 변경사항은 사라집니다.</p>
              <div>
                <button
                  type="button"
                  onClick={() => setPendingNavigation(null)}
                >
                  Keep editing
                </button>
                <button
                  type="button"
                  className="delete"
                  onClick={() => router.push(pendingNavigation)}
                >
                  Discard changes
                </button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function TextField({
  label,
  value,
  set,
  name,
  error,
  type = "text",
  required = false,
  readOnly = false,
  description,
}: {
  label: string;
  value: unknown;
  set: (key: string, value: unknown) => void;
  name: string;
  error?: string;
  type?: string;
  required?: boolean;
  readOnly?: boolean;
  description?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <FieldDescription>{description}</FieldDescription>
      <input
        type={type}
        value={String(value ?? "")}
        required={required}
        readOnly={readOnly}
        onChange={readOnly ? undefined : (event) => set(name, event.target.value)}
      />
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}
function FieldDescription({ children }: { children?: string }) {
  return children ? <small className="field-description">{children}</small> : null;
}

function CopyField({ label, value, description }: { label: string; value: string; description?: string }) {
  const [copied, setCopied] = useState(false);
  async function copyValue() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="field">
      <span>{label}</span>
      <FieldDescription>{description}</FieldDescription>
      <button type="button" className="copy-field" onClick={copyValue}>
        <span>{value}</span>
        <b aria-live="polite">{copied ? "Copied" : ""}</b>
      </button>
    </div>
  );
}
function SchemaFields({
  draft,
  create,
  collectionReadOnly,
  set,
  error,
  onNavigate,
}: {
  draft: Item;
  create: boolean;
  collectionReadOnly: boolean;
  set: (key: string, value: unknown) => void;
  error: (key: string) => string | undefined;
  onNavigate: (href: string) => void;
}) {
  const fields = editorSchemas[draft.collection].fields.filter(
    (field) => !field.editOnly || !create,
  );
  const groups = fields.reduce<{ fields: EditorField[]; row?: string }[]>(
    (rows, field) => {
      const previous = rows.at(-1);
      if (field.row && previous?.row === field.row) previous.fields.push(field);
      else rows.push({ row: field.row, fields: [field] });
      return rows;
    },
    [],
  );
  return (
    <>
      {groups.map((group, index) =>
        group.fields.length > 1 ? (
          <div
            className={
              group.row === "flags"
                ? "checks"
                : `field-row ${group.fields.some((field) => field.width === "fifth") ? "order-row" : ""}`
            }
            key={`${group.row}-${index}`}
          >
            {group.fields.map((field) => (
              <SchemaField
                field={field}
                draft={draft}
                set={set}
                error={error(field.key)}
                onNavigate={onNavigate}
                readOnly={collectionReadOnly || field.readOnly}
                key={field.key}
              />
            ))}
          </div>
        ) : group.fields[0].width === "fifth" ? (
          <div className="field-row order-row" key={`${group.row}-${index}`}>
            <SchemaField
              field={group.fields[0]}
              draft={draft}
              set={set}
              error={error(group.fields[0].key)}
              onNavigate={onNavigate}
              readOnly={collectionReadOnly || group.fields[0].readOnly}
            />
          </div>
        ) : (
          <SchemaField
            field={group.fields[0]}
            draft={draft}
            set={set}
            error={error(group.fields[0].key)}
            onNavigate={onNavigate}
            readOnly={collectionReadOnly || group.fields[0].readOnly}
          />
        ),
      )}
    </>
  );
}

function SchemaField({
  field,
  draft,
  set,
  error,
  onNavigate,
  readOnly = false,
}: {
  field: EditorField;
  draft: Item;
  set: (key: string, value: unknown) => void;
  error?: string;
  onNavigate: (href: string) => void;
  readOnly?: boolean;
}) {
  const blockHover = readOnly
    ? { onMouseOverCapture: (event: React.MouseEvent) => event.stopPropagation() }
    : {};
  if (field.type === "copy")
    return <CopyField label={field.label} value={String(draft.id ?? "")} description={field.description} />;
  if (field.type === "document")
    return (
      <div className={readOnly ? "field readonly-field" : "field"} {...blockHover}>
        <span>{field.label}</span>
        <FieldDescription>{field.description}</FieldDescription>
        <ContentEditor
          value={draft.content ?? { type: "doc", content: [] }}
          onChange={(content) => set(field.key, content)}
          readOnly={readOnly}
        />
      </div>
    );
  if (field.type === "relationship" && field.relation) {
    const raw = draft[field.key];
    const ids = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : [];
    return (
      <div className={`field-wrap${readOnly ? " readonly-field" : ""}`} {...blockHover}>
      <RelationshipSelector
        label={field.label}
        description={field.description}
        type={field.relation}
        ids={ids}
        multiple={field.multiple}
        readOnly={readOnly}
        onChange={(next) =>
          set(field.key, field.multiple ? next : (next[0] ?? ""))
        }
        onNavigate={onNavigate}
      />
      </div>
    );
  }
  if (field.type === "checkbox")
    return (
      <div className={`field-wrap${readOnly ? " readonly-field" : ""}`} {...blockHover}>
      <label className="check">
        <input
          type="checkbox"
          checked={Boolean(draft[field.key])}
          disabled={readOnly}
          onChange={readOnly ? undefined : (event) => set(field.key, event.target.checked)}
        />
        {field.label}
      </label>
      <FieldDescription>{field.description}</FieldDescription>
      </div>
    );
  if (field.type === "segmented")
    return (
      <label className={readOnly ? "field readonly-field" : "field"} {...blockHover}>
        <span>{field.label}</span>
        <FieldDescription>{field.description}</FieldDescription>
        <div className="status-toggle">
          {field.options?.map((option) => (
            <button
              type="button"
              disabled={readOnly}
              className={draft[field.key] === option.value ? "active" : ""}
              onClick={readOnly ? undefined : () => set(field.key, option.value)}
              key={option.value}
            >
              {option.label}
            </button>
          ))}
        </div>
      </label>
    );
  return (
    <div className={`field-wrap${readOnly ? " readonly-field" : ""}`} {...blockHover}>
      <TextField
      label={field.label}
      description={field.description}
      name={field.key}
      type={
        field.type === "datetime"
          ? "datetime-local"
          : field.type === "number"
            ? "number"
            : "text"
      }
      value={draft[field.key]}
      set={set}
      error={error}
      required={field.required}
      readOnly={readOnly}
    />
    </div>
  );
}
