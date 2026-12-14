import { AsyncLocalStorage } from 'node:async_hooks';
import { NextRequest } from 'next/server.js';
import { actions, expectedBindings } from './approved-policies.mjs';
import { networkDefines, ratelimits } from '../lib/rate-policies.ts';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdirSync,rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
const require=createRequire(import.meta.url);
const esbuild=require(require.resolve('esbuild',{paths:[path.dirname(require.resolve('vite/package.json'))]}));
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const statement=(query,args=[])=>({bind(...a){return statement(query,a)},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){const meta=sql.prepare(query).run(...args);return {...meta,meta}}});
const blobs=new Map();
globalThis.__testEnv={OWNER_EMAIL:'owner@example.test',DB:{prepare:statement,async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}},BUCKET:{async put(k,v){blobs.set(k,v)},async get(k){return blobs.has(k)?{body:blobs.get(k)}:null},async delete(k){blobs.delete(k)}}};
globalThis.__identity=null;
const scope = globalThis.__identityScope = new AsyncLocalStorage();
assert.deepEqual(ratelimits, expectedBindings);
const dir='.sites-runtime/workflow-tests-'+crypto.randomUUID();mkdirSync(dir,{recursive:true});
const options = {external:['next/server.js'],alias:{'next/server':'next/server.js'},entryPoints:{logout:'app/api/auth/logout/route.ts',feedback:'app/portal/workspace-feedback.ts',challenge:'app/api/auth/challenge/route.ts',google:'app/api/auth/google/route.ts',requests:'app/api/requests/route.ts',platform:'app/api/platform/route.ts',upload:'app/api/files/route.ts',download:'app/api/files/[id]/route.ts',checkout:'app/api/checkout/route.ts',webhook:'app/api/payments/webhook/route.ts',recovery:'lib/enquiry-recovery.ts',draft:'lib/enquiry-draft.ts',returnPath:'lib/return-path.ts',session:'lib/auth-session.ts'},bundle:true,platform:'node',format:'esm',outdir:dir,plugins:[{name:'test-adapters',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));b.onResolve({filter:/chatgpt-auth$/},()=>({path:'auth',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='env'?'export const env=globalThis.__testEnv;':'export async function getChatGPTUser(){return globalThis.__identityScope.getStore() ?? globalThis.__identity}',loader:'js'}));}}]};
await esbuild.build({...options, define: {...networkDefines({command:'build'}), 'import.meta.env.DEV':'true'}});
await esbuild.build({...options, entryPoints:{devChallenge:'app/api/auth/challenge/route.ts'},
  define: networkDefines({command:'serve',isPreview:false})});
