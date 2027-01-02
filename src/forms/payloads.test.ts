import { describe, expect, it } from 'vitest';
import { buildPayloads } from './payloads';
import {
  FIELD_LIMITS,
  type AppealFormValues,
  type ModFormValues,
} from './types';

const SUBMITTED_AT = '2026-12-29T00:00:00.000Z';

const MOD_VALUES: ModFormValues = {
  discordUsername: '  @helper_user  ',
  ageTimezone: ' 22, PST ',
  weeklyAvailability: ' 12 hours ',
  priorExperience: '',
  scenarioAnswer: ' I would step in calmly and hear both sides before acting. ',
  motivation: ' I enjoy spending time in the server and helping newcomers. ',
};

const APPEAL_VALUES: AppealFormValues = {
  discordUsername: '123456789012345678',
  banDate: ' December 2026 ',
  banReason: ' spam ',
  appealExplanation: ' I was excited and sent too many messages; it will not happen again. ',
  agreedToRules: true,
};

describe('buildPayloads', () => {
  it('preserves exact backwards-compatible CustomBotPayload keys for mod mode', () => {
    const { customBotPayload } = buildPayloads(
      'mod',
      MOD_VALUES,
      APPEAL_VALUES,
      SUBMITTED_AT,
      '987654321098765432',
    );

    expect(Object.keys(customBotPayload).sort()).toEqual([
      'answers',
      'applicant',
      'server',
      'submittedAt',
      'type',
    ]);
    expect(Object.keys(customBotPayload.applicant).sort()).toEqual([
      'ageTimezone',
      'discordUserId',
      'discordUsername',
    ]);
    expect(Object.keys(customBotPayload.answers).sort()).toEqual([
      'giveawayArgumentScenario',
      'priorExperience',
      'weeklyAvailability',
      'whyModerateYopi',
    ]);

    expect(customBotPayload).toEqual({
      type: 'mod_application',
      submittedAt: SUBMITTED_AT,
      server: 'yopi',
      applicant: {
        discordUsername: 'helper_user',
        discordUserId: '987654321098765432',
        ageTimezone: '22, PST',
      },
      answers: {
        weeklyAvailability: '12 hours',
        priorExperience: 'none specified',
        giveawayArgumentScenario: 'I would step in calmly and hear both sides before acting.',
        whyModerateYopi: 'I enjoy spending time in the server and helping newcomers.',
      },
    });
  });

  it('preserves exact backwards-compatible CustomBotPayload keys for appeal mode', () => {
    const { customBotPayload } = buildPayloads(
      'appeal',
      MOD_VALUES,
      APPEAL_VALUES,
      SUBMITTED_AT,
    );

    expect(Object.keys(customBotPayload).sort()).toEqual([
      'answers',
      'applicant',
      'server',
      'submittedAt',
      'type',
    ]);
    expect(Object.keys(customBotPayload.applicant).sort()).toEqual([
      'discordUserId',
      'discordUsername',
    ]);
    expect(Object.keys(customBotPayload.answers).sort()).toEqual([
      'appealExplanation',
      'approximateBanDate',
      'confirmedServerRules',
      'statedBanReason',
    ]);

    expect(customBotPayload).toEqual({
      type: 'ban_appeal',
      submittedAt: SUBMITTED_AT,
      server: 'yopi',
      applicant: {
        discordUsername: '123456789012345678',
        discordUserId: '123456789012345678',
      },
      answers: {
        approximateBanDate: 'December 2026',
        statedBanReason: 'spam',
        appealExplanation: 'I was excited and sent too many messages; it will not happen again.',
        confirmedServerRules: true,
      },
    });
  });

  it('populates discordUserId from numeric handle or valid resolvedUserId only', () => {
    const numericMod = buildPayloads(
      'mod',
      { ...MOD_VALUES, discordUsername: '234567890123456789' },
      APPEAL_VALUES,
      SUBMITTED_AT,
      '987654321098765432',
    );
    expect(numericMod.customBotPayload.applicant.discordUserId).toBe('234567890123456789');

    const usernameWithValidResolved = buildPayloads(
      'appeal',
      MOD_VALUES,
      { ...APPEAL_VALUES, discordUsername: '@somebody' },
      SUBMITTED_AT,
      '3456789012345678901',
    );
    expect(usernameWithValidResolved.customBotPayload.applicant.discordUserId).toBe(
      '3456789012345678901',
    );

    const usernameWithInvalidResolved = buildPayloads(
      'mod',
      MOD_VALUES,
      APPEAL_VALUES,
      SUBMITTED_AT,
      'not-a-snowflake',
    );
    expect(usernameWithInvalidResolved.customBotPayload.applicant.discordUserId).toBe('');
  });

  it('truncates webhook embed fields to match FIELD_LIMITS', () => {
    const longMod = buildPayloads(
      'mod',
      {
        discordUsername: 'u'.repeat(100),
        ageTimezone: 'a'.repeat(FIELD_LIMITS.ageTimezoneMax + 50),
        weeklyAvailability: 'w'.repeat(FIELD_LIMITS.weeklyAvailabilityMax + 50),
        priorExperience: 'p'.repeat(FIELD_LIMITS.priorExperienceMax + 50),
        scenarioAnswer: 's'.repeat(FIELD_LIMITS.scenarioAnswerMax + 50),
        motivation: 'm'.repeat(FIELD_LIMITS.motivationMax + 50),
      },
      APPEAL_VALUES,
      SUBMITTED_AT,
    );

    const modFields = longMod.discordWebhookPayload.embeds[0].fields;
    expect(modFields[0].value.length).toBe(64);
    expect(modFields[0].value.endsWith('…')).toBe(true);
    expect(modFields[1].value.length).toBe(FIELD_LIMITS.ageTimezoneMax);
    expect(modFields[1].value.endsWith('…')).toBe(true);
    expect(modFields[2].value.length).toBe(FIELD_LIMITS.weeklyAvailabilityMax);
    expect(modFields[3].value.length).toBe(FIELD_LIMITS.priorExperienceMax);
    expect(modFields[4].value.length).toBe(FIELD_LIMITS.scenarioAnswerMax);
    expect(modFields[5].value.length).toBe(FIELD_LIMITS.motivationMax);

    const longAppeal = buildPayloads(
      'appeal',
      MOD_VALUES,
      {
        discordUsername: 'u'.repeat(80),
        banDate: 'd'.repeat(FIELD_LIMITS.banDateMax + 30),
        banReason: 'r'.repeat(FIELD_LIMITS.banReasonMax + 30),
        appealExplanation: 'e'.repeat(FIELD_LIMITS.appealExplanationMax + 30),
        agreedToRules: false,
      },
      SUBMITTED_AT,
    );

    const appealFields = longAppeal.discordWebhookPayload.embeds[0].fields;
    expect(appealFields[0].value.length).toBe(64);
    expect(appealFields[1].value.length).toBe(FIELD_LIMITS.banDateMax);
    expect(appealFields[1].value.endsWith('…')).toBe(true);
    expect(appealFields[2].value.length).toBe(FIELD_LIMITS.banReasonMax);
    expect(appealFields[3].value.length).toBe(FIELD_LIMITS.appealExplanationMax);
    expect(appealFields[4].value).toBe('not checked');
  });
});
