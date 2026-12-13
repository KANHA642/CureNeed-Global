import { fresh, lifetime, forget, checkPrevious, sessionEvent, recoveries, remember, confirmEnquiry, uncertain, warning, type Attempt } from './enquiry-recovery';
export const DRAFT_KEY = 'cureneed.project-brief.v2';
export type EnquiryDraft = { service: string; engagement: string; title: string; description: string; budget: string; requestKey: string; updatedAt: number; attempted?: boolean; edited?: boolean; unsent?: boolean; outcome?: "uncertain" | "conflict" };
export function decodeDraft(raw: string | null): EnquiryDraft | null {
 if (!raw || raw.length > 34000) return null;
 try {
  const d = JSON.parse(raw) as EnquiryDraft;
  if (!d || ['service','engagement','title','description','budget','requestKey'].some(k => typeof d[k as keyof EnquiryDraft] !== 'string')) return null;
  if (!fresh(d.updatedAt) || d.description.length>5000 || d.title.length>160 || d.budget.length>100 || d.service.length>100 || d.engagement.length>30 || !/^[a-zA-Z0-9-]{16,80}$/.test(d.requestKey)) return null;
  if (d.outcome !== undefined && d.outcome !== "conflict" && d.outcome !== "uncertain") return null;
  if (['attempted','edited','unsent'].some(k => k in d && typeof d[k as keyof EnquiryDraft] !== 'boolean')) return null;
  const {service, engagement, title, description, budget, requestKey, updatedAt} = d;
  return {outcome:d.outcome === "conflict" ? "conflict" : d.attempted ? "uncertain" : undefined, service, engagement, title, description, budget, requestKey, updatedAt, attempted:d.attempted === true, edited:d.edited === true || (d.attempted === true && d.edited === undefined), unsent:d.unsent === true};
 } catch { return null; }
}


// Separate the guest handoff from account drafts. Read a matching old v2
// envelope only when there is no newer scoped value.
export function draftKey(account: string) {
  return DRAFT_KEY + (account ? '.account.' + account : '.guest');
}

function unpack(raw: string | null, account: string) {
  if (!raw || raw.length > 35000) return null;
  const envelope = JSON.parse(raw);
  return envelope?.version === 2 && envelope.account === account && typeof envelope.data === 'string'
    ? decodeDraft(envelope.data) : null;
}

function savedBrief(account: string) {
  return sessionStorage.getItem(draftKey(account)) ?? sessionStorage.getItem(DRAFT_KEY);
}

export function restoreBrief(params: URLSearchParams, read?: () => string | null, account = '') {
  let saved: EnquiryDraft | null = null;
  let storage = true;
  try { saved = unpack(read ? read() : savedBrief(account), account); }
  catch { storage = false; }
  const engagement = [saved?.engagement, params.get('engagement')].find(
    value => value === 'focused' || value === 'complete' || value === 'ongoing'
  ) || 'focused';
  const draft: EnquiryDraft = {
    title: saved?.title ?? '', budget: saved?.budget ?? '', description: saved?.description ?? '',
    service: saved?.service ?? params.get('service') ?? '', engagement,
    outcome: saved?.outcome, attempted: saved?.attempted, edited: saved?.edited, unsent: saved?.unsent,
    requestKey: saved?.requestKey ?? crypto.randomUUID(), updatedAt: saved?.updatedAt ?? Date.now(),
  };
  return { draft, storage };
}

export function storeBrief(draft: EnquiryDraft, write?: (raw: string) => void, account = '') {
  try {
    const clean = decodeDraft(JSON.stringify(draft));
    if (!clean) return false;
    const raw = JSON.stringify({version: 2, account, data: JSON.stringify(clean)});
    if (raw.length > 35000) return false;
    if (write) write(raw);
    else {
      sessionStorage.setItem(draftKey(account), raw);
      const legacy = sessionStorage.getItem(DRAFT_KEY);
      if (legacy && unpack(legacy, account)) sessionStorage.removeItem(DRAFT_KEY);
    }
    return true;
  } catch { return false; }
}

function matchesStoredDraft(account: string, draft: EnquiryDraft) {
  try {
    const saved = unpack(sessionStorage.getItem(draftKey(account)), account);
    return !!saved && JSON.stringify(saved) === JSON.stringify(decodeDraft(JSON.stringify(draft)));
  } catch { return false; }
}

// Catalogue retries must reconcile the current edits, never re-read URL defaults.
export function reconcileService(draft: EnquiryDraft, services: readonly {id: string}[]) {
  return services.some(service => service.id === draft.service) ? draft : {...draft, service: ''};
}

