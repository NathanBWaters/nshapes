/**
 * Deterministic Fight Recorder & Pure-Node Replay Engine for Summit Peak (`src/lab/replay.ts`).
 *
 * Pure TypeScript / pure Node module (ZERO React Native, MMKV, Expo, or DOM imports).
 * Ported from Adventure Mode's `replay.ts` and tailored for Summit Peak's modular engine:
 *  - Compacts the 81-card persistent deck and `deckState` piles via short DNA tokens & ID refs
 *    so full fight recordings typically serialize to `~2–5 KB` (`<= 8 KB`), fitting cleanly
 *    inside PostHog's single wide `fight_ended` event (`lab_fight_recording`).
 *  - Records slot-relative actions (`MATCH`, `MISTAKE`, `HINT`, `SHRINK`) and RLE-coalesces
 *    consecutive identical `TICK` actions (guarded by `MAX_REPLAY_TICKS_PER_ENTRY = 4000`).
 *  - Replays step-by-step against `startLabFloor`, `resolveLabMatch`, `tickLabFightEnemy`,
 *    `applyLabMistake`, and `applyLabBoardShrink`, checking bit-for-bit parity against the
 *    finalized summary checksum.
 */
import type { CharacterName, Color, Shading, Shape } from '@/types';
import {
  applyLabBoardShrink,
  applyLabMistake,
  canUseHintWithDare,
  resolveLabMatch,
  startLabFloor,
  tickLabFightEnemy,
  type LabFightRuntimeState,
  type LabRunRuntimeState,
} from './engine';
import { createCrimsonDareRuntimeState } from './bigBrainEngine';
import type { LabDeckState } from './deckEngine';
import type {
  CardMaterial,
  CardStamp,
  LabCard,
  LabDeckCard,
  LabDifficultyId,
  LabFightState,
  LabRunState,
  WildTraitMask,
} from './types';

/** Recording format version (bump only on breaking wire schema changes). */
export const LAB_RECORDING_VERSION = 1 as const;

/** Target compact payload budget for attaching recordings onto PostHog `fight_ended`. */
export const MAX_LAB_RECORDING_BYTES = 24_576;

/** Maximum synthetic tick iterations allowed per compacted RLE `TICK` entry (DoS safety). */
export const MAX_REPLAY_TICKS_PER_ENTRY = 4000;

export interface LabReplayStartOpts {
  foeMaxHpOverride?: number;
  coopPartySize?: number;
  preserveEntrySnapshot?: boolean;
  rejoining?: boolean;
  forceHiddenChestSlot?: number;
}

export type LabRecordedAction =
  | {
      type: 'MATCH';
      slots: [number, number, number];
      hinted?: boolean;
      usedFullWild?: boolean;
      coopMode?: boolean;
      partySize?: number;
      atMs?: number;
    }
  | {
      type: 'MISTAKE';
      isCoop?: boolean;
      partySize?: number;
      atMs?: number;
    }
  | {
      type: 'HINT';
      slots?: [number, number, number];
      atMs?: number;
    }
  | {
      type: 'SHRINK';
      newSize: number;
      atMs?: number;
    }
  | {
      type: 'TICK';
      ms: number;
      n: number;
      isChainPlaying?: boolean;
      partySize?: number;
      coopMode?: boolean;
    };

export type LabReplayActionInput =
  | {
      type: 'MATCH';
      slots?: [number, number, number];
      cards?: readonly LabCard[];
      hinted?: boolean;
      usedFullWild?: boolean;
      coopMode?: boolean;
      partySize?: number;
      atMs?: number;
    }
  | {
      type: 'MISTAKE';
      isCoop?: boolean;
      partySize?: number;
      atMs?: number;
    }
  | {
      type: 'HINT';
      slots?: [number, number, number];
      atMs?: number;
    }
  | {
      type: 'SHRINK';
      newSize: number;
      atMs?: number;
    }
  | {
      type: 'TICK';
      ms: number;
      n?: number;
      isChainPlaying?: boolean;
      partySize?: number;
      coopMode?: boolean;
    };

export interface LabReplaySummary {
  status: LabFightState['status'];
  foeHp: number;
  foeMaxHp: number;
  setsFound: number;
  mistakes: number;
  hintsUsed: number;
  totalDamage: number;
  totalCoins: number;
  hearts: number;
  maxHearts: number;
  boardSize: number;
}

type CompactDeckCardExtras = {
  m?: CardMaterial;
  st?: CardStamp[];
  wm?: WildTraitMask;
  rt?: number;
  sk?: number;
  h?: 1;
  bp?: number;
  bm?: number;
  mk?: 1;
  cc?: 1;
  bc?: 1;
  sp?: 1;
  ch?: 1;
  ms?: 1;
};

type CompactDeckEntry = string | [string, string, CompactDeckCardExtras];

interface CompactDeckState {
  /** Compacted deck array (omitted when identical to `run.deck`). */
  d?: CompactDeckEntry[];
  /** Draw pile encoded as numeric index into `deck` or inline `CompactDeckEntry`. */
  dr: (number | CompactDeckEntry)[];
  /** Discard pile encoded as numeric index into `deck` or inline `CompactDeckEntry`. */
  di: (number | CompactDeckEntry)[];
  /** Remaining scalar metadata fields on `LabDeckState`. */
  meta: Record<string, unknown>;
}

type CompactBoardEntry = string | [string, string, Record<string, unknown>];

interface CompactInitialState {
  mode: 'start_floor' | 'fight_snapshot';
  run: Record<string, unknown>;
  deck?: CompactDeckEntry[];
  startOpts?: LabReplayStartOpts;
  fight?: Record<string, unknown>;
  board?: CompactBoardEntry[];
  deckState?: CompactDeckState;
}

export interface LabFightRecording {
  version: typeof LAB_RECORDING_VERSION;
  fightId: string;
  seed: number;
  heroId: CharacterName;
  difficulty: LabDifficultyId;
  floor: number;
  initial: CompactInitialState;
  actions: LabRecordedAction[];
  summary: LabReplaySummary;
}

