import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { SITE_ROUTES, type SiteRoute } from '../config/routes';
import { siteConfig } from '../config/siteConfig';

const FOOTER_PAGE_PATHS = ['/', '/minecraft', '/giveaways', '/events', '/nun', '/santa'];
const FOOTER_SERVER_PATHS = ['/apply', '/media', '/appeals', '/rules', '/team'];

const FOOTER_LABEL_OVERRIDES: Partial<Record<string, string>> = {
  '/nun': 'nun · custom status',
  '/santa': 'letters to santa',
  '/apply': 'mod application',
  '/media': 'media team',
  '/appeals': 'ban appeal',
};

function selectFooterRoutes(paths: string[]): Array<{ path: string; label: string }> {
  const byPath = new Map<string, SiteRoute>(SITE_ROUTES.map((route) => [route.path, route]));
  return paths.flatMap((path) => {
    const route = byPath.get(path);
    if (!route) return [];
    return [{ path: route.path, label: FOOTER_LABEL_OVERRIDES[path] ?? route.label }];
  });
}

const pageLinks = selectFooterRoutes(FOOTER_PAGE_PATHS);
const serverLinks = selectFooterRoutes(FOOTER_SERVER_PATHS);

export function Footer() {
  const year = new Date().getFullYear();

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Link to="/" className="brand-link">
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
            <p className="text-secondary" style={{ fontSize: '0.9rem', maxWidth: 320 }}>
              {siteConfig.server.tagline}
            </p>
            <div>
              <a
                href={siteConfig.server.inviteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-sm"
              >
                {siteConfig.server.displayInvite}
                <ExternalLink size={14} aria-hidden="true" />
              </a>
            </div>
          </div>

          <div>
            <h2 className="footer-heading">pages</h2>
            <ul className="footer-links">
              {pageLinks.map((item) => (
                <li key={item.path}>
                  <Link to={item.path} className="footer-link">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h2 className="footer-heading">server</h2>
            <ul className="footer-links">
              {serverLinks.map((item) => (
                <li key={item.path}>
                  <Link to={item.path} className="footer-link">
                    {item.label}
                  </Link>
                </li>
              ))}
              <li>
                <a
                  href={siteConfig.server.inviteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="footer-link"
                >
                  {siteConfig.server.displayInvite}
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <p>&copy; {year} {siteConfig.server.name}</p>
          <a
            href={siteConfig.server.inviteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="footer-link mono"
            style={{ fontSize: '0.82rem' }}
          >
            {siteConfig.server.displayInvite}
          </a>
        </div>
      </div>
    </footer>
  );
}
