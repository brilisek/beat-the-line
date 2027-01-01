import { useEffect, useState } from 'react';
import { useLeagues, updatedText } from './lib/data';
import { Today } from './pages/Today';
import { LeaguePage } from './pages/LeaguePage';
import { StyleGuide } from './pages/StyleGuide';

// Tabs. Live and Record link to the current pages until steps 3–4 rebuild them here.
const LIVE_URL = 'https://brilisek.github.io/beat-the-line/halftime.html';
const RECORD_URL = 'https://brilisek.github.io/beat-the-line/';
type Route = 'today' | 'nfl' | 'cfb' | 'design';
const TABS: { id: Route | 'live' | 'record'; label: string; icon: string; href?: string }[] = [
  { id: 'today', label: 'Today', icon: '★' },
  { id: 'nfl', label: 'NFL', icon: '🏈' },
  { id: 'cfb', label: 'College', icon: '🎓' },
  { id: 'live', label: 'Live', icon: '⏱', href: LIVE_URL },
  { id: 'record', label: 'Record', icon: '📈', href: RECORD_URL },
];

function useRoute(): Route {
  const read = () => (location.hash.replace(/^#\/?/, '') || 'today') as Route;
  const [r, set] = useState<Route>(read);
  useEffect(() => { const f = () => { set(read()); window.scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return ['today', 'nfl', 'cfb', 'design'].includes(r) ? r : 'today';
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
          {upd && <span className="small appbar-upd">Updated {updatedText(upd)}</span>}
        </div>
      </header>
      <main className="wrap screen">
        {error && <div className="empty small">Couldn't load the latest data ({error}). Pull to refresh or try again shortly.</div>}
        {route === 'today' && <Today nfl={nfl} cfb={cfb} />}
        {route === 'nfl' && <LeaguePage key="nfl" file={nfl} />}
        {route === 'cfb' && <LeaguePage key="cfb" file={cfb} />}
        <p className="foot small mute">Projections are estimates, not guarantees. Bet only what you can afford to lose. Florida help: 888-ADMIT-IT.</p>
      </main>
      <nav className="tabbar" aria-label="Sections">
        {TABS.map(t => {
          const here = t.id === route;
          return (
            <a key={t.id} href={t.href ?? `#/${t.id}`} className={here ? 'on' : ''} aria-current={here ? 'page' : undefined} {...(t.href ? { target: '_blank', rel: 'noopener' } : {})}>
              <span className="tab-ic" aria-hidden>{t.icon}</span><span>{t.label}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}
