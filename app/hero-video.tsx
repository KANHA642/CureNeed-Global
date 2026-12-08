 'use client';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
export default function HeroVideo() {
 const ref = useRef<HTMLVideoElement>(null);
 const [playing, setPlaying] = useState(false);
 const [failed, setFailed] = useState(false);
 useEffect(() => {
   const reduced = matchMedia('(prefers-reduced-motion: reduce)');
   const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
   if (!reduced.matches && !connection?.saveData && !['slow-2g','2g'].includes(connection?.effectiveType || '')) void ref.current?.play().catch(() => {});
   const pause = () => { if (reduced.matches) ref.current?.pause(); };
   reduced.addEventListener('change', pause);
   return () => reduced.removeEventListener('change', pause);
 }, []);
 return <><video ref={ref} className="hero-film" poster="/media/global-network-fit-poster.webp" src="/media/global-network-fit.mp4" loop muted playsInline preload="none" aria-hidden="true" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => { setPlaying(false); setFailed(true); }}/>{!failed && <button className="motion-control" aria-label={playing ? 'Pause background video' : 'Play background video'} onClick={() => { const video=ref.current;if(!video)return;if(playing)video.pause();else void video.play().catch(()=>setFailed(true)); }}>{playing ? <Pause size={13}/> : <Play size={13}/>}<span>{playing ? 'Pause motion' : 'Play motion'}</span></button>}</>;
}