export interface LabFightRecorder {
  readonly version: typeof LAB_RECORDING_VERSION;
  readonly fightId: string;
  readonly seed: number;
  readonly heroId: CharacterName;
  readonly difficulty: LabDifficultyId;
  readonly floor: number;
  readonly initial: CompactInitialState;
  readonly actions: LabRecordedAction[];
}

export interface LabReplayParityDiff {
  field: keyof LabReplaySummary;
  expected: string | number;
  actual: string | number;
}

export interface LabReplayResult {
  ok: boolean;
  parity: boolean;
  diffs: LabReplayParityDiff[];
  run: LabRunState | null;
  fight: LabFightState | null;
  actionsReplayed: number;
  summary: LabReplaySummary | null;
  error?: string;
}

// ─── Prototype-Safe Helpers & Compact Deck Codec ─────────────────────────────

const BLOCKED_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);
const hasOwn = (obj: object, key: string): boolean => Object.prototype.hasOwnProperty.call(obj, key);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const stripProto = <T>(val: T, depth = 0): T => {
  if (depth > 18 || val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map(x => stripProto(x, depth + 1)) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(val as Record<string, unknown>)) {
    if (BLOCKED_KEYS.has(k) || !hasOwn(val as object, k)) continue;
    out[k] = stripProto((val as Record<string, unknown>)[k], depth + 1);
  }
  return out as T;
};

const SHAPE_ENC: Record<Shape, string> = { oval: 'o', diamond: 'd', squiggle: 's' };
const SHAPE_DEC: Record<string, Shape> = { o: 'oval', d: 'diamond', s: 'squiggle' };
const COLOR_ENC: Record<Color, string> = { red: 'r', green: 'g', purple: 'p' };
const COLOR_DEC: Record<string, Color> = { r: 'red', g: 'green', p: 'purple' };
const SHADE_ENC: Record<Shading, string> = { solid: 's', striped: 't', open: 'o' };
const SHADE_DEC: Record<string, Shading> = { s: 'solid', t: 'striped', o: 'open' };

const canonicalDeckId = (shape: Shape, color: Color, number: 1 | 2 | 3, shading: Shading): string =>
  `deck-${shape}-${color}-${number}-${shading}`;

const encodeDeckCard = (c: LabDeckCard): CompactDeckEntry => {
  const dna = `${SHAPE_ENC[c.shape] ?? 'o'}${COLOR_ENC[c.color] ?? 'r'}${c.number}${SHADE_ENC[c.shading] ?? 's'}`;
  const isCanonId = c.id === canonicalDeckId(c.shape, c.color, c.number, c.shading);
  const extras: CompactDeckCardExtras = {};
  let hasExtra = false;
  if (c.material && c.material !== 'paper') { extras.m = c.material; hasExtra = true; }
  if (c.stamps && c.stamps.length > 0) { extras.st = [...c.stamps]; hasExtra = true; }
  if (c.wildMask && Object.keys(c.wildMask).length > 0) { extras.wm = { ...c.wildMask }; hasExtra = true; }
  if (c.retriggerCount) { extras.rt = c.retriggerCount; hasExtra = true; }
  if (c.stickyCharges) { extras.sk = c.stickyCharges; hasExtra = true; }
  if (c.holo) { extras.h = 1; hasExtra = true; }
  if (c.marked) { extras.mk = 1; hasExtra = true; }
  if (c.bonusPoints) { extras.bp = c.bonusPoints; hasExtra = true; }
  if (c.bonusMoney) { extras.bm = c.bonusMoney; hasExtra = true; }
  if (c.isCursedChest) { extras.cc = 1; hasExtra = true; }
  if (c.isBombedChest) { extras.bc = 1; hasExtra = true; }
  if (c.isTrapSpike) { extras.sp = 1; hasExtra = true; }
  if (c.isChrysalis) { extras.ch = 1; hasExtra = true; }
  if (c.isMirrorSplitter) { extras.ms = 1; hasExtra = true; }
  const idToken = isCanonId ? '' : c.id;
  if (hasExtra) return [idToken, dna, extras];
  return isCanonId ? dna : `${c.id}|${dna}`;
};

const decodeDeckCard = (entry: unknown): LabDeckCard | null => {
  let idToken = '';
  let dna: string;
  let extras: CompactDeckCardExtras | undefined;
  if (typeof entry === 'string') {
    if (entry.length === 4 && !entry.includes('|')) {
      dna = entry;
    } else {
      const bar = entry.lastIndexOf('|');
      if (bar <= 0) return null;
      idToken = entry.slice(0, bar);
      dna = entry.slice(bar + 1);
    }
  } else if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === 'string' && typeof entry[1] === 'string') {
    idToken = entry[0];
    dna = entry[1];
    extras = isObject(entry[2]) ? (stripProto(entry[2]) as CompactDeckCardExtras) : undefined;
  } else {
    return null;
  }
  if (dna.length !== 4) return null;
  const shape = SHAPE_DEC[dna[0]];
  const color = COLOR_DEC[dna[1]];
  const num = Number(dna[2]);
  const shading = SHADE_DEC[dna[3]];
  if (!shape || !color || (num !== 1 && num !== 2 && num !== 3) || !shading) return null;

  const id = idToken || canonicalDeckId(shape, color, num, shading);
  const card: LabDeckCard = { id, shape, color, number: num, shading, material: extras?.m ?? 'paper' };
  if (extras) {
    if (Array.isArray(extras.st) && extras.st.length > 0) card.stamps = [...extras.st];
    if (extras.wm && isObject(extras.wm)) card.wildMask = { ...extras.wm };
    if (typeof extras.rt === 'number' && Number.isFinite(extras.rt)) card.retriggerCount = extras.rt;
    if (typeof extras.sk === 'number' && Number.isFinite(extras.sk)) card.stickyCharges = extras.sk;
    if (extras.h === 1) card.holo = true;
    if (extras.mk === 1) card.marked = true;
    if (typeof extras.bp === 'number' && Number.isFinite(extras.bp)) card.bonusPoints = extras.bp;
    if (typeof extras.bm === 'number' && Number.isFinite(extras.bm)) card.bonusMoney = extras.bm;
    if (extras.cc === 1) card.isCursedChest = true;
    if (extras.bc === 1) card.isBombedChest = true;
    if (extras.sp === 1) card.isTrapSpike = true;
    if (extras.ch === 1) card.isChrysalis = true;
    if (extras.ms === 1) card.isMirrorSplitter = true;
  }
  if (!card.isChrysalis && id.startsWith('chrysalis-')) card.isChrysalis = true;
  return card;
};

