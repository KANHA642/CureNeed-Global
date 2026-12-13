'use client';
import { useEffect, useState } from 'react';
import Recovery from '../enquiry-recovery';
import { canImport, watchSession, briefLifecycle, initialBrief } from '@/lib/enquiry-draft';
import { lifetime, watchExpiry } from '@/lib/enquiry-recovery';
import type { Service } from '@/lib/service-store';

const signInUrl = '/login?return_to=%2Fstart';
export default function BriefForm({account}:{account:string}) {
 const [state, setState] = useState(initialBrief);
 const [controller] = useState(() => briefLifecycle(setState, () => location.assign(signInUrl)));
 const {draft,storage,invalid,guest,saving,notice,error,success,expired,signIn} = state;
 const [services,setServices] = useState<Service[]>([]);
 const [loaded,setLoaded] = useState(false);
 const [catalogueError, setCatalogueError] = useState('');
 const [attempt, setAttempt] = useState(0);
 useEffect(() => {
  let live = true;
  queueMicrotask(() => { if (live) controller.start(account,new URLSearchParams(location.search)); });
  const unwatch = watchSession(account, () => { live = false; controller.invalidate(); });
  function resume(event: PageTransitionEvent) {
   if (event.persisted) controller.invalidate();
  }
  window.addEventListener('pageshow',resume);
  return () => { live = false; controller.stop(); unwatch(); window.removeEventListener('pageshow',resume); };
 }, [account, controller]);
 useEffect(() => {
  const check = () => { controller.expire(); };
  const until = Math.min(draft.attempted && !expired ? draft.updatedAt : Infinity, guest?.updatedAt ?? Infinity);
  if (!Number.isFinite(until)) return;
  return watchExpiry(check, until + lifetime);
 }, [controller, draft.attempted, draft.updatedAt, expired, guest]);
 useEffect(() => {
  if (invalid) return;
  const abort = new AbortController();
  async function loadCatalogue() {
   try {
    const response = await fetch('/api/platform?view=catalog', {signal: abort.signal});
    const data = await response.json() as {services: Service[]; error?: string};
    if (!response.ok) throw new Error(data.error || 'Services could not load.');
    if (abort.signal.aborted) return;
    const available = data.services.filter(service => !service.hidden && service.active);
    setServices(available);
    controller.reconcile(available);
    setLoaded(true);
   } catch (cause) {
    if (!abort.signal.aborted) setCatalogueError(cause instanceof Error
     ? cause.message : 'Services could not load. Please try again.');
   }
  }
  void loadCatalogue();
  return () => abort.abort();
 }, [attempt, invalid, controller]);
 const change = controller.edit;
 function submit(e:React.FormEvent<HTMLFormElement>) {
  e.preventDefault();
  if (loaded && services.some(service=>service.id===draft.service)) void controller.submit();
 }
 if (invalid) return <p role="alert">Your session changed. <a href="/start">Reload your brief</a></p>;
 if(success)return <section className="brief-form brief-success" role="status"><span className="eyebrow">BRIEF RECEIVED</span><h2>Your next move is underway.</h2><p>Your request has been saved. You can follow its status and review the quotation in your workspace.</p>{notice && <p>{notice}</p>}<small>Reference: {success}</small><a className="btn dark" href="/portal?view=requests">View my request ↗</a><button className="btn subtle" type="button" onClick={controller.replace}>Start a new enquiry with these details</button></section>;
 return <form className="brief-form" onSubmit={submit}>
 {account && !saving && <Recovery key={account} account={account} current={draft.requestKey} lookupOwner={controller.lookupOwner} confirmed={controller.confirmed} />}
 {state.storageConflict && <p role="status">The saved draft changed or was removed. These edits are only on this page. Copy them before leaving or reloading to check the saved draft.</p>}
 {notice && <p role="status">{notice}</p>}
 {guest && !saving && <div role="status">Did you write a signed-out brief in this tab?
 <button type="button" className="btn subtle" disabled={!canImport(draft)}
  onClick={()=>{controller.chooseGuest(true); if (loaded) controller.reconcile(services);}}>Use my signed-out brief</button>
 <button type="button" className="btn subtle" onClick={()=>controller.chooseGuest(false)}>Discard signed-out brief</button></div>}
 {signIn && <a className="btn subtle" href={signInUrl}>Leave this page and sign in</a>}
 {(draft.attempted || draft.unsent) && !saving && <div role="status">
 {draft.unsent ? 'An earlier request was received. These details may differ and have been kept as an unsent draft.' :
  draft.outcome === 'conflict' ? 'These details could not be submitted under this reference. Keep your edits and check your workspace before starting again.' :
  expired ? 'The reminder expired. Your original request may still exist. Check your workspace before starting again.' :
  'Retrying uses the same reference. Changed details may conflict. Starting again could create another request.'}
 <a className="btn subtle" href="/portal?view=requests">View requests</a>
 <button type="button" className="btn subtle" onClick={controller.replace}>Start a new enquiry with these details</button></div>}
 <fieldset disabled={saving} style={{display:'contents'}}><div className="field"><label htmlFor="brief-service">What can we help with?</label><select id="brief-service" value={draft.service} onChange={e=>change('service',e.target.value)} required disabled={!loaded}><option value="">{loaded?'Choose a service':catalogueError?'Services unavailable':'Loading services…'}</option>{services.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select>
 {catalogueError && <div role="alert">
  <p className="form-error">{catalogueError}</p>
  <button type="button" className="btn subtle" onClick={() => {
   setCatalogueError('');
   setAttempt(value => value + 1);
  }}>Retry loading services</button>
 </div>}
 </div><div className="field"><label htmlFor="brief-engagement">Your starting point</label><select id="brief-engagement" value={draft.engagement} onChange={e=>change('engagement',e.target.value)}><option value="focused">Focused — one clear deliverable</option><option value="complete">Complete — a connected project</option><option value="ongoing">Ongoing — recurring support</option></select></div><div className="field"><label htmlFor="brief-title">Give your project a name</label><input id="brief-title" placeholder="e.g. Brand identity for our new business" value={draft.title} onChange={e=>change('title',e.target.value)} required maxLength={160}/></div><div className="field"><label htmlFor="brief-description">What would you like to achieve?</label><textarea id="brief-description" rows={6} placeholder="Your goal, audience, existing work and anything we should know." value={draft.description} onChange={e=>change('description',e.target.value)} required minLength={10} maxLength={4800}/><small>Please don’t include passwords or sensitive customer information.</small></div><div className="field"><label htmlFor="brief-budget">Budget range or target date <span>(optional)</span></label><input id="brief-budget" value={draft.budget} onChange={e=>change('budget',e.target.value)} maxLength={100} placeholder="Include your currency, or say ‘let’s discuss’"/></div></fieldset>{error&&<p className="form-error" role="alert">{error}</p>}{!expired && !draft.unsent && draft.outcome !== "conflict" && <button className="btn dark full" type="submit" disabled={!loaded||saving}>{saving?'Saving your request…':draft.attempted?'Retry submission':account?'Submit project brief ↗':'Sign in to submit ↗'}</button>}<p className="brief-privacy">{storage?'Edits are saved in this browser tab for up to 24 hours.':'Your edits may not be saved in this tab. Copy them before leaving.'} Submitting a brief does not charge you or start a subscription.</p></form>;
}
