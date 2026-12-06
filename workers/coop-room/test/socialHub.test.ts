import { env } from 'cloudflare:workers';
import { SELF, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import type {
  FrozenAppearanceSnapshot,
  LeaderboardResponse,
  PairFriendResponse,
  SocialFriendEntry,
  SocialProfile,
  SocialProfileWithToken,
  SocialReplayResponse,
  SubmitRunResponse,
} from '../../../src/social/protocol';
import type { SocialHub } from '../src/socialHub';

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
    const charlie = await createProfile('Charlie', 'Panda');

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
        build: { fighter: 'Panda', weapons: [], skillNodes: [], levelId: '1-4', stars: 0 },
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
    expect(shareHtmlRes.headers.get('Cache-Control')).toContain('max-age=60');
    const html = await shareHtmlRes.text();
    expect(html).toContain(`?replay=${aliceSub.replayId}`);
    expect(html).toContain(`/og/${aliceSub.replayId}`);
  });

  it('enforces GET/PATCH /social/profile auth, server username validation, global rename propagation, frozen appearance snapshots, and clientRunId idempotency', async () => {
    const scope = 'adventure:2-3';
    // 1. Auto-generated profile has hasCustomName=false
    const player = await createProfile('Swift Tabby', 'Orange Tabby');
    expect(player.hasCustomName).toBe(false);

    // 2. GET /social/profile requires valid Bearer token
    const unauthGet = await SELF.fetch('https://social.test/social/profile');
    expect(unauthGet.status).toBe(401);
    const badTokenGet = await SELF.fetch('https://social.test/social/profile', {
      headers: { Authorization: 'Bearer totally_invalid_token_12345' },
    });
    expect(badTokenGet.status).toBe(401);

    const okGet = await SELF.fetch('https://social.test/social/profile', {
      headers: { Authorization: `Bearer ${player.token}` },
    });
    expect(okGet.status).toBe(200);
    const getBody = (await okGet.json()) as { profile: SocialProfile };
    expect(getBody.profile.playerId).toBe(player.playerId);
    expect(getBody.profile.hasCustomName).toBe(false);

    // 3. POST /social/profile with INVALID Bearer token MUST return 401 (never silently mint a second account!)
    const badUpsert = await SELF.fetch('https://social.test/social/profile', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer bogus_token_never_mint',
      },
      body: JSON.stringify({ displayName: 'NewName', fighter: 'Orange Tabby' }),
    });
    expect(badUpsert.status).toBe(401);

    // 4. Submit a run with frozen appearance snapshot & clientRunId
    const frozenAppearance: FrozenAppearanceSnapshot = {
      v: 1,
      fighter: 'Orange Tabby',
      rigId: 'orange_tabby',
      wardrobe: {
        hat: 'wizard_hat',
        eyewear: 'round_glasses',
        neck: 'scarf_red',
        outfit: null,
        cape: 'star_cape',
        prop: null,
        eyeStyle: 'star_eyes',
        swatches: { hat: 'midnight' },
        favoriteEmoteId: 'cheer',
      },
      weaponSnapshots: [
        {
          id: 'blast-powder',
          name: 'Blast Powder',
          icon: 'lorc/powder',
          level: 3,
          evolutionId: 'blast-powder:cluster-charge',
          evolutionName: 'Cluster Charge',
        },
      ],
      foeName: 'Moss Golem',
      foeIcon: 'lorc/golem-head',
      appVersion: '0.1.294',
    };

    const runPayload = {
      scope,
      mode: 'adventure',
      seed: 424242,
      clientRunId: 'adv:2-3:424242:31000:900:10',
      appVersion: '0.1.294',
      balanceEra: 'era-2026-12',
      stats: {
        dpm: 1450,
        clearMs: 31000,
        biggestHit: 240,
        totalDamage: 900,
        matches: 10,
        mistakes: 0,
        stars: 3,
        victory: true,
      },
      build: {
        fighter: 'Orange Tabby',
        weapons: [{ id: 'blast-powder', level: 3, evolutionId: 'blast-powder:cluster-charge' }],
        skillNodes: ['tabby-1'],
        levelId: '2-3',
        levelName: 'Moss Bridge',
        foeName: 'Moss Golem',
        stars: 3,
      },
      appearance: frozenAppearance,
      paceTrace: [
        { tMs: 0, foeHpPct: 1, dmg: 0 },
        { tMs: 31000, foeHpPct: 0, dmg: 900 },
      ],
      replayBundle: {
        recordingJson: JSON.stringify({ format: 1, seed: 424242, actions: [] }),
        saveSnapshotJson: JSON.stringify({
          selectedFighter: 'Orange Tabby',
          frozenWardrobe: frozenAppearance.wardrobe,
        }),
      },
    };

    const sub1 = await SELF.fetch('https://social.test/social/runs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${player.token}`,
      },
      body: JSON.stringify(runPayload),
    });
    expect(sub1.status).toBe(201);
    const sub1Data = (await sub1.json()) as SubmitRunResponse;

    // Duplicate retry with identical clientRunId returns exact same replayId (idempotent!)
    const subDup = await SELF.fetch('https://social.test/social/runs', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${player.token}`,
      },
      body: JSON.stringify(runPayload),
    });
    expect(subDup.status).toBe(200);
    const subDupData = (await subDup.json()) as SubmitRunResponse;
    expect(subDupData.replayId).toBe(sub1Data.replayId);

    // 5. Server-side username validation on PATCH /social/profile
    for (const [badName, expectedReason] of [
      ['A', 'too_short'],
      ['ThisUsernameIsWayTooLongForMobile', 'too_long'],
      ['https://evil.com', 'url_or_email'],
      ['admin', 'reserved'],
      ['NShapes Official', 'reserved'],
      ['SuperFuck99', 'profanity'],
      ['Bad\u202EBiDi', 'invalid_chars'],
    ] as const) {
      const badPatch = await SELF.fetch('https://social.test/social/profile', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${player.token}`,
        },
        body: JSON.stringify({ displayName: badName }),
      });
      expect(badPatch.status).toBe(400);
      const errBody = (await badPatch.json()) as { error: string; reason?: string };
      expect(errBody.reason).toBe(expectedReason);
    }

    // 6. Valid PATCH /social/profile updates username AND profile wardrobe (while historical run appearance stays FROZEN!)
    const goodPatch = await SELF.fetch('https://social.test/social/profile', {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${player.token}`,
      },
      body: JSON.stringify({
        displayName: '  Nathan   W.  ',
        fighter: 'Sly Fox',
        wardrobe: {
          hat: 'pirate_hat',
          eyewear: null,
          neck: null,
          outfit: null,
          cape: null,
          prop: null,
          eyeStyle: 'chill_lines',
          swatches: {},
          favoriteEmoteId: null,
        },
      }),
    });
    expect(goodPatch.status).toBe(200);
    const patched = (await goodPatch.json()) as { profile: SocialProfile };
    expect(patched.profile.displayName).toBe('Nathan W.');
    expect(patched.profile.hasCustomName).toBe(true);
    expect(patched.profile.fighter).toBe('Sly Fox');
    expect(patched.profile.wardrobe?.hat).toBe('pirate_hat');

    // 7. Past leaderboard entry, replay, and OG card ALL reflect the new username globally,
    //    AND preserve the FROZEN Orange Tabby + wizard_hat appearance from submission time!
    const lbRes = await SELF.fetch(
      `https://social.test/social/leaderboard?scope=${scope}&metric=dpm&view=global`,
      { headers: { Authorization: `Bearer ${player.token}` } },
    );
    expect(lbRes.status).toBe(200);
    const lb = (await lbRes.json()) as LeaderboardResponse;
    expect(lb.entries).toHaveLength(1);
    expect(lb.entries[0].displayName).toBe('Nathan W.');
    expect(lb.entries[0].hasCustomName).toBe(true);
    expect(lb.entries[0].fighter).toBe('Orange Tabby');
    expect(lb.entries[0].appearance?.wardrobe.hat).toBe('wizard_hat');
    expect(lb.entries[0].appearance?.wardrobe.eyeStyle).toBe('star_eyes');
    expect(lb.entries[0].appearance?.weaponSnapshots?.[0]?.evolutionName).toBe('Cluster Charge');

    const repRes = await SELF.fetch(`https://social.test/social/replay/${sub1Data.replayId}`);
    expect(repRes.status).toBe(200);
    const rep = (await repRes.json()) as SocialReplayResponse;
    expect(rep.displayName).toBe('Nathan W.');
    expect(rep.hasCustomName).toBe(true);
    expect(rep.hasRecording).toBe(true);
    expect(rep.appearance?.wardrobe.hat).toBe('wizard_hat');

    const ogRes = await SELF.fetch(`https://social.test/og/${sub1Data.replayId}`);
    expect(ogRes.status).toBe(200);
    expect(ogRes.headers.get('Cache-Control')).toContain('max-age=60');
    const ogSvg = await ogRes.text();
    expect(ogSvg).toContain('Nathan W.');

    // 8. Legacy rows without appearance_json return appearance: null (never crash)
    const hubStub = env.SOCIAL_HUB.getByName('global-v1');
    await runInDurableObject(hubStub, async (_instance: SocialHub, state) => {
      state.storage.sql.exec(
        `INSERT INTO runs (
          replay_id, scope, mode, player_id, seed,
          dpm, clear_ms, biggest_hit, total_damage, matches, mistakes, stars, victory,
          build_json, pace_trace_json, has_recording, created_at
        ) VALUES ('LEG1234', 'adventure:3-1', 'adventure', ?, 1, 500, 40000, 50, 300, 5, 0, 2, 1, '{"fighter":"Panda","weapons":[],"skillNodes":[]}', '[]', 0, 1700000000000)`,
        player.playerId,
      );
    });
    const legRes = await SELF.fetch('https://social.test/social/replay/LEG1234');
    expect(legRes.status).toBe(200);
    const leg = (await legRes.json()) as SocialReplayResponse;
    expect(leg.displayName).toBe('Nathan W.');
    expect(leg.appearance).toBeNull();
  });
});
