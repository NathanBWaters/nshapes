/**
 * PBT 2.0 — Enemies, Bosses, Campaign Levels, Starfall Summit, Prism Deck & Co-Op Protocol Suite.
 *
 * Ruthlessly property-tests four major NShapes game surfaces outside solo sandbox combat:
 *  1. ALL Campaign Levels (`LEVELS` + `PRACTICE_LEVELS`), ALL registered enemies & bosses
 *     (`getEnemyNames()` + 3-phase `The Hydra`), enemy `pointsMultiplier` deduplication,
 *     Set-Parrying & Stagger state machine, and Multi-Wave transition laws.
 *  2. Starfall Summit (`src/spire/`): Ascension 0..20 × all 14 fighters, branching DAG map
 *     generation, combat/reward/shop/campfire/treasure/event state transitions, Starforge &
 *     Resonance scaling ceilings, Glass Cannon (`lockOneHp`) enforcement, and JSON save/load
 *     round-trip + malformed-payload hydration safety.
 *  3. Prism Deck (`src/prism/`): deadlock-free dealt boards across all 5 starter decks & 7
 *     daily mutators, randomized multi-round play/discard/spell/shop loops, all 32 Charms ×
 *     10 Boss Blinds × 7 Editions scoring & determinism, and save/load + backup code round-trip.
 *  4. Online Co-Op (`src/coop/` + `COOP_*` combat reducer + `coopHelpers.ts`): valid wire
 *     message round-trips, adversarial/malformed payload safety, shared-boss HP monotonicity &
 *     finite non-negative clamping, Quick-Gift / Golden Cage / revive state machine, Summit
 *     co-op helpers, and `CoopClient` WebSocket stream resilience.
 */
import * as fc from 'fast-check';
import type { CharacterName } from '@/types';
import type { LevelDef, ParryRequirement, ParryState, RunState } from '@/adventure/types';
import { BASE_RULES } from '@/adventure/data/rules';
import { foeDisplay } from '@/adventure/data/foes';
import { PARRY_RULES, resolveParrySpec } from '@/adventure/data/parry';
import { boardHasCounterSet, parryStaggerMultiplier } from '@/adventure/engine/parry';
import { effectiveScalingRate, totalCompoundingFightMult } from '@/adventure/engine/fight';
import { createNewSave } from '@/adventure/progress';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import {
  applyEnemyStatModifiers,
  createEnemy,
  getEnemyNames,
  isEnemyRegistered,
} from '@/utils/enemyFactory';
import {
  ALL_FIGHTER_NAMES,
  ALL_LEVELS,
  LEVELS,
  arbFighterName,
  arbPbtStepSequence,
  arbSeed,
  assertCoreRunInvariants,
  canMatchLockedCurse,
  createRng,
  createRun,
  findInvalidTriple,
  findValidSets,
  getLevel,
  hasAnySet,
  isGlassCannonNode,
  pbtParams,
  playFightSequence,
  playValidMatchDetailed,
  runReducer,
  setMatchesCounter,
  skillTreeOf,
  startPbtFight,
} from './harness';
import { exclusiveConflictFor } from '@/adventure/data/skillTrees';
import { expectedSpireEncounterBudget } from '@/spire/data/encounters';
import {
  MAX_ASCENSION,
  ascensionModifiers,
} from '@/spire/data/ascensions';
import { SUMMIT_DAILY_MUTATORS, type SummitDailyMutatorId } from '@/adventure/dailySeed';
import { SPIRE_EVENTS, getSpireEvent } from '@/spire/data/events';
import { generateActMap, reachableNodeIds } from '@/spire/engine/mapGen';
import {
  MAX_SHOP_LOCKS,
  MAX_SUMMIT_WEAPONS,
  advanceToNextAct,
  campfireForge,
  campfireMeditate,
  campfireRest,
  cancelSpirePreview,
  chooseEventOption,
  claimRewardEvolution,
  claimRewardPassive,
  claimRewardSkillNode,
  claimRewardWeapon,
  claimTreasure,
  clampSpireRunHearts,
  completeSpireBattle,
  computeSummitInterest,
  createSpireRun,
  enterEndlessSpire,
  finishSpireRewards,
  hasSpireOneHpLock,
  leaveCampfire,
  leaveEvent,
  leaveShop,
  leaveTreasure,
  maxSpireUpgradeTier,
  rerollRewardEvolutions,
  rerollRewardWeapons,
  resolveEventPendingForge,
  resolveEventPendingSkill,
  resolveEventPendingWeapon,
  rollSkillNodeOptions,
  selectSpireNode,
  shopBuyEvoTome,
  shopBuyHeal,
  shopBuyUpgrade,
  shopBuyWeapon,
  shopForgeWeapon,
  shopReroll,
  shopSellWeapon,
  shopToggleLock,
  skipEventPendingWeapon,
  skipRewardEvolution,
  skipRewardPassive,
  skipRewardSkillNode,
  skipRewardWeapon,
  starforgeSpireWeapon,
  startSpireEncounter,
  summitInterestCap,
} from '@/spire/engine/runState';
import {
  SPIRE_FIGHT_FEATURES,
  computeSpireSummitScaling,
  spireEncounterToLevel,
  spireRunOverrides,
  spireRunToVirtualSave,
} from '@/spire/engine/bridge';
import {
  hydrateSpireMeta,
  hydrateSpireRun,
  loadSpireRun,
  resetSpireStorage,
  writeSpireRun,
} from '@/spire/save';
import type { SpireActMap, SpireNodeKind, SpireRun, SpireShopUpgradeKind } from '@/spire/types';
import {
  BOSS_BLINDS,
  CHARMS,
  EDITIONS,
  SPELLS,
  STARTER_DECKS,
  abandonRun,
  buyShopCharm,
  buySpell,
  buyStarChart,
  buyVoucher,
  cashOutToShop,
  castSpell,
  continueEndless,
  createInitialPrismMeta,
  createRun as createPrismRun,
  decodeSaveBackup,
  discardSelected,
  encodeSaveBackup,
  findAllSetsOnBoard,
  hasAnySetOnBoard,
  leaveShop as leavePrismShop,
  loadPrismRun,
  playSelectedSet,
  previewSelection,
  reorderCharm,
  rerollShop as rerollPrismShop,
  resetPrismStorage,
  scoreSet,
  selectBlind,
  sellCharm,
  skipBlind,
  toggleCard,
  writePrismRun,
  type BossBlindId,
  type CardEdition,
  type OwnedCharm,
  type PrismRun,
  type StarterDeckId,
} from '@/prism';
import {
  COOP_CODE_ALPHABET,
  COOP_COSMETIC_SLOTS,
  COOP_EMOTE_KINDS,
  COOP_EYE_STYLE_IDS,
  COOP_FIGHTER_NAMES,
  COOP_GIFT_KINDS,
  COOP_MAX_BOSS_HP,
  COOP_MAX_SINGLE_HIT_DAMAGE,
  COOP_NODE_KINDS,
  COOP_PARRY_PHASES,
  COOP_PHASES,
  COOP_SYNERGY_ATTR_IDS,
  COOP_THEME_PACK_IDS,
  createEmptySynergyCounters,
  generateRoomCode,
  isStrictRoomCode,
  normalizeRoomCode,
  parseClientMessage,
  parseCreateRoomResponse,
  parsePlayerHighlightStats,
  parseServerMessage,
  parseWardrobeLoadout,
  type CoopClientMessage,
  type CoopRoomSnapshot,
  type CoopServerMessage,
} from '@/coop/protocol';
import { normalizeCoopServerBase, resolveCoopServerConfig } from '@/coop/config';
import { CoopClient, type CoopWebSocketLike } from '@/coop/client';
import {
  applyCoopCampfireDuoForge,
  applyCoopCampfireHealAlly,
  applyCoopReceivedDuoForgeSpark,
  applyCoopReceivedHeal,
  applyCoopReceivedWeaponGift,
  applyCoopShopGiftHeal,
  applyCoopShopGiftWeapon,
  evaluateMapVoteConsensus,
  evaluateReadyBarrier,
} from '@/spire/engine/coopHelpers';
import { __setAppActiveForTests } from '@/utils/appLifecycle';

// ─── Shared Helpers & Registries ────────────────────────────────────────────

const ALL_REGISTERED_ENEMY_NAMES: readonly string[] = getEnemyNames();
const ALL_HYDRA_KEYS = ['The Hydra#1', 'The Hydra#2', 'The Hydra#3'] as const;
const ALL_FOE_KEYS: readonly string[] = [...ALL_REGISTERED_ENEMY_NAMES, ...ALL_HYDRA_KEYS];

const MULTI_WAVE_LEVELS: readonly LevelDef[] = LEVELS.filter(l => l.foes.length > 1);
const PARRY_LEVELS: readonly LevelDef[] = LEVELS.filter(l => resolveParrySpec(l, l.foes[0]) !== null);

const VALID_SPIRE_NODE_KINDS: ReadonlySet<SpireNodeKind> = new Set([
  'skirmish',
  'elite',
  'shop',
  'campfire',
  'event',
  'treasure',
  'boss',
]);

const ALL_SUMMIT_DAILY_MUTATOR_IDS: readonly SummitDailyMutatorId[] = SUMMIT_DAILY_MUTATORS.map(m => m.id);
const ALL_PRISM_DECK_IDS: readonly StarterDeckId[] = STARTER_DECKS.map(d => d.id);
const ALL_PRISM_BOSS_IDS: readonly BossBlindId[] = BOSS_BLINDS.map(b => b.id);
const ALL_PRISM_EDITION_IDS: readonly CardEdition[] = Object.keys(EDITIONS) as CardEdition[];

const makeEnemyProbeLevel = (enemyKey: string, opts?: { hp?: number; timer?: number; hearts?: number }): LevelDef => {
  const base = getLevel('2-1');
  return {
    ...base,
    id: `pbt-enemy-${enemyKey}`,
    name: `PBT ${enemyKey}`,
    rules: {
      attributes: ['shape', 'color', 'number'],
      boardSize: 12,
      timer: opts?.timer ?? 90,
      hearts: opts?.hearts ?? 6,
      sandbox: false,
    },
    foes: [
      {
        enemy: enemyKey,
        hp: opts?.hp ?? 500,
      },
    ],
  };
};

const assertSpireRunInvariants = (run: SpireRun, context: string): void => {
  expect(Number.isFinite(run.seed)).toBe(true);
  expect(Number.isFinite(run.rngState)).toBe(true);
  expect(Number.isFinite(run.coins)).toBe(true);
  expect(run.coins).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(run.hearts)).toBe(true);
  expect(Number.isFinite(run.maxHearts)).toBe(true);
  expect(run.maxHearts).toBeGreaterThanOrEqual(1);
  expect(run.hearts).toBeGreaterThanOrEqual(0);
  expect(run.hearts).toBeLessThanOrEqual(run.maxHearts);
  expect(run.ascension).toBeGreaterThanOrEqual(0);
  expect(run.ascension).toBeLessThanOrEqual(MAX_ASCENSION);
  expect(run.act).toBeGreaterThanOrEqual(1);
  expect(run.floor).toBeGreaterThanOrEqual(0);
  expect(run.weapons.length).toBeLessThanOrEqual(MAX_SUMMIT_WEAPONS);
  expect(new Set(run.weapons).size).toBe(run.weapons.length);

  for (const wid of run.weapons) {
    const lv = run.weaponLevels[wid];
    expect(Number.isFinite(lv)).toBe(true);
    expect(lv).toBeGreaterThanOrEqual(1);
    expect(lv).toBeLessThanOrEqual(MAX_WEAPON_LEVEL);
  }
  for (const [wid, stacks] of Object.entries(run.weaponStarforge ?? {})) {
    expect(Number.isFinite(stacks)).toBe(true);
    expect(stacks).toBeGreaterThanOrEqual(0);
    if (stacks > 0) {
      expect(run.weapons).toContain(wid);
    }
  }
  for (const [uid, tier] of Object.entries(run.upgrades ?? {})) {
    expect(Number.isFinite(tier)).toBe(true);
    expect(tier).toBeGreaterThanOrEqual(0);
    const maxT = maxSpireUpgradeTier(uid as SpireShopUpgradeKind);
    if (Number.isFinite(maxT) && maxT > 0) {
      expect(tier).toBeLessThanOrEqual(maxT);
    }
  }
  if (run.summitScalingRateMult !== undefined) {
    expect(Number.isFinite(run.summitScalingRateMult)).toBe(true);
    expect(run.summitScalingRateMult).toBeGreaterThanOrEqual(1);
  }
  if (run.summitResonanceMult !== undefined) {
    expect(Number.isFinite(run.summitResonanceMult)).toBe(true);
    expect(run.summitResonanceMult).toBeGreaterThanOrEqual(1);
  }
  if (run.summitSlotPower !== undefined) {
    expect(Number.isFinite(run.summitSlotPower)).toBe(true);
    expect(run.summitSlotPower).toBeGreaterThanOrEqual(0);
  }
  if (hasSpireOneHpLock(run)) {
    if (run.maxHearts !== 1 || run.hearts > 1) {
      throw new Error(
        `[Spire 1-HP lock violated @ ${context}] fighter=${run.fighter} phase=${run.phase} hearts=${run.hearts}/${run.maxHearts}`
      );
    }
  }
  const seenSkills: string[] = [];
  for (const nodeId of run.skillNodes) {
    const conflict = exclusiveConflictFor(seenSkills, nodeId);
    if (conflict) {
      throw new Error(
        `[Spire skill exclusivity violated @ ${context}] fighter=${run.fighter} holds both ${conflict.id} and ${nodeId}`
      );
    }
    seenSkills.push(nodeId);
  }
};

