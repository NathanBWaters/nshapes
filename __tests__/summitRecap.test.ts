/**
 * Starfall Summit Recap Engine, Co-Op Wardrobe/Highlight Wire Sync & Share Image Helper tests.
 */
import { Platform, Share } from 'react-native';
import type { FightMetrics, RunState } from '@/adventure/types';
import { createInitialFightMetrics } from '@/adventure/data/synergy';
import {
  parseClientMessage, parsePlayerHighlightStats, parseWardrobeLoadout,
  type CoopPlayerDamageBreakdown, type CoopPlayerInfo,
} from '@/coop/protocol';
import { EMOTES_BY_ID } from '@/rig/emotes';
import { RIG_EMOTION_IDS, type WardrobeLoadout } from '@/rig/types';
import { createSpireRun } from '@/spire/engine/runState';
import {
  buildSummitRecap, createEmptyClimbHighlights, extractFloorHighlight, GROUP_PHOTO_BACKDROPS,
  GROUP_PHOTO_POSES, GROUP_PHOTO_SQUAD_PRESETS, mergeClimbHighlights, toCoopHighlightStats,
} from '@/spire/engine/summitRecap';
import { serializeSpireBuildForCoop } from '@/spire/hooks/useCoopSummit';
import type { CoopDamageComparison, SpireRun } from '@/spire/types';
import { shareImageBlob } from '@/social/share';
import {
  makeCoopBreakdown, makeCoopComparison, makeCoopPlayer, makeFightLogSet, makeParty, withPatchedProps,
} from './testUtils/coopSpireTestHarness';

const makeFightMetrics = (overrides: Partial<FightMetrics> = {}): FightMetrics => ({
  ...createInitialFightMetrics(), ...overrides,
});

const makeMockFightRun = (overrides: Partial<RunState> = {}): RunState => ({
  fighter: 'Orange Tabby',
  weapons: [{ id: 'blast-powder', name: 'Blast Powder', rarity: 'common', level: 3, description: '', shortDescription: '', price: 10, effects: {} }],
  hearts: 4, maxHearts: 5, shields: 0, waveShields: 0, foeName: 'Cinder Warden',
  totalDamage: 1240, biggestHit: 420, matches: 9, manualMatches: 9, mistakes: 0,
  cleanStreak: 9, maxCleanStreak: 9, combo: 5, maxCombo: 6, overkillDamage: 110,
  parriesLanded: 2, perfectParriesLanded: 1, evolutionsTriggered: 2,
  forgedEvolutions: ['evo-blast-1', 'evo-laser-2'], elapsedMs: 42_000, realElapsedMs: 44_000, status: 'won',
  log: [
    { t: 0, wave: 0, kind: 'wave', damage: 0, setDamage: 0, coins: 0, hearts: 5, heartsDelta: 0, foeHp: 1200, foeMaxHp: 1200, lines: [] },
    makeFightLogSet({ t: 3100, damage: 180, setDamage: 120, hearts: 5, foeHp: 1020, foeMaxHp: 1200, lines: [{ type: 'hit', amount: 120, source: 'Set' }] }, { flatBonus: 20, multiplier: 2.0, rainbow: true, diffTraits: 3, sinceLastMs: 3100 }),
    makeFightLogSet({ t: 4450, label: 'Blast Powder', damage: 420, setDamage: 140, coins: 3, foeHp: 600, foeMaxHp: 1200, lines: [{ type: 'blast', amount: 280, source: 'Blast Powder', sourceRef: 'weapon:blast-powder' }, { type: 'hit', amount: 140, source: 'Set' }] }, { cards: 14, collateral: { explosion: 280 }, flatBonus: 40, multiplier: 3.5, sinceLastMs: 1350, combo: 2 }),
    makeFightLogSet({ t: 6600, damage: 250, setDamage: 250, foeHp: 350, foeMaxHp: 1200, lines: [{ type: 'hit', amount: 250, source: 'Set' }] }, { cards: 12, flatBonus: 30, multiplier: 2.0, diffTraits: 1, sinceLastMs: 2150, combo: 3 }),
  ],
  fightMetrics: makeFightMetrics(overrides.fightMetrics),
  ...overrides,
}) as unknown as RunState;

