/**
 * Guided 4-phase opening tutorial for World 1-1 ("First Light").
 *
 * Teaches the Set matching rule on the live board with zero menu hopping:
 *   1. `color`   — 1 feature (Color only, all Circles): must complete all-different AND each of the 3 all-same colors
 *   2. `shape`   — 1 feature (Shape only, all Orange): must complete all-different AND each of the 3 all-same shapes
 *   3. `combine` — 2 features (Color + Shape): >=5 matches + all 3 valid combos
 *                  (same color / same shape / all different)
 *   4. `weapon`  — Reveals the Damage Bar (`6` dmg so far), equips Lv 1 Blast Powder live,
 *                  forces an explosion on the first match, prompts tapping the Damage Bar
 *                  for the breakdown, and lets the player knock out Dozy Bunny.
 */
import type { AttributeName, Card, Color, Shape } from '@/types';
import { ATTRIBUTE_VALUES, createDeck } from '@/utils/gameUtils';
import type { AdventureSave, LevelDef, OpeningTutorialPhase, OpeningTutorialState, PatternNudgeDirection } from '../types';
import { isBareTutorialRun } from '../loadout';
import type { Rng } from './rng';
import { allSets, isSelectable } from './sets';

export const ALL_TUTORIAL_COLORS: readonly Color[] = ['red', 'green', 'purple'];
export const ALL_TUTORIAL_SHAPES: readonly Shape[] = ['oval', 'diamond', 'squiggle'];

/** Trigger the one-time repetitive pattern nudge after strictly more than 3 in a row (4th consecutive). */
export const PATTERN_NUDGE_THRESHOLD = 4;

export interface EarlyPatternTracker {
  consecutiveSameCount: number;
  consecutiveDiffCount: number;
  seenSame: boolean;
  seenDiff: boolean;
  patternNudgeShown: { same?: boolean; diff?: boolean };
}

export const createEarlyPatternTracker = (): EarlyPatternTracker => ({
  consecutiveSameCount: 0,
  consecutiveDiffCount: 0,
  seenSame: false,
  seenDiff: false,
  patternNudgeShown: {},
});

/** Classify a 3-card match as `'diff'` (every active trait all-different) or `'same'` (at least one trait all-same). */
export const classifyMatchPatternDirection = (
  matched: readonly Card[],
  attrs: readonly AttributeName[]
): 'same' | 'diff' | null => {
  if (matched.length !== 3 || attrs.length === 0) return null;
  const active = attrs.filter(a => a !== 'background');
  if (active.length === 0) return null;
  let allDiff = true;
  let anySame = false;
  for (const attr of active) {
    const distinct = new Set(matched.map(c => c[attr])).size;
    if (distinct !== 3) allDiff = false;
    if (distinct === 1) anySame = true;
  }
  if (allDiff) return 'diff';
  if (anySame) return 'same';
  return null;
};

/**
 * Lightweight consecutive-pattern tracker for early non-tutorial stages (`1-1`..`1-3`):
 * fires `'try_diff'` once after >= 4 consecutive same-trait matches while all-different hasn't been used,
 * or `'try_same'` once after >= 4 consecutive all-different matches while all-same hasn't been used.
 */
export const advanceEarlyPatternTracker = (
  tracker: EarlyPatternTracker,
  matched: readonly Card[],
  attrs: readonly AttributeName[]
): { next: EarlyPatternTracker; nudge: PatternNudgeDirection | null } => {
  const kind = classifyMatchPatternDirection(matched, attrs);
  if (!kind) return { next: tracker, nudge: null };
  const next: EarlyPatternTracker = {
    consecutiveSameCount: kind === 'same' ? tracker.consecutiveSameCount + 1 : 0,
    consecutiveDiffCount: kind === 'diff' ? tracker.consecutiveDiffCount + 1 : 0,
    seenSame: tracker.seenSame || kind === 'same',
    seenDiff: tracker.seenDiff || kind === 'diff',
    patternNudgeShown: { ...tracker.patternNudgeShown },
  };
  let nudge: PatternNudgeDirection | null = null;
  if (next.consecutiveSameCount >= PATTERN_NUDGE_THRESHOLD && !next.seenDiff && !next.patternNudgeShown.diff) {
    next.patternNudgeShown.diff = true;
    nudge = 'try_diff';
  } else if (next.consecutiveDiffCount >= PATTERN_NUDGE_THRESHOLD && !next.seenSame && !next.patternNudgeShown.same) {
    next.patternNudgeShown.same = true;
    nudge = 'try_same';
  }
  return { next, nudge };
};

