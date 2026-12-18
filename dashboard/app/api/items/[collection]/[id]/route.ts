import { NextRequest, NextResponse } from "next/server";
import {
  collections,
  deleteItem,
  getItem,
  saveItem,
  type EditorCollection,
  type Item,
} from "@/lib/db";
import { isCollectionReadOnly } from "@/lib/editor-schema";

function collectionFrom(value: string): EditorCollection | null {
  return collections.includes(value as (typeof collections)[number]) ||
    value === "categories"
    ? (value as EditorCollection)
    : null;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ collection: string; id: string }> },
) {
  const { collection: raw, id } = await params;
  const collection = collectionFrom(raw);
  if (!collection)
    return NextResponse.json(
      { errors: [{ field: "form", message: "Unknown collection." }] },
      { status: 404 },
    );
  const item = await getItem(collection, id);
  return item
    ? NextResponse.json({ item })
    : NextResponse.json(
        { errors: [{ field: "form", message: "Item not found." }] },
        { status: 404 },
      );
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ collection: string; id: string }> },
) {
  const { collection: raw, id } = await params;
  const collection = collectionFrom(raw);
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
  const result = await saveItem(collection, (await request.json()) as Item, id);
  return NextResponse.json(result, { status: result.errors ? 400 : 200 });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ collection: string; id: string }> },
) {
  const { collection: raw, id } = await params;
  const collection = collectionFrom(raw);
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
  const result = await deleteItem(collection, id);
  return NextResponse.json(result, {
    status: result.errors ? 400 : result.dependency ? 409 : 200,
  });
}
