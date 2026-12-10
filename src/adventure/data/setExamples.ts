/**
 * Visual Match Examples — data-driven teaching decks for World 1-1's three
 * progressive tutorial phases (`color`, `shape`, `combine`) and World 1-5's
 * 3rd-dimension debut (`number`).
 *
 * Every deck presents 3 Valid Matches (✓) followed by 2 Invalid Picks (✗)
 * so beginners immediately internalize the core rule before tapping cards:
 *   - Every active trait must be ALL THE SAME or ALL DIFFERENT.
 *   - Only 2 of anything is WRONG.
 */
import type { AttributeName, Card, Color, Number as CardNumber, Shape } from '@/types';
import { cardColorCode, cardColorLabel } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import type { DemoCard } from '../types';

export type SetExampleGuideId = 'color' | 'shape' | 'combine' | 'number';

export interface SetExampleRow {
  readonly id: string;
  readonly valid: boolean;
  readonly cards: readonly [DemoCard, DemoCard, DemoCard];
}

export interface SetExampleGuideDef {
  readonly id: SetExampleGuideId;
  readonly attributes: readonly AttributeName[];
  readonly ribbon: string;
  readonly title: string;
  /** Short reminder reinforcing the "only 2 of anything is wrong" pillar */
  readonly wrongRuleLabel: string;
  /** Spoken line delivered by your fighter in the bottom-right corner */
  readonly speakerLine: string;
  /** Primary button label to dismiss and jump right into the live board */
  readonly ctaLabel: string;
  /** 3 valid examples followed by 2 invalid examples */
  readonly rows: readonly SetExampleRow[];
}

export interface ExampleTraitChip {
  readonly attr: AttributeName;
  /** Short badge prefix when multi-trait (e.g. 'Color', 'Shape', 'Number') */
  readonly prefix?: string;
  /** Highlighted rule state ('ALL SAME' | 'ALL DIFFERENT' | '2 + 1 WRONG') */
  readonly ruleTag: 'same' | 'diff' | 'fail';
  /** Concise player-facing wording (colorblind-aware) */
  readonly text: string;
}

const card = (shape: Shape, color: Color, number: CardNumber = 1): DemoCard => ({
  shape,
  color,
  number,
  shading: 'solid',
});

