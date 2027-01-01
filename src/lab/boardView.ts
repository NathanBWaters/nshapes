/**
 * A fight as the board shows it: everything that `LabBoard.tsx` draws on the cards and the spots.
 *
 * Everything in it is a plain value or comes from the fight as it is: nothing new is made while the clock ticks, so the
 * board is only drawn again when something on it has changed.
 */
import type { GameBoardProps } from '@/components/GameBoard';
import { centerSlotForBoard, getLabWeaponEvoBranch, labWeaponCount, LAB_GRID_COLS, relicCount } from './engine';
import { HERO_CAIRN_SLOT } from './heroNumbers';
import type { LabFightState, LabRunState } from './types';

export type BoardView = Pick<GameBoardProps,
  | 'cards' | 'columns' | 'activeAttributes' | 'connections' | 'slotPower' | 'slotStamps' | 'cairnSlot' | 'oiledSlots' | 'gleamSlot' | 'mirrorSeamActive'
  | 'hotSlot' | 'againSlots' | 'usedSlots' | 'showBestSpot' | 'treeSets'>;

/** Three things make a board. The rest is there once a fight is. */
export type LaidOut = Pick<LabFightState, 'board' | 'activeAttributes' | 'slotPower'>
  & Partial<Pick<LabFightState, 'connections' | 'boardSlotStamps' | 'cairnSlot' | 'oiledSlots' | 'lastMatchedSlots' | 'bingoStampedSlots' | 'hiddenChestSlot'>>;

export const boardViewOf = (run: LabRunState, fight: LaidOut): BoardView => {
  const gleam = fight.board.findIndex(c => Boolean(c.isGleam || c.isGleamCard));
  return {
    cards: fight.board,
    columns: LAB_GRID_COLS,
    activeAttributes: fight.activeAttributes,
    connections: fight.connections,
    slotPower: fight.slotPower,
    slotStamps: fight.boardSlotStamps,
    cairnSlot: fight.cairnSlot ?? (run.fighter === 'Cairn Turtle' ? (run.cairnSlot ?? HERO_CAIRN_SLOT) : null),
    oiledSlots: fight.oiledSlots,
    gleamSlot: gleam >= 0 ? gleam : null,
    mirrorSeamActive: run.fighter === 'Monkey' || Boolean(run.mirrorBoard),
    // The spots that an item you own waits for. Nobody who does not own it sees them.
    hotSlot: relicCount(run, 'hot-spot') > 0 ? centerSlotForBoard(fight.board.length) : null,
    againSlots: labWeaponCount(run, 'mirror-shard') > 0 ? fight.lastMatchedSlots : undefined,
    usedSlots: relicCount(run, 'bingo-card') + labWeaponCount(run, 'bingo-card') > 0 ? fight.bingoStampedSlots : undefined,
    showBestSpot: relicCount(run, 'living-mountain') > 0,
    treeSets: getLabWeaponEvoBranch(run, 'bonsai-sapling') === 'A' ? 2 : 3,
  };
};
