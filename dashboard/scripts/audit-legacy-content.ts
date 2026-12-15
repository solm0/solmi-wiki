import 'dotenv/config';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { convertLegacyDocument } from '../lib/content-model';

type Row = { id: string; title: string; content: unknown };

async function main() {
  if (process.env.DASHBOARD_DATABASE_MODE !== 'test') {
    throw new Error('이관 감사는 테스트 DB에서만 실행할 수 있습니다. DASHBOARD_DATABASE_MODE=test를 설정하세요.');
  }
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL이 없습니다.');

  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const result = await pool.query<Row>('SELECT "id", "title", "content" FROM "Post" ORDER BY "publishedAt" DESC');
    const posts = result.rows.map((post) => {
      const converted = convertLegacyDocument(post.content);
      return {
        id: post.id,
        title: post.title,
        nodes: converted.content.length,
        footnotes: converted.footnotes.length,
        warnings: converted.warnings,
      };
    });
    const warnings = posts.flatMap((post) => post.warnings.map((warning) => ({ postId: post.id, title: post.title, ...warning })));
    const report = {
      generatedAt: new Date().toISOString(),
      posts: posts.length,
      convertedNodes: posts.reduce((sum, post) => sum + post.nodes, 0),
      footnotes: posts.reduce((sum, post) => sum + post.footnotes, 0),
      warnings,
    };
    const reportDir = path.join(process.cwd(), 'reports');
    await mkdir(reportDir, { recursive: true });
    await writeFile(path.join(reportDir, 'legacy-content-audit.json'), `${JSON.stringify(report, null, 2)}\n`);
    console.log(`Audited ${report.posts} posts: ${report.warnings.length} items need review.`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
