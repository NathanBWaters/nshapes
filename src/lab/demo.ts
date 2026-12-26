/**
 * The demo: what a new player lands in when they press Start. It is a real Summit fight (`LabMode` plays it, with the
 * same board, chains and knockout), on boards dealt here so that every next step of the lesson is always there to find.
 *
 * One idea at a time, by doing it: match by color, then by shape, then by both. Then a quiz ("Is this a Set?") that wins
 * the first weapon, and a last board with no orders. The goals are the rule itself (all different, all the same, then
 * "you choose"), so what a player learns to follow is the rule and not the list.
 * It cannot be lost: there is no clock and a wrong pick costs nothing, it is only explained.
 */
import type { AttributeName, Card, Color, Shape } from '@/types';
import { createLabRunForFighter, resolveLabMatch, startLabFloor, type ResolveLabMatchResult } from './engine';
import { SET_RULE, sayMiss } from './setCheck';
import { answerQuiz, DEMO_ASKS, nextQuestion, quizDone, quizLine, startQuiz, type SetQuiz } from './setLesson';
import type { LabFightState, LabRunState } from './types';

const COLORS: readonly Color[] = ['red', 'green', 'purple'];
const SHAPES: readonly Shape[] = ['oval', 'diamond', 'squiggle'];
export type DemoLook = readonly [color: Color, shape: Shape];

export interface DemoGoal {
  id: string;
  /** What the checklist calls it. Without a name it shows the three cards. */
  name?: string;
  /** Three cards that do it: dealt when the board has none. */
  looks: readonly [DemoLook, DemoLook, DemoLook];
  /** What the hero says while it is the next thing to try. */
  ask: string;
}
export type DemoLessonId = 'color' | 'shape' | 'both' | 'quiz' | 'weapon';
export interface DemoLesson {
  id: DemoLessonId;
  traits: readonly AttributeName[];
  open: string;
  /** Said when the lesson is done, before the next board. */
  done: string;
  goals: readonly DemoGoal[];
  /** The foe never drops below this until the lesson is done. */
  hpFloor: number;
}

const YOU_CHOOSE = 'Now you choose: all the same, or all different!';

export const DEMO_LESSONS: readonly DemoLesson[] = [
  {
    id: 'color', traits: ['color'], hpFloor: 0.75,
    open: 'Pick 3 cards: all the same color, or all different colors!',
    done: 'You know colors! Now shapes.',
    goals: [
      { id: 'color:same', name: 'Same', looks: [['red', 'oval'], ['red', 'oval'], ['red', 'oval']], ask: 'Now 3 of the same color!' },
      { id: 'color:mix', name: 'Different', looks: [['red', 'oval'], ['green', 'oval'], ['purple', 'oval']], ask: 'Now 3 different colors!' },
      { id: 'color:any', name: 'You choose', looks: [['green', 'oval'], ['green', 'oval'], ['green', 'oval']], ask: YOU_CHOOSE },
    ],
  },
  {
    id: 'shape', traits: ['shape'], hpFloor: 0.58,
    open: 'Same rule with shapes: all the same, or all different!',
    done: 'You know shapes! Now both at once.',
    goals: [
      { id: 'shape:same', name: 'Same', looks: [['red', 'diamond'], ['red', 'diamond'], ['red', 'diamond']], ask: 'Now 3 of the same shape!' },
      { id: 'shape:mix', name: 'Different', looks: [['red', 'oval'], ['red', 'diamond'], ['red', 'squiggle']], ask: 'Now 3 different shapes!' },
      { id: 'shape:any', name: 'You choose', looks: [['red', 'squiggle'], ['red', 'squiggle'], ['red', 'squiggle']], ask: YOU_CHOOSE },
    ],
  },
  {
    id: 'both', traits: ['shape', 'color'], hpFloor: 0.4,
    open: 'Now check both: the colors AND the shapes!',
    done: 'You can do it all! Now win your first weapon.',
    goals: [
      { id: 'both:mix', looks: [['red', 'oval'], ['green', 'diamond'], ['purple', 'squiggle']], ask: 'Find 3 with every color AND every shape!' },
      { id: 'both:color', looks: [['green', 'oval'], ['green', 'diamond'], ['green', 'squiggle']], ask: 'Find 3 of one color, with 3 different shapes!' },
      { id: 'both:shape', looks: [['red', 'diamond'], ['green', 'diamond'], ['purple', 'diamond']], ask: 'Find 3 of one shape, in 3 different colors!' },
    ],
  },
  { id: 'quiz', traits: ['shape', 'color'], hpFloor: 0.4, open: DEMO_ASKS[0].say!, done: '1 trait or 4: all the same, or all different! You win a bomb!', goals: [] },
  {
    id: 'weapon', traits: ['shape', 'color'], hpFloor: 0,
    open: 'Your bomb! Find any Set and watch it go BOOM!',
    done: '', goals: [],
  },
];

