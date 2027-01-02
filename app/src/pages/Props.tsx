import { useCallback, useEffect, useState } from 'react';
import { Empty, Segmented, SectionHead } from '../components/ui';

interface Q { id: string; ord: number; text: string; kind: string; options: string[]; line: number | null; pts: number; answer: string | null; mine: string | null; count: number; split: Record<string, number> | null }
interface Row { name: string; points?: number; right?: number; graded?: number; answered: number; tb?: number | null; me: boolean }
interface Data {
  me: { email: string; admin: boolean }; suggest: { away: string; home: string; kickoff: string } | null;
  sheet: { title: string; away: string; home: string; kickoff: string; final: boolean; synced_at: string | null } | null;
  locked?: boolean; my_tb?: number | null; total?: number | null; questions?: Q[]; standings?: Row[]; players?: number;
}
async function api<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(`api/${path}`, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : { cache: 'no-store' });
  const j = await r.json().catch(() => ({ error: `Error ${r.status}` }));
  if (!r.ok) throw new Error(j.error || `Error ${r.status}`);
  return j as T;
}
const when = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const AUTO: Record<string, string> = { first_score: 'ESPN', half_leader: 'ESPN', tds: 'ESPN', max30: 'ESPN', ot: 'ESPN', total: 'ESPN', margin: 'ESPN', winner: 'ESPN' };
const lineText = (q: Q) => (q.line != null && !q.text.includes(String(q.line)) ? ` (${q.line})` : '');

export function Props() {
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [view, setView] = useState<'sheet' | 'standings'>('sheet');
  const load = useCallback(() => api<Data>('props').then(x => { setD(x); setError(null); }).catch(e => setError(String(e.message || e))), []);
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t); }, [load]);

  if (error) return <><SectionHead title="Super Bowl prop sheet" /><Empty>{/Failed to fetch|404|JSON/i.test(error) ? 'The prop sheet works in the signed-in app at beat-the-line.brian-lisek.workers.dev.' : error}</Empty></>;
  if (!d) return <Empty>Loading the prop sheet…</Empty>;
  if (!d.sheet) return (
    <>
      <SectionHead title="Super Bowl prop sheet" />
      <Empty>The commissioner opens the sheet once the Super Bowl matchup is set (after the Conference Championships). Check back then.</Empty>
      {d.me.admin && <Create suggest={d.suggest} onDone={load} />}
    </>
  );
  const s = d.sheet, qs = d.questions ?? [];
  const answer = async (q: Q, choice: string) => {
    setD({ ...d, questions: qs.map(x => (x.id === q.id ? { ...x, mine: choice } : x)) });
    try { await api('props/answer', { q: q.id, choice }); setNote(null); } catch (e) { setNote((e as Error).message); }
    load();
  };
  const done = qs.filter(q => q.mine).length;
  const maxPts = qs.reduce((a, q) => a + q.pts, 0);

  return (
    <>
      <SectionHead title={s.title} note={`${s.away} vs ${s.home} · kickoff ${when(s.kickoff)}. ${d.locked ? 'Answers are locked.' : `Answer by kickoff; you can change answers until then. You've answered ${done} of ${qs.length}.`} ${maxPts} points possible.`} />
      <Segmented label="View" value={view} options={[['sheet', 'My sheet'], ['standings', 'Standings']]} onChange={setView} />
      {note && <div className="empty small">{note}</div>}

      {view === 'sheet' && (
        <div className="gc-list">
          {qs.map(q => (
            <div className="gc pr-q" key={q.id}>
              <div className="pk-meta small mute"><span>#{q.ord} · {q.pts} pt{q.pts > 1 ? 's' : ''}{AUTO[q.kind] ? ' · graded by ESPN' : ''}</span><span>{d.locked ? '' : `${q.count} answered`}</span></div>
              <b className="pr-text">{q.text}{lineText(q)}</b>
              <div className="pr-opts">
                {q.options.map(o => {
                  const on = q.mine === o, right = q.answer === o, wrong = q.answer && on && !right;
                  return (
                    <button key={o} className={`pr-opt ${on ? 'on' : ''} ${right ? 'right' : ''} ${wrong ? 'wrong' : ''}`} disabled={!!d.locked} aria-pressed={on} onClick={() => answer(q, o)}>
                      {o}{right ? ' ✓' : wrong ? ' ✗' : ''}{q.split ? <span className="small mute"> · {q.split[o] ?? 0}</span> : null}
                    </button>
                  );
                })}
              </div>
              {d.me.admin && d.locked && <Grade q={q} onDone={load} />}
            </div>
          ))}
          <Tiebreak mine={d.my_tb ?? null} locked={!!d.locked} total={d.total ?? null} onSaved={load} />
        </div>
      )}

      {view === 'standings' && <Standings d={d} />}
      {d.me.admin && <AdminProps d={d} onDone={load} />}
      <p className="small mute">Points only. No money goes through the app. Questions marked "graded by ESPN" grade themselves during or after the game; the commissioner marks the rest.</p>
    </>
  );
}

