import { isValidCombination } from '@/utils/gameUtils';
import type { Card,AttributeName } from '@/types';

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
