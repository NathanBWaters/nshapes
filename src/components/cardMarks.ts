/**
 * What can lie on a card, and on a spot of the board: ONE picture and ONE name for each, wherever it is shown. The badge
 * on the card (`Card.tsx`), the tab over a spot (`GameBoard.tsx`), the words that explain it (`itemBullets.ts`), the
 * picture of the item that puts it there (`catalog.ts`) and the page about that item (`LabItemDemo.tsx`) have to agree:
 * a player finds what an item did by looking for its picture. `__tests__/cardMarks.test.tsx` lets the engine play every
 * item and fails when it puts something on a card that is not drawn.
 */
import type { BoardSlotStamp, CardStamp } from '@/lab/types';
import type { VisualCard } from './Card';
import type { IconName } from './Icon';

export type CardMarkId =
  | 'oil' | 'mine' | 'mirror' | 'prism' | 'copy' | 'clock'
  | 'replay' | 'target' | 'sticky' | 'glass' | 'steel' | 'gold' | 'holo' | 'wild' | 'twin'
  | 'pinata' | 'chest' | 'egg' | 'tree' | 'nest' | 'chrysalis' | 'coins'
  | 'golden_ball' | 'cursed_chest' | 'bombed_chest' | 'lethal_guillotine' | 'lethal_clockwork' | 'trap_bomb' | 'trap_spike';

export interface MarkLook { icon: IconName; bg: string; border: string; ink: string }
export interface CardMark extends MarkLook {
  /** As the item's card calls it. */
  name: string;
  /** The name in a sentence: "a Mirror". */
  one: string;
  on: (card: VisualCard) => boolean;
}

const stamped = (stamp: CardStamp) => (c: VisualCard): boolean => Boolean(c.stamps?.includes(stamp));

