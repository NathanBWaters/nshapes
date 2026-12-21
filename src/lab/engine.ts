/**
 * Contraption Lab Pure Simulation Engine (Zero RN / UI imports).
 *
 * Implements:
 *  - Flattened human-scale math (zero {evo} exponential cliffs, zero boilerplate compoundingMult)
 *  - 8 Live Run Attributes with >100% Multi-Proc Overflow (Double/Triple Blasts, Fires, Echoes!)
 *  - 12 Physical Board-Changing Weapons (+ Permanent Evolutions)
 *  - 24 Brotato-Style Cross-Attribute Converter Relics (`A -> B`)
 *  - Full Cross-Floor RunCarryoverState (Slot Power hardening, Starting Links, Coins, Relics, Morphs)
 *  - Ordered `ChainStep[]` causal ledger for Balatro-style Theater of Causation
 */
import type { AttributeName, BoardConnection, Card, Color, Shape } from '@/types';
import { ATTRIBUTE_VALUES, isValidCombination } from '@/utils/gameUtils';
import { allSets } from '@/adventure/engine/sets';
import {
  enemyForLabFloor,
  LAB_ATTR_MAP,
  LAB_PRESETS,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_WEAPON_MAP,
  LAB_WEAPONS,
} from './catalog';
import type {
  ChainStep,
  LabAttrId,
  LabFightState,
  LabFloorSummary,
  LabPresetId,
  LabRunState,
  LabShopOffer,
  LabShopState,
} from './types';

export const LAB_GRID_COLS = 3;
export const LAB_MAX_WEAPONS = 6;
export const LAB_MAX_BOARD = 18;
export const LAB_MIN_BOARD = 6;
export const LAB_FINAL_FLOOR = 6;
export const LAB_EVOLVE_SHOP_COST = 45;
export const LAB_SLOT_FORGE_COST = 18;
export const LAB_LINK_FORGE_COST = 20;
export const LAB_HEAL_COST = 15;

const BASE_ATTRS: AttributeName[] = ['shape', 'color', 'number'];
const COLORS: readonly Color[] = ATTRIBUTE_VALUES.color;
const SHAPES: readonly Shape[] = ATTRIBUTE_VALUES.shape;
const NUMBERS: readonly (1 | 2 | 3)[] = ATTRIBUTE_VALUES.number;

// ─── Deterministic PRNG ───────────────────────────────────────────────────────

export const nextLabRand = (state: { rngState: number }): number => {
  let t = (state.rngState + 0x6d2b79f5) | 0;
  state.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const pickOne = <T>(arr: readonly T[], rng: () => number): T =>
  arr[Math.floor(rng() * arr.length) % arr.length];

const shuffle = <T>(arr: readonly T[], rng: () => number): T[] => {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
};

// ─── Live Stat Derivation (Single Source of Truth for Engine + HUD) ──────────

export interface LabLiveStats {
  slotPowerTotal: number;
  activeLinks: number;
  blastPct: number;
  firePct: number;
  echoPct: number;
  holoPct: number;
  coinsHeld: number;
  totalCoinsEarned: number;
  boardSize: number;
  heavyPurseBonus: number;
  procDamageMult: number;
  coinMult: number;
  baseDamageMult: number;
}

export const hasLabWeapon = (run: Pick<LabRunState, 'weapons'>, id: string): boolean =>
  run.weapons.includes(id);

export const isLabWeaponEvolved = (run: Pick<LabRunState, 'evolvedWeapons'>, id: string): boolean =>
  run.evolvedWeapons.includes(id);

export const relicCount = (run: Pick<LabRunState, 'relics'>, id: string): number =>
  run.relics.filter(r => r === id).length;

export const targetLabBoardSize = (run: Pick<LabRunState, 'weapons' | 'relics' | 'attrs'>): number => {
  let size = 12 + run.attrs.boardSizeDelta;
  if (hasLabWeapon(run, 'field-stone')) size += 3;
  if (hasLabWeapon(run, 'trash-compactor')) size -= 3;
  size -= relicCount(run, 'cramped-dynamite') * 3;
  size += relicCount(run, 'sprawl-loom') * 3;
  const clamped = Math.max(LAB_MIN_BOARD, Math.min(LAB_MAX_BOARD, size));
  return Math.round(clamped / 3) * 3;
};

export const computeLabLiveStats = (
  run: LabRunState,
  fight?: Pick<
    LabFightState,
    'slotPower' | 'connections' | 'board' | 'tempBlastBonusPct' | 'tempFireBonusPct' | 'tempEchoBonusPct'
  > | null
): LabLiveStats => {
  const slotArr = fight ? fight.slotPower : run.slotPower;
  const boardSize = fight ? fight.board.length : targetLabBoardSize(run);
  const slotPowerTotal = slotArr.slice(0, boardSize).reduce((s, n) => s + Math.max(0, Math.round(n)), 0);
  const activeLinks = fight ? fight.connections.length : run.attrs.startingLinks + relicCount(run, 'sprawl-loom') * 2;

  const blastPowderBonus = hasLabWeapon(run, 'blast-powder')
    ? isLabWeaponEvolved(run, 'blast-powder') ? 50 : 35
    : 0;
  const compactorBlast = hasLabWeapon(run, 'trash-compactor') ? 30 : 0;
  const crampedCount = relicCount(run, 'cramped-dynamite');
  const powderPurseCount = relicCount(run, 'powder-purse');
  const anvilQuakeCount = relicCount(run, 'anvil-quake');

  const blastPct =
    run.attrs.bonusBlastPct +
    blastPowderBonus +
    compactorBlast +
    crampedCount * 45 +
    powderPurseCount * Math.floor(run.attrs.totalCoinsEarned / 10) * 10 +
    anvilQuakeCount * Math.floor(slotPowerTotal / 10) * 10 +
    (fight?.tempBlastBonusPct ?? 0);

  const flintBonus = hasLabWeapon(run, 'flint-spark')
    ? isLabWeaponEvolved(run, 'flint-spark') ? 50 : 35
    : 0;
  const firePct =
    run.attrs.bonusFirePct +
    flintBonus +
    crampedCount * 25 +
    (fight?.tempFireBonusPct ?? 0);

  const echoStoneBonus = hasLabWeapon(run, 'echo-stone')
    ? isLabWeaponEvolved(run, 'echo-stone') ? 45 : 25
    : 0;
  const coinShimmerCount = relicCount(run, 'coin-shimmer');
  const echoPct =
    run.attrs.bonusEchoPct +
    echoStoneBonus +
    coinShimmerCount * Math.floor(run.coins / 25) * 5 +
    (fight?.tempEchoBonusPct ?? 0);

  const powerMagnetCount = relicCount(run, 'power-magnet');
  const holoPct =
    run.attrs.bonusHoloPct +
    powerMagnetCount * Math.floor(slotPowerTotal / 10) * 10 +
    coinShimmerCount * Math.floor(run.coins / 25) * 10;

  const heavyPurseBonus = relicCount(run, 'heavy-purse') * Math.floor(run.coins / 2);
  const procDamageMult = Math.pow(2, relicCount(run, 'glass-furnace'));
  const coinMult = Math.pow(2, relicCount(run, 'midas-debt'));
  const baseDamageMult =
    Math.pow(0.8, relicCount(run, 'midas-debt')) *
    Math.pow(0.85, relicCount(run, 'sprawl-loom'));

  return {
    slotPowerTotal,
    activeLinks,
    blastPct,
    firePct,
    echoPct,
    holoPct,
    coinsHeld: run.coins,
    totalCoinsEarned: run.attrs.totalCoinsEarned,
    boardSize,
    heavyPurseBonus,
    procDamageMult,
    coinMult,
    baseDamageMult,
  };
};

// ─── Card Generation & Guaranteed Valid SET ──────────────────────────────────

const makeRandomCard = (
  seq: number,
  rng: () => number,
  opts?: {
    color?: Color;
    shape?: Shape;
    number?: 1 | 2 | 3;
    holo?: boolean;
    bonusMoney?: number;
    bonusPoints?: number;
    simplifiedTrait?: AttributeName | null;
    lockedShape?: Shape;
    lockedColor?: Color;
    lockedNumber?: 1 | 2 | 3;
  }
): Card => ({
  id: `lab-c-${seq}`,
  shape: opts?.simplifiedTrait === 'shape' ? (opts.lockedShape ?? 'oval') : (opts?.shape ?? pickOne(SHAPES, rng)),
  color: opts?.simplifiedTrait === 'color' ? (opts.lockedColor ?? 'red') : (opts?.color ?? pickOne(COLORS, rng)),
  number: opts?.simplifiedTrait === 'number' ? (opts.lockedNumber ?? 1) : (opts?.number ?? pickOne(NUMBERS, rng)),
  shading: 'solid',
  selected: false,
  ...(opts?.holo ? { holo: true } : {}),
  ...(opts?.bonusMoney ? { bonusMoney: opts.bonusMoney } : {}),
  ...(opts?.bonusPoints ? { bonusPoints: opts.bonusPoints } : {}),
});

const thirdValue = <T>(a: T, b: T, all: readonly T[]): T => {
  if (a === b) return a;
  return all.find(v => v !== a && v !== b) ?? a;
};

/** Guarantee `board` has at least 1 valid SET under `activeAttrs` without breaking badges/slots. */
export const ensureLabBoardHasSet = (
  board: Card[],
  activeAttrs: AttributeName[],
  rng: () => number,
  seqRef: { cardSeq: number }
): Card[] => {
  if (board.length < 3) return board;
  if (allSets(board, activeAttrs).length > 0) return board;

  const out = [...board];
  // Pick two distinct indices and craft slot k to complete a valid SET with them
  const i = Math.floor(rng() * out.length);
  let j = Math.floor(rng() * (out.length - 1));
  if (j >= i) j += 1;
  let k = 0;
  for (let idx = 0; idx < out.length; idx++) {
    if (idx !== i && idx !== j) { k = idx; break; }
  }
  const a = out[i];
  const b = out[j];
  const prev = out[k];
  out[k] = {
    ...prev,
    id: `lab-c-${++seqRef.cardSeq}`,
    shape: activeAttrs.includes('shape') ? thirdValue(a.shape, b.shape, SHAPES) : a.shape,
    color: activeAttrs.includes('color') ? thirdValue(a.color, b.color, COLORS) : a.color,
    number: activeAttrs.includes('number') ? thirdValue(a.number, b.number, NUMBERS) : a.number,
  };
  return out;
};

// ─── Spatial & Link Helpers ──────────────────────────────────────────────────

const neighborsOf = (slot: number, boardLen: number, cols = LAB_GRID_COLS): number[] => {
  const r = Math.floor(slot / cols);
  const c = slot % cols;
  const out: number[] = [];
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nc >= 0 && nc < cols) {
      const idx = nr * cols + nc;
      if (idx >= 0 && idx < boardLen) out.push(idx);
    }
  }
  return out;
};