assert.equal(networkDefines({command:'serve',isPreview:true}).__CURENEED_DEV_SERVER__, 'false');
const platform=await import('../'+dir+'/platform.js');const upload=await import('../'+dir+'/upload.js');const download=await import('../'+dir+'/download.js');
const identities={owner:{userId:'owner',email:'owner@example.test',fullName:'Synthetic Owner'},alice:{userId:'alice',email:'alice@example.test',fullName:'Alice Test'},bob:{userId:'bob',email:'bob@example.test',fullName:'Bob Test'}};
const as=n=>{globalThis.__identity=identities[n]||null};
async function post(body,status=200,origin='https://test.local'){const r=await platform.POST(new Request('https://test.local/api/platform',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}
async function get(){const r=await platform.GET(new Request('https://test.local/api/platform'));return {status:r.status,data:await r.json()};}
as('nobody');assert.equal((await get()).status,401);
as('alice');assert.equal((await get()).data.user.role,'client');await post({action:'profile',expectedAccountId:'alice',expectedRevision:0,name:'Alice',role:'admin'},400);await post({action:'starterCourse'},403);await post({action:'ticket',subject:'bad origin',body:'blocked cross site request'},403,'https://evil.test');
const r=await post({action:'request',service:'website',title:'Client portal',description:'A secure portal for our customers.',budget:'Discuss'});
as('bob');assert.equal((await get()).data.requests.length,0);await post({action:'quoteDecision',expectedAccountId:'alice',expectedRevision:1,id:r.id,decision:'accepted'},404);
as('owner');assert.equal((await get()).data.user.role,'admin');await post({action:'quote',expectedAccountId:'owner',expectedRevision:0,id:r.id,amount:100000,currency:'INR',quote:'Deliver a portal with agreed customer workflows.'});
as('alice');await post({action:'quoteDecision',expectedAccountId:'alice',expectedRevision:1,id:r.id,decision:'accepted'});await post({action:'quoteDecision',expectedAccountId:'alice',expectedRevision:1,id:r.id,decision:'accepted'});let d=(await get()).data;assert.equal(d.projects.length,1);assert.equal(d.invoices.length,1);const p=d.projects[0];const inv=d.invoices[0];await post({action:'recordPayment',id:inv.id,reference:'fake-transfer'},403);
const fd=new FormData();fd.append('projectId',p.id);fd.append('file',new File(['test document'],'brief.txt',{type:'text/plain'}));let up=await upload.POST(new Request('https://test.local/api/files',{method:'POST',headers:{origin:'https://test.local'},body:fd}));assert.equal(up.status,200);d=(await get()).data;const fileId=d.files[0].id;
as('bob');assert.equal((await download.GET(new Request('https://test.local/api/files/'+fileId),{params:Promise.resolve({id:fileId})})).status,404);
as('alice');assert.equal((await download.GET(new Request('https://test.local/api/files/'+fileId),{params:Promise.resolve({id:fileId})})).status,200);
const {testFoundation}=await import('./catalogue.mjs');
await testFoundation({sql,bindings:globalThis.__testEnv,as,post,scope,identities,
  send:body=>platform.POST(new Request('https://test.local/api/platform',{method:'POST',headers:{origin:'https://test.local','Content-Type':'application/json'},body:JSON.stringify(body)}))});
as('owner');await post({action:'milestone',expectedAccountId:'owner',operationKey:crypto.randomUUID(),projectId:p.id,title:'Requirements agreed',due:'2026-10-20'});await post({action:'recordPayment',id:inv.id,reference:'BANK-VERIFIED-TEST'});await post({action:'starterCourse',expectedAccountId:'owner'});
as('alice');await post({action:'enroll',expectedAccountId:'alice',expectedRevision:2,amount:0,currency:'INR',id:'digital-project-foundations'});const ls=(await post({action:'lessons',id:'digital-project-foundations'})).lessons;assert.equal(ls.length,3);await post({action:'progress',id:ls[0].id});assert.equal((await get()).data.enrollments[0].certificate,null);for(const l of ls)await post({action:'progress',id:l.id});assert.ok((await get()).data.enrollments[0].certificate);
as('owner');const paid=await post({action:'course',expectedAccountId:'owner',operationKey:crypto.randomUUID(),title:'Paid training',description:'A test paid learning programme.',category:'Technology',level:'Beginner',amount:2500,currency:'USD',published:false});await post({action:'lesson',expectedAccountId:'owner',operationKey:crypto.randomUUID(),courseId:paid.id,title:'First lesson',content:'A complete example lesson with practical learning content.',position:1});await post({action:'course',expectedAccountId:'owner',expectedRevision:0,id:paid.id,title:'Paid training',description:'A test paid learning programme.',category:'Technology',level:'Beginner',amount:2500,currency:'USD',published:true});
as('alice');await post({action:'enroll',expectedAccountId:'alice',expectedRevision:1,amount:2500,currency:'USD',id:paid.id});await post({action:'lessons',id:paid.id},403);const paidInvoice=(await get()).data.invoices.find(i=>i.course_id===paid.id);
as('owner');await post({action:'recordPayment',id:paidInvoice.id,reference:'OFFLINE-VERIFIED-TEST'});
as('alice');assert.equal((await post({action:'lessons',id:paid.id})).lessons.length,1);await post({action:'ticket',subject:'Delivery question',body:'When can we review the first milestone?'});const ticket=(await get()).data.tickets[0];
as('bob');await post({action:'reply',id:ticket.id,body:'Not my ticket'},404);
as('owner');await post({action:'reply',expectedAccountId:'owner',operationKey:crypto.randomUUID(),id:ticket.id,body:'We will arrange the review after requirements are agreed.'});
as('alice');assert.equal((await get()).data.replies.length,2);assert.equal((await get()).data.invoices.find(i=>i.id===inv.id).status,'paid');
console.log('PASS: authentication, admin protection, origin checks, tenant isolation, quote acceptance idempotency, private files, milestones, manual payment, free/paid enrolment, lesson progress, certificate completion and support replies.');
const checkout=await import('../'+dir+'/checkout.js');const webhook=await import('../'+dir+'/webhook.js');
as('alice');const order=await post({action:'request',service:'software',title:'Online payment test',description:'Test checkout verification without real funds.'});as('owner');await post({action:'quote',expectedAccountId:'owner',expectedRevision:0,id:order.id,amount:12345,currency:'USD',quote:'A clearly scoped example software project.'});as('alice');await post({action:'quoteDecision',expectedAccountId:'alice',expectedRevision:1,id:order.id,decision:'accepted'});const online=(await get()).data.invoices.find(i=>i.project_id==='project-'+order.id);
globalThis.__testEnv.APP_ORIGIN='https://test.local';globalThis.__testEnv.STRIPE_SECRET_KEY='test-placeholder';globalThis.__testEnv.STRIPE_WEBHOOK_SECRET='whsec_test_placeholder';globalThis.__testEnv.PAYMENTS_ENABLED='true';
const realFetch=globalThis.fetch;globalThis.fetch=async()=>Response.json({id:'cs_test_mock',url:'https://checkout.stripe.com/c/pay/cs_test_mock',expires_at:Math.floor(Date.now()/1000)+1800});
const checkoutRequest=()=>new Request('https://test.local/api/checkout',{method:'POST',headers:{origin:'https://test.local','Content-Type':'application/json'},body:JSON.stringify({id:online.id})});assert.equal((await checkout.POST(checkoutRequest())).status,200);globalThis.fetch=realFetch;
const event={type:'checkout.session.completed',data:{object:{id:'cs_test_mock',mode:'payment',payment_status:'paid',amount_total:12345,currency:'usd',metadata:{invoice_id:online.id,user_id:'alice'}}}};
const payload=JSON.stringify(event);const timestamp=String(Math.floor(Date.now()/1000));const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(globalThis.__testEnv.STRIPE_WEBHOOK_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
const signature=Buffer.from(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(timestamp+'.'+payload))).toString('hex');
function hook(body,sig='t='+timestamp+',v1='+signature){return webhook.POST(new Request('https://test.local/api/payments/webhook',{method:'POST',headers:{'stripe-signature':sig},body}));}
assert.equal((await hook(payload,'t='+timestamp+',v1=bad')).status,400);assert.equal((await hook(payload.replace('12345','1'))).status,400);assert.equal((await hook(payload)).status,200);assert.equal((await hook(payload)).status,200);assert.equal((await get()).data.invoices.find(i=>i.id===online.id).status,'paid');
console.log('PASS: checkout adapter, forged/tampered webhook rejection, signed payment verification and replay idempotency (provider mocked; no real charges).');

// Public catalogue and enquiry retry behaviour with the same client intent.
as('nobody');
const publicResponse=await platform.GET(new Request('https://test.local/api/platform?view=catalog'));
assert.equal(publicResponse.status,200);
const publicData=await publicResponse.json();
assert.equal(publicData.services.filter(s=>!s.hidden).length,12);
await post({action:'request',service:'market-research',title:'Market entry',description:'Research a new market for our company.'},401);
as('alice');
const brief={action:'request',service:'market-research',title:'Market entry',description:'Research a new market for our company.',budget:'USD 2000',engagement:'focused',requestKey:'draft-test-key-1234567890'};
const first=await post(brief);const retry=await post(brief);
assert.equal(first.id,retry.id);
assert.equal(sql.prepare('SELECT count(*) n FROM requests WHERE id=?').get(first.id).n,1);
assert.equal(sql.prepare('SELECT count(*) n FROM audit WHERE target=?').get(first.id).n,1);
assert.match(sql.prepare('SELECT description FROM requests WHERE id=?').get(first.id).description,/Engagement: focused/);
await post({...brief,title:'Changed after successful submission'},409);
await post({...brief,engagement:'invalid'},400);
as('bob');assert.notEqual((await post(brief)).id,first.id);
as('owner');await post({action:'service',expectedAccountId:'owner',expectedRevision:0,id:'market-research',title:'Market & business research',category:'Research & Insights',description:'Structured market research with clear recommendations.',active:false});
as('alice');await post({...brief,requestKey:'another-draft-key-123456'},400);
as('owner');await post({action:'service',expectedAccountId:'owner',expectedRevision:1,id:'market-research',title:'Market & business research',category:'Research & Insights',description:'Structured market research with clear recommendations.',active:true});
const {decodeDraft}=await import('../'+dir+'/draft.js');
const {safeReturnPath}=await import('../'+dir+'/returnPath.js');
const draft={...brief,service:'market-research',updatedAt:Date.now()};
assert.equal(decodeDraft(JSON.stringify(draft)).service,'market-research');
assert.equal(decodeDraft('{invalid'),null);
assert.equal(decodeDraft(JSON.stringify({...draft,updatedAt:Date.now()-86400001})),null);
assert.equal(decodeDraft(JSON.stringify({...draft,description:'x'.repeat(5001)})),null);
assert.equal(safeReturnPath('/start?service=crm'),'/start?service=crm');
assert.equal(safeReturnPath('/portal?view=requests'),'/portal?view=requests');
for(const path of ['https://evil.test','//evil.test','/api/platform','/logout','/login','/start/other'])assert.equal(safeReturnPath(path),'/portal');
const sessions=await import('../'+dir+'/session.js');
const token=await sessions.createSessionToken('alice','a'.repeat(64));
assert.equal(await sessions.verifySessionToken(token,'a'.repeat(64)),'alice');
assert.equal(await sessions.verifySessionToken(token,'b'.repeat(64)),null);
assert.equal(await sessions.verifySessionToken(token+'tampered','a'.repeat(64)),null);
console.log('PASS: 12 public services, authenticated submissions, retry deduplication, user-scoped keys, disabled-service validation, draft expiry, safe login return paths and signed sessions.');


// Reject invalid and oversized bodies before touching application data.
as('alice');
const beforeCount=sql.prepare('SELECT count(*) n FROM requests').get().n;
for (const body of ['null', '[]', '42', '{broken']) {
 const response=await platform.POST(new Request('https://test.local/api/platform',{method:'POST',headers:{origin:'https://test.local'},body}));
 assert.equal(response.status,400);
}
let cancelled=false;
const oversized=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(8192).fill(32));},cancel(){cancelled=true;}});
const largeResponse=await platform.POST(new Request('https://test.local/api/platform',{method:'POST',headers:{origin:'https://test.local'},body:oversized,duplex:'half'}));
assert.equal(largeResponse.status,413);assert.equal(cancelled,true);
const hintedResponse=await platform.POST(new Request('https://test.local/api/platform',{method:'POST',headers:{origin:'https://test.local','content-length':'999999'},body:'{}'}));
assert.equal(hintedResponse.status,413);
assert.equal(sql.prepare('SELECT count(*) n FROM requests').get().n,beforeCount);
// UTF-8 international briefs still save correctly within the byte limit.
const unicode=await post({action:'request',service:'market-research',title:'International brief',description:'हमें बाजार की जानकारी चाहिए। '.repeat(100),requestKey:'unicode-body-test-123456'});
assert.ok(unicode.id);
console.log('PASS: invalid JSON, non-object payloads, streaming byte limit, early rejection, stream cancellation and international briefs.');


