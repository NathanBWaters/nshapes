/**
 * Summit Peak — Persistent 81-Card Deck, Single-Trait Wildcard SET Engine,
 * Board-Occupancy Budget, 4-Tier Deck-Safe Solvency Solver & Board-Sculpting Engine
 * (Master Plan v3 §5.2, §5.3, §6, §8.1).
 *
 * 100% pure, deterministic (injected `rng: () => number`), zero React / UI imports.
 * Zero in-place `LabDeckCard` DNA mutation during solvency resolution.
 */
import type { AttributeName, BoardConnection, Color, Number as CardNumber, Shading, Shape } from '@/types';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import type {
  BoardSlotStamp,
  CardMaterial,
  CardStamp,
  LabCard,
  LabDeckCard,
  LabOrchardKind,
} from './types';

// ─── Canonical Constants ──────────────────────────────────────────────────────

export const DECK_INITIAL_SIZE = 81;
export const DECK_MIN_CARDS = 15;
export const MAX_IDENTICAL_DNA_RATIO = 0.4;
export const MAX_RETRIGGER_PER_CARD = 2;
export const MAX_RETRIGGERS_PER_SET = 4; // Wave 0 + up to 4 replays = 5 waves max
export const MAX_DECK_RESHUFFLES_PER_SET = 2;
export const LAB_DECK_GRID_COLS = 3;
export const MIN_BOARD_SLOTS = 6;
export const MAX_BOARD_SLOTS = 18;
export const INNER_SANCTUARY_SLOTS = 6; // Slots 0..5 (Rows 0–1) NEVER shrink away
export const DEFAULT_CAIRN_SLOT = 4;

export const REMOVE_5_BASE_COST = 15;
export const REMOVE_5_STEP_COST = 5;
export const ADD_6_COST = 15;
export const REPAINT_8_COST = 15;
export const MATERIAL_CRAFT_COST = 25;
export const WILD_STAMP_COST = 25;
export const POP_OFF_CARD_STAMP_COST = 25;
export const ECHO_WELL_STAMP_COST = 35;
export const RETRIGGER_PACK_BASE_COST = 50;
export const RETRIGGER_PACK_STEP_COST = 25;
export const RETRIGGER_PACK_STAMPS = 3;

export type DeckTraitName = 'color' | 'shape' | 'number' | 'shading';
export type DeckTraitValue = Shape | Color | CardNumber | Shading;

export const DECK_TRAITS: readonly DeckTraitName[] = ['shape', 'color', 'number', 'shading'] as const;
export const DECK_SHAPES: readonly Shape[] = ATTRIBUTE_VALUES.shape;
export const DECK_COLORS: readonly Color[] = ATTRIBUTE_VALUES.color;
export const DECK_NUMBERS: readonly CardNumber[] = ATTRIBUTE_VALUES.number;
export const DECK_SHADINGS: readonly Shading[] = ATTRIBUTE_VALUES.shading;

const ALL_TRAIT_VALUES: Readonly<Record<DeckTraitName, readonly DeckTraitValue[]>> = {
  shape: DECK_SHAPES,
  color: DECK_COLORS,
  number: DECK_NUMBERS,
  shading: DECK_SHADINGS,
};

const ALL_CARD_STAMPS: readonly CardStamp[] = [
  'oil',
  'powder',
  'prism',
  'mirror',
  'time_crystal',
  'sticky',
  'retrigger',
] as const;

const POP_OFF_CARD_STAMPS: readonly CardStamp[] = [
  'oil',
  'powder',
  'prism',
  'mirror',
  'time_crystal',
] as const;

// ─── Extended Board Card, Deck State & Slot Contracts ─────────────────────────

/**
 * Live board card compatible with `LabCard` (`src/lab/types.ts`), adding transient
 * fight-only flags (`ephemeral` and `phantomWildOverlay`) that are NEVER persisted to `run.deck`.
 */
export type LabBoardCard = LabCard & {
  /** True for temporary Paper Proxies dealt when `boardSize > totalDeckCards` (never saved to `run.deck`). */
  ephemeral?: boolean;
  /**
   * Tier-4 Cap-Set solvency rescue: 1-use temporary Phantom Wild overlay attached to a live
   * board slot — NEVER persisted back to `run.deck` and exempt from Full-Wildcard ×0.5!
   */
  phantomWildOverlay?: boolean;
  /** When set, `phantomWildOverlay` acts as a Single-Trait Phantom Wild on this trait only; if omitted, wild on all active traits. */
  phantomWildTrait?: DeckTraitName;
  /** Dedicated Greedy Chest hoard coins (decoupled from permanent deck `bonusMoney` so Golden Ticket `+20¢` is never doubled, clobbered, or wiped!). */
  chestCoins?: number;
};

export interface CardDna {
  shape: Shape;
  color: Color;
  number: CardNumber;
  shading: Shading;
}

/** In-fight deck pile state backed by the persistent `deck` (`run.deck`). */
export interface LabDeckState {
  /** Persistent canonical run deck (never drops below `DECK_MIN_CARDS = 15`, never holds ephemeral proxies). */
  deck: LabDeckCard[];
  /** Face-down draw pile (top card is index 0). */
  drawPile: LabDeckCard[];
  /** Discard pile awaiting reshuffle. */
  discardPile: LabDeckCard[];
  /** Number of reshuffles performed during the current Set resolution. */
  reshufflesThisSet: number;
  /** Deterministic monotonic sequence counter for newly created / reforged / ephemeral IDs. */
  nextCardSeq: number;
}

export interface LabBoardSlot {
  slotIndex: number;
  power: number;
  stamp: BoardSlotStamp;
  /** True when hidden outside current board size; keeps 100% of `power` & `stamp` intact! */
  dormant?: boolean;
}

export type BoardSlotClass = 'U' | 'P' | 'M';

export interface BoardOccupancyBudget {
  boardSize: number;
  /** Hard cap on `Class U + Class P` (6->2, 9->5, 12->7, 15->9, 18->11). */
  maxUnmatchableAndProtected: number;
  /** Guaranteed minimum `Class M` slots (6->4, 9->4, 12->5, 15->6, 18->7). */
  minMatchable: number;
  /** General `floor(boardSize / 3)` cap on Orchard cards. */
  maxOrchard: number;
  /** General `min(maxClassU, max(0, boardSize - 4), floor(boardSize / 2))` cap on Steel Duds. */
  maxSteelDuds: number;
  /** Maximum unmatchable `Class U` slots (Table §8.1). */
  maxClassU: number;
  /** Maximum protected `Class P` slots (`min(maxOrchard, maxUPlusP)`). */
  maxClassP: number;
  /** Maximum Cursed / Bombed Chests (Table §8.1). */
  maxHazardChests: number;
}

export interface LabDeckSummary {
  totalCards: number;
  byColor: Record<Color, number>;
  byShape: Record<Shape, number>;
  byNumber: Record<CardNumber, number>;
  byShading: Record<Shading, number>;
  materials: Record<CardMaterial, number>;
  paperCount: number;
  glassCount: number;
  steelCount: number;
  goldCount: number;
  stickyCount: number;
  holoCount: number;
  singleWildCount: number;
  wildByTrait: Record<DeckTraitName, number>;
  retriggerCardCount: number;
  totalRetriggerStamps: number;
  stamps: Record<CardStamp, number>;
  totalPopOffStamps: number;
  cursedChestCount: number;
  bombedChestCount: number;
  bonusMoneyCardCount: number;
  totalBonusMoney: number;
  /** Card IDs sorted with stamped / mutated / wild / holo superstars first for the Deck Inspector. */
  superstarIds: string[];
  /** Any trait value with `< 3` copies remaining in the deck (Rainbow / All-Different fragility cue). */
  fragileTraits: { trait: DeckTraitName; value: DeckTraitValue; count: number }[];
}

// ─── Deterministic PRNG & Clone Helpers ───────────────────────────────────────

