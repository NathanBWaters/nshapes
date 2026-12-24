/**
 * The demo: what a new player lands in when they press Start. It is a real Summit fight (`LabMode` plays it, with the
 * same board, chains and knockout), on boards dealt here so that every next step of the lesson is always there to find.
 *
 * One idea at a time, by doing it: match by colour, then by shape, then by both, then with a first weapon.
 * It cannot be lost: there is no clock and a wrong pick costs nothing, it is only explained.
 */
import type { AttributeName, Card, Color, Shape } from '@/types';
import { cardColorLabel } from '@/utils/cardColors';
import { createLabRunForFighter, resolveLabMatch, startLabFloor, type ResolveLabMatchResult } from './engine';
import type { LabFightState, LabRunState } from './types';

const COLORS: readonly Color[] = ['red', 'green', 'purple'];
const SHAPES: readonly Shape[] = ['oval', 'diamond', 'squiggle'];
export type DemoLook = readonly [color: Color, shape: Shape];

const PLURAL: Readonly<Record<Shape, string>> = { oval: 'circles', diamond: 'triangles', squiggle: 'bolts' };
const ONE: Readonly<Record<Shape, string>> = { oval: 'circle', diamond: 'triangle', squiggle: 'bolt' };

export interface DemoGoal {
  id: string;
  /** Three cards that do it: drawn on the checklist, and dealt when the board has none. */
  looks: readonly [DemoLook, DemoLook, DemoLook];
  /** What the hero says while it is the next thing to try. */
  ask: string;
}
export type DemoLessonId = 'color' | 'shape' | 'both' | 'weapon';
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

