import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { featuredServices } from '../lib/catalog.ts';
import { ratelimits } from '../lib/rate-policies.ts';

const local = process.argv[2] === '--local';
const id = process.env.DEMO_D1_ID;
assert(process.argv.length === (local ? 3 : 2), 'Use --local or supply DEMO_D1_ID in the environment');
if (!local) assert(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id ?? ''),
  'Provide the new isolated demo D1 UUID. Never use a shared database.');
const source = JSON.parse(readFileSync('dist/server/wrangler.json', 'utf8'));
assert.equal(source.main, 'index.js');
assert.deepEqual(source.ratelimits, ratelimits);
assert.equal(featuredServices.length, 12);
const out = local ? 'dist/showcase-local' : 'dist/showcase';
mkdirSync(out); // Fail on stale output. Always use a fresh build directory.
function copy(from, to) {
  mkdirSync(dirname(out + '/' + to), {recursive:true});
  copyFileSync(from, out + '/' + to);
}
for (const path of readdirSync('dist/server', {recursive:true})) {
  if (path.endsWith('.js')) copy('dist/server/' + path, 'worker/' + path);
}
for (const path of readdirSync('dist/client', {recursive:true})) {
  if (/^_next\/static\/.+\.(js|css|woff2|svg|webp|png)$/.test(path) ||
      ['favicon.svg','media/global-network-fit.mp4','media/global-network-fit-poster.webp'].includes(path)) {
    copy('dist/client/' + path, 'assets/' + path);
  }
}
copy('demo/worker.mjs', 'worker/showcase.js');
const paths = ['/', '/services', '/courses', '/about', '/contact', ...featuredServices.map(s => '/services/' + s.id)];
writeFileSync(out + '/worker/public-paths.js', 'export const paths = ' + JSON.stringify(paths) + ';');
const config = {
  name:'cureneed-academic-showcase', main:'worker/showcase.js', no_bundle:true,
  compatibility_date:source.compatibility_date, compatibility_flags:source.compatibility_flags,
  rules:[{type:'ESModule', globs:['**/*.js'], fallthrough:false}],
  assets:{directory:'./assets'}, workers_dev:true, preview_urls:false,
  d1_databases:[{binding:'DB', database_name:'cureneed-academic-catalogue', ...(!local && {database_id:id})}],
  ratelimits,
  vars:{ACADEMIC_DEMO:'read-only', PAYMENTS_ENABLED:'false', ENQUIRY_SPAM_PROTECTION_ENABLED:'true',
    RATE_LIMIT_ENABLED:'true', RATE_LIMIT_TRUST_CF:'true'}
};
writeFileSync(out + '/wrangler.json', JSON.stringify(config,null,2));
console.log(out + '/wrangler.json');
