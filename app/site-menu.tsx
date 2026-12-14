'use client';
import { useRef, useState } from 'react';
import { Menu, X, ArrowUpRight } from 'lucide-react';

const links = [
  ['/services', 'Services'], ['/#work', 'Our work'], ['/#approach', 'Approach'],
  ['/about', 'About us'], ['/courses', 'Academy'], ['/contact', 'Contact'],
];

export default function SiteMenu({ signedIn }: { signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  return <>
    <button className="menu-toggle" ref={toggle} aria-label={open ? 'Close navigation' : 'Open navigation'}
      aria-expanded={open} aria-controls="public-navigation" onClick={() => setOpen(!open)}>
      {open ? <X/> : <Menu/>}
    </button>
    <nav id="public-navigation" className={open ? 'is-open' : ''} aria-label="Main navigation"
      onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); toggle.current?.focus(); } }}>
      {links.map(([href, label]) => <a key={href} href={href} onClick={() => setOpen(false)}>{label}</a>)}
      <a className="nav-account" href={signedIn ? '/portal' : '/login'}>{signedIn ? 'Workspace' : 'Sign in'}</a>
      <a className="btn dark" href="/start">Start a project <ArrowUpRight size={16}/></a>
    </nav>
  </>;
}
