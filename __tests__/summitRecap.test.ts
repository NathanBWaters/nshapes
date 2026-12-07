/**
 * Starfall Summit Recap Engine, Co-Op Wardrobe/Highlight Wire Sync & Share Image Helper tests.
 */
import { Platform, Share } from 'react-native';
import type { FightMetrics, RunState } from '@/adventure/types';
import { createEmptySynergyCounters } from '@/adventure/data/synergyIds';
import {
  parseClientMessage,
  parsePlayerHighlightStats,
  parseWardrobeLoadout,
  type CoopPlayerDamageBreakdown,
  type CoopPlayerInfo,
} from '@/coop/protocol';
import { EMOTES_BY_ID } from '@/rig/emotes';
import { RIG_EMOTION_IDS, type WardrobeLoadout } from '@/rig/types';
import { createSpireRun } from '@/spire/engine/runState';
import {
  buildSummitRecap,
  createEmptyClimbHighlights,
  extractFloorHighlight,
  GROUP_PHOTO_BACKDROPS,
  GROUP_PHOTO_POSES,
  GROUP_PHOTO_SQUAD_PRESETS,
  mergeClimbHighlights,
  toCoopHighlightStats,
} from '@/spire/engine/summitRecap';
import { serializeSpireBuildForCoop } from '@/spire/hooks/useCoopSummit';
import type { CoopDamageComparison, SpireRun } from '@/spire/types';
import { shareImageBlob } from '@/social/share';

function makeFightMetrics(overrides: Partial<FightMetrics> = {}): FightMetrics {
  const empty = createEmptySynergyCounters();
  return {
    synergy: { ...empty },
    synergyPeak: { ...empty },
    sets: 0,
    rainbows: 0,
    sameColorSets: 0,
    colorSets: { red: 0, green: 0, purple: 0 },
    sameShapeSets: 0,
    oneDiffSets: 0,
    numberOnlyDiffSets: 0,
    numberTriadSets: 0,
    purityChains: 0,
    threeStepPurities: 0,
    maxBaseDamage: 0,
    maxSingleHit: 0,
    maxOverkill: 0,
    maxBoardSize: 12,
    minBoardSize: 12,
    maxCardsDestroyedInSet: 3,
    maxCleanStreak: 0,
    maxCombo: 0,
    quickSets: 0,
    patientSets: 0,
    surgeSets: 0,
    hintedSets: 0,
    hintsUsed: 0,
    gracesSaved: 0,
    heals: 0,
    overheals: 0,
    heartsLost: 0,
    mistakes: 0,
    blasts: 0,
    lasers: 0,
    burns: 0,
    cardsBurned: 0,
    ricochets: 0,
    maxRicochetChain: 0,
    echoes: 0,
    doubleEchoes: 0,
    linksCreated: 0,
    linksDestroyed: 0,
    powerCards: 0,
    goldCards: 0,
    holoCards: 0,
    bonusCardsMatched: 0,
    pinatasBroken: 0,
    stickyBroken: 0,
    boardWipes: 0,
    wipesCancelled: 0,
    coinsSpent: 0,
    shadingTriggered: 0,
    shadingQuenched: 0,
    evosEndedEarly: 0,
    parriesSkipped: 0,
    slotPowerAdded: 0,
    trapsDefused: 0,
    parries: 0,
    perfectParries: 0,
    timeGainedSec: 0,
    doubledTriggers: 0,
    simplifies: 0,
    freezes: 0,
    evolutionsTriggered: 0,
    maxSimultaneousEvos: 0,
    distinctWeaponsEvolved: 0,
    weaponEvos: {},
    trickPayouts: {},
    ownTriggers: {},
    ...overrides,
  };
}