const areThreeSlotsTouching = (slots: readonly number[], cols = LAB_GRID_COLS): boolean => {
  if (slots.length !== 3) return false;
  const adj = (a: number, b: number) =>
    Math.abs(Math.floor(a / cols) - Math.floor(b / cols)) + Math.abs((a % cols) - (b % cols)) === 1;
  const [a, b, c] = slots;
  const ab = adj(a, b);
  const bc = adj(b, c);
  const ac = adj(a, c);
  return (ab && bc) || (ab && ac) || (bc && ac);
};

const addRandomLinks = (
  connections: BoardConnection[],
  boardLen: number,
  count: number,
  rng: () => number,
  allowBranch = false
): { connections: BoardConnection[]; addedSlots: number[] } => {
  const out = [...connections];
  const addedSlots: number[] = [];
  const hasEdge = (a: number, b: number) =>
    out.some(c => (c.positionA === a && c.positionB === b) || (c.positionA === b && c.positionB === a));
  const degree = (s: number) => out.filter(c => c.positionA === s || c.positionB === s).length;
  const maxDeg = allowBranch ? 3 : 2;
  const maxTotal = Math.min(12, Math.floor(boardLen * 0.8));

  for (let n = 0; n < count; n++) {
    if (out.length >= maxTotal) break;
    const candidates: [number, number][] = [];
    for (let a = 0; a < boardLen; a++) {
      if (degree(a) >= maxDeg) continue;
      for (const b of neighborsOf(a, boardLen)) {
        if (b <= a || degree(b) >= maxDeg || hasEdge(a, b)) continue;
        candidates.push([a, b]);
      }
    }
    // Fallback to any non-adjacent pair if all adjacent pairs are already linked
    if (candidates.length === 0) {
      for (let a = 0; a < boardLen; a++) {
        if (degree(a) >= maxDeg) continue;
        for (let b = a + 1; b < boardLen; b++) {
          if (degree(b) >= maxDeg || hasEdge(a, b)) continue;
          candidates.push([a, b]);
        }
      }
    }
    if (candidates.length === 0) break;
    const [a, b] = pickOne(candidates, rng);
    out.push({ id: `lab-link-${a}-${b}-${out.length}-${n}`, positionA: a, positionB: b, createdAt: 0 });
    addedSlots.push(a, b);
  }
  return { connections: out, addedSlots: [...new Set(addedSlots)] };
};

const snapConnectedComponents = (
  connections: readonly BoardConnection[],
  seedSlots: readonly number[]
): { remaining: BoardConnection[]; extraSlots: number[]; snappedEdgeCount: number } => {
  if (connections.length === 0) return { remaining: [], extraSlots: [], snappedEdgeCount: 0 };
  const seedSet = new Set(seedSlots);
  const visited = new Set<number>(seedSlots);
  const queue = [...seedSlots];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const edge of connections) {
      if (edge.positionA === cur && !visited.has(edge.positionB)) {
        visited.add(edge.positionB);
        queue.push(edge.positionB);
      } else if (edge.positionB === cur && !visited.has(edge.positionA)) {
        visited.add(edge.positionA);
        queue.push(edge.positionA);
      }
    }
  }
  const remaining: BoardConnection[] = [];
  let snappedEdgeCount = 0;
  for (const edge of connections) {
    if (visited.has(edge.positionA) || visited.has(edge.positionB)) {
      snappedEdgeCount += 1;
    } else {
      remaining.push(edge);
    }
  }
  const extraSlots = [...visited].filter(s => !seedSet.has(s));
  return { remaining, extraSlots, snappedEdgeCount };
};

const sortBoardNeatFreak = (board: Card[]): Card[] => {
  const colorOrder: Record<Color, number> = { red: 0, green: 1, purple: 2 };
  const shapeOrder: Record<Shape, number> = { oval: 0, diamond: 1, squiggle: 2 };
  return [...board].sort((a, b) =>
    (colorOrder[a.color] - colorOrder[b.color]) ||
    (shapeOrder[a.shape] - shapeOrder[b.shape]) ||
    (a.number - b.number)
  );
};

// ─── Run Lifecycle ───────────────────────────────────────────────────────────

export const createLabRun = (presetId: LabPresetId = 'links_coins_bombs', seed = 4242): LabRunState => {
  const preset = LAB_PRESETS.find(p => p.id === presetId) ?? LAB_PRESETS[0];
  const slotPower = new Array<number>(LAB_MAX_BOARD).fill(0);
  for (const entry of preset.startingSlotPower ?? []) {
    if (entry.slot >= 0 && entry.slot < LAB_MAX_BOARD) {
      slotPower[entry.slot] = entry.power;
    }
  }
  return {
    seed,
    rngState: seed | 0,
    presetId: preset.id,
    fighter: preset.fighter,
    floor: 1,
    phase: 'fight',
    hearts: 8,
    maxHearts: 8,
    coins: preset.startingCoins,
    hints: 3,
    weapons: [...preset.weapons],
    evolvedWeapons: [...(preset.evolvedWeapons ?? [])],
    relics: [...preset.relics],
    slotPower,
    attrs: {
      bonusBlastPct: 0,
      bonusFirePct: 0,
      bonusEchoPct: 0,
      bonusHoloPct: 0,
      startingLinks: preset.startingLinks,
      boardSizeDelta: 0,
      totalCoinsEarned: preset.startingCoins,
      totalCardsBurned: 0,
      totalBlastsTriggered: 0,
    },
    freeEvoTokens: 0,
    shop: null,
    lastVictory: null,
    stats: {
      floorsCleared: 0,
      totalMatches: 0,
      totalDamage: 0,
      biggestChainDamage: 0,
      longestChainSteps: 0,
      totalBlasts: 0,
      totalEchoes: 0,
      totalLinksSnapped: 0,
    },
  };
};

