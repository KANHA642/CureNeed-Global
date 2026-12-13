import { limitUser } from '@/lib/rate-limit';
import { all, AppError, fail, json, user } from '@/lib/server';

export const dynamic = 'force-dynamic';
const pageSize = 20;
const statuses = ['new', 'reviewing', 'quoted', 'accepted', 'declined', 'cancelled'];

export async function GET(request: Request) {
  try {
    const account = await user(); await limitUser(account, 'CRM');
    const params = new URL(request.url).searchParams;
    const query = (params.get('q') || '').trim();
    const status = params.get('status') || '';
    if (query.length > 120 || (status && !statuses.includes(status))) {
      throw new AppError('Choose a valid status and a search up to 120 characters.');
    }
    const where: string[] = [];
    const args: string[] = [];
    const isAdmin = account.role === 'admin';
    if (!isAdmin) { where.push('r.user_id=?'); args.push(account.id); }
    if (status) { where.push('r.status=?'); args.push(status); }
    if (query) {
      await limitUser(account, 'SEARCH');
      const fields = ['r.title', 'r.service', ...(isAdmin ? ['u.name', 'u.email'] : [])];
      where.push('(' + fields.map(field => `instr(lower(${field}),lower(?))>0`).join(' OR ') + ')');
      args.push(...fields.map(() => query));
    }
    const cursor = params.get('cursor');
    if (cursor) {
      let created: string, id: string;
      try {
        if (cursor.length > 600) throw new Error();
        const decoded = JSON.parse(decodeURIComponent(atob(cursor)));
        if (!Array.isArray(decoded) || decoded.length !== 2) throw new Error();
        [created, id] = decoded;
        if (typeof created !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(created) || !Number.isFinite(Date.parse(created)) || typeof id !== 'string' || !id || id.length > 100) throw new Error();
      } catch { throw new AppError('Invalid page cursor. Return to the first page.'); }
      where.push('(r.created,r.id)<(?,?)');
      args.push(created!, id!);
    }
    const rows = await all(
      'SELECT r.*,u.name client_name,u.email client_email FROM requests r JOIN users u ON u.id=r.user_id' +
      (where.length ? ' WHERE ' + where.join(' AND ') : '') +
      ' ORDER BY r.created DESC,r.id DESC LIMIT ?', ...args, pageSize + 1
    );
    const hasMore = rows.length > pageSize;
    const requests = rows.slice(0, pageSize);
    const last = requests.at(-1);
    return json({ requests, pageSize, nextCursor: hasMore ? btoa(encodeURIComponent(JSON.stringify([last.created, last.id]))) : null });
  } catch (error) { return fail(error); }
}