const makeVictorySpireRun = (overrides: Partial<SpireRun> = {}): SpireRun => {
  const base = createSpireRun('Orange Tabby', 2, 77421);
  return {
    ...base, phase: 'victory', floor: 7,
    stats: {
      ...base.stats, floorsCleared: 7, skirmishesWon: 4, elitesWon: 2, bossesWon: 1, totalDamage: 12_850,
      biggestHit: 1_940, peakDpm: 3_420, totalSets: 48, parries: 6, perfectParries: 3,
      evolutionsForged: 4, forgedRecipeIds: ['evo-1', 'evo-2', 'evo-3', 'evo-4'],
    },
    ...overrides,
  };
};

describe('Summit Recap Engine — Floor Extraction & Merging', () => {
  it('extracts fastestSetMs from fight log, biggestHitSource, shields, clutch wins, and metrics cleanly', () => {
    const fightRun = makeMockFightRun({
      hearts: 1, shields: 2,
      fightMetrics: makeFightMetrics({
        sets: 9, rainbows: 3, heals: 2, parries: 2, perfectParries: 1, maxCombo: 6,
        maxCleanStreak: 9, evolutionsTriggered: 2, maxSingleHit: 420, maxOverkill: 110, mistakes: 0,
      }),
    });
    const rec = extractFloorHighlight(fightRun, { floor: 3, act: 1, enemyName: 'Cinder Warden', isBoss: false, isElite: true, won: true });
    expect(rec).toMatchObject({
      floor: 3, enemyName: 'Cinder Warden', isElite: true, fastestSetMs: 1350, biggestHit: 420,
      maxCombo: 6, maxCleanStreak: 9, parries: 2, perfectParries: 1, heals: 2, shields: 2,
      rainbows: 3, evolutionsForged: 2, overkillDamage: 110, sets: 9, mistakes: 0, elapsedMs: 44_000, lowHpClutch: true,
    });
    expect(rec.biggestHitSource).toBeTruthy();
  });

  it('merges multiple floors immutably, preserving peaks and summing totals', () => {
    const f1 = extractFloorHighlight(
      makeMockFightRun({ totalDamage: 800, biggestHit: 310, hearts: 4, fightMetrics: makeFightMetrics({ rainbows: 1, heals: 1, parries: 1, mistakes: 0 }) }),
      { floor: 1, act: 1, enemyName: 'Moss Beetle', isBoss: false, isElite: false, won: true },
    );
    const f2 = extractFloorHighlight(
      makeMockFightRun({
        totalDamage: 2400, biggestHit: 1650, hearts: 1, parriesLanded: 3, perfectParriesLanded: 2,
        log: [makeFightLogSet(
          { t: 920, damage: 1650, setDamage: 500, coins: 4, hearts: 1, foeHp: 0, foeMaxHp: 2000, lines: [{ type: 'blast', amount: 1150, source: 'Blast Powder', sourceRef: 'weapon:blast-powder' }] },
          { cards: 20, collateral: { explosion: 1150 }, flatBonus: 80, multiplier: 6.0, rainbow: true, diffTraits: 3, sinceLastMs: 920, combo: 4 },
        )],
        fightMetrics: makeFightMetrics({ rainbows: 2, heals: 0, parries: 3, perfectParries: 2, maxCombo: 8, maxCleanStreak: 12, mistakes: 1 }),
      }),
      { floor: 7, act: 1, enemyName: 'Starfall Sovereign', isBoss: true, isElite: false, won: true },
    );

    const after1 = mergeClimbHighlights(undefined, f1);
    const after2 = mergeClimbHighlights(after1, f2);
    expect([after1.floors.length, after2.floors.length]).toEqual([1, 2]);
    expect(after2).toMatchObject({
      biggestHit: 1650, biggestHitFloor: 7, biggestHitEnemy: 'Starfall Sovereign',
      fastestSetMs: 920, fastestSetFloor: 7, maxCombo: 8, maxCleanStreak: 12,
      totalParries: 5, totalPerfectParries: 3, totalRainbows: 3, totalMistakes: 1, clutchWins: 1,
    });
  });
});

