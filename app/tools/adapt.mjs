#!/usr/bin/env node
// Converts the current Beat the line files into the shared btl/1 format.
// Usage: node tools/adapt.mjs <folder with index.html, board-today.json, board.json, bowls.json, cfp.json> <out folder>
// Writes <out>/nfl.json and <out>/cfb.json. Safe to rerun; it never edits its inputs.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const [src = '.', out = 'public/data'] = process.argv.slice(2);
const rd = f => { const p = path.join(src, f); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : null; };
const rj = f => { const s = rd(f); return s ? JSON.parse(s) : null; };
const r1 = x => Math.round(x * 10) / 10;
// Short labels for college teams whose names are too long for a card line.
const ABBR = { 'Louisiana Tech': 'LT', 'North Carolina': 'UNC', 'South Carolina': 'SC', 'Ole Miss': 'MISS', 'Notre Dame': 'ND', 'Wake Forest': 'WAKE',
  'Virginia Tech': 'VT', 'Georgia Tech': 'GT', 'Texas Tech': 'TTU', 'Texas A&M': 'TAMU', 'James Madison': 'JMU', 'Central Michigan': 'CMU',
  'Western Michigan': 'WMU', 'Eastern Michigan': 'EMU', 'Northern Illinois': 'NIU', 'East Carolina': 'ECU', 'Appalachian State': 'APP', 'Miami (Ohio)': 'M-OH', 'Miami': 'MIA' };
function abbrOf(name) {
  if (ABBR[name]) return ABBR[name];
  const w = name.replace(/[()]/g, '').split(/\s+/);
  if (w.length === 1) return name.length <= 5 ? name.toUpperCase() : name.slice(0, 4).toUpperCase();
  if (w[w.length - 1] === 'State') return w.slice(0, -1).map(x => x[0]).join('').toUpperCase() + 'SU';
  return w.map(x => x[0]).join('').toUpperCase();
}
const teamCode = s => slug(s).toUpperCase();
const slug = s => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const firstSentences = (s, n = 1) => (s || '').split(/(?<=\.)\s+/).slice(0, n).join(' ').trim() || undefined;
const grade = x => (x > 0 ? 'W' : x < 0 ? 'L' : 'P');

/* ---------------- NFL ---------------- */
function jsLiteral(html, start) {
  // Pull `const NAME=<literal>;` out of the page (start includes the opening bracket) and evaluate just the literal.
  const i0 = html.indexOf(start);
  if (i0 < 0) return null;
  const i = i0 + start.length - 1;
  let j = i, depth = 0, q = null;
  for (; j < html.length; j++) {
    const c = html[j];
    if (q) { if (c === '\\') j++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') q = c;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') { depth--; if (depth === 0) { j++; break; } }
  }
  return vm.runInNewContext('(' + html.slice(i, j) + ')');
}

