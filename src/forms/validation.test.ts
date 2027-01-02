import { describe, expect, it } from 'vitest';
import {
  FIELD_LIMITS,
  type AppealFormValues,
  type ModFormValues,
} from './types';
import { validateAppealForm, validateHandle, validateModForm } from './validation';

const CLEAN_MOD_FORM: ModFormValues = {
  discordUsername: 'yopi_helper',
  ageTimezone: '21, EST (UTC-5)',
  weeklyAvailability: '10 hours a week on evenings and weekends',
  priorExperience: 'Helped moderate a small cozy gaming server for a year.',
  scenarioAnswer:
    'I would calmly ask both members to pause, move the discussion to a ticket, and remind everyone of the giveaway rules.',
  motivation:
    'I love hanging out in yopi and want to help keep the chat welcoming and organized.',
};

const CLEAN_APPEAL_FORM: AppealFormValues = {
  discordUsername: '123456789012345678',
  banDate: 'about two months ago',
  banReason: 'spamming emotes in general chat',
  appealExplanation:
    'I understand why my messages disrupted the chat. I have read the rules again and will be respectful going forward.',
  agreedToRules: true,
};

describe('validateHandle', () => {
  it('accepts valid usernames, leading @, legacy tags, and 17-20 digit ids', () => {
    expect(validateHandle('ab')).toBeNull();
    expect(validateHandle('a'.repeat(32))).toBeNull();
    expect(validateHandle('cool_user.99')).toBeNull();
    expect(validateHandle('@cool_user')).toBeNull();
    expect(validateHandle('@@cool_user')).toBeNull();
    expect(validateHandle('legacyuser#1234')).toBeNull();
    expect(validateHandle('  @legacyuser#0001  ')).toBeNull();
    expect(validateHandle('1'.repeat(17))).toBeNull();
    expect(validateHandle('1'.repeat(20))).toBeNull();
  });

  it('rejects empty, too short/long, spaced, invalid legacy tags, and bad id lengths', () => {
    expect(validateHandle('')).toBeTruthy();
    expect(validateHandle('   ')).toBeTruthy();
    expect(validateHandle('@@@')).toBeTruthy();
    expect(validateHandle('a')).toBeTruthy();
    expect(validateHandle('a'.repeat(33))).toBeTruthy();
    expect(validateHandle('two words')).toBeTruthy();
    expect(validateHandle('legacy#123')).toBeTruthy();
    expect(validateHandle('legacy#12345')).toBeTruthy();
    expect(validateHandle('legacy#abcd')).toBeTruthy();
    expect(validateHandle('a#1234')).toBeTruthy();
    expect(validateHandle(`${'a'.repeat(33)}#1234`)).toBeTruthy();
    expect(validateHandle('legacy name#1234')).toBeTruthy();
    // Near-miss numeric IDs are rejected with guidance
    const nearMissMsg = 'discord ids are 17–20 digits — check that you copied the full id.';
    expect(validateHandle('1'.repeat(15))).toBe(nearMissMsg);
    expect(validateHandle('1'.repeat(16))).toBe(nearMissMsg);
    expect(validateHandle('1'.repeat(21))).toBe(nearMissMsg);
    expect(validateHandle('1'.repeat(25))).toBe(nearMissMsg);
    // Short numeric handles remain valid usernames
    expect(validateHandle('2004')).toBeNull();
    expect(validateHandle('1'.repeat(14))).toBeNull();
  });
});