export const SET_EXAMPLE_GUIDES: Readonly<Record<SetExampleGuideId, SetExampleGuideDef>> = {
  color: {
    id: 'color',
    attributes: ['color'],
    ribbon: 'STEP 1 · COLORS ONLY',
    title: 'How to Match Colors',
    wrongRuleLabel: 'Only 2 of one color is WRONG',
    speakerLine: 'Match 3 circles: all the same color, or all different — never 2 of one!',
    ctaLabel: 'Let’s Match Colors!',
    rows: [
      // 3 Valid Matches
      {
        id: 'color-valid-same-orange',
        valid: true,
        cards: [card('oval', 'red'), card('oval', 'red'), card('oval', 'red')],
      },
      {
        id: 'color-valid-same-blue',
        valid: true,
        cards: [card('oval', 'green'), card('oval', 'green'), card('oval', 'green')],
      },
      {
        id: 'color-valid-all-diff',
        valid: true,
        cards: [card('oval', 'red'), card('oval', 'green'), card('oval', 'purple')],
      },
      // 2 Invalid Picks (2 alike + 1 odd)
      {
        id: 'color-invalid-two-orange',
        valid: false,
        cards: [card('oval', 'red'), card('oval', 'red'), card('oval', 'green')],
      },
      {
        id: 'color-invalid-two-pink',
        valid: false,
        cards: [card('oval', 'purple'), card('oval', 'purple'), card('oval', 'red')],
      },
    ],
  },

  shape: {
    id: 'shape',
    attributes: ['shape'],
    ribbon: 'STEP 2 · SHAPES ONLY',
    title: 'Now Match Shapes',
    wrongRuleLabel: 'Only 2 of one shape is WRONG',
    speakerLine: 'Exact same rule for shapes: all the same, or all different — never 2 of one!',
    ctaLabel: 'Let’s Match Shapes!',
    rows: [
      // 3 Valid Matches
      {
        id: 'shape-valid-same-triangle',
        valid: true,
        cards: [card('diamond', 'red'), card('diamond', 'red'), card('diamond', 'red')],
      },
      {
        id: 'shape-valid-same-bolt',
        valid: true,
        cards: [card('squiggle', 'red'), card('squiggle', 'red'), card('squiggle', 'red')],
      },
      {
        id: 'shape-valid-all-diff',
        valid: true,
        cards: [card('diamond', 'red'), card('oval', 'red'), card('squiggle', 'red')],
      },
      // 2 Invalid Picks (2 alike + 1 odd)
      {
        id: 'shape-invalid-two-circles',
        valid: false,
        cards: [card('oval', 'red'), card('oval', 'red'), card('diamond', 'red')],
      },
      {
        id: 'shape-invalid-two-bolts',
        valid: false,
        cards: [card('squiggle', 'red'), card('squiggle', 'red'), card('oval', 'red')],
      },
    ],
  },

  combine: {
    id: 'combine',
    attributes: ['shape', 'color'],
    ribbon: 'STEP 3 · COLORS + SHAPES',
    title: 'Put Both Together!',
    wrongRuleLabel: 'Only 2 of ANY trait is WRONG',
    speakerLine: 'Check Color AND Shape on their own — if either has 2 + 1, it’s not a match!',
    ctaLabel: 'Let’s Match Both!',
    rows: [
      // 3 Valid Matches (all 3 canonical 2-trait patterns!)
      {
        id: 'combine-valid-same-color',
        valid: true,
        cards: [card('diamond', 'red'), card('oval', 'red'), card('squiggle', 'red')],
      },
      {
        id: 'combine-valid-same-shape',
        valid: true,
        cards: [card('oval', 'red'), card('oval', 'green'), card('oval', 'purple')],
      },
      {
        id: 'combine-valid-all-diff',
        valid: true,
        cards: [card('diamond', 'red'), card('oval', 'green'), card('squiggle', 'purple')],
      },
      // 2 Invalid Picks (one trait passes, the other has 2 + 1!)
      {
        id: 'combine-invalid-two-colors',
        valid: false,
        cards: [card('diamond', 'red'), card('oval', 'red'), card('squiggle', 'green')],
      },
      {
        id: 'combine-invalid-two-shapes',
        valid: false,
        cards: [card('diamond', 'red'), card('diamond', 'green'), card('squiggle', 'purple')],
      },
    ],
  },

  number: {
    id: 'number',
    attributes: ['shape', 'color', 'number'],
    ribbon: 'NEW TRAIT · NUMBERS',
    title: 'Now Add Numbers (1 · 2 · 3)',
    wrongRuleLabel: 'Only 2 of ANY trait is WRONG',
    speakerLine: 'Cards now show 1, 2, or 3 shapes! Check all 3 traits — never 2 of anything!',
    ctaLabel: 'Got It — Let’s Play!',
    rows: [
      // 3 Valid Matches (1·2·3 same color/shape, all-same 2s, all-3-different!)
      {
        id: 'number-valid-123-same',
        valid: true,
        cards: [card('squiggle', 'purple', 1), card('squiggle', 'purple', 2), card('squiggle', 'purple', 3)],
      },
      {
        id: 'number-valid-same-twos',
        valid: true,
        cards: [card('diamond', 'red', 2), card('oval', 'green', 2), card('squiggle', 'purple', 2)],
      },
      {
        id: 'number-valid-all-diff',
        valid: true,
        cards: [card('diamond', 'red', 1), card('oval', 'green', 2), card('squiggle', 'purple', 3)],
      },
      // 2 Invalid Picks (2-of-a-number trap + 2-of-a-color trap on 1·2·3!)
      {
        id: 'number-invalid-two-twos',
        valid: false,
        cards: [card('diamond', 'red', 2), card('diamond', 'green', 2), card('diamond', 'purple', 3)],
      },
      {
        id: 'number-invalid-two-orange-123',
        valid: false,
        cards: [card('oval', 'red', 1), card('oval', 'red', 2), card('oval', 'green', 3)],
      },
    ],
  },
};

