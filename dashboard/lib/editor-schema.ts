export type EditorCollection =
  "posts" | "tags" | "keywords" | "places" | "categories";
export type EditorFieldType =
  | "text"
  | "date"
  | "datetime"
  | "number"
  | "copy"
  | "segmented"
  | "document"
  | "relationship"
  | "checkbox";
export type EditorWidth = "full" | "half" | "fifth";
export type EditorValueType = "number" | "date" | "url" | "cloudinaryPublicId";
export type EditorField = {
  key: string;
  label: string;
  /** Optional helper text rendered beneath the field label. */
  description?: string;
  /** Optional example displayed in an empty text field. */
  placeholder?: string;
  type: EditorFieldType;
  width: EditorWidth;
  required?: boolean;
  /** Validated on blur, subsequent input, and every save. */
  valueType?: EditorValueType;
  /** Numeric limits. They are enforced in both the editor and the save API. */
  min?: number;
  max?: number;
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
      readOnly: true,
    },
    {
      key: "publishedAt",
      label: "Published at",
      type: "date",
      valueType: "date",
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
      // required: true,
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
      description: "Cloudinary image public ID. This applies only to 'work' type posts.",
      placeholder: "image_public_id",
      valueType: "cloudinaryPublicId",
    },
    {
      key: "externalLink",
      label: "External link",
      description: "This applies only to 'work' type posts.",
      type: "text",
      width: "full",
      valueType: "url",
      placeholder: "https://",
    },
    {
      key: "placeIds",
      label: "Places",
      type: "relationship",
      width: "full",
      relation: "Place",
      multiple: true,
      readOnly: true,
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
    {
      key: "order",
      label: "Order",
      type: "number",
      width: "fifth",
      valueType: "number",
    },
  ] },
  tags: { fields: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
      readOnly: true,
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
      readOnly: true,
    },
  ] },
  places: { fields: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
      readOnly: true,
    },
    {
      key: "lat",
      label: "Latitude",
      description: "-90 to 90",
      type: "text",
      width: "half",
      row: "coordinates",
      required: true,
      valueType: "number",
      min: -90,
      max: 90,
    },
    {
      key: "lng",
      label: "Longitude",
      description: "-180 to 180",
      type: "text",
      width: "half",
      row: "coordinates",
      required: true,
      valueType: "number",
      min: -180,
      max: 180,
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
      readOnly: true,
    },
  ] },
};

export function isCollectionReadOnly(collection: EditorCollection) {
  return Boolean(editorSchemas[collection].readOnly);
}