export const OPENING_TUTORIAL_TARGETS = {
  colorMinMatches: 4,
  shapeMinMatches: 4,
  combineMinMatches: 5,
  combineHardCap: 11,
  colorHpFloorPct: 0.78,
  shapeHpFloorPct: 0.58,
  combineHpFloorPct: 0.34,
  weaponFirstBlastFloorPct: 0.15,
  forcedBlastMinCards: 2,
  forcedBlastMaxCards: 3,
} as const;

export type SpecificColorPattern = `same_color:${Color}`;
export type SpecificShapePattern = `same_shape:${Shape}`;

export type TutorialPattern =
  | 'same'
  | 'diff'
  | SpecificColorPattern
  | SpecificShapePattern
  | 'same_color'
  | 'same_shape'
  | 'all_diff';

/** True when a run should play the 4-phase guided World 1-1 tutorial. */
export const shouldUseOpeningTutorial = (
  level: Pick<LevelDef, 'id' | 'rules'>,
  save: Pick<AdventureSave, 'stars'>,
  forceOpeningTutorial = false
): boolean => level.id === '1-1' && (forceOpeningTutorial || isBareTutorialRun(level, save));

export const createOpeningTutorialState = (): OpeningTutorialState => ({
  phase: 'color',
  phaseMatches: 0,
  colorSame: false,
  colorSameValues: [],
  colorDiff: false,
  shapeSame: false,
  shapeSameValues: [],
  shapeDiff: false,
  combineSameColor: false,
  combineSameShape: false,
  combineAllDiff: false,
  weaponGiven: false,
  damageBarUnlocked: false,
  forceNextBlast: false,
  firstBlastLanded: false,
  breakdownInspected: false,
  pendingPhase: null,
  consecutiveSameCount: 0,
  consecutiveDiffCount: 0,
  patternNudgeShown: {},
  pendingPatternNudge: null,
});

export const hasCompletedAllColorPatterns = (t: OpeningTutorialState): boolean => {
  const vals = t.colorSameValues ?? [];
  return t.colorDiff && ALL_TUTORIAL_COLORS.every(c => vals.includes(c));
};

export const hasCompletedAllShapePatterns = (t: OpeningTutorialState): boolean => {
  const vals = t.shapeSameValues ?? [];
  return t.shapeDiff && ALL_TUTORIAL_SHAPES.every(s => vals.includes(s));
};

export const tutorialPhaseChecklistProgress = (
  t: OpeningTutorialState | null | undefined
): { done: number; total: number } | null => {
  if (!t) return null;
  if (t.phase === 'color') {
    const sameDone = ALL_TUTORIAL_COLORS.filter(c => (t.colorSameValues ?? []).includes(c)).length;
    return { done: sameDone + (t.colorDiff ? 1 : 0), total: ALL_TUTORIAL_COLORS.length + 1 };
  }
  if (t.phase === 'shape') {
    const sameDone = ALL_TUTORIAL_SHAPES.filter(s => (t.shapeSameValues ?? []).includes(s)).length;
    return { done: sameDone + (t.shapeDiff ? 1 : 0), total: ALL_TUTORIAL_SHAPES.length + 1 };
  }
  return null;
};

export const tutorialAttributesForPhase = (phase: OpeningTutorialPhase): AttributeName[] => {
  if (phase === 'color') return ['color'];
  if (phase === 'shape') return ['shape'];
  return ['shape', 'color'];
};

const stripCard = (c: Card): Card => ({
  id: c.id,
  shape: c.shape,
  color: c.color,
  number: c.number,
  shading: c.shading,
  selected: false,
});

/** Build a clean 18-card tutorial deck for a phase (6 copies × 3 for 1-trait, 2 copies × 9 for 2-trait). */
export const buildTutorialDeckForPhase = (
  phase: OpeningTutorialPhase,
  seq = 0
): Card[] => {
  const attrs = tutorialAttributesForPhase(phase);
  const base = createDeck(attrs);
  const copies = attrs.length === 1 ? 6 : 2;
  const deck: Card[] = [];
  for (let n = 1; n <= copies; n++) {
    for (const c of base) {
      deck.push(
        stripCard({
          ...c,
          id: `${c.id}-tut-${phase}-${seq}-${n}`,
        })
      );
    }
  }
  return deck;
};

