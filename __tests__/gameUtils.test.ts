import { createDeck, shuffleArray, generateGameBoard, isValidCombination, findAllCombinations, sameCardAttributes } from '@/utils/gameUtils';
import type { Card, AttributeName } from '@/types';

const ATTRS4: AttributeName[] = ['shape', 'color', 'number', 'shading'];
const ATTRS3: AttributeName[] = ['shape', 'color', 'number'];
const ATTRS5: AttributeName[] = ['shape', 'color', 'number', 'shading', 'background'];

const card = (
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'],
  shading: Card['shading'],
  background: NonNullable<Card['background']> = 'white'
): Card => ({ id: `test-${shape}-${color}-${number}-${shading}-${background}`, shape, color, number, shading, background, selected: false });

describe('createDeck', () => {
  it.each<[string, AttributeName[], number]>([
    ['81 cards for 4 attributes (3^4)', ATTRS4, 81],
    ['243 cards for 5 attributes (3^5)', ATTRS5, 243],
    ['27 cards for 3 attributes (3^3)', ATTRS3, 27],
    ['9 cards for 2 attributes (3^2)', ['shape', 'color'], 9],
  ])('should create %s', (_label, attrs, expected) => {
    expect(createDeck(attrs)).toHaveLength(expected);
  });

  it('each card should have all required properties', () => {
    for (const c of createDeck(ATTRS4)) {
      for (const k of ['id', 'shape', 'color', 'number', 'shading', 'selected']) expect(c).toHaveProperty(k);
      expect(c.selected).toBe(false);
    }
  });

  it('should have all unique cards (no duplicates)', () => {
    expect(new Set(createDeck(ATTRS4).map(c => `${c.shape}-${c.color}-${c.number}-${c.shading}`)).size).toBe(81);
  });

  it('should generate unique IDs for all cards', () => {
    const deck = createDeck(ATTRS4);
    expect(new Set(deck.map(c => c.id)).size).toBe(deck.length);
  });

  it('should generate unique IDs across multiple createDeck calls', () => {
    const allIds = [...createDeck(ATTRS4), ...createDeck(ATTRS4)].map(c => c.id);
    expect(new Set(allIds).size).toBe(allIds.length);
  });
});

describe('shuffleArray', () => {
  it('should return an array of the same length', () => {
    expect(shuffleArray([1, 2, 3, 4, 5])).toHaveLength(5);
  });
  it('should contain all the same elements', () => {
    const orig = [1, 2, 3, 4, 5];
    expect(shuffleArray(orig).sort()).toEqual([...orig].sort());
  });
  it('should not modify the original array', () => {
    const orig = [1, 2, 3, 4, 5];
    shuffleArray(orig);
    expect(orig).toEqual([1, 2, 3, 4, 5]);
  });
  it('should produce different orderings (probabilistic)', () => {
    const orig = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    let same = 0;
    for (let i = 0; i < 100; i++) if (shuffleArray(orig).every((v, idx) => v === orig[idx])) same++;
    expect(same).toBeLessThan(10);
  });
});

describe('generateGameBoard', () => {
  it('should generate the specified number of cards', () => {
    expect(generateGameBoard(12, 1, 1, ATTRS4)).toHaveLength(12);
  });
  it('should generate valid cards', () => {
    for (const c of generateGameBoard(12, 1, 1, ATTRS4)) {
      expect(['oval', 'squiggle', 'diamond']).toContain(c.shape);
      expect(['red', 'green', 'purple']).toContain(c.color);
      expect([1, 2, 3]).toContain(c.number);
      expect(['solid', 'striped', 'open']).toContain(c.shading);
    }
  });
  it('should generate cards without modifiers (modifiers are applied by enemy system)', () => {
    for (const c of generateGameBoard(12, 5, 5, ATTRS4)) {
      expect([c.isDud, c.isFaceDown, c.hasBomb, c.hasCountdown]).toEqual([undefined, undefined, undefined, undefined]);
    }
  });
});

