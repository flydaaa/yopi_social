import type {
  DiscordEmbed,
  DiscordEmbedField,
  DiscordMember,
  DiscordMessagePayload,
  DiscordModalResponse,
  StoredApplication,
  WorkerEnv,
} from './types';

const DISCORD_API_BASE = 'https://discord.com/api/v10';

const COLOR_PENDING_MOD = 0xf2b649;
const COLOR_PENDING_APPEAL = 0xb35c44;
const COLOR_UNDER_REVIEW = 0x7396b5;
const COLOR_ACCEPTED = 0x3ba55d;
const COLOR_REJECTED = 0xed4245;

const PERMISSION_BAN_MEMBERS = 0x4n;
const PERMISSION_ADMINISTRATOR = 0x8n;
const PERMISSION_MANAGE_GUILD = 0x20n;

const MAX_EMBED_FIELDS = 25;
const MAX_FIELD_NAME_LEN = 256;
const MAX_FIELD_VALUE_LEN = 1024;

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 8000,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

function truncate(text: string, maxLen: number): string {
  if (text.length <= maxLen) {
    return text;
  }
  return `${text.slice(0, Math.max(0, maxLen - 1))}…`;
}

function formatAnswerLabel(key: string): string {
  const spaced = key
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .trim();
  if (!spaced) {
    return 'Answer';
  }
  return truncate(spaced.charAt(0).toUpperCase() + spaced.slice(1), MAX_FIELD_NAME_LEN);
}

function formatAnswerValue(value: string | boolean): string {
  if (typeof value === 'boolean') {
    return value ? 'Yes' : 'No';
  }
  const trimmed = value.trim();
  return truncate(trimmed || '—', MAX_FIELD_VALUE_LEN);
}

function getEmbedColor(record: StoredApplication): number {
  switch (record.status) {
    case 'accepted':
      return COLOR_ACCEPTED;
    case 'rejected':
      return COLOR_REJECTED;
    case 'under_review':
      return COLOR_UNDER_REVIEW;
    case 'pending':
      return record.type === 'mod_application'
        ? COLOR_PENDING_MOD
        : COLOR_PENDING_APPEAL;
  }
}

function formatStatusLabel(status: StoredApplication['status']): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'under_review':
      return 'Under Review';
    case 'accepted':
      return 'Accepted';
    case 'rejected':
      return 'Rejected';
  }
}

function formatVotesValue(votes: StoredApplication['votes']): string {
  const approveLine =
    votes.approve.length > 0
      ? `👍 ${votes.approve.length} approve: ${votes.approve.map((id) => `<@${id}>`).join(', ')}`
      : '👍 0 approve';
  const denyLine =
    votes.deny.length > 0
      ? `👎 ${votes.deny.length} deny: ${votes.deny.map((id) => `<@${id}>`).join(', ')}`
      : '👎 0 deny';
  return truncate(`${approveLine}\n${denyLine}`, MAX_FIELD_VALUE_LEN);
}

function formatDecisionValue(
  decision: NonNullable<StoredApplication['decision']>,
): string {
  const verb = decision.status === 'accepted' ? 'Accepted' : 'Rejected';
  const lines = [`**${verb}** by <@${decision.decidedById}>`];
  if (decision.publicNote) {
    lines.push(`**Public note:** ${decision.publicNote}`);
  }
  lines.push(
    decision.dmDelivered
      ? '📩 DM delivered'
      : '📩 DM not delivered (closed DMs or failed)',
  );
  if (typeof decision.unbanned === 'boolean') {
    lines.push(decision.unbanned ? '🔓 Guild ban lifted' : '⚠️ Auto-unban failed');
  }
  return truncate(lines.join('\n'), MAX_FIELD_VALUE_LEN);
}

