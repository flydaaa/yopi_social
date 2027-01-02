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
 * POST /media
 *   receives a media team application { handle, platforms, tiktok, instagram,
 *   example, about } and sends it privately to the configured discord channel,
 *   or by dm to the recipients (the server owner by default).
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
  MEDIA_CHANNEL_ID?: string;
  MEDIA_RECIPIENT_IDS?: string;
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
const RESOLVE_RATE_PREFIX = `${CACHE_BASE}/resolve-rate/v1`;
const RESOLVE_RATE_LIMIT = 15;
const RESOLVE_RATE_WINDOW_SECONDS = 60;
const SANTA_COOLDOWN_PREFIX = `${CACHE_BASE}/santa-cooldown/v1`;
const SANTA_IP_COOLDOWN_PREFIX = `${CACHE_BASE}/santa-ip-cooldown/v1`;
const SANTA_BURST_PREFIX = `${CACHE_BASE}/santa-burst/v1`;
const SANTA_OWNER_CACHE_KEY = `${CACHE_BASE}/santa-owner/v1`;
const SANTA_COOLDOWN_SECONDS = 30;
const SANTA_IP_COOLDOWN_SECONDS = 10;
const SANTA_BURST_LIMIT = 15;
const SANTA_BURST_WINDOW_SECONDS = 60;
const MAX_SANTA_WISH_LENGTH = 500;
const MAX_SANTA_BODY_BYTES = 4096;
const MAX_MEMBER_PAGES = 5;
const MAX_BAN_PAGES = 3;
const BAN_FETCH_TIMEOUT_MS = 2500;
const MAX_MEMORY_LIMIT_ENTRIES = 2000;
const MAX_MEMORY_CACHE_ENTRIES = 2000;
const DISCORD_FETCH_TIMEOUT_MS = 8000;
const SANTA_EMBED_COLOR = 0xb83a2e;
const MEDIA_COOLDOWN_PREFIX = `${CACHE_BASE}/media-cooldown/v1`;
const MEDIA_IP_COOLDOWN_PREFIX = `${CACHE_BASE}/media-ip-cooldown/v1`;
const MEDIA_BURST_PREFIX = `${CACHE_BASE}/media-burst/v1`;
const MEDIA_COOLDOWN_SECONDS = 30;
const MEDIA_IP_COOLDOWN_SECONDS = 10;
const MEDIA_BURST_LIMIT = 15;
const MEDIA_BURST_WINDOW_SECONDS = 60;
const MAX_MEDIA_BODY_BYTES = 8192;
const MIN_MEDIA_ABOUT_LENGTH = 20;
const MAX_MEDIA_ABOUT_LENGTH = 600;
const MAX_MEDIA_PROFILE_LENGTH = 120;
const MAX_MEDIA_EXAMPLE_LENGTH = 300;
const MEDIA_EMBED_COLOR = 0xb35c44;
const MEDIA_PLATFORMS = ['tiktok', 'instagram'] as const;
type MediaPlatform = (typeof MEDIA_PLATFORMS)[number];
const USER_AGENT = 'yopi-site (https://yopi.social, 1.0)';

interface MemoryEntry {
  value: unknown;
  expiresAt: number;
}

interface RateLimitEntry {
  count: number;
  windowStart: number;
}

const memoryLimitStore = new Map<string, MemoryEntry>();
const memoryCacheStore = new Map<string, MemoryEntry>();

/** Clears in-isolate rate-limit, cooldown, and cache state between unit tests. */
export function __resetMemoryLimitsForTests(): void {
  memoryLimitStore.clear();
  memoryCacheStore.clear();
}

