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
