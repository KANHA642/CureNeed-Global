import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdirSync,rmSync} from 'node:fs';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
const require=createRequire(import.meta.url);
const esbuild=require(require.resolve('esbuild',{paths:[path.dirname(require.resolve('vite/package.json'))]}));
const sql=new DatabaseSync(':memory:');sql.exec('PRAGMA foreign_keys=ON');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const statement=(query,args=[])=>({bind(...a){return statement(query,a)},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return sql.prepare(query).run(...args)}});
const blobs=new Map();
globalThis.__testEnv={DB:{prepare:statement,async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());sql.exec('COMMIT');return out}catch(e){sql.exec('ROLLBACK');throw e}}},BUCKET:{async put(k,v){blobs.set(k,v)},async get(k){return blobs.has(k)?{body:blobs.get(k)}:null},async delete(k){blobs.delete(k)}}};
globalThis.__identity=null;
const dir='.sites-runtime/workflow-tests';mkdirSync(dir,{recursive:true});
await esbuild.build({entryPoints:{requests:'app/api/requests/route.ts',platform:'app/api/platform/route.ts',upload:'app/api/files/route.ts',download:'app/api/files/[id]/route.ts',checkout:'app/api/checkout/route.ts',webhook:'app/api/payments/webhook/route.ts',draft:'lib/enquiry-draft.ts',returnPath:'lib/return-path.ts',session:'lib/auth-session.ts'},bundle:true,platform:'node',format:'esm',outdir:dir,plugins:[{name:'test-adapters',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'mock'}));b.onResolve({filter:/chatgpt-auth$/},()=>({path:'auth',namespace:'mock'}));b.onLoad({filter:/.*/,namespace:'mock'},a=>({contents:a.path==='env'?'export const env=globalThis.__testEnv;':'export async function getChatGPTUser(){return globalThis.__identity}',loader:'js'}));}}]});
const platform=await import('../'+dir+'/platform.js');const upload=await import('../'+dir+'/upload.js');const download=await import('../'+dir+'/download.js');
const identities={owner:{userId:'owner',email:'kanhaiya.25161119@kiet.edu',fullName:'Kanhaiya Pal'},alice:{userId:'alice',email:'alice@example.test',fullName:'Alice Test'},bob:{userId:'bob',email:'bob@example.test',fullName:'Bob Test'}};
const as=n=>{globalThis.__identity=identities[n]||null};
async function post(body,status=200,origin='https://test.local'){const r=await platform.POST(new Request('https://test.local/api/platform',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(body)}));const d=await r.json();assert.equal(r.status,status,JSON.stringify(d));return d;}
async function get(){const r=await platform.GET(new Request('https://test.local/api/platform'));return {status:r.status,data:await r.json()};}
as('nobody');assert.equal((await get()).status,401);
as('alice');assert.equal((await get()).data.user.role,'client');await post({action:'profile',name:'Alice',role:'admin'},400);await post({action:'starterCourse'},403);await post({action:'ticket',subject:'bad origin',body:'blocked cross site request'},403,'https://evil.test');
const r=await post({action:'request',service:'website',title:'Client portal',description:'A secure portal for our customers.',budget:'Discuss'});
as('bob');assert.equal((await get()).data.requests.length,0);await post({action:'quoteDecision',id:r.id,decision:'accepted'},404);
as('owner');assert.equal((await get()).data.user.role,'admin');await post({action:'quote',id:r.id,amount:100000,currency:'INR',quote:'Deliver a portal with agreed customer workflows.'});
as('alice');await post({action:'quoteDecision',id:r.id,decision:'accepted'});await post({action:'quoteDecision',id:r.id,decision:'accepted'});let d=(await get()).data;assert.equal(d.projects.length,1);assert.equal(d.invoices.length,1);const p=d.projects[0];const inv=d.invoices[0];await post({action:'recordPayment',id:inv.id,reference:'fake-transfer'},403);
const fd=new FormData();fd.append('projectId',p.id);fd.append('file',new File(['test document'],'brief.txt',{type:'text/plain'}));let up=await upload.POST(new Request('https://test.local/api/files',{method:'POST',headers:{origin:'https://test.local'},body:fd}));assert.equal(up.status,200);d=(await get()).data;const fileId=d.files[0].id;
as('bob');assert.equal((await download.GET(new Request('https://test.local/api/files/'+fileId),{params:Promise.resolve({id:fileId})})).status,404);
as('alice');assert.equal((await download.GET(new Request('https://test.local/api/files/'+fileId),{params:Promise.resolve({id:fileId})})).status,200);
as('owner');await post({action:'milestone',projectId:p.id,title:'Requirements agreed',due:'2026-10-20'});await post({action:'recordPayment',id:inv.id,reference:'BANK-VERIFIED-TEST'});await post({action:'starterCourse'});
as('alice');await post({action:'enroll',id:'digital-project-foundations'});const ls=(await post({action:'lessons',id:'digital-project-foundations'})).lessons;assert.equal(ls.length,3);await post({action:'progress',id:ls[0].id});assert.equal((await get()).data.enrollments[0].certificate,null);for(const l of ls)await post({action:'progress',id:l.id});assert.ok((await get()).data.enrollments[0].certificate);
as('owner');const paid=await post({action:'course',title:'Paid training',description:'A test paid learning programme.',category:'Technology',level:'Beginner',amount:2500,currency:'USD',published:false});await post({action:'lesson',courseId:paid.id,title:'First lesson',content:'A complete example lesson with practical learning content.',position:1});await post({action:'course',id:paid.id,title:'Paid training',description:'A test paid learning programme.',category:'Technology',level:'Beginner',amount:2500,currency:'USD',published:true});
as('alice');await post({action:'enroll',id:paid.id});await post({action:'lessons',id:paid.id},403);const paidInvoice=(await get()).data.invoices.find(i=>i.course_id===paid.id);
as('owner');await post({action:'recordPayment',id:paidInvoice.id,reference:'OFFLINE-VERIFIED-TEST'});
as('alice');assert.equal((await post({action:'lessons',id:paid.id})).lessons.length,1);await post({action:'ticket',subject:'Delivery question',body:'When can we review the first milestone?'});const ticket=(await get()).data.tickets[0];
as('bob');await post({action:'reply',id:ticket.id,body:'Not my ticket'},404);
as('owner');await post({action:'reply',id:ticket.id,body:'We will arrange the review after requirements are agreed.'});
as('alice');assert.equal((await get()).data.replies.length,2);assert.equal((await get()).data.invoices.find(i=>i.id===inv.id).status,'paid');
console.log('PASS: authentication, admin protection, origin checks, tenant isolation, quote acceptance idempotency, private files, milestones, manual payment, free/paid enrolment, lesson progress, certificate completion and support replies.');
const checkout=await import('../'+dir+'/checkout.js');const webhook=await import('../'+dir+'/webhook.js');
as('alice');const order=await post({action:'request',service:'software',title:'Online payment test',description:'Test checkout verification without real funds.'});as('owner');await post({action:'quote',id:order.id,amount:12345,currency:'USD',quote:'A clearly scoped example software project.'});as('alice');await post({action:'quoteDecision',id:order.id,decision:'accepted'});const online=(await get()).data.invoices.find(i=>i.project_id==='project-'+order.id);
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
as('owner');await post({action:'service',id:'market-research',title:'Market & business research',category:'Research & Insights',description:'Structured market research with clear recommendations.',active:false});
as('alice');await post({...brief,requestKey:'another-draft-key-123456'},400);
as('owner');await post({action:'service',id:'market-research',title:'Market & business research',category:'Research & Insights',description:'Structured market research with clear recommendations.',active:true});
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

sql.close();rmSync(dir,{recursive:true,force:true});
