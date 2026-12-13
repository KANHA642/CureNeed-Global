import { Toaster } from '@/components/ui/sonner';
import {requireChatGPTUser} from '../chatgpt-auth';import Portal from './portal-client';
export const dynamic='force-dynamic';
async function Protected({returnTo}:{returnTo:string}){await requireChatGPTUser(returnTo);return <><Portal/><Toaster richColors position="top-right"/></>}
export default async function Page({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){const params=await searchParams;const q=new URLSearchParams();for(const k of ['view','course','service']){if(typeof params[k]==='string')q.set(k,params[k] as string)}return <Protected returnTo={'/portal'+(q.size?'?'+q.toString():'')}/>}
