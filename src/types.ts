import type { IconName } from './components/Icon';
import type { EffectCaps } from './game/effectCaps';
import type { CanonicalFighterName } from './utils/fighterRoster';

export type { EffectCaps };

export type Shape = 'oval' | 'squiggle' | 'diamond';
export type Color = 'red' | 'green' | 'purple';
export type Number = 1 | 2 | 3;
export type Shading = 'solid' | 'striped' | 'open';
export type Background = 'white' | 'beige' | 'charcoal';
export type AttributeName = 'shape' | 'color' | 'number' | 'shading' | 'background';

// Attribute progression of the legacy run. Only 'medium' is ever started now;
// 'easy'/'hard' can still arrive in saved games written by older versions.
export type AdventureDifficulty = 'easy' | 'medium' | 'hard';

// Game mode and Free Play difficulty selection
export type GameMode = 'adventure' | 'free_play';
export type FreePlayDifficulty = 'easy' | 'medium' | 'hard' | 'omega';

// CONNECTOR WEAPON SYSTEM

/**
 * Connection between two board positions.
 * Connections persist on POSITIONS, not cards.
 * When a card at a connected position is destroyed, the card at the linked position is also destroyed.
 */
export interface BoardConnection {
  id: string;
  positionA: number; // Board index
  positionB: number; // Board index
  createdAt: number; // Timestamp
  /** Provenance sourceRef of what forged this Link (e.g. `weapon:connector`, `evo:...`, `scaling_passive:...`). Zero gameplay side effects. */
  createdBy?: string;
}

export interface Card {
  id: string;
  shape: Shape;
  color: Color;
  number: Number;
  shading: Shading;
  background?: Background;
  selected: boolean;
  isHint?: boolean;

  // Field card modifiers
  health?: number; // Default: 1; > 1 means Sticky (survives match and decrements)
  /** True after a Sticky card absorbs its resisting hit(s) and is now on its final breaking hit */
  wasSticky?: boolean;
  bonusMoney?: number;
  /** Canonical Card Power (temporary bonus damage on this card, cleared when matched/destroyed) */
  bonusPoints?: number;
  /** Provenance breakdown of `bonusPoints` by sourceRef (e.g. `'natural'`, `'weapon:...'`, `'evo:...'`, `'scaling_passive:...'`). Zero gameplay side effects. */
  powerBySource?: Record<string, number>;
  /** Adventure Holographic card: +4 base damage & +0.20× additive mult when matched, feeds `holo` Synergy node */
  holo?: boolean;
  /** Provenance sourceRef of what turned this card Holo (`'natural'`, `'weapon:...'`, `'evo:...'`, etc.). Zero gameplay side effects. */
  holoBy?: string;
  /** Generic Synergy mark placed by weapons, evolutions, or rules (feeds `marks` Synergy node) */
  marked?: boolean;
  /** Stackable Marks stamped directly onto this card (1–5, capped at `MAX_CARD_MARKS = 5`). */
  marks?: number;
  /** Provenance sourceRef of what Marked this card (`'weapon:...'`, `'evo:...'`, etc.). Zero gameplay side effects. */
  markedBy?: string;
  /** Seconds remaining on bomb (unified with `countdownTimer`, always in seconds) */
  bombTimer?: number;

  // New weapon effect states
  onFire?: boolean;         // Card is burning
  fireStartTime?: number;   // Timestamp when fire started (for 15s burn timer)

  // Enemy system card states
  isDud?: boolean;          // Card cannot be selected or matched (white/blank visual)
  isFaceDown?: boolean;     // Card shows back side, cannot be selected until flipped
  wasOriginallyFaceDown?: boolean; // Tracks if card was face-down when round started (for test tracking)
  hasCountdown?: boolean;   // Card has countdown timer that damages player when expired
  countdownTimer?: number;  // Seconds remaining on countdown
  hasBomb?: boolean;        // Card has bomb that explodes if not matched in time

