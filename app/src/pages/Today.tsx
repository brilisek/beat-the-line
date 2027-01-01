import type { Game, LeagueFile, Prop } from '../types';
import { GameCard, bestPick } from '../components/GameCard';
import { PropRow } from '../components/Rows';
import { Empty, Loading, SectionHead } from '../components/ui';
import { dayLabel, etDay, started } from '../lib/data';
import { rating } from '../lib/format';

type Item = { f: LeagueFile; g: Game };

export function Today({ nfl, cfb }: { nfl?: LeagueFile; cfb?: LeagueFile }) {
  if (!nfl && !cfb) return <Loading />;
  const now = new Date();
  const all: Item[] = [...(nfl?.games.map(g => ({ f: nfl, g })) ?? []), ...(cfb?.games.map(g => ({ f: cfb, g })) ?? [])];

  // "Today" is the Eastern calendar day. If nothing is left to play today, show the next day with games.
  const today = etDay(now);
  const upcoming = all.filter(x => !started(x.g, now.getTime()));
  const days = [...new Set(upcoming.map(x => etDay(x.g.kickoff)))].sort();
  const day = upcoming.some(x => etDay(x.g.kickoff) === today) ? today : days[0];
  if (!day) return <Empty>No games left on the board. New lines appear as soon as they post.</Empty>;

  const onDay = (x: Item) => etDay(x.g.kickoff) === day;
  const byBest = (a: Item, b: Item) => bestPick(b.f, b.g).chance - bestPick(a.f, a.g).chance;
  const open = upcoming.filter(onDay).sort(byBest);
  const picks = open.filter(x => rating(bestPick(x.f, x.g).chance) !== 'Pass');
  const rest = open.filter(x => rating(bestPick(x.f, x.g).chance) === 'Pass');
  // Games from today that have kicked off (still waiting on a final), shown folded at the bottom.
  const live = all.filter(x => etDay(x.g.kickoff) === today && started(x.g, now.getTime()));
  const props: Prop[] = (nfl?.props ?? []).filter(p => {
    const g = nfl?.games.find(x => x.id === p.gameId);
    return g && onDay({ f: nfl!, g }) && !started(g, now.getTime()) && rating(p.chance) !== 'Pass';
  }).sort((a, b) => b.chance - a.chance);

  const count = (r: string) => picks.filter(x => rating(bestPick(x.f, x.g).chance) === r).length;
  const summary = ['Strong', 'Solid', 'Lean'].map(r => [r, count(r)] as const).filter(([, n]) => n).map(([r, n]) => `${n} ${r}`).join(' · ');

  return (
    <>
      <SectionHead
        title={dayLabel(day, now)}
        note={`${open.length} game${open.length === 1 ? '' : 's'} left to play${summary ? ` · ${summary}` : ''}${day !== today ? ' · nothing left today' : ''}`}
      />
      {picks.length ? <div className="gc-list">{picks.map(x => <GameCard key={x.g.id} file={x.f} game={x.g} />)}</div>
        : <Empty>No game clears the 55% bar {day === today ? 'today' : 'that day'}. Passing is a fine bet.</Empty>}

      {props.length > 0 && (
        <>
          <SectionHead title="Player props" />
          {props.map(p => <PropRow key={p.id} p={p} />)}
        </>
      )}

      {rest.length > 0 && (
        <details className="fold">
          <summary>{rest.length} more game{rest.length === 1 ? '' : 's'} with no strong pick</summary>
          <div className="gc-list">{rest.map(x => <GameCard key={x.g.id} file={x.f} game={x.g} />)}</div>
        </details>
      )}

      {live.length > 0 && (
        <details className="fold">
          <summary>{live.length} started today</summary>
          <p className="small mute">Picks lock at kickoff. These are graded after the final; use the Live tab for a halftime read.</p>
          <div className="gc-list">{live.map(x => <GameCard key={x.g.id} file={x.f} game={x.g} />)}</div>
        </details>
      )}
    </>
  );
}
