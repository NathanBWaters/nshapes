/**
 * Trick weapons: weapons with something to hunt for or keep up, and a little
 * state of their own (data/adventureWeapons.ts, "Trick weapons").
 *
 * Their numbers arrive as modifiers (rules/types.ts `Modifiers`), so a trick
 * is "on" while its number is above zero, whoever brings it (the weapon, an
 * Understudy copying it, one day an evolution). Their state is `RunState.gear`
 * plus a few card flags (`magnet`, `twinOf`, `isWild`, `fogFlipAt`).
 *
 *   Marker            leaves random Marks (up to 5/card); pays per Mark matched and scales off Marks matched
 *   Bounty Poster     a wanted trait value; every wanted card matched hits harder and counts as a Mark
 *   Mirror Shard      a Set that reuses a slot of your last Set hits harder
 *   Odd One Out       Sets with exactly one trait different (or one the same)
 *   Devil's Bargain   one heart fewer, damage for every missing heart
 *   Snowball          starts at 0 and scales infinitely per clean Set; a mistake resets it to 0
 *   Collector's Album one "all the same but X" Set per trait, then a big hit
 *   Glass Sword       big damage until a mistake or a slow Set shatters it
 *   Twin Seed         matching a card destroys its twin for damage
 *   Fog Lantern       face-down cards that flip up stronger (dealt in fight.ts)
 *   Wild Card         a card that completes any Set (dealt in fight.ts)
 *   Cursed Idol       cursed cards can't be matched; then ×2, or the curse moves on
 *   Chain Gang        two chained cards pay when matched together
 *   Thorn Bush        thorn cards pay if matched before they bite
 *   Rust              cards lose damage as they sit, then turn golden
 *   Tar Pit           a sticky row: two matches per card, and every match pays
 *   Decoy             an unmarked near-copy pays when matched with its original
 *   Long Fuse         fused cards pay in their last seconds and burn out as duds
 *   Ice Block         one frozen card thaws after 7 Sets into a big hit
 *   Greedy Chest      a chest that grows every Set you leave it; a mistake drops it back to its floor (what a new chest holds)
 *   Tightrope         Sets that touch your last Set pay; others deal half
 *   Hot Potato        a hot card that jumps around; mistakes cost extra while it is out
 *
 * Whatever a trick does to the board, `syncGear` keeps a Set on it (ensureSet).
 */
import type { AttributeName, Card, Color, Shape } from '@/types';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import type { EventPlace, FightLogMathItem, GearState } from '../types';
import type { Area, TrickKind } from '../rules/types';
import { BASE_RULES, rollCoinCardValue, TRICK_RULES } from '../data/rules';
import { getAdjacentIndices } from '@/utils/weaponEffects';
import {
  addCardPower, addCoins, addConnection, addHints, addShields, areaIndices, bumpSynergy, clearCardLocks, dealDamage, destroyCards,
  effectiveLinkDamageMult, emit, empowerBoard, empowerSlotsByIndices, enqueue, foeMultiplier, GRID_COLS, growBoard, heal, hurt,
  igniteCards, isCardEmber, liftFogSlots, markCards, mods, notifyEvoEvent, recycle, reflashVeiledShells, shrinkBoard, signalGrowth, sortBoardNeatly,
  stampCardHolo, stampCardMarked, syncLiveSynergy, touchable, updateCards, wipeBoard, type Draft,
} from './fight';
import { effectiveWeaponIdAt } from './sources';
import { cardMarkCount, isCardSticky, isCardWanted } from './cardPredicates';
import { arePositionsConnected } from '@/utils/connectionUtils';
import { allSets, canMatchLockedCurse, differingAttributes, hasAnySet, isSelectable } from './sets';

/** Traits the Collector's Album has a page for (background is a board dressing, not a page) */
const ALBUM_TRAITS: readonly AttributeName[] = ['shape', 'color', 'number', 'shading'];
export const albumTraits = (attributes: readonly AttributeName[]): AttributeName[] => attributes.filter(a => ALBUM_TRAITS.includes(a));
/** Mini-stamp bonus damage for each intermediate Collector's Album page filled */
export const ALBUM_PAGE_BONUS = 6;

const albumPagesFor = (d: Draft): AttributeName[] =>
  d.gear.albumPages ?? albumTraits(d.surge ? d.level.rules.attributes : d.attributes);

export const BOUNTY_CARDS = TRICK_RULES.bountyCards;

export const initGear = (): GearState => ({
  bounty: null,
  markerSeeded: false,
  lastSetSlots: [],
  snowball: 0,
  album: [],
  albumPages: undefined,
  glassBroken: false,
  glassSinceMs: 0,
  glassReforgeStreak: 0,
  tarRow: null,
  potatoAtMs: 0,
  mirrorMemory: [],
  glassSparesUsed: 0,
  rustGoldStamped: {},
  pendulumSide: null,
  pendulumSwings: 0,
  bingoStamps: [],
  bingoCount: 0,
  compactorBaseline: undefined,
  lastMatchColors: undefined,
  lastMatchShapes: undefined,
  gooseBroken: false,
});

// ─── Pure Grid Geometry Helpers (shared with bot.ts, UI & tests) ────────────

/** Card Lasso & Long Shot: bounding rectangle formed by the matched slots (skipping Giant shadow slots). */
export const boundingBoxSlots = (
  slots: readonly number[],
  board: readonly Card[]
): { rectSlots: number[]; extraSlots: number[] } => {
  if (slots.length === 0 || board.length === 0) return { rectSlots: [], extraSlots: [] };
  let minR = Infinity;
  let maxR = -1;
  let minC = Infinity;
  let maxC = -1;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    if (s < 0 || s >= board.length) continue;
    const r = Math.floor(s / GRID_COLS);
    const c = s % GRID_COLS;
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    if (c < minC) minC = c;
    if (c > maxC) maxC = c;
  }
  if (maxR < 0) return { rectSlots: [], extraSlots: [] };
  const matchedSet = new Set(slots);
  const rectSlots: number[] = [];
  const extraSlots: number[] = [];
  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      const idx = r * GRID_COLS + c;
      if (idx >= board.length) continue;
      if (board[idx]?.giantHostId) continue;
      rectSlots.push(idx);
      if (!matchedSet.has(idx)) extraSlots.push(idx);
    }
  }
  return { rectSlots, extraSlots };
};

/** Bowling Ball: detect a 3-in-line STRIKE or 2-in-line Spare down a row or column. */
export const bowlingLine = (
  slots: readonly number[],
  board: readonly Card[]
): { kind: 'strike' | 'spare'; lineSlots: number[]; extraSlots: number[] } | null => {
  const n = board.length;
  if (slots.length < 2 || n === 0) return null;
  const rows = slots.map(s => Math.floor(s / GRID_COLS));
  const cols = slots.map(s => s % GRID_COLS);
  const matchedSet = new Set(slots);
  const totalRows = Math.ceil(n / GRID_COLS);

  const slotsInRow = (r: number) => {
    const out: number[] = [];
    for (let c = 0; c < GRID_COLS; c++) {
      const idx = r * GRID_COLS + c;
      if (idx < n && !board[idx]?.giantHostId) out.push(idx);
    }
    return out;
  };
  const slotsInCol = (c: number) => {
    const out: number[] = [];
    for (let r = 0; r < totalRows; r++) {
      const idx = r * GRID_COLS + c;
      if (idx < n && !board[idx]?.giantHostId) out.push(idx);
    }
    return out;
  };

  if (slots.length === 3 && rows[0] === rows[1] && rows[1] === rows[2]) {
    const lineSlots = slotsInRow(rows[0]);
    return { kind: 'strike', lineSlots, extraSlots: lineSlots.filter(i => !matchedSet.has(i)) };
  }
  if (slots.length === 3 && cols[0] === cols[1] && cols[1] === cols[2]) {
    const lineSlots = slotsInCol(cols[0]);
    return { kind: 'strike', lineSlots, extraSlots: lineSlots.filter(i => !matchedSet.has(i)) };
  }

  let best: { kind: 'spare'; lineSlots: number[]; extraSlots: number[] } | null = null;
  const consider = (lineSlots: number[]) => {
    const extraSlots = lineSlots.filter(i => !matchedSet.has(i));
    if (extraSlots.length === 0) return;
    if (!best || extraSlots.length > best.extraSlots.length) {
      best = { kind: 'spare', lineSlots, extraSlots };
    }
  };
  const colCounts = new Map<number, number>();
  const rowCounts = new Map<number, number>();
  for (let i = 0; i < slots.length; i++) {
    colCounts.set(cols[i], (colCounts.get(cols[i]) ?? 0) + 1);
    rowCounts.set(rows[i], (rowCounts.get(rows[i]) ?? 0) + 1);
  }
  for (const [c, cnt] of colCounts) if (cnt >= 2) consider(slotsInCol(c));
  for (const [r, cnt] of rowCounts) if (cnt >= 2) consider(slotsInRow(r));
  return best;
};

/** Board Pendulum: returns 'top' if all slots lie in the top half, 'bottom' if in the bottom half, else null. */
export const pendulumHalfOf = (
  slots: readonly number[],
  boardLen: number,
  prefer?: 'top' | 'bottom' | null
): 'top' | 'bottom' | null => {
  if (slots.length === 0 || boardLen < 6) return null;
  const rows = Math.max(2, Math.ceil(boardLen / GRID_COLS));
  const topMaxRow = Math.ceil(rows / 2) - 1;
  const botMinRow = Math.floor(rows / 2);
  let allTop = true;
  let allBot = true;
  for (let i = 0; i < slots.length; i++) {
    const r = Math.floor(slots[i] / GRID_COLS);
    if (r > topMaxRow) allTop = false;
    if (r < botMinRow) allBot = false;
  }
  if (allTop && allBot) return prefer ?? 'top';
  if (allTop) return 'top';
  if (allBot) return 'bottom';
  return null;
};

/** Slots in a Pendulum half (used by UI highlight & bot). */
export const pendulumHalfSlots = (half: 'top' | 'bottom', boardLen: number): number[] => {
  if (boardLen < 6) return [];
  const rows = Math.max(2, Math.ceil(boardLen / GRID_COLS));
  const topMaxRow = Math.ceil(rows / 2) - 1;
  const botMinRow = Math.floor(rows / 2);
  const out: number[] = [];
  for (let i = 0; i < boardLen; i++) {
    const r = Math.floor(i / GRID_COLS);
    if (half === 'top' ? r <= topMaxRow : r >= botMinRow) out.push(i);
  }
  return out;
};

/** Long Shot: true when NO two matched slots touch orthogonally. */
export const areSlotsNonTouching = (slots: readonly number[], boardLen: number): boolean => {
  if (slots.length < 2) return false;
  for (let i = 0; i < slots.length; i++) {
    const adj = getAdjacentIndices(slots[i], boardLen);
    for (let j = i + 1; j < slots.length; j++) {
      if (adj.includes(slots[j])) return false;
    }
  }
  return true;
};

/** Neat Freak: true when all 3 matched slots form one connected orthogonal cluster (row, col, or L-shape). */
export const areSlotsCluster = (slots: readonly number[], boardLen: number): boolean => {
  if (slots.length !== 3) return false;
  const [a, b, c] = slots;
  const ab = getAdjacentIndices(a, boardLen).includes(b);
  const ac = getAdjacentIndices(a, boardLen).includes(c);
  const bc = getAdjacentIndices(b, boardLen).includes(c);
  return (ab ? 1 : 0) + (ac ? 1 : 0) + (bc ? 1 : 0) >= 2;
};

/** Bingo Card: every completed 3-card row, full column, or 3-card diagonal among stamped slots. */
export const completedBingoLines = (stamps: ReadonlySet<number>, boardLen: number): number[][] => {
  if (stamps.size < 3 || boardLen < 3) return [];
  const rows = Math.ceil(boardLen / GRID_COLS);
  const lines: number[][] = [];
  // Horizontal rows
  for (let r = 0; r < rows; r++) {
    const rowSlots: number[] = [];
    for (let c = 0; c < GRID_COLS; c++) {
      const idx = r * GRID_COLS + c;
      if (idx < boardLen) rowSlots.push(idx);
    }
    if (rowSlots.length === GRID_COLS && rowSlots.every(s => stamps.has(s))) lines.push(rowSlots);
  }
  // Vertical columns (all rows in that column, min 2 rows)
  if (rows >= 2) {
    for (let c = 0; c < GRID_COLS; c++) {
      const colSlots: number[] = [];
      for (let r = 0; r < rows; r++) {
        const idx = r * GRID_COLS + c;
        if (idx < boardLen) colSlots.push(idx);
      }
      if (colSlots.length >= 2 && colSlots.every(s => stamps.has(s))) lines.push(colSlots);
    }
  }
  // 3-card diagonals (starting at any row r with r + 2 < rows)
  for (let r = 0; r + 2 < rows; r++) {
    const main = [r * GRID_COLS, (r + 1) * GRID_COLS + 1, (r + 2) * GRID_COLS + 2];
    if (main.every(s => s < boardLen && stamps.has(s))) lines.push(main);
    const anti = [r * GRID_COLS + 2, (r + 1) * GRID_COLS + 1, (r + 2) * GRID_COLS];
    if (anti.every(s => s < boardLen && stamps.has(s))) lines.push(anti);
  }
  return lines;
};

