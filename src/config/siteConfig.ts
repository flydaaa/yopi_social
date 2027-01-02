/**
 * ============================================================================
 * yopi — site configuration
 * ============================================================================
 * edit this file to update minecraft details, giveaways, events, rules,
 * team members, and discord bot / webhook urls.
 * ============================================================================
 */

import { FORMS_ENDPOINT } from '../forms/endpoint';

export type AccentTone = 'yellow' | 'brown' | 'fish';
export type EventCategory = 'Game Night' | 'Minecraft' | 'Chill & Social' | 'Tournament';
export type MinecraftStatus = 'in-progress' | 'online' | 'maintenance';
export type WebhookFormat = 'custom-bot' | 'discord-webhook';
export type RuleGroup = 'chat & general' | 'voicechat';

export interface ServerInfo {
  name: string;
  displayInvite: string;
  inviteUrl: string;
  tagline: string;
  description: string;
  statusPill: string;
  mascotImage: string;
  /** big image in the hero card. an animated file works here. */
  heroImage: string;
  /** wide promo images under the hero, all linking to the invite */
  promoImages: Array<{ id: string; src: string; alt: string }>;
  memberCountLabel: string;
  founded: string;
}

export interface MinecraftFeature {
  id: string;
  title: string;
  description: string;
  icon: 'trees' | 'store' | 'sparkles' | 'gamepad';
}

export interface MinecraftGalleryItem {
  id: string;
  title: string;
  caption: string;
  builder: string;
  tag: string;
  imageUrl?: string;
  palette: 'honey' | 'terracotta' | 'fish' | 'meadow';
}

export interface MinecraftRule {
  id: string;
  title: string;
  description: string;
}

export interface MinecraftConfig {
  serverName: string;
  status: MinecraftStatus;
  statusLabel: string;
  statusNote: string;
  version: string;
  editions: string[];
  javaIp: string;
  bedrockIp: string;
  bedrockPort: string;
  features: MinecraftFeature[];
  gallery: MinecraftGalleryItem[];
  rules: MinecraftRule[];
  howToJoin: {
    java: string[];
    bedrock: string[];
  };
}

export interface GiveawayItem {
  id: string;
  title: string;
  prizeValue: string;
  category: string;
  endsAt: string;
  host: string;
  entryRequirement: string;
  winnersCount: number;
  featured?: boolean;
  description: string;
}

export interface PastWinner {
  id: string;
  winner: string;
  prize: string;
  date: string;
  category: string;
}

export interface CommunityEvent {
  id: string;
  title: string;
  category: EventCategory;
  startsAt: string;
  displayTime: string;
  host: string;
  description: string;
  vibeTag: string;
  game: string;
  featured?: boolean;
}

export interface CommunityHighlight {
  id: string;
  title: string;
  description: string;
  icon: 'mic' | 'message' | 'sparkles' | 'crown';
  tag: string;
}

export interface MemberPerk {
  id: string;
  role: string;
  subtitle: string;
  badgeTone: AccentTone;
  perks: string[];
}

export interface GalleryItem {
  id: string;
  title: string;
  caption: string;
  author: string;
  category: string;
  imageUrl?: string;
  accentTone: AccentTone;
}

export interface WebhooksConfig {
  modApplicationUrl: string;
  banAppealUrl: string;
  format: WebhookFormat;
}

export interface ApplicationFormStatus {
  open: boolean;
  closedMessage: string;
}

export interface SantaConfig {
  /** letters to santa close at this moment. update it each year to reopen. */
  closesAt: string;
}

export interface NunConfig {
  /** the nun app — custom discord status cards built by the /yopi people. */
  url: string;
  statusUrl: string;
  howUrl: string;
  faqUrl: string;
  reportUrl: string;
}

export interface ServerRule {
  id: string;
  number: string;
  group: RuleGroup;
  text: string;
  punishment?: string;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: string;
}