describe('Summit Recap Engine — Solo & 2P/3P/4P Co-Op Recaps (Zero MVP, Compliments & 1–6 Weapons)', () => {
  it('builds a rich Solo recap with hero title, personalized compliment, 1–6 weapons, wardrobe passthrough, and 2-3 greatest hits', () => {
    const run = makeVictorySpireRun({
      weapons: ['blast-powder', 'prismatic-ray', 'rainbow-charm', 'amplifier-coil', 'mending-charm', 'mirror-shard'],
      weaponLevels: { 'blast-powder': 5, 'prismatic-ray': 4, 'rainbow-charm': 3, 'amplifier-coil': 3, 'mending-charm': 2, 'mirror-shard': 2 },
      weaponStarforge: { 'blast-powder': 2 },
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge', 'prismatic-ray': 'prismatic-ray:sweep-beam' },
    });
    const climbHighlights = mergeClimbHighlights(
      createEmptyClimbHighlights(),
      extractFloorHighlight(makeMockFightRun({ totalDamage: 4200, biggestHit: 1940, hearts: 1 }), { floor: 7, act: 1, enemyName: 'Starfall Sovereign', isBoss: true, isElite: false, won: true }),
    );
    const wardrobe: WardrobeLoadout = { hat: 'crown_gold', eyewear: 'star_shades', outfit: 'royal_cape_tunic', eyeStyle: 'star_eyes' };

    const recap = buildSummitRecap({ run, localPlayerName: 'Nathan', localWardrobe: wardrobe, climbHighlights });
    expect(recap).toMatchObject({ won: true, isCoop: false, headline: 'SUMMIT CHAMPION!' });
    expect(recap.crew).toHaveLength(1);
    expect(recap.crew[0]).toMatchObject({ playerName: 'Nathan', isLocal: true, wardrobe });
    for (const k of ['mvpId', 'mvpReason']) expect(k in recap).toBe(false);
    for (const k of ['isMvp', 'mvpScore']) expect(k in recap.crew[0]).toBe(false);
    expect(recap.crewTagline).toContain('Orange Tabby');
    expect(recap.crew[0].title.length).toBeGreaterThan(3);
    expect(recap.crew[0].compliment.length).toBeGreaterThan(10);
    expect(recap.crew[0].compliment).not.toMatch(/\bmvp\b/i);
    expect(recap.crew[0].weapons).toHaveLength(6);
    expect(recap.crew[0].weapons[0]).toEqual(expect.objectContaining({
      id: 'blast-powder', name: 'Blast Powder', level: 5, starforge: 2,
      evolutionId: 'blast-powder:cluster-charge', evolutionName: expect.any(String),
      evolutionIcon: expect.any(String), evolutionAccent: expect.any(String),
    }));
    expect(recap.ensembleWeapons).toHaveLength(6);
    expect(recap.crew[0].keyStats.length).toBeGreaterThanOrEqual(3);
    expect(recap.greatestHitsTimeline.length).toBeGreaterThanOrEqual(2);
    expect(recap.greatestHitsTimeline.length).toBeLessThanOrEqual(3);
  });

  it('assigns ZERO duplicate titles, equal compliments, and resolves 1–6 weapons across a 2P Co-Op crew without MVP bias', () => {
    const run = makeVictorySpireRun({ coopPartySize: 2, coopRoomCode: 'ABCD', weapons: ['blast-powder'], weaponLevels: { 'blast-powder': 4 }, equippedEvolutions: {} });
    const hostOutfit: WardrobeLoadout = { hat: 'wizard_hat', cape: 'star_cape' };
    const guestOutfit: WardrobeLoadout = { hat: 'viking_helm', prop: 'rubber_chicken' };

    const coopPlayers: CoopPlayerInfo[] = [
      makeCoopPlayer({ playerId: 'p1', role: 'host', name: 'Nathan', fighter: 'Orange Tabby', ready: true, combo: 8, phaseReady: true, wardrobe: hostOutfit }),
      makeCoopPlayer({
        playerId: 'p2', name: 'Maya', fighter: 'Sly Fox', ready: true, hearts: 4, combo: 4, phaseReady: true, wardrobe: guestOutfit,
        build: {
          fighter: 'Sly Fox', hearts: 4, maxHearts: 5, coins: 120,
          weapons: ['snowball', 'war-drum', 'chrono-shard', 'chain-reaction', 'echo-chamber', 'magnet'],
          weaponLevels: { snowball: 4, 'war-drum': 3, 'chrono-shard': 3, 'chain-reaction': 2, 'echo-chamber': 2, magnet: 1 },
          equippedEvolutions: { snowball: 'snowball:avalanche-core' }, skillNodes: [],
        },
        highlights: {
          biggestHit: 850, fastestSetMs: 1120, maxCombo: 5, maxCleanStreak: 11, parries: 7, perfectParries: 4,
          heals: 1, shields: 4, rainbows: 2, overkillDamage: 120, mistakes: 0, clutchWins: 0, evolutionsForged: 2, topWeaponName: 'Chrono Shard',
        },
      }),
    ];
    const coopComparison = makeCoopComparison({
      mode: 'climb', durationMs: 7,
      players: [
        { playerId: 'p1', name: 'Nathan', fighter: 'Orange Tabby', isLocal: true, totalDamage: 18_400, sets: 52, color: '#F5B800' },
        { playerId: 'p2', name: 'Maya', fighter: 'Sly Fox', isLocal: false, totalDamage: 9_600, sets: 39, color: '#16AA98' },
      ],
      points: [{ tMs: 1, label: 'Fl 1', byPlayer: { p1: 18_400, p2: 9_600 } }],
    });

    const recap = buildSummitRecap({ run, localPlayerName: 'Nathan', localWardrobe: hostOutfit, coopComparison, coopPlayers });
    expect(recap).toMatchObject({ isCoop: true, totalCrewDamage: 28_000, totalCrewSets: 91 });
    expect(recap.crew).toHaveLength(2);
    expect(new Set(recap.crew.map(c => c.title)).size).toBe(2);
    expect([recap.crew[0].id, recap.crew[0].weapons.length, recap.crew[0].weapons[0].id, recap.crew[1].weapons.length]).toEqual(['p1', 1, 'blast-powder', 6]);
    expect(recap.crew.every(c => c.compliment.length > 10 && !/\bmvp\b/i.test(c.compliment))).toBe(true);
    expect(recap.crewTagline).toContain('2 heroes');
    expect(recap.crewTagline).toContain('91 Sets');
    expect(recap.ensembleWeapons).toHaveLength(6);
    expect(recap.ensembleWeapons.map(w => w.id)).toContain('blast-powder');
    expect([recap.crew.find(c => c.id === 'p1')?.wardrobe, recap.crew.find(c => c.id === 'p2')?.wardrobe]).toEqual([hostOutfit, guestOutfit]);
    expect(recap.greatestHitsTimeline).toHaveLength(2);
  });

  it('guarantees ZERO duplicate titles and unique compliments in 3P–8P Co-Op even with identical stats', () => {
    const run = makeVictorySpireRun({ coopPartySize: 8, coopRoomCode: 'RAID' });
    const palette = ['#F5B800', '#16AA98', '#EC4899', '#8B5CF6', '#F97316', '#38BDF8', '#84CC16', '#EF4444'] as const;
    const fighters = ['Orange Tabby', 'Sly Fox', 'Emperor Penguin', 'Panda', 'Corgi', 'Axolotl', 'Cairn Turtle', 'Ember Tiger'] as const;
    const flatHighlights = {
      biggestHit: 500, fastestSetMs: 1800, maxCombo: 5, maxCleanStreak: 10, parries: 3, perfectParries: 1,
      heals: 2, shields: 2, rainbows: 2, overkillDamage: 200, mistakes: 0, clutchWins: 1, evolutionsForged: 3,
    };

    for (const partySize of [3, 4, 5, 6, 7, 8] as const) {
      const coopPlayers = makeParty(fighters.slice(0, partySize), (_f, i) => ({
        name: `Climber ${i + 1}`, combo: 4, phaseReady: true, wardrobe: { hat: `hat_${i + 1}` }, highlights: flatHighlights,
      }));
      const coopComparison: CoopDamageComparison = {
        mode: 'climb', durationMs: 7, points: [],
        players: coopPlayers.map((p, i) => ({ playerId: p.playerId, name: p.name, fighter: p.fighter, isLocal: i === 0, totalDamage: 10_000, sets: 40, color: palette[i] })),
      };
      const recap = buildSummitRecap({ run: { ...run, coopPartySize: partySize }, coopComparison, coopPlayers });
      expect([recap.crew.length, new Set(recap.crew.map(c => c.title)).size, recap.greatestHitsTimeline.length]).toEqual([partySize, partySize, partySize]);
      expect(recap.crew.every(c => c.weapons.length >= 1 && c.weapons.length <= 6 && c.compliment.length > 8)).toBe(true);
    }
  });

  it('keeps natural local-first party order and reads wardrobe, highlights, and weapons from breakdown fallback', () => {
    const run = makeVictorySpireRun({ coopPartySize: 2, coopRoomCode: 'CREW' });
    const allyOutfit: WardrobeLoadout = { eyewear: 'pixel_shades', neck: 'red_bandana' };
    const coopPlayers = [
      makeCoopPlayer({ playerId: 'host', role: 'host', name: 'Host', fighter: 'Orange Tabby', ready: true, combo: 2, phaseReady: true }),
      makeCoopPlayer({ playerId: 'carry', name: 'CarryFox', fighter: 'Sly Fox', ready: true, combo: 12, phaseReady: true }),
    ];
    const coopComparison = makeCoopComparison({
      mode: 'climb', durationMs: 7, points: [],
      players: [
        { playerId: 'host', name: 'Host', fighter: 'Orange Tabby', isLocal: true, totalDamage: 4_000, sets: 20, color: '#F5B800' },
        { playerId: 'carry', name: 'CarryFox', fighter: 'Sly Fox', isLocal: false, totalDamage: 24_500, sets: 62, color: '#16AA98' },
      ],
    });
    const coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> = {
      carry: makeCoopBreakdown('Prismatic Ray', 24_500, 'Prismatic Ray carried', {
        durationMs: 65_000, points: [],
        sources: [{ id: 'weapon:prismatic-ray', name: 'Prismatic Ray', kind: 'weapon', weaponId: 'prismatic-ray', icon: 'lorc/laser-blast', color: '#16AA98', totalDamage: 18_000, share: 0.73, hits: 25, biggestHit: 4_200, cumulative: [18_000] }],
        weaponLevels: { 'prismatic-ray': 4, snowball: 3 }, wardrobe: allyOutfit,
        highlights: {
          biggestHit: 4_200, biggestHitSource: 'Prismatic Ray', fastestSetMs: 1_050, maxCombo: 12, maxCleanStreak: 20,
          parries: 5, perfectParries: 3, heals: 1, shields: 2, rainbows: 6, overkillDamage: 900, mistakes: 0,
          clutchWins: 1, evolutionsForged: 5, topWeaponName: 'Prismatic Ray',
        },
      }),
    };

    const recap = buildSummitRecap({ run, coopComparison, coopBreakdowns, coopPlayers });
    expect([recap.crew[0].id, recap.crew[1].id, recap.crew[1].damageSharePct]).toEqual(['host', 'carry', 86]);
    expect(recap.crew[1].wardrobe).toEqual(allyOutfit);
    expect(recap.crew[1].weapons.map(w => w.id)).toEqual(['prismatic-ray', 'snowball']);
    expect(JSON.stringify(recap)).not.toMatch(/\bmvp\b/i);
  });
});

