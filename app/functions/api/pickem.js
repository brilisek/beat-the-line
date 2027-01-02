// NFL playoff pick'em for Beat the line (Cloudflare Worker + D1).
// Everyone picks the winner of every playoff game. Points per correct pick grow by round:
// Wild Card 1, Divisional 2, Conference 4, Super Bowl 8. Tiebreaker: Super Bowl total points.
// Picks lock at each game's kickoff (checked here, on the server). Nobody sees anyone else's pick
// for a game until it kicks off. "The model" plays too: its pick is the side the Beat the line
// model has winning (public data/nfl.json), or the betting favorite if the model has no number.
// No money moves through this app: it only keeps points.

export const PICKEM_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pk_games (id TEXT PRIMARY KEY, season INTEGER, round TEXT, away TEXT, home TEXT, away_name TEXT, home_name TEXT,
     kickoff TEXT, espn TEXT, status TEXT, away_score INTEGER, home_score INTEGER, winner TEXT, model_pick TEXT, model_src TEXT, line TEXT)`,
  `CREATE TABLE IF NOT EXISTS pk_picks (email TEXT, game_id TEXT, team TEXT, at TEXT, PRIMARY KEY (email, game_id))`,
  `CREATE TABLE IF NOT EXISTS pk_tb (email TEXT PRIMARY KEY, points INTEGER, at TEXT)`,
  `CREATE TABLE IF NOT EXISTS pk_meta (k TEXT PRIMARY KEY, v TEXT)`,
];
export const SEASON = 2026;                       // the 2026 season's playoffs, played Jan–Feb 2027
export const ROUNDS = [                           // ESPN postseason week → round
  { week: 1, round: 'WC', label: 'Wild Card', pts: 1 },
  { week: 2, round: 'DIV', label: 'Divisional', pts: 2 },
  { week: 3, round: 'CONF', label: 'Conference Championships', pts: 4 },
  { week: 5, round: 'SB', label: 'Super Bowl', pts: 8 },
];
const PTS = Object.fromEntries(ROUNDS.map(r => [r.round, r.pts]));
const NFL_MAP = { WSH: 'WAS', LAR: 'LA' };
const code = t => NFL_MAP[t?.abbreviation] || t?.abbreviation;

const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const err = (m, s = 400) => json({ error: m }, s);

async function meta(db, k) { return (await db.prepare('SELECT v FROM pk_meta WHERE k=?').bind(k).first())?.v ?? null; }
async function setMeta(db, k, v) { await db.prepare('INSERT INTO pk_meta (k,v) VALUES (?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, v).run(); }

/** The Beat the line model's winner for a matchup, from the app's public data file. */
async function modelPicks(env, origin) {
  try {
    const r = await env.ASSETS.fetch(new Request(`${origin}/data/nfl.json`));
    if (!r.ok) return {};
    const f = await r.json();
    const out = {};
    for (const g of f.games || []) out[`${g.away}@${g.home}`] = g.model.margin >= 0 ? g.home : g.away;
    return out;
  } catch { return {}; }
}

/** Pull the playoff schedule and scores from ESPN. Quietly does nothing if ESPN can't be reached. */
export async function syncPickem(db, env, origin) {
  const model = await modelPicks(env, origin);
  const now = Date.now();
  for (const R of ROUNDS) {
    let j;
    try {
      const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=3&week=${R.week}&dates=${SEASON}`);
      if (!r.ok) continue;
      j = await r.json();
    } catch { continue; }
    for (const e of j.events || []) {
      const c = e.competitions?.[0]; if (!c) continue;
      const H = c.competitors.find(x => x.homeAway === 'home'), A = c.competitors.find(x => x.homeAway === 'away');
      const a = code(A?.team), h = code(H?.team);
      if (!a || !h || a === 'TBD' || h === 'TBD' || /^(AFC|NFC)$/.test(a)) continue;   // matchup not set yet
      const st = c.status?.type || {};
      const state = st.completed ? 'post' : st.state === 'in' ? 'in' : 'pre';
      const as = A.score != null ? Number(A.score) : null, hs = H.score != null ? Number(H.score) : null;
      const winner = state === 'post' && as != null && hs != null && as !== hs ? (as > hs ? a : h) : null;
      const odds = c.odds?.[0];
      const line = odds?.details || null;                                   // e.g. "KC -3.5"
      const favAbbr = line ? NFL_MAP[line.split(' ')[0]] || line.split(' ')[0] : null;
      const ko = e.date;
      const prev = await db.prepare('SELECT model_pick, model_src FROM pk_games WHERE id=?').bind(`espn-${e.id}`).first();
      // The model's pick is set before kickoff and frozen after it.
      let mp = prev?.model_pick ?? null, msrc = prev?.model_src ?? null;
      if (Date.parse(ko) > now) {
        if (model[`${a}@${h}`]) { mp = model[`${a}@${h}`]; msrc = 'model'; }
        else if (favAbbr === a || favAbbr === h) { mp = favAbbr; msrc = 'favorite'; }
      }
      await db.prepare(`INSERT INTO pk_games (id,season,round,away,home,away_name,home_name,kickoff,espn,status,away_score,home_score,winner,model_pick,model_src,line)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET round=excluded.round, away=excluded.away, home=excluded.home,
        away_name=excluded.away_name, home_name=excluded.home_name, kickoff=excluded.kickoff, status=excluded.status, away_score=excluded.away_score,
        home_score=excluded.home_score, winner=excluded.winner, model_pick=excluded.model_pick, model_src=excluded.model_src, line=COALESCE(excluded.line, pk_games.line)`)
        .bind(`espn-${e.id}`, SEASON, R.round, a, h, A.team.shortDisplayName || A.team.displayName, H.team.shortDisplayName || H.team.displayName,
          ko, e.id, state, as, hs, winner, mp, msrc, line).run();
    }
  }
  await setMeta(db, 'synced_at', new Date().toISOString());
}

