import { limitUser } from '@/lib/rate-limit';
import { env } from 'cloudflare:workers';
import { user, owned, one, fail, AppError } from '@/lib/server';

export async function GET(req: Request, {params}: {params: Promise<{id: string}>}) {
  try {
    const account = await user();
    await limitUser(account, 'DOWNLOAD');
    const {id} = await params;
    const file = await one('SELECT * FROM files WHERE id=?', id);
    if (!file) throw new AppError('File not found.', 404);
    await owned('projects', file.project_id, account);
    const object = await env.BUCKET?.get(file.id);
    if (!object) throw new AppError('File is unavailable.', 404);
    return new Response(object.body, {headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': "attachment; filename*=UTF-8''" + encodeURIComponent(file.name),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    }});
  } catch (error) {
    const response = fail(error);
    if (new URL(req.url).searchParams.get('target') !== 'workspace') return response;
    const {error: message} = await response.json() as {error: string};
    response.headers.set('Content-Type', 'text/plain; charset=utf-8');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(message, {status: response.status, headers: response.headers});
  }
}
