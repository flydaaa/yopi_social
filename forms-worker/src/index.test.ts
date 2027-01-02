import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import worker, { __resetRateLimitsForTests } from './index';
import type {
  DiscordButtonComponent,
  DiscordInteraction,
  DiscordMessagePayload,
  StoredApplication,
  WorkerEnv,
} from './types';

function createMockKv() {
  const store = new Map<string, { value: string; expirationTtl?: number }>();

  const kv = {
    async get(key: string): Promise<string | null> {
      return store.get(key)?.value ?? null;
    },
    async put(
      key: string,
      value: string,
      options?: { expirationTtl?: number },
    ): Promise<void> {
      store.set(key, { value, expirationTtl: options?.expirationTtl });
    },
    async delete(key: string): Promise<void> {
      store.delete(key);
    },
  };

  return {
    kv: kv as unknown as KVNamespace,
    store,
  };
}

function createMockCtx() {
  const pending: Promise<unknown>[] = [];
  const ctx = {
    waitUntil(promise: Promise<unknown>) {
      pending.push(promise);
    },
    passThroughOnException() {
      // noop
    },
    props: {},
    exports: {} as Cloudflare.Exports,
    mapVirtualHost() {
      return '';
    },
    tracing: {} as Tracing,
    abort() {
      // noop
    },
  } satisfies ExecutionContext;
  return {
    ctx,
    async flush() {
      await Promise.all(pending);
    },
  };
}

function bytesToHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function generateEd25519Keypair() {
  const pair = (await crypto.subtle.generateKey(
    { name: 'Ed25519' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair;
  const rawPublic = await crypto.subtle.exportKey('raw', pair.publicKey);
  return {
    privateKey: pair.privateKey,
    publicKeyHex: bytesToHex(rawPublic),
  };
}

async function signInteraction(
  privateKey: CryptoKey,
  body: string,
  timestamp: string,
): Promise<string> {
  const encoder = new TextEncoder();
  const tsBytes = encoder.encode(timestamp);
  const bodyBytes = encoder.encode(body);
  const buffer = new ArrayBuffer(tsBytes.length + bodyBytes.length);
  const message = new Uint8Array(buffer);
  message.set(tsBytes, 0);
  message.set(bodyBytes, tsBytes.length);

  const signature = await crypto.subtle.sign('Ed25519', privateKey, message);
  return bytesToHex(signature);
}

function getButtonIds(payload: DiscordMessagePayload): DiscordButtonComponent[] {
  return payload.components.flatMap((row) => row.components);
}

describe('yopi-forms worker', () => {
  let publicKeyHex = '';
  let privateKey: CryptoKey;
  let kvStore: ReturnType<typeof createMockKv>;
  let env: WorkerEnv;
  let recordedCalls: Array<{ method: string; url: string; body?: string }>;

  beforeAll(async () => {
    const keys = await generateEd25519Keypair();
    publicKeyHex = keys.publicKeyHex;
    privateKey = keys.privateKey;
  });

  beforeEach(() => {
    __resetRateLimitsForTests();
    kvStore = createMockKv();
    env = {
      APPLICATIONS_KV: kvStore.kv,
      ALLOWED_ORIGINS: 'https://yopi.social,http://localhost:5173',
      DISCORD_GUILD_ID: '1512127759579746314',
      FORMS_CHANNEL_ID: '111111111111111111',
      MOD_CHANNEL_ID: '222222222222222222',
      APPEALS_CHANNEL_ID: '333333333333333333',
      VOTER_ROLE_IDS: '444444444444444444',
      DECIDER_ROLE_IDS: '555555555555555555',
      AUTO_UNBAN_ON_ACCEPT: 'false',
      SERVER_INVITE_URL: 'https://discord.gg/yopi',
      RECORD_TTL_SECONDS: '7776000',
      DISCORD_BOT_TOKEN: 'test-bot-token',
      DISCORD_PUBLIC_KEY: publicKeyHex,
    };

    recordedCalls = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      recordedCalls.push({
        method,
        url,
        body: typeof init?.body === 'string' ? init.body : undefined,
      });

      if (method === 'POST' && /\/channels\/\d+\/messages$/.test(url)) {
        if (url.includes('/channels/999999999999999999/messages')) {
          return new Response(JSON.stringify({ id: 'dm-msg-1' }), { status: 200 });
        }
        return new Response(JSON.stringify({ id: '123456789012345678' }), {
          status: 200,
        });
      }

      if (method === 'PATCH' && /\/channels\/\d+\/messages\/\d+$/.test(url)) {
        return new Response(JSON.stringify({ id: '123456789012345678' }), {
          status: 200,
        });
      }

      if (method === 'POST' && url.endsWith('/users/@me/channels')) {
        return new Response(JSON.stringify({ id: '999999999999999999' }), {
          status: 200,
        });
      }

      if (method === 'DELETE' && /\/guilds\/\d+\/bans\/\d+$/.test(url)) {
        return new Response(null, { status: 204 });
      }

      return new Response('unexpected fetch', { status: 500 });
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  async function postSignedInteraction(
    interaction: DiscordInteraction,
    overrideEnv: WorkerEnv = env,
  ) {
    const body = JSON.stringify(interaction);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await signInteraction(privateKey, body, timestamp);
    const { ctx, flush } = createMockCtx();
    const request = new Request('https://yopi-forms.example/interactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Signature-Ed25519': signature,
        'X-Signature-Timestamp': timestamp,
      },
      body,
    });
    const response = await worker.fetch(request, overrideEnv, ctx);
    return { response, flush };
  }

  async function submitSample(
    overrides: Partial<{
      type: 'mod_application' | 'ban_appeal';
      discordUserId: string;
      discordUsername: string;
      ip: string;
    }> = {},
  ) {
    const { ctx } = createMockCtx();
    const request = new Request('https://yopi-forms.example/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://yopi.social',
        'CF-Connecting-IP': overrides.ip ?? '203.0.113.1',
      },
      body: JSON.stringify({
        type: overrides.type ?? 'mod_application',
        applicant: {
          discordUsername: overrides.discordUsername ?? 'alice',
          discordUserId: overrides.discordUserId ?? '123456789012345678',
          ageTimezone: '21 / UTC',
        },
        answers: {
          experience: 'Moderated a 5k member community.',
          agreesToRules: true,
        },
      }),
    });
    return worker.fetch(request, env, ctx);
  }

  it('responds ok on GET /health', async () => {
    const { ctx } = createMockCtx();
    const response = await worker.fetch(
      new Request('https://yopi-forms.example/health'),
      env,
      ctx,
    );
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('handles submission validation, CORS, chunked payload cap, rate limits, and success', async () => {
    // 403 disallowed Origin
    {
      const { ctx } = createMockCtx();
      const response = await worker.fetch(
        new Request('https://yopi-forms.example/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: 'https://evil.example',
          },
          body: '{}',
        }),
        env,
        ctx,
      );
      expect(response.status).toBe(403);
    }

    // 400 invalid discordUserId includes "discord user id"
    {
      const res = await submitSample({ discordUserId: 'not-a-snowflake', ip: '203.0.113.2' });
      expect(res.status).toBe(400);
      const data = (await res.json()) as { error: string };
      expect(data.error.toLowerCase()).toContain('discord user id');
    }

    // 413 chunked stream > 16KB without Content-Length
    {
      const { ctx } = createMockCtx();
      const chunk = new TextEncoder().encode('a'.repeat(5000));
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(chunk);
          controller.enqueue(chunk);
          controller.enqueue(chunk);
          controller.enqueue(chunk);
          controller.close();
        },
      });
      const request = new Request('https://yopi-forms.example/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://yopi.social',
          'CF-Connecting-IP': '203.0.113.3',
        },
        body: stream,
        // @ts-expect-error duplex required by Node undici for streaming request bodies
        duplex: 'half',
      });
      const response = await worker.fetch(request, env, ctx);
      expect(response.status).toBe(413);
    }

    // 200 valid submission posts buttons and writes KV
    const okRes = await submitSample({ ip: '203.0.113.4' });
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get('Access-Control-Allow-Origin')).toBe('https://yopi.social');
    const okData = (await okRes.json()) as {
      ok: boolean;
      trackingCode: string;
      status: string;
      submittedAt: string;
    };
    expect(okData.ok).toBe(true);
    expect(okData.status).toBe('pending');
    expect(okData.trackingCode).toMatch(/^yopi-m-[a-z2-9]{16}$/);

    // Verify posted message went to MOD_CHANNEL_ID with 4 buttons
    expect(recordedCalls).toHaveLength(1);
    const firstCall = recordedCalls[0];
    expect(firstCall.url).toContain('/channels/222222222222222222/messages');
    const postedBody = JSON.parse(firstCall.body ?? '{}') as DiscordMessagePayload;
    expect(postedBody.allowed_mentions).toEqual({ parse: [] });
    const buttons = getButtonIds(postedBody);
    expect(buttons).toHaveLength(4);
    expect(buttons.every((b) => b.disabled === false)).toBe(true);

    // Verify stored in KV with configured TTL
    const storedEntry = kvStore.store.get(`app:${okData.trackingCode}`);
    expect(storedEntry).toBeDefined();
    expect(storedEntry?.expirationTtl).toBe(7776000);

    // 429 per-user rate limit on immediate resubmit
    const dupRes = await submitSample({ ip: '203.0.113.5' });
    expect(dupRes.status).toBe(429);
    expect(dupRes.headers.get('Retry-After')).toBeTruthy();

    // 429 per-IP rate limit after 10 submissions from same IP
    for (let i = 0; i < 10; i += 1) {
      const r = await submitSample({
        discordUserId: `20000000000000000${i}`,
        ip: '203.0.113.99',
      });
      expect(r.status).toBe(200);
    }
    const ipLimited = await submitSample({
      discordUserId: '200000000000000099',
      ip: '203.0.113.99',
    });
    expect(ipLimited.status).toBe(429);
  });

  it('returns strictly sanitized public status payloads and gates inviteUrl', async () => {
    const { ctx } = createMockCtx();

    // 400 invalid code
    const badRes = await worker.fetch(
      new Request('https://yopi-forms.example/status?code=nope'),
      env,
      ctx,
    );
    expect(badRes.status).toBe(400);

    // 404 not found
    const missingRes = await worker.fetch(
      new Request('https://yopi-forms.example/status?code=yopi-m-23456789abcdefgh'),
      env,
      ctx,
    );
    expect(missingRes.status).toBe(404);

    // Seed accepted ban appeal and accepted mod application and rejected ban appeal
    const acceptedAppealCode = 'yopi-a-abcdefgh23456789';
    const rejectedAppealCode = 'yopi-a-23456789abcdefgh';
    const acceptedModCode = 'yopi-m-abcdefgh23456789';

    const makeStored = (
      code: string,
      type: StoredApplication['type'],
      status: StoredApplication['status'],
    ): StoredApplication => ({
      code,
      type,
      status,
      submittedAt: '2026-12-30T10:00:00.000Z',
      updatedAt: '2026-12-30T11:00:00.000Z',
      server: 'yopi',
      applicant: {
        discordUsername: 'secret-user',
        discordUserId: '123456789012345678',
      },
      answers: { privateAnswer: 'very secret' },
      discord: { channelId: '333333333333333333', messageId: '987654321098765432' },
      votes: { approve: ['111111111111111111'], deny: [] },
      decision: {
        status: status === 'accepted' ? 'accepted' : 'rejected',
        decidedAt: '2026-12-30T11:00:00.000Z',
        decidedById: '555555555555555555',
        decidedByTag: 'staff-lead',
        publicNote: 'Thanks for reaching out.',
        dmDelivered: true,
      },
    });

    await env.APPLICATIONS_KV.put(
      `app:${acceptedAppealCode}`,
      JSON.stringify(makeStored(acceptedAppealCode, 'ban_appeal', 'accepted')),
    );
    await env.APPLICATIONS_KV.put(
      `app:${rejectedAppealCode}`,
      JSON.stringify(makeStored(rejectedAppealCode, 'ban_appeal', 'rejected')),
    );
    await env.APPLICATIONS_KV.put(
      `app:${acceptedModCode}`,
      JSON.stringify(makeStored(acceptedModCode, 'mod_application', 'accepted')),
    );

    // Accepted ban appeal includes inviteUrl, excludes all private data
    const appealOkRes = await worker.fetch(
      new Request(`https://yopi-forms.example/status?code=${acceptedAppealCode.toUpperCase()}`),
      env,
      ctx,
    );
    expect(appealOkRes.status).toBe(200);
    expect(appealOkRes.headers.get('Cache-Control')).toBe('no-store');
    const appealOk = (await appealOkRes.json()) as Record<string, unknown>;
    expect(appealOk).toEqual({
      ok: true,
      type: 'ban_appeal',
      status: 'accepted',
      submittedAt: '2026-12-30T10:00:00.000Z',
      updatedAt: '2026-12-30T11:00:00.000Z',
      publicNote: 'Thanks for reaching out.',
      inviteUrl: 'https://discord.gg/yopi',
    });
    expect('votes' in appealOk).toBe(false);
    expect('applicant' in appealOk).toBe(false);
    expect('answers' in appealOk).toBe(false);
    expect('decision' in appealOk).toBe(false);
    expect('decidedById' in appealOk).toBe(false);

    // Rejected ban appeal does NOT include inviteUrl
    const appealNoRes = await worker.fetch(
      new Request(`https://yopi-forms.example/status?code=${rejectedAppealCode}`),
      env,
      ctx,
    );
    const appealNo = (await appealNoRes.json()) as Record<string, unknown>;
    expect('inviteUrl' in appealNo).toBe(false);

    // Accepted mod app does NOT include inviteUrl
    const modOkRes = await worker.fetch(
      new Request(`https://yopi-forms.example/status?code=${acceptedModCode}`),
      env,
      ctx,
    );
    const modOk = (await modOkRes.json()) as Record<string, unknown>;
    expect('inviteUrl' in modOk).toBe(false);
  });

  it('rejects invalid signatures and handles PING, voting, modals, and decision finalization with auto-unban', async () => {
    // 401 bad signature
    {
      const { ctx } = createMockCtx();
      const response = await worker.fetch(
        new Request('https://yopi-forms.example/interactions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Signature-Ed25519': '00'.repeat(64),
            'X-Signature-Timestamp': '1700000000',
          },
          body: JSON.stringify({ type: 1 }),
        }),
        env,
        ctx,
      );
      expect(response.status).toBe(401);
    }

    // PING -> { type: 1 }
    {
      const { response } = await postSignedInteraction({ type: 1 });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ type: 1 });
    }

    // Submit a ban appeal so we can test auto-unban on accept too
    const autoUnbanEnv: WorkerEnv = {
      ...env,
      AUTO_UNBAN_ON_ACCEPT: 'true',
    };
    const submitRes = await submitSample({
      type: 'ban_appeal',
      discordUserId: '777777777777777777',
      discordUsername: 'bob',
      ip: '203.0.113.20',
    });
    const { trackingCode } = (await submitRes.json()) as { trackingCode: string };
    recordedCalls.length = 0;

    // Unauthorized voter gets ephemeral denial (flags: 64)
    {
      const { response } = await postSignedInteraction({
        type: 3,
        member: { roles: ['999999999999999999'], permissions: '0', user: { id: '800000000000000001', username: 'guest' } },
        data: { custom_id: `vote:approve:${trackingCode}` },
      });
      const data = (await response.json()) as { type: number; data: { flags: number } };
      expect(data.type).toBe(4);
      expect(data.data.flags).toBe(64);
    }

    // Authorized voter approves -> status becomes under_review
    {
      const { response } = await postSignedInteraction({
        type: 3,
        member: { roles: ['444444444444444444'], permissions: '0', user: { id: '800000000000000002', username: 'mod1' } },
        data: { custom_id: `vote:approve:${trackingCode}` },
      });
      const data = (await response.json()) as { type: number; data: DiscordMessagePayload };
      expect(data.type).toBe(7);
      expect(data.data.embeds[0].title).toContain('Under Review');
      expect(getButtonIds(data.data)[0].label).toContain('(1)');
      const saved = JSON.parse(kvStore.store.get(`app:${trackingCode}`)!.value) as StoredApplication;
      expect(saved.status).toBe('under_review');
      expect(saved.votes.approve).toEqual(['800000000000000002']);
    }

    // Same voter switches approve -> deny
    {
      const { response } = await postSignedInteraction({
        type: 3,
        member: { roles: ['444444444444444444'], permissions: '0', user: { id: '800000000000000002', username: 'mod1' } },
        data: { custom_id: `vote:deny:${trackingCode}` },
      });
      const data = (await response.json()) as { type: number; data: DiscordMessagePayload };
      expect(data.type).toBe(7);
      expect(getButtonIds(data.data)[0].label).toContain('(0)');
      expect(getButtonIds(data.data)[1].label).toContain('(1)');
    }

    // Same voter toggles deny off -> back to pending
    {
      const { response } = await postSignedInteraction({
        type: 3,
        member: { roles: ['444444444444444444'], permissions: '0', user: { id: '800000000000000002', username: 'mod1' } },
        data: { custom_id: `vote:deny:${trackingCode}` },
      });
      const data = (await response.json()) as { type: number; data: DiscordMessagePayload };
      expect(data.type).toBe(7);
      expect(data.data.embeds[0].title).toContain('Pending');
      const saved = JSON.parse(kvStore.store.get(`app:${trackingCode}`)!.value) as StoredApplication;
      expect(saved.status).toBe('pending');
      expect(saved.votes).toEqual({ approve: [], deny: [] });
    }

    // Unauthorized decider (only has voter role) gets ephemeral denial
    {
      const { response } = await postSignedInteraction({
        type: 3,
        member: { roles: ['444444444444444444'], permissions: '0', user: { id: '800000000000000002', username: 'mod1' } },
        data: { custom_id: `decide:accept:${trackingCode}` },
      });
      const data = (await response.json()) as { type: number; data: { flags: number } };
      expect(data.type).toBe(4);
      expect(data.data.flags).toBe(64);
    }

    // Authorized decider opens Accept modal (type: 9)
    {
      const { response } = await postSignedInteraction({
        type: 3,
        member: { roles: ['555555555555555555'], permissions: '0', user: { id: '800000000000000003', username: 'lead' } },
        data: { custom_id: `decide:accept:${trackingCode}` },
      });
      const data = (await response.json()) as {
        type: number;
        data: { custom_id: string; title: string };
      };
      expect(data.type).toBe(9);
      expect(data.data.custom_id).toBe(`modal:accept:${trackingCode}`);
      expect(data.data.title).toBe('Accept Application');
    }

    // Modal submit finalizes, disables all 4 buttons, triggers waitUntil unban + DM + PATCH
    {
      const { response, flush } = await postSignedInteraction(
        {
          type: 5,
          member: { roles: ['555555555555555555'], permissions: '0', user: { id: '800000000000000003', username: 'lead' } },
          data: {
            custom_id: `modal:accept:${trackingCode}`,
            components: [
              {
                type: 1,
                components: [
                  {
                    type: 4,
                    custom_id: 'public_note',
                    value: 'Welcome back!',
                  },
                ],
              },
            ],
          },
        },
        autoUnbanEnv,
      );
      expect(response.status).toBe(200);
      const data = (await response.json()) as { type: number; data: DiscordMessagePayload };
      expect(data.type).toBe(7);
      expect(data.data.embeds[0].title).toContain('Accepted');
      expect(getButtonIds(data.data).every((b) => b.disabled === true)).toBe(true);

      await flush();

      const saved = JSON.parse(kvStore.store.get(`app:${trackingCode}`)!.value) as StoredApplication;
      expect(saved.status).toBe('accepted');
      expect(saved.decision?.publicNote).toBe('Welcome back!');
      expect(saved.decision?.dmDelivered).toBe(true);
      expect(saved.decision?.unbanned).toBe(true);

      const calledUrls = recordedCalls.map((c) => `${c.method} ${c.url}`);
      expect(calledUrls.some((u) => u.includes('DELETE') && u.includes('/guilds/1512127759579746314/bans/777777777777777777'))).toBe(true);
      expect(calledUrls.some((u) => u.includes('POST') && u.includes('/users/@me/channels'))).toBe(true);
      expect(calledUrls.some((u) => u.includes('POST') && u.includes('/channels/999999999999999999/messages'))).toBe(true);
      expect(calledUrls.some((u) => u.includes('PATCH') && u.includes('/channels/333333333333333333/messages/123456789012345678'))).toBe(true);
    }

    // Post-decision vote and decision attempts are blocked with ephemeral replies
    {
      const { response: voteRes } = await postSignedInteraction({
        type: 3,
        member: { roles: ['444444444444444444'], permissions: '0', user: { id: '800000000000000002', username: 'mod1' } },
        data: { custom_id: `vote:approve:${trackingCode}` },
      });
      const voteData = (await voteRes.json()) as { type: number; data: { flags: number } };
      expect(voteData.type).toBe(4);
      expect(voteData.data.flags).toBe(64);

      const { response: decideRes } = await postSignedInteraction({
        type: 3,
        member: { roles: ['555555555555555555'], permissions: '0', user: { id: '800000000000000003', username: 'lead' } },
        data: { custom_id: `decide:reject:${trackingCode}` },
      });
      const decideData = (await decideRes.json()) as { type: number; data: { flags: number } };
      expect(decideData.type).toBe(4);
      expect(decideData.data.flags).toBe(64);
    }
  });
});
