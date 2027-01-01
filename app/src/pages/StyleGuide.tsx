import { useEffect, useState } from 'react';
import type { LeagueFile } from '../types';
import { GameCard, bestPick } from '../components/GameCard';
import { PropRow, ResultRow } from '../components/Rows';
import { ChanceBar, LeagueBadge, LineMove, RatingTag, StatTile, WeatherChip } from '../components/parts';
import { RATING_CUTOFFS } from '../lib/format';

const SWATCHES: [string, string][] = [
  ['--field', 'Field green · header, primary'], ['--accent', 'Accent · Strong, focus'], ['--good', 'Good · covered, toward'],
  ['--bad', 'Bad · lost, away'], ['--warn', 'Warning · questionable, key numbers'], ['--nfl', 'NFL badge'], ['--cfb', 'College badge'],
  ['--bg', 'Background'], ['--surface', 'Card'], ['--surface-2', 'Chip, track'], ['--line', 'Divider'], ['--ink', 'Text'], ['--mute', 'Secondary text'],
];

function record(f: LeagueFile) {
  const w = f.results.filter(r => r.grade.spread === 'W').length, l = f.results.filter(r => r.grade.spread === 'L').length;
  return { w, l, p: f.results.length - w - l, pct: w + l ? (100 * w) / (w + l) : 0 };
}

