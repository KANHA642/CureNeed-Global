import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '@/app/chatgpt-auth';
export class AppError extends Error { constructor(message:string,public status=400,public retryAfter?:number){super(message)} }
export function db(){if(!env.DB)throw new AppError('Database is temporarily unavailable. Please try again.',503);return env.DB;}
export const one=async(sql:string,...args:any[])=>db().prepare(sql).bind(...args).first<any>();
export const all=async(sql:string,...args:any[])=>(await db().prepare(sql).bind(...args).all<any>()).results;
export const run=async(sql:string,...args:any[])=>db().prepare(sql).bind(...args).run();
export const stmt=(sql:string,...args:any[])=>db().prepare(sql).bind(...args);
// Last statement in a marker-gated batch. A loser selects no row. If the
// winner's postcondition fails, the existing audit PK makes this plain
// INSERT fail inside the transaction. Never use OR IGNORE or REPLACE here.
export function requireEffect(token:string, condition:string, ...args:unknown[]) {
  return stmt(`INSERT INTO audit SELECT * FROM audit WHERE id=? AND NOT (${condition})`,token,...args);
}
export const uid=()=>crypto.randomUUID();
export const now=()=>new Date().toISOString();
// Bootstrap is restricted to the verified Site owner's identity, never the first visitor.
const OWNER_EMAIL='kanhaiya.25161119@kiet.edu';
export async function user(){const identity=await getChatGPTUser();if(!identity)throw new AppError('Please sign in to continue.',401);await run('INSERT OR IGNORE INTO users (id,email,name,role,created) VALUES (?,?,?,?,?)',identity.userId,identity.email,identity.fullName||identity.email,identity.email.toLowerCase()===OWNER_EMAIL?'admin':'client',now());const u=await one('SELECT * FROM users WHERE id=?',identity.userId);if(!u)throw new AppError('Account could not be loaded.',503);return u;}
export function admin(u:any){if(u.role!=='admin')throw new AppError('Administrator access is required.',403);}
export async function owned(table:'projects'|'requests'|'tickets'|'invoices',id:string,u:any){const r=await one(`SELECT * FROM ${table} WHERE id=?`,id);if(!r||(r.user_id!==u.id&&u.role!=='admin'))throw new AppError('Record not found.',404);return r;}
export function text(v:any,max=5000,min=1){if(typeof v!=='string'||v.trim().length<min||v.length>max)throw new AppError(`Enter valid text (${min}–${max} characters).`);return v.trim();}
export function choice(v:any,values:string[]){if(!values.includes(v))throw new AppError('Choose a valid option.');return v;}
export function amount(v:any){if(!Number.isSafeInteger(v)||v<0||v>100000000)throw new AppError('Enter a valid amount.');return v;}
export function date(v:any){if(v===''||v==null)return '';const s=text(v,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(s)||Number.isNaN(Date.parse(s)))throw new AppError('Enter a valid date.');return s;}
export function auditStatement(u:any,action:string,target:string){return stmt('INSERT INTO audit (id,user_id,action,target,created) VALUES (?,?,?,?,?)',uid(),u.id,action,target,now());}
export function mutationOrigin(req:Request){const origin=req.headers.get('origin');if(!origin||origin!==new URL(req.url).origin)throw new AppError('Invalid request origin.',403);}
export function fail(e:unknown){
 if(e instanceof AppError && e.retryAfter) return Response.json({error:e.message},{
   status:e.status,headers:{'Cache-Control':'no-store','Retry-After':String(e.retryAfter)}
 });
 // Adapter exceptions may contain bound parameters. Log only a bounded category.
 console.error('Platform request failed', e instanceof AppError ? e.status : 'internal');
 return Response.json({error:e instanceof AppError?e.message:'Something went wrong. Your changes may not have been saved. Please refresh and try again.'},{status:e instanceof AppError?e.status:503,headers:{'Cache-Control':'no-store'}});}
export function json(data:any){return Response.json(data,{headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}
