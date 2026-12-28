'use client'

import { Post } from "../lib/type";
import { pretendard } from '@/app/lib/localfont';
import ParamKwButton from "./atoms/param-kw-button";
import InspectTag from "./inspector/inspect-tag";

export default function Metadata({
  post
}: {
  post: Post;
}) {
  const d = new Date(post.publishedAt);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');

  const keywords = post.keywords.map(kw => kw.name);

  return (
    <section className={`relative ${pretendard.className} flex gap-3 flex-col items-start w-full h-auto text-text-900 text-xs px-4 py-3 rounded-sm -left-4`}>
      <p className="text-text-800/60">{year}.{month}.{day}</p>
      <div className="flex gap-1 flex-wrap h-auto">
        {post.tags && <div className="flex gap-3 items-start pr-1"><InspectTag tags={[post.tags]} forceActive /></div>}
        {post.keywords?.length > 1 &&
          <ParamKwButton keywords={keywords} />
        }
      </div>
    </section>
  )
}