/** Mulberry32 deterministic PRNG matching TrioEvo's `nextLabRand`. */
export const createSeededDeckRng = (seed: number): (() => number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

const clampRng = (rng: () => number): number => {
  const v = rng();
  if (!Number.isFinite(v) || v <= 0) return 0;
  if (v >= 1) return 0.999999999999;
  return v;
};

const shuffleDeterministic = <T>(items: readonly T[], rng: () => number): T[] => {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(clampRng(rng) * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
};

const cloneDeckCardRecord = (card: LabDeckCard): LabDeckCard => ({
  ...card,
  ...(card.stamps ? { stamps: [...card.stamps] } : null),
  ...(card.wildMask ? { wildMask: { ...card.wildMask } } : null),
});

const cloneBoardCardRecord = (card: LabBoardCard): LabBoardCard => ({
  ...card,
  ...(card.stamps ? { stamps: [...card.stamps] } : null),
  ...(card.wildMask ? { wildMask: { ...card.wildMask } } : null),
});

const cloneBoardSlot = (slot: LabBoardSlot): LabBoardSlot => ({ ...slot });

const addUniqueStamp = (stamps: readonly CardStamp[] | undefined, stamp: CardStamp): CardStamp[] => {
  const base = stamps ? [...stamps] : [];
  if (!base.includes(stamp)) base.push(stamp);
  return base;
};

// ─── DNA & 40% Clone Cap Helpers ──────────────────────────────────────────────

export const getCardDnaKey = (card: CardDna): string =>
  `${card.shape}|${card.color}|${card.number}|${card.shading}`;

export const getMaxIdenticalDnaCount = (deckSize: number): number =>
  Math.max(1, Math.floor(deckSize * MAX_IDENTICAL_DNA_RATIO + 1e-9));

/**
 * Checks whether adding a card with `dna` (or replacing the card at `replacingIndex`)
 * satisfies `MAX_IDENTICAL_DNA_RATIO = 0.40`.
 */
export const canAddCardWithDna = (
  deck: readonly LabDeckCard[],
  dna: CardDna,
  replacingIndex?: number
): boolean => {
  const key = getCardDnaKey(dna);
  const isReplace = replacingIndex !== undefined && replacingIndex >= 0 && replacingIndex < deck.length;
  const targetSize = isReplace ? deck.length : deck.length + 1;
  let count = 0;
  for (let i = 0; i < deck.length; i++) {
    if (isReplace && i === replacingIndex) continue;
    if (getCardDnaKey(deck[i]) === key) count += 1;
  }
  return count + 1 <= getMaxIdenticalDnaCount(targetSize);
};

export const addCardToDeck = (
  deck: readonly LabDeckCard[],
  card: LabDeckCard,
  opts?: { enforceDnaCap?: boolean }
): { deck: LabDeckCard[]; added: boolean; reason?: string } => {
  const enforce = opts?.enforceDnaCap ?? true;
  if (enforce && !canAddCardWithDna(deck, card)) {
    return {
      deck: deck.map(cloneDeckCardRecord),
      added: false,
      reason: 'MAX_IDENTICAL_DNA_RATIO_EXCEEDED',
    };
  }
  return {
    deck: [...deck.map(cloneDeckCardRecord), cloneDeckCardRecord(card)],
    added: true,
  };
};

export const cloneDeckCard = (
  deck: readonly LabDeckCard[],
  sourceCardId: string,
  nextId: string
): { deck: LabDeckCard[]; clonedCard: LabDeckCard | null; reason?: string } => {
  const source = deck.find(c => c.id === sourceCardId);
  if (!source) {
    return { deck: deck.map(cloneDeckCardRecord), clonedCard: null, reason: 'SOURCE_NOT_FOUND' };
  }
  if (!canAddCardWithDna(deck, source)) {
    return {
      deck: deck.map(cloneDeckCardRecord),
      clonedCard: null,
      reason: 'MAX_IDENTICAL_DNA_RATIO_EXCEEDED',
    };
  }
  const copy: LabDeckCard = {
    ...cloneDeckCardRecord(source),
    id: nextId,
  };
  return {
    deck: [...deck.map(cloneDeckCardRecord), copy],
    clonedCard: copy,
  };
};

export interface BuildClonedDeckCardOptions {
  /** Pre-Wave-0 snapshot of the live board card being duplicated. */
  boardCard: LabBoardCard;
  /** Canonical deck record (prefers post-Wave-0 live deck record when present, falling back to pre-shatter snapshot). */
  canonical?: LabDeckCard;
  /** Post-Wave-0 live deck record, when the card was not shattered during Wave 0. */
  liveCanonical?: LabDeckCard;
  /** Active traits when the card was matched (inactive traits preserve canonical DNA!). */
  activeAttributes: readonly AttributeName[];
  /** Currently simplified trait from Clarity Lens (preserves canonical DNA!). */
  simplifiedTrait?: AttributeName | null;
  /** True when the 3rd card's board slot was oiled in `fight.oiledSlots` before Wave-0 refill. */
  wasOiledSlot?: boolean;
  /** Owned `double-dip-sap` stacks (stripped from board-only stickyCharges so Sticky never inflates on future draws). */
  sapBonus?: number;
  /** Evo A (`Infinite Hall`): permanently marks every added copy Holo. */
  addHolo?: boolean;
  /** Evo A (`Infinite Hall`): permanently adds bonus damage onto every added copy. */
  addBonusPoints?: number;
}

/**
 * Builds a permanent `LabDeckCard` template (without `id`) by copying EVERY persistent card effect
 * from the matched board card + its canonical deck record while stripping all transient fight-only flags
 * (`ephemeral`, `phantomWildOverlay`, `bounty`, `chest`, `chestCoins`, `goldenEgg`, `isGoldenBall`,
 * `isTrapBomb`, `isBombedChest`, `isCursedChest`, board-only `isTrapSpike`, `twinOf`, `isGleam`, `isBrainCard`, `locked`, `frozen`, `isCrystalLocked`).
 */
export const buildClonedDeckCardTemplate = (
  opts: BuildClonedDeckCardOptions
): Omit<LabDeckCard, 'id'> => {
  const { boardCard, canonical, liveCanonical, activeAttributes, simplifiedTrait } = opts;
  const isLiveTrait = (trait: DeckTraitName): boolean =>
    activeAttributes.includes(trait) && simplifiedTrait !== trait;

  const shape: Shape = isLiveTrait('shape') || !canonical ? boardCard.shape : canonical.shape;
  const color: Color = isLiveTrait('color') || !canonical ? boardCard.color : canonical.color;
  const number: CardNumber = isLiveTrait('number') || !canonical ? boardCard.number : canonical.number;
  const shading: Shading = isLiveTrait('shading') || !canonical ? boardCard.shading : canonical.shading;

  // Prefer Wave-0 permanent material upgrades (e.g. Corgi / Golden Bone Gold), then board material (e.g. Goose Gold), then canonical.
  const material: CardMaterial =
    (liveCanonical?.material && liveCanonical.material !== 'paper' ? liveCanonical.material : undefined) ??
    (boardCard.material && boardCard.material !== 'paper' ? boardCard.material : undefined) ??
    (canonical?.material && canonical.material !== 'paper' ? canonical.material : undefined) ??
    'paper';

  const stampSet = new Set<CardStamp>();
  for (const s of canonical?.stamps ?? []) stampSet.add(s);
  for (const s of boardCard.stamps ?? []) stampSet.add(s);
  if (opts.wasOiledSlot) stampSet.add('oil');

  // Only a PERMANENT deck Spike survives cloning; transient board-only Spikes (Tardigrade Shell etc.) are stripped.
  const isTrapSpike = Boolean(canonical?.isTrapSpike);
  const isChrysalis = !isTrapSpike && Boolean(canonical?.isChrysalis || boardCard.orchardKind === 'chrysalis');

  // Sticky: restore full charges (never copy decremented `1`, never inflate Double-Dip Sap, never copy Piñata `bounty` armor,
  // never coat Chrysalis/Spike, and ALWAYS preserve canonical Sticky sitting underneath a temporary Piñata token!).
  const isPinataToken = Boolean(boardCard.bounty);
  const hasCanonicalSticky = Boolean(
    (canonical?.stickyCharges && canonical.stickyCharges > 1) ||
      canonical?.stamps?.includes('sticky')
  );
  const hasBoardSticky =
    !isPinataToken &&
    (Boolean(boardCard.stamps?.includes('sticky')) ||
      (boardCard.stickyCharges ?? 0) >= 1 ||
      (boardCard.health ?? 1) > 1);
  const isStickyCard = !isChrysalis && !isTrapSpike && (hasCanonicalSticky || hasBoardSticky);
  let stickyCharges: number | undefined;
  if (isStickyCard) {
    if (canonical?.stickyCharges && canonical.stickyCharges > 1) {
      stickyCharges = canonical.stickyCharges;
    } else if (hasCanonicalSticky) {
      stickyCharges = 2;
    } else {
      const sap = Math.max(0, opts.sapBonus ?? 0);
      const rawBoardSticky = Math.max(boardCard.stickyCharges ?? 0, boardCard.health ?? 0);
      stickyCharges = Math.max(2, rawBoardSticky - sap);
    }
  } else {
    stampSet.delete('sticky');
  }

  // Single-Trait Wild: prefer canonical un-remapped wildMask, else board-dealt wildMask (NEVER phantomWildOverlay!).
  let wildMask: LabDeckCard['wildMask'];
  if (canonical?.wildMask && Object.keys(canonical.wildMask).length > 0) {
    wildMask = { ...canonical.wildMask };
  } else if (boardCard.wildMask && Object.keys(boardCard.wildMask).length > 0) {
    wildMask = { ...boardCard.wildMask };
  }

  // Replay count: keep `retriggerCount` and `'retrigger'` stamp in sync, clamped to MAX_RETRIGGER_PER_CARD.
  const rawRetrigger = Math.max(
    canonical?.retriggerCount ?? 0,
    boardCard.retriggerCount ?? 0,
    stampSet.has('retrigger') ? 1 : 0
  );
  const retriggerCount = Math.min(MAX_RETRIGGER_PER_CARD, rawRetrigger);
  if (retriggerCount > 0) stampSet.add('retrigger');

  const holo = Boolean(canonical?.holo || boardCard.holo || opts.addHolo);
  const marked = Boolean(canonical?.marked || boardCard.marked || boardCard.magnet);
  const baseBonusPoints = Math.max(canonical?.bonusPoints ?? 0, boardCard.bonusPoints ?? 0);
  const bonusPoints = baseBonusPoints + Math.max(0, opts.addBonusPoints ?? 0);
  const bonusMoney = Math.max(canonical?.bonusMoney ?? 0, boardCard.bonusMoney ?? 0);
  const isMirrorSplitter = Boolean(canonical?.isMirrorSplitter || boardCard.isMirrorSplitter);
  // Dare chests (`isCursedChest`, like `isBombedChest`/`isTrapBomb`) are finite fight hazards: never cloned.

  const stamps = stampSet.size > 0 ? [...stampSet] : undefined;

  return {
    shape,
    color,
    number,
    shading,
    material,
    ...(stamps ? { stamps } : null),
    ...(wildMask ? { wildMask } : null),
    ...(retriggerCount > 0 ? { retriggerCount } : null),
    ...(stickyCharges && stickyCharges > 1 ? { stickyCharges } : null),
    ...(holo ? { holo: true } : null),
    ...(marked ? { marked: true } : null),
    ...(bonusPoints > 0 ? { bonusPoints } : null),
    ...(bonusMoney > 0 ? { bonusMoney } : null),
    ...(isChrysalis ? { isChrysalis: true } : null),
    ...(isMirrorSplitter ? { isMirrorSplitter: true } : null),
    ...(isTrapSpike ? { isTrapSpike: true } : null),
  };
};

/**
 * Permanently inserts up to `count` copies of `template` into `deckState.deck` AND shuffles deep copies
 * into `deckState.drawPile` via `rng()` so clones are live immediately THIS fight and across all future floors!
 * Strictly enforces `MAX_IDENTICAL_DNA_RATIO = 0.40` per copy and guarantees cross-floor collision-free IDs.
 */
export const insertPermanentDeckClones = (
  deckState: LabDeckState,
  template: Omit<LabDeckCard, 'id'>,
  count: number,
  idPrefix: string,
  rng: () => number
): { deckState: LabDeckState; addedCards: LabDeckCard[]; hitDnaCap: boolean } => {
  if (count <= 0) {
    return { deckState, addedCards: [], hitDnaCap: false };
  }
  const nextDeck = deckState.deck.map(cloneDeckCardRecord);
  const nextDraw = deckState.drawPile.map(cloneDeckCardRecord);
  const nextDiscard = deckState.discardPile.map(cloneDeckCardRecord);
  const existingIds = new Set<string>(nextDeck.map(c => c.id));
  for (const c of nextDraw) existingIds.add(c.id);
  for (const c of nextDiscard) existingIds.add(c.id);

  let seq = Math.max(1, deckState.nextCardSeq);
  const addedCards: LabDeckCard[] = [];
  let hitDnaCap = false;

  for (let i = 0; i < count; i++) {
    if (!canAddCardWithDna(nextDeck, template)) {
      hitDnaCap = true;
      break;
    }
    let nextId = `${idPrefix}-${seq++}`;
    while (existingIds.has(nextId)) {
      nextId = `${idPrefix}-${seq++}`;
    }
    existingIds.add(nextId);

    const created: LabDeckCard = cloneDeckCardRecord({ ...template, id: nextId });
    nextDeck.push(created);
    const drawIdx = Math.floor(clampRng(rng) * (nextDraw.length + 1));
    nextDraw.splice(drawIdx, 0, cloneDeckCardRecord(created));
    addedCards.push(created);
  }

  return {
    deckState: {
      ...deckState,
      deck: nextDeck,
      drawPile: nextDraw,
      discardPile: nextDiscard,
      nextCardSeq: seq,
    },
    addedCards,
    hitDnaCap,
  };
};

// ─── Pillar 1: Canonical 81-Card Deck, Drawing, Shattering & Summary ──────────

/**
 * Generates all `3^4 = 81` distinct `(shape, color, number, shading)` cards with unique
 * stable `id` (`deckCardId`), shuffled deterministically with `rng`.
 */
export const createInitialRunDeck = (rng: () => number): LabDeckCard[] => {
  const canonical: LabDeckCard[] = [];
  for (const shape of DECK_SHAPES) {
    for (const color of DECK_COLORS) {
      for (const number of DECK_NUMBERS) {
        for (const shading of DECK_SHADINGS) {
          canonical.push({
            id: `deck-${shape}-${color}-${number}-${shading}`,
            shape,
            color,
            number,
            shading,
            material: 'paper',
          });
        }
      }
    }
  }
  return shuffleDeterministic(canonical, rng);
};

/** Initializes an in-fight `LabDeckState` from a persistent `run.deck`. */
export const createFightDeckState = (
  deck: readonly LabDeckCard[],
  rng: () => number,
  nextCardSeq = 1
): LabDeckState => {
  const cloned = deck.map(cloneDeckCardRecord);
  return {
    deck: cloned,
    drawPile: shuffleDeterministic(cloned.map(cloneDeckCardRecord), rng),
    discardPile: [],
    reshufflesThisSet: 0,
    nextCardSeq,
  };
};

/** Resets the per-Set reshuffle guard between manual Sets. */
export const resetSetReshuffles = (deckState: LabDeckState): LabDeckState => ({
  ...deckState,
  reshufflesThisSet: 0,
});

/**
 * Projects a live board card onto the active traits (respecting Clarity Lens `simplifiedTrait`),
 * clamping every inactive or simplified trait to its canonical neutral display value so inactive
 * traits NEVER leak visually onto 2-trait or 3-trait boards (e.g. `number=2/3` on `number`-OFF).
 */
export const projectCardToActiveTraits = <T extends LabCard | LabBoardCard>(
  card: T,
  activeTraits: readonly AttributeName[],
  simplifiedTrait?: AttributeName | null
): T => {
  const isActive = (attr: DeckTraitName): boolean =>
    activeTraits.includes(attr) && attr !== simplifiedTrait;
  const nextNumber: CardNumber = isActive('number') ? card.number : 1;
  const nextShading: Shading = isActive('shading') ? card.shading : 'solid';
  const nextShape: Shape = isActive('shape') ? card.shape : 'oval';
  const nextColor: Color = isActive('color') ? card.color : 'red';
  let nextWildMask = card.wildMask;
  let wildMaskChanged = false;
  if (card.wildMask) {
    const filteredEntries = (Object.entries(card.wildMask) as [DeckTraitName, boolean | undefined][]).filter(
      ([k, v]) => Boolean(v) && isActive(k)
    );
    const origKeys = Object.keys(card.wildMask).filter(k => Boolean(card.wildMask?.[k as DeckTraitName]));
    if (filteredEntries.length !== origKeys.length) {
      wildMaskChanged = true;
      if (filteredEntries.length > 0) {
        nextWildMask = Object.fromEntries(filteredEntries) as LabBoardCard['wildMask'];
      } else {
        // Remap inactive single-trait wild onto the first active trait so 2T/3T boards never lose or leak a dead wild trait!
        const fallbackTrait = (['color', 'shape', 'number', 'shading'] as const).find(isActive);
        nextWildMask = fallbackTrait ? { [fallbackTrait]: true } : undefined;
      }
    }
  }
  if (
    !wildMaskChanged &&
    nextNumber === card.number &&
    nextShading === card.shading &&
    nextShape === card.shape &&
    nextColor === card.color
  ) {
    return card;
  }
  const out: T = {
    ...card,
    number: nextNumber,
    shading: nextShading,
    shape: nextShape,
    color: nextColor,
  };
  if (wildMaskChanged) {
    if (nextWildMask) out.wildMask = nextWildMask;
    else delete out.wildMask;
  }
  return out;
};

/** Materializes a canonical `LabDeckCard` into a live `LabBoardCard`. */
export const deckCardToBoardCard = (
  deckCard: LabDeckCard,
  boardCardId?: string,
  opts?: { activeTraits?: readonly AttributeName[]; simplifiedTrait?: AttributeName | null }
): LabBoardCard => {
  const stripSticky = Boolean(
    deckCard.isChrysalis ||
      deckCard.material === 'steel' ||
      deckCard.isTrapSpike ||
      deckCard.isCursedChest ||
      deckCard.isBombedChest
  );
  const sticky = stripSticky
    ? undefined
    : (deckCard.stickyCharges ?? (deckCard.stamps?.includes('sticky') ? 2 : undefined));
  const materializedStamps = deckCard.stamps
    ? (stripSticky ? deckCard.stamps.filter(s => s !== 'sticky') : [...deckCard.stamps])
    : undefined;
  const base: LabBoardCard = {
    id: boardCardId ?? `live-${deckCard.id}`,
    deckCardId: deckCard.id,
    shape: deckCard.shape,
    color: deckCard.color,
    number: deckCard.number,
    shading: deckCard.shading,
    selected: false,
    material: deckCard.material ?? 'paper',
    ...(materializedStamps && materializedStamps.length > 0 ? { stamps: materializedStamps } : null),
    ...(deckCard.wildMask ? { wildMask: { ...deckCard.wildMask } } : null),
    ...(deckCard.retriggerCount ? { retriggerCount: deckCard.retriggerCount } : null),
    ...(sticky && sticky > 1 ? { stickyCharges: sticky, health: sticky } : null),
    ...(deckCard.holo ? { holo: true } : null),
    ...(deckCard.marked ? { marked: true, magnet: true } : null),
    ...(deckCard.bonusPoints ? { bonusPoints: deckCard.bonusPoints } : null),
    ...(deckCard.bonusMoney ? { bonusMoney: deckCard.bonusMoney } : null),
    ...(deckCard.isCursedChest ? { isCursedChest: true } : null),
    ...(deckCard.isBombedChest ? { isBombedChest: true, isTrapBomb: true } : null),
    ...(deckCard.isTrapSpike ? { isTrapSpike: true } : null),
    ...(deckCard.isChrysalis ? { orchardKind: 'chrysalis' as const, orchardStacks: 0 } : null),
    ...(deckCard.isMirrorSplitter ? { isMirrorSplitter: true } : null),
  };
  return opts?.activeTraits
    ? projectCardToActiveTraits(base, opts.activeTraits, opts.simplifiedTrait)
    : base;
};

const pickBalancedDna = (deck: readonly LabDeckCard[], rng?: () => number): CardDna => {
  const shapeCounts: Record<Shape, number> = { oval: 0, squiggle: 0, diamond: 0 };
  const colorCounts: Record<Color, number> = { red: 0, green: 0, purple: 0 };
  const numberCounts: Record<CardNumber, number> = { 1: 0, 2: 0, 3: 0 };
  const shadingCounts: Record<Shading, number> = { solid: 0, striped: 0, open: 0 };
  const dnaCounts = new Map<string, number>();

  for (const c of deck) {
    shapeCounts[c.shape] += 1;
    colorCounts[c.color] += 1;
    numberCounts[c.number] += 1;
    shadingCounts[c.shading] += 1;
    const k = getCardDnaKey(c);
    dnaCounts.set(k, (dnaCounts.get(k) ?? 0) + 1);
  }

  let bestScore = Number.POSITIVE_INFINITY;
  let bestDnas: CardDna[] = [];

  for (const shape of DECK_SHAPES) {
    for (const color of DECK_COLORS) {
      for (const number of DECK_NUMBERS) {
        for (const shading of DECK_SHADINGS) {
          const dna: CardDna = { shape, color, number, shading };
          const dup = dnaCounts.get(getCardDnaKey(dna)) ?? 0;
          // Prioritize least-represented traits AND lowest duplicate DNA count.
          const score =
            dup * 100 +
            shapeCounts[shape] +
            colorCounts[color] +
            numberCounts[number] +
            shadingCounts[shading];
          if (score < bestScore) {
            bestScore = score;
            bestDnas = [dna];
          } else if (score === bestScore) {
            bestDnas.push(dna);
          }
        }
      }
    }
  }

  if (bestDnas.length === 1 || !rng) return bestDnas[0];
  return bestDnas[Math.floor(clampRng(rng) * bestDnas.length)];
};

export interface DrawDeckCardResult {
  deckState: LabDeckState;
  card: LabBoardCard;
  /** Canonical `LabDeckCard` drawn, or `null` when an ephemeral Paper Proxy was synthesized. */
  deckCard: LabDeckCard | null;
  reshuffled: boolean;
  usedEphemeralProxy: boolean;
}

export interface DrawDeckCardOptions {
  activeTraits?: readonly AttributeName[];
  simplifiedTrait?: AttributeName | null;
  /** Current board cards (enables Adventure-style `variedDeal` variety preference!). */
  board?: readonly LabBoardCard[];
  /** Active-trait DNA keys to avoid repeating (e.g. the card just cleared from this slot). */
  avoidDnaKeys?: ReadonlySet<string>;
  /** Explicit toggle to enable Adventure-style lookahead variety selection on drawPile. */
  preferVariety?: boolean;
  /** Lookahead window size in drawPile for variety selection (default `6`). */
  varietyWindow?: number;
}

const getProjectedKey = (
  card: CardDna,
  activeTraits?: readonly AttributeName[],
  simplifiedTrait?: AttributeName | null
): string => {
  if (!activeTraits || activeTraits.length === 0) return getCardDnaKey(card);
  const eff = activeTraits.filter(
    (t): t is DeckTraitName =>
      t !== simplifiedTrait && (t === 'shape' || t === 'color' || t === 'number' || t === 'shading')
  );
  if (eff.length === 0) return getCardDnaKey(card);
  return eff.map(t => String(card[t])).join('|');
};

/**
 * Adventure-style `variedDeal` lookahead picker: selects a card near the top of `pile` that
 * avoids repeating the exact card kind just cleared from a slot and maximizes active-trait variety
 * across the live board (deterministic, zero deck mutation).
 */
export const selectVariedDeckCardIndex = (
  pile: readonly LabDeckCard[],
  board: readonly LabBoardCard[] = [],
  activeTraits?: readonly AttributeName[],
  opts?: {
    avoidDnaKeys?: ReadonlySet<string>;
    simplifiedTrait?: AttributeName | null;
    windowSize?: number;
  }
): number => {
  if (pile.length <= 1) return 0;
  const windowSize = Math.min(pile.length, Math.max(1, opts?.windowSize ?? 6));
  const simplifiedTrait = opts?.simplifiedTrait ?? null;
  const effTraits: DeckTraitName[] = activeTraits && activeTraits.length > 0
    ? activeTraits.filter(
        (t): t is DeckTraitName =>
          t !== simplifiedTrait && (t === 'shape' || t === 'color' || t === 'number' || t === 'shading')
      )
    : [...DECK_TRAITS];

  const boardKeyCounts = new Map<string, number>();
  const traitValCounts: Record<DeckTraitName, Map<string, number>> = {
    shape: new Map(),
    color: new Map(),
    number: new Map(),
    shading: new Map(),
  };

  for (const bc of board) {
    const k = getProjectedKey(bc, activeTraits, simplifiedTrait);
    boardKeyCounts.set(k, (boardKeyCounts.get(k) ?? 0) + 1);
    for (const t of effTraits) {
      const v = String(bc[t]);
      traitValCounts[t].set(v, (traitValCounts[t].get(v) ?? 0) + 1);
    }
  }

  let bestIdx = 0;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (let i = 0; i < windowSize; i++) {
    const c = pile[i];
    const projKey = getProjectedKey(c, activeTraits, simplifiedTrait);
    const fullKey = getCardDnaKey(c);
    let score = -i * 0.1; // Gentle preference for natural top-of-deck order on ties
    if (opts?.avoidDnaKeys?.has(projKey) || opts?.avoidDnaKeys?.has(fullKey)) {
      score -= 100;
    }
    const dupOnBoard = boardKeyCounts.get(projKey) ?? 0;
    score -= dupOnBoard * 25;
    // Reward underrepresented trait values so boards stay visually rich and naturally Set-dense!
    for (const t of effTraits) {
      const freq = traitValCounts[t].get(String(c[t])) ?? 0;
      score += Math.max(0, 4 - freq) * 3;
    }
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
};

/**
 * Draws the next card from `drawPile`.
 *  - When `drawPile` is empty and `discardPile` has cards (and `reshufflesThisSet < maxReshufflesPerSet`),
 *    cleanly shuffles `discardPile` into `drawPile` and increments `reshufflesThisSet`.
 *  - When `boardSize > totalDeckCards` (both piles empty) or reshuffle limit reached, synthesizes
 *    an ephemeral Paper Proxy (`ephemeral: true`, never saved to `run.deck`).
 *  - When `opts` supplies `board`/`avoidDnaKeys`/`preferVariety`, applies Adventure-style `variedDeal`
 *    lookahead; when `opts.activeTraits` is supplied, projects inactive traits cleanly.
 */
export const drawDeckCard = (
  deckState: LabDeckState,
  rng: () => number,
  maxReshufflesPerSet = MAX_DECK_RESHUFFLES_PER_SET,
  opts?: DrawDeckCardOptions
): DrawDeckCardResult => {
  const seq = deckState.nextCardSeq;
  const useVariety = Boolean(opts?.preferVariety || opts?.board || opts?.avoidDnaKeys);
  const projOpts = opts?.activeTraits
    ? { activeTraits: opts.activeTraits, simplifiedTrait: opts.simplifiedTrait }
    : undefined;

  const pickFromPile = (pile: readonly LabDeckCard[]): { picked: LabDeckCard; rest: LabDeckCard[] } => {
    const idx = useVariety
      ? selectVariedDeckCardIndex(pile, opts?.board ?? [], opts?.activeTraits, {
          avoidDnaKeys: opts?.avoidDnaKeys,
          simplifiedTrait: opts?.simplifiedTrait,
          windowSize: opts?.varietyWindow,
        })
      : 0;
    const picked = cloneDeckCardRecord(pile[idx]);
    const rest = [...pile.slice(0, idx), ...pile.slice(idx + 1)];
    return { picked, rest };
  };

  if (deckState.drawPile.length > 0) {
    const { picked: drawn, rest } = pickFromPile(deckState.drawPile);
    return {
      deckState: {
        ...deckState,
        drawPile: rest,
        nextCardSeq: seq + 1,
      },
      card: deckCardToBoardCard(drawn, `live-${drawn.id}-${seq}`, projOpts),
      deckCard: drawn,
      reshuffled: false,
      usedEphemeralProxy: false,
    };
  }

  if (deckState.discardPile.length > 0 && deckState.reshufflesThisSet < maxReshufflesPerSet) {
    const shuffled = shuffleDeterministic(deckState.discardPile.map(cloneDeckCardRecord), rng);
    const { picked: top, rest } = pickFromPile(shuffled);
    return {
      deckState: {
        ...deckState,
        drawPile: rest,
        discardPile: [],
        reshufflesThisSet: deckState.reshufflesThisSet + 1,
        nextCardSeq: seq + 1,
      },
      card: deckCardToBoardCard(top, `live-${top.id}-${seq}`, projOpts),
      deckCard: top,
      reshuffled: true,
      usedEphemeralProxy: false,
    };
  }

  // Board exceeds deck capacity (or reshuffle ceiling reached): deal ephemeral Paper Proxy.
  const proxyDna = pickBalancedDna(deckState.deck, rng);
  const rawProxy: LabBoardCard = {
    id: `ephemeral-proxy-${seq}`,
    shape: proxyDna.shape,
    color: proxyDna.color,
    number: proxyDna.number,
    shading: proxyDna.shading,
    selected: false,
    material: 'paper',
    ephemeral: true,
  };
  const proxyCard = opts?.activeTraits
    ? projectCardToActiveTraits(rawProxy, opts.activeTraits, opts.simplifiedTrait)
    : rawProxy;

  return {
    deckState: {
      ...deckState,
      nextCardSeq: seq + 1,
    },
    card: proxyCard,
    deckCard: null,
    reshuffled: false,
    usedEphemeralProxy: true,
  };
};

/**
 * Returns a cleared board card to `discardPile` using its canonical `run.deck` entry.
 * Ephemeral Paper Proxies and transient `phantomWildOverlay` flags are NEVER persisted!
 */
export const discardDeckCard = (
  deckState: LabDeckState,
  card: LabBoardCard | LabDeckCard
): LabDeckState => {
  if ('ephemeral' in card && card.ephemeral) {
    return deckState;
  }
  const canonicalId = 'deckCardId' in card ? card.deckCardId : card.id;
  if (!canonicalId) return deckState;
  const canonical = deckState.deck.find(c => c.id === canonicalId);
  if (!canonical) return deckState;
  return {
    ...deckState,
    discardPile: [...deckState.discardPile, cloneDeckCardRecord(canonical)],
  };
};

export interface ShatterGlassResult {
  deckState: LabDeckState;
  shattered: boolean;
  /** Plain unstamped paper card reforged when `deck.length` would drop below `DECK_MIN_CARDS = 15`. */
  reforgedCard: LabDeckCard | null;
}

/**
 * Permanently removes a shattered Glass card from `deckState.deck` (plus draw/discard piles).
 * If `deck.length < DECK_MIN_CARDS (15)`, immediately reforges `1` plain unstamped paper card
 * of balanced traits into `deck` and `discardPile` so the deck NEVER drops below 15!
 */
export const shatterGlassCard = (
  deckState: LabDeckState,
  deckCardId: string
): ShatterGlassResult => {
  const exists = deckState.deck.some(c => c.id === deckCardId);
  if (!exists) {
    return { deckState, shattered: false, reforgedCard: null };
  }

  const nextDeck = deckState.deck.filter(c => c.id !== deckCardId).map(cloneDeckCardRecord);
  const nextDraw = deckState.drawPile.filter(c => c.id !== deckCardId).map(cloneDeckCardRecord);
  const nextDiscard = deckState.discardPile.filter(c => c.id !== deckCardId).map(cloneDeckCardRecord);
  let nextSeq = deckState.nextCardSeq;
  let reforgedCard: LabDeckCard | null = null;

  if (nextDeck.length < DECK_MIN_CARDS) {
    const dna = pickBalancedDna(nextDeck);
    reforgedCard = {
      id: `deck-reforge-${nextSeq}`,
      shape: dna.shape,
      color: dna.color,
      number: dna.number,
      shading: dna.shading,
      material: 'paper',
    };
    nextSeq += 1;
    nextDeck.push(cloneDeckCardRecord(reforgedCard));
    nextDiscard.push(cloneDeckCardRecord(reforgedCard));
  }

  return {
    deckState: {
      ...deckState,
      deck: nextDeck,
      drawPile: nextDraw,
      discardPile: nextDiscard,
      nextCardSeq: nextSeq,
    },
    shattered: true,
    reforgedCard,
  };
};

export const cardSuperstarScore = (card: LabDeckCard): number => {
  let score = 0;
  if (card.wildMask && Object.keys(card.wildMask).length > 0) score += 50;
  if (card.material && card.material !== 'paper') score += 30;
  if ((card.retriggerCount ?? 0) > 0) score += 25 * (card.retriggerCount ?? 0);
  if (card.holo) score += 20;
  if (card.marked) score += 16;
  if ((card.bonusMoney ?? 0) > 0) score += 18;
  if (card.stamps && card.stamps.length > 0) score += 15 * card.stamps.length;
  if ((card.bonusPoints ?? 0) > 0) score += 12;
  if (card.isChrysalis) score += 14;
  if (card.isMirrorSplitter) score += 16;
  if ((card.stickyCharges ?? 0) > 1) score += 10;
  if (card.isCursedChest || card.isBombedChest) score += 8;
  return score;
};

/** Glanceable trait distribution + mutation/stamp counts for the 1-tap `🃏` Deck Drawer. */
export const getDeckSummary = (deck: readonly LabDeckCard[]): LabDeckSummary => {
  const byColor: Record<Color, number> = { red: 0, green: 0, purple: 0 };
  const byShape: Record<Shape, number> = { oval: 0, squiggle: 0, diamond: 0 };
  const byNumber: Record<CardNumber, number> = { 1: 0, 2: 0, 3: 0 };
  const byShading: Record<Shading, number> = { solid: 0, striped: 0, open: 0 };
  const materials: Record<CardMaterial, number> = { paper: 0, glass: 0, gold: 0, steel: 0 };
  const wildByTrait: Record<DeckTraitName, number> = { color: 0, shape: 0, number: 0, shading: 0 };
  const stamps: Record<CardStamp, number> = {
    oil: 0,
    powder: 0,
    prism: 0,
    mirror: 0,
    time_crystal: 0,
    sticky: 0,
    retrigger: 0,
  };

  let stickyCount = 0;
  let holoCount = 0;
  let singleWildCount = 0;
  let retriggerCardCount = 0;
  let totalRetriggerStamps = 0;
  let totalPopOffStamps = 0;
  let cursedChestCount = 0;
  let bombedChestCount = 0;
  let bonusMoneyCardCount = 0;
  let totalBonusMoney = 0;

  for (const card of deck) {
    byColor[card.color] += 1;
    byShape[card.shape] += 1;
    byNumber[card.number] += 1;
    byShading[card.shading] += 1;

    const mat: CardMaterial = card.material ?? 'paper';
    materials[mat] += 1;

    const isSticky = (card.stickyCharges ?? 0) > 1 || Boolean(card.stamps?.includes('sticky'));
    if (isSticky) stickyCount += 1;
    if (card.holo) holoCount += 1;
    if (card.isCursedChest) cursedChestCount += 1;
    if (card.isBombedChest) bombedChestCount += 1;
    if ((card.bonusMoney ?? 0) > 0) {
      bonusMoneyCardCount += 1;
      totalBonusMoney += card.bonusMoney ?? 0;
    }

    if (card.wildMask) {
      let hasAnyWild = false;
      for (const trait of DECK_TRAITS) {
        if (card.wildMask[trait]) {
          wildByTrait[trait] += 1;
          hasAnyWild = true;
        }
      }
      if (hasAnyWild) singleWildCount += 1;
    }

    const rc = Math.max(card.retriggerCount ?? 0, card.stamps?.includes('retrigger') ? 1 : 0);
    if (rc > 0) {
      retriggerCardCount += 1;
      totalRetriggerStamps += rc;
    }

    if (card.stamps) {
      for (const s of card.stamps) {
        stamps[s] += 1;
        if (POP_OFF_CARD_STAMPS.includes(s)) totalPopOffStamps += 1;
      }
    }
  }

  const superstarIds = [...deck]
    .sort((a, b) => {
      const diff = cardSuperstarScore(b) - cardSuperstarScore(a);
      return diff !== 0 ? diff : a.id.localeCompare(b.id);
    })
    .map(c => c.id);

  const fragileTraits: { trait: DeckTraitName; value: DeckTraitValue; count: number }[] = [];
  for (const c of DECK_COLORS) {
    if (byColor[c] < 3) fragileTraits.push({ trait: 'color', value: c, count: byColor[c] });
  }
  for (const s of DECK_SHAPES) {
    if (byShape[s] < 3) fragileTraits.push({ trait: 'shape', value: s, count: byShape[s] });
  }
  for (const n of DECK_NUMBERS) {
    if (byNumber[n] < 3) fragileTraits.push({ trait: 'number', value: n, count: byNumber[n] });
  }
  for (const sh of DECK_SHADINGS) {
    if (byShading[sh] < 3) fragileTraits.push({ trait: 'shading', value: sh, count: byShading[sh] });
  }

  return {
    totalCards: deck.length,
    byColor,
    byShape,
    byNumber,
    byShading,
    materials,
    paperCount: materials.paper,
    glassCount: materials.glass,
    steelCount: materials.steel,
    goldCount: materials.gold,
    stickyCount,
    holoCount,
    singleWildCount,
    wildByTrait,
    retriggerCardCount,
    totalRetriggerStamps,
    stamps,
    totalPopOffStamps,
    cursedChestCount,
    bombedChestCount,
    bonusMoneyCardCount,
    totalBonusMoney,
    superstarIds,
    fragileTraits,
  };
};

// ─── Pillar 2: Single-Trait Wildcard SET Legality & Generous Wild Law ─────────

/** True when a board card is `Class U` (unmatchable: Steel Dud, Frost-locked, Crystal-locked, or Locked). */
export const isCardUnmatchable = (card: LabBoardCard): boolean =>
  card.material === 'steel' ||
  Boolean(card.locked) ||
  Boolean(card.isCrystalLocked) ||
  (card.frozen ?? 0) > 0;

/** True when a card acts as wild on a given trait `attr` (Full Wildcard, Single-Trait Wild, or Phantom Wild Overlay). */
export const isCardWildOnTrait = (card: LabBoardCard, attr: AttributeName): boolean => {
  if (card.isWild) return true;
  if (card.phantomWildOverlay) {
    return card.phantomWildTrait === undefined || card.phantomWildTrait === attr;
  }
  if (attr === 'color' || attr === 'shape' || attr === 'number' || attr === 'shading') {
    return Boolean(card.wildMask?.[attr]);
  }
  return false;
};

/** Counts strictly Full Wildcards (`isWild === true`, NOT Single-Trait Wilds or Phantom Overlays). */
export const countFullWildcards = (cards: readonly LabBoardCard[]): number => {
  let count = 0;
  for (let i = 0; i < cards.length; i++) {
    if (cards[i].isWild) count += 1;
  }
  return count;
};

/** Counts cards with a Single-Trait Wildcard mask (excluding Full Wildcards). */
export const countSingleTraitWildcards = (
  cards: readonly LabBoardCard[],
  activeTraits?: readonly AttributeName[]
): number => {
  let count = 0;
  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    if (c.isWild || !c.wildMask) continue;
    if (!activeTraits) {
      if (DECK_TRAITS.some(t => Boolean(c.wildMask?.[t]))) count += 1;
    } else if (activeTraits.some(t => (t === 'color' || t === 'shape' || t === 'number' || t === 'shading') && Boolean(c.wildMask?.[t]))) {
      count += 1;
    }
  }
  return count;
};

/** True when any matched card carries a temporary Tier-4 Phantom Wild overlay (exempt from ×0.5). */
export const hasPhantomWildOverlay = (cards: readonly LabBoardCard[]): boolean =>
  cards.some(c => Boolean(c.phantomWildOverlay));

const thirdTraitValue = <T extends DeckTraitValue>(
  values: readonly T[],
  a: T,
  b: T
): T => {
  if (a === b) return a;
  for (let i = 0; i < values.length; i++) {
    if (values[i] !== a && values[i] !== b) return values[i];
  }
  return values[0];
};

const isSingleTraitSetValid = (
  cards: readonly LabBoardCard[],
  attr: AttributeName
): boolean => {
  let w = 0;
  let v0: unknown;
  let v1: unknown;
  let v2: unknown;

  for (let i = 0; i < 3; i++) {
    const c = cards[i];
    if (isCardWildOnTrait(c, attr)) {
      w += 1;
    } else {
      const val = c[attr];
      if (i - w === 0) v0 = val;
      else if (i - w === 1) v1 = val;
      else v2 = val;
    }
  }

  // Exact per-trait truth table:
  // w = 1, 2, 3 -> ALWAYS legal!
  if (w >= 1) return true;
  // w = 0 -> standard SET: all-same OR all-different
  return (v0 === v1 && v1 === v2) || (v0 !== v1 && v1 !== v2 && v0 !== v2);
};

/**
 * Exact Single-Trait + Full Wildcard SET legality check across `activeTraits`.
 * Per-trait truth table:
 *  - `w = 0`: standard SET (all-same or all-different)
 *  - `w = 1`: ALWAYS legal (forced identity)
 *  - `w = 2`: ALWAYS legal (dual-valid)
 *  - `w = 3`: ALWAYS legal (omni-valid)
 * Full Wildcard (`isWild: true`) counts as wild on every active trait.
 * Unmatchable (`Class U`: Steel / Frost / Locked) cards can NEVER form a valid Set.
 */
export const isValidLabSetWithWilds = (
  cards: readonly LabBoardCard[],
  activeTraits: readonly AttributeName[],
  simplifiedTrait?: AttributeName | null
): boolean => {
  if (cards.length !== 3) return false;
  if (
    cards[0].id &&
    (cards[0].id === cards[1].id || cards[1].id === cards[2].id || cards[0].id === cards[2].id)
  ) {
    return false;
  }
  if (isCardUnmatchable(cards[0]) || isCardUnmatchable(cards[1]) || isCardUnmatchable(cards[2])) {
    return false;
  }
  for (let i = 0; i < activeTraits.length; i++) {
    const attr = activeTraits[i];
    if (attr === simplifiedTrait) continue;
    if (!isSingleTraitSetValid(cards, attr)) return false;
  }
  return true;
};

export interface WildTraitAnalysis {
  attr: AttributeName;
  wildCount: 0 | 1 | 2 | 3;
  isValid: boolean;
  canBeDiff: boolean;
  canBeSame: boolean;
  /** True when `w >= 2` (Generous Wild Law: trait honors both All-Different AND All-Same!). */
  dualValid: boolean;
  /** Forced single value when `w === 0` (all-same) or `w === 1` (2 matching reals); or the lone real value when `w === 2`; `'any'` when `w === 3`. */
  sameValue: DeckTraitValue | 'any' | null;
  /** For `w === 1`, the unique value the single wild is forced to assume to complete the Set. */
  forcedWildValue: DeckTraitValue | null;
}

export interface LabWildSetClassification {
  isValid: boolean;
  effectiveAttrs: AttributeName[];
  fullWildCount: number;
  singleTraitWildCount: number;
  hasPhantomWild: boolean;
  perTrait: Partial<Record<AttributeName, WildTraitAnalysis>>;
  colorActive: boolean;
  shapeActive: boolean;
  numberActive: boolean;
  shadingActive: boolean;
  // All-Different family
  isRainbow: boolean;
  isAllDiffShapes: boolean;
  isAllDiffNumbers: boolean;
  isAllDiffShading: boolean;
  /** Mutually exclusive with `isAllSameEverything` (`!(isAllUnique && isAllSameEverything)`). */
  isAllUnique: boolean;
  // All-Same family (Generous Wild Law: `w >= 2` honors valid All-Same triggers alongside All-Diff!)
  allSameColor: boolean;
  allOrange: boolean;
  allBlue: boolean;
  allPurple: boolean;
  allSameShape: boolean;
  allCircles: boolean;
  allTriangles: boolean;
  allBolts: boolean;
  allSameNumber: boolean;
  all1s: boolean;
  all2s: boolean;
  all3s: boolean;
  allSameShading: boolean;
  allSolid: boolean;
  allStriped: boolean;
  allOutline: boolean;
  // Cross-trait prestige pairs
  isAllOrangeCircles: boolean;
  isAllBlueBolts: boolean;
  isAllPurpleTriangles: boolean;
  // Whole-Set Identical Trio (mutually exclusive with `isAllUnique`)
  isAllSameEverything: boolean;
  /** Raw possibility flags before clean mutual-exclusion resolution. */
  canBeAllUnique: boolean;
  canBeAllSameEverything: boolean;
}

const analyzeTraitWithWilds = (
  cards: readonly LabBoardCard[],
  attr: AttributeName
): WildTraitAnalysis => {
  const realVals: DeckTraitValue[] = [];
  let w = 0;

  for (let i = 0; i < cards.length; i++) {
    const c = cards[i];
    if (isCardWildOnTrait(c, attr)) {
      w += 1;
    } else {
      realVals.push(c[attr] as DeckTraitValue);
    }
  }

  const wildCount = Math.min(3, w) as 0 | 1 | 2 | 3;

  if (cards.length !== 3) {
    return {
      attr,
      wildCount,
      isValid: false,
      canBeDiff: false,
      canBeSame: false,
      dualValid: false,
      sameValue: null,
      forcedWildValue: null,
    };
  }

  if (wildCount === 0) {
    const [a, b, c] = realVals;
    const same = a === b && b === c;
    const diff = a !== b && b !== c && a !== c;
    return {
      attr,
      wildCount: 0,
      isValid: same || diff,
      canBeDiff: diff,
      canBeSame: same,
      dualValid: false,
      sameValue: same ? a : null,
      forcedWildValue: null,
    };
  }

  if (wildCount === 1) {
    // Forced identity: 2 real cards lock the wild to either `a` (same) or `third(a, b)` (diff).
    const [a, b] = realVals;
    const same = a === b;
    const diff = a !== b;
    const domain = (attr === 'color' || attr === 'shape' || attr === 'number' || attr === 'shading')
      ? ALL_TRAIT_VALUES[attr]
      : null;
    const forcedWildValue = domain ? thirdTraitValue(domain, a, b) : null;
    return {
      attr,
      wildCount: 1,
      isValid: true,
      canBeDiff: diff,
      canBeSame: same,
      dualValid: false,
      sameValue: same ? a : null,
      forcedWildValue,
    };
  }

  if (wildCount === 2) {
    // Generous Wild Law: 2 wilds + 1 real `a` is DUAL-VALID (both All-Different AND All-Same-`a`!).
    return {
      attr,
      wildCount: 2,
      isValid: true,
      canBeDiff: true,
      canBeSame: true,
      dualValid: true,
      sameValue: realVals[0],
      forcedWildValue: null,
    };
  }

  // w === 3: Omni-valid (both All-Different AND All-Same of any value).
  return {
    attr,
    wildCount: 3,
    isValid: true,
    canBeDiff: true,
    canBeSame: true,
    dualValid: true,
    sameValue: 'any',
    forcedWildValue: null,
  };
};

const traitMatchesValue = (analysis: WildTraitAnalysis | undefined, value: DeckTraitValue): boolean => {
  if (!analysis || !analysis.canBeSame) return false;
  return analysis.sameValue === 'any' || analysis.sameValue === value;
};

/**
 * Classifies a 3-card Set under Single-Trait Wilds, Full Wildcards, and the Generous Wild Law:
 *  - `w = 0`: standard SET rules
 *  - `w = 1`: forced identity (strictly either All-Same or All-Different, never both)
 *  - `w >= 2`: Generous Wild Law — honors ALL valid per-trait triggers (both All-Different and
 *    All-Same matching the lone real card, or any value when `w = 3`)
 *  - Whole-Set `isAllUnique` vs `isAllSameEverything` resolves cleanly with strict mutual exclusion
 *    (`isAllUnique` wins when every active trait is dual-valid, while exposing raw `canBeAllUnique`
 *    and `canBeAllSameEverything`).
 */
export const classifyLabSetWithWilds = (
  cards: readonly LabBoardCard[],
  activeTraits: readonly AttributeName[],
  simplifiedTrait?: AttributeName | null
): LabWildSetClassification => {
  const effectiveAttrs = activeTraits.filter(a => a !== simplifiedTrait);
  const perTrait: Partial<Record<AttributeName, WildTraitAnalysis>> = {};
  const valid = isValidLabSetWithWilds(cards, activeTraits, simplifiedTrait);

  for (const attr of effectiveAttrs) {
    perTrait[attr] = analyzeTraitWithWilds(cards, attr);
  }

  const colorInfo = perTrait.color;
  const shapeInfo = perTrait.shape;
  const numberInfo = perTrait.number;
  const shadingInfo = perTrait.shading;

  const colorActive = effectiveAttrs.includes('color');
  const shapeActive = effectiveAttrs.includes('shape');
  const numberActive = effectiveAttrs.includes('number');
  const shadingActive = effectiveAttrs.includes('shading');

  const isRainbow = valid && Boolean(colorInfo?.canBeDiff);
  const isAllDiffShapes = valid && Boolean(shapeInfo?.canBeDiff);
  const isAllDiffNumbers = valid && Boolean(numberInfo?.canBeDiff);
  const isAllDiffShading = valid && Boolean(shadingInfo?.canBeDiff);

  const allSameColor = valid && Boolean(colorInfo?.canBeSame);
  const allOrange = valid && traitMatchesValue(colorInfo, 'red');
  const allBlue = valid && traitMatchesValue(colorInfo, 'green');
  const allPurple = valid && traitMatchesValue(colorInfo, 'purple');

  const allSameShape = valid && Boolean(shapeInfo?.canBeSame);
  const allCircles = valid && traitMatchesValue(shapeInfo, 'oval');
  const allTriangles = valid && traitMatchesValue(shapeInfo, 'diamond');
  const allBolts = valid && traitMatchesValue(shapeInfo, 'squiggle');

  const allSameNumber = valid && Boolean(numberInfo?.canBeSame);
  const all1s = valid && traitMatchesValue(numberInfo, 1);
  const all2s = valid && traitMatchesValue(numberInfo, 2);
  const all3s = valid && traitMatchesValue(numberInfo, 3);

  const allSameShading = valid && Boolean(shadingInfo?.canBeSame);
  const allSolid = valid && traitMatchesValue(shadingInfo, 'solid');
  const allStriped = valid && traitMatchesValue(shadingInfo, 'striped');
  const allOutline = valid && traitMatchesValue(shadingInfo, 'open');

  const canBeAllUnique =
    valid &&
    effectiveAttrs.length >= 2 &&
    effectiveAttrs.every(attr => Boolean(perTrait[attr]?.canBeDiff));

  const canBeAllSameEverything =
    valid &&
    effectiveAttrs.length >= 2 &&
    effectiveAttrs.every(attr => Boolean(perTrait[attr]?.canBeSame));

  // Clean mutual-exclusion resolution: if only one is possible, take it; if both (all traits w>=2),
  // resolve whole-Set prestige to `isAllUnique` while keeping per-trait triggers generous.
  const isAllUnique = canBeAllUnique;
  const isAllSameEverything = canBeAllSameEverything && !canBeAllUnique;

  return {
    isValid: valid,
    effectiveAttrs,
    fullWildCount: countFullWildcards(cards),
    singleTraitWildCount: countSingleTraitWildcards(cards, effectiveAttrs),
    hasPhantomWild: hasPhantomWildOverlay(cards),
    perTrait,
    colorActive,
    shapeActive,
    numberActive,
    shadingActive,
    isRainbow,
    isAllDiffShapes,
    isAllDiffNumbers,
    isAllDiffShading,
    isAllUnique,
    allSameColor,
    allOrange,
    allBlue,
    allPurple,
    allSameShape,
    allCircles,
    allTriangles,
    allBolts,
    allSameNumber,
    all1s,
    all2s,
    all3s,
    allSameShading,
    allSolid,
    allStriped,
    allOutline,
    isAllOrangeCircles: allOrange && allCircles,
    isAllBlueBolts: allBlue && allBolts,
    isAllPurpleTriangles: allPurple && allTriangles,
    isAllSameEverything,
    canBeAllUnique,
    canBeAllSameEverything,
  };
};

/** Enumerates every valid `[i, j, k]` (`i < j < k`) Set on `board` supporting single-trait & full wilds. */
export const allValidSetsWithWilds = (
  board: readonly LabBoardCard[],
  activeTraits: readonly AttributeName[],
  opts?: {
    simplifiedTrait?: AttributeName | null;
    allowedSlots?: readonly number[];
    excludeSlots?: ReadonlySet<number>;
  }
): [number, number, number][] => {
  const slots: number[] = [];
  if (opts?.allowedSlots) {
    for (const idx of opts.allowedSlots) {
      if (
        idx >= 0 &&
        idx < board.length &&
        !opts.excludeSlots?.has(idx) &&
        !isCardUnmatchable(board[idx])
      ) {
        slots.push(idx);
      }
    }
    slots.sort((a, b) => a - b);
  } else {
    for (let i = 0; i < board.length; i++) {
      if (!opts?.excludeSlots?.has(i) && !isCardUnmatchable(board[i])) {
        slots.push(i);
      }
    }
  }

  const out: [number, number, number][] = [];
  const n = slots.length;
  for (let a = 0; a < n - 2; a++) {
    const ia = slots[a];
    const ca = board[ia];
    for (let b = a + 1; b < n - 1; b++) {
      const ib = slots[b];
      const cb = board[ib];
      for (let c = b + 1; c < n; c++) {
        const ic = slots[c];
        if (isValidLabSetWithWilds([ca, cb, board[ic]], activeTraits, opts?.simplifiedTrait)) {
          out.push([ia, ib, ic]);
        }
      }
    }
  }
  return out;
};

// ─── Pillar 3: Board-Occupancy Budget & 4-Tier Deck-Safe Solvency Solver ─────

const PROTECTED_ORCHARD_KINDS: ReadonlySet<LabOrchardKind> = new Set([
  'golden_egg',
  'piggy_nest',
]);

/** True for ANY of the 5 Universal-Orchard-Immunity toys (`Golden Goose`, `Piggy Nest`, `Greedy Chest`, `Bonsai`, `Chrysalis`). */
export const isOrchardCard = (card: LabBoardCard): boolean =>
  Boolean(card.goldenEgg || card.orchardKind || (card.chest ?? 0) > 0);

/** True for Class `P` protected Orchard cards (`Golden Egg` & `Piggy Nest`). */
export const isProtectedOrchard = (card: LabBoardCard): boolean =>
  Boolean(card.goldenEgg) ||
  (card.orchardKind !== undefined && PROTECTED_ORCHARD_KINDS.has(card.orchardKind));

/**
 * Classifies a board slot into:
 *  - `'U'` (Unmatchable): `Steel Dud`, `Frost-Locked`, `Crystal-Locked`, `locked`
 *  - `'P'` (Protected): `Golden Egg`, `Piggy Nest`
 *  - `'M'` (Matchable): all other cards (plain, stamped, Harvest crops, Traps, Chests, Ball)
 */
export const classifyBoardSlot = (card: LabBoardCard): BoardSlotClass => {
  if (isCardUnmatchable(card)) return 'U';
  if (isProtectedOrchard(card)) return 'P';
  return 'M';
};

/** Guaranteed minimum `Class M` slots on a board of size `boardSize` (`6->4, 9->4, 12->5, 15->6, 18->7`). */
export const minMatchableSlots = (boardSize: number): number => {
  if (boardSize <= 0) return 0;
  if (boardSize <= 4) return boardSize;
  return Math.min(boardSize, Math.max(4, Math.floor(boardSize / 3) + 1));
};

/**
 * Hard cap on `Class U + Class P` slots:
 *  - `6`-card board: `U + P <= 2` (`Class M >= 4` ALWAYS!)
 *  - `9`: `<= 5` (`M >= 4`), `12`: `<= 7` (`M >= 5`), `15`: `<= 9` (`M >= 6`), `18`: `<= 11` (`M >= 7`)
 */
export const maxUnmatchableAndProtected = (boardSize: number): number =>
  Math.max(0, boardSize - minMatchableSlots(boardSize));

/** Full Master Plan §8.1 Board-Occupancy Budget for any board size `3..18`. */
export const getBoardOccupancyBudget = (boardSize: number): BoardOccupancyBudget => {
  const minMatchable = minMatchableSlots(boardSize);
  const maxUPlusP = Math.max(0, boardSize - minMatchable);
  const maxOrchard = Math.floor(boardSize / 3);
  const maxClassU =
    boardSize <= 6
      ? Math.min(1, maxUPlusP)
      : boardSize <= 9
        ? Math.min(3, maxUPlusP)
        : boardSize <= 12
          ? Math.min(5, maxUPlusP)
          : boardSize <= 15
            ? Math.min(6, maxUPlusP)
            : Math.min(7, maxUPlusP);
  const maxSteelDuds = Math.min(maxClassU, Math.max(0, boardSize - 4), Math.floor(boardSize / 2));
  const maxClassP = Math.min(maxOrchard, maxUPlusP);
  const maxHazardChests =
    boardSize <= 6 ? 2 : boardSize <= 12 ? 3 : 4;

  return {
    boardSize,
    maxUnmatchableAndProtected: maxUPlusP,
    minMatchable,
    maxOrchard,
    maxSteelDuds,
    maxClassU,
    maxClassP,
    maxHazardChests,
  };
};

const drawNonSteelMatchableCard = (
  deckState: LabDeckState,
  rng: () => number,
  projOpts?: { activeTraits?: readonly AttributeName[]; simplifiedTrait?: AttributeName | null }
): { deckState: LabDeckState; card: LabBoardCard } => {
  // Prefer a non-steel card from drawPile, then discardPile, else ephemeral paper proxy.
  const drawIdx = deckState.drawPile.findIndex(c => c.material !== 'steel');
  if (drawIdx >= 0) {
    const picked = cloneDeckCardRecord(deckState.drawPile[drawIdx]);
    const nextDraw = [
      ...deckState.drawPile.slice(0, drawIdx),
      ...deckState.drawPile.slice(drawIdx + 1),
    ];
    return {
      deckState: {
        ...deckState,
        drawPile: nextDraw,
        nextCardSeq: deckState.nextCardSeq + 1,
      },
      card: deckCardToBoardCard(picked, `live-${picked.id}-${deckState.nextCardSeq}`, projOpts),
    };
  }

  const discIdx = deckState.discardPile.findIndex(c => c.material !== 'steel');
  if (discIdx >= 0) {
    const picked = cloneDeckCardRecord(deckState.discardPile[discIdx]);
    const nextDiscard = [
      ...deckState.discardPile.slice(0, discIdx),
      ...deckState.discardPile.slice(discIdx + 1),
    ];
    return {
      deckState: {
        ...deckState,
        discardPile: nextDiscard,
        nextCardSeq: deckState.nextCardSeq + 1,
      },
      card: deckCardToBoardCard(picked, `live-${picked.id}-${deckState.nextCardSeq}`, projOpts),
    };
  }

  const dna = pickBalancedDna(deckState.deck, rng);
  const rawProxy: LabBoardCard = {
    id: `ephemeral-budget-${deckState.nextCardSeq}`,
    shape: dna.shape,
    color: dna.color,
    number: dna.number,
    shading: dna.shading,
    selected: false,
    material: 'paper',
    ephemeral: true,
  };
  return {
    deckState: {
      ...deckState,
      nextCardSeq: deckState.nextCardSeq + 1,
    },
    card: projOpts?.activeTraits
      ? projectCardToActiveTraits(rawProxy, projOpts.activeTraits, projOpts.simplifiedTrait)
      : rawProxy,
  };
};

const findLastSlotIndex = <T>(
  arr: readonly T[],
  predicate: (item: T, index: number) => boolean
): number => {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (predicate(arr[i], i)) return i;
  }
  return -1;
};

const returnCardToPileBottom = (
  deckState: LabDeckState,
  card: LabBoardCard,
  toTop = false
): LabDeckState => {
  if (card.ephemeral || !card.deckCardId) return deckState;
  const canonical = deckState.deck.find(c => c.id === card.deckCardId);
  if (!canonical) return deckState;
  if (
    deckState.drawPile.some(c => c.id === canonical.id) ||
    deckState.discardPile.some(c => c.id === canonical.id)
  ) {
    return deckState;
  }
  const copy = cloneDeckCardRecord(canonical);
  return {
    ...deckState,
    drawPile: toTop ? [copy, ...deckState.drawPile] : [...deckState.drawPile, copy],
  };
};

export interface EnforceBudgetResult {
  board: LabBoardCard[];
  deckState: LabDeckState;
  ejectedSlots: number[];
}

/**
 * Enforces the Master Plan §8.1 Board-Occupancy Budget using 4-Tier Ejection Precedence:
 *  (1) Lethal Trap / Hidden Chest / Corgi Ball / Brain (highest priority — never ejected)
 *  (2) Orchard Crops & Protected Orchard
 *  (3) Enemy Hazards (Frost / Crystal)
 *  (4) Steel Dud (ejected first, returned intact to `drawPile`!)
 *
 * Guarantees `u <= maxClassU`, `U + P <= maxUnmatchableAndProtected(N)`, `Class M >= minMatchable`,
 * `steelCount <= maxSteelDuds`, `orchardCount <= maxOrchard`, and `|M \ Spikes| >= min(3, N)`.
 */
export const enforceBoardOccupancyBudget = (
  board: readonly LabBoardCard[],
  deckState: LabDeckState,
  opts?: {
    mandatoryTargetSlot?: number | null;
    mandatoryTargetSlots?: readonly number[];
    activeTraits?: readonly AttributeName[];
    simplifiedTrait?: AttributeName | null;
    rng?: () => number;
  }
): EnforceBudgetResult => {
  const rng = opts?.rng ?? createSeededDeckRng(1337);
  const budget = getBoardOccupancyBudget(board.length);
  const nextBoard = board.map(cloneBoardCardRecord);
  let nextDeck = deckState;
  const ejectedSet = new Set<number>();
  const projOpts = opts?.activeTraits
    ? { activeTraits: opts.activeTraits, simplifiedTrait: opts.simplifiedTrait }
    : undefined;

  const mandatorySet = new Set<number>();
  if (
    typeof opts?.mandatoryTargetSlot === 'number' &&
    Number.isInteger(opts.mandatoryTargetSlot) &&
    opts.mandatoryTargetSlot >= 0 &&
    opts.mandatoryTargetSlot < nextBoard.length
  ) {
    mandatorySet.add(opts.mandatoryTargetSlot);
  }
  if (opts?.mandatoryTargetSlots) {
    for (const s of opts.mandatoryTargetSlots) {
      if (typeof s === 'number' && Number.isInteger(s) && s >= 0 && s < nextBoard.length) {
        mandatorySet.add(s);
      }
    }
  }

  const ejectSteelAt = (idx: number) => {
    const displaced = nextBoard[idx];
    const drawn = drawNonSteelMatchableCard(nextDeck, rng, projOpts);
    nextDeck = returnCardToPileBottom(drawn.deckState, displaced, false);
    nextBoard[idx] = drawn.card;
    ejectedSet.add(idx);
  };

  const thawHazardAt = (idx: number) => {
    nextBoard[idx] = {
      ...nextBoard[idx],
      locked: false,
      frozen: 0,
      isCrystalLocked: false,
      crystalHitsLeft: 0,
    };
    ejectedSet.add(idx);
  };

  const stripOrchardAt = (idx: number) => {
    const c = { ...nextBoard[idx] };
    delete c.chestCoins;
    delete c.goldenEgg;
    delete c.orchardKind;
    delete c.orchardStacks;
    delete c.chest;
    nextBoard[idx] = c;
    ejectedSet.add(idx);
  };

  // Ensure every mandatoryTargetSlot (e.g., armed Lethal Trap / Bomb) is never Class U.
  for (const targetSlot of mandatorySet) {
    const tc = nextBoard[targetSlot];
    if (tc.material === 'steel') {
      // Preserve trap flags on a matchable card if somehow paired with Steel.
      ejectSteelAt(targetSlot);
      nextBoard[targetSlot] = {
        ...nextBoard[targetSlot],
        ...(tc.isTrapBomb ? { isTrapBomb: true } : null),
        ...(tc.isTrapSpike ? { isTrapSpike: true } : null),
        ...(tc.isBombedChest ? { isBombedChest: true } : null),
        ...(tc.isCursedChest ? { isCursedChest: true } : null),
        ...(tc.isGoldenBall ? { isGoldenBall: true } : null),
        ...(tc.isBrainCard ? { isBrainCard: true } : null),
        ...(tc.isGleam ? { isGleam: true } : null),
      };
    } else if (isCardUnmatchable(tc)) {
      thawHazardAt(targetSlot);
    }
  }

  // 1) Enforce Steel Dud cap (`min(maxClassU, max(0, boardSize - 4), floor(boardSize / 2))`)
  const steelIndices = () =>
    nextBoard
      .map((c, idx) => (c.material === 'steel' && !mandatorySet.has(idx) ? idx : -1))
      .filter(idx => idx >= 0);

  let steels = steelIndices();
  while (steels.length > budget.maxSteelDuds) {
    ejectSteelAt(steels[steels.length - 1]);
    steels = steelIndices();
  }

  // 2) Enforce Orchard cap (`floor(boardSize / 3)`)
  const orchardIndices = () =>
    nextBoard
      .map((c, idx) => (isOrchardCard(c) && !mandatorySet.has(idx) ? idx : -1))
      .filter(idx => idx >= 0);

  let orchards = orchardIndices();
  while (orchards.length > budget.maxOrchard) {
    // Prefer trimming newest/lowest-stack harvest orchards before grown chests or protected eggs/nests.
    const harvestOrchards = orchards.filter(i => !isProtectedOrchard(nextBoard[i]));
    const pool = harvestOrchards.length > 0 ? harvestOrchards : orchards;
    let victimIdx = pool[pool.length - 1];
    let minStacks = nextBoard[victimIdx]?.orchardStacks ?? 0;
    for (let k = pool.length - 1; k >= 0; k--) {
      const idx = pool[k];
      const st = nextBoard[idx]?.orchardStacks ?? 0;
      if (st < minStacks) {
        minStacks = st;
        victimIdx = idx;
      }
    }
    stripOrchardAt(victimIdx);
    orchards = orchardIndices();
  }

  const countUP = () => {
    let u = 0;
    let p = 0;
    for (let i = 0; i < nextBoard.length; i++) {
      const cls = classifyBoardSlot(nextBoard[i]);
      if (cls === 'U') u += 1;
      else if (cls === 'P') p += 1;
    }
    return { u, p, total: u + p };
  };

  // 2b) Enforce strict `u <= budget.maxClassU` (Steel first, then Frost/Crystal/Locked)
  let guardU = 0;
  while (countUP().u > budget.maxClassU && guardU < nextBoard.length * 2) {
    guardU += 1;
    const steelIdx = findLastSlotIndex(
      nextBoard,
      (c, i) => c.material === 'steel' && !mandatorySet.has(i)
    );
    if (steelIdx >= 0) {
      ejectSteelAt(steelIdx);
      continue;
    }
    const hazardIdx = findLastSlotIndex(
      nextBoard,
      (c, i) => isCardUnmatchable(c) && c.material !== 'steel' && !mandatorySet.has(i)
    );
    if (hazardIdx >= 0) {
      thawHazardAt(hazardIdx);
      continue;
    }
    break;
  }

  // 3) Enforce `U + P <= maxUnmatchableAndProtected(boardSize)` (Class M >= 4 on 6-card boards, >= 3 on N >= 3!)
  let guard = 0;
  while (countUP().total > budget.maxUnmatchableAndProtected && guard < nextBoard.length * 2) {
    guard += 1;
    // Ejection Precedence Tier 4: Steel Dud first!
    const steelIdx = findLastSlotIndex(
      nextBoard,
      (c, i) => c.material === 'steel' && !mandatorySet.has(i)
    );
    if (steelIdx >= 0) {
      ejectSteelAt(steelIdx);
      continue;
    }
    // Ejection Precedence Tier 3: Enemy Hazards (Frost / Crystal / Locked)
    const frostIdx = findLastSlotIndex(
      nextBoard,
      (c, i) => isCardUnmatchable(c) && c.material !== 'steel' && !mandatorySet.has(i)
    );
    if (frostIdx >= 0) {
      thawHazardAt(frostIdx);
      continue;
    }
    // Ejection Precedence Tier 2: Protected Orchard
    const protIdx = findLastSlotIndex(
      nextBoard,
      (c, i) => isProtectedOrchard(c) && !mandatorySet.has(i)
    );
    if (protIdx >= 0) {
      stripOrchardAt(protIdx);
      continue;
    }
    break;
  }

  // 4) Strip excess `isTrapSpike` flags when `|M \ Spikes| < min(3, boardSize)` so Spikes NEVER force unavoidable heart loss!
  const minSafeMatchable = Math.min(3, nextBoard.length);
  const countSafeMatchable = () =>
    nextBoard.filter(c => classifyBoardSlot(c) === 'M' && !c.isTrapSpike).length;
  let guardSpike = 0;
  while (countSafeMatchable() < minSafeMatchable && guardSpike < nextBoard.length) {
    guardSpike += 1;
    const spikeIdx = findLastSlotIndex(
      nextBoard,
      (c, i) => Boolean(c.isTrapSpike) && !mandatorySet.has(i)
    );
    if (spikeIdx < 0) break;
    nextBoard[spikeIdx] = { ...nextBoard[spikeIdx], isTrapSpike: false };
    ejectedSet.add(spikeIdx);
  }

  return {
    board: nextBoard,
    deckState: nextDeck,
    ejectedSlots: [...ejectedSet].sort((a, b) => a - b),
  };
};

export interface SolvencyOptions {
  simplifiedTrait?: AttributeName | null;
  /** Slot index that MUST appear in the guaranteed legal Set (e.g., armed Lethal Trap / Bomb / Corgi Ball). OOB values are safely clamped/ignored. */
  mandatoryTargetSlot?: number | null;
  /** Optional list of critical target slots (all protected from eviction/overwrite; primary target guaranteed in witness Set). */
  mandatoryTargetSlots?: readonly number[];
  /** Additional slots to avoid (e.g., Spike slots) unless they are mandatory. */
  avoidSlots?: ReadonlySet<number>;
  /** Prefer Spike-free witness Sets whenever possible (default `true`). */
  avoidSpikes?: boolean;
  /** Guarantee an Orchard-free legal Set whenever `>= 3` non-Orchard `Class M` slots exist (default `true`). */
  requireOrchardFree?: boolean;
  /** Deterministic RNG for tie-breaking / budget draws. */
  rng?: () => number;
}

export type SolvencyTier = 0 | 1 | 2 | 3 | 4;

export interface SolvencyResult {
  board: LabBoardCard[];
  deckState: LabDeckState;
  tierUsed: SolvencyTier;
  modifiedSlots: number[];
  witnessSet: [number, number, number];
  enforcedBudget: boolean;
}

const EMPTY_SLOT_SET: ReadonlySet<number> = new Set();

const isCriticalBoardCard = (
  card: LabBoardCard,
  slot: number,
  mandatoryTargets: ReadonlySet<number>
): boolean =>
  mandatoryTargets.has(slot) ||
  isOrchardCard(card) ||
  Boolean(card.isTrapBomb) ||
  Boolean(card.isTrapSpike) ||
  Boolean(card.isBombedChest) ||
  Boolean(card.isCursedChest) ||
  Boolean(card.isGoldenBall) ||
  Boolean(card.isBrainCard) ||
  Boolean(card.isGleam) ||
  Boolean(card.isGleamCard) ||
  Boolean(card.chest) ||
  Boolean(card.bounty) ||
  Boolean(card.magnet) ||
  Boolean(card.marked);

const isPlainClassMCard = (
  card: LabBoardCard,
  slot: number,
  mandatoryTargets: ReadonlySet<number>
): boolean => {
  if (classifyBoardSlot(card) !== 'M') return false;
  if (isCriticalBoardCard(card, slot, mandatoryTargets)) return false;
  if (card.material && card.material !== 'paper') return false;
  if (card.stamps && card.stamps.length > 0) return false;
  if (card.wildMask && Object.keys(card.wildMask).length > 0) return false;
  if (card.isWild || card.holo || card.phantomWildOverlay) return false;
  if ((card.retriggerCount ?? 0) > 0) return false;
  if ((card.stickyCharges ?? 0) > 1 || (card.health ?? 1) > 1) return false;
  if ((card.bonusPoints ?? 0) > 0 || (card.bonusMoney ?? 0) > 0) return false;
  return true;
};

const isNonTargetSpecialClassMCard = (
  card: LabBoardCard,
  slot: number,
  mandatoryTargets: ReadonlySet<number>
): boolean => {
  if (classifyBoardSlot(card) !== 'M') return false;
  if (isCriticalBoardCard(card, slot, mandatoryTargets)) return false;
  return !isPlainClassMCard(card, slot, mandatoryTargets);
};

const computeEligibleSlots = (
  board: readonly LabBoardCard[],
  opts: {
    mandatoryTargetSlot: number | null;
    avoidSlots?: ReadonlySet<number>;
    avoidSpikes: boolean;
    requireOrchardFree: boolean;
  }
): number[] => {
  const { mandatoryTargetSlot, avoidSlots, avoidSpikes, requireOrchardFree } = opts;

  const collect = (allowHarvestOrchard: boolean, allowSpikes: boolean): number[] => {
    const out: number[] = [];
    for (let i = 0; i < board.length; i++) {
      const c = board[i];
      if (isCardUnmatchable(c)) continue;
      if (i === mandatoryTargetSlot) {
        out.push(i);
        continue;
      }
      if (isProtectedOrchard(c)) continue;
      if (!allowSpikes && ((avoidSpikes && c.isTrapSpike) || avoidSlots?.has(i))) continue;
      if (requireOrchardFree && !allowHarvestOrchard && isOrchardCard(c)) continue;
      out.push(i);
    }
    return out;
  };

  const strict = collect(false, false);
  if (strict.length >= 3) return strict;

  const withHarvest = collect(true, false);
  if (withHarvest.length >= 3) return withHarvest;

  return collect(true, true);
};

const findWitnessSet = (
  board: readonly LabBoardCard[],
  activeTraits: readonly AttributeName[],
  eligibleSlots: readonly number[],
  mandatoryTargetSlot: number | null,
  simplifiedTrait?: AttributeName | null
): [number, number, number] | null => {
  if (mandatoryTargetSlot !== null) {
    if (!eligibleSlots.includes(mandatoryTargetSlot)) return null;
    const tCard = board[mandatoryTargetSlot];
    const partners = eligibleSlots.filter(s => s !== mandatoryTargetSlot);
    for (let i = 0; i < partners.length - 1; i++) {
      const a = partners[i];
      for (let j = i + 1; j < partners.length; j++) {
        const b = partners[j];
        if (isValidLabSetWithWilds([tCard, board[a], board[b]], activeTraits, simplifiedTrait)) {
          return [mandatoryTargetSlot, a, b].sort((x, y) => x - y) as [number, number, number];
        }
      }
    }
    return null;
  }

  for (let i = 0; i < eligibleSlots.length - 2; i++) {
    const a = eligibleSlots[i];
    for (let j = i + 1; j < eligibleSlots.length - 1; j++) {
      const b = eligibleSlots[j];
      for (let k = j + 1; k < eligibleSlots.length; k++) {
        const c = eligibleSlots[k];
        if (isValidLabSetWithWilds([board[a], board[b], board[c]], activeTraits, simplifiedTrait)) {
          return [a, b, c];
        }
      }
    }
  }
  return null;
};

interface PoolEntry {
  source: 'draw' | 'discard';
  index: number;
  card: LabDeckCard;
  boardPreview: LabBoardCard;
}

const buildMatchablePool = (
  deckState: LabDeckState,
  board: readonly LabBoardCard[],
  projOpts?: { activeTraits?: readonly AttributeName[]; simplifiedTrait?: AttributeName | null }
): PoolEntry[] => {
  const onBoardIds = new Set<string>();
  for (let i = 0; i < board.length; i++) {
    const id = board[i].deckCardId;
    if (id) onBoardIds.add(id);
  }
  const entries: PoolEntry[] = [];
  for (let i = 0; i < deckState.drawPile.length; i++) {
    const c = deckState.drawPile[i];
    if (c.material === 'steel' || onBoardIds.has(c.id)) continue;
    entries.push({ source: 'draw', index: i, card: c, boardPreview: deckCardToBoardCard(c, undefined, projOpts) });
  }
  for (let i = 0; i < deckState.discardPile.length; i++) {
    const c = deckState.discardPile[i];
    if (c.material === 'steel' || onBoardIds.has(c.id)) continue;
    entries.push({ source: 'discard', index: i, card: c, boardPreview: deckCardToBoardCard(c, undefined, projOpts) });
  }
  return entries;
};

const extractFromPool = (
  deckState: LabDeckState,
  entries: readonly PoolEntry[]
): LabDeckState => {
  const drawRemove = new Set<number>();
  const discRemove = new Set<number>();
  for (const e of entries) {
    if (e.source === 'draw') drawRemove.add(e.index);
    else discRemove.add(e.index);
  }
  return {
    ...deckState,
    drawPile: deckState.drawPile.filter((_, idx) => !drawRemove.has(idx)),
    discardPile: deckState.discardPile.filter((_, idx) => !discRemove.has(idx)),
  };
};

const trySingleSwap = (
  board: readonly LabBoardCard[],
  deckState: LabDeckState,
  activeTraits: readonly AttributeName[],
  eligibleSlots: readonly number[],
  swappableSlots: readonly number[],
  mandatoryTargetSlot: number | null,
  simplifiedTrait: AttributeName | null | undefined,
  returnDisplacedToTop: boolean
): {
  board: LabBoardCard[];
  deckState: LabDeckState;
  swappedSlot: number;
  witnessSet: [number, number, number];
} | null => {
  if (swappableSlots.length === 0) return null;
  const projOpts = { activeTraits, simplifiedTrait };
  const pool = buildMatchablePool(deckState, board, projOpts);
  if (pool.length === 0) return null;

  for (const swapSlot of swappableSlots) {
    const others = eligibleSlots.filter(s => s !== swapSlot);
    if (others.length < 2) continue;

    // Build candidate pairs `(a, b)` that the incoming card will complete.
    const pairs: [number, number][] = [];
    if (mandatoryTargetSlot !== null) {
      if (swapSlot === mandatoryTargetSlot) continue;
      for (const b of others) {
        if (b !== mandatoryTargetSlot) pairs.push([mandatoryTargetSlot, b]);
      }
    } else {
      for (let i = 0; i < others.length - 1; i++) {
        for (let j = i + 1; j < others.length; j++) {
          pairs.push([others[i], others[j]]);
        }
      }
    }

    for (const entry of pool) {
      for (const [a, b] of pairs) {
        if (
          isValidLabSetWithWilds(
            [board[a], board[b], entry.boardPreview],
            activeTraits,
            simplifiedTrait
          )
        ) {
          const nextBoard = board.map(cloneBoardCardRecord);
          const displaced = nextBoard[swapSlot];
          let nextDeck = extractFromPool(deckState, [entry]);
          const incoming = deckCardToBoardCard(
            cloneDeckCardRecord(entry.card),
            `live-${entry.card.id}-${nextDeck.nextCardSeq}`,
            projOpts
          );
          nextDeck = { ...nextDeck, nextCardSeq: nextDeck.nextCardSeq + 1 };
          nextDeck = returnCardToPileBottom(nextDeck, displaced, returnDisplacedToTop);
          nextBoard[swapSlot] = incoming;
          const witness = [a, b, swapSlot].sort((x, y) => x - y) as [number, number, number];
          return {
            board: nextBoard,
            deckState: nextDeck,
            swappedSlot: swapSlot,
            witnessSet: witness,
          };
        }
      }
    }
  }

  return null;
};

const tryDoubleSwap = (
  board: readonly LabBoardCard[],
  deckState: LabDeckState,
  activeTraits: readonly AttributeName[],
  eligibleSlots: readonly number[],
  swappableSlots: readonly number[],
  mandatoryTargetSlot: number | null,
  simplifiedTrait: AttributeName | null | undefined,
  returnDisplacedToTop: boolean
): {
  board: LabBoardCard[];
  deckState: LabDeckState;
  swappedSlots: [number, number];
  witnessSet: [number, number, number];
} | null => {
  if (swappableSlots.length < 2) return null;
  const projOpts = { activeTraits, simplifiedTrait };
  const pool = buildMatchablePool(deckState, board, projOpts);
  if (pool.length < 2) return null;

  const anchors =
    mandatoryTargetSlot !== null
      ? [mandatoryTargetSlot]
      : eligibleSlots;

  // Pre-group non-wild pool entries by exact active-trait key for fast O(N) lookup per anchor.
  const effectiveAttrs = activeTraits.filter(a => a !== simplifiedTrait);

  for (const anchor of anchors) {
    const candidateSwaps = swappableSlots.filter(s => s !== anchor);
    if (candidateSwaps.length < 2) continue;
    const anchorCard = board[anchor];

    // Check pairs `(p1, p2)` in `pool` completing a Set with `anchorCard`.
    // Fast path: index pool by trait-signature for non-wild cards; scan wild pool entries directly.
    const sigBuckets = new Map<string, number[]>();
    const wildPoolIndices: number[] = [];

    for (let i = 0; i < pool.length; i++) {
      const c = pool[i].boardPreview;
      const hasActiveWild = effectiveAttrs.some(attr => isCardWildOnTrait(c, attr));
      if (hasActiveWild) {
        wildPoolIndices.push(i);
      } else {
        const key = effectiveAttrs.map(attr => String(c[attr])).join('|');
        const list = sigBuckets.get(key);
        if (list) list.push(i);
        else sigBuckets.set(key, [i]);
      }
    }

    let foundPair: [PoolEntry, PoolEntry] | null = null;
    const anchorHasActiveWild = effectiveAttrs.some(attr => isCardWildOnTrait(anchorCard, attr));

    if (!anchorHasActiveWild) {
      // O(pool.length) lookup for non-wild `p1` + non-wild `p2`!
      for (let i = 0; i < pool.length && !foundPair; i++) {
        const p1 = pool[i];
        if (effectiveAttrs.some(attr => isCardWildOnTrait(p1.boardPreview, attr))) {
          // p1 has an active wild: test against any other pool card directly
          for (let j = 0; j < pool.length; j++) {
            if (j === i) continue;
            if (
              isValidLabSetWithWilds(
                [anchorCard, p1.boardPreview, pool[j].boardPreview],
                activeTraits,
                simplifiedTrait
              )
            ) {
              foundPair = [p1, pool[j]];
              break;
            }
          }
          continue;
        }
        // Compute exact required non-wild signature for `p2`
        const reqParts: string[] = [];
        for (const attr of effectiveAttrs) {
          if (attr === 'color' || attr === 'shape' || attr === 'number' || attr === 'shading') {
            const vA = anchorCard[attr] as DeckTraitValue;
            const v1 = p1.boardPreview[attr] as DeckTraitValue;
            reqParts.push(String(thirdTraitValue(ALL_TRAIT_VALUES[attr], vA, v1)));
          } else {
            reqParts.push(String(anchorCard[attr]));
          }
        }
        const bucket = sigBuckets.get(reqParts.join('|'));
        if (bucket) {
          const matchIdx = bucket.find(idx => idx !== i);
          if (matchIdx !== undefined) {
            foundPair = [p1, pool[matchIdx]];
            break;
          }
        }
        // Also test against any wild pool card `p2`
        for (const wi of wildPoolIndices) {
          if (wi === i) continue;
          if (
            isValidLabSetWithWilds(
              [anchorCard, p1.boardPreview, pool[wi].boardPreview],
              activeTraits,
              simplifiedTrait
            )
          ) {
            foundPair = [p1, pool[wi]];
            break;
          }
        }
      }
    } else {
      // Anchor itself is wild on >= 1 active trait: bounded scan over pool pairs.
      for (let i = 0; i < pool.length - 1 && !foundPair; i++) {
        for (let j = i + 1; j < pool.length; j++) {
          if (
            isValidLabSetWithWilds(
              [anchorCard, pool[i].boardPreview, pool[j].boardPreview],
              activeTraits,
              simplifiedTrait
            )
          ) {
            foundPair = [pool[i], pool[j]];
            break;
          }
        }
      }
    }

    if (foundPair) {
      const [s1, s2] = [candidateSwaps[0], candidateSwaps[1]];
      const [e1, e2] = foundPair;
      const nextBoard = board.map(cloneBoardCardRecord);
      const disp1 = nextBoard[s1];
      const disp2 = nextBoard[s2];
      let nextDeck = extractFromPool(deckState, [e1, e2]);
      const seq = nextDeck.nextCardSeq;
      nextBoard[s1] = deckCardToBoardCard(
        cloneDeckCardRecord(e1.card),
        `live-${e1.card.id}-${seq}`,
        projOpts
      );
      nextBoard[s2] = deckCardToBoardCard(
        cloneDeckCardRecord(e2.card),
        `live-${e2.card.id}-${seq + 1}`,
        projOpts
      );
      nextDeck = { ...nextDeck, nextCardSeq: seq + 2 };
      // Return disp2 first, then disp1 so if `returnDisplacedToTop` is true, `disp1` (special slot) lands on TOP!
      nextDeck = returnCardToPileBottom(nextDeck, disp2, returnDisplacedToTop);
      nextDeck = returnCardToPileBottom(nextDeck, disp1, returnDisplacedToTop);
      const witness = [anchor, s1, s2].sort((x, y) => x - y) as [number, number, number];
      return {
        board: nextBoard,
        deckState: nextDeck,
        swappedSlots: [s1, s2].sort((x, y) => x - y) as [number, number],
        witnessSet: witness,
      };
    }
  }

  return null;
};

/**
 * 4-Tier Deck-Safe Solvency Solver (Master Plan v3 §8.1 — ZERO in-place `LabDeckCard` DNA mutation!):
 *  - Enforces Occupancy Budget first if violated (`U + P <= maxUnmatchableAndProtected(N)`, `Class M >= 4`).
 *  - Tier 0: Already has a safe Orchard-free legal Set (including `mandatoryTargetSlot` if set).
 *  - Tier 1: Swap `1` plain `Class M` card with `drawPile`/`discardPile`.
 *  - Tier 2: Swap `2` plain `Class M` cards with `drawPile`/`discardPile`.
 *  - Tier 3: Gently return `1` non-target special `Class M` card intact to TOP of `drawPile` & deal completing card.
 *  - Tier 4: Attach 1-use `phantomWildOverlay: true` (NEVER persisted to `run.deck`!) on `1` non-target `Class M` slot.
 */
const solveBoard = (
  board: readonly LabBoardCard[],
  deckState: LabDeckState,
  activeTraits: readonly AttributeName[],
  opts?: SolvencyOptions
): SolvencyResult => {
  const simplifiedTrait = opts?.simplifiedTrait ?? null;
  const requireOrchardFree = opts?.requireOrchardFree ?? true;
  const avoidSpikes = opts?.avoidSpikes ?? true;
  const rng = opts?.rng ?? createSeededDeckRng(2026);

  // Clamp mandatory target slot(s) strictly into `0 <= s < board.length` (never crash or deadlock on OOB slots!).
  const rawTargets: number[] = [];
  if (typeof opts?.mandatoryTargetSlot === 'number' && Number.isInteger(opts.mandatoryTargetSlot)) {
    rawTargets.push(opts.mandatoryTargetSlot);
  }
  if (opts?.mandatoryTargetSlots) {
    for (const s of opts.mandatoryTargetSlots) {
      if (typeof s === 'number' && Number.isInteger(s) && !rawTargets.includes(s)) {
        rawTargets.push(s);
      }
    }
  }
  const validTargets = rawTargets.filter(s => s >= 0 && s < board.length);
  const mandatoryTargetSlot = validTargets.length > 0 ? validTargets[0] : null;
  const mandatorySet = new Set(validTargets);

  // Step 0: Enforce Board-Occupancy Budget if violated & project all live board cards to active traits!
  const budgetRes = enforceBoardOccupancyBudget(board, deckState, {
    mandatoryTargetSlot,
    mandatoryTargetSlots: validTargets,
    activeTraits,
    simplifiedTrait,
    rng,
  });
  const liveBoard = budgetRes.board.map(c =>
    projectCardToActiveTraits(c, activeTraits, simplifiedTrait)
  );
  const liveDeck = budgetRes.deckState;
  const enforcedBudget = budgetRes.ejectedSlots.length > 0;

  const eligibleSlots = computeEligibleSlots(liveBoard, {
    mandatoryTargetSlot,
    avoidSlots: opts?.avoidSlots,
    avoidSpikes,
    requireOrchardFree,
  });

  // Tier 0: Already solvable!
  const existingWitness = findWitnessSet(
    liveBoard,
    activeTraits,
    eligibleSlots,
    mandatoryTargetSlot,
    simplifiedTrait
  );
  if (existingWitness) {
    return {
      board: liveBoard,
      deckState: liveDeck,
      tierUsed: 0,
      modifiedSlots: [],
      witnessSet: existingWitness,
      enforcedBudget,
    };
  }

  const plainSlots = eligibleSlots.filter(s => isPlainClassMCard(liveBoard[s], s, mandatorySet));
  const specialSlots = eligibleSlots.filter(s =>
    isNonTargetSpecialClassMCard(liveBoard[s], s, mandatorySet)
  );

  // Tier 1: Swap 1 plain Class M card with drawPile/discardPile
  const tier1 = trySingleSwap(
    liveBoard,
    liveDeck,
    activeTraits,
    eligibleSlots,
    plainSlots,
    mandatoryTargetSlot,
    simplifiedTrait,
    false
  );
  if (tier1) {
    return {
      board: tier1.board,
      deckState: tier1.deckState,
      tierUsed: 1,
      modifiedSlots: [tier1.swappedSlot],
      witnessSet: tier1.witnessSet,
      enforcedBudget,
    };
  }

  // Tier 2: Swap 2 plain Class M cards with drawPile/discardPile
  const tier2 = tryDoubleSwap(
    liveBoard,
    liveDeck,
    activeTraits,
    eligibleSlots,
    plainSlots,
    mandatoryTargetSlot,
    simplifiedTrait,
    false
  );
  if (tier2) {
    return {
      board: tier2.board,
      deckState: tier2.deckState,
      tierUsed: 2,
      modifiedSlots: tier2.swappedSlots,
      witnessSet: tier2.witnessSet,
      enforcedBudget,
    };
  }

  // Tier 3: Gently return 1 non-target special Class M card intact to TOP of drawPile & deal completing card
  const tier3Single = trySingleSwap(
    liveBoard,
    liveDeck,
    activeTraits,
    eligibleSlots,
    specialSlots,
    mandatoryTargetSlot,
    simplifiedTrait,
    true
  );
  if (tier3Single) {
    return {
      board: tier3Single.board,
      deckState: tier3Single.deckState,
      tierUsed: 3,
      modifiedSlots: [tier3Single.swappedSlot],
      witnessSet: tier3Single.witnessSet,
      enforcedBudget,
    };
  }

  // Tier 3b: If 1 special + 1 plain (or 2 specials) can complete via drawPile/discardPile, return special intact to TOP of drawPile
  const specialAndPlain = [...specialSlots, ...plainSlots];
  if (specialSlots.length > 0 && specialAndPlain.length >= 2) {
    const tier3Double = tryDoubleSwap(
      liveBoard,
      liveDeck,
      activeTraits,
      eligibleSlots,
      specialAndPlain,
      mandatoryTargetSlot,
      simplifiedTrait,
      true
    );
    if (tier3Double) {
      return {
        board: tier3Double.board,
        deckState: tier3Double.deckState,
        tierUsed: 3,
        modifiedSlots: tier3Double.swappedSlots,
        witnessSet: tier3Double.witnessSet,
        enforcedBudget,
      };
    }
  }

  // Tier 4: Attach 1-use `phantomWildOverlay: true` (NEVER persisted to `run.deck`!) on 1 non-target Class M slot.
  const phantomCandidates = [
    ...plainSlots,
    ...specialSlots,
    ...eligibleSlots.filter(
      s => !mandatorySet.has(s) && !plainSlots.includes(s) && !specialSlots.includes(s)
    ),
    ...eligibleSlots.filter(
      s => s !== mandatoryTargetSlot && mandatorySet.has(s)
    ),
  ];
  const activeDeckTraits = activeTraits.filter(
    (a): a is DeckTraitName =>
      a !== simplifiedTrait && (a === 'color' || a === 'shape' || a === 'number' || a === 'shading')
  );

  // 4a: Prefer minimal Single-Trait Phantom Wild if 1 trait suffices!
  for (const slot of phantomCandidates) {
    for (const trait of activeDeckTraits) {
      const candidateBoard = liveBoard.map(cloneBoardCardRecord);
      candidateBoard[slot] = {
        ...candidateBoard[slot],
        phantomWildOverlay: true,
        phantomWildTrait: trait,
      };
      const witness = findWitnessSet(
        candidateBoard,
        activeTraits,
        eligibleSlots,
        mandatoryTargetSlot,
        simplifiedTrait
      );
      if (witness) {
        return {
          board: candidateBoard,
          deckState: liveDeck,
          tierUsed: 4,
          modifiedSlots: [slot],
          witnessSet: witness,
          enforcedBudget,
        };
      }
    }
  }

  // 4b: Multi-trait Cap-Set fallback: Full Phantom Wild Overlay on 1 non-target Class M slot (mathematically un-softlockable!)
  const fallbackSlot = phantomCandidates[0] ?? eligibleSlots.find(s => s !== mandatoryTargetSlot) ?? 0;
  const finalBoard = liveBoard.map(cloneBoardCardRecord);
  finalBoard[fallbackSlot] = {
    ...finalBoard[fallbackSlot],
    phantomWildOverlay: true,
    phantomWildTrait: undefined,
  };

  const finalWitness = findWitnessSet(
    finalBoard,
    activeTraits,
    eligibleSlots,
    mandatoryTargetSlot,
    simplifiedTrait
  );

  if (!finalWitness) {
    // Ultra-defensive guard for malformed synthetic boards (< 3 cards total)
    const fallbackIndices = eligibleSlots.slice(0, 3);
    while (fallbackIndices.length < 3 && fallbackIndices.length < finalBoard.length) {
      const nextIdx = finalBoard.findIndex((_, idx) => !fallbackIndices.includes(idx));
      if (nextIdx < 0) break;
      fallbackIndices.push(nextIdx);
    }
    return {
      board: finalBoard,
      deckState: liveDeck,
      tierUsed: 4,
      modifiedSlots: [fallbackSlot],
      witnessSet: fallbackIndices.sort((a, b) => a - b) as [number, number, number],
      enforcedBudget,
    };
  }

  return {
    board: finalBoard,
    deckState: liveDeck,
    tierUsed: 4,
    modifiedSlots: [fallbackSlot],
    witnessSet: finalWitness,
    enforcedBudget,
  };
};

/** How the engine deals a trait that does not count: the same on every card. */
const PLAIN_LOOK = { shape: 'oval', color: 'red', number: 1, shading: 'solid' } as const;

/**
 * Makes sure there is a Set on the board (see the tiers in `solveBoard`). A card that is swapped in comes straight from
 * the deck with all four of its traits, so the ones that do not count are made plain: a lone purple card on a floor
 * without Color would look as if Color mattered.
 */
export const resolveDeckSafeSolvency = (
  board: readonly LabBoardCard[],
  deckState: LabDeckState,
  activeTraits: readonly AttributeName[],
  opts?: SolvencyOptions
): SolvencyResult => {
  const solved = solveBoard(board, deckState, activeTraits, opts);
  const before = new Set(board.map(c => c.id));
  if (solved.board.every(c => before.has(c.id))) return solved;
  const counts = (t: AttributeName) => activeTraits.includes(t) && t !== opts?.simplifiedTrait;
  return {
    ...solved,
    board: solved.board.map(c => before.has(c.id) ? c : {
      ...c,
      shape: counts('shape') ? c.shape : PLAIN_LOOK.shape,
      color: counts('color') ? c.color : PLAIN_LOOK.color,
      number: counts('number') ? c.number : PLAIN_LOOK.number,
      shading: counts('shading') ? c.shading : PLAIN_LOOK.shading,
    }),
  };
};

// ─── Pillar 4: Card Mutations, 6 Pop-Off Stamps, 6 Shop Craft Actions & Shrink Rescue ─

export type PopOffStampId =
  | 'oil_slick'
  | 'powder_seal'
  | 'prism_splitter'
  | 'mirror_stamp'
  | 'time_crystal'
  | 'echo_well';

export interface PopOffStampDef {
  id: PopOffStampId;
  name: string;
  target: 'card' | 'slot';
  cardStamp: CardStamp | null;
  slotStamp: BoardSlotStamp | null;
  cost: number;
  defaultCount: number;
  ruleText: string;
}

export const POP_OFF_STAMPS: Readonly<Record<PopOffStampId, PopOffStampDef>> = {
  oil_slick: {
    id: 'oil_slick',
    name: 'Oil Slick',
    target: 'card',
    cardStamp: 'oil',
    slotStamp: null,
    cost: POP_OFF_CARD_STAMP_COST,
    defaultCount: 3,
    ruleText: 'Matching or burning this lights its whole row and all Oil aflame!',
  },
  powder_seal: {
    id: 'powder_seal',
    name: 'Powder Seal',
    target: 'card',
    cardStamp: 'powder',
    slotStamp: null,
    cost: POP_OFF_CARD_STAMP_COST,
    defaultCount: 3,
    ruleText: 'Matching this (or hitting it with Laser, Fire, or Bounce) blasts all 8 cards around it!',
  },
  prism_splitter: {
    id: 'prism_splitter',
    name: 'Prism Splitter',
    target: 'card',
    cardStamp: 'prism',
    slotStamp: null,
    cost: POP_OFF_CARD_STAMP_COST,
    defaultCount: 3,
    ruleText: 'Matching or slicing this fires a Laser across its row.',
  },
  mirror_stamp: {
    id: 'mirror_stamp',
    name: 'Mirror Stamp',
    target: 'card',
    cardStamp: 'mirror',
    slotStamp: null,
    cost: POP_OFF_CARD_STAMP_COST,
    defaultCount: 3,
    ruleText: 'Matching this permanently copies it onto 1 other matched card.',
  },
  time_crystal: {
    id: 'time_crystal',
    name: 'Time Crystal',
    target: 'card',
    cardStamp: 'time_crystal',
    slotStamp: null,
    cost: POP_OFF_CARD_STAMP_COST,
    defaultCount: 3,
    ruleText: 'Matching this adds +8 seconds.',
  },
  echo_well: {
    id: 'echo_well',
    name: 'Echo Well',
    target: 'slot',
    cardStamp: null,
    slotStamp: 'echo_well',
    cost: ECHO_WELL_STAMP_COST,
    defaultCount: 1,
    ruleText: 'Any Match using this spot replays 1 extra time!',
  },
} as const;

export const createInitialBoardSlots = (
  size = MAX_BOARD_SLOTS,
  cairnSlot?: number
): LabBoardSlot[] =>
  Array.from({ length: size }, (_, slotIndex) => ({
    slotIndex,
    power: 0,
    stamp: cairnSlot === slotIndex ? 'cairn' : 'none',
    dormant: false,
  }));

export const boardSlotsFromArrays = (
  slotPower: readonly number[],
  boardSlotStamps?: readonly BoardSlotStamp[],
  activeBoardSize?: number
): LabBoardSlot[] => {
  const len = Math.max(slotPower.length, boardSlotStamps?.length ?? 0, MAX_BOARD_SLOTS);
  return Array.from({ length: len }, (_, slotIndex) => ({
    slotIndex,
    power: slotPower[slotIndex] ?? 0,
    stamp: boardSlotStamps?.[slotIndex] ?? 'none',
    dormant: activeBoardSize !== undefined ? slotIndex >= activeBoardSize : false,
  }));
};

export const boardSlotsToArrays = (
  boardSlots: readonly LabBoardSlot[]
): { slotPower: number[]; boardSlotStamps: BoardSlotStamp[] } => ({
  slotPower: boardSlots.map(s => s.power),
  boardSlotStamps: boardSlots.map(s => s.stamp),
});

// Pure Card Mutation Helpers
export const applyGlassCoat = (card: LabDeckCard): LabDeckCard => ({
  ...cloneDeckCardRecord(card),
  material: 'glass',
});

export const applyGoldDip = (card: LabDeckCard): LabDeckCard => ({
  ...cloneDeckCardRecord(card),
  material: 'gold',
});

export const applySteelForge = (card: LabDeckCard): LabDeckCard => ({
  ...cloneDeckCardRecord(card),
  material: 'steel',
});

export const applyStickyCoat = (card: LabDeckCard, charges = 2): LabDeckCard => ({
  ...cloneDeckCardRecord(card),
  stickyCharges: Math.max(charges, card.stickyCharges ?? 0),
  stamps: addUniqueStamp(card.stamps, 'sticky'),
});

/** Stamps a Single-Trait Wildcard (`wildMask` strictly has AT MOST 1 trait bit set!). */
export const applySingleTraitWild = (card: LabDeckCard, trait: DeckTraitName): LabDeckCard => ({
  ...cloneDeckCardRecord(card),
  wildMask: { [trait]: true },
});

/** Adds up to `add` Retrigger (`↻`) stamps, strictly capped at `MAX_RETRIGGER_PER_CARD = 2`. */
export const applyRetriggerStamp = (
  card: LabDeckCard,
  add = 1
): { card: LabDeckCard; applied: number } => {
  const current = Math.max(card.retriggerCount ?? 0, card.stamps?.includes('retrigger') ? 1 : 0);
  const next = Math.min(MAX_RETRIGGER_PER_CARD, current + Math.max(0, add));
  const applied = next - current;
  if (applied <= 0) {
    return { card: cloneDeckCardRecord(card), applied: 0 };
  }
  return {
    card: {
      ...cloneDeckCardRecord(card),
      retriggerCount: next,
      stamps: addUniqueStamp(card.stamps, 'retrigger'),
    },
    applied,
  };
};

export const applyPopOffStampToCard = (
  card: LabDeckCard,
  stamp: Exclude<PopOffStampId, 'echo_well'>
): LabDeckCard => {
  const mapped = POP_OFF_STAMPS[stamp].cardStamp!;
  return {
    ...cloneDeckCardRecord(card),
    stamps: addUniqueStamp(card.stamps, mapped),
  };
};

export const applyPopOffStampToSlot = (
  boardSlots: readonly LabBoardSlot[],
  targetSlot: number,
  stamp: 'echo_well' = 'echo_well'
): LabBoardSlot[] => {
  if (targetSlot < 0 || targetSlot >= boardSlots.length) {
    return boardSlots.map(cloneBoardSlot);
  }
  return boardSlots.map((slot, idx) =>
    idx === targetSlot ? { ...slot, stamp } : cloneBoardSlot(slot)
  );
};

export const cardHasPopOffStamp = (
  card: Pick<LabDeckCard, 'stamps'>,
  stamp: Exclude<PopOffStampId, 'echo_well'>
): boolean => {
  const mapped = POP_OFF_STAMPS[stamp].cardStamp;
  return Boolean(mapped && card.stamps?.includes(mapped));
};

/** Per-card hazard flags a Copy (`applyMirrorStampCopy`) must never move between deck cards. */
const DECK_HAZARD_FLAGS = ['isTrapSpike', 'isCursedChest', 'isBombedChest', 'isTrapBomb'] as const;

type DeckCardEligibilityLook = Pick<
  LabDeckCard,
  'material' | 'isTrapSpike' | 'isCursedChest' | 'isBombedChest' | 'isChrysalis' | 'wildMask' | 'stickyCharges'
>;

/** Beneficial Shop card-buff crafts (Mark, Gold, Glass, Steel, Wild, Replay, Pop-Off stamps) skip Steel and Spiked cards. */
export const isDeckCardBuffEligible = (c: DeckCardEligibilityLook): boolean =>
  c.material !== 'steel' && !c.isTrapSpike;

/** `sticky_coat`: never coats Steel, Chrysalis (Orchard × Sticky exclusion), Spikes or Dare chests, nor cards already at `charges`. */
export const isDeckCardStickyEligible = (c: DeckCardEligibilityLook, charges = 2): boolean =>
  c.material !== 'steel' &&
  !c.isChrysalis &&
  !c.isTrapSpike &&
  !c.isCursedChest &&
  !c.isBombedChest &&
  (c.stickyCharges ?? 0) < charges;

/** Card `pop_off_stamp` targets; `mirror_stamp` additionally skips Dare chests (a Copy would duplicate the chest). */
export const isDeckCardPopOffStampEligible = (
  c: DeckCardEligibilityLook & Pick<LabDeckCard, 'stamps'>,
  stamp: Exclude<PopOffStampId, 'echo_well'>
): boolean => {
  if (!isDeckCardBuffEligible(c)) return false;
  if (stamp === 'mirror_stamp' && (c.isCursedChest || c.isBombedChest)) return false;
  const mapped = POP_OFF_STAMPS[stamp].cardStamp;
  return !(mapped && c.stamps?.includes(mapped));
};

/** `repaint_8_trait`: never repaints Steel cards or a trait the card is already Wild on. */
export const isDeckCardRepaintEligible = (c: DeckCardEligibilityLook, trait: DeckTraitName): boolean =>
  c.material !== 'steel' && !c.wildMask?.[trait];

/** `repaint_8_bolts` (Bolt Forge): never reshapes Steel cards or Shape-Wild cards. */
export const isDeckCardBoltForgeEligible = (c: DeckCardEligibilityLook): boolean =>
  c.material !== 'steel' && !c.wildMask?.shape;

/**
 * Mirror Stamp Wave-0 effect: permanently copies `sourceCardId` onto `targetCardId`
 * inside `run.deck`, enforcing `MAX_IDENTICAL_DNA_RATIO = 0.40`.
 */
export const applyMirrorStampCopy = (
  deck: readonly LabDeckCard[],
  sourceCardId: string,
  targetCardId: string
): { deck: LabDeckCard[]; copied: boolean; reason?: string } => {
  if (sourceCardId === targetCardId) {
    return { deck: deck.map(cloneDeckCardRecord), copied: false, reason: 'SAME_CARD' };
  }
  const source = deck.find(c => c.id === sourceCardId);
  const targetIdx = deck.findIndex(c => c.id === targetCardId);
  if (!source || targetIdx < 0) {
    return { deck: deck.map(cloneDeckCardRecord), copied: false, reason: 'CARD_NOT_FOUND' };
  }
  if (!canAddCardWithDna(deck, source, targetIdx)) {
    return {
      deck: deck.map(cloneDeckCardRecord),
      copied: false,
      reason: 'MAX_IDENTICAL_DNA_RATIO_EXCEEDED',
    };
  }
  const nextDeck = deck.map(cloneDeckCardRecord);
  const targetHadMirror = Boolean(deck[targetIdx].stamps?.includes('mirror'));
  const copiedStamps = source.stamps
    ? source.stamps.filter(s => s !== 'mirror' || targetHadMirror)
    : targetHadMirror
      ? (['mirror'] as const)
      : undefined;
  const target = deck[targetIdx];
  const copied: LabDeckCard = {
    ...cloneDeckCardRecord(source),
    id: target.id,
    ...(copiedStamps && copiedStamps.length > 0 ? { stamps: [...copiedStamps] } : { stamps: undefined }),
  };
  // Hazards belong to the card slot, not the look: keep the target's own Spike / Dare-chest flags, never the source's.
  const raw = copied as LabDeckCard & Record<string, unknown>;
  const targetRaw = target as LabDeckCard & Record<string, unknown>;
  let targetHasHazard = false;
  for (const flag of DECK_HAZARD_FLAGS) {
    if (targetRaw[flag]) {
      raw[flag] = true;
      targetHasHazard = true;
    } else {
      delete raw[flag];
    }
  }
  // Hazards never carry Sticky, Chrysalis, Oil/Mine stamps, or Mirror Splitter; Chrysalis never carries Sticky.
  if (targetHasHazard) {
    delete copied.isChrysalis;
    delete copied.isMirrorSplitter;
    if (copied.stamps) {
      const stripped = copied.stamps.filter(s => s !== 'oil' && s !== 'powder');
      copied.stamps = stripped.length > 0 ? stripped : undefined;
    }
  }
  if (targetHasHazard || copied.isChrysalis) {
    delete copied.stickyCharges;
    if (copied.stamps) {
      const stripped = copied.stamps.filter(s => s !== 'sticky');
      copied.stamps = stripped.length > 0 ? stripped : undefined;
    }
  }
  nextDeck[targetIdx] = copied;
  return { deck: nextDeck, copied: true };
};

// Mutation Combat Multipliers & Retrigger Total Helpers
export const computeGlassMultiplier = (matchedCards: readonly LabBoardCard[]): number => {
  let glassCount = 0;
  for (const c of matchedCards) {
    if (c.material === 'glass') glassCount += 1;
  }
  return Math.pow(2, glassCount);
};

export const computeSteelBoardMultiplier = (board: readonly LabBoardCard[]): number => {
  let steelCount = 0;
  for (const c of board) {
    if (c.material === 'steel') steelCount += 1;
  }
  return Math.pow(1.3, steelCount);
};

export const computeGoldCoinMultiplier = (matchedCards: readonly LabBoardCard[]): number => {
  let goldCount = 0;
  for (const c of matchedCards) {
    if (c.material === 'gold') goldCount += 1;
  }
  return Math.pow(2, goldCount);
};

/** Computes total Set replays (`0..MAX_RETRIGGERS_PER_SET = 4`) from card `↻` stamps + `Echo Well` slots. */
export const computeSetRetriggerCount = (
  matchedCards: readonly LabBoardCard[],
  matchedSlots: readonly number[],
  boardSlots?: readonly LabBoardSlot[]
): number => {
  let replays = 0;
  for (const c of matchedCards) {
    const rc = Math.min(
      MAX_RETRIGGER_PER_CARD,
      Math.max(c.retriggerCount ?? 0, c.stamps?.includes('retrigger') ? 1 : 0)
    );
    replays += rc;
  }
  if (boardSlots) {
    for (const slotIdx of matchedSlots) {
      if (boardSlots[slotIdx]?.stamp === 'echo_well') {
        replays += 1;
      }
    }
  }
  return Math.min(MAX_RETRIGGERS_PER_SET, replays);
};

// Shop Craft Actions
export type ShopCraftAction =
  | {
      kind: 'remove_5_trait';
      trait?: DeckTraitName;
      value?: DeckTraitValue;
      count?: number;
      usesSoFar?: number;
    }
  | {
      kind: 'add_6_trait';
      trait?: DeckTraitName;
      value?: DeckTraitValue;
      count?: number;
      nextCardSeq?: number;
    }
  | {
      kind: 'repaint_8_trait';
      trait?: DeckTraitName;
      value?: DeckTraitValue;
      count?: number;
    }
  | {
      kind: 'repaint_8_bolts';
      count?: number;
    }
  | {
      kind: 'mark_coat';
      count?: number;
      targetCardIds?: readonly string[];
    }
  | {
      kind: 'gold_dip';
      count?: number;
      targetCardIds?: readonly string[];
    }
  | {
      kind: 'gold_bonus';
      count?: number;
      amount?: number;
      targetCardIds?: readonly string[];
    }
  | {
      kind: 'glass_coat';
      count?: number;
      targetCardIds?: readonly string[];
    }
  | {
      kind: 'sticky_coat';
      count?: number;
      charges?: number;
      targetCardIds?: readonly string[];
    }
  | {
      kind: 'steel_forge';
      count?: number;
      targetCardIds?: readonly string[];
    }
  | {
      kind: 'wild_stamp';
      trait?: DeckTraitName;
      /** When `trait` is omitted, restrict random selection strictly to active floor traits. */
      activeTraits?: readonly AttributeName[];
      count?: number;
      targetCardIds?: readonly string[];
    }
  | {
      kind: 'retrigger_pack';
      stamps?: number;
      usesSoFar?: number;
      targetCardIds?: readonly string[];
    }
  | {
      kind: 'pop_off_stamp';
      stamp: PopOffStampId;
      count?: number;
      targetCardIds?: readonly string[];
    };

export interface ShopCraftResult {
  deck: LabDeckCard[];
  boardSlots: LabBoardSlot[];
  applied: boolean;
  cost: number;
  affectedCardIds: string[];
  affectedSlots: number[];
  warnings: string[];
  nextCardSeq: number;
  reason?: string;
}

export const getRetriggerPackCost = (usesSoFar = 0): number =>
  RETRIGGER_PACK_BASE_COST + Math.max(0, usesSoFar) * RETRIGGER_PACK_STEP_COST;

export const getRemove5Cost = (usesSoFar = 0): number =>
  REMOVE_5_BASE_COST + Math.max(0, usesSoFar) * REMOVE_5_STEP_COST;

export const getShopCraftCost = (action: ShopCraftAction): number => {
  switch (action.kind) {
    case 'remove_5_trait':
      return getRemove5Cost(action.usesSoFar ?? 0);
    case 'add_6_trait':
      return ADD_6_COST;
    case 'repaint_8_trait':
    case 'repaint_8_bolts':
      return REPAINT_8_COST;
    case 'gold_dip':
    case 'glass_coat':
    case 'sticky_coat':
    case 'steel_forge':
    case 'mark_coat':
      return MATERIAL_CRAFT_COST;
    case 'gold_bonus':
      return 20;
    case 'wild_stamp':
      return WILD_STAMP_COST;
    case 'retrigger_pack':
      return getRetriggerPackCost(action.usesSoFar ?? 0);
    case 'pop_off_stamp':
      return POP_OFF_STAMPS[action.stamp].cost;
  }
};

const computeDeckWarnings = (deck: readonly LabDeckCard[]): string[] => {
  const summary = getDeckSummary(deck);
  const warnings: string[] = [];
  if (
    summary.byColor.red < 3 ||
    summary.byColor.green < 3 ||
    summary.byColor.purple < 3
  ) {
    warnings.push('Breaks Rainbow!');
  }
  if (
    summary.byShape.oval < 3 ||
    summary.byShape.squiggle < 3 ||
    summary.byShape.diamond < 3
  ) {
    warnings.push('Breaks All-Different Shapes!');
  }
  return warnings;
};

const selectCardIndices = (
  deck: readonly LabDeckCard[],
  count: number,
  predicate: (card: LabDeckCard) => boolean,
  rng: () => number,
  targetCardIds?: readonly string[]
): number[] => {
  if (targetCardIds && targetCardIds.length > 0) {
    const out: number[] = [];
    for (const id of targetCardIds) {
      if (out.length >= count) break;
      const idx = deck.findIndex(c => c.id === id);
      if (idx >= 0 && !out.includes(idx) && predicate(deck[idx])) {
        out.push(idx);
      }
    }
    return out;
  }
  const eligible = deck
    .map((c, idx) => (predicate(c) ? idx : -1))
    .filter(idx => idx >= 0);
  return shuffleDeterministic(eligible, rng).slice(0, count);
};

const pickDefaultTraitAndValue = (
  trait: DeckTraitName | undefined,
  value: DeckTraitValue | undefined,
  rng: () => number
): { trait: DeckTraitName; value: DeckTraitValue } => {
  const chosenTrait: DeckTraitName =
    trait ?? DECK_TRAITS[Math.floor(clampRng(rng) * DECK_TRAITS.length)];
  const domain = ALL_TRAIT_VALUES[chosenTrait];
  const chosenValue: DeckTraitValue =
    value !== undefined && domain.includes(value)
      ? value
      : domain[Math.floor(clampRng(rng) * domain.length)];
  return { trait: chosenTrait, value: chosenValue };
};

const buildDiverseDnasForTrait = (
  trait: DeckTraitName,
  value: DeckTraitValue,
  rng: () => number
): CardDna[] => {
  const all: CardDna[] = [];
  for (const shape of DECK_SHAPES) {
    if (trait === 'shape' && shape !== value) continue;
    for (const color of DECK_COLORS) {
      if (trait === 'color' && color !== value) continue;
      for (const number of DECK_NUMBERS) {
        if (trait === 'number' && number !== value) continue;
        for (const shading of DECK_SHADINGS) {
          if (trait === 'shading' && shading !== value) continue;
          all.push({ shape, color, number, shading });
        }
      }
    }
  }
  return shuffleDeterministic(all, rng);
};

/**
 * Pure Shop Craft Action applier supporting all 6 Craft Actions (`remove_5_trait`, `add_6_trait`,
 * `gold_dip`, `glass_coat`, `wild_stamp`, `retrigger_pack`) plus `repaint_8_trait`, `sticky_coat`,
 * `steel_forge`, and all 6 Pop-Off Stamps (`oil_slick`, `powder_seal`, `prism_splitter`,
 * `mirror_stamp`, `time_crystal`, `echo_well`).
 */
export const applyShopCraftAction = (
  deck: readonly LabDeckCard[],
  boardSlots: readonly LabBoardSlot[],
  action: ShopCraftAction,
  rng: () => number,
  targetSlot?: number
): ShopCraftResult => {
  const cost = getShopCraftCost(action);
  let nextDeck = deck.map(cloneDeckCardRecord);
  let nextSlots = boardSlots.map(cloneBoardSlot);
  const affectedCardIds: string[] = [];
  const affectedSlots: number[] = [];
  let nextCardSeq = action.kind === 'add_6_trait' ? (action.nextCardSeq ?? deck.length + 1) : deck.length + 1;

  switch (action.kind) {
    case 'remove_5_trait': {
      const requested = action.count ?? 5;
      const maxRemovable = Math.max(0, nextDeck.length - DECK_MIN_CARDS);
      if (maxRemovable === 0) {
        return {
          deck: nextDeck,
          boardSlots: nextSlots,
          applied: false,
          cost,
          affectedCardIds: [],
          affectedSlots: [],
          warnings: computeDeckWarnings(nextDeck),
          nextCardSeq,
          reason: 'DECK_AT_MIN_SIZE',
        };
      }
      // When neither `trait` nor `value` is specified (e.g. Shop "Trim 5 Cards"), remove up to 5 plain
      // unmodified cards across the entire deck rather than failing on a random depleted trait bucket!
      let candidateIndices: number[];
      if (action.trait === undefined && action.value === undefined) {
        candidateIndices = nextDeck.map((_, idx) => idx);
      } else {
        const { trait, value } = pickDefaultTraitAndValue(action.trait, action.value, rng);
        candidateIndices = nextDeck
          .map((c, idx) => (c[trait] === value ? idx : -1))
          .filter(idx => idx >= 0);
      }
      // Filter strictly to plain unstamped non-trap cards (`cardSuperstarScore === 0`) so upgraded cards are NEVER deleted!
      const plainCandidates = candidateIndices.filter(
        idx => cardSuperstarScore(nextDeck[idx]) === 0 && !nextDeck[idx].isTrapSpike
      );
      const sorted = shuffleDeterministic(plainCandidates, rng);
      const toRemove = new Set(sorted.slice(0, Math.min(requested, maxRemovable)));
      if (toRemove.size === 0) {
        return {
          deck: nextDeck,
          boardSlots: nextSlots,
          applied: false,
          cost,
          affectedCardIds: [],
          affectedSlots: [],
          warnings: computeDeckWarnings(nextDeck),
          nextCardSeq,
          reason: 'NO_MATCHING_CARDS',
        };
      }
      for (const idx of toRemove) affectedCardIds.push(nextDeck[idx].id);
      nextDeck = nextDeck.filter((_, idx) => !toRemove.has(idx));
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: true,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: computeDeckWarnings(nextDeck),
        nextCardSeq,
      };
    }

    case 'add_6_trait': {
      const requested = action.count ?? 6;
      const { trait, value } = pickDefaultTraitAndValue(action.trait, action.value, rng);
      const pool = buildDiverseDnasForTrait(trait, value, rng);
      for (let i = 0; i < requested; i++) {
        // Pick a DNA with this trait value that stays strictly under `MAX_IDENTICAL_DNA_RATIO = 0.40`
        const pickedDna = pool.find(dna => canAddCardWithDna(nextDeck, dna));
        if (!pickedDna) break;
        const newCard: LabDeckCard = {
          id: `deck-craft-${nextCardSeq}`,
          shape: pickedDna.shape,
          color: pickedDna.color,
          number: pickedDna.number,
          shading: pickedDna.shading,
          material: 'paper',
        };
        nextCardSeq += 1;
        nextDeck.push(newCard);
        affectedCardIds.push(newCard.id);
        // Rotate pool so successive additions diversify across other traits
        const idx = pool.indexOf(pickedDna);
        if (idx >= 0) {
          pool.splice(idx, 1);
          pool.push(pickedDna);
        }
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: computeDeckWarnings(nextDeck),
        nextCardSeq,
        ...(affectedCardIds.length === 0 ? { reason: 'MAX_IDENTICAL_DNA_RATIO_EXCEEDED' } : null),
      };
    }

    case 'repaint_8_trait': {
      const requested = action.count ?? 8;
      const trait: DeckTraitName =
        action.trait ?? DECK_TRAITS[Math.floor(clampRng(rng) * DECK_TRAITS.length)];
      const domain = ALL_TRAIT_VALUES[trait];
      let value: DeckTraitValue;
      if (action.value !== undefined && domain.includes(action.value)) {
        value = action.value;
      } else {
        // Exclude any trait value that already covers 100% of the deck (prevents silent dead Buy on mono-color decks!)
        const viableValues = domain.filter(val =>
          nextDeck.some(
            (c, idx) =>
              c[trait] !== val &&
              isDeckCardRepaintEligible(c, trait) &&
              canAddCardWithDna(nextDeck, { ...c, [trait]: val } as CardDna, idx)
          )
        );
        const nonMonoValues = viableValues.length > 0
          ? viableValues
          : domain.filter(val => nextDeck.some(c => c[trait] !== val && isDeckCardRepaintEligible(c, trait)));
        const pool = nonMonoValues.length > 0 ? nonMonoValues : domain;
        value = pool[Math.floor(clampRng(rng) * pool.length)];
      }
      const candidates = shuffleDeterministic(
        nextDeck
          .map((c, idx) => (c[trait] !== value && isDeckCardRepaintEligible(c, trait) ? idx : -1))
          .filter(idx => idx >= 0),
        rng
      );
      for (const idx of candidates) {
        if (affectedCardIds.length >= requested) break;
        const nextDna: CardDna = { ...nextDeck[idx], [trait]: value };
        if (!canAddCardWithDna(nextDeck, nextDna, idx)) continue;
        nextDeck[idx] = { ...nextDeck[idx], [trait]: value } as LabDeckCard;
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: computeDeckWarnings(nextDeck),
        nextCardSeq,
      };
    }

    case 'repaint_8_bolts': {
      const requested = action.count ?? 12;
      const candidates = shuffleDeterministic(
        nextDeck
          .map((c, idx) => (c.shape !== 'squiggle' && isDeckCardBoltForgeEligible(c) ? idx : -1))
          .filter(idx => idx >= 0),
        rng
      );
      for (const idx of candidates) {
        if (affectedCardIds.length >= requested) break;
        const nextDna: CardDna = { ...nextDeck[idx], shape: 'squiggle' };
        if (!canAddCardWithDna(nextDeck, nextDna, idx)) continue;
        nextDeck[idx] = { ...nextDeck[idx], shape: 'squiggle' };
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: computeDeckWarnings(nextDeck),
        nextCardSeq,
      };
    }

    case 'mark_coat': {
      const count = action.count ?? 6;
      const indices = selectCardIndices(
        nextDeck,
        count,
        c => isDeckCardBuffEligible(c) && !c.marked,
        rng,
        action.targetCardIds
      );
      for (const idx of indices) {
        nextDeck[idx] = {
          ...nextDeck[idx],
          marked: true,
        };
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: [],
        nextCardSeq,
      };
    }

    case 'gold_dip': {
      const count = action.count ?? 4;
      const indices = action.targetCardIds && action.targetCardIds.length > 0
        ? selectCardIndices(nextDeck, count, c => c.material !== 'gold' && isDeckCardBuffEligible(c), rng, action.targetCardIds)
        : (() => {
            // Prefer paper cards first so Gold Dip never overwrites paid Glass cards while paper cards remain!
            const paper = selectCardIndices(
              nextDeck,
              count,
              c => (!c.material || c.material === 'paper') && !c.isTrapSpike,
              rng
            );
            if (paper.length >= count) return paper;
            const paperSet = new Set(paper);
            const fallback = selectCardIndices(
              nextDeck,
              count - paper.length,
              c => c.material !== 'gold' && c.material !== 'glass' && isDeckCardBuffEligible(c),
              rng
            ).filter(idx => !paperSet.has(idx));
            return [...paper, ...fallback].slice(0, count);
          })();
      for (const idx of indices) {
        nextDeck[idx] = applyGoldDip(nextDeck[idx]);
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: [],
        nextCardSeq,
      };
    }

    case 'gold_bonus': {
      const count = action.count ?? 1;
      const amount = action.amount ?? 20;
      const indices = selectCardIndices(
        nextDeck,
        count,
        isDeckCardBuffEligible,
        rng,
        action.targetCardIds
      );
      for (const idx of indices) {
        nextDeck[idx] = {
          ...nextDeck[idx],
          bonusMoney: (nextDeck[idx].bonusMoney ?? 0) + amount,
        };
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: [],
        nextCardSeq,
      };
    }

    case 'glass_coat': {
      const count = action.count ?? 6;
      const indices = action.targetCardIds && action.targetCardIds.length > 0
        ? selectCardIndices(nextDeck, count, c => c.material !== 'glass' && isDeckCardBuffEligible(c), rng, action.targetCardIds)
        : (() => {
            // Prefer paper cards first so Glass Coat never overwrites paid Gold cards while paper cards remain!
            const paper = selectCardIndices(
              nextDeck,
              count,
              c => (!c.material || c.material === 'paper') && !c.isTrapSpike,
              rng
            );
            if (paper.length >= count) return paper;
            const paperSet = new Set(paper);
            const fallback = selectCardIndices(
              nextDeck,
              count - paper.length,
              c => c.material !== 'glass' && c.material !== 'gold' && isDeckCardBuffEligible(c),
              rng
            ).filter(idx => !paperSet.has(idx));
            return [...paper, ...fallback].slice(0, count);
          })();
      for (const idx of indices) {
        nextDeck[idx] = applyGlassCoat(nextDeck[idx]);
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: [],
        nextCardSeq,
      };
    }

    case 'sticky_coat': {
      const count = action.count ?? 7;
      const charges = action.charges ?? 2;
      const indices = selectCardIndices(
        nextDeck,
        count,
        c => isDeckCardStickyEligible(c, charges),
        rng,
        action.targetCardIds
      );
      for (const idx of indices) {
        nextDeck[idx] = applyStickyCoat(nextDeck[idx], charges);
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: [],
        nextCardSeq,
      };
    }

    case 'steel_forge': {
      const count = action.count ?? 2;
      const indices = selectCardIndices(
        nextDeck,
        count,
        action.targetCardIds && action.targetCardIds.length > 0
          ? isDeckCardBuffEligible
          : c => isDeckCardBuffEligible(c) && cardSuperstarScore(c) === 0,
        rng,
        action.targetCardIds
      );
      for (const idx of indices) {
        nextDeck[idx] = applySteelForge(nextDeck[idx]);
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: [],
        nextCardSeq,
      };
    }

    case 'wild_stamp': {
      const count = action.count ?? 2;
      const activePool = (action.activeTraits ?? []).filter(
        (t): t is DeckTraitName => t === 'color' || t === 'shape' || t === 'number' || t === 'shading'
      );
      const traitPool = activePool.length > 0 ? activePool : DECK_TRAITS;
      const chosenTrait: DeckTraitName =
        action.trait ?? traitPool[Math.floor(clampRng(rng) * traitPool.length)];
      const indices = selectCardIndices(
        nextDeck,
        count,
        c =>
          isDeckCardBuffEligible(c) &&
          (!c.wildMask || Object.keys(c.wildMask).length === 0 || Boolean(action.targetCardIds?.includes(c.id))),
        rng,
        action.targetCardIds
      );
      for (const idx of indices) {
        nextDeck[idx] = applySingleTraitWild(nextDeck[idx], chosenTrait);
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: [],
        nextCardSeq,
      };
    }

    case 'retrigger_pack': {
      let remaining = action.stamps ?? RETRIGGER_PACK_STAMPS;
      const order: number[] = [];

      if (action.targetCardIds && action.targetCardIds.length > 0) {
        for (const id of action.targetCardIds) {
          const idx = nextDeck.findIndex(c => c.id === id);
          if (idx >= 0 && isDeckCardBuffEligible(nextDeck[idx])) order.push(idx);
        }
      } else {
        // Prefer stamping cards at 0 first, then 1 -> 2 (always enforcing MAX_RETRIGGER_PER_CARD = 2!)
        const zeroIdx = shuffleDeterministic(
          nextDeck
            .map((c, i) => (isDeckCardBuffEligible(c) && (c.retriggerCount ?? 0) === 0 ? i : -1))
            .filter(i => i >= 0),
          rng
        );
        const oneIdx = shuffleDeterministic(
          nextDeck
            .map((c, i) => (isDeckCardBuffEligible(c) && (c.retriggerCount ?? 0) === 1 ? i : -1))
            .filter(i => i >= 0),
          rng
        );
        order.push(...zeroIdx, ...oneIdx);
        // Allow second pass onto formerly-zero cards if deck is tiny and still needs stamps
        for (const idx of zeroIdx) order.push(idx);
      }

      for (const idx of order) {
        if (remaining <= 0) break;
        const res = applyRetriggerStamp(nextDeck[idx], 1);
        if (res.applied > 0) {
          nextDeck[idx] = res.card;
          remaining -= res.applied;
          if (!affectedCardIds.includes(nextDeck[idx].id)) {
            affectedCardIds.push(nextDeck[idx].id);
          }
        }
      }

      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: [],
        nextCardSeq,
        ...(affectedCardIds.length === 0 ? { reason: 'ALL_CARDS_AT_MAX_RETRIGGER' } : null),
      };
    }

    case 'pop_off_stamp': {
      const def = POP_OFF_STAMPS[action.stamp];
      if (action.stamp === 'echo_well') {
        const slotIdx =
          targetSlot !== undefined
            ? targetSlot
            : nextSlots.findIndex(s => !s.dormant && s.stamp !== 'echo_well');
        if (
          slotIdx < 0 ||
          slotIdx >= nextSlots.length ||
          nextSlots[slotIdx]?.dormant ||
          nextSlots[slotIdx]?.stamp === 'echo_well'
        ) {
          return {
            deck: nextDeck,
            boardSlots: nextSlots,
            applied: false,
            cost,
            affectedCardIds: [],
            affectedSlots: [],
            warnings: [],
            nextCardSeq,
            reason: 'INVALID_TARGET_SLOT',
          };
        }
        nextSlots = applyPopOffStampToSlot(nextSlots, slotIdx, 'echo_well');
        affectedSlots.push(slotIdx);
        return {
          deck: nextDeck,
          boardSlots: nextSlots,
          applied: true,
          cost,
          affectedCardIds,
          affectedSlots,
          warnings: [],
          nextCardSeq,
        };
      }

      const count = action.count ?? def.defaultCount;
      const cardStamp = action.stamp;
      const indices = selectCardIndices(
        nextDeck,
        count,
        c => isDeckCardPopOffStampEligible(c, cardStamp),
        rng,
        action.targetCardIds
      );
      for (const idx of indices) {
        nextDeck[idx] = applyPopOffStampToCard(nextDeck[idx], action.stamp);
        affectedCardIds.push(nextDeck[idx].id);
      }
      return {
        deck: nextDeck,
        boardSlots: nextSlots,
        applied: affectedCardIds.length > 0,
        cost,
        affectedCardIds,
        affectedSlots,
        warnings: [],
        nextCardSeq,
      };
    }
  }
};

