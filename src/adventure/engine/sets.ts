/**
 * Fast Set search: trit-packed integer card codes (0..242) with precomputed
 * O(1) third-card lookup table and zero-allocation trait predicates.
 */
import type { AttributeName, Card } from '@/types';
import {
  allSelectableSetsFast,
  hasAnySelectableSetFast,
} from '@/utils/setMath';
import { getWeaponEvolution } from '../data/evolutions';
import type { RunState } from '../types';

const valueOf = (c: Card, a: AttributeName) => (a === 'background' ? c.background ?? 'white' : c[a]);

/**
 * Canonical card selectability predicate shared across engine, dealer, bot, and UI.
 * Duds and face-down cards are never selectable; locked cards (cursed/frozen) are only
 * selectable when `allowLockedCurse` is true and the card is a locked Curse (`Blood Curse`).
 */
export const isCardSelectable = (c: Card, allowLockedCurse = false): boolean => {
  if (c.isDud || c.isFaceDown || c.giantHostId) return false;
  if (c.locked) return allowLockedCurse && c.cursedUntil !== undefined;
  return true;
};

/** Default selectability check (duds, face-down, and locked cards cannot be selected). */
export const isSelectable = (c: Card): boolean => isCardSelectable(c, false);

/** True when `Blood Curse` (`matchLockedCursesWithHeart`) is active and the player has >= 2 hearts (or infinite hearts). */
export const canMatchLockedCurse = (
  s: Pick<RunState, 'hearts' | 'weaponEvolutions' | 'blankEvolutionRules'>
): boolean => {
  if (s.blankEvolutionRules) return false;
  if (s.hearts !== null && s.hearts < 2) return false;
  const evos = s.weaponEvolutions;
  for (let i = 0; i < evos.length; i++) {
    const e = evos[i];
    if (e.phase === 'active' && getWeaponEvolution(e.evoId)?.source.modifiers?.matchLockedCursesWithHeart) {
      return true;
    }
  }
  return false;
};

/** Live run-aware selectability check (matches engine & UI for `Blood Curse` locked-curse matching). */
export const canSelectCard = (
  s: Pick<RunState, 'hearts' | 'weaponEvolutions' | 'blankEvolutionRules'>,
  c: Card
): boolean => isCardSelectable(c, canMatchLockedCurse(s));

/** Every distinct Set among the selectable cards. */
export const allSets = (board: Card[], attrs: AttributeName[], allowLockedCurse = false): Card[][] =>
  allSelectableSetsFast(board, attrs, allowLockedCurse);

export const hasAnySet = (board: Card[], attrs: AttributeName[], allowLockedCurse = false): boolean =>
  hasAnySelectableSetFast(board, attrs, allowLockedCurse);

const singleAttrAllDifferent = (c0: Card, c1: Card, c2: Card, a: AttributeName): boolean => {
  const w0 = Boolean(c0.isWild);
  const w1 = Boolean(c1.isWild);
  const w2 = Boolean(c2.isWild);
  const wildCount = (w0 ? 1 : 0) + (w1 ? 1 : 0) + (w2 ? 1 : 0);
  if (wildCount >= 2) return true;
  if (wildCount === 1) {
    const p0 = w0 ? c1 : c0;
    const p1 = w2 ? c1 : c2;
    return valueOf(p0, a) !== valueOf(p1, a);
  }
  const v0 = valueOf(c0, a);
  const v1 = valueOf(c1, a);
  const v2 = valueOf(c2, a);
  return v0 !== v1 && v1 !== v2 && v0 !== v2;
};

/**
 * How many of the active attributes are all-different across three cards. A
 * wild card takes the completing value: a trait differs if the other two do.
 * Two or three wild cards can adopt distinct values on every active trait.
 */
