import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { normalizePath } from '../config/routes';
import { markScrollNav } from '../config/scrollNav';

/**
 * the page is one long scroll, so the address has to follow it.
 * as a section reaches the top, the url, title and active menu link change
 * with it. replace keeps the back button on the page you came from.
 */
export function ScrollSpy() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const currentPath = useRef(normalizePath(pathname));

  useEffect(() => {
    currentPath.current = normalizePath(pathname);
  }, [pathname]);

  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;

      const blocks = Array.from(document.querySelectorAll<HTMLElement>('.page-block'));
      if (blocks.length === 0) return;

      // a section lands just below the sticky nav (about 86px), and live data
      // can push it a little lower on phones. the buffer keeps the landed
      // section active instead of the one before it.
      const activateAt = 150;
      let active = blocks[0];
      for (const block of blocks) {
        if (block.getBoundingClientRect().top <= activateAt) {
          active = block;
        }
      }

      // a short page cannot lift its last section to the top, so at the bottom
      // the last section is the one you are reading
      const root = document.documentElement;
      if (Math.ceil(window.scrollY + window.innerHeight) >= root.scrollHeight - 1) {
        active = blocks[blocks.length - 1];
      }

      const next = active.dataset.path;
      if (next && next !== currentPath.current) {
        currentPath.current = next;
        markScrollNav(next);
        navigate(next, { replace: true });
      }
    };

    const onScroll = () => {
      if (!frame) {
        frame = window.requestAnimationFrame(update);
      }
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);

    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [navigate]);

  return null;
}
