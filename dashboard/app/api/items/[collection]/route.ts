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
      { errors: [{ field: "form", message: "알 수 없는 컬렉션입니다." }] },
      { status: 404 },
    );
  if (isCollectionReadOnly(collection))
    return NextResponse.json(
      { errors: [{ field: "form", message: "이 컬렉션은 대시보드에서 읽기 전용입니다." }] },
      { status: 403 },
    );
  const result = await saveItem(collection, (await request.json()) as Item);
  return NextResponse.json(result, { status: result.errors ? 400 : 201 });
}
