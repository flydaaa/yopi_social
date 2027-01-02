import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ExternalLink, Menu, Moon, Sun, X } from 'lucide-react';
import { SITE_ROUTES, normalizePath, scrollToBlock } from '../config/routes';
import { siteConfig } from '../config/siteConfig';
import type { Theme } from '../hooks/useTheme';

interface NavbarProps {
  theme: Theme;
  onToggleTheme: () => void;
}

export function Navbar({ theme, onToggleTheme }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const headerRef = useRef<HTMLElement | null>(null);
  const toggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;

    const rafId = window.requestAnimationFrame(() => {
      const firstLink = drawerRef.current?.querySelector<HTMLAnchorElement>('a[href]');
      firstLink?.focus();
    });

    const closeAndRestoreFocus = () => {
      setMobileOpen(false);
      toggleButtonRef.current?.focus();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAndRestoreFocus();
      }
    };

    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        drawerRef.current?.contains(target) ||
        headerRef.current?.contains(target)
      ) {
        return;
      }
      closeAndRestoreFocus();
    };

    const desktopQuery = window.matchMedia('(min-width: 1121px)');
    const onDesktopChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setMobileOpen(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('touchstart', onPointerDown);
    desktopQuery.addEventListener('change', onDesktopChange);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('touchstart', onPointerDown);
      desktopQuery.removeEventListener('change', onDesktopChange);
    };
  }, [mobileOpen]);

  const isDark = theme === 'dark';
  const currentPath = normalizePath(location.pathname);

  const handleNavClick = (path: string) => {
    setMobileOpen(false);
    if (currentPath === path) {
      scrollToBlock(path);
    }
  };

  return (
    <>
      <header ref={headerRef} className="navbar">
        <div className="container navbar-inner">
          <Link
            to="/"
            className="brand-link"
            aria-label={`${siteConfig.server.name} home`}
          >
            <span className="brand-avatar" aria-hidden="true">
              {siteConfig.server.mascotImage ? (
                <img src={siteConfig.server.mascotImage} alt="" />
              ) : (
                <span className="mono" style={{ fontSize: '0.78rem', fontWeight: 700 }}>
                  {siteConfig.server.name.slice(0, 2).toLowerCase()}
                </span>
              )}
            </span>
            <span>{siteConfig.server.name}</span>
          </Link>

          <nav className="nav-links" aria-label="primary navigation">
            {SITE_ROUTES.map((route) => (
              <NavLink
                key={route.path}
                to={route.path}
                end={route.path === '/'}
                className={({ isActive }) =>
                  `nav-link${isActive ? ' nav-link-active' : ''}`
                }
                onClick={() => handleNavClick(route.path)}
              >
                {route.label}
              </NavLink>
            ))}
          </nav>

          <div className="nav-actions">
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              onClick={onToggleTheme}
              aria-label={isDark ? 'switch to light mode' : 'switch to dark mode'}
              title={isDark ? 'switch to light mode' : 'switch to dark mode'}
            >
              {isDark ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <a
              href={siteConfig.server.inviteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary btn-sm nav-invite"
            >
              <span>{siteConfig.server.displayInvite}</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>

            <button
              ref={toggleButtonRef}
              type="button"
              className="btn btn-secondary btn-icon nav-mobile-toggle"
              onClick={() => setMobileOpen((open) => !open)}
              aria-label={mobileOpen ? 'close menu' : 'open menu'}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
            >
              {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>
        </div>
      </header>

      {mobileOpen && (
        <nav
          ref={drawerRef}
          id="mobile-nav-drawer"
          className="mobile-drawer"
          aria-label="mobile navigation"
        >
          {SITE_ROUTES.map((route) => (
            <NavLink
              key={route.path}
              to={route.path}
              end={route.path === '/'}
              className="mobile-drawer-link"
              onClick={() => handleNavClick(route.path)}
            >
              {route.label}
            </NavLink>
          ))}
          <a
            href={siteConfig.server.inviteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary"
            style={{ marginTop: 8 }}
          >
            {siteConfig.server.displayInvite}
            <ExternalLink size={15} aria-hidden="true" />
          </a>
        </nav>
      )}
    </>
  );
}