export function StyleGuide() {
  const [nfl, setNfl] = useState<LeagueFile | null>(null);
  const [cfb, setCfb] = useState<LeagueFile | null>(null);
  const [theme, setTheme] = useState<'auto' | 'light' | 'dark'>('auto');
  useEffect(() => {
    fetch('data/nfl.json').then(r => r.json()).then(setNfl);
    fetch('data/cfb.json').then(r => r.json()).then(setCfb);
  }, []);
  useEffect(() => { theme === 'auto' ? delete document.documentElement.dataset.theme : (document.documentElement.dataset.theme = theme); }, [theme]);

  // Every game, both leagues, strongest pick first — the same order the Today tab will use.
  const all = [...(nfl ? nfl.games.map(g => ({ f: nfl, g })) : []), ...(cfb ? cfb.games.map(g => ({ f: cfb, g })) : [])]
    .sort((a, b) => bestPick(b.f, b.g).chance - bestPick(a.f, a.g).chance);

  return (
    <>
      <header className="sg-head">
        <div className="wrap">
          <p className="small" style={{ opacity: .85, margin: 0 }}>Beat the line · step 1</p>
          <h1>Design system</h1>
          <p style={{ maxWidth: '60ch', opacity: .9 }}>The colors, type and building blocks every screen will share. Everything below uses this week's real data, drawn by the same components for NFL and college.</p>
          <div className="seg" role="group" aria-label="Theme">
            {(['auto', 'light', 'dark'] as const).map(t => <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}>{t === 'auto' ? 'Match phone' : t[0].toUpperCase() + t.slice(1)}</button>)}
          </div>
        </div>
      </header>

      <main className="wrap">
        <section className="sg">
          <h2>Game cards</h2>
          <p className="mute">Two lines per game: the matchup with the current line, then the model's best pick with its chance and rating. Strongest pick first; the colored edge marks Strong (orange) and Solid or Lean (green). Tap a game for the numbers, the line move and weather, or the story and injuries.</p>
          <div className="gc-list">
            {all.map(({ f, g }) => <GameCard key={g.id} file={f} game={g} />)}
          </div>
        </section>

        <section className="sg">
          <h2>Ratings</h2>
          <p className="mute">One scale for every bet, NFL or college, set by the chance the pick hits. Break-even at −110 is 52.4%.</p>
          <div className="rating-scale">
            {RATING_CUTOFFS.map(([r, min]) => <div key={r}><RatingTag value={r} /> <span className="small">{min}% or more</span></div>)}
            <div><RatingTag value="Pass" /> <span className="small">under {RATING_CUTOFFS[RATING_CUTOFFS.length - 1][1]}%</span></div>
          </div>
        </section>

        <section className="sg">
          <h2>Building blocks</h2>
          <div className="blocks">
            <div className="card"><h3>League badges</h3><p><LeagueBadge league="nfl" /> <LeagueBadge league="cfb" /></p><p className="small mute">The only visual difference between the leagues.</p></div>
            <div className="card"><h3>Chance bar</h3><ChanceBar chance={63.7} /><ChanceBar chance={50.8} /><p className="small mute">Green once it clears the break-even tick.</p></div>
            <div className="card"><h3>Line move</h3><p className="small"><LineMove open={-7} now={-10.5} dir="toward" note="Crossed 7 and 10" /></p><p className="small"><LineMove open={-7.5} now={-6.5} dir="away" /></p><p className="small"><LineMove open={44} now={44} total /></p></div>
            <div className="card"><h3>Weather</h3><p><WeatherChip w={{ dome: false, tempF: 28, windMph: 17 }} /> <WeatherChip w={{ dome: false, tempF: 62, windMph: 4 }} /> <WeatherChip w={{ dome: true }} /></p><p className="small mute">Amber when wind, cold or rain can matter.</p></div>
          </div>
          <div className="tiles">
            {nfl && (() => { const r = record(nfl); return <StatTile k="NFL spreads" v={`${r.w}-${r.l}${r.p ? `-${r.p}` : ''}`} s={`${r.pct.toFixed(1)}% · needs 52.4%`} />; })()}
            {cfb && (() => { const r = record(cfb); return <StatTile k="College spreads" v={`${r.w}-${r.l}${r.p ? `-${r.p}` : ''}`} s={`${r.pct.toFixed(1)}% · bowls and playoff`} />; })()}
            <StatTile k="Stat tile" v="$1,971" s="Big number, short label" />
          </div>
        </section>

        {nfl && nfl.props.length > 0 && (
          <section className="sg">
            <h2>Player props</h2>
            {nfl.props.map(p => <PropRow key={p.id} p={p} />)}
          </section>
        )}

        <section className="sg">
          <h2>Results</h2>
          {cfb && cfb.results.slice(-3).reverse().map(r => <ResultRow key={r.id} file={cfb} r={r} />)}
          {nfl && nfl.results.slice(-2).reverse().map(r => <ResultRow key={r.id} file={nfl} r={r} />)}
        </section>

        <section className="sg">
          <h2>Colors</h2>
          <div className="swatches">
            {SWATCHES.map(([v, label]) => <div key={v} className="sw"><span style={{ background: `var(${v})` }} /><div><code>{v}</code><div className="small mute">{label}</div></div></div>)}
          </div>
        </section>

        <section className="sg">
          <h2>Type</h2>
          <div className="type">
            <div><span className="t-d" style={{ fontSize: 'var(--t-3xl)' }}>JAX −6.5</span><span className="small mute">Barlow Condensed · numbers and headings</span></div>
            <div><span className="t-d" style={{ fontSize: 'var(--t-xl)' }}>Cotton Bowl · Quarterfinal</span></div>
            <div><span style={{ fontSize: 'var(--t-md)' }}>Inter for reading: storylines, line-move reads and notes stay at 16px on phones.</span></div>
            <div><span className="small mute">Inter 14px for secondary details and sources.</span></div>
          </div>
        </section>

        <p className="small mute" style={{ padding: 'var(--s5) 0 var(--s7)' }}>
          {nfl && <>NFL data: {nfl.label}, updated {new Date(nfl.updated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. </>}
          {cfb && <>College data updated {new Date(cfb.updated).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}. </>}
          Projections are estimates, not guarantees. If gambling stops being fun, call 1-800-GAMBLER or, in Florida, 888-ADMIT-IT.
        </p>
      </main>
    </>
  );
}