describe('isValidCombination', () => {
  describe('with 4 attributes', () => {
    it.each<[string, Card[]]>([
      ['all same shape, color, number - all different shading', [card('oval', 'red', 1, 'solid'), card('oval', 'red', 1, 'striped'), card('oval', 'red', 1, 'open')]],
      ['all different shape, color, number, shading', [card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 2, 'striped'), card('diamond', 'purple', 3, 'open')]],
    ])('should accept %s', (_label, cards) => {
      expect(isValidCombination(cards, ATTRS4).isValid).toBe(true);
    });

    it.each<[AttributeName, Card[]]>([
      ['shape', [card('oval', 'red', 1, 'solid'), card('oval', 'green', 2, 'striped'), card('diamond', 'purple', 3, 'open')]],
      ['color', [card('oval', 'red', 1, 'solid'), card('squiggle', 'red', 2, 'striped'), card('diamond', 'purple', 3, 'open')]],
      ['number', [card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 1, 'striped'), card('diamond', 'purple', 3, 'open')]],
      ['shading', [card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 2, 'solid'), card('diamond', 'purple', 3, 'open')]],
    ])('should reject 2 same + 1 different (%s)', (bad, cards) => {
      const res = isValidCombination(cards, ATTRS4);
      expect(res.isValid).toBe(false);
      expect(res.invalidAttributes).toContain(bad);
    });

    it('should identify multiple invalid attributes', () => {
      const res = isValidCombination([card('oval', 'red', 1, 'solid'), card('oval', 'red', 2, 'solid'), card('diamond', 'purple', 3, 'open')], ATTRS4);
      expect(res.isValid).toBe(false);
      expect(res.invalidAttributes.length).toBeGreaterThan(1);
    });
    it('should reject less than 3 cards', () => {
      expect(isValidCombination([card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 2, 'striped')], ATTRS4).isValid).toBe(false);
    });
    it('should reject more than 3 cards', () => {
      expect(isValidCombination([card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 2, 'striped'), card('diamond', 'purple', 3, 'open'), card('oval', 'red', 1, 'solid')], ATTRS4).isValid).toBe(false);
    });
  });

  describe('with 3 attributes', () => {
    it('should ignore shading when not in active attributes', () => {
      expect(isValidCombination([card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 2, 'solid'), card('diamond', 'purple', 3, 'open')], ATTRS3).isValid).toBe(true);
    });
  });

  describe('with 5 attributes (including background)', () => {
    it('should accept valid 5-attribute set', () => {
      expect(isValidCombination([card('oval', 'red', 1, 'solid', 'white'), card('squiggle', 'green', 2, 'striped', 'beige'), card('diamond', 'purple', 3, 'open', 'charcoal')], ATTRS5).isValid).toBe(true);
    });
    it('should reject invalid background (2 same + 1 different)', () => {
      const res = isValidCombination([card('oval', 'red', 1, 'solid', 'white'), card('squiggle', 'green', 2, 'striped', 'white'), card('diamond', 'purple', 3, 'open', 'charcoal')], ATTRS5);
      expect(res.isValid).toBe(false);
      expect(res.invalidAttributes).toContain('background');
    });
  });
});

describe('findAllCombinations', () => {
  it('should find combinations in a simple board', () => {
    expect(findAllCombinations([card('oval', 'red', 1, 'solid'), card('oval', 'red', 1, 'striped'), card('oval', 'red', 1, 'open'), card('squiggle', 'green', 2, 'solid')], ATTRS4).length).toBeGreaterThanOrEqual(1);
  });
  it('should find no combinations when none exist', () => {
    expect(findAllCombinations([card('oval', 'red', 1, 'solid'), card('oval', 'red', 1, 'solid'), card('oval', 'green', 2, 'striped'), card('diamond', 'purple', 3, 'open')], ATTRS4)).toHaveLength(0);
  });
  it('should find multiple combinations when they exist', () => {
    expect(findAllCombinations([card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 2, 'striped'), card('diamond', 'purple', 3, 'open'), card('oval', 'red', 1, 'striped'), card('oval', 'red', 1, 'open')], ATTRS4).length).toBeGreaterThanOrEqual(2);
  });
});

