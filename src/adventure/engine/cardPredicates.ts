/**
 * Canonical card-state predicates — single source of truth across engine, rules,
 * evolutions, fight log, spotlights, card morphs, and UI.
 *
 * Pure functions over `Card` and `BountyState` with zero circular dependencies.
 */
import type { AttributeName, Card } from '@/types';
import type { GearState } from '../types';

export type BountyState = NonNullable<GearState['bounty']>;

export type MarkFlavor =
  | 'mark'
  | 'magnet'
  | 'pinata'
  | 'wanted'
  | 'chest'
  | 'hot'
  | 'doubler';

/** Hard ceiling on total Marks a single card can hold at once. */
export const MAX_CARD_MARKS = 5;

const cardAttrValue = (c: Card, attr: AttributeName): string | number =>
  attr === 'background' ? (c.background ?? 'white') : c[attr];

/** True when `c` matches the active Bounty Poster ("Wanted") trait value. */
export function isCardWanted(c: Card, bounty?: BountyState | null): boolean {
  if (!bounty || c.isWild) return false;
  const val = cardAttrValue(c, bounty.attribute);
  return val === bounty.value || String(val) === String(bounty.value);
}

/** Explicit stackable Marks stamped directly onto `c` (`0..MAX_CARD_MARKS`). */
export function cardExplicitMarks(c: Card): number {
  const explicit = Math.max(0, Math.min(MAX_CARD_MARKS, Math.round(c.marks ?? 0)));
  if (explicit > 0) return explicit;
  return c.marked || c.magnet ? 1 : 0;
}

/** Marks contributed by other Mark-bearing mechanics on `c` (Wanted, Piñata, Chest, Hot Potato, lifted Curse). */
export function cardSpecialMarkBonus(c: Card, bounty?: BountyState | null): number {
  let extra = 0;
  if (isCardWanted(c, bounty)) extra += 1;
  if ((c.bounty ?? 0) > 0) extra += 1;
  if (c.chest !== undefined) extra += 1;
  if (c.hot) extra += 1;
  if (c.doubler) extra += 1;
  return extra;
}

/** Total effective Marks on `c` across explicit Marks and special Mark sources (capped at `MAX_CARD_MARKS = 5`). */
export function cardMarkCount(c: Card, bounty?: BountyState | null): number {
  return Math.min(MAX_CARD_MARKS, cardExplicitMarks(c) + cardSpecialMarkBonus(c, bounty));
}

/**
 * Canonical Mark predicate: every target-card mechanic is a Mark.
 *  - Stackable Marker / Generic Marks (`c.marks` / `c.marked`, up to 5 per card)
 *  - Legacy Magnet Mark (`c.magnet`)
 *  - Piñata Mark (`(c.bounty ?? 0) > 0`, paired with Sticky)
 *  - Wanted Poster Mark (`isCardWanted(c, bounty)`)
 *  - Greedy Chest Mark (`c.chest !== undefined`)
 *  - Hot Potato Mark (`c.hot`)
 *  - Lifted Cursed Idol Mark (`c.doubler`)
 */
export function isCardMarked(c: Card, bounty?: BountyState | null): boolean {
  return cardMarkCount(c, bounty) > 0;
}

/**
 * Highest-priority visual Mark flavor for unified single-chip rendering.
 * Priority: pinata > chest > hot > magnet (legacy) > wanted > doubler > mark.
 */
export function primaryMarkFlavor(c: Card, bounty?: BountyState | null): MarkFlavor | null {
  if ((c.bounty ?? 0) > 0) return 'pinata';
  if (c.chest !== undefined) return 'chest';
  if (c.hot) return 'hot';
  if (c.magnet) return 'magnet';
  if (isCardWanted(c, bounty)) return 'wanted';
  if (c.doubler) return 'doubler';
  if (c.marked || (c.marks ?? 0) > 0) return 'mark';
  return null;
}

/** True if the card will resist clearing and stay on the board when hit or matched right now. */
export function isCardSticky(c: Card): boolean {
  return Boolean((c.health ?? 1) > 1);
}

/** True if the card is on its final breaking hit after previously sticking. */
export function isCardCrackedSticky(c: Card): boolean {
  return Boolean(c.wasSticky && !isCardSticky(c));
}

/**
 * True if the card belongs to the Sticky family (either resisting right now OR
 * cracking on its final breaking hit).
 */
export function isCardStickyOrCracked(c: Card): boolean {
  return isCardSticky(c) || isCardCrackedSticky(c);
}

/**
 * Canonical Hazard predicate.
 * Deliberately excludes friendly Fog Lantern face-down cards (`fogFlipAt !== undefined`)
 * so Cleanse effects never wipe Fog Lantern's bonus points.
 */
export function isCardHazard(c: Card): boolean {
  return Boolean(
    c.isDud ||
    (c.isFaceDown && c.fogFlipAt === undefined) ||
    c.locked ||
    c.hasBomb ||
    c.hasCountdown ||
    c.snare ||
    c.thornAt !== undefined ||
    c.fuseAt !== undefined ||
    c.fuseDud ||
    c.cursedUntil !== undefined ||
    (c.frozen ?? 0) > 0
  );
}

/**
 * Strip all Hazard fields cleanly while preserving friendly Fog Lantern state
 * (`fogFlipAt` / `fogBonus` + its face-down state) and beneficial flags.
 */
export function cleanseHazardCard(c: Card): Card {
  const isFriendlyFog = Boolean(c.isFaceDown && c.fogFlipAt !== undefined);
  return {
    ...c,
    isDud: false,
    ashSetsLeft: undefined,
    ashUntil: undefined,
    ...(isFriendlyFog ? {} : { isFaceDown: false }),
    locked: false,
    cursedUntil: undefined,
    frozen: undefined,
    hasBomb: false,
    bombTimer: undefined,
    hasCountdown: false,
    countdownTimer: undefined,
    snare: undefined,
    thornAt: undefined,
    fuseAt: undefined,
    fuseHot: false,
    fuseDud: false,
  };
}