export function clearBrief(account: string, key?: string) {
  let cleared = true;
  for (const slot of [draftKey(account), DRAFT_KEY]) {
    try {
      const raw = sessionStorage.getItem(slot);
      if (!raw) continue;
      const draft = unpack(raw, account);
      if (draft && (!key || draft.requestKey === key)) sessionStorage.removeItem(slot);
      else if (!key && slot === draftKey(account)) sessionStorage.removeItem(slot);
    } catch { cleared = false; }
  }
  return cleared;
}

export function signalSession(logout = '') {
  try {
    const raw = JSON.stringify({version:1, logout, stamp:crypto.randomUUID(), time:Date.now()});
    try { window.dispatchEvent(new CustomEvent(sessionEvent, {detail:raw})); } catch { /* No DOM. */ }
    localStorage.setItem(sessionEvent, raw);
    localStorage.removeItem(sessionEvent);
  } catch { /* Session changes must work without storage. */ }
}

// Invalidate immediately. A rendered account is only a hint. The existing
// read-only endpoint checks the current cookie against the expected owner.
export async function logoutEnquiries(account: string) {
  signalSession();
  if (!account) return;
  const timeout = new AbortController();
  const timer = setTimeout(() => timeout.abort(), 1500);
  const detach = typeof window === 'undefined' ? undefined : watchSession('', () => timeout.abort());
  try {
    await checkPrevious(account, crypto.randomUUID(), timeout.signal);
    if (timeout.signal.aborted) return;
    clearBrief(account);
    forget(account);
    signalSession(account);
  } catch {
    // Unverified ownership must never prevent native sign-out or delete drafts.
  } finally {
    detach?.();
    clearTimeout(timer);
  }
}

export async function finishLogin(result: Response, current: () => boolean, navigate: () => void) {
  if (result.ok) signalSession();
  if (!current()) return;
  const body = await result.json() as {error?: string};
  if (!current()) return;
  if (!result.ok) throw new Error(body.error || 'Login failed.');
  navigate();
}

export function watchSession(account: string, stop: () => void) {
  const started = Date.now();
  let previous = '';
  function invalidate(raw: unknown) {
    if (typeof raw !== 'string' || raw.length > 512) return;
    try {
      const data = JSON.parse(raw);
      if (data?.version !== 1 || typeof data.logout !== 'string' ||
          typeof data.stamp !== 'string' || !/^[a-f0-9-]{36}$/.test(data.stamp) ||
          !Number.isSafeInteger(data.time) || data.time < started || data.time > Date.now() ||
          previous === data.stamp) return;
      previous = data.stamp;
      stop();
      if (account && data.logout === account) clearBrief(account);
    } catch { /* Ignore malformed notifications. */ }
  }
  function changed(event: StorageEvent) {
    try {
      if (event.key === sessionEvent && event.storageArea === localStorage) invalidate(event.newValue);
    } catch { /* Storage restricted. */ }
  }
  const sameTab = (event: Event) => invalidate((event as CustomEvent).detail);
  window.addEventListener('storage', changed);
  window.addEventListener(sessionEvent, sameTab);
  return () => {
    window.removeEventListener('storage', changed);
    window.removeEventListener(sessionEvent, sameTab);
  };
}

const empty: EnquiryDraft = {service:'',engagement:'focused',title:'',description:'',budget:'',requestKey:'',updatedAt:0};
export const initialBrief = {
  draft:empty, saving:false, storage:true, storageConflict:false, invalid:false, expired:false, signIn:false,
  error:'', notice:'', success:'', guest:null as EnquiryDraft | null,
};
type BriefState = typeof initialBrief;
type Field = 'service' | 'engagement' | 'title' | 'description' | 'budget';

export function canImport(d: EnquiryDraft) {
  return !(d.attempted || d.unsent || d.title || d.description || d.budget || d.edited);
}

function handoff() {
  try { return unpack(savedBrief(''), ''); } catch { return null; }
}

