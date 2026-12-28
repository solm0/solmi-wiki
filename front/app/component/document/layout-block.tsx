import { LayoutNode } from "@/app/lib/type";
import type { PlaceOccurrence } from "@/app/lib/zustand/usePlaceList";
import Content from "../content";

export default function LayoutBlock({
  layout,
  muteMedia,
  occurrences,
  preview,
}: {
  layout: LayoutNode;
  muteMedia: boolean;
  occurrences?: PlaceOccurrence[];
  preview?: boolean;
}) {
  let den = 0;

  for (let i=0; i<layout.layout.length; i++) {
    den += layout.layout[i];
  }

  return (
    <div className="flex flex-col md:flex-row max-w-[47rem] gap-7 md:gap-0">
      {layout.layout.map((num, idx) => (
        <div
          key={idx}
          className="w-full md:w-[var(--layout-width)]"
          style={{ ["--layout-width" as string]: `${(num / den) * 100}%` }}
        >
          <Content
            post={layout.children?.[idx].children}
            muteMedia={muteMedia}
            occurrences={occurrences}
            preview={preview}
          />
        </div>
      ))}
    </div>
  )
}