// Cursor pagination: many records with the same timestamp must not repeat or vanish.
const requestApi=await import('../'+dir+'/requests.js');
async function requestPage(params={},status=200){
 const response=await requestApi.GET(new Request('https://test.local/api/requests?'+new URLSearchParams(params)));
 const body=await response.json();assert.equal(response.status,status,JSON.stringify(body));return body;
}
as('nobody');await requestPage({},401);
for(let n=0;n<53;n++)sql.prepare('INSERT INTO requests (id,user_id,service,title,description,status,created) VALUES (?,?,?,?,?,?,?)').run('page-'+String(n).padStart(3,'0'),'alice','CRM setup','Pagination test '+n,'A test enquiry',n%2?'reviewing':'new','2026-10-26T10:00:00.000Z');
sql.prepare('INSERT INTO requests (id,user_id,service,title,description,created) VALUES (?,?,?,?,?,?)').run('other-client-page','bob','CRM setup','Pagination test private','Private enquiry','2026-10-26T10:00:00.000Z');
as('alice');let cursor='';const seen=[];
do{const page=await requestPage({q:'Pagination test',cursor});assert.ok(page.requests.length<=20);seen.push(...page.requests.map(r=>r.id));cursor=page.nextCursor||'';}while(cursor);
assert.equal(seen.length,53);assert.equal(new Set(seen).size,53);assert.ok(!seen.includes('other-client-page'));
const filtered=await requestPage({q:'Pagination test',status:'reviewing'});assert.equal(filtered.requests.length,20);assert.ok(filtered.requests.every(r=>r.status==='reviewing'));
assert.equal((await requestPage({q:'%'})).requests.length,0);
assert.equal((await requestPage({q:'not-existing-needle'})).requests.length,0);
await requestPage({cursor:'invalid!'},400);await requestPage({status:'bad'},400);await requestPage({q:'x'.repeat(121)},400);
const scoped=await requestPage({q:'Pagination test'});as('bob');assert.ok((await requestPage({cursor:scoped.nextCursor})).requests.every(r=>r.user_id==='bob'));
as('owner');assert.ok((await requestPage({q:'bob@example.test'})).requests.every(r=>r.user_id==='bob'));assert.ok((await requestPage({q:'bob@example.test'})).requests.length>0);
as('alice');const summaryResponse=await platform.GET(new Request('https://test.local/api/platform?requests=summary'));const summary=await summaryResponse.json();assert.equal(summaryResponse.status,200);assert.ok(summary.requests.length<=5);assert.equal(summary.requestSummary.awaiting,sql.prepare("SELECT count(*) n FROM requests WHERE user_id='alice' AND status IN ('new','reviewing')").get().n);
// Applying the index-only migration again is safe.
sql.exec(readFileSync('drizzle/0002_enquiry_pagination.sql','utf8'));
const plan=sql.prepare("EXPLAIN QUERY PLAN SELECT id FROM requests WHERE user_id=? AND status=? ORDER BY created DESC,id DESC LIMIT 21").all('alice','new');assert.ok(plan.some(row=>row.detail.includes('requests_user_status_created_id')));
console.log('PASS: 53-record cursor traversal, tied timestamps, role isolation, filters, literal search, invalid cursors, exact summary counts and indexed ordering.');

