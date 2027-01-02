// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker, {
  __resetMemoryLimitsForTests,
  hashKey,
  isDiscordSnowflake,
  parseUsernameLookup,
} from './index';

type TestEnv = {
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
};

interface StoredCacheEntry {
  body: string;
  contentType: string;
}

function createMemoryCache(): {
  cache: Cache;
  seed: (url: string, data: unknown) => void;
  store: Map<string, StoredCacheEntry>;
} {
  const store = new Map<string, StoredCacheEntry>();

  const cache = {
    async match(request: RequestInfo | URL): Promise<Response | undefined> {
      const key = request instanceof Request ? request.url : String(request);
      const entry = store.get(key);
      if (!entry) return undefined;
      return new Response(entry.body, {
        status: 200,
        headers: { 'Content-Type': entry.contentType },
      });
    },
    async put(request: RequestInfo | URL, response: Response): Promise<void> {
      const key = request instanceof Request ? request.url : String(request);
      const body = await response.clone().text();
      store.set(key, {
        body,
        contentType: response.headers.get('Content-Type') ?? 'application/json',
      });
    },
    async delete(request: RequestInfo | URL): Promise<boolean> {
      const key = request instanceof Request ? request.url : String(request);
      return store.delete(key);
    },
  } as unknown as Cache;

  return {
    cache,
    store,
    seed(url: string, data: unknown) {
      store.set(url, {
        body: JSON.stringify(data),
        contentType: 'application/json',
      });
    },
  };
}

function createNoopCache(): Cache {
  return {
    async match(): Promise<Response | undefined> {
      return undefined;
    },
    async put(): Promise<void> {},
    async delete(): Promise<boolean> {
      return false;
    },
  } as unknown as Cache;
}

