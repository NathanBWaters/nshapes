/**
 * Contraption Lab Pure Simulation Engine v2 (Zero RN / UI imports).
 *
 * Implements:
 *  - Flattened human-scale math (zero {evo} exponential cliffs, zero boilerplate compoundingMult)
 *  - 16 Live Run Attributes with Progressive Disclosure (unused 0-stats stay hidden until active!)
 *  - >100% Multi-Proc Overflow on Blast, Fire, Laser, Ricochet, and Echo
 *  - 22 Physical Board-Changing & Trait-Hunt Weapons (+ Permanent Evolutions)
 *  - 46 Brotato-Style Cross-Attribute Converter Relics (`A -> B`)
 *  - Longer exhilarating cascades (up to 28 steps, Echo depth up to 3) with real card VFX metadata
 *  - Full Cross-Floor RunCarryoverState (Slot Power hardening, Starting Links, Coins, Relics, Morphs, Trait Snowballs)
 */
import type { AttributeName, BoardConnection, Card, CharacterName, Color, Shading, Shape } from '@/types';
import { ATTRIBUTE_VALUES, isValidCombination } from '@/utils/gameUtils';
import { allSets } from '@/adventure/engine/sets';
import {
  enemyForLabFloor,
  getLabFighterPassive,
  LAB_ATTR_MAP,
  LAB_ATTRIBUTES,
  LAB_PRESETS,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_WEAPON_MAP,
  LAB_WEAPONS,
} from './catalog';
import type {
  ChainStep,
  LabAttrId,
  LabAttrMeta,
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
export const LAB_MAX_CHAIN_STEPS = 28;
export const LAB_MAX_ECHO_DEPTH = 3;
export const LAB_FAST_MATCH_MS = 5500;
export const LAB_EVOLVE_SHOP_COST = 45;
export const LAB_SLOT_FORGE_COST = 18;
export const LAB_LINK_FORGE_COST = 20;
export const LAB_HEAL_COST = 15;

const BASE_ATTRS_3: AttributeName[] = ['shape', 'color', 'number'];
const BASE_ATTRS_4: AttributeName[] = ['shape', 'color', 'number', 'shading'];
const COLORS: readonly Color[] = ATTRIBUTE_VALUES.color;
const SHAPES: readonly Shape[] = ATTRIBUTE_VALUES.shape;
const NUMBERS: readonly (1 | 2 | 3)[] = ATTRIBUTE_VALUES.number;
const SHADINGS: readonly Shading[] = ATTRIBUTE_VALUES.shading;

/** Maps Lab weapon IDs to real TrioEvo audio voices (`src/audio/voices.ts`) for `band.storyBeat`. */
export const LAB_VOICE_MAP: Readonly<Record<string, string>> = {
  'link-stone': 'connector',
  'blast-powder': 'blast-powder',
  'mirror-shard': 'mirror-shard',
  'clarity-lens': 'clarity-lens',
  'flint-spark': 'flint-spark',
  'echo-stone': 'echo-stone',
  pinata: 'pinata',
  'neat-freak': 'neat-freak',
  'falling-tiles': 'falling-tiles',
  'field-stone': 'field-stone',
  'paint-roller': 'paint-roller',
  'trash-compactor': 'trash-compactor',
  'prismatic-ray': 'prismatic-ray',
  'chaos-shard': 'chaos-shard',
  'rally-horn': 'rally-horn',
  magnet: 'magnet',
  'greedy-chest': 'greedy-chest',
  'war-drum': 'war-drum',
  'prism-compass': 'prismatic-ray',
  'aegis-ward': 'field-stone',
  'overvolt-coil': 'rally-horn',
  'prism-veil': 'clarity-lens',
};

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

// ─── Card & Build Predicates ─────────────────────────────────────────────────

export const hasLabWeapon = (run: Pick<LabRunState, 'weapons'>, id: string): boolean =>
  run.weapons.includes(id);

export const isLabWeaponEvolved = (run: Pick<LabRunState, 'evolvedWeapons'>, id: string): boolean =>
  run.evolvedWeapons.includes(id);

export const relicCount = (run: Pick<LabRunState, 'relics'>, id: string): number =>
  run.relics.filter(r => r === id).length;

export const isLabCardMarked = (card: Card): boolean =>
  Boolean(card.marked || card.magnet || card.chest || card.bounty);

export const targetLabBoardSize = (run: Pick<LabRunState, 'weapons' | 'relics' | 'attrs'>): number => {
  let size = 12 + run.attrs.boardSizeDelta;
  if (hasLabWeapon(run, 'field-stone')) size += 3;
  if (hasLabWeapon(run, 'trash-compactor')) size -= 3;
  size -= relicCount(run, 'cramped-dynamite') * 3;
  size += relicCount(run, 'sprawl-loom') * 3;
  const clamped = Math.max(LAB_MIN_BOARD, Math.min(LAB_MAX_BOARD, size));
  return Math.round(clamped / 3) * 3;
};

// ─── Live Stat Derivation (Single Source of Truth for Engine + HUD) ──────────

export interface LabLiveStats {
  slotPowerTotal: number;
  activeLinks: number;
  blastPct: number;
  firePct: number;
  echoPct: number;
  holoPct: number;
  laserPct: number;
  ricochetPct: number;
  marksCount: number;
  shields: number;
  boltCharge: number;
  rainbowCount: number;
  uniqueCount: number;
  streak: number;
  hasShading: boolean;
  coinsHeld: number;
  totalCoinsEarned: number;
  boardSize: number;
  heavyPurseBonus: number;
  procDamageMult: number;
  coinMult: number;
  baseDamageMult: number;
}

export const computeLabLiveStats = (
  run: LabRunState,
  fight?: Pick<
    LabFightState,
    | 'slotPower'
    | 'connections'
    | 'board'
    | 'shields'
    | 'streak'
    | 'tempBlastBonusPct'
    | 'tempFireBonusPct'
    | 'tempEchoBonusPct'
    | 'tempLaserBonusPct'
    | 'tempRicochetBonusPct'
  > | null
): LabLiveStats => {
  const slotArr = fight ? fight.slotPower : run.slotPower;
  const boardSize = fight ? fight.board.length : targetLabBoardSize(run);
  const slotPowerTotal = slotArr.slice(0, boardSize).reduce((s, n) => s + Math.max(0, Math.round(n)), 0);
  const activeLinks = fight ? fight.connections.length : run.attrs.startingLinks + relicCount(run, 'sprawl-loom') * 2;
  const hasShading = hasLabWeapon(run, 'prism-veil');

  const marksCount = fight
    ? fight.board.filter(isLabCardMarked).length
    : (hasLabWeapon(run, 'magnet') ? (isLabWeaponEvolved(run, 'magnet') ? 3 : 2) : 0) +
      (hasLabWeapon(run, 'greedy-chest') ? 1 : 0) +
      (hasLabWeapon(run, 'pinata') ? 1 : 0);

  const aegisStartShields = hasLabWeapon(run, 'aegis-ward')
    ? isLabWeaponEvolved(run, 'aegis-ward') ? 3 : 2
    : 0;
  const tabbyStartShield = run.fighter === 'Orange Tabby' ? 1 : 0;
  const shields = fight ? fight.shields : Math.min(5, run.attrs.startingShields + aegisStartShields + tabbyStartShield);
  const streak = fight ? fight.streak : 0;

  const boltCharge = run.attrs.boltCharge;
  const rainbowCount = run.attrs.rainbowCount;
  const uniqueCount = run.attrs.uniqueCount;

  const blastPowderBonus = hasLabWeapon(run, 'blast-powder')
    ? isLabWeaponEvolved(run, 'blast-powder') ? 50 : 35
    : 0;
  const compactorBlast = hasLabWeapon(run, 'trash-compactor') ? 30 : 0;
  const crampedCount = relicCount(run, 'cramped-dynamite');
  const powderPurseCount = relicCount(run, 'powder-purse');
  const anvilQuakeCount = relicCount(run, 'anvil-quake');
  const boltSurgeCount = relicCount(run, 'bolt-surge');
  const shieldCannonCount = relicCount(run, 'shield-cannon');

  const blastPct =
    run.attrs.bonusBlastPct +
    blastPowderBonus +
    compactorBlast +
    crampedCount * 45 +
    powderPurseCount * Math.floor(run.attrs.totalCoinsEarned / 10) * 10 +
    anvilQuakeCount * Math.floor(slotPowerTotal / 10) * 10 +
    boltSurgeCount * Math.floor(boltCharge / 2) * 10 +
    shieldCannonCount * shields * 25 +
    (fight?.tempBlastBonusPct ?? 0);

  const flintBonus = hasLabWeapon(run, 'flint-spark')
    ? isLabWeaponEvolved(run, 'flint-spark') ? 50 : 35
    : 0;
  const tigerFireBonus = run.fighter === 'Ember Tiger' ? 25 : 0;
  const tempoEngineCount = relicCount(run, 'streak-cascade');
  const firePct =
    run.attrs.bonusFirePct +
    flintBonus +
    tigerFireBonus +
    crampedCount * 25 +
    tempoEngineCount * streak * 10 +
    (fight?.tempFireBonusPct ?? 0);

  const prismRayBonus = hasLabWeapon(run, 'prismatic-ray')
    ? isLabWeaponEvolved(run, 'prismatic-ray') ? 50 : 35
    : 0;
  const aegisLaser = hasLabWeapon(run, 'aegis-ward') ? shields * 10 : 0;
  const coinBeamCount = relicCount(run, 'coin-beam');
  const laserPct =
    run.attrs.bonusLaserPct +
    prismRayBonus +
    aegisLaser +
    coinBeamCount * Math.floor(run.attrs.totalCoinsEarned / 15) * 10 +
    shieldCannonCount * shields * 20 +
    (fight?.tempLaserBonusPct ?? 0);

  const chaosShardBonus = hasLabWeapon(run, 'chaos-shard')
    ? isLabWeaponEvolved(run, 'chaos-shard') ? 55 : 40
    : 0;
  const platypusRicochet = run.fighter === 'Crafty Platypus' ? 25 : 0;
  const chainRicochetCount = relicCount(run, 'chain-ricochet');
  const ricochetPct =
    run.attrs.bonusRicochetPct +
    chaosShardBonus +
    platypusRicochet +
    chainRicochetCount * activeLinks * 15 +
    tempoEngineCount * streak * 10 +
    (fight?.tempRicochetBonusPct ?? 0);

  const echoStoneBonus = hasLabWeapon(run, 'echo-stone')
    ? isLabWeaponEvolved(run, 'echo-stone') ? 45 : 25
    : 0;
  const axolotlEcho = run.fighter === 'Axolotl' ? 20 : 0;
  const coinShimmerCount = relicCount(run, 'coin-shimmer');
  const markEchoCount = relicCount(run, 'mark-echo');
  const echoPct =
    run.attrs.bonusEchoPct +
    echoStoneBonus +
    axolotlEcho +
    coinShimmerCount * Math.floor(run.coins / 25) * 5 +
    markEchoCount * marksCount * 15 +
    boltSurgeCount * Math.floor(boltCharge / 2) * 5 +
    tempoEngineCount * streak * 5 +
    (fight?.tempEchoBonusPct ?? 0);

  const powerMagnetCount = relicCount(run, 'power-magnet');
  const prismVeilHolo = hasShading ? 35 : 0;
  const holoPct =
    run.attrs.bonusHoloPct +
    prismVeilHolo +
    powerMagnetCount * Math.floor(slotPowerTotal / 10) * 10 +
    coinShimmerCount * Math.floor(run.coins / 25) * 10;

  const heavyPurseBonus = relicCount(run, 'heavy-purse') * Math.floor(run.coins / 2);
  const procDamageMult = Math.pow(2, relicCount(run, 'glass-furnace'));
  const coinMult = Math.pow(2, relicCount(run, 'midas-debt'));
  const veilMult = hasShading ? (isLabWeaponEvolved(run, 'prism-veil') ? 2.5 : 2) : 1;
  const baseDamageMult =
    veilMult *
    Math.pow(0.8, relicCount(run, 'midas-debt')) *
    Math.pow(0.85, relicCount(run, 'sprawl-loom'));

  return {
    slotPowerTotal,
    activeLinks,
    blastPct,
    firePct,
    echoPct,
    holoPct,
    laserPct,
    ricochetPct,
    marksCount,
    shields,
    boltCharge,
    rainbowCount,
    uniqueCount,
    streak,
    hasShading,
    coinsHeld: run.coins,
    totalCoinsEarned: run.attrs.totalCoinsEarned,
    boardSize,
    heavyPurseBonus,
    procDamageMult,
    coinMult,
    baseDamageMult,
  };
};

const buildReferencesAttr = (run: Pick<LabRunState, 'weapons' | 'relics' | 'fighter'>, id: LabAttrId): boolean => {
  if (getLabFighterPassive(run.fighter).synergies.includes(id)) return true;
  for (const wid of run.weapons) {
    if (LAB_WEAPON_MAP.get(wid)?.produces.includes(id)) return true;
  }
  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    if (r?.from.includes(id) || r?.to.includes(id)) return true;
  }
  return false;
};

