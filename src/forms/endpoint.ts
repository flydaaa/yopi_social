/**
 * where the two forms post.
 *
 * the live worker is the default. set VITE_FORMS_ENDPOINT in .env.local to send
 * local test submissions somewhere else (see scripts/dev-relay.mjs).
 */
const DEFAULT_FORMS_ENDPOINT = 'https://yopi-forms.lifeflow-darius.workers.dev';

export const FORMS_ENDPOINT =
  (import.meta.env.VITE_FORMS_ENDPOINT ?? '').trim() || DEFAULT_FORMS_ENDPOINT;

/** turn a bad worker response into words a person can act on */
export function describeErrorResponse(
  status: number,
  raw: string
): { message: string; idRejected: boolean } {
  const clean = raw.trim();
  const detail = clean
    ? `server returned http ${status}. ${clean.slice(0, 140).toLowerCase()}`
    : `server returned http ${status}.`;

  // the staff bot looks people up by id only, not by username
  const idRejected = status === 400 && /discord user id/i.test(clean);

  return {
    message: idRejected
      ? 'that username could not be checked. paste your discord id instead: right-click your name in discord and pick "copy user id".'
      : detail,
    idRejected,
  };
}
