// Super Bowl prop sheet for Beat the line (Cloudflare Worker + D1).
// The commissioner makes the sheet (from a ready-made list of questions, editable), everyone answers
// before kickoff, and the sheet is graded: questions ESPN can settle (winner, total, first score,
// halftime leader, overtime, margin, touchdowns, a team to 30) grade themselves; the rest
// (coin toss, anthem, Gatorade, MVP…) the commissioner marks with one tap.
// Answers are hidden until kickoff. Points only: no money moves through this app.

export const PROPS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pr_sheet (id TEXT PRIMARY KEY, title TEXT, away TEXT, home TEXT, kickoff TEXT, espn TEXT, synced_at TEXT, final INTEGER DEFAULT 0, total_pts INTEGER)`,
  `CREATE TABLE IF NOT EXISTS pr_q (id TEXT PRIMARY KEY, sheet TEXT, ord INTEGER, text TEXT, kind TEXT, options TEXT, line REAL, pts INTEGER, answer TEXT)`,
  `CREATE TABLE IF NOT EXISTS pr_a (email TEXT, qid TEXT, choice TEXT, at TEXT, PRIMARY KEY (email, qid))`,
  `CREATE TABLE IF NOT EXISTS pr_tb (email TEXT PRIMARY KEY, points INTEGER)`,
];
const SHEET = 'sb-2026';
const OU = ['Over', 'Under'], YN = ['Yes', 'No'];

/** The ready-made sheet. {A}/{H} become the two teams. kind 'manual' = the commissioner grades it. */
export function template(A, H) {
  return [
    ['Coin toss: heads or tails?', 'manual', ['Heads', 'Tails'], null, 1],
    ['Who wins the coin toss?', 'manual', [A, H], null, 1],
    ['National anthem: over or under 2 minutes (120.5 seconds)?', 'manual', OU, 120.5, 1],
    ['First team to score?', 'first_score', [A, H], null, 1],
    ['The first score is a…', 'manual', ['Touchdown', 'Field goal', 'Safety'], null, 1],
    ['Who leads at halftime?', 'half_leader', [A, H, 'Tied'], null, 2],
    ['Total touchdowns (both teams): over or under?', 'tds', OU, 5.5, 1],
    ['Longest touchdown: over or under 45.5 yards?', 'manual', OU, 45.5, 1],
    ['Does either team score 30 or more?', 'max30', YN, null, 1],
    ['Does the game go to overtime?', 'ot', YN, null, 1],
    ['Total points: over or under?', 'total', OU, 47.5, 2],
    ['Winning margin: over or under?', 'margin', OU, 6.5, 1],
    ['Who wins the Super Bowl?', 'winner', [A, H], null, 3],
    ['MVP plays…', 'manual', ['Quarterback', 'Any other position'], null, 2],
    ['Color of the Gatorade bath?', 'manual', ['Orange', 'Yellow/green', 'Blue', 'Purple', 'Clear/water', 'Red/pink', 'None or other'], null, 2],
  ].map(([text, kind, options, line, pts], i) => ({ text, kind, options, line, pts, ord: i + 1 }));
}

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const err = (m, s = 400) => json({ error: m }, s);
const rid = () => { const r = new Uint8Array(5); crypto.getRandomValues(r); return [...r].map(b => b.toString(36).padStart(2, '0')).join('').slice(0, 8); };
const locked = s => !!s && Date.parse(s.kickoff) <= Date.now();
const NFL_MAP = { WSH: 'WAS', LAR: 'LA' };
const code = t => NFL_MAP[t?.abbreviation] || t?.abbreviation;

/** Settle the questions ESPN can answer. Each is set once its answer is certain. */
export function autoAnswers(s, summary) {
  const comp = summary.header?.competitions?.[0]; if (!comp) return {};
  const side = h => comp.competitors.find(c => c.homeAway === h);
  const A = side('away'), H = side('home');
  // Match ESPN's teams to the sheet's away/home (in case they're listed the other way round).
  const flip = code(A?.team) === s.home;
  const sa = flip ? H : A, sh = flip ? A : H;
  const st = comp.status?.type || {}, per = comp.status?.period || 0, done = !!st.completed;
  const ls = c => (c?.linescores || []).map(x => Number(x.displayValue ?? x.value ?? 0));
  const la = ls(sa), lh = ls(sh), pa = Number(sa?.score || 0), ph = Number(sh?.score || 0);
  const out = {};
  const plays = summary.scoringPlays || [];
  if (plays.length) { const t = code(plays[0].team); if (t === s.away || t === s.home) out.first_score = t; }
  if (per >= 3 || done) { const a = (la[0] || 0) + (la[1] || 0), h = (lh[0] || 0) + (lh[1] || 0); out.half_leader = a > h ? s.away : h > a ? s.home : 'Tied'; }
  if (pa >= 30 || ph >= 30) out.max30 = 'Yes';
  if (per >= 5) out.ot = 'Yes';
  if (done) {
    out.winner = pa > ph ? s.away : s.home;
    out.total = null; out.margin = null; out.tds = null;          // need the line: filled per question below
    out._final = { pa, ph, tds: plays.filter(p => /touchdown/i.test(p.scoringType?.name || p.type?.text || '')).length };
    if (!out.max30) out.max30 = 'No';
    if (!out.ot) out.ot = 'No';
  }
  return out;
}

async function sync(db, s, force) {
  if (s.final && !force) return;
  const ko = Date.parse(s.kickoff), now = Date.now();
  if (!force && (now < ko || now > ko + 8 * 3600e3)) return;
  if (!force && s.synced_at && now - Date.parse(s.synced_at) < 60e3) return;
  await db.prepare('UPDATE pr_sheet SET synced_at=? WHERE id=?').bind(new Date().toISOString(), s.id).run();
  let ev = s.espn;
  if (!ev) {                                           // take the Super Bowl's ESPN id from the pick'em board if it has one
    const g = await db.prepare(`SELECT espn FROM pk_games WHERE round='SB' AND espn IS NOT NULL LIMIT 1`).first().catch(() => null);
    ev = g?.espn; if (ev) await db.prepare('UPDATE pr_sheet SET espn=? WHERE id=?').bind(ev, s.id).run();
  }
  if (!ev) return;
  let summary;
  try { const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/summary?event=${ev}`); if (!r.ok) return; summary = await r.json(); } catch { return; }
  const auto = autoAnswers(s, summary);
  const qs = (await db.prepare('SELECT * FROM pr_q WHERE sheet=?').bind(s.id).all()).results;
  for (const q of qs) {
    if (q.kind === 'manual' || q.answer) continue;
    let a = auto[q.kind];
    const f = auto._final;
    if (f && q.kind === 'total' && q.line != null) a = f.pa + f.ph > q.line ? 'Over' : 'Under';
    if (f && q.kind === 'margin' && q.line != null) a = Math.abs(f.pa - f.ph) > q.line ? 'Over' : 'Under';
    if (f && q.kind === 'tds' && q.line != null) a = f.tds > q.line ? 'Over' : 'Under';
    if (a) await db.prepare('UPDATE pr_q SET answer=? WHERE id=?').bind(a, q.id).run();
  }
  if (auto._final) await db.prepare('UPDATE pr_sheet SET final=1, total_pts=? WHERE id=?').bind(auto._final.pa + auto._final.ph, s.id).run();
}