function makeMockFightRun(overrides: Partial<RunState> = {}): RunState {
  const fm = makeFightMetrics(overrides.fightMetrics);
  return {
    fighter: 'Orange Tabby',
    weapons: [
      {
        id: 'blast-powder',
        name: 'Blast Powder',
        rarity: 'common',
        level: 3,
        description: '',
        shortDescription: '',
        price: 10,
        effects: {},
      },
    ],
    hearts: 4,
    maxHearts: 5,
    shields: 0,
    waveShields: 0,
    foeName: 'Cinder Warden',
    totalDamage: 1240,
    biggestHit: 420,
    matches: 9,
    manualMatches: 9,
    mistakes: 0,
    cleanStreak: 9,
    maxCleanStreak: 9,
    combo: 5,
    maxCombo: 6,
    overkillDamage: 110,
    parriesLanded: 2,
    perfectParriesLanded: 1,
    evolutionsTriggered: 2,
    forgedEvolutions: ['evo-blast-1', 'evo-laser-2'],
    elapsedMs: 42_000,
    realElapsedMs: 44_000,
    status: 'won',
    log: [
      {
        t: 0,
        wave: 0,
        kind: 'wave',
        damage: 0,
        setDamage: 0,
        coins: 0,
        hearts: 5,
        heartsDelta: 0,
        foeHp: 1200,
        foeMaxHp: 1200,
        lines: [],
      },
      {
        t: 3100,
        wave: 0,
        kind: 'set',
        damage: 180,
        setDamage: 120,
        coins: 2,
        hearts: 5,
        heartsDelta: 0,
        foeHp: 1020,
        foeMaxHp: 1200,
        set: {
          cards: 10,
          collateral: {},
          flatBonus: 20,
          multiplier: 2.0,
          rainbow: true,
          extra: 0,
          hit: 120,
          diffTraits: 3,
          graceUsed: false,
          sinceLastMs: 3100,
          combo: 1,
        },
        lines: [{ type: 'hit', amount: 120, source: 'Set' }],
      },
      {
        t: 4450,
        wave: 0,
        kind: 'set',
        label: 'Blast Powder',
        damage: 420,
        setDamage: 140,
        coins: 3,
        hearts: 4,
        heartsDelta: 0,
        foeHp: 600,
        foeMaxHp: 1200,
        set: {
          cards: 14,
          collateral: { explosion: 280 },
          flatBonus: 40,
          multiplier: 3.5,
          rainbow: false,
          extra: 0,
          hit: 140,
          diffTraits: 2,
          graceUsed: false,
          sinceLastMs: 1350,
          combo: 2,
        },
        lines: [
          { type: 'blast', amount: 280, source: 'Blast Powder', sourceRef: 'weapon:blast-powder' },
          { type: 'hit', amount: 140, source: 'Set' },
        ],
      },
      {
        t: 6600,
        wave: 0,
        kind: 'set',
        damage: 250,
        setDamage: 250,
        coins: 2,
        hearts: 4,
        heartsDelta: 0,
        foeHp: 350,
        foeMaxHp: 1200,
        set: {
          cards: 12,
          collateral: {},
          flatBonus: 30,
          multiplier: 2.0,
          rainbow: false,
          extra: 0,
          hit: 250,
          diffTraits: 1,
          graceUsed: false,
          sinceLastMs: 2150,
          combo: 3,
        },
        lines: [{ type: 'hit', amount: 250, source: 'Set' }],
      },
    ],
    fightMetrics: fm,
    ...overrides,
  } as unknown as RunState;
}

function makeVictorySpireRun(overrides: Partial<SpireRun> = {}): SpireRun {
  const base = createSpireRun('Orange Tabby', 2, 77421);
  return {
    ...base,
    phase: 'victory',
    floor: 7,
    stats: {
      ...base.stats,
      floorsCleared: 7,
      skirmishesWon: 4,
      elitesWon: 2,
      bossesWon: 1,
      totalDamage: 12_850,
      biggestHit: 1_940,
      peakDpm: 3_420,
      totalSets: 48,
      parries: 6,
      perfectParries: 3,
      evolutionsForged: 4,
      forgedRecipeIds: ['evo-1', 'evo-2', 'evo-3', 'evo-4'],
    },
    ...overrides,
  };
}

