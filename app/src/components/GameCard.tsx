// The one game card, NFL and college alike.
// Closed, it is two lines: the matchup and the best pick. Tap it to open three sections.
import { useState } from 'react';
import type { Game, LeagueFile } from '../types';
import { abbr, kickoff, line, marginText, moveDirection, keyNumberNote, rating, team } from '../lib/format';
import { AvailabilityList, ChanceBar, LeagueBadge, LineMove, RatingTag, WeatherChip } from './parts';

/** The model's stronger pick of the two (side or total). Lists sort by this. */
export function bestPick(file: LeagueFile, g: Game) {
  const sp = g.model.spreadPick, tp = g.model.totalPick;
  return sp.chance >= tp.chance
    ? { kind: 'spread' as const, text: `${team(file, sp.team).short} ${line(sp.line)}`, chance: sp.chance }
    : { kind: 'total' as const, text: `${tp.side === 'over' ? 'Over' : 'Under'} ${tp.line}`, chance: tp.chance };
}

type Tab = 'numbers' | 'line' | 'story';
const TABS: [Tab, string][] = [['numbers', 'Numbers'], ['line', 'Line & weather'], ['story', 'Story & injuries']];

export function GameCard({ file, game: g }: { file: LeagueFile; game: Game }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('numbers');
  const A = team(file, g.away), H = team(file, g.home);
  const best = bestPick(file, g);
  const r = rating(best.chance);
  const label = abbr;
  const favHome = g.lines.spread <= 0;
  const bodyId = `${g.id}-body`;

  return (
    <article className={`gc gc-${r.toLowerCase()} ${open ? 'is-open' : ''}`}>
      <button className="gc-sum" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(o => !o)}>
        <span className="gc-l1">
          <LeagueBadge league={g.league} />
          <b className="gc-teams">{label(A)} <span className="mute">@</span> {label(H)}</b>
          <span className="gc-when small mute">{kickoff(g.kickoff)}</span>
          <span className="gc-lines small num">{label(favHome ? H : A)} {line(-Math.abs(g.lines.spread))} · {g.lines.total}</span>
        </span>
        <span className="gc-l2">
          <RatingTag value={r} />
          <b className="gc-pick">{best.text}</b>
          <span className="gc-chance num">{best.chance.toFixed(0)}%</span>
          <span className="gc-chev" aria-hidden>▾</span>
        </span>
      </button>

      {open && (
        <div className="gc-body" id={bodyId}>
          <div className="seg-sm" role="tablist" aria-label="Game details">
            {TABS.map(([t, l]) => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{l}</button>)}
          </div>

          {tab === 'numbers' && (
            <div className="gc-sec" role="tabpanel">
              <p className="small mute">{g.round ? `${g.event} · ${g.round}` : g.event}{g.tv ? ` · ${g.tv}` : ''}{g.neutral ? ' · neutral site' : ''}</p>
              <p><span className="mute small">Model</span> <b>{marginText(file, g)}</b>, <b className="num">{g.model.total.toFixed(1)}</b> <span className="mute small">points</span></p>
              {[
                { t: `${team(file, g.model.spreadPick.team).short} ${line(g.model.spreadPick.line)}`, c: g.model.spreadPick.chance },
                { t: `${g.model.totalPick.side === 'over' ? 'Over' : 'Under'} ${g.model.totalPick.line}`, c: g.model.totalPick.chance },
              ].map(p => (
                <div className="pick" key={p.t}><span className="pick-label">{p.t}</span><RatingTag chance={p.c} /><ChanceBar chance={p.c} /></div>
              ))}
              <p className="small mute">{[A, H].map(t => `${t.short}${t.seed ? ` (#${t.seed} seed)` : t.rank ? ` (#${t.rank})` : ''}${t.record ? ` ${t.record}` : ''}`).join(' · ')}</p>
            </div>
          )}

          {tab === 'line' && (
            <div className="gc-sec" role="tabpanel">
              <div className="kv"><span className="mute">Spread ({label(H)})</span><LineMove open={g.lines.spreadOpen} now={g.lines.spread} dir={moveDirection(g)} note={keyNumberNote(g.lines.spreadOpen, g.lines.spread)} /></div>
              <div className="kv"><span className="mute">Total</span><LineMove open={g.lines.totalOpen} now={g.lines.total} total /></div>
              {g.moveRead && <p className="small">{g.moveRead}</p>}
              <div className="chips"><WeatherChip w={g.weather} />{g.qbs && <span className="chip">{g.qbs}</span>}</div>
              {g.weather?.text && !g.weather.dome && <p className="small mute">{g.weather.text}</p>}
            </div>
          )}

          {tab === 'story' && (
            <div className="gc-sec" role="tabpanel">
              {g.story ? <p className="small">{g.story}</p> : <p className="small mute">No storyline yet.</p>}
              {g.model.note && <p className="small"><b>News check:</b> {g.model.note}</p>}
              {g.availability && (
                <div className="avail-grid">
                  <div><h4>{A.short}</h4><AvailabilityList list={g.availability.away} /></div>
                  <div><h4>{H.short}</h4><AvailabilityList list={g.availability.home} /></div>
                </div>
              )}
              {g.betting && <p className="small mute">{g.betting}</p>}
              {g.next && <p className="small mute">{g.next}</p>}
            </div>
          )}
        </div>
      )}
    </article>
  );
}