const encodeCompactDeck = (deck: readonly LabDeckCard[]): CompactDeckEntry[] => deck.map(encodeDeckCard);

const decodeCompactDeck = (entries: readonly unknown[]): LabDeckCard[] | null => {
  const out: LabDeckCard[] = [];
  for (const e of entries) {
    const c = decodeDeckCard(e);
    if (!c) return null;
    out.push(c);
  }
  return out;
};

const encodeBoardCard = (c: LabCard): CompactBoardEntry => {
  const dna = `${SHAPE_ENC[c.shape] ?? 'o'}${COLOR_ENC[c.color] ?? 'r'}${c.number}${SHADE_ENC[c.shading] ?? 's'}`;
  const { id, shape: _s, color: _c, number: _n, shading: _d, selected, material, deckCardId, ...rest } = c as unknown as Record<string, unknown>;
  const extras: Record<string, unknown> = {};
  if (selected) extras.selected = true;
  if (material && material !== 'paper') extras.material = material;
  const canon = canonicalDeckId(c.shape, c.color, c.number, c.shading);
  if (deckCardId !== undefined && deckCardId !== canon) extras.deckCardId = deckCardId;
  else if (deckCardId === undefined) extras._noDeckId = 1;
  for (const [k, v] of Object.entries(rest)) {
    if (v !== undefined && v !== false && v !== 0) extras[k] = stripProto(v);
  }
  const hasExtras = Object.keys(extras).length > 0;
  const idToken = id === canon ? '' : String(id);
  if (hasExtras) return [idToken, dna, extras];
  return idToken ? `${idToken}|${dna}` : dna;
};

const decodeBoardCard = (entry: unknown): LabCard | null => {
  let idToken = '';
  let dna: string;
  let extras: Record<string, unknown> | undefined;
  if (typeof entry === 'string') {
    if (entry.length === 4 && !entry.includes('|')) {
      dna = entry;
    } else {
      const bar = entry.lastIndexOf('|');
      if (bar <= 0) return null;
      idToken = entry.slice(0, bar);
      dna = entry.slice(bar + 1);
    }
  } else if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === 'string' && typeof entry[1] === 'string') {
    idToken = entry[0];
    dna = entry[1];
    extras = isObject(entry[2]) ? stripProto(entry[2]) : undefined;
  } else {
    return null;
  }
  if (dna.length !== 4) return null;
  const shape = SHAPE_DEC[dna[0]];
  const color = COLOR_DEC[dna[1]];
  const num = Number(dna[2]);
  const shading = SHADE_DEC[dna[3]];
  if (!shape || !color || (num !== 1 && num !== 2 && num !== 3) || !shading) return null;

  const canon = canonicalDeckId(shape, color, num, shading);
  const id = idToken || canon;
  const noDeckId = extras?._noDeckId === 1;
  const cleanExtras = extras ? { ...extras } : {};
  delete cleanExtras._noDeckId;
  const card: LabCard = {
    id,
    shape,
    color,
    number: num,
    shading,
    selected: false,
    material: 'paper',
    ...(!noDeckId ? { deckCardId: canon } : {}),
    ...cleanExtras,
  };
  return card;
};

const sameDeckCard = (a: LabDeckCard, b: LabDeckCard): boolean => JSON.stringify(a) === JSON.stringify(b);

const encodeCompactDeckState = (ds: LabDeckState, runDeck?: readonly LabDeckCard[]): CompactDeckState => {
  const deckSameAsRun =
    Boolean(runDeck) &&
    runDeck!.length === ds.deck.length &&
    ds.deck.every((c, i) => sameDeckCard(c, runDeck![i]));

  const idxById = new Map<string, number>();
  ds.deck.forEach((c, i) => idxById.set(c.id, i));
  const encodePile = (pile: readonly LabDeckCard[]): (number | CompactDeckEntry)[] =>
    pile.map(c => {
      const idx = idxById.get(c.id);
      return idx !== undefined && sameDeckCard(ds.deck[idx], c) ? idx : encodeDeckCard(c);
    });

  const { deck: _deck, drawPile: _draw, discardPile: _disc, ...meta } = ds as unknown as Record<string, unknown>;
  return {
    ...(deckSameAsRun ? {} : { d: encodeCompactDeck(ds.deck) }),
    dr: encodePile(ds.drawPile),
    di: encodePile(ds.discardPile),
    meta: stripProto(meta),
  };
};

const decodeCompactDeckState = (compact: CompactDeckState, runDeck?: readonly LabDeckCard[]): LabDeckState | null => {
  const deck = compact.d
    ? decodeCompactDeck(compact.d)
    : runDeck
      ? runDeck.map(c => ({ ...c, ...(c.stamps ? { stamps: [...c.stamps] } : {}), ...(c.wildMask ? { wildMask: { ...c.wildMask } } : {}) }))
      : null;
  if (!deck) return null;

  const decodePile = (pile: readonly unknown[]): LabDeckCard[] | null => {
    const out: LabDeckCard[] = [];
    for (const item of pile) {
      if (typeof item === 'number' && Number.isInteger(item) && item >= 0 && item < deck.length) {
        const ref = deck[item];
        out.push({ ...ref, ...(ref.stamps ? { stamps: [...ref.stamps] } : {}), ...(ref.wildMask ? { wildMask: { ...ref.wildMask } } : {}) });
      } else {
        const parsed = decodeDeckCard(item);
        if (!parsed) return null;
        out.push(parsed);
      }
    }
    return out;
  };

  const drawPile = decodePile(compact.dr);
  const discardPile = decodePile(compact.di);
  if (!drawPile || !discardPile) return null;

  return {
    ...(stripProto(compact.meta) as Record<string, unknown>),
    deck,
    drawPile,
    discardPile,
  } as unknown as LabDeckState;
};

