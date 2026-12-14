/**
 * a url change that came from scrolling should not rebuild the page.
 * the scroll watcher marks the next path, and the app clears the mark after
 * the render that reads it, so nothing is left in history.
 */
let scrollTarget: string | null = null;

export function markScrollNav(path: string) {
  scrollTarget = path;
}

export function isScrollNav(path: string) {
  return scrollTarget === path;
}

export function clearScrollNav() {
  scrollTarget = null;
}
