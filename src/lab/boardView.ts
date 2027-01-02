/**
 * A fight as the board shows it: everything that `LabBoard.tsx` draws on the cards and the spots.
 *
 * Everything in it is a plain value or comes from the fight as it is: nothing new is made while the clock ticks, so the
 * board is only drawn again when something on it has changed.
 */
import type { GameBoardProps } from '@/components/GameBoard';
import {
  centerSlotForBoard,
  getLabWeaponEvoBranch,
  getLabWeaponLevel,
  hasLabWeapon,
  labWeaponCount,
  LAB_GRID_COLS,
  relicCount,
  type LabFightRuntimeState,
  type LabRunRuntimeState,
} from './engine';
import { HERO_CAIRN_SLOT } from './heroNumbers';
import { atLv, WEAPON_UPGRADES } from './weaponUpgrades';
import type { LabCard, LabFightState, LabRunState } from './types';

export type BoardView = Pick<GameBoardProps,
  | 'cards' | 'columns' | 'activeAttributes' | 'connections' | 'linkMaxHops' | 'lethalTrap' | 'slotPower' | 'slotStamps' | 'cairnSlot' | 'oiledSlots' | 'gleamSlot' | 'mirrorSeamActive'
  | 'hotSlot' | 'againSlots' | 'usedSlots' | 'showBestSpot' | 'treeSets' | 'eggStoredStep'>;

/** Three things make a board. The rest is there once a fight is. */
export type LaidOut = Pick<LabFightState, 'board' | 'activeAttributes' | 'slotPower'>
  & Partial<Pick<LabFightState, 'connections' | 'boardSlotStamps' | 'cairnSlot' | 'oiledSlots' | 'lastMatchedSlots' | 'bingoStampedSlots' | 'hiddenChestSlot'>>;

/** One stripped copy per board, so the same board never makes new cards twice. */
const oilFreeBoards = new WeakMap<readonly LabCard[], LabCard[]>();

/**
 * Pure Optics Rig switches Fire off, so Oil a deck card already carries (a Clone Mirror copy, say) can never burn: the
 * board does not show it. Powder Mines keep their picture.
 */
const withoutOilStamps = (board: LabCard[]): LabCard[] => {
  if (!board.some(c => c.stamps?.includes('oil'))) return board;
  const known = oilFreeBoards.get(board);
  if (known) return known;
  const out = board.map(c => (c.stamps?.includes('oil') ? { ...c, stamps: c.stamps.filter(st => st !== 'oil') } : c));
  oilFreeBoards.set(board, out);
  return out;
};

export const boardViewOf = (run: LabRunState, fight: LaidOut): BoardView => {
  const gleam = fight.board.findIndex(c => Boolean(c.isGleam || c.isGleamCard));
  const dareRt = (fight as Partial<LabFightRuntimeState>).dareRuntime ?? (run as Partial<LabRunRuntimeState>).dareRuntime;
  const lethal = dareRt?.lethalTrap ?? null;
  const pureOptics = relicCount(run, 'pure-optics-rig') > 0;
  return {
    cards: pureOptics ? withoutOilStamps(fight.board) : fight.board,
    columns: LAB_GRID_COLS,
    activeAttributes: fight.activeAttributes,
    connections: fight.connections,
    linkMaxHops: getLabWeaponEvoBranch(run, 'link-stone') === 'A' ? 2 : 1,
    lethalTrap: lethal ? { slot: lethal.slot, cardId: lethal.cardId, kind: lethal.dareId } : null,
    slotPower: fight.slotPower,
    slotStamps: fight.boardSlotStamps,
    cairnSlot: fight.cairnSlot ?? (run.fighter === 'Cairn Turtle' ? (run.cairnSlot ?? HERO_CAIRN_SLOT) : null),
    oiledSlots: pureOptics ? undefined : fight.oiledSlots,
    gleamSlot: gleam >= 0 ? gleam : null,
    mirrorSeamActive: run.fighter === 'Monkey' || Boolean(run.mirrorBoard) || relicCount(run, 'top-banana') > 0,
    // The spots that an item you own waits for. Nobody who does not own it sees them.
    hotSlot: relicCount(run, 'hot-spot') > 0 ? centerSlotForBoard(fight.board.length) : null,
    againSlots: labWeaponCount(run, 'mirror-shard') > 0 || relicCount(run, 'union-ironwood-grove') > 0 ? fight.lastMatchedSlots : undefined,
    usedSlots: relicCount(run, 'bingo-card') + labWeaponCount(run, 'bingo-card') > 0 ? fight.bingoStampedSlots : undefined,
    showBestSpot: relicCount(run, 'living-mountain') > 0,
    treeSets: getLabWeaponEvoBranch(run, 'bonsai-sapling') === 'A' ? 2 : 3,
    eggStoredStep:
      hasLabWeapon(run, 'golden-goose') && getLabWeaponEvoBranch(run, 'golden-goose') === 'B'
        ? atLv(WEAPON_UPGRADES['golden-goose'].evoBStoreDmg, getLabWeaponLevel(run, 'golden-goose'))
        : 0,
  };
};