/**
 * Progressive Disclosure Stat Visibility:
 * Hides any stat currently at 0 / unused in the player's build so expanding to 16 nodes
 * keeps the HUD dead-simple and lets new stats bloom into view as your contraption grows!
 */
export const getVisibleLabAttributes = (
  run: LabRunState,
  fight: Pick<LabFightState, 'simplifiedTrait'> | null,
  stats: LabLiveStats,
  _activeStep?: ChainStep | null
): LabAttrMeta[] => {
  return LAB_ATTRIBUTES.filter(attr => {
    if (attr.id === 'coins') return true;
    switch (attr.id) {
      case 'slot_power': return stats.slotPowerTotal > 0;
      case 'links': return stats.activeLinks > 0;
      case 'blast': return stats.blastPct > 0;
      case 'fire': return stats.firePct > 0;
      case 'echo': return stats.echoPct > 0;
      case 'holo': return stats.holoPct > 0;
      case 'board': return stats.boardSize !== 12 || stats.hasShading || Boolean(fight?.simplifiedTrait);
      case 'laser': return stats.laserPct > 0;
      case 'ricochet': return stats.ricochetPct > 0;
      case 'marks': return stats.marksCount > 0;
      case 'shields': return stats.shields > 0;
      case 'bolts': return stats.boltCharge > 0;
      case 'rainbow': return stats.rainbowCount > 0 && buildReferencesAttr(run, 'rainbow');
      case 'prism': return stats.uniqueCount > 0 && buildReferencesAttr(run, 'prism');
      case 'streak': return stats.streak > 0 && buildReferencesAttr(run, 'streak');
      default: return false;
    }
  });
};

export const formatLabStatValue = (
  id: LabAttrId,
  stats: LabLiveStats,
  fight?: Pick<LabFightState, 'simplifiedTrait'> | null,
  compact = true
): string => {
  switch (id) {
    case 'slot_power': return `+${stats.slotPowerTotal}`;
    case 'links': return compact ? `${stats.activeLinks}` : `${stats.activeLinks} start`;
    case 'blast': return `${stats.blastPct}%${stats.blastPct >= 100 ? ' ×2!' : ''}`;
    case 'coins': return `${stats.coinsHeld}¢`;
    case 'fire': return `${stats.firePct}%${stats.firePct >= 100 ? ' ×2!' : ''}`;
    case 'echo': return `${stats.echoPct}%${stats.echoPct >= 100 ? ' ×2!' : ''}`;
    case 'holo': return `${stats.holoPct}%`;
    case 'board': {
      const tags: string[] = [compact ? `${stats.boardSize}` : `${stats.boardSize} cards`];
      if (stats.hasShading) tags.push('4T');
      if (fight?.simplifiedTrait) tags.push('−1T');
      return tags.join('·');
    }
    case 'laser': return `${stats.laserPct}%${stats.laserPct >= 100 ? ' ×2!' : ''}`;
    case 'ricochet': return `${stats.ricochetPct}%${stats.ricochetPct >= 100 ? ' ×2!' : ''}`;
    case 'marks': return `${stats.marksCount}`;
    case 'shields': return `${stats.shields}`;
    case 'bolts': return `${stats.boltCharge}`;
    case 'rainbow': return `${stats.rainbowCount}`;
    case 'prism': return `${stats.uniqueCount}`;
    case 'streak': return `${stats.streak}×`;
  }
};

export const isLabStatOverflow = (id: LabAttrId, stats: LabLiveStats): boolean =>
  (id === 'blast' && stats.blastPct >= 100) ||
  (id === 'fire' && stats.firePct >= 100) ||
  (id === 'echo' && stats.echoPct >= 100) ||
  (id === 'laser' && stats.laserPct >= 100) ||
  (id === 'ricochet' && stats.ricochetPct >= 100);

// ─── Card Generation & Guaranteed Valid SET ──────────────────────────────────

