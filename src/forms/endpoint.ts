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
