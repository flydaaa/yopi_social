import {
  generateTrackingCode,
  isValidTrackingCode,
  normalizeTrackingCode,
  verifyDiscordSignature,
} from './crypto';
import {
  buildApplicationMessage,
  buildDecisionDmEmbed,
  buildDecisionModal,
  canDecide,
  canVote,
  patchChannelMessage,
  postChannelMessage,
  sendUserDm,
  unbanGuildMember,
} from './discord';
import type {
  ApplicationType,
  DecisionStatus,
  DiscordInteraction,
  PublicStatusPayload,
  StoredApplication,
  WorkerEnv,
} from './types';

const MAX_SUBMIT_BODY_BYTES = 16_384;
const MAX_INTERACTION_BODY_BYTES = 65_536;
const MAX_RATE_LIMIT_ENTRIES = 2_000;
const DEFAULT_TTL_SECONDS = 7_776_000; // 90 days
const MAX_PUBLIC_NOTE_LENGTH = 400;
const SNOWFLAKE_REGEX = /^\d{17,20}$/;

const IP_SUBMIT_LIMIT = 10;
const IP_SUBMIT_WINDOW_MS = 10 * 60 * 1000;
const USER_SUBMIT_LIMIT = 1;
const USER_SUBMIT_WINDOW_MS = 60 * 1000;
const IP_STATUS_LIMIT = 30;
const IP_STATUS_WINDOW_MS = 60 * 1000;

const VOTE_CUSTOM_ID_REGEX = /^vote:(approve|deny):(yopi-[ma]-[a-z2-9]{16})$/;
const DECIDE_CUSTOM_ID_REGEX = /^decide:(accept|reject):(yopi-[ma]-[a-z2-9]{16})$/;
const MODAL_CUSTOM_ID_REGEX = /^modal:(accept|reject):(yopi-[ma]-[a-z2-9]{16})$/;

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitEntry>();

export function __resetRateLimitsForTests(): void {
  rateLimitStore.clear();
}

function logEvent(
  level: 'info' | 'warn' | 'error',
  event: string,
  fields: Record<string, unknown> = {},
): void {
  const payload = JSON.stringify({
    level,
    event,
    ts: new Date().toISOString(),
    ...fields,
  });
  if (level === 'error') {
    console.error(payload);
  } else if (level === 'warn') {
    console.warn(payload);
  } else {
    console.log(payload);
  }
}

function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now = Date.now(),
): { allowed: true } | { allowed: false; retryAfterSeconds: number } {
  if (rateLimitStore.size >= MAX_RATE_LIMIT_ENTRIES) {
    for (const [entryKey, entry] of rateLimitStore) {
      if (entry.resetAt <= now) {
        rateLimitStore.delete(entryKey);
      }
    }
    while (rateLimitStore.size >= MAX_RATE_LIMIT_ENTRIES) {
      const oldestKey = rateLimitStore.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      rateLimitStore.delete(oldestKey);
    }
  }

  const existing = rateLimitStore.get(key);
  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true };
  }

  if (existing.count >= limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  existing.count += 1;
  return { allowed: true };
}

function parseAllowedOrigins(raw: string): Set<string> {
  const origins = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (trimmed) {
      origins.add(trimmed);
    }
  }
  return origins;
}

function buildCorsHeaders(
  request: Request,
  env: WorkerEnv,
): { allowed: boolean; headers: Record<string, string> } {
  const origin = request.headers.get('Origin');
  if (!origin) {
    return { allowed: true, headers: {} };
  }

  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  if (!allowedOrigins.has(origin)) {
    return { allowed: false, headers: { Vary: 'Origin' } };
  }

  return {
    allowed: true,
    headers: {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    },
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

function ephemeralReply(content: string): Response {
  return jsonResponse(
    {
      type: 4,
      data: {
        content,
        flags: 64,
        allowed_mentions: { parse: [] },
      },
    },
    200,
  );
}

function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) {
    return cfIp.trim();
  }
  const forwarded = request.headers.get('X-Forwarded-For');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  return 'unknown';
}