export const countDifferentAttributes = (cards: Card[], attrs: AttributeName[]): number => {
  if (cards.length !== 3) return 0;
  const c0 = cards[0];
  const c1 = cards[1];
  const c2 = cards[2];
  const w0 = Boolean(c0.isWild);
  const w1 = Boolean(c1.isWild);
  const w2 = Boolean(c2.isWild);
  const wildCount = (w0 ? 1 : 0) + (w1 ? 1 : 0) + (w2 ? 1 : 0);
  if (wildCount >= 2) return attrs.length;
  let diff = 0;
  if (wildCount === 1) {
    const p0 = w0 ? c1 : c0;
    const p1 = w2 ? c1 : c2;
    for (let i = 0; i < attrs.length; i++) {
      if (valueOf(p0, attrs[i]) !== valueOf(p1, attrs[i])) diff++;
    }
    return diff;
  }
  for (let i = 0; i < attrs.length; i++) {
    const a = attrs[i];
    const v0 = valueOf(c0, a);
    const v1 = valueOf(c1, a);
    const v2 = valueOf(c2, a);
    if (v0 !== v1 && v1 !== v2 && v0 !== v2) diff++;
  }
  return diff;
};

/** The attributes that are all-different across the three cards of a Set (wild cards as above). */
export const differingAttributes = (cards: Card[], attrs: AttributeName[]): AttributeName[] => {
  if (cards.length !== 3) return [];
  const c0 = cards[0];
  const c1 = cards[1];
  const c2 = cards[2];
  const w0 = Boolean(c0.isWild);
  const w1 = Boolean(c1.isWild);
  const w2 = Boolean(c2.isWild);
  const wildCount = (w0 ? 1 : 0) + (w1 ? 1 : 0) + (w2 ? 1 : 0);
  if (wildCount >= 2) return [...attrs];
  const out: AttributeName[] = [];
  if (wildCount === 1) {
    const p0 = w0 ? c1 : c0;
    const p1 = w2 ? c1 : c2;
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs[i];
      if (valueOf(p0, a) !== valueOf(p1, a)) out.push(a);
    }
    return out;
  }
  for (let i = 0; i < attrs.length; i++) {
    const a = attrs[i];
    const v0 = valueOf(c0, a);
    const v1 = valueOf(c1, a);
    const v2 = valueOf(c2, a);
    if (v0 !== v1 && v1 !== v2 && v0 !== v2) out.push(a);
  }
  return out;
};

/** Canonical named match types surfaced across HUD, challenges, replays, and guides. */
export type CanonicalMatchType = 'all_unique' | 'rainbow' | 'geo' | 'ascending';

export const MATCH_TYPE_LABELS: Record<CanonicalMatchType, string> = {
  all_unique: 'All Unique Match',
  rainbow: 'Rainbow Match',
  geo: 'Geo Match',
  ascending: 'Ascending Match',
};

const listHas = (list: readonly AttributeName[] | undefined, attr: AttributeName): boolean => {
  if (!list) return false;
  for (let i = 0; i < list.length; i++) if (list[i] === attr) return true;
  return false;
};

/**
 * Rainbow Match: three cards with all different colors (that's all!).
 * Matches player intuition and powers Rainbow Strike, Rainbow Charm, and Catalyst Prism.
 */
export const isRainbowMatch = (
  cards: Card[],
  attrs?: readonly AttributeName[],
  simplified?: readonly AttributeName[]
): boolean => {
  if (cards.length !== 3) return false;
  if (attrs && !listHas(attrs, 'color')) return false;
  if (simplified && simplified.length > 0 && listHas(simplified, 'color')) return false;
  return singleAttrAllDifferent(cards[0], cards[1], cards[2], 'color');
};

/**
 * Canonical Rainbow helper (all different colors).
 * Kept as `isRainbow` for backwards compatibility with callers across engine/bot/tests.
 */
export const isRainbow = isRainbowMatch;

/**
 * All Unique Match: three cards that differ in every active trait
 * (all different colors & shapes on 2-trait boards; all different colors, shapes & numbers once numbers appear).
 * When Clarity Lens (`simplified`) unifies one or more traits, evaluate across the remaining non-simplified active traits.
 */