const challenge = await import('../'+dir+'/challenge.js');
const google = await import('../'+dir+'/google.js');
const bindings = globalThis.__testEnv;
bindings.GOOGLE_CLIENT_ID = 'local-test';
bindings.AUTH_SESSION_SECRET = 'a'.repeat(64);
const localPost = body => new Request('https://test.local/', {
  method: 'POST', headers: {origin:'https://test.local', 'content-length':'1'}, body,
});
for (const [route, size] of [[challenge,32768], [google,32768], [checkout,4096], [webhook,1048576]]) {
  assert.equal((await route.POST(localPost('é'.repeat(size/2)+'!'))).status, 413);
}
assert.equal((await challenge.POST(localPost(' '.repeat(32768)))).status, 200);

function assertRetry(response, status) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('retry-after'), status === 429 ? '60' : '30');
}
bindings.RATE_LIMIT_ENABLED = 'true';
const dashboard = () => platform.GET(new Request('https://test.local/api/platform'));
assertRetry(await dashboard(), 503);
bindings.RL_DASHBOARD = {limit:async () => { throw Error('offline'); }};
assertRetry(await dashboard(), 503);
bindings.RL_DASHBOARD = {limit:async () => ({})};
assertRetry(await dashboard(), 503);
const keys = [];
const deny = {limit:async ({key}) => {keys.push(key); return {success:false};}};
bindings.RL_CHALLENGE = deny;
const network = () => challenge.POST(new Request('https://test.local/', {
  method:'POST', headers:{origin:'https://test.local','x-forwarded-for':'192.0.2.2','cf-connecting-ip':'192.0.2.1'},
}));
bindings.RATE_LIMIT_HMAC_SECRET = 'b'.repeat(32);
assertRetry(await network(),503);
bindings.RATE_LIMIT_TRUST_CF = 'true';
assertRetry(await challenge.POST(localPost('')),503);
assert.equal(keys.length,0);
assertRetry(await network(),429);
assert.match(keys.pop(),/^network:[a-f0-9]{64}$/);
const allow = {limit:async ({key}) => {keys.push(key); return {success:true};}};
bindings.RL_ADMIN = allow;
bindings.RL_SENSITIVE = deny;
await post({action:'userRole'},403);
assert.equal(keys.length,0);
as('owner');
await post({action:'userRole'},429);
assert.deepEqual(keys.splice(0), ['user:owner','user:owner']);
as('alice');
bindings.RL_CRM = allow;
bindings.RL_SEARCH = deny;
await requestPage({q:'   '});
await requestPage({q:'Pagination test', cursor:scoped.nextCursor},429);
assert.deepEqual(keys.splice(0),Array(3).fill('user:alice'));
bindings.RL_SEARCH = allow;
assert.ok((await requestPage({q:'Pagination test', cursor:scoped.nextCursor})).requests.length);
bindings.RL_ENQUIRY = deny;
const count = () => sql.prepare('SELECT count(*) n FROM requests').get().n;
const originalCount = count();
for (const extra of [{}, {engagement:'focused',requestKey:'synthetic-intent-1234'}]) {
  assertRetry(await platform.POST(localPost(JSON.stringify({action:'request',service:'website',title:'Test',description:'Synthetic brief',...extra}))),429);
}
assert.equal(count(),originalCount);
const raw = Buffer.from('\uFEFF{ "type": "test.é" }\r\n');
const sig = Buffer.from(await crypto.subtle.sign('HMAC',key,Buffer.concat([Buffer.from(timestamp+'.'),raw]))).toString('hex');
const header = 't='+timestamp+',v1='+sig;
assert.equal((await hook(raw,header)).status,200);
assert.equal((await hook(raw.subarray(3),header)).status,400);
bindings.RATE_LIMIT_ENABLED = 'false';
assert.equal((await dashboard()).status,200);
console.log('PASS: bounded auth, checkout and webhook, trusted ingress gate, retry headers, admin ordering, CRM retry, shared enquiry denial, exact signed bytes and rollback.');

