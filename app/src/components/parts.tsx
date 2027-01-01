// Small building blocks shared by every screen.
import type { League, Rating, Availability, Weather } from '../types';
import { BREAK_EVEN_110, line, pct, rating } from '../lib/format';

export function LeagueBadge({ league }: { league: League }) {
  return <span className={`badge badge-${league}`}>{league === 'nfl' ? 'NFL' : 'College'}</span>;
}

export function RatingTag({ value, chance }: { value?: Rating; chance?: number }) {
  const r = value ?? rating(chance ?? 0);
  return <span className={`tag tag-${r.toLowerCase()}`}>{r}</span>;
}

/** Chance a pick hits, with a tick at the −110 break-even. */
export function ChanceBar({ chance, label }: { chance: number; label?: string }) {
  const w = Math.max(0, Math.min(100, chance));
  return (
    <div className="chance" role="img" aria-label={`${label ?? 'Chance'} ${pct(chance)}; break-even ${BREAK_EVEN_110}%`}>
      <div className="chance-track"><div className={`chance-fill ${chance >= BREAK_EVEN_110 ? 'over-be' : ''}`} style={{ width: `${w}%` }} /><div className="chance-be" style={{ left: `${BREAK_EVEN_110}%` }} /></div>
      <span className="chance-num num">{pct(chance)}</span>
    </div>
  );
}

/** Opener → current line, with the direction relative to the model. */
export function LineMove({ open, now, dir, note, total }: { open?: number; now: number; dir?: 'toward' | 'away' | null; note?: string | null; total?: boolean }) {
  if (open == null || open === now) return <span className="move mute">No move{open != null ? ` from ${total ? open : line(open)}` : ''}</span>;
  const f = (x: number) => (total ? String(x) : line(x));
  return (
    <span className="move">
      <span><span className="num">{f(open)}</span> <span aria-hidden>→</span><span className="sr"> to </span> <b className="num">{f(now)}</b></span>
      {dir && <span className={`chip ${dir === 'toward' ? 'chip-good' : 'chip-bad'}`}>{dir === 'toward' ? 'Toward model' : 'Away from model'}</span>}
      {note && <span className="chip chip-warn">{note}</span>}
    </span>
  );
}

export function WeatherChip({ w }: { w?: Weather }) {
  if (!w) return null;
  if (w.dome) return <span className="chip">Indoors</span>;
  const bits = [w.tempF != null && `${w.tempF}°F`, w.windMph != null && `${w.windMph} mph wind`, (w.precipPct ?? 0) >= 30 && `${w.precipPct}% ${w.precipType ?? 'rain'}`].filter(Boolean);
  const rough = (w.windMph ?? 0) >= 15 || (w.precipPct ?? 0) >= 50 || (w.tempF ?? 60) <= 25;
  return <span className={`chip ${rough ? 'chip-warn' : ''}`}>{bits.join(' · ')}</span>;
}

export function AvailabilityList({ list }: { list: Availability[] }) {
  if (!list.length) return <p className="mute small">No notable absences.</p>;
  const sorted = [...list].sort((a, b) => b.cost - a.cost);
  return (
    <ul className="avail">
      {sorted.map(p => (
        <li key={p.player}><span className={`dot dot-${p.status.toLowerCase()}`} aria-hidden />{p.player}{p.pos && <span className="mute"> {p.pos}</span>} <span className="mute small">· {p.status}{p.cost >= 0.5 ? ` · ${p.cost} pts` : ''}</span></li>
      ))}
    </ul>
  );
}

export function StatTile({ k, v, s }: { k: string; v: string; s?: string }) {
  return <div className="tile"><div className="tile-k">{k}</div><div className="tile-v num">{v}</div>{s && <div className="tile-s">{s}</div>}</div>;
}
