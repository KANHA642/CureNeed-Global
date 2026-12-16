import { createServer } from 'node:http';
import { once } from 'node:events';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { SESSION_COOKIE, verifySessionToken } from '../lib/auth-session.ts';

process.chdir(fileURLToPath(new URL('../',import.meta.url)));
process.umask(0o077);
const root = resolve('.sites-runtime/local-preview');
const state = root+'/active';
const roles = ['public','customer','admin','student'];
const host = '127.0.0.1';
const origin = i => 'http://'+host+':'+(8740+i);
const servers = [];
const workers = [];
let dir, ready = false;

async function health() {
  for (const [i,role] of roles.entries()) {
    const res = await fetch(origin(i)+'/__health',{signal:AbortSignal.timeout(5000),redirect:'error'});
    if (!res.ok || await res.text() !== 'cureneed:'+role) throw Error(role+' unavailable');
    if (i) {
      const entry = await fetch(origin(i)+'/preview',{method:'HEAD',signal:AbortSignal.timeout(5000),redirect:'error'});
      if (!entry.ok || entry.headers.get('referrer-policy')!=='same-origin') {
        throw Error(role+' preview has an incompatible form policy. Restart with npm run preview -- stop then npm run preview.');
      }
    }
    console.log('PASS', role, origin(i)+(i?'/preview':'/'));
  }
}