const logout = await import('../'+dir+'/logout.js');
const devChallenge = await import('../'+dir+'/devChallenge.js');
const feedback = await import('../'+dir+'/feedback.js');
const {restoreBrief, storeBrief, reconcileService} = await import('../'+dir+'/draft.js');
const defaults = new URLSearchParams('service=website&engagement=ongoing');
let stored;
assert.equal(storeBrief(draft, value => { stored = value; }),true);
const restored = restoreBrief(defaults, () => stored);
for (const field of ['service','engagement','title','description','budget','requestKey']) {
  assert.equal(restored.draft[field], draft[field]);
}
const blocked = () => { throw Error('storage blocked'); };
assert.equal(storeBrief(restored.draft, blocked),false);
assert.equal(restoreBrief(defaults,blocked).storage,false);
assert.equal(restoreBrief(defaults,blocked).draft.service,'website');
assert.equal(restored.draft.requestKey,draft.requestKey);
const edited = {...restored.draft, engagement:'complete', title:'Edited while offline'};
assert.equal(reconcileService(edited,[{id:edited.service}]),edited);
assert.deepEqual(reconcileService(edited,[]),{...edited,service:''});
assert.equal(feedback.downloadMessage({URL:'about:blank'}),'');
let warnings = [];
let writes = 0;
const savedResult = await feedback.saveAndRefresh(
  async () => { writes++; return 'saved'; },
  async () => { throw Error('Retry in 30 seconds.'); },
  message => warnings.push(message)
);
assert.equal(savedResult,'saved');
await assert.rejects(feedback.saveAndRefresh(
  async () => { throw Error('429'); }, () => assert.fail('unexpected refresh'), () => assert.fail('unexpected warning')
),/429/);
assert.equal(writes,1);
assert.match(warnings[0], /Saved,.*30 seconds/);
console.log('PASS: draft selection priority, key and storage failure, refresh warning after save (logic only).');

