/**
 * Visual Match Examples & Interactive Quiz — data-driven teaching decks for
 * World 1-1's progressive tutorial phases (`color`, `shape`, `combine`),
 * World 1-5's 3rd-trait debut (`number`), and 5th-trait Card Backgrounds (`background`).
 *
 * World 1-1 uses a focused, low-cognitive-load stepped flow:
 *   1. Board-first Character Tutorial Tooltip (shows the live board first, gives
 *      motivation & context, advances on Next)
 *   2. Simplified Valid Matches modal (shows categories updating in place every 1.5s)
 *   3. Simplified Invalid Matches modal (shows 2-of-one + 1-of-another rotating every 1.5s)
 *   4. For `combine` (2 simultaneous traits): 3-question "Do you think this one is valid?"
 *      mini-quiz explaining why each hand is or isn't valid before handing over the board.
 *
 * World 1-5 (`number`) retains its concise 3-valid / 2-invalid reference card.
 */
import type { AttributeName, Background, Card, Color, Number as CardNumber, Shape } from '@/types';
import { cardBgPatternMeta, cardColorCode, cardColorLabel } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import type { DemoCard } from '../types';

export type SetExampleGuideId = 'color' | 'shape' | 'combine' | 'number' | 'background';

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
  /** Simplified stepped modals (Valid -> Invalid -> optional 3-question Quiz) for World 1-1 */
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
];

const SH_C: Record<string, Shape> = { d: 'diamond', o: 'oval', s: 'squiggle' };
const CL_C: Record<string, Color> = { r: 'red', g: 'green', p: 'purple' };
const SD_C: Record<string, DemoCard['shading']> = { s: 'solid', t: 'striped', o: 'open' };
const BG_C: Record<string, Background> = { w: 'white', b: 'beige', c: 'charcoal' };
const dc = (code: string): DemoCard => ({
  shape: SH_C[code[0]],
  color: CL_C[code[1]],
  number: Number(code[2]) as 1 | 2 | 3,
  shading: SD_C[code[3]],
  ...(code[4] && BG_C[code[4]] ? { background: BG_C[code[4]] } : {}),
});
const tri = (a: string, b: string, c: string): DemoCardTriple => [dc(a), dc(b), dc(c)];

