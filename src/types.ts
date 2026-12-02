import type { IconName } from './components/Icon';
import type { EffectCaps } from './game/effectCaps';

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

// =============================================================================
// CONNECTOR WEAPON SYSTEM
// =============================================================================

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
  health?: number; // Default: 1
  /** True after a Sticky card absorbs its resisting hit(s) and is now on its final breaking hit */
  wasSticky?: boolean;
  lootBox?: boolean;
  bonusMoney?: number;
  bonusPoints?: number;
  /** Extra damage from a board-wide boost (War Drum, Corgi). Not a power card: power-card effects ignore it. */
  charge?: number;
  /** Adventure Holographic card: +4 base damage & +0.20× additive mult when matched, feeds `holo` Synergy node */
  holo?: boolean;
  /** Generic Synergy mark placed by weapons, evolutions, or rules (feeds `marks` Synergy node) */
  marked?: boolean;
  bomb?: boolean;
  bombTimer?: number;
  healing?: boolean;
  spikes?: boolean;
  clover?: boolean;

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

  // Adventure Mode weapon evolution catalyst (at most 1 on screen at a time)
  hasEvolutionItem?: boolean; // Hidden evolution catalyst tucked behind this card
  evolutionReady?: boolean;   // Whether a weapon evolution recipe is currently primed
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
  /** Leaves the board only on its next match (a chained card matched alone, a fresh Tar Pit card) */
  stay?: boolean;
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
}

// Rewards revealed when a card is matched
export interface CardReward {
  cardId: string;
  points?: number;
  money?: number;
  experience?: number;
  healing?: number;
  hint?: number;
  lootBox?: boolean;
  item?: string; // Future: item name/id
  timeBonus?: number; // Seconds to add to timer
  boardGrowth?: number; // Cards to add to board
  // Weapon effect types for visual distinction
  effectType?: 'explosion' | 'laser' | 'fire' | 'grace' | 'ricochet' | 'connected';
}

export type CharacterName =
  'Orange Tabby' | 'Sly Fox' | 'Corgi' | 'Emperor Penguin' |
  'Axolotl' | 'Panda';

export type WeaponRarity = 'common' | 'rare' | 'epic' | 'legendary';

// Bridge effect trigger types - when X happens, there's a chance to trigger Y
export type BridgeTriggerType =
  | 'onHeal'           // When player heals
  | 'onExplosion'      // When explosion destroys cards
  | 'onTimeGain'       // When time is gained
  | 'onDestruction'    // When any card is destroyed (fire, laser, explosion)
  | 'onEcho'           // When echo triggers
  | 'onCoinGain'       // When coins are gained
  | 'onXPGain'         // When XP is gained
  | 'onGraceUse'       // When grace prevents health loss
  | 'onHintUse'        // When hint is used
  | 'onHealthLoss';    // When player loses health

// Bridge effect result types - what happens when triggered
export type BridgeEffectType =
  | 'gainGrace'        // Gain grace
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
  specialEffect?: 'explosive' | 'autoHint' | 'enhancedHint' | 'boardGrowth' | 'fire' | 'graceGain' | 'healing' | 'hintGain' | 'xpGain' | 'coinGain' | 'timeGain' | 'laser' | 'ricochet' | 'echo' | 'chainReaction' | 'bridge' | 'challengeLegendary' | 'connector' | 'revengeLinker' | 'webWeaver' | 'echoChamber' | 'sympatheticFlames' | 'neuralNetwork';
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
  experience: number; // Total accumulated experience points
  experienceGainPercent: number;
  luck: number;
  scavengingPercent: number;
  health: number;
  maxHealth: number;
  fieldSize: number;
  freeRerolls: number;
  drawIncrease: number;
  explosion: number;
  damage: number;
  damagePercent: number;
  maxTimeIncrease: number;
  timeWarpPercent: number;
  matchHints: number;
  matchPossibilityHints: number;
  matchIntervalHintPercent: number;
  dodgeAttackBackPercent: number;
  dodgeAttackBackAmount: number;
  graces: number;
  maxGraces: number; // Maximum graces player can hold
  bombTimer: number;
  additionalPoints: number;
  timeFreezePercent: number;
  hints: number; // Number of hints available for finding valid sets
  maxHints: number; // Maximum hints player can hold

  // New weapon effect stats
  explosionChance: number;      // % to explode adjacent cards on match
  /** Adventure: extra damage per card destroyed by a blast, laser, ricochet or burn (on top of its base collateral) */
  explosionDamage: number;
  laserDamage: number;
  ricochetDamage: number;
  burnDamage: number;
  autoHintChance: number;       // % for auto-hint to trigger each interval
  autoHintInterval: number;     // ms between auto-hint checks (default 10000)
  boardGrowthChance: number;    // % for board to grow on match
  boardGrowthAmount: number;    // how many cards to add when board grows
  fireSpreadChance: number;     // % for fire to start on adjacent cards
  graceGainChance: number;      // % to gain grace on match
  healingChance: number;        // % to heal on match
  hintGainChance: number;       // % to gain hint on match
  xpGainChance: number;         // % to gain +1 XP on match
  coinGainChance: number;       // % to gain +1 coin on match
  timeGainChance: number;       // % to gain time on match
  timeGainAmount: number;       // seconds gained when timeGain triggers
  timeGainTriggerCap: number;   // Max time gains per round (default 5)
  laserChance: number;          // % for laser to fire on match
  startingTime: number;         // additional starting time in seconds
  ricochetChance: number;       // % for initial ricochet on match
  ricochetChainChance: number;  // % for each ricochet to chain again
  enhancedHintChance: number;   // % chance for autohint to show 2 cards instead of 1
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
