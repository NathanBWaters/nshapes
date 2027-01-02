/**
 * Boots Summit Peak (`/dev/lab`) at any moment of a real climb, for looking at a screen and for
 * motion captures. A simple bot plays every floor and shops with the real engine, so the items,
 * damage graphs and receipts on screen are ones the game really produced.
 */
import { itemScene, type SceneRef } from '@/lab/itemScene';
import { allSets } from '@/utils/setMath';
import {
  advanceAfterLabFloorWin, buyLabShopOffer, continueLabEndless, createLabRunForFighter, LAB_FINAL_FLOOR, resolveLabMatch, startLabFloor,
} from '@/lab/engine';
import { COOP_PLAYER_PALETTE } from '@/coop/protocol';
import { LAB_ALIEN_POOL, LAB_PEAK_BOSSES } from '@/lab/catalog';
import type { CrewClimber } from '@/lab/crewStory';
import { DEMO_LESSONS, startDemo, turnDemoPage, type DemoState } from '@/lab/demo';
import { loadSummitProgress, resetSummitProgress, unlockWholeSummit, winSummit } from '@/lab/progress';
import type { LabDifficultyId, LabFightState, LabRunState } from '@/lab/types';
import type { Card, CharacterName } from '@/types';

export type LabBootView = 'fight' | 'win' | 'foe' | 'shop' | 'evo' | 'victory' | 'defeat' | 'demo';
/** Every badge a card can carry, on every card, on a board of any size: the worst case for reading the shapes. */
const crowdBoard = (fight: LabFightState, size: number, counts: boolean): LabFightState => {
  const board = Array.from({ length: size }, (_, i) => {
    const base = fight.board[i % fight.board.length];
    return {
      ...base, id: `crowd-${i}`, isWild: false,
      number: (counts ? (i % 3) + 1 : 1) as 1 | 2 | 3,
      holo: true, bonusMoney: 4 + i, bonusPoints: 6 + i * 7, health: 2, marked: true, ...(i % 4 === 0 ? { bounty: 35 } : i % 4 === 1 ? { isMirrorSplitter: true, marked: false, holo: false, bonusMoney: 0 } : {}),
    };
  });
  return {
    ...fight, board, hiddenChestSlot: 1, connections: [],
    slotPower: fight.slotPower.map((_, i) => 4 + i * 6),
    activeAttributes: counts ? ['shape', 'color', 'number', 'shading'] : ['shape', 'color'],
  };
};

/** One card in each state a Summit card can be in, the rest plain. */
const STATE_CARDS: readonly Partial<Card>[] = [
  {}, { bonusPoints: 12 }, { bonusMoney: 6 }, { holo: true }, { marked: true, magnet: true }, { chest: 9, bonusMoney: 3 },
  { health: 2, bounty: 35 }, { isWild: true, holo: true }, { goldenEgg: true }, { frozen: 3 }, { twinOf: 'state-0' }, { holo: true, marked: true, bonusPoints: 40, bonusMoney: 12, health: 2 },
];
const statesBoard = (fight: LabFightState): LabFightState => ({
  ...fight, hiddenChestSlot: null, connections: [], slotPower: STATE_CARDS.map(() => 0),
  board: STATE_CARDS.map((state, i) => {
    const { shape, color, number, shading } = fight.board[i % fight.board.length];
    return { id: `state-${i}`, shape, color, number, shading, selected: false, ...state };
  }),
});

export interface LabBootState { run: LabRunState; fight: LabFightState | null; demo?: DemoState; crew?: CrewClimber[]; screen?: 'win' | 'foe' }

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