describe('validateModForm', () => {
  it('passes a clean mod application', () => {
    expect(validateModForm(CLEAN_MOD_FORM)).toEqual({});
  });

  it('passes when optional fields are blank', () => {
    expect(
      validateModForm({
        ...CLEAN_MOD_FORM,
        weeklyAvailability: '',
        priorExperience: '   ',
      }),
    ).toEqual({});
  });

  it('reports required fields when empty', () => {
    const errors = validateModForm({
      discordUsername: '',
      ageTimezone: '   ',
      weeklyAvailability: '',
      priorExperience: '',
      scenarioAnswer: '',
      motivation: '',
    });

    expect(errors.discordUsername).toBeTruthy();
    expect(errors.ageTimezone).toBeTruthy();
    expect(errors.scenarioAnswer).toBeTruthy();
    expect(errors.motivation).toBeTruthy();
    expect(errors.weeklyAvailability).toBeUndefined();
    expect(errors.priorExperience).toBeUndefined();
  });

  it('enforces minimum and maximum lengths from FIELD_LIMITS', () => {
    const tooShort = validateModForm({
      ...CLEAN_MOD_FORM,
      scenarioAnswer: 'x'.repeat(FIELD_LIMITS.scenarioAnswerMin - 1),
      motivation: 'x'.repeat(FIELD_LIMITS.motivationMin - 1),
    });
    expect(tooShort.scenarioAnswer).toContain(String(FIELD_LIMITS.scenarioAnswerMin));
    expect(tooShort.motivation).toContain(String(FIELD_LIMITS.motivationMin));

    const tooLong = validateModForm({
      discordUsername: CLEAN_MOD_FORM.discordUsername,
      ageTimezone: 'x'.repeat(FIELD_LIMITS.ageTimezoneMax + 1),
      weeklyAvailability: 'x'.repeat(FIELD_LIMITS.weeklyAvailabilityMax + 1),
      priorExperience: 'x'.repeat(FIELD_LIMITS.priorExperienceMax + 1),
      scenarioAnswer: 'x'.repeat(FIELD_LIMITS.scenarioAnswerMax + 1),
      motivation: 'x'.repeat(FIELD_LIMITS.motivationMax + 1),
    });
    expect(tooLong.ageTimezone).toContain(String(FIELD_LIMITS.ageTimezoneMax));
    expect(tooLong.weeklyAvailability).toContain(String(FIELD_LIMITS.weeklyAvailabilityMax));
    expect(tooLong.priorExperience).toContain(String(FIELD_LIMITS.priorExperienceMax));
    expect(tooLong.scenarioAnswer).toContain(String(FIELD_LIMITS.scenarioAnswerMax));
    expect(tooLong.motivation).toContain(String(FIELD_LIMITS.motivationMax));
  });

  it('checks profanity on required and optional fields', () => {
    const errors = validateModForm({
      discordUsername: CLEAN_MOD_FORM.discordUsername,
      ageTimezone: '21 shit EST',
      weeklyAvailability: 'free except when I say fuck',
      priorExperience: 'handled dipshit trolls before',
      scenarioAnswer: 'I would tell them to stop acting like a bitch in voice chat right now.',
      motivation: 'I want to help keep this server free of f u c k drama.',
    });

    expect(errors.ageTimezone).toBe('this cannot contain swears.');
    expect(errors.weeklyAvailability).toBe('this cannot contain swears.');
    expect(errors.priorExperience).toBe('this cannot contain swears.');
    expect(errors.scenarioAnswer).toBe('this cannot contain swears.');
    expect(errors.motivation).toBe('this cannot contain swears.');
  });
});

describe('validateAppealForm', () => {
  it('passes a clean appeal form', () => {
    expect(validateAppealForm(CLEAN_APPEAL_FORM)).toEqual({});
  });

  it('reports required fields and requires agreedToRules to be true', () => {
    const errors = validateAppealForm({
      discordUsername: '',
      banDate: '',
      banReason: '   ',
      appealExplanation: '',
      agreedToRules: false,
    });

    expect(errors.discordUsername).toBeTruthy();
    expect(errors.banDate).toBeTruthy();
    expect(errors.banReason).toBeTruthy();
    expect(errors.appealExplanation).toBeTruthy();
    expect(errors.agreedToRules).toBeTruthy();
  });

  it('enforces minimum and maximum lengths from FIELD_LIMITS', () => {
    const tooShort = validateAppealForm({
      ...CLEAN_APPEAL_FORM,
      appealExplanation: 'x'.repeat(FIELD_LIMITS.appealExplanationMin - 1),
    });
    expect(tooShort.appealExplanation).toContain(String(FIELD_LIMITS.appealExplanationMin));

    const tooLong = validateAppealForm({
      ...CLEAN_APPEAL_FORM,
      banDate: 'x'.repeat(FIELD_LIMITS.banDateMax + 1),
      banReason: 'x'.repeat(FIELD_LIMITS.banReasonMax + 1),
      appealExplanation: 'x'.repeat(FIELD_LIMITS.appealExplanationMax + 1),
    });
    expect(tooLong.banDate).toContain(String(FIELD_LIMITS.banDateMax));
    expect(tooLong.banReason).toContain(String(FIELD_LIMITS.banReasonMax));
    expect(tooLong.appealExplanation).toContain(String(FIELD_LIMITS.appealExplanationMax));
  });

  it('checks profanity on appealExplanation but not on banReason', () => {
    const errors = validateAppealForm({
      ...CLEAN_APPEAL_FORM,
      banReason: 'banned for saying fuck in general chat',
      appealExplanation: 'I promise I will not write sh!t in general chat anymore, sorry.',
    });

    expect(errors.banReason).toBeUndefined();
    expect(errors.appealExplanation).toBe('this cannot contain swears.');

    const cleanExplanationWithQuotedReason = validateAppealForm({
      ...CLEAN_APPEAL_FORM,
      banReason: 'banned for saying fuck in general chat',
    });
    expect(cleanExplanationWithQuotedReason).toEqual({});
  });
});
