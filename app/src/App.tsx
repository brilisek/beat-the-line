import { useEffect, useState } from 'react';
import { useLeagues, updatedText } from './lib/data';
import { Today } from './pages/Today';
import { LeaguePage } from './pages/LeaguePage';
import { StyleGuide } from './pages/StyleGuide';
import { Live } from './pages/Live';
import { Record } from './pages/Record';
import { Pools } from './pages/Pools';
import { Pickem } from './pages/Pickem';
import { Props } from './pages/Props';

type Route = 'today' | 'nfl' | 'cfb' | 'live' | 'record' | 'pools' | 'pickem' | 'props' | 'design';
const TABS: { id: Route; label: string; icon: string }[] = [
  { id: 'today', label: 'Today', icon: '★' },
  { id: 'nfl', label: 'NFL', icon: '🏈' },
  { id: 'cfb', label: 'College', icon: '🎓' },
  { id: 'live', label: 'Live', icon: '⏱' },
  { id: 'record', label: 'Record', icon: '📈' },
];

function useRoute(): Route {
  const read = () => (location.hash.replace(/^#\/?/, '') || 'today') as Route;
  const [r, set] = useState<Route>(read);
  useEffect(() => { const f = () => { set(read()); window.scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return ['today', 'nfl', 'cfb', 'live', 'record', 'pools', 'pickem', 'props', 'design'].includes(r) ? r : 'today';
}

export function App() {
  const route = useRoute();
  const { nfl, cfb, error } = useLeagues();
  if (route === 'design') return <StyleGuide />;
  const upd = [nfl?.updated, cfb?.updated].filter(Boolean).sort().pop();

  return (
    <div className="app">
      <header className="appbar">
        <div className="wrap appbar-in">
          <a href="#/today" className="brand">Beat the line</a>
          <span className="appbar-right">
            {upd && <span className="small appbar-upd">Updated {updatedText(upd)}</span>}
            <a href="#/pools" className="appbar-link small">Pools</a>
          </span>
        </div>
      </header>
      <main className="wrap screen">
        {error && <div className="empty small">Couldn't load the latest data ({error}). Pull to refresh or try again shortly.</div>}
        {route === 'today' && <Today nfl={nfl} cfb={cfb} />}
        {route === 'nfl' && <LeaguePage key="nfl" file={nfl} />}
        {route === 'cfb' && <LeaguePage key="cfb" file={cfb} />}
        {route === 'live' && <Live nfl={nfl} cfb={cfb} />}
        {route === 'record' && <Record nfl={nfl} cfb={cfb} />}
        {route === 'pools' && <Pools />}
        {route === 'pickem' && <Pickem />}
        {route === 'props' && <Props />}
        <p className="foot small mute">Projections are estimates, not guarantees. Bet only what you can afford to lose. Florida help: 888-ADMIT-IT.</p>
      </main>
      <nav className="tabbar" aria-label="Sections">
        {TABS.map(t => {
          const here = t.id === route;
          return (
            <a key={t.id} href={`#/${t.id}`} className={here ? 'on' : ''} aria-current={here ? 'page' : undefined}>
              <span className="tab-ic" aria-hidden>{t.icon}</span><span>{t.label}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}