export const getSetExampleGuide = (id: SetExampleGuideId): SetExampleGuideDef => SET_EXAMPLE_GUIDES[id];

const ATTR_SHORT_TITLE: Record<AttributeName, string> = {
  color: 'Color',
  shape: 'Shape',
  number: 'Num',
  shading: 'Shade',
  background: 'Back',
};

const readingOrder = (attributes: readonly AttributeName[]): AttributeName[] => [
  ...(attributes.includes('color') ? (['color'] as const) : []),
  ...(attributes.includes('shape') ? (['shape'] as const) : []),
  ...attributes.filter(a => a !== 'color' && a !== 'shape'),
];

const colorWord = (c: Color, colorblind: boolean): string => {
  const name = cardColorLabel(c, colorblind);
  return colorblind ? `${name} (${cardColorCode(c, true)})` : name;
};

const shapeWord = (s: Shape, plural = false): string => formatShapeName(s, plural).toLowerCase();

/** Convert a `DemoCard` into a full `Card` object suitable for `CardView` or engine checks. */
export const demoCardToCard = (c: DemoCard, id: string): Card => ({
  id,
  shape: c.shape,
  color: c.color,
  number: c.number,
  shading: c.shading,
  background: c.background,
  selected: false,
  ...(c.modifiers ?? {}),
});

/**
 * Produce concise, colorblind-aware per-trait verdict chips for an example row.
 * Clearly highlights ALL SAME vs ALL DIFFERENT vs the exact 2+1 failure.
 */
export const describeExampleRow = (
  row: SetExampleRow,
  attributes: readonly AttributeName[],
  colorblind = false
): ExampleTraitChip[] => {
  const ordered = readingOrder(attributes);
  const single = ordered.length === 1;
  const threePlus = ordered.length >= 3;

  return ordered.map(attr => {
    const vals = row.cards.map(c => (attr === 'background' ? (c.background ?? 'white') : c[attr]));
    const unique = new Set(vals);

    if (unique.size === 1) {
      const v = vals[0];
      if (single) {
        const detail =
          attr === 'color'
            ? `3 ${colorWord(v as Color, colorblind)}`
            : attr === 'shape'
              ? `3 ${shapeWord(v as Shape, true)}`
              : `all ${v}s`;
        return { attr, ruleTag: 'same', text: `ALL SAME · ${detail}` };
      }
      const sameShort = attr === 'number' ? `ALL ${v}s` : threePlus ? 'SAME' : 'ALL SAME';
      return {
        attr,
        prefix: ATTR_SHORT_TITLE[attr],
        ruleTag: 'same',
        text: sameShort,
      };
    }

    if (unique.size === 3) {
      if (single) {
        return { attr, ruleTag: 'diff', text: 'ALL DIFFERENT · 1 of each' };
      }
      return {
        attr,
        prefix: ATTR_SHORT_TITLE[attr],
        ruleTag: 'diff',
        text: attr === 'number' ? '1·2·3' : threePlus ? 'DIFF' : 'ALL DIFF',
      };
    }

    // 2 alike + 1 odd
    const counts = new Map<string | number, number>();
    for (const v of vals) counts.set(v, (counts.get(v) ?? 0) + 1);
    let pairVal: string | number = vals[0];
    let oddVal: string | number = vals[0];
    for (const [v, count] of counts.entries()) {
      if (count === 2) pairVal = v;
      else oddVal = v;
    }

    let detail: string;
    if (attr === 'color') {
      detail = `2 ${colorWord(pairVal as Color, colorblind)} + 1 ${colorWord(oddVal as Color, colorblind)}`;
    } else if (attr === 'shape') {
      detail = `2 ${shapeWord(pairVal as Shape, true)} + 1 ${shapeWord(oddVal as Shape)}`;
    } else if (attr === 'number') {
      detail = `two ${pairVal}s + one ${oddVal}`;
    } else {
      detail = `2 ${String(pairVal)} + 1 ${String(oddVal)}`;
    }

    return {
      attr,
      prefix: single ? undefined : ATTR_SHORT_TITLE[attr],
      ruleTag: 'fail',
      text: detail,
    };
  });
};
