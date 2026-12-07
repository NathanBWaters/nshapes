/** Standard fight rules that card text and the engine refer to. */
export const BASE_RULES = {
  /** Base damage per matched card in Adventure Mode (plain 3-card Set = 6 base dmg) */
  cardBasePoints: 2,
  rainbowMultiplier: 1,
  coinCardChance: 0.1,
  coinCardValue: 3,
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
 * Shading Surge (Worlds 3-5). Four traits all the time was too much to hold in
 * your head, so the board plays on three traits with every card solid, and
 * shading only switches on for a short, high-stakes window: for 15 seconds,
 * shading joins the rule and every Set gains +12 flat base damage and ×1.8 in
 * the multiplier chain.
 *
 * Damage equation (every Set, Surge or not):
 *   TOTAL = (card points + sum of all flat bonuses + Synergy hooks) × (product of all multipliers)
 * During a Shading Surge, +12 joins the additive base and ×1.8 multiplies cleanly
 * alongside Rainbow, Holo, Parry, Stagger, Active Evolutions, and Next-Set boosts.
 */
export const SURGE_RULES = {
  /** Shading off (every card solid) */
  calmMs: 45000,
  /** Shading on */
  surgeMs: 15000,
  /** Set multiplier applied during the surge (joins all other multipliers in BASE × MULT) */
  multiplier: 1.8,
  /** Flat base damage added to every Set scored during a Shading Surge */
  flatBonus: 12,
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
  curseMs: 10000,
  curseMultiplier: 1.35,
  /** Thorn Bush: how long before a thorn card costs a heart */
  thornMs: 15000,
  /** Thorn Bush: extra time per trait beyond 3 (a Set takes longer to find with more traits) */
  thornMsPerExtraTrait: 5000,
  /** Thorn Bush: thorn cards on the board at once */
  thornCards: 1,
  /** Rust: Sets a card sits through before it turns golden, and the coins a golden card pays */
  rustSets: 6,
  rustCoins: 8,
  /** Long Fuse: fuse length, the window at the end that pays, and how many burnt-out duds may sit on the board */
  fuseMs: 20000,
  fuseHotMs: 5000,
  fuseDuds: 3,
  /** Ice Block: Sets it takes to thaw */
  iceSets: 5,
  /** Tightrope: what a Set away from your last one is multiplied by */
  offRopeMultiplier: 0.7,
  /** Hot Potato: how often it jumps, and the extra hearts a mistake costs while you hold it */
  potatoMs: 10000,
  /** Hot Potato: however much it has grown, it never jumps faster than this */
  potatoMinMs: 4000,
  potatoHearts: 1,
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
  /** World 2 (no automatic stuck-hints after 1-4; manual hints arrive at 2-4) */
  secondWorld: [] as readonly number[],
} as const;
