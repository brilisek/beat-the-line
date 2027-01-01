import { useEffect, useState } from 'react';
import type { Game, League, LeagueFile } from '../types';

// One fetch per league per visit, shared by every screen.
const cache: Partial<Record<League, Promise<LeagueFile>>> = {};
export function loadLeague(l: League): Promise<LeagueFile> {
  return (cache[l] ??= fetch(`data/${l}.json`, { cache: 'no-cache' }).then(r => {
    if (!r.ok) throw new Error(`${l}.json: ${r.status}`);
    return r.json();
  }));
}

export function useLeagues(): { nfl?: LeagueFile; cfb?: LeagueFile; error?: string } {
  const [s, set] = useState<{ nfl?: LeagueFile; cfb?: LeagueFile; error?: string }>({});
  useEffect(() => {
    loadLeague('nfl').then(nfl => set(x => ({ ...x, nfl }))).catch(e => set(x => ({ ...x, error: String(e) })));
    loadLeague('cfb').then(cfb => set(x => ({ ...x, cfb }))).catch(e => set(x => ({ ...x, error: String(e) })));
  }, []);
  return s;
}

/** Calendar day in Eastern time, "2027-01-01" — the day a game "belongs" to. */
export const etDay = (d: Date | string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
export const dayLabel = (day: string, now = new Date()) => {
  if (day === etDay(now)) return 'Today';
  if (day === etDay(new Date(now.getTime() + 864e5))) return 'Tomorrow';
  return new Date(day + 'T12:00:00').toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
};

/** A game that has kicked off: its pick is locked and it waits for the refresh to grade it. */
export const started = (g: Game, now = Date.now()) => Date.parse(g.kickoff) <= now;

export const updatedText = (iso?: string) =>
  iso ? new Date(iso).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : '';
