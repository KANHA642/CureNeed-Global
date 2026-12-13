import { requestId } from './request-key';

export const lifetime = 86400000;
export function fresh(created: number, now = Date.now()) {
  return Number.isSafeInteger(created) && created > 0 && created <= now && now - created < lifetime;
}

export type Attempt = { version: 1; account: string; key: string; created: number };
export const slots = Array.from({length: 8}, (_, i) => 'cureneed.enquiry.v1.' + i);
export const sessionEvent = 'cureneed.enquiry.session.v1';
export const warning = 'Reload recovery may be unavailable. Keep this page open and check your requests before starting again.';
export const uncertain = 'We could not confirm your request. Please retry.';

function decode(raw: string | null, now: number): Attempt | null {
  if (!raw || raw.length > 512) return null;
  try {
    const a = JSON.parse(raw);
    if (a?.version === 1 && Object.keys(a).length === 4 &&
        typeof a.account === 'string' && a.account.length && a.account.length <= 200 &&
        typeof a.key === 'string' && /^[a-zA-Z0-9-]{16,80}$/.test(a.key) && fresh(a.created, now)) return a;
  } catch { /* Ignore corrupted browser data. */ }
  return null;
}

export function recoveries(account: string, now = Date.now()) {
  const records: Attempt[] = [];
  try {
    for (const slot of slots) {
      const item = decode(localStorage.getItem(slot), now);
      if (item?.account === account) records.push(item);
    }
    return {records, available: true};
  } catch { return {records, available: false}; }
}

// Bounded slots preserve independent attempts. Concurrent writes remain best effort.
export function remember(account: string, key: string, created: number) {
  const now = Date.now();
  if (!fresh(created, now)) return false;
  try {
    let empty: string | undefined;
    for (const slot of slots) {
      const item = decode(localStorage.getItem(slot), now);
      if (!item) empty ??= slot;
      else if (item.account === account && item.key === key) return true;
    }
    if (!empty || decode(localStorage.getItem(empty), now)) return false;
    const raw = JSON.stringify({version: 1, account, key, created});
    if (!decode(raw, now)) return false;
    localStorage.setItem(empty, raw);
    return localStorage.getItem(empty) === raw;
  } catch { return false; }
}

export function forget(account: string, key?: string, created?: number) {
  let ok = true;
  for (const slot of slots) {
    try {
      const item = decode(localStorage.getItem(slot), Date.now());
      if (item?.account === account && (!key || item.key === key) && (created === undefined || item.created === created)) localStorage.removeItem(slot);
    } catch { ok = false; }
  }
  return ok;
}

export async function confirmEnquiry(response: Response, account: string, key: string, lookup = false) {
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = body && typeof body === 'object' && 'error' in body && body.error;
    throw new Error(typeof message === 'string' ? message : 'Request failed.');
  }
  if (response.status !== 200) throw new Error(uncertain);
  if (lookup && body && typeof body === 'object' && 'ok' in body && body.ok === true &&
      'found' in body && body.found === false && Object.keys(body).length === 2) return null;
  if (!body || typeof body !== 'object' || !('ok' in body) || body.ok !== true ||
      !('id' in body) || typeof body.id !== 'string' || body.id !== await requestId(account, key)) {
    throw new Error(uncertain);
  }
  return {id: body.id};
}

export function relevantChange(event: StorageEvent, account: string, key?: string) {
  try {
    if (event.storageArea !== localStorage || !event.key || !slots.includes(event.key)) return false;
    if (localStorage.getItem(event.key) !== event.newValue) return false;
    return [event.oldValue, event.newValue].some(raw => {
      const record = decode(raw, Date.now());
      return record?.account === account && (!key || record.key === key);
    });
  } catch { return false; }
}

export class LookupDelay extends Error {}

export async function checkPrevious(account: string, key: string, signal?: AbortSignal) {
  const response = await fetch('/api/requests', {
    method: 'POST', signal, headers: {'Content-Type':'application/json'},
    body: JSON.stringify({expectedAccountId: account, requestKey: key}),
  });
  if (response.status === 429 || response.status === 503) {
    throw new LookupDelay(response.status === 429 ? 'Please wait one minute.' : 'Please try again in 30 seconds.');
  }
  return confirmEnquiry(response, account, key, true);
}

// Invalidate reads on session changes, unmount, or a newer storage snapshot.
export function lookupScope() {
  let revision = 0;
  return {
    invalidate() { revision++; },
    async check(item: Attempt, apply: (result: {id:string} | null, cleared:boolean) => void,
      failed: (error: unknown) => void, owns: () => boolean = () => true) {
      const token = ++revision;
      try {
        if (!fresh(item.created)) throw Error();
        const result = await checkPrevious(item.account, item.key);
        if (token !== revision) return;
        if (!owns()) return;
        if (!fresh(item.created)) throw Error();
        apply(result, !result || forget(item.account, item.key, item.created));
      } catch (error) {
        if (token === revision && owns()) failed(error);
      }
    },
  };
}

// One bounded timer per mounted owner. Ignore queued events after disposal.
export function watchExpiry(check: () => void, until?: number) {
  let live = true;
  function resume() {
    if (live && document.visibilityState === 'visible') check();
  }
  function run() { if (live) check(); }
  const timer = until === undefined ? undefined : window.setTimeout(run, Math.max(0, until - Date.now()));
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('focus', run);
  return () => {
    live = false;
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('focus', run);
  };
}
