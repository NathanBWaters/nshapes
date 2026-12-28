/**
 * Comprehensive unit test suite for Master Plan v3:
 *  - `src/lab/enemyEngine.ts` (10 floor abilities, 6 Peak Bosses, Standard 0-trap invariant)
 *  - `src/lab/bigBrainEngine.ts` (8 Big-Brain Challenges, 4 Hint-Earners, 6 Crimson Dares)
 *  - `src/lab/unions.ts` (36 Self-Fuses, 24 Iconic Cross-Unions, 666 Composable Grammar & Mom-copy lint)
 */
import type { AttributeName, Color, Shading, Shape } from '@/types';
import { allSets } from '@/utils/setMath';
import { createMulberry32 } from '@/utils/prng';
import {
  enemyForLabFloor,
  LAB_ALIEN_POOL,
  LAB_BIG_BRAIN_CHALLENGES,
  LAB_CRIMSON_DARES,
  LAB_ENEMIES,
  LAB_ENEMY_ABILITY_MAP,
  LAB_PEAK_BOSSES,
  LAB_WEAPONS,
  LAB_WEAPON_UNIONS,
} from '@/lab/catalog';
import { LAB_MAX_HINTS } from '@/lab/heroRules';
import type {
  LabCard,
  LabEnemyDef,
  LabRunAttributes,
  LabRunState,
  LabWeaponSlot,
} from '@/lab/types';

import {
  applyEnemyDamageFilter,
  applyEnemyOnMistake,
  applyEnemyOnSetResolved,
  applyLabHeartDamage,
  CHRONO_CYCLE_MS,
  CHRONO_FAST_MS,
  createEnemyRuntimeState,
  getActiveEnemyAbilities,
  getBoardOccupancyLimits,
  getBossTrapConfig,
  getChronoArchitectPhase,
  getStallStrikeSeconds,
  getTrapDensity,
  ROAR_COOLDOWN_MS,
  tickEnemyAbilities,
  TRAP_ABILITY_IDS,
} from '@/lab/enemyEngine';
import type { LabFightWithEnemyState } from '@/lab/enemyEngine';

import {
  activateCrimsonDare,
  advanceBigBrainChallenges,
  armLethalDareTrap,
  BIG_BRAIN_HINT_OVERFLOW_COINS,
  BIG_BRAIN_HINT_OVERFLOW_DMG_PCT,
  canUseHintWithDare,
  completeCrimsonDaresOnFloorClear,
  getAvailableCrimsonDares,
  getBigBrainHudPips,
  grantLabHintWithOverflow,
  HOURGLASS_SUDDEN_DEATH_FLOOR_MS,
  resolveCrimsonDareOnMatch,
  tickCrimsonDareTimers,
} from '@/lab/bigBrainEngine';

import {
  canBuyAndFuse,
  canFuseWeaponSlots,
  composeAnyWeaponUnion,
  ENABLE_ALL_666_UNIONS,
  fuseWeaponSlots,
  getAll666Unions,
  getPhase1Unions,
  getUnionPreview,
  LAB_CROSS_FUSE_FEE,
  LAB_ICONIC_CROSS_UNIONS,
  LAB_SELF_FUSE_FEE,
  LAB_SELF_UNIONS,
  lintAll666Unions,
  lintUnionCopy,
} from '@/lab/unions';

// ─── Test Factories ──────────────────────────────────────────────────────────

const makeCard = (
  id: string,
  shape: Shape = 'oval',
  color: Color = 'red',
  number: 1 | 2 | 3 = 1,
  shading: Shading = 'solid',
  extra?: Partial<LabCard>
): LabCard => ({
  id,
  shape,
  color,
  number,
  shading,
  selected: false,
  ...extra,
});

/** Deterministic 12-card board containing multiple distinct legal Sets (incl. All-Orange, Rainbow, All-Unique). */
const makeSolvableBoard = (count = 12): LabCard[] => {
  const specs: [Shape, Color, 1 | 2 | 3, Shading][] = [
    ['oval', 'red', 1, 'solid'],
    ['squiggle', 'green', 2, 'striped'],
    ['diamond', 'purple', 3, 'open'],
    ['oval', 'red', 2, 'solid'],
    ['oval', 'red', 3, 'solid'],
    ['squiggle', 'red', 1, 'striped'],
    ['diamond', 'red', 1, 'open'],
    ['oval', 'green', 1, 'solid'],
    ['oval', 'purple', 1, 'solid'],
    ['squiggle', 'green', 1, 'striped'],
    ['diamond', 'purple', 1, 'open'],
    ['squiggle', 'purple', 2, 'solid'],
    ['diamond', 'green', 3, 'striped'],
    ['oval', 'green', 2, 'open'],
    ['diamond', 'green', 2, 'solid'],
  ];
  return specs.slice(0, count).map(([sh, co, nu, sd], i) => makeCard(`c-${i}`, sh, co, nu, sd));
};

const makeAttrs = (): LabRunAttributes => ({
  bonusBlastPct: 0,
  bonusFirePct: 0,
  bonusEchoPct: 0,
  bonusHoloPct: 0,
  bonusLaserPct: 0,
  bonusRicochetPct: 0,
  bonusCritPct: 0,
  luck: 0,
  startingLinks: 0,
  startingShields: 0,
  boardSizeDelta: 0,
  boltCharge: 0,
  rainbowCount: 0,
  uniqueCount: 0,
  cloneCount: 0,
  bonusBaseDmg: 0,
  bonusMatchDmgPct: 0,
  bonusChainPct: 0,
  bonusCoinPerMatch: 0,
  bonusCritMultPct: 0,
  snowballDmg: 0,
  nextRelicDuplicate: 0,
  totalCoinsEarned: 0,
  totalCardsBurned: 0,
  totalBlastsTriggered: 0,
});

const makeRun = (overrides?: Partial<LabRunState>): LabRunState => ({
  runId: 'test-run',
  seed: 42,
  rngState: 42,
  presetId: 'fresh',
  fighter: 'Emperor Penguin',
  difficulty: 'standard',
  floor: 3,
  phase: 'fight',
  hearts: 8,
  maxHearts: 8,
  coins: 120,
  hints: 3,
  retriesLeft: 2,
  weapons: ['prismatic-ray', 'prism-compass'],
  evolvedWeapons: [],
  relics: [],
  slotPower: Array(18).fill(0),
  attrs: makeAttrs(),
  freeEvoTokens: 0,
  shop: null,
  lockedShopOffers: [],
  lastVictory: null,
  lastFloorNumber: null,
  lastFloorEnemyName: null,
  lastFloorHistory: [],
  lastFloorSourceDamage: {},
  lastFloorSourceCoins: {},
  lastFloorSourceTriggers: {},
  stats: {
    floorsCleared: 0,
    totalMatches: 0,
    totalDamage: 0,
    biggestChainDamage: 0,
    longestChainSteps: 0,
    totalBlasts: 0,
    totalLasers: 0,
    totalRicochets: 0,
    totalEchoes: 0,
    totalLinksSnapped: 0,
    shopBuys: 0,
    shopRerolls: 0,
  },
  ...overrides,
});

const makeFight = (
  enemy: LabEnemyDef,
  overrides?: Partial<LabFightWithEnemyState>
): LabFightWithEnemyState => ({
  floor: enemy.floor,
  enemy,
  foeHp: enemy.hp,
  foeMaxHp: enemy.hp,
  timeLeftMs: enemy.timerSec * 1000,
  timerTotalMs: enemy.timerSec * 1000,
  board: makeSolvableBoard(12),
  connections: [],
  slotPower: Array(18).fill(0),
  openingSlotPower: Array(18).fill(0),
  enemyAbilityId: enemy.abilityId,
  activeAttributes: [...enemy.startTraits],
  baseAttributes: [...enemy.startTraits],
  traitShifted: false,
  traitShiftBanner: null,
  simplifiedTrait: null,
  clarityMatchesLeft: 0,
  shields: 0,
  streak: 0,
  lastMatchedSlots: [],
  matches: 0,
  mistakes: 0,
  hintsUsed: 0,
  findTimesMs: [],
  sourceTriggers: {},
  sourceDamage: {},
  sourceCoins: {},
  matchHistory: [],
  lastMatchAtMs: 0,
  elapsedMs: 0,
  damageDealt: 0,
  biggestChainDamage: 0,
  longestChainSteps: 0,
  coinsEarnedThisFight: 0,
  blastsThisFight: 0,
  lasersThisFight: 0,
  ricochetsThisFight: 0,
  echoesThisFight: 0,
  linksSnappedThisFight: 0,
  luckyCritsThisFight: 0,
  critsThisFight: 0,
  superCritsThisFight: 0,
  healsThisFight: 0,
  overhealsThisFight: 0,
  blastedCardsCarry: 0,
  burnedCardsCarry: 0,
  ricochetBounceCarry: 0,
  critTriggerCarry: 0,
  tempEchoBonusPct: 0,
  tempFireBonusPct: 0,
  tempBlastBonusPct: 0,
  tempLaserBonusPct: 0,
  tempRicochetBonusPct: 0,
  tempCritBonusPct: 0,
  cardSeq: 100,
  lastChain: [],
  lastChainId: 0,
  lastChainTotalDamage: 0,
  lastChainTotalCoins: 0,
  status: 'playing',
  ...overrides,
});

