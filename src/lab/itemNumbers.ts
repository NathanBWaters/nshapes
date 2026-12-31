/**
 * Numbers that an item's card says and the engine pays. Both read them here, so a card cannot promise one thing and do
 * another. What a card costs is in `prices.ts`.
 */
export const ITEM = {
  /** Unique Catalyst: Blast damage for the climb, for every all-different Set. */
  uniqueCatalyst: { blastPct: 40 },
  /** Money Cannon: a shot for every so many coins earned in a fight. */
  moneyCannon: { coins: 15, damage: 60 },
  fiveStar: { inARow: 3, damagePct: 60 },
  chameleon: { inARow: 4, damagePct: 100 },
  jackpotCrown: { pctPer10Luck: 10 },
  chromaSupernova: { shots: 3 },
  boltSurge: { pct: 5 },
  chainReaction: { echoPct: 4 },
  pinballBumper: { bouncePct: 20, coins: 6 },
  slimDeck: { pctPerCard: 12 },
  uniquePurist: { pct: 250 },
  /** Harvest Scythe: how many times things you grew pay. */
  harvestScythe: { times: 5 },
  /** Shrapnel Loom: two cards are linked for every so many blasted. */
  shrapnelLoom: { cards: 2 },
  volatileTethers: { echoPct: 100 },
  gildedDeck: { pctPerCard: 3 },
  /** Falling Tiles A: damage for each row a card falls, and coins on every card that fell. */
  avalancheDrop: { damage: 24, coins: 4 },
  /** Bonsai Sapling B: the grown tree, matched once. */
  worldTree: { damagePct: 50, coins: 40 },
  bloodPact: { damagePct: 10, critPct: 5 },
  mirrorMint: { coins: 15, holo: 3 },
  smeltHammer: { damage: 600, coins: 50 },
  /** Tile Anvil: damage on one place of the board, for the climb. */
  tileAnvil: { damage: 50 },
} as const;