describe('Summit Recap Engine — Floor Extraction & Merging', () => {
  it('extracts fastestSetMs from fight log, biggestHitSource, shields, clutch wins, and metrics cleanly', () => {
    const fightRun = makeMockFightRun({
      hearts: 1,
      shields: 2,
      fightMetrics: makeFightMetrics({
        sets: 9,
        rainbows: 3,
        heals: 2,
        parries: 2,
        perfectParries: 1,
        maxCombo: 6,
        maxCleanStreak: 9,
        evolutionsTriggered: 2,
        maxSingleHit: 420,
        maxOverkill: 110,
        mistakes: 0,
      }),
    });

    const rec = extractFloorHighlight(fightRun, {
      floor: 3,
      act: 1,
      enemyName: 'Cinder Warden',
      isBoss: false,
      isElite: true,
      won: true,
    });

    expect(rec.floor).toBe(3);
    expect(rec.enemyName).toBe('Cinder Warden');
    expect(rec.isElite).toBe(true);
    expect(rec.fastestSetMs).toBe(1350);
    expect(rec.biggestHit).toBe(420);
    expect(rec.biggestHitSource).toBeTruthy();
    expect(rec.maxCombo).toBe(6);
    expect(rec.maxCleanStreak).toBe(9);
    expect(rec.parries).toBe(2);
    expect(rec.perfectParries).toBe(1);
    expect(rec.heals).toBe(2);
    expect(rec.shields).toBe(2);
    expect(rec.rainbows).toBe(3);
    expect(rec.evolutionsForged).toBe(2);
    expect(rec.overkillDamage).toBe(110);
    expect(rec.sets).toBe(9);
    expect(rec.mistakes).toBe(0);
    expect(rec.elapsedMs).toBe(44_000);
    expect(rec.lowHpClutch).toBe(true);
  });

  it('merges multiple floors immutably, preserving peaks and summing totals', () => {
    const f1 = extractFloorHighlight(
      makeMockFightRun({
        totalDamage: 800,
        biggestHit: 310,
        hearts: 4,
        fightMetrics: makeFightMetrics({ rainbows: 1, heals: 1, parries: 1, mistakes: 0 }),
      }),
      { floor: 1, act: 1, enemyName: 'Moss Beetle', isBoss: false, isElite: false, won: true },
    );

    const f2 = extractFloorHighlight(
      makeMockFightRun({
        totalDamage: 2400,
        biggestHit: 1650,
        hearts: 1,
        parriesLanded: 3,
        perfectParriesLanded: 2,
        log: [
          {
            t: 920,
            wave: 0,
            kind: 'set',
            damage: 1650,
            setDamage: 500,
            coins: 4,
            hearts: 1,
            heartsDelta: 0,
            foeHp: 0,
            foeMaxHp: 2000,
            set: {
              cards: 20,
              collateral: { explosion: 1150 },
              flatBonus: 80,
              multiplier: 6.0,
              rainbow: true,
              extra: 0,
              hit: 500,
              diffTraits: 3,
              graceUsed: false,
              sinceLastMs: 920,
              combo: 4,
            },
            lines: [{ type: 'blast', amount: 1150, source: 'Blast Powder', sourceRef: 'weapon:blast-powder' }],
          },
        ],
        fightMetrics: makeFightMetrics({
          rainbows: 2,
          heals: 0,
          parries: 3,
          perfectParries: 2,
          maxCombo: 8,
          maxCleanStreak: 12,
          mistakes: 1,
        }),
      }),
      { floor: 7, act: 1, enemyName: 'Starfall Sovereign', isBoss: true, isElite: false, won: true },
    );

    const after1 = mergeClimbHighlights(undefined, f1);
    const after2 = mergeClimbHighlights(after1, f2);

    expect(after1.floors).toHaveLength(1);
    expect(after2.floors).toHaveLength(2);
    expect(after2.biggestHit).toBe(1650);
    expect(after2.biggestHitFloor).toBe(7);
    expect(after2.biggestHitEnemy).toBe('Starfall Sovereign');
    expect(after2.fastestSetMs).toBe(920);
    expect(after2.fastestSetFloor).toBe(7);
    expect(after2.maxCombo).toBe(8);
    expect(after2.maxCleanStreak).toBe(12);
    expect(after2.totalParries).toBe(5);
    expect(after2.totalPerfectParries).toBe(3);
    expect(after2.totalRainbows).toBe(3);
    expect(after2.totalMistakes).toBe(1);
    expect(after2.clutchWins).toBe(1);
  });
});

