import {metadataDirectory} from "../lib/photo-sidecars";
import {watch} from 'node:fs';
import dotenv from 'dotenv';
import { Pool } from 'pg';
import { exportFront } from './export-front';

dotenv.config({ path: '.env.local', quiet: true });

if (process.env.DASHBOARD_DATABASE_MODE !== 'test') {
  throw new Error('Public data watching is limited to the dashboard test database.');
}
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing.');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
let lastVersion = '';
let exporting = false;

async function version() {
  const result = await pool.query<{ version: string }>(`
    SELECT md5(COALESCE(string_agg(value, '' ORDER BY value), '')) AS version
    FROM (
      SELECT 'post:' || row_to_json(t)::text AS value FROM "Post" t
      UNION ALL SELECT 'photobook:' || id::text FROM "Media" WHERE "excludeFromPhotobook"
      UNION ALL SELECT 'content:' || row_to_json(t)::text FROM "DashboardPostContent" t
      UNION ALL SELECT 'tag:' || row_to_json(t)::text FROM "Tag" t
      UNION ALL SELECT 'keyword:' || row_to_json(t)::text FROM "Keyword" t
      UNION ALL SELECT 'place:' || row_to_json(t)::text FROM "Place" t
      UNION ALL SELECT 'post-keyword:' || row_to_json(t)::text FROM "_Keyword_posts" t
      UNION ALL SELECT 'post-place:' || row_to_json(t)::text FROM "_Place_posts" t
    ) AS data_rows
  `);
  return result.rows[0]?.version ?? '';
}

async function sync() {
  if (exporting) return;
  const next = await version();
  if (next === lastVersion) return;
  exporting = true;
  try {
    await exportFront('watch');
    lastVersion = next;
  } finally {
    exporting = false;
  }
}

async function main() {
  let revision = 0;
  const watcher = process.env.MEDIA_ROOT ? watch(process.env.MEDIA_ROOT, {recursive:true}, () => { revision++; }) : undefined;
  const locations = process.env.MEDIA_ROOT ? watch(metadataDirectory(), (_, name) => {
    if (!name || name.endsWith('.json')) revision++;
  }) : undefined;
  let observed = revision;
  await sync();
  console.log('Watching dashboard content for public-data exports.');
  const timer = setInterval(() => { if (!exporting && observed !== revision) { observed = revision; lastVersion = ''; } sync().catch((error) => console.error(error)); }, 1000);
  const close = async () => { watcher?.close(); locations?.close(); clearInterval(timer); await pool.end(); process.exit(0); };
  process.on('SIGINT', close);
  process.on('SIGTERM', close);
}

main().catch(async (error) => { console.error(error); await pool.end(); process.exitCode = 1; });
