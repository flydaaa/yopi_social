import { Link } from 'react-router-dom';
import { ExternalLink } from 'lucide-react';
import { siteConfig } from '../config/siteConfig';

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
              <li><Link to="/" className="footer-link">home</Link></li>
              <li><Link to="/minecraft" className="footer-link">minecraft</Link></li>
              <li><Link to="/giveaways" className="footer-link">giveaways</Link></li>
              <li><Link to="/events" className="footer-link">events</Link></li>
              <li><Link to="/nun" className="footer-link">nun · custom status</Link></li>
              <li><Link to="/santa" className="footer-link">letters to santa</Link></li>
            </ul>
          </div>

          <div>
            <h2 className="footer-heading">server</h2>
            <ul className="footer-links">
              <li><Link to="/apply" className="footer-link">mod application</Link></li>
              <li><Link to="/appeals" className="footer-link">ban appeal</Link></li>
              <li><Link to="/rules" className="footer-link">rules</Link></li>
              <li><Link to="/team" className="footer-link">team</Link></li>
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
