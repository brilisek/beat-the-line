import { useCallback, useEffect, useState } from 'react';
import type { League, LeagueFile } from '../types';
import { RatingTag } from '../components/parts';
import { Empty, Segmented, SectionHead } from '../components/ui';
import { boxScore, scoreboard, type FeedGame } from '../lib/espn';
import { breakEven, fracLeft, homeCovers, homeWins, liveRating, over, overChance, project, propFinal, type LiveGame, type Projection } from '../lib/live';
import { abbr, line, marginText } from '../lib/format';
import { etDay, started } from '../lib/data';

const store = { get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };

export function Live({ nfl, cfb }: { nfl?: LeagueFile; cfb?: LeagueFile }) {
  const [league, setLeague] = useState<League>(() => store.get('live-league', 'nfl'));
  const [feed, setFeed] = useState<FeedGame[] | null>(null);
  const [feedDown, setFeedDown] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [game, setGame] = useState<LiveGame | null>(null);
  const file = league === 'nfl' ? nfl : cfb;

  const loadFeed = useCallback(async () => {
    try {
      const f = await scoreboard(league);
      setFeed(f); setFeedDown(false);
      setSel(s => s ?? (f.find(x => x.half) ?? f.find(x => x.state === 'in'))?.id ?? null);
    } catch { setFeedDown(true); }
  }, [league]);

  useEffect(() => { setFeed(null); setSel(null); setGame(null); store.set('live-league', league); loadFeed(); }, [league, loadFeed]);
  useEffect(() => { if (!feed?.some(x => x.state === 'in')) return; const t = setInterval(loadFeed, 60000); return () => clearInterval(t); }, [feed, loadFeed]);
  useEffect(() => { if (!sel) return; boxScore(league, sel, file).then(setGame).catch(() => setGame(null)); }, [sel, feed, league, file]);

  return (
    <>
      <SectionHead title="Live" note="Best at halftime: my projection for the final, and how the live lines look." />
      <Segmented label="League" value={league} options={[['nfl', 'NFL'], ['cfb', 'College']]} onChange={setLeague} />
      {feedDown ? <Manual league={league} file={file} onGame={setGame} />
        : !feed ? <Empty>Loading today's scores…</Empty>
        : !feed.length ? <Empty>No {league === 'nfl' ? 'NFL' : 'college'} games today.</Empty>
        : (
          <div className="chip-row">
            {[...feed].sort((a, b) => rank(a) - rank(b)).map(x => (
              <button key={x.id} aria-pressed={x.id === sel} onClick={() => setSel(x.id)}>
                <b>{x.away} {x.awayScore ?? ''} @ {x.home} {x.homeScore ?? ''}</b><span className="small">{x.status}</span>
              </button>
            ))}
          </div>
        )}
      {game && <GameView g={game} />}
    </>
  );
}
const rank = (x: FeedGame) => (x.half ? 0 : x.state === 'in' ? 1 : x.state === 'pre' ? 2 : 3);

