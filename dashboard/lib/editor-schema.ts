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
  type: EditorFieldType;
  width: EditorWidth;
  required?: boolean;
  row?: string;
  relation?: "Post" | "Tag" | "Keyword" | "Place" | "Category";
  multiple?: boolean;
  options?: { label: string; value: string }[];
  editOnly?: boolean;
};

export const editorSchemas: Record<EditorCollection, EditorField[]> = {
  posts: [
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
      label: "Tag",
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
    { key: "content", label: "Content", type: "document", width: "full" },
    { key: "thumbnail", label: "Thumbnail", type: "text", width: "full" },
    {
      key: "externalLink",
      label: "External link",
      type: "text",
      width: "full",
    },
    {
      key: "keywordIds",
      label: "Keywords",
      type: "relationship",
      width: "full",
      relation: "Keyword",
      multiple: true,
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
  ],
  tags: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
    },
  ],
  keywords: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
    },
  ],
  places: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "lat",
      label: "Latitude",
      type: "text",
      width: "half",
      row: "coordinates",
      required: true,
    },
    {
      key: "lng",
      label: "Longitude",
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
  ],
  categories: [
    { key: "name", label: "Name", type: "text", width: "full", required: true },
    {
      key: "id",
      label: "Item ID",
      type: "copy",
      width: "full",
      editOnly: true,
    },
  ],
};
