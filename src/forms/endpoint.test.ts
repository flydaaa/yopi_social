import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkApplicationStatus,
  extractTrackingCode,
  normalizeTrackingCode,
  TRACKING_CODE_RE,
  type ApplicationStatusValue,
} from './endpoint';

const VALID_MOD_CODE = 'yopi-m-abcd2345efgh6789';
const VALID_APPEAL_CODE = 'yopi-a-jklm2345npqr6789';
const BASE_ENDPOINT = 'https://yopi-forms.example.workers.dev';
const SUBMITTED_AT = '2026-12-29T10:00:00.000Z';
const UPDATED_AT = '2026-12-30T12:30:00.000Z';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('normalizeTrackingCode', () => {
  it('trims whitespace and lowercases input', () => {
    expect(normalizeTrackingCode('  YOPI-M-ABCD2345EFGH6789 \n')).toBe(VALID_MOD_CODE);
    expect(normalizeTrackingCode('\tYoPi-A-JkLm2345NpQr6789')).toBe(VALID_APPEAL_CODE);
  });
});

describe('TRACKING_CODE_RE', () => {
  it('accepts valid mod and appeal codes case-insensitively', () => {
    expect(TRACKING_CODE_RE.test(VALID_MOD_CODE)).toBe(true);
    expect(TRACKING_CODE_RE.test(VALID_APPEAL_CODE.toUpperCase())).toBe(true);
  });

  it('rejects codes with invalid prefixes, lengths, or disallowed digits 0/1', () => {
    expect(TRACKING_CODE_RE.test('yopi-x-abcd2345efgh6789')).toBe(false);
    expect(TRACKING_CODE_RE.test('yopi-m-abcd0123efgh6789')).toBe(false);
    expect(TRACKING_CODE_RE.test('yopi-m-short')).toBe(false);
    expect(TRACKING_CODE_RE.test('not-a-code')).toBe(false);
  });
});

describe('extractTrackingCode', () => {
  it('returns normalized valid trackingCode from POST JSON reply', () => {
    expect(extractTrackingCode({ ok: true, trackingCode: `  ${VALID_MOD_CODE.toUpperCase()} ` })).toBe(
      VALID_MOD_CODE
    );
    expect(extractTrackingCode({ trackingCode: VALID_APPEAL_CODE })).toBe(VALID_APPEAL_CODE);
  });

  it('returns null for missing, non-object, non-string, or malformed trackingCode', () => {
    expect(extractTrackingCode(null)).toBeNull();
    expect(extractTrackingCode(undefined)).toBeNull();
    expect(extractTrackingCode('yopi-m-abcd2345efgh6789')).toBeNull();
    expect(extractTrackingCode([])).toBeNull();
    expect(extractTrackingCode({ ok: true })).toBeNull();
    expect(extractTrackingCode({ trackingCode: 12345 })).toBeNull();
    expect(extractTrackingCode({ trackingCode: 'garbage-code' })).toBeNull();
    expect(extractTrackingCode({ trackingCode: 'yopi-m-0123456789abcdef' })).toBeNull();
  });
});