const assertSpireMapInvariants = (map: SpireActMap): void => {
  expect(map.nodes.length).toBeGreaterThanOrEqual(4);
  const byId = new Map(map.nodes.map(n => [n.id, n]));
  expect(byId.size).toBe(map.nodes.length);

  const row0 = map.nodes.filter(n => n.row === 0);
  const bossNodes = map.nodes.filter(n => n.kind === 'boss');
  expect(row0.length).toBe(map.cols);
  expect(bossNodes.length).toBe(1);
  const boss = bossNodes[0];
  expect(boss.row).toBe(map.rows - 1);
  expect(boss.next).toEqual([]);

  const seenEnemyNames = new Set<string>();
  const seenEventIds = new Set<string>();

  for (const node of map.nodes) {
    expect(VALID_SPIRE_NODE_KINDS.has(node.kind)).toBe(true);
    expect(node.row).toBeGreaterThanOrEqual(0);
    expect(node.row).toBeLessThan(map.rows);
    expect(node.col).toBeGreaterThanOrEqual(0);
    expect(node.col).toBeLessThan(map.cols);

    // DAG law: every edge strictly advances by +1 row to a valid node (no cycles/self-loops/skips)
    for (const targetId of node.next) {
      expect(targetId).not.toBe(node.id);
      const target = byId.get(targetId);
      expect(target).toBeDefined();
      expect(target!.row).toBe(node.row + 1);
    }

    if (node.kind === 'skirmish' || node.kind === 'elite' || node.kind === 'boss') {
      expect(node.encounter).toBeDefined();
      expect(node.encounter!.foes.length).toBeGreaterThanOrEqual(1);
      for (const f of node.encounter!.foes) {
        expect(Number.isFinite(f.hp)).toBe(true);
        expect(f.hp).toBeGreaterThan(0);
      }
      expect(seenEnemyNames.has(node.encounter!.name)).toBe(false);
      seenEnemyNames.add(node.encounter!.name);
    }
    if (node.kind === 'event') {
      expect(typeof node.eventId).toBe('string');
      expect(seenEventIds.has(node.eventId!)).toBe(false);
      seenEventIds.add(node.eventId!);
    }
  }

  // Forward reachability from row 0: every node in the Act map is reachable from start
  const reachableFromStart = new Set<string>();
  const q: string[] = row0.map(n => n.id);
  while (q.length > 0) {
    const id = q.shift()!;
    if (reachableFromStart.has(id)) continue;
    reachableFromStart.add(id);
    const n = byId.get(id)!;
    for (const nxt of n.next) q.push(nxt);
  }
  expect(reachableFromStart.size).toBe(map.nodes.length);

  // Every node can reach the Act Boss (reverse reachability from boss)
  const canReachBoss = new Set<string>([boss.id]);
  for (let r = map.rows - 2; r >= 0; r--) {
    for (const n of map.nodes.filter(x => x.row === r)) {
      if (n.next.some(id => canReachBoss.has(id))) {
        canReachBoss.add(n.id);
      }
    }
  }
  expect(canReachBoss.size).toBe(map.nodes.length);
};

const assertPrismRunInvariants = (run: PrismRun, context: string): void => {
  expect(Number.isFinite(run.gold)).toBe(true);
  expect(run.gold).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(run.blindScore)).toBe(true);
  expect(run.blindScore).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(run.blindTarget)).toBe(true);
  expect(run.blindTarget).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(run.handsLeft)).toBe(true);
  expect(run.handsLeft).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(run.discardsLeft)).toBe(true);
  expect(run.discardsLeft).toBeGreaterThanOrEqual(0);
  expect(run.ante).toBeGreaterThanOrEqual(1);
  expect(run.charms.length).toBeLessThanOrEqual(run.maxCharms);
  expect(run.spells.length).toBeLessThanOrEqual(run.maxSpells);
  expect(Number.isFinite(run.stats.totalScore)).toBe(true);
  expect(run.stats.totalScore).toBeGreaterThanOrEqual(0);
  expect(Number.isFinite(run.stats.bestSingleSet)).toBe(true);
  expect(run.stats.bestSingleSet).toBeGreaterThanOrEqual(0);

  // Zero duplicate IDs on board
  const boardIds = new Set(run.board.map(c => c.id));
  if (boardIds.size !== run.board.length) {
    throw new Error(`[Prism invariant @ ${context}] Duplicate card IDs on board`);
  }
  const deckIds = new Set(run.deck.map(c => c.id));
  if (deckIds.size !== run.deck.length) {
    throw new Error(`[Prism invariant @ ${context}] Duplicate card IDs in deck`);
  }

  // While actively playing, board must contain >= 1 valid Set (no deadlock)
  if (run.phase === 'playing' && run.board.length >= 3) {
    if (!hasAnySetOnBoard(run.board)) {
      throw new Error(
        `[Prism invariant @ ${context}] Deadlock: 0 valid Sets on board (len=${run.board.length}, ante=${run.ante}, boss=${run.activeBossId ?? 'none'})`
      );
    }
  }
};