function getRecordTtl(env: WorkerEnv): number {
  const parsed = Number(env.RECORD_TTL_SECONDS);
  if (Number.isFinite(parsed) && parsed >= 60) {
    return Math.floor(parsed);
  }
  return DEFAULT_TTL_SECONDS;
}

async function readLimitedBytes(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; bytes: Uint8Array<ArrayBuffer> } | { ok: false; reason: 'too_large' }> {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      return { ok: false, reason: 'too_large' };
    }
  }

  if (!request.body) {
    const text = await request.text();
    const encoded = textEncoder.encode(text);
    if (encoded.byteLength > maxBytes) {
      return { ok: false, reason: 'too_large' };
    }
    const buffer = new ArrayBuffer(encoded.byteLength);
    const bytes = new Uint8Array(buffer);
    bytes.set(encoded);
    return { ok: true, bytes };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { ok: false, reason: 'too_large' };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combinedBuffer = new ArrayBuffer(total);
  const combined = new Uint8Array(combinedBuffer);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes: combined };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface ParsedSubmission {
  type: ApplicationType;
  server: string;
  applicant: {
    discordUsername: string;
    discordUserId: string;
    ageTimezone?: string;
  };
  answers: Record<string, string | boolean>;
}

function validateSubmissionPayload(
  raw: unknown,
): { ok: true; data: ParsedSubmission } | { ok: false; error: string } {
  if (!isPlainObject(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const type = raw.type;
  if (type !== 'mod_application' && type !== 'ban_appeal') {
    return {
      ok: false,
      error: 'Invalid application type. Expected mod_application or ban_appeal.',
    };
  }

  if (!isPlainObject(raw.applicant)) {
    return { ok: false, error: 'Missing applicant information.' };
  }

  const rawUserId =
    typeof raw.applicant.discordUserId === 'string'
      ? raw.applicant.discordUserId.trim()
      : '';
  if (!SNOWFLAKE_REGEX.test(rawUserId)) {
    return {
      ok: false,
      error: 'Please provide a valid Discord user id (17-20 digits).',
    };
  }

  const rawUsername =
    typeof raw.applicant.discordUsername === 'string'
      ? raw.applicant.discordUsername.trim()
      : '';
  if (!rawUsername || rawUsername.length > 64) {
    return {
      ok: false,
      error: 'Please provide a valid Discord username (1-64 characters).',
    };
  }

  let ageTimezone: string | undefined;
  if (typeof raw.applicant.ageTimezone === 'string') {
    const trimmed = raw.applicant.ageTimezone.trim();
    if (trimmed) {
      ageTimezone = trimmed.slice(0, 100);
    }
  }

  if (!isPlainObject(raw.answers)) {
    return { ok: false, error: 'Missing answers object.' };
  }

  const answers: Record<string, string | boolean> = {};
  for (const [key, value] of Object.entries(raw.answers)) {
    const cleanKey = key.trim().slice(0, 64);
    if (!cleanKey) {
      continue;
    }
    if (typeof value === 'boolean') {
      answers[cleanKey] = value;
    } else if (typeof value === 'string') {
      answers[cleanKey] = value.trim().slice(0, 2000);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      answers[cleanKey] = String(value);
    }
  }

  const rawServer =
    typeof raw.server === 'string' && raw.server.trim()
      ? raw.server.trim().slice(0, 48)
      : 'yopi';

  return {
    ok: true,
    data: {
      type,
      server: rawServer,
      applicant: {
        discordUsername: rawUsername,
        discordUserId: rawUserId,
        ...(ageTimezone ? { ageTimezone } : {}),
      },
      answers,
    },
  };
}

function resolveTargetChannelId(type: ApplicationType, env: WorkerEnv): string {
  const specific =
    type === 'mod_application'
      ? env.MOD_CHANNEL_ID.trim()
      : env.APPEALS_CHANNEL_ID.trim();
  if (specific) {
    return specific;
  }
  return env.FORMS_CHANNEL_ID.trim();
}

async function handleSubmit(request: Request, env: WorkerEnv): Promise<Response> {
  const cors = buildCorsHeaders(request, env);
  if (!cors.allowed) {
    return jsonResponse({ ok: false, error: 'forbidden_origin' }, 403, cors.headers);
  }

  const ip = getClientIp(request);
  const ipLimit = checkRateLimit(
    `submit:ip:${ip}`,
    IP_SUBMIT_LIMIT,
    IP_SUBMIT_WINDOW_MS,
  );
  if (!ipLimit.allowed) {
    logEvent('warn', 'submit_rate_limited_ip', { retryAfterSeconds: ipLimit.retryAfterSeconds });
    return jsonResponse(
      { ok: false, error: 'too_many_submissions' },
      429,
      { ...cors.headers, 'Retry-After': String(ipLimit.retryAfterSeconds) },
    );
  }

  const bodyResult = await readLimitedBytes(request, MAX_SUBMIT_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ ok: false, error: 'payload_too_large' }, 413, cors.headers);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(textDecoder.decode(bodyResult.bytes));
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_json' }, 400, cors.headers);
  }

  const validated = validateSubmissionPayload(parsedJson);
  if (!validated.ok) {
    return jsonResponse({ ok: false, error: validated.error }, 400, cors.headers);
  }

  const userLimit = checkRateLimit(
    `submit:user:${validated.data.applicant.discordUserId}`,
    USER_SUBMIT_LIMIT,
    USER_SUBMIT_WINDOW_MS,
  );
  if (!userLimit.allowed) {
    logEvent('warn', 'submit_rate_limited_user', { type: validated.data.type });
    return jsonResponse(
      { ok: false, error: 'too_many_submissions' },
      429,
      { ...cors.headers, 'Retry-After': String(userLimit.retryAfterSeconds) },
    );
  }

  const channelId = resolveTargetChannelId(validated.data.type, env);
  if (!SNOWFLAKE_REGEX.test(channelId)) {
    logEvent('error', 'channel_not_configured', { type: validated.data.type });
    return jsonResponse(
      { ok: false, error: 'channel_not_configured' },
      503,
      cors.headers,
    );
  }

  const botToken = env.DISCORD_BOT_TOKEN?.trim() ?? '';
  if (!botToken) {
    logEvent('error', 'missing_bot_token');
    return jsonResponse(
      { ok: false, error: 'missing_bot_token' },
      503,
      cors.headers,
    );
  }

  const nowIso = new Date().toISOString();
  const code = generateTrackingCode(validated.data.type);

  const record: StoredApplication = {
    code,
    type: validated.data.type,
    status: 'pending',
    submittedAt: nowIso,
    updatedAt: nowIso,
    server: validated.data.server,
    applicant: validated.data.applicant,
    answers: validated.data.answers,
    discord: { channelId, messageId: '' },
    votes: { approve: [], deny: [] },
  };

  const postResult = await postChannelMessage(
    botToken,
    channelId,
    buildApplicationMessage(record),
  );
  if (!postResult.ok) {
    logEvent('error', 'discord_post_failed', {
      code,
      type: record.type,
      status: postResult.status,
      reason: postResult.error,
    });
    return jsonResponse({ ok: false, error: 'discord_post_failed' }, 502, cors.headers);
  }

  record.discord.messageId = postResult.messageId;

  try {
    await env.APPLICATIONS_KV.put(`app:${code}`, JSON.stringify(record), {
      expirationTtl: getRecordTtl(env),
    });
  } catch (err) {
    logEvent('error', 'storage_failed', {
      code,
      message: err instanceof Error ? err.message : 'unknown_kv_error',
    });
    return jsonResponse({ ok: false, error: 'storage_failed' }, 502, cors.headers);
  }

  logEvent('info', 'application_submitted', { code, type: record.type });

  return jsonResponse(
    {
      ok: true,
      trackingCode: code,
      status: record.status,
      submittedAt: record.submittedAt,
    },
    200,
    cors.headers,
  );
}

