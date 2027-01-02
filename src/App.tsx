import { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useTheme } from './hooks/useTheme';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { RouteEffects } from './components/RouteEffects';
import { ScrollSpy } from './components/ScrollSpy';
import { PageFlip } from './components/PageFlip';
import { PortalHero } from './components/PortalHero';
import { MinecraftHub } from './components/MinecraftHub';
import { GiveawaysSection } from './components/GiveawaysSection';
import { EventsSchedule } from './components/EventsSchedule';
import { NunPortal } from './components/NunPortal';
import { SantaPortal } from './components/SantaPortal';
import { MediaPortal } from './components/MediaPortal';
import { FormsPortal } from './components/FormsPortal';
import { RulesFaqStaff } from './components/RulesFaqStaff';
import { SITE_ROUTES, blockId, normalizePath } from './config/routes';
import { clearScrollNav, isScrollNav } from './config/scrollNav';

/**
 * the page is one long scroll from home to team. an address only picks where
 * you land, so the first screen is different for every address, and the wheel
 * goes both ways from every section. all sections stay on the page: taking the
 * earlier ones away is what used to trap the page at the top after an arrow.
 */
const SECTIONS = [
  { path: '/', node: <PortalHero /> },
  { path: '/minecraft', node: <MinecraftHub /> },
  { path: '/giveaways', node: <GiveawaysSection /> },
  { path: '/events', node: <EventsSchedule /> },
  { path: '/nun', node: <NunPortal /> },
  { path: '/santa', node: <SantaPortal /> },
  { path: '/apply', node: <FormsPortal mode="mod" /> },
  { path: '/media', node: <MediaPortal /> },
  { path: '/appeals', node: <FormsPortal mode="appeal" /> },
  { path: '/rules', node: <RulesFaqStaff show="rules" /> },
  { path: '/team', node: <RulesFaqStaff show="team" /> },
];

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();

  const path = normalizePath(pathname);
  const start = SITE_ROUTES.findIndex((route) => route.path === path);
  const current = SITE_ROUTES[start];

  // scrolling changes the address, not the page you are reading
  const fromScroll = isScrollNav(path);

  // keep the mark while it matches the url; drop it on a real page change, so a
  // later Back or Forward always moves the page again
  useEffect(() => {
    if (!fromScroll) {
      clearScrollNav();
    }
  }, [pathname, fromScroll]);

  if (!current) {
    return <Navigate to="/" replace />;
  }

  return (
    <div className="app-shell">
      <a href={`#${blockId(path)}`} className="skip-link">
        skip to content
      </a>
      <RouteEffects />
      <ScrollSpy />
      <Navbar theme={theme} onToggleTheme={toggleTheme} />
      <PageFlip />
      <main id="main-content" tabIndex={-1}>
        <h1 className="sr-only">{path === '/' ? 'yopi' : current.label}</h1>
        <ErrorBoundary>
          <div className="page-stack">
            {SECTIONS.map((section) => (
              <div
                key={section.path}
                id={blockId(section.path)}
                data-path={section.path}
                className="page-block"
                tabIndex={-1}
              >
                {section.node}
              </div>
            ))}
          </div>
        </ErrorBoundary>
      </main>
      <Footer />
    </div>
  );
}