function pruneMemoryStore(
  store: Map<string, MemoryEntry>,
  now: number,
  maxEntries: number,
): void {
  for (const [key, entry] of store) {
    if (entry.expiresAt <= now) {
      store.delete(key);
    }
  }
  if (store.size > maxEntries) {
    const overflow = store.size - maxEntries;
    let removed = 0;
    for (const key of store.keys()) {
      store.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DISCORD_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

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

function isOriginAllowed(env: Env, origin: string): boolean {
  const allowed = list(env.ALLOWED_ORIGINS);
  return allowed.includes(origin) || allowed.includes('*');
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

function rateLimitedResponse(error: string, retryAfter: number, headers: Headers): Response {
  const out = json({ ok: false, error, retryAfter }, 429, headers);
  out.headers.set('Retry-After', String(retryAfter));
  return out;
}

async function readCache<T>(key: string): Promise<T | null> {
  const now = Date.now();
  const mem = memoryCacheStore.get(key);
  if (mem) {
    if (mem.expiresAt > now) {
      return mem.value as T;
    }
    memoryCacheStore.delete(key);
  }
  try {
    const response = await defaultCache().match(new Request(key));
    if (!response) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function writeCache(key: string, value: unknown, seconds: number): Promise<void> {
  if (seconds > 0) {
    const now = Date.now();
    memoryCacheStore.delete(key);
    memoryCacheStore.set(key, { value, expiresAt: now + seconds * 1000 });
    pruneMemoryStore(memoryCacheStore, now, MAX_MEMORY_CACHE_ENTRIES);
  } else {
    memoryCacheStore.delete(key);
  }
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
  memoryCacheStore.delete(key);
  try {
    await defaultCache().delete(new Request(key));
  } catch {
    // the entry expires on its own
  }
}

async function readLimit<T>(key: string): Promise<T | null> {
  const now = Date.now();
  const mem = memoryLimitStore.get(key);
  if (mem) {
    if (mem.expiresAt > now) {
      return mem.value as T;
    }
    memoryLimitStore.delete(key);
  }
  return readCache<T>(key);
}

async function writeLimit<T>(key: string, value: T, seconds: number): Promise<void> {
  const now = Date.now();
  memoryLimitStore.delete(key);
  memoryLimitStore.set(key, { value, expiresAt: now + seconds * 1000 });
  pruneMemoryStore(memoryLimitStore, now, MAX_MEMORY_LIMIT_ENTRIES);
  await writeCache(key, value, seconds);
}

async function clearLimit(key: string): Promise<void> {
  memoryLimitStore.delete(key);
  await clearCache(key);
}

async function checkFixedWindowRateLimit(
  rateKey: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<{ allowed: true } | { allowed: false; retryAfter: number }> {
  const now = Date.now();
  const existing = await readLimit<RateLimitEntry>(rateKey);
  const windowMs = windowSeconds * 1000;
  const inWindow = existing !== null && now - existing.windowStart < windowMs;
  if (inWindow && existing.count >= maxRequests) {
    const waitMs = existing.windowStart + windowMs - now;
    return { allowed: false, retryAfter: Math.max(1, Math.ceil(waitMs / 1000)) };
  }
  const entry: RateLimitEntry = inWindow
    ? { count: existing.count + 1, windowStart: existing.windowStart }
    : { count: 1, windowStart: now };
  const ttlSeconds = Math.max(1, Math.ceil((entry.windowStart + windowMs - now) / 1000));
  await writeLimit(rateKey, entry, ttlSeconds);
  return { allowed: true };
}

export async function readLimitedBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; reason: 'too_large' | 'read_error' }> {
  const rawContentLength = request.headers.get('Content-Length');
  if (rawContentLength !== null && rawContentLength.trim() !== '') {
    const contentLength = Number(rawContentLength);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return { ok: false, reason: 'too_large' };
    }
  }

  if (request.body) {
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          void reader.cancel().catch(() => {});
          return { ok: false, reason: 'too_large' };
        }
        chunks.push(value);
      }
    } catch {
      void reader.cancel().catch(() => {});
      return { ok: false, reason: 'read_error' };
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore if already released
      }
    }
    const combined = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, text: new TextDecoder().decode(combined) };
  }

  try {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) {
      return { ok: false, reason: 'too_large' };
    }
    return { ok: true, text };
  } catch {
    return { ok: false, reason: 'read_error' };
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
    const response = await fetchWithTimeout(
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
      const response = await fetchWithTimeout(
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

function toTeamMember(member: DiscordMember, guildId: string): TeamMember {
  const user = member.user as DiscordUser;
  return {
    id: user.id,
    displayName: (
      member.nick?.trim() ||
      user.global_name?.trim() ||
      user.username
    ).trim(),
    username: user.username,
    avatarUrl: avatarFor(member, guildId),
  };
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

  const [errorCached, cached, stale] = await Promise.all([
    readCache<{ at: number }>(TEAM_ERROR_KEY),
    readCache<TeamMember[]>(TEAM_CACHE_KEY),
    readCache<TeamMember[]>(TEAM_STALE_KEY),
  ]);
  if (errorCached && Date.now() - errorCached.at < 30_000) {
    return stale ? { team: stale, status: 'ok' } : { team: null, status: 'discord_error' };
  }
  if (cached) return { team: cached, status: 'ok' };

  const headers = discordHeaders(token);

  try {
    let matchedMembers: DiscordMember[] = [];

    if (userIds.size > 0 && handles.size === 0 && roleIds.size === 0) {
      const results = await Promise.all(
        Array.from(userIds).map(async (userId) => {
          try {
            const response = await fetchWithTimeout(
              `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/members/${encodeURIComponent(userId)}`,
              { headers },
            );
            if (response.status === 404) return { member: null, failed: false };
            if (!response.ok) return { member: null, failed: true };
            const member = (await response.json()) as DiscordMember;
            return { member: member?.user ? member : null, failed: false };
          } catch {
            return { member: null, failed: true };
          }
        }),
      );

      const failedCount = results.filter((item) => item.failed).length;
      if (failedCount > 0) {
        if (stale) {
          await writeCache(TEAM_ERROR_KEY, { at: Date.now() }, 30);
          return { team: stale, status: 'ok' };
        }
        if (failedCount === results.length) {
          await writeCache(TEAM_ERROR_KEY, { at: Date.now() }, 30);
          return { team: null, status: 'discord_error' };
        }
        const partialTeam = results
          .map((item) => item.member)
          .filter((member): member is DiscordMember => Boolean(member?.user))
          .map((member) => toTeamMember(member, env.DISCORD_GUILD_ID))
          .sort((a, b) => a.username.localeCompare(b.username));
        await writeCache(TEAM_CACHE_KEY, partialTeam, 15);
        return { team: partialTeam, status: 'ok' };
      }

      matchedMembers = results
        .map((item) => item.member)
        .filter((member): member is DiscordMember => Boolean(member?.user));
    } else {
      const matchedById = new Map<string, DiscordMember>();
      const matchedUserIds = new Set<string>();
      const matchedHandles = new Set<string>();
      let after = '';

      for (let page = 0; page < MAX_MEMBER_PAGES; page += 1) {
        const query = after ? `limit=1000&after=${encodeURIComponent(after)}` : 'limit=1000';
        const response = await fetchWithTimeout(
          `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/members?${query}`,
          { headers },
        );

        if (!response.ok) {
          await writeCache(TEAM_ERROR_KEY, { at: Date.now() }, 30);
          return stale ? { team: stale, status: 'ok' } : { team: null, status: 'discord_error' };
        }

        const members = (await response.json()) as DiscordMember[];
        if (!Array.isArray(members)) {
          await writeCache(TEAM_ERROR_KEY, { at: Date.now() }, 30);
          return stale ? { team: stale, status: 'ok' } : { team: null, status: 'discord_error' };
        }

        for (const member of members) {
          const user = member.user;
          if (!user) continue;
          const normalized = normalizeHandle(user.username);
          const matchesId = userIds.has(user.id);
          const matchesHandle = handles.has(normalized);
          const matchesRole =
            roleIds.size > 0 && (member.roles ?? []).some((role) => roleIds.has(role));
          if (matchesId) matchedUserIds.add(user.id);
          if (matchesHandle) matchedHandles.add(normalized);
          if (matchesId || matchesHandle || matchesRole) {
            matchedById.set(user.id, member);
          }
        }

        if (members.length < 1000) break;
        if (
          roleIds.size === 0 &&
          matchedUserIds.size >= userIds.size &&
          matchedHandles.size >= handles.size
        ) {
          break;
        }
        const lastUserId = members[members.length - 1]?.user?.id;
        if (!lastUserId || lastUserId === after) break;
        after = lastUserId;
      }

      matchedMembers = Array.from(matchedById.values());
    }

    const team = matchedMembers
      .map((member) => toTeamMember(member, env.DISCORD_GUILD_ID))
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

export function parseUsernameLookup(raw: string): UsernameLookup | null {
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
    const response = await fetchWithTimeout(
      `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/members/search?query=${encodeURIComponent(lookup.query)}&limit=1000`,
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
    let after = '';
    for (let page = 0; page < MAX_BAN_PAGES; page += 1) {
      const query = after ? `limit=1000&after=${encodeURIComponent(after)}` : 'limit=1000';
      const response = await fetchWithTimeout(
        `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/bans?${query}`,
        { headers },
        BAN_FETCH_TIMEOUT_MS,
      );
      if (response.status === 401 || response.status === 403) {
        // the ban list is optional; a missing permission means "not found"
        break;
      }
      if (!response.ok) {
        console.warn(`resolve_bans_failed ${response.status}`);
        return { user: null, error: 'unavailable' };
      }

      const bans = (await response.json()) as DiscordBan[];
      if (!Array.isArray(bans)) return { user: null, error: 'unavailable' };

      const ban = bans.find((item) => {
        const user = item.user;
        return Boolean(user && usernameMatches(user, lookup));
      });

      if (ban?.user) {
        const profile = profileFromUser(ban.user);
        await Promise.all([writeCache(cacheKey, profile, 300), clearCache(missKey)]);
        return { user: profile, error: null };
      }

      if (bans.length < 1000) break;
      const lastUserId = bans[bans.length - 1]?.user?.id;
      if (!lastUserId || lastUserId === after) break;
      after = lastUserId;
    }
  } catch {
    return { user: null, error: 'unavailable' };
  }

  await writeCache(missKey, { missing: true }, 60);
  return { user: null, error: 'not_found' };
}

export function isDiscordSnowflake(value: string): boolean {
  return /^\d{17,20}$/.test(value);
}

/** short stable cache key for an ip address, so the raw ip is not stored. */
export function hashKey(value: string): string {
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
    const response = await fetchWithTimeout(
      `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}`,
      { headers: discordHeaders(token) },
    );
    if (!response.ok) return '';
    const guild = (await response.json()) as { owner_id?: string };
    if (typeof guild.owner_id !== 'string' || !isDiscordSnowflake(guild.owner_id)) return '';
    await writeCache(SANTA_OWNER_CACHE_KEY, { id: guild.owner_id }, 600);
    return guild.owner_id;
  } catch {
    return '';
  }
}

async function resolveGuildUser(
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
    const response = await fetchWithTimeout(
      `https://discord.com/api/v10/guilds/${env.DISCORD_GUILD_ID}/members/${handle}`,
      { headers: discordHeaders(token) },
    );
    if (response.status === 404) return { user: null, error: 'not_found_id' };
    if (!response.ok) {
      console.warn(`member_lookup_failed ${response.status}`);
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
    const response = await fetchWithTimeout(
      `https://discord.com/api/v10/channels/${channelId}/messages`,
      {
        method: 'POST',
        headers: { ...discordHeaders(token), 'Content-Type': 'application/json' },
        body: JSON.stringify(message),
      },
    );
    if (!response.ok) console.warn(`discord_message_failed ${response.status}`);
    return response.ok;
  } catch {
    console.warn('discord_message_network');
    return false;
  }
}

async function sendDiscordDm(
  token: string,
  recipientId: string,
  message: Record<string, unknown>,
): Promise<boolean> {
  try {
    const response = await fetchWithTimeout('https://discord.com/api/v10/users/@me/channels', {
      method: 'POST',
      headers: { ...discordHeaders(token), 'Content-Type': 'application/json' },
      body: JSON.stringify({ recipient_id: recipientId }),
    });
    if (!response.ok) {
      console.warn(`discord_dm_channel_failed ${response.status}`);
      return false;
    }
    const dm = (await response.json()) as { id?: string };
    if (!dm.id) return false;
    return sendDiscordMessage(token, dm.id, message);
  } catch {
    console.warn('discord_dm_network');
    return false;
  }
}

/** post a staff-bound message to the configured channel, or dm the recipients. */
async function deliverStaffMessage(
  env: Env,
  token: string,
  message: Record<string, unknown>,
  channelSetting: string | undefined,
  recipientsSetting: string | undefined,
): Promise<boolean> {
  const configuredChannel = (channelSetting ?? '').trim();
  const channelId = isDiscordSnowflake(configuredChannel) ? configuredChannel : '';
  if (configuredChannel && !channelId) console.warn('staff_invalid_channel');

  if (channelId) {
    return sendDiscordMessage(token, channelId, message);
  }

  const targets = list(recipientsSetting);
  if (targets.length === 0) {
    const ownerId = await fetchGuildOwnerId(env, token);
    if (ownerId) targets.push(ownerId);
  }

  let delivered = false;
  for (const targetId of targets) {
    if (!isDiscordSnowflake(targetId)) continue;
    if (await sendDiscordDm(token, targetId, message)) delivered = true;
  }
  return delivered;
}

interface CooldownCheck {
  retryAfter: number;
  cooldownKey: string;
  ipKey: string;
}

function getIpKey(request: Request, ipPrefix: string): { ipHash: string; ipKey: string } {
  const ip = (request.headers.get('CF-Connecting-IP') ?? '').trim();
  const ipHash = ip ? hashKey(ip) : '';
  const ipKey = ipHash ? `${ipPrefix}/${ipHash}` : '';
  return { ipHash, ipKey };
}

/** pre-lookup ip burst limit and ip cooldown so floods never hit discord. */
async function checkPreLookupLimits(
  ipHash: string,
  ipKey: string,
  burstPrefix: string,
  burstLimit: number,
  burstWindowSeconds: number,
  ipCooldownSeconds: number,
): Promise<number> {
  if (!ipHash) return 0;

  const burst = await checkFixedWindowRateLimit(
    `${burstPrefix}/${ipHash}`,
    burstLimit,
    burstWindowSeconds,
  );
  if (!burst.allowed) {
    return burst.retryAfter;
  }

  const preIpRecent = await readLimit<{ at: number }>(ipKey);
  const preIpWait = preIpRecent
    ? ipCooldownSeconds * 1000 - (Date.now() - preIpRecent.at)
    : 0;
  return preIpWait > 0 ? Math.max(1, Math.ceil(preIpWait / 1000)) : 0;
}

/** one post per user and per ip, with separate keys for each form. */
async function checkCooldown(
  userId: string,
  userPrefix: string,
  ipKey: string,
  userSeconds: number,
  ipSeconds: number,
): Promise<CooldownCheck> {
  const cooldownKey = `${userPrefix}/${userId}`;
  const now = Date.now();
  const userRecent = await readLimit<{ at: number }>(cooldownKey);
  const ipRecent = ipKey ? await readLimit<{ at: number }>(ipKey) : null;
  const userWait = userRecent ? userSeconds * 1000 - (now - userRecent.at) : 0;
  const ipWait = ipRecent ? ipSeconds * 1000 - (now - ipRecent.at) : 0;
  const waitMs = Math.max(userWait, ipWait);
  return {
    retryAfter: waitMs > 0 ? Math.max(1, Math.ceil(waitMs / 1000)) : 0,
    cooldownKey,
    ipKey,
  };
}

async function reserveCooldown(
  check: CooldownCheck,
  userSeconds: number,
  ipSeconds: number,
): Promise<void> {
  const at = Date.now();
  await Promise.all([
    writeLimit(check.cooldownKey, { at }, userSeconds),
    check.ipKey ? writeLimit(check.ipKey, { at }, ipSeconds) : Promise.resolve(),
  ]);
}

async function rollbackCooldown(check: CooldownCheck): Promise<void> {
  await Promise.all([
    clearLimit(check.cooldownKey),
    check.ipKey ? clearLimit(check.ipKey) : Promise.resolve(),
  ]);
}

/** the browser origin must be one of the site origins, when the request sends one. */
function rejectForeignOrigin(request: Request, env: Env, headers: Headers): Response | null {
  const origin = request.headers.get('Origin');
  if (!origin || isOriginAllowed(env, origin)) return null;
  return json({ ok: false, error: 'forbidden_origin' }, 403, headers);
}

/** resolve the sender to a yopi member, or return the answer to send back. */
async function resolveApplicant(
  env: Env,
  token: string,
  handle: string,
  unavailableError: string,
  headers: Headers,
): Promise<{ user: ResolvedUser } | { response: Response }> {
  const lookup = await resolveGuildUser(env, token, handle);
  if (lookup.error === 'invalid_username') {
    return { response: json({ ok: false, error: 'invalid_username' }, 400, headers) };
  }
  if (lookup.error === 'not_found') {
    return { response: json({ ok: false, error: 'not_found' }, 404, headers) };
  }
  if (lookup.error === 'not_found_id') {
    return { response: json({ ok: false, error: 'not_found_id' }, 404, headers) };
  }
  if (lookup.error === 'unavailable' || !lookup.user) {
    return {
      response: json(
        { ok: false, error: isDiscordSnowflake(handle) ? unavailableError : 'lookup_unavailable' },
        503,
        headers,
      ),
    };
  }
  return { user: lookup.user };
}

async function handleSantaLetter(request: Request, env: Env, headers: Headers): Promise<Response> {
  const foreignOrigin = rejectForeignOrigin(request, env, headers);
  if (foreignOrigin) return foreignOrigin;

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

  const bodyResult = await readLimitedBody(request, MAX_SANTA_BODY_BYTES);
  if (!bodyResult.ok) {
    if (bodyResult.reason === 'too_large') {
      return json({ ok: false, error: 'payload_too_large' }, 413, headers);
    }
    return json({ ok: false, error: 'invalid_json' }, 400, headers);
  }
  const rawText = bodyResult.text;

  let body: { handle?: unknown; wish?: unknown };
  try {
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ ok: false, error: 'invalid_json' }, 400, headers);
    }
    body = parsed as { handle?: unknown; wish?: unknown };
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

  const { ipHash, ipKey } = getIpKey(request, SANTA_IP_COOLDOWN_PREFIX);
  const preRetryAfter = await checkPreLookupLimits(
    ipHash,
    ipKey,
    SANTA_BURST_PREFIX,
    SANTA_BURST_LIMIT,
    SANTA_BURST_WINDOW_SECONDS,
    SANTA_IP_COOLDOWN_SECONDS,
  );
  if (preRetryAfter > 0) {
    return rateLimitedResponse('too_many_letters', preRetryAfter, headers);
  }

  const applicant = await resolveApplicant(env, token, handle, 'santa_unavailable', headers);
  if ('response' in applicant) return applicant.response;
  const userId = applicant.user.id;
  const username = applicant.user.username;

  const cooldown = await checkCooldown(
    userId,
    SANTA_COOLDOWN_PREFIX,
    ipKey,
    SANTA_COOLDOWN_SECONDS,
    SANTA_IP_COOLDOWN_SECONDS,
  );
  if (cooldown.retryAfter > 0) {
    return rateLimitedResponse('too_many_letters', cooldown.retryAfter, headers);
  }

  await reserveCooldown(cooldown, SANTA_COOLDOWN_SECONDS, SANTA_IP_COOLDOWN_SECONDS);

  const from = `@${username} · ${userId}`;
  const message = santaMessagePayload(wish, from, new Date().toISOString());
  const delivered = await deliverStaffMessage(
    env,
    token,
    message,
    env.SANTA_CHANNEL_ID,
    env.SANTA_RECIPIENT_IDS,
  );

  if (!delivered) {
    await rollbackCooldown(cooldown);
    return json({ ok: false, error: 'delivery_failed' }, 502, headers);
  }

  return json({ ok: true }, 200, headers);
}

function mediaApplicationPayload(
  application: {
    platforms: MediaPlatform[];
    tiktok: string;
    instagram: string;
    example: string;
    about: string;
  },
  from: string,
  submittedAt: string,
): Record<string, unknown> {
  const fields: Array<{ name: string; value: string }> = [
    { name: 'from', value: from },
    { name: 'platforms', value: application.platforms.join(', ') },
  ];
  if (application.platforms.includes('tiktok')) {
    fields.push({ name: 'tiktok', value: application.tiktok });
  }
  if (application.platforms.includes('instagram')) {
    fields.push({ name: 'instagram', value: application.instagram });
  }
  if (application.example) {
    fields.push({ name: 'example post', value: application.example });
  }

  return {
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: 'new media team application',
        description: application.about,
        color: MEDIA_EMBED_COLOR,
        fields,
        footer: { text: 'yopi · media team application' },
        timestamp: submittedAt,
      },
    ],
  };
}