const DEFAULT_ATTRS: Record<string, number> = {
  bonusBlastPct: 0,
  bonusFirePct: 0,
  bonusEchoPct: 0,
  bonusHoloPct: 0,
  bonusLaserPct: 0,
  bonusRicochetPct: 0,
  bonusCritPct: 0,
  luck: 0,
  startingLinks: 0,
  startingShields: 0,
  boardSizeDelta: 0,
  boltCharge: 0,
  rainbowCount: 0,
  uniqueCount: 0,
  cloneCount: 0,
  bonusBaseDmg: 0,
  bonusMatchDmgPct: 0,
  bonusChainPct: 0,
  bonusCoinPerMatch: 0,
  bonusCritMultPct: 0,
  snowballDmg: 0,
  nextRelicDuplicate: 0,
  totalCoinsEarned: 0,
  totalCardsBurned: 0,
  totalBlastsTriggered: 0,
};

const DEFAULT_STATS: Record<string, number> = {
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
};

const DEFAULT_FIGHT_ZERO_FIELDS: readonly string[] = [
  'shields', 'streak', 'matches', 'mistakes', 'hintsUsed', 'lastMatchAtMs', 'elapsedMs',
  'damageDealt', 'biggestChainDamage', 'longestChainSteps', 'coinsEarnedThisFight',
  'blastsThisFight', 'lasersThisFight', 'ricochetsThisFight', 'echoesThisFight',
  'linksSnappedThisFight', 'luckyCritsThisFight', 'critsThisFight', 'superCritsThisFight',
  'healsThisFight', 'overhealsThisFight', 'blastedCardsCarry', 'burnedCardsCarry',
  'ricochetBounceCarry', 'critTriggerCarry', 'tempEchoBonusPct', 'tempFireBonusPct',
  'tempBlastBonusPct', 'tempLaserBonusPct', 'tempRicochetBonusPct', 'tempCritBonusPct',
  'lastChainId', 'lastChainTotalDamage', 'lastChainTotalCoins', 'clarityMatchesLeft',
];

const compactNumericMap = (raw: Record<string, unknown>, defaults: Record<string, number>): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (hasOwn(defaults, k) && v === defaults[k]) continue;
    out[k] = v;
  }
  return out;
};

const NON_COMBAT_STATS_KEYS: readonly string[] = [
  'shopOffers',
  'shopFunnel',
  'activeShopLog',
  'lastShopLog',
  'bestSet',
  'fastestFindMs',
  'mistakes',
  'retriesUsed',
  'floorAttempt',
  'chestsOpened',
];

const DEFAULT_DARE_RUNTIME_JSON = JSON.stringify(createCrimsonDareRuntimeState());

const stripRunForInitial = (run: LabRunState): { stripped: Record<string, unknown>; deck?: CompactDeckEntry[] } => {
  const {
    deck,
    lastFloorHistory: _lfh,
    floorDamageHistory: _fdh,
    lastFloorSourceDamage: _lfsd,
    lastFloorSourceCoins: _lfsc,
    lastFloorSourceTriggers: _lfst,
    floorEntrySnapshot: _fes,
    shop: _shop,
    lastVictory: _lv,
    lockedShopOffers: _lso,
    ...rest
  } = run as unknown as Record<string, unknown>;

  const cleaned = stripProto(rest);
  if (isObject(cleaned.attrs)) cleaned.attrs = compactNumericMap(cleaned.attrs, DEFAULT_ATTRS);
  if (isObject(cleaned.stats)) {
    const combatStats: Record<string, unknown> = { ...cleaned.stats };
    for (const k of NON_COMBAT_STATS_KEYS) delete combatStats[k];
    cleaned.stats = compactNumericMap(combatStats, DEFAULT_STATS);
  }
  if (isObject(cleaned.dareRuntime) && JSON.stringify(cleaned.dareRuntime) === DEFAULT_DARE_RUNTIME_JSON) {
    delete cleaned.dareRuntime;
  }
  const curFloor = typeof run.floor === 'number' ? run.floor : 1;
  if (isObject(cleaned.floorTraitPlan)) {
    const entry = cleaned.floorTraitPlan[String(curFloor)];
    if (entry !== undefined) cleaned.floorTraitPlan = { [curFloor]: entry };
    else delete cleaned.floorTraitPlan;
  }
  if (isObject(cleaned.floorEnemySlugs)) {
    const slug = cleaned.floorEnemySlugs[String(curFloor)];
    if (slug !== undefined) cleaned.floorEnemySlugs = { [curFloor]: slug };
    else delete cleaned.floorEnemySlugs;
  }
  if (Array.isArray(cleaned.slotPower) && cleaned.slotPower.every(v => v === 0)) {
    cleaned._spLen = cleaned.slotPower.length;
    delete cleaned.slotPower;
  }
  if (Array.isArray(cleaned.boardSlotStamps) && cleaned.boardSlotStamps.every(v => v === 'none')) {
    cleaned._bsLen = cleaned.boardSlotStamps.length;
    delete cleaned.boardSlotStamps;
  }
  return {
    stripped: cleaned,
    ...(Array.isArray(deck) ? { deck: encodeCompactDeck(deck as LabDeckCard[]) } : {}),
  };
};

