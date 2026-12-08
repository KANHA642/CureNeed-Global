 'use client';
import { useState } from 'react';
import { Menu, X, ArrowUpRight } from 'lucide-react';
export default function SiteMenu({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  return <><button className="menu-toggle" aria-label={open ? 'Close navigation' : 'Open navigation'} aria-expanded={open} aria-controls="public-navigation" onClick={() => setOpen(!open)}>{open ? <X/> : <Menu/>}</button>
    <nav id="public-navigation" className={open ? 'is-open' : ''} aria-label="Main navigation" onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}>
      <a href="/services" onClick={() => setOpen(false)}>Services</a><a href="/#work" onClick={() => setOpen(false)}>Our work</a><a href="/#approach" onClick={() => setOpen(false)}>Our approach</a><a href="/courses">Academy</a><a className="nav-account" href={signedIn ? '/portal' : '/login'}>{signedIn ? 'Workspace' : 'Sign in'}</a><a className="btn dark" href="/start">Let’s talk <ArrowUpRight size={16}/></a>
    </nav></>;
}