const challengeReq = headers => new Request('https://test.local/', {
  method:'POST', headers:{origin:'https://test.local',...headers}
});
bindings.RATE_LIMIT_ENABLED = 'true';
bindings.RATE_LIMIT_TRUST_CF = 'false';
keys.length = 0;
assertRetry(await devChallenge.POST(challengeReq({})),429);
assert.deepEqual(keys.splice(0),['dev:local']);
assertRetry(await challenge.POST(challengeReq({})),503);
bindings.RATE_LIMIT_TRUST_CF = 'true';
for (const ip of ['', 'invalid', '192.0.2.1, 192.0.2.2', '999.1.1.1']) {
  assertRetry(await challenge.POST(challengeReq({'cf-connecting-ip':ip, 'x-forwarded-for':'192.0.2.3'})),503);
}
assert.equal(keys.length,0);
bindings.RL_EXCHANGE = deny;
const exchange = new NextRequest('https://test.local/api/auth/google', {
  method:'POST', headers:{origin:'https://test.local','cf-connecting-ip':'192.0.2.1',cookie:'cureneed_google_challenge=synthetic'},body:'{}',
});
const refused = await google.POST(exchange);
assertRetry(refused,429);
assert.equal(refused.headers.has('set-cookie'),false);
assert.equal(exchange.cookies.get('cureneed_google_challenge').value,'synthetic');
const signedOut = await logout.POST(challengeReq({}));
assert.equal(signedOut.status,303);
assert.match(signedOut.headers.get('set-cookie'),/Max-Age=0/i);
assert.equal((await hook(raw,header)).status,200);
console.log('PASS: build vs dev server identity, invalid ingress, Google challenge retention, logout and webhook exemptions.');

