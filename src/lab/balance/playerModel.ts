/**
 * How real people play Summit Peak (`playerModel.ts`), measured from replayed `fight_ended.lab_fight_recording`s.
 *
 * The other bots pick the best-scoring Set they can see. Real players do not: across about 840 replayed
 * picks from two players, the Set they took ranked at about the 57th percentile for damage (random is the 50th), and they took
 * the best Set on the board 7–10% of the time. They take the first Set they notice, and only hunt when a
 * hero gives them something to look for. Tuning heroes against best-Set bots is what let the Dec 28–29 2026
 * climbs go so wrong: 90% of fights predicted won, 68% actually won.
 *
 * Fitted on 122 solo Standard fights (v0.1.491–498) and checked on 20 later ones, mostly one strong player. Refit it when more people play.
 */
import type { LabBoardCard } from '../deckEngine';
import { classifyLabMatch, LAB_GRID_COLS } from '../engine';
import { HERO } from '../heroRules';
import type { LabFightState, LabRunState } from '../types';

type PlayerFight = Pick<LabFightState, 'board' | 'activeAttributes' | 'simplifiedTrait' | 'goldenBallSlot'>;

/**
 * Human playstyle variants for `setPicker: 'real_player'`.
 *  - `default`: clicks the first Set spotted at natural human pace.
 *  - `sloth_4s`: always waits for Sleepy Sloth's 4-second ring (~4.25s) before clicking, unless the clock is nearly dry.
 */
export type RealPlayerStyle = 'default' | 'sloth_4s';

export interface PlayerFindOptions {
  style?: RealPlayerStyle;
  /** Remaining fight clock in ms, so a patient player does not wait past 0s. */
  timeLeftMs?: number;
  clockSpeedMult?: number;
  /** 1 is the measured player, 1.5 takes half as long again over every Set (`styles.ts`). */
  paceMult?: number;
  /**
   * How uneven they are: 1 is the measured player. Slow people are not slow at every Set, they get stuck now and then:
   * below the median everybody's times lie on the same curve, above it some people's reach further.
   */
  uneven?: number;
}

export const REAL_PLAYER = {
  /** Pull of a Set for each share of its traits that are the same on all 3 cards. */
  sameTraits: 4.44,
  /** Rainbow hunters look at color first, so sameness pulls them less. */
  sameTraitsRainbowHero: 1.23,
  /** Pull lost for each row and column a Set is spread over. */
  spread: -0.56,
  /** Pull of a Set that uses what the hero tells you to look for. */
  heroTarget: 1.76,
  heroTargetRainbow: 2,
  /** Corgi's ball: players took it no more often than chance (11% of picks, 16% of Sets). */
  heroTargetGoldenBall: 0,
  /** ln(seconds) to find a Set. */
  find: { base: 1.979, traits3: 0.316, traits4: 0.318, perLnSets: -0.26, perLnBoard: 0.639, rainbowHero: 0.368 },
  /**
   * How much of a look is searching, next to the part that is there anyway (taking in the board, tapping): what turns
   * `perLnSets` into "a fixed part and a search that is over sooner when there are more Sets", between 1 and 6 Sets.
   */
  searchShare: 0.8,
  /** Spread of ln(seconds) around that, at every 5th percentile. Checked on 1000 looks of the two people who play the most. */
  findResiduals: [-0.91, -0.71, -0.58, -0.48, -0.43, -0.36, -0.3, -0.24, -0.18, -0.12, -0.07, 0.0, 0.05, 0.15, 0.22, 0.3, 0.38, 0.53, 0.65, 0.93, 1.6],
  mistakeChance: { upTo3Traits: 0.043, from4Traits: 0.07 },
  hintChance: { after6s: 0.075, after16s: 0.46 },
  /** Orange Tabby can pay with hearts. Over 3 real climbs that happened once, so a plain shopper never does. */
  plainShopperHeartsSpent: 0,
  /** Patient Sleepy Sloth players hold quick spots until one 250ms tick past the 4s ring (4.25s), matching real replays. */
  slothWaitBufferMs: 250,
  /** Real-time safety cushion left on the clock before a patient player stops waiting and clicks immediately. */
  slothWaitSafetyMs: 500,
} as const;

const traitCount = (fight: PlayerFight): number =>
  Math.max(1, fight.activeAttributes.length - (fight.simplifiedTrait ? 1 : 0));

/** Finding a second Set, and a third, before calling one: the search again, among the Sets that are left. */
export const lookTimeMult = (look: number, setsOnBoard: number): number => {
  const sets = Math.max(1, setsOnBoard);
  const search = REAL_PLAYER.searchShare;
  let more = 0;
  for (let found = 1; found < Math.min(look, sets); found++) more += search / (sets - found);
  return 1 + more / (1 + search / sets);
};

/** Only the slow half of the looks differs from person to person. */
const stretch = (residual: number, uneven: number): number => (residual > 0 ? residual * uneven : residual);

/** How much longer an average look takes somebody this uneven, next to the measured player with the same median. */
export const unevenTimeMult = (uneven: number): number => {
  const average = (u: number) => REAL_PLAYER.findResiduals.reduce<number>((sum, r) => sum + Math.exp(stretch(r, u)), 0);
  return average(uneven) / average(1);
};

