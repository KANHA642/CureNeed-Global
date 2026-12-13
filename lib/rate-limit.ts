import { env } from 'cloudflare:workers';
import { isIP } from 'node:net';
import type { Policy } from './rate-policies';
import { admin, AppError } from './server';

declare const __CURENEED_DEV_SERVER__: boolean;

type NetworkPolicy = 'CATALOG' | 'CHALLENGE' | 'EXCHANGE';
type Account = { id: string; role: string };

function unavailable() {
  return new AppError('Service temporarily unavailable. Please try again in 30 seconds.', 503, 30);
}

async function consume(policy: Policy, key: string) {
  const binding = env[`RL_${policy}`];
  if (!binding) throw unavailable();
  let success: boolean;
  try {
    ({ success } = await binding.limit({ key }));
  } catch {
    throw unavailable();
  }
  if (typeof success !== 'boolean') throw unavailable();
  if (!success) throw new AppError('Too many requests. Please wait one minute and try again.', 429, 60);
}

export async function limitUser(account: Pick<Account, 'id'>, policy: Exclude<Policy, NetworkPolicy>) {
  if (env.RATE_LIMIT_ENABLED !== 'true') return;
  if (!account.id) throw unavailable();
  await consume(policy, 'user:' + account.id);
}

async function networkKey(request: Request) {
  // One shared synthetic identity, available only in Vite development.
  if (typeof __CURENEED_DEV_SERVER__ !== 'undefined' && __CURENEED_DEV_SERVER__) return 'dev:local';
  const ip = request.headers.get('cf-connecting-ip');
  const secret = env.RATE_LIMIT_HMAC_SECRET;
  if (env.RATE_LIMIT_TRUST_CF !== 'true' || !ip || !isIP(ip) || !secret || secret.length < 32) {
    throw unavailable();
  }
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const digest = await crypto.subtle.sign('HMAC', key, encoder.encode(ip));
  return 'network:' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
}

export async function limitNetwork(request: Request, policy: NetworkPolicy) {
  if (env.RATE_LIMIT_ENABLED !== 'true') return;
  const key = await networkKey(request).catch(() => { throw unavailable(); });
  await consume(policy, key);
}

export async function limitAction(account: Account, action: unknown) {
  switch (action) {
    case 'profile': return limitUser(account, 'PROFILE');
    case 'request': return limitUser(account, 'ENQUIRY');
    case 'quoteDecision': return limitUser(account, 'DECISION');
    case 'lessons': return limitUser(account, 'LESSONS');
    case 'enroll': return limitUser(account, 'ENROLL');
    case 'progress': return limitUser(account, 'PROGRESS');
    case 'ticket': return limitUser(account, 'TICKET');
    case 'reply':
    case 'ticketStatus':
      return limitUser(account, account.role === 'admin' ? 'ADMIN_SUPPORT' : 'SUPPORT');
    case 'quote':
    case 'reviewRequest':
    case 'project':
    case 'milestone':
    case 'milestoneStatus':
    case 'service':
    case 'course':
    case 'lesson':
    case 'starterCourse':
    case 'recordPayment':
    case 'userRole':
      admin(account);
      await limitUser(account, 'ADMIN');
      if (action === 'recordPayment' || action === 'userRole') await limitUser(account, 'SENSITIVE');
      return;
    default: throw new AppError('Unknown action.');
  }
}
