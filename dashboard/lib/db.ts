import "server-only";
import { stripMediaFields, mediaReferences } from "./media-references";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { convertLegacyDocument, type ConvertedDocument } from "./content-model";
import { editorSchemas, isCollectionReadOnly } from "./editor-schema";
import { isValidUrl, validateEditorItem } from "./editor-validation";
import { extractKeywords, extractPlainText } from "./keywords";
import { internalLinkTargets, linkableBlocks } from "./internal-links";
import { blockErrorTargets, markErrorTargets, type ContentFieldError } from "./content-errors";

export type LegacyPost = {
  id: string;
  title: string;
  status: string | null;
  publishedAt: Date;
  content: unknown;
  updatedAt?: Date | null;
};

let pool: Pool | undefined;

function databaseUrl() {
  if (process.env.DASHBOARD_DATABASE_MODE !== "test") {
    throw new Error(
      "The dashboard can run only against the test database. Set DASHBOARD_DATABASE_MODE=test in dashboard/.env.local.",
    );
  }
  if (!process.env.DATABASE_URL) {
    throw new Error(
      "DATABASE_URL is missing. Configure dashboard/.env.local.",
    );
  }
  return process.env.DATABASE_URL;
}

export function getPool() {
  pool ??= new Pool({ connectionString: databaseUrl(), max: 3 });
  return pool;
}

export async function listLegacyPosts(): Promise<LegacyPost[]> {
  const result = await getPool().query<LegacyPost>(`
    SELECT "id", "title", "status", "publishedAt", "content"
    FROM "Post"
    ORDER BY "publishedAt" DESC
  `);
  return result.rows;
}

export async function databaseHealth() {
  await getPool().query("SELECT 1");
}

export const collections = [
  "posts",
  "tags",
  "keywords",
  "places",
] as const;
export type Collection = (typeof collections)[number];
export type EditorCollection = Collection;
export type CollectionRow = {
  id: string;
  primary: string;
  secondary?: string;
  preview?: string;
};
export type ListOptions = {
  search?: string;
  field?: string;
  op?: string;
  value?: string;
  sort?: string;
  dir?: string;
  page?: number;
  take?: number;
};
export type Option = { id: string; label: string };
export type Item = {
  id?: string;
  collection: EditorCollection;
  title?: string;
  name?: string;
  publishedAt?: string;
  status?: "draft" | "published";
  content?: ConvertedDocument;
  thumbnail?: string;
  externalLink?: string;
  tagId?: string;
  keywordIds?: string[];
  placeIds?: string[];
  work?: boolean;
  order?: string;
  childIds?: string[];
  parentPost?: Option | null;
  lat?: string;
  lng?: string;
  country?: string | null;
  warnings?: string[];
};
export type FieldError = ContentFieldError;
export type WriteResult = {
  item?: Item;
  errors?: FieldError[];
  dependency?: string[];
};

function hasVisibleContent(document: ConvertedDocument | null | undefined) {
  return (document?.content ?? []).some((node) => {
    if (node.type !== "paragraph" || !node.content?.length)
      return node.type !== "paragraph";
    return node.content.some((child) => Boolean(child.text?.trim()));
  });
}