export const startLabFloor = (run: LabRunState): { run: LabRunState; fight: LabFightState } => {
  const nextRun: LabRunState = { ...run, phase: 'fight' };
  const rng = () => nextLabRand(nextRun);
  const enemy = enemyForLabFloor(run.floor);
  const boardSize = targetLabBoardSize(run);
  const seqRef = { cardSeq: 0 };

  const slotPower = [...run.slotPower];
  while (slotPower.length < LAB_MAX_BOARD) slotPower.push(0);

  // Field Stone stamps permanent bottom-row opening Slot Power
  if (hasLabWeapon(run, 'field-stone')) {
    const add = isLabWeaponEvolved(run, 'field-stone') ? 4 : 2;
    for (let s = Math.max(0, boardSize - LAB_GRID_COLS); s < boardSize; s++) {
      slotPower[s] = (slotPower[s] ?? 0) + add;
    }
  }

  const openingSlotPower = [...slotPower];

  // Deal fresh board
  let board: Card[] = [];
  for (let i = 0; i < boardSize; i++) {
    board.push(makeRandomCard(++seqRef.cardSeq, rng));
  }

  // Opening Holo cards from Field Stone evolved or high Holo %
  const openingHoloCount =
    (hasLabWeapon(run, 'field-stone') && isLabWeaponEvolved(run, 'field-stone') ? 2 : 0) +
    Math.min(3, Math.floor(computeLabLiveStats(run).holoPct / 35));
  const holoSlots = shuffle(Array.from({ length: boardSize }, (_, i) => i), rng).slice(0, openingHoloCount);
  for (const s of holoSlots) {
    board[s] = { ...board[s], holo: true };
  }

  // Piñata opening Sticky card
  if (hasLabWeapon(run, 'pinata')) {
    const pSlot = Math.floor(rng() * boardSize);
    board[pSlot] = { ...board[pSlot], health: 2, bounty: isLabWeaponEvolved(run, 'pinata') ? 55 : 35 };
  }

  if (hasLabWeapon(run, 'neat-freak')) {
    board = sortBoardNeatFreak(board);
  }
  board = ensureLabBoardHasSet(board, BASE_ATTRS, rng, seqRef);

  // Starting Links carried across floors + Sprawl Loom bonus!
  const startingLinkCount = run.attrs.startingLinks + relicCount(run, 'sprawl-loom') * 2;
  const { connections } = addRandomLinks(
    [],
    boardSize,
    startingLinkCount,
    rng,
    hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone')
  );

  const fight: LabFightState = {
    floor: run.floor,
    enemy,
    foeHp: enemy.hp,
    foeMaxHp: enemy.hp,
    timeLeftMs: enemy.timerSec * 1000,
    timerTotalMs: enemy.timerSec * 1000,
    board,
    connections,
    slotPower,
    openingSlotPower,
    activeAttributes: [...BASE_ATTRS],
    simplifiedTrait: null,
    clarityMatchesLeft: 0,
    lastMatchedSlots: [],
    matches: 0,
    lastMatchAtMs: 0,
    elapsedMs: 0,
    damageDealt: 0,
    biggestChainDamage: 0,
    longestChainSteps: 0,
    coinsEarnedThisFight: 0,
    blastsThisFight: 0,
    echoesThisFight: 0,
    linksSnappedThisFight: 0,
    blastedCardsCarry: 0,
    burnedCardsCarry: 0,
    tempEchoBonusPct: 0,
    tempFireBonusPct: 0,
    tempBlastBonusPct: 0,
    cardSeq: seqRef.cardSeq,
    lastChain: [],
    lastChainId: 0,
    lastChainTotalDamage: 0,
    lastChainTotalCoins: 0,
    status: 'playing',
  };

  return { run: nextRun, fight };
};

// ─── Core Match & Contraption Chain Resolution ────────────────────────────────

export interface ResolveLabMatchResult {
  valid: boolean;
  run: LabRunState;
  fight: LabFightState;
  steps: ChainStep[];
  totalDamage: number;
  totalCoins: number;
  foeDefeated: boolean;
}

const rollMultiProcCount = (pct: number, rng: () => number, cap: number): number => {
  if (pct <= 0) return 0;
  const guaranteed = Math.floor(pct / 100);
  const rem = pct - guaranteed * 100;
  const extra = rng() * 100 < rem ? 1 : 0;
  return Math.min(cap, guaranteed + extra);
};

