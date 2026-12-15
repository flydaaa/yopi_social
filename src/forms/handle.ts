export const DISCORD_ID_RE = /^\d{17,20}$/;

/** strip spaces and leading @ marks from a discord username or id */
export function normalizeDiscordHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

export function isDiscordId(value: string): boolean {
  return DISCORD_ID_RE.test(value);
}