function textPreview(content: unknown) {
  return JSON.stringify(content)
    .replace(/[{}\[\]"]+/g, " ")
    .replace(/\s+/g, " ")
    .slice(0, 150);
}

export async function listCollection(
  collection: Collection,
  options: ListOptions = {},
): Promise<{ rows: CollectionRow[]; total: number }> {
  const search = options.search ?? "";
  const query = `%${search.trim()}%`;
  const take = Math.min(Math.max(options.take ?? 50, 1), 100);
  const page = Math.max(options.page ?? 1, 1);
  const offset = (page - 1) * take;
  if (collection === "posts") {
    const fields: Record<string, string> = {
      id: 'p."id"',
      title: 'p."title"',
      status: 'p."status"',
      work: 'p."work"',
      publishedAt: 'p."publishedAt"',
      order: 'p."order"',
    };
    const column = fields[options.field ?? ""] ?? '"title"';
    const sort = fields[options.sort ?? ""] ?? '"publishedAt"';
    const dir = options.dir === "asc" ? "ASC" : "DESC";
    const clauses = ['p."title" ILIKE $1'];
    const values: unknown[] = [query];
    if (options.field && options.value) {
      const relation = options.field === "tags" ? "Tag" : options.field === "keywords" ? "Keyword" : options.field === "places" ? "Place" : null;
      if (relation) {
        values.push(`%${options.value}%`);
        const nameMatch = `relation."name" ILIKE $${values.length}`;
        const relationMatch = relation === "Tag"
          ? `SELECT 1 FROM "Tag" relation WHERE relation."id" = p."tags" AND ${nameMatch}`
          : `SELECT 1 FROM "_${relation}_posts" relationMap JOIN "${relation}" relation ON relation."id" = relationMap."A" WHERE relationMap."B" = p."id" AND ${nameMatch}`;
        clauses.push(`${options.op === "none" ? "NOT " : ""}EXISTS (${relationMatch})`);
      } else {
        values.push(options.op === "contains" ? `%${options.value}%` : options.value);
        clauses.push(options.op === "contains" ? `${column}::text ILIKE $${values.length}` : `${column}::text = $${values.length}`);
      }
    }
    const where = clauses.join(" AND ");
    const count = await getPool().query<{ count: string }>(
      `SELECT count(*) FROM "Post" p WHERE ${where}`,
      values,
    );
    values.push(take, offset);
    const result = await getPool().query<{
      id: string;
      title: string;
      status: string | null;
      publishedAt: string;
      content: unknown;
    }>(
      `SELECT p."id", p."title", p."status", to_char(p."publishedAt", 'YYYY-MM-DD') AS "publishedAt", p."content" FROM "Post" p WHERE ${where} ORDER BY ${sort} ${dir}, p."id" ASC LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return {
      total: Number(count.rows[0].count),
      rows: result.rows.map((row) => ({
        id: row.id,
        primary: row.title || "(Untitled)",
        secondary: `${row.status ?? "draft"} · ${row.publishedAt}`,
        preview: textPreview(row.content),
      })),
    };
  }
  if (
    collection === "tags" ||
    collection === "keywords"
  ) {
    const table =
      collection === "tags"
        ? "Tag"
        : "Keyword";
    const result = await getPool().query<{ id: string; name: string }>(
      `SELECT "id", "name" FROM "${table}" WHERE "name" ILIKE $1 ORDER BY "name" LIMIT 500`,
      [query],
    );
    return {
      total: result.rows.length,
      rows: result.rows.map((row) => ({
        id: row.id,
        primary: row.name || "(Unnamed)",
      })),
    };
  }
  const result = await getPool().query<{
    id: string;
    name: string;
    lat: string;
    lng: string;
    country: string | null;
  }>(
    'SELECT "id", "name", "lat", "lng", "country" FROM "Place" WHERE "name" ILIKE $1 ORDER BY "name" LIMIT 500',
    [query],
  );
  return {
    total: result.rows.length,
    rows: result.rows.map((row) => ({
      id: row.id,
      primary: row.name || "(Unnamed)",
      secondary: [row.country, `${row.lat}, ${row.lng}`].filter(Boolean).join(" · "),
    })),
  };
}

export function emptyDocument(): ConvertedDocument {
  return {
    type: "doc",
    attrs: { contentVersion: 2 },
    content: [
      { type: "paragraph", attrs: { blockId: randomUUID() }, content: [] },
    ],
    footnotes: [],
    warnings: [],
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Unable to complete the database operation.";
}

export async function searchOptions(
  type: "Post" | "Tag" | "Keyword" | "Place",
  q = "",
): Promise<Option[]> {
  const column = type === "Post" ? "title" : "name";
  const result = await getPool().query<Option>(
    `SELECT "id", "${column}" AS "label" FROM "${type}" WHERE "${column}" ILIKE $1 ORDER BY "${column}" LIMIT 20`,
    [`%${q}%`],
  );
  return result.rows;
}

export async function getItem(
  collection: EditorCollection,
  id: string,
): Promise<Item | null> {
  const pool = getPool();
  if (collection === "posts") {
    const result = await pool.query<any>(
      `SELECT p.*, to_char(p."publishedAt", 'YYYY-MM-DD') AS "publishedDate", dpc."content" AS "dashboardContent", dpc."warnings" AS "dashboardWarnings" FROM "Post" p LEFT JOIN "DashboardPostContent" dpc ON dpc."postId"=p."id" WHERE p."id"=$1`,
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    const keywords = await pool.query<{ id: string }>(
      'SELECT "A" AS "id" FROM "_Keyword_posts" WHERE "B"=$1',
      [id],
    );
    const places = await pool.query<{ id: string }>(
      'SELECT "A" AS "id" FROM "_Place_posts" WHERE "B"=$1',
      [id],
    );
    const children = await pool.query<{ id: string; title: string }>(
      'SELECT "id", "title" FROM "Post" WHERE "parentPostId"=$1 ORDER BY "childOrder" NULLS LAST, "id"',
      [id],
    );
    const parent = row.parentPostId
      ? await pool.query<Option>('SELECT "id", "title" AS "label" FROM "Post" WHERE "id"=$1', [row.parentPostId])
      : null;
    const legacyContent = convertLegacyDocument(row.content);
    const dashboardContent = row.dashboardContent as ConvertedDocument | null;
    const content =
      hasVisibleContent(dashboardContent) || !hasVisibleContent(legacyContent)
        ? (dashboardContent ?? legacyContent)
        : legacyContent;
    return {
      id,
      collection,
      title: row.title,
      publishedAt: row.publishedDate ?? "",
      status: row.status === "published" ? "published" : "draft",
      content,
      thumbnail: row.thumbnail ?? "",
      externalLink: row.externalLink ?? "",
      tagId: row.tags ?? "",
      keywordIds: keywords.rows.map((x) => x.id),
      placeIds: places.rows.map((x) => x.id),
      work: !!row.work,
      order: row.order?.toString() ?? "",
      childIds: children.rows.map((child) => child.id),
      parentPost: parent?.rows[0] ?? null,
      warnings: (row.dashboardWarnings ?? []).map(
        (warning: { message?: string }) => warning.message ?? String(warning),
      ),
    };
  }
  const table =
    collection === "tags"
      ? "Tag"
      : collection === "keywords"
        ? "Keyword"
        : "Place";
  const result = await pool.query<any>(
    `SELECT * FROM "${table}" WHERE "id"=$1`,
    [id],
  );
  const row = result.rows[0];
  return row
    ? {
        id,
        collection,
        name: row.name ?? "",
        lat: row.lat ?? "",
        lng: row.lng ?? "",
        country: row.country ?? null,
      }
    : null;
}

function invalidDocumentLinkErrors(value: unknown): FieldError[] {
  return markErrorTargets(value, "link", (attrs) => !isValidUrl(String(attrs.href ?? "")))
    .map((target) => ({ field: "content", message: "Enter a valid URL.", target }));
}

function footnoteReferenceIds(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(footnoteReferenceIds);
  if (!value || typeof value !== "object") return [];
  const node = value as { marks?: unknown; content?: unknown };
  const own = Array.isArray(node.marks)
    ? node.marks.flatMap((mark: any) => mark?.type === "footnoteReference" && typeof mark.attrs?.footnoteId === "string" ? [mark.attrs.footnoteId] : [])
    : [];
  return [...own, ...footnoteReferenceIds(node.content)];
}

function validateFootnotes(content: ConvertedDocument): FieldError[] {
  const footnotes = Array.isArray(content.footnotes) ? content.footnotes : [];
  const ids = new Set<string>();
  for (const footnote of footnotes) {
    if (!footnote?.id || ids.has(footnote.id)) return [{ field: "content", message: "Each footnote must have a unique ID.", target: { kind: "content" } }];
    ids.add(footnote.id);
    if (!footnote.text?.trim() && !footnote.url?.trim()) return [{ field: "content", message: "Each footnote needs text or a link.", target: { kind: "content" } }];
    if (footnote.url?.trim() && !isValidUrl(footnote.url.trim())) return [{ field: "content", message: "Enter a valid URL for every footnote.", target: { kind: "content" } }];
  }
  return markErrorTargets(content, "footnoteReference", (attrs) => !ids.has(String(attrs.footnoteId ?? "")))
    .map((target) => ({ field: "content", message: "This footnote reference no longer exists.", target }));
}

function validatePost(item: Item): FieldError[] {
  return [...validateEditorItem("posts", item), ...invalidDocumentLinkErrors(item.content)];
}

function placeIdsInContent(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(placeIdsInContent);
  if (!value || typeof value !== "object") return [];
  const node = value as { type?: unknown; attrs?: { placeId?: unknown }; content?: unknown };
  const own = node.type === "place" && typeof node.attrs?.placeId === "string"
    ? [node.attrs.placeId.trim()]
    : [];
  return [...own, ...placeIdsInContent(node.content)];
}

function hasUnselectedPlace(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(hasUnselectedPlace);
  if (!value || typeof value !== "object") return false;
  const node = value as { type?: unknown; attrs?: { placeId?: unknown }; content?: unknown };
  if (node.type === "place" && (typeof node.attrs?.placeId !== "string" || !node.attrs.placeId.trim())) return true;
  return hasUnselectedPlace(node.content);
}

async function validatePlaces(
  client: PoolClient,
  content: ConvertedDocument,
): Promise<FieldError[]> {
  const ids = placeIdsInContent(content);
  const unselected = blockErrorTargets(content, (node) => node.type === "place" && (typeof node.attrs?.placeId !== "string" || !node.attrs.placeId.trim()));
  if (unselected.length)
    return unselected.map((target) => ({ field: "content", message: "Select a place for this Place block.", target }));
  const uniqueIds = [...new Set(ids)];
  if (!uniqueIds.length) return [];
  const result = await client.query<{ id: string }>(
    'SELECT "id" FROM "Place" WHERE "id" = ANY($1::text[])',
    [uniqueIds],
  );
  if (result.rows.length === uniqueIds.length) return [];
  const existing = new Set(result.rows.map((row) => row.id));
  return blockErrorTargets(content, (node) => node.type === "place" && typeof node.attrs?.placeId === "string" && !existing.has(node.attrs.placeId))
    .map((target) => ({ field: "content", message: "This selected place no longer exists.", target }));
}

async function validateInternalLinks(
  client: PoolClient,
  postId: string,
  content: ConvertedDocument,
): Promise<FieldError[]> {
  const errors: FieldError[] = [];
  const targets = internalLinkTargets(content);
  const locations = markErrorTargets(content, "internalLink");
  for (const [index, target] of targets.entries()) {
    const location = locations[index];
    if (!target.targetPostId && !target.targetBlockId) {
      errors.push({ field: "content", message: "Select a post or block for this internal link.", target: location });
      continue;
    }
    const targetPostId = target.targetPostId ?? postId;
    let targetContent: ConvertedDocument | undefined = targetPostId === postId ? content : undefined;
    if (!targetContent) {
      const result = await client.query<{ content: unknown; dashboardContent: unknown }>(
        `SELECT p."content", dpc."content" AS "dashboardContent" FROM "Post" p LEFT JOIN "DashboardPostContent" dpc ON dpc."postId"=p."id" WHERE p."id"=$1`,
        [targetPostId],
      );
      const row = result.rows[0];
      if (!row) {
        errors.push({ field: "content", message: "The selected post no longer exists.", target: location });
        continue;
      }
      targetContent = (row.dashboardContent as ConvertedDocument | null) ?? convertLegacyDocument(row.content);
    }
    if (target.targetBlockId && !linkableBlocks(targetContent, { includeNestedList: true }).some((block) => block.id === target.targetBlockId))
      errors.push({ field: "content", message: "The selected block no longer exists.", target: location });
  }
  return errors;
}

async function validateChildren(client: PoolClient, postId: string, childIds: string[]): Promise<FieldError[]> {
  const uniqueIds = [...new Set(childIds)];
  if (uniqueIds.includes(postId)) return [{ field: "childIds", message: "A post cannot be its own child." }];
  if (!uniqueIds.length) return [];
  const existing = await client.query<{ id: string }>('SELECT "id" FROM "Post" WHERE "id" = ANY($1::text[])', [uniqueIds]);
  if (existing.rows.length !== uniqueIds.length)
    return [{ field: "childIds", message: "One or more selected child posts no longer exist." }];
  const ancestors = await client.query<{ id: string }>(
    `WITH RECURSIVE chain AS (
      SELECT "id", "parentPostId" FROM "Post" WHERE "id"=$1
      UNION ALL
      SELECT parent."id", parent."parentPostId"
      FROM "Post" parent JOIN chain ON parent."id"=chain."parentPostId"
    ) SELECT "id" FROM chain`,
    [postId],
  );
  if (ancestors.rows.some((row) => uniqueIds.includes(row.id)))
    return [{ field: "childIds", message: "A parent post cannot be placed below one of its descendants." }];
  return [];
}

function parentPostId(value: Item["parentPost"]): string | null {
  return value && typeof value === "object" && typeof value.id === "string" && value.id ? value.id : null;
}

async function validateParentPost(client: PoolClient, postId: string, parentId: string | null): Promise<FieldError[]> {
  if (!parentId) return [];
  if (parentId === postId) return [{ field: "parentPost", message: "A post cannot be its own parent." }];
  const parent = await client.query<{ id: string }>('SELECT "id" FROM "Post" WHERE "id"=$1', [parentId]);
  if (!parent.rows.length) return [{ field: "parentPost", message: "The selected parent post no longer exists." }];
  const ancestors = await client.query<{ id: string }>(
    `WITH RECURSIVE chain AS (
      SELECT "id", "parentPostId" FROM "Post" WHERE "id"=$1
      UNION ALL
      SELECT parent."id", parent."parentPostId"
      FROM "Post" parent JOIN chain ON parent."id"=chain."parentPostId"
    ) SELECT "id" FROM chain`,
    [parentId],
  );
  if (ancestors.rows.some((row) => row.id === postId))
    return [{ field: "parentPost", message: "A descendant post cannot be selected as this post's parent." }];
  return [];
}

async function syncPostChildren(client: PoolClient, postId: string, childIds: string[]) {
  const uniqueIds = [...new Set(childIds)];
  await client.query(
    'UPDATE "Post" SET "parentPostId"=NULL, "childOrder"=NULL WHERE "parentPostId"=$1 AND NOT ("id" = ANY($2::text[]))',
    [postId, uniqueIds],
  );
  for (const [childOrder, childId] of uniqueIds.entries())
    await client.query(
      'UPDATE "Post" SET "parentPostId"=$1, "childOrder"=$2 WHERE "id"=$3',
      [postId, childOrder, childId],
    );
}

async function syncPostParent(client: PoolClient, postId: string, parentId: string | null) {
  if (!parentId) {
    await client.query('UPDATE "Post" SET "parentPostId"=NULL, "childOrder"=NULL WHERE "id"=$1', [postId]);
    return;
  }
  await client.query(
    `UPDATE "Post" SET "parentPostId"=$1, "childOrder"=CASE
      WHEN "parentPostId"=$1 THEN "childOrder"
      ELSE COALESCE((SELECT MAX("childOrder") + 1 FROM "Post" WHERE "parentPostId"=$1), 0)
    END WHERE "id"=$2`,
    [parentId, postId],
  );
}

async function syncPostKeywords(
  client: PoolClient,
  postId: string,
  content: ConvertedDocument,
) {
  const keywordIds: string[] = [];
  for (const name of extractKeywords(extractPlainText(content))) {
    const result = await client.query<{ id: string }>(
      `INSERT INTO "Keyword" ("id","name") VALUES ($1,$2)
       ON CONFLICT ("name") DO UPDATE SET "name"=EXCLUDED."name"
       RETURNING "id"`,
      [randomUUID(), name],
    );
    keywordIds.push(result.rows[0].id);
  }
  await client.query('DELETE FROM "_Keyword_posts" WHERE "B"=$1', [postId]);
  for (const keywordId of keywordIds)
    await client.query(
      'INSERT INTO "_Keyword_posts" ("A","B") VALUES ($1,$2) ON CONFLICT DO NOTHING',
      [keywordId, postId],
    );
}

async function writePost(item: Item, id?: string): Promise<WriteResult> {
  const errors = validatePost(item);
  if (errors.length) return { errors };
  const pool = getPool();
  const client = await pool.connect();
  const postId = id ?? randomUUID();
  try {
    await client.query("BEGIN");
    // Hierarchy writes must be serialized so two concurrent valid edits cannot create a cycle.
    await client.query("SELECT pg_advisory_xact_lock(42684301)");
    const values = [
      item.title!.trim(),
      item.publishedAt!,
      item.status ?? "draft",
      item.thumbnail?.trim() || "",
      item.externalLink?.trim() || "",
      item.tagId || null,
      !!item.work,
      item.order ? Number(item.order) : null,
    ];
    if (id)
      await client.query(
        `UPDATE "Post" SET "title"=$1,"publishedAt"=CASE WHEN "publishedAt"::date=$2::date THEN "publishedAt" ELSE $2::date::timestamp END,"status"=$3,"thumbnail"=$4,"externalLink"=$5,"tags"=$6,"work"=$7,"order"=$8 WHERE "id"=$9`,
        [...values, id],
      );
    else
      await client.query(
        `INSERT INTO "Post" ("id","title","publishedAt","status","thumbnail","externalLink","tags","work","order","content") VALUES ($9,$1,$2,$3,$4,$5,$6,$7,$8,$10::jsonb)`,
        [...values, postId, JSON.stringify([])],
      );
    const content = item.content ?? emptyDocument();
    stripMediaFields(content);
    const media = mediaReferences(content, item.thumbnail);
    if (media.length) {
      const available = await client.query<{id:string;kind:string}>(
        `SELECT id, kind FROM "Media" WHERE id::text=ANY($1) AND status='available'`,
        [media.map(ref => ref.key)],
      );
      const kinds = new Map(available.rows.map(row => [row.id, row.kind]));
      const errors: FieldError[] = blockErrorTargets(content, node =>
        node.type === "carousel" && mediaReferences(node.attrs?.items).some(ref => !kinds.has(ref.key))
      ).map(target => ({ field: "content", message: "Choose a replacement for unavailable carousel media.", target }));
      if (item.thumbnail && kinds.get(item.thumbnail) !== "image")
        errors.push({ field: "thumbnail", message: "Choose an available image." });
      if (errors.length) {
        await client.query("ROLLBACK");
        return { errors };
      }
    }
    const childErrors = await validateChildren(client, postId, item.childIds ?? []);
    if (childErrors.length) {
      await client.query("ROLLBACK");
      return { errors: childErrors };
    }
    const parentErrors = await validateParentPost(client, postId, parentPostId(item.parentPost));
    if (parentErrors.length) {
      await client.query("ROLLBACK");
      return { errors: parentErrors };
    }
    const internalLinkErrors = await validateInternalLinks(client, postId, content);
    if (internalLinkErrors.length) {
      await client.query("ROLLBACK");
      return { errors: internalLinkErrors };
    }
    const footnoteErrors = validateFootnotes(content);
    if (footnoteErrors.length) {
      await client.query("ROLLBACK");
      return { errors: footnoteErrors };
    }
    const placeErrors = await validatePlaces(client, content);
    if (placeErrors.length) {
      await client.query("ROLLBACK");
      return { errors: placeErrors };
    }
    const legacy = await client.query<{ content: unknown }>(
      'SELECT "content" FROM "Post" WHERE "id"=$1',
      [postId],
    );
    await client.query(
      `INSERT INTO "DashboardPostContent" ("postId","content","legacyContent","warnings") VALUES ($1,$2::jsonb,$3::jsonb,$4::jsonb) ON CONFLICT ("postId") DO UPDATE SET "content"=EXCLUDED."content", "warnings"=EXCLUDED."warnings", "updatedAt"=NOW()`,
      [
        postId,
        JSON.stringify(content),
        JSON.stringify(legacy.rows[0]?.content ?? []),
        JSON.stringify(content.warnings ?? []),
      ],
    );
    await syncPostKeywords(client, postId, content);
    await syncPostChildren(client, postId, item.childIds ?? []);
    await syncPostParent(client, postId, parentPostId(item.parentPost));
    await client.query('DELETE FROM "_Place_posts" WHERE "B"=$1', [postId]);
    for (const placeId of [...new Set(placeIdsInContent(content))])
      await client.query(
        'INSERT INTO "_Place_posts" ("A","B") VALUES ($1,$2) ON CONFLICT DO NOTHING',
        [placeId, postId],
      );
    await client.query("COMMIT");
    return { item: (await getItem("posts", postId)) ?? undefined };
  } catch (error) {
    await client.query("ROLLBACK");
    return {
      errors: [
        { field: "form", message: errorMessage(error), code: "DATABASE" },
      ],
    };
  } finally {
    client.release();
  }
}

export async function saveItem(
  collection: EditorCollection,
  item: Item,
  id?: string,
): Promise<WriteResult> {
  if (isCollectionReadOnly(collection))
    return { errors: [{ field: "form", message: "This collection is read-only in the dashboard.", code: "READ_ONLY" }] };
  const readOnlyKeys = editorSchemas[collection].fields
    .filter((field) => field.readOnly)
    .map((field) => field.key);
  if (readOnlyKeys.length) {
    const writableItem: Record<string, unknown> = { ...item };
    for (const key of readOnlyKeys) delete writableItem[key];
    item = writableItem as Item;
  }
  if (collection === "posts") return writePost(item, id);
  const name = item.name?.trim() ?? "";
  const errors: FieldError[] = validateEditorItem(collection, item);
  if (errors.length) return { errors };
  const pool = getPool();
  const table =
    collection === "tags"
      ? "Tag"
      : collection === "keywords"
        ? "Keyword"
        : "Place";
  const itemId = id ?? randomUUID();
  try {
    if (collection === "places") {
      const params = [name, item.lat ?? "", item.lng ?? "", item.country || null];
      if (id)
        await pool.query(
          'UPDATE "Place" SET "name"=$1,"lat"=$2,"lng"=$3,"country"=CASE WHEN $6 THEN $4 ELSE "country" END WHERE "id"=$5',
          [...params, id, item.country !== undefined],
        );
      else
        await pool.query(
          'INSERT INTO "Place" ("id","name","lat","lng","country") VALUES ($5,$1,$2,$3,$4)',
          [...params, itemId],
        );
    } else if (id)
      await pool.query(`UPDATE "${table}" SET "name"=$1 WHERE "id"=$2`, [
        name,
        id,
      ]);
    else
      await pool.query(`INSERT INTO "${table}" ("id","name") VALUES ($1,$2)`, [
        itemId,
        name,
      ]);
    return { item: (await getItem(collection, itemId)) ?? undefined };
  } catch (error) {
    return {
      errors: [
        { field: "form", message: errorMessage(error), code: "DATABASE" },
      ],
    };
  }
}

export async function deleteItem(
  collection: EditorCollection,
  id: string,
): Promise<WriteResult> {
  if (isCollectionReadOnly(collection))
    return { errors: [{ field: "form", message: "This collection is read-only in the dashboard.", code: "READ_ONLY" }] };
  const pool = getPool();
  try {
    if (collection === "tags") {
      const rows = await pool.query<Option>(
        'SELECT "id", "title" AS "label" FROM "Post" WHERE "tags"=$1 LIMIT 10',
        [id],
      );
      if (rows.rows.length)
        return { dependency: rows.rows.map((x) => x.label) };
    }
    if (collection === "keywords" || collection === "places") {
      const table =
        collection === "keywords" ? "_Keyword_posts" : "_Place_posts";
      const rows = await pool.query<Option>(
        `SELECT p."id", p."title" AS "label" FROM "${table}" r JOIN "Post" p ON p."id"=r."B" WHERE r."A"=$1 LIMIT 10`,
        [id],
      );
      if (rows.rows.length)
        return { dependency: rows.rows.map((x) => x.label) };
    }
    const table =
      collection === "posts"
        ? "Post"
        : collection === "tags"
          ? "Tag"
          : collection === "keywords"
            ? "Keyword"
            : "Place";
    await pool.query(`DELETE FROM "${table}" WHERE "id"=$1`, [id]);
    return {};
  } catch (error) {
    return {
      errors: [
        { field: "form", message: errorMessage(error), code: "DATABASE" },
      ],
    };
  }
}