// ─── Dynamic Live-Grid Board Shrink Rescue & Grow Wake ───────────────────────

export interface ShrinkRelocation {
  fromSlot: number;
  toSlot: number;
  cardId: string;
}

export interface MoltenPowerFlow {
  fromSlot: number;
  toSlot: number;
  amount: number;
}

export interface BoardShrinkRescueResult {
  board: LabBoardCard[];
  boardSlots: LabBoardSlot[];
  /** Full preserved link roster (never deletes dormant links!). */
  boardLinks: BoardConnection[];
  /** Subset of links currently active on `0 .. targetSize - 1`. */
  activeLinks: BoardConnection[];
  /** Subset of links sleeping on dormant outer slots. */
  dormantLinks: BoardConnection[];
  /** Cards removed from shrinking outer slots (for caller to discard). */
  evictedCards: LabBoardCard[];
  /** Critical Orchard / Chest / Trap / Ball / Brain cards rescued onto surviving slots. */
  relocations: ShrinkRelocation[];
  /** 50% Molten Spot Power flowed upward from newly dormant slots (100% if Cairn was outer). */
  moltenPowerFlows: MoltenPowerFlow[];
  /** Updated cairnSlot (stays pinned at `4` inside `0..5` Inner Sanctuary). */
  cairnSlot: number;
  effectiveSize: number;
}

