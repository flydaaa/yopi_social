import { LIVE_ENDPOINT } from '../live/community';
import { isDiscordId, normalizeDiscordHandle } from './handle';

/**
 * where the two forms post.
 *
 * the live worker is the default. set VITE_FORMS_ENDPOINT in .env.local to send
 * local test submissions somewhere else (see scripts/dev-relay.mjs).
 */
const DEFAULT_FORMS_ENDPOINT = 'https://yopi-forms.lifeflow-darius.workers.dev';

export const FORMS_ENDPOINT =
  (import.meta.env.VITE_FORMS_ENDPOINT ?? '').trim() || DEFAULT_FORMS_ENDPOINT;

export const DEFAULT_POST_TIMEOUT_MS = 15000;

/** detect AbortController / fetch timeout errors cleanly */
export function isTimeoutError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('name' in error)) return false;
  const { name } = error as { name?: unknown };
  return name === 'AbortError' || name === 'TimeoutError';
}

/** post json with an abort timeout so stuck requests fail predictably */
export async function postJsonWithTimeout(
  url: string,
  body: unknown,
  timeoutMs = DEFAULT_POST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export type DiscordLookupResult =
  | { ok: true; id: string; username: string }
  | { ok: false; reason: 'not_found' | 'unavailable' | 'invalid' };

/** resolve a discord username to a user id through the yopi live worker */
export async function resolveDiscordUsername(raw: string): Promise<DiscordLookupResult> {
  const username = normalizeDiscordHandle(raw);
  if (!username) return { ok: false, reason: 'unavailable' };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(
      `${LIVE_ENDPOINT}/resolve?username=${encodeURIComponent(username)}`,
      {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      }
    );

    if (response.status === 400) return { ok: false, reason: 'invalid' };
    if (response.status === 404) return { ok: false, reason: 'not_found' };
    if (!response.ok) return { ok: false, reason: 'unavailable' };

    const data = (await response.json()) as { ok?: unknown; id?: unknown; username?: unknown };
    if (data.ok === true && typeof data.id === 'string' && isDiscordId(data.id)) {
      return {
        ok: true,
        id: data.id,
        username: typeof data.username === 'string' ? data.username : username,
      };
    }
    return { ok: false, reason: 'unavailable' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  } finally {
    clearTimeout(timeout);
  }
}

/** turn a bad worker response into words a person can act on */
export function describeErrorResponse(
  status: number,
  raw: string
): { message: string; idRejected: boolean } {
  const clean = raw.trim();
  const detail = clean
    ? `server returned http ${status}. ${clean.slice(0, 140).toLowerCase()}`
    : `server returned http ${status}.`;

  // the forms worker needs a numeric id; if it still rejects one, ask again
  const idRejected = status === 400 && /discord user id/i.test(clean);

  return {
    message: idRejected
      ? 'that username could not be checked. paste your discord id instead: right-click your name in discord and pick "copy user id".'
      : detail,
    idRejected,
  };
}

export const TRACKING_CODE_RE = /^yopi-[ma]-[a-z2-9]{16}$/i;

export function normalizeTrackingCode(raw: string): string {
  return raw.trim().toLowerCase();
}

export function extractTrackingCode(data: unknown): string | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const { trackingCode } = data as { trackingCode?: unknown };
  if (typeof trackingCode !== 'string') return null;
  const normalized = normalizeTrackingCode(trackingCode);
  return TRACKING_CODE_RE.test(normalized) ? normalized : null;
}

export type ApplicationStatusValue = 'pending' | 'under_review' | 'accepted' | 'rejected';

export type ApplicationStatusResult =
  | {
      ok: true;
      type: 'mod_application' | 'ban_appeal';
      status: ApplicationStatusValue;
      submittedAt: string;
      updatedAt: string;
      publicNote: string;
      inviteUrl?: string;
    }
  | {
      ok: false;
      reason: 'invalid_code' | 'not_found' | 'rate_limited' | 'unavailable';
    };

const VALID_STATUS_VALUES = new Set<string>([
  'pending',
  'under_review',
  'accepted',
  'rejected',
]);

function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** check a submission's public status without exposing staff votes or private notes */
export async function checkApplicationStatus(
  endpointUrl: string,
  rawCode: string
): Promise<ApplicationStatusResult> {
  const code = normalizeTrackingCode(rawCode);
  if (!TRACKING_CODE_RE.test(code)) {
    return { ok: false, reason: 'invalid_code' };
  }

  const base = endpointUrl
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/submit$/i, '')
    .replace(/\/+$/, '');
  if (!base) return { ok: false, reason: 'unavailable' };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(`${base}/status?code=${encodeURIComponent(code)}`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (response.status === 400) return { ok: false, reason: 'invalid_code' };
    if (response.status === 404) return { ok: false, reason: 'not_found' };
    if (response.status === 429) return { ok: false, reason: 'rate_limited' };
    if (!response.ok) return { ok: false, reason: 'unavailable' };

    const data: unknown = await response.json();
    if (typeof data !== 'object' || data === null || Array.isArray(data)) {
      return { ok: false, reason: 'unavailable' };
    }

    const record = data as Record<string, unknown>;
    if (record.ok !== true) return { ok: false, reason: 'unavailable' };
    if (record.type !== 'mod_application' && record.type !== 'ban_appeal') {
      return { ok: false, reason: 'unavailable' };
    }
    if (typeof record.status !== 'string' || !VALID_STATUS_VALUES.has(record.status)) {
      return { ok: false, reason: 'unavailable' };
    }
    if (typeof record.submittedAt !== 'string' || typeof record.updatedAt !== 'string') {
      return { ok: false, reason: 'unavailable' };
    }
    if (
      record.publicNote !== undefined &&
      record.publicNote !== null &&
      typeof record.publicNote !== 'string'
    ) {
      return { ok: false, reason: 'unavailable' };
    }

    const publicNote = typeof record.publicNote === 'string' ? record.publicNote.trim() : '';
    const rawInvite = typeof record.inviteUrl === 'string' ? record.inviteUrl.trim() : '';
    const inviteUrl = rawInvite && isSafeHttpsUrl(rawInvite) ? rawInvite : undefined;

    return {
      ok: true,
      type: record.type,
      status: record.status as ApplicationStatusValue,
      submittedAt: record.submittedAt,
      updatedAt: record.updatedAt,
      publicNote,
      ...(inviteUrl ? { inviteUrl } : {}),
    };
  } catch {
    return { ok: false, reason: 'unavailable' };
  } finally {
    clearTimeout(timeout);
  }
}