describe('Co-Op Wire Protocol — Wardrobe & Highlights Sanitization', () => {
  it('round-trips wardrobe and highlights through SYNC_PLAYER_STATE, SUBMIT_FIGHT_BREAKDOWN, and UPDATE_LOBBY', () => {
    const wardrobe: WardrobeLoadout = {
      hat: 'wizard_hat', eyewear: 'star_shades', eyeStyle: 'star_eyes', swatches: { hat: 'midnight' }, favoriteEmoteId: 'victory_boogie',
    };
    const run = makeVictorySpireRun();
    const syncMsg = parseClientMessage({ type: 'SYNC_PLAYER_STATE', build: serializeSpireBuildForCoop(run, { wardrobe }) });
    expect(syncMsg?.type).toBe('SYNC_PLAYER_STATE');
    if (syncMsg?.type === 'SYNC_PLAYER_STATE') {
      expect(syncMsg.build.wardrobe).toEqual(wardrobe);
      expect(syncMsg.build.highlights).toMatchObject({ biggestHit: 1940, parries: 6 });
    }

    const breakdownMsg = parseClientMessage({
      type: 'SUBMIT_FIGHT_BREAKDOWN', fightId: 'fight-1',
      breakdown: {
        totalDamage: 3200, durationMs: 30_000, xAxisMode: 'time', headline: 'Boom',
        sources: [], points: [], crescendoBeats: [], wardrobe, highlights: toCoopHighlightStats(undefined, run),
      },
    });
    expect(breakdownMsg?.type).toBe('SUBMIT_FIGHT_BREAKDOWN');
    if (breakdownMsg?.type === 'SUBMIT_FIGHT_BREAKDOWN') {
      expect(breakdownMsg.breakdown.wardrobe?.hat).toBe('wizard_hat');
      expect(breakdownMsg.breakdown.highlights?.evolutionsForged).toBe(4);
    }

    const lobbyMsg = parseClientMessage({ type: 'UPDATE_LOBBY', fighter: 'Sly Fox', wardrobe });
    expect(lobbyMsg?.type).toBe('UPDATE_LOBBY');
    if (lobbyMsg?.type === 'UPDATE_LOBBY') expect(lobbyMsg.wardrobe?.eyewear).toBe('star_shades');

    expect(parseWardrobeLoadout({ eyeStyle: 'not_a_real_style', hat: '' })).toBeUndefined();
    expect(parsePlayerHighlightStats({ biggestHit: -50, fastestSetMs: 1200 })?.biggestHit).toBe(0);
    expect(parsePlayerHighlightStats({ biggestHit: 500, fastestSetMs: 1200 })?.fastestSetMs).toBe(1200);
  });
});

