import { cpSync, existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = realpathSync(process.cwd());
const config = resolve(root, 'dist/server/wrangler.json');
const state = resolve(root, '.wrangler/state');
const database = resolve(state, 'v3/d1');
const sql = resolve(root, 'drizzle/0002_enquiry_pagination.sql');
if (JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')).name !== 'cureneed-global') {
  throw new Error('Run this command from your CureNeed-Global project folder.');
}
if (!existsSync(config) || !existsSync(sql)) throw new Error('Apply Step 3B and run npm run build first.');
if (!existsSync(database)) throw new Error('Existing local database not found. No changes made. Share this message before continuing.');
const backup = root + '-step3b-database-backup-' + new Date().toISOString().replace(/[:.]/g, '-');
console.log('The dev server must be stopped before this command.');
cpSync(database, backup, { recursive: true, errorOnExist: true, force: false });
console.log('Local database backup: ' + backup);
const result = spawnSync(process.execPath, [
  resolve(root, 'node_modules/wrangler/bin/wrangler.js'), 'd1', 'execute', 'DB',
  '--local', '--persist-to', state, '--config', config, '--file', sql,
], { cwd: root, stdio: 'inherit', env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });
if (result.error) throw result.error;
if (result.status !== 0) {
  console.error('Index installation did not finish. Keep the backup and share the error.');
  process.exit(result.status || 1);
}
console.log('Enquiry indexes installed. Existing records are preserved. Next: npm run dev');