describe('Near-Miss Detection - Invalid Attribute Counting', () => {
  describe('should identify exactly 1 invalid attribute (1-trait near-miss)', () => {
    it.each<[AttributeName, Card[]]>([
      ['shape', [card('oval', 'red', 1, 'solid'), card('oval', 'green', 2, 'striped'), card('diamond', 'purple', 3, 'open')]],
      ['color', [card('oval', 'red', 1, 'solid'), card('squiggle', 'red', 2, 'striped'), card('diamond', 'purple', 3, 'open')]],
      ['number', [card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 1, 'striped'), card('diamond', 'purple', 3, 'open')]],
      ['shading', [card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 2, 'solid'), card('diamond', 'purple', 3, 'open')]],
    ])('only %s is wrong (2 same, 1 different)', (bad, cards) => {
      const res = isValidCombination(cards, ATTRS4);
      expect([res.isValid, res.invalidAttributes.length]).toEqual([false, 1]);
      expect(res.invalidAttributes).toContain(bad);
    });
  });

  describe('should identify 2+ invalid attributes (not a 1-trait near-miss)', () => {
    it.each<[string, Card[], AttributeName[]]>([
      ['shape AND color are wrong', [card('oval', 'red', 1, 'solid'), card('oval', 'red', 2, 'striped'), card('diamond', 'purple', 3, 'open')], ['shape', 'color']],
      ['shape AND number are wrong', [card('oval', 'red', 1, 'solid'), card('oval', 'green', 1, 'striped'), card('diamond', 'purple', 3, 'open')], ['shape', 'number']],
      ['color AND shading are wrong', [card('oval', 'red', 1, 'solid'), card('squiggle', 'red', 2, 'solid'), card('diamond', 'purple', 3, 'striped')], ['color', 'shading']],
    ])('%s', (_label, cards, bads) => {
      const res = isValidCombination(cards, ATTRS4);
      expect([res.isValid, res.invalidAttributes.length]).toEqual([false, 2]);
      for (const b of bads) expect(res.invalidAttributes).toContain(b);
    });
    it('all 4 attributes are wrong', () => {
      const res = isValidCombination([card('oval', 'red', 1, 'solid'), card('oval', 'red', 1, 'solid'), card('diamond', 'purple', 3, 'open')], ATTRS4);
      expect(res.isValid).toBe(false);
      expect(res.invalidAttributes.length).toBeGreaterThanOrEqual(3);
    });
    it('3 attributes are wrong', () => {
      const res = isValidCombination([card('oval', 'red', 1, 'solid'), card('oval', 'red', 2, 'solid'), card('diamond', 'purple', 3, 'open')], ATTRS4);
      expect([res.isValid, res.invalidAttributes.length]).toEqual([false, 3]);
    });
  });

  describe('edge cases for invalid attribute counting', () => {
    it('valid set should have 0 invalid attributes', () => {
      const res = isValidCombination([card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 2, 'striped'), card('diamond', 'purple', 3, 'open')], ATTRS4);
      expect([res.isValid, res.invalidAttributes.length]).toEqual([true, 0]);
    });
    it('with 3 attributes active, background errors should not count', () => {
      const res = isValidCombination([card('oval', 'red', 1, 'solid', 'white'), card('squiggle', 'green', 2, 'striped', 'white'), card('diamond', 'purple', 3, 'open', 'charcoal')], ATTRS3);
      expect([res.isValid, res.invalidAttributes.length]).toEqual([true, 0]);
    });
    it('with 5 attributes, background errors should count', () => {
      const res = isValidCombination([card('oval', 'red', 1, 'solid', 'white'), card('squiggle', 'green', 2, 'striped', 'white'), card('diamond', 'purple', 3, 'open', 'charcoal')], ATTRS5);
      expect([res.isValid, res.invalidAttributes.length]).toEqual([false, 1]);
      expect(res.invalidAttributes).toContain('background');
    });
  });

  describe('4 attributes active - explicit invalid attribute count tests', () => {
    it.each<[string, Card[], number, AttributeName[]]>([
      ['2 attributes correct, 2 wrong = 2 invalid attributes', [card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 1, 'solid'), card('diamond', 'purple', 3, 'open')], 2, ['number', 'shading']],
      ['3 attributes correct, 1 wrong = 1 invalid attribute (near-miss)', [card('oval', 'red', 1, 'solid'), card('squiggle', 'green', 2, 'solid'), card('diamond', 'purple', 3, 'open')], 1, ['shading']],
      ['1 attribute correct, 3 wrong = 3 invalid attributes', [card('oval', 'red', 1, 'solid'), card('squiggle', 'red', 1, 'solid'), card('diamond', 'purple', 3, 'open')], 3, []],
    ])('%s', (_label, cards, count, bads) => {
      const res = isValidCombination(cards, ATTRS4);
      expect([res.isValid, res.invalidAttributes.length]).toEqual([false, count]);
      for (const b of bads) expect(res.invalidAttributes).toContain(b);
    });
  });
});

describe('sameCardAttributes', () => {
  const base = card('oval', 'red', 1, 'solid', 'white');
  it.each<[string, Card, boolean]>([
    ['true for cards with identical attributes', card('oval', 'red', 1, 'solid', 'white'), true],
    ['false for different shapes', card('diamond', 'red', 1, 'solid', 'white'), false],
    ['false for different colors', card('oval', 'green', 1, 'solid', 'white'), false],
    ['false for different numbers', card('oval', 'red', 2, 'solid', 'white'), false],
    ['false for different shadings', card('oval', 'red', 1, 'striped', 'white'), false],
    ['false for different backgrounds', card('oval', 'red', 1, 'solid', 'charcoal'), false],
  ])('should return %s', (_label, other, expected) => {
    expect(sameCardAttributes(base, other)).toBe(expected);
  });
});