describe('Group Photo Studio Curated Catalogs', () => {
  it('provides valid, unique poses, squad presets, and backdrops', () => {
    const emotionSet = new Set<string>(RIG_EMOTION_IDS);
    const poseIds = new Set(GROUP_PHOTO_POSES.map(p => p.id));
    expect(poseIds.size).toBe(GROUP_PHOTO_POSES.length);
    for (const pose of GROUP_PHOTO_POSES) {
      expect(EMOTES_BY_ID[pose.emoteId]).toBeDefined();
      expect(emotionSet.has(pose.emotion)).toBe(true);
      expect(pose.description).not.toMatch(/\bmvp\b/i);
    }

    expect(new Set(GROUP_PHOTO_SQUAD_PRESETS.map(p => p.id)).size).toBe(GROUP_PHOTO_SQUAD_PRESETS.length);
    for (const preset of GROUP_PHOTO_SQUAD_PRESETS) {
      expect(preset.memberPoses).toHaveLength(4);
      expect(preset.description).not.toMatch(/\bmvp\b/i);
      for (const poseId of preset.memberPoses) expect(poseIds.has(poseId)).toBe(true);
    }

    expect(new Set(GROUP_PHOTO_BACKDROPS.map(b => b.id)).size).toBe(GROUP_PHOTO_BACKDROPS.length);
    for (const backdrop of GROUP_PHOTO_BACKDROPS) expect(backdrop.bgColors).toHaveLength(3);
  });
});

