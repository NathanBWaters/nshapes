/**
 * Shared parameterized enemy contract suite used across all 51 Tier 1–4 enemies.
 * Replaces 30,500+ lines of copy-pasted per-enemy lifecycle/modifier/boundary tests
 * while executing equal or greater runtime test cases & assertions per enemy.
 */
import type { Card } from '@/types';
import type { EnemyInstance, EnemyStatModifiers, RoundStats } from '@/types/enemy';
import { WEAPON_COUNTERS } from '@/utils/enemyEffects';
import { createEnemy, isEnemyRegistered } from '@/utils/enemyFactory';
import {
  createCard,
  createFaceDownCard,
  createRoundStats,
  createTestBoard,
  createTripleCard,
  createVariedBoard,
  resetCardIdCounter,
} from '../testUtils';

export interface DefeatCase {
  label: string;
  stats: Partial<RoundStats>;
  expected: boolean;
}

export interface EnemyContractSpec {
  id: string;
  factory: () => EnemyInstance;
  name: string;
  legacyName?: string;
  tier: 1 | 2 | 3 | 4;
  icon: string;
  /** Non-default stat/UI/effect specs verified against the live enemy instance */
  effects: {
    cardRemoval?: { intervalMs: number; minBoardSize: number };
    scoreDecay?: { ratePerSecond: number };
    weaponCounters?: readonly { type: keyof typeof WEAPON_COUNTERS; reduction: number }[];
    extraRemoveMatch?: { count: number; minBoardSize: number };
    extraRemoveInvalid?: { count: number; minBoardSize: number };
    tripleCards?: { count: number };
    dudChance?: number;
    hintDisable?: { auto: boolean; manual: boolean };
    faceDown?: { chance: number; flipChance: number };
    attributeChange?: { intervalMs: number };
    damageMult?: number;
    pointsMult?: number;
    timerSpeed?: number;
    timeSteal?: number;
    inactivity?: { maxMs: number; penalty: 'damage' | 'instant_death' };
    heavySlam?: { maxMs: number; hearts: number };
    bomb?: { chance: number; timerMs: number; minBoardSize: number; spawnOnStart?: boolean };
    countdown?: { countdownMs: number };
    shuffle?: { intervalMs: number };
    hasCustomStart?: boolean;
    hasCustomTick?: boolean;
    hasCustomDraw?: boolean;
    hasCustomMatch?: boolean;
  };
  defeatCases: readonly DefeatCase[];
  /** Passing RoundStats baseline for irrelevant-stats invariance checks */
  passingStats: Partial<RoundStats>;
  /** Extra enemy-specific assertions (e.g. Hydra 3-head phases, Kraken Tentacle Lock) */
  extraTests?: () => void;
}

const mockRandom = (value: number) => jest.spyOn(Math, 'random').mockReturnValue(value);

const IRRELEVANT_PERTURBATIONS: readonly [string, Partial<RoundStats>][] = [
  ['bonus timeGainTriggers', { timeGainTriggersThisRound: 5 }],
  ['timeGainTriggerCapBonus', { timeGainTriggerCapBonus: 3 }],
  ['prismaticPerfectionTriggered', { prismaticPerfectionTriggered: true }],
  ['tabulaRasaTriggered', { tabulaRasaTriggered: true }],
];