async function serve(req,res,i) {
  const role = roles[i];
  const base = origin(i);
  const send = (status,text) => { res.writeHead(status); res.end(text); };
  res.setHeader('Cache-Control','no-store');
  // Native workspace form POSTs need a non-null Origin for the strict CSRF check.
  res.setHeader('Referrer-Policy',i ? 'same-origin' : 'no-referrer');
  res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; form-action 'self'; base-uri 'none'; sandbox allow-same-origin allow-scripts allow-forms allow-downloads allow-modals");
  res.setHeader('X-DNS-Prefetch-Control','off');
  const url = new URL(req.url,base);
  if (req.headers.host !== base.slice(7) || url.origin !== base ||
      !['GET','HEAD','POST'].includes(req.method) ||
      (req.method==='POST' && req.headers.origin!==base)) return send(403,'Invalid local request');
  if (!ready) return send(503,'Preview is starting');
  const worker = workers[i?1:0];
  const headers = new Headers({'cf-connecting-ip':'127.0.0.1'});
  const path = url.pathname;
  const cookie = 'cn_preview_'+role;
  const redirect = target => { res.setHeader('Location',target); send(303,''); };
  if (i && path==='/preview') {
    if (req.method==='POST') {
      const token = await worker.sign(role);
      res.setHeader('Set-Cookie',cookie+'='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400');
      return redirect('/portal');
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return send(200,`<!doctype html><title>CureNeed local preview</title><main style="font:18px system-ui;margin:10%">
      <h1>CureNeed Global</h1><p>Local preview · Synthetic data only. Changes reset on restart.</p>
      <form method="post"><button style="font:inherit;padding:12px 22px">Open ${role} workspace</button></form></main>`);
  }
  if (i && path==='/api/auth/logout' && req.method==='POST') {
    res.setHeader('Set-Cookie',cookie+'=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');
    return redirect('/preview');
  }
  if (i && path==='/login') return redirect('/preview');
  if (i && /^\/api\/(auth|checkout|payments)(\/|$)/.test(path)) return send(403,'Offline preview');
  if (path==='/__health') {
    if (i) headers.set('cookie',SESSION_COOKIE+'='+await worker.sign(role));
    const result = await worker.mf.dispatchFetch(base+(i?'/api/platform?requests=summary':'/'),{headers});
    const valid = result.ok && (i ? (await result.json()).user.id===role : (await result.text()).includes('Academic demonstration'));
    return send(valid?200:503,'cureneed:'+role);
  }
  // Cookies span ports. Forward only this workspace's signed session.
  if (i) {
    const token = req.headers.cookie?.split(/; */).find(c=>c.startsWith(cookie+'='))?.slice(cookie.length+1);
    if (token && await verifySessionToken(token,worker.secret)===role) {
      headers.set('cookie',SESSION_COOKIE+'='+token);
    }
  }
  for (const name of ['accept','range','content-type','content-length','origin']) {
    if (req.headers[name]) headers.set(name,req.headers[name]);
  }
  const response = await worker.mf.dispatchFetch(url.href,{
    method:req.method,headers,redirect:'manual',
    ...(req.method==='POST' && {body:Readable.toWeb(req),duplex:'half'})
  });
  for (const name of ['content-type','content-range','accept-ranges','content-disposition','x-content-type-options','location']) {
    if (response.headers.has(name)) res.setHeader(name,response.headers.get(name));
  }
  res.writeHead(response.status);
  if (response.body) await pipeline(Readable.fromWeb(response.body),res);
  else res.end();
}

async function start() {
  mkdirSync(root,{recursive:true});
  for (const i of roles.keys()) {
    const server = createServer((req,res)=>serve(req,res,i).catch(error=>{
      if (res.destroyed) return;
      console.error(roles[i],error.message);
      if (!res.headersSent) res.writeHead(502);
      res.end('Local preview failed. Check the terminal.');
    }));
    servers.push(server);
    server.listen(8740+i,host);
    await once(server,'listening');
  }
  dir = mkdtempSync(root+'/run-');
  console.log('Building isolated local preview…');
  Object.assign(process.env,{WRANGLER_SEND_METRICS:'false',CLOUDFLARE_CF_FETCH_ENABLED:'false',WRANGLER_WRITE_LOGS:'false'});
  const {build,runtime,seed} = await import('./preview-runtime.mjs');
  build(dir);
  for (const restricted of [true,false]) {
    const worker = runtime(dir,restricted);
    workers.push(worker);
    await seed(worker,restricted?[]:roles.slice(1));
  }
  ready = true;
  await health();
  writeFileSync(state,dir);
  console.log('Ready. Keep this terminal open. Stop with Ctrl+C or npm run preview -- stop.');
  const controller = new AbortController();
  for (const signal of ['SIGINT','SIGTERM','SIGHUP']) process.once(signal,()=>controller.abort());
  while (!controller.signal.aborted && !existsSync(dir+'/stop')) await delay(250);
}

async function stop() {
  if (!existsSync(state)) return console.log('Preview is stopped.');
  const run = readFileSync(state,'utf8');
  if (!run.startsWith(root+'/run-') || !/^\w+$/.test(run.slice(root.length+5))) throw Error('Invalid preview state');
  writeFileSync(run+'/stop','');
  for (let n=0;n<100 && existsSync(run);n++) await delay(100);
  if (existsSync(run)) throw Error('No shutdown acknowledgement. Check the original terminal. After a reboot run npm run preview.');
  console.log('Preview stopped.');
}

try {
  switch (process.argv[2]??'start') {
    case 'start': await start(); break;
    case 'status': await health(); break;
    case 'stop': await stop(); break;
    default: throw Error('Usage: npm run preview -- [start|status|stop]');
  }
} catch (error) {
  console.error('FAIL',error.cause?.message??error.message);
  if (error.code==='EADDRINUSE') console.error('Port occupied. Check npm run preview -- status before stopping or restarting.');
  else if (process.argv[2]==='status') console.error('Check the preview terminal or start with npm run preview.');
  else console.error('Check Node 24+, installed dependencies and local access to ports 8740–8743.');
  process.exitCode=1;
} finally {
  ready=false;
  for (const server of servers) { server.close(); server.closeAllConnections(); }
  await Promise.all(workers.map(({mf})=>mf.dispose()));
  if (dir) {
    if (existsSync(state) && readFileSync(state,'utf8')===dir) rmSync(state);
    rmSync(dir,{recursive:true,force:true});
  }
}
