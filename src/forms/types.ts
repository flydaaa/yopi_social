export type FormTab = 'mod' | 'appeal';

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
    /** empty when the person gave a username instead of an id */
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
  tab: FormTab;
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
