import { SectionHead } from '../components/ui';

// The games people play together. Each one keeps points only; no money goes through the app.
const POOLS = [
  { href: '#/pickem', title: "Playoff pick'em", text: 'Pick the winner of every NFL playoff game. Points grow each round, and the model plays too.', when: 'Starts Wild Card weekend, mid-January' },
  { href: 'squares.html', title: 'Squares', text: 'A 10×10 board for any game. Claim your squares; the numbers are drawn when the board locks.', when: 'Any game' },
  { href: null, title: 'Super Bowl prop sheet', text: 'Fun questions for the big game, graded live: coin toss, first score, MVP and more.', when: 'Coming early February' },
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
    </>
  );
}
