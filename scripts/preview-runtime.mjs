import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { createSessionToken } from '../lib/auth-session.ts';

const require = createRequire(import.meta.url);
const { unstable_getMiniflareWorkerOptions } = require('wrangler');
const { Miniflare } = require(require.resolve('miniflare', { paths: [require.resolve('wrangler')] }));
const key = () => randomBytes(32).toString('hex');

// Build a clean snapshot without checkout .env files, Wrangler state or hosting settings.
export function build(dir) {
  const inputs = ['app','build','components','db','hooks','lib','public','scripts','vendor',
    'demo','package.json','tsconfig.json','vite.config.ts','next.config.ts','postcss.config.mjs'];
  const files = execFileSync('git', ['ls-files','-z','--', ...inputs], {encoding:'utf8'});
  for (const file of files.split('\0').filter(Boolean)) {
    mkdirSync(join(dir, dirname(file)), {recursive:true});
    copyFileSync(file, join(dir, file));
  }
  symlinkSync(resolve('node_modules'), join(dir,'node_modules'), 'dir');
  mkdirSync(join(dir,'.openai'));
  writeFileSync(join(dir,'.openai/hosting.json'), JSON.stringify({d1:'DB',r2:null}));
  const run = script => execFileSync(process.execPath, script, {
    cwd:dir, stdio:['ignore','ignore','inherit'], timeout:120000,
    env:{PATH:process.env.PATH, HOME:dir, NODE_ENV:'production', WRANGLER_SEND_METRICS:'false',
      CLOUDFLARE_CF_FETCH_ENABLED:'false', NEXT_TELEMETRY_DISABLED:'1'}
  });
  run(['scripts/run-framework.mjs','build']);
  run(['scripts/prepare-demo.mjs','--local']);
}

export function runtime(dir, restricted) {
  const config = join(dir, 'dist', restricted ? 'showcase-local' : 'server', 'wrangler.json');
  const {main, workerOptions} = unstable_getMiniflareWorkerOptions(config, undefined,
    {overrides:{enableContainers:false}});
  const root = dirname(main);
  const modules = [main, ...readdirSync(root,{recursive:true}).map(f => join(root,f))
    .filter(f => f.endsWith('.js') && f !== main)].map(path => ({type:'ESModule',path}));
  const secret = key();
  const mf = new Miniflare({
    host:'127.0.0.1', port:0, cf:false, modulesRoot:root, modules,
    compatibilityDate:workerOptions.compatibilityDate, compatibilityFlags:workerOptions.compatibilityFlags,
    assets:workerOptions.assets, ratelimits:workerOptions.ratelimits,
    d1Databases:['DB'], r2Buckets:restricted ? [] : ['BUCKET'],
    outboundService:() => new Response('Offline',{status:503}),
    bindings:{...workerOptions.bindings, RATE_LIMIT_HMAC_SECRET:key(), ...(!restricted && {
      AUTH_SESSION_SECRET:secret, PAYMENTS_ENABLED:'false', RATE_LIMIT_ENABLED:'true',
      RATE_LIMIT_TRUST_CF:'true', ENQUIRY_SPAM_PROTECTION_ENABLED:'true'
    })}
  });
  return {mf, secret, sign:id => createSessionToken(id,secret)};
}

export async function seed({mf}, roles) {
  const db = await mf.getD1Database('DB');
  const files = readdirSync('drizzle').filter(f => f.endsWith('.sql')).sort().map(f => 'drizzle/'+f);
  for (const file of [...files,'demo/catalogue.sql']) {
    for (const sql of readFileSync(file,'utf8').replaceAll('--> statement-breakpoint','').split(';')) {
      if (sql.trim()) await db.prepare(sql).run();
    }
  }
  if (!roles.length) return;
  const now = new Date().toISOString();
  for (const role of roles) {
    await db.prepare('INSERT INTO users (id,email,name,role,created) VALUES (?,?,?,?,?)')
      .bind(role,role+'@example.invalid','Demo '+role,role==='customer'?'client':role,now).run();
  }
  await db.prepare("INSERT INTO enrollments (id,user_id,course_id,created) VALUES ('sample','student','demo-research',?)").bind(now).run();
  await db.prepare(`INSERT INTO requests (id,user_id,service,title,description,created)
    VALUES ('sample','customer','website','Sample website','Create a portfolio for a design studio.',?)`).bind(now).run();
}
