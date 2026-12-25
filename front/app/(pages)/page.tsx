import type { Metadata } from "next";
import { Suspense } from "react";
import GenerateChron from "../lib/gererate-chron";
import BlogLists from "../component/blog-lists";
import ToolBox from "@/app/component/hyperlink-map/ToolBox";
import InspectorAwareInset from "../component/layout/InspectorAwareInset";
import PageScrollContainer from "../component/layout/PageScrollContainer";
import { loadPublicPosts } from "@/app/lib/public-data";

export const metadata: Metadata = {
  title: "Timeline",
  description: "타임라인",
};

export default async function TimelinePage() {
  const posts = loadPublicPosts();
  const finalPosts = GenerateChron(posts);
  return (
    <>
      <InspectorAwareInset
        className="w-full flex-1"
      >
        <PageScrollContainer className="flex h-full min-h-0 w-full flex-1 overflow-y-auto">
          <Suspense>
            <BlogLists posts={finalPosts} />
          </Suspense>
        </PageScrollContainer>
      </InspectorAwareInset>

      {/* 오른쪽 사이드바 */}
      <ToolBox />
    </>
  )
}
