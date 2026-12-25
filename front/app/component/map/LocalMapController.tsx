import LocalMap from "./LocalMap";
import Link from "next/link";
import { Expand } from "lucide-react";
import { useState } from "react";

export default function LocalMapController () {
  const [loading, setLoading] = useState<number | null>(null);
  const [placeLength, setPlaceLength] = useState<number | null>(null);

  return (
    <div className="w-full h-auto">
      <div className="relative w-full aspect-square overflow-hidden rounded-sm">
        <LocalMap
          setLoading={setLoading}
          setPlaceLength={setPlaceLength}
        />
        <Link
          href={'/map'}
          className="absolute bottom-1.5 z-10 right-1.5 px-2 py-2 rounded-sm bg-button-100/80 backdrop-blur-2xl hover:bg-button-100 transition-filter duration-300"
        >
          <Expand size={13}/>
        </Link>
      </div>
       <p className={`w-full text-xs text-text-700 ${loading !== null ? 'h-4 mt-2' : 'h-0'} transition-[height]`}>{loading !== null && `그때의 동선을 추적하는 중... ${loading} / ${placeLength}`}</p>
    </div>
  )
}
