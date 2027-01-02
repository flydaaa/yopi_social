import { siteConfig } from '../config/siteConfig';
import { isDiscordId, normalizeDiscordHandle } from './handle';
import {
  FIELD_LIMITS,
  type AppealFormValues,
  type CustomBotPayload,
  type DiscordWebhookPayload,
  type FormMode,
  type ModFormValues,
} from './types';

const COLOR_WARM_YELLOW = 0xf2b649; // #F2B649
const COLOR_TERRACOTTA = 0xb35c44; // #B35C44
function truncateField(value: string, maxLen = 1000): string {
  const trimmed = value.trim();
  if (!trimmed) return 'not provided';
  return trimmed.length > maxLen ? `${trimmed.slice(0, maxLen - 1)}…` : trimmed;
}

/** the single form field holds a username or an id. split it for the payload. */
function readHandle(
  raw: string,
  resolvedUserId: string
): { handle: string; userId: string } {
  const handle = normalizeDiscordHandle(raw);
  const userId = isDiscordId(handle)
    ? handle
    : isDiscordId(resolvedUserId)
      ? resolvedUserId
      : '';
  return { handle, userId };
}

export function buildPayloads(
  form: FormMode,
  modValues: ModFormValues,
  appealValues: AppealFormValues,
  submittedAt: string,
  resolvedUserId = ''
): { customBotPayload: CustomBotPayload; discordWebhookPayload: DiscordWebhookPayload } {
  const serverName = siteConfig.server.name.toLowerCase();

  if (form === 'mod') {
    const { handle, userId } = readHandle(modValues.discordUsername, resolvedUserId);
    const ageTimezone = modValues.ageTimezone.trim();
    const availability = modValues.weeklyAvailability.trim();
    const priorExperience = modValues.priorExperience.trim();
    const scenarioAnswer = modValues.scenarioAnswer.trim();
    const motivation = modValues.motivation.trim();

    const customBotPayload: CustomBotPayload = {
      type: 'mod_application',
      submittedAt,
      server: serverName,
      applicant: {
        discordUsername: handle,
        discordUserId: userId,
        ageTimezone,
      },
      answers: {
        weeklyAvailability: availability || 'not specified',
        priorExperience: priorExperience || 'none specified',
        giveawayArgumentScenario: scenarioAnswer,
        whyModerateYopi: motivation,
      },
    };

    const discordWebhookPayload: DiscordWebhookPayload = {
      username: `${serverName} bot`,
      embeds: [
        {
          title: `new mod application — ${serverName}`,
          color: COLOR_WARM_YELLOW,
          fields: [
            { name: 'discord username or id', value: truncateField(handle, 64), inline: true },
            {
              name: 'age range / timezone',
              value: truncateField(ageTimezone, FIELD_LIMITS.ageTimezoneMax),
              inline: true,
            },
            {
              name: 'weekly availability',
              value: truncateField(
                availability || 'not specified',
                FIELD_LIMITS.weeklyAvailabilityMax
              ),
              inline: true,
            },
            {
              name: 'prior moderation experience',
              value: truncateField(
                priorExperience || 'none specified',
                FIELD_LIMITS.priorExperienceMax
              ),
            },
            {
              name: 'scenario: argument during a giveaway',
              value: truncateField(scenarioAnswer, FIELD_LIMITS.scenarioAnswerMax),
            },
            {
              name: `why moderate ${serverName}?`,
              value: truncateField(motivation, FIELD_LIMITS.motivationMax),
            },
          ],
          footer: { text: `${serverName} · mod application` },
          timestamp: submittedAt,
        },
      ],
    };

    return { customBotPayload, discordWebhookPayload };
  }

  const { handle, userId } = readHandle(appealValues.discordUsername, resolvedUserId);
  const banDate = appealValues.banDate.trim();
  const banReason = appealValues.banReason.trim();
  const appealExplanation = appealValues.appealExplanation.trim();

  const customBotPayload: CustomBotPayload = {
    type: 'ban_appeal',
    submittedAt,
    server: serverName,
    applicant: {
      discordUsername: handle,
      discordUserId: userId,
    },
    answers: {
      approximateBanDate: banDate,
      statedBanReason: banReason,
      appealExplanation,
      confirmedServerRules: appealValues.agreedToRules,
    },
  };

  const discordWebhookPayload: DiscordWebhookPayload = {
    username: `${serverName} bot`,
    embeds: [
      {
        title: `new ban appeal — ${serverName}`,
        color: COLOR_TERRACOTTA,
        fields: [
          { name: 'discord username or id', value: truncateField(handle, 64), inline: true },
          {
            name: 'approximate ban date',
            value: truncateField(banDate, FIELD_LIMITS.banDateMax),
            inline: true,
          },
          { name: 'stated ban reason', value: truncateField(banReason, FIELD_LIMITS.banReasonMax) },
          {
            name: 'appeal explanation',
            value: truncateField(appealExplanation, FIELD_LIMITS.appealExplanationMax),
          },
          {
            name: 'confirmed server rules',
            value: appealValues.agreedToRules ? 'yes' : 'not checked',
            inline: true,
          },
        ],
        footer: { text: `${serverName} · ban appeal` },
        timestamp: submittedAt,
      },
    ],
  };

  return { customBotPayload, discordWebhookPayload };
}