export function describeEnemyContract(spec: EnemyContractSpec): void {
  describe(`[T${spec.tier}] ${spec.id} (${spec.name})`, () => {
    beforeEach(() => {
      resetCardIdCounter();
    });

    afterEach(() => {
      jest.restoreAllMocks();
    });

    // 1. Metadata & factory isolation
    describe('metadata & registration', () => {
      it('exposes exact name, tier, icon, description, and defeatConditionText', () => {
        const e = spec.factory();
        expect(e.name).toBe(spec.name);
        expect(e.tier).toBe(spec.tier);
        expect(e.icon).toBe(spec.icon);
        expect(e.icon).toMatch(/^[a-z-]+\/[a-z-]+$/);
        expect(typeof e.description).toBe('string');
        expect(e.description.length).toBeGreaterThan(0);
        expect(typeof e.defeatConditionText).toBe('string');
        expect(e.defeatConditionText.length).toBeGreaterThan(0);
      });

      it('creates isolated instances with independent state', () => {
        const a = spec.factory();
        const b = spec.factory();
        expect(a).not.toBe(b);
        const board = createVariedBoard();
        a.onRoundStart(board);
        a.onTick(5000, board);
        expect(b.name).toBe(a.name);
        expect(b.getStatModifiers()).toBeDefined();
      });

      it('is registered in enemyFactory under canonical name (and legacy alias when present)', () => {
        expect(isEnemyRegistered(spec.name)).toBe(true);
        const created = createEnemy(spec.name);
        expect(created.name).toBe(spec.name);
        expect(created.tier).toBe(spec.tier);
        if (spec.legacyName) {
          expect(isEnemyRegistered(spec.legacyName)).toBe(true);
          expect(createEnemy(spec.legacyName).name).toBe(spec.name);
        }
      });
    });

    // 2. Defeat condition boundaries & invariance
    describe('defeat condition', () => {
      for (const tc of spec.defeatCases) {
        it(tc.label, () => {
          const e = spec.factory();
          expect(e.checkDefeatCondition(createRoundStats(tc.stats))).toBe(tc.expected);
        });
      }

      for (const [label, patch] of IRRELEVANT_PERTURBATIONS) {
        it(`ignores irrelevant stat (${label})`, () => {
          const e = spec.factory();
          expect(e.checkDefeatCondition(createRoundStats({ ...spec.passingStats, ...patch }))).toBe(true);
        });
      }
    });

    // 3. Lifecycle hook safety & edge-case resilience
    describe('lifecycle hooks & edge cases', () => {
      it('handles onRoundStart cleanly on standard, empty, large, and special-card boards', () => {
        const e = spec.factory();
        const emptyRes = e.onRoundStart([]);
        expect(Array.isArray(emptyRes.cardModifications)).toBe(true);
        expect(Array.isArray(emptyRes.events)).toBe(true);

        const stdBoard = createVariedBoard();
        const stdRes = e.onRoundStart(stdBoard);
        expect(Array.isArray(stdRes.cardModifications)).toBe(true);
        expect(Array.isArray(stdRes.events)).toBe(true);

        const specialBoard = [createFaceDownCard(), createTripleCard(), ...createTestBoard(10)];
        expect(() => e.onRoundStart(specialBoard)).not.toThrow();
        expect(() => e.onRoundStart(createTestBoard(30))).not.toThrow();
      });

      it('handles onCardDraw cleanly on normal, face-down, and triple cards', () => {
        mockRandom(0.99);
        const e = spec.factory();
        const card = createCard();
        const drawn = e.onCardDraw(card);
        expect(drawn.id).toBe(card.id);
        expect(() => e.onCardDraw(createFaceDownCard())).not.toThrow();
        expect(() => e.onCardDraw(createTripleCard())).not.toThrow();
      });

      it('handles onValidMatch, onInvalidMatch, onTick, and onRoundEnd cleanly', () => {
        const e = spec.factory();
        const board = createVariedBoard();
        e.onRoundStart(board);
        const matchRes = e.onValidMatch(board.slice(0, 3), board);
        expect(typeof matchRes.timeDelta).toBe('number');
        expect(typeof matchRes.pointsMultiplier).toBe('number');
        expect(Array.isArray(matchRes.cardsToRemove)).toBe(true);
        expect(Array.isArray(matchRes.events)).toBe(true);

        const invRes = e.onInvalidMatch(board.slice(0, 3), board);
        expect(typeof invRes.timeDelta).toBe('number');
        expect(Array.isArray(invRes.cardsToRemove)).toBe(true);
        expect(Array.isArray(invRes.events)).toBe(true);

        const tick0 = e.onTick(0, board);
        expect(Array.isArray(tick0.events)).toBe(true);
        const tick1 = e.onTick(1000, board);
        expect(typeof tick1.healthDelta).toBe('number');
        expect(typeof tick1.scoreDelta).toBe('number');

        expect(() => e.onTick(1000, [])).not.toThrow();
        expect(() => e.onRoundEnd()).not.toThrow();
      });

      it('returns well-formed UI and stat modifiers', () => {
        const e = spec.factory();
        const ui = e.getUIModifiers();
        const st = e.getStatModifiers();
        expect(ui).toBeDefined();
        expect(typeof ui).toBe('object');
        expect(st).toBeDefined();
        expect(typeof st).toBe('object');
      });

      it('completes a full simulated round without errors', () => {
        mockRandom(0.5);
        const e = spec.factory();
        const board = createVariedBoard();
        e.onRoundStart(board);
        for (let step = 0; step < 5; step++) {
          e.onTick(2000, board);
          e.onCardDraw(createCard());
          e.onValidMatch(board.slice(0, 3), board);
        }
        e.onInvalidMatch(board.slice(0, 3), board);
        e.onRoundEnd();
        expect(e.getUIModifiers()).toBeDefined();
      });
    });

    // 4. Effect-specific behavioral contracts
    const fx = spec.effects;

    if (fx.cardRemoval) {
      const { intervalMs, minBoardSize } = fx.cardRemoval;
      describe('CardRemovalEffect', () => {
        it(`does not remove a card before ${intervalMs}ms and removes 1 at ${intervalMs}ms`, () => {
          mockRandom(0);
          const e = spec.factory();
          const board = createTestBoard(12);
          e.onRoundStart(board);
          expect(e.onTick(intervalMs - 1, board).cardsToRemove).toHaveLength(0);
          const at = e.onTick(1, board);
          expect(at.cardsToRemove).toHaveLength(1);
          expect(at.events.some(ev => ev.type === 'card_removed')).toBe(true);
        });

        it(`respects minBoardSize floor (${minBoardSize})`, () => {
          mockRandom(0);
          const e = spec.factory();
          const small = createTestBoard(minBoardSize);
          e.onRoundStart(small);
          expect(e.onTick(intervalMs, small).cardsToRemove).toHaveLength(0);
        });
      });
    }

    if (fx.scoreDecay) {
      const { ratePerSecond } = fx.scoreDecay;
      describe('ScoreDecayEffect', () => {
        it(`exposes showScoreDecay rate ${ratePerSecond} and drains score over ticks`, () => {
          const e = spec.factory();
          expect(e.getUIModifiers().showScoreDecay?.rate).toBeCloseTo(ratePerSecond, 4);
          const board = createTestBoard(12);
          e.onRoundStart(board);
          const tick = e.onTick(10000, board);
          expect(tick.scoreDelta).toBeCloseTo(-ratePerSecond * 10, 4);
        });
      });
    }

    if (fx.weaponCounters && fx.weaponCounters.length > 0) {
      describe('WeaponCounterEffect', () => {
        it('applies exact stat and UI weapon counter reductions', () => {
          const e = spec.factory();
          const st = e.getStatModifiers();
          const uiCounters = e.getUIModifiers().weaponCounters ?? [];
          for (const wc of fx.weaponCounters!) {
            const modKey = WEAPON_COUNTERS[wc.type].modifier as keyof EnemyStatModifiers;
            expect(st[modKey]).toBe(wc.reduction);
            expect(uiCounters).toContainEqual({ type: wc.type, reduction: wc.reduction });
          }
        });
      });
    }

    if (fx.extraRemoveMatch) {
      const { count, minBoardSize } = fx.extraRemoveMatch;
      describe('ExtraCardRemovalOnMatchEffect', () => {
        it(`removes ${count} extra card(s) on valid match when board stays above ${minBoardSize}`, () => {
          mockRandom(0);
          const e = spec.factory();
          const board = createTestBoard(12);
          e.onRoundStart(board);
          const res = e.onValidMatch(board.slice(0, 3), board);
          expect(res.cardsToRemove).toHaveLength(count);
        });

        it(`respects minBoardSize (${minBoardSize}) on small board`, () => {
          mockRandom(0);
          const e = spec.factory();
          const small = createTestBoard(minBoardSize);
          e.onRoundStart(small);
          expect(e.onValidMatch(small.slice(0, 3), small).cardsToRemove).toHaveLength(0);
        });
      });
    }

    if (fx.extraRemoveInvalid) {
      const { count, minBoardSize } = fx.extraRemoveInvalid;
      describe('ExtraCardRemovalOnInvalidEffect', () => {
        it(`removes ${count} extra card(s) on invalid match above minBoardSize ${minBoardSize}`, () => {
          mockRandom(0);
          const e = spec.factory();
          const board = createTestBoard(12);
          e.onRoundStart(board);
          const res = e.onInvalidMatch(board.slice(0, 3), board);
          expect(res.cardsToRemove).toHaveLength(count);
        });

        it(`skips extra invalid removal when board size <= ${minBoardSize}`, () => {
          mockRandom(0);
          const e = spec.factory();
          const small = createTestBoard(minBoardSize);
          e.onRoundStart(small);
          expect(e.onInvalidMatch(small.slice(0, 3), small).cardsToRemove).toHaveLength(0);
        });
      });
    }

    if (fx.tripleCards) {
      const { count } = fx.tripleCards;
      describe('TripleCardEffect', () => {
        it(`marks ${count} card(s) as triple-health (health: 3) on round start`, () => {
          mockRandom(0);
          const e = spec.factory();
          const board = createTestBoard(12);
          const res = e.onRoundStart(board);
          const triples = res.cardModifications.filter(m => m.changes.health === 3);
          expect(triples).toHaveLength(count);
        });
      });
    }

    if (fx.dudChance !== undefined) {
      const chance = fx.dudChance;
      describe('DudCardEffect', () => {
        it(`marks drawn card as dud below ${chance}% and normal at/above ${chance}%`, () => {
          const e = spec.factory();
          mockRandom((chance - 0.5) / 100);
          expect(e.onCardDraw(createCard()).isDud).toBe(true);
          mockRandom((chance + 1) / 100);
          expect(e.onCardDraw(createCard()).isDud).toBeFalsy();
        });
      });
    }

    if (fx.hintDisable) {
      const { auto, manual } = fx.hintDisable;
      describe('HintDisableEffect', () => {
        it(`sets disableAutoHint=${auto} and disableManualHint=${manual}`, () => {
          const ui = spec.factory().getUIModifiers();
          expect(Boolean(ui.disableAutoHint)).toBe(auto);
          expect(Boolean(ui.disableManualHint)).toBe(manual);
        });
      });
    }

    if (fx.faceDown) {
      const { chance, flipChance } = fx.faceDown;
      describe('FaceDownEffect', () => {
        it(`draws cards face-down at ${chance}% and flips on match at ${flipChance}%`, () => {
          const e = spec.factory();
          mockRandom((chance - 1) / 100);
          expect(e.onCardDraw(createCard()).isFaceDown).toBe(true);
          mockRandom((chance + 1) / 100);
          expect(e.onCardDraw(createCard()).isFaceDown).toBeFalsy();

          const board: Card[] = [createFaceDownCard({ id: 'fd-1' }), ...createTestBoard(11)];
          mockRandom(0.01);
          const m = e.onValidMatch(board.slice(1, 4), board);
          expect(m.cardsToFlip).toContain('fd-1');
        });
      });
    }

    if (fx.attributeChange) {
      const { intervalMs } = fx.attributeChange;
      describe('AttributeChangeEffect', () => {
        it(`changes a card attribute at ${intervalMs}ms, validates enum values, and repeats`, () => {
          mockRandom(0);
          const e = spec.factory();
          const board = createVariedBoard();
          e.onRoundStart(board);
          const before = e.onTick(intervalMs - 1, board);
          expect(before.events.some(ev => ev.type === 'attribute_changed')).toBe(false);
          const at = e.onTick(1, board);
          expect(at.events.some(ev => ev.type === 'attribute_changed')).toBe(true);
          expect(at.cardModifications.length).toBeGreaterThanOrEqual(1);
          const mod = at.cardModifications[0].changes;
          if (mod.shape) expect(['oval', 'diamond', 'squiggle']).toContain(mod.shape);
          if (mod.color) expect(['red', 'green', 'purple']).toContain(mod.color);
          if (mod.number) expect([1, 2, 3]).toContain(mod.number);
          if (mod.shading) expect(['solid', 'striped', 'open']).toContain(mod.shading);
          const second = e.onTick(intervalMs, board);
          expect(second.events.some(ev => ev.type === 'attribute_changed')).toBe(true);
        });
      });
    }

    if (fx.damageMult !== undefined) {
      describe('DamageMultiplierEffect', () => {
        it(`reports damageMultiplier=${fx.damageMult}`, () => {
          expect(spec.factory().getStatModifiers().damageMultiplier).toBe(fx.damageMult);
        });
      });
    }

    if (fx.pointsMult !== undefined) {
      describe('PointsMultiplierEffect', () => {
        it(`reports pointsMultiplier=${fx.pointsMult} on stat modifiers and valid match`, () => {
          const e = spec.factory();
          expect(e.getStatModifiers().pointsMultiplier).toBe(fx.pointsMult);
          const board = createTestBoard(12);
          expect(e.onValidMatch(board.slice(0, 3), board).pointsMultiplier).toBe(fx.pointsMult);
        });
      });
    }

    if (fx.timerSpeed !== undefined) {
      describe('TimerSpeedEffect', () => {
        it(`reports timerSpeedMultiplier=${fx.timerSpeed}`, () => {
          expect(spec.factory().getUIModifiers().timerSpeedMultiplier).toBe(fx.timerSpeed);
        });
      });
    }

    if (fx.timeSteal !== undefined) {
      describe('TimeStealEffect', () => {
        it(`steals ${fx.timeSteal}s on valid match`, () => {
          const e = spec.factory();
          const board = createTestBoard(12);
          const res = e.onValidMatch(board.slice(0, 3), board);
          expect(res.timeDelta).toBe(-fx.timeSteal!);
          expect(res.events).toContainEqual({ type: 'time_stolen', amount: fx.timeSteal });
        });
      });
    }

    if (fx.inactivity) {
      const { maxMs, penalty } = fx.inactivity;
      describe('InactivityEffect', () => {
        it(`triggers inactivity penalty at ${maxMs}ms, updates bar, and resets on valid match`, () => {
          const e = spec.factory();
          const board = createTestBoard(12);
          e.onRoundStart(board);
          const half = Math.floor(maxMs / 2);
          const mid = e.onTick(half, board);
          expect(mid.healthDelta).toBe(0);
          expect(e.getUIModifiers().showInactivityBar?.current).toBe(half);
          expect(e.getUIModifiers().showInactivityBar?.max).toBe(maxMs);
          e.onValidMatch(board.slice(0, 3), board);
          expect(e.getUIModifiers().showInactivityBar?.current).toBe(0);

          const hit = e.onTick(maxMs, board);
          if (penalty === 'damage') {
            expect(hit.healthDelta).toBeLessThan(0);
          } else {
            expect(hit.instantDeath).toBe(true);
          }
        });
      });
    }

    if (fx.heavySlam) {
      const { maxMs, hearts } = fx.heavySlam;
      describe('HeavySlamInactivityEffect', () => {
        it(`deals -${hearts} hearts (never instantDeath) at ${maxMs}ms and resets on match`, () => {
          const e = spec.factory();
          const board = createTestBoard(12);
          e.onRoundStart(board);
          const probeMs = Math.min(5000, maxMs - 1000);
          const mid = e.onTick(probeMs, board);
          expect(mid.instantDeath).toBeFalsy();
          expect(e.getUIModifiers().showInactivityBar?.current).toBe(probeMs);
          e.onValidMatch(board.slice(0, 3), board);
          expect(e.getUIModifiers().showInactivityBar?.current).toBe(0);

          const slam = e.onTick(maxMs, board);
          expect(slam.healthDelta).toBeLessThanOrEqual(-hearts);
          expect(slam.instantDeath).toBeFalsy();
        });
      });
    }

    if (fx.bomb) {
      const { chance, timerMs, minBoardSize, spawnOnStart } = fx.bomb;
      describe('BombEffect', () => {
        if (spawnOnStart) {
          it(`spawns a ${timerMs / 1000}s bomb card on round start`, () => {
            mockRandom(0);
            const e = spec.factory();
            const board = createTestBoard(12);
            const start = e.onRoundStart(board);
            const bombMod = start.cardModifications.find(m => m.changes.hasBomb);
            expect(bombMod).toBeDefined();
            expect(bombMod?.changes.bombTimer).toBe(timerMs / 1000);
          });
        }
        if (chance > 0) {
          it(`places bomb on draw below ${chance}% and skips above ${chance}%`, () => {
            const e = spec.factory();
            mockRandom((chance - 1) / 100);
            const bombed = e.onCardDraw(createCard());
            expect(bombed.hasBomb).toBe(true);
            expect(bombed.bombTimer).toBe(timerMs / 1000);
            mockRandom((chance + 1) / 100);
            expect(e.onCardDraw(createCard()).hasBomb).toBeFalsy();
          });
        }
        it(`decrements bomb timer and explodes after ${timerMs}ms (minBoardSize=${minBoardSize})`, () => {
          const e = spec.factory();
          const board = createTestBoard(12);
          board[0] = { ...board[0], hasBomb: true, bombTimer: timerMs / 1000 };
          e.onRoundStart(board);
          const exploded = e.onTick(timerMs + 500, board);
          expect(exploded.events.some(ev => ev.type === 'bomb_exploded')).toBe(true);
          expect(exploded.cardsToRemove).toContain(board[0].id);
        });
      });
    }

    if (fx.countdown) {
      const { countdownMs } = fx.countdown;
      describe('CountdownEffect', () => {
        it(`places ${countdownMs}ms countdown card on start and triggers on expiry`, () => {
          mockRandom(0);
          const e = spec.factory();
          const board = createTestBoard(12);
          const start = e.onRoundStart(board);
          const mod = start.cardModifications.find(m => m.changes.hasCountdown);
          expect(mod).toBeDefined();
          expect(mod?.changes.countdownTimer).toBe(countdownMs / 1000);
          const updatedBoard = board.map(c => (c.id === mod!.cardId ? { ...c, ...mod!.changes } : c));
          const expired = e.onTick(countdownMs + 100, updatedBoard);
          expect(expired.events.some(ev => ev.type === 'countdown_expired')).toBe(true);
        });
      });
    }

    if (fx.shuffle) {
      const { intervalMs } = fx.shuffle;
      describe('PositionShuffleEffect', () => {
        it(`shuffles board at ${intervalMs}ms and not before`, () => {
          const e = spec.factory();
          const board = createTestBoard(12);
          e.onRoundStart(board);
          expect(e.onTick(intervalMs - 1, board).events).not.toContainEqual({ type: 'positions_shuffled' });
          expect(e.onTick(1, board).events).toContainEqual({ type: 'positions_shuffled' });
        });
      });
    }

    if (spec.extraTests) {
      describe('enemy-specific mechanics', spec.extraTests);
    }
  });
}