const enemyWithAbility = (
  abilityId: LabEnemyDef['abilityId'],
  opts?: { isBoss?: boolean; isElite?: boolean; hp?: number; startTraits?: AttributeName[] }
): LabEnemyDef => ({
  ...LAB_ENEMIES[2],
  hp: opts?.hp ?? 1000,
  isBoss: opts?.isBoss ?? false,
  isElite: opts?.isElite ?? false,
  startTraits: opts?.startTraits ?? ['shape', 'color', 'number'],
  abilityId,
  ability: abilityId ? LAB_ENEMY_ABILITY_MAP[abilityId] : undefined,
});

// ═════════════════════════════════════════════════════════════════════════════
// 1. ENEMY ENGINE TESTS (Standard 0-Trap Gate + 10 Abilities + 6 Peak Bosses)
// ═════════════════════════════════════════════════════════════════════════════

describe('enemyEngine: Standard 0-Trap Gate & Difficulty Trap Density', () => {
  it('enforces trapDensity 0 on Standard, 1 on Challenging, 2 on Big Brain', () => {
    expect(getTrapDensity('standard')).toBe(0);
    expect(getTrapDensity('challenging')).toBe(1);
    expect(getTrapDensity('big_brain')).toBe(2);
  });

  it('HARD INVARIANT: returns ZERO trap abilities on Standard across ALL 71 aliens, 6 Peak Bosses, and 6 floor foes', () => {
    for (const enemy of LAB_ENEMIES) {
      const abilities = getActiveEnemyAbilities(enemy, 'standard');
      for (const ab of abilities) {
        expect(TRAP_ABILITY_IDS.has(ab)).toBe(false);
        expect(LAB_ENEMY_ABILITY_MAP[ab].isTrap).not.toBe(true);
      }
    }

    for (const alien of LAB_ALIEN_POOL) {
      const foe = enemyWithAbility(alien.abilityId, { isElite: true });
      const abilities = getActiveEnemyAbilities(foe, 'standard');
      expect(abilities.some(ab => TRAP_ABILITY_IDS.has(ab))).toBe(false);
    }

    for (const boss of LAB_PEAK_BOSSES) {
      const foe = enemyWithAbility(boss.abilityId, { isBoss: true });
      const abilities = getActiveEnemyAbilities(foe, 'standard');
      expect(abilities.some(ab => TRAP_ABILITY_IDS.has(ab))).toBe(false);
      expect(getBossTrapConfig(boss.abilityId, 'standard')).toEqual({
        spawnsBombs: false,
        bombCount: 0,
        spawnsSpikes: false,
        spikeCount: 0,
      });
    }
  });

  it('never plants Bombs or Spikes during tickEnemyAbilities on Standard even if a trap foe is passed', () => {
    const rng = createMulberry32(101);
    const bombFoe = enemyWithAbility('bomb_trapper');
    const spikeFoe = enemyWithAbility('spike_trapper');
    const fBomb = tickEnemyAbilities(makeFight(bombFoe), 1000, 'standard', 'Emperor Penguin', rng);
    const fSpike = tickEnemyAbilities(makeFight(spikeFoe), 1000, 'standard', 'Emperor Penguin', rng);

    expect(fBomb.fight.board.some(c => c.isTrapBomb)).toBe(false);
    expect(fBomb.enemyRuntime.activeBombs).toHaveLength(0);
    expect(fSpike.fight.board.some(c => c.isTrapSpike)).toBe(false);
  });

  it('activates Bomb & Spike traps on Challenging (density 1) and escalates on Big Brain (density 2)', () => {
    const rngChal = createMulberry32(7);
    const rngBB = createMulberry32(7);
    const bombFoe = enemyWithAbility('bomb_trapper', { isElite: true });

    const chalRes = tickEnemyAbilities(makeFight(bombFoe), 1000, 'challenging', 'Emperor Penguin', rngChal);
    expect(chalRes.enemyRuntime.activeBombs).toHaveLength(1);
    expect(chalRes.fight.board.filter(c => c.isTrapBomb)).toHaveLength(1);

    // Big Brain plants 2 Bombs AND pairs Frost-Locker on an Elite Bomb Trapper!
    const bbAbilities = getActiveEnemyAbilities(bombFoe, 'big_brain');
    expect(bbAbilities).toEqual(expect.arrayContaining(['bomb_trapper', 'frost_locker']));
    const bbRes = tickEnemyAbilities(makeFight(bombFoe), 1000, 'big_brain', 'Emperor Penguin', rngBB);
    expect(bbRes.enemyRuntime.activeBombs).toHaveLength(2);
    expect(bbRes.fight.board.filter(c => c.isTrapBomb)).toHaveLength(2);

    // Spike Trapper: 2 spikes Challenging, 3 spikes Big Brain — ALWAYS keeps >= 1 Spike-free valid Set!
    const spikeFoe = enemyWithAbility('spike_trapper');
    const chalSpike = tickEnemyAbilities(makeFight(spikeFoe), 1000, 'challenging', 'Emperor Penguin', createMulberry32(9));
    expect(chalSpike.fight.board.filter(c => c.isTrapSpike)).toHaveLength(2);
    const spikeFreeBoard = chalSpike.fight.board.map(c => (c.isTrapSpike ? { ...c, locked: true } : c));
    expect(allSets(spikeFreeBoard, chalSpike.fight.activeAttributes).length).toBeGreaterThanOrEqual(1);

    const bbSpike = tickEnemyAbilities(makeFight(spikeFoe), 1000, 'big_brain', 'Emperor Penguin', createMulberry32(9));
    expect(bbSpike.fight.board.filter(c => c.isTrapSpike)).toHaveLength(3);
    const bbSpikeFree = bbSpike.fight.board.map(c => (c.isTrapSpike ? { ...c, locked: true } : c));
    expect(allSets(bbSpikeFree, bbSpike.fight.activeAttributes).length).toBeGreaterThanOrEqual(1);
  });

  it('explodes expired Bomb Traps (Shield blocks) and defuses Bombs cleanly on Set match', () => {
    const rng = createMulberry32(15);
    const run = makeRun({ hearts: 8 });
    const bombFoe = enemyWithAbility('bomb_trapper');
    const f0 = makeFight(bombFoe, { shields: 1, activeAttributes: ['shape', 'color'] });

    // Plant 1 Bomb at t=1000ms (2T Challenging fuse = 14s -> expires at 15000ms)
    const planted = tickEnemyAbilities(f0, 1000, 'challenging', 'Emperor Penguin', rng, { run });
    expect(planted.enemyRuntime.activeBombs).toHaveLength(1);

    // Defuse path: matching a Set defuses the Bomb cleanly
    const defused = applyEnemyOnSetResolved(
      planted.fight,
      {
        matchedSlots: [0, 1, 2],
        matchedCards: [planted.fight.board[0], planted.fight.board[1], planted.fight.board[2]],
        activeAttributes: planted.fight.activeAttributes,
        isRainbow: true,
        isAllUnique: true,
      },
      rng,
      { difficulty: 'challenging', run }
    );
    expect(defused.bombsDefused).toBe(1);
    expect(defused.enemyRuntime.activeBombs).toHaveLength(0);

    // Expiry path: shield absorbs the 1-heart Bomb explosion!
    const exploded = tickEnemyAbilities(planted.fight, 16000, 'challenging', 'Emperor Penguin', rng, { run });
    expect(exploded.shieldsBroken).toBe(1);
    expect(exploded.heartsLost).toBe(0);
    expect(exploded.run?.hearts).toBe(8);
  });
});