const needsShrinkRescue = (card: LabBoardCard): boolean =>
  isOrchardCard(card) ||
  Boolean(card.isTrapBomb) ||
  Boolean(card.isTrapSpike) ||
  Boolean(card.isBombedChest) ||
  Boolean(card.isCursedChest) ||
  Boolean(card.isGoldenBall) ||
  Boolean(card.isBrainCard) ||
  Boolean(card.isGleam) ||
  Boolean(card.isGleamCard) ||
  Boolean(card.chest) ||
  Boolean(card.bounty);

/**
 * Dynamic Board Shrink Rescue (Master Plan v3 §6.2 & §4.3):
 *  - Clamps `newSize` to `>= INNER_SANCTUARY_SLOTS (6)` so `0..5` (Rows 0–1) NEVER shrink away.
 *  - Keeps `cairnSlot` (default `4`) immutable inside Inner Sanctuary.
 *  - Marks outer slots `>= effectiveSize` as `dormant: true` WITHOUT EVER deleting their upgraded
 *    `power` or `stamp` (`echo_well`, etc.) or `boardLinks`!
 *  - Relocates any Orchard / Chest / Trap / Golden Ball / Brain card from shrinking slots onto
 *    surviving non-critical slots `< effectiveSize`.
 *  - Flows 50% of newly dormant Spot Power upward in the same column (`s - 3` until `< effectiveSize`)
 *    into active slots (100% if Cairn was ever placed on an outer slot).
 */