const routeActions = [...readFileSync('app/api/platform/route.ts','utf8').matchAll(/case\s+['"]([^'"]+)['"]\s*:/g)].map(m => m[1]);
assert.deepEqual(routeActions.sort(),Object.keys(actions).sort());
const snapshot = () => sql.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all()
  .map(({name}) => [name, sql.prepare('SELECT * FROM "' + name + '"').all()]);
const beforeRejected = snapshot();
const initialBlobs = [...blobs];
const calls = [];
let stopAt;
for (const {name} of expectedBindings) {
  bindings[name] = {limit:async ({key}) => {
    calls.push([name,key]);
    return {success: name !== stopAt};
  }};
}
for (const [action,policies] of Object.entries(actions)) {
  for (const identity of ['alice','owner']) {
    as(identity);
    const required = identity === 'owner' && policies[0] === 'SUPPORT' ? ['ADMIN_SUPPORT'] : policies;
    const forbidden = identity !== 'owner' && policies[0] === 'ADMIN';
    stopAt = 'RL_' + required.at(-1);
    await post({action},forbidden ? 403 : 429);
    assert.deepEqual(calls.splice(0),forbidden ? [] : required.map(p => ['RL_'+p,'user:'+identity]),action);
  }
}
stopAt = 'RL_ADMIN';
as('owner');
await post({action:'recordPayment'},429);
assert.deepEqual(calls.splice(0),[['RL_ADMIN','user:owner']]);
as('alice');
stopAt = 'RL_CATALOG';
assertRetry(await platform.GET(new Request('https://test.local/api/platform?view=catalog',{headers:{'cf-connecting-ip':'192.0.2.1'}})),429);
assert.equal(calls.pop()[0],stopAt);
stopAt = 'RL_CHECKOUT';
assertRetry(await checkout.POST(checkoutRequest()),429);
stopAt = 'RL_UPLOAD';
assertRetry(await upload.POST(localPost('')),429);
stopAt = 'RL_DOWNLOAD';
const fileRequest = () => download.GET(new Request('https://test.local/api/files/'+fileId+'?target=workspace'), {params:Promise.resolve({id:fileId})});
for (const status of [429,503]) {
  if (status === 503) delete bindings.RL_DOWNLOAD;
  const result = await fileRequest();
  assertRetry(result,status);
  assert.match(result.headers.get('content-type'),/^text\/plain/);
  const message = feedback.downloadMessage({URL:'https://test.local/',contentType:'text/plain',body:{textContent:await result.text()}});
  assert.match(message,status === 429 ? /one minute/ : /30 seconds/);
}
assert.deepEqual(calls.splice(0),['RL_CHECKOUT','RL_UPLOAD','RL_DOWNLOAD'].map(name => [name,'user:alice']));
bindings.RL_DOWNLOAD = allow;
const attachment = await fileRequest();
assert.match(attachment.headers.get('content-disposition'),/attachment;.*brief.txt/);
assert.equal(await attachment.text(),'test document');
assert.deepEqual(snapshot(),beforeRejected);
assert.deepEqual([...blobs],initialBlobs);
console.log('PASS: exhaustive action/role contract, ordered additional limits, attachment and plain-text errors, unchanged SQLite tables and storage.');

