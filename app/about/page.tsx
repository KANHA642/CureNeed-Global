import SiteNav, { Footer } from '../site-nav';
import { ArrowUpRight, Compass, Layers, MessagesSquare } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'About us | CureNeed Global',
  description: 'Meet CureNeed Global, an India-based research, design and digital services practice working online with businesses worldwide.',
};

const principles = [
  { Icon: Compass, title: 'Start with a decision', copy: 'Before recommending a tool or a design, we ask who will use it and what needs to change for them.' },
  { Icon: Layers, title: 'Connect the work', copy: 'Customer interviews can shape a new website. The same findings can guide the questions your sales team asks after an enquiry.' },
  { Icon: MessagesSquare, title: 'Keep the handover clear', copy: 'Agree on the files, guidance and review points up front. Follow the work in your workspace and raise questions as it develops.' },
];

export default function About() {
  return <div className="public-site">
    <SiteNav/>
    <main id="main-content">
      <section className="studio-intro section-shell">
        <div><span className="eyebrow">ABOUT CURENEED GLOBAL</span>
          <h1>From a business question<br/>to a working <em>solution.</em></h1>
        </div>
        <div><p>Based in India, we work online with businesses that want to understand their customers, shape a brand or improve the way their teams work.</p>
          <p>Our work spans research, design, CRM and websites. Bring us one specific problem or a project that crosses all four.</p>
          <a className="btn lime" href="/contact">Talk to us <ArrowUpRight size={18}/></a>
        </div>
      </section>
      <section className="section-shell">
        <div className="section-heading"><h2>What guides our work</h2><a className="text-link" href="/#work">Explore illustrative projects ↗</a></div>
        <div className="studio-grid">{principles.map(({Icon,title,copy}) =>
          <article key={title}><Icon size={28} aria-hidden/><h3>{title}</h3><p>{copy}</p></article>
        )}</div>
      </section>
    </main><Footer/>
  </div>;
}
