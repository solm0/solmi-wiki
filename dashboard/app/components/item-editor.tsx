"use client";
import { PlaceCountryField } from "./country-picker";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { ContentEditor } from "./content-editor";
import { RelationshipSelector } from "./relationship-selector";
import { useMissingMedia } from "./missing-media";
import { MediaPicker } from "./media-picker";
import { Sidebar } from "./sidebar";
import { PostChildrenSortable } from "./post-children-sortable";
import { SingleCombobox, type ComboboxOption } from "./single-combobox";
import { button, dangerButton, primaryButton } from "./ui";
import {
  editorSchemas,
  isCollectionReadOnly,
  type EditorCollection,
  type EditorField,
} from "@/lib/editor-schema";
import { validateEditorField } from "@/lib/editor-validation";
import type { ContentFieldError } from "@/lib/content-errors";

type Collection = EditorCollection;
type Item = Record<string, unknown> & {
  id?: string;
  collection: Collection;
  content?: object;
  keywordIds?: string[];
  placeIds?: string[];
  tagId?: string;
  childIds?: string[];
  parentPost?: { id: string; label: string } | null;
};
type FieldError = ContentFieldError;
const labels: Record<Collection, string> = {
  posts: "Posts",
  tags: "Tags",
  keywords: "Keywords",
  places: "Places",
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
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dependency, setDependency] = useState<string[]>([]);
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(
    null,
  );
  const [resetToken, setResetToken] = useState(0);
  const dirty = JSON.stringify(draft) !== snapshot;
  const collection = draft.collection;
  const { scan: scanMedia } = useMissingMedia();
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
  const set = (key: string, value: unknown) => {
    setDraft(value === undefined ? draft : { ...draft, [key]: value });
    const field = editorSchemas[collection].fields.find((item) => item.key === key);
    const validationError = field ? validateEditorField(field, value) : undefined;
    if (touched.has(key) || errors.some((error) => error.field === key))
      setErrors((current) => [
        ...current.filter((error) => error.field !== key),
        ...(validationError ? [validationError] : []),
      ]);
  };
  const validateFieldOnBlur = (key: string, value: unknown) => {
    setTouched((current) => new Set(current).add(key));
    const field = editorSchemas[collection].fields.find((item) => item.key === key);
    const validationError = field ? validateEditorField(field, value) : undefined;
    setErrors((current) => [
      ...current.filter((error) => error.field !== key),
      ...(validationError ? [validationError] : []),
    ]);
  };
  const fieldError = (key: string) =>
    errors.find((error) => error.field === key)?.message;
  const fieldErrors = (key: string) => errors.filter((error) => error.field === key);
  const setFieldError = (field: string, message?: string) =>
    setErrors((current) => [
      ...current.filter((error) => error.field !== field),
      ...(message ? [{ field, message }] : []),
    ]);
  const navigate = (href: string) => {
    if (dirty) setPendingNavigation(href);
    else router.push(href);
  };
  const discardChanges = () => {
    setDraft(copy(JSON.parse(snapshot)));
    setErrors([]);
    setTouched(new Set());
    setResetToken((value) => value + 1);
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
          result.errors ?? [{ field: "form", message: "Unable to save changes." }],
        );
        return;
      }
      if (collection === "posts") void scanMedia();
      setDraft(result.item);
      setSnapshot(JSON.stringify(result.item));
      if (create) router.replace(`/${collection}/${result.item.id}`);
    } catch {
      setErrors([
        { field: "form", message: "Unable to save changes because of a network error." },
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
        result.errors ?? [{ field: "form", message: "Unable to delete this item." }],
      );
      return;
    }
    router.push(`/${collection}`);
  }
  const formError = errors.find((error) => error.field === "form")?.message;
  return (
    <div className="grid min-h-dvh grid-cols-[auto_minmax(0,1fr)]">
      <Sidebar active={collection} onNavigate={navigate} />
      <section className="grid h-dvh min-w-0 grid-rows-[4rem_minmax(0,1fr)_auto]">
        <header className="flex h-16 items-center gap-4 border-b border-[#dfe2e5] bg-white/94 px-8 backdrop-blur-xl max-md:px-4">
          <nav className="flex min-w-0 items-center gap-2 [&_a]:font-semibold [&_a]:text-[#394a54] [&_a:hover]:text-[#057249] [&_span]:truncate" aria-label="Breadcrumb">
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
        <main className="mx-auto grid h-full w-full max-w-[58rem] content-start gap-5 overflow-auto p-8">
          <SchemaFields
            draft={draft}
            create={create}
            collectionReadOnly={collectionReadOnly}
            set={set}
            error={fieldError}
            errorsForField={fieldErrors}
            setFieldError={setFieldError}
            onBlur={validateFieldOnBlur}
            onNavigate={navigate}
            resetToken={resetToken}
          />
        </main>
        <div className="z-4 flex min-h-[4.5rem] items-center justify-between gap-4 border-t border-[#dfe2e5] bg-white/96 px-8 backdrop-blur-xl max-md:px-4">
          <div className="flex gap-2.5">
            {!create && !collectionReadOnly && (
              <button
                type="button"
                className={dangerButton}
                disabled={saving}
                onClick={() => setConfirming(true)}
              >
                Delete
              </button>
            )}
            {formError && <span className="text-[#b63830]">{formError}</span>}
          </div>
          <div className="flex gap-2.5">
            {dirty && <button type="button" className={button} disabled={saving} onClick={discardChanges}>Discard changes</button>}
            {!collectionReadOnly && <button
              type="button"
              className={primaryButton}
              disabled={!dirty || saving}
              onClick={save}
            >
              {saving ? "Saving…" : "Save changes"}
            </button>}
          </div>
        </div>
        {confirming && (
          <div className="modal-backdrop" role="dialog" aria-modal="true">
            <div className="modal">
              <h2>Delete {String(draft.title ?? draft.name)}?</h2>
              <p>
                Deleting this item may affect linked content and relationships.
              </p>
              {dependency.length > 0 && (
                <>
                  <p className="form-error">
                    Remove the relationship from these items first.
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
              <h2>Discard changes?</h2>
              <p>Your unsaved changes will be lost.</p>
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
  min,
  max,
  placeholder,
  onBlur,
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
  min?: number;
  max?: number;
  placeholder?: string;
  onBlur: (key: string, value: unknown) => void;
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
        min={min}
        max={max}
        placeholder={placeholder}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${name}-error` : undefined}
        readOnly={readOnly}
        onChange={readOnly ? undefined : (event) => set(name, event.target.value)}
        onBlur={(event) => onBlur(name, event.target.value)}
      />
      {error && <small className="field-error" id={`${name}-error`}>{error}</small>}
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
  errorsForField,
  setFieldError,
  onBlur,
  onNavigate,
  resetToken,
}: {
  draft: Item;
  create: boolean;
  collectionReadOnly: boolean;
  set: (key: string, value: unknown) => void;
  error: (key: string) => string | undefined;
  errorsForField: (key: string) => FieldError[];
  setFieldError: (field: string, message?: string) => void;
  onBlur: (key: string, value: unknown) => void;
  onNavigate: (href: string) => void;
  resetToken: number;
}) {
  const fields = editorSchemas[draft.collection].fields
    .filter((field) => !field.editOnly || !create);
  const sections = editorSchemas[draft.collection].sections ?? [
    { id: "default", fields: fields.map((field) => field.key) },
  ];
  const groups = fields.reduce<{ fields: EditorField[]; row?: string }[]>(
    (rows, field) => {
      const previous = rows.at(-1);
      if (field.row && previous?.row === field.row) previous.fields.push(field);
      else rows.push({ row: field.row, fields: [field] });
      return rows;
    },
    [],
  );
  const renderGroup = (group: { fields: EditorField[]; row?: string }, index: number) =>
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
            contentErrors={errorsForField(field.key)}
            setFieldError={setFieldError}
            onBlur={onBlur}
            onNavigate={onNavigate}
            resetToken={resetToken}
            readOnly={collectionReadOnly || field.readOnly}
            key={field.key}
          />
        ))}
      </div>
    ) : group.fields[0].width !== "full" ? (
      <div className={`field-row ${group.fields[0].width}-row`} key={`${group.row}-${index}`}>
        <SchemaField field={group.fields[0]} draft={draft} set={set} error={error(group.fields[0].key)} contentErrors={errorsForField(group.fields[0].key)} setFieldError={setFieldError} onBlur={onBlur} onNavigate={onNavigate} resetToken={resetToken} readOnly={collectionReadOnly || group.fields[0].readOnly} />
      </div>
    ) : (
      <SchemaField key={`${group.row}-${index}`} field={group.fields[0]} draft={draft} set={set} error={error(group.fields[0].key)} contentErrors={errorsForField(group.fields[0].key)} setFieldError={setFieldError} onBlur={onBlur} onNavigate={onNavigate} resetToken={resetToken} readOnly={collectionReadOnly || group.fields[0].readOnly} />
    );
  return (
    <div className="grid gap-24">
      {sections.map((section) => {
        const keys = new Set(section.fields);
        return <div className="grid gap-7" key={section.id}>{groups.filter((group) => group.fields.some((field) => keys.has(field.key))).map(renderGroup)}</div>;
      })}
    </div>
  );
}

function SchemaField({
  field,
  draft,
  set,
  error,
  contentErrors = [],
  setFieldError,
  onBlur,
  onNavigate,
  resetToken,
  readOnly = false,
}: {
  field: EditorField;
  draft: Item;
  set: (key: string, value: unknown) => void;
  error?: string;
  contentErrors?: FieldError[];
  setFieldError: (field: string, message?: string) => void;
  onBlur: (key: string, value: unknown) => void;
  onNavigate: (href: string) => void;
  resetToken: number;
  readOnly?: boolean;
}) {
  const parent = draft.parentPost as { id: string; label: string } | null | undefined;
  const [parentOptions, setParentOptions] = useState<ComboboxOption[]>(() => parent ? [parent] : []);
  useEffect(() => {
    if (!parent || parentOptions.some((option) => option.id === parent.id)) return;
    setParentOptions((current) => [parent, ...current]);
  }, [parent?.id, parent?.label]);
  const loadParentOptions = (query = "") => {
    fetch(`/api/relations?type=Post&q=${encodeURIComponent(query)}`)
      .then((response) => response.ok ? response.json() : [])
      .then((items: ComboboxOption[]) => setParentOptions((current) => [
        ...items,
        ...current.filter((option) => !items.some((item) => item.id === option.id)),
      ]))
      .catch(() => {});
  };
  const blockHover = readOnly
    ? { onMouseOverCapture: (event: React.MouseEvent) => event.stopPropagation() }
    : {};
  if (field.type === "copy")
    return <CopyField label={field.label} value={String(draft.id ?? "")} description={field.description} />;
  if (field.type === "document")
    return (
      <div
        className={readOnly ? "field readonly-field" : "field"}
        onBlurCapture={readOnly ? undefined : () => onBlur(field.key, draft[field.key])}
        {...blockHover}
      >
        <span>{field.label}</span>
        <FieldDescription>{field.description}</FieldDescription>
        <ContentEditor
          key={resetToken}
          value={draft.content ?? { type: "doc", content: [] }}
          onChange={(content) => set(field.key, content)}
          onValidationChange={(message) => setFieldError(field.key, message)}
          postId={typeof draft.id === "string" ? draft.id : undefined}
          postTitle={typeof draft.title === "string" ? draft.title : undefined}
          onNavigate={onNavigate}
          readOnly={readOnly}
          validationErrors={contentErrors}
        />
      </div>
    );
  if (field.type === "children")
    return <PostChildrenSortable
      ids={(draft.childIds as string[] | undefined) ?? []}
      postId={typeof draft.id === "string" ? draft.id : undefined}
      onChange={(ids) => set(field.key, ids)}
      onNavigate={onNavigate}
      error={error}
    />;
  if (field.type === "country")
    return <PlaceCountryField value={draft.country as string | null} error={error} onChange={(code) => set(field.key, code)} />;
  if (field.type === "parentPost") {
    return <div className="field parent-post-field"><span>{field.label}</span><SingleCombobox options={parentOptions} selectedId={parent?.id} placeholder="Search posts" onQueryChange={loadParentOptions} onChange={(id) => set(field.key, id ? parentOptions.find((option) => option.id === id) ?? null : null)} onSelectedClick={parent ? () => onNavigate(`/posts/${parent.id}`) : undefined} />{error && <small className="field-error">{error}</small>}</div>;
  }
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
        error={error}
        onBlur={() => onBlur(field.key, draft[field.key])}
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
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${field.key}-error` : undefined}
          disabled={readOnly}
          onChange={readOnly ? undefined : (event) => {
            set(field.key, event.target.checked);
            onBlur(field.key, event.target.checked);
          }}
        />
        {field.label}
      </label>
      <FieldDescription>{field.description}</FieldDescription>
      {error && <small className="field-error" id={`${field.key}-error`}>{error}</small>}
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
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${field.key}-error` : undefined}
              onClick={readOnly ? undefined : () => set(field.key, option.value)}
              onBlur={() => onBlur(field.key, draft[field.key])}
              key={option.value}
            >
              {option.label}
            </button>
          ))}
        </div>
        {error && <small className="field-error" id={`${field.key}-error`}>{error}</small>}
      </label>
    );
  return (
    <div className={`field-wrap${readOnly ? " readonly-field" : ""}`} {...blockHover}>
      {field.key === "thumbnail" ? (
        <div className="field">
          <span>{field.label}</span>
          <FieldDescription>{field.description}</FieldDescription>
          <MediaPicker
            value={String(draft.thumbnail ?? "")}
            previewClassName="w-1/2"
            error={error}
            disabled={readOnly}
            onSelect={(items) => set(field.key, items[0]?.id ?? "")}
            onError={(message) => setFieldError(field.key, message)}
          />
        </div>
      ) : <TextField
      label={field.label}
      description={field.description}
      name={field.key}
      type={
        field.type === "date"
          ? "date"
          : field.type === "datetime"
            ? "datetime-local"
          : field.type === "number"
            ? "number"
            : "text"
      }
      value={draft[field.key]}
      set={set}
      error={error}
      onBlur={onBlur}
      required={field.required}
      min={field.min}
      max={field.max}
      placeholder={field.placeholder}
      readOnly={readOnly}
    />}
    </div>
  );
}
