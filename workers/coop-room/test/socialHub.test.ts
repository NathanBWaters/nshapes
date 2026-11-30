import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type {
  LeaderboardResponse,
  PairFriendResponse,
  SocialFriendEntry,
  SocialProfileWithToken,
  SocialReplayResponse,
  SubmitRunResponse,
} from '../../../src/social/protocol';

async function createProfile(displayName: string, fighter = 'Orange Tabby'): Promise<SocialProfileWithToken> {
  const res = await SELF.fetch('https://social.test/social/profile', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ displayName, fighter }),
  });
  expect(res.status).toBe(201);
  const data = (await res.json()) as { profile: SocialProfileWithToken; created: boolean };
  expect(data.created).toBe(true);
  expect(data.profile.token).toBeTruthy();
  expect(data.profile.friendCode).toMatch(/^[A-Z0-9]{6}$/);
  return data.profile;
}

describe('SocialHub Worker — Profiles, Mutual Friends, 3-Metric Leaderboards, Replays & OG Cards', () => {
  it('creates zero-login profiles, updates display names with bearer token, and pairs mutual friends', async () => {
    const alice = await createProfile('Alice', 'Sly Fox');
    const bob = await createProfile('Bob', 'Corgi');

    // Update Alice's display name via bearer auth (keeps friendCode)
    const updRes = await SELF.fetch('https://social.test/social/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.token}`,
      },
      body: JSON.stringify({ displayName: 'Alice Prime', fighter: 'Emperor Penguin' }),
    });
    expect(updRes.status).toBe(200);
    const updData = (await updRes.json()) as { profile: SocialProfileWithToken; created: boolean };
    expect(updData.created).toBe(false);
    expect(updData.profile.friendCode).toBe(alice.friendCode);
    expect(updData.profile.displayName).toBe('Alice Prime');

    // Cannot pair with self
    const selfPair = await SELF.fetch('https://social.test/social/friends/pair', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.token}`,
      },
      body: JSON.stringify({ friendCode: alice.friendCode }),
    });
    expect(selfPair.status).toBe(400);

    // Bob pairs using Alice's formatted code (with dash!)
    const dashedCode = `${alice.friendCode.slice(0, 3)}-${alice.friendCode.slice(3)}`;
    const pairRes = await SELF.fetch('https://social.test/social/friends/pair', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bob.token}`,
      },
      body: JSON.stringify({ friendCode: dashedCode }),
    });
    expect(pairRes.status).toBe(201);
    const pairData = (await pairRes.json()) as PairFriendResponse;
    expect(pairData.alreadyFriends).toBe(false);
    expect(pairData.friend.playerId).toBe(alice.playerId);

    // Pairing is mutual: Alice sees Bob automatically!
    const aliceFriendsRes = await SELF.fetch('https://social.test/social/friends', {
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    expect(aliceFriendsRes.status).toBe(200);
    const aliceFriends = (await aliceFriendsRes.json()) as { friends: SocialFriendEntry[] };
    expect(aliceFriends.friends).toHaveLength(1);
    expect(aliceFriends.friends[0].playerId).toBe(bob.playerId);

    // Re-pairing is idempotent
    const pairAgain = await SELF.fetch('https://social.test/social/friends/pair', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${alice.token}`,
      },
      body: JSON.stringify({ friendCode: bob.friendCode }),
    });
    expect(pairAgain.status).toBe(200);
    expect(((await pairAgain.json()) as PairFriendResponse).alreadyFriends).toBe(true);

    // Removing friendship removes it for both sides
    const delRes = await SELF.fetch(`https://social.test/social/friends/${bob.playerId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${alice.token}` },
    });
    expect(delRes.status).toBe(200);
    const bobFriendsAfter = (await (
      await SELF.fetch('https://social.test/social/friends', {
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    ).json()) as { friends: SocialFriendEntry[] };
    expect(bobFriendsAfter.friends).toHaveLength(0);
  });

  it('ranks Global vs Friends across DPM, Fastest Win, and Biggest Hit (1 best entry per player), serves replays & OG cards', async () => {
    const scope = 'adventure:1-4';
    const alice = await createProfile('Alice', 'Sly Fox');
    const bob = await createProfile('Bob', 'Corgi');
    const charlie = await createProfile('Charlie', 'Badger');

    // Pair Alice & Bob (Charlie stays global-only)
    await SELF.fetch('https://social.test/social/friends/pair', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
      body: JSON.stringify({ friendCode: alice.friendCode }),
    });

    // Submit runs:
    // Alice: high DPM (840), slower win (42s), medium biggest hit (95)
    const aliceRun1 = await SELF.fetch('https://social.test/social/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({
        scope,
        mode: 'adventure',
        seed: 12345,
        stats: { dpm: 840, clearMs: 42000, biggestHit: 95, totalDamage: 588, matches: 9, mistakes: 0, stars: 3, victory: true },
        build: {
          fighter: 'Sly Fox',
          weapons: [{ id: 'blast-powder', level: 2, evolutionId: 'blast-powder:cluster-charge' }],
          skillNodes: ['fox-1'],
          levelId: '1-4',
          levelName: 'Boom Practice',
          foeName: 'Sunny Gecko',
          stars: 3,
        },
        paceTrace: [
          { tMs: 0, foeHpPct: 1, dmg: 0 },
          { tMs: 21000, foeHpPct: 0.45, dmg: 290 },
          { tMs: 42000, foeHpPct: 0, dmg: 588 },
        ],
        replayBundle: {
          recordingJson: JSON.stringify({ format: 1, seed: 12345, actions: [] }),
          saveSnapshotJson: JSON.stringify({ selectedFighter: 'Sly Fox', equipped: ['blast-powder'] }),
        },
      }),
    });
    expect(aliceRun1.status).toBe(201);
    const aliceSub = (await aliceRun1.json()) as SubmitRunResponse;
    expect(aliceSub.replayId).toMatch(/^[A-Z0-9]{7}$/);

    // Alice submits a second weaker run — should NOT duplicate Alice on leaderboard
    await SELF.fetch('https://social.test/social/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` },
      body: JSON.stringify({
        scope,
        mode: 'adventure',
        seed: 12346,
        stats: { dpm: 500, clearMs: 55000, biggestHit: 60, totalDamage: 450, matches: 8, mistakes: 1, stars: 2, victory: true },
        build: { fighter: 'Sly Fox', weapons: [], skillNodes: [], levelId: '1-4', stars: 2 },
        paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: 55000, foeHpPct: 0, dmg: 450 }],
      }),
    });

    // Bob: fastest win (28s), medium DPM (720), huge single hit (180), explicitly challenging Alice!
    const bobRun = await SELF.fetch('https://social.test/social/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bob.token}` },
      body: JSON.stringify({
        scope,
        mode: 'adventure',
        seed: 12345,
        stats: { dpm: 720, clearMs: 28000, biggestHit: 180, totalDamage: 336, matches: 6, mistakes: 0, stars: 3, victory: true },
        build: {
          fighter: 'Corgi',
          weapons: [{ id: 'rainbow-charm', level: 3 }],
          skillNodes: ['corgi-1'],
          levelId: '1-4',
          levelName: 'Boom Practice',
          foeName: 'Sunny Gecko',
          stars: 3,
        },
        paceTrace: [
          { tMs: 0, foeHpPct: 1, dmg: 0 },
          { tMs: 28000, foeHpPct: 0, dmg: 336 },
        ],
        challengedReplayId: aliceSub.replayId,
      }),
    });
    expect(bobRun.status).toBe(201);
    const bobSub = (await bobRun.json()) as SubmitRunResponse;
    expect(bobSub.rival).not.toBeNull();
    expect(bobSub.rival?.relation).toBe('challenged');
    expect(bobSub.rival?.entry.replayId).toBe(aliceSub.replayId);
    expect(bobSub.rival?.clearMsDelta).toBe(-14000); // Bob was 14s faster!

    // Charlie (global only): highest DPM (1100), defeated (victory=false, should NOT rank on Fastest Win!)
    await SELF.fetch('https://social.test/social/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${charlie.token}` },
      body: JSON.stringify({
        scope,
        mode: 'adventure',
        seed: 999,
        stats: { dpm: 1100, clearMs: 12000, biggestHit: 140, totalDamage: 220, matches: 4, mistakes: 3, stars: 0, victory: false },
        build: { fighter: 'Badger', weapons: [], skillNodes: [], levelId: '1-4', stars: 0 },
        paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: 12000, foeHpPct: 0.3, dmg: 220 }],
      }),
    });

    // Global DPM: Charlie (#1) > Alice (#2) > Bob (#3) — strictly 3 unique players
    const gDpm = (await (
      await SELF.fetch(`https://social.test/social/leaderboard?scope=${scope}&metric=dpm&view=global`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    ).json()) as LeaderboardResponse;
    expect(gDpm.entries.map(e => e.displayName)).toEqual(['Charlie', 'Alice', 'Bob']);
    expect(gDpm.selfEntry?.rank).toBe(3);

    // Friends DPM for Bob: Alice (#1) > Bob (#2) (Charlie excluded!)
    const fDpm = (await (
      await SELF.fetch(`https://social.test/social/leaderboard?scope=${scope}&metric=dpm&view=friends`, {
        headers: { Authorization: `Bearer ${bob.token}` },
      })
    ).json()) as LeaderboardResponse;
    expect(fDpm.entries.map(e => e.displayName)).toEqual(['Alice', 'Bob']);
    expect(fDpm.friendCount).toBe(1);

    // Global Fastest Win: Bob (28s) > Alice (42s); Charlie excluded because victory=false
    const gFast = (await (
      await SELF.fetch(`https://social.test/social/leaderboard?scope=${scope}&metric=fastest&view=global`)
    ).json()) as LeaderboardResponse;
    expect(gFast.entries.map(e => e.displayName)).toEqual(['Bob', 'Alice']);

    // Global Biggest Hit: Bob (180) > Charlie (140) > Alice (95)
    const gHit = (await (
      await SELF.fetch(`https://social.test/social/leaderboard?scope=${scope}&metric=biggest_hit&view=global`)
    ).json()) as LeaderboardResponse;
    expect(gHit.entries.map(e => e.displayName)).toEqual(['Bob', 'Charlie', 'Alice']);

    // Fetch full replay bundle
    const replayRes = await SELF.fetch(`https://social.test/social/replay/${aliceSub.replayId}`);
    expect(replayRes.status).toBe(200);
    const replay = (await replayRes.json()) as SocialReplayResponse;
    expect(replay.displayName).toBe('Alice');
    expect(replay.replayBundle?.recordingJson).toBeTruthy();

    // Fetch OG SVG card & Share redirect HTML
    const ogRes = await SELF.fetch(`https://social.test/og/${aliceSub.replayId}`);
    expect(ogRes.status).toBe(200);
    expect(ogRes.headers.get('Content-Type')).toContain('image/svg+xml');
    const svg = await ogRes.text();
    expect(svg).toContain('Alice');
    expect(svg).toContain('840');

    const shareHtmlRes = await SELF.fetch(`https://social.test/r/${aliceSub.replayId}`);
    expect(shareHtmlRes.status).toBe(200);
    expect(shareHtmlRes.headers.get('Content-Type')).toContain('text/html');
    const html = await shareHtmlRes.text();
    expect(html).toContain(`?replay=${aliceSub.replayId}`);
    expect(html).toContain(`/og/${aliceSub.replayId}`);
  });
});
