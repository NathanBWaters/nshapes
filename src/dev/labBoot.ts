/**
 * Boots Summit Peak (`/dev/lab`) at any moment of a real climb, for looking at a screen and for
 * motion captures. A simple bot plays every floor and shops with the real engine, so the items,
 * damage graphs and receipts on screen are ones the game really produced.
 */
import { allSets } from '@/adventure/engine/sets';
import {
  advanceAfterLabFloorWin, buyLabShopOffer, createLabRunForFighter, LAB_FINAL_FLOOR, resolveLabMatch, startLabFloor,
} from '@/lab/engine';
import type { LabFightState, LabRunState } from '@/lab/types';
import type { CharacterName } from '@/types';

export type LabBootView = 'fight' | 'shop' | 'evo' | 'victory' | 'defeat';
/** Every badge a card can carry, on every card, on a board of any size: the worst case for reading the shapes. */
const crowdBoard = (fight: LabFightState, size: number, counts: boolean): LabFightState => {
  const board = Array.from({ length: size }, (_, i) => {
    const base = fight.board[i % fight.board.length];
    return {
      ...base, id: `crowd-${i}`, isWild: false, isDud: false, isFaceDown: false,
      number: (counts ? (i % 3) + 1 : 1) as 1 | 2 | 3,
      holo: true, bonusMoney: 4 + i, bonusPoints: 6 + i * 7, health: 2, marked: true, ...(i % 4 === 0 ? { bounty: 35 } : {}),
    };
  });
  return {
    ...fight, board, hiddenChestSlot: 1, connections: [],
    slotPower: fight.slotPower.map((_, i) => 4 + i * 6),
    activeAttributes: counts ? ['shape', 'color', 'number', 'shading'] : ['shape', 'color'],
  };
};

export interface LabBootState { run: LabRunState; fight: LabFightState | null }

const MAX_MATCHES_PER_FLOOR = 60;

const playFloor = (start: LabRunState, stopAfter = MAX_MATCHES_PER_FLOOR): { run: LabRunState; fight: LabFightState } => {
  let { run, fight } = startLabFloor(start);
  for (let i = 0; i < stopAfter && fight.status === 'playing'; i++) {
    const set = allSets(fight.board, fight.activeAttributes)[0];
    if (!set) break;
    const res = resolveLabMatch(run, fight, set);
    run = res.run;
    fight = res.fight;
  }
  return { run, fight };
};

const buyWhatFits = (run: LabRunState): LabRunState =>
  (run.shop?.offers ?? []).reduce((acc, _, i) => buyLabShopOffer(acc, i), run);

/** `floor` is the floor you are on (fight, defeat) or about to climb to (shop, evo). */
export const bootLabState = (view: LabBootView, opts: { fighter: CharacterName; seed: number; floor?: number; crowd?: number; crowdCounts?: boolean }): LabBootState => {
  const target = view === 'victory' ? LAB_FINAL_FLOOR + 1 : Math.max(view === 'shop' || view === 'evo' ? 2 : 1, opts.floor ?? 4);
  let run = createLabRunForFighter(opts.fighter, opts.seed);
  let fight: LabFightState | null = null;
  while (run.phase !== 'victory' && run.floor < target) {
    const played = playFloor(run);
    fight = { ...played.fight, foeHp: 0, status: 'won' };
    // A chest found on the way is the player's to open, not the bot's.
    run = advanceAfterLabFloorWin({ ...played.run, pendingTreasure: null }, fight);
    if (run.phase === 'shop' && run.floor < target) run = buyWhatFits(run);
  }
  if (view === 'victory') return { run, fight };
  if (view === 'shop') return { run: { ...run, freeEvoTokens: 0 }, fight: null };
  if (view === 'evo') return { run: { ...run, freeEvoTokens: Math.max(1, run.freeEvoTokens) }, fight: null };
  const live = playFloor(run, 4);
  if (view === 'defeat') {
    return {
      run: { ...live.run, hearts: 0, pendingTreasure: null, phase: 'defeat', lastFloorHistory: live.fight.matchHistory, lastFloorNumber: live.fight.floor },
      fight: { ...live.fight, status: 'lost' },
    };
  }
  const fightNow: LabFightState = { ...live.fight, status: 'playing' };
  return { run: { ...live.run, pendingTreasure: null }, fight: opts.crowd ? crowdBoard(fightNow, opts.crowd, opts.crowdCounts ?? true) : fightNow };
};
