import { describe, expect, it } from 'vitest';
import type { StaffMember } from '../config/siteConfig';
import { mergeStaffTeam, type LiveTeamMember } from './community';

const STATIC_TEAM: StaffMember[] = [
  {
    id: 'owner',
    name: 'Alice',
    handle: '@old_alice',
    role: 'owner',
    roleTone: 'yellow',
    bio: 'keeps the lights on.',
    initials: 'al',
    avatarUrl: 'https://example.com/static-alice.png',
    discordId: '111111111111111111',
  },
  {
    id: 'mod-bob',
    name: 'Bob',
    handle: '@Bob_Handle',
    role: 'moderator',
    roleTone: 'brown',
    bio: 'watches general chat.',
    initials: 'bo',
    avatarUrl: 'https://example.com/static-bob.png',
  },
  {
    id: 'mod-cara',
    name: 'Cara',
    handle: '@cara',
    role: 'helper',
    roleTone: 'fish',
    bio: 'hosts game nights.',
    initials: 'ca',
    avatarUrl: 'https://example.com/static-cara.png',
    discordId: '333333333333333333',
  },
];

describe('mergeStaffTeam', () => {
  it('returns the static team reference unchanged when liveTeam is null or empty', () => {
    expect(mergeStaffTeam(STATIC_TEAM, null)).toBe(STATIC_TEAM);
    expect(mergeStaffTeam(STATIC_TEAM, [])).toBe(STATIC_TEAM);
  });

  it('matches by discordId even after a handle change and preserves order, bios, and roles', () => {
    const liveTeam: LiveTeamMember[] = [
      {
        id: '111111111111111111',
        displayName: 'Alice New',
        username: 'renamed_alice',
        avatarUrl: 'https://cdn.discordapp.com/avatars/111/new.webp',
      },
    ];

    const merged = mergeStaffTeam(STATIC_TEAM, liveTeam);
    expect(merged.map((m) => m.id)).toEqual(['owner', 'mod-bob', 'mod-cara']);
    expect(merged[0]).toEqual({
      ...STATIC_TEAM[0],
      name: 'Alice New',
      handle: '@renamed_alice',
      avatarUrl: 'https://cdn.discordapp.com/avatars/111/new.webp',
    });
    expect(merged[0].role).toBe('owner');
    expect(merged[0].bio).toBe('keeps the lights on.');
    expect(merged[1]).toBe(STATIC_TEAM[1]);
    expect(merged[2]).toBe(STATIC_TEAM[2]);
  });

  it('falls back to normalized handle matching when discordId is not set on static entry', () => {
    const liveTeam: LiveTeamMember[] = [
      {
        id: '222222222222222222',
        displayName: 'Bobby',
        username: 'bob_handle',
        avatarUrl: 'https://cdn.discordapp.com/avatars/222/bob.webp',
      },
    ];

    const merged = mergeStaffTeam(STATIC_TEAM, liveTeam);
    expect(merged[1]).toEqual({
      ...STATIC_TEAM[1],
      name: 'Bobby',
      handle: '@bob_handle',
      avatarUrl: 'https://cdn.discordapp.com/avatars/222/bob.webp',
    });
  });

  it('preserves static avatarUrl if live avatarUrl is empty', () => {
    const liveTeam: LiveTeamMember[] = [
      {
        id: '333333333333333333',
        displayName: 'Cara Live',
        username: 'cara',
        avatarUrl: '',
      },
    ];

    const merged = mergeStaffTeam(STATIC_TEAM, liveTeam);
    expect(merged[2].name).toBe('Cara Live');
    expect(merged[2].avatarUrl).toBe('https://example.com/static-cara.png');
  });

  it('appends live-only members at the end without duplicating matched members', () => {
    const liveTeam: LiveTeamMember[] = [
      {
        id: '444444444444444444',
        displayName: 'Dana Dev',
        username: 'danadev',
        avatarUrl: 'https://cdn.discordapp.com/avatars/444/dana.webp',
      },
      {
        id: '111111111111111111',
        displayName: 'Alice Live',
        username: 'alice_new',
        avatarUrl: 'https://cdn.discordapp.com/avatars/111/alice.webp',
      },
    ];

    const merged = mergeStaffTeam(STATIC_TEAM, liveTeam);
    expect(merged).toHaveLength(4);
    expect(merged.map((m) => m.id)).toEqual([
      'owner',
      'mod-bob',
      'mod-cara',
      'discord-444444444444444444',
    ]);
    expect(merged[3]).toEqual({
      id: 'discord-444444444444444444',
      name: 'Dana Dev',
      handle: '@danadev',
      role: '',
      roleTone: 'yellow',
      bio: '',
      initials: 'da',
      avatarUrl: 'https://cdn.discordapp.com/avatars/444/dana.webp',
      discordId: '444444444444444444',
    });
  });
});