export const applyBoardShrinkRescue = (
  board: readonly LabBoardCard[],
  boardSlots: readonly LabBoardSlot[],
  boardLinks: readonly BoardConnection[],
  newSize: number,
  cairnSlot = DEFAULT_CAIRN_SLOT
): BoardShrinkRescueResult => {
  const effectiveSize = Math.max(
    Math.min(INNER_SANCTUARY_SLOTS, board.length),
    Math.min(board.length, Math.floor(newSize))
  );

  const totalSlots = Math.max(boardSlots.length, board.length);
  const nextSlots: LabBoardSlot[] = Array.from({ length: totalSlots }, (_, idx) => {
    const existing = boardSlots[idx];
    return existing
      ? cloneBoardSlot(existing)
      : { slotIndex: idx, power: 0, stamp: idx === cairnSlot ? 'cairn' : 'none', dormant: false };
  });

  const workingBoard = board.map(cloneBoardCardRecord);
  const relocations: ShrinkRelocation[] = [];
  const moltenPowerFlows: MoltenPowerFlow[] = [];
  let nextCairnSlot = cairnSlot;

  if (effectiveSize < workingBoard.length) {
    // 1) Relocate critical cards (Orchard / Chest / Trap / Golden Ball / Brain) from shrinking slots
    const usedDest = new Set<number>();

    for (let s = effectiveSize; s < workingBoard.length; s++) {
      const card = workingBoard[s];
      if (!needsShrinkRescue(card)) continue;

      const isProt = isProtectedOrchard(card);
      // Prefer surviving non-critical plain Class M slot (avoiding cairnSlot for Protected Orchard)
      const findDest = (allowCairn: boolean, allowSpecial: boolean): number => {
        for (let d = 0; d < effectiveSize; d++) {
          if (usedDest.has(d)) continue;
          if (!allowCairn && d === nextCairnSlot) continue;
          const destCard = workingBoard[d];
          if (needsShrinkRescue(destCard)) continue;
          if (isCardUnmatchable(destCard)) continue;
          if (!allowSpecial && !isPlainClassMCard(destCard, d, EMPTY_SLOT_SET)) continue;
          return d;
        }
        return -1;
      };

      let dest = findDest(false, false);
      if (dest < 0) dest = findDest(false, true);
      if (dest < 0 && !isProt) dest = findDest(true, false);
      if (dest < 0) dest = findDest(true, true);

      if (dest >= 0) {
        const displaced = workingBoard[dest];
        workingBoard[dest] = card;
        workingBoard[s] = displaced;
        usedDest.add(dest);
        relocations.push({ fromSlot: s, toSlot: dest, cardId: card.id });
      }
    }

    // 2) Put newly hidden outer slots dormant (NEVER deleting power/stamps!) and flow 50% Molten Power upward!
    for (let s = effectiveSize; s < workingBoard.length; s++) {
      const slot = nextSlots[s];
      const wasActive = !slot.dormant;
      if (wasActive && slot.power > 0) {
        let upward = s - LAB_DECK_GRID_COLS;
        while (upward >= effectiveSize) upward -= LAB_DECK_GRID_COLS;
        if (upward < 0) upward = s % effectiveSize;

        const isOuterCairn = s === nextCairnSlot;
        const flowAmount = isOuterCairn ? slot.power : Math.floor(slot.power * 0.5);
        if (flowAmount > 0) {
          nextSlots[upward] = {
            ...nextSlots[upward],
            power: nextSlots[upward].power + flowAmount,
          };
          // Deduct flowed power from the newly dormant slot so grow->shrink cycles never clone power!
          nextSlots[s] = {
            ...nextSlots[s],
            power: Math.max(0, nextSlots[s].power - flowAmount),
          };
          moltenPowerFlows.push({ fromSlot: s, toSlot: upward, amount: flowAmount });
        }
        if (isOuterCairn) {
          nextCairnSlot = upward;
        }
      }
      nextSlots[s] = { ...nextSlots[s], dormant: true };
    }
  }

  // Ensure active slots `< effectiveSize` (including Inner Sanctuary 0..5) are awake, and outer slots remain dormant
  for (let i = 0; i < nextSlots.length; i++) {
    nextSlots[i] = { ...nextSlots[i], dormant: i >= effectiveSize };
  }

  const nextBoard = workingBoard.slice(0, effectiveSize);
  const evictedCards = workingBoard.slice(effectiveSize);
  const preservedLinks = boardLinks.map(l => ({ ...l }));
  const activeLinks = preservedLinks.filter(
    l => l.positionA < effectiveSize && l.positionB < effectiveSize
  );
  const dormantLinks = preservedLinks.filter(
    l => l.positionA >= effectiveSize || l.positionB >= effectiveSize
  );

  return {
    board: nextBoard,
    boardSlots: nextSlots,
    boardLinks: preservedLinks,
    activeLinks,
    dormantLinks,
    evictedCards,
    relocations,
    moltenPowerFlows,
    cairnSlot: nextCairnSlot,
    effectiveSize,
  };
};

