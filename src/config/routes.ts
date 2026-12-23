/** the pages in scroll order. the menu, the arrows and the head tags all use this. */
export interface SiteRoute {
  path: string;
  label: string;
  title: string;
  description: string;
}

export const SITE_ROUTES: SiteRoute[] = [
  {
    path: '/',
    label: 'home',
    title: 'yopi',
    description: 'yopi discord server — socializing, giveaways, minecraft, game nights & events.',
  },
  {
    path: '/minecraft',
    label: 'minecraft',
    title: 'minecraft · yopi',
    description: 'yopi minecraft — java & bedrock survival server at play.yopi.social. max 20 players.',
  },
  {
    path: '/giveaways',
    label: 'giveaways',
    title: 'giveaways · yopi',
    description: 'active giveaways, prizes and past winners from the yopi discord.',
  },
  {
    path: '/events',
    label: 'events',
    title: 'events · yopi',
    description: 'game nights, minecraft sessions and tournaments, in your own timezone.',
  },
  {
    path: '/nun',
    label: 'nun',
    title: 'nun · custom discord status · yopi',
    description:
      'make your own custom discord status with nun — a presence card with a title, lines, pictures, a timer and buttons. free.',
  },
  {
    path: '/santa',
    label: 'santa',
    title: 'letters to santa · yopi',
    description: 'tell santa what you want for christmas. limited time.',
  },
  {
    path: '/apply',
    label: 'apply for mod',
    title: 'mod application · yopi',
    description: 'apply for mod on the yopi discord.',
  },
  {
    path: '/appeals',
    label: 'appeals',
    title: 'ban appeal · yopi',
    description: 'appeal a ban from the yopi discord.',
  },
  {
    path: '/rules',
    label: 'rules',
    title: 'rules · yopi',
    description: 'chat, voicechat and minecraft rules for the yopi server.',
  },
  {
    path: '/team',
    label: 'team',
    title: 'team · yopi',
    description: 'the people who run yopi.',
  },
];

export function routeMeta(path: string): SiteRoute {
  return SITE_ROUTES.find((route) => route.path === path) ?? SITE_ROUTES[0];
}

export function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/, '') || '/';
}

/** id of the wrapper that holds a section in the endless scroll */
export function blockId(path: string): string {
  return `page-${path === '/' ? 'home' : path.replace(/^\/+/, '')}`;
}

export function scrollToBlock(path: string, behavior: ScrollBehavior = 'smooth') {
  document.getElementById(blockId(path))?.scrollIntoView({ block: 'start', behavior });
}