async function maybeSync(db, env, origin) {
  const last = Date.parse(await meta(db, 'synced_at') || 0) || 0;
  const live = await db.prepare(`SELECT COUNT(*) n FROM pk_games WHERE status!='post' AND kickoff < ?`).bind(new Date(Date.now() + 15 * 60e3).toISOString()).first();
  const every = live?.n ? 60e3 : 15 * 60e3;          // every minute while games are on, else every 15 minutes
  if (Date.now() - last > every) await syncPickem(db, env, origin);
}

const started = g => g.status !== 'pre' || Date.parse(g.kickoff) <= Date.now();

export async function pickem({ request, env, db, me, route, body, m, names }) {
  for (const q of PICKEM_SCHEMA) await db.prepare(q).run();
  const origin = new URL(request.url).origin;
  const sub = route[1] || '';

  if (m === 'POST' && sub === 'pick') {
    const g = await db.prepare('SELECT * FROM pk_games WHERE id=?').bind(String(body.game || '')).first();
    if (!g) return err('That game is not on the board.');
    if (started(g)) return err('This game has kicked off, so picks are locked.');
    const team = String(body.team || '');
    if (![g.away, g.home].includes(team)) return err('Pick one of the two teams.');
    await db.prepare('INSERT INTO pk_picks (email,game_id,team,at) VALUES (?,?,?,?) ON CONFLICT(email,game_id) DO UPDATE SET team=excluded.team, at=excluded.at')
      .bind(me.email, g.id, team, new Date().toISOString()).run();
    return json({ ok: true });
  }
  if (m === 'POST' && sub === 'tiebreak') {
    const sb = await db.prepare(`SELECT * FROM pk_games WHERE round='SB' LIMIT 1`).first();
    if (sb && started(sb)) return err('The Super Bowl has kicked off, so the tiebreaker is locked.');
    const pts = parseInt(body.points);
    if (!(pts >= 0 && pts <= 150)) return err('Enter the total points, 0 to 150.');
    await db.prepare('INSERT INTO pk_tb (email,points,at) VALUES (?,?,?) ON CONFLICT(email) DO UPDATE SET points=excluded.points, at=excluded.at').bind(me.email, pts, new Date().toISOString()).run();
    return json({ ok: true });
  }
  if (m === 'POST' && sub === 'sync') {
    if (!me.admin) return err('Only the commissioner can refresh the schedule.', 403);
    await syncPickem(db, env, origin);
    return json({ ok: true });
  }
  if (m === 'POST' && sub === 'game') {
    // Commissioner fallback if ESPN is down: add or fix a game by hand.
    if (!me.admin) return err('Only the commissioner can edit games.', 403);
    const rd = ROUNDS.find(r => r.round === body.round);
    if (!rd || !body.away || !body.home || !body.kickoff) return err('Enter round, both teams and kickoff.');
    const gid = String(body.id || `man-${rd.round}-${body.away}-${body.home}`).toLowerCase();
    const w = body.winner && [body.away, body.home].includes(body.winner) ? body.winner : null;
    await db.prepare(`INSERT INTO pk_games (id,season,round,away,home,away_name,home_name,kickoff,status,winner,model_pick,model_src,away_score,home_score)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET round=excluded.round, away=excluded.away, home=excluded.home, kickoff=excluded.kickoff,
      status=excluded.status, winner=excluded.winner, model_pick=COALESCE(excluded.model_pick, pk_games.model_pick), away_score=excluded.away_score, home_score=excluded.home_score`)
      .bind(gid, SEASON, rd.round, body.away, body.home, body.away_name || body.away, body.home_name || body.home, body.kickoff, w ? 'post' : 'pre', w,
        body.model_pick || null, body.model_pick ? 'manual' : null, body.away_score ?? null, body.home_score ?? null).run();
    return json({ ok: true, id: gid });
  }
  if (m === 'POST' && sub === 'delete-game') {
    if (!me.admin) return err('Only the commissioner can edit games.', 403);
    await db.prepare('DELETE FROM pk_games WHERE id=?').bind(String(body.id || '')).run();
    await db.prepare('DELETE FROM pk_picks WHERE game_id=?').bind(String(body.id || '')).run();
    return json({ ok: true });
  }
  if (m !== 'GET') return err('Not found', 404);

  await maybeSync(db, env, origin);
  const games = (await db.prepare('SELECT * FROM pk_games WHERE season=? ORDER BY kickoff').bind(SEASON).all()).results;
  const picks = (await db.prepare('SELECT p.email, p.game_id, p.team FROM pk_picks p').all()).results;
  const tbs = Object.fromEntries((await db.prepare('SELECT email, points FROM pk_tb').all()).results.map(r => [r.email, r.points]));
  const name = e => names[e] || e.split('@')[0];
  const byGame = {};
  for (const p of picks) (byGame[p.game_id] ??= []).push(p);

  const sb = games.find(g => g.round === 'SB');
  const sbTotal = sb?.winner && sb.away_score != null ? sb.away_score + sb.home_score : null;
  const board = {};
  const add = (key, nm, isModel) => (board[key] ??= { key, name: nm, model: !!isModel, points: 0, right: 0, graded: 0, picks: 0, tb: isModel ? null : tbs[key] ?? null });
  for (const g of games) {
    for (const p of byGame[g.id] || []) {
      const row = add(p.email, name(p.email)); row.picks++;
      if (g.winner) { row.graded++; if (p.team === g.winner) { row.right++; row.points += PTS[g.round]; } }
    }
    if (g.model_pick) {
      const row = add('model', 'The model', true); row.picks++;
      if (g.winner) { row.graded++; if (g.model_pick === g.winner) { row.right++; row.points += PTS[g.round]; } }
    }
  }
  const rows = Object.values(board).sort((a, b) => b.points - a.points || b.right - a.right ||
    (sbTotal != null ? Math.abs((a.tb ?? 999) - sbTotal) - Math.abs((b.tb ?? 999) - sbTotal) : 0) || a.name.localeCompare(b.name));

  return json({
    me: { email: me.email, admin: me.admin, name: names[me.email] || '' },
    rounds: ROUNDS, synced_at: await meta(db, 'synced_at'), sb_total: sbTotal, my_tb: tbs[me.email] ?? null,
    games: games.map(g => {
      const ps = byGame[g.id] || [];
      const open = !started(g);
      const mine = ps.find(p => p.email === me.email)?.team || null;
      return {
        id: g.id, round: g.round, pts: PTS[g.round], away: g.away, home: g.home, away_name: g.away_name, home_name: g.home_name, kickoff: g.kickoff,
        status: g.status, away_score: g.away_score, home_score: g.home_score, winner: g.winner, line: g.line, locked: !open, mine,
        // Before kickoff only the number of picks shows; after it, who took whom.
        total_picks: ps.length,
        split: open ? null : { [g.away]: ps.filter(p => p.team === g.away).map(p => name(p.email)), [g.home]: ps.filter(p => p.team === g.home).map(p => name(p.email)) },
        model_pick: g.model_pick, model_src: g.model_src,
      };
    }),
    leaderboard: rows.map(({ key, ...r }) => ({ ...r, me: key === me.email })),
  });
}