describe('checkApplicationStatus', () => {
  it('short-circuits invalid codes without calling fetch', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const result = await checkApplicationStatus(BASE_ENDPOINT, 'bad-code');

    expect(result).toEqual({ ok: false, reason: 'invalid_code' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each<ApplicationStatusValue>(['pending', 'under_review', 'accepted', 'rejected'])(
    'returns validated status payload for "%s"',
    async (status) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        jsonResponse({
          ok: true,
          type: 'mod_application',
          status,
          submittedAt: SUBMITTED_AT,
          updatedAt: UPDATED_AT,
          publicNote: '',
          votes: { approve: 3, deny: 0 },
        })
      );

      const result = await checkApplicationStatus(BASE_ENDPOINT, ` ${VALID_MOD_CODE.toUpperCase()} `);

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith(
        `${BASE_ENDPOINT}/status?code=${encodeURIComponent(VALID_MOD_CODE)}`,
        expect.objectContaining({
          method: 'GET',
          cache: 'no-store',
          headers: { Accept: 'application/json' },
        })
      );
      expect(result).toEqual({
        ok: true,
        type: 'mod_application',
        status,
        submittedAt: SUBMITTED_AT,
        updatedAt: UPDATED_AT,
        publicNote: '',
      });
      expect(result).not.toHaveProperty('votes');
    }
  );

  it('preserves publicNote and valid https inviteUrl', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        ok: true,
        type: 'ban_appeal',
        status: 'accepted',
        submittedAt: SUBMITTED_AT,
        updatedAt: UPDATED_AT,
        publicNote: '  welcome back, please follow the rules.  ',
        inviteUrl: 'https://discord.gg/yopi-invite',
      })
    );

    const result = await checkApplicationStatus(BASE_ENDPOINT, VALID_APPEAL_CODE);

    expect(result).toEqual({
      ok: true,
      type: 'ban_appeal',
      status: 'accepted',
      submittedAt: SUBMITTED_AT,
      updatedAt: UPDATED_AT,
      publicNote: 'welcome back, please follow the rules.',
      inviteUrl: 'https://discord.gg/yopi-invite',
    });
  });

  it.each([
    'http://discord.gg/insecure',
    'javascript:alert(1)',
    'ftp://example.com/invite',
    'not a url',
  ])('drops non-https inviteUrl "%s"', async (inviteUrl) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      jsonResponse({
        ok: true,
        type: 'ban_appeal',
        status: 'accepted',
        submittedAt: SUBMITTED_AT,
        updatedAt: UPDATED_AT,
        publicNote: 'approved',
        inviteUrl,
      })
    );

    const result = await checkApplicationStatus(BASE_ENDPOINT, VALID_APPEAL_CODE);

    expect(result).toEqual({
      ok: true,
      type: 'ban_appeal',
      status: 'accepted',
      submittedAt: SUBMITTED_AT,
      updatedAt: UPDATED_AT,
      publicNote: 'approved',
    });
    expect(result).not.toHaveProperty('inviteUrl');
  });

  it('strips trailing slashes and optional /submit suffix from endpointUrl', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse({
        ok: true,
        type: 'mod_application',
        status: 'pending',
        submittedAt: SUBMITTED_AT,
        updatedAt: UPDATED_AT,
      })
    );

    await checkApplicationStatus(`${BASE_ENDPOINT}///`, VALID_MOD_CODE);
    await checkApplicationStatus(`${BASE_ENDPOINT}/submit`, VALID_MOD_CODE);
    await checkApplicationStatus(`${BASE_ENDPOINT}/submit///`, VALID_MOD_CODE);

    for (const call of fetchSpy.mock.calls) {
      expect(call[0]).toBe(`${BASE_ENDPOINT}/status?code=${encodeURIComponent(VALID_MOD_CODE)}`);
    }
  });

  it.each([
    [400, 'invalid_code'],
    [404, 'not_found'],
    [429, 'rate_limited'],
    [500, 'unavailable'],
    [503, 'unavailable'],
  ] as const)('maps HTTP %i to reason "%s"', async (httpStatus, reason) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('error', { status: httpStatus }));

    const result = await checkApplicationStatus(BASE_ENDPOINT, VALID_MOD_CODE);

    expect(result).toEqual({ ok: false, reason });
  });

  it('returns unavailable for malformed JSON', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response('not json at all', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const result = await checkApplicationStatus(BASE_ENDPOINT, VALID_MOD_CODE);

    expect(result).toEqual({ ok: false, reason: 'unavailable' });
  });

  it.each([
    { ok: false, type: 'mod_application', status: 'pending', submittedAt: SUBMITTED_AT, updatedAt: UPDATED_AT },
    { ok: true, type: 'unknown', status: 'pending', submittedAt: SUBMITTED_AT, updatedAt: UPDATED_AT },
    { ok: true, type: 'mod_application', status: 'maybe', submittedAt: SUBMITTED_AT, updatedAt: UPDATED_AT },
    { ok: true, type: 'mod_application', status: 'pending', updatedAt: UPDATED_AT },
    { ok: true, type: 'mod_application', status: 'pending', submittedAt: SUBMITTED_AT },
    { ok: true, type: 'mod_application', status: 'pending', submittedAt: SUBMITTED_AT, updatedAt: UPDATED_AT, publicNote: 42 },
  ])('returns unavailable for invalid response shape %j', async (payload) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(jsonResponse(payload));

    const result = await checkApplicationStatus(BASE_ENDPOINT, VALID_MOD_CODE);

    expect(result).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('returns unavailable when fetch rejects with a network error', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));

    const result = await checkApplicationStatus(BASE_ENDPOINT, VALID_MOD_CODE);

    expect(result).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('aborts and returns unavailable when request times out', async () => {
    vi.useFakeTimers();

    let sawAbort = false;
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          signal?.addEventListener('abort', () => {
            sawAbort = true;
            reject(new DOMException('The operation was aborted.', 'AbortError'));
          });
        })
    );

    const promise = checkApplicationStatus(BASE_ENDPOINT, VALID_MOD_CODE);
    await vi.advanceTimersByTimeAsync(8000);
    const result = await promise;

    expect(sawAbort).toBe(true);
    expect(result).toEqual({ ok: false, reason: 'unavailable' });
  });
});
