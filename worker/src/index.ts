/**
 * yopi live api
 *
 * GET /live
 *   online / total / offline member counts, plus the team profiles when the
 *   DISCORD_BOT_TOKEN secret and a team filter are configured.
 *
 * GET /resolve?username=<handle>
 *   resolves an exact discord username in the guild to a user id for the forms.
 *
 * POST /santa
 *   receives a letter to santa { handle, wish } and sends it privately to the
 *   configured discord channel, or by dm to the recipients (the server owner
 *   by default). closed after SANTA_CLOSES_AT.
 *
 * the counts use the public discord invite, so they work without a secret.
 * the team list uses the bot token and only returns the members that match
 * TEAM_USER_IDS, TEAM_HANDLES or TEAM_ROLE_IDS. the username lookup also uses
 * the bot token and needs the bot to be a member of the guild.
 */

interface Env {
  DISCORD_BOT_TOKEN?: string;
  DISCORD_GUILD_ID: string;
  DISCORD_INVITE_CODE: string;
  TEAM_USER_IDS?: string;
  TEAM_HANDLES?: string;
  TEAM_ROLE_IDS?: string;
  ALLOWED_ORIGINS?: string;
  SANTA_CHANNEL_ID?: string;
  SANTA_RECIPIENT_IDS?: string;
  SANTA_CLOSES_AT?: string;
}

type TeamStatus = 'ok' | 'not_configured' | 'missing_token' | 'discord_error';

interface DiscordUser {
  id: string;
  username: string;
  discriminator?: string;
  global_name?: string | null;
  avatar?: string | null;
}

interface DiscordMember {
  user?: DiscordUser;
  nick?: string | null;
  avatar?: string | null;
  roles?: string[];
}

interface DiscordInvite {
  approximate_member_count?: number;
  approximate_presence_count?: number;
  profile?: {
    member_count?: number;
    online_count?: number;
  };
}

interface TeamMember {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string;
}

interface ResolvedUser {
  id: string;
  username: string;
}

interface DiscordBan {
  user?: DiscordUser;
}

interface LivePayload {
  ok: true;
  online: number;
  total: number;
  offline: number;
  countsStale: boolean;
  countsUpdatedAt: string;
  team: TeamMember[] | null;
  teamStatus: TeamStatus;
}

const CACHE_BASE = 'https://yopi.social/__cache';
const COUNTS_CACHE_KEY = `${CACHE_BASE}/counts/v3`;
const COUNTS_STALE_KEY = `${CACHE_BASE}/counts-stale/v1`;
const TEAM_CACHE_KEY = `${CACHE_BASE}/team/v1`;
const TEAM_STALE_KEY = `${CACHE_BASE}/team-stale/v1`;
const TEAM_ERROR_KEY = `${CACHE_BASE}/team-error/v1`;
const RESOLVE_CACHE_PREFIX = `${CACHE_BASE}/resolve/v1`;
const RESOLVE_MISS_PREFIX = `${CACHE_BASE}/resolve-miss/v1`;
const SANTA_COOLDOWN_PREFIX = `${CACHE_BASE}/santa-cooldown/v1`;
const SANTA_IP_COOLDOWN_PREFIX = `${CACHE_BASE}/santa-ip-cooldown/v1`;
const SANTA_OWNER_CACHE_KEY = `${CACHE_BASE}/santa-owner/v1`;
const SANTA_COOLDOWN_SECONDS = 30;
const SANTA_IP_COOLDOWN_SECONDS = 10;
const MAX_SANTA_WISH_LENGTH = 500;
const SANTA_EMBED_COLOR = 0xb83a2e;
const USER_AGENT = 'yopi-site (https://yopi.social, 1.0)';

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeHandle(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase();
}

