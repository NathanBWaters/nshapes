/**
 * The one rule of the game, trait by trait: all the same, or all different. Everything that explains a Set asks this
 * file (the demo, the quiz, a wrong pick in a fight), so they always say the same thing in the same words.
 */
import type { AttributeName, Card } from '@/types';
import { cardColorLabel } from '@/utils/cardColors';

export type SetTrait = 'color' | 'shape' | 'number' | 'shading';
/** The order they are taught and shown in. */
export const SET_TRAITS: readonly SetTrait[] = ['color', 'shape', 'number', 'shading'];
export const inTeachingOrder = (traits: readonly AttributeName[]): SetTrait[] => SET_TRAITS.filter(t => traits.includes(t));

export const TRAIT_NAME: Readonly<Record<SetTrait, string>> = { color: 'Color', shape: 'Shape', number: 'Count', shading: 'Shading' };
export const TRAIT_VALUES: Readonly<Record<SetTrait, readonly [string, string, string]>> = {
  color: ['red', 'green', 'purple'], shape: ['oval', 'diamond', 'squiggle'], number: ['1', '2', '3'], shading: ['solid', 'striped', 'open'],
};

const ONE: Readonly<Record<string, string>> = { oval: 'circle', diamond: 'triangle', squiggle: 'bolt', open: 'empty' };
const MANY: Readonly<Record<string, string>> = { oval: 'circles', diamond: 'triangles', squiggle: 'bolts', open: 'empty' };

type CardLook = Pick<Card, 'color' | 'shape' | 'number' | 'shading' | 'isWild'> & {
  /** Single-Trait Wild: wild on these traits only. */
  wildMask?: Partial<Record<SetTrait, boolean | undefined>>;
  /** A fight-only wild look; on one trait when `phantomWildTrait` is set, else on all. */
  phantomWildOverlay?: boolean;
  phantomWildTrait?: string;
};

const isWildOn = (c: CardLook, trait: SetTrait): boolean =>
  Boolean(c.isWild) ||
  Boolean(c.wildMask?.[trait]) ||
  Boolean(c.phantomWildOverlay && (!c.phantomWildTrait || c.phantomWildTrait === trait));
/** `open`: fewer than three cards so far. `broken`: two alike and one odd. */
export type SetVerdict = 'open' | 'same' | 'different' | 'broken';
export interface SetLine {
  trait: SetTrait;
  /** What each picked card has, in the order they were picked. `null` for a wild card, which fits anything. */
  values: (string | null)[];
  verdict: SetVerdict;
  /** With two cards picked: what the third one has to have. */
  needs: string | null;
  /** The odd one out, when it is broken. */
  odd: number;
}

function lineFor(trait: SetTrait, cards: readonly CardLook[]): SetLine {
  const values = cards.slice(0, 3).map(c => (isWildOn(c, trait) ? null : String(c[trait])));
  const seen = values.filter((v): v is string => v !== null);
  const kinds = new Set(seen).size;
  const line: SetLine = { trait, values, verdict: 'open', needs: null, odd: -1 };
  if (cards.length === 2 && seen.length === 2) line.needs = kinds === 1 ? seen[0] : TRAIT_VALUES[trait].find(v => !seen.includes(v)) ?? null;
  if (cards.length < 3) return line;
  // A wild card completes whatever the others began.
  if (seen.length < 3) return { ...line, verdict: kinds <= 1 ? 'same' : 'different' };
  if (kinds !== 2) return { ...line, verdict: kinds === 1 ? 'same' : 'different' };
  return { ...line, verdict: 'broken', odd: values.findIndex(v => values.filter(x => x === v).length === 1) };
}

export const checkSet = (cards: readonly CardLook[], traits: readonly AttributeName[]): SetLine[] =>
  inTeachingOrder(traits).map(t => lineFor(t, cards));

/** "2 orange and 1 blue", "1, 1 and 3": what broke it, in the player's own cards. */
export function sayBroken(line: SetLine): string {
  if (line.verdict !== 'broken') return '';
  const lone = line.values[line.odd]!, pair = line.values.find(v => v !== lone)!;
  if (line.trait === 'number') return `two cards with ${pair}, one with ${lone}`;
  if (line.trait === 'color') return `2 ${cardColorLabel(pair)} and 1 ${cardColorLabel(lone)}`;
  return `2 ${MANY[pair] ?? pair} and 1 ${ONE[lone] ?? lone}`;
}

export const SET_RULE = 'All the same, or all different!';
/** The other half of the rule. It is said every time somebody meets it. */
export const NEVER_TWO = '2 and 1 is never a Match!';
/** Why three cards are not a Set. Names the first trait that broke, never all of them at once. */
export function sayMiss(cards: readonly CardLook[], traits: readonly AttributeName[]): string | null {
  const broken = checkSet(cards, traits).find(l => l.verdict === 'broken');
  if (!broken) return null;
  const said = sayBroken(broken);
  return `${said[0].toUpperCase()}${said.slice(1)}.`;
}
