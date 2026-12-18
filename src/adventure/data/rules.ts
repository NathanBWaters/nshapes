/** Rolled coin denominations for Gold Coin cards (exciting variety instead of flat +3). */
export const COIN_CARD_VALUES = [15, 20, 25] as const;
export type CoinCardValue = (typeof COIN_CARD_VALUES)[number];

/** Deterministically roll a Gold Coin card value (+15, +20, or +25) using any [0, 1) RNG. */
export const rollCoinCardValue = (rng: () => number): CoinCardValue => {
  const idx = Math.min(
    COIN_CARD_VALUES.length - 1,
    Math.max(0, Math.floor(rng() * COIN_CARD_VALUES.length))
  );
  return COIN_CARD_VALUES[idx];
};

/** Standard fight rules that card text and the engine refer to. */
export const BASE_RULES = {
  /** Base damage per matched card in Adventure Mode (plain 3-card Set = 6 base dmg) */
  cardBasePoints: 2,
  rainbowMultiplier: 1,
  coinCardChance: 0.1,
  /** Default Gold Coin card value (median of COIN_CARD_VALUES = [15, 20, 25]). */
  coinCardValue: 20,
  powerCardChance: 0.12,
  powerCardBonus: 5,
  /** Holographic card: +4 flat base damage & +0.20× additive multiplier per Holo card in Set */
  holoCardBonus: 4,
  holoCardMult: 0.2,
  /** Baseline probability (4%) that a dealt card arrives Holo once power/holo cards are enabled */
  holoCardChance: 0.04,
  /**
   * "Your next Set deals ×N" effects stack additively (×1.3 and ×1.3 make ×1.6)
   * with a generous exponential ceiling so multi-source priming bursts shine.
   */
  maxNextSetMultiplier: 10,
  /** IEEE-754 safety ceiling per independent compounding fightMult bucket. */
  maxFightMultBucket: 1_000_000,
  /** IEEE-754 safety ceiling on the combined Set total multiplier. */
  maxTotalMultiplier: 1_000_000_000,
  /** Hard cap on second-order `scalingGainMult` amplifier so super-exponential builds stay crisp. */
  maxScalingGainMult: 4,
  /** Hard ceiling on permanent fight-long `holoMultBonus` (base +0.20× + up to +0.90× = ×2.10 per Holo card). */
  maxHoloMultBonus: 0.9,
  /** Hard ceiling on permanent fight-long `cardPowerMult`, `slotPowerMult`, and `slotPaintScale`. */
  maxCardPowerMult: 4,
  maxSlotPowerMult: 4,
  maxSlotPaintScale: 4,
  /** Hard ceiling on multiplicative fight-long sub-system scalers (`linkDamageMult`, `burnMult`, `blastMult`, `echoDamageMult`, `markMult`, `rallyDamageMult`). */
  maxSubSystemMult: 8,
  /**
   * Time gains (weapons, rules, evolutions) can add at most this share of the
   * fight's starting clock in total. Without it, link-and-time loops ran
   * 3-minute fights for 12 minutes.
   */
  maxTimeGainShare: 1,
} as const;

/**
 * Generalized Trait Surge (expanding Shading Surge).
 * Temporarily unlocks an extra inactive board trait (`DimensionProfile.surge.trait`,
 * defaulting to `'shading'` when inactive else the next inactive trait) for a generous
 * high-stakes window (22s default, 20–22s on 4D Surges so humans can spot 1–2 manual 4D Sets).
 * Adding +1 effective trait automatically delivers the pure convex trait-step jump
 * (×2 → ×2.5 → ×5 → ×6) via `dimensionMultiplier` — `multiplier` stays `1` and `flatBonus`
 * stays `0` so there is ZERO double-dipping!
 */
export const SURGE_RULES = {
  /** Calm phase duration (ms) between surges */
  calmMs: 45000,
  /** Active surge phase duration (ms) */
  surgeMs: 22000,
  /** Extra multiplier on top of the pure +1 trait step jump (1 = no double-dip) */
  multiplier: 1,
  /** Extra flat base damage during a surge (0 = no double-dip) */
  flatBonus: 0,
  /** Heads-up before a surge starts */
  warnMs: 5000,
} as const;