export const restoreRunFromInitial = (initial: CompactInitialState): LabRunRuntimeState | null => {
  if (!isObject(initial.run)) return null;
  const base = stripProto(initial.run);
  const deck = initial.deck ? decodeCompactDeck(initial.deck) : undefined;
  if (initial.deck && !deck) return null;

  const spLen = typeof base._spLen === 'number' ? base._spLen : 0;
  const bsLen = typeof base._bsLen === 'number' ? base._bsLen : 0;
  delete base._spLen;
  delete base._bsLen;

  return {
    lastFloorHistory: [],
    floorDamageHistory: [],
    lastFloorSourceDamage: {},
    lastFloorSourceCoins: {},
    lastFloorSourceTriggers: {},
    floorEntrySnapshot: null,
    shop: null,
    lastVictory: null,
    lockedShopOffers: [],
    dareRuntime: createCrimsonDareRuntimeState(),
    ...base,
    attrs: { ...DEFAULT_ATTRS, ...(isObject(base.attrs) ? base.attrs : {}) },
    stats: { ...DEFAULT_STATS, ...(isObject(base.stats) ? base.stats : {}) },
    ...(spLen > 0 && !Array.isArray(base.slotPower) ? { slotPower: Array(spLen).fill(0) } : {}),
    ...(bsLen > 0 && !Array.isArray(base.boardSlotStamps) ? { boardSlotStamps: Array(bsLen).fill('none') } : {}),
    ...(deck ? { deck } : {}),
  } as unknown as LabRunRuntimeState;
};

const stripFightForInitial = (
  fight: LabFightState,
  run: LabRunState
): { stripped: Record<string, unknown>; board: CompactBoardEntry[]; deckState?: CompactDeckState } => {
  const rt = fight as LabFightRuntimeState;
  const { deckState, board, ...rest } = rt as unknown as Record<string, unknown>;
  const cleaned = stripProto(rest);
  if (Array.isArray(cleaned.matchHistory) && cleaned.matchHistory.length === 0) delete cleaned.matchHistory;
  if (Array.isArray(cleaned.lastChain) && cleaned.lastChain.length === 0) delete cleaned.lastChain;
  if (Array.isArray(cleaned.findTimesMs) && cleaned.findTimesMs.length === 0) delete cleaned.findTimesMs;
  if (Array.isArray(cleaned.connections) && cleaned.connections.length === 0) delete cleaned.connections;
  if (Array.isArray(cleaned.lastMatchedSlots) && cleaned.lastMatchedSlots.length === 0) delete cleaned.lastMatchedSlots;
  if (isObject(cleaned.sourceTriggers) && Object.keys(cleaned.sourceTriggers).length === 0) delete cleaned.sourceTriggers;
  if (isObject(cleaned.sourceDamage) && Object.keys(cleaned.sourceDamage).length === 0) delete cleaned.sourceDamage;
  if (isObject(cleaned.sourceCoins) && Object.keys(cleaned.sourceCoins).length === 0) delete cleaned.sourceCoins;
  for (const k of DEFAULT_FIGHT_ZERO_FIELDS) {
    if (cleaned[k] === 0) delete cleaned[k];
  }
  if (Array.isArray(cleaned.slotPower) && cleaned.slotPower.every(v => v === 0)) {
    cleaned._spLen = cleaned.slotPower.length;
    delete cleaned.slotPower;
  }
  if (Array.isArray(cleaned.openingSlotPower) && cleaned.openingSlotPower.every(v => v === 0)) {
    cleaned._ospLen = cleaned.openingSlotPower.length;
    delete cleaned.openingSlotPower;
  }
  if (Array.isArray(cleaned.boardSlotStamps) && cleaned.boardSlotStamps.every(v => v === 'none')) {
    cleaned._bsLen = cleaned.boardSlotStamps.length;
    delete cleaned.boardSlotStamps;
  }
  const runDare = (run as LabRunRuntimeState).dareRuntime;
  if (cleaned.dareRuntime && runDare && JSON.stringify(cleaned.dareRuntime) === JSON.stringify(runDare)) {
    cleaned._drSame = 1;
    delete cleaned.dareRuntime;
  }
  return {
    stripped: cleaned,
    board: (board as LabCard[]).map(encodeBoardCard),
    ...(deckState ? { deckState: encodeCompactDeckState(deckState as LabDeckState, run.deck) } : {}),
  };
};

const restoreFightFromInitial = (
  initial: CompactInitialState,
  restoredRun: LabRunRuntimeState
): LabFightRuntimeState | null => {
  if (!isObject(initial.fight)) return null;
  const base = stripProto(initial.fight);
  let board: LabCard[] | null = null;
  if (Array.isArray(initial.board)) {
    board = [];
    for (const item of initial.board) {
      const c = decodeBoardCard(item);
      if (!c) return null;
      board.push(c);
    }
  } else if (Array.isArray(base.board)) {
    board = base.board as LabCard[];
  }
  if (!board || board.length === 0) return null;

  let deckState: LabDeckState | undefined;
  if (initial.deckState) {
    const decoded = decodeCompactDeckState(initial.deckState, restoredRun.deck);
    if (!decoded) return null;
    deckState = decoded;
  }

  const spLen = typeof base._spLen === 'number' ? base._spLen : 0;
  const ospLen = typeof base._ospLen === 'number' ? base._ospLen : 0;
  const bsLen = typeof base._bsLen === 'number' ? base._bsLen : 0;
  const drSame = base._drSame === 1;
  delete base._spLen;
  delete base._ospLen;
  delete base._bsLen;
  delete base._drSame;

  const zeroDefaults: Record<string, number> = {};
  for (const k of DEFAULT_FIGHT_ZERO_FIELDS) zeroDefaults[k] = 0;

  return {
    ...zeroDefaults,
    matchHistory: [],
    lastChain: [],
    findTimesMs: [],
    connections: [],
    lastMatchedSlots: [],
    sourceTriggers: {},
    sourceDamage: {},
    sourceCoins: {},
    ...base,
    board,
    ...(spLen > 0 && !Array.isArray(base.slotPower) ? { slotPower: Array(spLen).fill(0) } : {}),
    ...(ospLen > 0 && !Array.isArray(base.openingSlotPower) ? { openingSlotPower: Array(ospLen).fill(0) } : {}),
    ...(bsLen > 0 && !Array.isArray(base.boardSlotStamps) ? { boardSlotStamps: Array(bsLen).fill('none') } : {}),
    ...(drSame && restoredRun.dareRuntime ? { dareRuntime: stripProto(restoredRun.dareRuntime) } : {}),
    ...(deckState ? { deckState } : {}),
  } as unknown as LabFightRuntimeState;
};