/**
 * Deal a fresh, mathematically ideal 9-card board + remaining 9-card deck for a tutorial phase:
 *   - `color`:   3 Orange Circles, 3 Blue Circles, 3 Pink Circles (shuffled)
 *   - `shape`:   3 Orange Circles, 3 Orange Triangles, 3 Orange Bolts (shuffled)
 *   - `combine`: all 9 unique (shape, color) cards (shuffled)
 */
export const dealOpeningTutorialPhaseBoard = (
  phase: 'color' | 'shape' | 'combine',
  rng: Rng,
  seq = 0
): { board: Card[]; deck: Card[] } => {
  const attrs = tutorialAttributesForPhase(phase);
  const base = createDeck(attrs);
  const boardCards: Card[] = [];
  const deckCards: Card[] = [];

  if (attrs.length === 1) {
    // 3 copies of each of the 3 values on the board, 3 copies of each in the reserve deck
    for (let n = 1; n <= 3; n++) {
      for (const c of base) {
        boardCards.push(stripCard({ ...c, id: `${c.id}-tut-${phase}-${seq}-b${n}` }));
      }
    }
    for (let n = 4; n <= 6; n++) {
      for (const c of base) {
        deckCards.push(stripCard({ ...c, id: `${c.id}-tut-${phase}-${seq}-d${n}` }));
      }
    }
  } else {
    // All 9 unique (shape, color) cards on the board, 2nd full set of 9 in the reserve deck
    for (const c of base) {
      boardCards.push(stripCard({ ...c, id: `${c.id}-tut-${phase}-${seq}-b1` }));
      deckCards.push(stripCard({ ...c, id: `${c.id}-tut-${phase}-${seq}-d2` }));
    }
  }

  return {
    board: rng.shuffle(boardCards),
    deck: rng.shuffle(deckCards),
  };
};

/** The next unpracticed pattern in the current tutorial phase, or null if all patterns are covered. */
export const tutorialMissingPattern = (t: OpeningTutorialState | null | undefined): TutorialPattern | null => {
  if (!t) return null;
  if (t.phase === 'color') {
    if (!t.colorDiff) return 'diff';
    const done = t.colorSameValues ?? [];
    for (const c of ALL_TUTORIAL_COLORS) {
      if (!done.includes(c)) return `same_color:${c}`;
    }
    return null;
  }
  if (t.phase === 'shape') {
    if (!t.shapeDiff) return 'diff';
    const done = t.shapeSameValues ?? [];
    for (const s of ALL_TUTORIAL_SHAPES) {
      if (!done.includes(s)) return `same_shape:${s}`;
    }
    return null;
  }
  if (t.phase === 'combine') {
    // Prioritize All Unique first when missing since beginners most often overlook it
    if (!t.combineAllDiff) return 'all_diff';
    if (!t.combineSameShape) return 'same_shape';
    if (!t.combineSameColor) return 'same_color';
    return null;
  }
  if (t.phase === 'weapon' && t.forceNextBlast) {
    return 'same_shape:oval';
  }
  return null;
};

/** Check whether a 3-card Set satisfies a specific tutorial pattern. */
export const matchesTutorialPattern = (
  cards: readonly Card[],
  attrs: readonly AttributeName[],
  pattern: TutorialPattern
): boolean => {
  if (cards.length !== 3) return false;
  if (pattern.startsWith('same_color:')) {
    const col = pattern.slice('same_color:'.length) as Color;
    return cards.every(c => c.color === col);
  }
  if (pattern.startsWith('same_shape:')) {
    const shp = pattern.slice('same_shape:'.length) as Shape;
    return cards.every(c => c.shape === shp);
  }
  if (attrs.length === 1) {
    const a = attrs[0];
    const unique = new Set(cards.map(c => (a === 'color' ? c.color : c.shape))).size;
    return pattern === 'same' ? unique === 1 : pattern === 'diff' ? unique === 3 : false;
  }
  const uniqueColors = new Set(cards.map(c => c.color)).size;
  const uniqueShapes = new Set(cards.map(c => c.shape)).size;
  if (pattern === 'same_color') return uniqueColors === 1 && uniqueShapes === 3;
  if (pattern === 'same_shape') return uniqueShapes === 1 && uniqueColors === 3;
  if (pattern === 'all_diff') return uniqueColors === 3 && uniqueShapes === 3;
  return false;
};