export interface DemoState {
  lesson: number;
  done: readonly string[];
  /** Sets made in this lesson. */
  sets: number;
  /** The lesson is done and the next board is about to be dealt. */
  turning: boolean;
  line: string;
  tone: 'ask' | 'cheer' | 'oops';
  /** The quiz, while its lesson is on. */
  quiz: SetQuiz | null;
}

/** How a demo's run is told from a climb (the fight event says so). */
const DEMO_RUN = 'demo-';
export const isDemoRun = (run: Pick<LabRunState, 'runId'>): boolean => run.runId.startsWith(DEMO_RUN);
export const DEMO_FOE_HP = 360;
export const demoLesson = (d: DemoState): DemoLesson => DEMO_LESSONS[d.lesson];
export const demoGoal = (d: DemoState): DemoGoal | null => demoLesson(d).goals.find(g => !d.done.includes(g.id)) ?? null;

type Dice = () => number;
/** Small and seedable, so a test can play the same demo twice. */
const diceFrom = (seed: number): Dice => {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
};
const shuffled = <T,>(list: readonly T[], dice: Dice): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(dice() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};

const plainCard = (id: string, [color, shape]: DemoLook): Card => ({ id, color, shape, number: 1, shading: 'solid', selected: false });

/** Nine cards with every goal of the lesson on them. */
function dealBoard(lesson: DemoLesson, key: string, dice: Dice): Card[] {
  const looks: DemoLook[] = lesson.traits.length === 2
    ? COLORS.flatMap(c => SHAPES.map((x): DemoLook => [c, x]))
    : [0, 1, 2].flatMap(() => (lesson.id === 'color' ? COLORS.map((c): DemoLook => [c, 'oval']) : SHAPES.map((x): DemoLook => ['red', x])));
  return shuffled(looks, dice).map((look, i) => plainCard(`demo-${key}-${i}`, look));
}

const kinds = (cards: readonly Card[], trait: 'color' | 'shape'): number => new Set(cards.map(c => c[trait])).size;

/** Which goal these three cards are, if they are one. */
export function demoGoalOf(lesson: DemoLesson, cards: readonly Card[]): string | null {
  if (cards.length !== 3) return null;
  const colors = kinds(cards, 'color'), shapes = kinds(cards, 'shape');
  if (lesson.id === 'color') return colors === 3 ? 'color:mix' : colors === 1 ? 'color:same' : null;
  if (lesson.id === 'shape') return shapes === 3 ? 'shape:mix' : shapes === 1 ? 'shape:same' : null;
  if (lesson.id !== 'both') return null;
  return colors === 3 && shapes === 3 ? 'both:mix' : colors === 1 && shapes === 3 ? 'both:color' : shapes === 1 && colors === 3 ? 'both:shape' : null;
}

/** The next thing to try is "you choose": any Set does it. */
const isAnyGoal = (goal: DemoGoal | null): boolean => goal === null || goal.id.endsWith(':any');

/** Three cards on the board that do the next step (or any Set, once there is no step left). */
export function demoAnswer(d: DemoState, board: readonly Card[]): Card[] | null {
  const lesson = demoLesson(d), goal = demoGoal(d);
  for (let a = 0; a < board.length; a++) for (let b = a + 1; b < board.length; b++) for (let c = b + 1; c < board.length; c++) {
    const trio = [board[a], board[b], board[c]];
    if (goal && !isAnyGoal(goal) ? demoGoalOf(lesson, trio) === goal.id : lesson.traits.every(t => kinds(trio, t as 'color' | 'shape') !== 2)) return trio;
  }
  return null;
}

export function startDemo(seed = 11): { run: LabRunState; fight: LabFightState; demo: DemoState } {
  const base = createLabRunForFighter('Orange Tabby', seed);
  const opened = startLabFloor({ ...base, weapons: [], relics: [], hints: 0, coins: 0, attrs: { ...base.attrs, startingLinks: 0, startingShields: 0 } }, { foeMaxHpOverride: DEMO_FOE_HP });
  const lesson = DEMO_LESSONS[0];
  return {
    run: { ...opened.run, runId: `${DEMO_RUN}${seed}` },
    fight: {
      ...opened.fight, board: dealBoard(lesson, 'color', diceFrom(seed)), activeAttributes: [...lesson.traits], baseAttributes: [...lesson.traits],
      enemy: { ...opened.fight.enemy, startTraits: lesson.traits, shiftAtHpPct: undefined, shiftTraits: undefined, shiftBanner: undefined },
      connections: [], shields: 0, hiddenChestSlot: null,
    },
    demo: { lesson: 0, done: [], sets: 0, turning: false, line: lesson.open, tone: 'ask', quiz: null },
  };
}

const BOTH_MIX = DEMO_LESSONS.find(l => l.id === 'both')!.goals[0].looks;
const CHEERS = ['Nice!', 'Yes!', 'You got it!', 'Great!'] as const;

