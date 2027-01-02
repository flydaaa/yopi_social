import type { ApplicationType } from './types';

// 32-character alphabet (omits visually ambiguous l and o) so `byte & 31` has zero modulo bias.
const TRACKING_ALPHABET = 'abcdefghijkmnpqrstuvwxyz23456789';
const TRACKING_CODE_REGEX = /^yopi-[ma]-[a-z2-9]{16}$/;
const textEncoder = new TextEncoder();

export function generateTrackingCode(type: ApplicationType): string {
  const prefix = type === 'mod_application' ? 'yopi-m-' : 'yopi-a-';
  const randomBytes = new Uint8Array(16);
  crypto.getRandomValues(randomBytes);

  let suffix = '';
  for (let i = 0; i < randomBytes.length; i += 1) {
    suffix += TRACKING_ALPHABET[randomBytes[i] & 31];
  }
  return `${prefix}${suffix}`;
}

export function normalizeTrackingCode(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidTrackingCode(code: string): boolean {
  return TRACKING_CODE_REGEX.test(code);
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!hex || hex.length % 2 !== 0) {
    return null;
  }
  if (!/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const buffer = new ArrayBuffer(hex.length / 2);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function verifyDiscordSignature(
  rawBody: Uint8Array,
  signatureHex: string,
  timestamp: string,
  publicKeyHex: string,
): Promise<boolean> {
  if (!signatureHex || !timestamp || !publicKeyHex) {
    return false;
  }

  const publicKeyBytes = hexToBytes(publicKeyHex.trim());
  const signatureBytes = hexToBytes(signatureHex.trim());
  if (!publicKeyBytes || publicKeyBytes.length !== 32) {
    return false;
  }
  if (!signatureBytes || signatureBytes.length !== 64) {
    return false;
  }

  try {
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      publicKeyBytes,
      { name: 'Ed25519' },
      false,
      ['verify'],
    );

    const timestampBytes = textEncoder.encode(timestamp);
    const messageBuffer = new ArrayBuffer(timestampBytes.length + rawBody.length);
    const message = new Uint8Array(messageBuffer);
    message.set(timestampBytes, 0);
    message.set(rawBody, timestampBytes.length);

    return await crypto.subtle.verify('Ed25519', cryptoKey, signatureBytes, message);
  } catch {
    return false;
  }
}