function Standings({ d }: { d: Data }) {
  const rows = d.standings ?? [];
  if (!rows.length) return <Empty>Standings appear once people answer.</Empty>;
  if (!d.locked) return (
    <div className="scroll"><table className="tbl"><thead><tr><th>Player</th><th className="num">Answered</th></tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className={r.me ? 'pk-me' : ''}><td>{r.name}{r.me ? <span className="mute small"> (you)</span> : null}</td><td className="num">{r.answered}/{d.questions?.length}</td></tr>)}</tbody></table>
      <p className="small mute">Scores show once the game kicks off.</p></div>
  );
  let rank = 0, prev = -1;
  return (
    <div className="scroll"><table className="tbl">
      <thead><tr><th>#</th><th>Player</th><th className="num">Points</th><th className="num">Right</th><th className="num">Tiebreak</th></tr></thead>
      <tbody>{rows.map((r, i) => {
        if (r.points !== prev) { rank = i + 1; prev = r.points ?? 0; }
        return <tr key={i} className={r.me ? 'pk-me' : ''}><td>{rank}</td><td>{r.name}{r.me ? <span className="mute small"> (you)</span> : null}</td>
          <td className="num"><b>{r.points}</b></td><td className="num">{r.right}/{r.graded}</td>
          <td className="num">{r.tb ?? '–'}{d.total != null && r.tb != null ? <span className="mute small"> ({Math.abs(r.tb - d.total)} off)</span> : null}</td></tr>;
      })}</tbody>
    </table></div>
  );
}

function Tiebreak({ mine, locked, total, onSaved }: { mine: number | null; locked: boolean; total: number | null; onSaved: () => void }) {
  const [v, setV] = useState(mine != null ? String(mine) : '');
  const [msg, setMsg] = useState('');
  return (
    <div className="card pk-tb">
      <label><span className="small"><b>Tiebreaker:</b> total points in the game{total != null ? ` (actual: ${total})` : ''}</span>
        <span className="pk-tb-row"><input inputMode="numeric" value={v} disabled={locked} onChange={e => setV(e.target.value)} placeholder="e.g. 47" />
          <button disabled={locked} onClick={() => api('props/tiebreak', { points: v }).then(() => { setMsg('Saved'); onSaved(); }).catch(e => setMsg(e.message))}>Save</button></span></label>
      {msg && <span className="small mute">{msg}</span>}
    </div>
  );
}

function Grade({ q, onDone }: { q: Q; onDone: () => void }) {
  return (
    <div className="pr-grade small">
      <span className="mute">Right answer:</span>
      {q.options.map(o => <button key={o} aria-pressed={q.answer === o} onClick={() => api('props/grade', { q: q.id, answer: o }).then(onDone)}>{o}</button>)}
      {q.answer && <button onClick={() => api('props/grade', { q: q.id, answer: null }).then(onDone)}>Clear</button>}
    </div>
  );
}

