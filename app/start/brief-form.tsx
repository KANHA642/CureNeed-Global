 'use client';
import { useEffect, useRef, useState } from 'react';
import { DRAFT_KEY, reconcileService, restoreBrief, storeBrief, type EnquiryDraft } from '@/lib/enquiry-draft';
import type { Service } from '@/lib/service-store';
const empty: EnquiryDraft={service:'',engagement:'focused',title:'',description:'',budget:'',requestKey:'',updatedAt:0};
export default function BriefForm({signedIn}:{signedIn:boolean}){
 const [draft,setDraft]=useState(empty),[services,setServices]=useState<Service[]>([]),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[saving,setSaving]=useState(false),[storage,setStorage]=useState(true),[success,setSuccess]=useState('');
 const inFlight=useRef(false);
 const [catalogueError, setCatalogueError] = useState('');
 const [attempt, setAttempt] = useState(0);
 useEffect(() => {
  // Read tab storage after hydration, independently of catalogue retries.
  let active = true;
  queueMicrotask(() => {
   if (!active) return;
   const restored = restoreBrief(new URLSearchParams(location.search));
   setDraft(restored.draft);
   setStorage(restored.storage);
  });
  return () => { active = false; };
 }, []);
 useEffect(() => {
  const controller = new AbortController();
  async function loadCatalogue() {
   try {
    const response = await fetch('/api/platform?view=catalog', {signal: controller.signal});
    const data = await response.json() as {services: Service[]; error?: string};
    if (!response.ok) throw new Error(data.error || 'Services could not load.');
    if (controller.signal.aborted) return;
    const available = data.services.filter(service => !service.hidden && service.active);
    setServices(available);
    setDraft(current => reconcileService(current, available));
    setLoaded(true);
   } catch (cause) {
    if (!controller.signal.aborted) setCatalogueError(cause instanceof Error
     ? cause.message : 'Services could not load. Please try again.');
   }
  }
  void loadCatalogue();
  return () => controller.abort();
 }, [attempt]);
 function persist(next: EnquiryDraft) {
  const saved = storeBrief(next);
  setStorage(saved);
  return saved;
 }
 function change(key:keyof EnquiryDraft,value:string){const next={...draft,[key]:value,updatedAt:Date.now()};setDraft(next);persist(next);}
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();if(inFlight.current)return;setError('');if(!services.some(s=>s.id===draft.service)){setError('Choose an available service.');return;}
  if(!signedIn){if(!persist({...draft,updatedAt:Date.now()})){setError('Allow browser storage for this site before signing in so your brief can be restored.');return;}location.assign('/login?return_to='+encodeURIComponent('/start'));return;}
  inFlight.current=true;setSaving(true);
  try{const response=await fetch('/api/platform',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'request',service:draft.service,title:draft.title,description:draft.description,budget:draft.budget,engagement:draft.engagement,requestKey:draft.requestKey})});const body=await response.json() as {id?:string;error?:string};
   if(response.status===401){if(!persist({...draft,updatedAt:Date.now()}))throw new Error('Your session expired. Enable browser storage before signing in again.');location.assign('/login?return_to='+encodeURIComponent('/start'));return;}
   if(!response.ok||!body.id)throw new Error(body.error||'We could not confirm your request. Please retry.');
   setSuccess(body.id);try{sessionStorage.removeItem(DRAFT_KEY);}catch{}
  }catch(e){setError(e instanceof Error?e.message:'We could not submit your request. Please retry.');}finally{inFlight.current=false;setSaving(false);}
 }
 if(success)return <section className="brief-form brief-success" role="status"><span className="eyebrow">BRIEF RECEIVED</span><h2>Your next move is underway.</h2><p>Your request has been saved. You can follow its status and review the quotation in your workspace.</p><small>Reference: {success}</small><a className="btn dark" href="/portal?view=requests">View my request ↗</a></section>;
 return <form className="brief-form" onSubmit={submit}><div className="field"><label htmlFor="brief-service">What can we help with?</label><select id="brief-service" value={draft.service} onChange={e=>change('service',e.target.value)} required disabled={!loaded}><option value="">{loaded?'Choose a service':catalogueError?'Services unavailable':'Loading services…'}</option>{services.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select>
 {catalogueError && <div role="alert">
  <p className="form-error">{catalogueError}</p>
  <button type="button" className="btn subtle" onClick={() => {
   setCatalogueError('');
   setAttempt(value => value + 1);
  }}>Retry loading services</button>
 </div>}
 </div><div className="field"><label htmlFor="brief-engagement">Your starting point</label><select id="brief-engagement" value={draft.engagement} onChange={e=>change('engagement',e.target.value)}><option value="focused">Focused — one clear deliverable</option><option value="complete">Complete — a connected project</option><option value="ongoing">Ongoing — recurring support</option></select></div><div className="field"><label htmlFor="brief-title">Give your project a name</label><input id="brief-title" placeholder="e.g. Brand identity for our new business" value={draft.title} onChange={e=>change('title',e.target.value)} required maxLength={160}/></div><div className="field"><label htmlFor="brief-description">What would you like to achieve?</label><textarea id="brief-description" rows={6} placeholder="Your goal, audience, existing work and anything we should know." value={draft.description} onChange={e=>change('description',e.target.value)} required minLength={10} maxLength={4800}/><small>Please don’t include passwords or sensitive customer information.</small></div><div className="field"><label htmlFor="brief-budget">Budget range or target date <span>(optional)</span></label><input id="brief-budget" value={draft.budget} onChange={e=>change('budget',e.target.value)} maxLength={100} placeholder="Include your currency, or say ‘let’s discuss’"/></div>{error&&<p className="form-error" role="alert">{error}</p>}<button className="btn dark full" type="submit" disabled={!loaded||saving}>{saving?'Saving your request…':signedIn?'Submit project brief ↗':'Sign in to submit ↗'}</button><p className="brief-privacy">{storage?'Edits are saved in this browser tab for up to 24 hours.':'Browser storage is unavailable. Stay on this page to keep your edits.'} Submitting a brief does not charge you or start a subscription.</p></form>;
}
