import { Place, RichTextNode } from "../lib/type"
import Headings from "./document/heading";
import Paragraph from "./document/paragraph";
import Ul from "./document/ul";
import Ol from "./document/ol";
import Blockquote from "./document/blockquote";
import LayoutBlock from "./document/layout-block";
import CodeBlock from "./document/codeblock";
import Notice from "./document/notice";
import Quote from "./document/quote";
import InlineInternalLink from "./document/inline-internallink";
import Carousel from "./document/carousel";
import Iframe from "./document/iframe";
import PlacePlaceholder from "./document/PlacePlaceholder";
import FootNote from "./document/Footnote";
import { usePlaceList } from "../lib/zustand/usePlaceList";
import type { PlaceOccurrence } from "../lib/zustand/usePlaceList";
import { useEffect } from "react";
import CmpPreview from "./document/CmpPreview";
import { Latex, Mermaid } from "./document/syntax-blocks";

function legacyPlaceBlockId(document: RichTextNode, fallback?: string) {
  const blockId = (document as { props?: { blockId?: unknown } }).props?.blockId;
  return typeof blockId === "string" ? blockId : fallback;
}

function ContentItem({
  document, idx,
  placesData, occurrence,
  muteMedia,
  preview,
}:{
  document: RichTextNode;
  idx: number;
  placesData?: PlaceOccurrence[];
  occurrence?: PlaceOccurrence;
  muteMedia: boolean;
  preview: boolean;
}) {
  switch (document.type) {
    case 'heading':
      return (
        <Headings heading={document} />
      )
    case 'paragraph':
      return (
        <div className="py-3">
          <Paragraph p={document} />
        </div>
      );
    case 'unordered-list':
      return (
        <Ul ul={document} />
      )
    case 'ordered-list':
      return (
        <Ol ol={document} />
      )
    case 'divider':
      return (
        <hr className="border-t text-text-600" />
      )
    case 'blockquote':
      return (
        <Blockquote quote={document} />
      )
    case 'layout':
      return (
        <LayoutBlock layout={document} muteMedia={muteMedia} occurrences={placesData} preview={preview} />
      )
    case 'place':
      if (!document.attrs?.placeId || !document.attrs.blockId) return null;
      return <PlacePlaceholder blockId={document.attrs.blockId} placeId={document.attrs.placeId} places={placesData} />;
    case 'component-block':
      switch (document.component) {
        case 'internalLink': 
          return (
            <InlineInternalLink internalLinkComponent={document} />
          )
        case 'codeBlock':
          return (
            <CodeBlock codeblock={document} />
          )
        case 'mermaid':
          return <Mermaid source={document.children?.[0]?.children?.map((child) => child.text ?? "").join("") ?? ""} />
        case 'latex':
          return <Latex source={document.children?.[0]?.children?.map((child) => child.text ?? "").join("") ?? ""} />
        case 'notice':
          return (
            <Notice notice={document} />
          )
        case 'quote':
          return (
            <Quote quote={document} />
          )
        case 'carousel':
          return (
            <Carousel carIdx={idx} carousel={document} muteMedia={muteMedia} preview={preview} />
          )
        case 'iframe':
          if (preview) return null;
          return (
            <Iframe
              src={document.children?.[0].children?.[0].text}
              muted={muteMedia}
            />
          )
        case 'place':
          const placeId = document.children?.[0].children?.[0].text;
          return (
            <PlacePlaceholder blockId={occurrence?.blockId ?? placeId} placeId={placeId} places={placesData}/>
          )
        case 'footnote':
          return (
            <FootNote text={document.children?.[0].children?.[0].text} link={document.children?.[1].children?.[0].text} />
          )
        case 'componentPreview':
          return (
            <CmpPreview cmpName={document.children?.[0].children?.[0].text} />
          )
      }
  }
}

export default function Content({
  post, places, muteMedia = false, occurrences: suppliedOccurrences, preview = false,
}: {
  post: RichTextNode[];
  places?: Place[];
  muteMedia?: boolean;
  occurrences?: PlaceOccurrence[];
  preview?: boolean;
}) {
  const setGlobalPlaces = usePlaceList(s => s.setPlaces);
  const occurrences = suppliedOccurrences ?? collectOccurrences(post, places);
  useEffect(() => { setGlobalPlaces(occurrences); }, [occurrences, setGlobalPlaces]);

  return (
    <>
      {post?.map((document, idx) => {
        const legacyPlaceId = document.type === "component-block" && document.component === "place" ? document.children?.[0]?.children?.[0]?.text : undefined;
        const placeId = document.type === "place" ? document.attrs?.placeId ?? undefined : legacyPlaceId;
        const blockId = document.type === "place" ? document.attrs?.blockId : legacyPlaceBlockId(document, legacyPlaceId);
        const occurrence = placeId && blockId ? occurrences.find((item) => item.blockId === blockId) : undefined;

        return (
          <div
            key={idx}
            id={document.type === "paragraph" ? undefined : (document as { blockId?: string }).blockId || undefined}
            className='max-w-[47rem] pr-4 md:pr-7'
          >
            <ContentItem
              document={document}
              idx={idx}
              placesData={occurrences}
              occurrence={occurrence}
              muteMedia={muteMedia}
              preview={preview}
            />
          </div>
        )
      })}
    </>
  )
}

function collectOccurrences(post: RichTextNode[] | undefined, places: Place[] | undefined, result: PlaceOccurrence[] = []): PlaceOccurrence[] {
  for (const document of post ?? []) {
    if (document.type === "layout") {
      for (const area of document.children ?? []) collectOccurrences(area.children, places, result);
      continue;
    }
    const legacyPlaceId = document.type === "component-block" && document.component === "place" ? document.children?.[0]?.children?.[0]?.text : undefined;
    const placeId = document.type === "place" ? document.attrs?.placeId ?? undefined : legacyPlaceId;
    const blockId = document.type === "place" ? document.attrs?.blockId : legacyPlaceBlockId(document, legacyPlaceId);
    const place = placeId ? places?.find((item) => item.id === placeId) : undefined;
    if (place && typeof placeId === "string" && typeof blockId === "string") result.push({ ...place, placeId, blockId });
  }
  return result;
}