export const isAllUniqueMatch = (
  cards: Card[],
  attrs: readonly AttributeName[],
  simplified?: readonly AttributeName[]
): boolean => {
  if (cards.length !== 3) return false;
  const c0 = cards[0];
  const c1 = cards[1];
  const c2 = cards[2];
  const w0 = Boolean(c0.isWild);
  const w1 = Boolean(c1.isWild);
  const w2 = Boolean(c2.isWild);
  const wildCount = (w0 ? 1 : 0) + (w1 ? 1 : 0) + (w2 ? 1 : 0);
  const hasSimp = Boolean(simplified && simplified.length > 0);
  let effectiveCount = 0;
  for (let i = 0; i < attrs.length; i++) {
    const a = attrs[i];
    if (hasSimp && listHas(simplified, a)) continue;
    effectiveCount++;
    if (wildCount >= 2) continue;
    if (wildCount === 1) {
      const p0 = w0 ? c1 : c0;
      const p1 = w2 ? c1 : c2;
      if (valueOf(p0, a) === valueOf(p1, a)) return false;
    } else {
      const v0 = valueOf(c0, a);
      const v1 = valueOf(c1, a);
      const v2 = valueOf(c2, a);
      if (v0 === v1 || v1 === v2 || v0 === v2) return false;
    }
  }
  return effectiveCount > 0;
};

/** Geo Match: three cards with all different shapes. */
export const isGeoMatch = (
  cards: Card[],
  attrs?: readonly AttributeName[],
  simplified?: readonly AttributeName[]
): boolean => {
  if (cards.length !== 3) return false;
  if (attrs && !listHas(attrs, 'shape')) return false;
  if (simplified && simplified.length > 0 && listHas(simplified, 'shape')) return false;
  return singleAttrAllDifferent(cards[0], cards[1], cards[2], 'shape');
};

/** Ascending Match: three cards with all different numbers (1-2-3). Only active when `'number'` is on the board. */
export const isAscendingMatch = (
  cards: Card[],
  attrs: readonly AttributeName[],
  simplified?: readonly AttributeName[]
): boolean => {
  if (cards.length !== 3) return false;
  if (!listHas(attrs, 'number') || (simplified && simplified.length > 0 && listHas(simplified, 'number'))) return false;
  return singleAttrAllDifferent(cards[0], cards[1], cards[2], 'number');
};

/** Every canonical match type earned by these three cards, ordered from most specific to single-trait. */
export const matchTypesOf = (
  cards: Card[],
  attrs: readonly AttributeName[],
  simplified?: readonly AttributeName[]
): CanonicalMatchType[] => {
  if (cards.length !== 3) return [];
  const c0 = cards[0];
  const c1 = cards[1];
  const c2 = cards[2];
  const w0 = Boolean(c0.isWild);
  const w1 = Boolean(c1.isWild);
  const w2 = Boolean(c2.isWild);
  const wildCount = (w0 ? 1 : 0) + (w1 ? 1 : 0) + (w2 ? 1 : 0);
  const p0 = wildCount === 1 ? (w0 ? c1 : c0) : c0;
  const p1 = wildCount === 1 ? (w2 ? c1 : c2) : c1;
  const hasSimp = Boolean(simplified && simplified.length > 0);

  let effectiveCount = 0;
  let allDiff = true;
  let diffColor = false;
  let diffShape = false;
  let diffNumber = false;

  for (let i = 0; i < attrs.length; i++) {
    const a = attrs[i];
    if (hasSimp && listHas(simplified, a)) continue;
    effectiveCount++;
    let isDiff: boolean;
    if (wildCount >= 2) {
      isDiff = true;
    } else if (wildCount === 1) {
      isDiff = valueOf(p0, a) !== valueOf(p1, a);
    } else {
      const v0 = valueOf(c0, a);
      const v1 = valueOf(c1, a);
      const v2 = valueOf(c2, a);
      isDiff = v0 !== v1 && v1 !== v2 && v0 !== v2;
    }
    if (!isDiff) {
      allDiff = false;
    } else if (a === 'color') {
      diffColor = true;
    } else if (a === 'shape') {
      diffShape = true;
    } else if (a === 'number') {
      diffNumber = true;
    }
  }

  const out: CanonicalMatchType[] = [];
  if (effectiveCount >= 2 && allDiff) out.push('all_unique');
  if (diffColor) out.push('rainbow');
  if (diffShape) out.push('geo');
  if (diffNumber) out.push('ascending');
  return out;
};

/** Highest-priority canonical display name for a valid match, or null when all active traits are identical. */
export const primaryMatchLabel = (
  cards: Card[],
  attrs: readonly AttributeName[],
  simplified?: readonly AttributeName[]
): string | null => {
  const first = matchTypesOf(cards, attrs, simplified)[0];
  return first ? MATCH_TYPE_LABELS[first] : null;
};
