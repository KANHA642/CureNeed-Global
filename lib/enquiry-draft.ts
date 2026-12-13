export const DRAFT_KEY = 'cureneed.project-brief.v1';
export type EnquiryDraft = { service: string; engagement: string; title: string; description: string; budget: string; requestKey: string; updatedAt: number };
export function decodeDraft(raw: string | null): EnquiryDraft | null {
 if (!raw) return null;
 try {
  const d = JSON.parse(raw) as EnquiryDraft;
  if (!d || ['service','engagement','title','description','budget','requestKey'].some(k => typeof d[k as keyof EnquiryDraft] !== 'string')) return null;
  if (!Number.isFinite(d.updatedAt) || Date.now()-d.updatedAt > 24*60*60*1000 || d.description.length>5000 || d.title.length>160 || d.budget.length>100 || d.service.length>100 || d.engagement.length>30 || !/^[a-zA-Z0-9-]{16,80}$/.test(d.requestKey)) return null;
  return d;
 } catch { return null; }
}

export function restoreBrief(params: URLSearchParams, read = () => sessionStorage.getItem(DRAFT_KEY)) {
  let saved: EnquiryDraft | null = null;
  let storage = true;
  try { saved = decodeDraft(read()); } catch { storage = false; }
  const engagement = [saved?.engagement, params.get('engagement')].find(
    value => value === 'focused' || value === 'complete' || value === 'ongoing'
  ) || 'focused';
  const draft: EnquiryDraft = {
    title: saved?.title ?? '', budget: saved?.budget ?? '', description: saved?.description ?? '',
    service: saved?.service ?? params.get('service') ?? '', engagement,
    requestKey: saved?.requestKey ?? crypto.randomUUID(), updatedAt: Date.now(),
  };
  return { draft, storage };
}

export function storeBrief(draft: EnquiryDraft, write = (raw: string) => sessionStorage.setItem(DRAFT_KEY, raw)) {
  try {
    write(JSON.stringify(draft));
    return true;
  } catch { return false; }
}

// Catalogue retries must reconcile the current edits, never re-read URL defaults.
export function reconcileService(draft: EnquiryDraft, services: readonly {id: string}[]) {
  return services.some(service => service.id === draft.service) ? draft : {...draft, service: ''};
}