  /** Adventure snare trap: matching this card hurts; matching the neighbour it points at defuses it */
  snare?: 'up' | 'down' | 'left' | 'right';
  /** Bonus damage dealt when this armored card is finally broken (Piñata) */
  bounty?: number;
  /** Wild Card: counts as whatever value completes a Set with any two other cards */
  isWild?: boolean;
  /** Magnet: this card is marked; a Set that includes it hits harder */
  magnet?: boolean;
  /** Twin Seed: id of this card's identical twin on the board */
  twinOf?: string;
  /** Fog Lantern: fight time (ms) at which this face-down card flips up, and the damage it gains when it does */
  fogFlipAt?: number;
  fogBonus?: number;
  /** Visible but unmatchable (cursed or frozen) */
  locked?: boolean;
  /** Cursed Idol: fight time (ms) at which the curse lifts; then ×2 or the curse moves on */
  cursedUntil?: number;
  /** Cursed Idol: a Set that includes this card deals ×2 */
  doubler?: boolean;
  /** Chain Gang: id of the card this one is chained to */
  shackle?: string;
  /** Thorn Bush: fight time (ms) at which the thorns cost a heart */
  thornAt?: number;
  /** Rust: Sets this card has sat through (each takes 1 damage off it); `rusted` once it has turned golden */
  rust?: number;
  rusted?: boolean;
  /** Tar Pit: in the sticky row; 1 = needs two matches, 2 = one more */
  tar?: 1 | 2;
  /** Decoy: id of the card this one nearly copies (never shown) */
  decoyOf?: string;
  /** Long Fuse: fight time (ms) at which the card burns out; `fuseHot` in its last seconds; `fuseDud` once burnt */
  fuseAt?: number;
  fuseHot?: boolean;
  fuseDud?: boolean;
  /** Ice Block: Sets left until it thaws; `thawed` once it has */
  frozen?: number;
  thawed?: boolean;
  /** Greedy Chest: damage the chest holds */
  chest?: number;
  /** Hot Potato: the hot card */
  hot?: boolean;
  /** Cairn Turtle: statue tier (1–4; Tiers 1–2 stay Sticky health=2, Capstone T3/T4 health=1 wasSticky=true) */
  cairnTier?: 1 | 2 | 3 | 4;
  /** Cairn Turtle: remaining manual Sets without matching this Cairn before it crumbles */
  cairnErosion?: number;
  /** Cinder Drake: fight elapsedMs timestamp when live Ember expires into Ash Dud (never leaves onFire=true!) */
  emberUntil?: number;
  /** Cinder Drake: untimed/move-limited parity (2 = Smoldering, 1 = White-Hot, 0 = Ash) */
  emberSetsLeft?: number;
  /** Temporary Ash/Rubble Dud remaining manual Sets before clearing (capped at 2 live duds) */
  ashSetsLeft?: number;
  /** Fight elapsedMs timestamp at which a temporary Ash/Rubble Dud auto-clears */
  ashUntil?: number;
  /** Mimic Octopus: selectable blind-memory shell (stays selectable, unlike enemy isFaceDown!) */
  veiled?: boolean;
  /** Mimic Octopus: fight elapsedMs until a newly dealt preview flips veiled, or an X-ray peek hides again */
  veiledFlashUntilMs?: number;
  /** Giant Card: true on the top-left anchor card spanning a merged 2×2 block */
  isGiant?: boolean;
  /** Giant Card: board slot indices covered by this 2×2 merged block */
  giantFootprint?: number[];
  /** Giant Card: set on the 3 covered shadow slots pointing at the anchor card's id (unselectable) */
  giantHostId?: string;
  /** Golden Goose: fragile Golden Egg resting on this card (avoid matching it to hatch Holo/Gold cards) */
  goldenEgg?: boolean;
  /** Keystone Crown: live count of valid Sets this crowned hub card belongs to (zero bonus damage) */
  keystoneCount?: number;
}

// Rewards revealed when a card is matched
export interface CardReward {
  cardId: string;
  points?: number;
  money?: number;
  healing?: number;
  hint?: number;
  lootBox?: boolean;
  item?: string; // Future: item name/id
  timeBonus?: number; // Seconds to add to timer
  boardGrowth?: number; // Cards to add to board
  // Weapon effect types for visual distinction
  effectType?: 'explosion' | 'laser' | 'fire' | 'ricochet' | 'connected';
}

export type CharacterName = CanonicalFighterName;

export type WeaponRarity = 'common' | 'rare' | 'epic' | 'legendary';

// Bridge effect trigger types - when X happens, there's a chance to trigger Y
export type BridgeTriggerType =
  | 'onExplosion'      // When explosion destroys cards
  | 'onTimeGain'       // When time is gained
  | 'onDestruction'    // When any card is destroyed (fire, laser, explosion)
  | 'onEcho'           // When echo triggers
  | 'onCoinGain'       // When coins are gained
  | 'onHealthLoss';    // When player loses health

