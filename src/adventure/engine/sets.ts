/**
 * Fast Set search: for every pair, the third card of a Set is fully
 * determined, so we look it up instead of trying every triple (O(n²)).
 */
import type { AttributeName, Card } from '@/types';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import { getWeaponEvolution } from '../data/evolutions';
import type { RunState } from '../types';

const valueOf = (c: Card, a: AttributeName) => (a === 'background' ? c.background ?? 'white' : c[a]);

const keyOf = (c: Card, attrs: AttributeName[]) => attrs.map(a => valueOf(c, a)).join('|');

const thirdKey = (x: Card, y: Card, attrs: AttributeName[]) =>
  attrs
    .map(a => {
      const vx = valueOf(x, a);
      const vy = valueOf(y, a);
      if (vx === vy) return vx;
      return (ATTRIBUTE_VALUES[a] as readonly (string | number)[]).find(v => v !== vx && v !== vy);
    })
    .join('|');

/**
 * Canonical card selectability predicate shared across engine, dealer, bot, and UI.
 * Duds and face-down cards are never selectable; locked cards (cursed/frozen) are only
 * selectable when `allowLockedCurse` is true and the card is a locked Curse (`Blood Curse`).
 */
export const isCardSelectable = (c: Card, allowLockedCurse = false): boolean => {
  if (c.isDud || c.isFaceDown) return false;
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
  return s.weaponEvolutions.some(
    e => e.phase === 'active' && Boolean(getWeaponEvolution(e.evoId)?.source.modifiers?.matchLockedCursesWithHeart)
  );
};

/** Live run-aware selectability check (matches engine & UI for `Blood Curse` locked-curse matching). */
export const canSelectCard = (
  s: Pick<RunState, 'hearts' | 'weaponEvolutions' | 'blankEvolutionRules'>,
  c: Card
): boolean => isCardSelectable(c, canMatchLockedCurse(s));

/**
 * Index triples [i, j, k] (i < j < k) of every Set among `cards`, found pair by
 * pair. A wild card (Wild Card weapon) makes a Set with any two other cards.
 */
function* setTriples(cards: Card[], attrs: AttributeName[]): Generator<[number, number, number]> {
  const index = new Map<string, number[]>();
  const wilds: number[] = [];
  cards.forEach((c, i) => {
    if (c.isWild) {
      wilds.push(i);
      return;
    }
    const k = keyOf(c, attrs);
    const list = index.get(k);
    if (list) list.push(i);
    else index.set(k, [i]);
  });
  for (let i = 0; i < cards.length; i++) {
    if (cards[i].isWild) continue;
    for (let j = i + 1; j < cards.length; j++) {
      if (cards[j].isWild) continue;
      const ks = index.get(thirdKey(cards[i], cards[j], attrs));
      if (!ks) continue;
      for (const k of ks) if (k > j) yield [i, j, k];
    }
  }
  for (const w of wilds) {
    for (let i = 0; i < cards.length; i++) {
      if (i === w || (cards[i].isWild && i < w)) continue;
      for (let j = i + 1; j < cards.length; j++) {
        if (j === w || (cards[j].isWild && j < w)) continue;
        yield [i, j, w].sort((x, y) => x - y) as [number, number, number];
      }
    }
  }
}

/** Every distinct Set among the selectable cards. */
export const allSets = (board: Card[], attrs: AttributeName[], allowLockedCurse = false): Card[][] => {
  const cards = board.filter(c => isCardSelectable(c, allowLockedCurse));
  return Array.from(setTriples(cards, attrs), ([i, j, k]) => [cards[i], cards[j], cards[k]]);
};

export const hasAnySet = (board: Card[], attrs: AttributeName[], allowLockedCurse = false): boolean =>
  !setTriples(board.filter(c => isCardSelectable(c, allowLockedCurse)), attrs).next().done;

/**
 * How many of the active attributes are all-different across three cards. A
 * wild card takes the completing value: a trait differs if the other two do.
 * Two or three wild cards can adopt distinct values on every active trait.
 */
export const countDifferentAttributes = (cards: Card[], attrs: AttributeName[]): number => {
  if (cards.length !== 3) return 0;
  const plain = cards.filter(c => !c.isWild);
  if (plain.length === 2) return attrs.filter(a => valueOf(plain[0], a) !== valueOf(plain[1], a)).length;
  if (plain.length < 2) return attrs.length;
  return attrs.filter(a => new Set(cards.map(c => valueOf(c, a))).size === 3).length;
};

/** The attributes that are all-different across the three cards of a Set (wild cards as above). */
export const differingAttributes = (cards: Card[], attrs: AttributeName[]): AttributeName[] => {
  if (cards.length !== 3) return [];
  const plain = cards.filter(c => !c.isWild);
  if (plain.length === 2) return attrs.filter(a => valueOf(plain[0], a) !== valueOf(plain[1], a));
  if (plain.length < 2) return [...attrs];
  return attrs.filter(a => new Set(cards.map(c => valueOf(c, a))).size === 3);
};

/** Canonical named match types surfaced across HUD, challenges, replays, and guides. */
export type CanonicalMatchType = 'all_unique' | 'rainbow' | 'geo' | 'ascending';

export const MATCH_TYPE_LABELS: Record<CanonicalMatchType, string> = {
  all_unique: 'All Unique Match',
  rainbow: 'Rainbow Match',
  geo: 'Geo Match',
  ascending: 'Ascending Match',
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
  if (attrs && !attrs.includes('color')) return false;
  if (simplified?.includes('color')) return false;
  return countDifferentAttributes(cards, ['color']) === 1;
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
  const effective = simplified?.length ? attrs.filter(a => !simplified.includes(a)) : [...attrs];
  return cards.length === 3 && effective.length > 0 && countDifferentAttributes(cards, effective) === effective.length;
};

/** Geo Match: three cards with all different shapes. */
export const isGeoMatch = (
  cards: Card[],
  attrs?: readonly AttributeName[],
  simplified?: readonly AttributeName[]
): boolean => {
  if (cards.length !== 3) return false;
  if (attrs && !attrs.includes('shape')) return false;
  if (simplified?.includes('shape')) return false;
  return countDifferentAttributes(cards, ['shape']) === 1;
};

/** Ascending Match: three cards with all different numbers (1-2-3). Only active when `'number'` is on the board. */
export const isAscendingMatch = (
  cards: Card[],
  attrs: readonly AttributeName[],
  simplified?: readonly AttributeName[]
): boolean => {
  if (cards.length !== 3) return false;
  if (!attrs.includes('number') || simplified?.includes('number')) return false;
  return countDifferentAttributes(cards, ['number']) === 1;
};

/** Every canonical match type earned by these three cards, ordered from most specific to single-trait. */
export const matchTypesOf = (
  cards: Card[],
  attrs: readonly AttributeName[],
  simplified?: readonly AttributeName[]
): CanonicalMatchType[] => {
  if (cards.length !== 3) return [];
  const effective = simplified?.length ? attrs.filter(a => !simplified.includes(a)) : attrs;
  const out: CanonicalMatchType[] = [];
  if (effective.length >= 2 && isAllUniqueMatch(cards, attrs, simplified)) out.push('all_unique');
  if (isRainbowMatch(cards, attrs, simplified)) out.push('rainbow');
  if (isGeoMatch(cards, attrs, simplified)) out.push('geo');
  if (isAscendingMatch(cards, attrs, simplified)) out.push('ascending');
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
