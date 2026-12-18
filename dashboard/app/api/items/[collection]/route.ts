import { NextRequest, NextResponse } from "next/server";
import {
  collections,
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
