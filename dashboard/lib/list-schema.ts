export type FieldKind =
  | "id"
  | "text"
  | "date"
  | "number"
  | "boolean"
  | "select"
  | "relationship"
  | "document";
export type ListField = {
  key: string;
  label: string;
  kind: FieldKind;
  sortable?: boolean;
  relation?: "Post" | "Tag" | "Keyword" | "Place";
  options?: { label: string; value: string }[];
};

export const postFields: ListField[] = [
  { key: "id", label: "Id", kind: "id", sortable: true },
  { key: "title", label: "Title", kind: "text", sortable: true },
  { key: "publishedAt", label: "Published At", kind: "date", sortable: true },
  { key: "content", label: "Content", kind: "document" },
  { key: "thumbnail", label: "Thumbnail", kind: "text", sortable: true },
  { key: "tags", label: "Tags", kind: "relationship", relation: "Tag" },
  {
    key: "keywords",
    label: "Keywords",
    kind: "relationship",
    relation: "Keyword",
  },
  { key: "links", label: "Links", kind: "relationship", relation: "Post" },
  {
    key: "backlinks",
    label: "Backlinks",
    kind: "relationship",
    relation: "Post",
  },
  {
    key: "internalLinks",
    label: "Internal Links",
    kind: "relationship",
    relation: "Post",
  },
  {
    key: "internalBacklinks",
    label: "Internal Backlinks",
    kind: "relationship",
    relation: "Post",
  },
  { key: "work", label: "Work", kind: "boolean", sortable: true },
  {
    key: "disclaimerOn",
    label: "Disclaimer On",
    kind: "boolean",
    sortable: true,
  },
  { key: "muteMedia", label: "Mute Media", kind: "boolean", sortable: true },
  { key: "order", label: "Order", kind: "number", sortable: true },
  {
    key: "status",
    label: "Status",
    kind: "select",
    sortable: true,
    options: [
      { label: "Published", value: "published" },
      { label: "Draft", value: "draft" },
    ],
  },
  { key: "places", label: "Places", kind: "relationship", relation: "Place" },
  { key: "externalLink", label: "External Link", kind: "text", sortable: true },
];

export function operatorsFor(kind: FieldKind) {
  if (kind === "boolean")
    return [
      { key: "equals", label: "is" },
      { key: "not", label: "is not" },
    ];
  if (kind === "select")
    return [
      { key: "equals", label: "is" },
      { key: "not", label: "is not" },
    ];
  if (kind === "relationship")
    return [
      { key: "some", label: "contains" },
      { key: "none", label: "does not contain" },
    ];
  if (kind === "date" || kind === "number")
    return [
      { key: "equals", label: "is" },
      { key: "gt", label: "is greater than" },
      { key: "lt", label: "is less than" },
    ];
  return [
    { key: "equals", label: "is" },
    { key: "contains", label: "contains" },
    { key: "startsWith", label: "starts with" },
  ];
}