const isFightStateArg = (v: unknown): v is LabFightState =>
  isObject(v) && Array.isArray(v.board) && typeof v.foeHp === 'number' && typeof v.status === 'string';

export const summarizeLabReplayState = (run: LabRunState, fight: LabFightState): LabReplaySummary => ({
  status: fight.status,
  foeHp: Math.round(fight.foeHp),
  foeMaxHp: Math.round(fight.foeMaxHp),
  setsFound: fight.matches,
  mistakes: fight.mistakes,
  hintsUsed: fight.hintsUsed,
  totalDamage: Math.round(fight.damageDealt),
  totalCoins: Math.round(fight.coinsEarnedThisFight),
  hearts: run.hearts,
  maxHearts: run.maxHearts,
  boardSize: fight.board.length,
});

const summarizeState = summarizeLabReplayState;

export const diffLabReplaySummaries = (
  expected: LabReplaySummary,
  actual: LabReplaySummary
): LabReplayParityDiff[] => {
  const diffs: LabReplayParityDiff[] = [];
  const fields: (keyof LabReplaySummary)[] = [
    'status',
    'foeHp',
    'foeMaxHp',
    'setsFound',
    'mistakes',
    'hintsUsed',
    'totalDamage',
    'totalCoins',
    'hearts',
    'maxHearts',
    'boardSize',
  ];
  for (const field of fields) {
    if (actual[field] !== expected[field]) {
      diffs.push({ field, expected: expected[field], actual: actual[field] });
    }
  }
  return diffs;
};

/**
 * Shared pure action executor for both single-floor (`replayLabFight`) and full-run (`replayLabRun`)
 * deterministic replay so both paths execute identical engine calls.
 */
export function executeLabRecordedActions(
  startRun: LabRunState,
  startFight: LabFightState,
  actions: readonly LabRecordedAction[]
): { run: LabRunState; fight: LabFightState; actionsReplayed: number } {
  let run = startRun;
  let fight = startFight;
  let actionsReplayed = 0;

  for (const action of actions) {
    if (action.type === 'TICK') {
      const count = Math.min(MAX_REPLAY_TICKS_PER_ENTRY, Math.max(1, Math.floor(action.n)));
      for (let i = 0; i < count; i++) {
        if (fight.status !== 'playing') break;
        const ticked = tickLabFightEnemy(fight, run, action.ms, {
          isChainPlaying: action.isChainPlaying,
          partySize: action.partySize,
          coopMode: action.coopMode,
        });
        fight = ticked.fight;
        run = ticked.run;
      }
      actionsReplayed += 1;
      continue;
    }

    if (action.type === 'MATCH') {
      if (fight.status !== 'playing') {
        actionsReplayed += 1;
        continue;
      }
      const [i, j, k] = action.slots;
      const c0 = fight.board[i];
      const c1 = fight.board[j];
      const c2 = fight.board[k];
      if (c0 && c1 && c2) {
        const preFight =
          typeof action.atMs === 'number' && action.atMs > fight.elapsedMs
            ? { ...fight, elapsedMs: action.atMs }
            : fight;
        const res = resolveLabMatch(run, preFight, [c0, c1, c2], {
          hinted: action.hinted,
          usedFullWild: action.usedFullWild,
          coopMode: action.coopMode,
          partySize: action.partySize,
        });
        run = res.run;
        fight = res.fight;
      }
      actionsReplayed += 1;
      continue;
    }

    if (action.type === 'MISTAKE') {
      if (fight.status === 'playing') {
        const preFight =
          typeof action.atMs === 'number' && action.atMs > fight.elapsedMs
            ? { ...fight, elapsedMs: action.atMs }
            : fight;
        const res = applyLabMistake(run, preFight, {
          isCoop: action.isCoop,
          partySize: action.partySize,
        });
        run = res.run;
        fight = res.fight;
      }
      actionsReplayed += 1;
      continue;
    }

    if (action.type === 'HINT') {
      if (fight.status === 'playing' && !fight.caged && run.hints > 0) {
        const dareRt = (fight as LabFightRuntimeState).dareRuntime ?? (run as LabRunRuntimeState).dareRuntime;
        if (canUseHintWithDare(dareRt)) {
          run = { ...run, hints: Math.max(0, run.hints - 1) };
          fight = { ...fight, hintsUsed: fight.hintsUsed + 1 };
        }
      }
      actionsReplayed += 1;
      continue;
    }

    if (action.type === 'SHRINK') {
      if (fight.status === 'playing') {
        const shrunk = applyLabBoardShrink(fight, action.newSize);
        fight = shrunk.fight;
      }
      actionsReplayed += 1;
    }
  }

  return { run, fight, actionsReplayed };
}

// ─── Public Recorder API ─────────────────────────────────────────────────────

/**
 * Create a deterministic fight recorder.
 *
 * Accepts EITHER:
 *  - `(postStartRun, postStartFight, { fightId })` to record directly from an already-started floor state, OR
 *  - `(preStartRun, startOpts?, { fightId })` to record starting from a pre-`startLabFloor` run state.
 */
