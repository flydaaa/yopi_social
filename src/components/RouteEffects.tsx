import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { SITE_ROUTES, blockId, normalizePath, routeMeta } from '../config/routes';
import { isScrollNav } from '../config/scrollNav';

const SITE = 'https://yopi.social';
const SLIDE_CLASS = 'page-block-enter';

/** jump at once, even though the page sets a smooth scroll for links */
function jumpTo(block: HTMLElement) {
  const root = document.documentElement;
  const previous = root.style.scrollBehavior;
  root.style.scrollBehavior = 'auto';
  block.scrollIntoView({ block: 'start' });
  root.style.scrollBehavior = previous;
}

/** set an attribute on a tag, and create the tag if the page did not ship it */
function setMeta(selector: string, attr: 'content' | 'href', value: string) {
  let el = document.head.querySelector<HTMLMetaElement | HTMLLinkElement>(selector);
  if (!el) {
    if (selector.startsWith('link')) {
      el = document.createElement('link');
      (el as HTMLLinkElement).rel = selector.includes('canonical') ? 'canonical' : '';
    } else {
      el = document.createElement('meta');
      const property = selector.match(/\[property="([^"]+)"\]/)?.[1];
      const name = selector.match(/\[name="([^"]+)"\]/)?.[1];
      if (property) el.setAttribute('property', property);
      if (name) el.setAttribute('name', name);
    }
    document.head.appendChild(el);
  }
  el.setAttribute(attr, value);
}

/** find a hash target element that lives inside the active section block */
function findHashTarget(block: HTMLElement, hash: string): HTMLElement | null {
  if (hash.length <= 1) return null;
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return null;
  }
  if (!id) return null;
  const el = document.getElementById(id);
  return el && block.contains(el) ? el : null;
}

export function RouteEffects() {
  const { pathname, hash } = useLocation();
  const firstRun = useRef(true);
  const lastIndex = useRef(-1);
  const lastHash = useRef('');

  useLayoutEffect(() => {
    const path = normalizePath(pathname);
    const meta = routeMeta(path);
    const url = `${SITE}${path === '/' ? '/' : `${path}/`}`;

    document.title = meta.title;
    setMeta('meta[name="description"]', 'content', meta.description);
    setMeta('link[rel="canonical"]', 'href', url);
    setMeta('meta[property="og:title"]', 'content', meta.title);
    setMeta('meta[property="og:description"]', 'content', meta.description);
    setMeta('meta[property="og:url"]', 'content', url);
    setMeta('meta[name="twitter:title"]', 'content', meta.title);
    setMeta('meta[name="twitter:description"]', 'content', meta.description);

    const index = SITE_ROUTES.findIndex((route) => route.path === path);
    const previousIndex = lastIndex.current;
    const previousHash = lastHash.current;
    lastIndex.current = index;
    lastHash.current = hash;

    // a change that came from scrolling should not move the page again
    if (
      isScrollNav(path) &&
      (hash === previousHash || (!hash && previousIndex !== index))
    ) {
      return;
    }

    const block = document.getElementById(blockId(path));
    if (!block) return;

    const hashTarget = findHashTarget(block, hash);
    const scrollTarget = hashTarget ?? block;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // a fresh load lands on its section (or rule anchor) at once, before the first paint
    if (firstRun.current) {
      firstRun.current = false;
      jumpTo(scrollTarget);
      return;
    }

    // land at once: a smooth scroll would let the address follow the sections
    // it passes, and would swallow a scroll up right after the arrow
    jumpTo(scrollTarget);
    if (
      reduceMotion ||
      index === -1 ||
      previousIndex === -1 ||
      (previousIndex === index && hashTarget)
    ) {
      return;
    }

    block.dataset.dir = index >= previousIndex ? 'next' : 'prev';
    block.classList.remove(SLIDE_CLASS);
    void block.offsetWidth;
    block.classList.add(SLIDE_CLASS);

    const timer = window.setTimeout(() => block.classList.remove(SLIDE_CLASS), 700);
    return () => window.clearTimeout(timer);
  }, [pathname, hash]);

  return null;
}
