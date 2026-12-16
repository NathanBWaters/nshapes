import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { CURRENT_BALANCE_ERA_ID } from '../../../src/analytics/currentBalanceEra';
import type {
  FrozenAppearanceSnapshot, LeaderboardResponse, PairFriendResponse, SocialFriendEntry,
  SocialFriendRequestEntry, SocialProfile, SocialProfileWithToken, SocialReplayResponse,
  SubmitModerationReportResponse, SubmitRunResponse,
} from '../../../src/social/protocol';
import { TEST_ADMIN_KEY, createProfile, execSocialSql, makeSocialRun, socialFetch, socialJson } from './testHarness';

function assertValidPng1200x630(bytes: Uint8Array): void {
  // PNG magic signature: 89 50 4E 47 0D 0A 1A 0A
  expect(Array.from(bytes.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // IHDR chunk width @ offset 16, height @ offset 20
  expect(String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15])).toBe('IHDR');
  expect(view.getUint32(16, false)).toBe(1200);
  expect(view.getUint32(20, false)).toBe(630);
}

describe('SocialHub Worker — Profiles, Consent Friends, 3-Metric Leaderboards, Replays, PNG OG Cards & Security', () => {
  it('creates zero-login profiles, requires mutual consent for friends, and enforces server-side blocks', async () => {
    const alice = await createProfile('Alice', 'Sly Fox');
    const bob = await createProfile('Bob', 'Corgi');

    const updData = await socialJson<{ profile: SocialProfileWithToken; created: boolean }>('/social/profile', {
      token: alice.token, body: { displayName: 'Alice Prime', fighter: 'Emperor Penguin' }, status: 200,
    });
    expect(updData.created).toBe(false);
    expect(updData.profile.friendCode).toBe(alice.friendCode);
    expect(updData.profile.displayName).toBe('Alice Prime');

    // Cannot pair with self
    expect((await socialFetch('/social/friends/pair', { token: alice.token, body: { friendCode: alice.friendCode } })).status).toBe(400);

    // Unilateral pair creates a PENDING request (202), NOT an instant mutual friendship (#81)
    const dashedCode = `${alice.friendCode.slice(0, 3)}-${alice.friendCode.slice(3)}`;
    const reqRes = await socialJson<PairFriendResponse>('/social/friends/pair', { token: bob.token, body: { friendCode: dashedCode }, status: 202 });
    expect(reqRes.pending).toBe(true);
    expect(reqRes.alreadyFriends).toBe(false);
    expect(reqRes.friend.playerId).toBe(alice.playerId);

    // Before Alice consents, neither player sees the other as a confirmed friend
    expect((await socialJson<{ friends: SocialFriendEntry[] }>('/social/friends', { token: alice.token, status: 200 })).friends).toHaveLength(0);
    expect((await socialJson<{ friends: SocialFriendEntry[] }>('/social/friends', { token: bob.token, status: 200 })).friends).toHaveLength(0);

    // Alice sees Bob in incoming requests and accepts
    const pendingReqs = await socialJson<{ incoming: SocialFriendRequestEntry[]; outgoing: SocialFriendRequestEntry[] }>(
      '/social/friends/requests',
      { token: alice.token, status: 200 },
    );
    expect(pendingReqs.incoming).toHaveLength(1);
    expect(pendingReqs.incoming[0].playerId).toBe(bob.playerId);

    const accepted = await socialJson<{ accepted: boolean; friend?: SocialFriendEntry }>('/social/friends/requests/respond', {
      token: alice.token, body: { playerId: bob.playerId, accept: true }, status: 200,
    });
    expect(accepted.accepted).toBe(true);
    expect(accepted.friend?.playerId).toBe(bob.playerId);

    const aliceFriends = await socialJson<{ friends: SocialFriendEntry[] }>('/social/friends', { token: alice.token, status: 200 });
    expect(aliceFriends.friends).toHaveLength(1);
    expect(aliceFriends.friends[0].playerId).toBe(bob.playerId);

    const pairAgain = await socialJson<PairFriendResponse>('/social/friends/pair', { token: alice.token, body: { friendCode: bob.friendCode }, status: 200 });
    expect(pairAgain.alreadyFriends).toBe(true);

    // Server-side block removes friendship and blocks future friend requests (#81)
    await socialJson<{ blocked: boolean }>('/social/blocks', { token: alice.token, body: { playerId: bob.playerId }, status: 200 });
    expect((await socialJson<{ friends: SocialFriendEntry[] }>('/social/friends', { token: bob.token })).friends).toHaveLength(0);
    expect((await socialFetch('/social/friends/pair', { token: bob.token, body: { friendCode: alice.friendCode } })).status).toBe(403);

    // Unblock allows pairing again via mutual friend-code exchange
    await socialJson<{ unblocked: boolean }>(`/social/blocks/${bob.playerId}`, { method: 'DELETE', token: alice.token, status: 200 });
    await socialJson<PairFriendResponse>('/social/friends/pair', { token: bob.token, body: { friendCode: alice.friendCode }, status: 202 });
    const mutual = await socialJson<PairFriendResponse>('/social/friends/pair', { token: alice.token, body: { friendCode: bob.friendCode }, status: 201 });
    expect(Boolean(mutual.pending)).toBe(false);
    expect(mutual.status).toBe('friends');
    expect(mutual.alreadyFriends).toBe(false);
    expect((await socialFetch(`/social/friends/${bob.playerId}`, { method: 'DELETE', token: alice.token })).status).toBe(200);
    expect((await socialJson<{ friends: SocialFriendEntry[] }>('/social/friends', { token: bob.token })).friends).toHaveLength(0);
  });

  it('ranks Global vs Friends across DPM, Fastest Win, and Biggest Hit, redacts stranger friend codes, and serves PNG OG cards', async () => {
    const scope = 'adventure:1-4';
    const [alice, bob, charlie] = await Promise.all([
      createProfile('Alice', 'Sly Fox'), createProfile('Bob', 'Corgi'), createProfile('Charlie', 'Panda'),
    ]);
    // Mutual consent pairing between Bob and Alice
    await socialJson<PairFriendResponse>('/social/friends/pair', { token: bob.token, body: { friendCode: alice.friendCode }, status: 202 });
    await socialJson<PairFriendResponse>('/social/friends/pair', { token: alice.token, body: { friendCode: bob.friendCode }, status: 201 });

    const aliceSub = await socialJson<SubmitRunResponse>('/social/runs', {
      token: alice.token, status: 201,
      body: makeSocialRun(scope, 'Sly Fox', { dpm: 840, clearMs: 42000, biggestHit: 95, totalDamage: 588, matches: 9 }, {
        build: { fighter: 'Sly Fox', weapons: [{ id: 'blast-powder', level: 2, evolutionId: 'blast-powder:cluster-charge' }], levelId: '1-4', levelName: 'Boom Practice', foeName: 'Sunny Gecko', stars: 3 },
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
        build: { fighter: 'Corgi', weapons: [{ id: 'rainbow-charm', level: 3 }], levelId: '1-4', levelName: 'Boom Practice', foeName: 'Sunny Gecko', stars: 3 },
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
    expect(gDpm.balanceEra).toBe(CURRENT_BALANCE_ERA_ID);
    expect(gDpm.entries.map(e => e.displayName)).toEqual(['Charlie', 'Alice', 'Bob']);
    expect(gDpm.selfEntry?.rank).toBe(3);

    // Public friendCode redaction (#81): stranger Charlie's code is NOT broadcast; friend Alice and self Bob keep theirs
    const charlieRow = gDpm.entries.find(e => e.displayName === 'Charlie')!;
    const aliceRow = gDpm.entries.find(e => e.displayName === 'Alice')!;
    const bobRow = gDpm.entries.find(e => e.displayName === 'Bob')!;
    expect(charlieRow.friendCode).toBe('');
    expect(aliceRow.friendCode).toBe(alice.friendCode);
    expect(bobRow.friendCode).toBe(bob.friendCode);

    const fDpm = await lb('dpm', 'friends', bob.token);
    expect(fDpm.entries.map(e => e.displayName)).toEqual(['Alice', 'Bob']);
    expect(fDpm.friendCount).toBe(1);
    expect((await lb('fastest', 'global')).entries.map(e => e.displayName)).toEqual(['Bob', 'Alice']);
    expect((await lb('biggest_hit', 'global')).entries.map(e => e.displayName)).toEqual(['Bob', 'Charlie', 'Alice']);

    const replay = await socialJson<SocialReplayResponse>(`/social/replay/${aliceSub.replayId}`, { status: 200 });
    expect(replay.displayName).toBe('Alice');
    expect(replay.friendCode).toBe('');
    expect(replay.replayBundle?.recordingJson).toBeTruthy();

    // #82: /og/:replayId and /og/:replayId.png serve raster 1200x630 PNG (not raw SVG)
    const ogPngRes = await socialFetch(`/og/${aliceSub.replayId}`);
    expect(ogPngRes.status).toBe(200);
    expect(ogPngRes.headers.get('Content-Type')).toBe('image/png');
    assertValidPng1200x630(new Uint8Array(await ogPngRes.arrayBuffer()));

    const ogPngExtRes = await socialFetch(`/og/${aliceSub.replayId}.png`);
    expect(ogPngExtRes.status).toBe(200);
    expect(ogPngExtRes.headers.get('Content-Type')).toBe('image/png');

    // Explicit SVG endpoint still works cleanly
    const ogSvgRes = await socialFetch(`/og/${aliceSub.replayId}.svg`);
    expect(ogSvgRes.status).toBe(200);
    expect(ogSvgRes.headers.get('Content-Type')).toContain('image/svg+xml');
    const svg = await ogSvgRes.text();
    expect(svg).toContain('Alice');
    expect(svg).toContain('840');

    const shareRes = await socialFetch(`/r/${aliceSub.replayId}`);
    expect(shareRes.status).toBe(200);
    expect(shareRes.headers.get('Content-Type')).toContain('text/html');
    expect(shareRes.headers.get('Cache-Control')).toContain('max-age=60');
    const html = await shareRes.text();
    expect(html).toContain(`?replay=${aliceSub.replayId}`);
    expect(html).toContain(`/og/${aliceSub.replayId}.png`);
    expect(html).toContain('image/png');
  });

  it('enforces profile auth, homoglyph username checks, balance_era filtering, run sanity checks, frozen appearance, and idempotency', async () => {
    const scope = 'adventure:2-3';
    const player = await createProfile('Swift Tabby', 'Orange Tabby');
    expect(player.hasCustomName).toBe(false);

    expect((await socialFetch('/social/profile')).status).toBe(401);
    expect((await socialFetch('/social/profile', { token: 'totally_invalid_token_12345' })).status).toBe(401);
    const getBody = await socialJson<{ profile: SocialProfile }>('/social/profile', { token: player.token, status: 200 });
    expect(getBody.profile.playerId).toBe(player.playerId);
    expect(getBody.profile.hasCustomName).toBe(false);
    expect((await socialFetch('/social/profile', { token: 'bogus_token_never_mint', body: { displayName: 'NewName', fighter: 'Orange Tabby' } })).status).toBe(401);

    // Run sanity checks (#13): reject implausible clearMs, 0-match damage, biggestHit > totalDamage, invalid recording JSON
    expect((await socialFetch('/social/runs', {
      token: player.token,
      body: makeSocialRun(scope, 'Orange Tabby', { clearMs: 100, victory: true, totalDamage: 500, matches: 5 }),
    })).status).toBe(400);
    expect((await socialFetch('/social/runs', {
      token: player.token,
      body: makeSocialRun(scope, 'Orange Tabby', { clearMs: 30_000, victory: true, totalDamage: 500, matches: 0 }),
    })).status).toBe(400);
    expect((await socialFetch('/social/runs', {
      token: player.token,
      body: makeSocialRun(scope, 'Orange Tabby', { clearMs: 30_000, victory: true, totalDamage: 100, biggestHit: 500, matches: 5 }),
    })).status).toBe(400);
    expect((await socialFetch('/social/runs', {
      token: player.token,
      body: makeSocialRun(scope, 'Orange Tabby', { clearMs: 30_000, victory: true, totalDamage: 500, matches: 5 }, {
        replayBundle: { recordingJson: '{not-valid-json' },
      }),
    })).status).toBe(400);

    const frozenAppearance: FrozenAppearanceSnapshot = {
      v: 1, fighter: 'Orange Tabby', rigId: 'orange_tabby',
      wardrobe: { hat: 'wizard_hat', eyewear: 'round_glasses', neck: 'scarf_red', outfit: null, cape: 'star_cape', prop: null, eyeStyle: 'star_eyes', swatches: { hat: 'midnight' }, favoriteEmoteId: 'cheer' },
      weaponSnapshots: [{ id: 'blast-powder', name: 'Blast Powder', icon: 'lorc/powder', level: 3, evolutionId: 'blast-powder:cluster-charge', evolutionName: 'Cluster Charge' }],
      foeName: 'Moss Golem', foeIcon: 'lorc/golem-head', appVersion: '0.1.294',
    };
    const oldEraPayload = makeSocialRun(scope, 'Orange Tabby', { dpm: 1450, clearMs: 31000, biggestHit: 240, totalDamage: 900, matches: 10 }, {
      seed: 424242, clientRunId: 'adv:2-3:424242:31000:900:10', appVersion: '0.1.294', balanceEra: 'era-2026-12',
      build: { fighter: 'Orange Tabby', weapons: [{ id: 'blast-powder', level: 3, evolutionId: 'blast-powder:cluster-charge' }], levelId: '2-3', levelName: 'Moss Bridge', foeName: 'Moss Golem', stars: 3 },
      appearance: frozenAppearance,
      replayBundle: { recordingJson: JSON.stringify({ format: 1, seed: 424242, actions: [] }), saveSnapshotJson: JSON.stringify({ selectedFighter: 'Orange Tabby', frozenWardrobe: frozenAppearance.wardrobe }) },
    });
    const sub1Data = await socialJson<SubmitRunResponse>('/social/runs', { token: player.token, body: oldEraPayload, status: 201 });
    expect((await socialJson<SubmitRunResponse>('/social/runs', { token: player.token, body: oldEraPayload, status: 200 })).replayId).toBe(sub1Data.replayId);

    // Username validation incl. Cyrillic/Greek homoglyphs (#81)
    for (const [badName, expectedReason] of [
      ['A', 'too_short'], ['ThisUsernameIsWayTooLongForMobile', 'too_long'], ['https://evil.com', 'url_or_email'],
      ['admin', 'reserved'], ['\u0430dmin', 'reserved'], ['\u03b1dmin', 'reserved'], ['TrioEvo Official', 'reserved'],
      ['NShapes Official', 'reserved'], ['SuperFuck99', 'profanity'], ['fu\u0441k', 'profanity'], ['Bad\u202EBiDi', 'invalid_chars'],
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

    // #13: Obsolete balance_era run is filtered out of default current-era leaderboard, but visible via ?era=era-2026-12 or ?era=all
    const defaultLb = await socialJson<LeaderboardResponse>(`/social/leaderboard?scope=${scope}&metric=dpm&view=global`, { token: player.token, status: 200 });
    expect(defaultLb.balanceEra).toBe(CURRENT_BALANCE_ERA_ID);
    expect(defaultLb.entries).toHaveLength(0);

    const legacyLb = await socialJson<LeaderboardResponse>(`/social/leaderboard?scope=${scope}&metric=dpm&view=global&era=era-2026-12`, { token: player.token, status: 200 });
    expect(legacyLb.entries).toHaveLength(1);
    expect(legacyLb.entries[0].displayName).toBe('Nathan W.');
    expect(legacyLb.entries[0].hasCustomName).toBe(true);
    expect(legacyLb.entries[0].fighter).toBe('Orange Tabby');
    expect(legacyLb.entries[0].appearance?.wardrobe.hat).toBe('wizard_hat');
    expect(legacyLb.entries[0].appearance?.wardrobe.eyeStyle).toBe('star_eyes');
    expect(legacyLb.entries[0].appearance?.weaponSnapshots?.[0]?.evolutionName).toBe('Cluster Charge');

    const rep = await socialJson<SocialReplayResponse>(`/social/replay/${sub1Data.replayId}`, { status: 200 });
    expect(rep.displayName).toBe('Nathan W.');
    expect(rep.hasCustomName).toBe(true);
    expect(rep.hasRecording).toBe(true);
    expect(rep.appearance?.wardrobe.hat).toBe('wizard_hat');

    const ogPng = await socialFetch(`/og/${sub1Data.replayId}`);
    expect(ogPng.status).toBe(200);
    expect(ogPng.headers.get('Content-Type')).toBe('image/png');
    expect(ogPng.headers.get('Cache-Control')).toContain('max-age=60');
    const ogSvg = await socialFetch(`/og/${sub1Data.replayId}?format=svg`);
    expect(await ogSvg.text()).toContain('Nathan W.');

    await execSocialSql(
      'global-v1',
      `INSERT INTO runs (replay_id, scope, mode, player_id, seed, dpm, clear_ms, biggest_hit, total_damage, matches, mistakes, stars, victory, build_json, pace_trace_json, has_recording, created_at) VALUES ('LEG1234', 'adventure:3-1', 'adventure', ?, 1, 500, 40000, 50, 300, 5, 0, 2, 1, '{"fighter":"Panda","weapons":[],"skillNodes":[]}', '[]', 0, 1700000000000)`,
      player.playerId,
    );
    const leg = await socialJson<SocialReplayResponse>('/social/replay/LEG1234', { status: 200 });
    expect(leg.displayName).toBe('Nathan W.');
    expect(leg.appearance).toBeNull();

    // High-damage Endgame/Endless Summit runs with Ascension/Endless scopes (#80)
    const highDmg = await socialJson<SubmitRunResponse>('/social/runs', {
      token: player.token,
      status: 201,
      body: makeSocialRun('summit:endless:a5', 'Monkey', { dpm: 12_500_000, clearMs: 95_000, biggestHit: 8_400_000, totalDamage: 320_000_000, matches: 22, ascension: 5 }, {
        mode: 'summit',
        clientRunId: 'sum:summit:endless:a5:hi-dmg',
      }),
    });
    const hiReplay = await socialJson<SocialReplayResponse>(`/social/replay/${highDmg.replayId}`, { status: 200 });
    expect(hiReplay.stats).toMatchObject({ dpm: 12_500_000, biggestHit: 8_400_000, totalDamage: 320_000_000 });
  });

  it('handles UGC moderation reports, strict CORS allowlists, and render proxy auth/validation (#7, #8, #26, #81, #85)', async () => {
    const reporter = await createProfile('GoodPlayer', 'Corgi');
    const troll = await createProfile('TrollName', 'Sly Fox');

    // UGC moderation report endpoint (#81)
    const rep = await socialJson<SubmitModerationReportResponse>('/social/report', {
      token: reporter.token,
      status: 201,
      body: { targetPlayerId: troll.playerId, targetDisplayName: 'TrollName', scope: 'adventure:1-1', reason: 'leaderboard_name', details: 'Spam name' },
    });
    expect(rep.received).toBe(true);
    expect(rep.reportId.length).toBeGreaterThan(8);
    expect((await socialFetch('/social/reports')).status).toBe(401);
    const adminReports = await socialJson<{ reports: { id: string; targetPlayerId: string }[] }>('/social/reports', {
      adminKey: TEST_ADMIN_KEY, status: 200,
    });
    expect(adminReports.reports.some(r => r.id === rep.reportId && r.targetPlayerId === troll.playerId)).toBe(true);

    // Strict CORS allowlist & never exposing X-Admin-Key (#85)
    const allowedCors = await SELF.fetch('https://social.test/social/leaderboard?scope=adventure:1-1', {
      headers: { Origin: 'https://trioevo.com' },
    });
    expect(allowedCors.headers.get('Access-Control-Allow-Origin')).toBe('https://trioevo.com');
    expect(allowedCors.headers.get('Access-Control-Allow-Headers') ?? '').not.toContain('X-Admin-Key');

    const evilCors = await SELF.fetch('https://social.test/social/leaderboard?scope=adventure:1-1', {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    expect(evilCors.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const originlessSocial = await SELF.fetch('https://social.test/social/leaderboard?scope=adventure:1-1');
    expect(originlessSocial.headers.get('Access-Control-Allow-Origin')).toBeNull();

    // Render proxy requires valid Bearer auth (#7, #26)
    expect((await socialFetch('/social/clips/render', {
      method: 'POST',
      body: { replayBundle: { recordingJson: '{}' } },
    })).status).toBe(401);
    expect((await socialFetch('/social/director/jobs', {
      method: 'POST',
      body: { replayBundle: { recordingJson: '{}' } },
    })).status).toBe(401);

    // Render proxy rejects forged replayBundle for an existing replayId (#8)
    const realRun = await socialJson<SubmitRunResponse>('/social/runs', {
      token: reporter.token,
      status: 201,
      body: makeSocialRun('adventure:1-2', 'Corgi', { dpm: 600, clearMs: 25_000, biggestHit: 90, totalDamage: 300, matches: 6 }, {
        replayBundle: {
          recordingJson: JSON.stringify({ format: 1, seed: 12345, actions: [{ at: 1000, a: { type: 'USE_HINT' } }] }),
          saveSnapshotJson: JSON.stringify({ selectedFighter: 'Corgi' }),
        },
      }),
    });
    const forgedRender = await socialFetch('/social/director/jobs', {
      method: 'POST',
      token: troll.token,
      body: {
        replayId: realRun.replayId,
        replayBundle: {
          recordingJson: JSON.stringify({ format: 1, seed: 99999, actions: [] }),
          saveSnapshotJson: JSON.stringify({ selectedFighter: 'Corgi' }),
        },
      },
    });
    expect(forgedRender.status).toBe(403);

    // Oversized (>2 MB) render payload returns HTTP 413 (#26)
    const hugeBody = JSON.stringify({
      replayBundle: { recordingJson: 'x'.repeat(2 * 1024 * 1024 + 512), saveSnapshotJson: '{}' },
    });
    const oversizedRes = await SELF.fetch('https://social.test/social/clips/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${reporter.token}` },
      body: hugeBody,
    });
    expect(oversizedRes.status).toBe(413);
  });
});
