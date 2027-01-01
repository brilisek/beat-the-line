// Live scores and box scores from ESPN's public scoreboard feed (read in the viewer's browser).
import type { League, LeagueFile, Team } from '../types';
import type { LiveGame, PlayerLine, TeamStats } from './live';
import { etDay } from './data';

const BASE = 'https://site.api.espn.com/apis/site/v2/sports/football/';
const path = (l: League) => (l === 'nfl' ? 'nfl' : 'college-football');
const NFL_MAP: Record<string, string> = { WSH: 'WAS', LAR: 'LA' };

export interface FeedGame { id: string; away: string; home: string; awayScore?: string; homeScore?: string; status: string; state: 'pre' | 'in' | 'post'; half: boolean }

async function get(url: string) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const code = (l: League, t: any) => (l === 'nfl' ? NFL_MAP[t.abbreviation] || t.abbreviation : t.abbreviation);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const statusText = (st: any) => (st.type.name === 'STATUS_HALFTIME' ? 'Halftime' : st.type.state === 'in' ? `Q${st.period} ${st.displayClock}` : st.type.shortDetail || '');

export async function scoreboard(l: League): Promise<FeedGame[]> {
  const d = await get(`${BASE}${path(l)}/scoreboard?dates=${etDay(new Date()).replace(/-/g, '')}${l === 'cfb' ? '&groups=80&limit=300' : ''}`);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (d.events || []).map((ev: any) => {
    const c = ev.competitions[0], st = c.status;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const H = c.competitors.find((x: any) => x.homeAway === 'home'), A = c.competitors.find((x: any) => x.homeAway === 'away');
    return { id: ev.id, away: code(l, A.team), home: code(l, H.team), awayScore: A.score, homeScore: H.score, status: statusText(st), state: st.type.state, half: st.type.name === 'STATUS_HALFTIME' };
  });
}

const norm = (s = '') => s.toLowerCase().replace(/\(oh\)|\(ohio\)/g, 'ohio').replace(/&/g, 'and').replace(/\bstate\b/g, 'st').replace(/\bst\.?\b/g, 'st').replace(/[^a-z0-9]/g, '');

/** Find the pregame game on our board for an ESPN matchup. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function matchPregame(l: League, file: LeagueFile | undefined, A: any, H: any) {
  if (!file) return undefined;
  if (l === 'nfl') { const a = code(l, A), h = code(l, H); return file.games.find(g => g.away === a && g.home === h); }
  const same = (t: Team, e: any) => [e.location, e.displayName, e.shortDisplayName, e.abbreviation].some(x => x && [t.name, t.short, t.abbr, t.code].some(y => y && norm(x) === norm(y)));
  return file.games.find(g => same(file.teams[g.away], A) && same(file.teams[g.home], H));
}

export async function boxScore(l: League, id: string, file?: LeagueFile): Promise<LiveGame> {
  const s = await get(`${BASE}${path(l)}/summary?event=${id}`);
  const comp = s.header.competitions[0], st = comp.status;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const H = comp.competitors.find((x: any) => x.homeAway === 'home'), A = comp.competitors.find((x: any) => x.homeAway === 'away');
  const ts: Record<string, Record<string, string>> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (s.boxscore?.teams || []).forEach((t: any) => { const o: Record<string, string> = {}; (t.statistics || []).forEach((x: any) => (o[x.name] = x.displayValue)); ts[t.team.id] = o; });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const stats = (c: any): TeamStats => {
    const o = ts[c.team.id] || {};
    let plays = +o.totalOffensivePlays || 0;
    if (!plays) { const ca = /(\d+)[-/](\d+)/.exec(o.completionAttempts || ''); plays = (+o.rushingAttempts || 0) + (ca ? +ca[2] : 0); }
    return { yds: +o.totalYards || 0, plays, to: o.turnovers != null ? +o.turnovers : undefined, pass: o.netPassingYards, rush: o.rushingYards, fd: o.firstDowns, third: o.thirdDownEff, top: o.possessionTime };
  };
  const players: Record<string, PlayerLine> = {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (s.boxscore?.players || []).forEach((tp: any) => (tp.statistics || []).forEach((grp: any) => (grp.athletes || []).forEach((a: any) => {
    const nm = a.athlete.displayName, p = (players[nm] ??= { name: nm, team: code(l, tp.team) });
    const v: Record<string, string> = {}; (grp.keys || []).forEach((k: string, i: number) => (v[k] = a.stats[i]));
    if (grp.name === 'passing') p.pass = v; if (grp.name === 'rushing') p.rush = v; if (grp.name === 'receiving') p.rec = v;
  })));
  const pre = matchPregame(l, file, A.team, H.team);
  return {
    key: `${l}-${id}`, league: l, away: code(l, A.team), home: code(l, H.team), awayName: A.team.shortDisplayName || A.team.displayName, homeName: H.team.shortDisplayName || H.team.displayName,
    awayScore: +A.score || 0, homeScore: +H.score || 0, period: st.period, clock: st.displayClock, state: st.type.state, half: st.type.name === 'STATUS_HALFTIME',
    A: stats(A), H: stats(H), players: Object.values(players), pre: pre && file ? { file, game: pre } : undefined,
  };
}
