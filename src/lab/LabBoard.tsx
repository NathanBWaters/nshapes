/**
 * The board of Summit Peak, and the only one. The fight plays on it, the page about an item shows its demo on it
 * (`LabItemDemo.tsx`), and a stamp is put on a spot of it (`LabBoardForgeModal.tsx`). What is drawn on a card or a spot is
 * decided in here (`boardView.ts`, `cardMarks.ts`), never by whoever shows the board: so a change to it is seen everywhere.
 *
 * Nobody else in `src/lab` may use `GameBoard` directly (`__tests__/cardMarks.test.tsx`).
 */
import React from 'react';
import GameBoard, { type GameBoardProps } from '@/components/GameBoard';
import { boardViewOf, type BoardView, type LaidOut } from './boardView';
import { LAB_GRID_COLS } from './engine';
import { LabBoardOverlay, LabHiddenChestUnderlay } from './LabChainOverlay';
import type { ChainStep, LabRunState } from './types';

/** How the board is used: taps, what is picked, where its cards are. */
type BoardUse = Omit<GameBoardProps, keyof BoardView>;

export interface LabBoardProps extends BoardUse {
  run: LabRunState;
  /** The fight, or as much of one as there is. */
  fight: LaidOut;
  /** The beat of a Match's chain that is on now: its cards light up. */
  step?: ChainStep | null;
  stepDurationMs?: number;
  /** The cards of a beat stay lit until the next one, where it is read and not played. */
  stepStays?: boolean;
}

export const LabBoard: React.FC<LabBoardProps> = ({ run, fight, step = null, stepDurationMs, stepStays, ...use }) => (
  <>
    <LabHiddenChestUnderlay boardLength={fight.board.length} columns={LAB_GRID_COLS} hiddenChestSlot={fight.hiddenChestSlot ?? null} />
    <GameBoard {...boardViewOf(run, fight)} {...use} />
    <LabBoardOverlay boardLength={fight.board.length} slotPower={fight.slotPower} columns={LAB_GRID_COLS} activeStep={step}
      hiddenChestSlot={fight.hiddenChestSlot} hideSlotPowerBadges stepDurationMs={stepDurationMs} marksStay={stepStays} />
  </>
);