export const SET_EXAMPLE_GUIDES: Readonly<Record<SetExampleGuideId, SetExampleGuideDef>> = {
  color: {
    id: "color",
    attributes: ["color"],
    ribbon: "STEP 1 · COLORS ONLY",
    title: "How to Match Colors",
    wrongRuleLabel: "Only 2 of one color is WRONG",
    speakerLine: "Match 3 circles: all the same color, or all different — never 2 of one!",
    ctaLabel: "My Turn!",
    introTooltip: { badge: "WORLD 1-1 · TUTORIAL", title: "Welcome to TrioEvo!", body: "TrioEvo is a game of brains! Pick any 3 matching cards anywhere on the board — they don’t need to be in a row. Let me show you valid matches!", ctaLabel: "Next" },
    stepped: {
      validStep: {
        ribbon: "STEP 1 · COLOR",
        title: "Valid Color Matches",
        ruleLead: "Color:",
        speakerLine: "All the same color, or all different — either one is a match! Want to see invalid matches?",
        ctaLabel: "See Invalid Matches",
        rows: [
          { id: "color-valid-same-rotating", valid: true, cards: tri("or1s", "or1s", "or1s"), variants: [tri("or1s", "or1s", "or1s"), tri("og1s", "og1s", "og1s"), tri("op1s", "op1s", "op1s")] },
          { id: "color-valid-all-diff", valid: true, cards: tri("or1s", "og1s", "op1s") },
        ],
      },
      invalidStep: {
        ribbon: "STEP 1 · COLOR",
        title: "Invalid Color Matches",
        wrongRuleLabel: "2 of one color + 1 odd is NOT a match",
        speakerLine: "Two of one color and one odd breaks the match. Now it’s your turn!",
        ctaLabel: "My Turn!",
        rows: [
          { id: "color-invalid-two-rotating", valid: false, cards: tri("or1s", "or1s", "og1s"), variants: [tri("or1s", "or1s", "og1s"), tri("og1s", "og1s", "op1s"), tri("op1s", "op1s", "or1s")] },
        ],
      },
    },
    rows: [
      { id: "color-valid-same-orange", valid: true, cards: tri("or1s", "or1s", "or1s") },
      { id: "color-valid-same-blue", valid: true, cards: tri("og1s", "og1s", "og1s") },
      { id: "color-valid-all-diff", valid: true, cards: tri("or1s", "og1s", "op1s") },
      { id: "color-invalid-two-orange", valid: false, cards: tri("or1s", "or1s", "og1s") },
      { id: "color-invalid-two-pink", valid: false, cards: tri("op1s", "op1s", "or1s") },
    ],
  },
  shape: {
    id: "shape",
    attributes: ["shape"],
    ribbon: "STEP 2 · SHAPES ONLY",
    title: "Now Match Shapes",
    wrongRuleLabel: "Only 2 of one shape is WRONG",
    speakerLine: "Exact same rule for shapes: all the same, or all different — never 2 of one!",
    ctaLabel: "My Turn!",
    introTooltip: { badge: "COLORS MASTERED · NEXT UP", title: "Now Match Shapes!", body: "Colors mastered! Now match Shapes — same rule: all the same shape or all different, anywhere on the board.", ctaLabel: "Next" },
    stepped: {
      validStep: {
        ribbon: "STEP 2 · SHAPES",
        title: "Valid Shape Matches",
        ruleLead: "Shape:",
        speakerLine: "Same rule for shapes: all the same or all different! Want to see invalid matches?",
        ctaLabel: "See Invalid Matches",
        rows: [
          { id: "shape-valid-same-rotating", valid: true, cards: tri("or1s", "or1s", "or1s"), variants: [tri("or1s", "or1s", "or1s"), tri("dr1s", "dr1s", "dr1s"), tri("sr1s", "sr1s", "sr1s")] },
          { id: "shape-valid-all-diff", valid: true, cards: tri("dr1s", "or1s", "sr1s") },
        ],
      },
      invalidStep: {
        ribbon: "STEP 2 · SHAPES",
        title: "Invalid Shape Matches",
        wrongRuleLabel: "2 of one shape + 1 odd is NOT a match",
        speakerLine: "Two of one shape and one odd breaks the match. Now it’s your turn!",
        ctaLabel: "My Turn!",
        rows: [
          { id: "shape-invalid-two-rotating", valid: false, cards: tri("or1s", "or1s", "dr1s"), variants: [tri("or1s", "or1s", "dr1s"), tri("dr1s", "dr1s", "sr1s"), tri("sr1s", "sr1s", "or1s")] },
        ],
      },
    },
    rows: [
      { id: "shape-valid-same-triangle", valid: true, cards: tri("dr1s", "dr1s", "dr1s") },
      { id: "shape-valid-same-bolt", valid: true, cards: tri("sr1s", "sr1s", "sr1s") },
      { id: "shape-valid-all-diff", valid: true, cards: tri("dr1s", "or1s", "sr1s") },
      { id: "shape-invalid-two-circles", valid: false, cards: tri("or1s", "or1s", "dr1s") },
      { id: "shape-invalid-two-bolts", valid: false, cards: tri("sr1s", "sr1s", "or1s") },
    ],
  },
  combine: {
    id: "combine",
    attributes: ["shape", "color"],
    ribbon: "STEP 3 · COLORS + SHAPES",
    title: "Put Both Together!",
    wrongRuleLabel: "Only 2 of ANY trait is WRONG",
    speakerLine: "Check Color AND Shape on their own — if either has 2 + 1, it’s not a match!",
    ctaLabel: "Let’s Give It a Shot!",
    introTooltip: { badge: "SHAPES MASTERED · BOTH TOGETHER", title: "Now Put Both Together!", body: "Now use Color AND Shape together! Both must be all the same or all different — anywhere on the board.", ctaLabel: "Next" },
    stepped: {
      validStep: {
        ribbon: "STEP 3 · COLOR + SHAPE",
        title: "Valid 2-Trait Categories",
        ruleLead: "Color & Shape:",
        speakerLine: "Check Color and Shape on their own — both must be all the same or all different!",
        ctaLabel: "See Invalid Matches",
        rows: [
          { id: "combine-valid-same-color", valid: true, categoryLabel: "Same Color + All Different Shapes", cards: tri("dr1s", "or1s", "sr1s"), variants: [tri("dr1s", "or1s", "sr1s"), tri("dg1s", "og1s", "sg1s"), tri("dp1s", "op1s", "sp1s")] },
          { id: "combine-valid-same-shape", valid: true, categoryLabel: "All Different Colors + Same Shape", cards: tri("or1s", "og1s", "op1s"), variants: [tri("or1s", "og1s", "op1s"), tri("dr1s", "dg1s", "dp1s"), tri("sr1s", "sg1s", "sp1s")] },
          { id: "combine-valid-all-diff", valid: true, categoryLabel: "All Different Colors + Shapes", cards: tri("dr1s", "og1s", "sp1s"), variants: [tri("dr1s", "og1s", "sp1s"), tri("or1s", "sg1s", "dp1s"), tri("sr1s", "dg1s", "op1s")] },
        ],
      },
      invalidStep: {
        ribbon: "STEP 3 · COLOR + SHAPE",
        title: "Invalid 2-Trait Matches",
        wrongRuleLabel: "2 + 1 on EITHER Color or Shape breaks it",
        speakerLine: "Even if one passes, 2 + 1 on the other breaks it. Ready for a quick 3-question check?",
        ctaLabel: "Start Quick Quiz",
        rows: [
          { id: "combine-invalid-two-colors", valid: false, categoryLabel: "Color Breaks (2 + 1)", cards: tri("dr1s", "or1s", "sg1s"), variants: [tri("dr1s", "or1s", "sg1s"), tri("dg1s", "og1s", "sp1s"), tri("dp1s", "op1s", "sr1s")] },
          { id: "combine-invalid-two-shapes", valid: false, categoryLabel: "Shape Breaks (2 + 1)", cards: tri("dr1s", "dg1s", "sp1s"), variants: [tri("dr1s", "dg1s", "sp1s"), tri("or1s", "og1s", "dp1s"), tri("sr1s", "sg1s", "op1s")] },
        ],
      },
      quiz: {
        ribbon: "QUICK CHECK · 2 TRAITS",
        title: "Valid or Not?",
        prompt: "Do you think this one is valid?",
        idleSpeakerLine: "Check Color, then Shape — all the same or all different?",
        completeSpeakerLine: "Okay, now let’s give it a shot on the board!",
        completeCtaLabel: "Let’s Give It a Shot!",
        questions: COMBINE_QUIZ_QUESTIONS,
      },
    },
    rows: [
      { id: "combine-valid-same-color", valid: true, cards: tri("dr1s", "or1s", "sr1s") },
      { id: "combine-valid-same-shape", valid: true, cards: tri("or1s", "og1s", "op1s") },
      { id: "combine-valid-all-diff", valid: true, cards: tri("dr1s", "og1s", "sp1s") },
      { id: "combine-invalid-two-colors", valid: false, cards: tri("dr1s", "or1s", "sg1s") },
      { id: "combine-invalid-two-shapes", valid: false, cards: tri("dr1s", "dg1s", "sp1s") },
    ],
  },
  number: {
    id: "number",
    attributes: ["shape", "color", "number"],
    ribbon: "NEW TRAIT · NUMBERS",
    title: "Now Add Numbers (1 · 2 · 3)",
    wrongRuleLabel: "Only 2 of ANY trait is WRONG",
    speakerLine: "Cards now show 1, 2, or 3 shapes! Check all 3 traits — never 2 of anything!",
    ctaLabel: "Got It — Let’s Play!",
    rows: [
      { id: "number-valid-123-same", valid: true, cards: tri("sp1s", "sp2s", "sp3s") },
      { id: "number-valid-same-twos", valid: true, cards: tri("dr2s", "og2s", "sp2s") },
      { id: "number-valid-all-diff", valid: true, cards: tri("dr1s", "og2s", "sp3s") },
      { id: "number-invalid-two-twos", valid: false, cards: tri("dr2s", "dg2s", "dp3s") },
      { id: "number-invalid-two-orange-123", valid: false, cards: tri("or1s", "or2s", "og3s") },
    ],
  },
  background: {
    id: "background",
    attributes: ["shape", "color", "number", "shading", "background"],
    ribbon: "5TH TRAIT · CARD BACKGROUNDS",
    title: "Card Backgrounds (White · Warm · Dark)",
    wrongRuleLabel: "Only 2 of ANY trait is WRONG",
    speakerLine: "Cards now show White, Warm, or Dark backgrounds! All 5 traits must be all the same or all different!",
    ctaLabel: "Got It — Let’s Play!",
    rows: [
      { id: "background-valid-all-diff-bg", valid: true, cards: tri("dr1sw", "dr1sb", "dr1sc") },
      { id: "background-valid-same-dark", valid: true, cards: tri("dr1sc", "og2tc", "sp3oc") },
      { id: "background-valid-all-5-diff", valid: true, cards: tri("dr1sw", "og2tb", "sp3oc") },
      { id: "background-invalid-two-white", valid: false, cards: tri("dr1sw", "dr1sw", "dr1sc") },
      { id: "background-invalid-two-warm", valid: false, cards: tri("dr1sb", "og2tb", "sp3oc") },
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
              : attr === 'background'
                ? `3 ${cardBgPatternMeta(String(v), colorblind).word}`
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
    } else if (attr === 'background') {
      detail = `2 ${cardBgPatternMeta(String(pairVal), colorblind).word} + 1 ${cardBgPatternMeta(String(oddVal), colorblind).word}`;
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
        if (chip.attr === 'background') return `Back is all the same (3 ${cardBgPatternMeta(String(vals[0]), colorblind).word})`;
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