export const DEMO_LESSONS: readonly DemoLesson[] = [
  {
    id: 'color', traits: ['color'], hpFloor: 0.75,
    open: 'Pick 3 cards: all the same color, or all different colors!',
    done: 'You know colors! Now shapes.',
    goals: [
      { id: 'color:mix', looks: [['red', 'oval'], ['green', 'oval'], ['purple', 'oval']], ask: 'Now 3 different colors!' },
      ...COLORS.map((c): DemoGoal => ({ id: `color:${c}`, looks: [[c, 'oval'], [c, 'oval'], [c, 'oval']], ask: `Now 3 ${cardColorLabel(c)} ones!` })),
    ],
  },
  {
    id: 'shape', traits: ['shape'], hpFloor: 0.53,
    open: 'Same trick with shapes: all the same, or all different!',
    done: 'You know shapes! Now both at once.',
    goals: [
      { id: 'shape:mix', looks: [['red', 'oval'], ['red', 'diamond'], ['red', 'squiggle']], ask: 'Now 3 different shapes!' },
      ...SHAPES.map((x): DemoGoal => ({ id: `shape:${x}`, looks: [['red', x], ['red', x], ['red', x]], ask: `Now 3 ${PLURAL[x]}!` })),
    ],
  },
  {
    id: 'both', traits: ['shape', 'color'], hpFloor: 0.3,
    open: 'Now check both: the colors AND the shapes!',
    done: 'You can do it all! Here is your first weapon.',
    goals: [
      { id: 'both:mix', looks: [['red', 'oval'], ['green', 'diamond'], ['purple', 'squiggle']], ask: 'Find 3 with every color AND every shape!' },
      { id: 'both:color', looks: [['green', 'oval'], ['green', 'diamond'], ['green', 'squiggle']], ask: 'Find 3 of one color, with 3 different shapes!' },
      { id: 'both:shape', looks: [['red', 'diamond'], ['green', 'diamond'], ['purple', 'diamond']], ask: 'Find 3 of one shape, in 3 different colors!' },
    ],
  },
  {
    id: 'weapon', traits: ['shape', 'color'], hpFloor: 0,
    open: 'Blast Powder! Make a Set and watch it go BOOM!',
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
  if (lesson.id === 'color') return colors === 3 ? 'color:mix' : colors === 1 ? `color:${cards[0].color}` : null;
  if (lesson.id === 'shape') return shapes === 3 ? 'shape:mix' : shapes === 1 ? `shape:${cards[0].shape}` : null;
  if (lesson.id !== 'both') return null;
  return colors === 3 && shapes === 3 ? 'both:mix' : colors === 1 && shapes === 3 ? 'both:color' : shapes === 1 && colors === 3 ? 'both:shape' : null;
}

/** Three cards on the board that do the next step (or any Set, once there is no step left). */
export function demoAnswer(d: DemoState, board: readonly Card[]): Card[] | null {
  const lesson = demoLesson(d), goal = demoGoal(d);
  for (let a = 0; a < board.length; a++) for (let b = a + 1; b < board.length; b++) for (let c = b + 1; c < board.length; c++) {
    const trio = [board[a], board[b], board[c]];
    if (goal ? demoGoalOf(lesson, trio) === goal.id : lesson.traits.every(t => kinds(trio, t as 'color' | 'shape') !== 2)) return trio;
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
    demo: { lesson: 0, done: [], sets: 0, turning: false, line: lesson.open, tone: 'ask' },
  };
}

const CHEERS = ['Nice!', 'Yes!', 'You got it!', 'Great!'] as const;

/** One Set in the demo: the real engine plays it, then the lesson looks at what it was. */
export function playDemoSet(demo: DemoState, run: LabRunState, fight: LabFightState, trio: Card[]): { demo: DemoState; result: ResolveLabMatchResult } {
  const result = resolveLabMatch(run, fight, trio);
  if (!result.valid) return { demo, result };
  const lesson = demoLesson(demo), hit = demoGoalOf(lesson, trio);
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
    const looks = shuffled(goal?.looks ?? DEMO_LESSONS[2].goals[0].looks, dice);
    board = board.map((c, i) => (fresh.includes(i) ? plainCard(c.id, looks[fresh.indexOf(i)]) : c));
  }

  const floor = Math.round(fight.foeMaxHp * lesson.hpFloor);
  const alive = lesson.hpFloor > 0;
  const foeHp = Math.max(floor, result.fight.foeHp);
  const cheer = CHEERS[(next.sets + demo.lesson) % CHEERS.length];
  const line = turning ? lesson.done
    : lesson.id === 'weapon' ? (foeHp > 0 ? 'BOOM! Your weapon hit the cards around it. Finish the foe!' : 'You did it!')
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
    demo: { lesson: index, done: [], sets: 0, turning: false, line: lesson.open, tone: 'ask' },
    run: lesson.id === 'weapon' ? { ...run, weapons: ['blast-powder'] } : run,
    fight: {
      ...fight, board: dealBoard(lesson, lesson.id, diceFrom(run.seed + index * 53)),
      activeAttributes: [...lesson.traits], baseAttributes: [...lesson.traits],
      // The first weapon always goes off here, so its lesson cannot pass unseen.
      tempBlastBonusPct: lesson.id === 'weapon' ? 100 : 0,
    },
  };
}

/** A wrong pick, in the player's own cards: "2 orange and 1 blue." */
export function demoMistake(demo: DemoState, trio: readonly Card[]): DemoState {
  const lesson = demoLesson(demo);
  const trait = lesson.traits.find(t => kinds(trio, t as 'color' | 'shape') === 2) as 'color' | 'shape' | undefined;
  if (!trait) return demo;
  const counts = new Map<string, number>();
  for (const c of trio) counts.set(c[trait], (counts.get(c[trait]) ?? 0) + 1);
  const said = [...counts.entries()].sort((a, b) => b[1] - a[1])
    .map(([value, n]) => `${n} ${trait === 'color' ? cardColorLabel(value) : n > 1 ? PLURAL[value as Shape] : ONE[value as Shape]}`).join(' and ');
  return { ...demo, tone: 'oops', line: `Almost! That was ${said}. All the same, or all different!` };
}
