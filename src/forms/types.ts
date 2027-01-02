export type FormMode = 'mod' | 'appeal';

export const FIELD_LIMITS = {
  ageTimezoneMax: 256,
  weeklyAvailabilityMax: 256,
  priorExperienceMax: 1000,
  scenarioAnswerMin: 20,
  scenarioAnswerMax: 1000,
  motivationMin: 15,
  motivationMax: 1000,
  banDateMax: 256,
  banReasonMax: 512,
  appealExplanationMin: 20,
  appealExplanationMax: 1000,
} as const;

export interface ModFormValues {
  /** discord username, or a 17-20 digit user id */
  discordUsername: string;
  ageTimezone: string;
  weeklyAvailability: string;
  priorExperience: string;
  scenarioAnswer: string;
  motivation: string;
}

export interface AppealFormValues {
  /** discord username, or a 17-20 digit user id */
  discordUsername: string;
  banDate: string;
  banReason: string;
  appealExplanation: string;
  agreedToRules: boolean;
}

export type FieldErrors = Record<string, string>;

export interface CustomBotPayload {
  type: 'mod_application' | 'ban_appeal';
  submittedAt: string;
  server: string;
  applicant: {
    discordUsername: string;
    /** filled from the username lookup for live submissions */
    discordUserId: string;
    ageTimezone?: string;
  };
  answers: Record<string, string | boolean>;
}

export interface DiscordWebhookEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordWebhookPayload {
  username: string;
  embeds: Array<{
    title: string;
    color: number;
    fields: DiscordWebhookEmbedField[];
    footer: { text: string };
    timestamp: string;
  }>;
}

export interface SubmissionSnapshot {
  form: FormMode;
  mode: 'live' | 'preview';
  submittedAt: string;
  customBotPayload: CustomBotPayload;
  discordWebhookPayload: DiscordWebhookPayload;
}

export const INITIAL_MOD_VALUES: ModFormValues = {
  discordUsername: '',
  ageTimezone: '',
  weeklyAvailability: '',
  priorExperience: '',
  scenarioAnswer: '',
  motivation: '',
};

export const INITIAL_APPEAL_VALUES: AppealFormValues = {
  discordUsername: '',
  banDate: '',
  banReason: '',
  appealExplanation: '',
  agreedToRules: false,
};
