/**
 * Visual Match Examples & Interactive Quiz — data-driven teaching decks for
 * World 1-1's progressive tutorial phases (`color`, `shape`, `combine`) and
 * World 1-5's 3rd-dimension debut (`number`).
 *
 * World 1-1 uses a focused, low-cognitive-load stepped flow:
 *   1. Board-first Character Tutorial Tooltip (shows the live board first, gives
 *      motivation & context, advances on Next)
 *   2. Simplified Valid Matches modal (shows categories updating in place every 1.5s)
 *   3. Simplified Invalid Matches modal (shows 2-of-one + 1-of-another rotating every 1.5s)
 *   4. For `combine` (2 simultaneous traits): 5-question "Do you think this one is valid?"
 *      mini-quiz explaining why each hand is or isn't valid before handing over the board.
 *
 * World 1-5 (`number`) retains its concise 3-valid / 2-invalid reference card.
 */
import type { AttributeName, Card, Color, Number as CardNumber, Shape } from '@/types';
import { cardColorCode, cardColorLabel } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import type { DemoCard } from '../types';

export type SetExampleGuideId = 'color' | 'shape' | 'combine' | 'number';

/** Rotation cadence (ms) for in-place rotating card examples (1.5s). */
export const EXAMPLE_ROTATE_MS = 1500;

export type DemoCardTriple = readonly [DemoCard, DemoCard, DemoCard];

export interface SetExampleRow {
  readonly id: string;
  readonly valid: boolean;
  /** Optional short category header shown above rotating 2-trait examples */
  readonly categoryLabel?: string;
  /** Default (tick 0) 3-card showcase */
  readonly cards: DemoCardTriple;
  /** Optional rotating frames cycled every `EXAMPLE_ROTATE_MS` (1.5s) in place */
  readonly variants?: readonly DemoCardTriple[];
}

export interface TutorialIntroTooltipDef {
  readonly badge: string;
  readonly title: string;
  readonly body: string;
  readonly ctaLabel: string;
}

export interface SetExampleStepDef {
  readonly ribbon: string;
  readonly title: string;
  /** Optional rule-banner lead copy before `[ALL THE SAME] or [ALL DIFFERENT]` */
  readonly ruleLead?: string;
  /** Short red reminder banner on invalid-example steps */
  readonly wrongRuleLabel?: string;
  /** Spoken line delivered by your fighter at the bottom */
  readonly speakerLine: string;
  /** Primary button label */
  readonly ctaLabel: string;
  /** Focused visual rows for this step (each row may rotate via `variants`) */
  readonly rows: readonly SetExampleRow[];
}

export interface SetQuizQuestion {
  readonly id: string;
  readonly valid: boolean;
  readonly cards: DemoCardTriple;
}