/** When the live feed can't be reached (as inside Claude), type the score in. */
function Manual({ league, file, onGame }: { league: League; file?: LeagueFile; onGame: (g: LiveGame) => void }) {
  // Today's games, plus anything that kicked off in the last 6 hours (a late game past midnight).
  const games = (file?.games ?? []).filter(g => etDay(g.kickoff) === etDay(new Date()) || (started(g) && Date.now() - Date.parse(g.kickoff) < 6 * 3600e3));
  const [v, setV] = useState({ i: 0, as: '0', hs: '0', q: 'half', clk: '15:00', ay: '', hy: '' });
  useEffect(() => {
    const g = games[v.i]; if (!g || !file) return;
    const yp = (s: string) => { const m = /(\d+)\s*\/\s*(\d+)/.exec(s); return { yds: m ? +m[1] : 0, plays: m ? +m[2] : 0 }; };
    const half = v.q === 'half';
    onGame({ key: `${league}-m-${g.id}`, league, away: g.away, home: g.home, awayName: file.teams[g.away]?.short ?? g.away, homeName: file.teams[g.home]?.short ?? g.home,
      awayScore: +v.as || 0, homeScore: +v.hs || 0, period: half ? 2 : +v.q, clock: half ? '0:00' : v.clk, state: 'in', half, A: yp(v.ay), H: yp(v.hy), players: [], pre: { file, game: g } });
  }, [v, file]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!games.length) return <Empty>Live scores can't load here, and no game on the board has started today.</Empty>;
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => setV(x => ({ ...x, [k]: k === 'i' ? +e.target.value : e.target.value } as typeof v));
  return (
    <div className="card manual">
      <p className="small">Live scores can't load on this page, so type the score. On the installed app they fill in by themselves.</p>
      <div className="form-grid">
        <label><span>Game</span><select value={v.i} onChange={set('i')}>{games.map((g, i) => <option key={g.id} value={i}>{abbr(file!.teams[g.away])} @ {abbr(file!.teams[g.home])}</option>)}</select></label>
        <label><span>Away score</span><input inputMode="numeric" value={v.as} onChange={set('as')} /></label>
        <label><span>Home score</span><input inputMode="numeric" value={v.hs} onChange={set('hs')} /></label>
        <label><span>Quarter</span><select value={v.q} onChange={set('q')}><option value="half">Halftime</option><option value="1">1st</option><option value="2">2nd</option><option value="3">3rd</option><option value="4">4th</option></select></label>
        {v.q !== 'half' && <label><span>Clock</span><input value={v.clk} onChange={set('clk')} /></label>}
        <label><span>Away yards/plays</span><input placeholder="155/31" value={v.ay} onChange={set('ay')} /></label>
        <label><span>Home yards/plays</span><input placeholder="99/31" value={v.hy} onChange={set('hy')} /></label>
      </div>
    </div>
  );
}

function GameView({ g }: { g: LiveGame }) {
  const p = project(g, true), p0 = project(g, false);
  const f = fracLeft(g);
  const pre = g.pre?.game, file = g.pre?.file;
  const lead = p.margin >= 0 ? g.home : g.away;
  const hw = homeWins(p);
  return (
    <>
      <div className="scorebox">
        <div><div className="sb-team">{g.awayName}</div><div className="sb-n num">{g.awayScore}</div></div>
        <div className="sb-mid small">{g.half ? <b>Halftime</b> : g.state === 'post' ? <b>Final</b> : g.state === 'pre' ? 'Not started' : <>Q{g.period}<br />{g.clock}</>}</div>
        <div><div className="sb-team">{g.homeName}</div><div className="sb-n num">{g.homeScore}</div></div>
      </div>
      <p className="small mute center">{pre && file ? `Pregame: ${abbr(file.teams[g.home])} ${line(pre.lines.spread)}, total ${pre.lines.total} · model ${marginText(file, pre)}, ${pre.model.total.toFixed(1)}` : 'Not on the board, so this starts from an even game.'}</p>
      <div className="tiles">
        <div className="tile"><div className="tile-k">Projected final</div><div className="tile-v">{lead} by {Math.abs(p.margin).toFixed(1)}</div><div className="tile-s">Score alone: {p0.margin >= 0 ? g.home : g.away} by {Math.abs(p0.margin).toFixed(1)}</div></div>
        <div className="tile"><div className="tile-k">Projected total</div><div className="tile-v num">{p.total.toFixed(1)}</div><div className="tile-s">Score alone: {p0.total.toFixed(1)}</div></div>
        <div className="tile"><div className="tile-k">Win chance</div><div className="tile-v">{g.home} {hw.toFixed(0)}%</div><div className="tile-s">{g.away} {(100 - hw).toFixed(0)}%</div></div>
        {pre && <div className="tile"><div className="tile-k">Pregame bets now</div><div className="tile-v">{(() => { const c = homeCovers(p, pre.lines.spread); const homeFav = pre.lines.spread <= 0; return `${homeFav ? g.home : g.away} ${line(-Math.abs(pre.lines.spread))} ${(homeFav ? c : 100 - c).toFixed(0)}%`; })()}</div><div className="tile-s">Over {pre.lines.total}: {over(p, pre.lines.total).toFixed(0)}%</div></div>}
      </div>
      <Odds g={g} p={p} p0={p0} />
      <TeamStatsTable g={g} />
      {pre && file && file.props.some(x => x.gameId === pre.id) && <Props g={g} f={f} />}
      {g.players.length > 0 && <Players g={g} />}
      <p className="small mute">The rest of the game follows my pregame projection scaled to the time left, nudged 25% toward the yards-per-play gap (20% toward the pace for the total). It doesn't know who gets the ball next or about injuries during the game.</p>
    </>
  );
}

