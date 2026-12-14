import type { AccentTone, StaffMember } from '../config/siteConfig';

export type LiveTeamStatus = 'ok' | 'not_configured' | 'missing_token' | 'discord_error';

export interface LiveTeamMember {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string;
}

export interface LiveCommunity {
  online: number;
  total: number;
  offline: number;
  countsStale: boolean;
  countsUpdatedAt: string;
  team: LiveTeamMember[] | null;
  teamStatus: LiveTeamStatus;
}

const DEFAULT_ENDPOINT = 'https://yopi.yopisocial.workers.dev';
const TEAM_STATUSES: LiveTeamStatus[] = [
  'ok',
  'not_configured',
  'missing_token',
  'discord_error',
];
const TONES: AccentTone[] = ['yellow', 'brown', 'fish'];

export const LIVE_ENDPOINT = (
  import.meta.env.VITE_LIVE_ENDPOINT?.trim() || DEFAULT_ENDPOINT
).replace(/\/+$/, '');

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isTeamMember(value: unknown): value is LiveTeamMember {
  if (!value || typeof value !== 'object') return false;
  const member = value as Record<string, unknown>;
  return ['id', 'displayName', 'username', 'avatarUrl'].every(
    (key) => typeof member[key] === 'string' && (member[key] as string).length > 0,
  );
}

function normalizeHandle(value: string): string {
  return value.trim().replace(/^@+/, '').toLowerCase();
}

function initialsFor(value: string): string {
  const letters = Array.from(value.trim()).filter((character) => /[\p{L}\p{N}]/u.test(character));
  return (letters.slice(0, 2).join('') || '?').toLowerCase();
}

export async function fetchLiveCommunity(signal?: AbortSignal): Promise<LiveCommunity> {
  const response = await fetch(`${LIVE_ENDPOINT}/live`, {
    signal,
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) throw new Error(`live_${response.status}`);

  const data = (await response.json()) as Record<string, unknown>;
  if (data.ok !== true || !isCount(data.online) || !isCount(data.total) || data.total <= 0) {
    throw new Error('live_payload');
  }

  const total = data.total;
  const online = Math.min(total, data.online);
  const status = TEAM_STATUSES.includes(data.teamStatus as LiveTeamStatus)
    ? (data.teamStatus as LiveTeamStatus)
    : 'discord_error';

  return {
    online,
    total,
    offline: isCount(data.offline) ? data.offline : Math.max(0, total - online),
    countsStale: data.countsStale === true,
    countsUpdatedAt:
      typeof data.countsUpdatedAt === 'string'
        ? data.countsUpdatedAt
        : new Date().toISOString(),
    team: Array.isArray(data.team) ? data.team.filter(isTeamMember) : null,
    teamStatus: status,
  };
}

/**
 * keep the hand-written order and bios, but replace the name, username and
 * avatar of every team member that the worker returned. live-only members are
 * added at the end, so a new team member shows up without a code change.
 */
export function mergeStaffTeam(
  staticTeam: StaffMember[],
  liveTeam: LiveTeamMember[] | null,
): StaffMember[] {
  if (!liveTeam || liveTeam.length === 0) return staticTeam;

  const byHandle = new Map<string, StaffMember>();
  const byDiscordId = new Map<string, StaffMember>();

  for (const member of staticTeam) {
    byHandle.set(normalizeHandle(member.handle), member);
    if (member.discordId) byDiscordId.set(member.discordId, member);
  }

  const matched = new Set<string>();
  const merged = staticTeam.map((member) => {
    const live = liveTeam.find((candidate) => {
      const match =
        (candidate.id && byDiscordId.get(candidate.id)) ||
        byHandle.get(normalizeHandle(candidate.username));
      return match?.id === member.id;
    });

    if (!live) return member;

    matched.add(live.id);
    return {
      ...member,
      name: live.displayName,
      handle: `@${live.username}`,
      avatarUrl: live.avatarUrl || member.avatarUrl,
    };
  });

  for (const live of liveTeam) {
    if (matched.has(live.id)) continue;

    merged.push({
      id: `discord-${live.id}`,
      name: live.displayName,
      handle: `@${live.username}`,
      role: '',
      roleTone: TONES[merged.length % TONES.length],
      bio: '',
      initials: initialsFor(live.displayName),
      avatarUrl: live.avatarUrl,
      discordId: live.id,
    });
  }

  return merged;
}