/** ln(seconds) the measured player usually needs on this board. */
export const usualFindLn = (run: Pick<LabRunState, 'fighter'>, fight: PlayerFight, setsOnBoard: number): number => {
  const f = REAL_PLAYER.find;
  const traits = traitCount(fight);
  return (
    f.base +
    (traits >= 4 ? f.traits4 : traits === 3 ? f.traits3 : 0) +
    f.perLnSets * Math.log(Math.max(1, setsOnBoard)) +
    f.perLnBoard * Math.log(Math.max(1, fight.board.length) / 12) +
    (run.fighter === 'Emperor Penguin' ? f.rainbowHero : 0)
  );
};

/** Milliseconds until the player calls a Set. Fewer Sets on the board means a longer look. */
export const samplePlayerFindMs = (
  run: Pick<LabRunState, 'fighter'>,
  fight: PlayerFight,
  setsOnBoard: number,
  rng: () => number,
  opts?: PlayerFindOptions
): number => {
  const mean = usualFindLn(run, fight, setsOnBoard);
  const steps = REAL_PLAYER.findResiduals;
  const at = rng() * (steps.length - 1);
  const low = Math.floor(at);
  const high = Math.min(steps.length - 1, low + 1);
  const residual = steps[low] + (steps[high] - steps[low]) * (at - low);
  const findMs = Math.max(500, Math.round((1000 * (opts?.paceMult ?? 1) * Math.exp(mean + stretch(residual, opts?.uneven ?? 1))) / 250) * 250);
  if (opts?.style === 'sloth_4s' && run.fighter === 'Sleepy Sloth') {
    const waitTargetMs = HERO.slothWaitMs + REAL_PLAYER.slothWaitBufferMs;
    const realLeftMs =
      opts.timeLeftMs !== undefined
        ? opts.timeLeftMs / Math.max(0.1, opts.clockSpeedMult ?? 1)
        : Infinity;
    if (findMs < waitTargetMs && realLeftMs > waitTargetMs + REAL_PLAYER.slothWaitSafetyMs) {
      return waitTargetMs;
    }
  }
  return findMs;
};

export const playerTakesHint = (run: Pick<LabRunState, 'hints'>, findMs: number, rng: () => number): boolean => {
  if (run.hints <= 0) return false;
  const { after6s, after16s } = REAL_PLAYER.hintChance;
  return rng() < (findMs >= 16_000 ? after16s : findMs >= 6_000 ? after6s : 0);
};

export const playerMakesMistake = (activeTraitCount: number, rng: () => number, slipMult = 1): boolean =>
  rng() < slipMult * (activeTraitCount >= 4 ? REAL_PLAYER.mistakeChance.from4Traits : REAL_PLAYER.mistakeChance.upTo3Traits);

/** How strongly the hero's own rule draws the eye to this Set. */
const heroPull = (run: Pick<LabRunState, 'fighter'>, fight: PlayerFight, slots: number[], cards: LabBoardCard[], cairnSlot: number): number => {
  switch (run.fighter) {
    case 'Cairn Turtle':
      return slots.includes(cairnSlot) ? REAL_PLAYER.heroTarget : 0;
    case 'Emperor Penguin':
      return classifyLabMatch(cards, fight.activeAttributes, fight.simplifiedTrait).isRainbow ? REAL_PLAYER.heroTargetRainbow : 0;
    case 'Ember Tiger':
      return cards.every(c => c.color === 'red') ? REAL_PLAYER.heroTarget : 0;
    case 'Chill Capybara':
      return cards.every(c => c.shape === 'squiggle') ? REAL_PLAYER.heroTarget : 0;
    case 'Monkey':
      return slots.filter(s => s % LAB_GRID_COLS !== 1).length >= 2 ? REAL_PLAYER.heroTarget * 0.3 : 0;
    case 'Corgi':
      return cards.some(c => c.isGoldenBall) ? REAL_PLAYER.heroTargetGoldenBall : 0;
    default:
      return 0;
  }
};

/** Which Set the player calls: whichever catches the eye, never the best-scoring one. */
export const pickPlayerSet = <T extends { id: string }>(
  run: Pick<LabRunState, 'fighter'>,
  fight: PlayerFight,
  sets: readonly (readonly T[])[],
  cairnSlot: number,
  rng: () => number
): readonly T[] | undefined => {
  if (sets.length <= 1) return sets[0];
  const slotOf = new Map(fight.board.map((card, slot) => [card.id, slot]));
  const same = run.fighter === 'Emperor Penguin' ? REAL_PLAYER.sameTraitsRainbowHero : REAL_PLAYER.sameTraits;
  const weights = sets.map(set => {
    const slots = set.map(card => slotOf.get(card.id) ?? 0);
    const cards = slots.map(slot => fight.board[slot]);
    const alike = fight.activeAttributes.filter(a => cards[0][a] === cards[1][a] && cards[1][a] === cards[2][a]).length;
    const rows = slots.map(s => Math.floor(s / LAB_GRID_COLS));
    const cols = slots.map(s => s % LAB_GRID_COLS);
    const spread = Math.max(...rows) - Math.min(...rows) + Math.max(...cols) - Math.min(...cols);
    return Math.exp(
      (same * alike) / fight.activeAttributes.length + REAL_PLAYER.spread * spread + heroPull(run, fight, slots, cards, cairnSlot)
    );
  });
  let left = rng() * weights.reduce((sum, w) => sum + w, 0);
  for (let i = 0; i < sets.length; i++) {
    left -= weights[i];
    if (left <= 0) return sets[i];
  }
  return sets[sets.length - 1];
};