function Create({ suggest, onDone }: { suggest: Data['suggest']; onDone: () => void }) {
  const local = (iso?: string) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '');
  const [f, setF] = useState({ away: suggest?.away ?? '', home: suggest?.home ?? '', kickoff: local(suggest?.kickoff) || '2027-02-14T18:30' });
  const [msg, setMsg] = useState('');
  return (
    <div className="card manual">
      <p className="small"><b>Commissioner: make the sheet.</b> It starts with 15 ready-made questions (coin toss, anthem, first score, halftime leader, total, winner, MVP, Gatorade color and more). You can edit, add or remove questions afterward.{suggest ? ' The teams and kickoff come from the pick\'em board.' : ''}</p>
      <div className="form-grid">
        <label><span>Team listed first (e.g. BUF)</span><input value={f.away} onChange={e => setF({ ...f, away: e.target.value.toUpperCase() })} /></label>
        <label><span>Team listed second (e.g. SF)</span><input value={f.home} onChange={e => setF({ ...f, home: e.target.value.toUpperCase() })} /></label>
        <label><span>Kickoff (answers lock)</span><input type="datetime-local" value={f.kickoff} onChange={e => setF({ ...f, kickoff: e.target.value })} /></label>
      </div>
      <button onClick={() => api('props/create', { ...f, kickoff: new Date(f.kickoff).toISOString() }).then(onDone).catch(e => setMsg(e.message))}>Make the sheet</button>
      {msg && <span className="small mute">{msg}</span>}
    </div>
  );
}

function AdminProps({ d, onDone }: { d: Data; onDone: () => void }) {
  const [edit, setEdit] = useState<Partial<Q> & { optionsText?: string } | null>(null);
  const [msg, setMsg] = useState('');
  const go = (p: Promise<unknown>, ok: string) => p.then(() => { setMsg(ok); setEdit(null); onDone(); }).catch(e => setMsg(e.message));
  return (
    <details className="fold">
      <summary>Commissioner tools</summary>
      <p className="small mute">Change a question's wording, answers, line or points, or add your own. ESPN-graded questions keep grading themselves; lines you set (total, margin, touchdowns) are what they're graded against.</p>
      <div className="gc-list">
        {(d.questions ?? []).map(q => (
          <div key={q.id} className="pr-admin-row small">
            <span>#{q.ord} {q.text}{q.line != null ? ` · line ${q.line}` : ''} · {q.pts} pt</span>
            <span><button onClick={() => setEdit({ ...q, optionsText: q.options.join(', ') })}>Edit</button>
              <button onClick={() => confirmDelete(q) && go(api('props/delete', { q: q.id }), 'Removed.')}>Remove</button></span>
          </div>
        ))}
      </div>
      <button style={{ marginTop: 8 }} onClick={() => setEdit({ text: '', optionsText: 'Yes, No', pts: 1, kind: 'manual' })}>Add a question</button>
      {edit && (
        <div className="card manual" style={{ marginTop: 8 }}>
          <div className="form-grid">
            <label style={{ gridColumn: '1 / -1' }}><span>Question</span><input value={edit.text ?? ''} onChange={e => setEdit({ ...edit, text: e.target.value })} /></label>
            <label style={{ gridColumn: '1 / -1' }}><span>Answers, separated by commas</span><input value={edit.optionsText ?? ''} onChange={e => setEdit({ ...edit, optionsText: e.target.value })} /></label>
            <label><span>Line (over/under questions)</span><input inputMode="decimal" value={edit.line ?? ''} onChange={e => setEdit({ ...edit, line: e.target.value === '' ? null : Number(e.target.value) })} /></label>
            <label><span>Points</span><input inputMode="numeric" value={edit.pts ?? 1} onChange={e => setEdit({ ...edit, pts: Number(e.target.value) })} /></label>
          </div>
          <button onClick={() => go(api('props/question', { id: edit.id, ord: edit.ord, text: edit.text, kind: edit.kind, options: edit.optionsText, line: edit.line, pts: edit.pts }), 'Saved.')}>Save question</button>
          <button onClick={() => setEdit(null)}>Cancel</button>
        </div>
      )}
      <p className="small" style={{ marginTop: 12 }}><button onClick={() => go(api('props/sync', {}), 'Checked ESPN.')}>Check ESPN now</button></p>
      {msg && <p className="small mute">{msg}</p>}
    </details>
  );
}
const confirmDelete = (q: Q) => window.confirm(`Remove "${q.text}"? Answers to it are removed too.`);