// A single owner for the form, including edits made during a recovery read.
export function briefLifecycle(publish: (value: BriefState) => void, login: () => void) {
  let state = initialBrief;
  let account = '';
  let generation = 0;
  let active = false;
  // Keep the exact envelope loaded or last written, independent of unsaved
  // edits. A missing formerly owned slot is different from an empty start.
  let owned: string | null = null;
  let legacy: string | null = null;
  let storageConflict = false;
  function readInitial() {
    const scoped = sessionStorage.getItem(draftKey(account));
    if (scoped !== null) {
      // An expired record present at startup can yield to a new brief.
      // Never adopt a replacement that appears after startup.
      const saved = unpack(scoped, account);
      if (!saved) {
        const envelope = scoped.length <= 35000 && JSON.parse(scoped);
        const time = envelope?.version === 2 && envelope.account === account &&
          typeof envelope.data === 'string' && JSON.parse(envelope.data)?.updatedAt;
        if (!Number.isSafeInteger(time) || time <= 0 || time > Date.now() - lifetime) {
          storageConflict = true;
          return null;
        }
      }
      owned = scoped;
      return scoped;
    }
    const raw = sessionStorage.getItem(DRAFT_KEY);
    if (unpack(raw, account)) legacy = raw;
    return legacy;
  }
  function writable() {
    storageConflict = false;
    try {
      const current = sessionStorage.getItem(draftKey(account));
      storageConflict = current !== owned;
      if (!storageConflict && current === null) {
        const raw = sessionStorage.getItem(DRAFT_KEY);
        storageConflict = legacy !== null ? raw !== legacy : !!unpack(raw, account);
      }
      return !storageConflict;
    } catch { return false; }
  }
  function writeOwned(draft: EnquiryDraft) {
    return storeBrief(draft, raw => {
      sessionStorage.setItem(draftKey(account), raw);
      owned = raw;
      if (legacy !== null && sessionStorage.getItem(DRAFT_KEY) === legacy) {
        sessionStorage.removeItem(DRAFT_KEY);
      }
      legacy = null;
    }, account);
  }
  function persist(draft: EnquiryDraft) {
    return writable() && writeOwned(draft);
  }
  function finishStorage(next?: EnquiryDraft) {
    if (!writable() || !state.storage || !matchesStoredDraft(account, state.draft)) return false;
    const slot = draftKey(account);
    if (next) return writeOwned(next);
    try {
      sessionStorage.removeItem(slot);
      owned = null;
      return true;
    } catch { return false; }
  }
  function update(patch: Partial<BriefState>) {
    state = {...state, ...patch, storageConflict};
    publish(state);
  }
  function stop() {
    generation++;
    active = false;
    owned = legacy = null;
    storageConflict = false;
    state = initialBrief;
  }
  function start(id: string, params: URLSearchParams) {
    stop();
    active = true;
    account = id;
    const {draft, storage} = restoreBrief(params, readInitial, account);
    if (id && !draft.unsent && !draft.attempted) {
      const item = recoveries(id).records.find(a => a.key === draft.requestKey);
      if (item) {
        draft.attempted = true;
        draft.outcome = 'uncertain';
        draft.edited = true;
        draft.updatedAt = item.created;
      }
    }
    update({draft, storage:storage && !storageConflict, guest:id ? handoff() : null});
  }
  function expire(now = Date.now()) {
    if (!active) return false;
    if (state.guest && !fresh(state.guest.updatedAt, now)) update({guest:null});
    if (state.draft.attempted && !fresh(state.draft.updatedAt, now)) update({expired:true});
    return state.expired;
  }
  function edit(field: Field, value: string) {
    if (!active || state.saving || state.success) return;
    expire();
    const d = state.draft;
    const draft = {...d, [field]:value, edited:true,
      updatedAt:d.attempted ? d.updatedAt : Date.now()};
    update({draft, storage:persist(draft)});
  }
  function chooseGuest(use: boolean) {
    if (!active || state.saving || !state.guest || !account) return;
    const original = handoff();
    const d = state.draft;
    if (!original || JSON.stringify(original) !== JSON.stringify(state.guest)) {
      update({guest:null, error:'This signed-out brief is no longer available.'});
      return;
    }
    if (use) {
      if (!canImport(d)) {
        update({error:'Keep your current edits or clear them before importing.'});
        return;
      }
      const draft = {...original, requestKey:crypto.randomUUID(), attempted:false};
      if (!persist(draft)) {
        update({storage:false, error:'Could not safely import your brief. Your original is unchanged.'});
        return;
      }
      update({draft, storage:true, error:''});
    }
    let removed = false;
    try {
      const slot = sessionStorage.getItem(draftKey('')) === null ? DRAFT_KEY : draftKey('');
      if (JSON.stringify(unpack(sessionStorage.getItem(slot), '')) === JSON.stringify(original)) {
        sessionStorage.removeItem(slot);
        removed = true;
      }
    } catch { /* Keep the signed-out copy if cleanup is unavailable. */ }
    update({guest:null, notice:removed ? '' : 'The signed-out copy may still be on this device.'});
  }
  function replace() {
    if (!active || state.saving) return;
    const draft = {...state.draft, requestKey:crypto.randomUUID(), updatedAt:Date.now(),
      attempted:false, edited:false, unsent:false, outcome:undefined};
    update({...initialBrief, draft, guest:state.guest, storage:persist(draft)});
  }
  function confirmed(item: Attempt, id: string, cleared: boolean, matchedPayload = false) {
    const d = state.draft;
    if (!active || account !== item.account || d.requestKey !== item.key || !d.attempted) return;
    // Only a mutation response verifies the submitted fields. A lookup
    // proves existence, even when a duplicated tab saved different details.
    const draft = {...d, attempted:false, unsent:!matchedPayload, edited:!matchedPayload && d.edited,
      outcome:matchedPayload ? undefined : d.outcome};
    const saved = draft.unsent ? finishStorage(draft) : finishStorage();
    update({draft, saving:false, expired:false, error:'', signIn:false, success:draft.unsent ? '' : id,
      storage:saved, notice:!draft.unsent && !saved
        ? 'Only the submitted details are confirmed. A separate draft or reminder may remain in this tab.'
        : cleared && saved ? '' : 'An earlier request was received. Local changes may not persist or a reminder may reappear.'});
  }
  async function submit() {
    if (!active || state.saving || state.success || state.draft.unsent || state.draft.outcome === "conflict" || expire()) return;
    const d = state.draft;
    if (!d.requestKey) return;
    if (!account) {
      if (persist(d)) login();
      else update({storage:false, error:storageConflict ? 'Copy these edits before signing in. The saved brief changed.' : 'Enable tab storage before signing in to keep your brief.'});
      return;
    }
    const token = generation;
    const owns = () => active && token === generation && state.draft.requestKey === d.requestKey;
    const draft: EnquiryDraft = {...d, outcome:"uncertain", attempted:true, edited:!!(d.attempted && d.edited), updatedAt:d.attempted ? d.updatedAt : Date.now()};
    const item: Attempt = {version:1, account, key:d.requestKey, created:draft.updatedAt};
    const storage = persist(draft);
    const durable = remember(account, item.key, item.created);
    update({draft, storage, saving:true, error:'', signIn:false,
      notice:durable ? (storage ? '' : 'Only the request reference is saved. Keep this page open for your edits.') : warning});
    try {
      const {service,title,description,budget,engagement,requestKey} = draft;
      const response = await fetch('/api/platform', {method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'request',service,title,description,budget,engagement,requestKey,expectedAccountId:account})});
      if (!owns()) return;
      if (response.status === 409) {
        const conflict: EnquiryDraft = {...draft, outcome:'conflict'};
        update({draft:conflict, storage:finishStorage(conflict)});
      }
      if (response.status === 401) {
        // Recheck the exact session envelope at the navigation boundary.
        // Metadata alone cannot restore editable text.
        let recoverable = writable() && matchesStoredDraft(account, draft);
        if (recoverable && d.attempted && durable) {
          recoverable = recoveries(account).records.some(a => a.key === item.key && a.created === item.created);
        }
        if (recoverable && !d.attempted) {
          const editable = {...draft, attempted:false, outcome:undefined};
          recoverable = finishStorage(editable) && matchesStoredDraft(account, editable);
          if (recoverable) {
            forget(account, item.key, item.created);
            update({draft:editable, notice:''});
          }
        }
        if (recoverable && owns()) login();
        else update({storage:false, signIn:true, notice:'', error:'Your session expired. Copy your edits before leaving to sign in.'});
        return;
      }
      if (!d.attempted && [400,403,413,429].includes(response.status)) {
        forget(account, item.key, item.created);
        const editable = {...draft, attempted:false, outcome:undefined};
        update({draft:editable, storage:finishStorage(editable), notice:''});
      }
      const result = await confirmEnquiry(response, account, item.key);
      if (owns() && result) {
        confirmed(item, result.id, forget(account, item.key, item.created), true);
      }
    } catch (error) {
      if (owns()) update({storage:writable() && state.storage && matchesStoredDraft(account, state.draft),
        error:error instanceof Error && !(error instanceof TypeError) ? error.message : uncertain});
    } finally {
      if (owns() && state.saving) update({saving:false});
    }
  }
  function recovered(item: Attempt, id: string, cleared: boolean) {
    if (!state.saving) confirmed(item, id, cleared);
  }
  function lookupOwner() {
    const token = generation;
    return () => active && token === generation && !state.saving;
  }
  return {start, stop, lookupOwner, expire, edit, chooseGuest, replace, confirmed:recovered, submit,
    invalidate() { stop(); update({invalid:true}); },
    reconcile(services: readonly {id:string}[]) {
      if (!active || state.saving) return;
      const draft = reconcileService(state.draft, services);
      if (draft !== state.draft) update({draft:{...draft, edited:!!draft.attempted || draft.edited}});
    },
  };
}
