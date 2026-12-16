// Run against a newly started preview. Only synthetic records are changed.
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { featuredServices } from '../lib/catalog.ts';

// Browser cookies are shared across ports. Never print their values on failure.
const jar = new Map();
const cookies = () => [...jar.values()].join('; ');

function navigate(origin, path, method='GET', extra={}) {
  return new Promise((resolve,reject) => {
    const headers = {
      accept:'text/html,application/xhtml+xml', cookie:cookies(),
      'sec-fetch-mode':'navigate', 'sec-fetch-dest':'document',
      'sec-fetch-site':method==='POST' ? 'same-origin' : 'none',
      ...(method==='POST' && {'content-type':'application/x-www-form-urlencoded','content-length':'0'}),
      ...extra
    };
    const req = request(origin+path,{method,headers},res=>{
      res.resume();
      res.once('end',()=>resolve(res));
    });
    req.setTimeout(5000,()=>req.destroy(Error('Navigation timed out')));
    req.on('error',reject);
    req.end();
  });
}

async function submit(origin,path,action,target) {
  const page = await navigate(origin,path);
  assert.equal(page.statusCode,200);
  // A no-referrer document suppresses Origin on a Chrome navigation POST.
  assert.equal(page.headers['referrer-policy'],'same-origin');
  const referer = origin+path;
  for (const headers of [{origin:'null'},{referer},{origin:'null',referer},{origin:'http://localhost:8741',referer},
    {origin,referer,host:'example.invalid'}]) {
    const denied = await navigate(origin,action,'POST',headers);
    assert.equal(denied.statusCode,403);
    assert.ok(!denied.headers['set-cookie']);
  }
  const res = await navigate(origin,action,'POST',{origin,referer});
  assert.equal(res.statusCode,303);
  assert.equal(res.headers.location,target);
  const cookie = res.headers['set-cookie']?.[0];
  assert.ok(cookie?.includes('HttpOnly; SameSite=Strict; Path=/'));
  jar.set(origin,cookie.split(';')[0]);
  const next = await navigate(origin,target,'GET',{referer,'sec-fetch-site':'same-origin'});
  assert.equal(next.statusCode,200);
}

function client(port) {
  const origin = 'http://127.0.0.1:'+port;
  const send = async (path, status=200, payload) => {
    const res = await fetch(origin+path,{
      redirect:'manual',signal:AbortSignal.timeout(5000),
      method:payload?'POST':'GET',headers:{cookie:cookies(),...(payload && {origin,'content-type':'application/json'})},
      body:JSON.stringify(payload)
    });
    const text = await res.text();
    assert.equal(res.status,status,origin+path+' '+text.slice(0,120));
    return res.headers.get('content-type')?.includes('application/json') ? JSON.parse(text) : text;
  };
  send.login = () => submit(origin,'/preview','/preview','/portal');
  send.logout = () => submit(origin,'/logout','/api/auth/logout','/preview');
  return send;
}
const [site,customer,admin,student] = [8740,8741,8742,8743].map(client);
for (const path of ['/','/services','/about','/contact','/courses',...featuredServices.map(s=>'/services/'+s.id)]) {
  assert.match(await site(path),/Academic demonstration/);
}
assert.equal((await site('/api/platform?view=catalog')).courses.length,2);
await site('/portal',403);
await site('/api/platform',403,{action:'ticket'});
for (const asset of ['favicon.svg','media/global-network-fit-poster.webp','media/global-network-fit.mp4']) {
  const res = await fetch('http://127.0.0.1:8740/'+asset,{method:'HEAD'});
  assert.equal(res.status,200);
  assert.match(res.headers.get('content-type'),/^(image|video)\//);
}
console.log('PASS public routes, restricted access, catalogue and media');
const api='/api/platform';
for (const [request,role] of [[customer,'client'],[admin,'admin'],[student,'student']]) {
  await request(api,401);
  await request.login();
  const dashboard=await request(api);
  assert.equal(dashboard.user.role,role);
  assert.equal(dashboard.paymentsEnabled,false);
  assert.equal(dashboard.users.length,role==='admin'?3:0);
}
const subject='Preview '+crypto.randomUUID();
await customer(api,200,{action:'ticket',subject,body:'Please review the sample brief.'});
const ticket=(await admin(api)).tickets.find(t=>t.subject===subject);
assert.ok(ticket);
await admin(api,200,{action:'ticketStatus',id:ticket.id,status:'closed'});
assert.equal((await customer(api)).tickets.find(t=>t.id===ticket.id).status,'closed');
assert.equal((await student(api)).tickets.length,0);
const lessons={action:'lessons',id:'demo-research'};
await customer(api,403,lessons);
assert.equal((await student(api,200,lessons)).lessons.length,2);
await student(api,200,{action:'progress',id:'demo-interviews'});
assert.ok((await student(api)).progress.length);
console.log('PASS signed sessions, customer support, admin closure, student lessons, progress and isolation');
for (const workspace of [customer,admin,student]) {
  await workspace.logout();
  await workspace(api,401);
}
console.log('PASS workspace navigation, strict POST checks, redirects and sign-out');