async function handleStatus(
  request: Request,
  url: URL,
  env: WorkerEnv,
): Promise<Response> {
  const cors = buildCorsHeaders(request, env);
  if (!cors.allowed) {
    return jsonResponse({ ok: false, error: 'forbidden_origin' }, 403, cors.headers);
  }

  const baseHeaders = { ...cors.headers, 'Cache-Control': 'no-store' };

  const ip = getClientIp(request);
  const ipLimit = checkRateLimit(
    `status:ip:${ip}`,
    IP_STATUS_LIMIT,
    IP_STATUS_WINDOW_MS,
  );
  if (!ipLimit.allowed) {
    return jsonResponse(
      { ok: false, error: 'too_many_requests' },
      429,
      { ...baseHeaders, 'Retry-After': String(ipLimit.retryAfterSeconds) },
    );
  }

  const rawCode = url.searchParams.get('code') ?? '';
  const code = normalizeTrackingCode(rawCode);
  if (!isValidTrackingCode(code)) {
    return jsonResponse({ ok: false, error: 'invalid_code' }, 400, baseHeaders);
  }

  const stored = await loadApplication(env, code);
  if (!stored) {
    return jsonResponse({ ok: false, error: 'not_found' }, 404, baseHeaders);
  }

  const inviteUrl =
    stored.type === 'ban_appeal' &&
    stored.status === 'accepted' &&
    env.SERVER_INVITE_URL.trim()
      ? env.SERVER_INVITE_URL.trim()
      : undefined;

  const payload: PublicStatusPayload = {
    ok: true,
    type: stored.type,
    status: stored.status,
    submittedAt: stored.submittedAt,
    updatedAt: stored.updatedAt,
    publicNote: stored.decision?.publicNote ?? '',
    ...(inviteUrl ? { inviteUrl } : {}),
  };

  return jsonResponse(payload, 200, baseHeaders);
}

