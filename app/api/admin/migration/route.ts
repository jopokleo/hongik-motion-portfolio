import { env } from 'cloudflare:workers';
import { adminIdentity, db, errorResponse, json } from '@/lib/server';
import { readPortfolio } from '@/lib/repository';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await adminIdentity();
    const snapshot = await readPortfolio(db());
    const store = (env as unknown as {DB: D1Database}).DB;
    const media = await store.prepare('SELECT id, name, mime, size, created_at FROM portfolio_media ORDER BY id').all();
    const response = json({format: 1, ...snapshot, media: media.results});
    response.headers.set('Content-Disposition', 'attachment; filename="portfolio-backup.json"');
    return response;
  } catch (error) { return errorResponse(error); }
}