/** Fixed numbers of the trick weapons (engine/gear.ts); the rest are levelled stats on the weapons. */
export const TRICK_RULES = {
  /** Fog Lantern: how long a fogged card stays face-down */
  fogMs: 8000,
  /** Bounty Poster: wanted cards to match before the poster changes */
  bountyCards: 3,
  /** Cursed Idol: how long a curse holds a card, and what a card that survives it multiplies a Set by */
  curseMs: 8000,
  curseMultiplier: 1.35,
  /** Thorn Bush: how long before a thorn card costs a heart */
  thornMs: 30000,
  /** Thorn Bush: extra time per trait beyond 3 (a Set takes longer to find with more traits) */
  thornMsPerExtraTrait: 6000,
  /** Thorn Bush: thorn cards on the board at once */
  thornCards: 1,
  /** Rust: Sets a card sits through before it turns golden, and the coins a golden card pays */
  rustSets: 4,
  rustCoins: 8,
  /** Long Fuse: fuse length, the window at the end that pays, and how many burnt-out duds may sit on the board */
  fuseMs: 16000,
  fuseHotMs: 8000,
  fuseDuds: 2,
  /** Ice Block: Sets it takes to thaw */
  iceSets: 3,
  /** Tightrope: what a Set away from your last one is multiplied by */
  offRopeMultiplier: 0.7,
  /** Hot Potato: how often it jumps, and the extra hearts a mistake costs while you hold it */
  potatoMs: 16000,
  /** Hot Potato: however much it has grown, it never jumps faster than this */
  potatoMinMs: 4000,
  potatoHearts: 1,
  /** Bowling Ball: number of hits landed by a 3-card row/column STRIKE */
  bowlingStrikeHits: 5,
  /** Bingo Card: extra base damage added to every subsequent Bingo in the fight */
  bingoEscalation: 3,
  /** Trash Compactor: board size floor that triggers the giant Compactor Slam wipe */
  compactorSlamFloor: 6,
  /** Board Pendulum: middle-row cards blasted on clean swings after the first */
  pendulumCenterBlast: 2,
} as const;

/**
 * The deck (engine/dealer.ts). A level's deck is one of every card its traits
 * can make, and a card that leaves the board goes back into it.
 *
 * Where it goes back matters. Queued in the order they left, the three cards of
 * a Set came back together a few Sets later: from the 6th Set of a fight on,
 * nine times in ten the three new cards were a ready-made Set. So a card goes
 * back at a random place in the lower part of the deck instead.
 *
 * Two traits make only nine cards, which is a whole board: every card was always
 * on the board, and the three just matched were the only ones left to deal. A
 * level whose deck fits on its board plays with `copies` of each card (two of a
 * kind can never be in one Set), and is dealt for variety: of the kinds that
 * just left, at most `maxReturning` comes straight back, never to the slot it
 * left, and only when the board would otherwise lose a kind of Set (same
 * color, same shape, all different).
 */
export const DECK_RULES = {
  /** A returning card lands below this share of the deck (0.5 = somewhere in the lower half) */
  returnDepth: 0.5,
  /** Cards of each kind in a deck that would otherwise fit on the board */
  copies: 2,
  /** Kinds that just left the board that may be dealt straight back */
  maxReturning: 1,
  /** What a kind of Set on the board is worth to the dealer, in Sets… */
  kindOfSetWorth: 100,
  /** …and what dealing a kind straight back costs (less than a kind of Set, more than any number of Sets) */
  returningCost: 60,
  /** Penalty per duplicate card-kind on the board so 2-trait boards stay visually varied */
  duplicatePairCost: 12,
  /** How far down the deck the dealer looks */
  dealWindow: 12,
} as const;

/**
 * Stuck help. A new player can stare at a board for a minute without finding a
 * Set, and that minute is when they leave. So in the first two worlds the
 * companion points a Set out when the board has been quiet for a while: one
 * card, then a second, then (in the first world) the whole Set.
 *
 * Seconds without a Set before each card lights up. It costs nothing and is not
 * a hint (the bulb, auto-hints and Keen Eye are separate and arrive later). It
 * fades out by World 3, where the player has hints and a build of their own.
 */
export const ASSIST_RULES = {
  /** The very first level: Set 1 highlights right away; Sets 2+ only highlight after 15s of quiet */
  firstLevel: [15, 20, 25],
  /** World 1 on two features (1-2 through 1-4; 1-4 is capped at 2 assists) */
  twoTraits: [10, 16, 22],
  /** World 1 on three features (no automatic stuck-hints after 1-4) */
  threeTraits: [] as readonly number[],
  /** World 2+ (no automatic stuck-hints after 1-4; manual hints arrive at 2-3) */
  secondWorld: [] as readonly number[],
} as const;
