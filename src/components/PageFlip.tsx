import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SITE_ROUTES, normalizePath } from '../config/routes';

export function PageFlip() {
  const { pathname } = useLocation();
  const navigate = useNavigate();

  const path = normalizePath(pathname);
  const index = SITE_ROUTES.findIndex((page) => page.path === path);
  const previous =
    index === -1
      ? null
      : SITE_ROUTES[(index - 1 + SITE_ROUTES.length) % SITE_ROUTES.length];
  const next =
    index === -1 ? null : SITE_ROUTES[(index + 1) % SITE_ROUTES.length];

  if (!previous || !next) return null;

  return (
    <>
      <button
        type="button"
        className="page-flip page-flip-prev"
        onClick={() => navigate(previous.path)}
        aria-label={`go to ${previous.label}`}
        title={`previous: ${previous.label}`}
      >
        <ChevronLeft size={22} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="page-flip page-flip-next"
        onClick={() => navigate(next.path)}
        aria-label={`go to ${next.label}`}
        title={`next: ${next.label}`}
      >
        <ChevronRight size={22} aria-hidden="true" />
      </button>
    </>
  );
}