export interface SetQuizDef {
  readonly ribbon: string;
  readonly title: string;
  readonly prompt: string;
  readonly idleSpeakerLine: string;
  readonly completeSpeakerLine: string;
  readonly completeCtaLabel: string;
  readonly questions: readonly SetQuizQuestion[];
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
  /** Canonical 5-row overview (3 valid + 2 invalid; rendered directly on 1-5 `number`) */
  readonly rows: readonly SetExampleRow[];
  /** Board-first character tutorial tooltip shown BEFORE opening the modal (World 1-1) */
  readonly introTooltip?: TutorialIntroTooltipDef;
  /** Simplified stepped modals (Valid -> Invalid -> optional 5-question Quiz) for World 1-1 */
  readonly stepped?: {
    readonly validStep: SetExampleStepDef;
    readonly invalidStep: SetExampleStepDef;
    readonly quiz?: SetQuizDef;
  };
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

export const COMBINE_QUIZ_QUESTIONS: readonly SetQuizQuestion[] = [
  {
    id: 'quiz-1-valid-same-color',
    valid: true,
    cards: [card('oval', 'red'), card('diamond', 'red'), card('squiggle', 'red')],
  },
  {
    id: 'quiz-2-invalid-two-colors',
    valid: false,
    cards: [card('oval', 'green'), card('diamond', 'green'), card('squiggle', 'purple')],
  },
  {
    id: 'quiz-3-valid-all-diff',
    valid: true,
    cards: [card('diamond', 'red'), card('oval', 'green'), card('squiggle', 'purple')],
  },
  {
    id: 'quiz-4-invalid-two-shapes',
    valid: false,
    cards: [card('squiggle', 'red'), card('squiggle', 'green'), card('oval', 'purple')],
  },
  {
    id: 'quiz-5-valid-same-shape',
    valid: true,
    cards: [card('diamond', 'red'), card('diamond', 'green'), card('diamond', 'purple')],
  },
];

export const SET_EXAMPLE_GUIDES: Readonly<Record<SetExampleGuideId, SetExampleGuideDef>> = {
  color: {
    id: 'color',
    attributes: ['color'],
    ribbon: 'STEP 1 · COLORS ONLY',
    title: 'How to Match Colors',
    wrongRuleLabel: 'Only 2 of one color is WRONG',
    speakerLine: 'Match 3 circles: all the same color, or all different — never 2 of one!',
    ctaLabel: 'My Turn!',
    introTooltip: {
      badge: 'WORLD 1-1 · TUTORIAL',
      title: 'Welcome to TrioEvo!',
      body: 'TrioEvo is a game of brains. You have to make a match with three cards to defeat your opponent. Let me show you valid matches.',
      ctaLabel: 'Next',
    },
    stepped: {
      validStep: {
        ribbon: 'STEP 1 · COLOR',
        title: 'Valid Color Matches',
        ruleLead: 'Every trait (color):',
        speakerLine:
          'As long as every trait (in this case color) is all the same or all different, it’s a valid match! Want to see invalid matches?',
        ctaLabel: 'See Invalid Matches',
        rows: [
          {
            id: 'color-valid-same-rotating',
            valid: true,
            cards: [card('oval', 'red'), card('oval', 'red'), card('oval', 'red')],
            variants: [
              [card('oval', 'red'), card('oval', 'red'), card('oval', 'red')],
              [card('oval', 'green'), card('oval', 'green'), card('oval', 'green')],
              [card('oval', 'purple'), card('oval', 'purple'), card('oval', 'purple')],
            ],
          },
          {
            id: 'color-valid-all-diff',
            valid: true,
            cards: [card('oval', 'red'), card('oval', 'green'), card('oval', 'purple')],
          },
        ],
      },
      invalidStep: {
        ribbon: 'STEP 1 · COLOR',
        title: 'Invalid Color Matches',
        wrongRuleLabel: '2 of one color + 1 of another is INVALID',
        speakerLine:
          'If there’s two of a single trait, then you know it’s invalid! Remember, all same or all different. Now it’s your turn!',
        ctaLabel: 'My Turn!',
        rows: [
          {
            id: 'color-invalid-two-rotating',
            valid: false,
            cards: [card('oval', 'red'), card('oval', 'red'), card('oval', 'green')],
            variants: [
              [card('oval', 'red'), card('oval', 'red'), card('oval', 'green')],
              [card('oval', 'green'), card('oval', 'green'), card('oval', 'purple')],
              [card('oval', 'purple'), card('oval', 'purple'), card('oval', 'red')],
            ],
          },
        ],
      },
    },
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
    ctaLabel: 'My Turn!',
    introTooltip: {
      badge: 'COLORS MASTERED · NEXT UP',
      title: 'Now It’s Off to Shapes!',
      body: 'Nice work mastering every color match! Now it’s off to Shapes — the exact same rule applies: the trait (previous trait: color → new trait: shape) still has to be all the same or all different. Let me show you!',
      ctaLabel: 'Next',
    },
    stepped: {
      validStep: {
        ribbon: 'STEP 2 · NEW TRAIT: SHAPE',
        title: 'Valid Shape Matches',
        ruleLead: 'Trait (previous: color → new: shape):',
        speakerLine:
          'Exact same rule! As long as the trait (previous trait: color → new trait: shape) is all the same or all different, it’s valid! Want to see invalid matches?',
        ctaLabel: 'See Invalid Matches',
        rows: [
          {
            id: 'shape-valid-same-rotating',
            valid: true,
            cards: [card('oval', 'red'), card('oval', 'red'), card('oval', 'red')],
            variants: [
              [card('oval', 'red'), card('oval', 'red'), card('oval', 'red')],
              [card('diamond', 'red'), card('diamond', 'red'), card('diamond', 'red')],
              [card('squiggle', 'red'), card('squiggle', 'red'), card('squiggle', 'red')],
            ],
          },
          {
            id: 'shape-valid-all-diff',
            valid: true,
            cards: [card('diamond', 'red'), card('oval', 'red'), card('squiggle', 'red')],
          },
        ],
      },
      invalidStep: {
        ribbon: 'STEP 2 · NEW TRAIT: SHAPE',
        title: 'Invalid Shape Matches',
        wrongRuleLabel: '2 of one shape + 1 of another is INVALID',
        speakerLine:
          'If there’s two of a single trait (previous: color → now: shape), it’s invalid! Remember, all same or all different. Now it’s your turn!',
        ctaLabel: 'My Turn!',
        rows: [
          {
            id: 'shape-invalid-two-rotating',
            valid: false,
            cards: [card('oval', 'red'), card('oval', 'red'), card('diamond', 'red')],
            variants: [
              [card('oval', 'red'), card('oval', 'red'), card('diamond', 'red')],
              [card('diamond', 'red'), card('diamond', 'red'), card('squiggle', 'red')],
              [card('squiggle', 'red'), card('squiggle', 'red'), card('oval', 'red')],
            ],
          },
        ],
      },
    },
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
    ctaLabel: 'Let’s Give It a Shot!',
    introTooltip: {
      badge: 'SHAPES MASTERED · BOTH TRAITS',
      title: 'Now Put Both Together!',
      body: 'You nailed Color and Shape! Now both traits are active at once. Every trait (Color and Shape) still has to be all the same or all different. Let me show you the valid categories!',
      ctaLabel: 'Next',
    },
    stepped: {
      validStep: {
        ribbon: 'STEP 3 · COLOR + SHAPE',
        title: 'Valid 2-Trait Categories',
        ruleLead: 'Both traits (Color & Shape):',
        speakerLine:
          'Every valid match fits one of these 3 categories — watch them update in place! Each trait stays all the same or all different. Want to see invalid matches?',
        ctaLabel: 'See Invalid Matches',
        rows: [
          {
            id: 'combine-valid-same-color',
            valid: true,
            categoryLabel: 'Category 1 · Same Color + All Different Shapes',
            cards: [card('diamond', 'red'), card('oval', 'red'), card('squiggle', 'red')],
            variants: [
              [card('diamond', 'red'), card('oval', 'red'), card('squiggle', 'red')],
              [card('diamond', 'green'), card('oval', 'green'), card('squiggle', 'green')],
              [card('diamond', 'purple'), card('oval', 'purple'), card('squiggle', 'purple')],
            ],
          },
          {
            id: 'combine-valid-same-shape',
            valid: true,
            categoryLabel: 'Category 2 · All Different Colors + Same Shape',
            cards: [card('oval', 'red'), card('oval', 'green'), card('oval', 'purple')],
            variants: [
              [card('oval', 'red'), card('oval', 'green'), card('oval', 'purple')],
              [card('diamond', 'red'), card('diamond', 'green'), card('diamond', 'purple')],
              [card('squiggle', 'red'), card('squiggle', 'green'), card('squiggle', 'purple')],
            ],
          },
          {
            id: 'combine-valid-all-diff',
            valid: true,
            categoryLabel: 'Category 3 · All Different Colors + Shapes',
            cards: [card('diamond', 'red'), card('oval', 'green'), card('squiggle', 'purple')],
            variants: [
              [card('diamond', 'red'), card('oval', 'green'), card('squiggle', 'purple')],
              [card('oval', 'red'), card('squiggle', 'green'), card('diamond', 'purple')],
              [card('squiggle', 'red'), card('diamond', 'green'), card('oval', 'purple')],
            ],
          },
        ],
      },
      invalidStep: {
        ribbon: 'STEP 3 · COLOR + SHAPE',
        title: 'Invalid 2-Trait Matches',
        wrongRuleLabel: '2 of ANY single trait breaks the match',
        speakerLine:
          'Watch out! Even if one trait passes, having two of the other trait makes it invalid. Ready for a quick 5-question check?',
        ctaLabel: 'Start Quick Quiz',
        rows: [
          {
            id: 'combine-invalid-two-colors',
            valid: false,
            categoryLabel: 'Color Breaks (2 + 1)',
            cards: [card('diamond', 'red'), card('oval', 'red'), card('squiggle', 'green')],
            variants: [
              [card('diamond', 'red'), card('oval', 'red'), card('squiggle', 'green')],
              [card('diamond', 'green'), card('oval', 'green'), card('squiggle', 'purple')],
              [card('diamond', 'purple'), card('oval', 'purple'), card('squiggle', 'red')],
            ],
          },
          {
            id: 'combine-invalid-two-shapes',
            valid: false,
            categoryLabel: 'Shape Breaks (2 + 1)',
            cards: [card('diamond', 'red'), card('diamond', 'green'), card('squiggle', 'purple')],
            variants: [
              [card('diamond', 'red'), card('diamond', 'green'), card('squiggle', 'purple')],
              [card('oval', 'red'), card('oval', 'green'), card('diamond', 'purple')],
              [card('squiggle', 'red'), card('squiggle', 'green'), card('oval', 'purple')],
            ],
          },
        ],
      },
      quiz: {
        ribbon: 'QUICK CHECK · 2 TRAITS',
        title: 'Valid or Not?',
        prompt: 'Do you think this one is valid?',
        idleSpeakerLine: 'Check Color first, then Shape — is every trait all the same or all different?',
        completeSpeakerLine: 'Okay, now let’s give it a shot on the board!',
        completeCtaLabel: 'Let’s Give It a Shot!',
        questions: COMBINE_QUIZ_QUESTIONS,
      },
    },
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

/** Resolve the active 3-card showcase for a row at `rotationTick` (cycles `variants` cleanly in place). */
export const resolveExampleRowCards = (row: SetExampleRow, rotationTick: number): DemoCardTriple => {
  if (!row.variants || row.variants.length <= 1) return row.cards;
  const idx = ((rotationTick % row.variants.length) + row.variants.length) % row.variants.length;
  return row.variants[idx];
};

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
 * Produce concise, colorblind-aware per-trait verdict chips for a 3-card row.
 * Clearly highlights ALL SAME vs ALL DIFFERENT vs the exact 2+1 failure.
 */
export const describeExampleCards = (
  cards: DemoCardTriple,
  attributes: readonly AttributeName[],
  colorblind = false
): ExampleTraitChip[] => {
  const ordered = readingOrder(attributes);
  const single = ordered.length === 1;
  const threePlus = ordered.length >= 3;

  return ordered.map(attr => {
    const vals = cards.map(c => (attr === 'background' ? (c.background ?? 'white') : c[attr]));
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

export const describeExampleRow = (
  row: SetExampleRow,
  attributes: readonly AttributeName[],
  colorblind = false,
  rotationTick = 0
): ExampleTraitChip[] => describeExampleCards(resolveExampleRowCards(row, rotationTick), attributes, colorblind);

/**
 * Plain-English, colorblind-aware explanation of WHY a quiz hand is or is not valid.
 */
export const explainQuizQuestion = (
  question: SetQuizQuestion,
  attributes: readonly AttributeName[],
  colorblind = false
): string => {
  const chips = describeExampleCards(question.cards, attributes, colorblind);
  const fails = chips.filter(c => c.ruleTag === 'fail');

  if (fails.length === 0) {
    const parts = chips.map(chip => {
      const vals = question.cards.map(c => (chip.attr === 'background' ? (c.background ?? 'white') : c[chip.attr]));
      if (chip.ruleTag === 'same') {
        if (chip.attr === 'color') return `Color is all the same (3 ${colorWord(vals[0] as Color, colorblind)})`;
        if (chip.attr === 'shape') return `Shape is all the same (3 ${shapeWord(vals[0] as Shape, true)})`;
        return `${ATTR_SHORT_TITLE[chip.attr]} is all the same`;
      }
      if (chip.attr === 'color') return 'Color is all different';
      if (chip.attr === 'shape') return 'Shape is all different';
      return `${ATTR_SHORT_TITLE[chip.attr]} is all different`;
    });
    return `Valid! ${parts.join(' and ')} — every trait passes!`;
  }

  const passed = chips.filter(c => c.ruleTag !== 'fail');
  const failPhrases = fails.map(f => `${ATTR_SHORT_TITLE[f.attr]} has ${f.text}`);
  if (passed.length > 0 && fails.length === 1) {
    const passAttr = passed[0].attr === 'color' ? 'Colors' : passed[0].attr === 'shape' ? 'Shapes' : ATTR_SHORT_TITLE[passed[0].attr];
    const passKind = passed[0].ruleTag === 'same' ? 'all the same' : 'all different';
    return `Not valid! ${passAttr} are ${passKind}, but ${failPhrases[0]} — never 2 of a trait!`;
  }
  return `Not valid! ${failPhrases.join(' and ')} — never 2 of a trait!`;
};
