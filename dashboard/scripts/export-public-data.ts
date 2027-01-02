import { exportColorAtlas } from "./photobook-atlas";
import { exportMedia } from "./media-export";
import { publicPhotobook } from "../lib/photo-sidecars";
import { photobookEntries } from "../lib/media-references";
import dotenv from 'dotenv';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { internalLinkTargets } from '../lib/internal-links';

dotenv.config({ path: '.env.local', quiet: true });

type PublicPostRow = {
  id: string;
  title: string;
  publishedAt: Date;
  content: unknown;
  contentVersion: number | null;
  thumbnail: string | null;
  work: boolean;
  order: number | null;
  externalLink: string | null;
  parentPostId: string | null;
  childOrder: number | null;
  tagId: string | null;
  tagName: string | null;
};

type PublicParentChildReference = { id: string; title: string; order?: number };
type GraphEdgeType = 'internalLink' | 'parentChildLink';
type PublicGraphEdge = {
  source: string;
  target: string;
  types: GraphEdgeType[];
};

function formatPublicCoordinate(value: string) {
  const coordinate = Number(value);
  return Number.isFinite(coordinate)
    ? Number(coordinate.toFixed(5)).toString()
    : value;
}

function assertTestDatabase() {
  if (process.env.DASHBOARD_DATABASE_MODE !== 'test') {
    throw new Error('Public data export is limited to the dashboard test database.');
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing.');
}

export async function exportPublicData() {
  assertTestDatabase();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const outputRoot = path.resolve(process.cwd(), '../front/public/data');
  const postsOutputRoot = path.join(outputRoot, 'posts');

  try {
    const postsResult = await pool.query<PublicPostRow>(`
      SELECT p."id", p."title", p."publishedAt", COALESCE(dpc."content", p."content") AS "content",
        dpc."contentVersion", p."thumbnail", p."work", p."order", p."externalLink", p."parentPostId", p."childOrder",
        t."id" AS "tagId", t."name" AS "tagName"
      FROM "Post" p
      LEFT JOIN "DashboardPostContent" dpc ON dpc."postId" = p."id"
      LEFT JOIN "Tag" t ON t."id" = p."tags"
      WHERE p."status" = 'published'
      ORDER BY p."publishedAt" DESC, p.id ASC
    `);

    const keywordResult = await pool.query<{ postId: string; id: string; name: string }>(`
      SELECT relation."B" AS "postId", keyword."id", keyword."name"
      FROM "_Keyword_posts" relation
      JOIN "Keyword" keyword ON keyword."id" = relation."A"
    `);
    const placeResult = await pool.query<{ postId: string; id: string; name: string; lat: string; lng: string; country: string | null }>(`
      SELECT relation."B" AS "postId", place."id", place."name", place."lat", place."lng", place."country"
      FROM "_Place_posts" relation
      JOIN "Place" place ON place."id" = relation."A"
    `);

    const keywordsByPost = new Map<string, { id: string; name: string }[]>();
    for (const keyword of keywordResult.rows) {
      keywordsByPost.set(keyword.postId, [...(keywordsByPost.get(keyword.postId) ?? []), { id: keyword.id, name: keyword.name }]);
    }
    const placesByPost = new Map<string, { id: string; name: string; lat: string; lng: string; country: string | null }[]>();
    for (const place of placeResult.rows) {
      placesByPost.set(place.postId, [...(placesByPost.get(place.postId) ?? []), {
        id: place.id,
        name: place.name,
        lat: formatPublicCoordinate(place.lat),
        lng: formatPublicCoordinate(place.lng),
        country: place.country,
      }]);
    }

    const { excluded, idsByUrl, imageSources } = await exportMedia(pool, postsResult.rows, path.dirname(outputRoot));
    const photobook = await publicPhotobook(photobookEntries(postsResult.rows, excluded), idsByUrl, imageSources);
    await exportColorAtlas(photobook, path.dirname(outputRoot));
    await rm(postsOutputRoot, { recursive: true, force: true });
    await Promise.all([
      'all_posts.json',
      'all_tags.json',
      'top_keywords_tag.json',
    ].map((file) => rm(path.join(outputRoot, file), { force: true })));
    await mkdir(postsOutputRoot, { recursive: true });

    const index = postsResult.rows.map((post) => ({
      id: post.id,
      title: post.title,
      publishedAt: post.publishedAt.toISOString(),
      tag: post.tagId ? { id: post.tagId, name: post.tagName } : null,
      keywords: keywordsByPost.get(post.id) ?? [],
      work: post.work,
      thumbnail: post.thumbnail,
      externalLink: post.externalLink,
    }));

    await Promise.all(postsResult.rows.map(async (post) => {
      const document = {
        ...index.find((item) => item.id === post.id),
        contentVersion: post.contentVersion ?? 1,
        content: post.content,
        order: post.order,
        places: placesByPost.get(post.id) ?? [],
      };
      await writeFile(path.join(postsOutputRoot, `${post.id}.json`), JSON.stringify(document));
    }));
    await writeFile(path.join(outputRoot, 'photobook_images.json'), JSON.stringify(photobook));
    await writeFile(path.join(outputRoot, 'posts-index.json'), JSON.stringify(index));
    await writeFile(path.join(outputRoot, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), posts: index.length, photobookExclusions: [...excluded].sort() }));

    const graphOutputRoot = path.resolve(process.cwd(), '../front/public/data');
    await mkdir(graphOutputRoot, { recursive: true });

    const postsById = new Map(postsResult.rows.map((post) => [post.id, post]));
    const childrenByParent: Record<string, PublicParentChildReference[]> = {};
    const parentByChild: Record<string, PublicParentChildReference[]> = {};
    for (const child of postsResult.rows) {
      if (!child.parentPostId) continue;
      const parent = postsById.get(child.parentPostId);
      if (!parent) continue;
      (childrenByParent[parent.id] ??= []).push({ id: child.id, title: child.title, order: child.childOrder ?? undefined });
      (parentByChild[child.id] ??= []).push({ id: parent.id, title: parent.title, order: parent.childOrder ?? undefined });
    }
    for (const children of Object.values(childrenByParent)) {
      children.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    }

    const graphPosts = postsResult.rows.map((post) => ({
      id: post.id,
      title: post.title,
      tags: post.tagId ? { id: post.tagId, name: post.tagName ?? '' } : null,
      keywords: keywordsByPost.get(post.id) ?? [],
      internalLinks: [...new Set(internalLinkTargets(post.content).map((target) => target.targetPostId).filter((id): id is string => Boolean(id)))]
        .map((id) => postsById.get(id))
        .filter((target): target is PublicPostRow => Boolean(target))
        .map((target) => ({
          id: target.id,
          title: target.title,
          order: target.order ?? undefined,
        })),
    }));
    const graphEdges = new Map<string, PublicGraphEdge>();
    const addGraphEdge = (source: string, target: string, type: GraphEdgeType) => {
      if (source === target || !postsById.has(source) || !postsById.has(target)) return;
      const key = [source, target].sort().join('\u0000');
      const edge = graphEdges.get(key) ?? { source, target, types: [] };
      if (!edge.types.includes(type)) edge.types.push(type);
      graphEdges.set(key, edge);
    };
    for (const post of graphPosts) {
      for (const target of post.internalLinks) addGraphEdge(post.id, target.id, 'internalLink');
    }
    for (const [source, children] of Object.entries(childrenByParent)) {
      for (const child of children) addGraphEdge(source, child.id, 'parentChildLink');
    }
    await Promise.all([
      writeFile(path.join(graphOutputRoot, 'graph-posts.json'), JSON.stringify(graphPosts)),
      writeFile(path.join(graphOutputRoot, 'graph-edges.json'), JSON.stringify([...graphEdges.values()])),
      writeFile(path.join(graphOutputRoot, 'parent-child-children.json'), JSON.stringify(childrenByParent)),
      writeFile(path.join(graphOutputRoot, 'parent-child-parents.json'), JSON.stringify(parentByChild)),
    ]);
    console.log(`Exported ${index.length} public posts as individual static documents.`);
  } finally {
    await pool.end();
  }
}

if (process.argv[1]?.endsWith('export-public-data.ts')) {
  exportPublicData().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
