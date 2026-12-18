export type EditorCollection =
  "posts" | "tags" | "keywords" | "places" | "categories";
export type EditorFieldType =
  | "text"
  | "datetime"
  | "number"
  | "copy"
  | "segmented"
  | "document"
  | "relationship"
  | "checkbox";
export type EditorWidth = "full" | "half" | "fifth";
export type EditorField = {
  key: string;
  label: string;
  /** Optional helper text rendered beneath the field label. */
  description?: string;
  type: EditorFieldType;
  width: EditorWidth;
  required?: boolean;
  row?: string;
  relation?: "Post" | "Tag" | "Keyword" | "Place" | "Category";
  multiple?: boolean;
  options?: { label: string; value: string }[];
  editOnly?: boolean;
  /** Displays a value without allowing the dashboard to change it. */
  readOnly?: boolean;
};

export type EditorCollectionSchema = {
  /** Prevents create, update, and delete operations for the entire collection. */
  readOnly?: boolean;
  fields: EditorField[];
};

export const editorSchemas: Record<EditorCollection, EditorCollectionSchema> = {
  posts: { fields: [
    {
      key: "title",
      label: "Title",
      type: "text",
      width: "full",
      required: true,
    },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
    },
    {
      key: "publishedAt",
      label: "Published at",
      type: "datetime",
      width: "half",
      required: true,
      row: "publication",
    },
    {
      key: "status",
      label: "Status",
      type: "segmented",
      width: "half",
      row: "publication",
      options: [
        { label: "Published", value: "published" },
        { label: "Draft", value: "draft" },
      ],
    },
    {
      key: "tagId",
      label: "Topic tag",
      type: "relationship",
      width: "half",
      row: "taxonomy",
      relation: "Tag",
      multiple: false,
    },
    {
      key: "categoryId",
      label: "Category",
      type: "relationship",
      width: "half",
      row: "taxonomy",
      relation: "Category",
      multiple: false,
    },
    {
      key: "keywordIds",
      label: "Keywords",
      type: "relationship",
      width: "full",
      relation: "Keyword",
      multiple: true,
      readOnly: true,
    },
    { key: "content", label: "Content", type: "document", width: "full" },
    { 
      key: "thumbnail",
      label: "Thumbnail",
      type: "text",
      width: "full",
      description: "This applies only to 'work' type posts.",
    },
    {
      key: "externalLink",
      label: "External link",
      description: "This applies only to 'work' type posts.",
      type: "text",
      width: "full",
    },
    {
      key: "placeIds",
      label: "Places",
      type: "relationship",
      width: "full",
      relation: "Place",
      multiple: true,
    },
    {
      key: "work",
      label: "Work",
      type: "checkbox",
      width: "full",
      row: "flags",
    },
    {
      key: "disclaimerOn",
      label: "Disclaimer on",
      description: "Are you feeling unsure about this piece?",
      type: "checkbox",
      width: "full",
      row: "flags",
    },
    {
      key: "muteMedia",
      label: "Mute media",
      type: "checkbox",
      width: "full",
      row: "flags",
    },
    { key: "order", label: "Order", type: "number", width: "fifth" },
  ] },
  tags: { fields: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
    },
  ] },
  keywords: { readOnly: true, fields: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
    },
  ] },
  places: { fields: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "lat",
      label: "Latitude",
      description: "-90 ~ 90",
      type: "text",
      width: "half",
      row: "coordinates",
      required: true,
    },
    {
      key: "lng",
      label: "Longitude",
      description: "-180 ~ 180",
      type: "text",
      width: "half",
      row: "coordinates",
      required: true,
    },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
    },
  ] },
  categories: { fields: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
    },
  ] },
};

export function isCollectionReadOnly(collection: EditorCollection) {
  return Boolean(editorSchemas[collection].readOnly);
}
