// Compact rows for props and graded results — same look in both leagues.
import type { LeagueFile, Prop, Result } from '../types';
import { line, rating, team } from '../lib/format';
import { ChanceBar, LeagueBadge, RatingTag } from './parts';

const MARKET: Record<Prop['market'], string> = {
  passing_yards: 'passing yards', rushing_yards: 'rushing yards', receiving_yards: 'receiving yards', receptions: 'receptions',
};

export function PropRow({ p }: { p: Prop }) {
  return (
    <div className="row prop">
      <div className="row-main">
        <b>{p.player}</b> <span className="mute small">{p.team}</span>
        <div className="small">{p.pick === 'over' ? 'Over' : 'Under'} {p.line} {MARKET[p.market]} <span className="mute">· projects {p.projection.toFixed(1)}{p.weatherAdj ? ` (weather ${p.weatherAdj > 0 ? '+' : ''}${p.weatherAdj.toFixed(0)}%)` : ''}</span></div>
      </div>
      <ChanceBar chance={p.chance} />
      <RatingTag value={rating(p.chance)} />
    </div>
  );
}

export function ResultRow({ file, r }: { file: LeagueFile; r: Result }) {
  const A = team(file, r.away), H = team(file, r.home), sp = r.model.spreadPick;
  return (
    <div className="row result">
      <span className={`grade grade-${r.grade.spread.toLowerCase()}`} aria-label={{ W: 'Won', L: 'Lost', P: 'Push' }[r.grade.spread]}>{r.grade.spread}</span>
      <div className="row-main">
        <div><LeagueBadge league={r.league} /> <span className="small mute">{r.event}{r.round ? ` · ${r.round}` : ''}</span></div>
        <div><span className="num">{A.short} {r.awayScore}, {H.short} {r.homeScore}</span></div>
        <div className="small mute">Model: {team(file, sp.team).short} {line(sp.line)} ({sp.chance.toFixed(0)}%){r.grade.total && r.model.totalPick ? ` · ${r.model.totalPick.side === 'over' ? 'Over' : 'Under'} ${r.model.totalPick.line}: ${r.grade.total}` : ''}</div>
      </div>
    </div>
  );
}