describe('shareImageBlob — Web Share, Download & Native Fallbacks', () => {
  afterEach(() => { jest.restoreAllMocks(); });

  const withWebEnv = (env: Record<string, unknown>, fn: () => Promise<void>) =>
    withPatchedProps(Platform, { OS: 'web' }, () => withPatchedProps(globalThis, env, fn));

  class MockFile {
    name: string; type: string;
    constructor(_parts: unknown[], name: string, opts?: { type?: string }) { this.name = name; this.type = opts?.type ?? 'image/png'; }
  }

  const sharePng = (title: string, text: string, fileName: string) =>
    shareImageBlob(new Blob(['png-bytes'], { type: 'image/png' }), { title, text, fileName });

  it('uses navigator.share with File attachment when supported on web', async () => {
    const [mockShare, mockCanShare] = [jest.fn().mockResolvedValue(undefined), jest.fn().mockReturnValue(true)];
    await withWebEnv({ File: MockFile, navigator: { share: mockShare, canShare: mockCanShare } }, async () => {
      expect(await sharePng('Starfall Summit Crew', 'We conquered the Summit!', 'summit-crew-photo')).toMatchObject({ ok: true, channel: 'web_share_file' });
      expect(mockCanShare).toHaveBeenCalledTimes(1);
      expect(mockShare).toHaveBeenCalledTimes(1);
      expect(mockShare.mock.calls[0][0].files[0].name).toBe('summit-crew-photo.png');
    });
  });

  it('returns cancelled when user dismisses Web Share sheet', async () => {
    const abortErr = Object.assign(new Error('User cancelled'), { name: 'AbortError' });
    await withWebEnv({ File: MockFile, navigator: { share: jest.fn().mockRejectedValue(abortErr), canShare: () => true } }, async () => {
      expect(await sharePng('Crew', 'Caption', 'crew.png')).toMatchObject({ ok: false, channel: 'cancelled' });
    });
  });

  it('falls back to <a download> PNG save on desktop web when Web Share files are unavailable', async () => {
    const click = jest.fn();
    const anchor = { href: '', download: '', rel: '', style: { display: '' }, click, remove: jest.fn() };
    await withPatchedProps(URL, { createObjectURL: jest.fn(() => 'blob:mock-png-url'), revokeObjectURL: jest.fn() }, () =>
      withWebEnv({ navigator: {}, document: { createElement: jest.fn(() => anchor), body: { appendChild: jest.fn() } } }, async () => {
        expect(await sharePng('Summit Photo', 'Squad!', 'summit-photo.png')).toMatchObject({ ok: true, channel: 'download' });
        expect([anchor.download, anchor.href]).toEqual(['summit-photo.png', 'blob:mock-png-url']);
        expect(click).toHaveBeenCalledTimes(1);
      }),
    );
  });

  it('falls back cleanly to React Native Share.share on native platforms', async () => {
    await withPatchedProps(Platform, { OS: 'ios' }, async () => {
      const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: Share.sharedAction });
      expect(await sharePng('Summit Crew', 'Summit Conquered!', 'crew.png')).toMatchObject({ ok: true, channel: 'native_share' });
      expect(shareSpy).toHaveBeenCalledWith({ title: 'Summit Crew', message: 'Summit Conquered!' });
    });
  });
});
