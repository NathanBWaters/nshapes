import type { IconName } from './components/Icon';
import type { CanonicalFighterName } from './utils/fighterRoster';

export type Shape = 'oval' | 'squiggle' | 'diamond';
export type Color = 'red' | 'green' | 'purple';
export type Number = 1 | 2 | 3;
export type Shading = 'solid' | 'striped' | 'open';
export type Background = 'white' | 'beige' | 'charcoal';
export type AttributeName = 'shape' | 'color' | 'number' | 'shading' | 'background';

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

  health?: number; // Default: 1; > 1 means Sticky (survives match and decrements)
  bonusMoney?: number;
  /** Bonus damage this card adds when matched */
  bonusPoints?: number;
  /** Holo card: hits harder when matched */
  holo?: boolean;
  /** Marked by an item */
  marked?: boolean;

  /** Bonus damage dealt when this armored card is finally broken (Piñata) */
  bounty?: number;
  /** Wild Card: counts as whatever value completes a Set with any two other cards */
  isWild?: boolean;
  /** Magnet: this card is marked; a Set that includes it hits harder */
  magnet?: boolean;
  /** Twin Seed: id of this card's identical twin on the board */
  twinOf?: string;
  /** Visible but unmatchable (frozen) */
  locked?: boolean;
  /** Ice Block: Sets left until it thaws; `thawed` once it has */
  frozen?: number;
  thawed?: boolean;
  /** Greedy Chest: damage the chest holds */
  chest?: number;
  /** Golden Goose: fragile Golden Egg resting on this card (avoid matching it to hatch Holo/Gold cards) */
  goldenEgg?: boolean;
}

export type CharacterName = CanonicalFighterName;

export interface Character {
  name: CharacterName;
  icon: IconName;
}
