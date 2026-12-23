import dotenv from 'dotenv';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Pool } from 'pg';
import { exportPublicData } from './export-public-data';

dotenv.config({ path: '.env.local', quiet: true });

if (process.env.DASHBOARD_DATABASE_MODE !== 'test') {
  throw new Error('Public data watching is limited to the dashboard test database.');
}
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing.');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const run = promisify(execFile);
let lastVersion = '';
let exporting = false;

async function version() {
  const result = await pool.query<{ version: string }>(`
    SELECT GREATEST(
      COALESCE((SELECT max("updatedAt")::text FROM "Post"), ''),
      COALESCE((SELECT max("updatedAt")::text FROM "DashboardPostContent"), ''),
      COALESCE((SELECT max("updatedAt")::text FROM "Tag"), ''),
      COALESCE((SELECT max("updatedAt")::text FROM "Keyword"), ''),
      COALESCE((SELECT max("updatedAt")::text FROM "Place"), '')
    ) AS version
  `);
  return result.rows[0]?.version ?? '';
}

async function sync() {
  if (exporting) return;
  const next = await version();
  if (next === lastVersion) return;
  exporting = true;
  try {
    await exportPublicData();
    await run('npm', ['run', 'index:search'], { cwd: '../front' });
    lastVersion = next;
  } finally {
    exporting = false;
  }
}

async function main() {
  await sync();
  console.log('Watching dashboard content for public-data exports.');
  const timer = setInterval(() => { sync().catch((error) => console.error(error)); }, 1000);
  const close = async () => { clearInterval(timer); await pool.end(); process.exit(0); };
  process.on('SIGINT', close);
  process.on('SIGTERM', close);
}

main().catch(async (error) => { console.error(error); await pool.end(); process.exitCode = 1; });