const makeRandomCard = (
  seq: number,
  rng: () => number,
  opts?: {
    color?: Color;
    shape?: Shape;
    number?: 1 | 2 | 3;
    shading?: Shading;
    useShading?: boolean;
    holo?: boolean;
    marked?: boolean;
    bonusMoney?: number;
    bonusPoints?: number;
    simplifiedTrait?: AttributeName | null;
    lockedShape?: Shape;
    lockedColor?: Color;
    lockedNumber?: 1 | 2 | 3;
    lockedShading?: Shading;
  }
): Card => ({
  id: `lab-c-${seq}`,
  shape: opts?.simplifiedTrait === 'shape' ? (opts.lockedShape ?? 'oval') : (opts?.shape ?? pickOne(SHAPES, rng)),
  color: opts?.simplifiedTrait === 'color' ? (opts.lockedColor ?? 'red') : (opts?.color ?? pickOne(COLORS, rng)),
  number: opts?.simplifiedTrait === 'number' ? (opts.lockedNumber ?? 1) : (opts?.number ?? pickOne(NUMBERS, rng)),
  shading: opts?.useShading
    ? opts?.simplifiedTrait === 'shading'
      ? (opts.lockedShading ?? 'solid')
      : (opts?.shading ?? pickOne(SHADINGS, rng))
    : 'solid',
  selected: false,
  ...(opts?.holo ? { holo: true } : {}),
  ...(opts?.marked ? { marked: true, magnet: true } : {}),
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
    shading: activeAttrs.includes('shading') ? thirdValue(a.shading, b.shading, SHADINGS) : 'solid',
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

const rowSlotsOf = (slot: number, boardLen: number, cols = LAB_GRID_COLS): number[] => {
  const rowStart = Math.floor(slot / cols) * cols;
  const out: number[] = [];
  for (let c = 0; c < cols && rowStart + c < boardLen; c++) out.push(rowStart + c);
  return out;
};

const colSlotsOf = (slot: number, boardLen: number, cols = LAB_GRID_COLS): number[] => {
  const col = slot % cols;
  const out: number[] = [];
  for (let s = col; s < boardLen; s += cols) out.push(s);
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

const stampFreshMarks = (
  board: Card[],
  count: number,
  rng: () => number,
  exclude?: ReadonlySet<number>
): number[] => {
  const candidates = shuffle(
    Array.from({ length: board.length }, (_, i) => i).filter(i => !isLabCardMarked(board[i]) && !exclude?.has(i)),
    rng
  ).slice(0, count);
  for (const s of candidates) {
    board[s] = { ...board[s], marked: true, magnet: true };
  }
  return candidates;
};

export const centerSlotForBoard = (boardLen: number, cols = LAB_GRID_COLS): number => {
  const rows = Math.max(1, Math.ceil(boardLen / cols));
  const midRow = Math.floor((rows - 1) / 2);
  const midCol = Math.floor(cols / 2);
  return Math.min(boardLen - 1, midRow * cols + midCol);
};

// ─── Run Lifecycle ───────────────────────────────────────────────────────────

export const createLabRun = (
  presetId: LabPresetId = 'links_coins_bombs',
  seed = 4242,
  fighterOverride?: CharacterName
): LabRunState => {
  const preset = LAB_PRESETS.find(p => p.id === presetId) ?? LAB_PRESETS[0];
  const fighter = fighterOverride ?? preset.fighter;
  const slotPower = new Array<number>(LAB_MAX_BOARD).fill(0);
  for (const entry of preset.startingSlotPower ?? []) {
    if (entry.slot >= 0 && entry.slot < LAB_MAX_BOARD) {
      slotPower[entry.slot] = entry.power;
    }
  }
  if (fighter === 'Cairn Turtle') {
    slotPower[4] = Math.max(slotPower[4] ?? 0, 6);
  }
  const maxHearts = fighter === 'Panda' ? 6 : 8;
  return {
    runId: `lab-${seed}-${preset.id}`,
    seed,
    rngState: seed | 0,
    presetId: preset.id,
    fighter,
    floor: 1,
    phase: 'fight',
    hearts: maxHearts,
    maxHearts,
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
      bonusLaserPct: 0,
      bonusRicochetPct: 0,
      startingLinks: preset.startingLinks,
      startingShields: 0,
      boardSizeDelta: 0,
      boltCharge: 0,
      rainbowCount: 0,
      uniqueCount: 0,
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
      totalLasers: 0,
      totalRicochets: 0,
      totalEchoes: 0,
      totalLinksSnapped: 0,
      shopBuys: 0,
      shopRerolls: 0,
    },
  };
};

export const startLabFloor = (run: LabRunState): { run: LabRunState; fight: LabFightState } => {
  const nextRun: LabRunState = { ...run, phase: 'fight' };
  const rng = () => nextLabRand(nextRun);
  const enemy = enemyForLabFloor(run.floor);
  const boardSize = targetLabBoardSize(run);
  const seqRef = { cardSeq: 0 };
  const hasShading = hasLabWeapon(run, 'prism-veil');
  const baseAttributes: AttributeName[] = hasShading ? [...BASE_ATTRS_4] : [...BASE_ATTRS_3];

  const slotPower = [...run.slotPower];
  while (slotPower.length < LAB_MAX_BOARD) slotPower.push(0);

  // Field Stone stamps permanent bottom-row opening Slot Power
  if (hasLabWeapon(run, 'field-stone')) {
    const add = isLabWeaponEvolved(run, 'field-stone') ? 4 : 2;
    for (let s = Math.max(0, boardSize - LAB_GRID_COLS); s < boardSize; s++) {
      slotPower[s] = (slotPower[s] ?? 0) + add;
    }
  }

  // Cairn Turtle guarantees its center Living Anvil spot starts at >= +6 Slot Power
  if (run.fighter === 'Cairn Turtle') {
    const center = centerSlotForBoard(boardSize);
    slotPower[center] = Math.max(slotPower[center] ?? 0, 6);
  }

  const openingSlotPower = [...slotPower];

  // Deal fresh board
  let board: Card[] = [];
  for (let i = 0; i < boardSize; i++) {
    board.push(makeRandomCard(++seqRef.cardSeq, rng, { useShading: hasShading }));
  }

  // Opening Holo cards from Field Stone evolved or high Holo %
  const openingHoloCount =
    (hasLabWeapon(run, 'field-stone') && isLabWeaponEvolved(run, 'field-stone') ? 2 : 0) +
    Math.min(3, Math.floor(computeLabLiveStats(run).holoPct / 35));
  const holoSlots = shuffle(Array.from({ length: boardSize }, (_, i) => i), rng).slice(0, openingHoloCount);
  for (const s of holoSlots) {
    board[s] = { ...board[s], holo: true };
  }

  // Magnet opening Marks
  if (hasLabWeapon(run, 'magnet')) {
    const wantMarks = isLabWeaponEvolved(run, 'magnet') ? 3 : 2;
    stampFreshMarks(board, wantMarks, rng);
  }

  // Greedy Chest opening Treasure Chest
  if (hasLabWeapon(run, 'greedy-chest')) {
    const avail = shuffle(Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i])), rng);
    const cSlot = avail[0] ?? 0;
    board[cSlot] = { ...board[cSlot], chest: 10, bonusMoney: (board[cSlot].bonusMoney ?? 0) + 4 };
  }

  // Piñata opening Sticky card
  if (hasLabWeapon(run, 'pinata')) {
    const avail = shuffle(Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i])), rng);
    const pSlot = avail[0] ?? Math.floor(rng() * boardSize);
    board[pSlot] = { ...board[pSlot], health: 2, bounty: isLabWeaponEvolved(run, 'pinata') ? 55 : 35 };
  }

  if (hasLabWeapon(run, 'neat-freak')) {
    board = sortBoardNeatFreak(board);
  }
  board = ensureLabBoardHasSet(board, baseAttributes, rng, seqRef);

  // Starting Links carried across floors + Sprawl Loom bonus!
  const startingLinkCount = run.attrs.startingLinks + relicCount(run, 'sprawl-loom') * 2;
  const { connections } = addRandomLinks(
    [],
    boardSize,
    startingLinkCount,
    rng,
    hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone')
  );

  // Starting Overshields (Aegis Ward + Orange Tabby Scrappy + persistent run shields)
  const aegisShields = hasLabWeapon(run, 'aegis-ward')
    ? isLabWeaponEvolved(run, 'aegis-ward') ? 3 : 2
    : 0;
  const tabbyShield = run.fighter === 'Orange Tabby' ? 1 : 0;
  const shields = Math.min(5, run.attrs.startingShields + aegisShields + tabbyShield);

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
    activeAttributes: [...baseAttributes],
    baseAttributes,
    simplifiedTrait: null,
    clarityMatchesLeft: 0,
    shields,
    streak: 0,
    lastMatchedSlots: [],
    matches: 0,
    mistakes: 0,
    hintsUsed: 0,
    findTimesMs: [],
    sourceTriggers: {},
    lastMatchAtMs: 0,
    elapsedMs: 0,
    damageDealt: 0,
    biggestChainDamage: 0,
    longestChainSteps: 0,
    coinsEarnedThisFight: 0,
    blastsThisFight: 0,
    lasersThisFight: 0,
    ricochetsThisFight: 0,
    echoesThisFight: 0,
    linksSnappedThisFight: 0,
    blastedCardsCarry: 0,
    burnedCardsCarry: 0,
    ricochetBounceCarry: 0,
    tempEchoBonusPct: 0,
    tempFireBonusPct: 0,
    tempBlastBonusPct: 0,
    tempLaserBonusPct: 0,
    tempRicochetBonusPct: 0,
    cardSeq: seqRef.cardSeq,
    lastChain: [],
    lastChainId: 0,
    lastChainTotalDamage: 0,
    lastChainTotalCoins: 0,
    status: 'playing',
  };

  return { run: nextRun, fight };
};