/** Keystone Crown: counts how many live valid Sets each card belongs to. */
export const computeKeystoneCounts = (
  board: readonly Card[],
  attrs: AttributeName[],
  allowLockedCurse = false
): Map<string, number> => {
  const counts = new Map<string, number>();
  const sets = allSets(board as Card[], attrs, allowLockedCurse);
  for (let i = 0; i < sets.length; i++) {
    const triple = sets[i];
    for (let k = 0; k < 3; k++) {
      const id = triple[k].id;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
};

/** Polar Opposites: concrete non-wild colors & shapes of a match. */
export const matchColorsAndShapes = (matched: readonly Card[]): { colors: Color[]; shapes: Shape[] } => {
  const cSet = new Set<Color>();
  const sSet = new Set<Shape>();
  for (let i = 0; i < matched.length; i++) {
    const c = matched[i];
    if (c.isWild) continue;
    cSet.add(c.color);
    sSet.add(c.shape);
  }
  return { colors: [...cSet], shapes: [...sSet] };
};

const on = (n: number | undefined): n is number => (n ?? 0) > 0;
const freshThornAt = (d: Draft): number =>
  d.elapsedMs + TRICK_RULES.thornMs + TRICK_RULES.thornMsPerExtraTrait * Math.max(0, d.attributes.length - 3);

export const rollBounty = (d: Draft) => {
  const prev = d.gear.bounty;
  // Never roll 'shading' on Shading Surge levels so Bounty Poster can't soft-lock when Surge ends
  const attrs = d.surge ? d.level.rules.attributes.filter(a => a !== 'shading') : d.attributes;
  const pool = attrs.length > 0 ? attrs : d.attributes;
  const options = pool.flatMap(attribute =>
    (ATTRIBUTE_VALUES[attribute] as readonly (string | number)[]).map(value => ({ attribute, value }))
  ).filter(o => !prev || o.attribute !== prev.attribute || o.value !== prev.value);
  d.gear.bounty = { ...d._rng.pick(options), left: BOUNTY_CARDS + Math.min(2, Math.round(mods(d).bountyCards ?? 0)) };
};

/** How many random Marks Marker leaves at wave start and after each match (growth raises it, capped at 4 per match). */
const markerMarksPerTurn = (d: Draft) => Math.min(4, 1 + Math.round(mods(d).magnetMarks ?? 0));

/** Leave random Mark(s) on selectable cards (stacking up to `MAX_CARD_MARKS = 5` Marks per card; never clears existing Marks). */
const placeMarkerMarks = (d: Draft) => {
  markCards(d, markerMarksPerTurn(d), 'weapon:magnet');
};


/** Greedy Chest's floor: what a new chest holds, and what a mistake drops it back to (its growth raises it). */
const chestFloor = (d: Draft) => Math.round(mods(d).chestStart ?? 0);
const feat = (d: Draft, name: string) => signalGrowth(d, { on: 'feat', name });

/** How long the Hot Potato sits before it jumps (its growth makes it jumpier). */
const potatoMs = (d: Draft) => Math.max(TRICK_RULES.potatoMinMs, TRICK_RULES.potatoMs - (mods(d).potatoFasterMs ?? 0));
/** Sets a card sits through before it turns golden (Rust's growth shortens it). */
const rustSets = (d: Draft) => Math.max(3, TRICK_RULES.rustSets - Math.round(mods(d).rustSetsLess ?? 0));
/** The sticky rows: the wave's row and, once the Tar Pit has grown, up to 2 extra rows (max 3). */
export const tarRows = (d: Draft): number[] => {
  if (d.gear.tarRow === null) return [];
  const rows = Math.max(1, Math.ceil(d.board.length / GRID_COLS));
  const count = Math.min(rows, Math.min(3, 1 + Math.round(mods(d).tarRows ?? 0)));
  return Array.from({ length: count }, (_, k) => (d.gear.tarRow! + k) % rows);
};

/** Glass Sword window scales +1.5s per active trait beyond 3 so 4- and 5-trait boards stay fair. */
export const glassWindowMsFor = (d: Draft): number => {
  const base = mods(d).glassWindowMs ?? 0;
  if (base <= 0) return 0;
  return base + 1500 * Math.max(0, d.attributes.length - 3);
};

/** Repair a shattered Glass Sword (or refresh its timer if intact). */
export const repairGlass = (d: Draft, callout = 'Glass Sword reforged!') => {
  const wasBroken = d.gear.glassBroken;
  d.gear.glassBroken = false;
  d.gear.glassSinceMs = d.elapsedMs;
  d.gear.glassReforgeStreak = 0;
  if (wasBroken) {
    emit(d, 'rule', undefined, callout);
    enqueue(d, 'glassReforged');
  }
};

const shatterGlass = (d: Draft, why: string) => {
  if (mods(d).unbreakableGlass) {
    d.gear.glassSinceMs = d.elapsedMs;
    return;
  }
  // A reforged sword (its growth) takes the blow once per stack (up to 2) and starts its clock again
  if (Math.min(2, Math.round(mods(d).glassSpares ?? 0)) > d.gear.glassSparesUsed) {
    d.gear.glassSparesUsed += 1;
    d.gear.glassSinceMs = d.elapsedMs;
    emit(d, 'rule', undefined, 'Glass Sword held!');
    return;
  }
  d.gear.glassBroken = true;
  d.gear.glassReforgeStreak = 0;
  emit(d, 'rule', undefined, `Glass Sword shattered (${why})`);
};

/**
 * The Collector's Album page a Set fills, if any: everything the same but one
 * trait. With 4 traits up to 2 may differ; with 5 traits up to 3 may differ
 * (the Set fills the first of its frozen wave pages that is still empty).
 */
export const albumPageOf = (
  matched: Card[],
  attributes: AttributeName[],
  filled: readonly AttributeName[] = [],
  pages: readonly AttributeName[] = albumTraits(attributes)
): AttributeName | null => {
  const differing = differingAttributes(matched, attributes);
  const maxDiff = attributes.length >= 5 ? 3 : attributes.length >= 4 ? 2 : 1;
  if (differing.length < 1 || differing.length > maxDiff) return null;
  return differing.find(a => pages.includes(a) && !filled.includes(a)) ?? null;
};

export interface GearSet {
  matched: Card[];
  /** Board slots of the matched cards */
  slots: number[];
  diffCount: number;
  /** Scored for the player (echo, Big Scoop): tricks that ask for skill don't count it */
  auto: boolean;
}

/** Slots next to (or the same as) any of `slots`. */
const touching = (d: Draft, slots: number[]): Set<number> =>
  new Set(slots.flatMap(i => [i, ...getAdjacentIndices(i, d.board.length)]));

/** A trick paid out: rules can react to it (`{ on: 'trick', kind }`). */
const paid = (d: Draft, kind: TrickKind) => enqueue(d, 'trick', undefined, kind);

/**
 * What the trick weapons do to this Set's own hit: flat damage, and a
 * multiplier (a ×2 card, stepping off the Tightrope). Call before the Set
 * changes any state.
 */
export const gearSetBonus = (
  d: Draft,
  set: GearSet
): { flat: number; multiplier: number; flatItems: FightLogMathItem[]; multItems: FightLogMathItem[] } => {
  const m = mods(d);
  const g = d.gear;
  let bonus = 0;
  let multiplier = 1;
  const flatItems: FightLogMathItem[] = [];
  const multItems: FightLogMathItem[] = [];
  const add = (
    amount: number,
    text: string,
    kind?: TrickKind,
    note?: string,
    sourceRef?: string,
    grownStatKey?: string,
    grownMultiplier = 1,
    forceScalingAmt?: number,
    place?: EventPlace
  ) => {
    if (amount === 0) return;
    bonus += amount;
    emit(d, 'rule', amount, text, place);
    if (kind && amount > 0) paid(d, kind);
    const cleanLabel = text.replace(/!$/, '');
    let grownAmt = forceScalingAmt !== undefined ? Math.max(0, Math.min(amount, Math.round(forceScalingAmt * 100) / 100)) : 0;
    if (forceScalingAmt === undefined && amount > 0 && sourceRef?.startsWith('weapon:') && grownStatKey) {
      const wid = sourceRef.slice('weapon:'.length);
      const delta = d.growthStatDeltas?.[wid]?.[grownStatKey] ?? 0;
      if (delta > 0) grownAmt = Math.min(amount, Math.round(delta * grownMultiplier * 100) / 100);
    }
    const baseAmt = Math.round((amount - grownAmt) * 100) / 100;
    if (baseAmt !== 0) {
      flatItems.push({
        label: cleanLabel,
        amount: baseAmt,
        ...(note ? { note } : {}),
        ...(sourceRef ? { sourceRef } : {}),
        scalingTier: 'base',
      });
    }
    if (grownAmt > 0) {
      flatItems.push({
        label: baseAmt !== 0 ? `${cleanLabel} (growth)` : cleanLabel,
        amount: grownAmt,
        note: baseAmt !== 0 ? 'in-fight weapon scaling' : (note ?? 'in-fight weapon scaling'),
        ...(sourceRef ? { sourceRef } : {}),
        scalingTier: 'scaling',
      });
    }
  };
  const ids = new Set(set.matched.map(c => c.id));

  const fs = d.fightScaling;
  const effMagnetDmg = (m.magnetDamage ?? 0) + (fs?.magnetDamageBonus ?? 0);
  const effGlassDmg = (m.glassDamage ?? 0) + (fs?.glassDamageBonus ?? 0);
  const effBargainDmg = (m.missingHeartDamage ?? 0) + (fs?.bargainDamageBonus ?? 0);
  const effThornDmg = (m.thornDamage ?? 0) + (fs?.thornDamageBonus ?? 0);
  const effDecoyDmg = (m.decoyDamage ?? 0) + (fs?.decoyDamageBonus ?? 0);
  const effFuseDmg = (m.fuseDamage ?? 0) + (fs?.fuseDamageBonus ?? 0);

  if (set.matched.some(c => c.doubler)) {
    const times = Math.round((TRICK_RULES.curseMultiplier + Math.min(1.5, m.curseMultiplierBonus ?? 0)) * 100) / 100;
    multiplier *= times;
    emit(d, 'rule', times, `Curse broken ×${times}`);
    if ((m.curseFlatDamage ?? 0) > 0) {
      add(m.curseFlatDamage!, 'Cursed Idol!', undefined, 'cursed card flat bonus', 'weapon:cursed-idol', 'damage');
    }
    bumpSynergy(d, 'hazards', 1);
    notifyEvoEvent(d, { on: 'hazard', hazardKind: 'curse' });
    paid(d, 'curse');
    multItems.push({
      label: 'Cursed Idol',
      amount: times,
      note: 'broke a cursed card in this match',
      sourceRef: 'weapon:cursed-idol',
      scalingTier: 'base',
    });
  }
  // Cursed Idol Blood Curse: matching a still-locked Cursed card by spending 1 heart
  if (m.matchLockedCursesWithHeart && set.matched.some(c => c.locked && c.cursedUntil !== undefined)) {
    const mult = m.matchLockedCursesWithHeart.damageMult;
    multiplier *= mult;
    emit(d, 'rule', mult, `Blood Curse ×${mult}`);
    multItems.push({
      label: 'Blood Curse',
      amount: mult,
      note: 'smashed a locked Curse with 1 heart',
      sourceRef: 'weapon:cursed-idol',
      scalingTier: 'base',
    });
    if (d.hearts !== null && d.hearts >= 2) hurt(d, 1, { bypassShield: true, source: 'passive' });
    if (m.matchLockedCursesWithHeart.shieldOnce && !d.ruleState.__bloodCurseShield?.fired) {
      d.ruleState.__bloodCurseShield = { fired: true };
      addShields(d, 1, 'wave');
    }
    bumpSynergy(d, 'hazards', 1);
    notifyEvoEvent(d, { on: 'hazard', hazardKind: 'curse' });
    paid(d, 'curse');
  }
  if (set.matched.some(c => c.isWild)) {
    bumpSynergy(d, 'prism', 1);
    paid(d, 'wild');
  }
  if (on(m.chainDamage) && set.matched.some(c => c.shackle && ids.has(c.shackle))) {
    bumpSynergy(d, 'links', 1);
    const linkMult = effectiveLinkDamageMult(d);
    const scaledChainDmg = Math.round(m.chainDamage * linkMult * 10) / 10;
    const linkExtra = Math.max(0, scaledChainDmg - m.chainDamage);
    add(scaledChainDmg, 'Chain Gang!', 'chain', 'matched linked chain cards', 'weapon:chain-gang', 'damage', 1, linkExtra);
  }
  if (m.chainSameNumberLock && d._setCtx?.numberMode === 'same') {
    add(m.chainSameNumberLock.sameNumberBonus, 'Twin Count Gang!', undefined, 'same-number Chain bonus', 'weapon:chain-gang');
  }
  if (on(m.thornDamage)) {
    const hits = set.matched.filter(c => c.thornAt !== undefined).length;
    if (hits > 0) {
      bumpSynergy(d, 'hazards', hits);
      for (let k = 0; k < hits; k++) notifyEvoEvent(d, { on: 'hazard', hazardKind: 'thorn' });
    }
    const thornGrown = (d.growthStatDeltas?.['thorn-bush']?.damage ?? 0) + (fs?.thornDamageBonus ?? 0);
    add(
      hits * effThornDmg,
      'Thorns',
      'thorn',
      hits === 1 ? 'cleared a thorned card' : `cleared ${hits} thorned cards`,
      'weapon:thorn-bush',
      undefined,
      1,
      hits * thornGrown
    );
  }
  if (on(m.rustGold)) {
    // A rusty card can lose what it is worth, never more
    const basePts = BASE_RULES.cardBasePoints ?? 2;
    const lost = set.matched.reduce((sum, c) => sum + Math.min(c.rust ?? 0, basePts + (c.bonusPoints ?? 0)), 0);
    add(-lost, 'Rust', undefined, 'rusty cards lost damage', 'weapon:rust');
    const gilded = set.matched.filter(c => c.rusted);
    if (gilded.length > 0) {
      const targetGold = Math.round(m.rustGold);
      const extraGold = gilded.reduce((sum, c) => {
        const stamped = d.gear.rustGoldStamped?.[c.id];
        const baseline = stamped !== undefined ? stamped : (c.bonusPoints ?? 0);
        return sum + Math.max(0, targetGold - baseline);
      }, 0);
      if (extraGold > 0) {
        add(extraGold, 'Golden Rust!', undefined, 'bonus golden rust value', 'weapon:rust', undefined, 1, extraGold);
      }
      bumpSynergy(d, 'hazards', gilded.length);
      paid(d, 'rust');
    }
  }
  if (on(m.tarDamage) && set.slots.some(i => tarRows(d).includes(Math.floor(i / GRID_COLS)))) {
    bumpSynergy(d, 'hazards', 1);
    add(m.tarDamage, 'Tar Pit', 'tar', 'matched in the sticky tar row', 'weapon:tar-pit', 'damage');
  }
  if (on(m.decoyDamage) && set.matched.some(c => c.decoyOf && ids.has(c.decoyOf))) {
    bumpSynergy(d, 'marks', 1);
    const decoyGrown = (d.growthStatDeltas?.decoy?.damage ?? 0) + (fs?.decoyDamageBonus ?? 0);
    add(effDecoyDmg, 'Decoy found!', 'decoy', 'matched a decoy with its pair', 'weapon:decoy', undefined, 1, decoyGrown);
  }
  if (on(m.fuseDamage)) {
    const hits = set.matched.filter(c => c.fuseHot).length;
    if (hits > 0) {
      bumpSynergy(d, 'hazards', hits);
      for (let k = 0; k < hits; k++) notifyEvoEvent(d, { on: 'hazard', hazardKind: 'fuse' });
    }
    const fuseGrown = (d.growthStatDeltas?.['long-fuse']?.damage ?? 0) + (fs?.fuseDamageBonus ?? 0);
    add(
      hits * effFuseDmg,
      'Short fuse',
      'fuse',
      hits === 1 ? 'beat a hot fuse' : `beat ${hits} hot fuses`,
      'weapon:long-fuse',
      undefined,
      1,
      hits * fuseGrown
    );
  }
  if (set.matched.some(c => c.thawed)) {
    bumpSynergy(d, 'hazards', 1);
    paid(d, 'ice');
  }
  const chests = set.matched.filter(c => c.chest !== undefined);
  if (chests.length > 0) {
    const baseChestFloor = Math.max(0, chestFloor(d) - (d.growthStatDeltas?.['greedy-chest']?.start ?? 0));
    for (const chest of chests) {
      const pts = chest.chest ?? 0;
      add(
        pts,
        'Greedy Chest!',
        'chest',
        `chest saved +${pts} bonus damage`,
        'weapon:greedy-chest',
        undefined,
        1,
        Math.max(0, pts - baseChestFloor)
      );
      if (m.chestCompactMode && pts < m.chestCompactMode.biteThreshold) {
        emit(d, 'rule', m.chestCompactMode.biteHearts, 'Mimic bite!');
        hurt(d, m.chestCompactMode.biteHearts, 'passive');
      }
    }
  }
  if (on(m.potatoDamage) && set.matched.some(c => c.hot)) {
    bumpSynergy(d, 'hazards', 1);
    add(m.potatoDamage, 'Hot Potato!', 'potato', 'matched the hot potato card', 'weapon:hot-potato', 'damage');
  }

  if (on(m.magnetDamage)) {
    const marksMatched = set.matched.reduce((sum, c) => sum + cardMarkCount(c, g.bounty), 0);
    if (marksMatched > 0) {
      const firstMarkedIdx = set.matched.findIndex(c => cardMarkCount(c, g.bounty) > 0);
      if (firstMarkedIdx >= 0 && set.slots[firstMarkedIdx] !== undefined) {
        d._oldMagnetSlot = set.slots[firstMarkedIdx];
      }
      const magGrown = ((d.growthStatDeltas?.magnet?.damage ?? 0) + (fs?.magnetDamageBonus ?? 0)) * marksMatched;
      add(
        marksMatched * effMagnetDmg,
        'Marker!',
        'magnet',
        marksMatched === 1 ? 'matched 1 Mark' : `matched ${marksMatched} Marks`,
        'weapon:magnet',
        undefined,
        1,
        magGrown
      );
    }
  }
  if (on(m.bountyDamage) && g.bounty) {
    const wanted = set.matched.filter(c => isCardWanted(c, g.bounty)).length;
    add(wanted * m.bountyDamage, 'Bounty!', 'bounty', `${wanted} wanted card${wanted === 1 ? '' : 's'}`, 'weapon:bounty-poster', 'damage', wanted);
  }
  if (on(m.missingHeartDamage)) {
    // Count every active copy of Devil's Bargain (including Understudy copying it)
    const bargainCopies = Math.max(
      1,
      d.weapons.filter((_, idx) => effectiveWeaponIdAt(d.weapons, idx) === 'devils-bargain').length
    );
    const missing = d.hearts !== null && d.maxHearts !== null ? d.maxHearts - d.hearts : 0;
    const missingTotal = missing + bargainCopies;
    const bargainGrown = (d.growthStatDeltas?.['devils-bargain']?.damage ?? 0) + (fs?.bargainDamageBonus ?? 0);
    add(
      missingTotal * effBargainDmg,
      "Devil's Bargain",
      undefined,
      `${missingTotal} missing heart${missingTotal === 1 ? '' : 's'}`,
      'weapon:devils-bargain',
      undefined,
      1,
      missingTotal * bargainGrown
    );
  }
  if (on(m.snowballStep) && g.snowball > 0) {
    const effSnowballStep = m.snowballStep + (fs?.snowballStepBonus ?? 0);
    const snowTotal = Math.round(g.snowball * effSnowballStep * 100) / 100;
    add(
      snowTotal,
      'Snowball',
      undefined,
      `${g.snowball}-match clean streak`,
      'weapon:snowball',
      undefined,
      1,
      Math.max(0, snowTotal - m.snowballStep)
    );
  }
  if (m.clarityLockSameNumber && d.simplified?.attribute === 'number' && d._setCtx?.numberMode === 'same') {
    const mult = m.clarityLockSameNumber.sameNumberMult;
    multiplier *= mult;
    multItems.push({
      label: 'All-Same Lens',
      amount: mult,
      note: 'Same-Number match under Clarity',
      sourceRef: 'weapon:clarity-lens',
      scalingTier: 'base',
    });
  }

  // Echo Parity: Mirror Shard, Odd One Out, Glass Sword, Collector's Album, and Tightrope all fire on Echo Sets too!
  if (on(m.mirrorDamage)) {
    const remembered = [g.lastSetSlots, ...g.mirrorMemory.slice(0, Math.min(2, Math.round(m.mirrorDepth ?? 0)))].flat();
    const mirrorOf = (slot: number) => Math.floor(slot / GRID_COLS) * GRID_COLS + (GRID_COLS - 1 - (slot % GRID_COLS));
    const directSlots = set.slots.filter(i => remembered.includes(i));
    const symSlots = m.mirrorSymmetricAxis
      ? set.slots.filter(i => !directSlots.includes(i) && remembered.includes(mirrorOf(i)))
      : [];
    const reusedSlots = [...directSlots, ...symSlots];
    d._lastReusedSlots = reusedSlots;
    if (reusedSlots.length > 0) {
      const directHit = directSlots.length > 0;
      const symHit = symSlots.length > 0;
      // Base Mirror Shard permanently stamps +1 (+ mirrorSlotBonus from growth!) Board-Slot Power onto reused slots
      const slotGain = 1 + Math.max(0, Math.round(m.mirrorSlotBonus ?? 0));
      empowerSlotsByIndices(d, reusedSlots, slotGain, { sourceRef: 'weapon:mirror-shard' });
      add(
        m.mirrorDamage,
        'Mirror!',
        'mirror',
        symHit && !directHit ? 'mirrored axis slot' : 'reused a slot from a recent match',
        'weapon:mirror-shard',
        'damage'
      );
      if (symHit && m.mirrorSymmetricAxis && d._rng.next() * 100 < m.mirrorSymmetricAxis.holoChancePct) {
        d.refillBias = { bias: { makeHolo: true, count: 2 }, scope: 'matched_slots' };
      }
    }
    if (!set.auto && set.slots.filter(i => g.lastSetSlots.includes(i)).length >= 2) feat(d, 'doubleMirror');
  } else {
    d._lastReusedSlots = set.slots.filter(i => g.lastSetSlots.includes(i));
  }
  if (on(m.oddOneOutDamage)) {
    const n = d.attributes.length;
    if (set.diffCount === 1 || (n >= 4 && set.diffCount === n - 1)) {
      bumpSynergy(d, 'prism', 1);
      add(
        m.oddOneOutDamage,
        'Odd one out!',
        'odd',
        set.diffCount === 1 ? 'only 1 trait differed' : 'only 1 trait matched',
        'weapon:odd-one-out',
        'damage'
      );
    }
  }
  if (on(m.glassDamage) && !g.glassBroken) {
    const glassGrown = (d.growthStatDeltas?.['glass-sword']?.damage ?? 0) + (fs?.glassDamageBonus ?? 0);
    add(effGlassDmg, 'Glass Sword', undefined, 'unbroken blade bonus', 'weapon:glass-sword', undefined, 1, glassGrown);
    feat(d, 'unbrokenGlassSet');
  }
  if (on(m.albumDamage)) {
    const pages = albumPagesFor(d);
    const page = albumPageOf(set.matched, d.attributes, g.album, pages);
    if (page) {
      bumpSynergy(d, 'prism', 1);
      g.album = [...g.album, page];
      if (pages.every(a => g.album.includes(a))) {
        g.album = [];
        add(m.albumDamage, 'Album complete!', 'album', 'completed all trait pages', 'weapon:collectors-album', 'damage');
        enqueue(d, 'albumComplete');
        feat(d, 'albumDone');
      } else {
        add(ALBUM_PAGE_BONUS, `Album: ${page}`, 'album', `stamped ${page} page`, 'weapon:collectors-album');
      }
    }
  }
  if (on(m.tightropeDamage)) {
    // The first Set of a wave starts the rope; after that, stay next to your last Set
    if (g.lastSetSlots.length === 0 || set.slots.some(i => touching(d, g.lastSetSlots).has(i))) {
      const nextStreak = (d.tightropeStreak ?? 0) + 1;
      d.tightropeStreak = nextStreak;
      d.evoCounters = { ...(d.evoCounters ?? {}), tightropeStreak: nextStreak };
      add(m.tightropeDamage, 'Tightrope', 'tightrope', 'stayed on the rope', 'weapon:tightrope', 'damage');
      if (nextStreak % 3 === 0) feat(d, 'tightropeStreak3');
    } else if (!set.auto) {
      // Enqueue offRopeSet BEFORE resetting tightropeStreak (reset happens post-drain so Leap of Faith sees streak)
      d.ruleState.__resetTightrope = { fired: true };
      enqueue(d, 'offRopeSet');
      const off = Math.min(1, TRICK_RULES.offRopeMultiplier + (m.offRopeBonus ?? 0));
      multiplier *= off;
      if (off < 1) {
        emit(d, 'rule', off, 'Off the rope');
        multItems.push({
          label: 'Off the rope',
          amount: off,
          note: 'missed Tightrope adjacency',
          sourceRef: 'weapon:tightrope',
          scalingTier: 'base',
        });
      }
    }
  }

  // ─── 13 New Armory Weapons ────────────────────────────────────────────────
  if (on(m.lassoPerCard)) {
    const { rectSlots, extraSlots } = boundingBoxSlots(set.slots, d.board);
    if (extraSlots.length > 0) {
      const lassoDmg = Math.round(rectSlots.length * m.lassoPerCard * 10) / 10;
      add(
        lassoDmg,
        'Lasso!',
        'lasso',
        `${rectSlots.length} cards boxed (${extraSlots.length} caught)`,
        'weapon:card-lasso',
        'perCard',
        rectSlots.length,
        undefined,
        { slots: extraSlots }
      );
    }
  }
  if (on(m.bowlingDamage)) {
    const line = bowlingLine(set.slots, d.board);
    if (line?.kind === 'strike') {
      const strikeDmg = Math.round(TRICK_RULES.bowlingStrikeHits * m.bowlingDamage * 10) / 10;
      add(
        strikeDmg,
        'STRIKE! ×5',
        'bowling',
        'all 3 cards in one line (5× hit!)',
        'weapon:bowling-ball',
        'damage',
        TRICK_RULES.bowlingStrikeHits,
        undefined,
        { slots: line.lineSlots }
      );
    } else if (line?.kind === 'spare' && line.extraSlots.length > 0) {
      const spareDmg = Math.round(line.extraSlots.length * m.bowlingDamage * 10) / 10;
      add(
        spareDmg,
        'Bowling!',
        'bowling',
        `bowled ${line.extraSlots.length} card${line.extraSlots.length === 1 ? '' : 's'} in line`,
        'weapon:bowling-ball',
        'damage',
        line.extraSlots.length,
        undefined,
        { slots: line.lineSlots }
      );
    }
  }
  if (on(m.pendulumDamage)) {
    const half = pendulumHalfOf(set.slots, d.board.length, g.pendulumSide);
    if (half !== null && (g.pendulumSide == null || half === g.pendulumSide)) {
      const nextSwings = (g.pendulumSwings ?? 0) + 1;
      const pendDmg = Math.round(nextSwings * m.pendulumDamage * 10) / 10;
      add(
        pendDmg,
        `Pendulum ×${nextSwings}!`,
        'pendulum',
        `swung cleanly to the ${half} half`,
        'weapon:board-pendulum',
        'damage',
        nextSwings,
        undefined,
        { slots: set.slots }
      );
    }
  }
  if (on(m.longShotBasePct) && areSlotsNonTouching(set.slots, d.board.length)) {
    const { extraSlots } = boundingBoxSlots(set.slots, d.board);
    const totalPct = m.longShotBasePct + (m.longShotPerCardPct ?? 0) * extraSlots.length;
    const mult = Math.round((1 + totalPct / 100) * 100) / 100;
    multiplier *= mult;
    emit(d, 'rule', mult, `Long Shot ×${mult}!`, { slots: set.slots });
    paid(d, 'long_shot');
    multItems.push({
      label: 'Long Shot',
      amount: mult,
      note: extraSlots.length > 0 ? `no cards touched (${extraSlots.length} between)` : 'no cards touched',
      sourceRef: 'weapon:long-shot',
      scalingTier: 'base',
    });
  }
  if (on(m.giantCardMult) && set.matched.some(c => c.isGiant)) {
    const mult = Math.round((m.giantCardMult + (m.giantCardBonusMult ?? 0)) * 100) / 100;
    multiplier *= mult;
    emit(d, 'rule', mult, `Giant Card ×${mult}!`, { slots: set.slots });
    paid(d, 'giant_card');
    multItems.push({
      label: 'Giant Card',
      amount: mult,
      note: 'matched the merged 2×2 Giant Card',
      sourceRef: 'weapon:giant-card',
      scalingTier: 'base',
    });
  }
  if (on(m.neatClusterPct) && areSlotsCluster(set.slots, d.board.length)) {
    const mult = Math.round((1 + m.neatClusterPct / 100) * 100) / 100;
    multiplier *= mult;
    emit(d, 'rule', mult, `Neat Cluster ×${mult}!`, { slots: set.slots });
    paid(d, 'neat_freak');
    multItems.push({
      label: 'Neat Freak',
      amount: mult,
      note: '3 touching cards in one neat cluster',
      sourceRef: 'weapon:neat-freak',
      scalingTier: 'base',
    });
  }
  if (on(m.polarMultPct)) {
    const prevC = g.lastMatchColors ?? [];
    const prevS = g.lastMatchShapes ?? [];
    const cur = matchColorsAndShapes(set.matched);
    const noSharedColor = prevC.length > 0 && cur.colors.length > 0 && !cur.colors.some(c => prevC.includes(c));
    const noSharedShape = prevS.length > 0 && cur.shapes.length > 0 && !cur.shapes.some(s => prevS.includes(s));
    if (noSharedColor || noSharedShape) {
      const both = noSharedColor && noSharedShape;
      const pct = m.polarMultPct + (both ? (m.polarTrueOppositeBonus ?? 0) : 0);
      const mult = Math.round((1 + pct / 100) * 100) / 100;
      multiplier *= mult;
      emit(d, 'rule', mult, `Polar Opposites ×${mult}!`, { slots: set.slots });
      paid(d, 'polar_opposites');
      multItems.push({
        label: 'Polar Opposites',
        amount: mult,
        note: both ? 'zero shared colors & shapes' : noSharedColor ? 'zero shared colors' : 'zero shared shapes',
        sourceRef: 'weapon:polar-opposites',
        scalingTier: 'base',
      });
    }
  }
  if (on(m.keystoneCrowns) && set.matched.some(c => (c.keystoneCount ?? 0) > 0)) {
    // Pure scanning utility — ZERO bonus damage!
    bumpSynergy(d, 'hints', 1);
    paid(d, 'keystone');
  }

  return { flat: bonus, multiplier, flatItems, multItems };
};

/**
 * Cards that stay after this Set: a chained card matched without its partner,
 * and a Tar Pit card on its first match. Stamps canonical Sticky (`health >= 2`)
 * and refreshes any `thornAt` timer so staying cards never bite silently.
 */
export const holdCards = (d: Draft, matched: Card[]) => {
  const ids = new Set(matched.map(c => c.id));
  const singleChainedPartners: number[] = [];
  const held = d.board
    .map((c, i) => {
      if (!ids.has(c.id)) return -1;
      if (c.shackle && !ids.has(c.shackle)) {
        const partnerIdx = d.board.findIndex(x => x.id === c.shackle);
        if (partnerIdx >= 0) singleChainedPartners.push(partnerIdx);
        return i;
      }
      if (c.tar === 1 && (c.health ?? 1) <= 1) return i;
      return -1;
    })
    .filter(i => i >= 0);
  const resetThorn = freshThornAt(d);
  updateCards(d, held, c => ({
    ...c,
    health: Math.max(c.health ?? 1, 2),
    wasSticky: undefined,
    ...(c.tar === 1 ? { tar: 2 as const } : {}),
    ...(c.thornAt !== undefined ? { thornAt: resetThorn } : {}),
  }));
  if (singleChainedPartners.length > 0) {
    d._lastEventSlots = singleChainedPartners;
    d._lastTriggerSlot = singleChainedPartners[0];
    enqueue(d, 'singleChainedMatched');
  }
};

/** Twin Seed: a matched card takes its twin with it. Returns nothing; damage is dealt here. */
export const resolveTwins = (d: Draft, matched: Card[]) => {
  const ids = new Set(matched.map(c => c.id));
  const twins = [...new Set(matched.map(c => c.twinOf).filter((id): id is string => !!id && !ids.has(id)))];
  const m = mods(d);
  for (const id of twins) {
    const idx = d.board.findIndex(c => c.id === id);
    if (idx < 0) continue;
    const isTouchable = touchable(d, idx);
    // When Twin Links auto-links Twins together, linked destruction adds the partner to
    // `d.replacing` right before `resolveTwins` runs; still award the Twin pop + link bonus!
    if (!isTouchable && !m.twinAutoLink) continue;
    const twinCard = d.board[idx];
    const linkCount = m.twinAutoLink ? Math.max(isTouchable ? 0 : 1, d.connections.length) : 0;
    const linkMult = effectiveLinkDamageMult(d);
    const linkBonus = m.twinAutoLink ? linkCount * m.twinAutoLink.damagePerLink * linkMult : 0;
    const rawTwin = (m.twinDamage ?? 0) + linkBonus;
    if (isTouchable) {
      d._turnCardsDestroyed += 1;
      bumpSynergy(d, 'destruction', 1);
    }
    emit(d, 'hit', dealDamage(d, rawTwin * d._setMultiplier * foeMultiplier(d)), 'Twin', { slots: [idx], cards: [twinCard] });
    paid(d, 'twin');
    const liveIdx = d.board.findIndex(c => c.id === id);
    if (liveIdx >= 0 && touchable(d, liveIdx)) recycle(d, [liveIdx]);
  }
};

/** After a Set is scored: move the mark, count the bounty, grow the snowball, run base trick board payoffs. */
export const afterSetGear = (d: Draft, set: GearSet) => {
  const m = mods(d);
  const g = d.gear;
  // Base weapon honest board payoffs (using live Set multiplier after matched cards are in d.replacing)
  if (set.matched.some(c => c.isWild)) {
    empowerBoard(d, 2, 'weapon:wild-card');
  }
  if (on(m.fogBonus)) {
    let fogMatched = 0;
    for (const c of set.matched) {
      if (d.ruleState[`__fogFlipped:${c.id}`] && !d.ruleState[`__fogCounted:${c.id}`]) {
        d.ruleState[`__fogCounted:${c.id}`] = { fired: true };
        fogMatched += 1;
      }
    }
    for (let k = 0; k < fogMatched; k++) feat(d, 'fogMatched');
  }
  if (on(m.potatoDamage) && set.matched.some(c => c.hot)) {
    igniteCards(d, 1, d._setMultiplier);
  }
  if (on(m.fuseDamage)) {
    const hotHits = set.matched.filter(c => c.fuseHot).length;
    if (hotHits > 0) igniteCards(d, hotHits * 2, d._setMultiplier);
  }
  const openedChests = set.matched.filter(c => c.chest !== undefined);
  if (openedChests.length > 0) {
    const floor = chestFloor(d);
    const step = Math.max(
      1,
      m.chestCompactMode && d.board.length < 12 ? m.chestCompactMode.growthPerSet : (m.chestGrowth ?? 5)
    );
    for (const openedChest of openedChests) {
      const setsGrown = Math.max(0, Math.floor(((openedChest.chest ?? floor) - floor) / step));
      addCoins(d, 2 + setsGrown);
      if (setsGrown >= 3) feat(d, 'fatChest');
    }
  }
  const bountySnap = d._setCtx?.bounty !== undefined ? d._setCtx.bounty : g.bounty;
  const marksMatchedInSet = set.matched.reduce((sum, c) => sum + cardMarkCount(c, bountySnap), 0);
  if (marksMatchedInSet > 0) {
    // Told before Marker drops fresh Marks so growth stacks apply immediately on this match
    for (let k = 0; k < marksMatchedInSet; k++) feat(d, 'markMatched');
  }
  if (on(m.bountyDamage) && g.bounty) {
    const wanted = set.matched.filter(c => isCardWanted(c, g.bounty)).length;
    g.bounty = { ...g.bounty, left: g.bounty.left - wanted };
    if (g.bounty.left <= 0) {
      // Told first, so the next poster is already the bigger one
      feat(d, 'posterDone');
      rollBounty(d);
    }
  }
  if (on(m.magnetDamage)) {
    g.markerSeeded = true;
    placeMarkerMarks(d);
  }
  const ids = new Set(set.matched.map(c => c.id));
  if (g.rustGoldStamped && Object.keys(g.rustGoldStamped).length > 0) {
    const nextStamped: Record<string, number> = {};
    for (const [k, v] of Object.entries(g.rustGoldStamped)) {
      if (!ids.has(k)) nextStamped[k] = v;
    }
    g.rustGoldStamped = nextStamped;
  }
  const sitting = d.board.map((c, i) => (!ids.has(c.id) && !d.replacing.includes(c.id) ? i : -1)).filter(i => i >= 0);
  if (on(m.rustGold)) {
    // Every card that sat through this Set ages by +1 (uncapped so true seniority is preserved, zero slot-0 bias!)
    const threshold = rustSets(d);
    const rusting = sitting.filter(i => !d.board[i].rusted && isSelectable(d.board[i]));
    updateCards(d, rusting, c => ({ ...c, rust: (c.rust ?? 0) + 1 }));
    // One card per Set turns golden: pick the strictly oldest card past the threshold (random tie-break via RNG)
    let maxRust = threshold - 1;
    let oldestCandidates: number[] = [];
    for (const i of rusting) {
      const age = d.board[i].rust ?? 0;
      if (age < threshold) continue;
      if (age > maxRust) {
        maxRust = age;
        oldestCandidates = [i];
      } else if (age === maxRust) {
        oldestCandidates.push(i);
      }
    }
    if (oldestCandidates.length > 0) {
      const ripe = oldestCandidates.length === 1 ? oldestCandidates[0] : d._rng.pick(oldestCandidates);
      const gold = Math.round(m.rustGold ?? 0);
      const ripeId = d.board[ripe].id;
      g.rustGoldStamped = { ...(g.rustGoldStamped ?? {}), [ripeId]: gold };
      updateCards(d, [ripe], c => {
        const { rust: _r, ...rest } = c;
        return { ...rest, rusted: true, bonusPoints: (c.bonusPoints ?? 0) + gold, bonusMoney: (c.bonusMoney ?? 0) + TRICK_RULES.rustCoins };
      });
    }
  }
  const unopenedChests = sitting.filter(i => d.board[i].chest !== undefined);
  if (unopenedChests.length > 0) {
    const growthAmt =
      m.chestCompactMode && d.board.length < 12
        ? m.chestCompactMode.growthPerSet
        : (m.chestGrowth ?? 0);
    if (growthAmt > 0) {
      updateCards(d, unopenedChests, c => ({ ...c, chest: (c.chest ?? 0) + growthAmt }));
    }
    enqueue(d, 'chestUnopenedSet');
  }
  // Ice Block: every Set (including Echo Sets) chips at it; thawing grants Holo shine & unleashes banked Echoes!
  const effIceDmg = Math.round((m.frozenDamage ?? 0) + (d.fightScaling?.iceDamageBonus ?? 0));
  let thawedCount = 0;
  updateCards(d, d.board.map((c, i) => (touchable(d, i) && (c.frozen ?? 0) > 0 ? i : -1)).filter(i => i >= 0), c => {
    const frozen = (c.frozen ?? 0) - 1;
    if (frozen > 0) return { ...c, frozen };
    thawedCount += 1;
    const { frozen: _f, locked: _l, ...rest } = c;
    return { ...rest, thawed: true, holo: true, bonusPoints: (c.bonusPoints ?? 0) + effIceDmg };
  });
  if (thawedCount > 0) {
    syncLiveSynergy(d);
    if (m.suppressEchoesWhileFrozen && (d.bankedEchoes ?? 0) > 0) {
      const releaseCount = Math.min(d.bankedEchoes ?? 0, m.suppressEchoesWhileFrozen.maxBank);
      const nextBank = Math.max(0, (d.bankedEchoes ?? 0) - releaseCount);
      d.bankedEchoes = nextBank;
      d.evoCounters = { ...(d.evoCounters ?? {}), bankedEchoes: nextBank };
      for (let k = 0; k < releaseCount; k++) {
        d._hooks.autoSet(d, { bypassBank: true, source: 'weapon:ice-block' });
      }
    }
  }
  if (!set.auto) {
    g.mirrorMemory = [g.lastSetSlots, ...g.mirrorMemory].filter(slots => slots.length > 0).slice(0, 3);
    g.lastSetSlots = set.slots;
  }
  // Glass Sword: if shattered, landing a Rainbow Match, Parry, or 3 consecutive clean matches reforges it!
  if (on(m.glassDamage) && g.glassBroken) {
    if (d._setCtx?.rainbow || d._setCtx?.parryKind === 'parry' || d._setCtx?.parryKind === 'perfect') {
      repairGlass(d);
    } else {
      g.glassReforgeStreak = (g.glassReforgeStreak ?? 0) + 1;
      if (g.glassReforgeStreak >= 3) repairGlass(d);
    }
  } else {
    g.glassSinceMs = d.elapsedMs;
  }
  if (on(m.snowballStep)) {
    const before = g.snowball;
    g.snowball = before + 1;
    // Every 5 clean Snowball stacks triggers growth (infinite scaling, no cap!)
    const crossed = Math.floor(g.snowball / 5) - Math.floor(before / 5);
    for (let k = 0; k < crossed; k++) feat(d, 'snowballRoll5');
  }

  // ─── 13 New Armory Weapons: Post-Match Board Effects ──────────────────────
  // 1. Card Lasso: grant +1 Card Power to every caught untouched card (and blast them if Blast Corral evo is active)
  if (on(m.lassoPerCard)) {
    const { extraSlots } = boundingBoxSlots(set.slots, d.board);
    const liveExtras = extraSlots.filter(i => touchable(d, i));
    if (liveExtras.length > 0) {
      updateCards(d, liveExtras, c => addCardPower(c, 1, 'weapon:card-lasso'));
      bumpSynergy(d, 'board_power', liveExtras.length);
      if (m.lassoBlastsCaught) destroyCards(d, liveExtras, 'explosion');
    }
  }

  // 2. Bowling Ball: smash untouched pins in the bowled row/column
  if (on(m.bowlingDamage)) {
    const line = bowlingLine(set.slots, d.board);
    if (line) {
      const pins = line.extraSlots.filter(i => touchable(d, i));
      if (pins.length > 0) destroyCards(d, pins, 'explosion');
      if (line.kind === 'strike') feat(d, 'bowlingStrike');
    }
  }

  // 3. Board Pendulum: update target half and blast dividing center row on clean swing 2+
  if (on(m.pendulumDamage)) {
    const half = pendulumHalfOf(set.slots, d.board.length, g.pendulumSide);
    if (half !== null && (g.pendulumSide == null || half === g.pendulumSide)) {
      const nextSwings = (g.pendulumSwings ?? 0) + 1;
      g.pendulumSwings = nextSwings;
      g.pendulumSide = half === 'top' ? 'bottom' : 'top';
      if (nextSwings >= 2) {
        const rows = Math.max(2, Math.ceil(d.board.length / GRID_COLS));
        const midRow = Math.floor(rows / 2);
        const centerCandidates = d.board
          .map((_, i) => {
            const r = Math.floor(i / GRID_COLS);
            return (r === midRow || r === midRow - 1) && touchable(d, i) ? i : -1;
          })
          .filter(i => i >= 0);
        const picks = d._rng.shuffle(centerCandidates).slice(0, TRICK_RULES.pendulumCenterBlast);
        if (picks.length > 0) destroyCards(d, picks, 'explosion');
      }
      if (nextSwings % 2 === 0) feat(d, 'pendulumSwing');
    } else if (!set.auto) {
      g.pendulumSwings = 0;
      g.pendulumSide = null;
    }
  }

  // 4. Bingo Card: stamp matched slots and blast completed rows/columns/diagonals
  if (on(m.bingoDamage)) {
    const stampSet = new Set<number>(g.bingoStamps ?? []);
    for (const s of set.slots) if (s >= 0 && s < d.board.length) stampSet.add(s);
    const lines = completedBingoLines(stampSet, d.board.length);
    if (lines.length > 0) {
      const prevBingos = g.bingoCount ?? 0;
      g.bingoCount = prevBingos + lines.length;
      const perLine = m.bingoDamage + prevBingos * TRICK_RULES.bingoEscalation;
      const totalBingoBase = Math.round(lines.length * perLine * 10) / 10;
      const lineSlots = [...new Set(lines.flat())];
      const dealt = dealDamage(d, totalBingoBase * d._setMultiplier * foeMultiplier(d));
      emit(d, 'hit', dealt, lines.length > 1 ? 'DOUBLE BINGO!' : 'BINGO!', { slots: lineSlots });
      paid(d, 'bingo');
      feat(d, 'bingoLine');
      const blastTargets = lineSlots.filter(i => touchable(d, i));
      if (blastTargets.length > 0) destroyCards(d, blastTargets, 'explosion');
      if ((m.bingoEmpowersLineSlots ?? 0) > 0) {
        empowerSlotsByIndices(d, lineSlots, m.bingoEmpowersLineSlots!, { sourceRef: 'weapon:bingo-card' });
      }
      g.bingoStamps = [];
    } else {
      g.bingoStamps = [...stampSet].sort((a, b) => a - b);
    }
  }

  // 5. Paint Roller: matching 3 of the same color splashes that color & Card Power onto touching cards
  if (on(m.paintPower) && d.attributes.includes('color')) {
    const nonWildColors = new Set(set.matched.filter(c => !c.isWild).map(c => c.color));
    if (nonWildColors.size === 1) {
      const splashColor = [...nonWildColors][0];
      const matchedSlotSet = new Set(set.slots);
      const paintedSlots = [...new Set(set.slots.flatMap(i => getAdjacentIndices(i, d.board.length)))].filter(
        i => !matchedSlotSet.has(i) && touchable(d, i) && isSelectable(d.board[i])
      );
      if (paintedSlots.length > 0) {
        const powerAmt = m.paintPower;
        const alsoMark = Boolean(m.paintRollerAlsoMarks);
        updateCards(d, paintedSlots, c => {
          let next = addCardPower({ ...c, color: splashColor }, powerAmt, 'weapon:paint-roller');
          if (alsoMark) next = stampCardMarked(next, 'weapon:paint-roller', 1, g.bounty);
          return next;
        });
        reflashVeiledShells(d, 1500);
        bumpSynergy(d, 'board_power', Math.max(1, Math.round(paintedSlots.length * powerAmt)));
        if (alsoMark) bumpSynergy(d, 'marks', paintedSlots.length);
        emit(d, 'rule', paintedSlots.length, 'Paint Splash!', { slots: paintedSlots });
        paid(d, 'paint_roller');
        feat(d, 'paintSplash');
      }
    }
  }

  // 6. Neat Freak evolution (`neatClusterAutoHolo`): Holo refill on matched cluster slots
  if (on(m.neatClusterPct) && m.neatClusterAutoHolo && areSlotsCluster(set.slots, d.board.length)) {
    d.refillBias = { bias: { makeHolo: true, count: 1 }, scope: 'matched_slots' };
  }

  // 7. Polar Opposites: remember last match's concrete colors & shapes
  if (on(m.polarMultPct)) {
    const cur = matchColorsAndShapes(set.matched);
    g.lastMatchColors = cur.colors;
    g.lastMatchShapes = cur.shapes;
  }

  // 8. Golden Goose: matching the Egg breaks it for the wave; avoiding it hatches Holo/Gold cards!
  if (on(m.gooseHoloChance)) {
    if (set.matched.some(c => c.goldenEgg)) {
      g.gooseBroken = true;
      emit(d, 'rule', undefined, 'Egg cracked!', { slots: set.slots });
    } else if (!g.gooseBroken && d.board.some((c, i) => touchable(d, i) && c.goldenEgg)) {
      const hatchCount = m.gooseDoubleHatch ? 2 : 1;
      const nonHoloPool = d.board
        .map((c, i) => (touchable(d, i) && isSelectable(c) && !c.goldenEgg && !c.holo ? i : -1))
        .filter(i => i >= 0);
      const anyPool = d.board
        .map((c, i) => (touchable(d, i) && isSelectable(c) && !c.goldenEgg ? i : -1))
        .filter(i => i >= 0);
      const pool = nonHoloPool.length >= hatchCount ? nonHoloPool : anyPool;
      const picked = d._rng.shuffle(pool).slice(0, hatchCount);
      if (picked.length > 0) {
        const holoPct = m.gooseHoloChance;
        const goldCoins =
          m.gooseGoldCoins !== undefined ? Math.max(2, Math.round(m.gooseGoldCoins)) : rollCoinCardValue(d._rng.next);
        const holoSlots: number[] = [];
        updateCards(d, picked, c => {
          const rollHolo = holoPct >= 100 || d._rng.next() * 100 < holoPct;
          let next = c;
          if (rollHolo) {
            next = stampCardHolo(next, 'weapon:golden-goose');
            const slotIdx = d.board.indexOf(c);
            if (slotIdx >= 0) holoSlots.push(slotIdx);
          }
          if (!rollHolo || holoPct >= 100) {
            next = { ...next, bonusMoney: (next.bonusMoney ?? 0) + goldCoins };
            bumpSynergy(d, 'coins', 1);
          }
          return next;
        });
        if (holoSlots.length > 0) {
          emit(d, 'holo_spawn', holoSlots.length, 'Golden Egg!', { slots: holoSlots });
          syncLiveSynergy(d);
        } else {
          emit(d, 'rule', goldCoins, 'Golden Egg!', { slots: picked });
        }
        paid(d, 'golden_goose');
        feat(d, 'gooseHatch');
      }
    }
  }

  // 9. Trash Compactor: shrink board by 1 card (crushing it into the enemy); at 6 cards SLAM Wipe & reopen!
  if (on(m.compactorCrushDamage) && d.status === 'playing' && d.foeHp > 0) {
    const baseline = g.compactorBaseline ?? Math.max(TRICK_RULES.compactorSlamFloor + 3, d.board.length);
    g.compactorBaseline = baseline;
    const slamFloor = TRICK_RULES.compactorSlamFloor;
    const triggerSlam = () => {
      const slamDmg = dealDamage(d, (m.compactorSlamDamage ?? 36) * d._setMultiplier * foeMultiplier(d));
      emit(d, 'hit', slamDmg, 'Compactor Slam!');
      paid(d, 'compactor');
      feat(d, 'compactorSlam');
      wipeBoard(d);
      const reopen = Math.max(0, baseline - d.board.length);
      if (reopen > 0) growBoard(d, reopen);
    };
    if (d.board.length > slamFloor) {
      shrinkBoard(d, 1, m.compactorCrushDamage);
      paid(d, 'compactor');
      if (d.board.length <= slamFloor && d.status === 'playing' && d.foeHp > 0) {
        triggerSlam();
      }
    } else {
      triggerSlam();
    }
  }
};

export const onMistakeGear = (d: Draft) => {
  const m = mods(d);
  const hasStickyOnBoard = d.board.some((c, i) => touchable(d, i) && isCardSticky(c));
  if (!(m.stickyProtectsSnowball && hasStickyOnBoard)) {
    d.gear.snowball = 0;
  }
  d.gear.glassReforgeStreak = 0;
  // Greedy Chest: a mistake loses what the chest grew, never its floor. Hot Potato: a mistake costs more while it is out.
  const floor = chestFloor(d);
  updateCards(d, d.board.map((c, i) => (touchable(d, i) && (c.chest ?? 0) > floor ? i : -1)).filter(i => i >= 0), c => ({ ...c, chest: floor }));
  if (on(m.potatoDamage)) {
    const hotSlots = d.board.map((c, i) => (touchable(d, i) && c.hot ? i : -1)).filter(i => i >= 0);
    if (hotSlots.length > 0) hurt(d, TRICK_RULES.potatoHearts, { source: 'potato', slots: hotSlots });
  }
  if (on(m.glassDamage) && !d.gear.glassBroken) shatterGlass(d, 'mistake');
};

export const onWaveStartGear = (d: Draft) => {
  d.gear = {
    ...d.gear,
    markerSeeded: false,
    albumPages: albumTraits(d.surge ? d.level.rules.attributes : d.attributes),
    glassBroken: false,
    glassSinceMs: d.elapsedMs,
    glassReforgeStreak: 0,
    lastSetSlots: [],
    mirrorMemory: [],
    tarRow: null,
    rustGoldStamped: {},
    pendulumSide: null,
    pendulumSwings: 0,
    bingoStamps: [],
    compactorBaseline: Math.max(TRICK_RULES.compactorSlamFloor + 3, d.board.length),
    lastMatchColors: undefined,
    lastMatchShapes: undefined,
    gooseBroken: false,
  };
};

/** On the fight clock: the Glass Sword's deadline and the Fog Lantern's flips. */
export const tickGear = (d: Draft) => {
  const m = mods(d);
  if (on(m.glassDamage) && !d.gear.glassBroken && d.elapsedMs - d.gear.glassSinceMs > glassWindowMsFor(d)) shatterGlass(d, 'too slow');

  // Single zero-allocation pre-scan of board timers (fog, curse, thorns, fuses)
  const board = d.board;
  const bLen = board.length;
  const now = d.elapsedMs;
  let dueFog: number[] | null = null;
  let dueCurseIds: string[] | null = null;
  let dueThorns: number[] | null = null;
  let hasAnyFuse = false;

  for (let i = 0; i < bLen; i++) {
    const c = board[i];
    if (c.fogFlipAt !== undefined && now >= c.fogFlipAt && touchable(d, i)) {
      if (!dueFog) dueFog = [];
      dueFog.push(i);
    }
    if (c.cursedUntil !== undefined && now >= c.cursedUntil && touchable(d, i)) {
      if (!dueCurseIds) dueCurseIds = [];
      dueCurseIds.push(c.id);
    }
    if (c.thornAt !== undefined && now >= c.thornAt && touchable(d, i)) {
      if (!dueThorns) dueThorns = [];
      dueThorns.push(i);
    }
    if (c.fuseAt !== undefined) {
      hasAnyFuse = true;
    }
  }

  if (dueFog) {
    liftFogSlots(d, dueFog);
  }

  // Cursed Idol: a curse that runs out leaves a boosted doubler card, or moves to a neighbour
  if (dueCurseIds) {
    const pinkHexActive = Boolean(m.curseFlipPink && d.attributes.includes('color'));
    let flippedAnyPink = false;
    for (const id of dueCurseIds) {
      const i = d.board.findIndex(c => c.id === id);
      if (i < 0 || !touchable(d, i)) continue;
      const next = getAdjacentIndices(i, d.board.length).filter(j => touchable(d, j) && isSelectable(d.board[j]) && !d.board[j].doubler);
      const spreads = next.length > 0 && d._rng.next() < 0.5;
      updateCards(d, [i], c => {
        const { cursedUntil: _u, locked: _l, ...rest } = c;
        if (!spreads && pinkHexActive && rest.color !== 'purple') flippedAnyPink = true;
        return spreads ? rest : { ...rest, doubler: true, ...(pinkHexActive ? { color: 'purple' as const } : {}) };
      });
      if (spreads) updateCards(d, [d._rng.pick(next)], c => ({ ...c, locked: true, cursedUntil: d.elapsedMs + TRICK_RULES.curseMs }));
      emit(d, 'rule', undefined, spreads ? 'The curse spreads' : `Curse lifted: ×${TRICK_RULES.curseMultiplier} card`, { slots: [i] });
    }
    if (flippedAnyPink) reflashVeiledShells(d, 1500);
  }

  // Thorn Bush: thorns left too long bite (skip cards already matched / leaving in d.replacing)
  if (dueThorns) {
    updateCards(d, dueThorns, c => {
      const { thornAt: _t, ...rest } = c;
      return rest;
    });
    emit(d, 'rule', dueThorns.length, 'Thorns bite', { slots: dueThorns });
    hurt(d, dueThorns.length, { source: 'thorn', slots: dueThorns });
  }

  // Long Fuse: hot in the last seconds (extra hot window capped at +2s), then a dud
  if (hasAnyFuse) {
    const fuseHotWindow = TRICK_RULES.fuseHotMs + Math.min(2000, m.fuseHotMs ?? 0);
    const burnt: number[] = [];
    const hot: number[] = [];
    for (let i = 0; i < d.board.length; i++) {
      const c = d.board[i];
      if (c.fuseAt === undefined) continue;
      if (d.elapsedMs >= c.fuseAt && touchable(d, i)) {
        burnt.push(i);
      } else if (!c.fuseHot && c.fuseAt - d.elapsedMs <= fuseHotWindow) {
        hot.push(i);
      }
    }
    if (hot.length > 0) updateCards(d, hot, c => ({ ...c, fuseHot: true }));
    if (burnt.length) {
      const burntIds = new Set(burnt.map(i => d.board[i].id));
      updateCards(d, burnt, c => {
        const { fuseAt: _a, fuseHot: _h, shackle: _s, twinOf: _tw, ...rest } = c;
        return { ...rest, isDud: true, fuseDud: true };
      });
      const orphanedPartners = d.board
        .map((c, i) => ((c.shackle && burntIds.has(c.shackle)) || (c.twinOf && burntIds.has(c.twinOf)) ? i : -1))
        .filter(i => i >= 0);
      if (orphanedPartners.length) {
        updateCards(d, orphanedPartners, c => {
          const next = { ...c };
          if (next.shackle && burntIds.has(next.shackle)) delete next.shackle;
          if (next.twinOf && burntIds.has(next.twinOf)) delete next.twinOf;
          return next;
        });
      }
      emit(d, 'rule', burnt.length, 'Fuse burnt out', { slots: burnt });
    }
  }

  // Hot Potato: jumps to a neighbour
  if (on(m.potatoDamage) && d.elapsedMs >= d.gear.potatoAtMs) {
    const i = d.board.findIndex((c, idx) => touchable(d, idx) && c.hot);
    const next = i < 0 ? [] : getAdjacentIndices(i, d.board.length).filter(j => touchable(d, j) && isSelectable(d.board[j]));
    if (next.length) {
      updateCards(d, [i], c => ({ ...c, hot: false }));
      updateCards(d, [d._rng.pick(next)], c => ({ ...c, hot: true }));
    }
    d.gear.potatoAtMs = d.elapsedMs + potatoMs(d);
  }
};

/** A random card a trick can sit on: matchable, not on its way out, not already carrying a trick's marker. */
const freeSlots = (d: Draft): number[] => {
  const out: number[] = [];
  const board = d.board;
  for (let i = 0; i < board.length; i++) {
    const c = board[i];
    if (
      touchable(d, i) &&
      isSelectable(c) &&
      !c.isWild &&
      !c.shackle &&
      !c.hot &&
      c.chest === undefined &&
      !c.thawed &&
      !c.doubler &&
      !c.magnet &&
      !c.isGiant &&
      !c.giantHostId &&
      !c.goldenEgg
    ) {
      out.push(i);
    }
  }
  return out;
};

/** One marker of a kind on the board while its trick is on, none while it is off. */
const keepOne = (d: Draft, active: boolean, has: (c: Card) => boolean, place: (c: Card) => Card, clear: (c: Card) => Card) => {
  const board = d.board;
  let marked: number[] | null = null;
  for (let i = 0; i < board.length; i++) {
    if (has(board[i])) {
      if (!marked) marked = [];
      marked.push(i);
    }
  }
  if (!active) {
    if (marked) updateCards(d, marked, clear);
    return;
  }
  if (!marked) {
    const free = freeSlots(d);
    if (free.length) updateCards(d, [d._rng.pick(free)], place);
  }
};

/**
 * The board always holds a Set. Tricks can take cards out of play (curses,
 * ice, burnt fuses), so when none is left: clear burnt fuses, then lift
 * curses, then re-deal a few plain cards.
 * Returns `true` if any card was recycled from the board.
 */
const ensureSet = (d: Draft, mayHaveFuseDud = true): boolean => {
  let recycled = false;
  const allowLockedCurse = canMatchLockedCurse(d);
  if (mayHaveFuseDud) {
    let duds: number[] | null = null;
    for (let i = 0; i < d.board.length; i++) {
      if (d.board[i].fuseDud && touchable(d, i)) {
        if (!duds) duds = [];
        duds.push(i);
      }
    }
    if (duds && duds.length > TRICK_RULES.fuseDuds) {
      recycle(d, duds.slice(0, duds.length - TRICK_RULES.fuseDuds), { quiet: true });
      recycled = true;
    }
  }
  if (
    !recycled &&
    d.replacing.length === 0 &&
    d._verifiedSetBoard === d.board &&
    d._verifiedSetAttrs === d.attributes &&
    d._verifiedSetAllowLocked === allowLockedCurse
  ) {
    return false;
  }
  const none = () => {
    const live = d.replacing.length === 0 ? d.board : d.board.filter(c => !d.replacing.includes(c.id));
    return !hasAnySet(live, d.attributes, allowLockedCurse);
  };
  if (!none()) {
    if (d.replacing.length === 0) {
      d._verifiedSetBoard = d.board;
      d._verifiedSetAttrs = d.attributes;
      d._verifiedSetAllowLocked = allowLockedCurse;
    }
    return recycled;
  }
  const left = d.board.map((c, i) => (c.fuseDud && touchable(d, i) ? i : -1)).filter(i => i >= 0);
  if (left.length) {
    recycle(d, left, { quiet: true });
    recycled = true;
  }
  if (!none()) return recycled;
  updateCards(
    d,
    d.board.map((c, i) => (touchable(d, i) && c.cursedUntil !== undefined ? i : -1)).filter(i => i >= 0),
    c => {
      const { cursedUntil: _u, locked: _l, ...rest } = c;
      return rest;
    }
  );
  if (!none()) return recycled;
  // Unlock frozen, locked, or face-down touchable cards when the board is still deadlocked
  const lockedOrHidden = d.board
    .map((c, i) => (touchable(d, i) && ((c.frozen ?? 0) > 0 || c.locked || c.isFaceDown) ? i : -1))
    .filter(i => i >= 0);
  if (lockedOrHidden.length) {
    updateCards(d, lockedOrHidden, c => {
      const { frozen: _f, locked: _l, cursedUntil: _u, fogFlipAt: _at, fogBonus: _fb, ...rest } = c;
      return { ...rest, isFaceDown: false };
    });
  }
  if (!none()) return recycled;
  // Dissolve any live Giant Card if the board is deadlocked (un-hides 3 shadow cards immediately without touching in-replacing Giant Cards!)
  if (d.board.some(c => (c.isGiant || c.giantHostId) && !d.replacing.includes(c.id))) {
    const replacingSet = new Set(d.replacing);
    const dissolvedShadowIds = new Set<string>();
    d.board = d.board.map(c => {
      if (!c.isGiant && !c.giantHostId) return c;
      if (replacingSet.has(c.id) || (c.giantHostId && replacingSet.has(c.giantHostId))) return c;
      if (c.giantHostId) dissolvedShadowIds.add(c.id);
      const { isGiant: _g, giantFootprint: _fp, giantHostId: _h, ...rest } = c;
      return rest;
    });
    if (dissolvedShadowIds.size > 0 && d.replacing.length > 0) {
      d.replacing = d.replacing.filter(id => !dissolvedShadowIds.has(id));
    }
    if (!none()) return recycled;
  }
  // Last-resort deadlock rescue on tiny boards (e.g. 4-card World Eater + Ash Dud + Ice Block):
  // clear non-fuse duds on minimum touchable cards until a Set exists or we can recycle.
  const nonFuseDuds = d.board
    .map((c, i) => (touchable(d, i) && c.isDud && !c.fuseDud ? i : -1))
    .filter(i => i >= 0);
  for (const dudIdx of nonFuseDuds) {
    updateCards(d, [dudIdx], c => ({ ...c, isDud: false }));
    if (!none()) return recycled;
  }
  const plain = d._rng.shuffle(freeSlots(d)).slice(0, 3);
  if (plain.length) {
    recycle(d, plain, { quiet: true });
    recycled = true;
  }
  if (none()) {
    const anyTouchable = d._rng.shuffle(d.board.map((_, i) => i).filter(i => touchable(d, i))).slice(0, 3);
    if (anyTouchable.length) {
      recycle(d, anyTouchable, { quiet: true });
      recycled = true;
    }
  }
  return recycled;
};

const reconcileTwins = (d: Draft) => {
  if (!d.board.some(c => c.twinOf)) return;
  const byId = new Map(d.board.map(c => [c.id, c]));
  const partner = new Map<string, string>();
  // (two cards dealt at once can pick the same card to copy: the first keeps it, the other is an ordinary card)
  for (const c of d.board) {
    if (!c.twinOf || c.isDud) continue;
    const target = byId.get(c.twinOf);
    if (!target || target.isDud || partner.has(c.id) || partner.has(c.twinOf)) continue;
    partner.set(c.id, c.twinOf);
    partner.set(c.twinOf, c.id);
  }
  const stale = d.board.map((c, i) => (c.twinOf !== partner.get(c.id) ? i : -1)).filter(i => i >= 0);
  updateCards(d, stale, c => {
    const { twinOf: _old, ...rest } = c;
    const p = partner.get(c.id);
    return p ? { ...rest, twinOf: p } : rest;
  });
};

const reconcileChainGang = (d: Draft, m: ReturnType<typeof mods>) => {
  const active = on(m.chainDamage);
  let chained: number[] | null = null;
  for (let i = 0; i < d.board.length; i++) {
    if (d.board[i].shackle) {
      if (!chained) chained = [];
      chained.push(i);
    }
  }
  if (!active && !chained) return;
  const chainedList = chained ?? [];
  const byId = chainedList.length === 2 ? new Map(d.board.map(c => [c.id, c])) : null;
  const paired =
    chainedList.length === 2 &&
    byId !== null &&
    chainedList.every(i => !d.board[i].isDud && byId.get(d.board[i].shackle!)?.shackle === d.board[i].id);
  if (!active || !paired) {
    if (chainedList.length > 0) {
      updateCards(d, chainedList, c => {
        const { shackle: _s, ...rest } = c;
        return rest;
      });
    }
    // Purge stale Chain Gang connections when its pair breaks/clears so Chain Gang never leaks ghost links
    if (d.connections.some(c => c.createdBy === 'weapon:chain-gang')) {
      d.connections = d.connections.filter(c => c.createdBy !== 'weapon:chain-gang');
    }
    if (active) {
      // Chain two cards of a Set that is on the board, so the pair can usually be matched together
      const free = new Set(freeSlots(d));
      const allowLocked = canMatchLockedCurse(d);
      const liveBoard = d.replacing.length === 0 ? d.board : d.board.filter(c => !d.replacing.includes(c.id));
      const rawSets = allSets(liveBoard, d.attributes, allowLocked);
      const mapFreeSlots = (set: Card[]) => set.map(c => d.board.findIndex(x => x.id === c.id)).filter(i => free.has(i));
      const lockSameNum = Boolean(m.chainSameNumberLock && d.attributes.includes('number'));
      const isSameNumberSet = (set: Card[]) => {
        const concrete = set.filter(c => !c.isWild);
        return concrete.length <= 1 || concrete.every(c => c.number === concrete[0].number);
      };
      const sameNumSets = lockSameNum
        ? rawSets.filter(isSameNumberSet).map(mapFreeSlots).filter(slots => slots.length >= 2)
        : [];
      const sets = rawSets.map(mapFreeSlots).filter(slots => slots.length >= 2);
      const poolSets = sameNumSets.length > 0 ? sameNumSets : sets;
      const [a, b] = poolSets.length ? d._rng.shuffle(d._rng.pick(poolSets)) : d._rng.shuffle([...free]);
      if (a !== undefined && b !== undefined) {
        const [ida, idb] = [d.board[a].id, d.board[b].id];
        let sharedNum: 1 | 2 | 3 | undefined;
        if (lockSameNum && d.board[a].number !== d.board[b].number) {
          // Only overwrite b.number if (a, b) STILL belong to a live valid Set afterward (never shatter Chain Gang's matchable pair or deadlock the board!)
          const candNum = d.board[a].number;
          const trialLive = liveBoard.map(c => (c.id === idb ? { ...c, number: candNum } : c));
          const pairSolvable = allSets(trialLive, d.attributes, allowLocked).some(
            s => s.some(x => x.id === ida) && s.some(x => x.id === idb)
          );
          if (pairSolvable) sharedNum = candNum;
        }
        updateCards(d, [a], c => ({ ...c, shackle: idb }));
        updateCards(d, [b], c => ({ ...c, shackle: ida, ...(sharedNum !== undefined ? { number: sharedNum } : {}) }));
        if (sharedNum !== undefined) reflashVeiledShells(d, 1500);
        // D7: Chain Gang places a real BoardConnection Link between its shackled slots!
        if (!arePositionsConnected(d.connections, a, b)) {
          addConnection(d, a, b, 'weapon:chain-gang');
          emit(d, 'link', 1, undefined, { slots: [a, b], source: 'weapon:chain-gang' });
        }
      }
    }
  } else {
    const [a, b] = chainedList;
    if (!arePositionsConnected(d.connections, a, b)) {
      addConnection(d, a, b, 'weapon:chain-gang');
    }
    if (m.chainSameNumberLock && d.attributes.includes('number') && d.board[a].number !== d.board[b].number) {
      const ida = d.board[a].id;
      const idb = d.board[b].id;
      const candNum = d.board[a].number;
      const allowLocked = canMatchLockedCurse(d);
      const liveBoard = d.replacing.length === 0 ? d.board : d.board.filter(c => !d.replacing.includes(c.id));
      const trialLive = liveBoard.map(c => (c.id === idb ? { ...c, number: candNum } : c));
      if (
        allSets(trialLive, d.attributes, allowLocked).some(
          s => s.some(x => x.id === ida) && s.some(x => x.id === idb)
        )
      ) {
        updateCards(d, [b], c => ({ ...c, number: candNum }));
        reflashVeiledShells(d, 1500);
      }
    }
  }
};

const reconcileTarRows = (d: Draft, m: ReturnType<typeof mods>) => {
  const active = on(m.tarDamage);
  if (!active) {
    d.gear.tarRow = null;
    let staleTar: number[] | null = null;
    for (let i = 0; i < d.board.length; i++) {
      if (d.board[i].tar) {
        if (!staleTar) staleTar = [];
        staleTar.push(i);
      }
    }
    if (staleTar) {
      updateCards(d, staleTar, (c): Card => {
        const { tar: _t, ...rest } = c;
        if ((rest.bounty ?? 0) > 0 || (rest.cairnTier ?? 0) > 0) return rest;
        return { ...rest, health: undefined, wasSticky: false };
      });
    }
    return;
  }
  if (d.gear.tarRow === null) d.gear.tarRow = Math.floor(d._rng.next() * Math.ceil(d.board.length / GRID_COLS));
  const sticky = tarRows(d);
  let diff: number[] | null = null;
  for (let i = 0; i < d.board.length; i++) {
    if (d.replacing.includes(d.board[i].id)) continue;
    const inTar = sticky.includes(Math.floor(i / GRID_COLS)) && !d.board[i].giantHostId;
    if (inTar !== !!d.board[i].tar) {
      if (!diff) diff = [];
      diff.push(i);
    }
  }
  if (diff) {
    updateCards(d, diff, (c): Card => {
      if (!c.tar) return { ...c, tar: 1, health: Math.max(c.health ?? 1, 2), wasSticky: undefined };
      const { tar: _t, ...rest } = c;
      if ((rest.bounty ?? 0) > 0 || (rest.cairnTier ?? 0) > 0) return rest;
      return { ...rest, health: undefined, wasSticky: false };
    });
  }
};

/** Keep the tricks' markers true after any change (a weapon picked up mid-fight, a marked card destroyed). */
export const syncGear = (d: Draft) => {
  if (d.status !== 'playing') return;
  const m = mods(d);
  // Freeze Collector's Album pages once per wave so Shading Surge never shifts the goalpost mid-album
  if (!d.gear.albumPages) d.gear.albumPages = albumTraits(d.surge ? d.level.rules.attributes : d.attributes);
  if (on(m.bountyDamage)) {
    const invalidBounty =
      !d.gear.bounty ||
      !d.attributes.includes(d.gear.bounty.attribute) ||
      (!!d.surge && d.gear.bounty.attribute === 'shading');
    if (invalidBounty) rollBounty(d);
  }
  if (on(m.magnetDamage) && !d.gear.markerSeeded) {
    d.gear.markerSeeded = true;
    placeMarkerMarks(d);
  }

  // Single-pass board flag scan skips inactive trick reconcilers and avoids closure allocs on quiet ticks.
  const board = d.board;
  let flags = 0;
  let wildCount = 0;
  for (let i = 0; i < board.length; i++) {
    const c = board[i];
    if (c.twinOf) flags |= 1;
    if (c.isWild) wildCount++;
    if (c.shackle) flags |= 2;
    if (c.tar) flags |= 4;
    if ((c.frozen ?? 0) > 0 || c.thawed) flags |= 8;
    if (c.chest !== undefined) flags |= 16;
    if (c.hot) flags |= 32;
    if (c.fuseDud) flags |= 64;
  }

  // Twins point at each other, and a twin whose partner left is an ordinary card again
  if (flags & 1) reconcileTwins(d);
  // One wild card at a time
  const wildMax = 1 + Math.round(m.wildMax ?? 0);
  if (wildCount > wildMax) {
    let seenWilds = 0;
    const extraWilds: number[] = [];
    for (let i = 0; i < d.board.length; i++) {
      if (d.board[i].isWild) {
        seenWilds++;
        if (seenWilds > wildMax) extraWilds.push(i);
      }
    }
    if (extraWilds.length > 0) updateCards(d, extraWilds, c => ({ ...c, isWild: false }));
  }

  // Chain Gang: exactly two cards chained to each other
  if (on(m.chainDamage) || (flags & 2)) {
    reconcileChainGang(d, m);
  }

  // Twin Links: ensure any live Twin pair on board is Linked
  if (m.twinAutoLink && (flags & 1)) {
    const seenPairs = new Set<string>();
    d.board.forEach((c, i) => {
      if (!c.twinOf) return;
      const partnerIdx = d.board.findIndex(x => x.id === c.twinOf);
      if (partnerIdx < 0 || partnerIdx === i) return;
      const key = `${Math.min(i, partnerIdx)}:${Math.max(i, partnerIdx)}`;
      if (seenPairs.has(key)) return;
      seenPairs.add(key);
      if (!arePositionsConnected(d.connections, i, partnerIdx)) {
        addConnection(d, i, partnerIdx);
      }
    });
  }

  // Tar Pit: one sticky row a wave; a card that lands in it is sticky, one that leaves it clears non-Piñata health
  if (on(m.tarDamage) || (flags & 4)) {
    reconcileTarRows(d, m);
  } else if (d.gear.tarRow !== null) {
    d.gear.tarRow = null;
  }

  // One Ice Block (frozen, or thawed and waiting to be matched), one Greedy Chest, one Hot Potato
  if (on(m.frozenDamage) || (flags & 8)) {
    keepOne(d, on(m.frozenDamage), c => (c.frozen ?? 0) > 0 || !!c.thawed,
      c => ({ ...c, frozen: Math.max(2, TRICK_RULES.iceSets - Math.round(m.iceSetsLess ?? 0)), locked: true }),
      c => { const { frozen: _f, locked: _l, ...rest } = c; return (c.frozen ?? 0) > 0 ? rest : c; });
  }
  if (on(m.chestStart) || (flags & 16)) {
    keepOne(d, on(m.chestStart), c => c.chest !== undefined,
      c => ({ ...c, chest: chestFloor(d) }),
      c => { const { chest: _c, ...rest } = c; return rest; });
  }
  if (on(m.potatoDamage) || (flags & 32)) {
    const hadPotato = (flags & 32) !== 0;
    keepOne(d, on(m.potatoDamage), c => !!c.hot, c => ({ ...c, hot: true }), c => ({ ...c, hot: false }));
    if (on(m.potatoDamage) && !hadPotato) d.gear.potatoAtMs = d.elapsedMs + potatoMs(d);
  }

  // Trash Compactor: remember wave baseline once board is dealt
  if (on(m.compactorCrushDamage) && !d.gear.compactorBaseline) {
    d.gear.compactorBaseline = Math.max(TRICK_RULES.compactorSlamFloor + 3, d.board.length);
  }

  // Giant Card: maintain one valid 2×2 merged block on boards with >= 9 cards (guaranteed Set preserved)
  const hasGiantOnBoard = d.board.some(c => c.isGiant || c.giantHostId);
  if (on(m.giantCardMult) || hasGiantOnBoard) {
    reconcileGiantCard(d, m);
  }

  // Golden Goose: maintain 1 fragile Golden Egg on the board until broken for this wave
  const hasEgg = d.board.some(c => c.goldenEgg);
  if ((on(m.gooseHoloChance) && !d.gear.gooseBroken) || hasEgg) {
    const activeGoose = on(m.gooseHoloChance) && !d.gear.gooseBroken;
    keepOne(
      d,
      activeGoose,
      c => !!c.goldenEgg,
      c => ({ ...c, goldenEgg: true }),
      c => {
        const { goldenEgg: _e, ...rest } = c;
        return rest;
      }
    );
  }

  // Neat Freak: ensure board starts neatly sorted (refill also re-sorts after every replacement)
  if (on(m.neatClusterPct) && d.board.length > 1) {
    sortBoardNeatly(d);
  }

  if (ensureSet(d, (flags & 64) !== 0)) {
    // Re-reconcile pair symmetry & Tar rows if `ensureSet` recycled any burnt dud or plain card
    reconcileTwins(d);
    reconcileChainGang(d, m);
    reconcileTarRows(d, m);
    if (on(m.neatClusterPct) && d.board.length > 1) sortBoardNeatly(d);
  }

  // Keystone Crown: crown top N hub cards (pure scanning utility, zero bonus damage!)
  const hasKeystone = d.board.some(c => (c.keystoneCount ?? 0) > 0);
  if (on(m.keystoneCrowns) || hasKeystone) {
    reconcileKeystoneCrowns(d, on(m.keystoneCrowns) ? Math.min(6, Math.round(m.keystoneCrowns)) : 0);
  }
};

/** Reconcile Giant Card 2×2 merged block (anchor + 3 unselectable shadow slots). */
const reconcileGiantCard = (d: Draft, m: ReturnType<typeof mods>) => {
  const active = on(m.giantCardMult) && d.board.length >= 9;
  const clearAllGiant = () => {
    if (!d.board.some(c => c.isGiant || c.giantHostId)) return;
    const dissolvedShadowIds = new Set<string>();
    d.board = d.board.map(c => {
      if (!c.isGiant && !c.giantHostId) return c;
      if (c.giantHostId) dissolvedShadowIds.add(c.id);
      const { isGiant: _g, giantFootprint: _fp, giantHostId: _h, ...rest } = c;
      return rest;
    });
    if (dissolvedShadowIds.size > 0 && d.replacing.length > 0) {
      d.replacing = d.replacing.filter(id => !dissolvedShadowIds.has(id));
    }
  };
  if (!active) {
    clearAllGiant();
    return;
  }
  // Verify existing Giant Card is intact (1 anchor + 3 matching shadows in a valid 2×2 block)
  const anchors = d.board.map((c, i) => (c.isGiant ? i : -1)).filter(i => i >= 0);
  if (anchors.length === 1) {
    const aIdx = anchors[0];
    const anchor = d.board[aIdx];
    // Preserve anchor + shadow linkage while a matched Giant Card is awaiting REPLACE
    if (d.replacing.includes(anchor.id)) return;
    const fp = anchor.giantFootprint;
    const expected = [aIdx, aIdx + 1, aIdx + GRID_COLS, aIdx + GRID_COLS + 1];
    const validPos =
      aIdx % GRID_COLS < GRID_COLS - 1 &&
      expected[3] < d.board.length &&
      Array.isArray(fp) &&
      fp.length === 4 &&
      fp.every((v, k) => v === expected[k]) &&
      expected.slice(1).every(s => d.board[s]?.giantHostId === anchor.id && !d.replacing.includes(d.board[s].id));
    if (validPos) return;
  }
  clearAllGiant();

  // Pick a fresh 2×2 block whose merge still leaves >= 1 valid Set on the board
  const rows = Math.floor(d.board.length / GRID_COLS);
  const candidates: number[][] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < GRID_COLS - 1; c++) {
      const block = [r * GRID_COLS + c, r * GRID_COLS + c + 1, (r + 1) * GRID_COLS + c, (r + 1) * GRID_COLS + c + 1];
      if (block[3] >= d.board.length) continue;
      const clean = block.every(idx => {
        const card = d.board[idx];
        return (
          touchable(d, idx) &&
          isSelectable(card) &&
          !card.shackle &&
          !card.hot &&
          card.chest === undefined &&
          !card.goldenEgg &&
          !card.isWild &&
          !card.hasBomb &&
          !card.hasCountdown &&
          !card.snare &&
          card.thornAt === undefined &&
          card.fuseAt === undefined &&
          !(card.cairnTier && card.cairnTier > 0) &&
          !isCardEmber(card) &&
          !(card.bounty && card.bounty > 0) &&
          !card.tar &&
          (card.health ?? 1) <= 1 &&
          !card.veiled
        );
      });
      if (clean) candidates.push(block);
    }
  }
  const allowLocked = canMatchLockedCurse(d);
  for (const block of d._rng.shuffle(candidates)) {
    const [aIdx, s1, s2, s3] = block;
    const anchorId = d.board[aIdx].id;
    const trial = d.board.map((c, i) => {
      if (i === aIdx) {
        let next: Card = { ...c, isGiant: true, giantFootprint: block };
        if (m.giantCardAutoHolo) next = stampCardHolo(next, 'weapon:giant-card');
        return next;
      }
      if (i === s1 || i === s2 || i === s3) {
        return { ...c, giantHostId: anchorId, selected: false };
      }
      return c;
    });
    const live = d.replacing.length === 0 ? trial : trial.filter(c => !d.replacing.includes(c.id));
    if (hasAnySet(live, d.attributes, allowLocked)) {
      d.board = trial;
      if (m.giantCardAutoHolo) syncLiveSynergy(d);
      return;
    }
  }
};