function getBotToken(env: Env): string {
  return (env.DISCORD_BOT_TOKEN ?? '')
    .trim()
    .replace(/^Bot\s+/i, '')
    .replace(/^["']|["']$/g, '')
    .trim();
}

function discordHeaders(token: string): Record<string, string> {
  return {
    Accept: 'application/json',
    Authorization: `Bot ${token}`,
    'User-Agent': USER_AGENT,
  };
}

function defaultCache(): Cache {
  return (caches as unknown as { default: Cache }).default;
}

function corsHeaders(env: Env, request: Request): Headers {
  const allowed = list(env.ALLOWED_ORIGINS);
  const origin = request.headers.get('Origin');
  const headers = new Headers({
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  });

  if (origin && allowed.includes(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
  } else if (allowed.includes('*')) {
    headers.set('Access-Control-Allow-Origin', '*');
  }

  return headers;
}

function json(data: unknown, status: number, headers: Headers, cacheSeconds = 0): Response {
  const out = new Headers(headers);
  out.set('Content-Type', 'application/json; charset=utf-8');
  out.set('Cache-Control', cacheSeconds > 0 ? `public, max-age=${cacheSeconds}` : 'no-store');
  return new Response(JSON.stringify(data), { status, headers: out });
}

async function readCache<T>(key: string): Promise<T | null> {
  try {
    const response = await defaultCache().match(new Request(key));
    if (!response) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function writeCache(key: string, value: unknown, seconds: number): Promise<void> {
  try {
    await defaultCache().put(
      new Request(key),
      new Response(JSON.stringify(value), {
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': `public, max-age=${seconds}`,
        },
      }),
    );
  } catch {
    // a cache miss only costs one more discord request
  }
}

async function clearCache(key: string): Promise<void> {
  try {
    await defaultCache().delete(new Request(key));
  } catch {
    // the entry expires on its own
  }
}

interface CachedCounts {
  online: number;
  total: number;
  fetchedAt: number;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function rememberCounts(counts: { online: number; total: number }): Promise<number> {
  const fetchedAt = Date.now();
  const cached: CachedCounts = { ...counts, fetchedAt };
  await Promise.all([
    writeCache(COUNTS_CACHE_KEY, cached, 45),
    writeCache(COUNTS_STALE_KEY, cached, 600),
  ]);
  return fetchedAt;
}

async function fetchCountsFromBot(env: Env): Promise<{ online: number; total: number } | null> {
  const token = getBotToken(env);
  if (!token || !env.DISCORD_GUILD_ID) return null;

  try {
    const response = await fetch(
      `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}?with_counts=true`,
      { headers: discordHeaders(token) },
    );

    if (!response.ok) return null;

    const data = (await response.json()) as {
      approximate_member_count?: number;
      approximate_presence_count?: number;
    };
    const total = Number(data.approximate_member_count ?? 0);
    const rawOnline = Number(data.approximate_presence_count ?? 0);

    if (!Number.isFinite(total) || total <= 0) return null;

    return {
      online: Math.min(total, Math.max(0, Number.isFinite(rawOnline) ? rawOnline : 0)),
      total,
    };
  } catch {
    return null;
  }
}

interface Counts {
  online: number;
  total: number;
  stale: boolean;
  countedAt: number;
}

async function fetchCounts(env: Env): Promise<Counts> {
  const cached = await readCache<CachedCounts>(COUNTS_CACHE_KEY);
  if (
    cached &&
    Number.isFinite(cached.online) &&
    Number.isFinite(cached.total) &&
    Date.now() - cached.fetchedAt < 40_000
  ) {
    return {
      online: cached.online,
      total: cached.total,
      stale: false,
      countedAt: cached.fetchedAt,
    };
  }

  const cachedStale = await readCache<CachedCounts>(COUNTS_STALE_KEY);
  const stale =
    cachedStale && Date.now() - cachedStale.fetchedAt < 600_000 ? cachedStale : null;

  const fromBot = await fetchCountsFromBot(env);
  if (fromBot) {
    const countedAt = await rememberCounts(fromBot);
    return { ...fromBot, stale: false, countedAt };
  }

  const code = env.DISCORD_INVITE_CODE || 'yopi';
  let lastStatus = 0;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(
        `https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=true&with_expiration=true`,
        {
          headers: {
            Accept: 'application/json',
            'User-Agent': USER_AGENT,
          },
        },
      );

      if (response.ok) {
        const data = (await response.json()) as DiscordInvite;
        const total = Number(data.profile?.member_count ?? data.approximate_member_count ?? 0);
        const rawOnline = Number(
          data.profile?.online_count ?? data.approximate_presence_count ?? 0,
        );

        if (!Number.isFinite(total) || total <= 0) throw new Error('invite_counts_missing');

        const online = Math.min(total, Math.max(0, Number.isFinite(rawOnline) ? rawOnline : 0));
        const countedAt = await rememberCounts({ online, total });
        return { online, total, stale: false, countedAt };
      }

      lastStatus = response.status;
      if (response.status !== 429 || attempt > 0) break;
      await sleep(450);
    } catch (error) {
      if (error instanceof Error && error.message === 'invite_counts_missing') {
        if (stale) return { ...stale, stale: true, countedAt: stale.fetchedAt };
        throw error;
      }
      if (attempt > 0) break;
      await sleep(250);
    }
  }

  if (stale) return { ...stale, stale: true, countedAt: stale.fetchedAt };
  throw new Error(`invite_${lastStatus || 'network'}`);
}

function defaultAvatar(id: string): string {
  try {
    const index = Number((BigInt(id) >> 22n) % 6n);
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
  } catch {
    return 'https://cdn.discordapp.com/embed/avatars/0.png';
  }
}

function avatarFor(member: DiscordMember, guildId: string): string {
  const user = member.user;
  if (!user) return 'https://cdn.discordapp.com/embed/avatars/0.png';

  const hash = member.avatar ?? user.avatar ?? null;
  if (!hash) return defaultAvatar(user.id);

  const extension = hash.startsWith('a_') ? 'gif' : 'webp';
  const path = member.avatar
    ? `guilds/${guildId}/users/${user.id}/avatars/${hash}.${extension}`
    : `avatars/${user.id}/${hash}.${extension}`;

  return `https://cdn.discordapp.com/${path}?size=128`;
}

async function fetchTeam(env: Env): Promise<{ team: TeamMember[] | null; status: TeamStatus }> {
  const token = getBotToken(env);
  if (!token) return { team: null, status: 'missing_token' };
  if (!env.DISCORD_GUILD_ID) return { team: null, status: 'not_configured' };

  const userIds = new Set(list(env.TEAM_USER_IDS));
  const handles = new Set(list(env.TEAM_HANDLES).map(normalizeHandle));
  const roleIds = new Set(list(env.TEAM_ROLE_IDS));

  if (userIds.size === 0 && handles.size === 0 && roleIds.size === 0) {
    return { team: null, status: 'not_configured' };
  }

  const errorCached = await readCache<{ at: number }>(TEAM_ERROR_KEY);
  if (errorCached && Date.now() - errorCached.at < 30_000) {
    return { team: null, status: 'discord_error' };
  }

  const cached = await readCache<TeamMember[]>(TEAM_CACHE_KEY);
  if (cached) return { team: cached, status: 'ok' };
  const stale = await readCache<TeamMember[]>(TEAM_STALE_KEY);

  try {
    const response = await fetch(
      `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/members?limit=1000`,
      { headers: discordHeaders(token) },
    );

    if (!response.ok) {
      await writeCache(TEAM_ERROR_KEY, { at: Date.now() }, 30);
      return stale
        ? { team: stale, status: 'ok' }
        : { team: null, status: 'discord_error' };
    }

    const members = (await response.json()) as DiscordMember[];
    const team = members
      .filter((member) => {
        const user = member.user;
        if (!user) return false;
        if (userIds.has(user.id)) return true;
        if (handles.has(normalizeHandle(user.username))) return true;
        if (roleIds.size > 0 && (member.roles ?? []).some((role) => roleIds.has(role))) return true;
        return false;
      })
      .map((member) => {
        const user = member.user as DiscordUser;
        return {
          id: user.id,
          displayName: (
            member.nick?.trim() ||
            user.global_name?.trim() ||
            user.username
          ).trim(),
          username: user.username,
          avatarUrl: avatarFor(member, env.DISCORD_GUILD_ID),
        };
      })
      .sort((a, b) => a.username.localeCompare(b.username));

    await clearCache(TEAM_ERROR_KEY);
    await Promise.all([
      writeCache(TEAM_CACHE_KEY, team, 60),
      writeCache(TEAM_STALE_KEY, team, 600),
    ]);
    return { team, status: 'ok' };
  } catch {
    await writeCache(TEAM_ERROR_KEY, { at: Date.now() }, 30);
    return stale ? { team: stale, status: 'ok' } : { team: null, status: 'discord_error' };
  }
}

interface UsernameLookup {
  query: string;
  discriminator?: string;
}

type ResolveError = 'invalid_username' | 'not_found' | 'not_found_id' | 'unavailable' | null;

function parseUsernameLookup(raw: string): UsernameLookup | null {
  const cleaned = raw.trim().replace(/^@+/, '');
  if (!cleaned) return null;

  const hashIndex = cleaned.indexOf('#');
  const name = hashIndex >= 0 ? cleaned.slice(0, hashIndex) : cleaned;
  const discriminator = hashIndex >= 0 ? cleaned.slice(hashIndex + 1) : undefined;

  if (name.length < 2 || name.length > 32 || /\s/.test(name)) return null;
  if (discriminator !== undefined && !/^\d{4}$/.test(discriminator)) return null;

  return { query: name.toLowerCase(), discriminator };
}

function usernameMatches(user: DiscordUser, lookup: UsernameLookup): boolean {
  if (normalizeHandle(user.username) !== lookup.query) return false;
  if (lookup.discriminator && user.discriminator !== lookup.discriminator) return false;
  return true;
}

function profileFromUser(user: DiscordUser): ResolvedUser {
  return {
    id: user.id,
    username: user.username,
  };
}

function cachedProfile(value: ResolvedUser | null): ResolvedUser | null {
  if (!value) return null;
  if (typeof value.id !== 'string' || !/^\d{17,20}$/.test(value.id)) return null;
  if (typeof value.username !== 'string') return null;
  return value;
}

async function resolveDiscordUser(
  env: Env,
  rawUsername: string,
): Promise<{ user: ResolvedUser | null; error: ResolveError }> {
  const lookup = parseUsernameLookup(rawUsername);
  if (!lookup) return { user: null, error: 'invalid_username' };

  const lookupKey = lookup.discriminator
    ? `${lookup.query}#${lookup.discriminator}`
    : lookup.query;
  const encodedKey = encodeURIComponent(lookupKey);
  const cacheKey = `${RESOLVE_CACHE_PREFIX}/${encodedKey}`;
  const missKey = `${RESOLVE_MISS_PREFIX}/${encodedKey}`;
  const cached = cachedProfile(await readCache<ResolvedUser>(cacheKey));
  if (cached) return { user: cached, error: null };

  const token = getBotToken(env);
  if (!token || !env.DISCORD_GUILD_ID) return { user: null, error: 'unavailable' };
  if (await readCache<{ missing: true }>(missKey)) return { user: null, error: 'not_found' };

  const headers = discordHeaders(token);

  try {
    const response = await fetch(
      `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/members/search?query=${encodeURIComponent(lookup.query)}&limit=100`,
      { headers },
    );

    if (!response.ok) {
      console.warn(`resolve_member_search_failed ${response.status}`);
      return { user: null, error: 'unavailable' };
    }

    const members = (await response.json()) as DiscordMember[];
    if (!Array.isArray(members)) return { user: null, error: 'unavailable' };

    const match = members.find((member) => {
      const user = member.user;
      return Boolean(user && usernameMatches(user, lookup));
    });

    if (match?.user) {
      const profile = profileFromUser(match.user);
      await Promise.all([writeCache(cacheKey, profile, 300), clearCache(missKey)]);
      return { user: profile, error: null };
    }
  } catch {
    return { user: null, error: 'unavailable' };
  }

  try {
    const response = await fetch(
      `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/bans?limit=1000`,
      { headers },
    );
    if (!response.ok) return { user: null, error: 'not_found' };

    const bans = (await response.json()) as DiscordBan[];
    if (!Array.isArray(bans)) return { user: null, error: 'not_found' };

    const ban = bans.find((item) => {
      const user = item.user;
      return Boolean(user && usernameMatches(user, lookup));
    });

    if (ban?.user) {
      const profile = profileFromUser(ban.user);
      await Promise.all([writeCache(cacheKey, profile, 300), clearCache(missKey)]);
      return { user: profile, error: null };
    }
  } catch {
    // the ban list is optional; a missing permission means "not found"
  }

  await writeCache(missKey, { missing: true }, 60);
  return { user: null, error: 'not_found' };
}

function isDiscordSnowflake(value: string): boolean {
  return /^\d{17,20}$/.test(value);
}

/** short stable cache key for an ip address, so the raw ip is not stored. */
function hashKey(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function santaMessagePayload(wish: string, from: string, submittedAt: string): Record<string, unknown> {
  return {
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: 'new letter to santa',
        description: wish,
        color: SANTA_EMBED_COLOR,
        fields: [{ name: 'from', value: from }],
        footer: { text: 'yopi · letters to santa' },
        timestamp: submittedAt,
      },
    ],
  };
}

async function fetchGuildOwnerId(env: Env, token: string): Promise<string> {
  const cached = await readCache<{ id: string }>(SANTA_OWNER_CACHE_KEY);
  if (cached && isDiscordSnowflake(cached.id)) return cached.id;

  try {
    const response = await fetch(`https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}`, {
      headers: discordHeaders(token),
    });
    if (!response.ok) return '';
    const guild = (await response.json()) as { owner_id?: string };
    if (typeof guild.owner_id !== 'string' || !isDiscordSnowflake(guild.owner_id)) return '';
    await writeCache(SANTA_OWNER_CACHE_KEY, { id: guild.owner_id }, 600);
    return guild.owner_id;
  } catch {
    return '';
  }
}

async function resolveSantaUser(
  env: Env,
  token: string,
  handle: string,
): Promise<{ user: ResolvedUser | null; error: ResolveError }> {
  if (!isDiscordSnowflake(handle)) {
    return resolveDiscordUser(env, handle);
  }

  // a numeric id must belong to a current yopi member, so made-up ids cannot
  // skip the per-user limit or put words in another member's mouth.
  try {
    const response = await fetch(
      `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/members/${handle}`,
      { headers: discordHeaders(token) },
    );
    if (response.status === 404) return { user: null, error: 'not_found_id' };
    if (!response.ok) {
      console.warn(`santa_member_lookup_failed ${response.status}`);
      return { user: null, error: 'unavailable' };
    }
    const member = (await response.json()) as DiscordMember;
    const user = member.user;
    if (!user?.id || !user.username) return { user: null, error: 'unavailable' };
    return { user: { id: user.id, username: user.username }, error: null };
  } catch {
    return { user: null, error: 'unavailable' };
  }
}

async function sendDiscordMessage(
  token: string,
  channelId: string,
  message: Record<string, unknown>,
): Promise<boolean> {
  try {
    const response = await fetch(`https://discord.com/api/v10/channels/${channelId}/messages`, {
      method: 'POST',
      headers: { ...discordHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify(message),
    });
    if (!response.ok) console.warn(`santa_message_failed ${response.status}`);
    return response.ok;
  } catch {
    console.warn('santa_message_network');
    return false;
  }
}

async function sendSantaDm(
  token: string,
  recipientId: string,
  message: Record<string, unknown>,
): Promise<boolean> {
  try {
    const response = await fetch('https://discord.com/api/v10/users/@me/channels', {
      method: 'POST',
      headers: { ...discordHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient_id: recipientId }),
    });
    if (!response.ok) {
      console.warn(`santa_dm_channel_failed ${response.status}`);
      return false;
    }
    const dm = (await response.json()) as { id?: string };
    if (!dm.id) return false;
    return sendDiscordMessage(token, dm.id, message);
  } catch {
    console.warn('santa_dm_network');
    return false;
  }
}

async function handleSantaLetter(request: Request, env: Env, headers: Headers): Promise<Response> {
  const origin = request.headers.get('Origin');
  if (origin) {
    const allowed = list(env.ALLOWED_ORIGINS);
    if (!allowed.includes(origin) && !allowed.includes('*')) {
      return json({ ok: false, error: 'forbidden_origin' }, 403, headers);
    }
  }

  const rawClosesAt = (env.SANTA_CLOSES_AT ?? '').trim();
  if (rawClosesAt) {
    const closesAt = Date.parse(rawClosesAt);
    if (!Number.isFinite(closesAt)) {
      console.warn('santa_invalid_closes_at');
      return json({ ok: false, error: 'santa_unavailable' }, 503, headers);
    }
    if (Date.now() >= closesAt) {
      return json({ ok: false, error: 'santa_closed' }, 410, headers);
    }
  }

  let body: { handle?: unknown; wish?: unknown };
  try {
    body = (await request.json()) as { handle?: unknown; wish?: unknown };
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400, headers);
  }

  const handle = typeof body.handle === 'string' ? body.handle.trim().replace(/^@+/, '') : '';
  const wish = typeof body.wish === 'string' ? body.wish.trim() : '';
  if (!handle) return json({ ok: false, error: 'invalid_username' }, 400, headers);
  if (!wish || wish.length > MAX_SANTA_WISH_LENGTH) {
    return json({ ok: false, error: 'invalid_wish' }, 400, headers);
  }

  const token = getBotToken(env);
  if (!token) {
    console.warn('santa_missing_token');
    return json({ ok: false, error: 'santa_unavailable' }, 503, headers);
  }

  const lookup = await resolveSantaUser(env, token, handle);
  if (lookup.error === 'invalid_username') {
    return json({ ok: false, error: 'invalid_username' }, 400, headers);
  }
  if (lookup.error === 'not_found') {
    return json({ ok: false, error: 'not_found' }, 404, headers);
  }
  if (lookup.error === 'not_found_id') {
    return json({ ok: false, error: 'not_found_id' }, 404, headers);
  }
  if (lookup.error === 'unavailable' || !lookup.user) {
    return json(
      { ok: false, error: isDiscordSnowflake(handle) ? 'santa_unavailable' : 'lookup_unavailable' },
      503,
      headers,
    );
  }
  const userId = lookup.user.id;
  const username = lookup.user.username;

  const cooldownKey = `${SANTA_COOLDOWN_PREFIX}/${userId}`;
  const ip = (request.headers.get('CF-Connecting-IP') ?? '').trim();
  const ipKey = ip ? `${SANTA_IP_COOLDOWN_PREFIX}/${hashKey(ip)}` : '';
  const now = Date.now();
  const userRecent = await readCache<{ at: number }>(cooldownKey);
  const ipRecent = ipKey ? await readCache<{ at: number }>(ipKey) : null;
  const userWait = userRecent ? SANTA_COOLDOWN_SECONDS * 1000 - (now - userRecent.at) : 0;
  const ipWait = ipRecent ? SANTA_IP_COOLDOWN_SECONDS * 1000 - (now - ipRecent.at) : 0;
  const waitMs = Math.max(userWait, ipWait);
  if (waitMs > 0) {
    const retryAfter = Math.max(1, Math.ceil(waitMs / 1000));
    const out = json({ ok: false, error: 'too_many_letters', retryAfter }, 429, headers);
    out.headers.set('Retry-After', String(retryAfter));
    return out;
  }

  const from = `@${username} · ${userId}`;
  const message = santaMessagePayload(wish, from, new Date().toISOString());
  const configuredChannel = (env.SANTA_CHANNEL_ID ?? '').trim();
  const channelId = isDiscordSnowflake(configuredChannel) ? configuredChannel : '';
  if (configuredChannel && !channelId) console.warn('santa_invalid_channel');
  let delivered = false;

  if (channelId) {
    delivered = await sendDiscordMessage(token, channelId, message);
  } else {
    const targets = list(env.SANTA_RECIPIENT_IDS);
    if (targets.length === 0) {
      const ownerId = await fetchGuildOwnerId(env, token);
      if (ownerId) targets.push(ownerId);
    }
    for (const targetId of targets) {
      if (!isDiscordSnowflake(targetId)) continue;
      if (await sendSantaDm(token, targetId, message)) delivered = true;
    }
  }

  if (!delivered) {
    return json({ ok: false, error: 'delivery_failed' }, 502, headers);
  }

  const at = Date.now();
  await Promise.all([
    writeCache(cooldownKey, { at }, SANTA_COOLDOWN_SECONDS),
    ipKey ? writeCache(ipKey, { at }, SANTA_IP_COOLDOWN_SECONDS) : Promise.resolve(),
  ]);
  return json({ ok: true }, 200, headers);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const headers = corsHeaders(env, request);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (url.pathname === '/santa') {
      if (request.method === 'POST') {
        return handleSantaLetter(request, env, headers);
      }
      headers.set('Allow', 'POST, OPTIONS');
      return json({ ok: false, error: 'method_not_allowed' }, 405, headers);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return json({ ok: false, error: 'method_not_allowed' }, 405, headers);
    }

    if (url.pathname === '/health') {
      return json({ ok: true }, 200, headers);
    }

    if (url.pathname === '/') {
      return json(
        { ok: true, service: 'yopi live api', endpoints: ['/live', '/resolve', '/santa', '/health'] },
        200,
        headers,
      );
    }

    if (url.pathname === '/resolve') {
      const lookup = await resolveDiscordUser(env, url.searchParams.get('username') ?? '');
      if (lookup.error === 'invalid_username') {
        return json({ ok: false, error: 'invalid_username' }, 400, headers);
      }
      if (lookup.error === 'not_found') {
        return json({ ok: false, error: 'not_found' }, 404, headers);
      }
      if (lookup.error === 'unavailable' || !lookup.user) {
        return json({ ok: false, error: 'lookup_unavailable' }, 503, headers);
      }
      return json({ ok: true, ...lookup.user }, 200, headers);
    }

    if (url.pathname === '/live') {
      try {
        const [counts, teamResult] = await Promise.all([fetchCounts(env), fetchTeam(env)]);
        const payload: LivePayload = {
          ok: true,
          online: counts.online,
          total: counts.total,
          offline: Math.max(0, counts.total - counts.online),
          countsStale: counts.stale,
          countsUpdatedAt: new Date(counts.countedAt).toISOString(),
          team: teamResult.team,
          teamStatus: teamResult.status,
        };
        return json(payload, 200, headers, 30);
      } catch {
        return json({ ok: false, error: 'discord_unavailable' }, 502, headers);
      }
    }

    return json({ ok: false, error: 'not_found' }, 404, headers);
  },
};