async function handleMediaApplication(
  request: Request,
  env: Env,
  headers: Headers,
): Promise<Response> {
  const foreignOrigin = rejectForeignOrigin(request, env, headers);
  if (foreignOrigin) return foreignOrigin;

  const bodyResult = await readLimitedBody(request, MAX_MEDIA_BODY_BYTES);
  if (!bodyResult.ok) {
    if (bodyResult.reason === 'too_large') {
      return json({ ok: false, error: 'payload_too_large' }, 413, headers);
    }
    return json({ ok: false, error: 'invalid_json' }, 400, headers);
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(bodyResult.text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return json({ ok: false, error: 'invalid_json' }, 400, headers);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400, headers);
  }

  const handle = typeof body.handle === 'string' ? body.handle.trim().replace(/^@+/, '') : '';
  if (!handle) return json({ ok: false, error: 'invalid_username' }, 400, headers);

  const rawPlatforms: unknown[] = Array.isArray(body.platforms) ? body.platforms : [];
  const platforms = MEDIA_PLATFORMS.filter((platform) => rawPlatforms.includes(platform));
  const readText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
  const tiktok = readText(body.tiktok);
  const instagram = readText(body.instagram);
  const example = readText(body.example);
  const about = readText(body.about);

  const needsTiktok = platforms.includes('tiktok');
  const needsInstagram = platforms.includes('instagram');
  const valid =
    platforms.length > 0 &&
    tiktok.length <= MAX_MEDIA_PROFILE_LENGTH &&
    instagram.length <= MAX_MEDIA_PROFILE_LENGTH &&
    example.length <= MAX_MEDIA_EXAMPLE_LENGTH &&
    (!example || /^https?:\/\/\S+$/i.test(example)) &&
    about.length >= MIN_MEDIA_ABOUT_LENGTH &&
    about.length <= MAX_MEDIA_ABOUT_LENGTH &&
    (!needsTiktok || tiktok.length > 0) &&
    (!needsInstagram || instagram.length > 0);
  if (!valid) {
    return json({ ok: false, error: 'invalid_application' }, 400, headers);
  }

  const token = getBotToken(env);
  if (!token) {
    console.warn('media_missing_token');
    return json({ ok: false, error: 'media_unavailable' }, 503, headers);
  }

  const { ipHash, ipKey } = getIpKey(request, MEDIA_IP_COOLDOWN_PREFIX);
  const preRetryAfter = await checkPreLookupLimits(
    ipHash,
    ipKey,
    MEDIA_BURST_PREFIX,
    MEDIA_BURST_LIMIT,
    MEDIA_BURST_WINDOW_SECONDS,
    MEDIA_IP_COOLDOWN_SECONDS,
  );
  if (preRetryAfter > 0) {
    return rateLimitedResponse('too_many_applications', preRetryAfter, headers);
  }

  const applicant = await resolveApplicant(env, token, handle, 'media_unavailable', headers);
  if ('response' in applicant) return applicant.response;
  const userId = applicant.user.id;
  const username = applicant.user.username;

  const cooldown = await checkCooldown(
    userId,
    MEDIA_COOLDOWN_PREFIX,
    ipKey,
    MEDIA_COOLDOWN_SECONDS,
    MEDIA_IP_COOLDOWN_SECONDS,
  );
  if (cooldown.retryAfter > 0) {
    return rateLimitedResponse('too_many_applications', cooldown.retryAfter, headers);
  }

  await reserveCooldown(cooldown, MEDIA_COOLDOWN_SECONDS, MEDIA_IP_COOLDOWN_SECONDS);

  const from = `@${username} · ${userId}`;
  const message = mediaApplicationPayload(
    {
      platforms,
      tiktok: needsTiktok ? tiktok : '',
      instagram: needsInstagram ? instagram : '',
      example,
      about,
    },
    from,
    new Date().toISOString(),
  );
  const delivered = await deliverStaffMessage(
    env,
    token,
    message,
    env.MEDIA_CHANNEL_ID,
    env.MEDIA_RECIPIENT_IDS,
  );
  if (!delivered) {
    await rollbackCooldown(cooldown);
    return json({ ok: false, error: 'delivery_failed' }, 502, headers);
  }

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

    if (url.pathname === '/media') {
      if (request.method === 'POST') {
        return handleMediaApplication(request, env, headers);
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
        { ok: true, service: 'yopi live api', endpoints: ['/live', '/resolve', '/santa', '/media', '/health'] },
        200,
        headers,
      );
    }

    if (url.pathname === '/resolve') {
      const origin = request.headers.get('Origin');
      if (origin && !isOriginAllowed(env, origin)) {
        return json({ ok: false, error: 'forbidden_origin' }, 403, headers);
      }

      const ip = (request.headers.get('CF-Connecting-IP') ?? '').trim();
      if (ip) {
        const rate = await checkFixedWindowRateLimit(
          `${RESOLVE_RATE_PREFIX}/${hashKey(ip)}`,
          RESOLVE_RATE_LIMIT,
          RESOLVE_RATE_WINDOW_SECONDS,
        );
        if (!rate.allowed) {
          return rateLimitedResponse('too_many_requests', rate.retryAfter, headers);
        }
      }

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