/** One Set in the demo: the real engine plays it, then the lesson looks at what it was. */
export function playDemoSet(demo: DemoState, run: LabRunState, fight: LabFightState, trio: Card[]): { demo: DemoState; result: ResolveLabMatchResult } {
  const result = resolveLabMatch(run, fight, trio);
  if (!result.valid) return { demo, result };
  const lesson = demoLesson(demo), asked = demoGoal(demo);
  const hit = asked && isAnyGoal(asked) ? asked.id : demoGoalOf(lesson, trio);
  const done = hit && !demo.done.includes(hit) ? [...demo.done, hit] : demo.done;
  const next: DemoState = { ...demo, done, sets: demo.sets + 1, tone: 'cheer' };
  const turning = lesson.goals.length > 0 && lesson.goals.every(g => done.includes(g.id));
  const goal = demoGoal(next);

  const kept = new Set(fight.board.map(c => c.id));
  const dice = diceFrom(run.seed + demo.lesson * 101 + next.sets * 7919);
  let board = result.fight.board.map(c => kept.has(c.id) ? c : plainCard(c.id, [
    lesson.id === 'shape' ? 'red' : COLORS[Math.floor(dice() * 3)],
    lesson.id === 'color' ? 'oval' : SHAPES[Math.floor(dice() * 3)],
  ]));
  // The next step is always there to find: if the new cards did not bring it, three of them become it.
  if (!turning && !demoAnswer(next, board)) {
    const fresh = shuffled(board.map((c, i) => (kept.has(c.id) ? -1 : i)).filter(i => i >= 0), dice).slice(0, 3);
    const looks = shuffled(goal?.looks ?? BOTH_MIX, dice);
    board = board.map((c, i) => (fresh.includes(i) ? plainCard(c.id, looks[fresh.indexOf(i)]) : c));
  }

  const floor = Math.round(fight.foeMaxHp * lesson.hpFloor);
  const alive = lesson.hpFloor > 0;
  const foeHp = Math.max(floor, result.fight.foeHp);
  // The very first one is given its name.
  const cheer = demo.lesson === 0 && next.sets === 1 ? 'That’s a Set!' : CHEERS[(next.sets + demo.lesson) % CHEERS.length];
  const line = turning ? lesson.done
    : lesson.id === 'weapon' ? (foeHp > 0 ? 'BOOM! Now you choose. Any Set hurts the foe!' : 'You did it!')
    : `${cheer} ${goal?.ask ?? ''}`.trim();
  return {
    demo: { ...next, turning, line },
    result: {
      ...result, foeDefeated: alive ? false : result.foeDefeated,
      fight: { ...result.fight, board, foeHp, connections: [], hiddenChestSlot: null, status: alive ? 'playing' : result.fight.status },
    },
  };
}

/** The next lesson: a new board, and in the last one the weapon. */
export function turnDemoPage(demo: DemoState, run: LabRunState, fight: LabFightState): { demo: DemoState; run: LabRunState; fight: LabFightState } {
  const index = Math.min(DEMO_LESSONS.length - 1, demo.lesson + 1), lesson = DEMO_LESSONS[index];
  return {
    demo: { lesson: index, done: [], sets: 0, turning: false, line: lesson.open, tone: 'ask', quiz: lesson.id === 'quiz' ? startQuiz(DEMO_ASKS, run.seed) : null },
    run: lesson.id === 'weapon' ? { ...run, weapons: ['blast-powder'] } : run,
    fight: {
      ...fight, board: dealBoard(lesson, lesson.id, diceFrom(run.seed + index * 53)),
      activeAttributes: [...lesson.traits], baseAttributes: [...lesson.traits],
      // The first weapon always goes off here, so its lesson cannot pass unseen.
      tempBlastBonusPct: lesson.id === 'weapon' ? 100 : 0,
    },
  };
}

/** An answer in the quiz: the hero says why. */
export function answerDemoQuiz(demo: DemoState, isSet: boolean): DemoState {
  if (!demo.quiz || demo.turning) return demo;
  const quiz = answerQuiz(demo.quiz, isSet);
  return { ...demo, quiz, ...quizLine(quiz) };
}
/** The next question, or the end of the quiz: the page turns and the weapon is theirs. */
export function nextDemoQuestion(demo: DemoState): DemoState {
  if (!demo.quiz || demo.turning) return demo;
  const quiz = nextQuestion(demo.quiz);
  // The last question stays on the table while the hero hands over the prize.
  if (quizDone(quiz)) return { ...demo, turning: true, line: demoLesson(demo).done, tone: 'cheer' };
  return { ...demo, quiz, ...quizLine(quiz) };
}

/** A wrong pick, in the player's own cards: "2 orange and 1 blue." */
export function demoMistake(demo: DemoState, trio: readonly Card[]): DemoState {
  const why = sayMiss(trio, demoLesson(demo).traits);
  return why ? { ...demo, tone: 'oops', line: `Not a Set. ${why} ${SET_RULE}` } : demo;
}
