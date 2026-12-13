import type { Metadata } from 'next';
import SiteNav,{Footer} from '../site-nav';
import { getChatGPTUser } from '../chatgpt-auth';
import BriefForm from './brief-form';
export const dynamic='force-dynamic';
export const metadata: Metadata={title:'Start a project | CureNeed Global',description:'Tell us your goal and prepare a project brief. Explore and draft freely; sign in to submit your request.'};
export default async function Start(){const user=await getChatGPTUser();return <div className="public-site"><SiteNav/><main id="main-content" className="section-shell brief-page"><header><span className="eyebrow">LET’S START WITH YOUR GOAL</span><h1>Big idea?<br/><span className="soft-text">We’re listening.</span></h1><p>Share a little context. We’ll help shape the scope, deliverables and next steps.</p><div className="brief-explainer"><span>01 / Prepare your brief</span><span>02 / Sign in to submit</span><span>03 / Review your quotation</span></div><a href="mailto:cureneedglobal@gmail.com">Prefer email? Contact our team ↗</a></header><BriefForm key={user?.userId ?? ''} account={user?.userId ?? ''}/></main><Footer/></div>}
