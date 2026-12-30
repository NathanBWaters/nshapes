/**
 * One number for how a fight went, won or lost, simulated or real.
 *
 * `power = share of the foe's health taken / share of the clock used`. 1 is a win on the last second, 1.25 a win with 20%
 * of the clock left, 2 a win with half of it left, 0.5 is half the foe when the time ran out. "Clock left" says nothing
 * about a lost fight and "won" says nothing about how close it was; this says both, so far fewer fights settle a question.
 * Averages are taken on its logarithm: twice as strong and half as strong are equally far from even.
 */
export interface FightOutcome {
  won: boolean;
  /** 0 to 1. */
  foeHealthTaken: number;
  /** 0 to 1. A fight lost on hearts still had some. */
  clockLeft: number;
}

const FLOOR = 0.02;
const CEILING = 50;

export const fightPower = ({ won, foeHealthTaken, clockLeft }: FightOutcome): number => {
  const taken = won ? 1 : Math.min(0.99, Math.max(0, foeHealthTaken));
  // Dying early is not a sign of strength: a lost fight is judged as if the whole clock was needed.
  const used = won ? Math.max(1 / CEILING, 1 - Math.min(1, Math.max(0, clockLeft))) : 1;
  return Math.min(CEILING, Math.max(FLOOR, taken / used));
};

/** Share of the clock left on a win with this much power (0 for a loss). */
export const clockLeftFor = (power: number): number => Math.max(0, 1 - 1 / Math.max(1e-6, power));