/** Wakes dormant outer slots and links back up when a shrunk board grows back! */
export const applyBoardGrowWake = (
  boardSlots: readonly LabBoardSlot[],
  boardLinks: readonly BoardConnection[],
  newSize: number
): {
  boardSlots: LabBoardSlot[];
  activeLinks: BoardConnection[];
  dormantLinks: BoardConnection[];
} => {
  const effectiveSize = Math.max(INNER_SANCTUARY_SLOTS, Math.min(MAX_BOARD_SLOTS, Math.floor(newSize)));
  const totalSlots = Math.max(boardSlots.length, effectiveSize);
  const nextSlots: LabBoardSlot[] = Array.from({ length: totalSlots }, (_, idx) => {
    const existing = boardSlots[idx];
    return existing
      ? { ...existing, dormant: idx >= effectiveSize }
      : { slotIndex: idx, power: 0, stamp: 'none', dormant: idx >= effectiveSize };
  });
  const preservedLinks = boardLinks.map(l => ({ ...l }));
  return {
    boardSlots: nextSlots,
    activeLinks: preservedLinks.filter(l => l.positionA < effectiveSize && l.positionB < effectiveSize),
    dormantLinks: preservedLinks.filter(l => l.positionA >= effectiveSize || l.positionB >= effectiveSize),
  };
};

// Re-export stamp list constant for tests / UI inspection
export const ALL_LAB_CARD_STAMPS = ALL_CARD_STAMPS;
