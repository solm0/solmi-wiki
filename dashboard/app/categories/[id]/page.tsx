import { notFound } from "next/navigation";
import { ItemEditor } from "@/app/components/item-editor";
import { getItem } from "@/lib/db";

export default async function CategoryPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const item = await getItem("categories", (await params).id);
  if (!item) notFound();
  return <ItemEditor initial={item} create={false} />;
}