export const CARD_MARKS: Readonly<Record<CardMarkId, CardMark>> = {
  oil: { name: 'Oil', one: 'Oil', icon: 'trioevo/oil-spill', bg: '#FDE68A', border: '#92400E', ink: '#78350F', on: stamped('oil') },
  mine: { name: 'Mine', one: 'a Mine', icon: 'trioevo/proximity-mine', bg: '#FED7AA', border: '#C2410C', ink: '#9A3412', on: stamped('powder') },
  // The glass is pale, so it stands on the blue of a Laser.
  mirror: { name: 'Mirror', one: 'a Mirror', icon: 'lorc/mirror-mirror', bg: '#0369A1', border: '#BAE6FD', ink: '#FFFFFF', on: c => Boolean(c.isMirrorSplitter) },
  prism: { name: 'Prism', one: 'a Prism', icon: 'delapouite/prism', bg: '#E0F2FE', border: '#0369A1', ink: '#075985', on: stamped('prism') },
  copy: { name: 'Copy mark', one: 'a Copy mark', icon: 'lorc/body-swapping', bg: '#4338CA', border: '#C7D2FE', ink: '#FFFFFF', on: stamped('mirror') },
  clock: { name: 'Clock', one: 'a Clock', icon: 'lorc/hourglass', bg: '#ECFEFF', border: '#0E7490', ink: '#155E75', on: stamped('time_crystal') },
  replay: { name: 'Replay', one: 'a Replay', icon: 'lorc/cycle', bg: '#EEF2FF', border: '#4F46E5', ink: '#312E81', on: c => (c.retriggerCount ?? 0) > 0 || stamped('retrigger')(c) },
  target: { name: 'Marked', one: 'a Mark', icon: 'lorc/archery-target', bg: '#C93B36', border: '#FECACA', ink: '#FFFFFF', on: c => Boolean(c.marked || c.magnet) },
  sticky: { name: 'Sticky', one: 'a Sticky card', icon: 'trioevo/honey-drop', bg: '#FEF3C7', border: '#D97706', ink: '#78350F', on: c => !c.orchardKind && !c.goldenEgg && !(c.bounty ?? 0) && ((c.stickyCharges ?? c.health ?? 1) > 1 || c.stickyCharges === 1 || (c.stickyCharges === undefined && c.health === undefined && Boolean(c.stamps?.includes('sticky')))) },
  glass: { name: 'Glass', one: 'a Glass card', icon: 'lorc/crystal-shine', bg: '#CCFBF1', border: '#0F766E', ink: '#115E59', on: c => c.material === 'glass' },
  steel: { name: 'Steel', one: 'a Steel card', icon: 'lorc/anvil', bg: '#CBD5E1', border: '#475569', ink: '#1E293B', on: c => c.material === 'steel' },
  gold: { name: 'Gold', one: 'a Gold card', icon: 'delapouite/two-coins', bg: '#B45309', border: '#FDE68A', ink: '#FFFBEB', on: c => c.material === 'gold' },
  holo: { name: 'Holo', one: 'a Holo card', icon: 'delapouite/sparkles', bg: '#6D28D9', border: '#DDD6FE', ink: '#FFFFFF', on: c => Boolean(c.holo) },
  wild: { name: 'Wild', one: 'a Wild card', icon: 'delapouite/card-joker', bg: '#EDE9FE', border: '#7C3AED', ink: '#4C1D95', on: c => Boolean(c.isWild || c.wildMask) },
  twin: { name: 'Twin', one: 'a Twin', icon: 'trioevo/twin-seed', bg: '#F3E8FF', border: '#A855F7', ink: '#6B21A8', on: c => Boolean(c.twinOf) },
  pinata: { name: 'Piñata', one: 'the Piñata', icon: 'delapouite/pinata', bg: '#FFF4DC', border: '#C98A2B', ink: '#8C4B2B', on: c => (c.bounty ?? 0) > 0 },
  chest: { name: 'Chest', one: 'the Chest', icon: 'delapouite/mimic-chest', bg: '#FEF9C3', border: '#CA8A04', ink: '#854D0E', on: c => c.orchardKind === 'greedy_chest' },
  egg: { name: 'Egg', one: 'the Egg', icon: 'delapouite/golden-egg', bg: '#FEF9C3', border: '#CA8A04', ink: '#854D0E', on: c => Boolean(c.goldenEgg) || c.orchardKind === 'golden_egg' },
  tree: { name: 'Tree', one: 'the tree', icon: 'lorc/sprout', bg: '#DCFCE7', border: '#15803D', ink: '#166534', on: c => c.orchardKind === 'bonsai' },
  nest: { name: 'Nest', one: 'the Nest', icon: 'trioevo/piggy-nest', bg: '#FEF9C3', border: '#CA8A04', ink: '#854D0E', on: c => c.orchardKind === 'piggy_nest' },
  chrysalis: { name: 'Chrysalis', one: 'a Chrysalis', icon: 'lorc/floating-crystal', bg: '#EDE9FE', border: '#7C3AED', ink: '#6D28D9', on: c => c.orchardKind === 'chrysalis' },
  coins: { name: 'Coins', one: 'a coin card', icon: 'delapouite/two-coins', bg: '#FEF08A', border: '#CA8A04', ink: '#713F12', on: c => (c.bonusMoney ?? 0) > 0 },
  // Note: `delapouite/sitting-dog` maps to `assets/papercraft/passives/fetch.webp` (the painted Golden Fetch Ball sticker).
  golden_ball: { name: 'Golden Ball', one: 'the Golden Ball', icon: 'delapouite/sitting-dog', bg: '#FEF08A', border: '#CA8A04', ink: '#92400E', on: c => Boolean(c.isGoldenBall) },
  cursed_chest: { name: 'Cursed Chest', one: 'a Cursed Chest', icon: 'lorc/locked-chest', bg: '#B42318', border: '#FECACA', ink: '#FFFFFF', on: c => Boolean(c.isCursedChest) },
  bombed_chest: { name: 'Bombed Chest', one: 'the Bombed Chest', icon: 'lorc/locked-chest', bg: '#B42318', border: '#FECACA', ink: '#FFFFFF', on: c => Boolean(c.isBombedChest) },
  lethal_guillotine: { name: 'Guillotine Trap', one: 'the deadly Guillotine Trap', icon: 'lorc/guillotine', bg: '#450A0A', border: '#FDE047', ink: '#FEF08A', on: c => c.lethalTrapKind === 'guillotine_crown' },
  lethal_clockwork: { name: 'Clockwork Trap', one: 'the deadly Clockwork Trap', icon: 'lorc/time-trap', bg: '#450A0A', border: '#FDE047', ink: '#FEF08A', on: c => c.lethalTrapKind === 'clockwork_snare' },
  trap_bomb: { name: 'Timed Trap', one: 'the Trap', icon: 'delapouite/time-dynamite', bg: '#B42318', border: '#FECACA', ink: '#FFFFFF', on: c => Boolean(c.isTrapBomb) && !c.isBombedChest && !c.lethalTrapKind },
  trap_spike: { name: 'Spike Trap', one: 'a Spike Trap', icon: 'lorc/claw-slashes', bg: '#FEE2E2', border: '#DC2626', ink: '#991B1B', on: c => Boolean(c.isTrapSpike) },
};
export const CARD_MARK_IDS = Object.keys(CARD_MARKS) as CardMarkId[];