export function createLabFightRecorder(
  run: LabRunState,
  fightOrOpts?: LabFightState | LabReplayStartOpts,
  meta?: { fightId?: string; startOpts?: LabReplayStartOpts }
): LabFightRecorder {
  const hasFight = isFightStateArg(fightOrOpts);
  const startOpts = hasFight ? meta?.startOpts : (fightOrOpts ?? meta?.startOpts);
  const fight = hasFight ? fightOrOpts : null;
  const fightId = meta?.fightId ?? `${run.runId}-f${fight?.floor ?? run.floor}-${run.seed}`;

  const { stripped: strippedRun, deck } = stripRunForInitial(run);
  let initial: CompactInitialState;
  if (fight) {
    const { stripped: strippedFight, board, deckState } = stripFightForInitial(fight, run);
    initial = {
      mode: 'fight_snapshot',
      run: strippedRun,
      ...(deck ? { deck } : {}),
      fight: strippedFight,
      board,
      ...(deckState ? { deckState } : {}),
    };
  } else {
    initial = {
      mode: 'start_floor',
      run: strippedRun,
      ...(deck ? { deck } : {}),
      ...(startOpts ? { startOpts: stripProto(startOpts) } : {}),
    };
  }

  return {
    version: LAB_RECORDING_VERSION,
    fightId,
    seed: run.seed,
    heroId: run.fighter,
    difficulty: run.difficulty ?? 'standard',
    floor: fight?.floor ?? run.floor,
    initial,
    actions: [],
  };
}

/**
 * Append a gameplay action onto the recorder (returns a new immutable recorder).
 * Consecutive identical `TICK` entries are automatically RLE-coalesced into `{ type: 'TICK', ms, n }`.
 */
export function recordLabAction(
  recorder: LabFightRecorder,
  action: LabReplayActionInput,
  state?: { fight?: LabFightState }
): LabFightRecorder {
  const prevActions = recorder.actions;

  if (action.type === 'TICK') {
    const ms = Number.isFinite(action.ms) ? Math.max(0, Math.round(action.ms)) : 0;
    const n = Number.isFinite(action.n) ? Math.max(1, Math.min(MAX_REPLAY_TICKS_PER_ENTRY, Math.floor(action.n!))) : 1;
    if (ms <= 0) return recorder;
    const last = prevActions[prevActions.length - 1];
    if (
      last &&
      last.type === 'TICK' &&
      last.ms === ms &&
      Boolean(last.isChainPlaying) === Boolean(action.isChainPlaying) &&
      last.partySize === action.partySize &&
      Boolean(last.coopMode) === Boolean(action.coopMode) &&
      last.n + n <= MAX_REPLAY_TICKS_PER_ENTRY
    ) {
      const merged: LabRecordedAction = { ...last, n: last.n + n };
      return { ...recorder, actions: [...prevActions.slice(0, -1), merged] };
    }
    const nextTick: LabRecordedAction = {
      type: 'TICK',
      ms,
      n,
      ...(action.isChainPlaying ? { isChainPlaying: true } : {}),
      ...(action.partySize !== undefined ? { partySize: action.partySize } : {}),
      ...(action.coopMode ? { coopMode: true } : {}),
    };
    return { ...recorder, actions: [...prevActions, nextTick] };
  }

  if (action.type === 'MATCH') {
    let slots = action.slots;
    if (!slots && action.cards && state?.fight) {
      const idxById = new Map<string, number>();
      state.fight.board.forEach((c, idx) => idxById.set(c.id, idx));
      const resolved = action.cards.map(c => idxById.get(c.id) ?? -1);
      if (resolved.length === 3 && resolved.every(i => i >= 0)) {
        slots = [resolved[0], resolved[1], resolved[2]];
      }
    }
    if (!slots || slots.length !== 3) return recorder;
    const atMs = action.atMs ?? state?.fight?.elapsedMs;
    const entry: LabRecordedAction = {
      type: 'MATCH',
      slots: [slots[0], slots[1], slots[2]],
      ...(action.hinted ? { hinted: true } : {}),
      ...(action.usedFullWild ? { usedFullWild: true } : {}),
      ...(action.coopMode ? { coopMode: true } : {}),
      ...(action.partySize !== undefined ? { partySize: action.partySize } : {}),
      ...(typeof atMs === 'number' && Number.isFinite(atMs) && atMs > 0 ? { atMs: Math.round(atMs) } : {}),
    };
    return { ...recorder, actions: [...prevActions, entry] };
  }

  if (action.type === 'MISTAKE') {
    const atMs = action.atMs ?? state?.fight?.elapsedMs;
    const entry: LabRecordedAction = {
      type: 'MISTAKE',
      ...(action.isCoop ? { isCoop: true } : {}),
      ...(action.partySize !== undefined ? { partySize: action.partySize } : {}),
      ...(typeof atMs === 'number' && Number.isFinite(atMs) && atMs > 0 ? { atMs: Math.round(atMs) } : {}),
    };
    return { ...recorder, actions: [...prevActions, entry] };
  }

  if (action.type === 'HINT') {
    const atMs = action.atMs ?? state?.fight?.elapsedMs;
    const entry: LabRecordedAction = {
      type: 'HINT',
      ...(action.slots ? { slots: [action.slots[0], action.slots[1], action.slots[2]] } : {}),
      ...(typeof atMs === 'number' && Number.isFinite(atMs) && atMs > 0 ? { atMs: Math.round(atMs) } : {}),
    };
    return { ...recorder, actions: [...prevActions, entry] };
  }

  if (action.type === 'SHRINK') {
    const atMs = action.atMs ?? state?.fight?.elapsedMs;
    const newSize = Number.isFinite(action.newSize) ? Math.max(3, Math.min(18, Math.floor(action.newSize))) : 6;
    const entry: LabRecordedAction = {
      type: 'SHRINK',
      newSize,
      ...(typeof atMs === 'number' && Number.isFinite(atMs) && atMs > 0 ? { atMs: Math.round(atMs) } : {}),
    };
    return { ...recorder, actions: [...prevActions, entry] };
  }

  return recorder;
}