describe('enemyEngine: Stall Timers, Abilities, Mistakes & Unified Heart Damage', () => {
  it('computes calm trait-scaled Stall Strike timers + Sleepy Sloth +4s buffer + chain playback pause', () => {
    expect(getStallStrikeSeconds(2, 'standard')).toBe(14);
    expect(getStallStrikeSeconds(3, 'standard')).toBe(18);
    expect(getStallStrikeSeconds(4, 'standard')).toBe(24);
    expect(getStallStrikeSeconds(2, 'challenging')).toBe(12);
    expect(getStallStrikeSeconds(3, 'challenging')).toBe(15);
    expect(getStallStrikeSeconds(4, 'big_brain')).toBe(20);
    expect(getStallStrikeSeconds(2, 'standard', 'Sleepy Sloth')).toBe(18);
    expect(getStallStrikeSeconds(4, 'big_brain', 'Sleepy Sloth')).toBe(24);

    // Pauses cleanly during chain playback so player is never struck while chain plays
    const run = makeRun({ hearts: 8 });
    const stallFoe = enemyWithAbility('stall_striker', { startTraits: ['shape', 'color'] });
    const f0 = makeFight(stallFoe);
    const paused = tickEnemyAbilities(f0, 15000, 'standard', 'Emperor Penguin', () => 0.5, {
      isChainPlaying: true,
      run,
    });
    expect(paused.heartsLost).toBe(0);
    expect(paused.run?.hearts).toBe(8);

    // Strikes after 14s when NOT playing chain; Shield absorbs!
    const fShielded = makeFight(stallFoe, { shields: 1 });
    const struck = tickEnemyAbilities(fShielded, 14500, 'standard', 'Emperor Penguin', () => 0.5, { run });
    expect(struck.shieldsBroken).toBe(1);
    expect(struck.heartsLost).toBe(0);
    expect(struck.fight.shields).toBe(0);
  });

  it('handles Board Shrinker safely down to min 6, relocating Orchard cards and moving 50% Spot Power up', () => {
    const shrinkFoe = enemyWithAbility('board_shrinker', { startTraits: ['shape', 'color'] });
    const board = makeSolvableBoard(7);
    board[6] = { ...board[6], goldenEgg: true, orchardKind: 'golden_egg' };
    const slotPower = Array(18).fill(0);
    slotPower[6] = 20;
    const f0 = makeFight(shrinkFoe, { board, slotPower, goldenEggSlot: 6 });

    // Shrink via mistake (7 -> 6)
    const m1 = applyEnemyOnMistake(f0, 'standard');
    expect(m1.boardShrunkBy).toBe(1);
    expect(m1.fight.board).toHaveLength(6);
    expect(m1.fight.board.some(c => c.goldenEgg)).toBe(true); // Orchard relocated safely!
    expect(m1.fight.slotPower[3]).toBe(10); // 50% of 20 transferred upward (6 -> 3)!

    // Never shrinks below min 6!
    const m2 = applyEnemyOnMistake(m1.fight, 'standard');
    expect(m2.boardShrunkBy).toBe(0);
    expect(m2.fight.board).toHaveLength(6);
  });

  it('handles Coin Pickpocket: steals 8c/10s, knocks 12c on Crit/Blast, spills 2x on KO', () => {
    const run = makeRun({ coins: 50 });
    const foe = enemyWithAbility('coin_pickpocket');
    const f0 = makeFight(foe, { foeHp: 200, foeMaxHp: 200 });

    // 20s passes -> steals 2 * 8c = 16c into stolenCoinsPot
    const t1 = tickEnemyAbilities(f0, 20000, 'standard', 'Emperor Penguin', () => 0.5, { run });
    expect(t1.coinsStolen).toBe(16);
    expect(t1.fight.stolenCoinsPot).toBe(16);
    expect(t1.run?.coins).toBe(34);

    // Crit knocks 12c loose immediately -> 4c left in pot, player coins 46
    const s1 = applyEnemyOnSetResolved(
      t1.fight,
      {
        matchedSlots: [0, 1, 2],
        matchedCards: [t1.fight.board[0], t1.fight.board[1], t1.fight.board[2]],
        activeAttributes: t1.fight.activeAttributes,
        isRainbow: true,
        isAllUnique: true,
        isCrit: true,
      },
      () => 0.5,
      { difficulty: 'standard', run: t1.run }
    );
    expect(s1.pickpocketCoinsReturned).toBe(12);
    expect(s1.fight.stolenCoinsPot).toBe(4);
    expect(s1.run?.coins).toBe(46);

    // KO spills 2x remaining 4c = +8c -> total 54c!
    const s2 = applyEnemyOnSetResolved(
      { ...s1.fight, foeHp: 0 },
      {
        matchedSlots: [0, 1, 2],
        matchedCards: [s1.fight.board[0], s1.fight.board[1], s1.fight.board[2]],
        activeAttributes: s1.fight.activeAttributes,
        isRainbow: true,
        isAllUnique: true,
        foeDefeated: true,
      },
      () => 0.5,
      { difficulty: 'standard', run: s1.run }
    );
    expect(s2.pickpocketCoinsReturned).toBe(8);
    expect(s2.fight.stolenCoinsPot).toBe(0);
    expect(s2.run?.coins).toBe(54);
  });

  it('handles Frost-Locker respecting Class U cap and thawing neighbors for +15 Card Power', () => {
    const frostFoe = enemyWithAbility('frost_locker');
    // 6-card board has maxU = 1
    expect(getBoardOccupancyLimits(6).maxU).toBe(1);
    const f6 = makeFight(frostFoe, { board: makeSolvableBoard(6), activeAttributes: ['shape', 'color'] });
    const t6 = tickEnemyAbilities(f6, 1000, 'standard');
    expect(t6.fight.board.filter(c => (c.frozen ?? 0) > 0).length).toBeLessThanOrEqual(1);

    // 12-card board freezes 2 outer cards; matching neighbor thaws and adds +15 Card Power!
    const f12 = makeFight(frostFoe, { board: makeSolvableBoard(12) });
    const t12 = tickEnemyAbilities(f12, 1000, 'standard');
    const frozenSlots = t12.fight.board
      .map((c, i) => ((c.frozen ?? 0) > 0 ? i : -1))
      .filter(i => i >= 0);
    expect(frozenSlots).toHaveLength(2);

    const targetFrozen = frozenSlots[0];
    const neighborSlot = targetFrozen >= 3 ? targetFrozen - 3 : targetFrozen + 3;
    const res = applyEnemyOnSetResolved(t12.fight, {
      matchedSlots: [neighborSlot, 0, 1],
      matchedCards: [t12.fight.board[neighborSlot], t12.fight.board[0], t12.fight.board[1]],
      activeAttributes: t12.fight.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
    });
    expect(res.cardsThawed).toBeGreaterThanOrEqual(1);
    expect(res.fight.board[targetFrozen].locked).toBe(false);
    expect(res.fight.board[targetFrozen].thawed).toBe(true);
    expect(res.fight.board[targetFrozen].bonusPoints).toBe(15);
  });

  it('handles Heavy Punisher (2♥), Clock Thief (-9s Std / -12s Chal), Tardigrade, Phoenix & Nine Lives revives', () => {
    // Heavy Punisher = 2♥
    const run1 = makeRun({ hearts: 5 });
    const hpFoe = enemyWithAbility('clock_thief');
    const mHeavy = applyEnemyOnMistake(makeFight(hpFoe, { timeLeftMs: 60000 }), 'challenging', {
      run: run1,
      heavyPunisher: true,
    });
    expect(mHeavy.heartsLost).toBe(2);
    expect(mHeavy.run?.hearts).toBe(3);
    expect(mHeavy.timeLostMs).toBe(12000);
    expect(mHeavy.fight.timeLeftMs).toBe(48000);

    // Standard Clock Thief = -9s; Shield blocks BOTH heart loss and Clock Thief!
    const mStd = applyEnemyOnMistake(makeFight(hpFoe, { timeLeftMs: 60000 }), 'standard', { run: makeRun() });
    expect(mStd.timeLostMs).toBe(9000);

    const mShield = applyEnemyOnMistake(
      makeFight(hpFoe, { timeLeftMs: 60000, shields: 1 }),
      'challenging',
      { run: makeRun({ relics: ['tardigrade-shell'] }) }
    );
    expect(mShield.shieldsBroken).toBe(1);
    expect(mShield.heartsLost).toBe(0);
    expect(mShield.timeLostMs).toBe(0);
    expect(mShield.tardigradeTriggered).toBe(true);

    // pierceShields bypasses Shields & Phoenix Feather revives at 1 heart + 1 free Blast!
    const fPhoenix = makeFight(hpFoe, { shields: 3 });
    const pHit = applyLabHeartDamage(fPhoenix, 2, {
      pierceShields: true,
      run: makeRun({ hearts: 1, relics: ['phoenix-feather'] }),
    });
    expect(pHit.shieldsBroken).toBe(0);
    expect(pHit.revivedBy).toBe('phoenix-feather');
    expect(pHit.run?.hearts).toBe(1);
    expect(pHit.freeBlastsGranted).toBe(1);
    expect(pHit.fight.phoenixUsedThisFight).toBe(true);

    // Nine Lives revives at 1 heart + +100% damage!
    const nHit = applyLabHeartDamage(makeFight(hpFoe), 3, {
      run: makeRun({ hearts: 1, relics: ['nine-lives'] }),
    });
    expect(nHit.revivedBy).toBe('nine-lives');
    expect(nHit.run?.hearts).toBe(1);
    expect(nHit.bonusDamagePctGranted).toBe(100);
    expect(nHit.fight.nineLivesUsedThisFight).toBe(true);
  });
});