function nfl() {
  const html = rd('index.html');
  const today = rj('board-today.json'), next = rj('board.json');
  if (!html || !today) return null;
  const T = jsLiteral(html, 'const T={');
  const G = jsLiteral(html, 'const G=[') || [];
  const R = jsLiteral(html, 'const R=[') || [];
  const season = today.season || 2026, wk = today.week;

  const teams = {};
  for (const [code, t] of Object.entries(T)) {
    teams[code] = { code, name: t[0], short: t[0].split(' ').slice(-1)[0], record: t[1], conf: t[4], seed: t[5] || null, eliminated: !!t[6] };
  }

  // Board rows: prefer today's board; fall back to the week-ahead board for games not on it.
  const boards = [today, next && next.week === wk ? next : null].filter(Boolean);
  const row = (market, key) => { for (const b of boards) { const r = b.rows.find(x => x.market === market && x.game === key); if (r) return r; } return null; };
  const meta = (k, key) => { for (const b of boards) if (b[k] && b[k][key]) return b[k][key]; return undefined; };

  const games = [];
  for (const g of G) {
    const key = `${g.a} @ ${g.h}`;
    const sp = row('Spread', key), tt = row('Total', key), mv = meta('moves', key) || {};
    const spread = mv.sn ?? g.sp, total = mv.tn ?? g.tot;
    let margin = 0;
    const m = /^(\S+) by ([\d.]+)/.exec(sp?.proj || '');
    if (m) margin = (m[1] === g.h ? 1 : -1) * parseFloat(m[2]);
    const projTotal = tt ? parseFloat(tt.proj) : total;
    const pm = /^(\S+) ([+-]?[\d.]+)/.exec(sp?.pick || '');
    const pickTeam = pm ? pm[1] : (margin + spread >= 0 ? g.h : g.a);
    const spChance = sp ? sp.prob : 50;
    const coverHome = pickTeam === g.h ? spChance : 100 - spChance;
    const tside = /^Under/i.test(tt?.pick || '') ? 'under' : 'over';
    const tChance = tt ? tt.prob : 50;
    const inj = side => ((g.inj || {})[side] || []).map(p => ({ player: p[0], pos: p[1], status: p[2], cost: p[3] }));
    games.push({
      id: `nfl-${season}-w${wk}-${g.id}`, league: 'nfl', event: `Week ${wk}`, kickoff: g.ko,
      away: g.a, home: g.h, neutral: false,
      lines: { spread, total, spreadOpen: mv.so, totalOpen: mv.to, spreadEarly: mv.early, source: firstSentences(today.source) },
      model: {
        margin: r1(margin), total: r1(projTotal), coverHome: r1(coverHome), over: r1(tside === 'over' ? tChance : 100 - tChance),
        spreadPick: { team: pickTeam, line: pickTeam === g.h ? spread : -spread, chance: r1(spChance) },
        totalPick: { side: tside, line: total, chance: r1(tChance) },
        gap: sp?.gap, note: sp?.note,
      },
      weather: g.w ? { dome: !!g.w.d, tempF: g.w.t, windMph: g.w.wd, precipPct: g.w.pp, precipType: g.w.ty, text: g.w.c } : undefined,
      rest: { away: g.ra, home: g.rh },
      availability: { away: inj(g.a), home: inj(g.h) },
      story: meta('stories', key), moveRead: mv.read, qbs: sp?.qbs,
    });
  }
  games.sort((a, b) => a.kickoff.localeCompare(b.kickoff));

  const MK = { 'Passing yards': 'passing_yards', 'Rushing yards': 'rushing_yards', 'Receiving yards': 'receiving_yards', Receptions: 'receptions' };
  const props = [];
  for (const r of today.rows) {
    if (!MK[r.market]) continue;
    const pm2 = /^(.*) \((\w+)\)$/.exec(r.game); if (!pm2) continue;
    const [, player, team] = pm2;
    const gm = games.find(x => x.away === team || x.home === team);
    props.push({
      id: `nfl-${season}-w${wk}-${slug(player)}-${MK[r.market]}`, league: 'nfl', gameId: gm?.id, player, team, market: MK[r.market],
      line: r.line, projection: parseFloat(r.proj), pick: /^Under/i.test(r.pick) ? 'under' : 'over', chance: r.prob, gap: r.gap,
      weatherAdj: r.wx_adj, gamesUsed: r.games, note: r.note,
    });
  }

  // Track record rows: [week, away, home, awayScore, homeScore, closingSpreadHome, pickedTeam, leanPct, result]
  const results = R.map(r => {
    const [w, a, h, as, hs, sp, pk, lean, res] = r;
    return {
      id: `nfl-${season}-w${w}-${a.toLowerCase()}-${h.toLowerCase()}`, league: 'nfl', event: `Week ${w}`, away: a, home: h,
      awayScore: as, homeScore: hs, lines: { spread: sp },
      model: { spreadPick: { team: pk, line: pk === h ? sp : -sp, chance: lean } }, grade: { spread: res },
    };
  });

  return {
    schema: 'btl/1', league: 'nfl', season, label: `Week ${wk}`, updated: isoFromMade(today.made), sources: firstSentences(today.source, 2) || '',
    teams, games, props, results,
  };
}

