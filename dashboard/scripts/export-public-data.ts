import 'dotenv/config';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';

type PublicPostRow = {
  id: string;
  title: string;
  publishedAt: Date;
  content: unknown;
  contentVersion: number | null;
  thumbnail: string | null;
  work: boolean;
  disclaimerOn: boolean;
  muteMedia: boolean;
  order: number | null;
  externalLink: string | null;
  tagId: string | null;
  tagName: string | null;
};

type DocumentNode = {
  content?: unknown;
  marks?: unknown;
};

function internalLinkIds(value: unknown): string[] {
  const ids: string[] = [];
  const visit = (node: unknown) => {
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (!node || typeof node !== 'object') return;
    const value = node as DocumentNode;
    if (Array.isArray(value.marks)) {
      for (const mark of value.marks) {
        if (!mark || typeof mark !== 'object') continue;
        const candidate = mark as { type?: unknown; attrs?: { targetPostId?: unknown } };
        if (candidate.type !== 'internalLink') continue;
        const id = candidate.attrs?.targetPostId;
        if (typeof id === 'string' && id) ids.push(id);
      }
    }
    visit(value.content);
  };
  visit(value);
  return [...new Set(ids)];
}

function formatPublicCoordinate(value: string) {
  const coordinate = Number(value);
  return Number.isFinite(coordinate)
    ? Number(coordinate.toFixed(5)).toString()
    : value;
}

function assertTestDatabase() {
  if (process.env.DASHBOARD_DATABASE_MODE !== 'test') {
    throw new Error('정적 데이터 내보내기는 테스트 DB에서만 실행할 수 있습니다.');
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL이 없습니다.');
}

async function main() {
  assertTestDatabase();
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const outputRoot = path.resolve(process.cwd(), '../front/public/data-v2');

  try {
    const postsResult = await pool.query<PublicPostRow>(`
      SELECT p."id", p."title", p."publishedAt", COALESCE(dpc."content", p."content") AS "content",
        dpc."contentVersion", p."thumbnail", p."work", p."disclaimerOn", p."muteMedia", p."order", p."externalLink",
        t."id" AS "tagId", t."name" AS "tagName"
      FROM "Post" p
      LEFT JOIN "DashboardPostContent" dpc ON dpc."postId" = p."id"
      LEFT JOIN "Tag" t ON t."id" = p."tags"
      WHERE p."status" = 'published'
      ORDER BY p."publishedAt" DESC
    `);

    const keywordResult = await pool.query<{ postId: string; id: string; name: string }>(`
      SELECT relation."B" AS "postId", keyword."id", keyword."name"
      FROM "_Keyword_posts" relation
      JOIN "Keyword" keyword ON keyword."id" = relation."A"
    `);
    const placeResult = await pool.query<{ postId: string; id: string; name: string; lat: string; lng: string }>(`
      SELECT relation."B" AS "postId", place."id", place."name", place."lat", place."lng"
      FROM "_Place_posts" relation
      JOIN "Place" place ON place."id" = relation."A"
    `);

    const keywordsByPost = new Map<string, { id: string; name: string }[]>();
    for (const keyword of keywordResult.rows) {
      keywordsByPost.set(keyword.postId, [...(keywordsByPost.get(keyword.postId) ?? []), { id: keyword.id, name: keyword.name }]);
    }
    const placesByPost = new Map<string, { id: string; name: string; lat: string; lng: string }[]>();
    for (const place of placeResult.rows) {
      placesByPost.set(place.postId, [...(placesByPost.get(place.postId) ?? []), {
        id: place.id,
        name: place.name,
        lat: formatPublicCoordinate(place.lat),
        lng: formatPublicCoordinate(place.lng),
      }]);
    }

    await rm(outputRoot, { recursive: true, force: true });
    await mkdir(path.join(outputRoot, 'posts'), { recursive: true });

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
        disclaimerOn: post.disclaimerOn,
        muteMedia: post.muteMedia,
        order: post.order,
        places: placesByPost.get(post.id) ?? [],
      };
      await writeFile(path.join(outputRoot, 'posts', `${post.id}.json`), JSON.stringify(document));
    }));
    await writeFile(path.join(outputRoot, 'posts-index.json'), JSON.stringify(index));
    await writeFile(path.join(outputRoot, 'manifest.json'), JSON.stringify({ generatedAt: new Date().toISOString(), posts: index.length }));

    const postsById = new Map(postsResult.rows.map((post) => [post.id, post]));
    const graphPosts = postsResult.rows.map((post) => ({
      id: post.id,
      title: post.title,
      tags: post.tagId ? { id: post.tagId, name: post.tagName ?? '' } : null,
      keywords: keywordsByPost.get(post.id) ?? [],
      internalLinks: internalLinkIds(post.content)
        .map((id) => postsById.get(id))
        .filter((target): target is PublicPostRow => Boolean(target))
        .map((target) => ({
          id: target.id,
          title: target.title,
          order: target.order ?? undefined,
        })),
    }));
    const graphOutputRoot = path.resolve(process.cwd(), '../front/public/data');
    await mkdir(graphOutputRoot, { recursive: true });
    await writeFile(
      path.join(graphOutputRoot, 'all_graph_posts.json'),
      JSON.stringify(graphPosts),
    );
    console.log(`Exported ${index.length} public posts as individual static documents.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
