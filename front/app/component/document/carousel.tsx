'use client'

import { CarouselItem, CarouselNode } from "@/app/lib/type";
import { pretendard } from "@/app/lib/localfont";
import Image from 'next/image';
import { useState } from "react";
import ImageModal from "../ImageModal";

function mediaUrl(item: CarouselItem) {
  const type = item.type === 'audio' || item.type === 'video' ? 'video' : 'image';
  const extension = item.type === 'audio' ? 'mp3' : item.type === 'video' ? 'mp4' : 'jpg';
  const transformations = item.type === 'video'
    ? 'c_limit,w_1280,h_720/q_auto/f_auto'
    : item.isGif ? 'f_auto,q_auto' : 'f_auto,q_auto,c_fill';
  return `https://res.cloudinary.com/dpqjfptr6/${type}/upload/${transformations}/${item.imageSrc}.${extension}`;
}

export default function Carousel({ carIdx, carousel, muteMedia, preview = false }: {
  carIdx: number;
  carousel: CarouselNode;
  muteMedia: boolean;
  preview?: boolean;
}) {
  const [modalIndex, setModalIndex] = useState<number | null>(null);
  const [loadedMap, setLoadedMap] = useState<Record<number, boolean>>({});
  const items = carousel.props.items;

  return (
    <>
      <div className="my-4 rounded-sm flex w-full max-w-[47rem] min-w-0 items-start gap-1 overflow-x-auto overscroll-x-contain">
        {items.map((item, index) => {
          if (preview && (item.type === 'audio' || item.type === 'video')) return null;
          const horizontalFit = item.fit === 'hor';
          const mediaClass = horizontalFit
            ? 'block w-full h-auto rounded-sm'
            : 'block h-[22rem] w-auto max-w-none md:h-[30rem] rounded-sm';
          return (
            <div key={index} className={`flex shrink-0 flex-col gap-1 ${horizontalFit ? 'w-full' : 'w-max'}`}>
              {item.type === 'audio' ? (
                <div className="flex min-h-20 items-center py-3">
                  <audio controls className="w-80 max-w-full" src={mediaUrl(item)}>
                    Your browser does not support the audio tag.
                  </audio>
                </div>
              ) : item.type === 'video' ? (
                <video src={mediaUrl(item)} preload="none" playsInline controls muted={muteMedia} className={mediaClass} />
              ) : (
                <div className={`${horizontalFit ? 'w-full' : 'w-fit'} ${!loadedMap[index] ? 'bg-button-100 animate-pulse' : ''}`}>
                  <Image
                    src={mediaUrl(item)}
                    width={800}
                    height={800}
                    className={`${mediaClass} rounded-sm ${preview ? '' : 'cursor-pointer'} transition-opacity duration-300 ${loadedMap[index] ? 'opacity-100' : 'opacity-0'}`}
                    alt={item.alt}
                    id={`img-${carIdx}-${index}`}
                    onClick={preview ? undefined : () => setModalIndex(index)}
                    onLoad={() => setLoadedMap((previous) => ({ ...previous, [index]: true }))}
                    unoptimized
                  />
                </div>
              )}
              {item.alt && <p className={`${pretendard.className} min-h-4 text-sm text-text-700`}>{item.alt}</p>}
            </div>
          );
        })}
      </div>
      {!preview && <ImageModal idx={modalIndex} setIdx={setModalIndex} items={items} />}
    </>
  );
}