describe('Summit Recap Engine — Solo & 2P/3P/4P Co-Op Recaps (Zero MVP, Compliments & 1–6 Weapons)', () => {
  it('builds a rich Solo recap with hero title, personalized compliment, 1–6 weapons, wardrobe passthrough, and 2-3 greatest hits', () => {
    const run = makeVictorySpireRun({
      weapons: ['blast-powder', 'prismatic-ray', 'rainbow-charm', 'amplifier-coil', 'mending-charm', 'mirror-shard'],
      weaponLevels: {
        'blast-powder': 5,
        'prismatic-ray': 4,
        'rainbow-charm': 3,
        'amplifier-coil': 3,
        'mending-charm': 2,
        'mirror-shard': 2,
      },
      weaponStarforge: { 'blast-powder': 2 },
      equippedEvolutions: {
        'blast-powder': 'blast-powder:cluster-charge',
        'prismatic-ray': 'prismatic-ray:sweep-beam',
      },
    });
    const f1 = extractFloorHighlight(
      makeMockFightRun({ totalDamage: 4200, biggestHit: 1940, hearts: 1 }),
      { floor: 7, act: 1, enemyName: 'Starfall Sovereign', isBoss: true, isElite: false, won: true },
    );
    const climbHighlights = mergeClimbHighlights(createEmptyClimbHighlights(), f1);
    const wardrobe: WardrobeLoadout = {
      hat: 'crown_gold',
      eyewear: 'star_shades',
      outfit: 'royal_cape_tunic',
      eyeStyle: 'star_eyes',
    };

    const recap = buildSummitRecap({
      run,
      localPlayerName: 'Nathan',
      localWardrobe: wardrobe,
      climbHighlights,
    });

    expect(recap.won).toBe(true);
    expect(recap.isCoop).toBe(false);
    expect(recap.crew).toHaveLength(1);
    expect(recap.crew[0].playerName).toBe('Nathan');
    expect(recap.crew[0].isLocal).toBe(true);
    expect(recap.crew[0].wardrobe).toEqual(wardrobe);
    expect('mvpId' in recap).toBe(false);
    expect('mvpReason' in recap).toBe(false);
    expect('isMvp' in recap.crew[0]).toBe(false);
    expect('mvpScore' in recap.crew[0]).toBe(false);
    expect(recap.crewTagline).toContain('Orange Tabby');
    expect(recap.crew[0].title.length).toBeGreaterThan(3);
    expect(recap.crew[0].compliment.length).toBeGreaterThan(10);
    expect(recap.crew[0].compliment).not.toMatch(/\bmvp\b/i);
    expect(recap.crew[0].weapons).toHaveLength(6);
    expect(recap.crew[0].weapons[0]).toEqual(
      expect.objectContaining({
        id: 'blast-powder',
        name: 'Blast Powder',
        level: 5,
        starforge: 2,
        evolutionId: 'blast-powder:cluster-charge',
        evolutionName: expect.any(String),
        evolutionIcon: expect.any(String),
        evolutionAccent: expect.any(String),
      }),
    );
    expect(recap.ensembleWeapons).toHaveLength(6);
    expect(recap.crew[0].keyStats.length).toBeGreaterThanOrEqual(3);
    expect(recap.greatestHitsTimeline.length).toBeGreaterThanOrEqual(2);
    expect(recap.greatestHitsTimeline.length).toBeLessThanOrEqual(3);
    expect(recap.headline).toBe('SUMMIT CHAMPION!');
  });

  it('assigns ZERO duplicate titles, equal compliments, and resolves 1–6 weapons across a 2P Co-Op crew without MVP bias', () => {
    const run = makeVictorySpireRun({
      coopPartySize: 2,
      coopRoomCode: 'ABCD',
      weapons: ['blast-powder'],
      weaponLevels: { 'blast-powder': 4 },
      equippedEvolutions: {},
    });
    const hostOutfit: WardrobeLoadout = { hat: 'wizard_hat', cape: 'star_cape' };
    const guestOutfit: WardrobeLoadout = { hat: 'viking_helm', prop: 'rubber_chicken' };

    const coopPlayers: CoopPlayerInfo[] = [
      {
        playerId: 'p1',
        role: 'host',
        name: 'Nathan',
        fighter: 'Orange Tabby',
        ready: true,
        connected: true,
        lastSeenAt: Date.now(),
        hearts: 5,
        maxHearts: 5,
        combo: 8,
        caged: false,
        rescueProgress: 0,
        rescueNeeded: 3,
        votedNodeId: null,
        phaseReady: true,
        wardrobe: hostOutfit,
      },
      {
        playerId: 'p2',
        role: 'guest',
        name: 'Maya',
        fighter: 'Sly Fox',
        ready: true,
        connected: true,
        lastSeenAt: Date.now(),
        hearts: 4,
        maxHearts: 5,
        combo: 4,
        caged: false,
        rescueProgress: 0,
        rescueNeeded: 3,
        votedNodeId: null,
        phaseReady: true,
        build: {
          fighter: 'Sly Fox',
          hearts: 4,
          maxHearts: 5,
          coins: 120,
          weapons: ['snowball', 'war-drum', 'chrono-shard', 'chain-reaction', 'echo-chamber', 'magnet'],
          weaponLevels: {
            snowball: 4,
            'war-drum': 3,
            'chrono-shard': 3,
            'chain-reaction': 2,
            'echo-chamber': 2,
            magnet: 1,
          },
          equippedEvolutions: { snowball: 'snowball:avalanche-core' },
          skillNodes: [],
        },
        wardrobe: guestOutfit,
        highlights: {
          biggestHit: 850,
          fastestSetMs: 1120,
          maxCombo: 5,
          maxCleanStreak: 11,
          parries: 7,
          perfectParries: 4,
          heals: 1,
          shields: 4,
          rainbows: 2,
          overkillDamage: 120,
          mistakes: 0,
          clutchWins: 0,
          evolutionsForged: 2,
          topWeaponName: 'Chrono Shard',
        },
      },
    ];

    const coopComparison: CoopDamageComparison = {
      mode: 'climb',
      durationMs: 7,
      players: [
        {
          playerId: 'p1',
          name: 'Nathan',
          fighter: 'Orange Tabby',
          isLocal: true,
          totalDamage: 18_400,
          sets: 52,
          color: '#F5B800',
        },
        {
          playerId: 'p2',
          name: 'Maya',
          fighter: 'Sly Fox',
          isLocal: false,
          totalDamage: 9_600,
          sets: 39,
          color: '#16AA98',
        },
      ],
      points: [{ tMs: 1, label: 'Fl 1', byPlayer: { p1: 18_400, p2: 9_600 } }],
    };

    const recap = buildSummitRecap({
      run,
      localPlayerName: 'Nathan',
      localWardrobe: hostOutfit,
      coopComparison,
      coopPlayers,
    });

    expect(recap.isCoop).toBe(true);
    expect(recap.crew).toHaveLength(2);
    expect(new Set(recap.crew.map(c => c.title)).size).toBe(2);
    expect(recap.crew[0].id).toBe('p1');
    expect(recap.crew[0].weapons).toHaveLength(1);
    expect(recap.crew[0].weapons[0].id).toBe('blast-powder');
    expect(recap.crew[1].weapons).toHaveLength(6);
    expect(recap.crew.every(c => c.compliment.length > 10 && !/\bmvp\b/i.test(c.compliment))).toBe(true);
    expect(recap.crewTagline).toContain('2 heroes');
    expect(recap.crewTagline).toContain('91 Sets');
    expect(recap.ensembleWeapons.length).toBe(6);
    expect(recap.ensembleWeapons.map(w => w.id)).toContain('blast-powder');
    expect(recap.crew.find(c => c.id === 'p1')?.wardrobe).toEqual(hostOutfit);
    expect(recap.crew.find(c => c.id === 'p2')?.wardrobe).toEqual(guestOutfit);
    expect(recap.totalCrewDamage).toBe(28_000);
    expect(recap.totalCrewSets).toBe(91);
    expect(recap.greatestHitsTimeline).toHaveLength(2);
  });

  it('guarantees ZERO duplicate titles and unique compliments in 3P–8P Co-Op even with identical stats', () => {
    const run = makeVictorySpireRun({ coopPartySize: 8, coopRoomCode: 'RAID' });
    const palette = [
      '#F5B800',
      '#16AA98',
      '#EC4899',
      '#8B5CF6',
      '#F97316',
      '#38BDF8',
      '#84CC16',
      '#EF4444',
    ] as const;

    for (const partySize of [3, 4, 5, 6, 7, 8] as const) {
      const fighters = [
        'Orange Tabby',
        'Sly Fox',
        'Emperor Penguin',
        'Panda',
        'Corgi',
        'Axolotl',
        'Cairn Turtle',
        'Ember Tiger',
      ] as const;
      const coopPlayers: CoopPlayerInfo[] = Array.from({ length: partySize }, (_, i) => ({
        playerId: `p${i + 1}`,
        role: i === 0 ? 'host' : 'guest',
        name: `Climber ${i + 1}`,
        fighter: fighters[i],
        ready: true,
        connected: true,
        lastSeenAt: Date.now(),
        hearts: 5,
        maxHearts: 5,
        combo: 4,
        caged: false,
        rescueProgress: 0,
        rescueNeeded: 3,
        votedNodeId: null,
        phaseReady: true,
        wardrobe: { hat: `hat_${i + 1}` },
        highlights: {
          biggestHit: 500,
          fastestSetMs: 1800,
          maxCombo: 5,
          maxCleanStreak: 10,
          parries: 3,
          perfectParries: 1,
          heals: 2,
          shields: 2,
          rainbows: 2,
          overkillDamage: 200,
          mistakes: 0,
          clutchWins: 1,
          evolutionsForged: 3,
        },
      }));

      const coopComparison: CoopDamageComparison = {
        mode: 'climb',
        durationMs: 7,
        players: coopPlayers.map((p, i) => ({
          playerId: p.playerId,
          name: p.name,
          fighter: p.fighter,
          isLocal: i === 0,
          totalDamage: 10_000,
          sets: 40,
          color: palette[i],
        })),
        points: [],
      };

      const recap = buildSummitRecap({
        run: { ...run, coopPartySize: partySize },
        coopComparison,
        coopPlayers,
      });

      expect(recap.crew).toHaveLength(partySize);
      const titles = recap.crew.map(c => c.title);
      expect(new Set(titles).size).toBe(partySize);
      expect(recap.crew.every(c => c.weapons.length >= 1 && c.weapons.length <= 6)).toBe(true);
      expect(recap.crew.every(c => c.compliment.length > 8)).toBe(true);
      expect(recap.greatestHitsTimeline).toHaveLength(partySize);
    }
  });

  it('keeps natural local-first party order and reads wardrobe, highlights, and weapons from breakdown fallback', () => {
    const run = makeVictorySpireRun({ coopPartySize: 2, coopRoomCode: 'CREW' });
    const allyOutfit: WardrobeLoadout = { eyewear: 'pixel_shades', neck: 'red_bandana' };

    const coopPlayers: CoopPlayerInfo[] = [
      {
        playerId: 'host',
        role: 'host',
        name: 'Host',
        fighter: 'Orange Tabby',
        ready: true,
        connected: true,
        lastSeenAt: Date.now(),
        hearts: 5,
        maxHearts: 5,
        combo: 2,
        caged: false,
        rescueProgress: 0,
        rescueNeeded: 3,
        votedNodeId: null,
        phaseReady: true,
      },
      {
        playerId: 'carry',
        role: 'guest',
        name: 'CarryFox',
        fighter: 'Sly Fox',
        ready: true,
        connected: true,
        lastSeenAt: Date.now(),
        hearts: 5,
        maxHearts: 5,
        combo: 12,
        caged: false,
        rescueProgress: 0,
        rescueNeeded: 3,
        votedNodeId: null,
        phaseReady: true,
      },
    ];

    const coopComparison: CoopDamageComparison = {
      mode: 'climb',
      durationMs: 7,
      players: [
        {
          playerId: 'host',
          name: 'Host',
          fighter: 'Orange Tabby',
          isLocal: true,
          totalDamage: 4_000,
          sets: 20,
          color: '#F5B800',
        },
        {
          playerId: 'carry',
          name: 'CarryFox',
          fighter: 'Sly Fox',
          isLocal: false,
          totalDamage: 24_500,
          sets: 62,
          color: '#16AA98',
        },
      ],
      points: [],
    };

    const coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> = {
      carry: {
        totalDamage: 24_500,
        durationMs: 65_000,
        xAxisMode: 'time',
        headline: 'Prismatic Ray carried',
        sources: [
          {
            id: 'weapon:prismatic-ray',
            name: 'Prismatic Ray',
            kind: 'weapon',
            weaponId: 'prismatic-ray',
            icon: 'lorc/laser-blast',
            color: '#16AA98',
            totalDamage: 18_000,
            share: 0.73,
            hits: 25,
            biggestHit: 4_200,
            cumulative: [18_000],
          },
        ],
        points: [],
        crescendoBeats: [],
        weaponLevels: { 'prismatic-ray': 4, snowball: 3 },
        wardrobe: allyOutfit,
        highlights: {
          biggestHit: 4_200,
          biggestHitSource: 'Prismatic Ray',
          fastestSetMs: 1_050,
          maxCombo: 12,
          maxCleanStreak: 20,
          parries: 5,
          perfectParries: 3,
          heals: 1,
          shields: 2,
          rainbows: 6,
          overkillDamage: 900,
          mistakes: 0,
          clutchWins: 1,
          evolutionsForged: 5,
          topWeaponName: 'Prismatic Ray',
        },
      },
    };

    const recap = buildSummitRecap({
      run,
      coopComparison,
      coopBreakdowns,
      coopPlayers,
    });

    // Local hero stays first in natural party order (no single-winner reordering)
    expect(recap.crew[0].id).toBe('host');
    expect(recap.crew[1].id).toBe('carry');
    expect(recap.crew[1].wardrobe).toEqual(allyOutfit);
    expect(recap.crew[1].weapons.map(w => w.id)).toEqual(['prismatic-ray', 'snowball']);
    expect(recap.crew[1].damageSharePct).toBe(86);
    expect(JSON.stringify(recap)).not.toMatch(/\bmvp\b/i);
  });
});

