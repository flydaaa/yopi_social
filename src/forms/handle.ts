export const DISCORD_ID_RE = /^\d{17,20}$/;

/** strip spaces and leading @ marks from a discord username or id */
export function normalizeDiscordHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '');
}

export function isDiscordId(value: string): boolean {
  return DISCORD_ID_RE.test(value);
}

/** shared wording for username lookup failures in the forms. */
export const HANDLE_FEEDBACK = {
  not_found: {
    field: 'we could not find that username in the discord server. use your discord id (17–20 digits).',
    message:
      'we could not find that username in the yopi discord server. paste your discord id instead: right-click your name in discord and pick "copy user id".',
  },
  unavailable: {
    field: 'username lookup is unavailable right now. use your discord id (17–20 digits).',
    message:
      'could not check that username right now. paste your discord id instead: right-click your name in discord and pick "copy user id".',
  },
  invalid: {
    field: 'enter a valid username, or username#1234 for a legacy account.',
    message:
      'that username does not look valid. check it, or paste your discord id instead: right-click your name in discord and pick "copy user id".',
  },
} as const;
