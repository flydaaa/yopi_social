export type ApplicationType = 'mod_application' | 'ban_appeal';

export type ApplicationStatus =
  | 'pending'
  | 'under_review'
  | 'accepted'
  | 'rejected';

export type DecisionStatus = 'accepted' | 'rejected';

export interface StoredApplication {
  code: string;
  type: ApplicationType;
  status: ApplicationStatus;
  submittedAt: string;
  updatedAt: string;
  server: string;
  applicant: {
    discordUsername: string;
    discordUserId: string;
    ageTimezone?: string;
  };
  answers: Record<string, string | boolean>;
  discord: {
    channelId: string;
    messageId: string;
  };
  votes: {
    approve: string[];
    deny: string[];
  };
  decision?: {
    status: DecisionStatus;
    decidedAt: string;
    decidedById: string;
    decidedByTag: string;
    publicNote: string;
    dmDelivered: boolean;
    unbanned?: boolean;
  };
}

export interface PublicStatusPayload {
  ok: true;
  type: ApplicationType;
  status: ApplicationStatus;
  submittedAt: string;
  updatedAt: string;
  publicNote: string;
  inviteUrl?: string;
}

export interface WorkerEnv
  extends Omit<
    Env,
    | 'ALLOWED_ORIGINS'
    | 'DISCORD_GUILD_ID'
    | 'FORMS_CHANNEL_ID'
    | 'MOD_CHANNEL_ID'
    | 'APPEALS_CHANNEL_ID'
    | 'VOTER_ROLE_IDS'
    | 'DECIDER_ROLE_IDS'
    | 'AUTO_UNBAN_ON_ACCEPT'
    | 'SERVER_INVITE_URL'
    | 'RECORD_TTL_SECONDS'
  > {
  ALLOWED_ORIGINS: string;
  DISCORD_GUILD_ID: string;
  FORMS_CHANNEL_ID: string;
  MOD_CHANNEL_ID: string;
  APPEALS_CHANNEL_ID: string;
  VOTER_ROLE_IDS: string;
  DECIDER_ROLE_IDS: string;
  AUTO_UNBAN_ON_ACCEPT: string;
  SERVER_INVITE_URL: string;
  RECORD_TTL_SECONDS: string;
  DISCORD_BOT_TOKEN?: string;
  DISCORD_PUBLIC_KEY?: string;
}

export interface DiscordUser {
  id: string;
  username: string;
  global_name?: string | null;
  discriminator?: string;
}

export interface DiscordMember {
  roles?: string[];
  permissions?: string;
  user?: DiscordUser;
}

export interface DiscordEmbedField {
  name: string;
  value: string;
  inline?: boolean;
}

export interface DiscordEmbed {
  title?: string;
  description?: string;
  color?: number;
  fields?: DiscordEmbedField[];
  footer?: { text: string };
  timestamp?: string;
}

export interface DiscordButtonComponent {
  type: 2;
  style: 1 | 2 | 3 | 4;
  label: string;
  custom_id: string;
  disabled?: boolean;
}

export interface DiscordTextInputComponent {
  type: 4;
  custom_id: string;
  label?: string;
  style?: 1 | 2;
  required?: boolean;
  max_length?: number;
  placeholder?: string;
  value?: string;
}

export interface DiscordActionRow<T> {
  type: 1;
  components: T[];
}

export interface DiscordMessagePayload {
  allowed_mentions: { parse: string[] };
  embeds: DiscordEmbed[];
  components: DiscordActionRow<DiscordButtonComponent>[];
}

export interface DiscordModalResponse {
  type: 9;
  data: {
    custom_id: string;
    title: string;
    components: DiscordActionRow<DiscordTextInputComponent>[];
  };
}

export interface DiscordModalSubmitRow {
  type: 1;
  components?: Array<{
    type: number;
    custom_id?: string;
    value?: string;
  }>;
}

export interface DiscordInteractionData {
  custom_id?: string;
  component_type?: number;
  components?: DiscordModalSubmitRow[];
}

export interface DiscordInteraction {
  id?: string;
  type: number;
  guild_id?: string;
  channel_id?: string;
  member?: DiscordMember;
  user?: DiscordUser;
  data?: DiscordInteractionData;
}
