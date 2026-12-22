import { siteConfig } from '../config/siteConfig';
import { isDiscordId, normalizeDiscordHandle } from './handle';
import { containsProfanity } from './profanity';
import type { AppealFormValues, FieldErrors, ModFormValues } from './types';

const LEGACY_HANDLE_RE = /^([^#]+)#(\d{4})$/;

/**
 * one field holds either a username or a user id.
 * a valid id is anything 17-20 digits. a username is 2-32 characters
 * and may not contain spaces. legacy accounts may add a 4-digit tag.
 */
export function validateHandle(raw: string): string | null {
  const value = normalizeDiscordHandle(raw);

  if (!value) return 'enter your discord username or id.';
  if (isDiscordId(value)) return null;

  let name = value;
  if (value.includes('#')) {
    const legacy = LEGACY_HANDLE_RE.exec(value);
    if (!legacy) return 'enter a valid username, or username#1234 for a legacy account.';
    name = legacy[1];
  }

  if (name.length < 2 || name.length > 32) {
    return 'username must be 2–32 characters, or a 17–20 digit id.';
  }
  if (/\s/.test(name)) return 'usernames cannot contain spaces.';
  return null;
}

export function validateModForm(values: ModFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const handleError = validateHandle(values.discordUsername);

  if (handleError) errors.discordUsername = handleError;

  if (!values.ageTimezone.trim()) {
    errors.ageTimezone = 'enter your age range and timezone.';
  }

  if (!values.scenarioAnswer.trim()) {
    errors.scenarioAnswer = 'answer the scenario question.';
  } else if (values.scenarioAnswer.trim().length < 20) {
    errors.scenarioAnswer = 'write at least 20 characters.';
  }

  if (!values.motivation.trim()) {
    errors.motivation = `tell us why you want to moderate ${siteConfig.server.name.toLowerCase()}.`;
  } else if (values.motivation.trim().length < 15) {
    errors.motivation = 'write at least 15 characters.';
  }

  // no swearing or slurs in the answers
  const answerFields: Array<keyof ModFormValues> = [
    'ageTimezone',
    'weeklyAvailability',
    'priorExperience',
    'scenarioAnswer',
    'motivation',
  ];

  for (const field of answerFields) {
    if (errors[field]) continue;
    if (containsProfanity(values[field])) {
      errors[field] = 'this cannot contain swears.';
    }
  }

  return errors;
}

export function validateAppealForm(values: AppealFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const handleError = validateHandle(values.discordUsername);

  if (handleError) errors.discordUsername = handleError;

  if (!values.banDate.trim()) {
    errors.banDate = 'enter the approximate ban date.';
  }

  if (!values.banReason.trim()) {
    errors.banReason = 'enter the stated ban reason (or "unknown").';
  }

  if (!values.appealExplanation.trim()) {
    errors.appealExplanation = 'explain why we should reconsider.';
  } else if (values.appealExplanation.trim().length < 20) {
    errors.appealExplanation = 'write at least 20 characters.';
  }

  return errors;
}
