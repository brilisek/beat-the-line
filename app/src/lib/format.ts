import type { Game, LeagueFile, Rating, Team } from '../types';

/** One rating scale for every bet in the app, NFL and college alike.
 *  Based on the chance the pick hits; break-even at −110 is 52.4%.
 *  Change the cutoffs here and every card, list and tag follows. */
export const RATING_CUTOFFS: [Rating, number][] = [['Strong', 60], ['Solid', 57], ['Lean', 55]];
export function rating(chance: number): Rating {
  chance = Math.round(chance);   // rate what the viewer sees (54.6 shows as 55% and rates as 55%)
  for (const [r, min] of RATING_CUTOFFS) if (chance >= min) return r;
  return 'Pass';
}
export const BREAK_EVEN_110 = 52.4;

/** +3.5, −7, PK. Uses a true minus sign. */
export function line(x: number): string {
  if (x === 0) return 'PK';
  const s = Math.abs(x).toFixed(1).replace(/\.0$/, '');
  return (x > 0 ? '+' : '−') + s;
}
export const pct = (x: number, d = 0) => `${x.toFixed(d)}%`;
export const signed = (x: number, d = 1) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x).toFixed(d);

/** "Sat 4:30 PM" in the viewer's zone, or "Today 8:15 PM". */
export function kickoff(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = d.toDateString() === now.toDateString() ? 'Today' : d.toLocaleDateString([], { weekday: 'short' });
  return `${day} ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

/** Shortest label for a team: abbreviation, else a code of 4 letters or fewer, else the short name. */
export const abbr = (t: Team) => t.abbr || (t.code.length <= 4 ? t.code : t.short);
export const team = (f: LeagueFile, code: string): Team => f.teams[code] || { code, name: code, short: code };

/** The model's side pick as text: "JAX −6.5". */
export function spreadPickText(f: LeagueFile, g: Game): string {
  return `${team(f, g.model.spreadPick.team).short} ${line(g.model.spreadPick.line)}`;
}
/** Model margin as text: "JAX by 11.1". */
export function marginText(f: LeagueFile, g: Game): string {
  const m = g.model.margin;
  if (Math.abs(m) < 0.05) return 'Even';
  return `${team(f, m > 0 ? g.home : g.away).short} by ${Math.abs(m).toFixed(1)}`;
}

/** Did a spread move cross or land on 3 or 7 (the numbers games end on most)? */
export function keyNumberNote(open?: number, now?: number): string | null {
  if (open == null || now == null || open === now) return null;
  const lo = Math.min(Math.abs(open), Math.abs(now)), hi = Math.max(Math.abs(open), Math.abs(now));
  const crossed = [3, 7, 10].filter(k => lo < k && hi > k);
  if (crossed.length) return `Crossed ${crossed.join(' and ')}`;
  const landed = [3, 7].find(k => Math.abs(now) === k);
  return landed ? `Landed on ${landed}` : null;
}

/** Whether the line moved toward the model's number or away from it. */
export function moveDirection(g: Game): 'toward' | 'away' | null {
  const o = g.lines.spreadOpen, n = g.lines.spread;
  if (o == null || o === n) return null;
  const fair = -g.model.margin;            // the spread the model would set, home view
  return Math.abs(n - fair) < Math.abs(o - fair) ? 'toward' : 'away';
}
