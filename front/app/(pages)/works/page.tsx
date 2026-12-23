import type { Metadata } from "next";
import WorkLists from "@/app/component/work-lists";
import ToolBox from "@/app/component/hyperlink-map/ToolBox";
import { Suspense } from "react";
import { loadPublicPosts } from "@/app/lib/public-data";

export const metadata: Metadata = {
  title: "Work",
  description: "작업",
};

export default async function WorkPage() {
  const posts = loadPublicPosts().filter((post) => post.work);
  const finalPosts = posts
    .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())
  
  return (
    <>
      <Suspense>
        <WorkLists posts={finalPosts} />
      </Suspense>

      {/* 오른쪽 사이드바 */}
      <ToolBox />
    </>
  )
}
