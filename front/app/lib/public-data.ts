import "server-only";

import fs from "node:fs";
import path from "node:path";
import type { Keyword, Place, Post, Tag } from "./type";
import { publicDocument } from "./public-document";

type ExportedPost = {
  id: string;
  title: string;
  publishedAt: string;
  tag?: { id: string; name: string } | null;
  keywords?: { id: string; name: string }[];
  work?: boolean;
  thumbnail?: string | null;
  externalLink?: string | null;
  contentVersion?: number;
  content?: unknown;
  order?: number | null;
  places?: Place[];
};

const dataRoot = path.join(process.cwd(), "public", "data");

function json<T>(file: string): T {
  return JSON.parse(fs.readFileSync(path.join(dataRoot, file), "utf8")) as T;
}

function toPost(item: ExportedPost): Post {
  return {
    id: item.id,
    title: item.title,
    publishedAt: item.publishedAt,
    tags: (item.tag ?? null) as Tag,
    keywords: (item.keywords ?? []) as Keyword[],
    work: Boolean(item.work),
    thumbnail: item.thumbnail ?? undefined,
    externalLink: item.externalLink ?? undefined,
    status: "published",
    chron: {},
    order: item.order ?? undefined,
    places: item.places ?? [],
    content: { document: publicDocument(item.content, item.contentVersion ?? 1, item.id) },
  };
}

export function loadPublicPosts(): Post[] {
  const index = json<{ id: string }[]>("posts-index.json");
  return index.map(({ id }) => loadPublicPost(id)).filter((post): post is Post => Boolean(post));
}

export function loadPublicPost(id: string): Post | null {
  const file = path.join(dataRoot, "posts", `${id}.json`);
  if (!fs.existsSync(file)) return null;
  return toPost(JSON.parse(fs.readFileSync(file, "utf8")) as ExportedPost);
}

export function loadPublicPlaces(): Place[] {
  const places = new Map<string, Place>();
  for (const post of loadPublicPosts()) {
    for (const place of post.places ?? []) {
      const current = places.get(place.id) ?? { ...place, posts: [] };
      current.posts = [...(current.posts ?? []), { id: post.id, title: post.title } as Post];
      places.set(place.id, current);
    }
  }
  return [...places.values()];
}

export function loadPublicTags(): Tag[] {
  const tags = new Map<string, Tag>();
  for (const post of loadPublicPosts()) {
    if (!post.tags) continue;
    const tag = tags.get(post.tags.id) ?? { ...post.tags, posts: [] };
    tag.posts.push(post);
    tags.set(tag.id, tag);
  }
  return [...tags.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function loadTopKeywordsByTag(): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  const posts = loadPublicPosts();
  const groups = new Map<string, Post[]>([["전체", posts]]);
  for (const post of posts) {
    const name = post.tags?.name;
    if (name) groups.set(name, [...(groups.get(name) ?? []), post]);
  }
  for (const [name, group] of groups) {
    const counts = new Map<string, number>();
    for (const post of group) for (const keyword of post.keywords) counts.set(keyword.name, (counts.get(keyword.name) ?? 0) + 1);
    result[name] = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([keyword]) => keyword);
  }
  return result;
}

export type PhotobookImage = {
  imageSrc: string;
  alt: string;
  country: string | null;
  city: string | null;
  /** Hue in degrees, saturation and lightness in [0, 1]. */
  color: { hueDegrees: number; saturation: number; lightness: number };
};

export function getPhotobook() {
  return json<{ postId: string; title: string; images: PhotobookImage[] }[]>("photobook_images.json");
}
