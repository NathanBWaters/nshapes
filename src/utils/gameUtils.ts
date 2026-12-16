import { Card, Shape, Color, Number, Shading, Background, AttributeName } from '../types';
import {
  ATTR_BIT_BACKGROUND,
  ATTR_BIT_COLOR,
  ATTR_BIT_NUMBER,
  ATTR_BIT_SHADING,
  ATTR_BIT_SHAPE,
  attrsToMask,
  findAllSetsLexFast,
} from './setMath';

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

// Global counter for unique card instance IDs
let cardInstanceCounter = 0;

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

/** Visual trait values locked onto inactive board traits (e.g. Blue Bolts on a 1D board). */
export interface DeckTraitLocks {
  shape?: Shape;
  color?: Color;
  number?: Number;
  shading?: Shading;
}

// Create a deck of cards based on active attributes (inactive traits take `locks` or canonical defaults)
export const createDeck = (
  activeAttributes: AttributeName[] = DEFAULT_ATTRIBUTES,
  locks?: DeckTraitLocks
): Card[] => {
  const mask = attrsToMask(activeAttributes);
  const hasShape = (mask & ATTR_BIT_SHAPE) !== 0;
  const hasColor = (mask & ATTR_BIT_COLOR) !== 0;
  const hasNumber = (mask & ATTR_BIT_NUMBER) !== 0;
  const hasShading = (mask & ATTR_BIT_SHADING) !== 0;
  const includeBackground = (mask & ATTR_BIT_BACKGROUND) !== 0;

  // Ultra-fast canonical 4D deck path (the most common case)
  if (mask === 15 && !locks) {
    const deck = new Array<Card>(81);
    let idx = 0;
    for (let si = 0; si < 3; si++) {
      const shape = ALL_SHAPES[si];
      for (let ci = 0; ci < 3; ci++) {
        const color = ALL_COLORS[ci];
        for (let ni = 0; ni < 3; ni++) {
          const number = ALL_NUMBERS[ni];
          for (let di = 0; di < 3; di++) {
            deck[idx] = {
              id: BASE_ID_4[idx] + ++cardInstanceCounter,
              shape,
              color,
              number,
              shading: ALL_SHADINGS[di],
              background: 'white',
              selected: false,
            };
            idx++;
          }
        }
      }
    }
    return deck;
  }

  const shapes = hasShape ? ALL_SHAPES : [locks?.shape ?? ALL_SHAPES[0]];
  const colors = hasColor ? ALL_COLORS : [locks?.color ?? ALL_COLORS[0]];
  const numbers = hasNumber ? ALL_NUMBERS : [locks?.number ?? ALL_NUMBERS[0]];
  const shadings = hasShading ? ALL_SHADINGS : [locks?.shading ?? ALL_SHADINGS[0]];
  const backgrounds = includeBackground ? ALL_BACKGROUNDS : [ALL_BACKGROUNDS[0]];

  const total = shapes.length * colors.length * numbers.length * shadings.length * backgrounds.length;
  const deck = new Array<Card>(total);
  let outIdx = 0;

  for (let si = 0; si < shapes.length; si++) {
    const shape = shapes[si];
    const sIdx = shape === 'oval' ? 0 : shape === 'squiggle' ? 1 : 2;
    for (let ci = 0; ci < colors.length; ci++) {
      const color = colors[ci];
      const cIdx = color === 'red' ? 0 : color === 'green' ? 1 : 2;
      for (let ni = 0; ni < numbers.length; ni++) {
        const number = numbers[ni];
        const nIdx = number === 1 ? 0 : number === 2 ? 1 : 2;
        for (let di = 0; di < shadings.length; di++) {
          const shading = shadings[di];
          const dIdx = shading === 'solid' ? 0 : shading === 'striped' ? 1 : 2;
          const base4Idx = ((sIdx * 3 + cIdx) * 3 + nIdx) * 3 + dIdx;
          for (let bi = 0; bi < backgrounds.length; bi++) {
            const background = backgrounds[bi];
            const bIdx = background === 'white' ? 0 : background === 'beige' ? 1 : 2;
            const prefix = includeBackground ? BASE_ID_5[base4Idx * 3 + bIdx] : BASE_ID_4[base4Idx];
            deck[outIdx++] = {
              id: prefix + ++cardInstanceCounter,
              shape,
              color,
              number,
              shading,
              background,
              selected: false,
            };
          }
        }
      }
    }
  }

  return deck;
};

// Check if two cards have the same attributes (ignoring ID)
export const sameCardAttributes = (a: Card, b: Card): boolean => {
  return a.shape === b.shape &&
         a.color === b.color &&
         a.number === b.number &&
         a.shading === b.shading &&
         a.background === b.background;
};

// Shuffle an array using Fisher-Yates algorithm
export const shuffleArray = <T>(array: T[]): T[] => {
  const newArray = [...array];
  for (let i = newArray.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
  }
  return newArray;
};

// Check whether a board contains at least one valid 3-card Set for the active attributes
const boardHasValidSet = (board: readonly Card[], activeAttributes: AttributeName[]): boolean => {
  const n = board.length;
  for (let i = 0; i < n - 2; i++) {
    for (let j = i + 1; j < n - 1; j++) {
      for (let k = j + 1; k < n; k++) {
        if (isValidCombination([board[i], board[j], board[k]], activeAttributes).isValid) {
          return true;
        }
      }
    }
  }
  return false;
};

// Generate a set of cards for the game board
// Note: Card modifiers (health, bombs, etc.) are applied by the enemy system, not randomly
export const generateGameBoard = (
  size: number = 12,
  _difficulty: number = 1,
  _round: number = 1,
  activeAttributes: AttributeName[] = DEFAULT_ATTRIBUTES
): Card[] => {
  // Create and shuffle the deck with active attributes
  const deck = shuffleArray(createDeck(activeAttributes));

  // Take the first 'size' cards for the board
  const board = deck.slice(0, size);

  // Guarantee at least one valid Set on the initial deal whenever the deck has spare cards
  if (board.length >= 3 && deck.length > board.length && !boardHasValidSet(board, activeAttributes)) {
    const a = board[0];
    const b = board[1];
    for (let r = board.length; r < deck.length; r++) {
      if (isValidCombination([a, b, deck[r]], activeAttributes).isValid) {
        const swapIdx = 2 + Math.floor(Math.random() * (board.length - 2));
        board[swapIdx] = deck[r];
        break;
      }
    }
  }

  return board;
};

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

// Find all valid combinations in the current board
export const findAllCombinations = (
  board: Card[],
  activeAttributes: AttributeName[] = DEFAULT_ATTRIBUTES
): Card[][] => findAllSetsLexFast(board, activeAttributes); 