describe('enemyEngine: Thick Shell, Color Tax, Mimic, Crystal Quills & 6 Peak Bosses', () => {
  it('Thick Shell halves steps <30 (Crits smash through!), cracks on >=90 for 2 Sets at +25%', () => {
    const shellFoe = enemyWithAbility('thick_shell');
    const f0 = makeFight(shellFoe);
    const setCtx = {
      matchedSlots: [0, 1, 2],
      matchedCards: [f0.board[0], f0.board[1], f0.board[2]],
      activeAttributes: f0.activeAttributes,
      isRainbow: true,
      isAllUnique: true,
    };

    // Small hit <30 -> halved (20 -> 10)
    const small = applyEnemyDamageFilter(20, f0, setCtx);
    expect(small.shellBlocked).toBe(true);
    expect(small.damage).toBe(10);

    // Crit smashes straight through Thick Shell even when <30
    const critSmall = applyEnemyDamageFilter(20, f0, { ...setCtx, isCrit: true });
    expect(critSmall.shellBlocked).toBe(false);
    expect(critSmall.damage).toBe(20);

    // Hit >=90 cracks shell for 2 Sets at +25%!
    const crack = applyEnemyDamageFilter(100, f0, setCtx);
    expect(crack.shellCrackedNow).toBe(true);
    expect(crack.damage).toBe(100);
    expect(crack.enemyRuntime.shellCrackedSetsLeft).toBe(2);

    // End cracking Set (stays at 2 for next 2 Sets!)
    const afterCrack = applyEnemyOnSetResolved(crack.fight, setCtx);
    expect(afterCrack.enemyRuntime.shellCrackedSetsLeft).toBe(2);

    // Next Set 1: small hit 20 gets +25% (25) instead of halved!
    const follow1 = applyEnemyDamageFilter(20, afterCrack.fight, setCtx);
    expect(follow1.shellBonusApplied).toBe(true);
    expect(follow1.damage).toBe(25);
    const after1 = applyEnemyOnSetResolved(follow1.fight, setCtx);
    expect(after1.enemyRuntime.shellCrackedSetsLeft).toBe(1);

    // Next Set 2: still +25%, then shell restores to 0!
    const follow2 = applyEnemyDamageFilter(20, after1.fight, setCtx);
    expect(follow2.shellBonusApplied).toBe(true);
    expect(follow2.damage).toBe(25);
    const after2 = applyEnemyOnSetResolved(follow2.fight, setCtx);
    expect(after2.enemyRuntime.shellCrackedSetsLeft).toBe(0);
  });

  it('Nebula Tri-Hydra cycles 3 heads (Orange/Blue/Purple), taxes mono-color ×0.6, boosts Rainbow +20%, & Prism Barrier shatters on Rainbow/All-Different', () => {
    const hydra = enemyForLabFloor(6, { slug: 'nebula-tri-hydra', difficulty: 'standard' });
    const f0 = makeFight(hydra, { foeHp: 60000, foeMaxHp: 60000 });
    const orangeCards = [
      makeCard('o1', 'oval', 'red', 1, 'solid'),
      makeCard('o2', 'oval', 'red', 2, 'solid'),
      makeCard('o3', 'oval', 'red', 3, 'solid'),
    ];
    const rainbowCards = [
      makeCard('r1', 'oval', 'red', 1, 'solid'),
      makeCard('r2', 'squiggle', 'green', 2, 'striped'),
      makeCard('r3', 'diamond', 'purple', 3, 'open'),
    ];

    // Head 0 = Orange taxed ×0.6
    const taxed = applyEnemyDamageFilter(100, f0, {
      matchedSlots: [0, 1, 2],
      matchedCards: orangeCards,
      activeAttributes: f0.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
    });
    expect(taxed.colorTaxApplied).toBe(true);
    expect(taxed.damage).toBe(60);

    // Rainbow beats Color Tax for +20% (120)
    const rainbowHit = applyEnemyDamageFilter(100, f0, {
      matchedSlots: [0, 1, 2],
      matchedCards: rainbowCards,
      activeAttributes: f0.activeAttributes,
      isRainbow: true,
      isAllUnique: true,
    });
    expect(rainbowHit.rainbowBonusApplied).toBe(true);
    expect(rainbowHit.damage).toBe(120);

    // Drop to 45% HP -> shifts to Blue Head (1) + raises Prism Barrier + unlocks 4 traits!
    const mid = applyEnemyOnSetResolved(
      { ...f0, foeHp: 27000 },
      {
        matchedSlots: [0, 1, 2],
        matchedCards: orangeCards,
        activeAttributes: f0.activeAttributes,
        isRainbow: false,
        isAllUnique: false,
      }
    );
    expect(mid.enemyRuntime.hydraHeadIndex).toBe(1);
    expect(mid.enemyRuntime.hydraPrismBarrierActive).toBe(true);
    expect(mid.fight.activeAttributes).toHaveLength(4);

    // Non-rainbow/non-unique hit blocked by Prism Barrier (×0.5)
    const blocked = applyEnemyDamageFilter(100, mid.fight, {
      matchedSlots: [0, 1, 2],
      matchedCards: orangeCards,
      activeAttributes: mid.fight.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
    });
    expect(blocked.prismBarrierBlocked).toBe(true);

    // Rainbow shatters Prism Barrier permanently!
    const shattered = applyEnemyDamageFilter(100, mid.fight, {
      matchedSlots: [0, 1, 2],
      matchedCards: rainbowCards,
      activeAttributes: mid.fight.activeAttributes,
      isRainbow: true,
      isAllUnique: true,
    });
    expect(shattered.prismBarrierShatteredNow).toBe(true);
    expect(shattered.enemyRuntime.hydraPrismBarrierBroken).toBe(true);
    expect(shattered.enemyRuntime.hydraPrismBarrierActive).toBe(false);

    // Drop to 25% HP -> shifts to Purple Head (2)
    const low = applyEnemyOnSetResolved(
      { ...shattered.fight, foeHp: 15000 },
      {
        matchedSlots: [0, 1, 2],
        matchedCards: rainbowCards,
        activeAttributes: shattered.fight.activeAttributes,
        isRainbow: true,
        isAllUnique: true,
      }
    );
    expect(low.enemyRuntime.hydraHeadIndex).toBe(2);
    expect(low.enemyRuntime.colorTaxedColor).toBe('purple');
  });

  it('Viceroy Quill-Star cracks 3-hit Crystal Quills bursting round(0.10 * maxHp / partySize) & enforces Boss Roar 5s cooldown', () => {
    const quill = enemyForLabFloor(6, { slug: 'viceroy-quill-star', difficulty: 'standard' });
    const board = makeSolvableBoard(12);
    board[1] = { ...board[1], isCrystalLocked: true, crystalHitsLeft: 3, locked: true };
    const f0 = makeFight(quill, { board, foeHp: 60000, foeMaxHp: 60000 });

    // 3 intact Quills reduce damage by -60%
    const reduced = applyEnemyDamageFilter(100, f0, {
      matchedSlots: [0, 3, 6],
      matchedCards: [board[0], board[3], board[6]],
      activeAttributes: f0.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
    });
    expect(reduced.crystalReductionPct).toBe(60);
    expect(reduced.damage).toBe(40);

    // Match adjacent to slot 1 three times -> cracks on 3rd hit for round(0.10 * 60000 / 2) = 3000 in 2P Co-Op!
    let cur = f0;
    const hitCtx = {
      matchedSlots: [0, 3, 6],
      matchedCards: [board[0], board[3], board[6]],
      activeAttributes: f0.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
      partySize: 2,
    };
    cur = applyEnemyOnSetResolved(cur, hitCtx).fight;
    expect(cur.board[1].crystalHitsLeft).toBe(2);
    cur = applyEnemyOnSetResolved(cur, hitCtx).fight;
    expect(cur.board[1].crystalHitsLeft).toBe(1);
    const shatter = applyEnemyOnSetResolved(cur, hitCtx);
    expect(shatter.crystalBurstDamage).toBe(Math.round((0.10 * 60000) / 2));
    expect(shatter.crystalCoinsEarned).toBe(15);
    expect(shatter.enemyRuntime.activeCrystalQuills).toBe(2);

    // Boss Phase Roar obeys 5s cooldown & skips caged Co-Op allies!
    const rt = createEnemyRuntimeState(quill, 'standard');
    rt.lastRoarAtMs = 10000;
    const tooSoon = tickEnemyAbilities(
      makeFight(quill, { foeHp: 25000, foeMaxHp: 60000, enemyRuntime: rt }),
      10000 + ROAR_COOLDOWN_MS - 1000,
      'standard'
    );
    expect(tooSoon.events.some(e => e.type === 'boss_roar')).toBe(false);

    const cagedTick = tickEnemyAbilities(
      makeFight(quill, { foeHp: 25000, foeMaxHp: 60000, caged: true, enemyRuntime: { ...rt, lastRoarAtMs: 0 } }),
      10000,
      'standard',
      null,
      () => 0.5,
      { run: makeRun({ hearts: 5 }), coopMode: true }
    );
    expect(cagedTick.heartsLost).toBe(0);
  });

  it('Chrono-Architect Zero derives deterministic 22s Fast/Freeze cycle cleanly from elapsed/epoch', () => {
    expect(CHRONO_CYCLE_MS).toBe(22000);
    expect(CHRONO_FAST_MS).toBe(14000);
    expect(getChronoArchitectPhase(0).phase).toBe('fast');
    expect(getChronoArchitectPhase(0).damageMult).toBe(1.4);
    expect(getChronoArchitectPhase(13999).phase).toBe('fast');
    expect(getChronoArchitectPhase(14000).phase).toBe('freeze');
    expect(getChronoArchitectPhase(14000).clockSpeedMult).toBe(0);
    expect(getChronoArchitectPhase(22000).phase).toBe('fast');
    expect(getChronoArchitectPhase(36000).phase).toBe('freeze'); // 36000 % 22000 = 14000
  });

  it('handles All the Brains (No-Repeat Mimic ×0.6 & Brain zap), Void-Maw staggers & Draconis shifts', () => {
    const brains = enemyForLabFloor(6, { slug: 'all-the-brains', difficulty: 'standard' });
    const fBrains = makeFight(brains);
    const orange = [
      makeCard('b1', 'oval', 'red', 1, 'solid'),
      makeCard('b2', 'oval', 'red', 2, 'solid'),
      makeCard('b3', 'oval', 'red', 3, 'solid'),
    ];
    const s1 = applyEnemyOnSetResolved(fBrains, {
      matchedSlots: [0, 1, 2],
      matchedCards: orange,
      activeAttributes: fBrains.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
    });
    const repeat = applyEnemyDamageFilter(100, s1.fight, {
      matchedSlots: [0, 1, 2],
      matchedCards: orange,
      activeAttributes: fBrains.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
    });
    expect(repeat.mimicPenaltyApplied).toBe(true);
    expect(repeat.damage).toBe(60);

    // 3 Sets without matching a Brain card zaps for 1 heart!
    const runB = makeRun({ hearts: 8 });
    const s2 = applyEnemyOnSetResolved(s1.fight, {
      matchedSlots: [0, 1, 2],
      matchedCards: orange,
      activeAttributes: fBrains.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
    }, () => 0.5, { run: runB });
    const s3 = applyEnemyOnSetResolved(s2.fight, {
      matchedSlots: [0, 1, 2],
      matchedCards: orange,
      activeAttributes: fBrains.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
    }, () => 0.5, { run: s2.run });
    expect(s3.heartsLost).toBe(1);
    expect(s3.run?.hearts).toBe(7);

    // Void-Maw Omega staggers at 75% / 50% / 25% and requests +2 board regrow
    const voidMaw = enemyForLabFloor(6, { slug: 'void-maw-omega', difficulty: 'standard' });
    const vm = applyEnemyOnSetResolved(makeFight(voidMaw, { foeHp: 44000, foeMaxHp: 60000 }), {
      matchedSlots: [0, 1, 2],
      matchedCards: orange,
      activeAttributes: voidMaw.startTraits,
      isRainbow: false,
      isAllUnique: false,
    });
    expect(vm.enemyRuntime.voidMawStaggersCrossed).toContain(75);
    expect(vm.boardRegrowRequested).toBe(2);

    // Arch-Psychic Draconis shifts 3-trait triplet every 3 Sets, then triggers 4T Surge at <=50%
    const draconis = enemyForLabFloor(6, { slug: 'arch-psychic-draconis', difficulty: 'standard' });
    let fDrac = makeFight(draconis, { foeHp: 50000, foeMaxHp: 60000 });
    const startTriplet = [...fDrac.activeAttributes].sort().join('+');
    for (let i = 0; i < 3; i++) {
      fDrac = applyEnemyOnSetResolved(fDrac, {
        matchedSlots: [0, 1, 2],
        matchedCards: orange,
        activeAttributes: fDrac.activeAttributes,
        isRainbow: false,
        isAllUnique: false,
      }, createMulberry32(55)).fight;
    }
    expect([...fDrac.activeAttributes].sort().join('+')).not.toBe(startTriplet);
    const dracSurge = applyEnemyOnSetResolved({ ...fDrac, foeHp: 28000 }, {
      matchedSlots: [0, 1, 2],
      matchedCards: orange,
      activeAttributes: fDrac.activeAttributes,
      isRainbow: false,
      isAllUnique: false,
    });
    expect(dracSurge.fight.activeAttributes).toHaveLength(4);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. BIG-BRAIN CHALLENGES & CRIMSON DARES TESTS
// ═════════════════════════════════════════════════════════════════════════════

describe('bigBrainEngine: 8 Opt-In Big-Brain Relics, Safe Breathers & Hint Cap 5 Overflow', () => {
  it('supports Safe Breathers without breaking streaks (Rainbow, 1-2-3, All-Different Shape) and zero miss penalty', () => {
    const run = makeRun({
      relics: ['color-waltz', 'count-cadence', 'shape-carousel'],
      coins: 50,
    });
    const fight = makeFight(LAB_ENEMIES[3]);
    const attrs: AttributeName[] = ['shape', 'color', 'number'];

    // Step 1: All-Orange + All-1s + All-Circles -> advances all 3 to 1/3
    const step1Cards = [
      makeCard('a', 'oval', 'red', 1, 'solid'),
      makeCard('b', 'oval', 'red', 1, 'striped'),
      makeCard('c', 'oval', 'red', 1, 'open'),
    ];
    const r1 = advanceBigBrainChallenges(run, fight, { matchedCards: step1Cards, activeAttributes: attrs });
    expect(r1.run.challengeProgress?.color_waltz).toBe(1);
    expect(r1.run.challengeProgress?.count_cadence).toBe(1);
    expect(r1.run.challengeProgress?.shape_carousel).toBe(1);

    // Safe Breather Set: Rainbow + 1-2-3 + All-Different Shapes -> pauses ALL 3 at 1/3 without breaking!
    const breatherCards = [
      makeCard('d', 'oval', 'red', 1, 'solid'),
      makeCard('e', 'squiggle', 'green', 2, 'solid'),
      makeCard('f', 'diamond', 'purple', 3, 'solid'),
    ];
    const rBreather = advanceBigBrainChallenges(r1.run, r1.fight, {
      matchedCards: breatherCards,
      activeAttributes: attrs,
    });
    expect(rBreather.breathersTriggered).toEqual(
      expect.arrayContaining(['color_waltz', 'count_cadence', 'shape_carousel'])
    );
    expect(rBreather.run.challengeProgress?.color_waltz).toBe(1);
    expect(rBreather.run.challengeProgress?.count_cadence).toBe(1);
    expect(rBreather.run.challengeProgress?.shape_carousel).toBe(1);

    // Step 2: All-Blue + All-2s + All-Triangles -> 2/3
    const step2Cards = [
      makeCard('g', 'diamond', 'green', 2, 'solid'),
      makeCard('h', 'diamond', 'green', 2, 'striped'),
      makeCard('i', 'diamond', 'green', 2, 'open'),
    ];
    const r2 = advanceBigBrainChallenges(rBreather.run, rBreather.fight, {
      matchedCards: step2Cards,
      activeAttributes: attrs,
    });
    expect(r2.run.challengeProgress?.color_waltz).toBe(2);
    expect(r2.run.challengeProgress?.count_cadence).toBe(2);
    expect(r2.run.challengeProgress?.shape_carousel).toBe(2);

    // Cross-floor persistence! Carry `r2.run` to a brand-new Floor 5 fight and complete Step 3!
    const nextFloorFight = makeFight(LAB_ENEMIES[4], { challengeProgress: { ...r2.run.challengeProgress } });
    const step3Cards = [
      makeCard('j', 'squiggle', 'purple', 3, 'solid'),
      makeCard('k', 'squiggle', 'purple', 3, 'striped'),
      makeCard('l', 'squiggle', 'purple', 3, 'open'),
    ];
    const r3 = advanceBigBrainChallenges(r2.run, nextFloorFight, {
      matchedCards: step3Cards,
      activeAttributes: attrs,
    });
    expect(r3.completions.map(c => c.challengeId)).toEqual(
      expect.arrayContaining(['color_waltz', 'count_cadence', 'shape_carousel'])
    );
    expect(r3.replaysGranted).toBe(1); // Count Cadence replay!
    expect(r3.run.attrs.bonusMatchDmgPct).toBe(40); // +20% Waltz + +20% Carousel
    expect(r3.run.attrs.bonusCritPct).toBe(0);
  });

  it('keeps Echoes transparent, blocks Full Wildcards & Hinted Sets from Hint-Earners, and enforces Hint max 5 overflow (+25c & +10% dmg)', () => {
    const uniqueCards = [
      makeCard('u1', 'oval', 'red', 1, 'solid'),
      makeCard('u2', 'squiggle', 'green', 2, 'striped'),
      makeCard('u3', 'diamond', 'purple', 3, 'open'),
    ];
    const attrs4: AttributeName[] = ['shape', 'color', 'number', 'shading'];

    let run = makeRun({
      hints: LAB_MAX_HINTS, // Already at 5/5 -> next Hint MUST overflow!
      coins: 100,
      relics: ['five-star-genius', 'shading-sage', 'clean-floor', 'chameleon-crown', 'ascending-ladder'],
    });
    let fight = makeFight(LAB_ENEMIES[5], { activeAttributes: attrs4 });

    // Hinted Set does NOT advance Hint-Earners!
    const rHint = advanceBigBrainChallenges(run, fight, {
      matchedCards: uniqueCards,
      activeAttributes: attrs4,
      hinted: true,
    });
    expect(rHint.run.challengeProgress?.five_star_genius ?? 0).toBe(0);
    expect(rHint.run.challengeProgress?.shading_sage ?? 0).toBe(0);

    // Full Wildcard does NOT advance Hint-Earners!
    const rWild = advanceBigBrainChallenges(run, fight, {
      matchedCards: uniqueCards,
      activeAttributes: attrs4,
      usedFullWild: true,
    });
    expect(rWild.run.challengeProgress?.five_star_genius ?? 0).toBe(0);

    // 4 clean manual All-Different 4T Sets -> 4/5
    for (let i = 0; i < 4; i++) {
      const r = advanceBigBrainChallenges(run, fight, { matchedCards: uniqueCards, activeAttributes: attrs4 });
      run = r.run;
      fight = r.fight;
    }
    expect(run.challengeProgress?.five_star_genius).toBe(4);
    expect(run.challengeProgress?.shading_sage).toBe(4);

    // Echo Set is 100% transparent (neither advances to 5 nor breaks 4!)
    const nonUnique = [
      makeCard('n1', 'oval', 'red', 1, 'solid'),
      makeCard('n2', 'oval', 'red', 1, 'solid'),
      makeCard('n3', 'oval', 'red', 1, 'solid'),
    ];
    const rEcho = advanceBigBrainChallenges(run, fight, {
      matchedCards: nonUnique,
      activeAttributes: attrs4,
      isEcho: true,
    });
    expect(rEcho.run.challengeProgress?.five_star_genius).toBe(4);
    expect(rEcho.completions).toHaveLength(0);

    // 5th clean Set (killing foe with 0 mistakes/hints) completes Five-Star Genius, Shading Sage, AND Clean Floor -> 3 overflow Hints!
    const rFinal = advanceBigBrainChallenges(run, fight, {
      matchedCards: uniqueCards,
      activeAttributes: attrs4,
      foeDefeated: true,
    });
    expect(rFinal.run.hints).toBe(LAB_MAX_HINTS); // Capped strictly at 5!
    expect(rFinal.completions.map(c => c.challengeId)).toEqual(
      expect.arrayContaining(['five_star_genius', 'shading_sage', 'clean_floor'])
    );
    // 3 Hint overflows -> +75 coins & +30% overflow dmg + (+30% Five-Star + +20% Clean Floor) = +80% dmg!
    expect(rFinal.run.coins).toBe(100 + 3 * BIG_BRAIN_HINT_OVERFLOW_COINS);
    expect(rFinal.run.attrs.bonusMatchDmgPct).toBe(30 + 20 + 3 * BIG_BRAIN_HINT_OVERFLOW_DMG_PCT);

    // Direct helper test: 4 -> 5 grants 1 Hint; 5 -> 5 overflows +25c & +10% dmg
    const g1 = grantLabHintWithOverflow(makeRun({ hints: 4, coins: 0 }), 2);
    expect(g1.hintsGranted).toBe(1);
    expect(g1.overflowCount).toBe(1);
    expect(g1.run.hints).toBe(5);
    expect(g1.run.coins).toBe(BIG_BRAIN_HINT_OVERFLOW_COINS);
    expect(g1.run.attrs.bonusMatchDmgPct).toBe(BIG_BRAIN_HINT_OVERFLOW_DMG_PCT);
  });

  it('completes Ascending Ladder & Chameleon Crown and returns calm HUD pips', () => {
    const attrs: AttributeName[] = ['shape', 'color', 'number'];
    let run = makeRun({ hints: 2, relics: ['ascending-ladder', 'chameleon-crown'] });
    let fight = makeFight(LAB_ENEMIES[3], { activeAttributes: attrs });

    // Ascending Ladder: 1 diff -> 2 diff -> 3 diff
    const d1 = [
      makeCard('1a', 'oval', 'red', 1, 'solid'),
      makeCard('1b', 'oval', 'red', 2, 'solid'),
      makeCard('1c', 'oval', 'red', 3, 'solid'),
    ];
    const d2 = [
      makeCard('2a', 'oval', 'green', 1, 'solid'),
      makeCard('2b', 'squiggle', 'green', 2, 'solid'),
      makeCard('2c', 'diamond', 'green', 3, 'solid'),
    ];
    const d3 = [
      makeCard('3a', 'oval', 'red', 1, 'solid'),
      makeCard('3b', 'squiggle', 'green', 2, 'solid'),
      makeCard('3c', 'diamond', 'purple', 3, 'solid'),
    ];

    let lastPat = null;
    for (const cards of [d1, d2, d3]) {
      const r = advanceBigBrainChallenges(run, fight, {
        matchedCards: cards,
        activeAttributes: attrs,
        lastChameleonPattern: lastPat,
      });
      run = r.run;
      fight = r.fight;
      lastPat = r.lastChameleonPattern;
    }
    expect(run.attrs.bonusMatchDmgPct).toBe(20); // Ascending Ladder completed!
    expect(run.challengeProgress?.chameleon_crown).toBe(3); // Orange -> Blue -> Rainbow (3 distinct!)

    // Calm HUD pips for LabFightHud
    const pips = getBigBrainHudPips(run, fight);
    expect(pips).toHaveLength(2);
    const chamPip = pips.find(p => p.id === 'chameleon_crown')!;
    expect(chamPip.progress).toBe(3);
    expect(chamPip.target).toBe(6);
    expect(chamPip.earnsHint).toBe(true);
    expect(chamPip.pips).toEqual(['filled', 'filled', 'filled', 'next', 'empty', 'empty']);
    expect(LAB_BIG_BRAIN_CHALLENGES).toHaveLength(8);

    // Finish Chameleon Crown (3 more distinct patterns -> 6/6 grants +1 Hint & +40% dmg, auto-reading persisted pattern!)
    const purpleCards = [
      makeCard('p1', 'oval', 'purple', 1, 'solid'),
      makeCard('p2', 'oval', 'purple', 2, 'solid'),
      makeCard('p3', 'oval', 'purple', 3, 'solid'),
    ];
    let rDone = advanceBigBrainChallenges(run, fight, { matchedCards: purpleCards, activeAttributes: attrs, usedSingleTraitWild: true });
    rDone = advanceBigBrainChallenges(rDone.run, rDone.fight, { matchedCards: d1, activeAttributes: attrs });
    rDone = advanceBigBrainChallenges(rDone.run, rDone.fight, { matchedCards: d2, activeAttributes: attrs });
    expect(rDone.completions.map(c => c.challengeId)).toContain('chameleon_crown');
    expect(rDone.run.hints).toBe(3); // 2 -> 3!
    expect(rDone.run.attrs.bonusMatchDmgPct).toBe(40); // 20 (Ladder) + 20 (Chameleon)
  });
});

describe('bigBrainEngine: 6 Green + / Red − Crimson Dares & Standard 0-Trap Gate', () => {
  it('HARD INVARIANT: Standard offers ONLY the 3 cozy non-trap Dares; Challenging & Big Brain offer all 6', () => {
    const run = makeRun({ floor: 3 });
    const stdDares = getAvailableCrimsonDares(run, 'standard');
    expect(stdDares.map(d => d.id).sort()).toEqual(['glass_vow', 'hourglass_hoard', 'tight_box_vow']);
    expect(stdDares.every(d => !d.isTrap)).toBe(true);

    // Glass Vow excluded on Shop 5
    const stdShop5 = getAvailableCrimsonDares(makeRun({ floor: 5 }), 'standard');
    expect(stdShop5.map(d => d.id)).not.toContain('glass_vow');

    // Challenging & Big Brain expose all 6 Dares on Floor 3
    const chalDares = getAvailableCrimsonDares(run, 'challenging');
    const bbDares = getAvailableCrimsonDares(run, 'big_brain');
    expect(chalDares).toHaveLength(6);
    expect(bbDares).toHaveLength(6);
    expect(LAB_CRIMSON_DARES).toHaveLength(6);

    // Standard refuses to activate or arm any Trap Dare!
    const actBlock = activateCrimsonDare(run, 'guillotine_crown', 'standard');
    expect(actBlock.ok).toBe(false);
    const armBlock = armLethalDareTrap(makeFight(LAB_ENEMIES[2]), 'guillotine_crown', 'standard');
    expect(armBlock.armed).toBe(false);
  });

  it('enforces Hourglass Hoard 5s Sudden-Death clamp, Glass Vow Max Heart restore, Lethal Trap legal Set, Solo Instant Defeat, Co-Op personal cage & Turn-1 KO refund', () => {
    // 1. Hourglass Hoard 5s Sudden-Death clamp on first Cursed Chest match!
    const actHour = activateCrimsonDare(makeRun({ coins: 40, floor: 3 }), 'hourglass_hoard', 'standard');
    expect(actHour.ok).toBe(true);
    const fLowTime = makeFight(LAB_ENEMIES[2], { timeLeftMs: 11000 });
    const cursedCard = makeCard('hc', 'oval', 'red', 1, 'solid', { chest: 10 });
    const mHour = resolveCrimsonDareOnMatch(
      actHour.run,
      fLowTime,
      actHour.dareRuntime,
      { matchedSlots: [0, 1, 2], matchedCards: [cursedCard, fLowTime.board[1], fLowTime.board[2]] },
      'standard'
    );
    expect(mHour.suddenDeathClamped).toBe(true);
    expect(mHour.fight.timeLeftMs).toBe(HOURGLASS_SUDDEN_DEATH_FLOOR_MS); // Clamped to 5s!

    // 2. Glass Vow costs coins (never free!), drops Max Hearts to 2 and restores cleanly on floor clear!
    expect(LAB_CRIMSON_DARES.every(d => d.price > 0 && d.rarity >= 1 && d.rarity <= 4)).toBe(true);
    const actGlass = activateCrimsonDare(makeRun({ coins: 40, floor: 3, hearts: 8, maxHearts: 8 }), 'glass_vow', 'standard');
    expect(actGlass.ok).toBe(true);
    expect(actGlass.coinsSpent).toBe(22);
    expect(actGlass.run.coins).toBe(18);
    expect(actGlass.run.maxHearts).toBe(2);
    expect(actGlass.run.hearts).toBe(2);
    const clearedGlass = completeCrimsonDaresOnFloorClear(actGlass.run, actGlass.dareRuntime);
    expect(clearedGlass.restoredMaxHearts).toBe(8);
    expect(clearedGlass.run.maxHearts).toBe(8);
    expect(clearedGlass.coinBonusPctActive).toBe(35);

    // 3. Guillotine Crown (Challenging): guaranteed legal Set, locks Hints while armed, Solo Instant Defeat on miss, Co-Op personal cage!
    const actGuil = activateCrimsonDare(makeRun({ coins: 50, floor: 3 }), 'guillotine_crown', 'challenging');
    expect(actGuil.ok).toBe(true);
    expect(actGuil.coinsSpent).toBe(20);

    const fChal = makeFight(LAB_ENEMIES[2], { matches: 1, activeAttributes: ['shape', 'color'] });
    const armed = armLethalDareTrap(fChal, 'guillotine_crown', 'challenging', createMulberry32(3), null, actGuil.dareRuntime, 1000);
    expect(armed.armed).toBe(true);
    expect(armed.trapSlot).not.toBeNull();
    expect(canUseHintWithDare(armed.dareRuntime)).toBe(false); // Hints disabled while armed!

    // Verify the trapped card belongs to >= 1 legal Set on the board!
    const trapCardId = armed.fight.board[armed.trapSlot!].id;
    const allLegalSets = allSets(armed.fight.board, armed.fight.activeAttributes);
    expect(allLegalSets.some(s => s.some(c => c.id === trapCardId))).toBe(true);

    // Solo miss -> Instant Defeat!
    const soloFail = tickCrimsonDareTimers(actGuil.run, armed.fight, armed.dareRuntime, 20000, 'challenging', {
      coopMode: false,
    });
    expect(soloFail.instantDefeat).toBe(true);
    expect(soloFail.fight.status).toBe('lost');

    // Co-Op miss -> personal cage ONLY (no party wipe)!
    const coopFail = tickCrimsonDareTimers(actGuil.run, armed.fight, armed.dareRuntime, 20000, 'challenging', {
      coopMode: true,
    });
    expect(coopFail.instantDefeat).toBe(false);
    expect(coopFail.caged).toBe(true);
    expect(coopFail.fight.caged).toBe(true);
    expect(coopFail.fight.status).toBe('playing');

    // Turn-1 KO before Trap arms -> refunds 20¢!
    const actSnare = activateCrimsonDare(makeRun({ coins: 50, floor: 3 }), 'clockwork_snare', 'challenging');
    expect(actSnare.run.coins).toBe(30);
    const turn1Clear = completeCrimsonDaresOnFloorClear(actSnare.run, actSnare.dareRuntime);
    expect(turn1Clear.refundedCoins).toBe(20);
    expect(turn1Clear.run.coins).toBe(50);

    // Big Brain Twin-Snare: requires 2 sequential defuses and awards boosted +70% climb damage!
    const actBB = activateCrimsonDare(makeRun({ coins: 50, floor: 3 }), 'guillotine_crown', 'big_brain');
    const armBB = armLethalDareTrap(
      makeFight(LAB_ENEMIES[2], { matches: 1, activeAttributes: ['shape', 'color', 'number'] }),
      'guillotine_crown',
      'big_brain',
      createMulberry32(11),
      null,
      actBB.dareRuntime,
      1000
    );
    expect(armBB.dareRuntime.lethalTrap?.defusesRequired).toBe(2);
    const trapSlot1 = armBB.trapSlot!;
    const defuse1 = resolveCrimsonDareOnMatch(
      actBB.run,
      armBB.fight,
      armBB.dareRuntime,
      { matchedSlots: [trapSlot1], matchedCards: [armBB.fight.board[trapSlot1]] },
      'big_brain',
      createMulberry32(12)
    );
    expect(defuse1.trapsDefused).toHaveLength(0);
    expect(defuse1.dareRuntime.lethalTrap?.defusesCompleted).toBe(1);
    const trapSlot2 = defuse1.dareRuntime.lethalTrap!.slot;
    const defuse2 = resolveCrimsonDareOnMatch(
      defuse1.run,
      defuse1.fight,
      defuse1.dareRuntime,
      { matchedSlots: [trapSlot2], matchedCards: [defuse1.fight.board[trapSlot2]] },
      'big_brain',
      createMulberry32(13)
    );
    expect(defuse2.trapsDefused).toEqual(['guillotine_crown']);
    expect(defuse2.bonusDmgPctGranted).toBe(45);
    expect(canUseHintWithDare(defuse2.dareRuntime)).toBe(true);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. COMPOSABLE WEAPON × WEAPON UNION ENGINE TESTS (`36 + 24 = 60` & ALL `666`)
// ═════════════════════════════════════════════════════════════════════════════

describe('unions: 36 Self-Fuses, 24 Iconic Cross-Unions & ALL 666 Composable Unions', () => {
  it('defaults Phase 1 toggle to false (60 curated: 36 Self + 24 Iconic) and generates all 666 unique pairs', () => {
    expect(ENABLE_ALL_666_UNIONS).toBe(false);
    expect(LAB_WEAPONS).toHaveLength(36);
    expect(LAB_SELF_UNIONS).toHaveLength(36);
    expect(LAB_ICONIC_CROSS_UNIONS).toHaveLength(24);
    expect(LAB_WEAPON_UNIONS).toHaveLength(24);
    expect(getPhase1Unions()).toHaveLength(60);

    const all666 = getAll666Unions();
    expect(all666).toHaveLength(666); // C(36,2) + 36 = 630 + 36 = 666!
    const uniquePairKeys = new Set(all666.map(u => u.pairKey));
    expect(uniquePairKeys.size).toBe(666);

    // Order-independence check: compose(A, B) === compose(B, A)
    const ab = composeAnyWeaponUnion('blast-powder', 'prismatic-ray')!;
    const ba = composeAnyWeaponUnion('prismatic-ray', 'blast-powder')!;
    expect(ab.id).toBe(ba.id);
    expect(ab.name).toBe('Nova Cannon');

    const compAB = composeAnyWeaponUnion('war-drum', 'bonsai-sapling')!;
    const compBA = composeAnyWeaponUnion('bonsai-sapling', 'war-drum')!;
    expect(compAB.id).toBe(compBA.id);
    expect(compAB.desc).toBe(compBA.desc);
  });

  it('ALL 666 Unions pass Mom-copy lint (<=12 words, <=20 for the named ones, ZERO banned words, acyclic loop-free guard!)', () => {
    const report = lintAll666Unions();
    expect(report.totalChecked).toBe(666);
    expect(report.issues).toEqual([]);

    // Sanity check: linter catches banned words & >12w copy if injected
    const badUnion = {
      ...LAB_SELF_UNIONS[0],
      desc: 'Deals compound dmg with dimension proc mult evo and way too many extra words here, more than any card could ever hold.',
    };
    const badIssues = lintUnionCopy(badUnion);
    expect(badIssues.length).toBeGreaterThanOrEqual(2);
  });

  it('enforces Self-Fuse (30c, no evo), Cross-Fuse (40c, >=1 evo), 2->1 slot freed, hard cap 1 union/slot, & evolution preservation', () => {
    const slotRay1: LabWeaponSlot = { uid: 'u1', id: 'prismatic-ray' };
    const slotRay2: LabWeaponSlot = { uid: 'u2', id: 'prismatic-ray' };
    const slotBlast: LabWeaponSlot = { uid: 'u3', id: 'blast-powder', evolvedBranch: 'B' };
    const slotDrum: LabWeaponSlot = { uid: 'u4', id: 'war-drum' };

    // Self-Fuse works WITHOUT evolution!
    const selfCheck = canFuseWeaponSlots(slotRay1, slotRay2);
    expect(selfCheck.ok).toBe(true);
    expect(selfCheck.isSelfFuse).toBe(true);
    expect(selfCheck.fee).toBe(LAB_SELF_FUSE_FEE);

    // Cross-Fuse requires >= 1 evolved parent!
    const noEvoCross = canFuseWeaponSlots(slotRay1, { uid: 'u3b', id: 'blast-powder' });
    expect(noEvoCross.ok).toBe(false);

    // Iconic Cross-Fuse (Blast Powder + Prismatic Ray = Nova Cannon) passes in Phase 1!
    const iconicCross = canFuseWeaponSlots(slotRay1, slotBlast);
    expect(iconicCross.ok).toBe(true);
    expect(iconicCross.fee).toBe(LAB_CROSS_FUSE_FEE);
    expect(iconicCross.union?.name).toBe('Nova Cannon');

    // Non-iconic Cross-Fuse blocked in Phase 1 (allowAll666=false), unlocked in Phase 3 (allowAll666=true)!
    expect(canFuseWeaponSlots(slotBlast, slotDrum, false).ok).toBe(false);
    expect(canFuseWeaponSlots(slotBlast, slotDrum, true).ok).toBe(true);

    // Preview shows 1 slot freed & preserved evolution branch!
    const preview = getUnionPreview(slotRay1, slotBlast);
    expect(preview?.slotsFreed).toBe(1);
    expect(preview?.preservedEvolutions).toEqual(['B']);

    // Fuse execution: 3 slots -> 2 slots, deducts 40c, preserves Branch B evolution!
    const run = makeRun({
      coins: 100,
      weapons: ['prismatic-ray', 'blast-powder', 'war-drum'],
      weaponSlots: [slotRay1, slotBlast, slotDrum],
      evolvedWeapons: ['blast-powder'],
      evolvedBranches: { 'blast-powder': 'B' },
    });
    const fused = fuseWeaponSlots(run, 'u1', 'u3');
    expect(fused.ok).toBe(true);
    expect(fused.slotsFreed).toBe(1);
    expect(fused.coinsSpent).toBe(LAB_CROSS_FUSE_FEE);
    expect(fused.run.coins).toBe(60);
    expect(fused.run.weaponSlots).toHaveLength(2);
    expect(fused.fusedSlot?.unionName).toBe('Nova Cannon');
    expect(fused.fusedSlot?.evolvedBranch).toBe('B');

    // Hard cap: already-fused slot CANNOT fuse again!
    const doubleFuse = canFuseWeaponSlots(fused.fusedSlot!, slotDrum, true);
    expect(doubleFuse.ok).toBe(false);
  });

  it('supports full-belt Buy & Fuse (including Panda 3-slot full belt!)', () => {
    const pandaRun = makeRun({
      fighter: 'Panda',
      maxWeapons: 3,
      coins: 100,
      weapons: ['trash-compactor', 'blast-powder', 'prismatic-ray'],
      weaponSlots: [
        { uid: 'p1', id: 'trash-compactor' },
        { uid: 'p2', id: 'blast-powder', evolvedBranch: 'A' },
        { uid: 'p3', id: 'prismatic-ray' },
      ],
      evolvedWeapons: ['blast-powder'],
    });

    // Offering `blast-powder` on Panda's full 3/3 belt -> eligible for Self-Fuse (Siege Mortar) AND Cross-Fuse (Nova Cannon)!
    const baf = canBuyAndFuse(pandaRun, 'blast-powder', 14);
    expect(baf.isBeltFull).toBe(true);
    expect(baf.maxWeapons).toBe(3);
    expect(baf.eligible).toBe(true);
    expect(baf.matches.map(m => m.union.name)).toEqual(
      expect.arrayContaining(['Siege Mortar', 'Nova Cannon'])
    );
    expect(baf.matches.every(m => m.canAfford)).toBe(true);
  });
});
