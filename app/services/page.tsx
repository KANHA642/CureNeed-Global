import type { Metadata } from 'next';
import SiteNav,{Footer} from '../site-nav';
import ServiceBrowser from './service-browser';
export const dynamic='force-dynamic';
export const metadata: Metadata={title:'Services | CureNeed Global',description:'Explore market research, branding, UI/UX, CRM automation, websites and support. View deliverables without signing in.'};
export default function Services(){return <div className="public-site"><SiteNav/><main id="main-content" className="section-shell services-page"><header className="public-page-heading"><span className="eyebrow">OUR SERVICES</span><h1>Find the right service<br/><span className="soft-text">for your next step.</span></h1><p>Choose a discipline or search by keyword. Compare deliverables and engagement options before you prepare a brief.</p></header><ServiceBrowser/><aside className="service-help"><h2>Not sure where to begin?</h2><p>Tell us about the challenge. We’ll help you define the right starting point.</p><a className="btn dark" href="/start">Discuss your project ↗</a></aside></main><Footer/></div>}