function setDefaultCache(cache: Cache): void {
  (globalThis as unknown as { caches: { default: Cache } }).caches = { default: cache };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const BASE_ENV: TestEnv = {
  DISCORD_BOT_TOKEN: 'test-bot-token',
  DISCORD_GUILD_ID: '100000000000000001',
  DISCORD_INVITE_CODE: 'yopi',
  ALLOWED_ORIGINS: 'https://yopi.social',
};

const TEAM_ERROR_KEY = 'https://yopi.social/__cache/team-error/v1';
const TEAM_STALE_KEY = 'https://yopi.social/__cache/team-stale/v1';
const TEAM_CACHE_KEY = 'https://yopi.social/__cache/team/v1';
const COUNTS_CACHE_KEY = 'https://yopi.social/__cache/counts/v3';
const RESOLVE_MISS_PREFIX = 'https://yopi.social/__cache/resolve-miss/v1';

function makeMember(index: number, overrides: Partial<{ id: string; username: string; roles: string[] }> = {}) {
  const id = overrides.id ?? String(200000000000000000n + BigInt(index));
  return {
    user: {
      id,
      username: overrides.username ?? `member_${index}`,
      global_name: `Member ${index}`,
      avatar: null,
    },
    roles: overrides.roles ?? [],
  };
}

describe('worker helpers', () => {
  it('parseUsernameLookup parses valid handles and rejects invalid ones', () => {
    expect(parseUsernameLookup('Alice')).toEqual({ query: 'alice', discriminator: undefined });
    expect(parseUsernameLookup('  @@Bob_123  ')).toEqual({
      query: 'bob_123',
      discriminator: undefined,
    });
    expect(parseUsernameLookup('Legacy#1234')).toEqual({
      query: 'legacy',
      discriminator: '1234',
    });

    expect(parseUsernameLookup('')).toBeNull();
    expect(parseUsernameLookup('@@@')).toBeNull();
    expect(parseUsernameLookup('a')).toBeNull();
    expect(parseUsernameLookup('a'.repeat(33))).toBeNull();
    expect(parseUsernameLookup('has space')).toBeNull();
    expect(parseUsernameLookup('bad#12')).toBeNull();
    expect(parseUsernameLookup('bad#abcd')).toBeNull();
  });

  it('isDiscordSnowflake accepts 17-20 digit numeric IDs only', () => {
    expect(isDiscordSnowflake('1'.repeat(17))).toBe(true);
    expect(isDiscordSnowflake('1'.repeat(20))).toBe(true);
    expect(isDiscordSnowflake('1'.repeat(16))).toBe(false);
    expect(isDiscordSnowflake('1'.repeat(21))).toBe(false);
    expect(isDiscordSnowflake('1234567890123456a')).toBe(false);
    expect(isDiscordSnowflake('')).toBe(false);
  });

  it('hashKey returns a deterministic non-raw base36 digest', () => {
    const ip = '203.0.113.42';
    const hashed = hashKey(ip);
    expect(hashed).toBe(hashKey(ip));
    expect(hashed).toMatch(/^[0-9a-z]+$/);
    expect(hashed).not.toBe(ip);
    expect(hashKey('203.0.113.43')).not.toBe(hashed);
  });
});

describe('worker routes', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    __resetMemoryLimitsForTests();
    setDefaultCache(createNoopCache());
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('GET /health returns 200 ok', async () => {
    const response = await worker.fetch(new Request('https://api.yopi.social/health'), BASE_ENV);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('GET / returns service metadata and endpoints list', async () => {
    const response = await worker.fetch(new Request('https://api.yopi.social/'), BASE_ENV);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      service: 'yopi live api',
      endpoints: ['/live', '/resolve', '/santa', '/media', '/health'],
    });
  });

  it('GET /live returns counts and team using direct member fetches when only TEAM_USER_IDS is set', async () => {
    const mem = createMemoryCache();
    setDefaultCache(mem.cache);

    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      requestedUrls.push(url);

      if (url.includes('/guilds/100000000000000001?with_counts=true')) {
        return jsonResponse({ approximate_member_count: 150, approximate_presence_count: 42 });
      }
      if (url.endsWith('/members/111111111111111111')) {
        return jsonResponse({
          user: { id: '111111111111111111', username: 'alice', global_name: 'Alice', avatar: null },
        });
      }
      if (url.endsWith('/members/222222222222222222')) {
        return jsonResponse({ message: 'Unknown Member' }, 404);
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;

    const env: TestEnv = {
      ...BASE_ENV,
      TEAM_USER_IDS: '111111111111111111,222222222222222222',
    };

    const response = await worker.fetch(new Request('https://api.yopi.social/live'), env);
    expect(response.status).toBe(200);
    const data = (await response.json()) as Record<string, unknown>;
    expect(data.ok).toBe(true);
    expect(data.total).toBe(150);
    expect(data.online).toBe(42);
    expect(data.offline).toBe(108);
    expect(data.countsStale).toBe(false);
    expect(data.teamStatus).toBe('ok');
    expect(data.team).toEqual([
      {
        id: '111111111111111111',
        displayName: 'Alice',
        username: 'alice',
        avatarUrl: expect.stringContaining('cdn.discordapp.com/embed/avatars/'),
      },
    ]);

    expect(requestedUrls.some((u) => u.includes('/members?limit=1000'))).toBe(false);
    expect(requestedUrls.some((u) => u.endsWith('/members/111111111111111111'))).toBe(true);
    expect(requestedUrls.some((u) => u.endsWith('/members/222222222222222222'))).toBe(true);
  });

  it('GET /live serves stale team with teamStatus ok during TEAM_ERROR_KEY backoff window', async () => {
    const mem = createMemoryCache();
    setDefaultCache(mem.cache);

    const staleTeam = [
      {
        id: '111111111111111111',
        displayName: 'Stale Alice',
        username: 'alice',
        avatarUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
      },
    ];
    mem.seed(COUNTS_CACHE_KEY, { online: 10, total: 50, fetchedAt: Date.now() });
    mem.seed(TEAM_ERROR_KEY, { at: Date.now() });
    mem.seed(TEAM_STALE_KEY, staleTeam);

    const fetchSpy = vi.fn(async () => {
      throw new Error('fetch should not be called during backoff');
    }) as typeof fetch;
    globalThis.fetch = fetchSpy;

    const env: TestEnv = {
      ...BASE_ENV,
      TEAM_USER_IDS: '111111111111111111',
    };

    const response = await worker.fetch(new Request('https://api.yopi.social/live'), env);
    expect(response.status).toBe(200);
    const data = (await response.json()) as Record<string, unknown>;
    expect(data.team).toEqual(staleTeam);
    expect(data.teamStatus).toBe('ok');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('GET /live paginates guild members across >1,000 entries when TEAM_HANDLES or TEAM_ROLE_IDS is set', async () => {
    const mem = createMemoryCache();
    setDefaultCache(mem.cache);

    const page1 = Array.from({ length: 1000 }, (_, i) => makeMember(i));
    const lastPage1Id = page1[999].user.id;
    const page2 = [
      makeMember(1000, { username: 'mod_two', roles: ['999999999999999999'] }),
      makeMember(1001, { username: 'handle_star' }),
    ];

    const memberUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('?with_counts=true')) {
        return jsonResponse({ approximate_member_count: 1002, approximate_presence_count: 50 });
      }
      if (url.includes('/members?')) {
        memberUrls.push(url);
        if (url.includes(`after=${lastPage1Id}`)) {
          return jsonResponse(page2);
        }
        return jsonResponse(page1);
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;

    const env: TestEnv = {
      ...BASE_ENV,
      TEAM_HANDLES: 'handle_star',
      TEAM_ROLE_IDS: '999999999999999999',
    };

    const response = await worker.fetch(new Request('https://api.yopi.social/live'), env);
    expect(response.status).toBe(200);
    const data = (await response.json()) as { team: Array<{ username: string }>; teamStatus: string };
    expect(data.teamStatus).toBe('ok');
    expect(data.team.map((m) => m.username)).toEqual(['handle_star', 'mod_two']);
    expect(memberUrls).toHaveLength(2);
    expect(memberUrls[1]).toContain(`after=${lastPage1Id}`);
  });

  it('GET /resolve returns 403 forbidden_origin for disallowed Origin', async () => {
    const response = await worker.fetch(
      new Request('https://api.yopi.social/resolve?username=alice', {
        headers: { Origin: 'https://evil.example' },
      }),
      BASE_ENV,
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ ok: false, error: 'forbidden_origin' });
  });

  it('GET /resolve returns 200 for a valid guild member', async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse([
        {
          user: { id: '123456789012345678', username: 'Alice' },
        },
      ]),
    ) as typeof fetch;

    const response = await worker.fetch(
      new Request('https://api.yopi.social/resolve?username=@alice', {
        headers: { Origin: 'https://yopi.social' },
      }),
      BASE_ENV,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      id: '123456789012345678',
      username: 'Alice',
    });
  });

  it('GET /resolve paginates bans across >1,000 entries to match a banned user', async () => {
    const bansPage1 = Array.from({ length: 1000 }, (_, i) => ({
      user: { id: String(300000000000000000n + BigInt(i)), username: `banned_${i}` },
    }));
    const lastBanId = bansPage1[999].user.id;
    const bansPage2 = [
      { user: { id: '300000000000001001', username: 'appealing_user' } },
    ];

    const banUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/members/search')) {
        return jsonResponse([]);
      }
      if (url.includes('/bans?')) {
        banUrls.push(url);
        if (url.includes(`after=${lastBanId}`)) {
          return jsonResponse(bansPage2);
        }
        return jsonResponse(bansPage1);
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;

    const response = await worker.fetch(
      new Request('https://api.yopi.social/resolve?username=appealing_user', {
        headers: { Origin: 'https://yopi.social' },
      }),
      BASE_ENV,
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      id: '300000000000001001',
      username: 'appealing_user',
    });
    expect(banUrls).toHaveLength(2);
    expect(banUrls[1]).toContain(`after=${lastBanId}`);
  });

  it('GET /resolve returns 429 too_many_requests with Retry-After after 15 requests/min from same IP', async () => {
    globalThis.fetch = vi.fn(async () =>
      jsonResponse([{ user: { id: '123456789012345678', username: 'alice' } }]),
    ) as typeof fetch;

    // Deliberately use a no-op cache to verify in-memory rate limiting
    setDefaultCache(createNoopCache());

    for (let i = 0; i < 15; i += 1) {
      const ok = await worker.fetch(
        new Request('https://api.yopi.social/resolve?username=alice', {
          headers: { 'CF-Connecting-IP': '203.0.113.10' },
        }),
        BASE_ENV,
      );
      expect(ok.status).toBe(200);
    }

    const limited = await worker.fetch(
      new Request('https://api.yopi.social/resolve?username=alice', {
        headers: { 'CF-Connecting-IP': '203.0.113.10' },
      }),
      BASE_ENV,
    );
    expect(limited.status).toBe(429);
    const retryAfter = Number(limited.headers.get('Retry-After'));
    expect(Number.isFinite(retryAfter) && retryAfter >= 1).toBe(true);
    const body = (await limited.json()) as { ok: boolean; error: string; retryAfter: number };
    expect(body.ok).toBe(false);
    expect(body.error).toBe('too_many_requests');
    expect(body.retryAfter).toBe(retryAfter);
  });

  it('POST /santa returns 413 payload_too_large via Content-Length and via UTF-8 body > 4096 bytes', async () => {
    const byHeader = await worker.fetch(
      new Request('https://api.yopi.social/santa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': '5000',
        },
        body: JSON.stringify({ handle: 'alice', wish: 'tiny' }),
      }),
      BASE_ENV,
    );
    expect(byHeader.status).toBe(413);
    expect(await byHeader.json()).toEqual({ ok: false, error: 'payload_too_large' });

    // Multi-byte UTF-8 characters (> 4096 bytes while character length < 4096)
    const multiByteWish = '🎄'.repeat(1100);
    expect(multiByteWish.length).toBeLessThan(4096);
    const payload = JSON.stringify({ handle: 'alice', wish: multiByteWish });
    expect(new TextEncoder().encode(payload).byteLength).toBeGreaterThan(4096);

    const byBodyBytes = await worker.fetch(
      new Request('https://api.yopi.social/santa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
      }),
      BASE_ENV,
    );
    expect(byBodyBytes.status).toBe(413);
    expect(await byBodyBytes.json()).toEqual({ ok: false, error: 'payload_too_large' });
  });

  it('POST /santa returns 410 santa_closed after SANTA_CLOSES_AT', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-26T00:00:00.000Z'));

    const response = await worker.fetch(
      new Request('https://api.yopi.social/santa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ handle: 'alice', wish: 'a cozy sweater' }),
      }),
      {
        ...BASE_ENV,
        SANTA_CLOSES_AT: '2026-12-25T23:59:59.000Z',
      },
    );

    expect(response.status).toBe(410);
    expect(await response.json()).toEqual({ ok: false, error: 'santa_closed' });
  });

  it('POST /santa returns 200 ok and enforces 429 too_many_letters cooldown even with no-op cache', async () => {
    const sentMessages: Array<Record<string, unknown>> = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/members/search')) {
        return jsonResponse([{ user: { id: '555555555555555555', username: 'alice' } }]);
      }
      if (url.includes('/channels/666666666666666666/messages')) {
        sentMessages.push(JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>);
        return jsonResponse({ id: '777777777777777777' }, 200);
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;

    setDefaultCache(createNoopCache());

    const env: TestEnv = {
      ...BASE_ENV,
      SANTA_CHANNEL_ID: '666666666666666666',
    };

    const first = await worker.fetch(
      new Request('https://api.yopi.social/santa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': 'https://yopi.social',
          'CF-Connecting-IP': '198.51.100.20',
        },
        body: JSON.stringify({ handle: 'alice', wish: 'a warm blanket' }),
      }),
      env,
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true });
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].allowed_mentions).toEqual({ parse: [] });

    const repeat = await worker.fetch(
      new Request('https://api.yopi.social/santa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': 'https://yopi.social',
          'CF-Connecting-IP': '198.51.100.21',
        },
        body: JSON.stringify({ handle: 'alice', wish: 'another wish' }),
      }),
      env,
    );
    expect(repeat.status).toBe(429);
    const retryAfter = Number(repeat.headers.get('Retry-After'));
    expect(Number.isFinite(retryAfter) && retryAfter >= 1).toBe(true);
    const body = (await repeat.json()) as { ok: boolean; error: string; retryAfter: number };
    expect(body.ok).toBe(false);
    expect(body.error).toBe('too_many_letters');
    expect(body.retryAfter).toBe(retryAfter);
  });

  it('uses in-isolate readCache/writeCache when caches.default is a no-op', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-29T00:00:00.000Z'));
    setDefaultCache(createNoopCache());

    let memberShouldFail = false;
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/guilds/100000000000000001?with_counts=true')) {
        return jsonResponse({ approximate_member_count: 100, approximate_presence_count: 25 });
      }
      if (url.endsWith('/members/111111111111111111')) {
        if (memberShouldFail) {
          return jsonResponse({ message: 'Internal Error' }, 500);
        }
        return jsonResponse({
          user: { id: '111111111111111111', username: 'alice', global_name: 'Alice', avatar: null },
        });
      }
      throw new Error(`unexpected fetch: ${url}`);
    });
    globalThis.fetch = fetchSpy as typeof fetch;

    const env: TestEnv = {
      ...BASE_ENV,
      TEAM_USER_IDS: '111111111111111111',
    };

    const first = await worker.fetch(new Request('https://api.yopi.social/live'), env);
    expect(first.status).toBe(200);
    const firstBody = (await first.json()) as { team: Array<{ username: string }>; teamStatus: string };
    expect(firstBody.teamStatus).toBe('ok');
    expect(firstBody.team.map((m) => m.username)).toEqual(['alice']);
    const initialCalls = fetchSpy.mock.calls.length;
    expect(initialCalls).toBe(2);

    // Second request hits in-isolate counts + team cache with zero Discord fetches
    const second = await worker.fetch(new Request('https://api.yopi.social/live'), env);
    expect(second.status).toBe(200);
    expect(await second.json()).toMatchObject({
      ok: true,
      total: 100,
      online: 25,
      teamStatus: 'ok',
      team: firstBody.team,
    });
    expect(fetchSpy).toHaveBeenCalledTimes(initialCalls);

    // Advance past team cache TTL (60s) while stale cache (600s) is still warm
    vi.advanceTimersByTime(61_000);
    memberShouldFail = true;

    const third = await worker.fetch(new Request('https://api.yopi.social/live'), env);
    expect(third.status).toBe(200);
    const thirdBody = (await third.json()) as { team: Array<{ username: string }>; teamStatus: string };
    expect(thirdBody.teamStatus).toBe('ok');
    expect(thirdBody.team).toEqual(firstBody.team);

    const memberCallsAfterFailure = fetchSpy.mock.calls.filter(([input]) => {
      const url = input instanceof Request ? input.url : String(input);
      return url.endsWith('/members/111111111111111111');
    }).length;
    expect(memberCallsAfterFailure).toBe(2);

    // Fourth request within TEAM_ERROR_KEY 30s backoff serves in-isolate TEAM_STALE_KEY without re-fetching member
    vi.advanceTimersByTime(10_000);
    const fourth = await worker.fetch(new Request('https://api.yopi.social/live'), env);
    expect(fourth.status).toBe(200);
    const fourthBody = (await fourth.json()) as { team: Array<{ username: string }>; teamStatus: string };
    expect(fourthBody.teamStatus).toBe('ok');
    expect(fourthBody.team).toEqual(firstBody.team);

    const memberCallsDuringBackoff = fetchSpy.mock.calls.filter(([input]) => {
      const url = input instanceof Request ? input.url : String(input);
      return url.endsWith('/members/111111111111111111');
    }).length;
    expect(memberCallsDuringBackoff).toBe(2);
  });

  it('POST /santa rejects chunked ReadableStream > 4096 bytes without Content-Length with 413', async () => {
    const chunk = new Uint8Array(1024).fill(97); // 'a'
    let emitted = 0;
    const cancelSpy = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (emitted >= 5) {
          controller.close();
          return;
        }
        emitted += 1;
        controller.enqueue(chunk);
      },
      cancel: cancelSpy,
    });

    const request = new Request('https://api.yopi.social/santa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: stream,
      duplex: 'half',
    } as RequestInit & { duplex: 'half' });
    expect(request.headers.get('Content-Length')).toBeNull();

    const response = await worker.fetch(request, BASE_ENV);
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ ok: false, error: 'payload_too_large' });
    expect(cancelSpy).toHaveBeenCalled();
  });

  it('POST /santa enforces burst IP rate limit before calling Discord lookup on repeated invalid handles', async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error('Discord lookup should not be called');
    }) as typeof fetch;
    globalThis.fetch = fetchSpy;

    const env: TestEnv = {
      ...BASE_ENV,
      SANTA_CHANNEL_ID: '666666666666666666',
    };

    for (let i = 0; i < 15; i += 1) {
      const response = await worker.fetch(
        new Request('https://api.yopi.social/santa', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Origin': 'https://yopi.social',
            'CF-Connecting-IP': '198.51.100.77',
          },
          body: JSON.stringify({ handle: 'a', wish: 'snow' }),
        }),
        env,
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, error: 'invalid_username' });
    }

    // 16th request uses a valid handle, proving 429 fires before Discord lookup
    const limited = await worker.fetch(
      new Request('https://api.yopi.social/santa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': 'https://yopi.social',
          'CF-Connecting-IP': '198.51.100.77',
        },
        body: JSON.stringify({ handle: 'alice', wish: 'snow' }),
      }),
      env,
    );
    expect(limited.status).toBe(429);
    const retryAfter = Number(limited.headers.get('Retry-After'));
    expect(Number.isFinite(retryAfter) && retryAfter >= 1).toBe(true);
    expect(await limited.json()).toEqual({
      ok: false,
      error: 'too_many_letters',
      retryAfter,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('POST /santa clears cooldown entries after failed delivery so the user can retry immediately', async () => {
    let deliveryAttempts = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/members/search')) {
        return jsonResponse([{ user: { id: '555555555555555555', username: 'alice' } }]);
      }
      if (url.includes('/channels/666666666666666666/messages')) {
        deliveryAttempts += 1;
        if (deliveryAttempts === 1) {
          return jsonResponse({ message: 'Server Error' }, 500);
        }
        return jsonResponse({ id: '777777777777777777' }, 200);
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;

    const env: TestEnv = {
      ...BASE_ENV,
      SANTA_CHANNEL_ID: '666666666666666666',
    };

    const first = await worker.fetch(
      new Request('https://api.yopi.social/santa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': 'https://yopi.social',
          'CF-Connecting-IP': '198.51.100.88',
        },
        body: JSON.stringify({ handle: 'alice', wish: 'hot cocoa' }),
      }),
      env,
    );
    expect(first.status).toBe(502);
    expect(await first.json()).toEqual({ ok: false, error: 'delivery_failed' });

    const retry = await worker.fetch(
      new Request('https://api.yopi.social/santa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Origin': 'https://yopi.social',
          'CF-Connecting-IP': '198.51.100.88',
        },
        body: JSON.stringify({ handle: 'alice', wish: 'hot cocoa' }),
      }),
      env,
    );
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ ok: true });
    expect(deliveryAttempts).toBe(2);
  });

  it('GET /live partial TEAM_USER_IDS failure serves TEAM_STALE_KEY instead of poisoning it', async () => {
    const mem = createMemoryCache();
    setDefaultCache(mem.cache);

    const fullTeam = [
      {
        id: '111111111111111111',
        displayName: 'Alice',
        username: 'alice',
        avatarUrl: 'https://cdn.discordapp.com/embed/avatars/0.png',
      },
      {
        id: '222222222222222222',
        displayName: 'Bob',
        username: 'bob',
        avatarUrl: 'https://cdn.discordapp.com/embed/avatars/1.png',
      },
    ];
    mem.seed(COUNTS_CACHE_KEY, { online: 10, total: 50, fetchedAt: Date.now() });
    mem.seed(TEAM_STALE_KEY, fullTeam);

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith('/members/111111111111111111')) {
        return jsonResponse({
          user: { id: '111111111111111111', username: 'alice', global_name: 'Alice', avatar: null },
        });
      }
      if (url.endsWith('/members/222222222222222222')) {
        return jsonResponse({ message: 'Internal Error' }, 500);
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;

    const env: TestEnv = {
      ...BASE_ENV,
      TEAM_USER_IDS: '111111111111111111,222222222222222222',
    };

    const response = await worker.fetch(new Request('https://api.yopi.social/live'), env);
    expect(response.status).toBe(200);
    const data = (await response.json()) as { team: unknown; teamStatus: string };
    expect(data.teamStatus).toBe('ok');
    expect(data.team).toEqual(fullTeam);
    expect(JSON.parse(mem.store.get(TEAM_STALE_KEY)?.body ?? 'null')).toEqual(fullTeam);
    expect(mem.store.has(TEAM_ERROR_KEY)).toBe(true);
  });

  it('GET /live partial TEAM_USER_IDS failure without stale cache does not poison TEAM_STALE_KEY', async () => {
    const mem = createMemoryCache();
    setDefaultCache(mem.cache);
    mem.seed(COUNTS_CACHE_KEY, { online: 10, total: 50, fetchedAt: Date.now() });

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith('/members/111111111111111111')) {
        return jsonResponse({
          user: { id: '111111111111111111', username: 'alice', global_name: 'Alice', avatar: null },
        });
      }
      if (url.endsWith('/members/222222222222222222')) {
        return jsonResponse({ message: 'Internal Error' }, 500);
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;

    const env: TestEnv = {
      ...BASE_ENV,
      TEAM_USER_IDS: '111111111111111111,222222222222222222',
    };

    const response = await worker.fetch(new Request('https://api.yopi.social/live'), env);
    expect(response.status).toBe(200);
    const data = (await response.json()) as { team: Array<{ username: string }>; teamStatus: string };
    expect(data.teamStatus).toBe('ok');
    expect(data.team.map((m) => m.username)).toEqual(['alice']);
    expect(mem.store.has(TEAM_STALE_KEY)).toBe(false);
    expect(mem.store.has(TEAM_CACHE_KEY)).toBe(true);
  });

  it('GET /resolve returns 503 without caching not_found on /bans 429, 500, or network error, while 403 caches not_found', async () => {
    const mem = createMemoryCache();
    setDefaultCache(mem.cache);

    const failures: Array<{ username: string; handler: () => Promise<Response> }> = [
      {
        username: 'ghost429',
        handler: async () => jsonResponse({ message: 'Rate limited' }, 429),
      },
      {
        username: 'ghost500',
        handler: async () => jsonResponse({ message: 'Server error' }, 500),
      },
      {
        username: 'ghosterr',
        handler: async () => {
          throw new Error('network failure');
        },
      },
    ];

    for (const { username, handler } of failures) {
      globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
        const url = input instanceof Request ? input.url : String(input);
        if (url.includes('/members/search')) return jsonResponse([]);
        if (url.includes('/bans?')) return handler();
        throw new Error(`unexpected fetch: ${url}`);
      }) as typeof fetch;

      const response = await worker.fetch(
        new Request(`https://api.yopi.social/resolve?username=${username}`, {
          headers: { Origin: 'https://yopi.social' },
        }),
        BASE_ENV,
      );
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ ok: false, error: 'lookup_unavailable' });
      expect(mem.store.has(`${RESOLVE_MISS_PREFIX}/${username}`)).toBe(false);
    }

    // 403 on /bans is treated as optional permission -> 404 not_found and cached as miss
    const forbiddenFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/members/search')) return jsonResponse([]);
      if (url.includes('/bans?')) return jsonResponse({ message: 'Missing Access' }, 403);
      throw new Error(`unexpected fetch: ${url}`);
    });
    globalThis.fetch = forbiddenFetch as typeof fetch;

    const first403 = await worker.fetch(
      new Request('https://api.yopi.social/resolve?username=ghost403', {
        headers: { Origin: 'https://yopi.social' },
      }),
      BASE_ENV,
    );
    expect(first403.status).toBe(404);
    expect(await first403.json()).toEqual({ ok: false, error: 'not_found' });
    expect(mem.store.has(`${RESOLVE_MISS_PREFIX}/ghost403`)).toBe(true);
    const callsAfter403 = forbiddenFetch.mock.calls.length;

    const second403 = await worker.fetch(
      new Request('https://api.yopi.social/resolve?username=ghost403', {
        headers: { Origin: 'https://yopi.social' },
      }),
      BASE_ENV,
    );
    expect(second403.status).toBe(404);
    expect(await second403.json()).toEqual({ ok: false, error: 'not_found' });
    expect(forbiddenFetch).toHaveBeenCalledTimes(callsAfter403);
  });

  it('GET /resolve queries Discord /members/search with limit=1000', async () => {
    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      requestedUrls.push(url);
      return jsonResponse([{ user: { id: '123456789012345678', username: 'alice' } }]);
    }) as typeof fetch;

    const response = await worker.fetch(
      new Request('https://api.yopi.social/resolve?username=alice', {
        headers: { Origin: 'https://yopi.social' },
      }),
      BASE_ENV,
    );
    expect(response.status).toBe(200);
    expect(requestedUrls).toEqual([
      'https://discord.com/api/v10/guilds/100000000000000001/members/search?query=alice&limit=1000',
    ]);
  });

  it('GET /media returns 405 method_not_allowed with Allow header', async () => {
    const response = await worker.fetch(new Request('https://api.yopi.social/media'), BASE_ENV);
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBe('POST, OPTIONS');
    expect(await response.json()).toEqual({ ok: false, error: 'method_not_allowed' });
  });

  it('POST /media returns 403 forbidden_origin for disallowed Origin', async () => {
    const response = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://evil.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ handle: 'alice' }),
      }),
      BASE_ENV,
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ ok: false, error: 'forbidden_origin' });
  });

  it('POST /media returns 413 payload_too_large for Content-Length and chunked stream > 8192 bytes', async () => {
    const oversized = JSON.stringify({
      handle: 'alice',
      platforms: ['tiktok'],
      tiktok: '@alice',
      about: 'a'.repeat(9000),
    });

    const withLength = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://yopi.social',
          'Content-Type': 'application/json',
          'Content-Length': String(new TextEncoder().encode(oversized).byteLength),
        },
        body: oversized,
      }),
      BASE_ENV,
    );
    expect(withLength.status).toBe(413);
    expect(await withLength.json()).toEqual({ ok: false, error: 'payload_too_large' });

    const chunk = new TextEncoder().encode('x'.repeat(2500));
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < 4; i += 1) {
          controller.enqueue(chunk);
        }
        controller.close();
      },
    });
    const chunkedInit = {
      method: 'POST',
      headers: {
        Origin: 'https://yopi.social',
        'Content-Type': 'application/json',
      },
      body: stream,
      duplex: 'half',
    } as RequestInit;
    const streamed = await worker.fetch(new Request('https://api.yopi.social/media', chunkedInit), BASE_ENV);
    expect(streamed.status).toBe(413);
    expect(await streamed.json()).toEqual({ ok: false, error: 'payload_too_large' });
  });

  it('POST /media validates JSON shape and application fields', async () => {
    const badPayloads: Array<{ body: string; error: string }> = [
      { body: '{not-json', error: 'invalid_json' },
      { body: '[]', error: 'invalid_json' },
      { body: JSON.stringify({ handle: '   ' }), error: 'invalid_username' },
      {
        body: JSON.stringify({
          handle: 'alice',
          platforms: [],
          about: 'i make great edits and recaps for discord servers.',
        }),
        error: 'invalid_application',
      },
      {
        body: JSON.stringify({
          handle: 'alice',
          platforms: ['tiktok'],
          tiktok: '',
          about: 'i make great edits and recaps for discord servers.',
        }),
        error: 'invalid_application',
      },
      {
        body: JSON.stringify({
          handle: 'alice',
          platforms: ['tiktok'],
          tiktok: '@alice',
          example: 'not-a-url',
          about: 'i make great edits and recaps for discord servers.',
        }),
        error: 'invalid_application',
      },
      {
        body: JSON.stringify({
          handle: 'alice',
          platforms: ['instagram'],
          instagram: '@alice',
          about: 'too short',
        }),
        error: 'invalid_application',
      },
    ];

    for (const item of badPayloads) {
      const response = await worker.fetch(
        new Request('https://api.yopi.social/media', {
          method: 'POST',
          headers: {
            Origin: 'https://yopi.social',
            'Content-Type': 'application/json',
          },
          body: item.body,
        }),
        BASE_ENV,
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ ok: false, error: item.error });
    }
  });

  it('POST /media returns 503 media_unavailable when DISCORD_BOT_TOKEN is missing', async () => {
    const envWithoutToken: TestEnv = { ...BASE_ENV, DISCORD_BOT_TOKEN: '' };
    const response = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://yopi.social',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          handle: 'alice',
          platforms: ['tiktok'],
          tiktok: '@alice',
          about: 'i make minecraft edits and event recaps for yopi.',
        }),
      }),
      envWithoutToken,
    );
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, error: 'media_unavailable' });
  });

  it('POST /media enforces pre-lookup IP burst limit before calling Discord', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/members/search')) return jsonResponse([]);
      if (url.includes('/bans?')) return jsonResponse([]);
      throw new Error(`unexpected fetch: ${url}`);
    });
    globalThis.fetch = fetchMock as typeof fetch;

    for (let i = 0; i < 15; i += 1) {
      const res = await worker.fetch(
        new Request('https://api.yopi.social/media', {
          method: 'POST',
          headers: {
            Origin: 'https://yopi.social',
            'Content-Type': 'application/json',
            'CF-Connecting-IP': '198.51.100.42',
          },
          body: JSON.stringify({
            handle: `missing${i}`,
            platforms: ['tiktok'],
            tiktok: '@alice',
            about: 'i make minecraft edits and event recaps for yopi.',
          }),
        }),
        BASE_ENV,
      );
      expect(res.status).toBe(404);
    }

    const callsBeforeBurst = fetchMock.mock.calls.length;
    const blocked = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://yopi.social',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.42',
        },
        body: JSON.stringify({
          handle: 'missing99',
          platforms: ['tiktok'],
          tiktok: '@alice',
          about: 'i make minecraft edits and event recaps for yopi.',
        }),
      }),
      BASE_ENV,
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBeTruthy();
    expect(await blocked.json()).toMatchObject({ ok: false, error: 'too_many_applications' });
    expect(fetchMock).toHaveBeenCalledTimes(callsBeforeBurst);
  });

  it('POST /media delivers to MEDIA_CHANNEL_ID, falls back to DM, and enforces cooldowns', async () => {
    let postedBody: Record<string, unknown> | null = null;
    const postedUrls: string[] = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/members/search')) {
        return jsonResponse([{ user: { id: '123456789012345678', username: 'alice' } }]);
      }
      if (url.includes('/messages')) {
        postedUrls.push(url);
        postedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        return jsonResponse({ id: '999999999999999999' });
      }
      if (url.endsWith('/users/@me/channels')) {
        return jsonResponse({ id: '888888888888888888' });
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;

    const channelEnv: TestEnv = {
      ...BASE_ENV,
      MEDIA_CHANNEL_ID: '777777777777777777',
    };

    const payload = {
      handle: 'alice',
      platforms: ['tiktok', 'instagram'],
      tiktok: '@alice.tt',
      instagram: '@alice.ig',
      example: 'https://tiktok.com/@alice/video/1',
      about: 'i make minecraft edits and event recaps for yopi.',
    };

    const first = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://yopi.social',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.10',
        },
        body: JSON.stringify(payload),
      }),
      channelEnv,
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true });
    expect(postedUrls[0]).toBe('https://discord.com/api/v10/channels/777777777777777777/messages');
    expect(postedBody).toMatchObject({ allowed_mentions: { parse: [] } });

    const ipCooldown = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://yopi.social',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.10',
        },
        body: JSON.stringify(payload),
      }),
      channelEnv,
    );
    expect(ipCooldown.status).toBe(429);
    expect(ipCooldown.headers.get('Retry-After')).toBeTruthy();
    expect(await ipCooldown.json()).toMatchObject({ ok: false, error: 'too_many_applications' });

    const userCooldown = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://yopi.social',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.11',
        },
        body: JSON.stringify(payload),
      }),
      channelEnv,
    );
    expect(userCooldown.status).toBe(429);
    expect(await userCooldown.json()).toMatchObject({ ok: false, error: 'too_many_applications' });

    __resetMemoryLimitsForTests();
    const dmEnv: TestEnv = {
      ...BASE_ENV,
      MEDIA_RECIPIENT_IDS: '666666666666666666',
    };
    const dmResponse = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://yopi.social',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.12',
        },
        body: JSON.stringify(payload),
      }),
      dmEnv,
    );
    expect(dmResponse.status).toBe(200);
    expect(postedUrls[1]).toBe('https://discord.com/api/v10/channels/888888888888888888/messages');
  });

  it('POST /media rolls back cooldowns after 502 delivery_failed so retry succeeds', async () => {
    let deliveryAttempts = 0;

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.includes('/members/search')) {
        return jsonResponse([{ user: { id: '123456789012345678', username: 'alice' } }]);
      }
      if (url.includes('/messages')) {
        deliveryAttempts += 1;
        if (deliveryAttempts === 1) return jsonResponse({ message: 'error' }, 500);
        return jsonResponse({ id: '999999999999999999' });
      }
      throw new Error(`unexpected fetch: ${url}`);
    }) as typeof fetch;

    const env: TestEnv = {
      ...BASE_ENV,
      MEDIA_CHANNEL_ID: '777777777777777777',
    };

    const body = JSON.stringify({
      handle: 'alice',
      platforms: ['tiktok'],
      tiktok: '@alice',
      about: 'i make minecraft edits and event recaps for yopi.',
    });

    const first = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://yopi.social',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.99',
        },
        body,
      }),
      env,
    );
    expect(first.status).toBe(502);
    expect(await first.json()).toEqual({ ok: false, error: 'delivery_failed' });

    const retry = await worker.fetch(
      new Request('https://api.yopi.social/media', {
        method: 'POST',
        headers: {
          Origin: 'https://yopi.social',
          'Content-Type': 'application/json',
          'CF-Connecting-IP': '198.51.100.99',
        },
        body,
      }),
      env,
    );
    expect(retry.status).toBe(200);
    expect(await retry.json()).toEqual({ ok: true });
    expect(deliveryAttempts).toBe(2);
  });
});
