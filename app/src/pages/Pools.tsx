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
    </>
  );
}
