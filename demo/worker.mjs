// This entry is always restrictive, even if its mode flag is removed.
import application from './index.js';
import { paths } from './public-paths.js';

const unavailable = (status, message) => new Response(message, {
  status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
});

export default {
  async fetch(request, env, ctx) {
    if (env.ACADEMIC_DEMO !== 'read-only' || env.PAYMENTS_ENABLED !== 'false' ||
        env.RATE_LIMIT_ENABLED !== 'true' || env.RATE_LIMIT_TRUST_CF !== 'true' ||
        env.ENQUIRY_SPAM_PROTECTION_ENABLED !== 'true' || !env.DB || !env.RL_CATALOG ||
        typeof env.RATE_LIMIT_HMAC_SECRET !== 'string' || env.RATE_LIMIT_HMAC_SECRET.length < 32 ||
        env.OWNER_EMAIL || env.AUTH_SESSION_SECRET || env.GOOGLE_CLIENT_ID ||
        env.STRIPE_SECRET_KEY || env.STRIPE_WEBHOOK_SECRET || env.BUCKET) {
      return unavailable(503, 'Academic demonstration temporarily unavailable.');
    }
    const url = new URL(request.url);
    const catalog = url.pathname === '/api/platform' && url.search === '?view=catalog';
    if (!['GET', 'HEAD'].includes(request.method) || (!catalog && !paths.includes(url.pathname))) {
      return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Academic demonstration | CureNeed Global</title>
        <main style="margin:10vh auto;max-width:38rem;padding:2rem;font:18px/1.6 system-ui;color:#12251f">
        <strong>CureNeed Global · Academic demonstration</strong><h1>Read-only showcase</h1>
        <p>Sign-in, workspaces, submissions and enrolment are available only in the private demonstration.</p>
        <a href="/">Home</a> · <a href="/services">Services</a> · <a href="/courses">Academy</a></main></html>`,
        {status:403, headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}});
    }
    // Do not forward cookies, action headers, routing overrides, body or arbitrary query parameters.
    url.search = catalog ? '?view=catalog' : '';
    const headers = new Headers();
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip) headers.set('CF-Connecting-IP', ip);
    const response = await application.fetch(new Request(url, {headers}), env, ctx);
    if (response.headers.has('set-cookie') || response.headers.has('location')) {
      return unavailable(503, 'This page is unavailable in the academic demonstration.');
    }
    return request.method === 'HEAD' ? new Response(null, response) : response;
  },
};
