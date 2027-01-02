import { siteConfig } from '../config/siteConfig';
import { isDiscordId, normalizeDiscordHandle } from './handle';
import { containsProfanity } from './profanity';
import {
  FIELD_LIMITS,
  type AppealFormValues,
  type FieldErrors,
  type ModFormValues,
} from './types';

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
  if (/^\d{15,16}$|^\d{21,}$/.test(value)) {
    return 'discord ids are 17–20 digits — check that you copied the full id.';
  }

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

  const ageTimezone = values.ageTimezone.trim();
  if (!ageTimezone) {
    errors.ageTimezone = 'enter your age range and timezone.';
  } else if (ageTimezone.length > FIELD_LIMITS.ageTimezoneMax) {
    errors.ageTimezone = `keep this under ${FIELD_LIMITS.ageTimezoneMax} characters.`;
  }

  if (values.weeklyAvailability.trim().length > FIELD_LIMITS.weeklyAvailabilityMax) {
    errors.weeklyAvailability = `keep this under ${FIELD_LIMITS.weeklyAvailabilityMax} characters.`;
  }

  if (values.priorExperience.trim().length > FIELD_LIMITS.priorExperienceMax) {
    errors.priorExperience = `keep this under ${FIELD_LIMITS.priorExperienceMax} characters.`;
  }

  const scenarioAnswer = values.scenarioAnswer.trim();
  if (!scenarioAnswer) {
    errors.scenarioAnswer = 'answer the scenario question.';
  } else if (scenarioAnswer.length < FIELD_LIMITS.scenarioAnswerMin) {
    errors.scenarioAnswer = `write at least ${FIELD_LIMITS.scenarioAnswerMin} characters.`;
  } else if (scenarioAnswer.length > FIELD_LIMITS.scenarioAnswerMax) {
    errors.scenarioAnswer = `keep this under ${FIELD_LIMITS.scenarioAnswerMax} characters.`;
  }

  const motivation = values.motivation.trim();
  if (!motivation) {
    errors.motivation = `tell us why you want to moderate ${siteConfig.server.name.toLowerCase()}.`;
  } else if (motivation.length < FIELD_LIMITS.motivationMin) {
    errors.motivation = `write at least ${FIELD_LIMITS.motivationMin} characters.`;
  } else if (motivation.length > FIELD_LIMITS.motivationMax) {
    errors.motivation = `keep this under ${FIELD_LIMITS.motivationMax} characters.`;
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

  const banDate = values.banDate.trim();
  if (!banDate) {
    errors.banDate = 'enter the approximate ban date.';
  } else if (banDate.length > FIELD_LIMITS.banDateMax) {
    errors.banDate = `keep this under ${FIELD_LIMITS.banDateMax} characters.`;
  }

  const banReason = values.banReason.trim();
  if (!banReason) {
    errors.banReason = 'enter the stated ban reason (or "unknown").';
  } else if (banReason.length > FIELD_LIMITS.banReasonMax) {
    errors.banReason = `keep this under ${FIELD_LIMITS.banReasonMax} characters.`;
  }

  const appealExplanation = values.appealExplanation.trim();
  if (!appealExplanation) {
    errors.appealExplanation = 'explain why we should reconsider.';
  } else if (appealExplanation.length < FIELD_LIMITS.appealExplanationMin) {
    errors.appealExplanation = `write at least ${FIELD_LIMITS.appealExplanationMin} characters.`;
  } else if (appealExplanation.length > FIELD_LIMITS.appealExplanationMax) {
    errors.appealExplanation = `keep this under ${FIELD_LIMITS.appealExplanationMax} characters.`;
  } else if (containsProfanity(appealExplanation)) {
    errors.appealExplanation = 'this cannot contain swears.';
  }

  if (values.agreedToRules !== true) {
    errors.agreedToRules = 'confirm that you have read and agree to follow the server rules.';
  }

  return errors;
}