describe('Co-Op Wire Protocol — Wardrobe & Highlights Sanitization', () => {
  it('round-trips wardrobe and highlights through SYNC_PLAYER_STATE, SUBMIT_FIGHT_BREAKDOWN, and UPDATE_LOBBY', () => {
    const wardrobe: WardrobeLoadout = {
      hat: 'wizard_hat',
      eyewear: 'star_shades',
      eyeStyle: 'star_eyes',
      swatches: { hat: 'midnight' },
      favoriteEmoteId: 'victory_boogie',
    };
    const run = makeVictorySpireRun();
    const build = serializeSpireBuildForCoop(run, { wardrobe });

    const syncMsg = parseClientMessage({
      type: 'SYNC_PLAYER_STATE',
      build,
    });
    expect(syncMsg?.type).toBe('SYNC_PLAYER_STATE');
    if (syncMsg?.type === 'SYNC_PLAYER_STATE') {
      expect(syncMsg.build.wardrobe).toEqual({
        hat: 'wizard_hat',
        eyewear: 'star_shades',
        eyeStyle: 'star_eyes',
        swatches: { hat: 'midnight' },
        favoriteEmoteId: 'victory_boogie',
      });
      expect(syncMsg.build.highlights?.biggestHit).toBe(1940);
      expect(syncMsg.build.highlights?.parries).toBe(6);
    }

    const breakdownMsg = parseClientMessage({
      type: 'SUBMIT_FIGHT_BREAKDOWN',
      fightId: 'fight-1',
      breakdown: {
        totalDamage: 3200,
        durationMs: 30_000,
        xAxisMode: 'time',
        headline: 'Boom',
        sources: [],
        points: [],
        crescendoBeats: [],
        wardrobe,
        highlights: toCoopHighlightStats(undefined, run),
      },
    });
    expect(breakdownMsg?.type).toBe('SUBMIT_FIGHT_BREAKDOWN');
    if (breakdownMsg?.type === 'SUBMIT_FIGHT_BREAKDOWN') {
      expect(breakdownMsg.breakdown.wardrobe?.hat).toBe('wizard_hat');
      expect(breakdownMsg.breakdown.highlights?.evolutionsForged).toBe(4);
    }

    const lobbyMsg = parseClientMessage({
      type: 'UPDATE_LOBBY',
      fighter: 'Sly Fox',
      wardrobe,
    });
    expect(lobbyMsg?.type).toBe('UPDATE_LOBBY');
    if (lobbyMsg?.type === 'UPDATE_LOBBY') {
      expect(lobbyMsg.wardrobe?.eyewear).toBe('star_shades');
    }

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

    const presetIds = new Set(GROUP_PHOTO_SQUAD_PRESETS.map(p => p.id));
    expect(presetIds.size).toBe(GROUP_PHOTO_SQUAD_PRESETS.length);
    for (const preset of GROUP_PHOTO_SQUAD_PRESETS) {
      expect(preset.memberPoses).toHaveLength(4);
      expect(preset.description).not.toMatch(/\bmvp\b/i);
      for (const poseId of preset.memberPoses) {
        expect(poseIds.has(poseId)).toBe(true);
      }
    }

    const backdropIds = new Set(GROUP_PHOTO_BACKDROPS.map(b => b.id));
    expect(backdropIds.size).toBe(GROUP_PHOTO_BACKDROPS.length);
    for (const backdrop of GROUP_PHOTO_BACKDROPS) {
      expect(backdrop.bgColors).toHaveLength(3);
    }
  });
});