// Bridge effect result types - what happens when triggered
export type BridgeEffectType =
  | 'triggerEcho'      // Trigger echo match
  | 'heal'             // Heal HP
  | 'fireCard'         // Set random card on fire
  | 'gainHint'         // Gain hint
  | 'gainCoin'         // Gain coins
  | 'triggerLaser'     // Fire a laser
  | 'explosion';       // Trigger explosion

export interface BridgeEffect {
  trigger: BridgeTriggerType;
  chance: number;        // Percentage (0-100)
  effect: BridgeEffectType;
  amount?: number;       // Amount for effects that need it (heal, coins, etc.)
}

export interface Weapon {
  id: string; // Unique identifier for stacking
  name: string;
  rarity: WeaponRarity;
  level: number; // Base weapons are 1; adventure evolutions are 4
  description: string; // Technical description with percentages
  shortDescription: string; // 3-8 word summary shown in lists
  flavorText?: string; // Longer fun description for weapon guide
  price: number;
  effects: Partial<PlayerStats>;
  specialEffect?: 'explosive' | 'boardGrowth' | 'fire' | 'healing' | 'hintGain' | 'coinGain' | 'timeGain' | 'laser' | 'ricochet' | 'echo' | 'chainReaction' | 'bridge' | 'challengeLegendary' | 'connector' | 'revengeLinker' | 'webWeaver' | 'echoChamber' | 'sympatheticFlames' | 'neuralNetwork';
  /**
   * Flat gain per level above 1 for each number in `effects` (Adventure: levels
   * are found as star and bounty rewards). `bridgeChance` raises
   * `bridgeEffect.chance`. Workshop tuning then multiplies the levelled numbers
   * (adventure/data/weaponStats.ts).
   */
  perLevel?: Partial<PlayerStats> & { bridgeChance?: number };
  bridgeEffect?: BridgeEffect; // Cross-system trigger: when X happens, Y% chance to cause Z
  icon?: IconName; // Icon path like "delapouite/bamboo" - must be in ICON_REGISTRY
  maxCount?: number; // Maximum number of this weapon that can be owned (e.g., 1 for unique legendaries)
}

export interface Character {
  name: CharacterName;
  description: string;
  startingWeapons: string[]; // Weapon names; initializePlayer throws if one is not in WEAPONS
  baseStats: Partial<PlayerStats>;
  icon?: IconName; // Icon path like "lorc/cat" - must be in ICON_REGISTRY
}

export interface PlayerStats {
  level: number;
  money: number;
  luck: number;
  health: number;
  maxHealth: number;
  fieldSize: number;
  freeRerolls: number;
  explosion: number;
  damage: number;
  bombTimer: number;
  hints: number; // Number of hints available for finding valid sets
  maxHints: number; // Maximum hints player can hold

  // New weapon effect stats
  explosionChance: number;      // % to explode adjacent cards on match
  /** Adventure: extra damage per card destroyed by a blast, laser, ricochet or burn (on top of its base collateral) */
  explosionDamage: number;
  laserDamage: number;
  ricochetDamage: number;
  burnDamage: number;
  boardGrowthChance: number;    // % for board to grow on match
  boardGrowthAmount: number;    // how many cards to add when board grows
  fireSpreadChance: number;     // % for fire to start on adjacent cards
  healingChance: number;        // % to heal on match
  hintGainChance: number;       // % to gain hint on match
  coinGainChance: number;       // % to gain +1 coin on match
  timeGainChance: number;       // % to gain time on match
  timeGainAmount: number;       // seconds gained when timeGain triggers
  timeGainTriggerCap: number;   // Max time gains per round (default 5)
  laserChance: number;          // % for laser to fire on match
  startingTime: number;         // additional starting time in seconds
  ricochetChance: number;       // % for initial ricochet on match
  ricochetChainChance: number;  // % for each ricochet to chain again
  echoChance: number;           // % chance to auto-match another set on player match
  chainReactionChance: number;  // % chance for echo to trigger twice (2 additional matches)

  // Connector weapon stats
  connectionChance: number;     // % chance to create a connection on match
  startingConnections: number;  // Number of connections to start each round with
  echoTimeBonusPerLink: number; // Seconds gained per linked destruction
  linkedFireMultiplier: number; // Fire spread multiplier for connected positions
  bonusConnectionChance: number; // % chance to create bonus connection when creating one

  // Effect cap system - the player's cap for each effect type (the defaults in game/effectCaps.ts)
  effectCaps?: EffectCaps;
}

export interface Player {
  id: string;
  username: string;
  character: Character;
  stats: PlayerStats;
  weapons: Weapon[];
}