export async function props({ db, me, route, body, m, names }) {
  for (const q of PROPS_SCHEMA) await db.prepare(q).run();
  const sub = route[1] || '';
  let s = await db.prepare('SELECT * FROM pr_sheet WHERE id=?').bind(SHEET).first();
  const admin = () => (me.admin ? null : err('Only the commissioner can do that.', 403));

  if (m === 'POST') {
    if (sub === 'create') {
      const no = admin(); if (no) return no;
      const A = String(body.away || '').toUpperCase().slice(0, 4), H = String(body.home || '').toUpperCase().slice(0, 4);
      if (!A || !H || !body.kickoff) return err('Enter both teams and the kickoff time.');
      if (s && (await db.prepare('SELECT COUNT(*) n FROM pr_a').first()).n > 0 && !body.replace) return err('People have already answered. Edit the questions instead of starting over.');
      await db.prepare('DELETE FROM pr_q WHERE sheet=?').bind(SHEET).run();
      await db.prepare('DELETE FROM pr_a').run();
      await db.prepare(`INSERT INTO pr_sheet (id,title,away,home,kickoff,final) VALUES (?,?,?,?,?,0) ON CONFLICT(id) DO UPDATE SET title=excluded.title, away=excluded.away,
        home=excluded.home, kickoff=excluded.kickoff, final=0, espn=NULL, synced_at=NULL`).bind(SHEET, String(body.title || 'Super Bowl prop sheet').slice(0, 60), A, H, body.kickoff).run();
      for (const q of template(A, H))
        await db.prepare('INSERT INTO pr_q (id,sheet,ord,text,kind,options,line,pts) VALUES (?,?,?,?,?,?,?,?)').bind(rid(), SHEET, q.ord, q.text, q.kind, JSON.stringify(q.options), q.line, q.pts).run();
      return json({ ok: true });
    }
    if (!s) return err('The prop sheet has not been made yet.');
    if (sub === 'answer') {
      if (locked(s)) return err('The Super Bowl has kicked off, so answers are locked.');
      const q = await db.prepare('SELECT * FROM pr_q WHERE id=? AND sheet=?').bind(String(body.q || ''), SHEET).first();
      if (!q) return err('That question is gone. Reload the page.');
      if (!JSON.parse(q.options).includes(body.choice)) return err('Pick one of the answers.');
      await db.prepare('INSERT INTO pr_a (email,qid,choice,at) VALUES (?,?,?,?) ON CONFLICT(email,qid) DO UPDATE SET choice=excluded.choice, at=excluded.at')
        .bind(me.email, q.id, body.choice, new Date().toISOString()).run();
      return json({ ok: true });
    }
    if (sub === 'tiebreak') {
      if (locked(s)) return err('The Super Bowl has kicked off, so the tiebreaker is locked.');
      const p = parseInt(body.points); if (!(p >= 0 && p <= 150)) return err('Enter the total points, 0 to 150.');
      await db.prepare('INSERT INTO pr_tb (email,points) VALUES (?,?) ON CONFLICT(email) DO UPDATE SET points=excluded.points').bind(me.email, p).run();
      return json({ ok: true });
    }
    const no = admin(); if (no) return no;
    if (sub === 'question') {      // add or edit one question
      const opts = (Array.isArray(body.options) ? body.options : String(body.options || '').split(',')).map(x => String(x).trim()).filter(Boolean).slice(0, 10);
      if (!body.text || opts.length < 2) return err('A question needs its text and at least two answers.');
      const qid = body.id || rid();
      const ord = body.ord ?? ((await db.prepare('SELECT MAX(ord) m FROM pr_q WHERE sheet=?').bind(SHEET).first()).m || 0) + 1;
      await db.prepare(`INSERT INTO pr_q (id,sheet,ord,text,kind,options,line,pts) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET text=excluded.text,
        options=excluded.options, line=excluded.line, pts=excluded.pts, ord=excluded.ord`)
        .bind(qid, SHEET, ord, String(body.text).slice(0, 140), body.kind || 'manual', JSON.stringify(opts), body.line === '' || body.line == null ? null : Number(body.line), Math.max(1, Math.min(10, parseInt(body.pts) || 1))).run();
      return json({ ok: true, id: qid });
    }
    if (sub === 'delete') { await db.prepare('DELETE FROM pr_q WHERE id=?').bind(String(body.q || '')).run(); await db.prepare('DELETE FROM pr_a WHERE qid=?').bind(String(body.q || '')).run(); return json({ ok: true }); }
    if (sub === 'grade') {         // commissioner marks (or clears) the right answer
      await db.prepare('UPDATE pr_q SET answer=? WHERE id=? AND sheet=?').bind(body.answer || null, String(body.q || ''), SHEET).run();
      return json({ ok: true });
    }
    if (sub === 'kickoff') { await db.prepare('UPDATE pr_sheet SET kickoff=? WHERE id=?').bind(body.kickoff, SHEET).run(); return json({ ok: true }); }
    if (sub === 'sync') { await sync(db, s, true); return json({ ok: true }); }
    return err('Not found', 404);
  }

  // GET: the sheet, my answers, and (after kickoff) everyone's answers and the standings
  let sb = null;
  try { sb = await db.prepare(`SELECT away, home, kickoff FROM pk_games WHERE round='SB' LIMIT 1`).first(); } catch { /* pick'em not used yet */ }
  if (!s) return json({ me, sheet: null, suggest: sb });
  await sync(db, s, false);
  s = await db.prepare('SELECT * FROM pr_sheet WHERE id=?').bind(SHEET).first();
  const qs = (await db.prepare('SELECT * FROM pr_q WHERE sheet=? ORDER BY ord').bind(SHEET).all()).results;
  const ans = (await db.prepare('SELECT email, qid, choice FROM pr_a').all()).results;
  const tbs = Object.fromEntries((await db.prepare('SELECT email, points FROM pr_tb').all()).results.map(r => [r.email, r.points]));
  const name = e => names[e] || e.split('@')[0];
  const isLocked = locked(s);
  const people = {};
  for (const a of ans) {
    const q = qs.find(x => x.id === a.qid); if (!q) continue;
    const p = (people[a.email] ??= { email: a.email, name: name(a.email), points: 0, right: 0, graded: 0, answered: 0, tb: tbs[a.email] ?? null });
    p.answered++;
    if (q.answer) { p.graded++; if (q.answer === a.choice) { p.right++; p.points += q.pts; } }
  }
  const total = s.total_pts ?? null;
  const off = p => (total != null && p.tb != null ? Math.abs(p.tb - total) : 999);
  const rows = Object.values(people).sort((a, b) => b.points - a.points || b.right - a.right || off(a) - off(b) || a.name.localeCompare(b.name));
  return json({
    me, suggest: sb, locked: isLocked, my_tb: tbs[me.email] ?? null, total,
    sheet: { title: s.title, away: s.away, home: s.home, kickoff: s.kickoff, final: !!s.final, synced_at: s.synced_at },
    questions: qs.map(q => {
      const mine = ans.find(a => a.qid === q.id && a.email === me.email)?.choice ?? null;
      const opts = JSON.parse(q.options);
      return { id: q.id, ord: q.ord, text: q.text, kind: q.kind, options: opts, line: q.line, pts: q.pts, answer: q.answer, mine,
        count: ans.filter(a => a.qid === q.id).length,
        split: isLocked ? Object.fromEntries(opts.map(o => [o, ans.filter(a => a.qid === q.id && a.choice === o).length])) : null };
    }),
    standings: isLocked ? rows.map(({ email, ...r }) => ({ ...r, me: email === me.email })) : rows.map(r => ({ name: r.name, answered: r.answered, me: r.email === me.email })),
    players: rows.length,
  });
}
