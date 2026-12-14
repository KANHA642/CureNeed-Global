import SiteNav, { Footer } from '../site-nav';
import { ArrowUpRight, Mail, MessageCircle, LifeBuoy } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'Contact | CureNeed Global',
  description: 'Prepare a project brief, ask about a service or get support for an existing CureNeed Global project.',
};

export default function Contact() {
  return <div className="public-site">
    <SiteNav/>
    <main id="main-content" className="section-shell contact-page">
      <div className="public-page-heading">
        <span className="eyebrow">CONTACT / INDIA · ONLINE WORLDWIDE</span>
        <h1>What are you<br/><span className="soft-text">working on?</span></h1>
        <p>Tell us who you’re trying to reach, what you’d like to change and when you need it. A short brief is enough to get started.</p>
        <a href="/start" className="btn dark">Prepare a project brief <ArrowUpRight size={18}/></a>
        <small>Draft freely. Sign in to submit and track your quotation.</small>
      </div>
      <div className="studio-grid">
        <article><Mail aria-hidden/><h2>General enquiries</h2><p>Ask about a service, a collaboration or Academy training.</p>
          <a className="text-link" href="mailto:cureneedglobal@gmail.com">cureneedglobal@gmail.com ↗</a></article>
        <article><MessageCircle aria-hidden/><h2>WhatsApp</h2><p>For a quick question, open a conversation in WhatsApp.</p>
          <a className="text-link" href="https://wa.me/916306927550" target="_blank" rel="noopener noreferrer">+91 6306927550 ↗</a></article>
        <article><LifeBuoy aria-hidden/><h2>Project support</h2><p>Keep questions and replies together in a support ticket.</p>
          <a className="text-link" href="/portal?view=support">Open workspace support ↗</a></article>
      </div>
      <p className="privacy-note">Please leave passwords, payment details and private customer records out of your message.</p>
    </main><Footer/>
  </div>;
}
