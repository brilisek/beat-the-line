// Squares pool API for Beat the line (Cloudflare Pages Functions + D1).
// Who's who comes from Cloudflare Access (Cf-Access-Authenticated-User-Email).
// No money moves through this app: it only records who has which square.
// /api/pickem/* (playoff pick'em) is handled in pickem.js and shares the sign-in and player names.
import { pickem } from './pickem.js';
import { props } from './props.js';

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS boards (id TEXT PRIMARY KEY, title TEXT, league TEXT, away TEXT, home TEXT, kickoff TEXT,
     price REAL, payouts TEXT, max_per INTEGER, espn TEXT, status TEXT, cols TEXT, rws TEXT, created_by TEXT, created_at TEXT, synced_at TEXT, live TEXT)`,
  `CREATE TABLE IF NOT EXISTS squares (board_id TEXT, cell INTEGER, email TEXT, name TEXT, claimed_at TEXT, PRIMARY KEY (board_id, cell))`,
  `CREATE TABLE IF NOT EXISTS scores (board_id TEXT, period TEXT, away INTEGER, home INTEGER, PRIMARY KEY (board_id, period))`,
  `CREATE TABLE IF NOT EXISTS players (email TEXT PRIMARY KEY, name TEXT)`
];
const PERIODS = ['Q1', 'HALF', 'Q3', 'FINAL'];
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const err = (m, s = 400) => json({ error: m }, s);
let ready = false;
async function init(db) { if (ready) return; for (const q of SCHEMA) await db.prepare(q).run(); ready = true; }

function who(request, env) {
  let email = request.headers.get('Cf-Access-Authenticated-User-Email');
  if (!email && env.DEV === '1') email = request.headers.get('X-Dev-Email');
  email = (email || '').trim().toLowerCase();
  const admins = (env.ADMIN_EMAILS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  return { email, admin: !!email && admins.includes(email) };
}
function shuffled() { const a = [...Array(10).keys()]; const r = new Uint32Array(10); crypto.getRandomValues(r);
  for (let i = 9; i > 0; i--) { const j = r[i] % (i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const id = () => { const r = new Uint8Array(6); crypto.getRandomValues(r); return [...r].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 8); };

async function loadBoard(db, bid) {
  const b = await db.prepare('SELECT * FROM boards WHERE id=?').bind(bid).first();
  if (!b) return null;
  const sq = (await db.prepare('SELECT cell,email,name,claimed_at FROM squares WHERE board_id=?').bind(bid).all()).results;
  const sc = (await db.prepare('SELECT period,away,home FROM scores WHERE board_id=?').bind(bid).all()).results;
  return { ...b, payouts: JSON.parse(b.payouts || '[]'), cols: b.cols ? JSON.parse(b.cols) : null, rws: b.rws ? JSON.parse(b.rws) : null,
    live: b.live ? JSON.parse(b.live) : null, squares: sq, scores: sc };
}

// ---- ESPN live scores (server-side fetch) ----
const LG = { nfl: 'nfl', cfb: 'college-football' };
const norm = s => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
async function findEvent(b) {
  const d = (b.kickoff || '').slice(0, 10).replace(/-/g, '');
  const days = [d];
  if (d) { const t = new Date(b.kickoff); const prev = new Date(t.getTime() - 864e5); days.push(prev.toISOString().slice(0, 10).replace(/-/g, '')); }
  for (const day of days) {
    const u = `https://site.api.espn.com/apis/site/v2/sports/football/${LG[b.league] || 'nfl'}/scoreboard?dates=${day}&limit=300${b.league === 'cfb' ? '&groups=80' : ''}`;
    const r = await fetch(u); if (!r.ok) continue; const j = await r.json();
    for (const e of j.events || []) {
      const cs = e.competitions?.[0]?.competitors || [];
      const names = c => [c.team?.displayName, c.team?.shortDisplayName, c.team?.name, c.team?.abbreviation, c.team?.location].map(norm);
      const hit = t => cs.some(c => names(c).some(n => n && (n === norm(t) || n.includes(norm(t)) || norm(t).includes(n) && n.length > 3)));
      if (hit(b.away) && hit(b.home)) return e.id;
    }
  }
  return null;
}
async function sync(db, b, force) {
  const now = Date.now(), ko = Date.parse(b.kickoff || '');
  if (!force) {
    if (b.status === 'final') return;
    if (!ko || now < ko - 10 * 60e3 || now > ko + 8 * 3600e3) return;
    if (b.synced_at && now - Date.parse(b.synced_at) < 45e3) return;
  }
  try {
    let ev = b.espn;
    if (!ev) { ev = await findEvent(b); if (ev) await db.prepare('UPDATE boards SET espn=? WHERE id=?').bind(ev, b.id).run(); }
    if (!ev) { await db.prepare('UPDATE boards SET synced_at=? WHERE id=?').bind(new Date().toISOString(), b.id).run(); return; }
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/${LG[b.league] || 'nfl'}/summary?event=${ev}`);
    if (!r.ok) return;
    const j = await r.json(); const comp = j.header?.competitions?.[0]; if (!comp) return;
    const side = h => comp.competitors.find(c => c.homeAway === h);
    const A = side('away'), H = side('home');
    // match ESPN's teams to the board's away/home names (the board may list them the other way round)
    const names = c => [c?.team?.displayName, c?.team?.shortDisplayName, c?.team?.name, c?.team?.abbreviation, c?.team?.location].map(norm).filter(Boolean);
    const score = (c, t) => names(c).some(n => n === norm(t)) ? 2 : names(c).some(n => n.includes(norm(t)) || norm(t).includes(n)) ? 1 : 0;
    const flip = score(H, b.away) > score(A, b.away);
    const ourA = flip ? H : A, ourH = flip ? A : H;
    const ls = c => (c?.linescores || []).map(x => Number(x.displayValue ?? x.value ?? 0));
    const la = ls(ourA), lh = ls(ourH), sum = (a, n) => a.slice(0, n).reduce((s, v) => s + v, 0);
    const st = comp.status?.type || {}; const per = comp.status?.period || 0; const done = !!st.completed;
    const ups = [];
    if (per > 1 || done) ups.push(['Q1', sum(la, 1), sum(lh, 1)]);
    if (per > 2 || done) ups.push(['HALF', sum(la, 2), sum(lh, 2)]);
    if (per > 3 || done) ups.push(['Q3', sum(la, 3), sum(lh, 3)]);
    if (done) ups.push(['FINAL', Number(ourA.score), Number(ourH.score)]);
    for (const [p, a, h] of ups) await db.prepare('INSERT INTO scores (board_id,period,away,home) VALUES (?,?,?,?) ON CONFLICT(board_id,period) DO UPDATE SET away=excluded.away, home=excluded.home').bind(b.id, p, a, h).run();
    const live = { away: Number(ourA?.score || 0), home: Number(ourH?.score || 0), detail: st.shortDetail || st.detail || '', state: st.state || '' };
    await db.prepare('UPDATE boards SET synced_at=?, live=?, status=CASE WHEN ? THEN \'final\' ELSE status END WHERE id=?')
      .bind(new Date().toISOString(), JSON.stringify(live), done ? 1 : 0, b.id).run();
  } catch (e) { /* leave scores as they are; admin can enter them by hand */ }
}

export async function onRequest({ request, env, params }) {
  if (!env.DB) return err('Database not connected yet: add the D1 binding named DB.', 500);
  const db = env.DB; await init(db);
  const me = who(request, env);
  if (!me.email) return err('Not signed in. This page must sit behind Cloudflare Access.', 401);
  const route = params.route || []; const m = request.method;
  const body = m === 'POST' ? await request.json().catch(() => ({})) : {};
  const nowIso = new Date().toISOString();

  if (route[0] === 'me') {
    if (m === 'POST') {
      const name = String(body.name || '').trim().slice(0, 24);
      if (!name) return err('Enter a name.');
      await db.prepare('INSERT INTO players (email,name) VALUES (?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name').bind(me.email, name).run();
      await db.prepare('UPDATE squares SET name=? WHERE email=?').bind(name, me.email).run();
    }
    const p = await db.prepare('SELECT name FROM players WHERE email=?').bind(me.email).first();
    return json({ email: me.email, admin: me.admin, name: p?.name || '' });
  }
  if (route[0] === 'pickem') {
    const names = Object.fromEntries((await db.prepare('SELECT email, name FROM players').all()).results.map(r => [r.email, r.name]));
    return pickem({ request, env, db, me, route, body, m, names });
  }
  if (route[0] === 'members') {
    // Who has a spot under the open-link cap (see worker.js). Commissioner only.
    if (!me.admin) return err('Only the commissioner can see the member list.', 403);
    await db.prepare('CREATE TABLE IF NOT EXISTS members (email TEXT PRIMARY KEY, joined_at TEXT)').run();
    if (m === 'POST' && route[1] === 'remove') {
      await db.prepare('DELETE FROM members WHERE email=?').bind(String(body.email || '').toLowerCase()).run();
      return json({ ok: true });
    }
    const rows = (await db.prepare('SELECT m.email, m.joined_at, p.name FROM members m LEFT JOIN players p ON p.email=m.email ORDER BY m.joined_at').all()).results;
    return json({ cap: Math.max(1, parseInt(env.MAX_MEMBERS) || 50), members: rows });
  }
  if (route[0] === 'props') {
    const names = Object.fromEntries((await db.prepare('SELECT email, name FROM players').all()).results.map(r => [r.email, r.name]));
    return props({ db, me, route, body, m, names });
  }
  if (route[0] !== 'boards') return err('Not found', 404);

  if (route.length === 1) {
    if (m === 'GET') {
      const r = (await db.prepare('SELECT b.id,b.title,b.league,b.away,b.home,b.kickoff,b.price,b.status,(SELECT COUNT(*) FROM squares s WHERE s.board_id=b.id) AS taken FROM boards b ORDER BY b.kickoff DESC').all()).results;
      return json({ boards: r });
    }
    if (!me.admin) return err('Only the commissioner can create boards.', 403);
    const pays = (body.payouts || []).filter(p => PERIODS.includes(p.period) && Number(p.pct) > 0).map(p => ({ label: String(p.label || p.period).slice(0, 30), period: p.period, pct: Number(p.pct) }));
    const tot = pays.reduce((s, p) => s + p.pct, 0);
    if (!body.away || !body.home) return err('Enter both teams.');
    if (!pays.length || Math.abs(tot - 100) > 0.01) return err('Payouts must add up to 100%.');
    const bid = id();
    await db.prepare('INSERT INTO boards (id,title,league,away,home,kickoff,price,payouts,max_per,espn,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(bid, String(body.title || `${body.away} at ${body.home}`).slice(0, 60), body.league === 'cfb' ? 'cfb' : 'nfl', String(body.away).slice(0, 30), String(body.home).slice(0, 30),
        body.kickoff || '', Math.max(0, Number(body.price) || 0), JSON.stringify(pays), Math.max(0, parseInt(body.max_per) || 0), String(body.espn || '').trim() || null, 'open', me.email, nowIso).run();
    return json({ id: bid });
  }

  const bid = route[1]; let b = await loadBoard(db, bid);
  if (!b) return err('Board not found', 404);
  const act = route[2];
  if (m === 'GET' && !act) { await sync(db, b, false); b = await loadBoard(db, bid); return json({ board: b, me }); }

  if (act === 'claim') {
    const cells = [].concat(body.cells ?? body.cell).map(Number).filter(c => c >= 0 && c < 100);
    if (b.status !== 'open') return err('This board is locked.');
    const p = await db.prepare('SELECT name FROM players WHERE email=?').bind(me.email).first();
    if (!p?.name) return err('Set your name first.');
    if (b.max_per) { const mine = b.squares.filter(s => s.email === me.email).length; if (mine + cells.length > b.max_per) return err(`Limit is ${b.max_per} squares per person.`); }
    const got = [];
    for (const c of cells) { const r = await db.prepare('INSERT OR IGNORE INTO squares (board_id,cell,email,name,claimed_at) VALUES (?,?,?,?,?)').bind(bid, c, me.email, p.name, nowIso).run(); if (r.meta.changes) got.push(c); }
    return json({ claimed: got, missed: cells.filter(c => !got.includes(c)) });
  }
  if (act === 'release') {
    const c = Number(body.cell); const s = b.squares.find(x => x.cell === c);
    if (!s) return json({ ok: true });
    if (!me.admin && (s.email !== me.email || b.status !== 'open')) return err('You can only give back your own squares before the board locks.', 403);
    await db.prepare('DELETE FROM squares WHERE board_id=? AND cell=?').bind(bid, c).run(); return json({ ok: true });
  }
  if (!me.admin) return err('Commissioner only.', 403);
  if (act === 'assign') {
    const c = Number(body.cell), name = String(body.name || '').trim().slice(0, 24), em = String(body.email || '').trim().toLowerCase() || `manual:${name.toLowerCase()}`;
    if (!(c >= 0 && c < 100) || !name) return err('Pick a square and a name.');
    await db.prepare('INSERT INTO squares (board_id,cell,email,name,claimed_at) VALUES (?,?,?,?,?) ON CONFLICT(board_id,cell) DO UPDATE SET email=excluded.email,name=excluded.name').bind(bid, c, em, name, nowIso).run();
    return json({ ok: true });
  }
  if (act === 'lock') {
    if (b.status !== 'open') return err('Already locked.');
    await db.prepare('UPDATE boards SET status=\'locked\', cols=?, rws=? WHERE id=?').bind(JSON.stringify(shuffled()), JSON.stringify(shuffled()), bid).run();
    return json({ ok: true });
  }
  if (act === 'reopen') { await db.prepare('UPDATE boards SET status=\'open\', cols=NULL, rws=NULL WHERE id=?').bind(bid).run(); await db.prepare('DELETE FROM scores WHERE board_id=?').bind(bid).run(); return json({ ok: true }); }
  if (act === 'score') {
    if (!PERIODS.includes(body.period)) return err('Pick a period.');
    await db.prepare('INSERT INTO scores (board_id,period,away,home) VALUES (?,?,?,?) ON CONFLICT(board_id,period) DO UPDATE SET away=excluded.away, home=excluded.home')
      .bind(bid, body.period, parseInt(body.away) || 0, parseInt(body.home) || 0).run();
    if (body.period === 'FINAL') await db.prepare('UPDATE boards SET status=\'final\' WHERE id=?').bind(bid).run();
    return json({ ok: true });
  }
  if (act === 'sync') { await db.prepare('UPDATE boards SET espn=COALESCE(?,espn) WHERE id=?').bind(body.espn || null, bid).run(); b = await loadBoard(db, bid); await sync(db, b, true); return json({ board: await loadBoard(db, bid) }); }
  if (act === 'delete') { for (const t of ['squares', 'scores']) await db.prepare(`DELETE FROM ${t} WHERE board_id=?`).bind(bid).run(); await db.prepare('DELETE FROM boards WHERE id=?').bind(bid).run(); return json({ ok: true }); }
  return err('Not found', 404);
}
