import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { getPhotobook } from "@/app/lib/public-data";
import { bypassOptimization } from "@/app/lib/media";
import ToolBox from "../../component/hyperlink-map/ToolBox";

export const metadata: Metadata = {
  title: "Photobook",
  description: "사진집",
};

export default function PhotobookPage() {
  return <>
    <ToolBox />
    <main className="mx-auto max-w-6xl px-4 py-16">
      <h1 className="mb-10 text-3xl">사진집</h1>
      {getPhotobook().map(({postId, title, images}) => (
        <section key={postId} className="mb-12">
          <h2 className="mb-3"><Link href={`/${postId}`}>{title} ↗</Link></h2>
          <div className="grid grid-cols-3 gap-1 sm:grid-cols-5 lg:grid-cols-7">
            {images.map(({imageSrc,alt}) => (
              <a key={imageSrc} href={imageSrc} className="relative aspect-square" aria-label={alt || title}>
                <Image fill sizes="(max-width: 640px) 33vw, (max-width: 1024px) 20vw, 165px"
                  className="object-cover" src={imageSrc}
                  alt={alt} unoptimized={bypassOptimization(imageSrc)} />
              </a>
            ))}
          </div>
        </section>
      ))}
    </main>
  </>;
}