/** Reconcile Keystone Crown hub counts across the live board (top N cards belonging to the most valid Sets). */
const reconcileKeystoneCrowns = (d: Draft, maxCrowns: number) => {
  if (maxCrowns <= 0) {
    if (d.board.some(c => c.keystoneCount !== undefined)) {
      d.board = d.board.map(c => {
        if (c.keystoneCount === undefined) return c;
        const { keystoneCount: _k, ...rest } = c;
        return rest;
      });
    }
    return;
  }
  const live = d.replacing.length === 0 ? d.board : d.board.filter(c => !d.replacing.includes(c.id));
  const counts = computeKeystoneCounts(live, d.attributes, canMatchLockedCurse(d));
  const ranked = [...counts.entries()]
    .filter(([, cnt]) => cnt > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, maxCrowns);
  const topMap = new Map<string, number>(ranked);
  let changed = false;
  for (let i = 0; i < d.board.length; i++) {
    const want = topMap.get(d.board[i].id);
    if (d.board[i].keystoneCount !== want) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  d.board = d.board.map(c => {
    const want = topMap.get(c.id);
    if (want === undefined) {
      if (c.keystoneCount === undefined) return c;
      const { keystoneCount: _k, ...rest } = c;
      return rest;
    }
    return c.keystoneCount === want ? c : { ...c, keystoneCount: want };
  });
};

// ─── Trick-state mutation primitives (rules/engine.ts verbs for Trick+Trick evolutions) ──

/**
 * Fast-forward beneficial trick timers (Fog lift, Curse → ×2, Ice thaw, Rust aging,
 * Fuse → hot window) without ever penalizing lethal/negative timers (Thorns, Fuse dud, Glass shatter, Potato).
 */
export const advanceTricks = (d: Draft, ms: number) => {
  if (ms <= 0) return;
  const m = mods(d);
  const steps = Math.max(1, Math.floor(ms / 3000));

  // 1. Fog Lantern: shorten fogFlipAt and lift any fog that reaches due time via shared liftFogSlots
  const fogIdx = d.board.map((c, i) => (touchable(d, i) && c.fogFlipAt !== undefined ? i : -1)).filter(i => i >= 0);
  if (fogIdx.length) {
    const liftedFog: number[] = [];
    const shortenFog: number[] = [];
    for (const slot of fogIdx) {
      const nextAt = d.board[slot].fogFlipAt! - ms;
      if (d.elapsedMs >= nextAt) liftedFog.push(slot);
      else shortenFog.push(slot);
    }
    if (shortenFog.length) {
      updateCards(d, shortenFog, c => ({ ...c, fogFlipAt: c.fogFlipAt! - ms }));
    }
    if (liftedFog.length) {
      liftFogSlots(d, liftedFog);
    }
  }

  // 2. Cursed Idol: shorten cursedUntil; any curse that finishes becomes a guaranteed boosted card (no penalty spread)
  const pinkHexActive = Boolean(m.curseFlipPink && d.attributes.includes('color'));
  const cursedIdx = d.board.map((c, i) => (touchable(d, i) && c.cursedUntil !== undefined ? i : -1)).filter(i => i >= 0);
  const liftedCurse: number[] = [];
  if (cursedIdx.length) {
    updateCards(d, cursedIdx, c => {
      const nextUntil = c.cursedUntil! - ms;
      if (d.elapsedMs >= nextUntil) {
        const slot = d.board.indexOf(c);
        if (slot >= 0) liftedCurse.push(slot);
        const { cursedUntil: _u, locked: _l, ...rest } = c;
        return { ...rest, doubler: true, ...(pinkHexActive ? { color: 'purple' as const } : {}) };
      }
      return { ...c, cursedUntil: nextUntil };
    });
    if (liftedCurse.length) {
      if (pinkHexActive) reflashVeiledShells(d, 1500);
      emit(d, 'rule', undefined, `Curse lifted: ×${TRICK_RULES.curseMultiplier} card`, { slots: liftedCurse });
    }
  }

  // 3. Long Fuse: pull un-hot fuses into the bonus hot window without burning them out as duds
  const hotWindow = TRICK_RULES.fuseHotMs + Math.min(2000, m.fuseHotMs ?? 0);
  const fuseIdx = d.board
    .map((c, i) => (c.fuseAt !== undefined && !c.fuseHot && touchable(d, i) ? i : -1))
    .filter(i => i >= 0);
  if (fuseIdx.length) {
    updateCards(d, fuseIdx, c => {
      const safeFloor = d.elapsedMs + Math.min(2500, hotWindow);
      const nextAt = Math.max(safeFloor, c.fuseAt! - ms);
      const isHot = nextAt - d.elapsedMs <= hotWindow;
      return { ...c, fuseAt: nextAt, ...(isHot ? { fuseHot: true } : {}) };
    });
  }

  // 4. Ice Block: chip frozen counter toward thaw (honoring iceDamageBonus & Frozen Echo Bank)
  const iceIdx = d.board.map((c, i) => (touchable(d, i) && (c.frozen ?? 0) > 0 ? i : -1)).filter(i => i >= 0);
  if (iceIdx.length) {
    const effIceDmg = Math.round((m.frozenDamage ?? 0) + (d.fightScaling?.iceDamageBonus ?? 0));
    let thawed = 0;
    updateCards(d, iceIdx, c => {
      const frozen = (c.frozen ?? 0) - steps;
      if (frozen > 0) return { ...c, frozen };
      thawed += 1;
      const { frozen: _f, locked: _l, ...rest } = c;
      return addCardPower(stampCardHolo({ ...rest, thawed: true }, 'weapon:ice-block'), effIceDmg, 'weapon:ice-block');
    });
    if (thawed > 0) {
      syncLiveSynergy(d);
      if (m.suppressEchoesWhileFrozen && (d.bankedEchoes ?? 0) > 0) {
        const releaseCount = Math.min(d.bankedEchoes ?? 0, m.suppressEchoesWhileFrozen.maxBank);
        const nextBank = Math.max(0, (d.bankedEchoes ?? 0) - releaseCount);
        d.bankedEchoes = nextBank;
        d.evoCounters = { ...(d.evoCounters ?? {}), bankedEchoes: nextBank };
        for (let k = 0; k < releaseCount; k++) {
          d._hooks.autoSet(d, { bypassBank: true, source: 'weapon:ice-block' });
        }
      }
    }
  }

  // 5. Rust: age rusting cards toward golden transformation
  if (on(m.rustGold)) {
    const target = rustSets(d);
    const rustIdx = d.board
      .map((c, i) => (!c.rusted && isSelectable(c) && touchable(d, i) && (c.rust ?? 0) > 0 ? i : -1))
      .filter(i => i >= 0);
    if (rustIdx.length) {
      const gold = Math.round(m.rustGold);
      updateCards(d, rustIdx, c => {
        const nextRust = (c.rust ?? 0) + steps;
        if (nextRust >= target) {
          d.gear.rustGoldStamped = { ...(d.gear.rustGoldStamped ?? {}), [c.id]: gold };
          const { rust: _r, ...rest } = c;
          return addCardPower({ ...rest, rusted: true, bonusMoney: (c.bonusMoney ?? 0) + TRICK_RULES.rustCoins }, gold, 'weapon:rust');
        }
        return { ...c, rust: nextRust };
      });
    }
  }

  // 6. Greedy Chest: grow live chests by effective growth rate * steps (honoring chestCompactMode)
  const chestGrowthAmt =
    m.chestCompactMode && d.board.length < 12
      ? m.chestCompactMode.growthPerSet
      : (m.chestGrowth ?? 0);
  if (chestGrowthAmt > 0) {
    const chestIdx = d.board.map((c, i) => (c.chest !== undefined && touchable(d, i) ? i : -1)).filter(i => i >= 0);
    if (chestIdx.length) {
      updateCards(d, chestIdx, c => ({ ...c, chest: (c.chest ?? 0) + chestGrowthAmt * steps }));
    }
  }
};

/** Reset Collector's Album to start a fresh collection (`resetAlbum`). */
export const resetAlbum = (d: Draft) => {
  d.gear.album = [];
};

/** Spawn `count` fresh Greedy Chests on free board slots (`spawnChests`). */
export const spawnChests = (d: Draft, count: number): number => {
  if (count <= 0) return 0;
  const free = freeSlots(d);
  const chosen = d._rng.shuffle(free).slice(0, count);
  if (chosen.length === 0) return 0;
  const floor = Math.max(10, chestFloor(d) || 12);
  updateCards(d, chosen, c => ({ ...c, chest: floor }));
  emit(d, 'rule', chosen.length, 'Chests!', { slots: chosen });
  return chosen.length;
};

/** Unlock every locked Cursed card on board immediately for `damageEach` (`unlockAllCurses`). */
export const unlockAllCurses = (d: Draft, damageEach: number): number => {
  const locked = d.board
    .map((c, i) => (touchable(d, i) && c.cursedUntil !== undefined ? i : -1))
    .filter(i => i >= 0);
  if (locked.length === 0) return 0;
  const pinkHexActive = Boolean(mods(d).curseFlipPink && d.attributes.includes('color'));
  updateCards(d, locked, c => {
    const { cursedUntil: _u, locked: _l, ...rest } = c;
    return { ...rest, doubler: true, ...(pinkHexActive ? { color: 'purple' as const } : {}) };
  });
  if (pinkHexActive) reflashVeiledShells(d, 1500);
  if (damageEach > 0) {
    const dealt = dealDamage(d, locked.length * damageEach * d._setMultiplier * foeMultiplier(d));
    if (dealt > 0) emit(d, 'hit', dealt, 'Hex Unlocked!', { slots: locked });
  }
  bumpSynergy(d, 'hazards', locked.length);
  return locked.length;
};

/** Sprout `count` new Thorn cards on selectable non-thorned board slots (`sproutThorns`). */
export const sproutThorns = (d: Draft, count: number, bonusDamage?: number): number => {
  if (count <= 0) return 0;
  const candidates = d.board
    .map((c, i) => (touchable(d, i) && isSelectable(c) && c.thornAt === undefined ? i : -1))
    .filter(i => i >= 0);
  const chosen = d._rng.shuffle(candidates).slice(0, count);
  if (chosen.length === 0) return 0;
  const thornAt = freshThornAt(d);
  updateCards(d, chosen, c => ({
    ...c,
    thornAt,
    ...(bonusDamage && bonusDamage > 0 ? { bonusPoints: (c.bonusPoints ?? 0) + bonusDamage } : {}),
  }));
  emit(d, 'rule', chosen.length, 'Thorns!', { slots: chosen });
  return chosen.length;
};

/** Detonate every live Long Fuse card on board (and optionally trigger a full Board Wipe). */
export const detonateFuses = (d: Draft, triggerWipe?: boolean): number => {
  const fused = d.board
    .map((c, i) => (touchable(d, i) && c.fuseAt !== undefined ? i : -1))
    .filter(i => i >= 0);
  if (fused.length === 0) return 0;
  const m = mods(d);
  const perFuse = Math.max(10, (m.fuseDamage ?? 12) + (d.fightScaling?.fuseDamageBonus ?? 0));
  const dealt = dealDamage(d, fused.length * perFuse * d._setMultiplier * foeMultiplier(d));
  emit(d, 'blast', dealt, String(fused.length), { slots: fused, cards: fused.map(i => d.board[i]) });
  bumpSynergy(d, 'hazards', fused.length);
  for (let k = 0; k < fused.length; k++) {
    notifyEvoEvent(d, { on: 'hazard', hazardKind: 'fuse' });
    paid(d, 'fuse');
  }
  if (triggerWipe) {
    wipeBoard(d);
  } else {
    recycle(d, fused);
  }
  return fused.length;
};

/** Safely defuse all live Long Fuse cards on board (canceling fire, paying heal/hint if >=1 defused). */
export const defuseFuses = (d: Draft, opts?: { healIfAny?: number; hintIfAny?: number }): number => {
  const fused = d.board
    .map((c, i) => (touchable(d, i) && (c.fuseAt !== undefined || c.fuseHot) ? i : -1))
    .filter(i => i >= 0);
  if (fused.length === 0) return 0;
  updateCards(d, fused, c => {
    const { fuseAt: _a, fuseHot: _h, ...rest } = c;
    return rest;
  });
  bumpSynergy(d, 'hazards', fused.length);
  for (let k = 0; k < fused.length; k++) notifyEvoEvent(d, { on: 'hazard', hazardKind: 'fuse' });
  emit(d, 'trap_defused', undefined, 'fuse', { slots: fused });
  if (opts?.healIfAny && opts.healIfAny > 0) heal(d, opts.healIfAny);
  if (opts?.hintIfAny && opts.hintIfAny > 0) addHints(d, opts.hintIfAny);
  return fused.length;
};

/** Pass Hot Potato automatically for bonus damage and optional permanent slot power. */
export const passHotPotato = (d: Draft, damage: number, empowerSlot?: number): boolean => {
  const curIdx = d.board.findIndex(c => c.hot);
  if (curIdx < 0) return false;
  const candidates = getAdjacentIndices(curIdx, d.board.length).filter(j => touchable(d, j) && isSelectable(d.board[j]));
  const fallback = d.board
    .map((c, i) => (i !== curIdx && touchable(d, i) && isSelectable(c) ? i : -1))
    .filter(i => i >= 0);
  const nextPool = candidates.length > 0 ? candidates : fallback;
  if (nextPool.length > 0) {
    const dest = d._rng.pick(nextPool);
    updateCards(d, [curIdx], c => ({ ...c, hot: false }));
    updateCards(d, [dest], c => ({ ...c, hot: true }));
    d._lastEventSlots = [dest];
  }
  d.gear.potatoAtMs = d.elapsedMs + potatoMs(d);
  if (damage > 0) {
    const dealt = dealDamage(d, damage * d._setMultiplier * foeMultiplier(d));
    if (dealt > 0) emit(d, 'hit', dealt, 'Hot Toss!', { slots: [curIdx] });
  }
  if (empowerSlot && empowerSlot > 0) {
    empowerSlotsByIndices(d, [curIdx], empowerSlot);
  }
  paid(d, 'potato');
  return true;
};

/** Intentionally shatter Glass Sword for a 1-shot finisher payoff (`shatterGlass`). */
export const shatterGlassIntentional = (d: Draft, opts?: { nextSetMult?: number; blastArea?: Area }): boolean => {
  d.gear.glassBroken = true;
  d.gear.glassReforgeStreak = 0;
  emit(d, 'rule', undefined, 'Glass Shatter!');
  if (opts?.nextSetMult && opts.nextSetMult > 1) {
    d.nextSetMultiplier = Math.min(BASE_RULES.maxNextSetMultiplier, d.nextSetMultiplier + (opts.nextSetMult - 1));
    emit(d, 'charged', d.nextSetMultiplier);
  }
  if (opts?.blastArea) {
    destroyCards(d, areaIndices(d, opts.blastArea), 'explosion');
  }
  return true;
};

/** Shatter all Rusted / Golden Rusted cards on board (and optionally Wipe with no coin refund). */
export const shatterRustedCards = (d: Draft, opts?: { triggerWipe?: boolean; noCoinRefund?: boolean }): number => {
  const rusted = d.board
    .map((c, i) => (touchable(d, i) && (c.rusted || (c.rust ?? 0) > 0) ? i : -1))
    .filter(i => i >= 0);
  if (opts?.triggerWipe) {
    if (rusted.length > 0) {
      const m = mods(d);
      const val = Math.max(4, Math.round(m.rustGold ?? 8));
      const dealt = dealDamage(d, rusted.length * val * d._setMultiplier * foeMultiplier(d));
      if (dealt > 0) emit(d, 'hit', dealt, 'Gilded Liquidation!', { slots: rusted });
    }
    wipeBoard(d, { noCoinRefund: opts.noCoinRefund });
    return Math.max(1, rusted.length);
  }
  if (rusted.length === 0) return 0;
  return destroyCards(d, rusted, 'explosion');
};

/** Make all Golden Rusted cards blast adjacent cards without clearing themselves (`goldenBlastAdjacent`). */
export const goldenBlastAdjacent = (d: Draft): number => {
  const golden = d.board
    .map((c, i) => (touchable(d, i) && c.rusted ? i : -1))
    .filter(i => i >= 0);
  if (golden.length === 0) return 0;
  const goldenSet = new Set(golden);
  const adj = [...new Set(golden.flatMap(i => getAdjacentIndices(i, d.board.length)))].filter(
    i => !goldenSet.has(i) && touchable(d, i)
  );
  if (adj.length === 0) return 0;
  return destroyCards(d, adj, 'explosion');
};

/** Immediately claim all remaining Wanted cards on the board for full Bounty payout (`purgeMarks` with `claimWanted`). */
export const claimWantedCards = (d: Draft): number => {
  const g = d.gear;
  const m = mods(d);
  if (!g.bounty) return 0;
  const wantedSlots = d.board
    .map((c, i) => (touchable(d, i) && isCardWanted(c, g.bounty) ? i : -1))
    .filter(i => i >= 0);
  if (wantedSlots.length === 0) return 0;
  const perCard = Math.max(8, m.bountyDamage ?? 10);
  const dealt = dealDamage(d, wantedSlots.length * perCard * d._setMultiplier * foeMultiplier(d));
  emit(d, 'hit', dealt, 'Dead-Eye Bounty!', { slots: wantedSlots });
  addCoins(d, wantedSlots.length * 2);
  bumpSynergy(d, 'marks', wantedSlots.length);
  paid(d, 'bounty');
  g.bounty = { ...g.bounty, left: g.bounty.left - wantedSlots.length };
  if (g.bounty.left <= 0) {
    feat(d, 'posterDone');
    rollBounty(d);
  }
  return wantedSlots.length;
};

/** Duplicate `count` board cards as Twins (optionally Sticky with `bounty`). */
export const duplicateBoardCards = (
  d: Draft,
  count: number,
  opts?: { makeSticky?: boolean; bounty?: number }
): number => {
  if (count <= 0) return 0;
  const originals = d.board
    .map((c, i) => (touchable(d, i) && isSelectable(c) && !c.isWild && !c.twinOf ? i : -1))
    .filter(i => i >= 0);
  if (originals.length < 2) return 0;
  const shuffled = d._rng.shuffle(originals);
  let duped = 0;
  for (let k = 0; k < count && k * 2 + 1 < shuffled.length; k++) {
    const srcIdx = shuffled[k * 2];
    const dstIdx = shuffled[k * 2 + 1];
    const src = d.board[srcIdx];
    const dst = d.board[dstIdx];
    updateCards(d, [dstIdx], c => ({
      ...clearCardLocks(c),
      shape: src.shape,
      color: src.color,
      number: src.number,
      shading: src.shading,
      background: src.background,
      twinOf: src.id,
      ...(opts?.makeSticky ? { health: Math.max(c.health ?? 1, 2), wasSticky: undefined } : {}),
      ...(opts?.bounty ? { bounty: (c.bounty ?? 0) + opts.bounty } : {}),
    }));
    updateCards(d, [srcIdx], c => ({ ...c, twinOf: dst.id }));
    if (opts?.makeSticky) bumpSynergy(d, 'sticky', 1);
    duped += 1;
  }
  if (duped > 0) {
    reflashVeiledShells(d, 1500);
    emit(d, 'rule', duped, 'Twins!');
  }
  return duped;
};

/** Kinds of trick payout a rule can react to (`{ on: 'trick', kind }`). */
export type { TrickKind } from '../rules/types';
