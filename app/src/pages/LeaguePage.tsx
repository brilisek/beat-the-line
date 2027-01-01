// NFL and College screens: the same page, fed a different league file.
import { useState } from 'react';
import type { Game, LeagueFile } from '../types';
import { GameCard, bestPick } from '../components/GameCard';
import { PropRow, ResultRow } from '../components/Rows';
import { LineMove, RatingTag } from '../components/parts';
import { Empty, Loading, Segmented, SectionHead } from '../components/ui';
import { dayLabel, etDay, started, updatedText } from '../lib/data';
import { abbr, keyNumberNote, moveDirection, team } from '../lib/format';

type View = 'games' | 'props' | 'moves' | 'playoff' | 'results';

export function LeaguePage({ file }: { file?: LeagueFile }) {
  const [view, setView] = useState<View>('games');
  const [sort, setSort] = useState<'best' | 'time'>('best');
  if (!file) return <Loading />;
  const nfl = file.league === 'nfl';
  const now = Date.now();
  const games = file.games.filter(g => !started(g, now));
  const views: [View, string][] = [['games', 'Games'], ...(file.props.length ? [['props', 'Props'] as [View, string]] : []), ['moves', 'Line moves'],
    ...(file.futures ? [['playoff', 'Playoff'] as [View, string]] : []), ['results', 'Results']];

  return (
    <>
      <SectionHead title={nfl ? `NFL · ${file.label}` : `College · ${file.label}`} note={`Updated ${updatedText(file.updated)}`} />
      <Segmented label="View" value={view} options={views} onChange={setView} />

      {view === 'games' && (
        <>
          <div className="sort small">
            <span className="mute">Sort</span>
            <button aria-pressed={sort === 'best'} onClick={() => setSort('best')}>Best pick</button>
            <button aria-pressed={sort === 'time'} onClick={() => setSort('time')}>Kickoff</button>
          </div>
          {!games.length ? <Empty>No games left on this board.</Empty> : sort === 'best'
            ? <div className="gc-list">{[...games].sort((a, b) => bestPick(file, b).chance - bestPick(file, a).chance).map(g => <GameCard key={g.id} file={file} game={g} />)}</div>
            : byDay(games).map(([day, gs]) => (
              <div key={day}><h3 className="day">{dayLabel(day)}</h3><div className="gc-list">{gs.map(g => <GameCard key={g.id} file={file} game={g} />)}</div></div>
            ))}
        </>
      )}

      {view === 'props' && ([...file.props].sort((a, b) => b.chance - a.chance).map(p => <PropRow key={p.id} p={p} />))}

      {view === 'moves' && <Moves file={file} games={games} />}

      {view === 'playoff' && file.futures && <Playoff file={file} />}

      {view === 'results' && <Results file={file} />}
    </>
  );
}

function byDay(games: Game[]): [string, Game[]][] {
  const m = new Map<string, Game[]>();
  [...games].sort((a, b) => a.kickoff.localeCompare(b.kickoff)).forEach(g => { const d = etDay(g.kickoff); m.set(d, [...(m.get(d) ?? []), g]); });
  return [...m];
}

/** Biggest spread moves first, each with the plain-language read. */
function Moves({ file, games }: { file: LeagueFile; games: Game[] }) {
  const moved = games.map(g => ({ g, d: Math.abs((g.lines.spread ?? 0) - (g.lines.spreadOpen ?? g.lines.spread)) })).sort((a, b) => b.d - a.d);
  if (!moved.length) return <Empty>No games left on this board.</Empty>;
  return (
    <div className="moves-list">
      {moved.map(({ g, d }) => {
        const A = team(file, g.away), H = team(file, g.home);
        return (
          <div className="row move-row" key={g.id}>
            <div className="row-main">
              <b>{abbr(A)} @ {abbr(H)}</b> <span className="small mute">spread ({abbr(H)})</span>
              <div className="kv"><LineMove open={g.lines.spreadOpen} now={g.lines.spread} dir={moveDirection(g)} note={keyNumberNote(g.lines.spreadOpen, g.lines.spread)} /></div>
              <div className="kv"><span className="mute">Total</span> <LineMove open={g.lines.totalOpen} now={g.lines.total} total /></div>
              {g.moveRead && d > 0 && <Clamp text={g.moveRead} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Long text shown as three lines; tap to read it all. */
function Clamp({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  return <button className={`clamp small ${all ? 'all' : ''}`} aria-expanded={all} onClick={() => setAll(a => !a)}>{text}</button>;
}

function Playoff({ file }: { file: LeagueFile }) {
  const rows = Object.entries(file.futures!).sort((a, b) => (b[1].champ ?? 0) - (a[1].champ ?? 0));
  const alive = new Set(file.games.flatMap(g => [g.away, g.home]));
  return (
    <>
      <p className="small mute">Chance each team reaches each round and wins it all, simulated using current lines where posted and team ratings otherwise.</p>
      <div className="scroll">
        <table className="tbl">
          <thead><tr><th>Team</th><th className="num">Semis</th><th className="num">Final</th><th className="num">Title</th></tr></thead>
          <tbody>
            {rows.map(([code, f]) => {
              const t = team(file, code);
              return <tr key={code} className={f.champ === 0 ? 'out' : ''}><td><b>{t.short}</b>{t.seed ? <span className="mute small"> #{t.seed}</span> : null}{!alive.has(code) && (f.champ ?? 0) > 0 && (f.semi ?? 0) >= 100 ? <span className="mute small"> · in semis</span> : null}</td>
                <td className="num">{fmt(f.semi)}</td><td className="num">{fmt(f.final)}</td><td className="num"><b>{fmt(f.champ)}</b></td></tr>;
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
const fmt = (x?: number) => (x == null ? '–' : x >= 99.95 ? '✓' : x < 0.5 ? '<1%' : `${x.toFixed(0)}%`);

function Results({ file }: { file: LeagueFile }) {
  const rs = [...file.results].reverse();
  const w = rs.filter(r => r.grade.spread === 'W').length, l = rs.filter(r => r.grade.spread === 'L').length;
  const strong = rs.filter(r => r.model.spreadPick.chance >= 55);
  const sw = strong.filter(r => r.grade.spread === 'W').length, sl = strong.filter(r => r.grade.spread === 'L').length;
  return (
    <>
      <div className="tiles">
        <div className="tile"><div className="tile-k">Model spreads</div><div className="tile-v num">{w}-{l}</div><div className="tile-s">{w + l ? ((100 * w) / (w + l)).toFixed(1) : '–'}% · needs 52.4%</div></div>
        <div className="tile"><div className="tile-k">55%+ picks</div><div className="tile-v num">{sw}-{sl}</div><div className="tile-s">{sw + sl ? `${((100 * sw) / (sw + sl)).toFixed(1)}%` : 'none yet'} <RatingTag value="Lean" /> or better</div></div>
      </div>
      {rs.slice(0, 40).map(r => <ResultRow key={r.id} file={file} r={r} />)}
      {rs.length > 40 && <p className="small mute">Showing the latest 40 of {rs.length}. The full history moves to the Record tab.</p>}
    </>
  );
}