export const resolveLabMatch = (
  prevRun: LabRunState,
  prevFight: LabFightState,
  selectedCards: readonly Card[],
  opts?: { isEcho?: boolean }
): ResolveLabMatchResult => {
  if (prevFight.status !== 'playing' || selectedCards.length !== 3) {
    return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false };
  }

  const check = isValidCombination([...selectedCards], prevFight.activeAttributes);
  if (!check.isValid) {
    return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false };
  }

  // Deep-clone mutable working copies
  const run: LabRunState = {
    ...prevRun,
    attrs: { ...prevRun.attrs },
    slotPower: [...prevRun.slotPower],
    stats: { ...prevRun.stats },
  };
  const fight: LabFightState = {
    ...prevFight,
    board: [...prevFight.board],
    connections: [...prevFight.connections],
    slotPower: [...prevFight.slotPower],
    activeAttributes: [...prevFight.activeAttributes],
  };

  const rng = () => nextLabRand(run);
  const seqRef = { cardSeq: fight.cardSeq };
  const steps: ChainStep[] = [];
  let stepSeq = 0;
  let totalDamage = 0;
  let totalCoins = 0;
  const chainId = fight.lastChainId + 1;

  const pushStep = (s: Omit<ChainStep, 'id'>) => {
    if (steps.length >= 16) return;
    steps.push({ ...s, id: `c${chainId}-s${++stepSeq}` });
    totalDamage += s.damageDelta;
    totalCoins += s.coinsDelta;
  };

  const awardCoins = (raw: number): number => {
    if (raw <= 0) return 0;
    const stats = computeLabLiveStats(run, fight);
    const gained = Math.round(raw * stats.coinMult);
    run.coins += gained;
    run.attrs.totalCoinsEarned += gained;
    fight.coinsEarnedThisFight += gained;
    return gained;
  };

  const executeSingleSet = (trioCards: readonly Card[], depth: number) => {
    const isEcho = depth > 0 || Boolean(opts?.isEcho);
    const matchedSlots: number[] = [];
    for (const c of trioCards) {
      const idx = fight.board.findIndex(bc => bc.id === c.id);
      if (idx >= 0) matchedSlots.push(idx);
    }
    if (matchedSlots.length !== 3) return;

    const liveCards = matchedSlots.map(i => fight.board[i]);
    if (!isEcho) {
      fight.matches += 1;
      run.stats.totalMatches += 1;
    }

    const statsBefore = computeLabLiveStats(run, fight);
    const allSameColor = liveCards[0].color === liveCards[1].color && liveCards[1].color === liveCards[2].color;
    const allCircles = liveCards.every(c => c.shape === 'oval');
    const allOrange = liveCards.every(c => c.color === 'red');
    const isRainbow = new Set(liveCards.map(c => c.color)).size === 3;
    const holoCount = liveCards.filter(c => c.holo).length;
    const touching3 = areThreeSlotsTouching(matchedSlots);
    const isFastMatch = !isEcho && (fight.matches === 1 || fight.elapsedMs - fight.lastMatchAtMs <= 5000);
    if (!isEcho) fight.lastMatchAtMs = fight.elapsedMs;

    // ── 1. Core Match Damage ──────────────────────────────────────────────
    let cardPowerSum = 0;
    let slotPowerSum = 0;
    let goldFromCards = 0;
    for (let k = 0; k < 3; k++) {
      const s = matchedSlots[k];
      cardPowerSum += liveCards[k].bonusPoints ?? 0;
      slotPowerSum += fight.slotPower[s] ?? 0;
      goldFromCards += liveCards[k].bonusMoney ?? 0;
    }

    let baseRaw = 12 + cardPowerSum + slotPowerSum;
    if (hasLabWeapon(run, 'trash-compactor')) baseRaw += 18;
    const holoMult = holoCount === 0 ? 1 : holoCount === 1 ? 1.5 : holoCount === 2 ? 2.25 : 3;
    const rainbowBonus = isRainbow ? 6 : 0;
    const coreMatchDmg = Math.max(4, Math.round((baseRaw + rainbowBonus) * holoMult * statsBefore.baseDamageMult));
    const baseCoinDrop = awardCoins(2 + goldFromCards);

    const matchNotes: string[] = [];
    if (slotPowerSum > 0) matchNotes.push(`+${slotPowerSum} Slot`);
    if (cardPowerSum > 0) matchNotes.push(`+${cardPowerSum} Power`);
    if (holoCount > 0) matchNotes.push(`×${holoMult} Holo`);
    if (isRainbow) matchNotes.push('Rainbow');

    pushStep({
      kind: isEcho ? 'echo' : 'match',
      sourceRef: isEcho ? 'weapon:echo-stone' : 'board',
      sourceName: isEcho ? 'Echo Match' : 'Match',
      icon: isEcho ? 'lorc/echo-ripples' : 'lorc/crossed-swords',
      accent: isEcho ? '#7C3AED' : '#B45309',
      causeText: matchNotes.length > 0 ? matchNotes.join(' · ') : isEcho ? 'Auto-matched Set!' : '3-Card Set',
      badge: `${coreMatchDmg} DMG${baseCoinDrop > 0 ? ` · +${baseCoinDrop}¢` : ''}`,
      damageDelta: coreMatchDmg,
      coinsDelta: baseCoinDrop,
      affectedSlots: matchedSlots,
      highlightAttr: slotPowerSum > 0 ? 'slot_power' : isEcho ? 'echo' : undefined,
      sound: isEcho ? 'echo' : 'match',
    });

    // Echo Forge & Echo Mint converters
    if (isEcho) {
      const ef = relicCount(run, 'echo-forge');
      if (ef > 0) {
        for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + ef * 2;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:echo-forge',
          sourceName: 'Echo Forge',
          icon: 'lorc/floating-crystal',
          accent: '#7C3AED',
          causeText: `Echo → +${ef * 2} Slot Power`,
          badge: `+${ef * 2} SLOT`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
      const em = relicCount(run, 'echo-mint');
      if (em > 0) {
        const c = awardCoins(10 * em);
        const linkRes = addRandomLinks(fight.connections, fight.board.length, em, rng, hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone'));
        fight.connections = linkRes.connections;
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:echo-mint',
          sourceName: 'Echo Mint',
          icon: 'delapouite/two-coins',
          accent: '#6D28D9',
          causeText: `Echo → +${c} Coins & +${em} Link`,
          badge: `+${c}¢ · +LINK`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: linkRes.addedSlots.length > 0 ? linkRes.addedSlots : matchedSlots,
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }
    }

    // ── 2. Active Links Converters (Gilded Tethers + Web Forge) & Link Snaps ─
    const activeLinksCount = fight.connections.length;
    if (activeLinksCount > 0) {
      const gt = relicCount(run, 'gilded-tethers');
      if (gt > 0) {
        const c = awardCoins(activeLinksCount * 2 * gt);
        const linkedSlots = [...new Set(fight.connections.flatMap(e => [e.positionA, e.positionB]))];
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:gilded-tethers',
          sourceName: 'Gilded Tethers',
          icon: 'lorc/gem-chain',
          accent: '#0D9488',
          causeText: `${activeLinksCount} Links → +${c} Coins`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: linkedSlots,
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      const wf = relicCount(run, 'web-forge');
      if (wf > 0 && activeLinksCount >= 2) {
        const gain = Math.floor(activeLinksCount / 2) * wf;
        for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + gain;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:web-forge',
          sourceName: 'Web Forge',
          icon: 'lorc/clockwork',
          accent: '#0D9488',
          causeText: `${activeLinksCount} Links → +${gain} Slot Power`,
          badge: `+${gain} SLOT`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // Heavy Purse (`Coins -> Match Damage`) — evaluated AFTER Gilded Tethers so fresh Link coins immediately boost damage!
    const hpCount = relicCount(run, 'heavy-purse');
    if (hpCount > 0 && run.coins >= 2) {
      const bonus = Math.floor(run.coins / 2) * hpCount;
      pushStep({
        kind: 'damage',
        sourceRef: 'relic:heavy-purse',
        sourceName: 'Heavy Purse',
        icon: 'delapouite/coins-pile',
        accent: '#CA8A04',
        causeText: `${run.coins} Coins → +${bonus} Damage`,
        badge: `+${bonus} DMG`,
        damageDelta: bonus,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        highlightAttr: 'coins',
        sound: 'coin',
      });
    }

    // Track cards removed this step (Sticky cards chip down 1 health instead of leaving)
    const clearedSlots = new Set<number>();
    let freeBlasts = 0;
    let bonusFires = 0;
    let bonusEchoPctThisMatch = 0;

    // Handle Sticky / Piñata on matched cards
    for (const s of matchedSlots) {
      const card = fight.board[s];
      if ((card.health ?? 1) > 1) {
        fight.board[s] = { ...card, health: (card.health ?? 2) - 1 };
        if (card.bounty) {
          pushStep({
            kind: 'pinata',
            sourceRef: 'weapon:pinata',
            sourceName: 'Piñata',
            icon: 'lorc/star-swirl',
            accent: '#DB2777',
            causeText: 'Piñata cracked! Match once more to pop!',
            badge: '1 HIT LEFT',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: [s],
            highlightAttr: 'board',
            sound: 'anvil',
          });
        }
      } else {
        clearedSlots.add(s);
        if (card.bounty) {
          const evoPinata = isLabWeaponEvolved(run, 'pinata');
          const pDmg = evoPinata ? 55 : 35;
          const pCoins = awardCoins(evoPinata ? 20 : 12);
          if (evoPinata) {
            freeBlasts += 1;
            for (const nb of neighborsOf(s, fight.board.length).slice(0, 2)) {
              fight.board[nb] = { ...fight.board[nb], holo: true, bonusMoney: (fight.board[nb].bonusMoney ?? 0) + 6 };
            }
          }
          pushStep({
            kind: 'pinata',
            sourceRef: 'weapon:pinata',
            sourceName: evoPinata ? 'Gilded Jackpot' : 'Piñata',
            icon: 'lorc/star-swirl',
            accent: '#DB2777',
            causeText: evoPinata ? 'Piñata popped! Holo + Blast!' : 'Piñata popped!',
            badge: `+${pDmg} DMG · +${pCoins}¢`,
            damageDelta: pDmg,
            coinsDelta: pCoins,
            affectedSlots: [s],
            highlightAttr: 'coins',
            sound: 'blast',
          });
          const ss = relicCount(run, 'sticky-shrapnel');
          if (ss > 0) {
            freeBlasts += ss;
            fight.slotPower[s] = (fight.slotPower[s] ?? 0) + 3 * ss;
            pushStep({
              kind: 'slot_power',
              sourceRef: 'relic:sticky-shrapnel',
              sourceName: 'Sticky Shrapnel',
              icon: 'lorc/spark-spirit',
              accent: '#DB2777',
              causeText: `Piñata popped → Free Blast & +${3 * ss} Slot`,
              badge: `FREE BLAST · +${3 * ss}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              highlightAttr: 'blast',
              sound: 'anvil',
            });
          }
        }
      }
    }

    // Snap any Links touching matched slots!
    const snapped = snapConnectedComponents(fight.connections, matchedSlots);
    if (snapped.snappedEdgeCount > 0) {
      fight.connections = snapped.remaining;
      fight.linksSnappedThisFight += snapped.snappedEdgeCount;
      run.stats.totalLinksSnapped += snapped.snappedEdgeCount;
      const perLink = isLabWeaponEvolved(run, 'link-stone') ? 16 : 10;
      const linkDmg = Math.round(
        Math.max(1, snapped.extraSlots.length || snapped.snappedEdgeCount) * perLink * statsBefore.procDamageMult
      );
      for (const es of snapped.extraSlots) clearedSlots.add(es);
      pushStep({
        kind: 'link',
        sourceRef: 'weapon:link-stone',
        sourceName: isLabWeaponEvolved(run, 'link-stone') ? 'Neural Web' : 'Link Snap',
        icon: 'lorc/linked-rings',
        accent: '#0D9488',
        causeText: `${snapped.snappedEdgeCount} Link${snapped.snappedEdgeCount === 1 ? '' : 's'} snapped!`,
        badge: `+${linkDmg} DMG`,
        damageDelta: linkDmg,
        coinsDelta: 0,
        affectedSlots: [...matchedSlots, ...snapped.extraSlots],
        highlightAttr: 'links',
        sound: 'link',
      });

      const vt = relicCount(run, 'volatile-tethers');
      if (vt > 0 && snapped.snappedEdgeCount >= 2) {
        bonusEchoPctThisMatch += 35 * vt;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:volatile-tethers',
          sourceName: 'Volatile Tethers',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `${snapped.snappedEdgeCount} Links snapped → +${35 * vt}% Echo`,
          badge: `+${35 * vt}% ECHO`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: snapped.extraSlots,
          highlightAttr: 'echo',
          sound: 'echo',
        });
      }
    }

    // ── 3. Board-Changing Weapons & Holo / Speed Converters ───────────────
    if (hasLabWeapon(run, 'neat-freak') && touching3) {
      const evoNeat = isLabWeaponEvolved(run, 'neat-freak');
      const nDmg = evoNeat ? 40 : 25;
      const nBlast = evoNeat ? 20 : 15;
      fight.tempBlastBonusPct = Math.min(60, fight.tempBlastBonusPct + nBlast);
      if (evoNeat) {
        for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + 2;
      }
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:neat-freak',
        sourceName: evoNeat ? 'Zen Grid' : 'Neat Freak',
        icon: 'lorc/crystal-bars',
        accent: '#0891B2',
        causeText: evoNeat ? 'Touching cluster → +40, +20% Blast, +2 Slot' : 'Touching cluster → +25 & +15% Blast',
        badge: `+${nDmg} DMG · +${nBlast}%`,
        damageDelta: nDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        highlightAttr: 'blast',
        sound: 'anvil',
      });
    }

    // Mirror Shard: reusing spots from previous match stamps permanent Slot Power
    if (hasLabWeapon(run, 'mirror-shard') && fight.lastMatchedSlots.length > 0) {
      const prevSet = new Set(fight.lastMatchedSlots);
      const reused = matchedSlots.filter(s => prevSet.has(s));
      if (reused.length > 0) {
        const evoMirror = isLabWeaponEvolved(run, 'mirror-shard');
        const targets = new Set<number>();
        for (const s of reused) {
          if (evoMirror) {
            const rowStart = Math.floor(s / LAB_GRID_COLS) * LAB_GRID_COLS;
            for (let c = 0; c < LAB_GRID_COLS && rowStart + c < fight.board.length; c++) targets.add(rowStart + c);
          } else {
            targets.add(s);
          }
        }
        const targetArr = [...targets];
        for (const t of targetArr) fight.slotPower[t] = (fight.slotPower[t] ?? 0) + 3;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:mirror-shard',
          sourceName: evoMirror ? 'Anvil Row' : 'Mirror Shard',
          icon: 'lorc/anvil',
          accent: '#D97706',
          causeText: evoMirror ? 'Reused spot → +3 Slot Power to whole row!' : `Reused ${reused.length} spot${reused.length === 1 ? '' : 's'} → +3 Slot Power`,
          badge: `+3 SLOT ×${targetArr.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targetArr,
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // Holo Fuse & Holo Mint
    if (holoCount > 0) {
      const hf = relicCount(run, 'holo-fuse');
      if (hf > 0) {
        freeBlasts += hf;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:holo-fuse',
          sourceName: 'Holo Fuse',
          icon: 'lorc/comet-spark',
          accent: '#0369A1',
          causeText: 'Holo matched → Guaranteed Free Blast!',
          badge: `+${hf} FREE BLAST`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          highlightAttr: 'blast',
          sound: 'holo',
        });
      }
      const hm = relicCount(run, 'holo-mint');
      if (hm > 0) {
        const c = awardCoins(12 * hm);
        const linkRes = addRandomLinks(fight.connections, fight.board.length, hm, rng, hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone'));
        fight.connections = linkRes.connections;
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:holo-mint',
          sourceName: 'Holo Mint',
          icon: 'lorc/gems',
          accent: '#0284C7',
          causeText: `Holo matched → +${c} Coins & +${hm} Link`,
          badge: `+${c}¢ · +LINK`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: linkRes.addedSlots.length > 0 ? linkRes.addedSlots : matchedSlots,
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }
    }

    // Speed Sparks
    const spCount = relicCount(run, 'speed-sparks');
    if (spCount > 0 && isFastMatch) {
      const c = awardCoins(5 * spCount);
      fight.tempFireBonusPct = Math.min(45, fight.tempFireBonusPct + 15 * spCount);
      pushStep({
        kind: 'fire',
        sourceRef: 'relic:speed-sparks',
        sourceName: 'Speed Sparks',
        icon: 'lorc/power-lightning',
        accent: '#EA580C',
        causeText: `Quick match → +${15 * spCount}% Fire & +${c} Coins`,
        badge: `+${15 * spCount}% FIRE · +${c}¢`,
        damageDelta: 0,
        coinsDelta: c,
        affectedSlots: matchedSlots,
        highlightAttr: 'fire',
        sound: 'fire',
      });
    }

    // ── 4. >100% Multi-Proc Blasts (Powder Purse / Blast Powder / Anvil Quake) ─
    const statsMid = computeLabLiveStats(run, fight);
    const circleBlastBonus = hasLabWeapon(run, 'blast-powder') && allCircles ? 25 : 0;
    const effBlastPct = statsMid.blastPct + circleBlastBonus;
    const blastCount = Math.min(4, rollMultiProcCount(effBlastPct, rng, 3) + freeBlasts);

    if (blastCount > 0) {
      const evoBlast = hasLabWeapon(run, 'blast-powder') && isLabWeaponEvolved(run, 'blast-powder');
      const perCardDmg = Math.round((evoBlast ? 16 : 12) * statsMid.procDamageMult);
      const blastedSet = new Set<number>();

      for (let b = 0; b < blastCount; b++) {
        const origin = matchedSlots[b % matchedSlots.length];
        if (evoBlast) {
          const col = origin % LAB_GRID_COLS;
          for (let s = col; s < fight.board.length; s += LAB_GRID_COLS) {
            if (!matchedSlots.includes(s)) blastedSet.add(s);
          }
        } else {
          const nbs = shuffle(neighborsOf(origin, fight.board.length).filter(n => !matchedSlots.includes(n)), rng);
          for (const nb of nbs.slice(0, 2)) blastedSet.add(nb);
        }
      }
      // Guarantee at least 2 random board targets if neighbors were all in the matched set
      if (blastedSet.size < 2) {
        for (let s = 0; s < fight.board.length && blastedSet.size < 2; s++) {
          if (!matchedSlots.includes(s)) blastedSet.add(s);
        }
      }

      const blastedSlots = [...blastedSet];
      for (const bs of blastedSlots) clearedSlots.add(bs);
      const blastDmg = blastedSlots.length * perCardDmg;
      fight.blastsThisFight += blastCount;
      run.stats.totalBlasts += blastCount;
      run.attrs.totalBlastsTriggered += blastCount;

      const blastOwnerRef =
        relicCount(run, 'powder-purse') > 0 && !hasLabWeapon(run, 'blast-powder')
          ? 'relic:powder-purse'
          : 'weapon:blast-powder';
      const blastLabel = blastCount >= 3 ? `TRIPLE BLAST ×${blastCount}!` : blastCount === 2 ? 'DOUBLE BLAST!' : 'BLAST!';
      const pctNote = effBlastPct >= 100 ? `${effBlastPct}% overflow` : `${effBlastPct}% Blast`;

      pushStep({
        kind: 'blast',
        sourceRef: blastOwnerRef,
        sourceName: blastCount >= 2 ? `Multi-Blast (${pctNote})` : evoBlast ? 'Column Charge' : 'Blast',
        icon: 'lorc/bright-explosion',
        accent: '#EA580C',
        causeText: `${pctNote} → shattered ${blastedSlots.length} cards`,
        badge: `${blastLabel} +${blastDmg}`,
        damageDelta: blastDmg,
        coinsDelta: 0,
        affectedSlots: blastedSlots,
        highlightAttr: 'blast',
        sound: 'blast',
      });

      // Blast Anvil (`Blast -> Slot Power`)
      const ba = relicCount(run, 'blast-anvil');
      if (ba > 0) {
        for (const bs of blastedSlots) fight.slotPower[bs] = (fight.slotPower[bs] ?? 0) + ba;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:blast-anvil',
          sourceName: 'Blast Anvil',
          icon: 'lorc/anvil',
          accent: '#D97706',
          causeText: `Blast → +${ba} Slot Power on ${blastedSlots.length} spots`,
          badge: `+${ba} SLOT ×${blastedSlots.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: blastedSlots,
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }

      // Shrapnel Loom (`Every 3 blasted cards -> +1 Link`)
      const sl = relicCount(run, 'shrapnel-loom');
      if (sl > 0) {
        fight.blastedCardsCarry += blastedSlots.length;
        const newLinks = Math.floor(fight.blastedCardsCarry / 3) * sl;
        fight.blastedCardsCarry = fight.blastedCardsCarry % 3;
        if (newLinks > 0) {
          const lr = addRandomLinks(fight.connections, fight.board.length, newLinks, rng, hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone'));
          fight.connections = lr.connections;
          pushStep({
            kind: 'link',
            sourceRef: 'relic:shrapnel-loom',
            sourceName: 'Shrapnel Loom',
            icon: 'lorc/chained-arrow-heads',
            accent: '#0F766E',
            causeText: `Blast shrapnel → wove +${newLinks} new Link${newLinks === 1 ? '' : 's'}!`,
            badge: `+${newLinks} LINK`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: lr.addedSlots,
            highlightAttr: 'links',
            sound: 'link',
          });
        }
      }

      // Ember Blasts (`50% chance Blast -> Fire`)
      const eb = relicCount(run, 'ember-blasts');
      if (eb > 0 && rng() < 0.5) {
        bonusFires += eb;
      }
    }

    // ── 5. >100% Multi-Proc Fires (Flint Spark / Ember Blasts / Cramped Dynamite) ─
    const orangeFireBonus = hasLabWeapon(run, 'flint-spark') && allOrange ? 25 : 0;
    const effFirePct = statsMid.firePct + orangeFireBonus;
    const fireCount = Math.min(3, rollMultiProcCount(effFirePct, rng, 2) + bonusFires);

    if (fireCount > 0) {
      const evoFire = hasLabWeapon(run, 'flint-spark') && isLabWeaponEvolved(run, 'flint-spark');
      const cardsPerFire = evoFire ? 4 : 2;
      const perBurnDmg = Math.round((evoFire ? 18 : 14) * statsMid.procDamageMult);
      const slotAdd = evoFire ? 2 : 1;
      const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)), rng);
      const burnedSlots = avail.slice(0, Math.min(avail.length, cardsPerFire * fireCount));
      for (const bs of burnedSlots) {
        clearedSlots.add(bs);
        fight.slotPower[bs] = (fight.slotPower[bs] ?? 0) + slotAdd;
      }
      const burnDmg = burnedSlots.length * perBurnDmg;
      run.attrs.totalCardsBurned += burnedSlots.length;

      pushStep({
        kind: 'fire',
        sourceRef: 'weapon:flint-spark',
        sourceName: evoFire ? 'Wildfire Trail' : 'Wildfire',
        icon: 'lorc/fireball',
        accent: '#DC2626',
        causeText: `Burned ${burnedSlots.length} cards & left +${slotAdd} Slot Power`,
        badge: `+${burnDmg} DMG · +${slotAdd} SLOT`,
        damageDelta: burnDmg,
        coinsDelta: 0,
        affectedSlots: burnedSlots,
        highlightAttr: 'fire',
        sound: 'fire',
      });

      // Pyro Mint (`Fire -> Coins + Gold card`)
      const pm = relicCount(run, 'pyro-mint');
      if (pm > 0) {
        const c = awardCoins(6 * fireCount * pm);
        const target = avail.find(i => !clearedSlots.has(i)) ?? matchedSlots[0];
        if (target !== undefined) {
          fight.board[target] = { ...fight.board[target], bonusMoney: (fight.board[target].bonusMoney ?? 0) + 6 };
        }
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:pyro-mint',
          sourceName: 'Pyro Mint',
          icon: 'delapouite/fire-gem',
          accent: '#DC2626',
          causeText: `Fire → +${c} Coins & 1 Gold card`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: target !== undefined ? [target] : burnedSlots,
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      // Smelter's Echo (`Every 4 burned cards -> +5% permanent Echo chance`)
      const se = relicCount(run, 'smelters-echo');
      if (se > 0) {
        fight.burnedCardsCarry += burnedSlots.length;
        const stepsGained = Math.floor(fight.burnedCardsCarry / 4) * se;
        fight.burnedCardsCarry = fight.burnedCardsCarry % 4;
        if (stepsGained > 0) {
          run.attrs.bonusEchoPct += stepsGained * 5;
          pushStep({
            kind: 'echo',
            sourceRef: 'relic:smelters-echo',
            sourceName: "Smelter's Echo",
            icon: 'lorc/flame-spin',
            accent: '#9333EA',
            causeText: `Burned cards → permanent +${stepsGained * 5}% Echo!`,
            badge: `+${stepsGained * 5}% ECHO`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: burnedSlots,
            highlightAttr: 'echo',
            sound: 'echo',
          });
        }
      }
    }

    // Hydraulic Press (Evolved Trash Compactor — Board Wipe every 4th match!)
    if (!isEcho && hasLabWeapon(run, 'trash-compactor') && isLabWeaponEvolved(run, 'trash-compactor') && fight.matches % 4 === 0) {
      const wipeSlots = Array.from({ length: fight.board.length }, (_, i) => i);
      for (const s of wipeSlots) clearedSlots.add(s);
      const wipeDmg = wipeSlots.length * 14;
      pushStep({
        kind: 'blast',
        sourceRef: 'weapon:trash-compactor',
        sourceName: 'Hydraulic Press',
        icon: 'lorc/gear-hammer',
        accent: '#475569',
        causeText: '4th match → Full Board Wipe!',
        badge: `WIPE +${wipeDmg}`,
        damageDelta: wipeDmg,
        coinsDelta: 0,
        affectedSlots: wipeSlots,
        highlightAttr: 'board',
        sound: 'blast',
      });
    }

    // ── 6. Refill Board (Falling Tiles / Paint Roller / Clarity Lens / Links / Neat Freak) ─
    const statsAfter = computeLabLiveStats(run, fight);
    const holoSpawnOdds = Math.min(75, statsAfter.holoPct);

    // Tick Clarity Lens duration before refilling
    let triggeredClarity = false;
    if (!isEcho && fight.clarityMatchesLeft > 0) {
      fight.clarityMatchesLeft -= 1;
      if (fight.clarityMatchesLeft === 0) {
        fight.simplifiedTrait = null;
        fight.activeAttributes = [...BASE_ATTRS];
      }
    }
    if (!isEcho && hasLabWeapon(run, 'clarity-lens')) {
      const every = isLabWeaponEvolved(run, 'clarity-lens') ? 2 : 3;
      if (fight.matches % every === 0) {
        triggeredClarity = true;
        const traitToDrop: AttributeName = pickOne(['shape', 'color', 'number'] as const, rng);
        fight.simplifiedTrait = traitToDrop;
        fight.clarityMatchesLeft = 2;
        fight.activeAttributes = BASE_ATTRS.filter(a => a !== traitToDrop);
      }
    }

    const lockedShape: Shape = 'oval';
    const lockedColor: Color = 'red';
    const lockedNumber: 1 | 2 | 3 = 1;

    // Falling Tiles gravity drop vs. in-place refill
    if (hasLabWeapon(run, 'falling-tiles')) {
      const evoFall = isLabWeaponEvolved(run, 'falling-tiles');
      const perRow = evoFall ? 6 : 4;
      const rows = Math.ceil(fight.board.length / LAB_GRID_COLS);
      const droppedSlots: number[] = [];

      for (let col = 0; col < LAB_GRID_COLS; col++) {
        const survivors: { card: Card; fromRow: number }[] = [];
        for (let r = rows - 1; r >= 0; r--) {
          const idx = r * LAB_GRID_COLS + col;
          if (idx < fight.board.length && !clearedSlots.has(idx)) {
            survivors.push({ card: fight.board[idx], fromRow: r });
          }
        }
        let writeRow = rows - 1;
        for (const s of survivors) {
          const destIdx = writeRow * LAB_GRID_COLS + col;
          const fell = writeRow - s.fromRow;
          let updated = s.card;
          if (fell > 0) {
            updated = {
              ...updated,
              bonusPoints: (updated.bonusPoints ?? 0) + fell * perRow,
              ...(evoFall && fell >= 2 ? { bonusMoney: (updated.bonusMoney ?? 0) + 6 } : {}),
            };
            droppedSlots.push(destIdx);
          }
          fight.board[destIdx] = updated;
          writeRow -= 1;
        }
        while (writeRow >= 0) {
          const destIdx = writeRow * LAB_GRID_COLS + col;
          if (destIdx < fight.board.length) {
            fight.board[destIdx] = makeRandomCard(++seqRef.cardSeq, rng, {
              holo: rng() * 100 < holoSpawnOdds,
              simplifiedTrait: fight.simplifiedTrait,
              lockedShape,
              lockedColor,
              lockedNumber,
            });
          }
          writeRow -= 1;
        }
      }

      if (droppedSlots.length > 0 && !isEcho) {
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:falling-tiles',
          sourceName: evoFall ? 'Avalanche Drop' : 'Falling Tiles',
          icon: 'delapouite/falling-star',
          accent: '#4F46E5',
          causeText: `${droppedSlots.length} cards dropped & gained +${perRow}/row power`,
          badge: `+POWER ×${droppedSlots.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: droppedSlots,
          highlightAttr: 'board',
          sound: 'anvil',
        });
      }
    } else {
      for (const s of clearedSlots) {
        if (s >= 0 && s < fight.board.length) {
          fight.board[s] = makeRandomCard(++seqRef.cardSeq, rng, {
            holo: rng() * 100 < holoSpawnOdds,
            simplifiedTrait: fight.simplifiedTrait,
            lockedShape,
            lockedColor,
            lockedNumber,
          });
        }
      }
    }

    // Harmonic Echo (Evolved Echo Stone turns 1 refilled card Holo)
    if (isEcho && hasLabWeapon(run, 'echo-stone') && isLabWeaponEvolved(run, 'echo-stone')) {
      const target = matchedSlots[0];
      if (fight.board[target]) fight.board[target] = { ...fight.board[target], holo: true };
    }

    // Apply Clarity Lens visual simplification & card power boost
    if (triggeredClarity && fight.simplifiedTrait) {
      const evoClarity = isLabWeaponEvolved(run, 'clarity-lens');
      fight.board = fight.board.map(c => ({
        ...c,
        ...(fight.simplifiedTrait === 'shape' ? { shape: lockedShape } : {}),
        ...(fight.simplifiedTrait === 'color' ? { color: lockedColor } : {}),
        ...(fight.simplifiedTrait === 'number' ? { number: lockedNumber } : {}),
        bonusPoints: (c.bonusPoints ?? 0) + 4,
      }));
      if (evoClarity) {
        for (const s of shuffle(Array.from({ length: fight.board.length }, (_, i) => i), rng).slice(0, 2)) {
          fight.board[s] = { ...fight.board[s], holo: true };
        }
      }
      const traitName = fight.simplifiedTrait === 'shape' ? 'Shape' : fight.simplifiedTrait === 'color' ? 'Color' : 'Number';
      pushStep({
        kind: 'clarity',
        sourceRef: 'weapon:clarity-lens',
        sourceName: evoClarity ? 'Crystal Focus' : 'Clarity Lens',
        icon: 'lorc/sheikah-eye',
        accent: '#0284C7',
        causeText: `Simplified ${traitName} across the board (+4 Power!)`,
        badge: `${traitName.toUpperCase()} UNIFIED`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: Array.from({ length: fight.board.length }, (_, i) => i),
        highlightAttr: 'board',
        sound: 'clarity',
      });

      const cc = relicCount(run, 'clarity-conduit');
      if (cc > 0) {
        const holoTargets = shuffle(Array.from({ length: fight.board.length }, (_, i) => i), rng).slice(0, 2 * cc);
        for (const hs of holoTargets) fight.board[hs] = { ...fight.board[hs], holo: true };
        const lr = addRandomLinks(fight.connections, fight.board.length, 2 * cc, rng, hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone'));
        fight.connections = lr.connections;
        pushStep({
          kind: 'holo',
          sourceRef: 'relic:clarity-conduit',
          sourceName: 'Clarity Conduit',
          icon: 'delapouite/prism',
          accent: '#0284C7',
          causeText: `Clarity → +${2 * cc} Holo & +${2 * cc} Links`,
          badge: `+HOLO · +LINKS`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [...new Set([...holoTargets, ...lr.addedSlots])],
          highlightAttr: 'holo',
          sound: 'holo',
        });
      }
    }

    // Paint Roller on all-one-color matches
    if (hasLabWeapon(run, 'paint-roller') && allSameColor && !isEcho) {
      const evoPaint = isLabWeaponEvolved(run, 'paint-roller');
      const splashColor = liveCards[0].color;
      const paintCount = evoPaint ? 4 : 2;
      const powerAdd = evoPaint ? 12 : 8;
      const targets = shuffle(
        [...new Set(matchedSlots.flatMap(s => neighborsOf(s, fight.board.length)))],
        rng
      ).slice(0, paintCount);
      for (const t of targets) {
        fight.board[t] = { ...fight.board[t], color: splashColor, bonusPoints: (fight.board[t].bonusPoints ?? 0) + powerAdd };
      }
      if (evoPaint && targets.length >= 2) {
        fight.connections = addRandomLinks(fight.connections, fight.board.length, 1, rng, true).connections;
      }
      if (targets.length > 0) {
        const colorName = splashColor === 'red' ? 'Orange' : splashColor === 'green' ? 'Blue' : 'Purple';
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:paint-roller',
          sourceName: evoPaint ? 'Rainbow Coat' : 'Paint Roller',
          icon: 'lorc/rainbow-star',
          accent: '#C026D3',
          causeText: `Painted ${targets.length} cards ${colorName} (+${powerAdd} Power)`,
          badge: `PAINT ×${targets.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targets,
          highlightAttr: 'board',
          sound: 'holo',
        });
      }
    }

    // Keep a Piñata alive on the board if the player owns Piñata
    if (hasLabWeapon(run, 'pinata') && !fight.board.some(c => Boolean(c.bounty))) {
      const pSlot = Math.floor(rng() * fight.board.length);
      fight.board[pSlot] = {
        ...fight.board[pSlot],
        health: 2,
        bounty: isLabWeaponEvolved(run, 'pinata') ? 55 : 35,
      };
    }

    // Link Stone weaves fresh Links onto the board!
    if (hasLabWeapon(run, 'link-stone') && !isEcho) {
      const evoLinks = isLabWeaponEvolved(run, 'link-stone');
      const weaveCount = evoLinks ? 2 : 1;
      const lr = addRandomLinks(fight.connections, fight.board.length, weaveCount, rng, evoLinks);
      fight.connections = lr.connections;
      if (lr.addedSlots.length > 0) {
        pushStep({
          kind: 'link',
          sourceRef: 'weapon:link-stone',
          sourceName: evoLinks ? 'Neural Web' : 'Link Stone',
          icon: 'lorc/linked-rings',
          accent: '#0D9488',
          causeText: `Wove +${weaveCount} Link${weaveCount === 1 ? '' : 's'} (${fight.connections.length} live!)`,
          badge: `+${weaveCount} LINK`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: lr.addedSlots,
          highlightAttr: 'links',
          sound: 'link',
        });
      }
    }

    if (hasLabWeapon(run, 'neat-freak')) {
      fight.board = sortBoardNeatFreak(fight.board);
    }
    fight.board = ensureLabBoardHasSet(fight.board, fight.activeAttributes, rng, seqRef);

    if (!isEcho) {
      fight.lastMatchedSlots = matchedSlots;
    }

    // ── 7. >100% Echo Match Chains (max depth 2 so contraptions shine safely) ─
    if (depth < 2) {
      const effEchoPct = computeLabLiveStats(run, fight).echoPct + bonusEchoPctThisMatch;
      const echoRolls = rollMultiProcCount(effEchoPct, rng, depth === 0 ? 2 : 1);
      if (echoRolls > 0 && fight.foeHp - totalDamage > 0) {
        const sets = allSets(fight.board, fight.activeAttributes);
        if (sets.length > 0) {
          fight.echoesThisFight += 1;
          run.stats.totalEchoes += 1;
          executeSingleSet(sets[0], depth + 1);
        }
      }
    }
  };

  executeSingleSet(selectedCards, 0);

  fight.cardSeq = seqRef.cardSeq;
  fight.foeHp = Math.max(0, fight.foeHp - totalDamage);
  fight.damageDealt += totalDamage;
  fight.biggestChainDamage = Math.max(fight.biggestChainDamage, totalDamage);
  fight.longestChainSteps = Math.max(fight.longestChainSteps, steps.length);
  fight.lastChain = steps;
  fight.lastChainId = chainId;
  fight.lastChainTotalDamage = totalDamage;
  fight.lastChainTotalCoins = totalCoins;

  run.stats.totalDamage += totalDamage;
  run.stats.biggestChainDamage = Math.max(run.stats.biggestChainDamage, totalDamage);
  run.stats.longestChainSteps = Math.max(run.stats.longestChainSteps, steps.length);

  const foeDefeated = fight.foeHp <= 0;
  if (foeDefeated) {
    fight.status = 'won';
  }

  return { valid: true, run, fight, steps, totalDamage, totalCoins, foeDefeated };
};

// ─── Shop Synergy Callout & Cross-Floor Carryover ────────────────────────────

const buildCurrentProfile = (run: LabRunState) => {
  const produced = new Set<LabAttrId>();
  const consumed = new Set<LabAttrId>();
  for (const wid of run.weapons) {
    const w = LAB_WEAPON_MAP.get(wid);
    w?.produces.forEach(a => produced.add(a));
  }
  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    r?.from.forEach(a => consumed.add(a));
    r?.to.forEach(a => produced.add(a));
  }
  if (run.attrs.startingLinks > 0) produced.add('links');
  if (run.slotPower.some(v => v > 0)) produced.add('slot_power');
  if (run.coins >= 20) produced.add('coins');
  return { produced, consumed };
};

export const computeShopSynergyCallout = (
  run: LabRunState,
  kind: 'weapon' | 'relic',
  itemId: string
): string | undefined => {
  const { produced, consumed } = buildCurrentProfile(run);
  if (kind === 'relic') {
    const r = LAB_RELIC_MAP.get(itemId);
    if (!r) return undefined;
    const hitFrom = r.from.find(a => produced.has(a));
    const hitTo = r.to.find(a => consumed.has(a));
    if (hitFrom && hitTo && hitFrom !== hitTo) {
      return `COMPLETES LOOP: ${LAB_ATTR_MAP[hitFrom].short} → ${LAB_ATTR_MAP[hitTo].short}!`;
    }
    if (hitFrom) {
      return `FEEDS OFF YOUR ${LAB_ATTR_MAP[hitFrom].label.toUpperCase()}!`;
    }
    if (hitTo) {
      return `POWERS YOUR ${LAB_ATTR_MAP[hitTo].label.toUpperCase()} ENGINE!`;
    }
    return undefined;
  }
  const w = LAB_WEAPON_MAP.get(itemId);
  if (!w) return undefined;
  const hitTo = w.produces.find(a => consumed.has(a));
  if (hitTo) {
    return `FUELS YOUR ${LAB_ATTR_MAP[hitTo].label.toUpperCase()} RELICS!`;
  }
  return undefined;
};

export const generateLabShop = (run: LabRunState, rerolls = 0): { run: LabRunState; shop: LabShopState } => {
  const nextRun: LabRunState = { ...run };
  const rng = () => nextLabRand(nextRun);

  // Pick 3 Converter Relics (weighted slightly toward synergy connections so mid-run pivots sing!)
  const relicPool = shuffle(LAB_RELICS, rng);
  const synRelics = relicPool.filter(r => Boolean(computeShopSynergyCallout(nextRun, 'relic', r.id)));
  const otherRelics = relicPool.filter(r => !computeShopSynergyCallout(nextRun, 'relic', r.id));

  const pickedRelics: string[] = [];
  for (const r of [...synRelics.slice(0, 2), ...otherRelics, ...synRelics.slice(2)]) {
    if (pickedRelics.length >= 3) break;
    if (!pickedRelics.includes(r.id)) pickedRelics.push(r.id);
  }

  // Pick 1 unowned Weapon (or a 4th Relic if belt is full!)
  const offers: LabShopOffer[] = pickedRelics.map((rid, i) => {
    const def = LAB_RELIC_MAP.get(rid)!;
    return {
      id: `offer-r-${run.floor}-${rerolls}-${i}`,
      kind: 'relic',
      itemId: rid,
      price: def.price,
      sold: false,
      synergyCallout: computeShopSynergyCallout(nextRun, 'relic', rid),
    };
  });

  const unownedWeapons = shuffle(LAB_WEAPONS.filter(w => !nextRun.weapons.includes(w.id)), rng);
  if (nextRun.weapons.length < LAB_MAX_WEAPONS && unownedWeapons.length > 0) {
    const w = unownedWeapons[0];
    offers.push({
      id: `offer-w-${run.floor}-${rerolls}`,
      kind: 'weapon',
      itemId: w.id,
      price: w.price,
      sold: false,
      synergyCallout: computeShopSynergyCallout(nextRun, 'weapon', w.id),
    });
  } else {
    const extraRelic = relicPool.find(r => !pickedRelics.includes(r.id));
    if (extraRelic) {
      offers.push({
        id: `offer-r-extra-${run.floor}-${rerolls}`,
        kind: 'relic',
        itemId: extraRelic.id,
        price: extraRelic.price,
        sold: false,
        synergyCallout: computeShopSynergyCallout(nextRun, 'relic', extraRelic.id),
      });
    }
  }

  const shop: LabShopState = {
    offers,
    rerollCost: 8 + rerolls * 4,
    rerolls,
    slotForgeCount: 0,
    linkForgeCount: 0,
    healed: false,
  };
  return { run: { ...nextRun, shop }, shop };
};

/** Harden newly forged Slot Power & carry Links/Coins into the persistent RunCarryoverState! */
export const advanceAfterLabFloorWin = (run: LabRunState, fight: LabFightState): LabRunState => {
  const nextSlotPower = [...run.slotPower];
  while (nextSlotPower.length < LAB_MAX_BOARD) nextSlotPower.push(0);

  let hardenedSlotPower = 0;
  for (let i = 0; i < fight.board.length; i++) {
    const gainedInFight = Math.max(0, (fight.slotPower[i] ?? 0) - (fight.openingSlotPower[i] ?? 0));
    const keep = Math.ceil(gainedInFight * 0.6);
    if (keep > 0) {
      nextSlotPower[i] = (nextSlotPower[i] ?? 0) + keep;
      hardenedSlotPower += keep;
    }
  }

  // Ending a battle with 4+ live Links permanently teaches your board +1 Starting Link (up to 6)!
  const gainedStartingLinks = fight.connections.length >= 4 && run.attrs.startingLinks < 6 ? 1 : 0;
  const coinMult = Math.pow(2, relicCount(run, 'midas-debt'));
  const coinReward = Math.round(fight.enemy.coinReward * coinMult);
  const earnedFreeEvo = fight.enemy.isElite;

  const summary: LabFloorSummary = {
    floor: fight.floor,
    enemyName: fight.enemy.name,
    coinReward,
    hardenedSlotPower,
    gainedStartingLinks,
    earnedFreeEvo,
    matches: fight.matches,
    biggestChainDamage: fight.biggestChainDamage,
  };

  const baseNext: LabRunState = {
    ...run,
    coins: run.coins + coinReward,
    hints: Math.min(5, run.hints + 1),
    slotPower: nextSlotPower,
    freeEvoTokens: run.freeEvoTokens + (earnedFreeEvo ? 1 : 0),
    attrs: {
      ...run.attrs,
      startingLinks: run.attrs.startingLinks + gainedStartingLinks,
      totalCoinsEarned: run.attrs.totalCoinsEarned + coinReward,
    },
    lastVictory: summary,
    stats: {
      ...run.stats,
      floorsCleared: run.stats.floorsCleared + 1,
    },
  };

  if (fight.floor === LAB_FINAL_FLOOR) {
    return { ...baseNext, phase: 'victory', shop: null };
  }

  const withShop = generateLabShop({ ...baseNext, floor: fight.floor + 1, phase: 'shop' }, 0).run;
  return withShop;
};

export const continueLabEndless = (run: LabRunState): LabRunState => {
  const next = { ...run, floor: run.floor + 1, phase: 'shop' as const };
  return generateLabShop(next, 0).run;
};

// ─── Shop Actions ────────────────────────────────────────────────────────────

export const buyLabShopOffer = (run: LabRunState, offerIndex: number): LabRunState => {
  if (!run.shop) return run;
  const offer = run.shop.offers[offerIndex];
  if (!offer || offer.sold || run.coins < offer.price) return run;
  if (offer.kind === 'weapon' && (run.weapons.length >= LAB_MAX_WEAPONS || run.weapons.includes(offer.itemId))) {
    return run;
  }

  const nextWeapons = offer.kind === 'weapon' ? [...run.weapons, offer.itemId] : run.weapons;
  const nextRelics = offer.kind === 'relic' ? [...run.relics, offer.itemId] : run.relics;
  let nextMaxHearts = run.maxHearts;
  let nextHearts = run.hearts;
  if (offer.kind === 'relic' && offer.itemId === 'glass-furnace') {
    nextMaxHearts = Math.max(3, run.maxHearts - 2);
    nextHearts = Math.min(nextHearts, nextMaxHearts);
  }

  const nextOffers = run.shop.offers.map((o, idx) => (idx === offerIndex ? { ...o, sold: true } : o));
  const updated: LabRunState = {
    ...run,
    coins: run.coins - offer.price,
    maxHearts: nextMaxHearts,
    hearts: nextHearts,
    weapons: nextWeapons,
    relics: nextRelics,
    shop: { ...run.shop, offers: nextOffers },
  };
  // Refresh remaining synergy callouts dynamically as your contraption grows!
  return {
    ...updated,
    shop: {
      ...updated.shop!,
      offers: updated.shop!.offers.map(o =>
        o.sold ? o : { ...o, synergyCallout: computeShopSynergyCallout(updated, o.kind, o.itemId) }
      ),
    },
  };
};

export const rerollLabShop = (run: LabRunState): LabRunState => {
  if (!run.shop || run.coins < run.shop.rerollCost) return run;
  const nextRerolls = run.shop.rerolls + 1;
  const paid: LabRunState = { ...run, coins: run.coins - run.shop.rerollCost };
  const { run: refreshed, shop } = generateLabShop(paid, nextRerolls);
  return {
    ...refreshed,
    shop: {
      ...shop,
      slotForgeCount: run.shop.slotForgeCount,
      linkForgeCount: run.shop.linkForgeCount,
      healed: run.shop.healed,
    },
  };
};

/** Permanently stamp +3 Board-Slot Power onto a specific board slot on your Run Board Blueprint! */
export const forgeLabBoardSlot = (run: LabRunState, slotIndex: number): LabRunState => {
  if (!run.shop || run.coins < LAB_SLOT_FORGE_COST) return run;
  const size = targetLabBoardSize(run);
  if (slotIndex < 0 || slotIndex >= size) return run;
  const nextSlotPower = [...run.slotPower];
  while (nextSlotPower.length < LAB_MAX_BOARD) nextSlotPower.push(0);
  nextSlotPower[slotIndex] = (nextSlotPower[slotIndex] ?? 0) + 3;
  return {
    ...run,
    coins: run.coins - LAB_SLOT_FORGE_COST,
    slotPower: nextSlotPower,
    shop: { ...run.shop, slotForgeCount: run.shop.slotForgeCount + 1 },
  };
};

/** Permanently add +1 Starting Link to your Run Board Blueprint! */
export const forgeLabStartingLink = (run: LabRunState): LabRunState => {
  if (!run.shop || run.coins < LAB_LINK_FORGE_COST || run.attrs.startingLinks >= 8) return run;
  return {
    ...run,
    coins: run.coins - LAB_LINK_FORGE_COST,
    attrs: { ...run.attrs, startingLinks: run.attrs.startingLinks + 1 },
    shop: { ...run.shop, linkForgeCount: run.shop.linkForgeCount + 1 },
  };
};

/** Permanently evolve a weapon for the rest of the run (uses Free Evo token first, else coins). */
export const evolveLabWeapon = (run: LabRunState, weaponId: string): LabRunState => {
  if (!run.weapons.includes(weaponId) || run.evolvedWeapons.includes(weaponId)) return run;
  if (run.freeEvoTokens > 0) {
    return {
      ...run,
      freeEvoTokens: run.freeEvoTokens - 1,
      evolvedWeapons: [...run.evolvedWeapons, weaponId],
    };
  }
  if (run.coins < LAB_EVOLVE_SHOP_COST) return run;
  return {
    ...run,
    coins: run.coins - LAB_EVOLVE_SHOP_COST,
    evolvedWeapons: [...run.evolvedWeapons, weaponId],
  };
};

export const healLabRun = (run: LabRunState): LabRunState => {
  if (!run.shop || run.shop.healed || run.coins < LAB_HEAL_COST || run.hearts >= run.maxHearts) return run;
  return {
    ...run,
    coins: run.coins - LAB_HEAL_COST,
    hearts: Math.min(run.maxHearts, run.hearts + 2),
    shop: { ...run.shop, healed: true },
  };
};
