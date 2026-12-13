import { expectedBindings } from './approved-policies.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ratelimits } from '../lib/rate-policies.ts';

const require = createRequire(import.meta.url);
const { Miniflare } = require(require.resolve('miniflare', { paths: [require.resolve('wrangler')] }));
assert.deepEqual(ratelimits, expectedBindings);
assert.equal(new Set(ratelimits.map(p => p.namespace_id)).size, 20);
const worker = new Miniflare({
  host: '127.0.0.1', cf: false, modules: true,
  ratelimits: Object.fromEntries(ratelimits.map(({name, simple}) => [name, {simple}])),
  script: `export default {
    async fetch(request, env) {
      if (request.method === 'GET') return Response.json(await env.RL_TICKET.limit({key:'alice'}));
      const results = {};
      for (const [name, count] of await request.json()) {
        const limit = key => env[name].limit({ key }).then(r => r.success);
        const batch = await Promise.all(Array.from({length: count + 2}, () => limit('alice')));
        results[name] = [batch.filter(Boolean).length, await limit('bob')];
      }
      return Response.json(results);
    }
  }`,
});
try {
  const cases = expectedBindings.map(({name, simple}) => [name, simple.limit]);
  if (Date.now() % 60000 > 58000) await new Promise(resolve => setTimeout(resolve, 2100));
  const response = await worker.dispatchFetch('http://localhost/', {method:'POST', body:JSON.stringify(cases)});
  const results = await response.json();
  for (const [name, count] of cases) assert.deepEqual(results[name], [count, true], name);
  const probe = async () => (await (await worker.dispatchFetch('http://localhost/')).json()).success;
  assert.equal(await probe(), false);
  await new Promise(resolve => setTimeout(resolve, 60500 - Date.now() % 60000));
  assert.equal(await probe(), true);
  console.log('PASS: native window recovery.');
  console.log('PASS: 20 native local bindings, parallel boundaries and separate keys.');
} finally {
  await worker.dispose();
}
