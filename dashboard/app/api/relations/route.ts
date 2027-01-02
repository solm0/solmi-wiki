import { NextRequest, NextResponse } from 'next/server';
import { Pool } from 'pg';

const tables = { Post: ['Post', 'title'], Tag: ['Tag', 'name'], Keyword: ['Keyword', 'name'], Place: ['Place', 'name'] } as const;
export async function GET(request: NextRequest) {
  const type = request.nextUrl.searchParams.get('type') as keyof typeof tables; const q=request.nextUrl.searchParams.get('q')??''; const ids=request.nextUrl.searchParams.get('ids')?.split(',').filter(Boolean) ?? [];
  if (!tables[type] || !process.env.DATABASE_URL) return NextResponse.json([]);
  const [table,column]=tables[type]; const pool=new Pool({ connectionString: process.env.DATABASE_URL });
  const coordinates = type === 'Place' ? ', "lat", "lng", "country"' : '';
  try { const result=ids.length ? await pool.query(`SELECT "id", "${column}" AS "label"${coordinates} FROM "${table}" WHERE "id" = ANY($1::text[]) ORDER BY "${column}"`,[ids]) : await pool.query(`SELECT "id", "${column}" AS "label"${coordinates} FROM "${table}" WHERE "${column}" ILIKE $1 ORDER BY "${column}" LIMIT 500`,[`%${q}%`]); return NextResponse.json(result.rows.map((row) => ({ ...row, detail: type === 'Place' ? `${row.lat}, ${row.lng}` : undefined }))); } finally { await pool.end(); }
}
