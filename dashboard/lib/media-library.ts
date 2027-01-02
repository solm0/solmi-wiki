import type { PhotoLocation } from "./photo-location";
import type { Pool } from "pg";
import { mediaReferences } from "./media-references";

export type LibraryAsset = {
  id: string;
  kind: "image" | "video" | "audio";
  path: string;
  posts: Record<string, string>;
  excludeFromPhotobook: boolean;
  location?: PhotoLocation;
};
export type PhotoGroup = { postId: string; title: string; ids: string[] };
export type Library = { assets: LibraryAsset[]; groups: PhotoGroup[] };

export async function mediaLibrary(pool: Pool): Promise<Library> {
  const { rows: assets } = await pool.query<LibraryAsset>(
    `SELECT id,kind,"relativePath" AS path,"excludeFromPhotobook" FROM "Media" WHERE status='available' ORDER BY "relativePath"`,
  );
  const { rows: posts } = await pool.query(
    `SELECT p.id,p.title,p.status,t.name AS tag,p.thumbnail,COALESCE(d.content,p.content) AS content FROM "Post" p LEFT JOIN "DashboardPostContent" d ON d."postId"=p.id LEFT JOIN "Tag" t ON p.tags=t.id ORDER BY p."publishedAt" DESC,p.id ASC`,
  );
  const byId = new Map(assets.map((a) => [a.id, a]));
  const groups: PhotoGroup[] = [];
  for (const a of assets) a.posts = {};
  for (const post of posts) {
    const ids = new Set<string>();
    for (const ref of mediaReferences(post.content, post.thumbnail)) {
      const asset = byId.get(ref.key);
      if (!asset) continue;
      asset.posts[post.id] = post.title;
      if (
        post.status === "published" &&
        post.tag === "방랑" &&
        asset.kind === "image"
      )
        ids.add(asset.id);
    }
    if (ids.size)
      groups.push({ postId: post.id, title: post.title, ids: [...ids] });
  }
  return { assets, groups };
}

export async function setPhotobookExclusion(
  pool: Pool,
  ids: string[],
  excluded: boolean,
) {
  const { groups } = await mediaLibrary(pool);
  const candidates = new Set(groups.flatMap((group) => group.ids));
  if (ids.some((id) => !candidates.has(id))) return false;
  const result = await pool.query(
    `WITH eligible AS (SELECT id FROM "Media" WHERE id=ANY($1::uuid[]) AND kind='image' AND status='available' FOR UPDATE)
       UPDATE "Media" SET "excludeFromPhotobook"=$2,"updatedAt"=now()
       WHERE id IN (SELECT id FROM eligible) AND (SELECT count(*) FROM eligible)=$3`,
    [ids, excluded, ids.length],
  );
  return result.rowCount === ids.length;
}
