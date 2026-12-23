import { Metadata } from "next";
import ToolBox from "../../component/hyperlink-map/ToolBox";
import InspectorAwareInset from "../../component/layout/InspectorAwareInset";
import path from "path";
import fs from "fs";
import PhotobookTimeline from "../../component/photobook/photobook-timeline";
import { PhotobookEntry } from "../../lib/type";
import { photobookPostIds } from "../../lib/photobook";
import { loadPublicPosts } from "../../lib/public-data";

export const metadata: Metadata = {
  title: "Photobook",
  description: "사진집",
};

export default async function PhotobookPage() {
  const posts = loadPublicPosts().filter((post) => photobookPostIds.includes(post.id));

  const photobookPath = path.join(process.cwd(), "public/data/photobook_images.json");
  const photobookEntries: PhotobookEntry[] = fs.existsSync(photobookPath)
    ? JSON.parse(fs.readFileSync(photobookPath, "utf8"))
    : [];

  const postMap = new Map(posts.map((post) => [post.id, post]));
  const timelineEntries = photobookEntries
    .map((entry) => {
      const post = postMap.get(entry.postId);
      if (!post) return null;

      return {
        id: post.id,
        title: post.title,
        folder: entry.folder,
        images: entry.images,
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  return (
    <>
      <InspectorAwareInset
        className="fixed top-0 left-0 w-full h-full flex justify-center items-center text-text-800 text-xs"
        openClassName="md:pl-68"
      >
        <PhotobookTimeline entries={timelineEntries} />
      </InspectorAwareInset>

      <ToolBox />
    </>
  );
}