const remaining = new Map([['user:alice',1],['user:bob',1]]);
bindings.RL_CRM = {limit:async ({key}) => {
  const left = remaining.get(key) ?? 0;
  remaining.set(key,left-1);
  return {success:left>0};
}};
const browse = () => requestApi.GET(new Request('https://test.local/api/requests'));
const summaryOnly = () => platform.GET(new Request('https://test.local/api/platform?requests=summary'));
assert.equal((await dashboard()).status,200);
assertRetry(await browse(),429);
assert.equal((await summaryOnly()).status,200);
as('bob');
assert.equal((await browse()).status,200);
assertRetry(await dashboard(),429);
for (const userId of ['alice','bob']) remaining.set('user:'+userId,2);
await Promise.all(['alice','bob'].map(identity => scope.run(identities[identity],async () => {
  const results = await Promise.all([browse(),dashboard(),browse(),dashboard()]);
  assert.deepEqual(results.map(r => r.status).sort(),[200,200,429,429]);
  for (const result of results.filter(r => r.ok)) {
    assert.ok((await result.json()).requests.every(row => row.user_id === identity));
  }
})));
console.log('PASS: bidirectional shared CRM quota, compact summary exemption and concurrent per-account route isolation.');

bindings.RATE_LIMIT_ENABLED = 'false';
as('alice');
for (const [handler,size,expected] of [
  [platform,98304,400], [checkout,4096,400], [challenge,32768,200], [webhook,1048576,400],
]) {
  const body = '{}'.padEnd(size);
  assert.equal((await handler.POST(localPost(body))).status,expected);
  assert.equal((await handler.POST(localPost(body+' '))).status,413);
}
for (const size of [32768,32769]) {
  const req = new NextRequest('https://test.local/',{method:'POST',headers:{origin:'https://test.local'},body:'{}'.padEnd(size)});
  assert.equal((await google.POST(req)).status,size === 32768 ? 401 : 413);
}
assert.equal((await browse()).status,200);
console.log('PASS: exact and one-byte-over limits on all five handlers with enforcement disabled.');

// Exercise the actual portal intent factory without mounting a browser.
await esbuild.build({
  entryPoints:['app/portal/portal-client.tsx'], bundle:true, packages:'external',
  platform:'node', format:'cjs', outfile:dir+'/portal.cjs', loader:{'.css':'empty'},
});
const {createWorkspace} = require(path.resolve(dir,'portal.cjs'));
const {testAdminActions} = await import('./admin-actions.mjs');
await testAdminActions({
  sql, bindings, as, post, createWorkspace, projectId:p.id, ticketId:ticket.id,
  send: body => platform.POST(localPost(JSON.stringify(body))),
});
const {testCRM} = await import('./crm.mjs');
await testCRM({sql, bindings, as, post, createWorkspace, scope, identities,
  send: body => platform.POST(localPost(JSON.stringify(body)))});
const {testEnquiries} = await import('./enquiry-spam.mjs');
await testEnquiries({
  bindings, sql, post, as, assertRetry, createWorkspace,
  send: body => platform.POST(localPost(JSON.stringify(body))),
  draftTools:{storeBrief,restoreBrief},
});

const {testRecovery} = await import('./enquiry-recovery.mjs');
await testRecovery({
  recovery: await import('../'+dir+'/recovery.js'), drafts: await import('../'+dir+'/draft.js'),
  bindings, sql, post, as, assertRetry, createWorkspace,
  lookup: body => requestApi.POST(localPost(JSON.stringify(body))),
  send: body => platform.POST(localPost(JSON.stringify(body))),
});
const {testCatalogue} = await import('./catalogue.mjs');
await testCatalogue({sql,bindings,as,post,createWorkspace,scope,identities,get,
  send: body => platform.POST(localPost(JSON.stringify(body)))});
sql.close();rmSync(dir,{recursive:true,force:true});
