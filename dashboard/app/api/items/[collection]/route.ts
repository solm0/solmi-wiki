import { NextRequest, NextResponse } from "next/server";
import {
  collections,
  listCollection,
  saveItem,
  type EditorCollection,
  type Item,
} from "@/lib/db";
import { isCollectionReadOnly } from "@/lib/editor-schema";

function collectionFrom(value: string): EditorCollection | null {
  return collections.includes(value as (typeof collections)[number])
    ? (value as EditorCollection)
    : null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ collection: string }> },
) {
  const collection = collectionFrom((await params).collection);
  if (!collection) return NextResponse.json({ message: "Unknown collection." }, { status: 404 });
  const search = request.nextUrl.searchParams;
  const result = await listCollection(collection, {
    search: search.get("search") ?? undefined,
    field: search.get("field") ?? undefined,
    op: search.get("op") ?? undefined,
    value: search.get("value") ?? undefined,
    sort: search.get("sort") ?? undefined,
    dir: search.get("dir") ?? undefined,
    page: Number(search.get("page") ?? 1),
  });
  return NextResponse.json(result);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ collection: string }> },
) {
  const collection = collectionFrom((await params).collection);
  if (!collection)
    return NextResponse.json(
      { errors: [{ field: "form", message: "Unknown collection." }] },
      { status: 404 },
    );
  if (isCollectionReadOnly(collection))
    return NextResponse.json(
      { errors: [{ field: "form", message: "This collection is read-only in the dashboard." }] },
      { status: 403 },
    );
  const result = await saveItem(collection, (await request.json()) as Item);
  return NextResponse.json(result, { status: result.errors ? 400 : 201 });
}