/** The ones drawn as a picture alone, in the order they take their place. */
export type PictureMarkId = 'oil' | 'mine' | 'mirror' | 'prism' | 'copy' | 'clock';
const PICTURE_MARKS: readonly PictureMarkId[] = ['oil', 'mine', 'mirror', 'prism', 'copy', 'clock'];
export const pictureMarksOf = (card: VisualCard, isOiled = false): PictureMarkId[] =>
  PICTURE_MARKS.filter(id => CARD_MARKS[id].on(card) || (id === 'oil' && isOiled));

/** What a stamp of the engine is called here. */
export const STAMP_MARK = { oil: 'oil', powder: 'mine', prism: 'prism', mirror: 'copy', time_crystal: 'clock' } as const satisfies Record<Exclude<CardStamp, 'sticky' | 'retrigger'>, PictureMarkId>;

/** What makes a spot of the board matter to an item, apart from its damage. */
export type SpotMarkId = 'again' | 'hot' | 'used' | 'best';
export interface SpotMark extends MarkLook {
  /** Written on the tab while the spot has no number of its own. A used spot is a red dot, as on a bingo card. */
  label: string;
  /** Said by the page about the item, and by a screen reader. */
  says: string;
}
export const SPOT_MARKS: Readonly<Record<SpotMarkId, SpotMark>> = {
  hot: { label: 'Hot', says: 'This is the middle spot', icon: 'lorc/anvil', bg: '#FFEDD5', border: '#C2410C', ink: '#9A3412' },
  again: { label: 'Again', says: 'Your last Match was here', icon: 'lorc/return-arrow', bg: '#FEF3C7', border: '#B45309', ink: '#78350F' },
  best: { label: '', says: 'This is your strongest spot', icon: 'lorc/turtle', bg: '#DCFCE7', border: '#15803D', ink: '#166534' },
  used: { label: '', says: 'You used this spot before', icon: 'delapouite/bingo', bg: '#FFF7F5', border: '#DC2626', ink: '#991B1B' },
};
/** What the page about an item can point at besides: a line between two cards, a strong spot, a card power bonus, a spot with a stamp, a hidden chest, a larger/smaller board, or a mirror seam. */
export const LINK_LOOK: MarkLook = { icon: 'lorc/linked-rings', bg: '#CCFBF1', border: '#0F766E', ink: '#115E59' };
export const POWER_LOOK: MarkLook = { icon: 'lorc/anvil', bg: '#EDE9FE', border: '#6D28D9', ink: '#4C1D95' };
export const CARD_POWER_LOOK: MarkLook = { icon: 'lorc/fist', bg: '#FFEDD5', border: '#EA580C', ink: '#9A3412' };
export const HIDDEN_CHEST_LOOK: MarkLook = { icon: 'lorc/locked-chest', bg: '#FEF08A', border: '#B45309', ink: '#78350F' };
export const BOARD_LOOK: MarkLook = { icon: 'delapouite/card-exchange', bg: '#E0F2FE', border: '#0369A1', ink: '#075985' };
export const MIRROR_SEAM_LOOK: MarkLook = { icon: 'lorc/mirror-mirror', bg: '#EDE9FE', border: '#6D28D9', ink: '#4C1D95' };
/** The picture that leads a tab when a spot matters for more than one reason. */
export const SPOT_MARK_ORDER: readonly SpotMarkId[] = ['hot', 'again', 'best', 'used'];

/** Stamped onto a spot for good. */
export const SPOT_STAMPS: Readonly<Record<Exclude<BoardSlotStamp, 'none'>, MarkLook & { label: string }>> = {
  cairn: { icon: 'delapouite/keystone-crown', label: 'Cairn', bg: '#EFE5CF', border: '#92400E', ink: '#78350F' },
  echo_well: { icon: 'lorc/cycle', label: 'Replay', bg: '#EEF2FF', border: '#4F46E5', ink: '#312E81' },
};
