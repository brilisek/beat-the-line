import { useEffect, useState } from 'react';
import { SectionHead } from '../components/ui';

// The games people play together. Each one keeps points only; no money goes through the app.
const POOLS = [
  { href: '#/pickem', title: "Playoff pick'em", text: 'Pick the winner of every NFL playoff game. Points grow each round, and the model plays too.', when: 'Starts Wild Card weekend, mid-January' },
  { href: 'squares.html', title: 'Squares', text: 'A 10×10 board for any game. Claim your squares; the numbers are drawn when the board locks.', when: 'Any game' },
  { href: '#/props', title: 'Super Bowl prop sheet', text: '15 fun questions for the big game: coin toss, anthem, first score, MVP, Gatorade color and more. Half of them grade themselves from ESPN.', when: 'Opens when the Super Bowl is set (late January)' },
];

export function Pools() {
  return (
    <>
      <SectionHead title="Pools" note="Games to play with everyone you've invited." />
      <div className="gc-list">
        {POOLS.map(p => {
          const body = (<><div className="pool-top"><b className="pool-title">{p.title}</b><span className="small mute">{p.when}</span></div><p className="small" style={{ margin: 0 }}>{p.text}</p></>);
          return p.href
            ? <a key={p.title} className="gc pool" href={p.href}>{body}</a>
            : <div key={p.title} className="gc pool is-soon" aria-disabled="true">{body}</div>;
        })}
      </div>
      <Members />
    </>
  );
}

/** Commissioner only: who has taken a spot under the open-link cap, with a way to free one. */
function Members() {
  const [d, setD] = useState<{ cap: number; members: { email: string; name: string | null; joined_at: string }[] } | null>(null);
  const load = () => fetch('api/members', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(setD).catch(() => setD(null));
  useEffect(() => { load(); }, []);
  if (!d) return null;
  const remove = async (email: string) => {
    if (!window.confirm(`Remove ${email}? Their spot opens up for someone new. Their picks stay.`)) return;
    await fetch('api/members/remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
    load();
  };
  return (
    <details className="fold">
      <summary>Members: {d.members.length} of {d.cap} spots taken</summary>
      <p className="small mute">Anyone with the link can sign in with their email until all {d.cap} spots are taken; after that, new people see a "full" page. You (the commissioner) don't use a spot. Removing someone frees their spot; if they come back while there's room, they get back in.</p>
      <div className="scroll"><table className="tbl">
        <thead><tr><th>Member</th><th>Joined</th><th></th></tr></thead>
        <tbody>{d.members.map(m => (
          <tr key={m.email}><td>{m.name ? <><b>{m.name}</b><br /><span className="small mute">{m.email}</span></> : m.email}</td>
            <td className="small">{new Date(m.joined_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}</td>
            <td><button onClick={() => remove(m.email)}>Remove</button></td></tr>
        ))}</tbody>
      </table></div>
    </details>
  );
}
