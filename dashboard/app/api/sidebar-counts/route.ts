import { getPool } from "@/lib/db";

export async function GET() {
  const { rows } = await getPool().query(`
    SELECT (SELECT count(*)::int FROM "Post") AS posts,
           (SELECT count(*)::int FROM "Tag") AS tags,
           (SELECT count(*)::int FROM "Keyword") AS keywords,
           (SELECT count(*)::int FROM "Place") AS places,
           (SELECT count(*)::int FROM "Media" WHERE status = 'available') AS media
  `);
  return Response.json(rows[0], { headers: { "Cache-Control": "no-store" } });
}