async function loadApplication(
  env: WorkerEnv,
  code: string,
): Promise<StoredApplication | null> {
  const raw = await env.APPLICATIONS_KV.get(`app:${code}`);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as StoredApplication;
  } catch {
    return null;
  }
}

function getModalPublicNote(interaction: DiscordInteraction): string {
  const rows = interaction.data?.components ?? [];
  for (const row of rows) {
    for (const component of row.components ?? []) {
      if (component.custom_id === 'public_note' && typeof component.value === 'string') {
        return component.value.trim().slice(0, MAX_PUBLIC_NOTE_LENGTH);
      }
    }
  }
  return '';
}

async function finalizeDecisionSideEffects(
  record: StoredApplication,
  env: WorkerEnv,
): Promise<void> {
  if (!record.decision) {
    return;
  }

  const botToken = env.DISCORD_BOT_TOKEN?.trim() ?? '';
  if (!botToken) {
    logEvent('error', 'decision_side_effects_missing_bot_token', { code: record.code });
    return;
  }

  const shouldUnban =
    record.type === 'ban_appeal' &&
    record.decision.status === 'accepted' &&
    env.AUTO_UNBAN_ON_ACCEPT === 'true' &&
    SNOWFLAKE_REGEX.test(env.DISCORD_GUILD_ID.trim());

  let unbanned: boolean | undefined;
  if (shouldUnban) {
    unbanned = await unbanGuildMember(
      botToken,
      env.DISCORD_GUILD_ID.trim(),
      record.applicant.discordUserId,
    );
    logEvent('info', 'auto_unban_attempted', {
      code: record.code,
      unbanned,
    });
  }

  const inviteUrl =
    record.type === 'ban_appeal' &&
    record.decision.status === 'accepted' &&
    env.SERVER_INVITE_URL.trim()
      ? env.SERVER_INVITE_URL.trim()
      : undefined;

  const dmDelivered = await sendUserDm(
    botToken,
    record.applicant.discordUserId,
    buildDecisionDmEmbed(record, inviteUrl),
  );

  record.decision.dmDelivered = dmDelivered;
  if (typeof unbanned === 'boolean') {
    record.decision.unbanned = unbanned;
  }

  try {
    await env.APPLICATIONS_KV.put(`app:${record.code}`, JSON.stringify(record), {
      expirationTtl: getRecordTtl(env),
    });
  } catch (err) {
    logEvent('error', 'decision_side_effects_kv_failed', {
      code: record.code,
      message: err instanceof Error ? err.message : 'unknown_kv_error',
    });
  }

  if (record.discord.channelId && record.discord.messageId) {
    const patchResult = await patchChannelMessage(
      botToken,
      record.discord.channelId,
      record.discord.messageId,
      buildApplicationMessage(record),
    );
    if (!patchResult.ok) {
      logEvent('warn', 'decision_patch_failed', {
        code: record.code,
        status: patchResult.status,
      });
    }
  }

  logEvent('info', 'decision_side_effects_completed', {
    code: record.code,
    status: record.decision.status,
    dmDelivered,
    ...(typeof unbanned === 'boolean' ? { unbanned } : {}),
  });
}

