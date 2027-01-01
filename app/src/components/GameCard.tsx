// The one game card. NFL and college games render through exactly this component.
import type { Game, LeagueFile } from '../types';
import { kickoff, line, marginText, moveDirection, keyNumberNote, rating, team } from '../lib/format';
import { AvailabilityList, ChanceBar, LeagueBadge, LineMove, RatingTag, WeatherChip } from './parts';

export function GameCard({ file, game: g }: { file: LeagueFile; game: Game }) {
  const A = team(file, g.away), H = team(file, g.home);
  const sp = g.model.spreadPick, tp = g.model.totalPick;
  const spR = rating(sp.chance), tpR = rating(tp.chance);
  const best = Math.max(sp.chance, tp.chance);
  const meta = [g.round ? `${g.event} · ${g.round}` : g.event, kickoff(g.kickoff), g.tv].filter(Boolean).join(' · ');

  return (
    <article className={`card game ${best >= 55 ? 'is-lead' : ''}`} aria-label={`${A.name} at ${H.name}`}>
      <header className="game-head">
        <LeagueBadge league={g.league} />
        <span className="game-meta small mute">{meta}</span>
      </header>

      <div className="matchup">
        {[{ t: A, side: 'away', ln: -g.lines.spread }, { t: H, side: 'home', ln: g.lines.spread }].map(({ t, side, ln }) => (
          <div className="team-row" key={side}>
            <span className="team-code">{t.code.length <= 4 ? t.code : t.short}</span>
            <span className="team-name">{t.short.toUpperCase() === t.code ? null : t.short}{t.seed ? <span className="mute small"> #{t.seed} seed</span> : t.rank ? <span className="mute small"> #{t.rank}</span> : null}{t.record && <span className="mute small"> · {t.record}</span>}</span>
            <span className="team-line num">{line(ln)}</span>
          </div>
        ))}
        <div className="total-row small mute">{g.neutral ? 'Neutral site · ' : ''}Total <b className="num">{g.lines.total}</b></div>
      </div>

      <div className="model">
        <div className="model-proj"><span className="mute small">Model</span> <b>{marginText(file, g)}</b> <span className="mute">·</span> <b className="num">{g.model.total.toFixed(1)}</b> <span className="mute small">pts</span></div>
        <div className="pick">
          <span className="pick-label">{team(file, sp.team).short} {line(sp.line)}</span>
          <ChanceBar chance={sp.chance} label="Cover chance" />
          <RatingTag value={spR} />
        </div>
        <div className="pick">
          <span className="pick-label">{tp.side === 'over' ? 'Over' : 'Under'} {tp.line}</span>
          <ChanceBar chance={tp.chance} label={`${tp.side} chance`} />
          <RatingTag value={tpR} />
        </div>
      </div>

      <div className="moves small">
        <div><span className="mute">Spread ({H.code.length <= 4 ? H.code : H.short})</span> <LineMove open={g.lines.spreadOpen} now={g.lines.spread} dir={moveDirection(g)} note={keyNumberNote(g.lines.spreadOpen, g.lines.spread)} /></div>
        <div><span className="mute">Total</span> <LineMove open={g.lines.totalOpen} now={g.lines.total} total /></div>
        <div className="chips"><WeatherChip w={g.weather} />{g.qbs && <span className="chip">{g.qbs}</span>}</div>
      </div>

      {(g.story || g.moveRead || g.model.note || g.availability) && (
        <details className="more">
          <summary>Story, line move and injuries</summary>
          {g.story && <p>{g.story}</p>}
          {g.moveRead && <p><b>Line move:</b> {g.moveRead}</p>}
          {g.model.note && <p><b>News check:</b> {g.model.note}</p>}
          {g.betting && <p className="small mute">{g.betting}</p>}
          {g.availability && (
            <div className="avail-grid">
              <div><h4>{A.short}</h4><AvailabilityList list={g.availability.away} /></div>
              <div><h4>{H.short}</h4><AvailabilityList list={g.availability.home} /></div>
            </div>
          )}
          {g.next && <p className="small mute">{g.next}</p>}
        </details>
      )}
    </article>
  );
}
