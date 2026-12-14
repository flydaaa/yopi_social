import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SITE_ROUTES, normalizePath } from '../config/routes';

export function PageFlip() {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const path = normalizePath(pathname);
  const index = SITE_ROUTES.findIndex((page) => page.path === path);
  if (index === -1) return null;

  const previous = SITE_ROUTES[(index - 1 + SITE_ROUTES.length) % SITE_ROUTES.length];
  const next = SITE_ROUTES[(index + 1) % SITE_ROUTES.length];

  return (
    <>
      <button
        type="button"
        className="page-flip page-flip-prev"
        onClick={() => navigate(previous.path)}
        aria-label={`go to ${previous.label}`}
        title={`${previous.label} (left)`}
      >
        <ChevronLeft size={22} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="page-flip page-flip-next"
        onClick={() => navigate(next.path)}
        aria-label={`go to ${next.label}`}
        title={`${next.label} (right)`}
      >
        <ChevronRight size={22} aria-hidden="true" />
      </button>
    </>
  );
}