async function handleInteractions(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  const bodyResult = await readLimitedBytes(request, MAX_INTERACTION_BODY_BYTES);
  if (!bodyResult.ok) {
    return jsonResponse({ ok: false, error: 'payload_too_large' }, 413);
  }

  const publicKey = env.DISCORD_PUBLIC_KEY?.trim() ?? '';
  const signature = request.headers.get('X-Signature-Ed25519') ?? '';
  const timestamp = request.headers.get('X-Signature-Timestamp') ?? '';

  const valid = await verifyDiscordSignature(
    bodyResult.bytes,
    signature,
    timestamp,
    publicKey,
  );
  if (!valid) {
    logEvent('warn', 'interaction_invalid_signature');
    return new Response('Invalid request signature', { status: 401 });
  }

  let interaction: DiscordInteraction;
  try {
    interaction = JSON.parse(textDecoder.decode(bodyResult.bytes)) as DiscordInteraction;
  } catch {
    return jsonResponse({ ok: false, error: 'invalid_json' }, 400);
  }

  // PING
  if (interaction.type === 1) {
    return jsonResponse({ type: 1 }, 200);
  }

  const actor = interaction.member?.user ?? interaction.user;

  // MESSAGE_COMPONENT
  if (interaction.type === 3) {
    const customId = interaction.data?.custom_id ?? '';

    const voteMatch = VOTE_CUSTOM_ID_REGEX.exec(customId);
    if (voteMatch) {
      if (!canVote(interaction.member, env)) {
        return ephemeralReply('You do not have permission to vote on applications.');
      }
      if (!actor?.id) {
        return ephemeralReply('Unable to identify your Discord account.');
      }

      const side = voteMatch[1] as 'approve' | 'deny';
      const otherSide: 'approve' | 'deny' = side === 'approve' ? 'deny' : 'approve';
      const code = voteMatch[2];

      const record = await loadApplication(env, code);
      if (!record) {
        return ephemeralReply('Application record not found.');
      }
      if (record.status === 'accepted' || record.status === 'rejected') {
        return ephemeralReply('This application has already been finalized.');
      }

      const actorId = actor.id;
      const alreadyOnSide = record.votes[side].includes(actorId);
      record.votes[otherSide] = record.votes[otherSide].filter((id) => id !== actorId);

      if (alreadyOnSide) {
        record.votes[side] = record.votes[side].filter((id) => id !== actorId);
      } else {
        record.votes[side].push(actorId);
      }

      const totalVotes = record.votes.approve.length + record.votes.deny.length;
      record.status = totalVotes > 0 ? 'under_review' : 'pending';
      record.updatedAt = new Date().toISOString();

      await env.APPLICATIONS_KV.put(`app:${code}`, JSON.stringify(record), {
        expirationTtl: getRecordTtl(env),
      });

      logEvent('info', 'vote_updated', {
        code,
        side,
        toggledOff: alreadyOnSide,
        approveCount: record.votes.approve.length,
        denyCount: record.votes.deny.length,
      });

      return jsonResponse(
        { type: 7, data: buildApplicationMessage(record) },
        200,
      );
    }

    const decideMatch = DECIDE_CUSTOM_ID_REGEX.exec(customId);
    if (decideMatch) {
      if (!canDecide(interaction.member, env)) {
        return ephemeralReply('You do not have permission to decide applications.');
      }

      const action = decideMatch[1] as 'accept' | 'reject';
      const code = decideMatch[2];

      const record = await loadApplication(env, code);
      if (!record) {
        return ephemeralReply('Application record not found.');
      }
      if (record.status === 'accepted' || record.status === 'rejected') {
        return ephemeralReply('This application has already been finalized.');
      }

      return jsonResponse(buildDecisionModal(action, code), 200);
    }

    return ephemeralReply('Unknown interaction action.');
  }

  // MODAL_SUBMIT
  if (interaction.type === 5) {
    const customId = interaction.data?.custom_id ?? '';
    const modalMatch = MODAL_CUSTOM_ID_REGEX.exec(customId);
    if (!modalMatch) {
      return ephemeralReply('Unknown modal submission.');
    }

    if (!canDecide(interaction.member, env)) {
      return ephemeralReply('You do not have permission to decide applications.');
    }
    if (!actor?.id) {
      return ephemeralReply('Unable to identify your Discord account.');
    }

    const action = modalMatch[1] as 'accept' | 'reject';
    const decisionStatus: DecisionStatus = action === 'accept' ? 'accepted' : 'rejected';
    const code = modalMatch[2];

    const record = await loadApplication(env, code);
    if (!record) {
      return ephemeralReply('Application record not found.');
    }
    if (record.status === 'accepted' || record.status === 'rejected') {
      return ephemeralReply('This application has already been finalized.');
    }

    const nowIso = new Date().toISOString();
    const publicNote = getModalPublicNote(interaction);
    const decidedByTag = actor.username || actor.id;

    record.status = decisionStatus;
    record.updatedAt = nowIso;
    record.decision = {
      status: decisionStatus,
      decidedAt: nowIso,
      decidedById: actor.id,
      decidedByTag,
      publicNote,
      dmDelivered: false,
    };

    await env.APPLICATIONS_KV.put(`app:${code}`, JSON.stringify(record), {
      expirationTtl: getRecordTtl(env),
    });

    logEvent('info', 'application_decided', { code, status: decisionStatus });

    ctx.waitUntil(finalizeDecisionSideEffects(record, env));

    return jsonResponse(
      { type: 7, data: buildApplicationMessage(record) },
      200,
    );
  }

  return jsonResponse({ ok: false, error: 'unsupported_interaction_type' }, 400);
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    if (method === 'OPTIONS') {
      const cors = buildCorsHeaders(request, env);
      return new Response(null, {
        status: cors.allowed ? 204 : 403,
        headers: cors.headers,
      });
    }

    if (method === 'GET' && pathname === '/health') {
      return jsonResponse({ ok: true }, 200);
    }

    if (method === 'POST' && (pathname === '/' || pathname === '/submit')) {
      return handleSubmit(request, env);
    }

    if (method === 'GET' && pathname === '/status') {
      return handleStatus(request, url, env);
    }

    if (method === 'POST' && pathname === '/interactions') {
      return handleInteractions(request, env, ctx);
    }

    return jsonResponse({ ok: false, error: 'not_found' }, 404);
  },
} satisfies ExportedHandler<WorkerEnv>;
