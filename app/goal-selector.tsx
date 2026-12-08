 'use client';
import { useState } from 'react';
import { ArrowUpRight, ArrowRight, Check } from 'lucide-react';
import { featuredServices } from '@/lib/catalog';
const goals = [ ['market-research','Understand my market'], ['brand-identity','Build my brand'], ['website','Launch my website'], ['automation','Automate my business'] ];
export default function GoalSelector(){
 const [selected,setSelected]=useState(goals[0][0]);
 const service=featuredServices.find(s=>s.id===selected)!;
 return <section className="goal-section section-shell" aria-labelledby="goal-title"><div className="section-heading"><div><span className="eyebrow">01 / FIND YOUR DIRECTION</span><h2 id="goal-title">Big ambition.<br/><span className="soft-text">A clear place to start.</span></h2></div><p>Tell us where you want to go.<br/>We’ll help you see the next step.</p></div><div className="goal-layout"><div className="goal-options" aria-label="Choose your business goal">{goals.map(([id,label],i)=><button key={id} aria-pressed={selected===id} onClick={()=>setSelected(id)}><span>0{i+1}</span>{label}<ArrowUpRight size={20}/></button>)}</div><div className="goal-result" aria-live="polite" aria-atomic="true"><span className="eyebrow">YOUR STARTING POINT</span><h3>{service.title}</h3><p>{service.description}</p><ul>{service.deliverables.map(item=><li key={item}><Check size={15}/>{item}</li>)}</ul><a className="text-link" href={'/services/'+service.id}>Explore the service <ArrowRight size={18}/></a><span className="sample-caption">Scope is tailored to your business.</span></div></div></section>;
}
