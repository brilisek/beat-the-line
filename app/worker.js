// Cloudflare Worker entry: serves the built app (dist/) and hands /api/* to the pools API.
// The API is written as a Pages Function (functions/api/[[route]].js); this adapts the call.
//
// Open link with a cap: Cloudflare Access lets anyone with an email sign in (policy "Everyone",
// one-time PIN). This gate then admits the first MAX_MEMBERS people (default 25) and remembers them;
// after that, new people see a "full" page. Commissioners (ADMIN_EMAILS) always get in and can
// remove members from the Pools page to free a spot.
import { onRequest } from './functions/api/[[route]].js';

const MEMBERS_SQL = `CREATE TABLE IF NOT EXISTS members (email TEXT PRIMARY KEY, joined_at TEXT)`;
const known = new Map();            // email -> time checked, in this isolate (saves a query per request; rechecked after 5 min)
const fresh = e => (known.get(e) || 0) > Date.now() - 5 * 60e3;
let tableReady = false;

function emailOf(request, env) {
  let e = request.headers.get('Cf-Access-Authenticated-User-Email');
  if (!e && env.DEV === '1') e = request.headers.get('X-Dev-Email');
  return (e || '').trim().toLowerCase();
}
const isAdmin = (email, env) => (env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).includes(email);

export async function admit(email, env) {
  if (!env.DB || !email) return { ok: true };                       // no database or no sign-in in front: nothing to cap
  if (fresh(email) || isAdmin(email, env)) return { ok: true };
  const db = env.DB;
  if (!tableReady) { await db.prepare(MEMBERS_SQL).run(); tableReady = true; }
  if (await db.prepare('SELECT 1 FROM members WHERE email=?').bind(email).first()) { known.set(email, Date.now()); return { ok: true }; }
  const cap = Math.max(1, parseInt(env.MAX_MEMBERS) || 25);
  const n = (await db.prepare('SELECT COUNT(*) n FROM members').first()).n;
  if (n >= cap) return { ok: false, cap };
  await db.prepare('INSERT OR IGNORE INTO members (email, joined_at) VALUES (?, ?)').bind(email, new Date().toISOString()).run();
  known.set(email, Date.now());
  return { ok: true };
}

const FULL = cap => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Beat the line is full</title><style>body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#0d4d2b;color:#f6fbf7;display:grid;place-items:center;min-height:100vh;text-align:center;padding:24px}
h1{font-size:34px;margin:0 0 8px}p{max-width:34ch;margin:0 auto;opacity:.9}</style></head>
<body><div><h1>Beat the line is full</h1><p>All ${cap} spots are taken right now. Ask the person who sent you the link to make room for you.</p></div></body></html>`;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const email = emailOf(request, env);
    const gate = await admit(email, env).catch(() => ({ ok: true }));   // never lock everyone out on a database hiccup
    if (!gate.ok) {
      return url.pathname.startsWith('/api/')
        ? new Response(JSON.stringify({ error: `Beat the line is full (${gate.cap} people).` }), { status: 403, headers: { 'content-type': 'application/json' } })
        : new Response(FULL(gate.cap), { status: 403, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      const route = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
      return onRequest({ request, env, params: { route }, waitUntil: p => ctx.waitUntil(p) });
    }
    return env.ASSETS.fetch(request);
  },
};
