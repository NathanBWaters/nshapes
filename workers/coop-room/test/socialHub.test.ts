import { describe, expect, it } from 'vitest';
import type {
  FrozenAppearanceSnapshot, LeaderboardResponse, PairFriendResponse, SocialFriendEntry,
  SocialProfile, SocialProfileWithToken, SocialReplayResponse, SubmitRunResponse,
} from '../../../src/social/protocol';
import { createProfile, execSocialSql, makeSocialRun, socialFetch, socialJson } from './testHarness';

describe('SocialHub Worker — Profiles, Mutual Friends, 3-Metric Leaderboards, Replays & OG Cards', () => {
  it('creates zero-login profiles, updates display names with bearer token, and pairs mutual friends', async () => {
    const alice = await createProfile('Alice', 'Sly Fox');
    const bob = await createProfile('Bob', 'Corgi');

    const updData = await socialJson<{ profile: SocialProfileWithToken; created: boolean }>('/social/profile', {
      token: alice.token, body: { displayName: 'Alice Prime', fighter: 'Emperor Penguin' }, status: 200,
    });
    expect(updData.created).toBe(false);
    expect(updData.profile.friendCode).toBe(alice.friendCode);
    expect(updData.profile.displayName).toBe('Alice Prime');

    expect((await socialFetch('/social/friends/pair', { token: alice.token, body: { friendCode: alice.friendCode } })).status).toBe(400);
    const dashedCode = `${alice.friendCode.slice(0, 3)}-${alice.friendCode.slice(3)}`;
    const pairData = await socialJson<PairFriendResponse>('/social/friends/pair', { token: bob.token, body: { friendCode: dashedCode }, status: 201 });
    expect(pairData.alreadyFriends).toBe(false);
    expect(pairData.friend.playerId).toBe(alice.playerId);

    const aliceFriends = await socialJson<{ friends: SocialFriendEntry[] }>('/social/friends', { token: alice.token, status: 200 });
    expect(aliceFriends.friends).toHaveLength(1);
    expect(aliceFriends.friends[0].playerId).toBe(bob.playerId);
    const pairAgain = await socialJson<PairFriendResponse>('/social/friends/pair', { token: alice.token, body: { friendCode: bob.friendCode }, status: 200 });
    expect(pairAgain.alreadyFriends).toBe(true);
    expect((await socialFetch(`/social/friends/${bob.playerId}`, { method: 'DELETE', token: alice.token })).status).toBe(200);
    expect((await socialJson<{ friends: SocialFriendEntry[] }>('/social/friends', { token: bob.token })).friends).toHaveLength(0);
  });

  it('ranks Global vs Friends across DPM, Fastest Win, and Biggest Hit (1 best entry per player), serves replays & OG cards', async () => {
    const scope = 'adventure:1-4';
    const [alice, bob, charlie] = await Promise.all([
      createProfile('Alice', 'Sly Fox'), createProfile('Bob', 'Corgi'), createProfile('Charlie', 'Panda'),
    ]);
    await socialFetch('/social/friends/pair', { token: bob.token, body: { friendCode: alice.friendCode } });

    const aliceSub = await socialJson<SubmitRunResponse>('/social/runs', {
      token: alice.token, status: 201,
      body: makeSocialRun(scope, 'Sly Fox', { dpm: 840, clearMs: 42000, biggestHit: 95, totalDamage: 588, matches: 9 }, {
        build: { fighter: 'Sly Fox', weapons: [{ id: 'blast-powder', level: 2, evolutionId: 'blast-powder:cluster-charge' }], skillNodes: ['fox-1'], levelId: '1-4', levelName: 'Boom Practice', foeName: 'Sunny Gecko', stars: 3 },
        paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: 21000, foeHpPct: 0.45, dmg: 290 }, { tMs: 42000, foeHpPct: 0, dmg: 588 }],
        replayBundle: { recordingJson: JSON.stringify({ format: 1, seed: 12345, actions: [] }), saveSnapshotJson: JSON.stringify({ selectedFighter: 'Sly Fox', equipped: ['blast-powder'] }) },
      }),
    });
    expect(aliceSub.replayId).toMatch(/^[A-Z0-9]{7}$/);

    await socialFetch('/social/runs', {
      token: alice.token,
      body: makeSocialRun(scope, 'Sly Fox', { dpm: 500, clearMs: 55000, biggestHit: 60, totalDamage: 450, mistakes: 1, stars: 2 }, { seed: 12346 }),
    });

    const bobSub = await socialJson<SubmitRunResponse>('/social/runs', {
      token: bob.token, status: 201,
      body: makeSocialRun(scope, 'Corgi', { dpm: 720, clearMs: 28000, biggestHit: 180, totalDamage: 336, matches: 6 }, {
        build: { fighter: 'Corgi', weapons: [{ id: 'rainbow-charm', level: 3 }], skillNodes: ['corgi-1'], levelId: '1-4', levelName: 'Boom Practice', foeName: 'Sunny Gecko', stars: 3 },
        challengedReplayId: aliceSub.replayId,
      }),
    });
    expect(bobSub.rival).not.toBeNull();
    expect(bobSub.rival?.relation).toBe('challenged');
    expect(bobSub.rival?.entry.replayId).toBe(aliceSub.replayId);
    expect(bobSub.rival?.clearMsDelta).toBe(-14000);

    await socialFetch('/social/runs', {
      token: charlie.token,
      body: makeSocialRun(scope, 'Panda', { dpm: 1100, clearMs: 12000, biggestHit: 140, totalDamage: 220, matches: 4, mistakes: 3, stars: 0, victory: false }, {
        seed: 999, paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: 12000, foeHpPct: 0.3, dmg: 220 }],
      }),
    });

    const lb = (metric: string, view: string, token?: string) =>
      socialJson<LeaderboardResponse>(`/social/leaderboard?scope=${scope}&metric=${metric}&view=${view}`, { token });
    const gDpm = await lb('dpm', 'global', bob.token);
    expect(gDpm.entries.map(e => e.displayName)).toEqual(['Charlie', 'Alice', 'Bob']);
    expect(gDpm.selfEntry?.rank).toBe(3);

    const fDpm = await lb('dpm', 'friends', bob.token);
    expect(fDpm.entries.map(e => e.displayName)).toEqual(['Alice', 'Bob']);
    expect(fDpm.friendCount).toBe(1);
    expect((await lb('fastest', 'global')).entries.map(e => e.displayName)).toEqual(['Bob', 'Alice']);
    expect((await lb('biggest_hit', 'global')).entries.map(e => e.displayName)).toEqual(['Bob', 'Charlie', 'Alice']);

    const replay = await socialJson<SocialReplayResponse>(`/social/replay/${aliceSub.replayId}`, { status: 200 });
    expect(replay.displayName).toBe('Alice');
    expect(replay.replayBundle?.recordingJson).toBeTruthy();
    const ogRes = await socialFetch(`/og/${aliceSub.replayId}`);
    expect(ogRes.status).toBe(200);
    expect(ogRes.headers.get('Content-Type')).toContain('image/svg+xml');
    const svg = await ogRes.text();
    expect(svg).toContain('Alice');
    expect(svg).toContain('840');
    const shareRes = await socialFetch(`/r/${aliceSub.replayId}`);
    expect(shareRes.status).toBe(200);
    expect(shareRes.headers.get('Content-Type')).toContain('text/html');
    expect(shareRes.headers.get('Cache-Control')).toContain('max-age=60');
    const html = await shareRes.text();
    expect(html).toContain(`?replay=${aliceSub.replayId}`);
    expect(html).toContain(`/og/${aliceSub.replayId}`);
  });

  it('enforces GET/PATCH /social/profile auth, server username validation, global rename propagation, frozen appearance snapshots, and clientRunId idempotency', async () => {
    const scope = 'adventure:2-3';
    const player = await createProfile('Swift Tabby', 'Orange Tabby');
    expect(player.hasCustomName).toBe(false);

    expect((await socialFetch('/social/profile')).status).toBe(401);
    expect((await socialFetch('/social/profile', { token: 'totally_invalid_token_12345' })).status).toBe(401);
    const getBody = await socialJson<{ profile: SocialProfile }>('/social/profile', { token: player.token, status: 200 });
    expect(getBody.profile.playerId).toBe(player.playerId);
    expect(getBody.profile.hasCustomName).toBe(false);
    expect((await socialFetch('/social/profile', { token: 'bogus_token_never_mint', body: { displayName: 'NewName', fighter: 'Orange Tabby' } })).status).toBe(401);

    const frozenAppearance: FrozenAppearanceSnapshot = {
      v: 1, fighter: 'Orange Tabby', rigId: 'orange_tabby',
      wardrobe: { hat: 'wizard_hat', eyewear: 'round_glasses', neck: 'scarf_red', outfit: null, cape: 'star_cape', prop: null, eyeStyle: 'star_eyes', swatches: { hat: 'midnight' }, favoriteEmoteId: 'cheer' },
      weaponSnapshots: [{ id: 'blast-powder', name: 'Blast Powder', icon: 'lorc/powder', level: 3, evolutionId: 'blast-powder:cluster-charge', evolutionName: 'Cluster Charge' }],
      foeName: 'Moss Golem', foeIcon: 'lorc/golem-head', appVersion: '0.1.294',
    };
    const runPayload = makeSocialRun(scope, 'Orange Tabby', { dpm: 1450, clearMs: 31000, biggestHit: 240, totalDamage: 900, matches: 10 }, {
      seed: 424242, clientRunId: 'adv:2-3:424242:31000:900:10', appVersion: '0.1.294', balanceEra: 'era-2026-12',
      build: { fighter: 'Orange Tabby', weapons: [{ id: 'blast-powder', level: 3, evolutionId: 'blast-powder:cluster-charge' }], skillNodes: ['tabby-1'], levelId: '2-3', levelName: 'Moss Bridge', foeName: 'Moss Golem', stars: 3 },
      appearance: frozenAppearance,
      replayBundle: { recordingJson: JSON.stringify({ format: 1, seed: 424242, actions: [] }), saveSnapshotJson: JSON.stringify({ selectedFighter: 'Orange Tabby', frozenWardrobe: frozenAppearance.wardrobe }) },
    });
    const sub1Data = await socialJson<SubmitRunResponse>('/social/runs', { token: player.token, body: runPayload, status: 201 });
    expect((await socialJson<SubmitRunResponse>('/social/runs', { token: player.token, body: runPayload, status: 200 })).replayId).toBe(sub1Data.replayId);

    for (const [badName, expectedReason] of [
      ['A', 'too_short'], ['ThisUsernameIsWayTooLongForMobile', 'too_long'], ['https://evil.com', 'url_or_email'],
      ['admin', 'reserved'], ['TrioEvo Official', 'reserved'],
      ['TrioEvo Official', 'reserved'], ['NShapes Official', 'reserved'], ['SuperFuck99', 'profanity'], ['Bad\u202EBiDi', 'invalid_chars'],
    ] as const) {
      const errBody = await socialJson<{ error: string; reason?: string }>('/social/profile', { method: 'PATCH', token: player.token, body: { displayName: badName }, status: 400 });
      expect(errBody.reason).toBe(expectedReason);
    }

    const patched = await socialJson<{ profile: SocialProfile }>('/social/profile', {
      method: 'PATCH', token: player.token, status: 200,
      body: {
        displayName: '  Nathan   W.  ', fighter: 'Sly Fox',
        wardrobe: { hat: 'pirate_hat', eyewear: null, neck: null, outfit: null, cape: null, prop: null, eyeStyle: 'chill_lines', swatches: {}, favoriteEmoteId: null },
      },
    });
    expect(patched.profile.displayName).toBe('Nathan W.');
    expect(patched.profile.hasCustomName).toBe(true);
    expect(patched.profile.fighter).toBe('Sly Fox');
    expect(patched.profile.wardrobe?.hat).toBe('pirate_hat');

    const lb = await socialJson<LeaderboardResponse>(`/social/leaderboard?scope=${scope}&metric=dpm&view=global`, { token: player.token, status: 200 });
    expect(lb.entries).toHaveLength(1);
    expect(lb.entries[0].displayName).toBe('Nathan W.');
    expect(lb.entries[0].hasCustomName).toBe(true);
    expect(lb.entries[0].fighter).toBe('Orange Tabby');
    expect(lb.entries[0].appearance?.wardrobe.hat).toBe('wizard_hat');
    expect(lb.entries[0].appearance?.wardrobe.eyeStyle).toBe('star_eyes');
    expect(lb.entries[0].appearance?.weaponSnapshots?.[0]?.evolutionName).toBe('Cluster Charge');
    const rep = await socialJson<SocialReplayResponse>(`/social/replay/${sub1Data.replayId}`, { status: 200 });
    expect(rep.displayName).toBe('Nathan W.');
    expect(rep.hasCustomName).toBe(true);
    expect(rep.hasRecording).toBe(true);
    expect(rep.appearance?.wardrobe.hat).toBe('wizard_hat');
    const ogRes = await socialFetch(`/og/${sub1Data.replayId}`);
    expect(ogRes.status).toBe(200);
    expect(ogRes.headers.get('Cache-Control')).toContain('max-age=60');
    expect(await ogRes.text()).toContain('Nathan W.');
    await execSocialSql(
      'global-v1',
      `INSERT INTO runs (replay_id, scope, mode, player_id, seed, dpm, clear_ms, biggest_hit, total_damage, matches, mistakes, stars, victory, build_json, pace_trace_json, has_recording, created_at) VALUES ('LEG1234', 'adventure:3-1', 'adventure', ?, 1, 500, 40000, 50, 300, 5, 0, 2, 1, '{"fighter":"Panda","weapons":[],"skillNodes":[]}', '[]', 0, 1700000000000)`,
      player.playerId,
    );
    const leg = await socialJson<SocialReplayResponse>('/social/replay/LEG1234', { status: 200 });
    expect(leg.displayName).toBe('Nathan W.');
    expect(leg.appearance).toBeNull();

    // High-damage v0.1.407 Endgame/Endless Summit runs (>5M DPM / >50M totalDamage) must not be truncated
    const highDmg = await socialJson<SubmitRunResponse>('/social/runs', {
      token: player.token,
      status: 201,
      body: makeSocialRun('summit:standard', 'Monkey', { dpm: 12_500_000, clearMs: 95_000, biggestHit: 8_400_000, totalDamage: 320_000_000, matches: 22 }, {
        mode: 'summit',
        clientRunId: 'sum:summit:standard:endless-hi-dmg',
      }),
    });
    const hiReplay = await socialJson<SocialReplayResponse>(`/social/replay/${highDmg.replayId}`, { status: 200 });
    expect(hiReplay.stats).toMatchObject({ dpm: 12_500_000, biggestHit: 8_400_000, totalDamage: 320_000_000 });
  });
});