/* ---------------- College ---------------- */
function cfb() {
  const bowls = rj('bowls.json'), cfp = rj('cfp.json');
  if (!bowls && !cfp) return null;
  const teams = {}, key = {};   // key[file][rawKey] -> code
  const addTeams = (file, D, useKeyAsCode) => {
    key[file] = {};
    for (const [k, t] of Object.entries(D.T || {})) {
      const name = t.n || k, code = useKeyAsCode ? k : teamCode(name);
      key[file][k] = code;
      teams[code] = { code, name, short: name, abbr: code.length <= 4 ? undefined : abbrOf(name), record: t.rec, seed: t.seed ?? null, rank: t.rk ?? null, rating: t.r, qb: t.qb, coach: t.coach };
    }
  };
  if (bowls) addTeams('bowls', bowls, false);
  if (cfp) addTeams('cfp', cfp, true);
  const avail = (file, D, k) => ((D.T[k] || {}).out || []).map(p => {
    const m = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(p[0]);
    return { player: m ? m[1] : p[0], pos: m ? m[2] : undefined, note: p[1], status: p[2], cost: p[3], side: p[4] === 'd' ? 'def' : 'off' };
  });

  const games = [], results = [];
  const conv = (file, D) => {
    for (const g of D.games || []) {
      const a = key[file][g.a], h = key[file][g.h];
      const [event, round] = (g.lab || '').split(' · ');
      const coverHome = g.pcov ?? 50, over = g.pover ?? 50;
      const homePick = coverHome >= 50;
      games.push({
        id: `cfb-${seasonOf(g.ko)}-${g.id}`, league: 'cfb', event, round, kickoff: g.ko, venue: g.v, tv: g.tv,
        away: a, home: h, neutral: !g.hfa,
        lines: { spread: g.sp, total: g.tot, spreadOpen: g.so, totalOpen: g.to, source: latestCheck(g.src) },
        model: {
          margin: g.mu ?? 0, total: g.tmu ?? g.tot, coverHome, over,
          spreadPick: { team: homePick ? h : a, line: homePick ? g.sp : -g.sp, chance: r1(Math.max(coverHome, 100 - coverHome)) },
          totalPick: { side: over >= 50 ? 'over' : 'under', line: g.tot, chance: r1(Math.max(over, 100 - over)) },
          gap: g.gap,
        },
        weather: g.w ? { dome: !!g.w.d, tempF: g.w.t, windMph: g.w.wd, precipPct: g.w.pp, precipType: g.w.ty, text: g.w.c } : undefined,
        rest: { away: g.ra, home: g.rh },
        availability: { away: avail(file, D, g.a), home: avail(file, D, g.h) },
        story: g.story, moveRead: g.read, betting: g.bets, next: g.next,
      });
    }
    for (const d of D.done || []) {
      // bowls done rows use team names (an/hn); playoff rows carry codes in a/h.
      const a = d.a ? key[file][d.a] || teamCode(d.an) : teamCode(d.an), h = d.h ? key[file][d.h] || teamCode(d.hn) : teamCode(d.hn);
      for (const [c, n] of [[a, d.an], [h, d.hn]]) if (!teams[c]) teams[c] = { code: c, name: n || c, short: n || c, abbr: c.length <= 4 ? undefined : abbrOf(n || c) };
      const [event, round] = (d.lab || '').split(' · ');
      const homePick = (d.pcov ?? 50) >= 50, overPick = (d.pover ?? 50) >= 50;
      const hm = d.sh - d.sa, pts = d.sh + d.sa;
      const spreadRes = grade(homePick ? hm + d.sp : -(hm + d.sp));
      results.push({
        id: `cfb-${seasonOf(d.ko)}-${d.id || slug(d.lab) + '-' + slug(a + '-' + h)}`, league: 'cfb', event, ...(round ? { round } : {}), kickoff: d.ko,
        away: a, home: h, awayScore: d.sa, homeScore: d.sh, lines: { spread: d.sp, total: d.tot },
        model: {
          margin: d.mu, total: d.tmu,
          spreadPick: { team: homePick ? h : a, line: homePick ? d.sp : -d.sp, chance: r1(Math.max(d.pcov ?? 50, 100 - (d.pcov ?? 50))) },
          totalPick: { side: overPick ? 'over' : 'under', line: d.tot, chance: r1(Math.max(d.pover ?? 50, 100 - (d.pover ?? 50))) },
        },
        grade: { spread: spreadRes, total: grade(overPick ? pts - d.tot : d.tot - pts) },
      });
    }
  };
  if (bowls) conv('bowls', bowls);
  if (cfp) conv('cfp', cfp);
  games.sort((a, b) => a.kickoff.localeCompare(b.kickoff));
  results.sort((a, b) => (a.kickoff || '').localeCompare(b.kickoff || ''));
  const updated = [bowls?.made, cfp?.made].filter(Boolean).map(isoFromMade).sort().pop();
  const file = {
    schema: 'btl/1', league: 'cfb', season: 2026, label: 'Bowls & Playoff', updated, sources: firstSentences((cfp || bowls).source, 2) || '',
    teams, games, props: [], results,
  };
  if (cfp?.sim) file.futures = Object.fromEntries(Object.entries(cfp.sim).map(([k, v]) => [k, { semi: v.semi, final: v.final, champ: v.champ }]));
  return file;
}

// College 'src' is a running log ("<latest>; prior: <older>…"); keep only the latest check.
function latestCheck(s) { if (!s) return undefined; const t = s.split(/;\s*prior:/i)[0].trim(); return t.length > 240 ? t.slice(0, 237) + '…' : t; }
function seasonOf(ko) { const d = new Date(ko); return d.getUTCMonth() < 6 ? d.getUTCFullYear() - 1 : d.getUTCFullYear(); }
// "Thu Dec 31, 6:54 PM ET" or "Tue Dec 22, 2026, 7:35 PM ET" -> ISO (ET is UTC-5 in season)
function isoFromMade(s) {
  if (!s) return new Date().toISOString();
  const m = /([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))?,? (\d{1,2}):(\d{2}) ?([AP]M)/.exec(s);
  if (!m) return new Date().toISOString();
  const mon = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3;
  let yr = m[3] ? +m[3] : (mon >= 6 ? 2026 : 2027);
  let hr = +m[4] % 12 + (m[6] === 'PM' ? 12 : 0);
  return new Date(Date.UTC(yr, mon, +m[2], hr + 5, +m[5])).toISOString();
}

fs.mkdirSync(out, { recursive: true });
for (const [name, fn] of [['nfl', nfl], ['cfb', cfb]]) {
  const f = fn();
  if (!f) { console.log(`${name}: no input files, skipped`); continue; }
  // Drop empty optional fields (null/undefined/"") so files stay small and match the schema; seed/rank may be null.
  const clean = (k, v) => (v === null && k !== 'seed' && k !== 'rank') || v === '' ? undefined : v;
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(f, clean, 1));
  console.log(`${name}: ${f.games.length} games, ${f.props.length} props, ${f.results.length} results, ${Object.keys(f.teams).length} teams`);
}