/** Finalize a fight recorder by attaching the expected terminal summary checksum. */
export function finalizeLabRecording(
  recorder: LabFightRecorder,
  finalRun: LabRunState,
  finalFight: LabFightState
): LabFightRecording {
  return {
    version: LAB_RECORDING_VERSION,
    fightId: recorder.fightId,
    seed: recorder.seed,
    heroId: recorder.heroId,
    difficulty: recorder.difficulty,
    floor: recorder.floor,
    initial: stripProto(recorder.initial),
    actions: recorder.actions.map(a => stripProto(a)),
    summary: summarizeState(finalRun, finalFight),
  };
}

/** Serialize a finalized `LabFightRecording` to compact deterministic JSON. */
export function serializeLabRecording(recording: LabFightRecording): string {
  return JSON.stringify(recording);
}

const isValidAction = (raw: unknown): raw is LabRecordedAction => {
  if (!isObject(raw) || typeof raw.type !== 'string') return false;
  switch (raw.type) {
    case 'MATCH':
      return (
        Array.isArray(raw.slots) &&
        raw.slots.length === 3 &&
        raw.slots.every(s => typeof s === 'number' && Number.isInteger(s) && s >= 0 && s < 18)
      );
    case 'MISTAKE':
      return true;
    case 'HINT':
      return (
        raw.slots === undefined ||
        (Array.isArray(raw.slots) &&
          raw.slots.length === 3 &&
          raw.slots.every(s => typeof s === 'number' && Number.isInteger(s) && s >= 0 && s < 18))
      );
    case 'SHRINK':
      return typeof raw.newSize === 'number' && Number.isFinite(raw.newSize) && raw.newSize >= 3 && raw.newSize <= 18;
    case 'TICK':
      return (
        typeof raw.ms === 'number' &&
        Number.isFinite(raw.ms) &&
        raw.ms > 0 &&
        typeof raw.n === 'number' &&
        Number.isInteger(raw.n) &&
        raw.n >= 1 &&
        raw.n <= MAX_REPLAY_TICKS_PER_ENTRY
      );
    default:
      return false;
  }
};

/**
 * Total, non-throwing parser & schema validator for a serialized `LabFightRecording`.
 * Rejects invalid versions, malformed JSON, prototype pollution, and corrupt action arrays with `null`.
 */
export function deserializeLabRecording(raw: string | unknown): LabFightRecording | null {
  try {
    const parsed: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!isObject(parsed) || parsed.version !== LAB_RECORDING_VERSION) return null;
    if (typeof parsed.fightId !== 'string' || parsed.fightId.length === 0) return null;
    if (typeof parsed.seed !== 'number' || !Number.isFinite(parsed.seed)) return null;
    if (typeof parsed.heroId !== 'string' || parsed.heroId.length === 0) return null;
    if (typeof parsed.floor !== 'number' || !Number.isFinite(parsed.floor) || parsed.floor < 1) return null;
    if (!isObject(parsed.initial) || (parsed.initial.mode !== 'start_floor' && parsed.initial.mode !== 'fight_snapshot')) {
      return null;
    }
    if (!isObject(parsed.initial.run)) return null;
    if (parsed.initial.mode === 'fight_snapshot' && !isObject(parsed.initial.fight)) return null;
    if (!Array.isArray(parsed.actions) || !parsed.actions.every(isValidAction)) return null;
    if (!isObject(parsed.summary) || typeof parsed.summary.status !== 'string') return null;

    return stripProto(parsed) as unknown as LabFightRecording;
  } catch {
    return null;
  }
}

// ─── Pure-Node Deterministic Replay Driver ───────────────────────────────────

/**
 * Deterministically replay a finalized `LabFightRecording` (object or JSON string) step-by-step
 * against Summit Peak's live engine (`startLabFloor`, `resolveLabMatch`, `tickLabFightEnemy`,
 * `applyLabMistake`, `applyLabBoardShrink`) and verify bit-for-bit parity against `recording.summary`.
 */
export function replayLabFight(recordingOrJson: LabFightRecording | string): LabReplayResult {
  const recording = deserializeLabRecording(recordingOrJson);
  if (!recording) {
    return {
      ok: false,
      parity: false,
      diffs: [],
      run: null,
      fight: null,
      actionsReplayed: 0,
      summary: null,
      error: 'Invalid or corrupted LabFightRecording payload.',
    };
  }

  let run: LabRunState;
  let fight: LabFightState;

  try {
    const restoredRun = restoreRunFromInitial(recording.initial);
    if (!restoredRun) {
      return {
        ok: false,
        parity: false,
        diffs: [],
        run: null,
        fight: null,
        actionsReplayed: 0,
        summary: null,
        error: 'Failed to hydrate initial run snapshot.',
      };
    }

    if (recording.initial.mode === 'fight_snapshot') {
      const restoredFight = restoreFightFromInitial(recording.initial, restoredRun);
      if (!restoredFight) {
        return {
          ok: false,
          parity: false,
          diffs: [],
          run: null,
          fight: null,
          actionsReplayed: 0,
          summary: null,
          error: 'Failed to hydrate initial fight snapshot.',
        };
      }
      run = restoredRun;
      fight = restoredFight;
    } else {
      const started = startLabFloor(restoredRun, recording.initial.startOpts);
      run = started.run;
      fight = started.fight;
    }

    const execRes = executeLabRecordedActions(run, fight, recording.actions);
    run = execRes.run;
    fight = execRes.fight;

    const actual = summarizeState(run, fight);
    const diffs = diffLabReplaySummaries(recording.summary, actual);

    return {
      ok: true,
      parity: diffs.length === 0,
      diffs,
      run,
      fight,
      actionsReplayed: execRes.actionsReplayed,
      summary: actual,
    };
  } catch (err) {
    return {
      ok: false,
      parity: false,
      diffs: [],
      run: null,
      fight: null,
      actionsReplayed: 0,
      summary: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