export interface StaffMember {
  id: string;
  name: string;
  handle: string;
  role: string;
  roleTone: AccentTone;
  bio: string;
  initials: string;
  avatarUrl?: string;
  /** optional stable discord user id. keeps live team updates working after a username change. */
  discordId?: string;
}

export interface SiteConfig {
  server: ServerInfo;
  minecraft: MinecraftConfig;
  giveaways: GiveawayItem[];
  pastWinners: PastWinner[];
  events: CommunityEvent[];
  communityHighlights: CommunityHighlight[];
  memberPerks: MemberPerk[];
  galleryItems: GalleryItem[];
  webhooks: WebhooksConfig;
  applications: {
    mod: ApplicationFormStatus;
    appeal: ApplicationFormStatus;
  };
  santa: SantaConfig;
  nun: NunConfig;
  rules: ServerRule[];
  rulesFooter: string;
  faq: FaqItem[];
  staffTeam: StaffMember[];
}

export const siteConfig: SiteConfig = {
  server: {
    name: 'yopi',
    displayInvite: 'discord.gg/yopi',
    inviteUrl: 'https://discord.gg/yopi',
    tagline: 'socializing, giveaways, minecraft, game nights & events.',
    description: '',
    statusPill: '',
    mascotImage: '/yopi-mascot.jpg',
    heroImage: '/yopi-hero.webp',
    promoImages: [
      {
        id: 'promo-banner',
        src: '/yopi-banner.webp',
        alt: 'yopi banner — your new favorite place',
      },
      {
        id: 'promo-join',
        src: '/yopi-join.webp',
        alt: 'me if you join yopi',
      },
    ],
    memberCountLabel: '',
    founded: '',
  },

  minecraft: {
    serverName: 'yopi minecraft',
    status: 'online',
    statusLabel: 'online',
    statusNote: 'java & bedrock survival server. max 20 players.',
    version: '26.4',
    editions: ['java', 'bedrock'],
    javaIp: 'play.yopi.social',
    bedrockIp: 'play.yopi.social',
    bedrockPort: '20640',
    features: [],
    gallery: [],
    rules: [],
    howToJoin: {
      java: [
        'open minecraft java edition (26.4).',
        'multiplayer → add server → enter play.yopi.social.',
      ],
      bedrock: [
        'open minecraft bedrock.',
        'play → servers → add server → enter play.yopi.social with port 20640.',
      ],
    },
  },

  /*
   * example giveaway:
   * {
   *   id: 'gw-1',
   *   title: 'discord nitro (1 month)',
   *   prizeValue: '$9.99',
   *   category: 'nitro',
   *   endsAt: '2026-08-15T20:00:00Z',
   *   host: '@host',
   *   entryRequirement: 'open to all',
   *   winnersCount: 1,
   *   featured: true,
   *   description: 'enter in #giveaways on discord.',
   * }
   */
  giveaways: [],

  pastWinners: [],

  /*
   * example event:
   * {
   *   id: 'ev-1',
   *   title: 'friday game night',
   *   category: 'Game Night',
   *   startsAt: '2026-08-21T23:00:00Z',
   *   displayTime: 'friday · 7:00 pm est',
   *   host: '@host',
   *   description: 'chill party games in vc.',
   *   vibeTag: 'open to all',
   *   game: 'gartic phone',
   *   featured: true,
   * }
   */
  events: [],

  communityHighlights: [],
  memberPerks: [],
  galleryItems: [],

  webhooks: {
    modApplicationUrl: FORMS_ENDPOINT,
    banAppealUrl: FORMS_ENDPOINT,
    format: 'custom-bot',
  },

  applications: {
    mod: {
      open: true,
      closedMessage: 'mod applications are closed right now. check back soon.',
    },
    appeal: {
      open: true,
      closedMessage: 'ban appeals are paused right now. check back soon.',
    },
  },

  santa: {
    // 11:59 pm est on christmas day. keep in sync with SANTA_CLOSES_AT in worker/wrangler.toml.
    closesAt: '2026-12-26T04:59:59Z',
  },

  nun: {
    url: 'https://nun.nl0.net/',
    statusUrl: 'https://nun.nl0.net/status',
    howUrl: 'https://nun.nl0.net/how',
    faqUrl: 'https://nun.nl0.net/faq',
    reportUrl: 'https://nun.nl0.net/report',
  },

  rules: [
    // chat & general
    {
      id: 'rule-chat-01',
      number: '01',
      group: 'chat & general',
      text: 'no nsfw or gore at all (gifs, pics, links, emotes)',
      punishment: 'ban',
    },
    {
      id: 'rule-chat-02',
      number: '02',
      group: 'chat & general',
      text: 'no advertising in chat or dms',
      punishment: 'ban',
    },
    {
      id: 'rule-chat-03',
      number: '03',
      group: 'chat & general',
      text: 'no harassment or asking for nudes in dms',
      punishment: 'mute / ban',
    },
    {
      id: 'rule-chat-04',
      number: '04',
      group: 'chat & general',
      text: 'no hate speech, slurs, or bypassing the word filter',
      punishment: 'mute / ban',
    },
    {
      id: 'rule-chat-05',
      number: '05',
      group: 'chat & general',
      text: 'respect all religions and beliefs',
      punishment: 'warn / mute',
    },
    {
      id: 'rule-chat-06',
      number: '06',
      group: 'chat & general',
      text: "don't spam or use bot commands in general",
      punishment: 'warn / mute',
    },
    {
      id: 'rule-chat-07',
      number: '07',
      group: 'chat & general',
      text: 'keep topics in their respective channels',
      punishment: 'warn',
    },
    {
      id: 'rule-chat-08',
      number: '08',
      group: 'chat & general',
      text: "listen to staff, respect them, and don't argue",
      punishment: 'warn / mute',
    },
    {
      id: 'rule-chat-09',
      number: '09',
      group: 'chat & general',
      text: 'no doxxing, leaking personal info, or scam/phishing links',
      punishment: 'ban',
    },
    {
      id: 'rule-chat-10',
      number: '10',
      group: 'chat & general',
      text: 'no ban evasion or using alt accounts to bypass punishments',
      punishment: 'ban',
    },

    // voicechat
    {
      id: 'rule-vc-01',
      number: '01',
      group: 'voicechat',
      text: 'no ear-raping, mic spamming, or voice changers/soundboard abuse',
      punishment: 'mute',
    },
    {
      id: 'rule-vc-02',
      number: '02',
      group: 'voicechat',
      text: 'no channel hopping to annoy people',
      punishment: 'warn / mute',
    },
    {
      id: 'rule-vc-03',
      number: '03',
      group: 'voicechat',
      text: 'all chat rules apply in vc.',
    },
  ],

  rulesFooter:
    "/yopi · don't be weird or immature, try to think before you speak, not every rule in existence will be added.",

  faq: [],

  staffTeam: [
    {
      id: 'team-law',
      name: 'law',
      handle: '@manhwamc',
      role: '',
      roleTone: 'brown',
      bio: '',
      initials: 'lw',
      avatarUrl: '/team/law.webp',
    },
    {
      id: 'team-father',
      name: 'father',
      handle: '@.emogodism',
      role: '',
      roleTone: 'yellow',
      bio: '',
      initials: 'fa',
      avatarUrl: '/team/father.webp',
    },
    {
      id: 'team-darius',
      name: 'darius',
      handle: '@dariushectorgorun',
      role: '',
      roleTone: 'yellow',
      bio: '',
      initials: 'da',
      avatarUrl: '/team/darius.webp',
    },
    {
      id: 'team-lemon',
      name: 'lemon',
      handle: '@uraddicted.',
      role: '',
      roleTone: 'brown',
      bio: '',
      initials: 'le',
      avatarUrl: '/team/lemon.webp',
    },
  ],
};
