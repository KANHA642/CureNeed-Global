import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { featuredServices } from '../lib/catalog.ts';
import { expectedBindings } from './approved-policies.mjs';

const require = createRequire(import.meta.url);
const { unstable_getMiniflareWorkerOptions } = require('wrangler');
const { Miniflare } = require(require.resolve('miniflare', { paths: [require.resolve('wrangler')] }));
const { workerOptions, main, externalWorkers } = unstable_getMiniflareWorkerOptions(
  resolve('dist/showcase-local/wrangler.json'), undefined, { overrides: { enableContainers:false } }
);
assert.equal(externalWorkers.length, 0);
assert.equal(workerOptions.r2Buckets?.BUCKET, undefined);
for (const {name,simple} of expectedBindings) assert.deepEqual(workerOptions.ratelimits[name].simple, simple);
const root = dirname(main);
const modules = [main, ...readdirSync(root, {recursive:true}).map(f => join(root,f))
  .filter(f => f.endsWith('.js') && f !== main)].map(path => ({type:'ESModule',path}));
const bindings = {...workerOptions.bindings, RATE_LIMIT_HMAC_SECRET: randomBytes(32).toString('hex')};
const opts = vars => ({
  ...workerOptions, host:'127.0.0.1', cf:false, modulesRoot:root, modules,
  outboundService: () => new Response(null,{status:503}), bindings:vars,
});
const mf = new Miniflare(opts(bindings));
try {
  const db = await mf.getD1Database('DB');
  const files = readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort().map(f => 'drizzle/'+f);
  for (const file of [...files,'demo/catalogue.sql']) {
    const statements = readFileSync(file,'utf8').replaceAll('--> statement-breakpoint','').split(';');
    for (const sql of statements) if (sql.trim()) await db.prepare(sql).run();
  }
  const get = (path, method='GET') => mf.dispatchFetch('https://demo.invalid'+path, {
    method, redirect:'manual', headers:{'cf-connecting-ip':'192.0.2.1',cookie:'cureneed_session=invalid','x-middleware-rewrite':'/portal'}
  });
  for (const path of ['/','/services','/about','/contact','/courses', ...featuredServices.map(s=>'/services/'+s.id)]) {
    const r = await get(path);
    assert.equal(r.status,200,path);
    assert.equal(r.headers.has('set-cookie'),false);
    assert.match(await r.text(),/Academic demonstration/,path);
  }
  const catalog = await get('/api/platform?view=catalog');
  assert.equal(catalog.status,200);
  const data = await catalog.json();
  assert.equal(data.courses.length,2);
  assert.equal(data.services.filter(s=>!s.hidden).length,12);
  assert.deepEqual(Object.keys(data).sort(),['courses','services']);
  for (const path of ['/portal','/start','/login','/logout','/demo','/api/auth/google','/api/auth/challenge',
    '/api/requests','/api/files','/api/files/file','/api/checkout','/api/payments/webhook','/api/platform',
    '/api/platform?view=catalog&view=admin','/portal.rsc','/unknown']) {
    for (const method of ['GET','POST']) assert.equal((await get(path,method)).status,403,path);
  }
  for (const path of ['/','/api/platform?view=catalog']) assert.equal((await get(path,'POST')).status,403);
  assert.equal((await db.prepare('SELECT count(*) AS n FROM users').first()).n,0);
  for (const vars of [workerOptions.bindings,{...bindings,ACADEMIC_DEMO:'off'}]) {
    await mf.setOptions(opts(vars));
    assert.equal((await get('/')).status,503);
  }
  console.log('PASS showcase routes, catalog, denied operations, missing secret and invalid mode');
} finally { await mf.dispose(); }
