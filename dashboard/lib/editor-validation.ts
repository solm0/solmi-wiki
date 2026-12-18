import {
  editorSchemas,
  type EditorCollection,
  type EditorField,
} from "./editor-schema";

export type FieldError = { field: string; message: string; code?: string };

function isBlank(value: unknown) {
  return typeof value !== "string" ? value == null : !value.trim();
}

function isValidDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export function isValidUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidCloudinaryPublicId(value: string) {
  return !/^https?:\/\//i.test(value) && /^[\p{L}\p{N}_.\/ -]+$/u.test(value);
}

export function validateEditorField(
  field: EditorField,
  value: unknown,
): FieldError | undefined {
  if (field.required && isBlank(value))
    return { field: field.key, message: `${field.label} is required.` };

  if (isBlank(value))
    return undefined;

  const text = String(value);
  if (field.valueType === "date" && !isValidDate(text))
    return { field: field.key, message: "Enter a valid date." };
  if (field.valueType === "url" && !isValidUrl(text))
    return { field: field.key, message: "Enter a valid URL." };
  if (field.valueType === "cloudinaryPublicId" && !isValidCloudinaryPublicId(text))
    return {
      field: field.key,
      message: "Enter a Cloudinary image public ID, not a URL.",
    };

  const needsNumber =
    field.valueType === "number" ||
    field.min !== undefined ||
    field.max !== undefined;
  if (!needsNumber) return undefined;

  const number = Number(value);
  if (!Number.isFinite(number))
    return { field: field.key, message: `${field.label} must be a number.` };
  if (field.min !== undefined && number < field.min)
    return {
      field: field.key,
      message: `${field.label} must be at least ${field.min}.`,
    };
  if (field.max !== undefined && number > field.max)
    return {
      field: field.key,
      message: `${field.label} must be at most ${field.max}.`,
    };
  return undefined;
}

export function validateEditorItem(
  collection: EditorCollection,
  item: Record<string, unknown>,
): FieldError[] {
  return editorSchemas[collection].fields.flatMap((field) => {
    const error = validateEditorField(field, item[field.key]);
    return error ? [error] : [];
  });
}