export function buildApplicationMessage(
  record: StoredApplication,
): DiscordMessagePayload {
  const isFinalized =
    record.status === 'accepted' || record.status === 'rejected';
  const typeTitle =
    record.type === 'mod_application' ? 'Moderator Application' : 'Ban Appeal';

  const applicantLines = [
    `@${record.applicant.discordUsername} · <@${record.applicant.discordUserId}> (\`${record.applicant.discordUserId}\`)`,
  ];
  if (record.applicant.ageTimezone) {
    applicantLines.push(`Age / Timezone: ${record.applicant.ageTimezone}`);
  }

  const fields: DiscordEmbedField[] = [
    {
      name: 'Applicant',
      value: truncate(applicantLines.join('\n'), MAX_FIELD_VALUE_LEN),
      inline: false,
    },
  ];

  // Reserve slots for Staff Votes (always) and Decision (when finalized).
  const reservedSlots = record.decision ? 2 : 1;
  const maxAnswerFields = MAX_EMBED_FIELDS - fields.length - reservedSlots;
  const answerEntries = Object.entries(record.answers);

  for (let i = 0; i < Math.min(answerEntries.length, maxAnswerFields); i += 1) {
    const [key, value] = answerEntries[i];
    fields.push({
      name: formatAnswerLabel(key),
      value: formatAnswerValue(value),
      inline: false,
    });
  }

  fields.push({
    name: 'Staff Votes',
    value: formatVotesValue(record.votes),
    inline: false,
  });

  if (record.decision) {
    fields.push({
      name: 'Decision',
      value: formatDecisionValue(record.decision),
      inline: false,
    });
  }

  const embed: DiscordEmbed = {
    title: `${typeTitle} — ${formatStatusLabel(record.status)}`,
    color: getEmbedColor(record),
    fields,
    footer: { text: `${record.server || 'yopi'} · ${record.code}` },
    timestamp: record.updatedAt,
  };

  return {
    allowed_mentions: { parse: [] },
    embeds: [embed],
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 2,
            label: `👍 Approve (${record.votes.approve.length})`,
            custom_id: `vote:approve:${record.code}`,
            disabled: isFinalized,
          },
          {
            type: 2,
            style: 2,
            label: `👎 Deny (${record.votes.deny.length})`,
            custom_id: `vote:deny:${record.code}`,
            disabled: isFinalized,
          },
        ],
      },
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 3,
            label: '✓ Accept',
            custom_id: `decide:accept:${record.code}`,
            disabled: isFinalized,
          },
          {
            type: 2,
            style: 4,
            label: '✕ Reject',
            custom_id: `decide:reject:${record.code}`,
            disabled: isFinalized,
          },
        ],
      },
    ],
  };
}

export function buildDecisionModal(
  action: 'accept' | 'reject',
  code: string,
): DiscordModalResponse {
  return {
    type: 9,
    data: {
      custom_id: `modal:${action}:${code}`,
      title: action === 'accept' ? 'Accept Application' : 'Reject Application',
      components: [
        {
          type: 1,
          components: [
            {
              type: 4,
              custom_id: 'public_note',
              label: 'Public message to applicant (optional)',
              style: 2,
              required: false,
              max_length: 400,
              placeholder:
                'Shown on the status page and in DM (keep private notes in Discord).',
            },
          ],
        },
      ],
    },
  };
}

export function buildDecisionDmEmbed(
  record: StoredApplication,
  inviteUrl?: string,
): DiscordEmbed {
  const isAccepted = record.status === 'accepted';
  const typeLabel =
    record.type === 'mod_application' ? 'moderator application' : 'ban appeal';
  const outcomeLabel = isAccepted ? 'Accepted' : 'Rejected';

  const descriptionParts = [
    `Your ${typeLabel} (\`${record.code}\`) has been **${outcomeLabel.toLowerCase()}**.`,
  ];

  const publicNote = record.decision?.publicNote?.trim() ?? '';
  if (publicNote) {
    descriptionParts.push('', `**Note from staff:**\n${publicNote}`);
  }

  if (record.type === 'ban_appeal' && isAccepted && inviteUrl) {
    descriptionParts.push('', `You may rejoin the server here: ${inviteUrl}`);
  }

  return {
    title: `${record.type === 'mod_application' ? 'Moderator Application' : 'Ban Appeal'} ${outcomeLabel}`,
    description: truncate(descriptionParts.join('\n'), 4096),
    color: isAccepted ? COLOR_ACCEPTED : COLOR_REJECTED,
    footer: { text: `${record.server || 'yopi'} · ${record.code}` },
    timestamp: record.updatedAt,
  };
}

function parseCsvIds(raw: string): Set<string> {
  const result = new Set<string>();
  for (const part of raw.split(',')) {
    const trimmed = part.trim();
    if (trimmed) {
      result.add(trimmed);
    }
  }
  return result;
}

