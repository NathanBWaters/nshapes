import { Card, Shape, Color, Number, Shading, Background, AttributeName } from '../types';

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

// Generate a unique card ID that includes both attributes and a unique instance number
const generateCardId = (
  shape: Shape,
  color: Color,
  number: Number,
  shading: Shading,
  background: Background,
  includeBackground: boolean
): string => {
  const baseId = includeBackground
    ? `${shape}-${color}-${number}-${shading}-${background}`
    : `${shape}-${color}-${number}-${shading}`;
  return `${baseId}-${++cardInstanceCounter}`;
};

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
  // Determine which attribute values to iterate over
  const shapes = activeAttributes.includes('shape') ? ALL_SHAPES : [locks?.shape ?? ALL_SHAPES[0]];
  const colors = activeAttributes.includes('color') ? ALL_COLORS : [locks?.color ?? ALL_COLORS[0]];
  const numbers = activeAttributes.includes('number') ? ALL_NUMBERS : [locks?.number ?? ALL_NUMBERS[0]];
  const shadings = activeAttributes.includes('shading') ? ALL_SHADINGS : [locks?.shading ?? ALL_SHADINGS[0]];
  const backgrounds = activeAttributes.includes('background') ? ALL_BACKGROUNDS : [ALL_BACKGROUNDS[0]];
  const includeBackground = activeAttributes.includes('background');

  const deck: Card[] = [];

  // Generate all combinations for active attributes
  for (const shape of shapes) {
    for (const color of colors) {
      for (const number of numbers) {
        for (const shading of shadings) {
          for (const background of backgrounds) {
            deck.push({
              id: generateCardId(shape, color, number, shading, background, includeBackground),
              shape,
              color,
              number,
              shading,
              background,
              selected: false
            });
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
  return deck.slice(0, size);
};

export interface NShapesValidationResult {
  isValid: boolean;
  invalidAttributes: string[];
  errorMessage: string;
}

// Check if three cards form a valid NShapes combination
export const isValidCombination = (
  cards: Card[],
  activeAttributes: AttributeName[] = DEFAULT_ATTRIBUTES
): NShapesValidationResult => {
  const result: NShapesValidationResult = {
    isValid: true,
    invalidAttributes: [],
    errorMessage: ''
  };

  if (cards.length !== 3) {
    return {
      isValid: false,
      invalidAttributes: ['count'],
      errorMessage: 'A valid combination must consist of exactly 3 cards.'
    };
  }

  // A wild card takes whatever value completes the Set, so any two cards plus a wild card are a Set
  if (cards.some(c => c.isWild)) return result;

  // Check each attribute: must be all same or all different
  const checkAttribute = <T>(attribute: string, getAttribute: (card: Card) => T): boolean => {
    const values = cards.map(getAttribute);
    const uniqueValues = new Set(values);

    // Either all cards have the same value (1 unique), or all are different (3 unique)
    const isValid = uniqueValues.size === 1 || uniqueValues.size === 3;

    // If not valid, add this attribute to the list of invalid attributes
    if (!isValid) {
      result.isValid = false;
      result.invalidAttributes.push(attribute);
    }

    return isValid;
  };

  // Check only active attributes
  if (activeAttributes.includes('shape')) {
    checkAttribute('shape', card => card.shape);
  }
  if (activeAttributes.includes('color')) {
    checkAttribute('color', card => card.color);
  }
  if (activeAttributes.includes('number')) {
    checkAttribute('number', card => card.number);
  }
  if (activeAttributes.includes('shading')) {
    checkAttribute('shading', card => card.shading);
  }
  if (activeAttributes.includes('background')) {
    checkAttribute('background', card => card.background ?? 'white');
  }

  // Generate a specific error message if not valid
  if (!result.isValid) {
    const attributeDetails: Record<string, { label: string; values: (string | number | undefined)[] }> = {
      shape: {
        label: 'shapes',
        values: cards.map(card => card.shape)
      },
      color: {
        label: 'colors',
        values: cards.map(card => card.color)
      },
      number: {
        label: 'numbers',
        values: cards.map(card => card.number)
      },
      shading: {
        label: 'shadings',
        values: cards.map(card => card.shading)
      },
      background: {
        label: 'backgrounds',
        values: cards.map(card => card.background ?? 'white')
      }
    };

    // Generate detailed messages for each invalid attribute
    const errorDetails = result.invalidAttributes.map(attr => {
      const details = attributeDetails[attr];
      if (!details) return `The ${attr} must be all the same or all different`;

      // Count occurrences of each value
      const valueCounts: Record<string, number> = {};
      details.values.forEach(value => {
        valueCounts[String(value)] = (valueCounts[String(value)] || 0) + 1;
      });

      // Format the message based on the values
      const valueStr = Object.entries(valueCounts)
        .map(([value, count]) => `${count} ${value}`)
        .join(' and ');

      return `The ${details.label} (${valueStr}) must be all the same or all different`;
    });

    if (errorDetails.length === 1) {
      result.errorMessage = `Not a valid combination: ${errorDetails[0]}.`;
    } else {
      result.errorMessage = `Not a valid combination: ${errorDetails.join(', and ')}.`;
    }
  }

  return result;
};

// Find all valid combinations in the current board
export const findAllCombinations = (
  board: Card[],
  activeAttributes: AttributeName[] = DEFAULT_ATTRIBUTES
): Card[][] => {
  const validCombinations: Card[][] = [];

  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      for (let k = j + 1; k < board.length; k++) {
        const cards = [board[i], board[j], board[k]];
        if (isValidCombination(cards, activeAttributes).isValid) {
          validCombinations.push(cards);
        }
      }
    }
  }

  return validCombinations;
}; 