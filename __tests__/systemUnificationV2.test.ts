/**
 * Comprehensive verification & regression suite for the NShapes Full-Game
 * Unification V2 Sweep (D1–D10):
 *  - D1: Card Power (`bonusPoints`, no `charge`) vs. Permanent Board Slot Power (`slotBonus`) + Mirror Shard
 *  - D2: Grace vs. Unified Overshield (`shields` + `waveShields`), consumption order, mistake forgiveness,
 *        `shieldBlocked`, `forfeitShield`, and Tabby `Nine Lives` (`nineLives` + `vitality`)
 *  - D3: Manual Hint Ownership (`manualHintCardIds`, clearing `lastHintAtMs`) & Cosmetic `tutorialGlowCardIds`
 *  - D4: Canonical Echo Set Contract (`nextSetMultiplier`/Hot Streak manual-only, `T.echoSet` fold,
 *        Tightrope on Echo, manual-only Nth/Big Scoop/Zoomies/Jackpot, `purgeMarks` all 7 flavors, Tar Pit cleanup)
 *  - D5: Unified Patience (`5000ms` base via `patientWindowMs`) & Real-Time `Deep Freeze`
 *  - D6: `cleanseBoard` = Full Board Wipe (`wipeBoard` + `trapDefused`) & Canonical Seconds `bombTimer`
 *  - D7: `Chain Gang` → Real `BoardConnection` Links (`synergy.links`, NOT `marks`)
 *  - D8: 30-Node Honest Synergy Graph, Untimed `addTime` Fallback, & `Understudy` Synergy Mirroring
 *  - D9: Panda `Grudge` (Heart loss OR Shield block), Panda `0-9/1-9` & `0-10/1-10` independent topology,
 *        Tabby `missingHearts` / no double-dips / `Hot-Blooded`, Fox `Hot Streak` non-infinite cycle,
 *        Corgi `Zoomies` redeal-before-Fetch & selectable-only `grantBonusCards`
 *  - D10: Key P0 Bugfixes (`Grace Conduit`, routed `destroyCards` procs, single-fire Anti-Wipe,
 *         `Wild Card` Holo/Card Power/`jokers-rainbow`, `Hot Potato`/`Long Fuse` fire + `volcanic-toss`,
 *         `Greedy Chest` coins, `Blood Curse` & `Pink Hex`, `Tight Stage`, `reused_slots`/`linked_slots`/
 *         `_lastMatchedNumber`, `whiteout-mirage`, `hellfire-corona`, `prism-refraction`, `mint-completion`,
 *         `red-herring`, `crown-of-thorns`, `demolition-clock`, `quenchShading` on 4-trait, `encore-mask:second-act`)
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import GameBoard from '@/components/GameBoard';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS, getWeaponEvolution } from '@/adventure/data/evolutions';
import { exclusiveConflictFor, getSkillNode, skillTreeOf } from '@/adventure/data/skillTrees';
import {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_META,
  SYNERGY_FILTER_GROUPS,
  WEAPON_SYNERGY_PROFILES,
} from '@/adventure/data/synergy';
import { isCardMarked, isCardSticky } from '@/adventure/engine/cardPredicates';
import { buildBalatroBreakdown } from '@/adventure/fx/MultiplierIgnition';
import { BASE_PATIENCE_MS, MIN_PATIENCE_MS, patientWindowMs } from '@/adventure/engine/passives';
import { baseCardReward, createRun, runReducer } from '@/adventure/engine/run';
import { canSelectCard, isCardSelectable } from '@/adventure/engine/sets';
import {
  beltSynergyOverlapWithOrder,
  effectiveWeaponSynergyAttrs,
  understudyMirrorTargetId,
} from '@/adventure/loadout';
import type { AdventureSave, FeatureFlag, FoeDef, LevelRules, RunState, SynergyAttrId } from '@/adventure/types';
import { alertsOf } from '@/audio/fightAudio';
import type { Card, Color, Shape } from '@/types';
import { createTrapWeaver } from '@/utils/enemies/tier1/trapWeaver';
import { createVenomousCobra } from '@/utils/enemies/tier2/venomousCobra';
import {
  ALL_FEATURES,
  eventsOf,
  findSet,
  playSet,
  relic,
  startFight,
  testLevel,
  testSave,
  withWeapons,
} from './testUtils/adventureFight';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return { sfx: () => undefined, music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  Pattern: 'Pattern',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { testID: `mock-icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

const mkCard = (
  id: string,
  shape: Shape,
  color: Color,
  number: 1 | 2 | 3,
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  selected: false,
  ...extra,
});

const cleanBoard = (): Card[] => [
  mkCard('c0', 'oval', 'red', 1),
  mkCard('c1', 'oval', 'red', 2),
  mkCard('c2', 'oval', 'red', 3),
  mkCard('c3', 'diamond', 'green', 1),
  mkCard('c4', 'diamond', 'green', 2),
  mkCard('c5', 'diamond', 'green', 3),
  mkCard('c6', 'squiggle', 'purple', 1),
  mkCard('c7', 'squiggle', 'purple', 2),
  mkCard('c8', 'squiggle', 'purple', 3),
  mkCard('c9', 'oval', 'green', 1),
  mkCard('c10', 'diamond', 'purple', 2),
  mkCard('c11', 'squiggle', 'red', 3),
];

const startV2Fight = (
  charms: string[] = [],
  equippedEvolutions: Record<string, string> = {},
  opts?: {
    fighter?: AdventureSave['selectedFighter'];
    skillNodes?: AdventureSave['skillNodes'];
    foes?: FoeDef[];
    rules?: Partial<LevelRules>;
    features?: FeatureFlag[];
    seed?: number;
    weaponLevel?: number;
  }
): RunState => {
  const level = testLevel({
    id: '4-5',
    foes: opts?.foes ?? [{ name: 'V2 Dummy', hp: 5000 }],
    rules: {
      boardSize: 12,
      timer: 180,
      attributes: ['shape', 'color', 'number'],
      ...(opts?.rules ?? {}),
    },
  });
  const weaponLevel = opts?.weaponLevel ?? 3;
  const legacyWeaponTiers: Record<string, number> = {};
  for (const w of charms) legacyWeaponTiers[w] = Math.max(0, weaponLevel - 1);
  const save = testSave({
    selectedFighter: opts?.fighter ?? 'Axolotl',
    stars: { '1-10': 3, '2-10': 3 }, // Unlock 5 charm slots so 4+ charm test loadouts never truncate
    armory: charms,
    charms,
    legacyWeaponTiers,
    unlockedWeaponEvolutions: Object.values(equippedEvolutions),
    equippedEvolutions,
    skillNodes: opts?.skillNodes ?? {},
  });
  return createRun(level, save, {
    features: new Set(opts?.features ?? ALL_FEATURES),
    seed: opts?.seed ?? 17,
  });
};

const matchAndReplace = (s: RunState, cards: Card[], hinted?: boolean): RunState => {
  let next = runReducer(s, { type: 'MATCH', cards, hinted });
  if (next.status === 'playing' && next.replacing.length > 0) {
    next = runReducer(next, { type: 'REPLACE', ids: [...next.replacing] });
  }
  return next;
};

// ─────────────────────────────────────────────────────────────────────────────
// D1: Card Power vs. Permanent Board Slot Power + Mirror Shard
// ─────────────────────────────────────────────────────────────────────────────

describe('D1 — Card Power vs. Permanent Board Slot Power', () => {
  it('empowerBoard writes canonical card.bonusPoints (no card.charge), triggers bonusCardMatched, bumps board_power, and fires Corgi Fetch', () => {
    let s = startV2Fight([], {}, { fighter: 'Corgi', seed: 11 });
    // Put a deterministic rule that calls empowerBoard(+3) on Set #1 and another listening to bonusCardMatched
    s = withWeapons(
      s,
      relic([
        { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'empowerBoard', amount: 3 }], callout: 'Empowered!' },
        { trigger: { on: 'bonusCardMatched' }, effects: [{ do: 'damage', amount: 11 }], callout: 'PowerPaid!' },
      ])
    );
    s = { ...s, board: cleanBoard() };
    // Set #1 empowers remaining board cards via canonical bonusPoints
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    const poweredSlots = s.board
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => (c.bonusPoints ?? 0) >= 3);
    expect(poweredSlots.length).toBeGreaterThanOrEqual(6);
    for (const { c } of poweredSlots) {
      expect('charge' in c).toBe(false);
      expect(c.bonusPoints).toBeGreaterThanOrEqual(3);
    }

    // Set #2 matches a Set containing empowered cards (slots 3,4,5 were untouched on Set #1)
    const set2 = [s.board[3], s.board[4], s.board[5]];
    expect(set2.every(c => (c.bonusPoints ?? 0) >= 3)).toBe(true);
    const bpBefore = s.synergy.board_power;
    const after2 = matchAndReplace(s, set2);
    expect(after2.synergy.board_power).toBeGreaterThan(bpBefore);
    expect(after2.events.some(e => e.text === 'PowerPaid!')).toBe(true);
    // Corgi Fetch must recognize card.bonusPoints as a Power card and emit fetch!
    expect(after2.events.some(e => e.type === 'fetch')).toBe(true);
  });

  it('base Mirror Shard stamps +1 permanent Board Slot Power (slotBonus) onto reused slots', () => {
    let s = startV2Fight(['mirror-shard'], {}, { fighter: 'Axolotl', seed: 23 });
    s = { ...s, board: cleanBoard(), slotBonus: Array(12).fill(0) };

    // Match slots [0, 1, 2]
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    // Now place a valid Set back onto slots [0, 1, 2] (reusing all 3 slots!)
    const board2 = [...s.board];
    board2[0] = mkCard('re0', 'oval', 'red', 1);
    board2[1] = mkCard('re1', 'oval', 'red', 2);
    board2[2] = mkCard('re2', 'oval', 'red', 3);
    s = { ...s, board: board2 };

    const after = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(after.slotBonus?.[0]).toBeGreaterThanOrEqual(1);
    expect(after.slotBonus?.[1]).toBeGreaterThanOrEqual(1);
    expect(after.slotBonus?.[2]).toBeGreaterThanOrEqual(1);
    // Slot Power persists on the board socket even after cards are replaced
    expect(after.board[0].id).not.toBe('re0');
    expect(after.slotBonus?.[0]).toBeGreaterThanOrEqual(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D2: Grace vs. Unified Overshield (`shields` + `waveShields`) & Nine Lives
// ─────────────────────────────────────────────────────────────────────────────

describe('D2 — Grace vs. Unified Overshield & Nine Lives', () => {
  it('consumes waveShields before persistent shields, blocks ANY heart loss (mistake, trap, thorns, Hot Potato, unparried strike), emits shieldBlocked & bumps shields', () => {
    let s = startV2Fight([], {}, {
      fighter: 'Axolotl',
      foes: [{
        name: 'Parry Foe',
        hp: 5000,
        parry: {
          attackName: 'Slam',
          icon: 'lorc/cat',
          counter: { kind: 'any' },
          cooldownMs: 8000,
          windupMs: 5000,
          perfectWindowMs: 1500,
          penalty: 'heart',
          staggerMs: 4000,
        },
      }],
    });
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'shieldBlocked' }, effects: [{ do: 'damage', amount: 17 }], callout: 'ShieldBash!' }])
    );
    s = { ...s, board: cleanBoard(), hearts: 4, maxHearts: 4, waveShields: 1, shields: 4 };

    // 1. Mistake consumes waveShields FIRST (1 -> 0), persistent shields stay 4, hearts stay 4
    s = runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[3], s.board[8]] });
    expect(s.waveShields).toBe(0);
    expect(s.shields).toBe(4);
    expect(s.hearts).toBe(4);
    expect(eventsOf(s, 'shield_blocked').length).toBeGreaterThanOrEqual(1);
    expect(s.events.some(e => e.text === 'ShieldBash!')).toBe(true);
    expect(s.synergy.shields).toBeGreaterThanOrEqual(1);

    // 2. Exploding Time Bomb blocked by persistent Shield (4 -> 3)
    const bombBoard = [...s.board];
    bombBoard[4] = { ...bombBoard[4], hasCountdown: true, countdownTimer: 0.4 };
    s = { ...s, board: bombBoard, timeBombIds: [bombBoard[4].id] };
    s = runReducer(s, { type: 'TICK', ms: 600 });
    expect(s.shields).toBe(3);
    expect(s.hearts).toBe(4);

    // 3. Thorn Bush expiry blocked by persistent Shield (3 -> 2)
    const thornBoard = [...s.board];
    thornBoard[5] = { ...thornBoard[5], thornAt: s.elapsedMs + 500 };
    s = { ...s, board: thornBoard };
    s = runReducer(s, { type: 'TICK', ms: 600 });
    expect(s.shields).toBe(2);
    expect(s.hearts).toBe(4);

    // 4. Unparried foe strike blocked by persistent Shield (2 -> 1)
    s = { ...s, parry: { ...s.parry!, phase: 'windup', msLeft: 400, durationMs: 5000, warned: true } };
    s = runReducer(s, { type: 'TICK', ms: 500 });
    expect(s.shields).toBe(1);
    expect(s.hearts).toBe(4);

    // 5. Final Shield blocks another mistake cleanly (1 -> 0)
    s = runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[3], s.board[8]] });
    expect(s.shields).toBe(0);
    expect(s.hearts).toBe(4);
  });

  it('Shield-blocked mistakes cleanly skip onMistakeGear (no Glass Sword shatter, Snowball halve, Greedy Chest reset, or Hot Potato bite)', () => {
    let s = startV2Fight(['glass-sword', 'snowball', 'greedy-chest', 'hot-potato'], {}, { fighter: 'Axolotl' });
    const board = cleanBoard();
    board[7] = { ...board[7], hot: true };
    board[8] = { ...board[8], chest: 12 };
    s = {
      ...s,
      board,
      hearts: 4,
      maxHearts: 4,
      shields: 1,
      waveShields: 0,
      gear: { ...s.gear, glassBroken: false, snowball: 4, potatoAtMs: s.elapsedMs + 9000 },
    };

    const after = runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[3], s.board[8]] });
    expect(after.shields).toBe(0);
    expect(after.hearts).toBe(4);
    expect(after.gear.glassBroken).toBe(false);
    expect(after.gear.snowball).toBe(4);
    expect(after.board[8].chest).toBe(12);
    expect(after.board.some(c => c.hot)).toBe(true);
    expect(after.events.some(e => e.text?.includes('Hot Potato'))).toBe(false);
  });

  it('forfeitShield spends Shield to execute thenEffects; Nine Lives emits nineLives & bumps vitality; Grace remains 1-trait near-miss forgiveness', () => {
    // forfeitShield
    let s = startV2Fight([], {}, { fighter: 'Axolotl' });
    s = withWeapons(
      s,
      relic([
        {
          trigger: { on: 'manualSet' },
          effects: [{ do: 'forfeitShield', amount: 1, thenEffects: [{ do: 'damage', amount: 30 }] }],
          callout: 'ShieldShatter!',
        },
      ])
    );
    s = { ...s, board: cleanBoard(), shields: 2, waveShields: 0 };
    const hpBefore = s.foeHp;
    s = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(s.shields).toBe(1);
    expect(hpBefore - s.foeHp).toBeGreaterThanOrEqual(36);

    // Nine Lives emits nineLives trigger & bumps vitality
    let tabby = startV2Fight([], {}, { fighter: 'Orange Tabby' });
    tabby = withWeapons(
      tabby,
      relic([{ trigger: { on: 'nineLives' }, effects: [{ do: 'damage', amount: 22 }], callout: 'CatSaved!' }])
    );
    tabby = { ...tabby, board: cleanBoard(), hearts: 1, maxHearts: 4, shields: 0, waveShields: 0 };
    const vitBefore = tabby.synergy.vitality;
    tabby = runReducer(tabby, { type: 'INVALID', cards: [tabby.board[0], tabby.board[3], tabby.board[8]] });
    expect(tabby.hearts).toBeGreaterThanOrEqual(1);
    expect(tabby.events.some(e => e.type === 'nine_lives')).toBe(true);
    expect(tabby.events.some(e => e.text === 'CatSaved!')).toBe(true);
    expect(tabby.synergy.vitality).toBeGreaterThan(vitBefore);

    // Grace remains strictly 1-trait near-miss forgiveness (no HP loss, no onMistakeGear, consumes 1 grace)
    let gRun = startV2Fight(['glass-sword'], {}, { fighter: 'Axolotl' });
    gRun = {
      ...gRun,
      board: cleanBoard(),
      hearts: 4,
      maxHearts: 4,
      shields: 0,
      waveShields: 0,
      stats: { ...gRun.stats, graces: 2 },
    };
    // 1-trait near-miss: c0 (oval red 1), c1 (oval red 2), c9 (oval green 1) -> color fails (red,red,green) & number fails?
    // Make exact 1-trait near-miss: same shape oval, same color red, numbers 1, 1, 2!
    const nearMissBoard = cleanBoard();
    nearMissBoard[2] = mkCard('nm2', 'oval', 'red', 1); // c0(oval red 1), c1(oval red 2), nm2(oval red 1) -> ONLY number fails!
    gRun = { ...gRun, board: nearMissBoard };
    const afterGrace = runReducer(gRun, { type: 'GRACE_SAVE', cards: [gRun.board[0], gRun.board[1], gRun.board[2]] });
    expect(afterGrace.hearts).toBe(4);
    expect(afterGrace.stats.graces).toBe(1);
    expect(afterGrace.gear.glassBroken).toBe(false);
    expect(eventsOf(afterGrace, 'grace').length).toBeGreaterThanOrEqual(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D3: Manual Hint Ownership & Cosmetic Tutorial Glow
// ─────────────────────────────────────────────────────────────────────────────

describe('D3 — Manual Hint Ownership & Cosmetic Tutorial Glow', () => {
  it('USE_HINT populates manualHintCardIds, stamps isHint, and clears growthMemo.lastHintAtMs immediately on hinted match', () => {
    let s = startV2Fight([], {}, { fighter: 'Axolotl' });
    s = { ...s, board: cleanBoard(), stats: { ...s.stats, hints: 2, maxHints: 2 } };

    s = runReducer(s, { type: 'USE_HINT' });
    expect(s.manualHintCardIds).toHaveLength(3);
    const hintedCards = s.board.filter(c => s.manualHintCardIds.includes(c.id));
    expect(hintedCards).toHaveLength(3);
    expect(hintedCards.every(c => c.isHint)).toBe(true);
    expect(s.growthMemo.lastHintAtMs).not.toBeNull();

    // Matching the hinted Set clears manualHintCardIds AND clears growthMemo.lastHintAtMs (no 12s sticky hint bug!)
    s = matchAndReplace(s, hintedCards, true);
    expect(s.manualHintCardIds).toEqual([]);
    expect(s.growthMemo.lastHintAtMs).toBeNull();
  });

  it('GameBoard tutorialGlowCardIds glows cosmetically without marking onMatch hinted=true', () => {
    jest.useFakeTimers();
    try {
      const baseRun = startV2Fight();
      const board = cleanBoard();
      const onMatch = jest.fn();
      const view = render(
        React.createElement(GameBoard, {
          cards: board,
          playerStats: baseRun.stats,
          weapons: [],
          isPlayerTurn: true,
          activeAttributes: ['shape', 'color', 'number'],
          onMatch,
          onInvalidSelection: jest.fn(),
          tutorialGlowCardIds: [board[0].id, board[1].id, board[2].id],
          manualHintCardIds: [],
        })
      );

      fireEvent.press(view.getByTestId('card-oval-red-1-solid'));
      fireEvent.press(view.getByTestId('card-oval-red-2-solid'));
      fireEvent.press(view.getByTestId('card-oval-red-3-solid'));
      act(() => {
        jest.advanceTimersByTime(150);
      });

      expect(onMatch).toHaveBeenCalledTimes(1);
      const callArgs = onMatch.mock.calls[0];
      // Cosmetic tutorialGlowCardIds must NEVER leak isHint onto affectedCards OR hinted: true onto meta!
      expect((callArgs[0] as Card[]).every(c => !c.isHint)).toBe(true);
      const meta = callArgs[3];
      expect(meta?.hinted).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D4: Echo Set Contract & Mark/Sticky Loose Ends
// ─────────────────────────────────────────────────────────────────────────────

describe('D4 — Canonical Echo Set Contract & Mark/Sticky Loose Ends', () => {
  it('reserves nextSetMultiplier & Fox Hot Streak for manual Sets, folds T.echoSet directly into Echo damage, fires Tightrope on Echo, and keeps Nth/Big Scoop/Zoomies/Jackpot manual-only', () => {
    // 1. nextSetMultiplier & Hot Streak NOT stolen by Echo; T.echoSet folded directly into Echo damage
    let fox = startV2Fight(['tightrope'], {}, { fighter: 'Sly Fox', seed: 19 });
    fox = withWeapons(
      fox,
      relic([
        { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }], callout: 'EchoNow!' },
        { trigger: { on: 'echoSet' }, effects: [{ do: 'damage', amount: 9 }], callout: 'EchoBoost!' },
        { trigger: { on: 'everyNthSet', n: 2 }, effects: [{ do: 'damage', amount: 40 }], callout: 'ManualOnly2!' },
      ])
    );
    // Start with nextSetMultiplier = 2 and Hot Streak armed; keep only 1-diff Echo Set on slots 3..5 so Tightrope boosts it cleanly
    const echoBoard = cleanBoard();
    for (let i = 6; i < 12; i++) echoBoard[i] = { ...echoBoard[i], isDud: true };
    fox = {
      ...fox,
      board: echoBoard,
      nextSetMultiplier: 2,
      passive: { ...fox.passive, hotStreak: true },
    };
    const after1 = matchAndReplace(fox, [fox.board[0], fox.board[1], fox.board[2]]);
    // Primary manual Set consumed nextSetMultiplier and Hot Streak; Echo Set did NOT trigger everyNthSet(2)
    expect(after1.events.some(e => e.text === 'ManualOnly2!')).toBe(false);
    // Tightrope fires on Echo Set (non-zero bonus on 1-diff Echo Set!)
    expect(after1.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
    expect(after1.events.filter(e => e.text === 'Tightrope').length).toBeGreaterThanOrEqual(2);
    // T.echoSet (+9) folded directly into Echo followUp (6 base + Tightrope + 9 echoSet, NOT multiplied by parent Set's ×2 × 1.35!)
    const bd = buildBalatroBreakdown(after1.lastSetIgnition!);
    expect(bd.finalBonus).toBeGreaterThanOrEqual(23);
    expect(bd.finalBonus).toBeLessThan(40); // Definitely NOT multiplied by parent's ×2.7!
    // Now verify priming nextSetMultiplier during Set #1 is NOT stolen by an Echo triggered on Set #1!
    let primeTest = startV2Fight([], {}, { fighter: 'Sly Fox', seed: 31 });
    primeTest = withWeapons(
      primeTest,
      relic([
        {
          trigger: { on: 'firstSetOfWave' },
          effects: [{ do: 'nextSetMultiplier', times: 2 }, { do: 'autoSet' }],
          callout: 'PrimeThenEcho!',
        },
      ])
    );
    primeTest = { ...primeTest, board: cleanBoard() };
    const afterPrime = matchAndReplace(primeTest, [primeTest.board[0], primeTest.board[1], primeTest.board[2]]);
    expect(afterPrime.fightMetrics.echoes).toBe(1);
    // Primed ×2 MUST survive the Echo Set so the player's NEXT manual Set receives it!
    expect(afterPrime.nextSetMultiplier).toBe(2);

    // 2. Big Scoop, Zoomies, and Jackpot counters decrement on manual Sets only (NOT Echoes)
    let ax = startV2Fight([], {}, { fighter: 'Axolotl', seed: 29 });
    ax = withWeapons(ax, relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }]));
    ax = { ...ax, board: cleanBoard(), passive: { ...ax.passive, scoopIn: 4 } };
    const axAfter = matchAndReplace(ax, [ax.board[0], ax.board[1], ax.board[2]]);
    expect(axAfter.fightMetrics.echoes).toBe(1);
    expect(axAfter.passive.scoopIn).toBe(3); // decremented ONCE for manual Set, NOT twice!

    let corgi = startV2Fight([], {}, { fighter: 'Corgi', seed: 33 });
    corgi = withWeapons(corgi, relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }]));
    corgi = { ...corgi, board: cleanBoard(), passive: { ...corgi.passive, zoomiesIn: 4 } };
    const corgiAfter = matchAndReplace(corgi, [corgi.board[0], corgi.board[1], corgi.board[2]]);
    expect(corgiAfter.fightMetrics.echoes).toBe(1);
    expect(corgiAfter.passive.zoomiesIn).toBe(3);

    let panda = startV2Fight([], {}, { fighter: 'Panda', skillNodes: { Panda: ['panda-1-10'] }, seed: 37 });
    panda = withWeapons(panda, relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }]));
    panda = { ...panda, board: cleanBoard() };
    const pandaAfter = matchAndReplace(panda, [panda.board[0], panda.board[1], panda.board[2]]);
    expect(pandaAfter.manualMatches).toBe(1);
    expect(pandaAfter.matches).toBe(2);
  });

  it('purgeMarks clears & cashes all 7 unified Mark flavors (including rotating Bounty Poster) and Tar Pit clears non-Piñata health on row change', () => {
    let s = startV2Fight(['bounty-poster'], {}, { fighter: 'Axolotl', seed: 41 });
    s = withWeapons(
      s,
      relic([
        {
          trigger: { on: 'firstSetOfWave' },
          effects: [{ do: 'purgeMarks', damageEach: 5 }],
          callout: 'PurgeAll!',
        },
      ])
    );
    const board = cleanBoard();
    // Place all 7 Mark flavors on slots 3..9 (outside matched Set 0..2):
    // 1) generic marked, 2) magnet, 3) greedy chest, 4) hot potato, 5) doubler (unlocked cursed idol), 6) pinata (bounty), 7) Wanted (color='red')
    board[3] = { ...board[3], marked: true };
    board[4] = { ...board[4], magnet: true };
    board[5] = { ...board[5], chest: 10 };
    board[6] = { ...board[6], hot: true };
    board[7] = { ...board[7], doubler: true };
    board[8] = { ...board[8], bounty: 12, health: 2 };
    board[9] = mkCard('wanted-red', 'oval', 'red', 1); // matches bounty.color = 'red'

    s = { ...s, board, gear: { ...s.gear, bounty: { attribute: 'color', value: 'red', left: 3 } } };
    const after = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(after.board[3].marked).toBeFalsy();
    expect(after.board[4].magnet).toBeFalsy();
    expect(after.board[5].chest).toBeUndefined();
    expect(after.board[6].hot).toBeFalsy();
    expect(after.board[7].doubler).toBeFalsy();
    expect(after.board[8].bounty).toBeUndefined();
    // Bounty rotated after Wanted cards were purged!
    expect(after.gear.bounty?.value).not.toBe('red');
    expect(after.board.slice(3, 9).every(c => !isCardMarked(c, null))).toBe(true);

    // Tar Pit clears non-Piñata health: 2 when leaving tarRow (NEXT_WAVE)
    let tar = startV2Fight(['tar-pit'], {}, {
      fighter: 'Axolotl',
      weaponLevel: 1,
      foes: [{ name: 'W1', hp: 10 }, { name: 'W2', hp: 500 }],
    });
    const tarBoard = cleanBoard();
    // Simulate previous wave's tarRow=0 (tar:1, health:2) including one Piñata (slot 2) and non-Piñata (slots 0, 1)
    tarBoard[0] = { ...tarBoard[0], tar: 1, health: 2 };
    tarBoard[1] = { ...tarBoard[1], tar: 1, health: 2 };
    tarBoard[2] = { ...tarBoard[2], tar: 1, health: 2, bounty: 10 };
    tar = { ...tar, board: tarBoard, gear: { ...tar.gear, tarRow: 0 }, foeHp: 0, status: 'intermission' };
    const nextWave = runReducer(tar, { type: 'NEXT_WAVE' });
    const newRow = nextWave.gear.tarRow ?? -1;
    // Any non-Piñata card outside new tarRow has its stale health: 2 cleared, while Piñata keeps health: 2!
    nextWave.board.forEach((c, idx) => {
      const row = Math.floor(idx / 3);
      if (row !== newRow && !(c.bounty && c.bounty > 0)) {
        expect(isCardSticky(c)).toBe(false);
      }
    });
    expect(nextWave.board[2].bounty).toBe(10);
    expect(nextWave.board[2].health).toBe(2);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D5: Unified Patience (5000ms) & Real-Time Deep Freeze
// ─────────────────────────────────────────────────────────────────────────────

describe('D5 — Unified Patience (5s Base) & Real-Time Deep Freeze', () => {
  it('patientWindowMs defaults to 5000ms, scales down with Penguin tree (min 2500ms), and realElapsedMs keeps advancing during Deep Freeze', () => {
    const baseRun = startV2Fight([], {}, { fighter: 'Emperor Penguin' });
    expect(BASE_PATIENCE_MS).toBe(5000);
    expect(MIN_PATIENCE_MS).toBe(2500);
    expect(patientWindowMs(baseRun as never)).toBe(5000);

    // Penguin Cold Focus / Still Waters reduce patience window (floored at 2500ms)
    const penguinTree = skillTreeOf('Emperor Penguin');
    const patienceNodes = penguinTree
      .filter(n => {
        const pt = n.modifiers?.passiveTuning;
        return Boolean(pt && (pt['patience.windowMs'] || pt['patience.msPerTrait']));
      })
      .map(n => n.id);
    expect(patienceNodes.length).toBeGreaterThanOrEqual(1);
    const tunedPenguin = startV2Fight([], {}, {
      fighter: 'Emperor Penguin',
      skillNodes: { 'Emperor Penguin': patienceNodes },
    });
    const tunedWin = patientWindowMs(tunedPenguin as never);
    expect(tunedWin).toBeLessThan(5000);
    expect(tunedWin).toBeGreaterThanOrEqual(2500);

    // Deep Freeze stalls elapsedMs/timeLeft, but realElapsedMs keeps advancing so Patience triggers!
    let s: RunState = { ...baseRun, board: cleanBoard(), frozenMs: 8000, timeLeft: 100, elapsedMs: 1000, realElapsedMs: 1000, lastMatchRealMs: 1000 };
    s = runReducer(s, { type: 'TICK', ms: 5500 });
    expect(s.timeLeft).toBe(100); // Frozen clock did not tick down
    expect(s.realElapsedMs).toBe(6500); // Real elapsed time advanced 5500ms (>= 5000ms Patience!)
    const afterSet = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(eventsOf(afterSet, 'patience').length).toBeGreaterThanOrEqual(1);
    expect(afterSet.fightMetrics.patientSets).toBeGreaterThanOrEqual(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D6: `cleanseBoard` = Full Board Wipe & Enemy `bombTimer` in Seconds
// ─────────────────────────────────────────────────────────────────────────────

describe('D6 — cleanseBoard Full Board Wipe & Canonical Bomb Timer Seconds', () => {
  it('cleanseBoard destroys every card via wipeBoard, triggering board_wipe and trapDefused on swept bombs/snares', () => {
    let s = startV2Fight([], {}, { fighter: 'Axolotl' });
    s = withWeapons(
      s,
      relic([
        { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'cleanse' }], callout: 'CleanseWipe!' },
        { trigger: { on: 'trapDefused' }, effects: [{ do: 'damage', amount: 13 }], callout: 'DefusedPay!' },
      ])
    );
    const board = cleanBoard();
    board[5] = { ...board[5], hasBomb: true, bombTimer: 9 };
    board[6] = { ...board[6], snare: 'right' };
    const oldIds = new Set(board.map(c => c.id));
    s = { ...s, board };

    const after = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(eventsOf(after, 'board_wipe').length).toBeGreaterThanOrEqual(1);
    expect(after.synergy.board_wipe).toBeGreaterThanOrEqual(1);
    expect(after.events.some(e => e.text === 'DefusedPay!')).toBe(true);
    // Every single pre-wipe card was destroyed & replaced fresh
    expect(after.board.every(c => !oldIds.has(c.id))).toBe(true);
  });

  it('enemy bombTimer uses canonical seconds (never 10000s) across Trap Weaver, Venomous Cobra, and alertsOf', () => {
    const board = cleanBoard();
    const weaver = createTrapWeaver();
    const startRes = weaver.onRoundStart(board);
    const bombChange = startRes.cardModifications[0]?.changes;
    expect(bombChange?.hasBomb).toBe(true);
    expect(bombChange?.bombTimer).toBe(10); // 10 seconds, NOT 10000!

    const cobra = createVenomousCobra();
    const spy = jest.spyOn(Math, 'random').mockReturnValue(0.01);
    const drawn = cobra.onCardDraw(mkCard('c-draw', 'oval', 'red', 1));
    spy.mockRestore();
    expect(drawn.hasBomb).toBe(true);
    expect(drawn.bombTimer).toBe(10);

    // alertsOf detects bombSoon cleanly at <= 5 seconds
    const runWithBomb = startV2Fight();
    const alertBoard = cleanBoard();
    alertBoard[0] = { ...alertBoard[0], hasBomb: true, bombTimer: 4 };
    expect(alertsOf({ ...runWithBomb, board: alertBoard }).bombSoon).toBe(true);
    alertBoard[0] = { ...alertBoard[0], hasBomb: true, bombTimer: 9 };
    expect(alertsOf({ ...runWithBomb, board: alertBoard }).bombSoon).toBe(false);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D7: `Chain Gang` → Real `BoardConnection` Links
// ─────────────────────────────────────────────────────────────────────────────

describe('D7 — Chain Gang Real Links', () => {
  it('Chain Gang creates real BoardConnection Links and bumps synergy.links (NOT synergy.marks)', () => {
    const s = startV2Fight(['chain-gang'], {}, { fighter: 'Axolotl', seed: 5 });
    expect(s.connections.length).toBeGreaterThanOrEqual(1);
    expect(s.connections[0].positionA).toBeGreaterThanOrEqual(0);
    expect(s.connections[0].positionB).toBeGreaterThanOrEqual(0);
    expect(s.synergy.links).toBeGreaterThanOrEqual(1);
    expect(s.synergy.marks).toBe(0);
    // Synergy profile is honest: enables/payoffs links, NOT marks
    expect(WEAPON_SYNERGY_PROFILES['chain-gang'].enables).toContain('links');
    expect(WEAPON_SYNERGY_PROFILES['chain-gang'].enables).not.toContain('marks');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D8: 30-Node Honest Synergy Graph, Untimed Fallback & Understudy Mirror
// ─────────────────────────────────────────────────────────────────────────────

describe('D8 — 30-Node Synergy Graph, Untimed addTime Fallback & Understudy Mirror', () => {
  it('has 30/30 valid Synergy nodes (including time & shields) passing all density invariants', () => {
    expect(SYNERGY_ATTR_IDS).toHaveLength(30);
    expect(SYNERGY_ATTR_IDS).toContain('time');
    expect(SYNERGY_ATTR_IDS).toContain('shields');
    expect(Object.keys(SYNERGY_ATTR_META)).toHaveLength(30);
    expect(SYNERGY_FILTER_GROUPS).toHaveLength(25);

    const counts = new Map<SynergyAttrId, { bridges: number; weapons: Set<string>; en: number; pa: number; an: number }>();
    for (const id of SYNERGY_ATTR_IDS) counts.set(id, { bridges: 0, weapons: new Set(), en: 0, pa: 0, an: 0 });
    const tally = (wId: string, en: readonly SynergyAttrId[], pa: readonly SynergyAttrId[], an: readonly SynergyAttrId[]) => {
      const eS = new Set(en);
      const pS = new Set(pa);
      const aS = new Set(an);
      const all = new Set<SynergyAttrId>([...eS, ...pS, ...aS]);
      for (const a of eS) counts.get(a)!.en += 1;
      for (const a of pS) counts.get(a)!.pa += 1;
      for (const a of aS) counts.get(a)!.an += 1;
      if (all.size >= 2) {
        for (const a of all) {
          counts.get(a)!.bridges += 1;
          counts.get(a)!.weapons.add(wId);
        }
      }
    };
    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      const p = WEAPON_SYNERGY_PROFILES[wId];
      tally(wId, p.enables, p.payoffs, p.anti);
    }
    for (const evo of WEAPON_EVOLUTIONS) {
      tally(evo.weaponId, evo.enables ?? [], evo.payoffs ?? [], evo.anti ?? []);
    }
    for (const id of SYNERGY_ATTR_IDS) {
      const sc = counts.get(id)!;
      expect(sc.bridges).toBeGreaterThanOrEqual(8);
      expect(sc.weapons.size).toBeGreaterThanOrEqual(6);
      expect(sc.en).toBeGreaterThanOrEqual(4);
      expect(sc.pa).toBeGreaterThanOrEqual(4);
      expect(sc.an).toBeGreaterThanOrEqual(2);
    }
  });

  it('addTime on untimed levels (timeLeft === null) extends active evolutions and grants bonus damage', () => {
    let s = startV2Fight(
      ['blast-powder'],
      { 'blast-powder': 'blast-powder:supernova-core' },
      { rules: { timer: undefined, moves: 20 } }
    );
    expect(s.timeLeft).toBeNull();
    // Activate evolution and attach a rule that calls { do: 'time', seconds: 4 }
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    s = runReducer(s, { type: 'TICK', ms: 4000 });
    const remBefore = s.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!.activeRemainingMs;
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'time', seconds: 4 }], callout: 'UntimedTime!' }])
    );
    s = { ...s, board: cleanBoard() };
    const hpBefore = s.foeHp;
    const after = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    const remAfter = after.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!.activeRemainingMs;
    expect(remAfter).toBeGreaterThan(remBefore); // Extended by +2000ms (4 * 500ms)
    expect(after.synergy.time).toBeGreaterThanOrEqual(4);
    expect(hpBefore - after.foeHp).toBeGreaterThanOrEqual(14); // 6 base + 8 (4 * 2) Time Surge bonus!
  });

  it('Understudy dynamically mirrors its immediate left neighbor Synergy attrs (and mirrors nothing in slot 0)', () => {
    expect(understudyMirrorTargetId(['flint-spark', 'understudy'])).toBe('flint-spark');
    expect(understudyMirrorTargetId(['understudy', 'flint-spark'])).toBeNull();
    expect(effectiveWeaponSynergyAttrs('understudy', ['flint-spark', 'understudy'])).toEqual(
      effectiveWeaponSynergyAttrs('flint-spark', ['flint-spark', 'understudy'])
    );
    expect(effectiveWeaponSynergyAttrs('understudy', ['understudy', 'flint-spark'])).toEqual([]);
    expect(beltSynergyOverlapWithOrder('understudy', ['flint-spark'])).toContain('burn');
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D9: Panda Grudge & Non-Axolotl Skill Tree Upgrades
// ─────────────────────────────────────────────────────────────────────────────

describe('D9 — Panda Grudge & Non-Axolotl Tree Upgrades', () => {
  it('Panda Grudge charges on Heart loss OR Shield block, and Panda 0-9/1-9 & 0-10/1-10 are independent exclusive pairs', () => {
    // Topology check: 0-9 <-> 1-9 and 0-10 <-> 1-10 are independent pairs!
    expect(getSkillNode('panda-0-9')?.exclusiveWith).toBe('panda-1-9');
    expect(getSkillNode('panda-1-9')?.exclusiveWith).toBe('panda-0-9');
    expect(getSkillNode('panda-0-10')?.exclusiveWith).toBe('panda-1-10');
    expect(getSkillNode('panda-1-10')?.exclusiveWith).toBe('panda-0-10');
    expect(exclusiveConflictFor(['panda-0-9'], 'panda-1-10')).toBeUndefined();
    expect(exclusiveConflictFor(['panda-1-9'], 'panda-0-10')).toBeUndefined();
    expect(exclusiveConflictFor(['panda-0-9'], 'panda-1-9')?.id).toBe('panda-0-9');
    expect(exclusiveConflictFor(['panda-0-10'], 'panda-1-10')?.id).toBe('panda-0-10');

    // Grudge charges on Shield block AND on Heart loss!
    let p = startV2Fight([], {}, { fighter: 'Panda' });
    p = { ...p, board: cleanBoard(), hearts: 4, maxHearts: 4, waveShields: 1, shields: 0 };
    expect(p.passive.grudge).toBe(0);
    // Mistake 1 -> blocked by Panda's wave Shield -> still builds +1 Grudge!
    p = runReducer(p, { type: 'INVALID', cards: [p.board[0], p.board[3], p.board[8]] });
    expect(p.hearts).toBe(4);
    expect(p.waveShields).toBe(0);
    expect(p.passive.grudge).toBe(1);
    // Mistake 2 -> loses 1 heart -> builds +1 Grudge (total 2)!
    p = runReducer(p, { type: 'INVALID', cards: [p.board[0], p.board[3], p.board[8]] });
    expect(p.hearts).toBe(3);
    expect(p.passive.grudge).toBe(2);
  });

  it('Tabby uses missingHearts (max_hearts synergizes), Hot-Blooded only fires once per Set, Fox Hot Streak is non-infinite, and Corgi Zoomies runs redeal before Fetch & filters selectable cards', () => {
    // 1. Tabby missingHearts & Hot-Blooded firstMistakeSinceSet
    const tabbyFeral = getSkillNode('tabby-1-10');
    expect(JSON.stringify(tabbyFeral)).toContain('missingHearts');

    let tabby = startV2Fight([], {}, {
      fighter: 'Orange Tabby',
      skillNodes: { 'Orange Tabby': ['tabby-1-3'] },
    });
    tabby = { ...tabby, board: cleanBoard(), hearts: 4, maxHearts: 4, shields: 0, waveShields: 0 };
    const hp0 = tabby.foeHp;
    // Mistake 1 since Set -> Hot-Blooded fires once
    tabby = runReducer(tabby, { type: 'INVALID', cards: [tabby.board[0], tabby.board[3], tabby.board[8]] });
    const hp1 = tabby.foeHp;
    expect(hp0 - hp1).toBeGreaterThan(0);
    // Mistake 2 BEFORE matching a Set -> Hot-Blooded does NOT fire again!
    tabby = runReducer(tabby, { type: 'INVALID', cards: [tabby.board[0], tabby.board[3], tabby.board[8]] });
    expect(tabby.foeHp).toBe(hp1);

    // 2. Sly Fox Hot Streak non-infinite cycle (at combo 5 / 4 steps where Hot Streak armed, next Set consumes it and stays false until next multiple!)
    let fox = startV2Fight([], {}, { fighter: 'Sly Fox' });
    fox = { ...fox, board: cleanBoard(), combo: 5, passive: { ...fox.passive, hotStreak: true } };
    const foxAfter = matchAndReplace(fox, [fox.board[0], fox.board[1], fox.board[2]]);
    expect(foxAfter.passive.hotStreak).toBe(false);

    // 3. Corgi Zoomies runs redeal BEFORE Fetch (so Fetched Gold/Holo cards survive on the new board!)
    let corgi = startV2Fight([], {}, { fighter: 'Corgi', seed: 13 });
    const board = cleanBoard();
    board[0] = { ...board[0], bonusMoney: 5 }; // Gold card triggers Fetch
    corgi = { ...corgi, board, passive: { ...corgi.passive, zoomiesIn: 1 } };
    const afterZoom = matchAndReplace(corgi, [corgi.board[0], corgi.board[1], corgi.board[2]]);
    const eventTypes = afterZoom.events.map(e => e.type);
    const redealIdx = eventTypes.indexOf('redeal');
    const fetchIdx = eventTypes.indexOf('fetch');
    expect(redealIdx).toBeGreaterThanOrEqual(0);
    expect(fetchIdx).toBeGreaterThan(redealIdx);
    // The freshly Fetched Gold card survived on the newly redealt board!
    expect(afterZoom.board.some(c => (c.bonusMoney ?? 0) > 0)).toBe(true);

    // Also verify grantBonusCards filters strictly to selectable non-snare cards (never empowers duds/locked/snared)
    let corgiSel = startV2Fight([], {}, { fighter: 'Corgi', seed: 19 });
    const selBoard = cleanBoard();
    selBoard[0] = { ...selBoard[0], bonusPoints: 4 };
    for (let i = 3; i < 11; i++) {
      selBoard[i] = i % 3 === 0 ? { ...selBoard[i], isDud: true } : i % 3 === 1 ? { ...selBoard[i], locked: true, cursedUntil: corgiSel.elapsedMs + 9000 } : { ...selBoard[i], snare: 'right' };
    }
    corgiSel = { ...corgiSel, board: selBoard, passive: { ...corgiSel.passive, zoomiesIn: 5 } };
    const afterSel = matchAndReplace(corgiSel, [corgiSel.board[0], corgiSel.board[1], corgiSel.board[2]]);
    for (const c of afterSel.board) {
      if (c.isDud || c.locked || c.snare) {
        expect(c.bonusPoints ?? 0).toBe(0);
      }
    }
    // Only selectable card (slot 11) received the Fetched Card Power!
    expect(afterSel.board[11].bonusPoints).toBeGreaterThan(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// D10: Key P0 Bugfixes Verification
// ─────────────────────────────────────────────────────────────────────────────

describe('D10 — Key P0 Bugfixes', () => {
  it('Grace Conduit onGraceUse → triggerLaser fires in Adventure', () => {
    let s = startV2Fight(['grace-conduit'], {}, { fighter: 'Axolotl', seed: 7 });
    s = {
      ...s,
      board: (() => {
        const b = cleanBoard();
        b[2] = mkCard('gc-nm', 'oval', 'red', 1);
        return b;
      })(),
      stats: { ...s.stats, graces: 2 },
      weapons: s.weapons.map(w =>
        w.id === 'grace-conduit'
          ? { ...w, bridgeEffect: { trigger: 'onGraceUse' as const, effect: 'triggerLaser' as const, chance: 100 } }
          : w
      ),
    };
    const after = runReducer(s, { type: 'GRACE_SAVE', cards: [s.board[0], s.board[1], s.board[2]] });
    expect(eventsOf(after, 'laser').length).toBeGreaterThanOrEqual(1);
    expect(after.fightMetrics.lasers).toBeGreaterThanOrEqual(1);
  });

  it('applyMatch routes base blast/laser/ricochet through destroyCards so dullLasers, pinball-frenzy, butterfly-effect, and blastShieldSpec fire on base weapon procs', () => {
    // 1. dullLasers on base Prismatic Ray laser proc -> marks & empowers crossed cards instead of destroying them!
    let sLaser = startV2Fight(
      ['prismatic-ray'],
      { 'prismatic-ray': 'prismatic-ray:orbital-lance' },
      { fighter: 'Axolotl', seed: 3 }
    );
    sLaser = runReducer(sLaser, { type: 'DEV_TRIGGER_EVO', weaponId: 'prismatic-ray' });
    sLaser = {
      ...sLaser,
      board: cleanBoard(),
      baseChances: { ...sLaser.baseChances, laserChance: 100 },
      stats: { ...sLaser.stats, laserChance: 100 },
    };
    const afterLaser = matchAndReplace(sLaser, [sLaser.board[0], sLaser.board[1], sLaser.board[2]]);
    const dulled = afterLaser.board.filter(c => c.marked && (c.bonusPoints ?? 0) >= 10);
    expect(dulled.length).toBeGreaterThanOrEqual(1);

    // 2. pinball-frenzy (Circle Pinball) on base Chaos Shard ricochet -> refills hit slot with oval (Circle)
    let sPin = startV2Fight(
      ['chaos-shard'],
      { 'chaos-shard': 'chaos-shard:pinball-frenzy' },
      { fighter: 'Axolotl', seed: 9 }
    );
    sPin = runReducer(sPin, { type: 'DEV_TRIGGER_EVO', weaponId: 'chaos-shard' });
    const pinBoard = cleanBoard();
    pinBoard[3] = mkCard('circle-hit', 'oval', 'green', 1);
    sPin = {
      ...sPin,
      board: pinBoard,
      baseChances: { ...sPin.baseChances, ricochetChance: 100 },
      stats: { ...sPin.stats, ricochetChance: 100 },
    };
    const afterPin = matchAndReplace(sPin, [sPin.board[0], sPin.board[1], sPin.board[2]]);
    expect(eventsOf(afterPin, 'ricochet').length).toBeGreaterThanOrEqual(1);

    // 3. butterfly-effect (Pinball Cage) on base Chaos Shard ricochet -> shrinks field below 12!
    let sCage = startV2Fight(
      ['chaos-shard'],
      { 'chaos-shard': 'chaos-shard:butterfly-effect' },
      { fighter: 'Axolotl', seed: 11 }
    );
    sCage = runReducer(sCage, { type: 'DEV_TRIGGER_EVO', weaponId: 'chaos-shard' });
    sCage = {
      ...sCage,
      board: cleanBoard(),
      baseChances: { ...sCage.baseChances, ricochetChance: 100 },
      stats: { ...sCage.stats, ricochetChance: 100 },
    };
    const afterCage = matchAndReplace(sCage, [sCage.board[0], sCage.board[1], sCage.board[2]]);
    expect(afterCage.board.length).toBeLessThan(12);

    // 4. blastShieldSpec (second-chance / rust / neural-network / chaos-conduit) protects cards on base Blast Powder proc!
    let sShield = startV2Fight(
      ['blast-powder', 'second-chance'],
      { 'second-chance': 'second-chance:last-stand' },
      { fighter: 'Axolotl', seed: 15 }
    );
    // Find an evo with blastShieldSpec protecting marked_and_holo or all
    const shieldEvo = WEAPON_EVOLUTIONS.find(e => e.source.modifiers?.blastShieldSpec?.protect === 'all')!;
    sShield = startV2Fight(
      ['blast-powder', shieldEvo.weaponId],
      { [shieldEvo.weaponId]: shieldEvo.id },
      { fighter: 'Axolotl', seed: 15 }
    );
    sShield = runReducer(sShield, { type: 'DEV_TRIGGER_EVO', weaponId: shieldEvo.weaponId });
    sShield = {
      ...sShield,
      board: cleanBoard(),
      baseChances: { ...sShield.baseChances, explosionChance: 100 },
      stats: { ...sShield.stats, explosionChance: 100 },
    };
    const afterShield = matchAndReplace(sShield, [sShield.board[0], sShield.board[1], sShield.board[2]]);
    expect(afterShield.slotBonus?.some(v => v >= 1)).toBe(true);
  });

  it('Anti-Wipe evolutions fire ONCE per intercepted Board Wipe (never 2×–3×)', () => {
    let s = startV2Fight(
      ['chrono-shard'],
      { 'chrono-shard': 'chrono-shard:time-sight' },
      { fighter: 'Axolotl', seed: 19 }
    );
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'chrono-shard' });
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'wipeBoard' }], callout: 'TryWipe!' }])
    );
    s = { ...s, board: cleanBoard() };
    const after = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(eventsOf(after, 'wipe_cancelled')).toHaveLength(1);
    expect(eventsOf(after, 'board_wipe')).toHaveLength(0);
  });

  it('Wild Card arrives holo: true, adds Card Power on match, and jokers-rainbow counts as Rainbow + Shading ON', () => {
    let s = startV2Fight(
      ['wild-card'],
      { 'wild-card': 'wild-card:jokers-rainbow' },
      { fighter: 'Axolotl', seed: 21 }
    );
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'wild-card' });
    s = withWeapons(s, relic([{ trigger: { on: 'rainbow' }, effects: [{ do: 'damage', amount: 15 }], callout: 'WildRainbow!' }]));
    const board = cleanBoard();
    board[0] = { ...board[0], isWild: true, holo: true };
    s = { ...s, board };
    // Match non-Rainbow trio containing Wild Card (oval red 1 WILD + oval red 2 + oval red 3)
    const after = matchAndReplace(s, [s.board[0], s.board[1], s.board[2]]);
    expect(after.fightMetrics.rainbows).toBeGreaterThanOrEqual(1);
    expect(after.events.some(e => e.text === 'WildRainbow!')).toBe(true);
    expect(eventsOf(after, 'shading_on').length).toBeGreaterThanOrEqual(1);
    expect(after.board.some(c => (c.bonusPoints ?? 0) >= 2)).toBe(true);
  });

  it('Hot Potato & Long Fuse base weapons ignite fire, hot-potato:volcanic-toss cancels fire in all-Blue Set, and Greedy Chest base weapon drops coins', () => {
    // Greedy Chest base weapon drops coins (+2 + stacks)
    let chestRun = startV2Fight(['greedy-chest'], {}, { fighter: 'Axolotl', seed: 25 });
    const cBoard = cleanBoard();
    cBoard[0] = { ...cBoard[0], chest: 10 };
    chestRun = { ...chestRun, board: cBoard, coins: 0 };
    const afterChest = matchAndReplace(chestRun, [chestRun.board[0], chestRun.board[1], chestRun.board[2]]);
    expect(afterChest.coins).toBeGreaterThanOrEqual(5); // standard Set coins + Greedy Chest coin drop!

    // Hot Potato base fire ignition + volcanic-toss cancels fire in all-Blue (color='green' = Blue in NShapes) Set!
    let hpBase = startV2Fight(['hot-potato'], {}, { fighter: 'Axolotl', seed: 27 });
    const hpBoard = cleanBoard();
    hpBoard[0] = { ...hpBoard[0], hot: true };
    hpBase = { ...hpBase, board: hpBoard };
    const afterHpBase = matchAndReplace(hpBase, [hpBase.board[0], hpBase.board[1], hpBase.board[2]]);
    expect(afterHpBase.fightMetrics.cardsBurned + eventsOf(afterHpBase, 'fire').length).toBeGreaterThanOrEqual(1);

    let hpCool = startV2Fight(
      ['hot-potato'],
      { 'hot-potato': 'hot-potato:volcanic-toss' },
      { fighter: 'Axolotl', seed: 29 }
    );
    hpCool = runReducer(hpCool, { type: 'DEV_TRIGGER_EVO', weaponId: 'hot-potato' });
    const blueBoard = cleanBoard();
    // Slots 3,4,5 are all color 'green' (Blue in NShapes UI!)
    blueBoard[3] = { ...blueBoard[3], hot: true };
    hpCool = { ...hpCool, board: blueBoard, hearts: 2, maxHearts: 4, stats: { ...hpCool.stats, graces: 0 } };
    const afterCool = matchAndReplace(hpCool, [hpCool.board[3], hpCool.board[4], hpCool.board[5]]);
    expect(afterCool.hearts).toBe(3);
    expect(afterCool.stats.graces).toBe(1);
    expect(afterCool.events.some(e => e.text === 'Cooled Off!')).toBe(true);

    // Long Fuse base weapon ignites fire on hot-fuse match
    let fuseRun = startV2Fight(['long-fuse'], {}, { fighter: 'Axolotl', seed: 31 });
    const fBoard = cleanBoard();
    fBoard[0] = { ...fBoard[0], fuseAt: fuseRun.elapsedMs + 2000, fuseHot: true };
    fuseRun = { ...fuseRun, board: fBoard };
    const afterFuse = matchAndReplace(fuseRun, [fuseRun.board[0], fuseRun.board[1], fuseRun.board[2]]);
    expect(afterFuse.fightMetrics.cardsBurned + eventsOf(afterFuse, 'fire').length).toBeGreaterThanOrEqual(1);
  });

  it('Blood Curse (canSelectCard/isCardSelectable) & Pink Hex (curseFlipPink) work cleanly', () => {
    const lockedCurse = mkCard('lc', 'oval', 'red', 1, { locked: true, cursedUntil: 15000 });
    expect(isCardSelectable(lockedCurse, false)).toBe(false);
    expect(isCardSelectable(lockedCurse, true)).toBe(true);

    let s = startV2Fight(
      ['cursed-idol'],
      { 'cursed-idol': 'cursed-idol:hex-monolith' },
      { fighter: 'Axolotl', seed: 33 }
    );
    expect(canSelectCard(s, lockedCurse)).toBe(false);
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'cursed-idol' });
    expect(canSelectCard({ ...s, hearts: 2 }, lockedCurse)).toBe(true);
    expect(canSelectCard({ ...s, hearts: 1 }, lockedCurse)).toBe(false);

    // Pink Hex (`curseFlipPink`): cursed card flips purple (Pink in UI) on unlock
    let pinkRun = startV2Fight(
      ['cursed-idol'],
      { 'cursed-idol': 'cursed-idol:ancient-relic' },
      { fighter: 'Axolotl', seed: 35 }
    );
    pinkRun = runReducer(pinkRun, { type: 'DEV_TRIGGER_EVO', weaponId: 'cursed-idol' });
    const pBoard = cleanBoard();
    // Make neighbors of slot 4 (slots 1,3,5,7) doublers so slot 4 deterministically lifts instead of spreading
    for (const ni of [1, 3, 5, 7]) pBoard[ni] = { ...pBoard[ni], doubler: true };
    pBoard[4] = { ...pBoard[4], color: 'red', locked: true, cursedUntil: pinkRun.elapsedMs + 500 };
    pinkRun = { ...pinkRun, board: pBoard };
    pinkRun = runReducer(pinkRun, { type: 'TICK', ms: 600 });
    expect(pinkRun.board[4].locked).toBeFalsy();
    expect(pinkRun.board[4].doubler).toBe(true);
    expect(pinkRun.board[4].color).toBe('purple');
  });

  it('Tight Stage copies shared right weapon effects on compact board (<12), and reused_slots / linked_slots / _lastMatchedNumber persist across MATCH->REPLACE', () => {
    // Tight Stage (`understudy:dress-rehearsal`): shrinks board by 3 (<12) and copies right weapon effects!
    let ts = startV2Fight(
      ['blast-powder', 'understudy', 'field-stone'],
      { understudy: 'understudy:dress-rehearsal' },
      { fighter: 'Axolotl', seed: 39 }
    );
    ts = { ...ts, board: cleanBoard() };
    ts = runReducer(ts, { type: 'DEV_TRIGGER_EVO', weaponId: 'understudy' });
    expect(ts.board.length).toBeLessThan(12);
    expect(getWeaponEvolution('understudy:dress-rehearsal')?.source.modifiers?.understudyCopyBothWhenCompact).toBe(true);

    // _lastMatchedNumber persists from MATCH into REPLACE and powers reused_slots refill bias (`same_as_matched`)!
    let numRun = startV2Fight([], {}, { fighter: 'Axolotl', seed: 43 });
    numRun = withWeapons(
      numRun,
      relic([
        {
          trigger: { on: 'manualSet' },
          effects: [{ do: 'setRefillBias', bias: { forceNumber: 'same_as_matched' }, scope: 'reused_slots' }],
        },
      ])
    );
    const nBoard = cleanBoard();
    nBoard[0] = mkCard('n0', 'oval', 'red', 2);
    nBoard[1] = mkCard('n1', 'diamond', 'green', 2);
    nBoard[2] = mkCard('n2', 'squiggle', 'purple', 2);
    numRun = { ...numRun, board: nBoard, gear: { ...numRun.gear, lastSetSlots: [0, 1, 2] } };
    const afterMatch = runReducer(numRun, {
      type: 'MATCH',
      cards: [numRun.board[0], numRun.board[1], numRun.board[2]],
    });
    expect(afterMatch._lastMatchedNumber).toBe(2);
    const afterReplace = runReducer(afterMatch, { type: 'REPLACE', ids: [...afterMatch.replacing] });
    // Refilled reused slots [0,1,2] inherited number 2 from persisted _lastMatchedNumber!
    expect([afterReplace.board[0].number, afterReplace.board[1].number, afterReplace.board[2].number]).toEqual([2, 2, 2]);
  });

  it('verifies remaining D10 evolutions: whiteout-mirage, hellfire-corona, prism-refraction, mint-completion (+15), red-herring (+25), crown-of-thorns (1/turn), demolition-clock (2 hot fuses), quenchShading on 4-trait, and encore-mask:second-act', () => {
    // 1. fog-lantern:whiteout-mirage -> flipping Fog switches Shading ON, turns flipped card Holo, +1 slot power
    let fog = startV2Fight(['fog-lantern'], { 'fog-lantern': 'fog-lantern:whiteout-mirage' }, { seed: 51 });
    fog = runReducer(fog, { type: 'DEV_TRIGGER_EVO', weaponId: 'fog-lantern' });
    const fogBoard = cleanBoard();
    fogBoard[4] = { ...fogBoard[4], isFaceDown: true, fogFlipAt: fog.elapsedMs + 400 };
    fog = { ...fog, board: fogBoard, slotBonus: Array(12).fill(0) };
    fog = runReducer(fog, { type: 'TICK', ms: 500 });
    expect(fog.board[4].isFaceDown).toBe(false);
    expect(fog.board[4].holo).toBe(true);
    expect(fog.slotBonus?.[4]).toBeGreaterThanOrEqual(1);
    expect(eventsOf(fog, 'shading_on').length).toBeGreaterThanOrEqual(1);

    // 2. flint-spark:hellfire-corona -> burning a Sticky card strips Sticky, spreads fire, +1 perm burn damage
    let hell = startV2Fight(['flint-spark'], { 'flint-spark': 'flint-spark:hellfire-corona' }, { seed: 53 });
    hell = runReducer(hell, { type: 'DEV_TRIGGER_EVO', weaponId: 'flint-spark' });
    const hBoard = cleanBoard();
    hBoard[4] = { ...hBoard[4], health: 2, onFire: true };
    hell = { ...hell, board: hBoard };
    hell = runReducer(hell, { type: 'BURN', card: hBoard[4] });
    expect(hell.fightScaling?.burnDamageBonus ?? 0).toBeGreaterThanOrEqual(1);

    // 3. prismatic-ray:prism-refraction -> laser through Holo drains Holo, fires perpendicular laser, +3 laserDamage
    let refr = startV2Fight(['prismatic-ray'], { 'prismatic-ray': 'prismatic-ray:prism-refraction' }, { seed: 55 });
    refr = runReducer(refr, { type: 'DEV_TRIGGER_EVO', weaponId: 'prismatic-ray' });
    const rBoard = cleanBoard();
    for (let i = 3; i < 12; i++) rBoard[i] = { ...rBoard[i], holo: true };
    refr = {
      ...refr,
      board: rBoard,
      baseChances: { ...refr.baseChances, laserChance: 100 },
      stats: { ...refr.stats, laserChance: 100 },
    };
    const afterRefr = matchAndReplace(refr, [refr.board[0], refr.board[1], refr.board[2]]);
    expect(afterRefr.fightScaling?.laserDamageBonus ?? 0).toBeGreaterThanOrEqual(3);
    expect(afterRefr.fightMetrics.lasers).toBeGreaterThanOrEqual(2);

    // 4. collectors-album:mint-completion -> +15 damage per banished color
    const mintEvo = getWeaponEvolution('collectors-album:mint-completion')!;
    expect(mintEvo.source.modifiers?.setDamagePerScale?.[0]).toEqual({ scale: 'banishedColors', amount: 15, cap: 30 });

    // 5. decoy:red-herring -> skipping Parry sacrifices Decoy for wave Shield + blasts row (+25 dmg)
    let decoy = startV2Fight(
      ['decoy'],
      { decoy: 'decoy:red-herring' },
      {
        foes: [{
          name: 'Striker',
          hp: 5000,
          parry: {
            attackName: 'Strike',
            icon: 'lorc/cat',
            counter: { kind: 'any' },
            cooldownMs: 8000,
            windupMs: 4000,
            perfectWindowMs: 1200,
            penalty: 'heart',
            staggerMs: 3000,
          },
        }],
        seed: 57,
      }
    );
    decoy = runReducer(decoy, { type: 'DEV_TRIGGER_EVO', weaponId: 'decoy' });
    const dBoard = cleanBoard();
    dBoard[4] = { ...dBoard[4], decoyOf: dBoard[0].id };
    decoy = {
      ...decoy,
      board: dBoard,
      hearts: 4,
      maxHearts: 4,
      shields: 0,
      waveShields: 0,
      parry: { ...decoy.parry!, phase: 'windup', msLeft: 400, durationMs: 4000, warned: true },
    };
    const hpBeforeDecoy = decoy.foeHp;
    decoy = runReducer(decoy, { type: 'TICK', ms: 500 });
    expect(decoy.hearts).toBe(4); // wave Shield blocked the skipped-parry strike!
    expect(hpBeforeDecoy - decoy.foeHp).toBeGreaterThanOrEqual(25);

    // 6. thorn-bush:crown-of-thorns -> fires ONCE (1/turn) on hurt or shieldBlocked
    let crown = startV2Fight(['thorn-bush'], { 'thorn-bush': 'thorn-bush:crown-of-thorns' }, { seed: 59 });
    crown = runReducer(crown, { type: 'DEV_TRIGGER_EVO', weaponId: 'thorn-bush' });
    crown = { ...crown, board: cleanBoard(), hearts: 4, maxHearts: 4, shields: 1, waveShields: 0 };
    crown = runReducer(crown, { type: 'INVALID', cards: [crown.board[0], crown.board[3], crown.board[8]] });
    expect(crown.fightScaling?.thornDamageBonus ?? 0).toBe(6); // Single fire (+6), NOT double!

    // 7. long-fuse:demolition-clock -> 2 hot fuses on board + match one -> detonate all fuses + Board Wipe + ends evo
    let demo = startV2Fight(['long-fuse'], { 'long-fuse': 'long-fuse:demolition-clock' }, { seed: 61 });
    demo = runReducer(demo, { type: 'DEV_TRIGGER_EVO', weaponId: 'long-fuse' });
    const demoBoard = cleanBoard();
    demoBoard[0] = { ...demoBoard[0], fuseAt: demo.elapsedMs + 2000, fuseHot: true };
    demoBoard[4] = { ...demoBoard[4], fuseAt: demo.elapsedMs + 2000, fuseHot: true };
    demo = { ...demo, board: demoBoard };
    const afterDemo = matchAndReplace(demo, [demo.board[0], demo.board[1], demo.board[2]]);
    expect(eventsOf(afterDemo, 'board_wipe').length).toBeGreaterThanOrEqual(1);
    expect(afterDemo.weaponEvolutions.find(e => e.weaponId === 'long-fuse')?.phase).toBe('cooldown');

    // 8. quenchShading works on native 4-trait boards (when non-Solid cards exist) and refuses double-farming when all Solid
    let q4 = startV2Fight([], {}, { rules: { attributes: ['shape', 'color', 'number', 'shading'] }, seed: 63 });
    q4 = withWeapons(
      q4,
      relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'quenchShading', thenEffects: [{ do: 'damage', amount: 35 }] }], callout: 'Quench4T!' }])
    );
    const q4Board = cleanBoard();
    q4Board[5] = { ...q4Board[5], shading: 'striped' };
    q4 = { ...q4, board: q4Board };
    // Check immediately after MATCH (before REPLACE deals new 4-trait cards) that quenchShading flattened all board cards to solid!
    const afterQ1Match = runReducer(q4, { type: 'MATCH', cards: [q4.board[0], q4.board[1], q4.board[2]] });
    expect(eventsOf(afterQ1Match, 'shading_quenched').length).toBe(1);
    expect(afterQ1Match.board.every(c => c.shading === 'solid')).toBe(true);
    const afterQ1 = runReducer(afterQ1Match, { type: 'REPLACE', ids: [...afterQ1Match.replacing] });
    // Second match on already-solid board must NOT re-quench!
    const solidBoard = cleanBoard();
    const afterQ2 = matchAndReplace({ ...afterQ1, board: solidBoard }, [solidBoard[0], solidBoard[1], solidBoard[2]]);
    expect(afterQ2.fightMetrics.shadingQuenched).toBe(1); // Still 1 — refused to re-quench all-solid board!

    // 9. encore-mask:second-act sets Pink refill bias BEFORE firing Echo Set
    const secondAct = getWeaponEvolution('encore-mask:second-act')!;
    const effs = secondAct.source.rules?.[0]?.effects ?? [];
    expect(effs[0]?.do).toBe('setRefillBias');
    expect(effs[1]?.do).toBe('autoSet');
    let enc = startV2Fight(
      ['blast-powder', 'encore-mask'],
      { 'blast-powder': 'blast-powder:supernova-core', 'encore-mask': 'encore-mask:second-act' },
      { seed: 65 }
    );
    enc = runReducer(enc, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    enc = runReducer(enc, { type: 'DEV_TRIGGER_EVO', weaponId: 'encore-mask' });
    enc = { ...enc, board: cleanBoard() };
    // Expire blast-powder evolution via TICK (leaving encore-mask active) -> triggers second-act Echo + Pink refill!
    const bpRem = enc.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!.activeRemainingMs;
    enc = {
      ...enc,
      weaponEvolutions: enc.weaponEvolutions.map(e =>
        e.weaponId === 'encore-mask' ? { ...e, activeRemainingMs: bpRem + 10_000, durationMs: bpRem + 10_000 } : e
      ),
    };
    const afterEnd = runReducer(enc, { type: 'TICK', ms: bpRem + 500 });
    expect(afterEnd.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
    const pinkCount = afterEnd.board.filter(c => c.color === 'purple').length;
    expect(pinkCount).toBeGreaterThanOrEqual(2);
  });
});