/** Handles a mistaken SET tap: Overshields absorb the hit before Hearts! */
export const applyLabMistake = (
  run: LabRunState,
  fight: LabFightState
): { run: LabRunState; fight: LabFightState; shielded: boolean; defeated: boolean } => {
  if (fight.status !== 'playing') {
    return { run, fight, shielded: false, defeated: false };
  }
  if (fight.shields > 0) {
    return {
      run,
      fight: { ...fight, shields: fight.shields - 1, streak: 0, mistakes: fight.mistakes + 1 },
      shielded: true,
      defeated: false,
    };
  }
  const nextHearts = Math.max(0, run.hearts - 1);
  const defeated = nextHearts <= 0;
  return {
    run: { ...run, hearts: nextHearts, phase: defeated ? 'defeat' : run.phase },
    fight: { ...fight, streak: 0, mistakes: fight.mistakes + 1, status: defeated ? 'lost' : fight.status },
    shielded: false,
    defeated,
  };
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
  isRainbow: boolean;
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
    return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false, isRainbow: false };
  }

  const check = isValidCombination([...selectedCards], prevFight.activeAttributes);
  if (!check.isValid) {
    return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false, isRainbow: false };
  }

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
    baseAttributes: [...prevFight.baseAttributes],
    findTimesMs: [...prevFight.findTimesMs],
    sourceTriggers: { ...prevFight.sourceTriggers },
  };

  const rng = () => nextLabRand(run);
  const seqRef = { cardSeq: fight.cardSeq };
  const steps: ChainStep[] = [];
  let stepSeq = 0;
  let totalDamage = 0;
  let totalCoins = 0;
  let openingWasRainbow = false;
  const chainId = fight.lastChainId + 1;
  const hasShading = hasLabWeapon(run, 'prism-veil');

  const pushStep = (s: Omit<ChainStep, 'id'>) => {
    if (steps.length >= LAB_MAX_CHAIN_STEPS) return;
    steps.push({ ...s, id: `c${chainId}-s${++stepSeq}` });
    totalDamage += s.damageDelta;
    totalCoins += s.coinsDelta;
    if (s.sourceRef !== 'board') {
      fight.sourceTriggers[s.sourceRef] = (fight.sourceTriggers[s.sourceRef] ?? 0) + 1;
    }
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
    const sinceLastMs = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
    const isFastMatch = !isEcho && (fight.matches === 0 || sinceLastMs <= LAB_FAST_MATCH_MS);
    if (!isEcho) {
      if (fight.elapsedMs > 0) fight.findTimesMs.push(sinceLastMs);
      fight.matches += 1;
      run.stats.totalMatches += 1;
      fight.lastMatchAtMs = fight.elapsedMs;
      fight.streak = isFastMatch ? Math.min(12, fight.streak + 1) : 1;
    }

    const statsBefore = computeLabLiveStats(run, fight);
    const allSameColor = liveCards[0].color === liveCards[1].color && liveCards[1].color === liveCards[2].color;
    const allCircles = liveCards.every(c => c.shape === 'oval');
    const allBolts = liveCards.every(c => c.shape === 'squiggle');
    const allOrange = liveCards.every(c => c.color === 'red');
    const isRainbow = new Set(liveCards.map(c => c.color)).size === 3;
    const isAllUnique = fight.activeAttributes.every(attr => new Set(liveCards.map(c => c[attr])).size === 3);
    const holoCount = liveCards.filter(c => c.holo).length;
    const matchedMarkedSlots = matchedSlots.filter((_, k) => isLabCardMarked(liveCards[k]));
    const touching3 = areThreeSlotsTouching(matchedSlots);
    if (!isEcho) openingWasRainbow = isRainbow;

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
    const uniqueBonus = isAllUnique ? 10 : 0;
    const coreMatchDmg = Math.max(
      4,
      Math.round((baseRaw + rainbowBonus + uniqueBonus) * holoMult * statsBefore.baseDamageMult)
    );
    const veilCoins = hasShading ? (isLabWeaponEvolved(run, 'prism-veil') ? 14 : 8) : 0;
    const baseCoinDrop = awardCoins(2 + goldFromCards + veilCoins);

    const matchNotes: string[] = [];
    if (allBolts) matchNotes.push('All-Bolt');
    if (isAllUnique) matchNotes.push('All-Unique!');
    else if (isRainbow) matchNotes.push('Rainbow');
    if (hasShading) matchNotes.push(isLabWeaponEvolved(run, 'prism-veil') ? '×2.5 Veil' : '×2 Veil');
    if (slotPowerSum > 0) matchNotes.push(`+${slotPowerSum} Slot`);
    if (cardPowerSum > 0) matchNotes.push(`+${cardPowerSum} Power`);
    if (holoCount > 0) matchNotes.push(`×${holoMult} Holo`);

    pushStep({
      kind: isEcho ? 'echo' : 'match',
      sourceRef: isEcho ? 'weapon:echo-stone' : 'board',
      sourceName: isEcho ? 'Echo Match' : isAllUnique ? 'All-Unique Set' : allBolts ? 'All-Bolt Set' : 'Match',
      icon: isEcho ? 'lorc/echo-ripples' : isAllUnique ? 'delapouite/prism' : allBolts ? 'lorc/power-lightning' : 'lorc/crossed-swords',
      accent: isEcho ? '#7C3AED' : isAllUnique ? '#7C3AED' : allBolts ? '#CA8A04' : '#B45309',
      causeText: matchNotes.length > 0 ? matchNotes.join(' · ') : isEcho ? 'Auto-matched Set!' : '3-Card Set',
      badge: `${coreMatchDmg} DMG${baseCoinDrop > 0 ? ` · +${baseCoinDrop}¢` : ''}`,
      damageDelta: coreMatchDmg,
      coinsDelta: baseCoinDrop,
      affectedSlots: matchedSlots,
      vfx: isEcho || isAllUnique ? 'starburst' : holoCount > 0 ? 'sparkle' : 'ring',
      weaponVoiceId: isEcho ? 'echo-stone' : undefined,
      highlightAttr: isAllUnique ? 'prism' : allBolts ? 'bolts' : slotPowerSum > 0 ? 'slot_power' : isEcho ? 'echo' : undefined,
      sound: isEcho ? 'echo' : isAllUnique || isRainbow ? 'rainbow' : 'match',
    });

    // Track per-match free triggers & cleared slots
    const clearedSlots = new Set<number>();
    let freeBlasts = 0;
    let freeLasers = 0;
    let forcedLaserColSlot: number | null = null;
    let bonusFires = 0;
    let bonusEchoPctThisMatch = 0;
    let bonusBlastPctThisMatch = 0;
    let bonusLaserPctThisMatch = 0;
    let bonusRicochetPctThisMatch = 0;
    let boltRefillCount = 0;

    // ── 1b. Playable Fighter Innate Contraption Passives (All 15 TrioEvo Heroes!) ─
    const fighterDef = getLabFighterPassive(run.fighter);
    const fighterSourceRef = `fighter:${run.fighter}`;

    if (run.fighter === 'Orange Tabby' && !isEcho) {
      const missing = Math.max(0, run.maxHearts - run.hearts);
      const clawDmg = 5 + missing * 4;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: missing > 0 ? `Scrappy claws (+5 base, +${missing * 4} grit)` : 'Scrappy claws (+5 DMG)',
        badge: `+${clawDmg} DMG`,
        damageDelta: clawDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'ring',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Sly Fox' && !isEcho && fight.streak > 0 && fight.streak % 3 === 0) {
      bonusEchoPctThisMatch += 25;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Streak ${fight.streak}× → +20 DMG & +25% Echo!`,
        badge: '+20 DMG · +25% ECHO',
        damageDelta: 20,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'streak',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Corgi' && !isEcho) {
      const candidates = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)),
        rng
      );
      const t = candidates[0];
      if (t !== undefined) {
        fight.board[t] = { ...fight.board[t], bonusPoints: (fight.board[t].bonusPoints ?? 0) + 6 };
      }
      const zoomiesHit = fight.matches % 3 === 0;
      const hSlot = zoomiesHit ? (candidates[1] ?? t) : undefined;
      if (zoomiesHit) {
        if (hSlot !== undefined) fight.board[hSlot] = { ...fight.board[hSlot], holo: true };
        fight.shields = Math.min(5, fight.shields + 1);
      }
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: zoomiesHit ? 'Zoomies! +6 Power, +1 Holo & +1 Shield!' : 'Fetched +6 Card Power onto the board!',
        badge: zoomiesHit ? '+HOLO · +SHIELD' : '+6 POWER',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: hSlot !== undefined ? [t, hSlot].filter((x): x is number => x !== undefined) : t !== undefined ? [t] : matchedSlots,
        vfx: zoomiesHit ? 'shield' : 'sparkle',
        highlightAttr: zoomiesHit ? 'shields' : 'holo',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Emperor Penguin' && !isEcho) {
      const patient = sinceLastMs >= 3500;
      if (patient || isRainbow) {
        const pDmg = patient ? 18 : 0;
        if (isRainbow) {
          bonusLaserPctThisMatch += 25;
          fight.timeLeftMs = Math.min(fight.timerTotalMs, fight.timeLeftMs + 3000);
        }
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText:
            patient && isRainbow
              ? 'Patience + Rainbow → +18 DMG, +25% Laser & +3s!'
              : isRainbow
                ? 'Rainbow Frost → +25% Laser & +3s on the clock!'
                : 'Patient Sniper → +18 bonus DMG!',
          badge: [pDmg > 0 ? `+${pDmg} DMG` : '', isRainbow ? '+25% LASER · +3s' : ''].filter(Boolean).join(' '),
          damageDelta: pDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: isRainbow ? 'sparkle' : 'ring',
          highlightAttr: isRainbow ? 'laser' : undefined,
          sound: 'fighter',
        });
      }
    } else if (run.fighter === 'Axolotl' && isEcho) {
      if (run.hearts < run.maxHearts) {
        run.hearts = Math.min(run.maxHearts, run.hearts + 1);
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: 'Tidal Echo → healed +1 Heart!',
          badge: '+1 ♥ HEAL',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'echo',
          sound: 'fighter',
        });
      } else {
        const c = awardCoins(12);
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: `Full-HP Tidal Echo → +${c} Coins!`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'fighter',
        });
      }
    } else if (run.fighter === 'Panda') {
      const lowHp = run.hearts <= 2;
      const pandaDmg = lowHp ? 15 + coreMatchDmg : 15;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: lowHp ? 'Last Stand (≤2 ♥) → DOUBLED +15 DMG!' : 'Heavy Paw → +15 DMG!',
        badge: lowHp ? `2× +${pandaDmg} DMG` : `+${pandaDmg} DMG`,
        damageDelta: pandaDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: lowHp ? 'starburst' : 'ring',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Cairn Turtle') {
      const center = centerSlotForBoard(fight.board.length);
      if (matchedSlots.includes(center)) {
        fight.slotPower[center] = (fight.slotPower[center] ?? 0) + 3;
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: `Matched Center Anvil → +3 Slot Power (now +${fight.slotPower[center]}!)`,
          badge: '+3 ANVIL',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [center],
          vfx: 'anvil',
          highlightAttr: 'slot_power',
          sound: 'fighter',
        });
      }
    } else if (run.fighter === 'Plump Pig' && isRainbow) {
      const pigCoins = awardCoins(10 + goldFromCards);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: goldFromCards > 0 ? `Rainbow Hoard → +${pigCoins} Coins (2× Gold)!` : `Rainbow Hoard → +${pigCoins} Coins!`,
        badge: `+${pigCoins}¢`,
        damageDelta: 0,
        coinsDelta: pigCoins,
        affectedSlots: matchedSlots,
        vfx: 'coin',
        highlightAttr: 'rainbow',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Bandit Raccoon' && !isEcho) {
      const cut = awardCoins(4);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Swiped +${cut} bonus Coins!`,
        badge: `+${cut}¢`,
        damageDelta: 0,
        coinsDelta: cut,
        affectedSlots: matchedSlots,
        vfx: 'coin',
        highlightAttr: 'coins',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Chill Capybara' && allBolts) {
      run.attrs.boltCharge += 4;
      freeLasers += 1;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `All-Bolt → +4 permanent Bolt Charge & Free Laser!`,
        badge: '+4 ⚡ · FREE LASER',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Sleepy Sloth' && !isEcho && sinceLastMs >= 4000) {
      const ambushDmg = Math.max(10, Math.round(coreMatchDmg * 0.75));
      for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + 2;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Coiled Ambush (×1.75) → +${ambushDmg} DMG & +2 Slot Power!`,
        badge: `+${ambushDmg} · +2 SLOT`,
        damageDelta: ambushDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'slot_power',
        sound: 'fighter',
      });
    } else if (run.fighter === 'March Hare' && !isEcho && sinceLastMs >= 1500 && sinceLastMs <= 5500) {
      bonusBlastPctThisMatch += 15;
      bonusLaserPctThisMatch += 15;
      bonusRicochetPctThisMatch += 15;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: 'In-Pocket Beat → +15% Blast, +15% Laser & +15% Bounce!',
        badge: '+15% ALL PROCS',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'streak',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Monkey') {
      const thirdSlot = matchedSlots[2];
      const thirdCard = liveCards[2];
      const thirdSlotP = fight.slotPower[thirdSlot] ?? 0;
      const thirdCardP = thirdCard.bonusPoints ?? 0;
      const thirdGold = thirdCard.bonusMoney ?? 0;
      const crownDmg = (thirdSlotP + thirdCardP) * 2 + (thirdCard.holo || isLabCardMarked(thirdCard) ? 10 : 0);
      const crownCoins = thirdGold > 0 ? awardCoins(thirdGold * 2) : 0;
      if (crownDmg > 0 || crownCoins > 0) {
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: '3rd-Card Crown tripled your final tapped card!',
          badge: [crownDmg > 0 ? `+${crownDmg} DMG` : '', crownCoins > 0 ? `+${crownCoins}¢` : ''].filter(Boolean).join(' · '),
          damageDelta: crownDmg,
          coinsDelta: crownCoins,
          affectedSlots: [thirdSlot],
          vfx: 'starburst',
          highlightAttr: 'slot_power',
          sound: 'fighter',
        });
      }
    }

    // ── 2. Echo Converters ────────────────────────────────────────────────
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
          vfx: 'anvil',
          weaponVoiceId: 'echo-stone',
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
          vfx: 'coin',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }
    }

    // ── 3. Trait-Hunt & Playstyle Triggers (All-Bolt / Rainbow / All-Unique / Streak / Shields) ─

    // 3a. All-Bolt Hunt (Rally Horn, Overvolt Coil, Storm Battery, Thunder Anvil)
    if (allBolts) {
      const hasAnyBoltPiece =
        hasLabWeapon(run, 'rally-horn') ||
        hasLabWeapon(run, 'overvolt-coil') ||
        relicCount(run, 'bolt-battery') > 0 ||
        relicCount(run, 'bolt-forge') > 0 ||
        relicCount(run, 'bolt-surge') > 0;

      if (hasLabWeapon(run, 'rally-horn')) {
        const evoRally = isLabWeaponEvolved(run, 'rally-horn');
        const addCharge = evoRally ? 10 : 6;
        run.attrs.boltCharge += addCharge;
        boltRefillCount = Math.max(boltRefillCount, evoRally ? 2 : 1);
        if (evoRally) freeLasers += 1;
        const rallyDmg = run.attrs.boltCharge;
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:rally-horn',
          sourceName: evoRally ? 'Thunder Brigade' : 'Rally Horn',
          icon: 'lorc/hunting-horn',
          accent: '#CA8A04',
          causeText: evoRally
            ? `All-Bolt → +${addCharge} Charge (${run.attrs.boltCharge} total) + Free Laser!`
            : `All-Bolt → +${addCharge} permanent Bolt Charge (${run.attrs.boltCharge} DMG!)`,
          badge: `+${rallyDmg} DMG · ⚡${run.attrs.boltCharge}`,
          damageDelta: rallyDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'bolts',
          sound: 'drum',
        });
      } else if (hasAnyBoltPiece) {
        run.attrs.boltCharge += 2;
      }

      if (hasLabWeapon(run, 'overvolt-coil')) {
        const evoCoil = isLabWeaponEvolved(run, 'overvolt-coil');
        boltRefillCount = 3;
        const weave = evoCoil ? 2 : 1;
        const lr = addRandomLinks(fight.connections, fight.board.length, weave, rng, true);
        fight.connections = lr.connections;
        if (evoCoil) {
          bonusEchoPctThisMatch += 35;
        } else {
          fight.tempRicochetBonusPct = Math.min(105, fight.tempRicochetBonusPct + 35);
        }
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:overvolt-coil',
          sourceName: evoCoil ? 'Tesla Cascade' : 'Overvolt Coil',
          icon: 'lorc/lightning-arc',
          accent: '#EAB308',
          causeText: evoCoil
            ? 'All-Bolt → 3 Bolt refills, +2 Links & +35% Echo!'
            : 'All-Bolt → 3 Bolt refills, +1 Link & +35% Ricochet!',
          badge: evoCoil ? '+35% ECHO · 3⚡' : '+35% BOUNCE · 3⚡',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: lr.addedSlots.length > 0 ? lr.addedSlots : matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: evoCoil ? 'echo' : 'ricochet',
          sound: 'ricochet',
        });
      }

      const bb = relicCount(run, 'bolt-battery');
      if (bb > 0) {
        const gain = 10 * bb;
        run.attrs.bonusLaserPct += gain;
        run.attrs.bonusRicochetPct += gain;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:bolt-battery',
          sourceName: 'Storm Battery',
          icon: 'lorc/power-lightning',
          accent: '#CA8A04',
          causeText: `All-Bolt → permanent +${gain}% Laser & +${gain}% Ricochet!`,
          badge: `+${gain}%⚡ PERM`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'laser',
          sound: 'laser',
        });
      }

      const bf = relicCount(run, 'bolt-forge');
      if (bf > 0) {
        const slotAdd = 4 * bf;
        for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + slotAdd;
        const c = awardCoins(12 * bf);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:bolt-forge',
          sourceName: 'Thunder Anvil',
          icon: 'lorc/lightning-helix',
          accent: '#D97706',
          causeText: `All-Bolt → +${slotAdd} Slot Power & +${c} Coins`,
          badge: `+${slotAdd} SLOT · +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'anvil',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // 3b. Rainbow Hunt (3 different colors!)
    if (isRainbow) {
      run.attrs.rainbowCount += 1;
      if (hasLabWeapon(run, 'prismatic-ray')) {
        freeLasers += 1;
      }
      if (hasShading && isLabWeaponEvolved(run, 'prism-veil')) {
        freeLasers += 1;
      }

      const rm = relicCount(run, 'rainbow-mint');
      if (rm > 0) {
        const c = awardCoins(14 * rm);
        const hTargets = shuffle(
          Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)),
          rng
        ).slice(0, rm);
        for (const hs of hTargets) fight.board[hs] = { ...fight.board[hs], holo: true };
        pushStep({
          kind: 'rainbow',
          sourceRef: 'relic:rainbow-mint',
          sourceName: 'Rainbow Mint',
          icon: 'lorc/rainbow-star',
          accent: '#C026D3',
          causeText: `Rainbow → +${c} Coins & +${rm} Holo card!`,
          badge: `+${c}¢ · +HOLO`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: hTargets.length > 0 ? hTargets : matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'rainbow',
          sound: 'rainbow',
        });
      }

      const rb = relicCount(run, 'rainbow-beam');
      if (rb > 0) {
        freeLasers += rb;
        run.attrs.bonusLaserPct += 5 * rb;
        pushStep({
          kind: 'laser',
          sourceRef: 'relic:rainbow-beam',
          sourceName: 'Spectrum Ray',
          icon: 'lorc/crystal-wand',
          accent: '#0284C7',
          causeText: `Rainbow → Free Laser & permanent +${5 * rb}% Laser!`,
          badge: `FREE LASER · +${5 * rb}%`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'laser',
          sound: 'rainbow',
        });
      }

      const rl = relicCount(run, 'rainbow-links');
      if (rl > 0) {
        const lr = addRandomLinks(fight.connections, fight.board.length, 2 * rl, rng, true);
        fight.connections = lr.connections;
        for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + 2 * rl;
        pushStep({
          kind: 'link',
          sourceRef: 'relic:rainbow-links',
          sourceName: 'Chroma Web',
          icon: 'delapouite/star-formation',
          accent: '#0D9488',
          causeText: `Rainbow → +${2 * rl} Links & +${2 * rl} Slot Power!`,
          badge: `+${2 * rl} LINK · +${2 * rl} SLOT`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: lr.addedSlots.length > 0 ? lr.addedSlots : matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'connector',
          highlightAttr: 'links',
          sound: 'link',
        });
      }
    }

    // 3c. All-Unique Hunt (Every active trait different — massive permanent scaling!)
    if (isAllUnique) {
      run.attrs.uniqueCount += 1;

      if (hasLabWeapon(run, 'prism-compass')) {
        const evoPrism = isLabWeaponEvolved(run, 'prism-compass');
        const addPct = evoPrism ? 25 : 15;
        run.attrs.bonusLaserPct += addPct;
        run.attrs.bonusBlastPct += addPct;
        if (evoPrism) {
          run.attrs.bonusEchoPct += 10;
          for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + 3;
        }
        pushStep({
          kind: 'prism',
          sourceRef: 'weapon:prism-compass',
          sourceName: evoPrism ? 'Apex Prism' : 'Prism Compass',
          icon: 'delapouite/prism',
          accent: '#7C3AED',
          causeText: evoPrism
            ? `All-Unique → perm +${addPct}% Laser/Blast, +10% Echo & +3 Slot!`
            : `All-Unique → permanent +${addPct}% Laser & +${addPct}% Blast!`,
          badge: `+${addPct}% PERM!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'prism',
          sound: 'rainbow',
        });
      }

      const us = relicCount(run, 'unique-snowball');
      if (us > 0) {
        run.attrs.bonusBlastPct += 15 * us;
        run.attrs.bonusEchoPct += 10 * us;
        const c = awardCoins(18 * us);
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:unique-snowball',
          sourceName: 'Unique Catalyst',
          icon: 'delapouite/polar-star',
          accent: '#7C3AED',
          causeText: `All-Unique → perm +${15 * us}% Blast, +${10 * us}% Echo & +${c}¢!`,
          badge: `+${15 * us}%💥 +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'prism',
          sound: 'rainbow',
        });
      }

      const ua = relicCount(run, 'unique-anvil');
      if (ua > 0) {
        const addSlot = 4 * ua;
        for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + addSlot;
        const lr = addRandomLinks(fight.connections, fight.board.length, 2 * ua, rng, true);
        fight.connections = lr.connections;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:unique-anvil',
          sourceName: 'Perfection Forge',
          icon: 'delapouite/keystone-crown',
          accent: '#6D28D9',
          causeText: `All-Unique → +${addSlot} Slot Power & +${2 * ua} Links!`,
          badge: `+${addSlot} SLOT · +${2 * ua} LINK`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // 3d. Speed Streak (War Drum, Speed Sparks)
    if (hasLabWeapon(run, 'war-drum') && isFastMatch && fight.streak > 0) {
      const evoDrum = isLabWeaponEvolved(run, 'war-drum');
      const drumDmg = (evoDrum ? 8 : 5) * fight.streak;
      const powerTargets = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)),
        rng
      ).slice(0, 2);
      for (const t of powerTargets) {
        fight.board[t] = { ...fight.board[t], bonusPoints: (fight.board[t].bonusPoints ?? 0) + 4 };
      }
      if (evoDrum) {
        fight.tempRicochetBonusPct = Math.min(90, fight.tempRicochetBonusPct + 15);
        for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + 1;
      }
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:war-drum',
        sourceName: evoDrum ? 'Thunder Cadence' : 'War Drum',
        icon: 'delapouite/drum',
        accent: '#EA580C',
        causeText: evoDrum
          ? `Streak ${fight.streak}× → +${drumDmg} DMG, +15% Ricochet & +1 Slot`
          : `Streak ${fight.streak}× → +${drumDmg} DMG & +4 Power on 2 cards`,
        badge: `+${drumDmg} DMG · ${fight.streak}×`,
        damageDelta: drumDmg,
        coinsDelta: 0,
        affectedSlots: [...matchedSlots, ...powerTargets],
        vfx: 'ring',
        weaponVoiceId: 'war-drum',
        highlightAttr: 'streak',
        sound: 'drum',
      });
    }

    const spCount = relicCount(run, 'speed-sparks');
    if (spCount > 0 && isFastMatch) {
      const c = awardCoins(5 * spCount);
      fight.tempFireBonusPct = Math.min(60, fight.tempFireBonusPct + 15 * spCount);
      pushStep({
        kind: 'fire',
        sourceRef: 'relic:speed-sparks',
        sourceName: 'Speed Sparks',
        icon: 'lorc/candle-flame',
        accent: '#EA580C',
        causeText: `Quick match → +${15 * spCount}% Fire & +${c} Coins`,
        badge: `+${15 * spCount}% FIRE · +${c}¢`,
        damageDelta: 0,
        coinsDelta: c,
        affectedSlots: matchedSlots,
        vfx: 'flame',
        weaponVoiceId: 'flint-spark',
        highlightAttr: 'fire',
        sound: 'fire',
      });
    }

    // 3e. Shields (Aegis Ward, Fortress Vault)
    const fm = relicCount(run, 'shield-mint');
    if (!isEcho && fm > 0 && run.hearts >= run.maxHearts && fight.matches % 2 === 0) {
      const beforeSh = fight.shields;
      fight.shields = Math.min(5, fight.shields + fm);
      const gainedSh = fight.shields - beforeSh;
      const c = awardCoins(10 * fm);
      pushStep({
        kind: 'shield',
        sourceRef: 'relic:shield-mint',
        sourceName: 'Fortress Vault',
        icon: 'lorc/eye-shield',
        accent: '#15803D',
        causeText: `Full Hearts → +${gainedSh} Shield & +${c} Coins!`,
        badge: gainedSh > 0 ? `+${gainedSh} SHIELD · +${c}¢` : `+${c}¢`,
        damageDelta: 0,
        coinsDelta: c,
        affectedSlots: matchedSlots,
        vfx: 'shield',
        weaponVoiceId: 'field-stone',
        highlightAttr: 'shields',
        sound: 'shield',
      });
    }

    if (hasLabWeapon(run, 'aegis-ward')) {
      const evoAegis = isLabWeaponEvolved(run, 'aegis-ward');
      if (!isEcho && evoAegis && fight.matches % 3 === 0) {
        fight.shields = Math.min(5, fight.shields + 1);
        const blastsFromShields = Math.min(3, Math.max(1, fight.shields));
        freeBlasts += blastsFromShields;
        pushStep({
          kind: 'shield',
          sourceRef: 'weapon:aegis-ward',
          sourceName: 'Retribution Aegis',
          icon: 'lorc/checked-shield',
          accent: '#15803D',
          causeText: `${fight.shields} Shields → +1 Shield & ${blastsFromShields} Free Blast${blastsFromShields === 1 ? '' : 's'}!`,
          badge: `+SHIELD · ${blastsFromShields}× BLAST`,
          damageDelta: fight.shields * 8,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'shield',
          weaponVoiceId: 'field-stone',
          highlightAttr: 'shields',
          sound: 'shield',
        });
      } else if (fight.shields > 0) {
        const shDmg = fight.shields * 8;
        pushStep({
          kind: 'shield',
          sourceRef: 'weapon:aegis-ward',
          sourceName: 'Aegis Ward',
          icon: 'lorc/checked-shield',
          accent: '#15803D',
          causeText: `${fight.shields} Overshield${fight.shields === 1 ? '' : 's'} → +${shDmg} DMG`,
          badge: `+${shDmg} DMG`,
          damageDelta: shDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'shield',
          weaponVoiceId: 'field-stone',
          highlightAttr: 'shields',
          sound: 'shield',
        });
      }
    }

    // ── 4. Active Link Converters (Gilded Tethers + Web Forge) & Heavy Purse ─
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
          vfx: 'coin',
          weaponVoiceId: 'connector',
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
          vfx: 'anvil',
          weaponVoiceId: 'connector',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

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
        vfx: 'coin',
        highlightAttr: 'coins',
        sound: 'coin',
      });
    }

    // ── 5. Sticky / Piñata / Greedy Chest / Magnet Marks ──────────────────
    for (const s of matchedSlots) {
      const card = fight.board[s];
      if ((card.health ?? 1) > 1) {
        fight.board[s] = { ...card, health: (card.health ?? 2) - 1 };
        if (card.bounty) {
          pushStep({
            kind: 'pinata',
            sourceRef: 'weapon:pinata',
            sourceName: 'Piñata',
            icon: 'delapouite/pinata',
            accent: '#DB2777',
            causeText: 'Piñata cracked! Match once more to pop!',
            badge: '1 HIT LEFT',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'ring',
            weaponVoiceId: 'pinata',
            highlightAttr: 'marks',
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
            icon: 'delapouite/pinata',
            accent: '#DB2777',
            causeText: evoPinata ? 'Piñata popped! Holo + Blast!' : 'Piñata popped!',
            badge: `+${pDmg} DMG · +${pCoins}¢`,
            damageDelta: pDmg,
            coinsDelta: pCoins,
            affectedSlots: [s],
            vfx: 'explosion',
            weaponVoiceId: 'pinata',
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
              vfx: 'anvil',
              weaponVoiceId: 'pinata',
              highlightAttr: 'blast',
              sound: 'anvil',
            });
          }
        }
        if (card.chest) {
          const evoChest = isLabWeaponEvolved(run, 'greedy-chest');
          const chestDmg = card.chest;
          if (evoChest) freeBlasts += 1;
          pushStep({
            kind: 'mark',
            sourceRef: 'weapon:greedy-chest',
            sourceName: evoChest ? "King's Vault" : 'Greedy Chest',
            icon: 'skoll/open-treasure-chest',
            accent: '#B45309',
            causeText: evoChest
              ? `Opened Vault → +${chestDmg} DMG & Free Blast!`
              : `Opened Greedy Chest → +${chestDmg} DMG!`,
            badge: `+${chestDmg} DMG`,
            damageDelta: chestDmg,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'coin',
            weaponVoiceId: 'greedy-chest',
            highlightAttr: 'marks',
            sound: 'coin',
          });
        }
      }
    }

    // Grow any surviving Greedy Chests left on the board!
    if (!isEcho && hasLabWeapon(run, 'greedy-chest')) {
      const evoChest = isLabWeaponEvolved(run, 'greedy-chest');
      const dmgAdd = evoChest ? 16 : 10;
      const coinAdd = evoChest ? 7 : 4;
      for (let i = 0; i < fight.board.length; i++) {
        if (!clearedSlots.has(i) && fight.board[i].chest) {
          fight.board[i] = {
            ...fight.board[i],
            chest: (fight.board[i].chest ?? 10) + dmgAdd,
            bonusMoney: (fight.board[i].bonusMoney ?? 0) + coinAdd,
          };
        }
      }
    }

    // Magnet & Mark Converters (Marked Column, Bounty Weave)
    if (matchedMarkedSlots.length > 0) {
      if (hasLabWeapon(run, 'magnet')) {
        const evoMag = isLabWeaponEvolved(run, 'magnet');
        const mDmg = (evoMag ? 34 : 22) * matchedMarkedSlots.length;
        if (evoMag) {
          freeLasers += 1;
          forcedLaserColSlot = matchedMarkedSlots[0];
        }
        pushStep({
          kind: 'mark',
          sourceRef: 'weapon:magnet',
          sourceName: evoMag ? 'Lodestone Beam' : 'Magnet',
          icon: 'lorc/magnet',
          accent: '#BE123C',
          causeText: evoMag
            ? `Matched Mark → +${mDmg} DMG & Column Laser!`
            : `Matched ${matchedMarkedSlots.length} Mark${matchedMarkedSlots.length === 1 ? '' : 's'} → +${mDmg} DMG`,
          badge: `+${mDmg} DMG`,
          damageDelta: mDmg,
          coinsDelta: 0,
          affectedSlots: matchedMarkedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'magnet',
          highlightAttr: 'marks',
          sound: 'anvil',
        });
      }

      const mb = relicCount(run, 'mark-blast');
      if (mb > 0) {
        freeBlasts += mb;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:mark-blast',
          sourceName: 'Marked Column',
          icon: 'lorc/archery-target',
          accent: '#BE123C',
          causeText: `Matched Mark → +${mb} Free Blast!`,
          badge: `+${mb} FREE BLAST`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedMarkedSlots,
          vfx: 'ring',
          weaponVoiceId: 'magnet',
          highlightAttr: 'blast',
          sound: 'blast',
        });
      }

      const mt = relicCount(run, 'mark-tether');
      if (mt > 0) {
        const lr = addRandomLinks(fight.connections, fight.board.length, 2 * mt, rng, true);
        fight.connections = lr.connections;
        const c = awardCoins(8 * mt);
        pushStep({
          kind: 'link',
          sourceRef: 'relic:mark-tether',
          sourceName: 'Bounty Weave',
          icon: 'lorc/magnet-blast',
          accent: '#0D9488',
          causeText: `Matched Mark → +${2 * mt} Links & +${c} Coins`,
          badge: `+${2 * mt} LINK · +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: lr.addedSlots.length > 0 ? lr.addedSlots : matchedMarkedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'connector',
          highlightAttr: 'links',
          sound: 'link',
        });
      }
    }

    // ── 6. Snap Connected Links ───────────────────────────────────────────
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
        vfx: 'zap',
        weaponVoiceId: 'connector',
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
          affectedSlots: snapped.extraSlots.length > 0 ? snapped.extraSlots : matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'echo',
          sound: 'echo',
        });
      }
    }

    // ── 7. Spatial / Holo Board Weapons ───────────────────────────────────
    if (hasLabWeapon(run, 'neat-freak') && touching3) {
      const evoNeat = isLabWeaponEvolved(run, 'neat-freak');
      const nDmg = evoNeat ? 40 : 25;
      const nBlast = evoNeat ? 20 : 15;
      fight.tempBlastBonusPct = Math.min(80, fight.tempBlastBonusPct + nBlast);
      if (evoNeat) {
        for (const s of matchedSlots) fight.slotPower[s] = (fight.slotPower[s] ?? 0) + 2;
      }
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:neat-freak',
        sourceName: evoNeat ? 'Zen Grid' : 'Neat Freak',
        icon: 'delapouite/feather-duster',
        accent: '#0891B2',
        causeText: evoNeat ? 'Touching cluster → +40, +20% Blast, +2 Slot' : 'Touching cluster → +25 & +15% Blast',
        badge: `+${nDmg} DMG · +${nBlast}%`,
        damageDelta: nDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'neat-freak',
        highlightAttr: 'blast',
        sound: 'anvil',
      });
    }

    if (hasLabWeapon(run, 'mirror-shard') && fight.lastMatchedSlots.length > 0) {
      const prevSet = new Set(fight.lastMatchedSlots);
      const reused = matchedSlots.filter(s => prevSet.has(s));
      if (reused.length > 0) {
        const evoMirror = isLabWeaponEvolved(run, 'mirror-shard');
        const targets = new Set<number>();
        for (const s of reused) {
          if (evoMirror) {
            for (const rs of rowSlotsOf(s, fight.board.length)) targets.add(rs);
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
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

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
          vfx: 'sparkle',
          weaponVoiceId: 'blast-powder',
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
          vfx: 'sparkle',
          weaponVoiceId: 'connector',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }
    }

    // ── 8. >100% Multi-Proc LASERS (Prismatic Ray / Coin Beam / Spectrum Ray / Aegis) ─
    const statsPreLaser = computeLabLiveStats(run, fight);
    const effLaserPct = statsPreLaser.laserPct + bonusLaserPctThisMatch;
    const laserCount = Math.min(3, rollMultiProcCount(effLaserPct, rng, 2) + freeLasers);

    if (laserCount > 0) {
      const evoLaser = hasLabWeapon(run, 'prismatic-ray') && isLabWeaponEvolved(run, 'prismatic-ray');
      const perTileDmg = Math.round((evoLaser ? 17 : 13) * statsPreLaser.procDamageMult);
      const slicedSet = new Set<number>();

      for (let l = 0; l < laserCount; l++) {
        const origin = l === 0 && forcedLaserColSlot !== null ? forcedLaserColSlot : matchedSlots[l % matchedSlots.length];
        if (l === 0 && forcedLaserColSlot !== null) {
          for (const cs of colSlotsOf(origin, fight.board.length)) slicedSet.add(cs);
        } else {
          for (const rs of rowSlotsOf(origin, fight.board.length)) slicedSet.add(rs);
          if (evoLaser) {
            for (const cs of colSlotsOf(origin, fight.board.length)) slicedSet.add(cs);
          }
        }
      }

      const slicedSlots = [...slicedSet];
      for (const ss of slicedSlots) clearedSlots.add(ss);
      const laserDmg = slicedSlots.length * perTileDmg;
      fight.lasersThisFight += laserCount;
      run.stats.totalLasers += laserCount;

      const laserOwnerRef = hasLabWeapon(run, 'prismatic-ray')
        ? 'weapon:prismatic-ray'
        : relicCount(run, 'rainbow-beam') > 0
          ? 'relic:rainbow-beam'
          : 'relic:coin-beam';
      const laserTag = laserCount >= 3 ? `TRIPLE LASER ×${laserCount}!` : laserCount === 2 ? 'DOUBLE LASER!' : evoLaser ? 'CROSS-LASER!' : 'LASER!';

      pushStep({
        kind: 'laser',
        sourceRef: laserOwnerRef,
        sourceName: evoLaser ? 'Prism Cross' : laserCount >= 2 ? `Multi-Laser (${statsPreLaser.laserPct}%)` : 'Prismatic Ray',
        icon: 'lorc/laser-blast',
        accent: '#0284C7',
        causeText: `Sliced ${slicedSlots.length} tiles across the board!`,
        badge: `${laserTag} +${laserDmg}`,
        damageDelta: laserDmg,
        coinsDelta: 0,
        affectedSlots: slicedSlots,
        vfx: 'beam',
        weaponVoiceId: 'prismatic-ray',
        highlightAttr: 'laser',
        sound: 'laser',
      });

      const lm = relicCount(run, 'laser-mint');
      if (lm > 0) {
        const c = awardCoins(8 * laserCount * lm);
        const untouched = shuffle(
          Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !clearedSlots.has(i)),
          rng
        )[0];
        if (untouched !== undefined) {
          fight.board[untouched] = { ...fight.board[untouched], bonusMoney: (fight.board[untouched].bonusMoney ?? 0) + 6 };
        }
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:laser-mint',
          sourceName: 'Laser Mint',
          icon: 'lorc/laser-precision',
          accent: '#0284C7',
          causeText: `Laser → +${c} Coins & 1 Gold card`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: untouched !== undefined ? [untouched] : slicedSlots,
          vfx: 'coin',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      const ll = relicCount(run, 'laser-loom');
      if (ll > 0) {
        const lr = addRandomLinks(fight.connections, fight.board.length, laserCount * ll, rng, true);
        fight.connections = lr.connections;
        if (lr.addedSlots.length > 0) {
          pushStep({
            kind: 'link',
            sourceRef: 'relic:laser-loom',
            sourceName: 'Laser Loom',
            icon: 'skoll/laser-burst',
            accent: '#0F766E',
            causeText: `Laser → wove +${laserCount * ll} Link${laserCount * ll === 1 ? '' : 's'}!`,
            badge: `+${laserCount * ll} LINK`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: lr.addedSlots,
            vfx: 'zap',
            weaponVoiceId: 'connector',
            highlightAttr: 'links',
            sound: 'link',
          });
        }
      }

      const la = relicCount(run, 'laser-anvil');
      if (la > 0) {
        for (const ss of slicedSlots) fight.slotPower[ss] = (fight.slotPower[ss] ?? 0) + la;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:laser-anvil',
          sourceName: 'Laser Anvil',
          icon: 'lorc/anvil-impact',
          accent: '#D97706',
          causeText: `Laser → +${la} Slot Power on ${slicedSlots.length} tiles!`,
          badge: `+${la} SLOT ×${slicedSlots.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: slicedSlots,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // ── 9. >100% Multi-Proc RICOCHETS (Chaos Shard / Chain Ricochet / Overvolt / Tempo) ─
    const statsPreRic = computeLabLiveStats(run, fight);
    const effRicPct = statsPreRic.ricochetPct + bonusRicochetPctThisMatch;
    const ricCount = rollMultiProcCount(effRicPct, rng, 3);

    if (ricCount > 0) {
      const evoRic = hasLabWeapon(run, 'chaos-shard') && isLabWeaponEvolved(run, 'chaos-shard');
      const bouncesPer = evoRic ? 5 : 3;
      const perBounceDmg = Math.round((evoRic ? 15 : 11) * statsPreRic.procDamageMult);
      const totalBounces = Math.min(fight.board.length, bouncesPer * ricCount);
      const bounceSlots = shuffle(Array.from({ length: fight.board.length }, (_, i) => i), rng).slice(0, totalBounces);

      for (const bs of bounceSlots) clearedSlots.add(bs);
      if (evoRic && bounceSlots.length > 0) {
        const lastSlot = bounceSlots[bounceSlots.length - 1];
        fight.board[lastSlot] = { ...fight.board[lastSlot], holo: true };
      }
      const ricDmg = bounceSlots.length * perBounceDmg;
      fight.ricochetsThisFight += ricCount;
      run.stats.totalRicochets += ricCount;

      const ricOwnerRef = hasLabWeapon(run, 'chaos-shard') ? 'weapon:chaos-shard' : 'relic:chain-ricochet';
      pushStep({
        kind: 'ricochet',
        sourceRef: ricOwnerRef,
        sourceName: evoRic ? 'Pinball Storm' : ricCount >= 2 ? `Multi-Bounce (${statsPreRic.ricochetPct}%)` : 'Chaos Shard',
        icon: 'lorc/bouncing-sword',
        accent: '#4F46E5',
        causeText: `Lightning bounced across ${bounceSlots.length} cards!`,
        badge: `BOUNCE ×${bounceSlots.length} +${ricDmg}`,
        damageDelta: ricDmg,
        coinsDelta: 0,
        affectedSlots: bounceSlots,
        vfx: 'zap',
        weaponVoiceId: 'chaos-shard',
        highlightAttr: 'ricochet',
        sound: 'ricochet',
      });

      const ps = relicCount(run, 'pinball-sparks');
      if (ps > 0) {
        fight.tempFireBonusPct = Math.min(70, fight.tempFireBonusPct + 10 * ricCount * ps);
        const c = awardCoins(5 * ricCount * ps);
        pushStep({
          kind: 'fire',
          sourceRef: 'relic:pinball-sparks',
          sourceName: 'Pinball Sparks',
          icon: 'lorc/flame-tunnel',
          accent: '#DC2626',
          causeText: `Ricochet → +${10 * ricCount * ps}% Fire & +${c} Coins`,
          badge: `+${10 * ricCount * ps}% FIRE · +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: bounceSlots.slice(0, 3),
          vfx: 'flame',
          weaponVoiceId: 'flint-spark',
          highlightAttr: 'fire',
          sound: 'fire',
        });
      }

      const pb = relicCount(run, 'pinball-bombs');
      if (pb > 0) {
        fight.ricochetBounceCarry += bounceSlots.length;
        const triggered = Math.floor(fight.ricochetBounceCarry / 4) * pb;
        fight.ricochetBounceCarry = fight.ricochetBounceCarry % 4;
        if (triggered > 0) {
          freeBlasts += triggered;
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:pinball-bombs',
            sourceName: 'Pinball Bombs',
            icon: 'lorc/spiral-arrow',
            accent: '#EA580C',
            causeText: `${bounceSlots.length} bounces → +${triggered} Free Blast!`,
            badge: `+${triggered} FREE BLAST`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: bounceSlots.slice(-2),
            vfx: 'ring',
            weaponVoiceId: 'blast-powder',
            highlightAttr: 'blast',
            sound: 'blast',
          });
        }
      }

      if (run.fighter === 'Crafty Platypus') {
        const marked = stampFreshMarks(fight.board, 1, rng, clearedSlots);
        if (marked.length > 0) {
          pushStep({
            kind: 'fighter',
            sourceRef: fighterSourceRef,
            sourceName: fighterDef.title,
            icon: fighterDef.icon,
            accent: fighterDef.accent,
            causeText: 'Ricochet Marked 1 surviving card!',
            badge: '+1 MARK',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: marked,
            vfx: 'ring',
            highlightAttr: 'marks',
            sound: 'fighter',
          });
        }
      }
    }

    // ── 10. >100% Multi-Proc BLASTS (Powder Purse / Blast Powder / Anvil Quake / Pinball Bombs) ─
    const statsMid = computeLabLiveStats(run, fight);
    const circleBlastBonus = hasLabWeapon(run, 'blast-powder') && allCircles ? 25 : 0;
    const effBlastPct = statsMid.blastPct + circleBlastBonus + bonusBlastPctThisMatch;
    const blastCount = Math.min(4, rollMultiProcCount(effBlastPct, rng, 3) + freeBlasts);

    if (blastCount > 0) {
      const evoBlast = hasLabWeapon(run, 'blast-powder') && isLabWeaponEvolved(run, 'blast-powder');
      const perCardDmg = Math.round((evoBlast ? 16 : 12) * statsMid.procDamageMult);
      const blastedSet = new Set<number>();

      for (let b = 0; b < blastCount; b++) {
        const origin = matchedSlots[b % matchedSlots.length];
        if (evoBlast) {
          for (const cs of colSlotsOf(origin, fight.board.length)) {
            if (!matchedSlots.includes(cs)) blastedSet.add(cs);
          }
        } else {
          const nbs = shuffle(neighborsOf(origin, fight.board.length).filter(n => !matchedSlots.includes(n)), rng);
          for (const nb of nbs.slice(0, 2)) blastedSet.add(nb);
        }
      }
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
      const pctNote = effBlastPct <= 0 ? 'Free Blast' : effBlastPct >= 100 ? `${effBlastPct}% overflow` : `${effBlastPct}% Blast`;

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
        vfx: 'explosion',
        weaponVoiceId: 'blast-powder',
        highlightAttr: 'blast',
        sound: 'blast',
      });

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
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }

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
            vfx: 'zap',
            weaponVoiceId: 'connector',
            highlightAttr: 'links',
            sound: 'link',
          });
        }
      }

      const bm = relicCount(run, 'blast-marks');
      if (bm > 0) {
        const stamped = stampFreshMarks(fight.board, 2 * bm, rng, clearedSlots);
        if (stamped.length > 0) {
          pushStep({
            kind: 'mark',
            sourceRef: 'relic:blast-marks',
            sourceName: 'Shrapnel Marks',
            icon: 'delapouite/eye-target',
            accent: '#BE123C',
            causeText: `Blast → Marked ${stamped.length} surviving cards!`,
            badge: `+${stamped.length} MARKS`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: stamped,
            vfx: 'ring',
            weaponVoiceId: 'magnet',
            highlightAttr: 'marks',
            sound: 'anvil',
          });
        }
      }

      const eb = relicCount(run, 'ember-blasts');
      if (eb > 0 && rng() < 0.5) {
        bonusFires += eb;
      }
    }

    // ── 11. >100% Multi-Proc FIRES (Flint Spark / Ember Blasts / Pinball Sparks / Tempo) ─
    const statsPreFire = computeLabLiveStats(run, fight);
    const orangeFireBonus = hasLabWeapon(run, 'flint-spark') && allOrange ? 25 : 0;
    const effFirePct = statsPreFire.firePct + orangeFireBonus;
    const fireCount = Math.min(3, rollMultiProcCount(effFirePct, rng, 2) + bonusFires);

    if (fireCount > 0) {
      const evoFire = hasLabWeapon(run, 'flint-spark') && isLabWeaponEvolved(run, 'flint-spark');
      const cardsPerFire = evoFire ? 4 : 2;
      const perBurnDmg = Math.round((evoFire ? 18 : 14) * statsPreFire.procDamageMult);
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
        vfx: 'flame',
        weaponVoiceId: 'flint-spark',
        highlightAttr: 'fire',
        sound: 'fire',
      });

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
          vfx: 'coin',
          weaponVoiceId: 'flint-spark',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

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
            vfx: 'sparkle',
            weaponVoiceId: 'echo-stone',
            highlightAttr: 'echo',
            sound: 'echo',
          });
        }
      }

      if (run.fighter === 'Ember Tiger') {
        fight.tempBlastBonusPct = Math.min(120, fight.tempBlastBonusPct + 10 * fireCount);
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: `Wildfire → +${10 * fireCount}% Blast chance this fight!`,
          badge: `+${10 * fireCount}% BLAST`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: burnedSlots.slice(0, 3),
          vfx: 'flame',
          highlightAttr: 'blast',
          sound: 'fighter',
        });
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
        vfx: 'explosion',
        weaponVoiceId: 'trash-compactor',
        highlightAttr: 'board',
        sound: 'blast',
      });
    }

    // ── 12. Refill Board (Falling Tiles / Bolt Refills / Paint Roller / Clarity / Marks / Links) ─
    const statsAfter = computeLabLiveStats(run, fight);
    const holoSpawnOdds = Math.min(75, statsAfter.holoPct);

    let triggeredClarity = false;
    if (!isEcho && fight.clarityMatchesLeft > 0) {
      fight.clarityMatchesLeft -= 1;
      if (fight.clarityMatchesLeft === 0) {
        fight.simplifiedTrait = null;
        fight.activeAttributes = [...fight.baseAttributes];
      }
    }
    if (!isEcho && hasLabWeapon(run, 'clarity-lens')) {
      const every = isLabWeaponEvolved(run, 'clarity-lens') ? 2 : 3;
      if (fight.matches % every === 0) {
        triggeredClarity = true;
        const traitToDrop: AttributeName = pickOne(fight.baseAttributes, rng);
        fight.simplifiedTrait = traitToDrop;
        fight.clarityMatchesLeft = 2;
        fight.activeAttributes = fight.baseAttributes.filter(a => a !== traitToDrop);
      }
    }

    const lockedShape: Shape = 'oval';
    const lockedColor: Color = 'red';
    const lockedNumber: 1 | 2 | 3 = 1;
    const lockedShading: Shading = 'solid';
    let remainingBoltRefills = boltRefillCount;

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
            const forceBolt = remainingBoltRefills > 0;
            if (forceBolt) remainingBoltRefills -= 1;
            fight.board[destIdx] = makeRandomCard(++seqRef.cardSeq, rng, {
              shape: forceBolt ? 'squiggle' : undefined,
              useShading: hasShading,
              holo: rng() * 100 < holoSpawnOdds,
              simplifiedTrait: fight.simplifiedTrait,
              lockedShape,
              lockedColor,
              lockedNumber,
              lockedShading,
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
          vfx: 'ring',
          weaponVoiceId: 'falling-tiles',
          highlightAttr: 'board',
          sound: 'anvil',
        });
      }
    } else {
      for (const s of clearedSlots) {
        if (s >= 0 && s < fight.board.length) {
          const forceBolt = remainingBoltRefills > 0 && matchedSlots.includes(s);
          if (forceBolt) remainingBoltRefills -= 1;
          fight.board[s] = makeRandomCard(++seqRef.cardSeq, rng, {
            shape: forceBolt ? 'squiggle' : undefined,
            useShading: hasShading,
            holo: rng() * 100 < holoSpawnOdds,
            simplifiedTrait: fight.simplifiedTrait,
            lockedShape,
            lockedColor,
            lockedNumber,
            lockedShading,
          });
        }
      }
    }

    if (isEcho && hasLabWeapon(run, 'echo-stone') && isLabWeaponEvolved(run, 'echo-stone')) {
      const target = matchedSlots[0];
      if (fight.board[target]) fight.board[target] = { ...fight.board[target], holo: true };
    }

    if (triggeredClarity && fight.simplifiedTrait) {
      const evoClarity = isLabWeaponEvolved(run, 'clarity-lens');
      fight.board = fight.board.map(c => ({
        ...c,
        ...(fight.simplifiedTrait === 'shape' ? { shape: lockedShape } : {}),
        ...(fight.simplifiedTrait === 'color' ? { color: lockedColor } : {}),
        ...(fight.simplifiedTrait === 'number' ? { number: lockedNumber } : {}),
        ...(fight.simplifiedTrait === 'shading' ? { shading: lockedShading } : {}),
        bonusPoints: (c.bonusPoints ?? 0) + 4,
      }));
      if (evoClarity) {
        for (const s of shuffle(Array.from({ length: fight.board.length }, (_, i) => i), rng).slice(0, 2)) {
          fight.board[s] = { ...fight.board[s], holo: true };
        }
      }
      const traitName =
        fight.simplifiedTrait === 'shape' ? 'Shape'
          : fight.simplifiedTrait === 'color' ? 'Color'
            : fight.simplifiedTrait === 'shading' ? 'Shading'
              : 'Number';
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
        vfx: 'sparkle',
        weaponVoiceId: 'clarity-lens',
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
          icon: 'lorc/crystal-ball',
          accent: '#0284C7',
          causeText: `Clarity → +${2 * cc} Holo & +${2 * cc} Links`,
          badge: `+HOLO · +LINKS`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [...new Set([...holoTargets, ...lr.addedSlots])],
          vfx: 'sparkle',
          weaponVoiceId: 'clarity-lens',
          highlightAttr: 'holo',
          sound: 'holo',
        });
      }
    }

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
          icon: 'delapouite/paint-roller',
          accent: '#C026D3',
          causeText: `Painted ${targets.length} cards ${colorName} (+${powerAdd} Power)`,
          badge: `PAINT ×${targets.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targets,
          vfx: 'sparkle',
          weaponVoiceId: 'paint-roller',
          highlightAttr: 'board',
          sound: 'holo',
        });
      }
    }

    // Replenish Magnet Marks, Greedy Chest, and Piñata
    if (hasLabWeapon(run, 'magnet')) {
      const wantMarks = isLabWeaponEvolved(run, 'magnet') ? 3 : 2;
      const liveMarks = fight.board.filter(c => Boolean(c.marked || c.magnet)).length;
      if (liveMarks < wantMarks) {
        stampFreshMarks(fight.board, wantMarks - liveMarks, rng);
      }
    }

    if (hasLabWeapon(run, 'greedy-chest') && !fight.board.some(c => Boolean(c.chest))) {
      const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isLabCardMarked(fight.board[i])), rng);
      const cSlot = avail[0] ?? 0;
      fight.board[cSlot] = { ...fight.board[cSlot], chest: 10, bonusMoney: (fight.board[cSlot].bonusMoney ?? 0) + 4 };
    }

    if (hasLabWeapon(run, 'pinata') && !fight.board.some(c => Boolean(c.bounty))) {
      const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isLabCardMarked(fight.board[i])), rng);
      const pSlot = avail[0] ?? Math.floor(rng() * fight.board.length);
      fight.board[pSlot] = {
        ...fight.board[pSlot],
        health: 2,
        bounty: isLabWeaponEvolved(run, 'pinata') ? 55 : 35,
      };
    }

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
          vfx: 'ring',
          weaponVoiceId: 'connector',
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

    // ── 13. >100% Echo Match Chains (depth up to 3 so big cascades run long!) ─
    if (depth < LAB_MAX_ECHO_DEPTH) {
      const effEchoPct = computeLabLiveStats(run, fight).echoPct + bonusEchoPctThisMatch;
      const echoRolls = rollMultiProcCount(effEchoPct, rng, depth === 0 ? 2 : 1);
      if (echoRolls > 0 && fight.foeHp - totalDamage > 0 && steps.length < LAB_MAX_CHAIN_STEPS - 2) {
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

  return { valid: true, run, fight, steps, totalDamage, totalCoins, foeDefeated, isRainbow: openingWasRainbow };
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
  if (run.attrs.boltCharge > 0) produced.add('bolts');
  if (run.attrs.rainbowCount > 0) produced.add('rainbow');
  if (run.attrs.uniqueCount > 0) produced.add('prism');
  if (run.attrs.bonusLaserPct > 0) produced.add('laser');
  if (run.attrs.bonusRicochetPct > 0) produced.add('ricochet');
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

  // Pick 3 Converter Relics (weighted toward synergy connections + 1 wildcard pivot!)
  const relicPool = shuffle(LAB_RELICS, rng);
  const synRelics = relicPool.filter(r => Boolean(computeShopSynergyCallout(nextRun, 'relic', r.id)));
  const otherRelics = relicPool.filter(r => !computeShopSynergyCallout(nextRun, 'relic', r.id));

  const pickedRelics: string[] = [];
  for (const r of [...synRelics.slice(0, 2), ...otherRelics, ...synRelics.slice(2)]) {
    if (pickedRelics.length >= 3) break;
    if (!pickedRelics.includes(r.id)) pickedRelics.push(r.id);
  }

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

  // Pick 1 unowned Weapon (preferring weapons that synergize, with wildcard variety!)
  const unownedWeapons = shuffle(LAB_WEAPONS.filter(w => !nextRun.weapons.includes(w.id)), rng);
  if (nextRun.weapons.length < LAB_MAX_WEAPONS && unownedWeapons.length > 0) {
    const synWeapon = unownedWeapons.find(w => Boolean(computeShopSynergyCallout(nextRun, 'weapon', w.id)));
    const w = synWeapon && rng() < 0.65 ? synWeapon : unownedWeapons[0];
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

  const freeRerollsLeft = rerolls === 0 && nextRun.fighter === 'Bandit Raccoon' ? 1 : 0;
  const shop: LabShopState = {
    offers,
    rerollCost: freeRerollsLeft > 0 ? 0 : 8 + Math.max(0, rerolls - (nextRun.fighter === 'Bandit Raccoon' ? 1 : 0)) * 4,
    rerolls,
    freeRerollsLeft,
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
    longestChainSteps: fight.longestChainSteps,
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

  return generateLabShop({ ...baseNext, floor: fight.floor + 1, phase: 'shop' }, 0).run;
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
    stats: { ...run.stats, shopBuys: run.stats.shopBuys + 1 },
    shop: { ...run.shop, offers: nextOffers },
  };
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
  if (!run.shop) return run;
  const cost = run.shop.freeRerollsLeft > 0 ? 0 : run.shop.rerollCost;
  if (run.coins < cost) return run;
  const nextRerolls = run.shop.rerolls + 1;
  const paid: LabRunState = {
    ...run,
    coins: run.coins - cost,
    stats: { ...run.stats, shopRerolls: run.stats.shopRerolls + 1 },
  };
  const { run: refreshed, shop } = generateLabShop(paid, nextRerolls);
  return {
    ...refreshed,
    shop: {
      ...shop,
      freeRerollsLeft: Math.max(0, run.shop.freeRerollsLeft - 1),
      slotForgeCount: run.shop.slotForgeCount,
      linkForgeCount: run.shop.linkForgeCount,
      healed: run.shop.healed,
    },
  };
};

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

export const forgeLabStartingLink = (run: LabRunState): LabRunState => {
  if (!run.shop || run.coins < LAB_LINK_FORGE_COST || run.attrs.startingLinks >= 8) return run;
  return {
    ...run,
    coins: run.coins - LAB_LINK_FORGE_COST,
    attrs: { ...run.attrs, startingLinks: run.attrs.startingLinks + 1 },
    shop: { ...run.shop, linkForgeCount: run.shop.linkForgeCount + 1 },
  };
};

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
