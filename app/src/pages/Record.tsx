import { useState } from 'react';
import type { LeagueFile, Result } from '../types';
import { ResultRow } from '../components/Rows';
import { Empty, Loading, Segmented, SectionHead } from '../components/ui';

type Filter = 'all' | 'nfl' | 'cfb';
type Row = { f: LeagueFile; r: Result };
const BUCKETS: [string, number, number][] = [['50–53%', 0, 53], ['53–55%', 53, 55], ['55–57% (Lean)', 55, 57], ['57–60% (Solid)', 57, 60], ['60%+ (Strong)', 60, 101]];

function wl(rows: Row[], pick: (r: Result) => string | undefined = r => r.grade.spread) {
  const g = rows.map(x => pick(x.r)).filter(Boolean);
  const w = g.filter(x => x === 'W').length, l = g.filter(x => x === 'L').length, p = g.length - w - l;
  return { w, l, p, pct: w + l ? (100 * w) / (w + l) : null, text: `${w}-${l}${p ? `-${p}` : ''}` };
}
const pctText = (x: number | null) => (x == null ? '–' : `${x.toFixed(1)}%`);

export function Record({ nfl, cfb }: { nfl?: LeagueFile; cfb?: LeagueFile }) {
  const [filter, setFilter] = useState<Filter>('all');
  const [more, setMore] = useState(30);
  if (!nfl && !cfb) return <Loading />;
  const all: Row[] = [
    ...(filter !== 'cfb' && nfl ? nfl.results.map(r => ({ f: nfl, r })) : []),
    ...(filter !== 'nfl' && cfb ? cfb.results.map(r => ({ f: cfb, r })) : []),
  ];
  if (!all.length) return <Empty>No graded games yet.</Empty>;
  const sp = wl(all), strong = wl(all.filter(x => Math.round(x.r.model.spreadPick.chance) >= 55));
  const totals = wl(all, r => r.grade.total);
  const weeks = nfl && filter !== 'cfb' ? [...new Set(nfl.results.map(r => r.event))] : [];
  const newest = [...all].sort((a, b) => (b.r.kickoff ?? b.r.event).localeCompare(a.r.kickoff ?? a.r.event));
  // NFL rows carry no kickoff; order them by week number, after college rows that do.
  newest.sort((a, b) => (b.r.kickoff ? 1 : 0) - (a.r.kickoff ? 1 : 0) || weekNo(b.r.event) - weekNo(a.r.event));

  return (
    <>
      <SectionHead title="Record" note="The model's picks, graded against the closing line. Break-even at −110 is 52.4%." />
      <Segmented label="League" value={filter} options={[['all', 'All'], ['nfl', 'NFL'], ['cfb', 'College']]} onChange={f => { setFilter(f); setMore(30); }} />
      <div className="tiles">
        <div className="tile"><div className="tile-k">Spreads</div><div className="tile-v num">{sp.text}</div><div className="tile-s">{pctText(sp.pct)}</div></div>
        <div className="tile"><div className="tile-k">55%+ picks</div><div className="tile-v num">{strong.text}</div><div className="tile-s">{pctText(strong.pct)} · Lean or better</div></div>
        {totals.w + totals.l > 0 && <div className="tile"><div className="tile-k">Totals</div><div className="tile-v num">{totals.text}</div><div className="tile-s">{pctText(totals.pct)}{filter === 'nfl' ? '' : ' · college'}</div></div>}
      </div>

      <SectionHead title="By how sure the model was" note="If the ratings work, the win rate climbs down this table." />
      <table className="tbl">
        <thead><tr><th>Chance</th><th className="num">Record</th><th className="num">Win %</th><th style={{ width: '35%' }}></th></tr></thead>
        <tbody>{BUCKETS.map(([lab, lo, hi]) => {
          const b = wl(all.filter(x => { const c = x.r.model.spreadPick.chance; return c >= lo && c < hi; }));
          return <tr key={lab}><td>{lab}</td><td className="num">{b.text}</td><td className="num">{pctText(b.pct)}</td>
            <td><div className="bar"><div style={{ width: `${b.pct ?? 0}%` }} className={(b.pct ?? 0) >= 52.4 ? 'good' : ''} /><i style={{ left: '52.4%' }} /></div></td></tr>;
        })}</tbody>
      </table>

      {weeks.length > 0 && (
        <>
          <SectionHead title="NFL by week" />
          <table className="tbl">
            <tbody>{[...weeks].sort((a, b) => weekNo(b) - weekNo(a)).map(w => {
              const b = wl(nfl!.results.filter(r => r.event === w).map(r => ({ f: nfl!, r })));
              return <tr key={w}><td>{w}</td><td className="num">{b.text}</td><td className="num">{pctText(b.pct)}</td>
                <td style={{ width: '35%' }}><div className="bar"><div style={{ width: `${b.pct ?? 0}%` }} className={(b.pct ?? 0) >= 52.4 ? 'good' : ''} /><i style={{ left: '52.4%' }} /></div></td></tr>;
            })}</tbody>
          </table>
        </>
      )}

      <SectionHead title="Latest results" />
      {newest.slice(0, more).map(x => <ResultRow key={x.r.id} file={x.f} r={x.r} />)}
      {newest.length > more && <button onClick={() => setMore(m => m + 50)}>Show more ({newest.length - more} left)</button>}
      <p className="small mute">Your own bets against the model come with the private Me tab.</p>
    </>
  );
}
const weekNo = (e: string) => +(/\d+/.exec(e)?.[0] ?? 0);
