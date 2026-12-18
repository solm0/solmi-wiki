import { notFound } from "next/navigation";
import { ItemEditor } from "@/app/components/item-editor";
import { collections, emptyDocument, type Collection } from "@/lib/db";

function koreaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

export default async function CreatePage({
  params,
}: {
  params: Promise<{ collection: string }>;
}) {
  const collection = (await params).collection as Collection;
  if (!collections.includes(collection)) notFound();
  const initial =
    collection === "posts"
      ? {
          collection,
          title: "",
          publishedAt: koreaDate(),
          status: "draft",
          content: emptyDocument(),
          thumbnail: "",
          externalLink: "",
          tagId: "",
          categoryId: "",
          keywordIds: [],
          placeIds: [],
          work: false,
          disclaimerOn: false,
          muteMedia: false,
          order: "",
        }
      : {
          collection,
          name: "",
          ...(collection === "places" ? { lat: "", lng: "" } : {}),
        };
  return <ItemEditor initial={initial} create />;
}