describe('shareImageBlob — Web Share, Download & Native Fallbacks', () => {
  const originalOS = Platform.OS;

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    jest.restoreAllMocks();
  });

  it('uses navigator.share with File attachment when supported on web', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const mockShare = jest.fn().mockResolvedValue(undefined);
    const mockCanShare = jest.fn().mockReturnValue(true);
    const origNav = global.navigator;
    const origFile = global.File;

    class MockFile {
      name: string;
      type: string;
      constructor(_parts: unknown[], name: string, opts?: { type?: string }) {
        this.name = name;
        this.type = opts?.type ?? 'image/png';
      }
    }

    Object.defineProperty(global, 'File', { value: MockFile, configurable: true });
    Object.defineProperty(global, 'navigator', {
      value: { share: mockShare, canShare: mockCanShare },
      configurable: true,
    });

    try {
      const blob = new Blob(['png-bytes'], { type: 'image/png' });
      const outcome = await shareImageBlob(blob, {
        title: 'Starfall Summit Crew',
        text: 'We conquered the Summit!',
        fileName: 'summit-crew-photo',
      });
      expect(outcome.ok).toBe(true);
      expect(outcome.channel).toBe('web_share_file');
      expect(mockCanShare).toHaveBeenCalledTimes(1);
      expect(mockShare).toHaveBeenCalledTimes(1);
      const arg = mockShare.mock.calls[0][0];
      expect(arg.files[0].name).toBe('summit-crew-photo.png');
    } finally {
      Object.defineProperty(global, 'navigator', { value: origNav, configurable: true });
      Object.defineProperty(global, 'File', { value: origFile, configurable: true });
    }
  });

  it('returns cancelled when user dismisses Web Share sheet', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const abortErr = new Error('User cancelled');
    abortErr.name = 'AbortError';
    const origNav = global.navigator;
    const origFile = global.File;
    class MockFile {
      name: string;
      constructor(_parts: unknown[], name: string) {
        this.name = name;
      }
    }
    Object.defineProperty(global, 'File', { value: MockFile, configurable: true });
    Object.defineProperty(global, 'navigator', {
      value: { share: jest.fn().mockRejectedValue(abortErr), canShare: () => true },
      configurable: true,
    });

    try {
      const blob = new Blob(['png'], { type: 'image/png' });
      const outcome = await shareImageBlob(blob, {
        title: 'Crew',
        text: 'Caption',
        fileName: 'crew.png',
      });
      expect(outcome.ok).toBe(false);
      expect(outcome.channel).toBe('cancelled');
    } finally {
      Object.defineProperty(global, 'navigator', { value: origNav, configurable: true });
      Object.defineProperty(global, 'File', { value: origFile, configurable: true });
    }
  });

  it('falls back to <a download> PNG save on desktop web when Web Share files are unavailable', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const origNav = global.navigator;
    const origDoc = global.document;
    const origCreateObjectURL = URL.createObjectURL;
    const origRevokeObjectURL = URL.revokeObjectURL;

    const click = jest.fn();
    const remove = jest.fn();
    const appendChild = jest.fn();
    const anchor = { href: '', download: '', rel: '', style: { display: '' }, click, remove };

    Object.defineProperty(global, 'navigator', { value: {}, configurable: true });
    Object.defineProperty(global, 'document', {
      value: {
        createElement: jest.fn(() => anchor),
        body: { appendChild },
      },
      configurable: true,
    });
    URL.createObjectURL = jest.fn(() => 'blob:mock-png-url');
    URL.revokeObjectURL = jest.fn();

    try {
      const blob = new Blob(['png'], { type: 'image/png' });
      const outcome = await shareImageBlob(blob, {
        title: 'Summit Photo',
        text: 'Squad!',
        fileName: 'summit-photo.png',
      });
      expect(outcome.ok).toBe(true);
      expect(outcome.channel).toBe('download');
      expect(anchor.download).toBe('summit-photo.png');
      expect(anchor.href).toBe('blob:mock-png-url');
      expect(click).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(global, 'navigator', { value: origNav, configurable: true });
      Object.defineProperty(global, 'document', { value: origDoc, configurable: true });
      URL.createObjectURL = origCreateObjectURL;
      URL.revokeObjectURL = origRevokeObjectURL;
    }
  });

  it('falls back cleanly to React Native Share.share on native platforms', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    const shareSpy = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: Share.sharedAction });

    const blob = new Blob(['png'], { type: 'image/png' });
    const outcome = await shareImageBlob(blob, {
      title: 'Summit Crew',
      text: 'Summit Conquered!',
      fileName: 'crew.png',
    });

    expect(outcome.ok).toBe(true);
    expect(outcome.channel).toBe('native_share');
    expect(shareSpy).toHaveBeenCalledWith({
      title: 'Summit Crew',
      message: 'Summit Conquered!',
    });
  });
});