/** Advance tutorial pattern progress & queue the next phase transition when complete. */
export const recordOpeningTutorialMatch = (
  t: OpeningTutorialState,
  matched: readonly Card[],
  attrs: readonly AttributeName[]
): OpeningTutorialState => {
  if (matched.length !== 3) return t;
  const shown = { ...(t.patternNudgeShown ?? {}) };
  const next: OpeningTutorialState = {
    ...t,
    colorSameValues: [...(t.colorSameValues ?? [])],
    shapeSameValues: [...(t.shapeSameValues ?? [])],
    phaseMatches: t.phaseMatches + 1,
    consecutiveSameCount: t.consecutiveSameCount ?? 0,
    consecutiveDiffCount: t.consecutiveDiffCount ?? 0,
    patternNudgeShown: shown,
    pendingPatternNudge: null,
  };

  const resetPatternCounters = () => {
    next.consecutiveSameCount = 0;
    next.consecutiveDiffCount = 0;
    next.patternNudgeShown = {};
    next.pendingPatternNudge = null;
  };

  if (t.phase === 'color') {
    const uniqueColors = new Set(matched.map(c => c.color)).size;
    if (uniqueColors === 1) {
      next.colorSame = true;
      const col = matched[0].color;
      if (!next.colorSameValues.includes(col)) next.colorSameValues.push(col);
      next.consecutiveSameCount = (next.consecutiveSameCount ?? 0) + 1;
      next.consecutiveDiffCount = 0;
    } else if (uniqueColors === 3) {
      next.colorDiff = true;
      next.consecutiveDiffCount = (next.consecutiveDiffCount ?? 0) + 1;
      next.consecutiveSameCount = 0;
    }
    if (hasCompletedAllColorPatterns(next)) {
      next.pendingPhase = 'shape';
      resetPatternCounters();
    } else if ((next.consecutiveSameCount ?? 0) >= PATTERN_NUDGE_THRESHOLD && !next.colorDiff && !shown.diff) {
      shown.diff = true;
      next.pendingPatternNudge = 'try_diff';
    } else if (
      (next.consecutiveDiffCount ?? 0) >= PATTERN_NUDGE_THRESHOLD &&
      !ALL_TUTORIAL_COLORS.every(c => next.colorSameValues.includes(c)) &&
      !shown.same
    ) {
      shown.same = true;
      next.pendingPatternNudge = 'try_same';
    }
    return next;
  }

  if (t.phase === 'shape') {
    const uniqueShapes = new Set(matched.map(c => c.shape)).size;
    if (uniqueShapes === 1) {
      next.shapeSame = true;
      const shp = matched[0].shape;
      if (!next.shapeSameValues.includes(shp)) next.shapeSameValues.push(shp);
      next.consecutiveSameCount = (next.consecutiveSameCount ?? 0) + 1;
      next.consecutiveDiffCount = 0;
    } else if (uniqueShapes === 3) {
      next.shapeDiff = true;
      next.consecutiveDiffCount = (next.consecutiveDiffCount ?? 0) + 1;
      next.consecutiveSameCount = 0;
    }
    if (hasCompletedAllShapePatterns(next)) {
      next.pendingPhase = 'combine';
      resetPatternCounters();
    } else if ((next.consecutiveSameCount ?? 0) >= PATTERN_NUDGE_THRESHOLD && !next.shapeDiff && !shown.diff) {
      shown.diff = true;
      next.pendingPatternNudge = 'try_diff';
    } else if (
      (next.consecutiveDiffCount ?? 0) >= PATTERN_NUDGE_THRESHOLD &&
      !ALL_TUTORIAL_SHAPES.every(s => next.shapeSameValues.includes(s)) &&
      !shown.same
    ) {
      shown.same = true;
      next.pendingPatternNudge = 'try_same';
    }
    return next;
  }

  if (t.phase === 'combine' && attrs.includes('color') && attrs.includes('shape')) {
    const uniqueColors = new Set(matched.map(c => c.color)).size;
    const uniqueShapes = new Set(matched.map(c => c.shape)).size;
    if (uniqueColors === 1 && uniqueShapes === 3) {
      next.combineSameColor = true;
      next.consecutiveSameCount = (next.consecutiveSameCount ?? 0) + 1;
      next.consecutiveDiffCount = 0;
    } else if (uniqueShapes === 1 && uniqueColors === 3) {
      next.combineSameShape = true;
      next.consecutiveSameCount = (next.consecutiveSameCount ?? 0) + 1;
      next.consecutiveDiffCount = 0;
    } else if (uniqueColors === 3 && uniqueShapes === 3) {
      next.combineAllDiff = true;
      next.consecutiveDiffCount = (next.consecutiveDiffCount ?? 0) + 1;
      next.consecutiveSameCount = 0;
    }

    if (
      (next.phaseMatches >= OPENING_TUTORIAL_TARGETS.combineMinMatches &&
        next.combineSameColor &&
        next.combineSameShape &&
        next.combineAllDiff) ||
      next.phaseMatches >= OPENING_TUTORIAL_TARGETS.combineHardCap
    ) {
      next.pendingPhase = 'weapon';
      resetPatternCounters();
    } else if ((next.consecutiveSameCount ?? 0) >= PATTERN_NUDGE_THRESHOLD && !next.combineAllDiff && !shown.diff) {
      shown.diff = true;
      next.pendingPatternNudge = 'try_diff';
    } else if (
      (next.consecutiveDiffCount ?? 0) >= PATTERN_NUDGE_THRESHOLD &&
      (!next.combineSameColor || !next.combineSameShape) &&
      !shown.same
    ) {
      shown.same = true;
      next.pendingPatternNudge = 'try_same';
    }
    return next;
  }

  return next;
};