type OddsVals = Partial<Record<'hsL' | 'hsP' | 'asP' | 'ovL' | 'ovP' | 'unP' | 'hmP' | 'amP', string>>;
function Odds({ g, p, p0 }: { g: LiveGame; p: Projection; p0: Projection }) {
  const [v, setV] = useState<OddsVals>(() => store.get(`live-odds-${g.key}`, {}));
  useEffect(() => setV(store.get(`live-odds-${g.key}`, {})), [g.key]);
  const put = (k: keyof OddsVals) => (e: { target: { value: string } }) => setV(x => { const n = { ...x, [k]: e.target.value }; store.set(`live-odds-${g.key}`, n); return n; });
  const num = (k: keyof OddsVals) => (v[k] != null && v[k] !== '' && !isNaN(+v[k]!) ? +v[k]! : null);
  const hsL = num('hsL'), ovL = num('ovL');
  const rows: { lab: string; line?: JSX.Element | string; price: keyof OddsVals; a: number | null; b: number | null }[] = [
    { lab: `${g.home}`, line: <input aria-label="Home spread" inputMode="decimal" placeholder="−1.5" value={v.hsL ?? ''} onChange={put('hsL')} />, price: 'hsP', a: hsL == null ? null : homeCovers(p, hsL), b: hsL == null ? null : homeCovers(p0, hsL) },
    { lab: `${g.away}`, line: hsL == null ? '' : line(-hsL), price: 'asP', a: hsL == null ? null : 100 - homeCovers(p, hsL), b: hsL == null ? null : 100 - homeCovers(p0, hsL) },
    { lab: 'Over', line: <input aria-label="Total" inputMode="decimal" placeholder="40.5" value={v.ovL ?? ''} onChange={put('ovL')} />, price: 'ovP', a: ovL == null ? null : over(p, ovL), b: ovL == null ? null : over(p0, ovL) },
    { lab: 'Under', line: ovL == null ? '' : String(ovL), price: 'unP', a: ovL == null ? null : 100 - over(p, ovL), b: ovL == null ? null : 100 - over(p0, ovL) },
    { lab: `${g.home} win`, price: 'hmP', a: homeWins(p), b: homeWins(p0) },
    { lab: `${g.away} win`, price: 'amP', a: 100 - homeWins(p), b: 100 - homeWins(p0) },
  ];
  return (
    <>
      <SectionHead title="Compare your live odds" note="Type the live lines from Hard Rock. A bet rates above Pass only if it beats break-even on the score alone too." />
      <div className="scroll"><table className="tbl odds">
        <thead><tr><th>Bet</th><th className="num">Line</th><th className="num">Price</th><th className="num">Need · mine</th><th></th></tr></thead>
        <tbody>{rows.map(r => {
          const price = num(r.price);
          const be = price != null ? breakEven(price) : r.line !== undefined && r.a != null ? 52.4 : null;
          return (
            <tr key={r.lab}>
              <td>{r.lab}</td><td className="num">{r.line}</td>
              <td className="num"><input aria-label={`${r.lab} price`} inputMode="numeric" placeholder="−110" value={v[r.price] ?? ''} onChange={put(r.price)} /></td>
              <td className="num nw">{r.a != null ? <>{be != null ? <span className="mute">{be.toFixed(0)} · </span> : null}<b>{r.a.toFixed(0)}%</b></> : ''}</td>
              <td>{r.a != null && r.b != null && be != null ? <RatingTag value={liveRating(r.a, r.b, be)} /> : ''}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
    </>
  );
}

function TeamStatsTable({ g }: { g: LiveGame }) {
  const ypp = (s: LiveGame['A']) => (s.plays ? (s.yds / s.plays).toFixed(1) : '–');
  const rows: [string, unknown, unknown][] = [['Total yards', g.A.yds, g.H.yds], ['Plays', g.A.plays, g.H.plays], ['Yards per play', ypp(g.A), ypp(g.H)], ['Passing', g.A.pass, g.H.pass], ['Rushing', g.A.rush, g.H.rush], ['Third downs', g.A.third, g.H.third], ['Turnovers', g.A.to, g.H.to]];
  return (
    <>
      <SectionHead title="Team stats" />
      <table className="tbl"><thead><tr><th></th><th className="num">{g.away}</th><th className="num">{g.home}</th></tr></thead>
        <tbody>{rows.filter(r => r[1] != null && r[1] !== '').map(r => <tr key={r[0]}><td>{r[0]}</td><td className="num">{String(r[1])}</td><td className="num">{String(r[2])}</td></tr>)}</tbody></table>
    </>
  );
}

const STAT = { passing_yards: ['pass', 'passingYards', 70], rushing_yards: ['rush', 'rushingYards', 30], receiving_yards: ['rec', 'receivingYards', 28], receptions: ['rec', 'receptions', 2] } as const;
function Props({ g, f }: { g: LiveGame; f: number }) {
  const { file, game } = g.pre!;
  const find = (name: string) => { const n = name.replace(/\./g, '').toLowerCase(); return g.players.find(p => p.name.replace(/\./g, '').toLowerCase() === n); };
  return (
    <>
      <SectionHead title="Player props on the board" />
      {file.props.filter(x => x.gameId === game.id).map(pr => {
        const [grp, key, sd0] = STAT[pr.market];
        const pl = find(pr.player); const cur = pl && pl[grp] ? parseFloat(pl[grp]![key]) || 0 : 0;
        const fin = propFinal(cur, pr.projection, f);
        const oc = overChance(fin, pr.line, sd0, f, cur);
        const mine = pr.pick === 'over' ? oc : 100 - oc;
        return (
          <div className="row" key={pr.id}>
            <div className="row-main"><b>{pr.player}</b> <span className="small mute">{pr.team}</span>
              <div className="small">{pr.pick === 'over' ? 'Over' : 'Under'} {pr.line} {pr.market.replace('_', ' ')} · so far <b>{cur}</b> · projects {fin.toFixed(0)}</div></div>
            <span className="num"><b>{mine.toFixed(0)}%</b></span>
            <RatingTag chance={mine} />
          </div>
        );
      })}
    </>
  );
}

function Players({ g }: { g: LiveGame }) {
  const score = (p: LiveGame['players'][0]) => (+(p.pass?.passingYards ?? 0)) + 1.5 * (+(p.rush?.rushingYards ?? 0)) + 1.5 * (+(p.rec?.receivingYards ?? 0));
  const ps = [...g.players].filter(p => p.pass || p.rush || p.rec).sort((a, b) => (a.team === b.team ? score(b) - score(a) : a.team === g.away ? -1 : 1));
  return (
    <>
      <SectionHead title="Player stats" />
      <div className="scroll"><table className="tbl">
        <thead><tr><th>Player</th><th>Passing</th><th>Rushing</th><th>Receiving</th></tr></thead>
        <tbody>{ps.map(p => (
          <tr key={p.name}><td><b>{p.name}</b> <span className="mute small">{p.team}</span></td>
            <td>{p.pass ? `${p.pass['completions/passingAttempts'] ?? ''}, ${p.pass.passingYards} yds${+p.pass.passingTouchdowns ? `, ${p.pass.passingTouchdowns} TD` : ''}${+p.pass.interceptions ? `, ${p.pass.interceptions} INT` : ''}` : ''}</td>
            <td>{p.rush ? `${p.rush.rushingAttempts}-${p.rush.rushingYards}${+p.rush.rushingTouchdowns ? `, ${p.rush.rushingTouchdowns} TD` : ''}` : ''}</td>
            <td>{p.rec ? `${p.rec.receptions}-${p.rec.receivingYards}${+p.rec.receivingTouchdowns ? `, ${p.rec.receivingTouchdowns} TD` : ''}` : ''}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
