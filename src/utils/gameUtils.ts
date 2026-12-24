import { Card, Shape, Color, Number, Shading, Background, AttributeName } from '../types';
import { ATTR_BIT_BACKGROUND, ATTR_BIT_COLOR, ATTR_BIT_NUMBER, ATTR_BIT_SHADING, ATTR_BIT_SHAPE, attrsToMask } from './setMath';

/** The three values each card attribute can take. */
export const ATTRIBUTE_VALUES = {
  shape: ['oval', 'squiggle', 'diamond'],
  color: ['red', 'green', 'purple'],
  number: [1, 2, 3],
  shading: ['solid', 'striped', 'open'],
  background: ['white', 'beige', 'charcoal'],
} as const satisfies { shape: readonly Shape[]; color: readonly Color[]; number: readonly Number[]; shading: readonly Shading[]; background: readonly Background[] };

const ALL_SHAPES = ATTRIBUTE_VALUES.shape;
const ALL_COLORS = ATTRIBUTE_VALUES.color;
const ALL_NUMBERS = ATTRIBUTE_VALUES.number;
const ALL_SHADINGS = ATTRIBUTE_VALUES.shading;
const ALL_BACKGROUNDS = ATTRIBUTE_VALUES.background;

// Default to 4 attributes for backward compatibility
const DEFAULT_ATTRIBUTES: AttributeName[] = ['shape', 'color', 'number', 'shading'];

// Precomputed base ID prefixes (`shape-color-number-shading-` & 5-trait) for fast createDeck
const BASE_ID_4: string[] = [];
const BASE_ID_5: string[] = [];
(() => {
  for (let si = 0; si < 3; si++) {
    const sh = ALL_SHAPES[si];
    for (let ci = 0; ci < 3; ci++) {
      const col = ALL_COLORS[ci];
      for (let ni = 0; ni < 3; ni++) {
        const num = ALL_NUMBERS[ni];
        for (let di = 0; di < 3; di++) {
          const shd = ALL_SHADINGS[di];
          const p4 = `${sh}-${col}-${num}-${shd}`;
          BASE_ID_4.push(`${p4}-`);
          for (let bi = 0; bi < 3; bi++) {
            BASE_ID_5.push(`${p4}-${ALL_BACKGROUNDS[bi]}-`);
          }
        }
      }
    }
  }
})();

export interface TrioEvoValidationResult {
  isValid: boolean;
  invalidAttributes: string[];
  errorMessage: string;
}

const formatInvalidStr = (label: string, a: string, b: string, c: string): string => {
  const valueStr =
    a === b ? `2 ${a} and 1 ${c}` : a === c ? `2 ${a} and 1 ${b}` : `1 ${a} and 2 ${b}`;
  return `The ${label} (${valueStr}) must be all the same or all different`;
};

const formatInvalidNum = (label: string, a: number, b: number, c: number): string => {
  // Match JS Object.entries integer-key ascending order
  let pairVal: number;
  let loneVal: number;
  if (a === b) {
    pairVal = a;
    loneVal = c;
  } else if (a === c) {
    pairVal = a;
    loneVal = b;
  } else {
    pairVal = b;
    loneVal = a;
  }
  const valueStr =
    pairVal < loneVal ? `2 ${pairVal} and 1 ${loneVal}` : `1 ${loneVal} and 2 ${pairVal}`;
  return `The ${label} (${valueStr}) must be all the same or all different`;
};

// Check if three cards form a valid TrioEvo combination
export const isValidCombination = (
  cards: Card[],
  activeAttributes: AttributeName[] = DEFAULT_ATTRIBUTES
): TrioEvoValidationResult => {
  if (cards.length !== 3) {
    return {
      isValid: false,
      invalidAttributes: ['count'],
      errorMessage: 'A valid combination must consist of exactly 3 cards.'
    };
  }

  const c0 = cards[0];
  const c1 = cards[1];
  const c2 = cards[2];

  // A wild card takes whatever value completes the Set, so any two cards plus a wild card are a Set
  if (c0.isWild || c1.isWild || c2.isWild) {
    return { isValid: true, invalidAttributes: [], errorMessage: '' };
  }

  const mask = attrsToMask(activeAttributes);
  let badMask = 0;

  if (mask & ATTR_BIT_SHAPE) {
    const a = c0.shape;
    const b = c1.shape;
    const c = c2.shape;
    if (!((a === b && b === c) || (a !== b && b !== c && a !== c))) badMask |= ATTR_BIT_SHAPE;
  }
  if (mask & ATTR_BIT_COLOR) {
    const a = c0.color;
    const b = c1.color;
    const c = c2.color;
    if (!((a === b && b === c) || (a !== b && b !== c && a !== c))) badMask |= ATTR_BIT_COLOR;
  }
  if (mask & ATTR_BIT_NUMBER) {
    const a = c0.number;
    const b = c1.number;
    const c = c2.number;
    if (!((a === b && b === c) || (a !== b && b !== c && a !== c))) badMask |= ATTR_BIT_NUMBER;
  }
  if (mask & ATTR_BIT_SHADING) {
    const a = c0.shading;
    const b = c1.shading;
    const c = c2.shading;
    if (!((a === b && b === c) || (a !== b && b !== c && a !== c))) badMask |= ATTR_BIT_SHADING;
  }
  if (mask & ATTR_BIT_BACKGROUND) {
    const a = c0.background ?? 'white';
    const b = c1.background ?? 'white';
    const c = c2.background ?? 'white';
    if (!((a === b && b === c) || (a !== b && b !== c && a !== c))) badMask |= ATTR_BIT_BACKGROUND;
  }

  if (badMask === 0) {
    return { isValid: true, invalidAttributes: [], errorMessage: '' };
  }

  const invalidAttributes: string[] = [];
  const errorDetails: string[] = [];

  if (badMask & ATTR_BIT_SHAPE) {
    invalidAttributes.push('shape');
    errorDetails.push(formatInvalidStr('shapes', c0.shape, c1.shape, c2.shape));
  }
  if (badMask & ATTR_BIT_COLOR) {
    invalidAttributes.push('color');
    errorDetails.push(formatInvalidStr('colors', c0.color, c1.color, c2.color));
  }
  if (badMask & ATTR_BIT_NUMBER) {
    invalidAttributes.push('number');
    errorDetails.push(formatInvalidNum('numbers', c0.number, c1.number, c2.number));
  }
  if (badMask & ATTR_BIT_SHADING) {
    invalidAttributes.push('shading');
    errorDetails.push(formatInvalidStr('shadings', c0.shading, c1.shading, c2.shading));
  }
  if (badMask & ATTR_BIT_BACKGROUND) {
    invalidAttributes.push('background');
    errorDetails.push(
      formatInvalidStr(
        'backgrounds',
        c0.background ?? 'white',
        c1.background ?? 'white',
        c2.background ?? 'white'
      )
    );
  }

  const errorMessage =
    errorDetails.length === 1
      ? `Not a valid combination: ${errorDetails[0]}.`
      : `Not a valid combination: ${errorDetails.join(', and ')}.`;

  return { isValid: false, invalidAttributes, errorMessage };
}; 