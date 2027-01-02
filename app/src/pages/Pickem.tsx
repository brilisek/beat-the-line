import { useCallback, useEffect, useState } from 'react';
import { Empty, Segmented, SectionHead } from '../components/ui';

interface PkGame {
  id: string; round: string; pts: number; away: string; home: string; away_name: string; home_name: string; kickoff: string;
  status: 'pre' | 'in' | 'post'; away_score: number | null; home_score: number | null; winner: string | null; line: string | null;
  locked: boolean; mine: string | null; total_picks: number; split: Record<string, string[]> | null; model_pick: string | null; model_src: string | null;
}
interface PkRow { name: string; model: boolean; points: number; right: number; graded: number; picks: number; tb: number | null; me: boolean }
interface PkData {
  me: { email: string; admin: boolean; name: string }; rounds: { round: string; label: string; pts: number }[];
  synced_at: string | null; sb_total: number | null; my_tb: number | null; games: PkGame[]; leaderboard: PkRow[];
}

async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`api/${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const j = await r.json().catch(() => ({ error: `Error ${r.status}` }));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}
const when = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function Pickem() {
  const [d, setD] = useState<PkData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [view, setView] = useState<'picks' | 'standings'>('picks');
  const load = useCallback(() => api<PkData>('pickem').then(x => { setD(x); setError(null); }).catch(e => setError(String(e.message || e))), []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  const pick = async (g: PkGame, team: string) => {
    if (!d) return;
    setD({ ...d, games: d.games.map(x => (x.id === g.id ? { ...x, mine: team } : x)) });      // show it right away
    try { await api('pickem/pick', { game: g.id, team }); setNote(null); } catch (e) { setNote(String((e as Error).message)); }
    load();
  };

  if (error) return (
    <>
      <SectionHead title="Playoff pick'em" />
      <Empty>{/Failed to fetch|404|Not found|JSON/i.test(error) ? "Pick'em works in the signed-in app at beat-the-line.brian-lisek.workers.dev." : error}</Empty>
    </>
  );
  if (!d) return <Empty>Loading the playoff board…</Empty>;

  return (
    <>
      <SectionHead title="Playoff pick'em" note={`Pick the winner of every playoff game. Points per right pick: ${d.rounds.map(r => `${r.label} ${r.pts}`).join(', ')}. Picks lock at kickoff and stay hidden until then.`} />
      {!d.me.name && <NameBox onSaved={load} />}
      <Segmented label="View" value={view} options={[['picks', 'My picks'], ['standings', 'Standings']]} onChange={setView} />
      {note && <div className="empty small">{note}</div>}

      {view === 'picks' && (
        <>
          {!d.games.length && (
            <Empty>The playoff field is set after Week 18 (Sun Jan 10). The Wild Card games show up here by themselves once the matchups are known, and each later round appears as it's set.</Empty>
          )}
          {d.rounds.map(r => {
            const gs = d.games.filter(g => g.round === r.round);
            if (!gs.length) return null;
            return (
              <div key={r.round}>
                <h3 className="day">{r.label} <span className="small mute">· {r.pts} pt{r.pts > 1 ? 's' : ''} each</span></h3>
                <div className="gc-list">{gs.map(g => <GameRow key={g.id} g={g} onPick={pick} />)}</div>
                {r.round === 'SB' && <Tiebreak mine={d.my_tb} locked={gs[0].locked} total={d.sb_total} onSaved={load} />}
              </div>
            );
          })}
          {d.me.admin && <Admin onDone={load} syncedAt={d.synced_at} />}
        </>
      )}

      {view === 'standings' && <Standings rows={d.leaderboard} sbTotal={d.sb_total} />}
      <p className="small mute">Points only. No money goes through the app. "The model" picks whichever team the Beat the line model has winning, or the betting favorite when the model has no number for the game.</p>
    </>
  );
}

function GameRow({ g, onPick }: { g: PkGame; onPick: (g: PkGame, t: string) => void }) {
  const side = (t: string, nm: string, score: number | null) => {
    const picked = g.mine === t, won = g.winner === t, lost = g.winner && g.winner !== t;
    return (
      <button className={`pk-side ${picked ? 'on' : ''} ${won ? 'won' : ''} ${lost ? 'lost' : ''}`} disabled={g.locked} aria-pressed={picked} onClick={() => onPick(g, t)}>
        <b>{t}</b>{nm && nm !== t && <span className="small">{nm}</span>}
        {score != null && g.status !== 'pre' && <span className="pk-score num">{score}</span>}
        {picked && <span className="pk-mark" aria-hidden>{g.winner ? (won ? '✓' : '✗') : '●'}</span>}
      </button>
    );
  };
  const result = g.winner ? (g.mine ? (g.mine === g.winner ? `Right: +${g.pts}` : 'Missed') : 'No pick') : g.status === 'in' ? 'In progress' : g.locked ? 'Locked' : g.mine ? 'Saved, change any time before kickoff' : 'Pick a team';
  return (
    <div className="gc pk-game">
      <div className="pk-meta small mute">
        <span>{when(g.kickoff)}{g.line ? ` · ${g.line}` : ''}</span>
        <span>{g.model_pick ? `Model: ${g.model_pick}${g.model_src === 'favorite' ? ' (favorite)' : ''}` : ''}</span>
      </div>
      <div className="pk-sides">{side(g.away, g.away_name, g.away_score)}<span className="mute small">@</span>{side(g.home, g.home_name, g.home_score)}</div>
      <div className="pk-meta small"><span className={g.winner && g.mine === g.winner ? 'pos' : ''}>{g.locked ? '🔒 ' : ''}{result}</span>
        <span className="mute">{g.split ? `${g.away} ${g.split[g.away].length} · ${g.home} ${g.split[g.home].length}` : `${g.total_picks} pick${g.total_picks === 1 ? '' : 's'} in`}</span></div>
      {g.split && (g.split[g.away].length + g.split[g.home].length > 0) && (
        <details className="more"><summary>Who picked whom</summary>
          <p className="small"><b>{g.away}:</b> {g.split[g.away].join(', ') || 'nobody'}<br /><b>{g.home}:</b> {g.split[g.home].join(', ') || 'nobody'}</p>
        </details>
      )}
    </div>
  );
}

function Tiebreak({ mine, locked, total, onSaved }: { mine: number | null; locked: boolean; total: number | null; onSaved: () => void }) {
  const [v, setV] = useState(mine != null ? String(mine) : '');
  const [msg, setMsg] = useState('');
  return (
    <div className="card pk-tb">
      <label><span className="small"><b>Tiebreaker:</b> total points in the Super Bowl{total != null ? ` (actual: ${total})` : ''}</span>
        <span className="pk-tb-row"><input inputMode="numeric" value={v} disabled={locked} onChange={e => setV(e.target.value)} placeholder="e.g. 47" />
          <button disabled={locked} onClick={() => api('pickem/tiebreak', { points: v }).then(() => { setMsg('Saved'); onSaved(); }).catch(e => setMsg(e.message))}>Save</button></span></label>
      {msg && <span className="small mute">{msg}</span>}
    </div>
  );
}

function Standings({ rows, sbTotal }: { rows: PkRow[]; sbTotal: number | null }) {
  if (!rows.length) return <Empty>Standings appear once people start picking.</Empty>;
  let rank = 0, prev = -1;
  return (
    <div className="scroll"><table className="tbl">
      <thead><tr><th>#</th><th>Player</th><th className="num">Points</th><th className="num">Right</th><th className="num">Tiebreak</th></tr></thead>
      <tbody>{rows.map((r, i) => {
        if (r.points !== prev) { rank = i + 1; prev = r.points; }
        return (
          <tr key={r.name + i} className={r.me ? 'pk-me' : ''}>
            <td>{rank}</td><td>{r.model ? <><b>The model</b> <span className="chip">computer</span></> : <>{r.name}{r.me ? <span className="mute small"> (you)</span> : null}</>}</td>
            <td className="num"><b>{r.points}</b></td><td className="num">{r.right}/{r.graded}</td>
            <td className="num">{r.tb ?? '–'}{sbTotal != null && r.tb != null ? <span className="mute small"> ({Math.abs(r.tb - sbTotal)} off)</span> : null}</td>
          </tr>
        );
      })}</tbody>
    </table></div>
  );
}

function NameBox({ onSaved }: { onSaved: () => void }) {
  const [v, setV] = useState('');
  const [msg, setMsg] = useState('');
  return (
    <div className="card pk-tb">
      <label><span className="small"><b>Your name on the standings</b> (the same name shows in Squares)</span>
        <span className="pk-tb-row"><input value={v} onChange={e => setV(e.target.value)} placeholder="e.g. Brian" maxLength={24} />
          <button onClick={() => api('me', { name: v }).then(onSaved).catch(e => setMsg(e.message))}>Save</button></span></label>
      {msg && <span className="small mute">{msg}</span>}
    </div>
  );
}

function Admin({ onDone, syncedAt }: { onDone: () => void; syncedAt: string | null }) {
  const [f, setF] = useState({ round: 'WC', away: '', home: '', kickoff: '' });
  const [msg, setMsg] = useState('');
  const go = (p: Promise<unknown>, ok: string) => p.then(() => { setMsg(ok); onDone(); }).catch(e => setMsg(e.message));
  return (
    <details className="fold">
      <summary>Commissioner tools</summary>
      <p className="small mute">Games and scores come from ESPN on their own{syncedAt ? ` (last check ${new Date(syncedAt).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })})` : ''}. Use these only if something looks wrong.</p>
      <button onClick={() => go(api('pickem/sync', {}), 'Checked ESPN.')}>Check ESPN now</button>
      <p className="small" style={{ marginTop: 12 }}><b>Add a game by hand</b> (if ESPN is down)</p>
      <div className="form-grid">
        <label><span>Round</span><select value={f.round} onChange={e => setF({ ...f, round: e.target.value })}><option value="WC">Wild Card</option><option value="DIV">Divisional</option><option value="CONF">Conference</option><option value="SB">Super Bowl</option></select></label>
        <label><span>Away (e.g. BUF)</span><input value={f.away} onChange={e => setF({ ...f, away: e.target.value.toUpperCase() })} /></label>
        <label><span>Home (e.g. JAX)</span><input value={f.home} onChange={e => setF({ ...f, home: e.target.value.toUpperCase() })} /></label>
        <label><span>Kickoff</span><input type="datetime-local" value={f.kickoff} onChange={e => setF({ ...f, kickoff: e.target.value })} /></label>
      </div>
      <button style={{ marginTop: 8 }} onClick={() => go(api('pickem/game', { ...f, kickoff: f.kickoff ? new Date(f.kickoff).toISOString() : '' }), 'Game added.')}>Add game</button>
      {msg && <p className="small mute">{msg}</p>}
    </details>
  );
}
