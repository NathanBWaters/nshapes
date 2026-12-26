/**
 * "Is it a Set?": short quizzes that teach one trait at a time. Pure and seeded. The demo has one (it wins the first
 * weapon), and one stands before the first floor where a trait counts that this player has not met yet.
 */
import type { AttributeName, Card } from '@/types';
import { checkSet, inTeachingOrder, sayBroken, TRAIT_NAME, TRAIT_VALUES, type SetTrait } from './setCheck';

/** How the three cards relate on one trait. */
export type AskKind = 'same' | 'different' | 'broken';
/** What a question is about. A trait that is not named here is the same on all three cards, and is not talked about. */
export type Ask = Partial<Record<SetTrait, AskKind>>;
export interface SetQuestion { ask: Ask; traits: SetTrait[]; cards: Card[]; isSet: boolean }
export interface SetQuiz {
  seed: number;
  questions: readonly SetQuestion[];
  at: number;
  /** What was said about the question on screen, once it has been answered. */
  said: boolean | null;
  right: number;
  /** Questions that are behind you: answered right, or asked for the second time. */
  filled: number;
  /** Questions that were there from the start. A missed kind comes back once, at the end. */
  planned: number;
}

type Dice = () => number;
const diceFrom = (seed: number): Dice => {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
};
const mixed = <T,>(list: readonly T[], dice: Dice): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};

const valuesFor = (trait: SetTrait, kind: AskKind, dice: Dice): string[] => {
  const [a, b, c] = mixed(TRAIT_VALUES[trait], dice);
  if (kind === 'same') return [a, a, a];
  // 1, 2, 3 is read at a glance; 3, 1, 2 is a puzzle of its own.
  if (kind === 'different') return trait === 'number' ? [...TRAIT_VALUES.number] : [a, b, c];
  return mixed([a, a, b], dice);
};

export function makeQuestion(ask: Ask, seed: number): SetQuestion {
  const dice = diceFrom(Math.imul(seed + 17, 2654435761));
  for (let i = 0; i < 4; i++) dice();
  const traits = inTeachingOrder(Object.keys(ask) as AttributeName[]);
  const plain: Record<SetTrait, string> = { color: TRAIT_VALUES.color[Math.floor(dice() * 3)], shape: TRAIT_VALUES.shape[Math.floor(dice() * 3)], number: '1', shading: 'solid' };
  const rows = Object.fromEntries(traits.map(t => [t, valuesFor(t, ask[t]!, dice)])) as Partial<Record<SetTrait, string[]>>;
  const cards = [0, 1, 2].map((i): Card => {
    const v = (t: SetTrait) => rows[t]?.[i] ?? plain[t];
    return {
      id: `ask-${seed}-${i}`, selected: false,
      color: v('color') as Card['color'], shape: v('shape') as Card['shape'], number: Number(v('number')) as Card['number'], shading: v('shading') as Card['shading'],
    };
  });
  return { ask, traits, cards, isSet: traits.every(t => ask[t] !== 'broken') };
}

/** The demo's quiz: a wrong Set first, then count and shading on their own, then two traits at once. */
export const DEMO_ASKS: readonly Ask[] = [
  { color: 'broken' },
  { number: 'different' },
  { number: 'broken' },
  { shading: 'different' },
  { color: 'different', shading: 'same' },
  { shape: 'different', number: 'broken' },
];

/** Three questions about one new trait, or a few about each when there are several. The last one has two traits. */
export function asksFor(fresh: readonly AttributeName[], all: readonly AttributeName[] = fresh): Ask[] {
  const traits = inTeachingOrder(fresh);
  if (!traits.length) return [];
  const last = traits[traits.length - 1];
  const other = inTeachingOrder(all).find(t => t !== last);
  const asks: Ask[] = traits.length === 1
    ? [{ [last]: 'different' }, { [last]: 'broken' }]
    : traits.flatMap((t, i): Ask[] => [{ [t]: i % 2 ? 'different' : 'broken' }]);
  if (other) asks.push({ [other]: 'different', [last]: 'same' });
  if (other && traits.length > 1) asks.push({ [other]: 'different', [last]: 'broken' });
  return asks;
}

export const startQuiz = (asks: readonly Ask[], seed: number): SetQuiz => ({
  seed, questions: asks.map((ask, i) => makeQuestion(ask, seed + i * 31)), at: 0, said: null, right: 0, filled: 0, planned: asks.length,
});
export const quizQuestion = (q: SetQuiz): SetQuestion | null => q.questions[q.at] ?? null;
export const quizDone = (q: SetQuiz): boolean => q.at >= q.questions.length;
export const wasRight = (q: SetQuiz): boolean | null => (q.said === null ? null : q.said === quizQuestion(q)?.isSet);
/** 0 to 1: how far the prize has filled up. It is full with the last answer and never before. */
export const quizShare = (q: SetQuiz): number => q.filled / Math.max(1, q.planned);

export function answerQuiz(q: SetQuiz, said: boolean): SetQuiz {
  const now = quizQuestion(q);
  if (!now || q.said !== null) return q;
  const right = said === now.isSet;
  // Asked again once, with other cards, and only for a question that was planned: a quiz always ends.
  const again = !right && q.at < q.planned ? [makeQuestion(now.ask, q.seed + 977 + q.at * 31)] : [];
  return { ...q, said, right: q.right + (right ? 1 : 0), filled: q.filled + (right || q.at >= q.planned ? 1 : 0), questions: [...q.questions, ...again] };
}
export const nextQuestion = (q: SetQuiz): SetQuiz => (q.said === null ? q : { ...q, at: q.at + 1, said: null });

const HOW = { same: 'the same', different: 'different' } as const;
const upper = (s: string): string => `${s[0].toUpperCase()}${s.slice(1)}`;
/** What is said about the question on screen: the question, or why the answer is what it is. */
export function quizLine(q: SetQuiz): { line: string; tone: 'ask' | 'cheer' | 'oops' } {
  const now = quizQuestion(q);
  if (!now) return { line: 'You know the rule!', tone: 'cheer' };
  if (q.said === null) return { line: q.at === 0 ? 'Quick quiz! Is this a Set?' : 'Is this a Set?', tone: 'ask' };
  const right = wasRight(q);
  const lines = checkSet(now.cards, now.traits), broken = lines.find(l => l.verdict === 'broken');
  const why = broken
    ? `${sayBroken(broken)}. Not a Set`
    : lines.length === 1 ? `all ${HOW[lines[0].verdict as 'same' | 'different']}. A Set`
    : `${lines.map(l => `${TRAIT_NAME[l.trait].toLowerCase()} ${HOW[l.verdict as 'same' | 'different']}`).join(', ')}. A Set`;
  return { line: right ? `Yes! ${upper(why)}!` : `Look: ${why}!`, tone: right ? 'cheer' : 'oops' };
}