/** Minimum foe HP floor during the opening tutorial so Dozy Bunny never dies before Phase 4 finishes its lesson. */
export const tutorialHpFloor = (
  t: OpeningTutorialState | null | undefined,
  foeMaxHp: number
): number => {
  if (!t || foeMaxHp <= 0) return 0;
  if (t.phase === 'color') return Math.round(foeMaxHp * OPENING_TUTORIAL_TARGETS.colorHpFloorPct);
  if (t.phase === 'shape') return Math.round(foeMaxHp * OPENING_TUTORIAL_TARGETS.shapeHpFloorPct);
  if (t.phase === 'combine') return Math.round(foeMaxHp * OPENING_TUTORIAL_TARGETS.combineHpFloorPct);
  if (t.phase === 'weapon' && t.forceNextBlast) {
    return Math.max(18, Math.round(foeMaxHp * OPENING_TUTORIAL_TARGETS.weaponFirstBlastFloorPct));
  }
  return 0;
};

/**
 * Guarantee after a refill during Phases 1–3 that any still-missing tutorial pattern
 * is actually present on the board (adjusting freshly refilled slots only).
 */
export const ensureTutorialPatternOnBoard = (
  board: Card[],
  refilledSlots: readonly number[],
  attrs: AttributeName[],
  t: OpeningTutorialState | null | undefined,
  rng: Rng
): Card[] => {
  if (!t || (t.phase === 'weapon' && !t.forceNextBlast) || refilledSlots.length === 0) return board;
  const missing = tutorialMissingPattern(t);
  if (!missing) return board;

  const selectable = board.filter(isSelectable);
  const sets = allSets(selectable, attrs);
  if (sets.some(s => matchesTutorialPattern(s, attrs, missing))) return board;

  const next = [...board];
  const slots = refilledSlots.filter(i => i >= 0 && i < next.length);
  if (slots.length === 0) return next;

  if (attrs.length === 1) {
    const attr = attrs[0];
    if (attr === 'color') {
      const colors: readonly Color[] = ATTRIBUTE_VALUES.color;
      if (missing === 'diff') {
        const counts = new Map<Color, number>(colors.map(c => [c, 0]));
        for (const c of next) counts.set(c.color, (counts.get(c.color) ?? 0) + 1);
        const absent = colors.filter(col => (counts.get(col) ?? 0) === 0);
        // Only overwrite refilled slots whose current color has >= 2 copies on board so we never erase the sole card of another color
        let aIdx = 0;
        for (let k = 0; k < slots.length && aIdx < absent.length; k++) {
          const curColor = next[slots[k]].color;
          if ((counts.get(curColor) ?? 0) < 2) continue;
          const targetColor = absent[aIdx++];
          counts.set(curColor, (counts.get(curColor) ?? 1) - 1);
          counts.set(targetColor, (counts.get(targetColor) ?? 0) + 1);
          next[slots[k]] = { ...next[slots[k]], color: targetColor, shape: 'oval' };
        }
        // Fallback if fewer than `absent.length` duplicate refilled slots existed and slots.length >= 3: stamp all 3 distinct colors directly
        if (aIdx < absent.length && slots.length >= 3) {
          for (let k = 0; k < 3; k++) {
            next[slots[k]] = { ...next[slots[k]], color: colors[k], shape: 'oval' };
          }
        }
      } else if (missing === 'same' || missing.startsWith('same_color:')) {
        const counts = new Map<Color, number>(colors.map(c => [c, 0]));
        for (const c of next) counts.set(c.color, (counts.get(c.color) ?? 0) + 1);
        const targetColor: Color = missing.startsWith('same_color:')
          ? (missing.slice('same_color:'.length) as Color)
          : [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
        let need = Math.max(0, 3 - (counts.get(targetColor) ?? 0));
        for (const s of slots) {
          if (need <= 0) break;
          if (next[s].color !== targetColor) {
            next[s] = { ...next[s], color: targetColor, shape: 'oval' };
            need -= 1;
          }
        }
      }
      return next;
    }
    if (attr === 'shape') {
      const shapes: readonly Shape[] = ATTRIBUTE_VALUES.shape;
      if (missing === 'diff') {
        const counts = new Map<Shape, number>(shapes.map(s => [s, 0]));
        for (const c of next) counts.set(c.shape, (counts.get(c.shape) ?? 0) + 1);
        const absent = shapes.filter(shp => (counts.get(shp) ?? 0) === 0);
        let aIdx = 0;
        for (let k = 0; k < slots.length && aIdx < absent.length; k++) {
          const curShape = next[slots[k]].shape;
          if ((counts.get(curShape) ?? 0) < 2) continue;
          const targetShape = absent[aIdx++];
          counts.set(curShape, (counts.get(curShape) ?? 1) - 1);
          counts.set(targetShape, (counts.get(targetShape) ?? 0) + 1);
          next[slots[k]] = { ...next[slots[k]], shape: targetShape, color: 'red' };
        }
        if (aIdx < absent.length && slots.length >= 3) {
          for (let k = 0; k < 3; k++) {
            next[slots[k]] = { ...next[slots[k]], shape: shapes[k], color: 'red' };
          }
        }
      } else if (missing === 'same' || missing.startsWith('same_shape:')) {
        const counts = new Map<Shape, number>(shapes.map(s => [s, 0]));
        for (const c of next) counts.set(c.shape, (counts.get(c.shape) ?? 0) + 1);
        const targetShape: Shape = missing.startsWith('same_shape:')
          ? (missing.slice('same_shape:'.length) as Shape)
          : [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
        let need = Math.max(0, 3 - (counts.get(targetShape) ?? 0));
        for (const s of slots) {
          if (need <= 0) break;
          if (next[s].shape !== targetShape) {
            next[s] = { ...next[s], shape: targetShape, color: 'red' };
            need -= 1;
          }
        }
      }
      return next;
    }
  }

  // Phase 3 ('combine') & Phase 4 ('weapon' first Circle blast): stamp a valid missing 2-trait combo onto refilled slots
  if (attrs.includes('color') && attrs.includes('shape') && slots.length >= 3) {
    const colors = rng.shuffle(ATTRIBUTE_VALUES.color);
    const shapes = rng.shuffle(ATTRIBUTE_VALUES.shape);
    if (missing === 'same_color') {
      const col = colors[0];
      for (let k = 0; k < 3; k++) next[slots[k]] = { ...next[slots[k]], color: col, shape: shapes[k] };
    } else if (missing === 'same_shape' || missing.startsWith('same_shape:')) {
      const shp: Shape = missing.startsWith('same_shape:')
        ? (missing.slice('same_shape:'.length) as Shape)
        : shapes[0];
      for (let k = 0; k < 3; k++) next[slots[k]] = { ...next[slots[k]], color: colors[k], shape: shp };
    } else if (missing === 'all_diff') {
      for (let k = 0; k < 3; k++) next[slots[k]] = { ...next[slots[k]], color: colors[k], shape: shapes[k] };
    }
  }

  return next;
};
