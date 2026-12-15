import { notFound } from "next/navigation";
import { ItemEditor } from "@/app/components/item-editor";
import { collections, getItem, type Collection } from "@/lib/db";

export default async function ItemPage({
  params,
}: {
  params: Promise<{ collection: string; id: string }>;
}) {
  const { collection: raw, id } = await params;
  const collection = raw as Collection;
  if (!collections.includes(collection)) notFound();
  const item = await getItem(collection, id);
  if (!item) notFound();
  return <ItemEditor initial={item} create={false} />;
}