function parsePermissions(raw: string | undefined): bigint {
  if (!raw || !/^\d+$/.test(raw)) {
    return 0n;
  }
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

function hasAnyRole(memberRoles: string[], allowed: Set<string>): boolean {
  for (const roleId of memberRoles) {
    if (allowed.has(roleId)) {
      return true;
    }
  }
  return false;
}

export function canVote(
  member: DiscordMember | undefined,
  env: WorkerEnv,
): boolean {
  if (!member) {
    return false;
  }
  const voterRoles = parseCsvIds(env.VOTER_ROLE_IDS);
  if (voterRoles.size === 0) {
    return true;
  }
  const perms = parsePermissions(member.permissions);
  if ((perms & PERMISSION_ADMINISTRATOR) === PERMISSION_ADMINISTRATOR) {
    return true;
  }
  const memberRoles = member.roles ?? [];
  if (hasAnyRole(memberRoles, voterRoles)) {
    return true;
  }
  const deciderRoles = parseCsvIds(env.DECIDER_ROLE_IDS);
  return deciderRoles.size > 0 && hasAnyRole(memberRoles, deciderRoles);
}

export function canDecide(
  member: DiscordMember | undefined,
  env: WorkerEnv,
): boolean {
  if (!member) {
    return false;
  }
  const perms = parsePermissions(member.permissions);
  const isAdmin =
    (perms & PERMISSION_ADMINISTRATOR) === PERMISSION_ADMINISTRATOR;
  if (isAdmin) {
    return true;
  }

  const deciderRoles = parseCsvIds(env.DECIDER_ROLE_IDS);
  if (deciderRoles.size > 0) {
    return hasAnyRole(member.roles ?? [], deciderRoles);
  }

  return (
    (perms & PERMISSION_MANAGE_GUILD) === PERMISSION_MANAGE_GUILD ||
    (perms & PERMISSION_BAN_MEMBERS) === PERMISSION_BAN_MEMBERS
  );
}

export async function postChannelMessage(
  botToken: string,
  channelId: string,
  payload: DiscordMessagePayload,
): Promise<{ ok: true; messageId: string } | { ok: false; status: number; error: string }> {
  try {
    const response = await fetchWithTimeout(
      `${DISCORD_API_BASE}/channels/${channelId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
    );

    if (!response.ok) {
      return { ok: false, status: response.status, error: 'discord_post_failed' };
    }

    const data = (await response.json()) as { id?: unknown };
    if (typeof data.id !== 'string' || !data.id) {
      return { ok: false, status: 502, error: 'discord_missing_message_id' };
    }

    return { ok: true, messageId: data.id };
  } catch {
    return { ok: false, status: 502, error: 'discord_network_error' };
  }
}

export async function patchChannelMessage(
  botToken: string,
  channelId: string,
  messageId: string,
  payload: DiscordMessagePayload,
): Promise<{ ok: boolean; status: number; error?: string }> {
  try {
    const response = await fetchWithTimeout(
      `${DISCORD_API_BASE}/channels/${channelId}/messages/${messageId}`,
      {
        method: 'PATCH',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
    );
    if (!response.ok) {
      return { ok: false, status: response.status, error: 'discord_patch_failed' };
    }
    return { ok: true, status: response.status };
  } catch {
    return { ok: false, status: 502, error: 'discord_network_error' };
  }
}

export async function sendUserDm(
  botToken: string,
  userId: string,
  embed: DiscordEmbed,
): Promise<boolean> {
  try {
    const dmChannelResponse = await fetchWithTimeout(
      `${DISCORD_API_BASE}/users/@me/channels`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ recipient_id: userId }),
      },
    );

    if (!dmChannelResponse.ok) {
      return false;
    }

    const dmChannel = (await dmChannelResponse.json()) as { id?: unknown };
    if (typeof dmChannel.id !== 'string' || !dmChannel.id) {
      return false;
    }

    const messageResponse = await fetchWithTimeout(
      `${DISCORD_API_BASE}/channels/${dmChannel.id}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bot ${botToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          allowed_mentions: { parse: [] },
          embeds: [embed],
        }),
      },
    );

    return messageResponse.ok;
  } catch {
    return false;
  }
}

export async function unbanGuildMember(
  botToken: string,
  guildId: string,
  userId: string,
): Promise<boolean> {
  try {
    const response = await fetchWithTimeout(
      `${DISCORD_API_BASE}/guilds/${guildId}/bans/${userId}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: `Bot ${botToken}`,
        },
      },
    );
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}
