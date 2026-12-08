'use client';
import { useEffect, useState, type ReactNode } from 'react';
import './request-browser.css';

type Page = { requests: any[]; nextCursor: string | null };
export default function RequestBrowser({ revision, adminMode, renderRows }: {
  revision: number; adminMode: boolean; renderRows: (rows: any[]) => ReactNode;
}) {
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [cursors, setCursors] = useState<string[]>(['']);
  const [page, setPage] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const cursor = cursors[cursors.length - 1];
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(''); setPage(null);
    const params = new URLSearchParams({ q: query, status, cursor });
    void fetch('/api/requests?' + params, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const data = await response.json() as Page & { error?: string };
        if (!response.ok) throw new Error(data.error || 'Could not load requests.');
        if (!controller.signal.aborted) setPage(data);
      })
      .catch(error => { if (!controller.signal.aborted) setError(error.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, status, cursor, revision, retry]);
  function reset() { setDraft(''); setQuery(''); setStatus(''); setCursors(['']); }
  return <section aria-label="Enquiry browser" className="enquiry-browser">
    <form className="enquiry-tools" onSubmit={event => { event.preventDefault(); setQuery(draft.trim()); setCursors(['']); setRetry(n => n + 1); }}>
      <label className="enquiry-search">Search enquiries
        <input value={draft} maxLength={120} onChange={event => setDraft(event.target.value)} placeholder={adminMode ? 'Title, service, client name or email' : 'Project title or service'} />
      </label>
      <label>Status
        <select value={status} onChange={event => { setStatus(event.target.value); setCursors(['']); }}>
          <option value="">All statuses</option>
          {['new', 'reviewing', 'quoted', 'accepted', 'declined', 'cancelled'].map(value => <option key={value} value={value}>{value.charAt(0).toUpperCase() + value.slice(1)}</option>)}
        </select>
      </label>
      <button className="btn dark" type="submit">Search</button>
      <button className="btn subtle" type="button" onClick={reset}>Clear filters</button>
    </form>
    <div aria-live="polite" aria-busy={loading}>
      {loading ? <p className="surface panel" role="status">Loading requests…</p> : error ? <div className="surface panel" role="alert"><p>{error}</p><button className="btn dark" onClick={() => setRetry(n => n + 1)}>Try again</button></div> : page?.requests.length ? renderRows(page.requests) : <div className="surface panel"><h3>No matching requests</h3><p>{query || status ? 'Try a different search or clear the filters.' : 'New enquiries will appear here.'}</p><button className="btn subtle" onClick={reset}>Return to first page</button></div>}
    </div>
    <nav className="enquiry-pagination" aria-label="Request pages">
      <span>Page {cursors.length}{!loading && page ? ` · ${page.requests.length} requests shown` : ''}</span>
      <div className="button-row">
        <button className="btn subtle" disabled={loading || cursors.length === 1} onClick={() => setCursors(value => value.slice(0, -1))}>Previous</button>
        <button className="btn dark" disabled={loading || !page?.nextCursor || !!error} onClick={() => { if (page?.nextCursor) setCursors(value => [...value, page.nextCursor!]); }}>Next</button>
      </div>
    </nav>
  </section>;
}