class MockCoopWebSocket implements CoopWebSocketLike {
  readonly url: string;
  readyState = 0;
  sent: string[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string; wasClean?: boolean }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  constructor(url: string) {
    this.url = url;
  }
  send(data: string): void {
    this.sent.push(data);
  }
  close(): void {
    this.readyState = 3;
  }
  simulateOpen(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
  simulateMessage(payload: unknown): void {
    const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
    this.onmessage?.({ data });
  }
}

const makeCoopRoomSnapshot = (overrides: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot => ({
  code: 'K7NP',
  phase: 'fight',
  createdAt: 1000,
  updatedAt: 1000,
  seed: 4242,
  ascension: 0,
  themePacks: ['pyro_blasts', 'webs_echoes'],
  act: 1,
  floor: 1,
  currentNodeId: 'a1-r0-c0',
  players: [
    {
      playerId: 'p1',
      role: 'host',
      name: 'Tabby',
      fighter: 'Orange Tabby',
      ready: true,
      connected: true,
      lastSeenAt: 1000,
      hearts: 5,
      maxHearts: 5,
      combo: 0,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      votedNodeId: null,
      phaseReady: false,
    },
    {
      playerId: 'p2',
      role: 'guest',
      name: 'Fox',
      fighter: 'Sly Fox',
      ready: true,
      connected: true,
      lastSeenAt: 1000,
      hearts: 5,
      maxHearts: 5,
      combo: 0,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 3,
      votedNodeId: null,
      phaseReady: false,
    },
  ],
  mapVotes: { p1: null, p2: null },
  phaseReady: { p1: false, p2: false },
  fight: {
    fightId: 'fight-1',
    nodeId: 'a1-r0-c0',
    foeName: 'Iron Shell',
    bossHp: 1000,
    bossMaxHp: 1000,
    waveIndex: 0,
    totalWaves: 1,
    startedAt: 1000,
    timerSec: 90,
    timerRemainingMs: 90_000,
    timerUpdatedAt: 1000,
    serverNow: 1000,
    parryPhase: 'calm',
    parryMsLeft: 8000,
    parryDurationMs: 8000,
    parryStallsUsed: 0,
    boardHasCounter: { p1: true, p2: true },
    fairnessStalled: false,
    synergy: createEmptySynergyCounters(),
    damageByPlayer: { p1: 0, p2: 0 },
    setsByPlayer: { p1: 0, p2: 0 },
    totalParries: 0,
    outcome: 'active',
  },
  seq: 1,
  ...overrides,
});

afterEach(() => {
  resetSpireStorage();
  resetPrismStorage();
  __setAppActiveForTests(true);
});

// ═════════════════════════════════════════════════════════════════════════════
// 1. ALL CAMPAIGN LEVELS, ENEMIES, BOSSES, PARRY & MULTI-WAVE LAWS
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 2.0 — Campaign Levels, Enemies, Bosses, Parry & Multi-Wave Laws', () => {
  it('sweeps EVERY campaign + practice level under randomized combat while preserving all core run invariants', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(50);

    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        arbPbtStepSequence(5, 8),
        (baseSeed, baseFighter, steps) => {
          // Sweep every single level in ALL_LEVELS deterministically per seed so 100% of campaign
          // levels are exercised on even a minimal run, while varying fighter/seed across runs.
          for (let i = 0; i < ALL_LEVELS.length; i++) {
            const level = ALL_LEVELS[i];
            const fighter = ALL_FIGHTER_NAMES[(ALL_FIGHTER_NAMES.indexOf(baseFighter) + i) % ALL_FIGHTER_NAMES.length];
            const seed = ((baseSeed + i * 7919) >>> 0) || 1;
            const initial = startPbtFight({
              levelId: level.id,
              fighter,
              seed,
              weapons: level.rules.noGear ? [] : [{ id: 'blast-powder', level: 2 }, { id: 'pinata', level: 1 }],
            });
            assertCoreRunInvariants(initial, undefined, { context: `level-init:${level.id}` });
            const res = playFightSequence(initial, steps, {
              autoNextWave: true,
              checkInvariants: true,
            });
            assertCoreRunInvariants(res.finalState, undefined, { context: `level-end:${level.id}` });
          }
        }
      ),
      pbtParams({ numRuns: 3 })
    );
  });

  it('sweeps EVERY registered enemy and all 3 Hydra heads under ticks, matches, mistakes & card draws without deadlock or NaN', () => {
    expect(ALL_REGISTERED_ENEMY_NAMES.length).toBeGreaterThanOrEqual(45);

    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        fc.array(
          fc.oneof(
            { weight: 4, arbitrary: fc.constant<'match'>('match') },
            { weight: 4, arbitrary: fc.constant<'tick'>('tick') },
            { weight: 1, arbitrary: fc.constant<'mistake'>('mistake') }
          ),
          { minLength: 6, maxLength: 10 }
        ),
        (baseSeed, baseFighter, actionKinds) => {
          for (let i = 0; i < ALL_FOE_KEYS.length; i++) {
            const enemyKey = ALL_FOE_KEYS[i];
            const seed = ((baseSeed + i * 2654435761) >>> 0) || 1;
            const fighter = ALL_FIGHTER_NAMES[(ALL_FIGHTER_NAMES.indexOf(baseFighter) + i) % ALL_FIGHTER_NAMES.length];

            // Verify foe factory metadata & deterministic stat/UI modifiers
            const meta = foeDisplay({ enemy: enemyKey, hp: 400 });
            expect(meta.name.length).toBeGreaterThan(0);
            expect(meta.tier).toBeGreaterThanOrEqual(1);
            if (!enemyKey.startsWith('The Hydra#')) {
              expect(isEnemyRegistered(enemyKey)).toBe(true);
              const eA = createEnemy(enemyKey, createRng(seed).next);
              const eB = createEnemy(enemyKey, createRng(seed).next);
              expect(eA.name).toBe(eB.name);
              expect(eA.getStatModifiers()).toEqual(eB.getStatModifiers());
              const modified = applyEnemyStatModifiers(
                {
                  fireSpreadChance: 30,
                  explosionChance: 30,
                  laserChance: 30,
                  hintGainChance: 30,
                  graceGainChance: 30,
                  timeGainChance: 30,
                  healingChance: 30,
                } as Parameters<typeof applyEnemyStatModifiers>[0],
                eA
              );
              for (const v of Object.values(modified)) {
                if (typeof v === 'number') {
                  expect(Number.isFinite(v)).toBe(true);
                  expect(v).toBeGreaterThanOrEqual(0);
                }
              }
            }

            // Full combat loop against this enemy
            const level = makeEnemyProbeLevel(enemyKey, { hp: 600, timer: 120, hearts: 8 });
            const save = { ...createNewSave(), selectedFighter: fighter };
            let s = createRun(level, save, { seed });
            assertCoreRunInvariants(s, undefined, { context: `enemy-init:${enemyKey}` });

            for (let k = 0; k < actionKinds.length; k++) {
              if (s.status !== 'playing') break;
              const prev = s;
              const act = actionKinds[k];
              if (act === 'tick') {
                // Multi-second ticks force inactivity/bomb/removal/shuffle/attribute-change/tentacle hooks to fire
                s = runReducer(s, { type: 'TICK', ms: 6000 });
                s = runReducer(s, { type: 'TICK', ms: 6000 });
              } else if (act === 'match') {
                const res = playValidMatchDetailed(s, k, { resolveWeapons: true });
                s = res.state;
              } else {
                const bad = findInvalidTriple(s, { index: k });
                if (bad) {
                  const after = runReducer(s, { type: 'INVALID', cards: bad });
                  s = after.replacing.length > 0
                    ? runReducer(after, { type: 'REPLACE', ids: [...after.replacing] })
                    : after;
                }
              }
              assertCoreRunInvariants(s, prev, { context: `enemy-step:${enemyKey}#${k}:${act}` });
            }
          }
        }
      ),
      pbtParams({ numRuns: 2 })
    );
  });

  it('enforces enemy pointsMultiplier deduplication law: static PointsMultiplierEffect NEVER squares into m²', () => {
    const multEnemies = ALL_REGISTERED_ENEMY_NAMES.filter(name => {
      const e = createEnemy(name, createRng(1).next);
      const sm = e.getStatModifiers().pointsMultiplier;
      return typeof sm === 'number' && sm !== 1;
    });
    expect(multEnemies.length).toBeGreaterThanOrEqual(7);

    fc.assert(
      fc.property(
        fc.constantFrom(...multEnemies),
        arbSeed,
        fc.integer({ min: 0, max: 15 }),
        (enemyName, seed, setIndex) => {
          const probe = createEnemy(enemyName, createRng(seed).next);
          const expectedMult = probe.getStatModifiers().pointsMultiplier!;
          expect(expectedMult).toBeGreaterThan(1);

          // Use a clean bare fighter with no weapons/skills/damage-multiplying passives on first Set
          // (Orange Tabby's passive adds +flat/heat, zero standing multiplier on Set 1 with non-rainbow/same-color?
          // Better: inspect `lastSetIgnition.math.multItems` & compare against baseline Dummy enemy on identical board!)
          const enemyLevel = makeEnemyProbeLevel(enemyName, { hp: 2000, timer: 120, hearts: 6 });
          const dummyLevel: LevelDef = {
            ...enemyLevel,
            id: `pbt-dummy-${enemyName}`,
            foes: [{ name: 'Clean Dummy', icon: 'lorc/crossed-swords', hp: 2000 }],
          };
          const save = { ...createNewSave(), selectedFighter: 'Sly Fox' as CharacterName, charms: [] };

          const sEnemy0 = createRun(enemyLevel, save, { seed, features: new Set(['hearts']) });
          const sDummy0 = createRun(dummyLevel, save, { seed, features: new Set(['hearts']) });

          const enemySets = findValidSets(sEnemy0);
          expect(enemySets.length).toBeGreaterThan(0);
          const picked = enemySets[setIndex % enemySets.length];

          // Match the exact same triple on both runs if cards match, otherwise verify directly from enemy ignition math
          const sEnemy1 = playValidMatchDetailed(sEnemy0, setIndex, { resolveWeapons: true }).state;
          expect(sEnemy1.lastSetIgnition).not.toBeNull();
          const math = sEnemy1.lastSetIgnition!.math;

          // Static PointsMultiplierEffect returns `m` from BOTH `onValidMatch` AND `getStatModifiers`.
          // Deduplication law: enemy multiplier contribution must be `m`, NEVER `m * m`!
          const foeMultItems = (math.multItems ?? []).filter(
            it => it.label.toLowerCase().includes(enemyName.toLowerCase()) || it.note?.toLowerCase().includes('foe') || it.amount === expectedMult || Math.abs(it.amount - expectedMult * expectedMult) < 1e-3
          );
          for (const item of foeMultItems) {
            expect(Math.abs(item.amount - expectedMult * expectedMult)).toBeGreaterThan(0.05);
          }

          // Cross-check total multiplier against expectedMult * dimensionMultiplier (on features=['hearts'] with Sly Fox + 0 gear,
          // no rainbow/purity/holo/parry stagger on Set 1, so `math.multiplier` MUST equal `expectedMult * dimMult`, NEVER `expectedMult^2 * dimMult`!)
          const enemyDimMult = math.dimensionMultiplier ?? 1;
          const nonHoloSet = picked.every(c => !c.holo);
          if (nonHoloSet && sEnemy0.parry?.phase !== 'staggered') {
            expect(math.multiplier).toBeCloseTo(expectedMult * enemyDimMult, 2);
            expect(math.multiplier).not.toBeCloseTo(expectedMult * expectedMult * enemyDimMult, 1);
          }

          // Also compare dummy run's clean Set 1 multiplier (should equal its dimensionMultiplier)
          const sDummy1 = playValidMatchDetailed(sDummy0, setIndex, { resolveWeapons: true }).state;
          if (sDummy1.lastSetIgnition && findValidSets(sDummy0)[setIndex % findValidSets(sDummy0).length]?.every(c => !c.holo)) {
            const dummyDimMult = sDummy1.lastSetIgnition.math.dimensionMultiplier ?? 1;
            expect(sDummy1.lastSetIgnition.math.multiplier).toBeCloseTo(dummyDimMult, 2);
          }
        }
      ),
      pbtParams({ numRuns: 24 })
    );
  });

  it('enforces Parry & Stagger state-machine laws across parry-enabled levels & bosses', () => {
    expect(PARRY_LEVELS.length).toBeGreaterThanOrEqual(15);

    type LocalParryPhase = ParryState['phase'];
    const ALLOWED_TRANSITIONS: Record<LocalParryPhase, ReadonlySet<LocalParryPhase>> = {
      calm: new Set<LocalParryPhase>(['calm', 'windup']),
      windup: new Set<LocalParryPhase>(['windup', 'staggered', 'calm']),
      staggered: new Set<LocalParryPhase>(['staggered', 'calm']),
    };

    fc.assert(
      fc.property(
        fc.constantFrom(...PARRY_LEVELS),
        arbFighterName,
        arbSeed,
        fc.array(
          fc.oneof(
            { weight: 5, arbitrary: fc.record({ kind: fc.constant<'tick'>('tick'), ms: fc.constantFrom(500, 1000, 1500, 2500) }) },
            { weight: 4, arbitrary: fc.record({ kind: fc.constant<'match'>('match'), preferCounter: fc.boolean(), idx: fc.integer({ min: 0, max: 10 }) }) }
          ),
          { minLength: 14, maxLength: 24 }
        ),
        (level, fighter, seed, script) => {
          let s = startPbtFight({
            levelId: level.id,
            fighter,
            seed,
            weapons: [],
          });
          if (!s.parry) return;
          expect(s.parry.phase).toBe('calm');

          let sawWindup = false;
          let sawParryOrStrike = false;

          for (const op of script) {
            if (s.status !== 'playing' || !s.parry) break;
            const prev = s;
            const prevParry = prev.parry!;

            if (op.kind === 'tick') {
              s = runReducer(s, { type: 'TICK', ms: op.ms });
              assertCoreRunInvariants(s, prev, { context: `parry-tick:${level.id}` });
              if (s.status === 'playing' && s.parry) {
                expect(ALLOWED_TRANSITIONS[prevParry.phase].has(s.parry.phase)).toBe(true);
                if (s.parry.phase === 'windup') sawWindup = true;
                if (prevParry.phase === 'windup' && s.parry.phase === 'calm') {
                  sawParryOrStrike = true;
                  // Unparried strike: glancing penalty must never kill a player who had >= 1 heart
                  if (prevParry.spec.penalty === 'glancing' && prev.hearts !== null && prev.hearts >= 1 && s.hearts !== null) {
                    expect(s.hearts).toBeGreaterThanOrEqual(1);
                  }
                }
              }
            } else {
              const sets = findValidSets(s);
              if (sets.length === 0) continue;
              const counterReq: ParryRequirement = prevParry.spec.counter;
              const counterSets = sets.filter(st => setMatchesCounter(st, s.attributes, counterReq));
              const nonCounterSets = sets.filter(st => !setMatchesCounter(st, s.attributes, counterReq));
              const wantCounter = op.preferCounter && counterSets.length > 0;
              const chosen = wantCounter
                ? counterSets[op.idx % counterSets.length]
                : (nonCounterSets.length > 0 ? nonCounterSets[op.idx % nonCounterSets.length] : sets[op.idx % sets.length]);
              const isCounter = setMatchesCounter(chosen, s.attributes, counterReq);
              const hadCounterOnBoard = boardHasCounterSet(prev.board, prev.attributes, counterReq);

              const afterMatch = runReducer(s, { type: 'MATCH', cards: chosen, resolveWeapons: true });
              const settled = afterMatch.replacing.length > 0
                ? runReducer(afterMatch, { type: 'REPLACE', ids: [...afterMatch.replacing] })
                : afterMatch;
              s = settled;
              assertCoreRunInvariants(s, prev, { context: `parry-match:${level.id}` });

              // Law 1: Counter-matching during windup MUST parry (never deal enemy strike heart loss)
              if (prevParry.phase === 'windup' && isCounter) {
                sawParryOrStrike = true;
                expect(s.parriesLanded).toBe(prev.parriesLanded + 1);
                if (prev.hearts !== null && s.hearts !== null) {
                  // Parry itself never deals unparried strike damage (note Glass/self-damage excluded when bare)
                  expect(afterMatch.events.some(e => e.type === 'foe_strike')).toBe(false);
                }
                if (s.status === 'playing' && s.parry) {
                  const expectedStagger = prevParry.spec.staggerMs ?? PARRY_RULES.anyStaggerMs;
                  if (expectedStagger > 0) {
                    expect(s.parry.phase).toBe('staggered');
                  } else {
                    expect(s.parry.phase).toBe('calm');
                  }
                }
              }

              // Law 2: Non-counter match during specific windup when NO counter exists on board triggers fairness stall
              if (
                prevParry.phase === 'windup' &&
                !isCounter &&
                counterReq.kind !== 'any' &&
                !hadCounterOnBoard &&
                s.status === 'playing' &&
                s.parry
              ) {
                expect(s.parry.phase).toBe('windup');
                expect(s.parry.stallsUsed).toBe(prevParry.stallsUsed + 1);
              }

              // Law 3: While foe is Staggered, `parryStaggerMultiplier` applies `PARRY_RULES.staggerDamageMult`
              if (prevParry.phase === 'staggered' && s.lastSetIgnition) {
                expect(parryStaggerMultiplier(prevParry)).toBe(PARRY_RULES.staggerDamageMult);
                const staggerItem = (s.lastSetIgnition.math.multItems ?? []).find(
                  it => it.label.toLowerCase().includes('stagger') || Math.abs(it.amount - PARRY_RULES.staggerDamageMult) < 1e-3
                );
                expect(staggerItem).toBeDefined();
              }

              if (s.status === 'playing' && s.parry) {
                expect(ALLOWED_TRANSITIONS[prevParry.phase].has(s.parry.phase)).toBe(true);
              }
            }
          }

          // Sanity: hearts never negative or NaN even if run ended
          if (s.hearts !== null) {
            expect(Number.isFinite(s.hearts)).toBe(true);
            expect(s.hearts).toBeGreaterThanOrEqual(0);
          }
          void sawWindup;
          void sawParryOrStrike;
        }
      ),
      pbtParams({ numRuns: 24 })
    );
  });

  it('enforces Multi-Wave transition laws across EVERY multi-wave campaign level (wave advance, waveShields clear, persistent shields kept, final win)', () => {
    expect(MULTI_WAVE_LEVELS.length).toBeGreaterThanOrEqual(3);

    fc.assert(
      fc.property(
        fc.constantFrom(...MULTI_WAVE_LEVELS),
        arbFighterName,
        arbSeed,
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 1, max: 3 }),
        (level, fighter, seed, persistentShieldCount, extraWaveShieldCount) => {
          let s = startPbtFight({
            levelId: level.id,
            fighter,
            seed,
            weapons: [{ id: 'blast-powder', level: 5 }],
          });
          const totalWaves = level.foes.length;
          expect(totalWaves).toBeGreaterThan(1);

          for (let w = 0; w < totalWaves; w++) {
            expect(s.wave).toBe(w);
            expect(s.status).toBe('playing');

            // Inject persistent shields + bonus wave shields before finishing this wave
            const seededShieldState: RunState = {
              ...s,
              shields: Math.max(s.shields, persistentShieldCount),
              waveShields: s.waveShields + extraWaveShieldCount,
            };
            const persistentBefore = seededShieldState.shields;

            // Drop foe HP to 1 via DEV_SET_FOE_HP so 1 real valid Match finishes the wave cleanly
            const lowHp = runReducer(seededShieldState, { type: 'DEV_SET_FOE_HP', hp: 1 });
            const afterKill = playValidMatchDetailed(lowHp, 0, { resolveWeapons: true }).state;
            assertCoreRunInvariants(afterKill, undefined, { context: `wave-kill:${level.id}:w${w}` });

            expect(afterKill.foeHp).toBe(0);

            if (w < totalWaves - 1) {
              // Intermediate wave: MUST enter intermission, NEVER premature 'won'
              expect(afterKill.status).toBe('intermission');
              const nextWave = runReducer(afterKill, { type: 'NEXT_WAVE' });
              assertCoreRunInvariants(nextWave, afterKill, { context: `next-wave:${level.id}:w${w + 1}` });

              expect(nextWave.wave).toBe(w + 1);
              expect(nextWave.status).toBe('playing');
              expect(nextWave.setsThisWave).toBe(0);
              expect(nextWave.foeHp).toBe(nextWave.foeMaxHp);
              expect(nextWave.foeHp).toBeGreaterThan(0);

              // Persistent shields strictly preserved across wave transition
              expect(nextWave.shields).toBeGreaterThanOrEqual(persistentBefore);
              // Previous wave's extra waveShields MUST NOT carry over (only fighter's wave-start passive if any)
              const hasWaveShieldPassive = nextWave.passives.includes('thick_hide');
              if (!hasWaveShieldPassive) {
                expect(nextWave.waveShields).toBe(0);
              } else {
                expect(nextWave.waveShields).toBeLessThan(afterKill.waveShields);
              }

              // Board must remain playable with >= 1 valid Set
              expect(hasAnySet(nextWave.board, nextWave.attributes, canMatchLockedCurse(nextWave))).toBe(true);
              s = nextWave;
            } else {
              // Final wave: MUST transition cleanly to 'won' with endReason === 'defeated'
              expect(afterKill.status).toBe('won');
              expect(afterKill.endReason).toBe('defeated');

              // Terminal immutability: NEXT_WAVE / TICK are strict no-ops
              expect(runReducer(afterKill, { type: 'NEXT_WAVE' })).toBe(afterKill);
              expect(runReducer(afterKill, { type: 'TICK', ms: 1000 })).toBe(afterKill);
              s = afterKill;
            }
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('prevents board deadlock across ALL enemies under compact 9-card boards & prolonged 36s enemy disruption ticks (face-down/dud/bomb/removal/tentacle)', () => {
    fc.assert(
      fc.property(
        arbSeed,
        arbFighterName,
        (baseSeed, fighter) => {
          for (let i = 0; i < ALL_FOE_KEYS.length; i++) {
            const enemyKey = ALL_FOE_KEYS[i];
            const seed = ((baseSeed + i * 31337) >>> 0) || 1;
            const compactLevel: LevelDef = {
              ...makeEnemyProbeLevel(enemyKey, { hp: 900, timer: 180, hearts: 10 }),
              rules: {
                attributes: ['shape', 'color', 'number'],
                boardSize: 9,
                timer: 180,
                hearts: 10,
                sandbox: false,
              },
            };
            const save = { ...createNewSave(), selectedFighter: fighter };
            let s = createRun(compactLevel, save, { seed });
            assertCoreRunInvariants(s, undefined, { context: `compact-init:${enemyKey}` });

            // Advance 36s in 6s chunks to fire high-interval ticks (10s, 12s, 15s, 18s Tentacle, 30s Heavy Slam)
            for (let t = 0; t < 6 && s.status === 'playing'; t++) {
              const prev = s;
              s = runReducer(s, { type: 'TICK', ms: 6000 });
              assertCoreRunInvariants(s, prev, { context: `compact-tick:${enemyKey}#${t}` });
              if (s.status === 'playing' && t % 2 === 1) {
                const afterMatch = playValidMatchDetailed(s, t, { resolveWeapons: true }).state;
                assertCoreRunInvariants(afterMatch, s, { context: `compact-match:${enemyKey}#${t}` });
                s = afterMatch;
              }
            }
          }
        }
      ),
      pbtParams({ numRuns: 1 })
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. STARFALL SUMMIT (src/spire/) PBT
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 2.0 — Starfall Summit (Ascension 0..20, DAG Map, Scaling, Glass Cannon & Save/Load)', () => {
  it('generates valid, deterministic, fully-reachable DAG maps across Ascension 0..20, Acts 1..4 & Daily Mutators', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 4 }),
        arbSeed,
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        fc.option(fc.constantFrom(...ALL_SUMMIT_DAILY_MUTATOR_IDS), { nil: undefined }),
        (act, seed, ascension, dailyMutatorId) => {
          const mapA = generateActMap(act, seed, ascension, [], [], dailyMutatorId);
          const mapB = generateActMap(act, seed, ascension, [], [], dailyMutatorId);

          // Determinism for fixed seed
          expect(mapA).toEqual(mapB);
          // Structural DAG, reachability & uniqueness invariants
          assertSpireMapInvariants(mapA);

          // Ascension modifier monotonicity & sanity
          const modCur = ascensionModifiers(ascension);
          expect(modCur.foeHpScale).toBeGreaterThanOrEqual(1);
          expect(modCur.bossHpScale).toBeGreaterThanOrEqual(1);
          expect(modCur.timerScale).toBeGreaterThan(0);
          expect(modCur.timerScale).toBeLessThanOrEqual(1);
          expect(modCur.parrySpeedScale).toBeGreaterThan(0);
          expect(modCur.parrySpeedScale).toBeLessThanOrEqual(1);
          if (ascension < MAX_ASCENSION) {
            const modNext = ascensionModifiers(ascension + 1);
            expect(modNext.foeHpScale).toBeGreaterThanOrEqual(modCur.foeHpScale);
            expect(modNext.bossHpScale).toBeGreaterThanOrEqual(modCur.bossHpScale);
            expect(modNext.timerScale).toBeLessThanOrEqual(modCur.timerScale);
            expect(modNext.parrySpeedScale).toBeLessThanOrEqual(modCur.parrySpeedScale);
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('maintains bounded state & zero crashes across randomized Summit climbs (Combat, Rewards, Shop, Campfire, Treasure, Events, Endless) for all 14 fighters & Ascension 0..20', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        arbSeed,
        fc.array(fc.integer({ min: 0, max: 100 }), { minLength: 24, maxLength: 36 }),
        (fighter, ascension, seed, choices) => {
          let run = createSpireRun(fighter, ascension, seed);
          assertSpireRunInvariants(run, 'createSpireRun');

          // Determinism check on run creation
          const clone = createSpireRun(fighter, ascension, seed);
          expect(clone.map).toEqual(run.map);
          expect(clone.weapons).toEqual(run.weapons);
          expect(clone.coins).toBe(run.coins);
          expect(clone.maxHearts).toBe(run.maxHearts);

          let stepIdx = 0;
          const pick = () => choices[stepIdx++ % choices.length];

          // Climb up to 10 rooms (covers an entire 9-row Act + Endless transition!)
          for (let step = 0; step < 10; step++) {
            if (run.phase === 'defeat') break;
            if (run.phase === 'victory') {
              run = enterEndlessSpire(run);
              assertSpireRunInvariants(run, 'enterEndlessSpire');
              continue;
            }
            if (run.phase === 'act_clear') {
              run = advanceToNextAct(run);
              assertSpireRunInvariants(run, 'advanceToNextAct');
              continue;
            }
            if (run.phase === 'map') {
              const reachable = reachableNodeIds(run.map, run.currentNodeId);
              expect(reachable.length).toBeGreaterThan(0);
              const targetId = reachable[pick() % reachable.length];
              run = selectSpireNode(run, targetId);
              assertSpireRunInvariants(run, `selectSpireNode:${targetId}`);
            }

            if (run.phase === 'preview' && run.activeEncounter) {
              // Exercise cancelSpirePreview occasionally, then re-enter and start fight
              if (pick() % 5 === 0) {
                const isCommittedPreview =
                  run.prevNodeId === undefined &&
                  ((run.retreats ?? 0) > 0 || run.activeEncounter.id.startsWith('ambush'));
                const cancelled = cancelSpirePreview(run);
                if (isCommittedPreview) {
                  // Committed Event Ambush / post-retreat encounters cannot be backed out to 'map'
                  expect(cancelled.phase).toBe('preview');
                  run = cancelled;
                } else {
                  expect(cancelled.phase).toBe('map');
                  const reachable = reachableNodeIds(cancelled.map, cancelled.currentNodeId);
                  run = selectSpireNode(cancelled, reachable[0]);
                }
              }
              run = startSpireEncounter(run);
              assertSpireRunInvariants(run, 'startSpireEncounter');
            }

            if (run.phase === 'fight' && run.activeEncounter) {
              const lvl = spireEncounterToLevel(run, run.activeEncounter);
              const vsave = spireRunToVirtualSave(run);
              const overrides = spireRunOverrides(run);
              let fight = createRun(lvl, vsave, {
                seed: ((seed + step * 997) >>> 0) || 1,
                features: new Set(SPIRE_FIGHT_FEATURES),
                overrides,
              });
              assertCoreRunInvariants(fight, undefined, { context: `spire-fight-init:f${run.floor}` });
              // Run 2 real matches, then resolve encounter cleanly
              for (let m = 0; m < 2 && fight.status === 'playing'; m++) {
                fight = playValidMatchDetailed(fight, m, { resolveWeapons: true }).state;
                assertCoreRunInvariants(fight, undefined, { context: `spire-fight-m${m}:f${run.floor}` });
              }
              if (fight.status === 'playing') {
                // Force clean victory on final wave so we exercise Rewards + Act Boss + Endless
                while (fight.status === 'playing' || fight.status === 'intermission') {
                  if (fight.status === 'intermission') {
                    fight = runReducer(fight, { type: 'NEXT_WAVE' });
                  } else {
                    fight = runReducer(fight, { type: 'DEV_SET_FOE_HP', hp: 1 });
                    fight = playValidMatchDetailed(fight, 0, { resolveWeapons: true }).state;
                  }
                }
              }
              run = completeSpireBattle(run, fight);
              assertSpireRunInvariants(run, `completeSpireBattle:f${run.floor}`);
            }

            if (run.phase === 'reward' && run.reward) {
              if (!run.reward.weaponClaimed) {
                const actionChoice = pick() % 3;
                if (actionChoice === 0) {
                  run = rerollRewardWeapons(run);
                }
                if (run.reward && run.reward.weaponOptions.length > 0 && actionChoice !== 2) {
                  const idx = pick() % run.reward.weaponOptions.length;
                  const replaceId = run.weapons.length >= MAX_SUMMIT_WEAPONS ? run.weapons[0] : undefined;
                  run = claimRewardWeapon(run, idx, replaceId);
                } else {
                  run = skipRewardWeapon(run);
                }
              }
              if (run.reward && run.reward.skillOptions.length > 0 && !run.reward.skillClaimed) {
                run = pick() % 2 === 0
                  ? claimRewardSkillNode(run, run.reward.skillOptions[pick() % run.reward.skillOptions.length])
                  : skipRewardSkillNode(run);
              }
              if (run.reward && (run.reward.evolutionOptions?.length ?? 0) > 0 && !run.reward.evolutionClaimed) {
                if (pick() % 4 === 0) run = rerollRewardEvolutions(run);
                const opts = run.reward?.evolutionOptions ?? [];
                run = opts.length > 0 && pick() % 2 === 0
                  ? claimRewardEvolution(run, opts[pick() % opts.length])
                  : skipRewardEvolution(run);
              }
              if (run.reward && (run.reward.passiveOptions?.length ?? 0) > 0 && !run.reward.passiveClaimed) {
                const popts = run.reward.passiveOptions!;
                run = pick() % 2 === 0
                  ? claimRewardPassive(run, popts[pick() % popts.length])
                  : skipRewardPassive(run);
              }
              run = finishSpireRewards(run);
              assertSpireRunInvariants(run, 'finishSpireRewards');
            }

            if (run.phase === 'shop' && run.shop) {
              if (run.shop.weapons.length > 0) {
                const wIdx = pick() % run.shop.weapons.length;
                run = shopToggleLock(run, 'weapon', wIdx);
                expect(
                  (run.shop?.weapons.filter(w => w.locked).length ?? 0) +
                  (run.shop?.upgrades.filter(u => u.locked).length ?? 0)
                ).toBeLessThanOrEqual(MAX_SHOP_LOCKS);
                const replaceId = run.weapons.length >= MAX_SUMMIT_WEAPONS ? run.weapons[0] : undefined;
                run = shopBuyWeapon(run, wIdx, replaceId);
              }
              if (run.shop && run.shop.upgrades.length > 0) {
                run = shopBuyUpgrade(run, pick() % run.shop.upgrades.length);
              }
              if (run.shop) run = shopBuyHeal(run);
              if (run.shop && run.weapons.length > 0) {
                run = shopForgeWeapon(run, run.weapons[pick() % run.weapons.length]);
              }
              if (run.shop?.evoTome) run = shopBuyEvoTome(run);
              if (run.shop && pick() % 2 === 0) run = shopReroll(run);
              if (run.shop && run.weapons.length > 2 && pick() % 3 === 0) {
                run = shopSellWeapon(run, run.weapons[run.weapons.length - 1]);
              }
              assertSpireRunInvariants(run, 'shop-ops');
              run = leaveShop(run);
              assertSpireRunInvariants(run, 'leaveShop');
            }

            if (run.phase === 'campfire' && run.campfire) {
              const mode = pick() % 3;
              if (mode === 0) {
                run = campfireRest(run);
              } else if (mode === 1 && run.weapons.length > 0) {
                run = campfireForge(run, run.weapons[pick() % run.weapons.length]);
              } else if (run.campfire.skillOptions.length > 0) {
                run = campfireMeditate(run, run.campfire.skillOptions[pick() % run.campfire.skillOptions.length]);
              } else {
                run = campfireRest(run);
              }
              assertSpireRunInvariants(run, 'campfire-resolve');
              run = leaveCampfire(run);
              assertSpireRunInvariants(run, 'leaveCampfire');
            }

            if (run.phase === 'treasure' && run.treasure) {
              const replaceId = run.weapons.length >= MAX_SUMMIT_WEAPONS ? run.weapons[0] : undefined;
              run = claimTreasure(run, pick() % 2 === 0 ? 'weapon' : 'coins', replaceId);
              assertSpireRunInvariants(run, 'claimTreasure');
              run = leaveTreasure(run);
              assertSpireRunInvariants(run, 'leaveTreasure');
            }

            if (run.phase === 'event' && run.event) {
              const evDef = getSpireEvent(run.event.eventId);
              const eligible = evDef.options.filter(
                o =>
                  (!o.minCoins || run.coins >= o.minCoins) &&
                  (!o.minHearts || run.hearts >= o.minHearts) &&
                  (!o.needsWeapon || run.weapons.length > 0)
              );
              if (eligible.length > 0) {
                run = chooseEventOption(run, eligible[pick() % eligible.length].id);
              }
              if (run.event?.pendingWeaponOptions && run.event.pendingWeaponOptions.length > 0) {
                const replaceId = run.weapons.length >= MAX_SUMMIT_WEAPONS ? run.weapons[0] : undefined;
                run = pick() % 2 === 0
                  ? resolveEventPendingWeapon(run, 0, replaceId)
                  : skipEventPendingWeapon(run);
              }
              if (run.event?.pendingSkillOptions && run.event.pendingSkillOptions.length > 0) {
                run = resolveEventPendingSkill(run, run.event.pendingSkillOptions[0]);
              }
              if (run.event?.pendingForge && run.weapons.length > 0) {
                run = resolveEventPendingForge(run, run.weapons[0]);
              }
              assertSpireRunInvariants(run, `event:${evDef.id}`);
              if (run.phase === 'event') {
                run = leaveEvent(run);
              }
              assertSpireRunInvariants(run, 'leaveEvent');
            }
          }
        }
      ),
      pbtParams({ numRuns: 18 })
    );
  });

  it('enforces Starforge, Resonance, Slot Mastery & Interest scaling ceilings', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        fc.integer({ min: 1, max: 15 }),
        fc.integer({ min: 0, max: 40 }),
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 0, max: 40 }),
        (fighter, act, starforgeStacks, coins, awakenedCount) => {
          // Compound coin interest obeys per-Act cap and stays finite non-negative
          const interest = computeSummitInterest(coins, act);
          expect(Number.isFinite(interest)).toBe(true);
          expect(interest).toBeGreaterThanOrEqual(0);
          expect(interest).toBeLessThanOrEqual(summitInterestCap(act));

          let run = createSpireRun(fighter, 0, 1337);
          const targetWeapon = run.weapons[0];
          run = {
            ...run,
            weaponLevels: { ...run.weaponLevels, [targetWeapon]: MAX_WEAPON_LEVEL },
            summitScalingRateMult: Math.pow(1.16, act),
            summitResonanceMult: Math.pow(1.25, act),
            summitSlotPower: act * 3,
            awakenedEvoIds: Array.from({ length: awakenedCount }, (_, idx) => `evo-${idx}`),
          };
          if (starforgeStacks > 0) {
            run = starforgeSpireWeapon(run, targetWeapon, starforgeStacks);
          }

          const summitScaling = computeSpireSummitScaling(run);
          expect(summitScaling).toBeDefined();

          // Effective in-battle scaling rate MUST stay strictly clamped in [1, 64]
          const rate = effectiveScalingRate(
            {
              fightScaling: { scalingGainMult: 10 },
              summitScaling,
            },
            { weaponId: targetWeapon, isEvo: true }
          );
          expect(Number.isFinite(rate)).toBe(true);
          expect(rate).toBeGreaterThanOrEqual(1);
          expect(rate).toBeLessThanOrEqual(64);

          // Compounding fight multiplier product obeys BASE_RULES.maxTotalMultiplier ceiling
          const prod = totalCompoundingFightMult({
            fightScaling: {
              fightMults: {
                a: { key: 'a', label: 'A', value: 1e6, stacks: 1, sourceRef: 'bonus:battle_scaling' },
                b: { key: 'b', label: 'B', value: 1e6, stacks: 1, sourceRef: 'bonus:battle_scaling' },
              },
            },
          });
          expect(Number.isFinite(prod)).toBe(true);
          expect(prod).toBeLessThanOrEqual(BASE_RULES.maxTotalMultiplier);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('strictly enforces Glass Cannon (lockOneHp) across ALL 14 fighters, Shop, Campfire, Rewards, Act Transition & ALL 12 Mystery Events', () => {
    // Every fighter has a Glass Cannon keystone node in their skill tree
    const glassNodesByFighter = ALL_FIGHTER_NAMES.map(f => {
      const node = skillTreeOf(f).find(n => isGlassCannonNode(n));
      expect(node).toBeDefined();
      return { fighter: f, glassNodeId: node!.id };
    });

    fc.assert(
      fc.property(
        fc.constantFrom(...glassNodesByFighter),
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        arbSeed,
        ({ fighter, glassNodeId }, ascension, seed) => {
          const base = clampSpireRunHearts({
            ...createSpireRun(fighter, ascension, seed),
            skillNodes: [glassNodeId],
            coins: 999,
          });
          expect(hasSpireOneHpLock(base)).toBe(true);
          expect(base.maxHearts).toBe(1);
          expect(base.hearts).toBe(1);

          // 1. Campfire Rest MUST preserve 1/1 HP lock
          const campNode = base.map.nodes.find(n => n.kind === 'campfire');
          if (campNode) {
            const atCamp: SpireRun = {
              ...base,
              phase: 'campfire',
              campfire: { healAmount: 3, skillOptions: [], resolved: false },
            };
            const afterRest = campfireRest(atCamp);
            assertSpireRunInvariants(afterRest, 'glass:campfireRest');
          }

          // 2. Shop Heal & Tough Hide MUST NOT raise HP or maxHearts above 1
          const atShop: SpireRun = {
            ...base,
            phase: 'shop',
            shop: {
              weapons: [],
              upgrades: [{ upgradeId: 'tough_hide', price: 10 }],
              healCost: 10,
              healAmount: 3,
              healed: false,
              forgeCost: 20,
              forged: false,
              rerollCost: 15,
              rerolls: 0,
            },
          };
          const afterShopHeal = shopBuyHeal(atShop);
          expect(afterShopHeal.maxHearts).toBe(1);
          expect(afterShopHeal.hearts).toBe(1);
          const afterToughHide = shopBuyUpgrade(atShop, 0);
          expect(afterToughHide.maxHearts).toBe(1);
          expect(afterToughHide.hearts).toBe(1);

          // 3. Act transition MUST preserve 1/1 HP lock
          const afterAct = advanceToNextAct({ ...base, phase: 'act_clear' });
          assertSpireRunInvariants(afterAct, 'glass:advanceToNextAct');

          // 4. EVERY Mystery Event × EVERY option MUST preserve 1/1 HP lock (never heal above 1 or raise maxHearts)
          for (const ev of SPIRE_EVENTS) {
            for (const opt of ev.options) {
              const atEvent: SpireRun = {
                ...base,
                phase: 'event',
                event: { eventId: ev.id, resolved: false },
              };
              const afterOpt = chooseEventOption(atEvent, opt.id);
              assertSpireRunInvariants(afterOpt, `glass:event:${ev.id}:${opt.id}`);
            }
          }

          // 5. Real combat initialized via spireRunOverrides enforces maxHearts === 1 & hearts <= 1
          const skirNode = base.map.nodes.find(n => n.kind === 'skirmish' && n.encounter);
          if (skirNode?.encounter) {
            const fight = createRun(
              spireEncounterToLevel(base, skirNode.encounter),
              spireRunToVirtualSave(base),
              { seed, features: new Set(SPIRE_FIGHT_FEATURES), overrides: spireRunOverrides(base) }
            );
            expect(fight.maxHearts).toBe(1);
            expect(fight.hearts).toBeLessThanOrEqual(1);

            // 6. Winning a battle with a `heal_heart` challenge reward MUST still obey 1/1 HP lock
            const withHealChallenge: SpireRun = {
              ...base,
              phase: 'fight',
              activeEncounter: {
                ...skirNode.encounter,
                challenges: [
                  {
                    id: 'pbt-glass-heal-ch',
                    challenge: { kind: 'noMistakes' },
                    text: 'Zero mistakes',
                    rewardKind: 'heal_heart',
                    rewardLabel: '+1 ♥',
                    rewardAmount: 2,
                  },
                ],
              },
            };
            const wonFight = playValidMatchDetailed(
              runReducer(fight, { type: 'DEV_SET_FOE_HP', hp: 1 }),
              0,
              { resolveWeapons: true }
            ).state;
            if (wonFight.status === 'won') {
              const afterWin = completeSpireBattle(withHealChallenge, wonFight);
              assertSpireRunInvariants(afterWin, 'glass:completeSpireBattle:heal_heart');
            }
          }
        }
      ),
      pbtParams({ numRuns: 14 })
    );
  });

  it('enforces Starfall Summit Save/Load JSON round-trip law & graceful malformed hydration rejection', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        arbSeed,
        fc.integer({ min: 0, max: 5 }),
        (fighter, ascension, seed, starforgeAdd) => {
          let run = createSpireRun(fighter, ascension, seed);
          const firstWeapon = run.weapons[0];
          if (starforgeAdd > 0) {
            run = {
              ...run,
              weaponLevels: { ...run.weaponLevels, [firstWeapon]: MAX_WEAPON_LEVEL },
            };
            run = starforgeSpireWeapon(run, firstWeapon, starforgeAdd);
          }
          // Step into a map node so sub-state is populated too
          const reachable = reachableNodeIds(run.map, run.currentNodeId);
          run = selectSpireNode(run, reachable[0]);

          // JSON round-trip via hydrateSpireRun
          const jsonCopy: unknown = JSON.parse(JSON.stringify(run));
          const hydrated = hydrateSpireRun(jsonCopy);
          expect(hydrated).not.toBeNull();
          expect(hydrated!.id).toBe(run.id);
          expect(hydrated!.seed).toBe(run.seed);
          expect(hydrated!.rngState).toBe(run.rngState);
          expect(hydrated!.fighter).toBe(run.fighter);
          expect(hydrated!.ascension).toBe(run.ascension);
          expect(hydrated!.act).toBe(run.act);
          expect(hydrated!.floor).toBe(run.floor);
          expect(hydrated!.phase).toBe(run.phase);
          expect(hydrated!.hearts).toBe(run.hearts);
          expect(hydrated!.maxHearts).toBe(run.maxHearts);
          expect(hydrated!.coins).toBe(run.coins);
          expect(hydrated!.weapons).toEqual(run.weapons);
          expect(hydrated!.weaponLevels).toEqual(run.weaponLevels);
          expect(hydrated!.weaponStarforge).toEqual(run.weaponStarforge);
          expect(hydrated!.skillNodes).toEqual(run.skillNodes);
          expect(hydrated!.map).toEqual(run.map);

          // Storage write/load round-trip
          writeSpireRun(run);
          const loaded = loadSpireRun();
          expect(loaded).toEqual(hydrated);

          // Broken phase referencing missing room state falls back cleanly to 'map'
          const brokenShop = hydrateSpireRun({ ...JSON.parse(JSON.stringify(run)), phase: 'shop', shop: null });
          expect(brokenShop).not.toBeNull();
          expect(brokenShop!.phase).toBe('map');

          // Hydrating a Glass Cannon save with stale >1 hearts clamps cleanly to 1/1
          const glassId = skillTreeOf(fighter).find(n => isGlassCannonNode(n))!.id;
          const staleGlass = hydrateSpireRun({
            ...JSON.parse(JSON.stringify(run)),
            skillNodes: [glassId],
            hearts: 5,
            maxHearts: 5,
          });
          expect(staleGlass).not.toBeNull();
          expect(staleGlass!.maxHearts).toBe(1);
          expect(staleGlass!.hearts).toBe(1);
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    // Adversarial/malformed inputs (including partially-valid v1 shapes) to hydrateSpireRun & hydrateSpireMeta must NEVER throw
    const arbMalformedSpire = fc.oneof(
      fc.anything(),
      fc.constantFrom(
        { version: 1, fighter: 'Orange Tabby', map: {}, shop: {} },
        { version: 1, fighter: 'Orange Tabby', map: {}, shop: { upgrades: null } },
        { version: 1, fighter: 'Orange Tabby', map: {}, shop: true },
        { version: 1, fighter: 123, map: {} },
        { version: 1, fighter: 'Orange Tabby', map: {}, reward: { skillOptions: null } }
      )
    );
    fc.assert(
      fc.property(arbMalformedSpire, payload => {
        expect(() => hydrateSpireRun(payload)).not.toThrow();
        expect(() => hydrateSpireMeta(payload)).not.toThrow();
      }),
      pbtParams({ numRuns: 50 })
    );
  });

  it('enforces exclusiveWith skill node mutual exclusion across drafts, claims, and save hydration & preserves Endless Boss > Elite HP', () => {
    fc.assert(
      fc.property(arbFighterName, arbSeed, (fighter, seed) => {
        const tree = skillTreeOf(fighter);
        const exclusiveNode = tree.find(n => !n.scalingPassiveId && n.exclusiveWith);
        if (!exclusiveNode || !exclusiveNode.exclusiveWith) return;
        const peerId = exclusiveNode.exclusiveWith;

        const base = createSpireRun(fighter, 0, seed);
        const owningFirst: SpireRun = { ...base, skillNodes: [exclusiveNode.id] };

        // rollSkillNodeOptions never offers a peer mutually exclusive with an owned node
        const rolled = rollSkillNodeOptions(owningFirst, createRng(seed), 50);
        expect(rolled).not.toContain(exclusiveNode.id);
        expect(rolled).not.toContain(peerId);

        // Reward, Campfire, and Event claim guards all reject conflicting nodes
        const rewardState: SpireRun = {
          ...owningFirst,
          phase: 'reward',
          reward: {
            nodeKind: 'elite',
            foeName: 'Probe Elite',
            coinsEarned: 50,
            parryBonusCoins: 0,
            dpm: 100,
            biggestHit: 50,
            parries: 0,
            perfectParries: 0,
            weaponOptions: [],
            weaponClaimed: true,
            weaponRerolled: false,
            skillOptions: [peerId],
            skillClaimed: false,
            isActBoss: false,
          },
        };
        expect(claimRewardSkillNode(rewardState, peerId).skillNodes).toEqual([exclusiveNode.id]);

        const campfireState: SpireRun = {
          ...owningFirst,
          phase: 'campfire',
          campfire: { healAmount: 2, skillOptions: [peerId], resolved: false },
        };
        expect(campfireMeditate(campfireState, peerId).skillNodes).toEqual([exclusiveNode.id]);

        const eventState: SpireRun = {
          ...owningFirst,
          phase: 'event',
          event: { eventId: 'ancient_library', resolved: true, pendingSkillOptions: [peerId] },
        };
        expect(resolveEventPendingSkill(eventState, peerId).skillNodes).toEqual([exclusiveNode.id]);

        // Hydrating a legacy/tampered save holding both exclusive peers keeps only the first
        const hydrated = hydrateSpireRun({
          ...JSON.parse(JSON.stringify(base)),
          skillNodes: [exclusiveNode.id, peerId],
        });
        expect(hydrated).not.toBeNull();
        expect(hydrated!.skillNodes).toEqual([exclusiveNode.id]);
        assertSpireRunInvariants(hydrated!, `hydrate-exclusive-${fighter}`);
      }),
      pbtParams({ numRuns: 28 })
    );

    // Endless Act 1..15 Boss HP strictly beats Row 6 Elite HP across all Ascensions 0..20
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 15 }),
        fc.integer({ min: 0, max: MAX_ASCENSION }),
        (act, ascension) => {
          const row6Skirmish = expectedSpireEncounterBudget({ act, row: 6, kind: 'skirmish', ascension });
          const row6Elite = expectedSpireEncounterBudget({ act, row: 6, kind: 'elite', ascension });
          const boss = expectedSpireEncounterBudget({ act, row: 8, kind: 'boss', ascension });
          const nextBoss = expectedSpireEncounterBudget({ act: act + 1, row: 8, kind: 'boss', ascension });
          expect(row6Elite.hp).toBeGreaterThan(row6Skirmish.hp);
          expect(boss.hp).toBeGreaterThan(row6Elite.hp);
          expect(nextBoss.hp).toBeGreaterThan(boss.hp);
          if (ascension === 0) {
            const nextStart = expectedSpireEncounterBudget({ act: act + 1, row: 0, kind: 'skirmish', ascension });
            expect(nextStart.hp).toBeGreaterThan(boss.hp);
          }
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. PRISM DECK (src/prism/) PBT
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 2.0 — Prism Deck (Dealt Boards, Charms × Boss Blinds, Determinism & Persistence)', () => {
  it('maintains deadlock-free boards, valid Sets & finite non-negative economy/scoring across randomized multi-round Prism runs', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_PRISM_DECK_IDS),
        fc.stringMatching(/^[A-Z0-9]{4,10}$/),
        fc.boolean(),
        fc.array(fc.integer({ min: 0, max: 99 }), { minLength: 20, maxLength: 32 }),
        (deckId, seedStr, isDaily, choices) => {
          const startedAt = 1_700_000_000_000;
          const opts = isDaily
            ? { deckId, isDaily: true, dailyDate: '2026-04-17', startedAt }
            : { deckId, seed: seedStr, startedAt };

          let run = createPrismRun(opts);
          const runCopy = createPrismRun(opts);
          // Determinism for fixed seed & deck
          expect(run.deck).toEqual(runCopy.deck);
          expect(run.anteBlinds).toEqual(runCopy.anteBlinds);
          expect(run.rngState).toBe(runCopy.rngState);

          assertPrismRunInvariants(run, 'createPrismRun');

          let ci = 0;
          const pick = () => choices[ci++ % choices.length];

          for (let step = 0; step < 18; step++) {
            if (run.phase === 'defeat') break;
            if (run.phase === 'victory') {
              run = continueEndless(run);
              assertPrismRunInvariants(run, 'continueEndless');
              continue;
            }
            if (run.phase === 'blind_select') {
              // Occasionally skip Small/Big blind to exercise Skip Tags
              const curOffer = run.anteBlinds[run.blindIndex];
              if (curOffer && curOffer.kind !== 'boss' && pick() % 4 === 0) {
                run = skipBlind(run);
              } else {
                run = selectBlind(run);
              }
              assertPrismRunInvariants(run, 'blind_select');
              continue;
            }
            if (run.phase === 'playing') {
              const allFound = findAllSetsOnBoard(run.board);
              expect(allFound.length).toBeGreaterThan(0);

              const roll = pick() % 10;
              if (roll === 0 && run.spells.length > 0 && run.board.length > 0) {
                const spellIdx = pick() % run.spells.length;
                const targetCard = run.board[pick() % run.board.length];
                run = castSpell(run, spellIdx, targetCard.id);
              } else if (roll === 1 && run.discardsLeft > 0 && run.board.length >= 3) {
                const idx = pick() % run.board.length;
                run = toggleCard(run, idx);
                run = discardSelected(run);
              } else {
                const chosen = allFound[pick() % allFound.length];
                for (const idx of chosen.indices) {
                  run = toggleCard(run, idx);
                }
                const prevPreview = previewSelection(run);
                expect(prevPreview.isValidSet).toBe(true);
                expect(Number.isFinite(prevPreview.estimatedChips)).toBe(true);
                expect(Number.isFinite(prevPreview.estimatedMult)).toBe(true);
                expect(Number.isFinite(prevPreview.estimatedTotal)).toBe(true);
                expect(prevPreview.estimatedTotal).toBeGreaterThanOrEqual(0);

                const scoreBefore = run.blindScore;
                run = playSelectedSet(run);
                if (run.phase === 'playing') {
                  expect(run.blindScore).toBeGreaterThanOrEqual(scoreBefore);
                }
              }
              assertPrismRunInvariants(run, `playing#${step}`);
              continue;
            }
            if (run.phase === 'cash_out') {
              run = cashOutToShop(run);
              assertPrismRunInvariants(run, 'cashOutToShop');
              continue;
            }
            if (run.phase === 'shop' && run.shop) {
              if (run.shop.charms.length > 0) {
                run = buyShopCharm(run, pick() % run.shop.charms.length);
              }
              if (run.shop && run.shop.starCharts.length > 0) {
                run = buyStarChart(run, pick() % run.shop.starCharts.length);
              }
              if (run.shop && run.shop.spells.length > 0) {
                run = buySpell(run, pick() % run.shop.spells.length);
              }
              if (run.shop?.voucher && pick() % 2 === 0) {
                run = buyVoucher(run);
              }
              if (run.shop && pick() % 3 === 0) {
                run = rerollPrismShop(run);
              }
              if (run.charms.length >= 2) {
                run = reorderCharm(run, 0, run.charms.length - 1);
              }
              if (run.charms.length > 1 && pick() % 4 === 0) {
                run = sellCharm(run, run.charms.length - 1);
              }
              assertPrismRunInvariants(run, 'shop');
              run = leavePrismShop(run);
              assertPrismRunInvariants(run, 'leavePrismShop');
            }
          }

          // Verify abandonRun cleanly transitions to defeat
          if (run.phase !== 'defeat' && run.phase !== 'victory') {
            const abandoned = abandonRun(run);
            expect(abandoned.phase).toBe('defeat');
            expect(abandoned.abandoned).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('fuzzed scoring across ALL 32 Charms, ALL 10 Boss Blinds & ALL 7 Editions is finite, non-negative, and 100% deterministic', () => {
    expect(CHARMS.length).toBeGreaterThanOrEqual(30);
    expect(BOSS_BLINDS.length).toBe(10);

    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...CHARMS.map(c => c.id)), { minLength: 1, maxLength: 5 }),
        fc.option(fc.constantFrom(...ALL_PRISM_BOSS_IDS), { nil: null }),
        fc.constantFrom(...ALL_PRISM_EDITION_IDS),
        fc.stringMatching(/^[A-Z0-9]{4,8}$/),
        (charmIds, bossId, edition, seedStr) => {
          const base = selectBlind(createPrismRun({ seed: seedStr, startedAt: 1_700_000_000_000 }));
          const charms: OwnedCharm[] = charmIds.map((cid, idx) => ({
            instanceId: `pbt-c-${idx}-${cid}`,
            charmId: cid,
            state: { counter: idx + 1, bountyTrait: 'color', bountyValue: 'red', bountyProgress: 1 },
          }));
          const stampedBoard = base.board.map((card, i) => (i === 0 ? { ...card, edition } : card));
          const testRun: PrismRun = {
            ...base,
            board: stampedBoard,
            charms,
            maxCharms: Math.max(base.maxCharms, charms.length),
            activeBossId: bossId,
          };

          const sets = findAllSetsOnBoard(testRun.board);
          expect(sets.length).toBeGreaterThan(0);
          const targetIndices = sets[0].indices;

          const resA = scoreSet(testRun, targetIndices, { preview: false });
          const resB = scoreSet(testRun, targetIndices, { preview: false });
          expect(resA).not.toBeNull();
          expect(resA).toEqual(resB);

          const r = resA!;
          expect(r.isValid).toBe(true);
          expect(Number.isFinite(r.finalChips)).toBe(true);
          expect(r.finalChips).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(r.finalMult)).toBe(true);
          expect(r.finalMult).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(r.finalScore)).toBe(true);
          expect(r.finalScore).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(r.goldDelta)).toBe(true);

          for (const step of r.steps) {
            expect(Number.isFinite(step.chipsDelta)).toBe(true);
            expect(Number.isFinite(step.multDelta)).toBe(true);
            expect(Number.isFinite(step.chipsAfter)).toBe(true);
            expect(Number.isFinite(step.multAfter)).toBe(true);
            if (step.xMult !== undefined) {
              expect(Number.isFinite(step.xMult)).toBe(true);
              expect(step.xMult).toBeGreaterThan(0);
            }
          }
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  it('enforces Prism Deck Save/Load & Backup Code round-trip law and safe rejection of corrupted backup codes', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_PRISM_DECK_IDS),
        fc.stringMatching(/^[A-Z0-9]{4,8}$/),
        fc.boolean(),
        (deckId, seedStr, enterPlaying) => {
          let run = createPrismRun({ seed: seedStr, deckId, startedAt: 1_700_000_000_000 });
          if (enterPlaying) {
            run = selectBlind(run);
            const sets = findAllSetsOnBoard(run.board);
            if (sets.length > 0) {
              for (const idx of sets[0].indices) run = toggleCard(run, idx);
              run = playSelectedSet(run);
            }
          }

          // Direct storage round-trip
          const writeRes = writePrismRun(run);
          expect(writeRes.ok).toBe(true);
          const loaded = loadPrismRun();
          expect(loaded).toEqual(run);

          // Portable backup code encode -> decode round-trip
          const meta = createInitialPrismMeta();
          const code = encodeSaveBackup(meta, run);
          const decoded = decodeSaveBackup(code);
          expect(decoded.ok).toBe(true);
          if (decoded.ok) {
            expect(decoded.run).toEqual(run);
            expect(decoded.meta.version).toBe(meta.version);
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    // Corrupted backup strings never throw
    fc.assert(
      fc.property(fc.string(), garbage => {
        const res = decodeSaveBackup(garbage);
        expect(typeof res.ok).toBe('boolean');
      }),
      pbtParams({ numRuns: 50 })
    );
  });

  it('keeps board deadlock-free & card IDs unique across ALL 8 Spells (including prune/clone) and Glass shatter sequences', () => {
    const allSpellIds = SPELLS.map(s => s.id);
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...allSpellIds), { minLength: 4, maxLength: 10 }),
        fc.stringMatching(/^[A-Z0-9]{4,8}$/),
        fc.array(fc.integer({ min: 0, max: 20 }), { minLength: 10, maxLength: 12 }),
        (spellQueue, seedStr, picks) => {
          let run = selectBlind(
            createPrismRun({ seed: seedStr, deckId: 'glass_mirage', startedAt: 1_700_000_000_000 })
          );
          for (let i = 0; i < spellQueue.length && run.phase === 'playing'; i++) {
            const spellId = spellQueue[i];
            run = {
              ...run,
              spells: [{ instanceId: `pbt-sp-${i}`, spellId }],
              maxSpells: Math.max(run.maxSpells, 1),
            };
            const target = run.board[picks[i % picks.length] % run.board.length];
            run = castSpell(run, 0, target.id);
            assertPrismRunInvariants(run, `spell:${spellId}#${i}`);

            // Also play a valid Set occasionally to trigger Glass shatter + refill under pruned/cloned decks
            if (i % 2 === 1 && run.phase === 'playing') {
              const sets = findAllSetsOnBoard(run.board);
              expect(sets.length).toBeGreaterThan(0);
              for (const idx of sets[0].indices) run = toggleCard(run, idx);
              run = playSelectedSet(run);
              assertPrismRunInvariants(run, `post-spell-play#${i}`);
            }
          }
        }
      ),
      pbtParams({ numRuns: 24 })
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. CO-OP PROTOCOL, SHARED-BOSS COMBAT, CAGE/REVIVE & SUMMIT HELPERS PBT
// ═════════════════════════════════════════════════════════════════════════════

describe('PBT 2.0 — Co-Op Protocol, Shared-Boss Combat, Quick-Gift & Cage/Revive Laws', () => {
  const arbCleanId = fc.stringMatching(/^[a-zA-Z0-9_-]{1,24}$/);
  const arbSafeLabel = fc.stringMatching(/^[A-Za-z0-9 _-]{1,24}$/).filter(s => s.trim().length > 0);
  const arbCoopFighter = fc.constantFrom(...COOP_FIGHTER_NAMES);
  const arbCoopPhase = fc.constantFrom(...COOP_PHASES);
  const arbCoopNodeKind = fc.constantFrom(...COOP_NODE_KINDS);
  const arbCoopGiftKind = fc.constantFrom(...COOP_GIFT_KINDS);
  const arbCoopEmote = fc.constantFrom(...COOP_EMOTE_KINDS);
  const arbCoopParryPhase = fc.constantFrom(...COOP_PARRY_PHASES);
  const arbThemePacks = fc.uniqueArray(fc.constantFrom(...COOP_THEME_PACK_IDS), { minLength: 0, maxLength: 3 });

  const arbValidClientMessage: fc.Arbitrary<CoopClientMessage> = fc.oneof(
    fc.record({
      type: fc.constant<'JOIN'>('JOIN'),
      playerId: arbCleanId,
      name: arbSafeLabel,
      fighter: arbCoopFighter,
      sessionToken: arbCleanId,
    }),
    fc.record({
      type: fc.constant<'UPDATE_LOBBY'>('UPDATE_LOBBY'),
      fighter: arbCoopFighter,
      name: arbSafeLabel,
      ascension: fc.integer({ min: 0, max: 20 }),
      seed: fc.integer({ min: 1, max: 0x7fffffff }),
      themePacks: arbThemePacks,
      ready: fc.boolean(),
    }),
    fc.record({
      type: fc.constant<'START_CLIMB'>('START_CLIMB'),
      seed: fc.integer({ min: 1, max: 0x7fffffff }),
      ascension: fc.integer({ min: 0, max: 20 }),
      themePacks: arbThemePacks,
    }),
    fc.record({
      type: fc.constant<'VOTE_NODE'>('VOTE_NODE'),
      nodeId: fc.option(arbCleanId, { nil: null }),
      nodeKind: arbCoopNodeKind,
      confirm: fc.boolean(),
    }),
    fc.record({
      type: fc.constant<'PHASE_READY'>('PHASE_READY'),
      ready: fc.boolean(),
      nextPhase: arbCoopPhase,
      act: fc.integer({ min: 1, max: 20 }),
      floor: fc.integer({ min: 1, max: 200 }),
      force: fc.boolean(),
    }),
    fc.constant<CoopClientMessage>({ type: 'CANCEL_PREVIEW' }),
    fc.record({
      type: fc.constant<'START_FIGHT'>('START_FIGHT'),
      fightId: arbCleanId,
      nodeId: arbCleanId,
      foeName: arbSafeLabel,
      bossMaxHp: fc.integer({ min: 1, max: COOP_MAX_BOSS_HP }),
      totalWaves: fc.integer({ min: 1, max: 10 }),
      timerSec: fc.integer({ min: 10, max: 900 }),
      parryCooldownMs: fc.integer({ min: 500, max: 60_000 }),
      parryWindupMs: fc.integer({ min: 500, max: 60_000 }),
      parryStaggerMs: fc.integer({ min: 500, max: 30_000 }),
    }),
    fc.record({
      type: fc.constant<'DEAL_DAMAGE'>('DEAL_DAMAGE'),
      amount: fc.integer({ min: 0, max: COOP_MAX_SINGLE_HIT_DAMAGE }),
      setIndex: fc.integer({ min: 0, max: 500 }),
      combo: fc.integer({ min: 0, max: 999 }),
      isRainbow: fc.boolean(),
      isPerfect: fc.boolean(),
      label: arbSafeLabel,
      waveIndex: fc.integer({ min: 0, max: 10 }),
    }),
    fc.record({
      type: fc.constant<'PARRY_REPORT'>('PARRY_REPORT'),
      kind: fc.constantFrom<'parry' | 'perfect' | 'windup_start' | 'windup_expired'>(
        'parry',
        'perfect',
        'windup_start',
        'windup_expired'
      ),
      parryPhase: arbCoopParryPhase,
      msLeft: fc.integer({ min: 0, max: 60_000 }),
      durationMs: fc.integer({ min: 0, max: 60_000 }),
      staggerMs: fc.integer({ min: 500, max: 30_000 }),
    }),
    fc.record({
      type: fc.constant<'BOARD_COUNTER_STATUS'>('BOARD_COUNTER_STATUS'),
      hasCounter: fc.boolean(),
    }),
    fc.record({
      type: fc.constant<'SYNERGY_DELTA'>('SYNERGY_DELTA'),
      deltas: fc.dictionary(
        fc.constantFrom(...COOP_SYNERGY_ATTR_IDS),
        fc.integer({ min: 1, max: 500 }),
        { minKeys: 1, maxKeys: 5 }
      ),
    }),
    fc.record({
      type: fc.constant<'PLAYER_HEART_UPDATE'>('PLAYER_HEART_UPDATE'),
      hearts: fc.integer({ min: 0, max: 50 }),
      maxHearts: fc.integer({ min: 1, max: 50 }),
      combo: fc.integer({ min: 0, max: 999 }),
    }),
    fc.constant<CoopClientMessage>({ type: 'FIGHT_TIMEOUT' }),
    fc.record({
      type: fc.constant<'TIME_DELTA'>('TIME_DELTA'),
      deltaSec: fc.integer({ min: 1, max: 60 }).chain(n => fc.constantFrom(n, -n)),
    }),
    fc.record({
      type: fc.constant<'SYNC_PLAYER_STATE'>('SYNC_PLAYER_STATE'),
      build: fc.record({
        fighter: arbCoopFighter,
        hearts: fc.integer({ min: 0, max: 5 }),
        maxHearts: fc.integer({ min: 5, max: 10 }),
        coins: fc.integer({ min: 0, max: 10000 }),
        weapons: fc.array(arbCleanId, { maxLength: 6 }),
        weaponLevels: fc.dictionary(arbCleanId, fc.integer({ min: 1, max: 5 }), { maxKeys: 6 }),
        skillNodes: fc.array(arbCleanId, { maxLength: 8 }),
      }),
    }),
    fc.record({
      type: fc.constant<'SEND_GIFT'>('SEND_GIFT'),
      kind: arbCoopGiftKind,
      targetPlayerId: arbCleanId,
      label: arbSafeLabel,
    }),
    fc.record({
      type: fc.constant<'EMOTE'>('EMOTE'),
      emote: arbCoopEmote,
      text: arbSafeLabel,
    }),
    fc.record({
      type: fc.constant<'SET_PHASE'>('SET_PHASE'),
      phase: arbCoopPhase,
      act: fc.integer({ min: 1, max: 20 }),
      floor: fc.integer({ min: 1, max: 100 }),
      currentNodeId: fc.option(arbCleanId, { nil: null }),
    }),
    fc.constant<CoopClientMessage>({ type: 'REQUEST_SNAPSHOT' }),
    fc.constant<CoopClientMessage>({ type: 'LEAVE_LOBBY' })
  );

  it('satisfies round-trip identity & idempotence for ALL valid Co-Op wire messages and room codes', () => {
    fc.assert(
      fc.property(arbValidClientMessage, msg => {
        const wire = JSON.stringify(msg);
        const parsedFromStr = parseClientMessage(wire);
        const parsedFromObj = parseClientMessage(msg);
        expect(parsedFromStr).not.toBeNull();
        expect(parsedFromObj).toEqual(parsedFromStr);
        // Idempotence: parsing a normalized message again yields exact equality
        expect(parseClientMessage(parsedFromStr)).toEqual(parsedFromStr);
        expect(parsedFromStr!.type).toBe(msg.type);
      }),
      pbtParams({ numRuns: 80 })
    );

    // Room code generation & normalization
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 4, maxLength: 8 }), bytes => {
        const code = generateRoomCode(bytes);
        expect(code).toHaveLength(4);
        expect(isStrictRoomCode(code)).toBe(true);
        for (const ch of code) expect(COOP_CODE_ALPHABET).toContain(ch);
        expect(normalizeRoomCode(`  ${code.toLowerCase()}  `)).toBe(code);
      }),
      pbtParams({ numRuns: 50 })
    );
  });

  it('gracefully rejects or clamps adversarial/malformed/NaN/non-JSON payloads with ZERO unhandled throws', () => {
    const arbAdversarialPayload: fc.Arbitrary<unknown> = fc.oneof(
      fc.anything(),
      fc.string(),
      fc.constantFrom(
        null,
        undefined,
        NaN,
        Infinity,
        -Infinity,
        '{bad json',
        { type: 'DEAL_DAMAGE', amount: NaN },
        { type: 'DEAL_DAMAGE', amount: Infinity },
        { type: 'DEAL_DAMAGE', amount: -100 },
        { type: 'START_FIGHT', nodeId: 'n1', foeName: 'Boss', bossMaxHp: NaN },
        { type: 'START_FIGHT', nodeId: 'n1', foeName: 'Boss', bossMaxHp: -50 },
        { type: 'TIME_DELTA', deltaSec: NaN },
        { type: 'TIME_DELTA', deltaSec: 0 },
        { type: 'PLAYER_HEART_UPDATE', hearts: NaN },
        { type: 'SYNERGY_DELTA', deltas: { burn: NaN, __proto__: 99 } },
        { type: 'SNAPSHOT', snapshot: null, yourPlayerId: 123 },
        { type: 'ERROR', code: 42, message: null },
        {
          type: 'SYNC_PLAYER_STATE',
          build: {
            fighter: 'Sly Fox',
            hearts: 3,
            maxHearts: 3,
            coins: 0,
            weapons: [],
            weaponLevels: {},
            skillNodes: [],
          },
          lockedNodeId: 'a1-r0-c0',
          lockedChallenges: () => 'unserializable',
        },
        {
          type: 'SYNC_PLAYER_STATE',
          build: {
            fighter: 'Sly Fox',
            hearts: 3,
            maxHearts: 3,
            coins: 0,
            weapons: [],
            weaponLevels: {},
            skillNodes: [],
            stats: (() => {
              const c: Record<string, unknown> = {};
              c.self = c;
              return c;
            })(),
          },
        }
      )
    );

    fc.assert(
      fc.property(arbAdversarialPayload, payload => {
        let clientParsed: CoopClientMessage | null = null;
        expect(() => {
          clientParsed = parseClientMessage(payload);
        }).not.toThrow();

        if (clientParsed) {
          // Clamped numeric safety: zero NaN/Infinity anywhere in parsed output
          const serialized = JSON.stringify(clientParsed);
          expect(serialized).not.toContain('NaN');
          expect(serialized).not.toContain('Infinity');
        }

        expect(() => parseServerMessage(payload)).not.toThrow();
        expect(() => parseCreateRoomResponse(payload)).not.toThrow();
        expect(() => parseWardrobeLoadout(payload)).not.toThrow();
        expect(() => parsePlayerHighlightStats(payload)).not.toThrow();
      }),
      pbtParams({ numRuns: 100 })
    );

    // Malformed server messages missing required numeric/structural fields MUST be rejected (`null`)
    fc.assert(
      fc.property(
        fc.constantFrom(
          { type: 'BOSS_DAMAGED' },
          { type: 'BOSS_DAMAGED', fromPlayerId: 'p1', amount: Number.NaN, bossHp: -10, bossMaxHp: 100, seq: 1 },
          { type: 'PLAYER_REVIVED', playerId: 'p1' },
          { type: 'PLAYER_REVIVED', playerId: 'p1', hearts: Number.NaN, seq: 1 },
          { type: 'FIGHT_STARTED', seq: 1 },
          { type: 'TIME_SYNC', seq: 1 }
        ),
        malformedServer => {
          expect(parseServerMessage(malformedServer)).toBeNull();
        }
      ),
      pbtParams({ numRuns: 20 })
    );

    // Server URL normalizer & resolver never throw on arbitrary strings
    fc.assert(
      fc.property(fc.string(), raw => {
        expect(() => normalizeCoopServerBase(raw)).not.toThrow();
        const cfg = resolveCoopServerConfig({ explicitServerUrl: raw });
        expect(cfg.httpBaseUrl).toMatch(/^https?:\/\//);
        expect(cfg.wsBaseUrl).toMatch(/^wss?:\/\//);
      }),
      pbtParams({ numRuns: 50 })
    );

    // Wardrobe & highlight bounds
    fc.assert(
      fc.property(
        fc.constantFrom(...COOP_COSMETIC_SLOTS),
        fc.constantFrom(...COOP_EYE_STYLE_IDS),
        fc.double({ noNaN: false }),
        (slot, eyeStyle, weirdNum) => {
          const w = parseWardrobeLoadout({ [slot]: 'item_1', eyeStyle, swatches: { [slot]: 'gold' } });
          expect(w).toBeDefined();
          expect(w!.eyeStyle).toBe(eyeStyle);
          const hl = parsePlayerHighlightStats({ biggestHit: weirdNum, maxCombo: weirdNum, fastestSetMs: weirdNum });
          expect(hl).toBeDefined();
          expect(Number.isFinite(hl!.biggestHit)).toBe(true);
          expect(hl!.biggestHit).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(hl!.maxCombo)).toBe(true);
          expect(hl!.maxCombo).toBeGreaterThanOrEqual(0);
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  it('enforces Shared-Boss HP monotonicity, finite non-negative clamping, Quick-Gift & Cage/Revive state-machine invariants in COOP_* combat reducer', () => {
    const coopLevel = makeEnemyProbeLevel('Iron Shell', { hp: 800, timer: 120, hearts: 5 });

    fc.assert(
      fc.property(
        arbFighterName,
        arbSeed,
        fc.array(
          fc.oneof(
            { weight: 4, arbitrary: fc.record({ op: fc.constant<'match'>('match'), idx: fc.integer({ min: 0, max: 8 }) }) },
            { weight: 4, arbitrary: fc.record({ op: fc.constant<'ally_dmg'>('ally_dmg'), dmg: fc.integer({ min: 0, max: 250 }) }) },
            { weight: 2, arbitrary: fc.record({ op: fc.constant<'gift'>('gift'), gift: fc.constantFrom<'wild_card' | 'heal' | 'cleanse'>('wild_card', 'heal', 'cleanse') }) },
            { weight: 2, arbitrary: fc.record({ op: fc.constant<'cage'>('cage'), caged: fc.boolean(), reviveHearts: fc.integer({ min: 1, max: 6 }) }) },
            { weight: 2, arbitrary: fc.record({ op: fc.constant<'synergy'>('synergy'), attr: fc.constantFrom(...COOP_SYNERGY_ATTR_IDS), delta: fc.integer({ min: 1, max: 10 }) }) },
            { weight: 2, arbitrary: fc.record({ op: fc.constant<'time'>('time'), timeLeft: fc.integer({ min: 1, max: 120 }) }) }
          ),
          { minLength: 10, maxLength: 20 }
        ),
        (fighter, seed, ops) => {
          const save = { ...createNewSave(), selectedFighter: fighter };
          let s = createRun(coopLevel, save, { seed, overrides: { isCoop: true } });
          expect(s.isCoop).toBe(true);
          assertCoreRunInvariants(s, undefined, { context: 'coop-init' });

          // Solo inertness verification on a sibling solo state
          const solo = createRun(coopLevel, save, { seed });
          expect(runReducer(solo, { type: 'COOP_SYNC_BOSS', foeHp: 10 })).toBe(solo);
          expect(runReducer(solo, { type: 'COOP_SET_CAGED', caged: true })).toBe(solo);
          expect(runReducer(solo, { type: 'COOP_RECEIVE_GIFT', gift: 'wild_card' })).toBe(solo);

          let authoritativeBossHp = s.foeHp;

          for (const step of ops) {
            if (s.status !== 'playing') break;
            const prev = s;

            if (step.op === 'match') {
              const sets = findValidSets(s);
              if (sets.length > 0) {
                const picked = sets[step.idx % sets.length];
                const after = runReducer(s, { type: 'MATCH', cards: picked, resolveWeapons: true });
                if (prev.caged) {
                  // Caged player CANNOT match or deal damage!
                  expect(after).toBe(prev);
                } else {
                  const settled = after.replacing.length > 0
                    ? runReducer(after, { type: 'REPLACE', ids: [...after.replacing] })
                    : after;
                  const localDelta = Math.max(0, prev.foeHp - settled.foeHp);
                  authoritativeBossHp = Math.max(0, authoritativeBossHp - localDelta);
                  s = settled;
                }
              }
            } else if (step.op === 'ally_dmg') {
              // Authoritative server boss HP decreases monotonically under concurrent ally damage reports
              authoritativeBossHp = Math.max(0, authoritativeBossHp - step.dmg);
              s = runReducer(s, {
                type: 'COOP_SYNC_BOSS',
                foeHp: authoritativeBossHp,
                foeMaxHp: prev.foeMaxHp,
                allyHit: { amount: step.dmg, allyName: 'Ally' },
              });
              expect(s.foeHp).toBeLessThanOrEqual(prev.foeHp);
              expect(s.foeHp).toBeGreaterThanOrEqual(0);
              expect(s.foeHp).toBeLessThanOrEqual(s.foeMaxHp);
            } else if (step.op === 'gift') {
              s = runReducer(s, { type: 'COOP_RECEIVE_GIFT', gift: step.gift, fromName: 'Ally' });
              if (step.gift === 'heal' && prev.caged) {
                // Heal gift must NOT revive or heal a caged player
                expect(s.hearts).toBe(prev.hearts);
                expect(s.caged).toBe(true);
              }
            } else if (step.op === 'cage') {
              s = runReducer(s, {
                type: 'COOP_SET_CAGED',
                caged: step.caged,
                reviveHearts: step.reviveHearts,
                rescuedByName: 'Ally',
              });
              if (step.caged) {
                expect(s.caged).toBe(true);
                if (s.hearts !== null) expect(s.hearts).toBe(0);
              } else if (prev.caged) {
                expect(s.caged).toBe(false);
                if (s.hearts !== null && s.maxHearts !== null) {
                  expect(s.hearts).toBeGreaterThanOrEqual(1);
                  expect(s.hearts).toBeLessThanOrEqual(s.maxHearts);
                }
              }
            } else if (step.op === 'synergy') {
              s = runReducer(s, { type: 'COOP_SYNC_SYNERGY', deltas: { [step.attr]: step.delta } });
              expect(s.synergy[step.attr]).toBeGreaterThanOrEqual(prev.synergy[step.attr]);
            } else if (step.op === 'time') {
              s = runReducer(s, { type: 'COOP_SYNC_TIME', timeLeft: step.timeLeft });
              if (s.timeLeft !== null) {
                expect(s.timeLeft).toBeGreaterThanOrEqual(0);
              }
            }

            assertCoreRunInvariants(s, prev, { context: `coop-op:${step.op}` });
          }

          // Adversarial NaN / negative payload guard on COOP_SYNC_BOSS, COOP_SYNC_TIME, COOP_SET_CAGED
          if (s.status === 'playing') {
            const afterNanBoss = runReducer(s, { type: 'COOP_SYNC_BOSS', foeHp: Number.NaN });
            expect(Number.isFinite(afterNanBoss.foeHp)).toBe(true);
            expect(afterNanBoss.foeHp).toBeGreaterThanOrEqual(0);

            const afterNegBoss = runReducer(s, { type: 'COOP_SYNC_BOSS', foeHp: -999 });
            expect(afterNegBoss.foeHp).toBe(0);

            const afterNanTime = runReducer(s, { type: 'COOP_SYNC_TIME', timeLeft: Number.NaN });
            if (afterNanTime.timeLeft !== null) {
              expect(Number.isFinite(afterNanTime.timeLeft)).toBe(true);
            }

            const cagedForRevive = runReducer(s, { type: 'COOP_SET_CAGED', caged: true });
            const afterNanRevive = runReducer(cagedForRevive, {
              type: 'COOP_SET_CAGED',
              caged: false,
              reviveHearts: Number.NaN,
            });
            if (afterNanRevive.hearts !== null) {
              expect(Number.isFinite(afterNanRevive.hearts)).toBe(true);
              expect(afterNanRevive.hearts).toBeGreaterThanOrEqual(1);
            }
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('enforces Co-Op Summit helpers (voting consensus, ready barrier, shop/campfire gifting & Glass Cannon 1-HP lock)', () => {
    fc.assert(
      fc.property(
        arbFighterName,
        arbSeed,
        fc.array(fc.constantFrom('a1-r0-c0', 'a1-r0-c1', 'a1-r0-c2', 'invalid-node', null), { minLength: 2, maxLength: 4 }),
        fc.array(fc.boolean(), { minLength: 2, maxLength: 4 }),
        fc.integer({ min: 1, max: 10 }),
        (fighter, seed, votes, readies, healAmt) => {
          // Map vote consensus law
          const pids = votes.map((_, i) => `p${i}`);
          const voteMap: Record<string, string | null> = {};
          pids.forEach((p, i) => {
            voteMap[p] = votes[i];
          });
          const reachable = ['a1-r0-c0', 'a1-r0-c1', 'a1-r0-c2'];
          const consensus = evaluateMapVoteConsensus(voteMap, pids, reachable);
          const validVotes = votes.filter((v): v is Exclude<typeof v, null> => v !== null && reachable.includes(v));
          expect(consensus.votedCount).toBe(validVotes.length);
          expect(consensus.totalPlayers).toBe(pids.length);
          if (consensus.status === 'agreed') {
            expect(validVotes.length).toBe(pids.length);
            expect(new Set(validVotes).size).toBe(1);
            expect(consensus.agreedNodeId).toBe(validVotes[0]);
          } else {
            expect(consensus.agreedNodeId).toBeNull();
          }

          // Ready barrier law
          const rPids = readies.map((_, i) => `r${i}`);
          const readyMap: Record<string, boolean> = {};
          rPids.forEach((p, i) => {
            readyMap[p] = readies[i];
          });
          const barrier = evaluateReadyBarrier(readyMap, rPids);
          expect(barrier.allReady).toBe(readies.every(Boolean));
          expect(barrier.readyCount).toBe(readies.filter(Boolean).length);

          // Shop/Campfire gifting & Glass Cannon 1-HP lock preservation
          const glassNode = skillTreeOf(fighter).find(n => isGlassCannonNode(n))!;
          const run = createSpireRun(fighter, 0, seed);
          const richShopRun: SpireRun = {
            ...run,
            coins: 500,
            phase: 'shop',
            shop: {
              weapons: [{ weaponId: 'pinata', level: 1, price: 40 }],
              upgrades: [],
              healCost: 25,
              healAmount: 2,
              healed: false,
              forgeCost: 30,
              forged: false,
              rerollCost: 15,
              rerolls: 0,
            },
          };

          const healGift = applyCoopShopGiftHeal(richShopRun);
          expect(healGift).not.toBeNull();
          expect(healGift!.run.coins).toBe(richShopRun.coins - 25);

          const weaponGift = applyCoopShopGiftWeapon(richShopRun, 0);
          expect(weaponGift).not.toBeNull();
          expect(weaponGift!.run.shop!.weapons[0].sold).toBe(true);

          // Receiving heal gift on Glass Cannon climber NEVER exceeds 1 HP
          const glassAlly = clampSpireRunHearts({ ...run, skillNodes: [glassNode.id] });
          const healedGlass = applyCoopReceivedHeal(glassAlly, healAmt);
          expect(healedGlass.gained).toBe(0);
          expect(healedGlass.run.maxHearts).toBe(1);
          expect(healedGlass.run.hearts).toBe(1);

          // Receiving weapon gift obeys MAX_SUMMIT_WEAPONS belt cap
          const received = applyCoopReceivedWeaponGift(run, 'pinata', 1);
          assertSpireRunInvariants(received.run, 'coopReceivedWeaponGift');

          // Campfire Heal Ally & Duo Forge respect Glass Cannon & weapon level bounds
          const campGlass: SpireRun = {
            ...glassAlly,
            phase: 'campfire',
            campfire: { healAmount: 2, skillOptions: [], resolved: false },
          };
          const campHealed = applyCoopCampfireHealAlly(campGlass, 'Fox', healAmt);
          expect(campHealed).not.toBeNull();
          assertSpireRunInvariants(campHealed!.run, 'coopCampfireHealAlly:glass');

          const campForge: SpireRun = {
            ...run,
            phase: 'campfire',
            campfire: { healAmount: 2, skillOptions: [], resolved: false },
          };
          const duoForged = applyCoopCampfireDuoForge(campForge, run.weapons[0], 'Fox');
          expect(duoForged).not.toBeNull();
          assertSpireRunInvariants(duoForged!.run, 'coopCampfireDuoForge');

          const sparkRes = applyCoopReceivedDuoForgeSpark(run);
          assertSpireRunInvariants(sparkRes.run, 'coopReceivedDuoForgeSpark');
        }
      ),
      pbtParams({ numRuns: 24 })
    );
  });

  it('keeps CoopClient snapshot state valid, monotonic & crash-free under fuzzed WebSocket server streams and malformed frames', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.oneof(
            fc.record({ kind: fc.constant<'dmg'>('dmg'), from: fc.constantFrom('p1', 'p2'), amount: fc.integer({ min: 0, max: 300 }) }),
            fc.record({ kind: fc.constant<'cage'>('cage'), playerId: fc.constantFrom('p1', 'p2') }),
            fc.record({ kind: fc.constant<'rescue'>('rescue'), playerId: fc.constantFrom('p1', 'p2'), progress: fc.integer({ min: 1, max: 3 }) }),
            fc.record({ kind: fc.constant<'revive'>('revive'), playerId: fc.constantFrom('p1', 'p2'), hearts: fc.integer({ min: 1, max: 3 }) }),
            fc.record({
              kind: fc.constant<'corrupt'>('corrupt'),
              raw: fc.constantFrom(
                'not-json',
                '{}',
                '{"type":"UNKNOWN"}',
                '{"type":"ERROR"}',
                '{"type":"BOSS_DAMAGED"}',
                '{"type":"BOSS_DAMAGED","fromPlayerId":"p2","amount":-50,"bossHp":-10,"bossMaxHp":1000,"seq":99}',
                '{"type":"PLAYER_REVIVED","playerId":"p1"}'
              ),
            })
          ),
          { minLength: 8, maxLength: 18 }
        ),
        events => {
          let lastSocket: MockCoopWebSocket | null = null;
          class TestSocket extends MockCoopWebSocket {
            constructor(url: string) {
              super(url);
              lastSocket = this;
            }
          }

          const client = new CoopClient({
            serverUrl: 'https://coop.test.local',
            playerId: 'p1',
            name: 'Tabby',
            fighter: 'Orange Tabby',
            WebSocketImpl: TestSocket,
            heartbeatMs: 60_000,
          });

          try {
            client.connect('K7NP');
            expect(lastSocket).not.toBeNull();
            lastSocket!.simulateOpen();

            const initSnap = makeCoopRoomSnapshot();
            lastSocket!.simulateMessage({
              type: 'SNAPSHOT',
              snapshot: initSnap,
              yourPlayerId: 'p1',
              sessionToken: 'tok-1',
            } satisfies CoopServerMessage);

            let seq = 2;
            let bossHp = initSnap.fight!.bossHp;

            for (const ev of events) {
              const prevSnap = client.getSnapshot()!;
              const prevSeq = prevSnap.seq;
              const prevBossHp = prevSnap.fight!.bossHp;

              if (ev.kind === 'corrupt') {
                expect(() => lastSocket!.simulateMessage(ev.raw)).not.toThrow();
              } else if (ev.kind === 'dmg') {
                bossHp = Math.max(0, bossHp - ev.amount);
                lastSocket!.simulateMessage({
                  type: 'BOSS_DAMAGED',
                  fromPlayerId: ev.from,
                  amount: ev.amount,
                  bossHp,
                  bossMaxHp: initSnap.fight!.bossMaxHp,
                  lethal: bossHp === 0,
                  seq: seq++,
                } satisfies CoopServerMessage);
              } else if (ev.kind === 'cage') {
                lastSocket!.simulateMessage({
                  type: 'PLAYER_CAGED',
                  playerId: ev.playerId,
                  rescueProgress: 0,
                  rescueNeeded: 3,
                  seq: seq++,
                } satisfies CoopServerMessage);
              } else if (ev.kind === 'rescue') {
                lastSocket!.simulateMessage({
                  type: 'PLAYER_RESCUE_PROGRESS',
                  playerId: ev.playerId,
                  rescuerPlayerId: ev.playerId === 'p1' ? 'p2' : 'p1',
                  rescueProgress: ev.progress,
                  rescueNeeded: 3,
                  seq: seq++,
                } satisfies CoopServerMessage);
              } else if (ev.kind === 'revive') {
                lastSocket!.simulateMessage({
                  type: 'PLAYER_REVIVED',
                  playerId: ev.playerId,
                  hearts: ev.hearts,
                  reason: 'ally_sets',
                  seq: seq++,
                } satisfies CoopServerMessage);
              }

              const cur = client.getSnapshot()!;
              expect(cur.seq).toBeGreaterThanOrEqual(prevSeq);
              expect(Number.isFinite(cur.fight!.bossHp)).toBe(true);
              expect(cur.fight!.bossHp).toBeGreaterThanOrEqual(0);
              expect(cur.fight!.bossHp).toBeLessThanOrEqual(prevBossHp);
              for (const p of cur.players) {
                expect(Number.isFinite(p.hearts)).toBe(true);
                expect(p.hearts).toBeGreaterThanOrEqual(0);
                if (p.caged) expect(p.hearts).toBe(0);
              }
            }
          } finally {
            client.dispose();
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });
});