/** `floor` is the floor you are on (fight, defeat) or about to climb to (win, foe, shop, evo). */
export const bootLabState = (view: LabBootView, opts: { fighter: CharacterName; seed: number; floor?: number; crowd?: number; crowdCounts?: boolean; states?: boolean; difficulty?: LabDifficultyId; unlock?: 'all' | 'none'; lesson?: string; against?: string; item?: string }): LabBootState => {
  // The fight that an item's page shows, at the moment its Set is made.
  const scene = view === 'fight' && opts.item ? itemScene(opts.item as SceneRef) : null;
  if (scene) return { run: scene.run, fight: { ...scene.before, status: 'playing' } };
  if (view === 'demo') {
    let at = startDemo(opts.seed);
    for (let i = DEMO_LESSONS.findIndex(l => l.id === opts.lesson); i > 0; i--) at = turnDemoPage(at.demo, at.run, at.fight);
    return at;
  }
  if (opts.unlock === 'all') unlockWholeSummit();
  if (opts.unlock === 'none') resetSummitProgress();
  const target = view === 'victory' ? LAB_FINAL_FLOOR + 1 : Math.max(view === 'fight' || view === 'defeat' ? 1 : 2, opts.floor ?? 4);
  let run = createLabRunForFighter(opts.fighter, opts.seed, { difficulty: opts.difficulty, unlockedItems: loadSummitProgress().items });
  if (opts.against) {
    const foe = [...LAB_ALIEN_POOL, ...LAB_PEAK_BOSSES].find(f => f.slug === opts.against || f.abilityId === opts.against);
    if (foe) run = { ...run, floorEnemySlugs: { ...run.floorEnemySlugs, [target]: foe.slug }, selectedBossSlug: foe.slug };
  }
  let fight: LabFightState | null = null;
  while (run.floor < target) {
    if (run.phase === 'victory') {
      if (view === 'victory') break;
      run = continueLabEndless(run);
      if (run.floor < target) run = buyWhatFits(run);
      continue;
    }
    const played = playFloor(run, run.floor > LAB_FINAL_FLOOR ? 3 : MAX_MATCHES_PER_FLOOR);
    fight = { ...played.fight, foeHp: 0, status: 'won' };
    // A chest found on the way is the player's to open, not the bot's.
    run = advanceAfterLabFloorWin({ ...played.run, pendingTreasure: null }, fight);
    if (run.phase === 'victory' && view !== 'victory' && target > LAB_FINAL_FLOOR) {
      run = continueLabEndless(run);
    }
    if (run.phase === 'shop' && run.floor < target) run = buyWhatFits(run);
  }
  if (view === 'victory') { winSummit(run); return { run, fight }; }
  if (view === 'shop' || view === 'win' || view === 'foe') return { run: { ...run, freeEvoTokens: 0 }, fight: null, ...(view === 'shop' ? null : { screen: view }) };
  if (view === 'evo') return { run: { ...run, freeEvoTokens: Math.max(1, run.freeEvoTokens) }, fight: null };
  // A fight in progress has a foe that stands: a strong build needs fewer Sets to get there.
  let sets = 4, live = playFloor(run, sets);
  while (sets > 0 && live.fight.status !== 'playing') live = playFloor(run, --sets);
  if (view === 'defeat') {
    return {
      run: { ...live.run, hearts: 0, pendingTreasure: null, phase: 'defeat', lastFloorHistory: live.fight.matchHistory, lastFloorNumber: live.fight.floor },
      fight: { ...live.fight, status: 'lost' },
    };
  }
  const fightNow: LabFightState = { ...live.fight, status: 'playing' };
  // Every item that is about a spot, and every spot used: the tabs over the cards are as full as they can get.
  if (opts.crowd) {
    const spots = Array.from({ length: opts.crowd }, (_, i) => i);
    const run: LabRunState = { ...live.run, pendingTreasure: null, relics: [...new Set([...live.run.relics, 'hot-spot', 'bingo-card', 'living-mountain'])], weapons: [...live.run.weapons, 'mirror-shard'] };
    return { run, fight: { ...crowdBoard(fightNow, opts.crowd, opts.crowdCounts ?? true), lastMatchedSlots: spots, bingoStampedSlots: spots } };
  }
  return { run: { ...live.run, pendingTreasure: null }, fight: opts.states ? statesBoard(fightNow) : fightNow };
};

/** A team for the end of a climb: you, and friends whose climbs a bot played with other heroes. */
const FRIENDS: readonly [string, CharacterName][] = [['Mia', 'Panda'], ['Leo', 'Axolotl'], ['Sam', 'March Hare'], ['Ada', 'Emperor Penguin'], ['Kai', 'Monkey'], ['Zoe', 'Corgi'], ['Ben', 'Sleepy Sloth']];
export const bootLabCrew = (run: LabRunState, size: number): CrewClimber[] => [
  { id: 'you', name: 'Nico', hero: run.fighter, isLocal: true, color: COOP_PLAYER_PALETTE[0], stats: { ...run.stats, coinsEarned: run.attrs.totalCoinsEarned } },
  ...FRIENDS.slice(0, Math.max(0, size - 1)).map(([name, hero], i) => {
    const theirs = bootLabState('defeat', { fighter: hero, seed: run.seed + i + 1, floor: 6 }).run;
    return { id: `friend-${i}`, name, hero, isLocal: false, color: COOP_PLAYER_PALETTE[(i + 1) % COOP_PLAYER_PALETTE.length], stats: { ...theirs.stats, coinsEarned: theirs.attrs.totalCoinsEarned } };
  }),
];
