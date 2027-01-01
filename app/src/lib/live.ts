// In-game projection: the pregame model scaled to the time left, nudged by first-half stats.
import type { Game, League, LeagueFile } from '../types';
import { BREAK_EVEN_110, rating } from './format';

export interface TeamStats { yds: number; plays: number; to?: number; pass?: string; rush?: string; fd?: string; third?: string; top?: string }
export interface PlayerLine { name: string; team: string; pass?: Record<string, string>; rush?: Record<string, string>; rec?: Record<string, string> }
export interface LiveGame {
  key: string; league: League; away: string; home: string; awayName: string; homeName: string;
  awayScore: number; homeScore: number; period: number; clock: string; state: 'pre' | 'in' | 'post'; half: boolean;
  A: TeamStats; H: TeamStats; players: PlayerLine[]; pre?: { file: LeagueFile; game: Game };
}

const SD = { nfl: { m: 13.4, t: 13.5, yds: 650, ppy: 2.2 }, cfb: { m: 15.5, t: 15, yds: 800, ppy: 2.4 } };

/** Share of the game left, 0–1 (four 15-minute quarters; overtime counts as 0). */
export function fracLeft(g: Pick<LiveGame, 'state' | 'half' | 'period' | 'clock'>): number {
  if (g.state === 'post') return 0;
  if (g.state === 'pre') return 1;
  if (g.half) return 0.5;
  const m = /(\d+):(\d+)/.exec(g.clock || '0:00');
  const sec = m ? +m[1] * 60 + +m[2] : 0;
  const p = Math.min(g.period || 1, 4);
  return Math.max(0, Math.min(1, ((4 - p) * 900 + sec) / 3600));
}

export interface Projection { margin: number; total: number; sdM: number; sdT: number }
const ncdf = (x: number) => 0.5 * (1 + erf(x / Math.SQRT2));
function erf(x: number) { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + 0.3275911 * x); return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)); }

/** Projected final home margin and total. useStats=false gives the "score alone" version. */
export function project(g: LiveGame, useStats: boolean): Projection {
  const sd = SD[g.league];
  const f = fracLeft(g);
  const M = g.pre?.game.model.margin ?? 0, T = g.pre?.game.model.total ?? (g.league === 'nfl' ? 44 : 55);
  let muM = M * f, muT = T * f;
  if (useStats && g.A.plays > 5 && g.H.plays > 5 && f < 1) {
    const edge = g.H.yds / g.H.plays - g.A.yds / g.A.plays;      // yards-per-play gap, home minus away
    muM = 0.75 * muM + 0.25 * (edge * sd.ppy * f * 2);
    const pace = (g.A.yds + g.H.yds) / (1 - f) / sd.yds;
    muT = muT * (0.8 + 0.2 * Math.max(0.5, Math.min(1.6, pace)));
  }
  return { margin: g.homeScore - g.awayScore + muM, total: g.homeScore + g.awayScore + muT, sdM: Math.max(0.5, sd.m * Math.sqrt(f)), sdT: Math.max(0.5, sd.t * Math.sqrt(f)) };
}
export const homeCovers = (p: Projection, homeLine: number) => 100 * (1 - ncdf((-homeLine - p.margin) / p.sdM));
export const over = (p: Projection, total: number) => 100 * (1 - ncdf((total - p.total) / p.sdT));
export const homeWins = (p: Projection) => 100 * (1 - ncdf(-p.margin / p.sdM));

/** Player prop: stat so far plus the rest of the game, blending the pregame rate (65%) with his pace (35%). */
export function propFinal(cur: number, pregameProj: number, f: number) {
  if (f <= 0) return cur;
  const pace = f < 1 ? (cur / (1 - f)) * f : 0;
  return cur + (f < 1 ? 0.65 * pregameProj * f + 0.35 * pace : pregameProj);
}
export const overChance = (final: number, line: number, sd: number, f: number, cur: number) =>
  f <= 0 ? (cur > line ? 100 : 0) : 100 * (1 - ncdf((line - final) / Math.max(1, sd * Math.sqrt(f))));

/** Chance a price must beat to pay off, from American odds. */
export const breakEven = (odds: number) => (odds < 0 ? (100 * -odds) / (-odds + 100) : 10000 / (odds + 100));

/** Live rating on the app's one scale: the edge over break-even, read as if the bet were at −110.
 *  Counts only the weaker of the two projections, so a bet must hold up on the score alone too. */
export function liveRating(withStats: number, scoreOnly: number, be: number) {
  const edge = Math.min(withStats, scoreOnly) - be;
  return edge <= 0 ? 'Pass' : rating(BREAK_EVEN_110 + edge);
}
