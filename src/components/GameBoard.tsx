import React, { memo, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Line, Path, Polygon } from 'react-native-svg';
import type { AttributeName, BoardConnection, Card as CardType } from '@/types';
import type { BoardSlotStamp, CardStamp, WildTraitMask } from '@/lab/types';
import { isCardUnmatchable, isValidLabSetWithWilds } from '@/lab/deckEngine';
import Card, { isCardSticky, type VisualCard } from './Card';
import { CardBack } from './CardBack';
import { COMPACT_CARD_H, matTabLayout } from './cardBadges';
import { CardCellProvider } from './cardCell';
import { CARD_MARKS, type MarkLook, SPOT_MARK_ORDER, SPOT_MARKS, SPOT_STAMPS, STAMP_MARK, type SpotMarkId } from './cardMarks';
import CardMotion, { CARD_MOTION } from './CardMotion';
import { BoardLinkTethers, getReachableWithinHops } from './BoardLinkTethers';
import Icon, { type IconName } from './Icon';
import { getLinkedDestructionPositions } from '@/utils/connectionUtils';
import { recordComponentRender } from '@/utils/perfWatchdog';
import { isValidCombination } from '@/utils/gameUtils';
import { PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { STAGGER } from '@/utils/motion';
import { triggerHaptic } from '@/utils/haptics';
import { playLinkBurst, playSelect, playSound } from '@/utils/sounds';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';

function useSyncedState<T>(initial: T) {
  const [value, setValue] = useState<T>(initial);
  const ref = useRef<T>(value);
  const setSync = useCallback((updater: T | ((prev: T) => T)) => {
    const next = typeof updater === 'function' ? (updater as (p: T) => T)(ref.current) : updater;
    ref.current = next;
    setValue(next);
  }, []);
  return [value, ref, setSync] as const;
}

/** Permanent or active stamp rendered on a board slot's Top Mat Tab (never crowding card interiors). */
export type BoardMatStamp = BoardSlotStamp | Exclude<CardStamp, 'sticky' | 'retrigger'>;

export interface GameBoardProps {
  cards: VisualCard[];
  columns: number;
  activeAttributes: AttributeName[];
  isPlayerTurn?: boolean;
  onMatch?: (trio: CardType[]) => void;
  /** The moment a Match is found, before `onMatch`. */
  onMatchStart?: () => void;
  onInvalidSelection?: (trio: CardType[]) => void;
  /** Every change of what is picked, also when it is put down again. */
  onSelectionChange?: (picked: readonly CardType[]) => void;
  connections?: BoardConnection[];
  /** Hop limit for Link previews & tap consumption (`1` base/B, `2` Neural Web Evo A; defaults to full connected component). */
  linkMaxHops?: number;
  /** Armed Crimson Dare lethal trap on the board (gives instant-KO traps distinct Guillotine / Clockwork visuals). */
  lethalTrap?: { slot: number; cardId?: string; kind: 'guillotine_crown' | 'clockwork_snare' } | null;
  hintCardIds?: readonly string[];
  /** The board as a picture: these cards are shown as picked, and a tap does nothing. */
  picked?: readonly string[];
  /** Missed cards stay in sight while somebody explains them. */
  keepMissed?: boolean;
  /** The clock stands still: every card shows its back. */
  faceDown?: boolean;
  /** Filled in by the board: picks the card on a spot, as a tap does. For the keyboard. */
  tapRef?: React.MutableRefObject<((slot: number) => void) | null>;
  slotRef?: (index: number) => (node: View | null) => void;
  onSlotLayout?: () => void;
  /** Permanent per-slot Spot Power rendered on the Board-Slot Top Mat Tab (0..17). */
  slotPower?: readonly number[];
  /** Permanent/active per-slot stamps (`echo_well`, `cairn`, `oil`, `powder`, `prism`, `mirror`, `time_crystal`). */
  slotStamps?: readonly (BoardMatStamp | null | undefined)[];
  /** Cairn Turtle pinned sanctuary slot (e.g. `4`), shown with calm crown/stone mat emblem. */
  cairnSlot?: number | null;
  /** Slots currently coated in Oil Slick (Ember Tiger / Oil Canister). */
  oiledSlots?: readonly number[];
  /** Live Bomb / Lethal Trap countdown seconds keyed by board slot index. */
  bombCountdowns?: Readonly<Record<number, number>>;
  /** Optional Gleam Warm-Up glowing bonus slot index (steady calm cue, never strobing). */
  gleamSlot?: number | null;
  /** The middle spot, for somebody whose item is about it. */
  hotSlot?: number | null;
  /** The spots of the last Match, for an item that wants the same spot again. */
  againSlots?: readonly number[];
  /** The spots used so far, for a bingo card. */
  usedSlots?: readonly number[];
  /** Point out the strongest spot, for an item that is about it. */
  showBestSpot?: boolean;
  /** How many Matches a Bonsai has to be left alone. */
  treeSets?: number;
  /** Stored damage per Match inside a Golden Egg (Golden Motherlode Evo B = 110). */
  eggStoredStep?: number;
  /** Calm Left ↔ Right mirror seam underlay behind the board for Monkey (`mirrorBoard`). */
  mirrorSeamActive?: boolean;
  /**
   * Interactive Slot Picker Mode (e.g., `LabBoardForgeModal` reusing the real `GameBoard`):
   * when provided alongside `onSelectSlot`, tapping any slot in `selectableSlots` immediately invokes
   * `onSelectSlot(slotIndex)` instead of accumulating a 3-card Match.
   */
  selectableSlots?: readonly number[] | ReadonlySet<number>;
  /** Highlighted slot index while in Interactive Slot Picker Mode. */
  selectedSlotIndex?: number | null;
  /** Called immediately when a slot in `selectableSlots` is tapped in Slot Picker Mode. */
  onSelectSlot?: (slotIndex: number) => void;
}

const NO_LINKS: BoardConnection[] = [];
const NO_HINTS: readonly string[] = [];

const GRID_PAD_X = 9;
const GRID_PAD_TOP = 7;
const GRID_PAD_BOTTOM = 9;
const GRID_GAP = 9;

/** How a spot with this stamp looks. A stamp that lies on a card has the picture of the card's own badge. */
const matLook = (stamp: Exclude<BoardMatStamp, 'none'>): MarkLook & { label: string } => {
  if (stamp === 'cairn' || stamp === 'echo_well') return SPOT_STAMPS[stamp];
  const mark = CARD_MARKS[STAMP_MARK[stamp]];
  return { ...mark, label: mark.name };
};

const isExtendedTrio = (trio: readonly VisualCard[]): boolean =>
  trio.some(
    c =>
      Boolean(c.wildMask) ||
      Boolean(c.phantomWildOverlay) ||
      c.material === 'steel' ||
      Boolean(c.isCrystalLocked) ||
      Boolean(c.locked) ||
      (c.frozen ?? 0) > 0,
  );

const isTrioValidSet = (trio: readonly VisualCard[], activeAttributes: readonly AttributeName[]): boolean => {
  if (trio.length !== 3) return false;
  if (isExtendedTrio(trio)) return isValidLabSetWithWilds(trio, activeAttributes);
  return isValidCombination(trio as CardType[], activeAttributes as AttributeName[]).isValid;
};

// ─── Calm Board-Slot Mat Tab (Spot Power + Slot Stamp / Cairn Emblem) ───────

const BoardSlotMatTab: React.FC<{
  slotIndex: number;
  power: number;
  stamp: BoardMatStamp;
  isCairn: boolean;
  isHot: boolean;
  isAgain: boolean;
  isBest: boolean;
  isUsed: boolean;
  compact: boolean;
  textScale: number;
}> = memo(function BoardSlotMatTab({ slotIndex, power, stamp, isCairn, isHot, isAgain, isBest, isUsed, compact, textScale }) {
  const effectiveStamp: BoardMatStamp = isCairn && stamp === 'none' ? 'cairn' : stamp;
  const roundedPower = Math.round(power);
  const on: Readonly<Record<SpotMarkId, boolean>> = { hot: isHot, again: isAgain, best: isBest, used: isUsed };
  const marks = SPOT_MARK_ORDER.filter(id => on[id]);
  if (roundedPower <= 0 && effectiveStamp === 'none' && marks.length === 0) return null;

  const geom = matTabLayout({ compact, textScale });
  const meta = effectiveStamp !== 'none' ? matLook(effectiveStamp) : null;
  const lead = marks[0] ? SPOT_MARKS[marks[0]] : null;
  // Stone-slate weak spot tab vs royal-purple strong spot tab — both visually distinct from warm-orange Card Power pills!
  const strong = { bg: '#EDE9FE', border: '#6D28D9', ink: '#4C1D95' }, weak = { bg: '#EFECE6', border: '#78716C', ink: '#44403C' };
  const { bg, border, ink } = meta ?? lead ?? (roundedPower >= 15 ? strong : weak);
  // Avoid double-icon clutter on tiny tabs when `again` or `best` (stone cairn) leads a powered spot.
  const icon: IconName | null = meta ? meta.icon : roundedPower > 0 && !isAgain && !isBest ? 'lorc/anvil' : null;
  const iconSize = compact ? 9 : 10;
  // The anvil of a hot spot is the anvil of its number: once is enough.
  const pictures = marks.filter(id => id !== 'used' && !(id === 'hot' && icon === 'lorc/anvil'));

  let textLabel = '';
  if (meta && roundedPower > 0) {
    textLabel = effectiveStamp === 'cairn' ? `+${roundedPower}` : compact ? `${meta.label} +${roundedPower}` : `${meta.label} · +${roundedPower}`;
  } else if (meta) {
    textLabel = meta.label;
  } else if (roundedPower > 0) {
    // Its number comes first: on a low card with more to show, the color alone says that it is hot.
    textLabel = isHot && !(compact && marks.length > 1) ? `${SPOT_MARKS.hot.label} +${roundedPower}` : `+${roundedPower}`;
  } else {
    textLabel = lead?.label ?? '';
  }

  return (
    <View
      testID={`board-slot-mat-tab-${slotIndex}`}
      pointerEvents="none"
      style={[
        styles.matTab,
        {
          top: geom.top,
          height: geom.height,
          backgroundColor: bg,
          borderColor: border,
        },
      ]}
    >
      {isUsed && <View testID={`board-slot-used-${slotIndex}`} style={styles.usedDot} />}
      {pictures.map(id => (
        <View key={id} testID={`board-slot-${id}-${slotIndex}`}>
          <Icon name={SPOT_MARKS[id].icon} size={iconSize + 1} color={SPOT_MARKS[id].ink} noShadow />
        </View>
      ))}
      {isCairn && effectiveStamp !== 'cairn' && (
        <View testID={`board-slot-cairn-${slotIndex}`}>
          <Icon name="delapouite/keystone-crown" size={iconSize} color="#78350F" noShadow />
        </View>
      )}
      {icon && (
        <View testID={isCairn && effectiveStamp === 'cairn' ? `board-slot-cairn-${slotIndex}` : undefined}>
          <Icon name={icon} size={iconSize} color={ink} noShadow />
        </View>
      )}
      {textLabel !== '' && (
        <Text
          style={[
            styles.matTabText,
            { color: ink, fontSize: scaleText(compact ? 9.5 : 10.5, textScale) },
          ]}
          numberOfLines={1}
        >
          {textLabel}
        </Text>
      )}
    </View>
  );
});

// ─── Calm Monkey Left ↔ Right Mirror Seam Underlay (Zero Pulsing!) ──────────

const BoardMirrorSeam: React.FC<{
  gridW: number;
  gridH: number;
  rowCount: number;
  columns: number;
  selectedSlots: ReadonlySet<number>;
}> = memo(function BoardMirrorSeam({ gridW, gridH, rowCount, columns, selectedSlots }) {
  if (gridW <= 24 || gridH <= 24 || rowCount <= 0 || columns < 2) return null;

  const cellW = (gridW - GRID_PAD_X * 2 - (columns - 1) * GRID_GAP) / columns;
  const cellH = (gridH - GRID_PAD_TOP - GRID_PAD_BOTTOM - (rowCount - 1) * GRID_GAP) / rowCount;
  if (cellW <= 4 || cellH <= 4) return null;

  const topY = GRID_PAD_TOP + 2;
  const bottomY = gridH - GRID_PAD_BOTTOM - 2;
  const seamStroke = 'rgba(109, 40, 217, 0.30)';
  const activeStroke = 'rgba(109, 40, 217, 0.72)';

  const seamXs =
    columns === 3
      ? [
          GRID_PAD_X + cellW + GRID_GAP * 0.5,
          GRID_PAD_X + cellW * 2 + GRID_GAP * 1.5,
        ]
      : [gridW * 0.5];

  const centerX = gridW * 0.5;
  const rowIndices = Array.from({ length: rowCount }, (_, r) => r);

  return (
    <Svg testID="board-mirror-seam" pointerEvents="none" width={gridW} height={gridH} style={styles.mirrorSeamUnderlay}>
      {seamXs.map((sx, idx) => (
        <Line
          key={`seam-${idx}`}
          x1={sx}
          y1={topY}
          x2={sx}
          y2={bottomY}
          stroke={seamStroke}
          strokeWidth={1.6}
          strokeDasharray="4,4"
          strokeLinecap="round"
        />
      ))}
      <Polygon
        points={`${centerX},${Math.max(1, GRID_PAD_TOP - 4)} ${centerX + 4},${GRID_PAD_TOP} ${centerX},${GRID_PAD_TOP + 4} ${centerX - 4},${GRID_PAD_TOP}`}
        fill="rgba(109, 40, 217, 0.42)"
      />
      {rowIndices.map(r => {
        const leftSlot = r * columns;
        const rightSlot = r * columns + (columns - 1);
        const isRowActive = selectedSlots.has(leftSlot) || selectedSlots.has(rightSlot);
        const cy = GRID_PAD_TOP + r * (cellH + GRID_GAP) + cellH * 0.5;
        const leftCx = GRID_PAD_X + cellW * 0.5;
        const rightCx = GRID_PAD_X + (columns - 1) * (cellW + GRID_GAP) + cellW * 0.5;
        return (
          <Path
            key={`mirror-row-${r}`}
            d={`M ${leftCx.toFixed(1)} ${cy.toFixed(1)} L ${rightCx.toFixed(1)} ${cy.toFixed(1)}`}
            fill="none"
            stroke={isRowActive ? activeStroke : 'rgba(109, 40, 217, 0.14)'}
            strokeWidth={isRowActive ? 3.2 : 1.4}
            strokeDasharray={isRowActive ? '6,4' : '3,5'}
            strokeLinecap="round"
          />
        );
      })}
    </Svg>
  );
});

/** Filter a card's single-trait wild mask to active board traits so 2T boards never draw dead wild traits. */
const activeWildMaskOf = (card: VisualCard, activeSet: ReadonlySet<AttributeName>): WildTraitMask | undefined => {
  const mask = card.wildMask;
  if (!mask) return undefined;
  let hasInactive = false;
  const out: WildTraitMask = {};
  let hasActive = false;
  for (const key of ['color', 'shape', 'number', 'shading'] as const) {
    if (!mask[key]) continue;
    if (activeSet.has(key)) {
      out[key] = true;
      hasActive = true;
    } else {
      hasInactive = true;
    }
  }
  if (!hasInactive) return undefined;
  return hasActive ? out : {};
};

/** The cards you play with: picking three, telling a Match from a miss, and dealing new cards in. What a Match does is the engine's job. */
const GameBoard: React.FC<GameBoardProps> = ({
  cards, columns: cols, activeAttributes, isPlayerTurn = true, onMatch, onMatchStart, onInvalidSelection, onSelectionChange,
  connections = NO_LINKS, linkMaxHops, lethalTrap = null, hintCardIds = NO_HINTS, picked, keepMissed = false, faceDown = false, tapRef, slotRef, onSlotLayout,
  slotPower, slotStamps, cairnSlot = null, oiledSlots, bombCountdowns, gleamSlot = null, mirrorSeamActive = false,
  hotSlot = null, againSlots, usedSlots, showBestSpot = false, treeSets, eggStoredStep,
  selectableSlots, selectedSlotIndex = null, onSelectSlot,
}) => {
  recordComponentRender('GameBoard');
  const textScale = useTextScale();

  const isSlotPickerMode = selectableSlots !== undefined && Boolean(onSelectSlot);
  const selectableSlotSet = useMemo<ReadonlySet<number> | null>(() => {
    if (selectableSlots === undefined) return null;
    return selectableSlots instanceof Set ? selectableSlots : new Set(selectableSlots);
  }, [selectableSlots]);
  const oiledSlotSet = useMemo<ReadonlySet<number> | null>(
    () => (oiledSlots && oiledSlots.length > 0 ? new Set(oiledSlots) : null),
    [oiledSlots],
  );

  const [tappedCards, selectedCardsRef, setSelectedCardsSync] = useSyncedState<VisualCard[]>([]);
  const selectedCards = useMemo(() => (picked ? cards.filter(c => picked.includes(c.id)) : tappedCards), [picked, cards, tappedCards]);
  useEffect(() => { onSelectionChange?.(selectedCards); }, [onSelectionChange, selectedCards]);
  /** Cards of a Match already played, until the engine deals over them: they cannot be picked again. */
  const playedIdsRef = useRef<Set<string>>(new Set());

  const [missedCardIds, setMissedCardIds] = useState<string[]>([]);
  const missTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markMissed = useCallback((ids: string[]) => {
    setMissedCardIds(ids);
    if (missTimerRef.current) clearTimeout(missTimerRef.current);
    missTimerRef.current = setTimeout(() => {
      missTimerRef.current = null;
      setMissedCardIds(prev => (prev === ids ? [] : prev));
    }, CARD_MOTION.missHoldMs);
  }, []);

  const pendingConfirmRef = useRef<{ timer: ReturnType<typeof setTimeout>; cards: VisualCard[] } | null>(null);
  const invalidDeselectTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const invalidTrioIdsRef = useRef<Set<string> | null>(null);
  const isPlayerTurnRef = useRef(isPlayerTurn); isPlayerTurnRef.current = isPlayerTurn;
  const cardsRef = useRef(cards); cardsRef.current = cards;
  const onSelectSlotRef = useRef(onSelectSlot); onSelectSlotRef.current = onSelectSlot;
  const selectableSlotSetRef = useRef(selectableSlotSet); selectableSlotSetRef.current = selectableSlotSet;

  const spaciousSingleBoard = !activeAttributes.includes('number');
  const rows: VisualCard[][] = [];
  for (let i = 0; i < cards.length; i += cols) rows.push(cards.slice(i, i + cols));

  const seenCardIdsRef = useRef<Set<string> | null>(null);
  const dealDelays = useMemo(() => {
    const seen = seenCardIdsRef.current;
    const fresh = cards.map((c, i) => ({ id: c.id, d: Math.floor(i / cols) + (i % cols) })).filter(c => !seen || !seen.has(c.id));
    const diags = [...new Set(fresh.map(c => c.d))].sort((a, b) => a - b);
    const gap = diags.length > 1 ? Math.min(STAGGER.card, CARD_MOTION.dealSweepMs / (diags.length - 1)) : 0;
    return new Map(fresh.map(c => [c.id, Math.round(diags.indexOf(c.d) * gap)]));
  }, [cards, cols]);
  useEffect(() => { seenCardIdsRef.current = new Set(cards.map(c => c.id)); }, [cards]);

  useEffect(() => {
    const liveById = new Map(cards.map(c => [c.id, c]));
    playedIdsRef.current = new Set();
    if (pendingConfirmRef.current) {
      const refreshed = pendingConfirmRef.current.cards
        .map(c => liveById.get(c.id))
        .filter((c): c is VisualCard => c !== undefined && !isCardUnmatchable(c));
      if (refreshed.length !== 3) { clearTimeout(pendingConfirmRef.current.timer); pendingConfirmRef.current = null; }
      else pendingConfirmRef.current = { ...pendingConfirmRef.current, cards: refreshed };
    }
    setSelectedCardsSync(prev => {
      const next = prev
        .map(c => liveById.get(c.id))
        .filter((c): c is VisualCard => c !== undefined && !isCardUnmatchable(c));
      return next.length === prev.length && next.every((c, i) => c === prev[i]) ? prev : next;
    });
  }, [cards, setSelectedCardsSync]);

  useEffect(() => {
    isPlayerTurnRef.current = isPlayerTurn;
    if (isPlayerTurn) return;
    let clearIds: Set<string> | null = null;
    if (pendingConfirmRef.current) {
      clearTimeout(pendingConfirmRef.current.timer);
      clearIds = new Set(pendingConfirmRef.current.cards.map(c => c.id));
      pendingConfirmRef.current = null;
    }
    if (invalidTrioIdsRef.current) {
      const inv = invalidTrioIdsRef.current;
      invalidTrioIdsRef.current = null;
      clearIds = clearIds ? new Set([...clearIds, ...inv]) : inv;
    }
    invalidDeselectTimersRef.current.forEach(clearTimeout);
    invalidDeselectTimersRef.current.clear();
    if (clearIds && clearIds.size > 0) {
      const idsToDrop = clearIds;
      setSelectedCardsSync(prev => {
        const next = prev.filter(c => !idsToDrop.has(c.id));
        return next.length === prev.length ? prev : next;
      });
    }
  }, [isPlayerTurn, setSelectedCardsSync]);

  useEffect(() => {
    const inv = invalidDeselectTimersRef.current;
    return () => {
      if (pendingConfirmRef.current) { clearTimeout(pendingConfirmRef.current.timer); pendingConfirmRef.current = null; }
      if (missTimerRef.current) { clearTimeout(missTimerRef.current); missTimerRef.current = null; }
      inv.forEach(clearTimeout); inv.clear();
    };
  }, []);

  const commitThreeCards = (picked: VisualCard[]): { valid: boolean; consumedIds: Set<string> } => {
    if (!isPlayerTurnRef.current) return { valid: false, consumedIds: new Set() };
    const board = cardsRef.current;
    const trio = picked
      .map(c => board.find(b => b.id === c.id))
      .filter((c): c is VisualCard => c !== undefined && !isCardUnmatchable(c));
    if (trio.length !== 3) {
      setSelectedCardsSync(trio);
      return { valid: false, consumedIds: new Set() };
    }
    const trioIds = new Set(trio.map(c => c.id));

    if (isTrioValidSet(trio, activeAttributes)) {
      onMatchStart?.();
      playSound('matchValid');
      const trioSlots = trio.map(c => board.findIndex(b => b.id === c.id)).filter(i => i >= 0);
      const linked = linkMaxHops !== undefined
        ? [...getReachableWithinHops(connections, trioSlots, linkMaxHops).reachableSlots]
            .map(pos => board[pos])
            .filter((c): c is VisualCard => Boolean(c) && !trioIds.has(c.id))
        : (() => {
            const visited = new Set<number>();
            return trioSlots
              .flatMap(pos => getLinkedDestructionPositions(connections, pos, visited))
              .map(pos => board[pos])
              .filter((c): c is VisualCard => Boolean(c) && !trioIds.has(c.id));
          })();
      if (linked.length > 0) playLinkBurst(linked.length);
      const consumedIds = new Set([...trio, ...linked].filter(c => !isCardSticky(c)).map(c => c.id));
      consumedIds.forEach(id => playedIdsRef.current.add(id));
      setSelectedCardsSync(prev => prev.filter(c => !trioIds.has(c.id)));
      onMatch?.(trio);
      return { valid: true, consumedIds };
    }

    markMissed(trio.map(c => c.id));
    invalidTrioIdsRef.current = trioIds;
    triggerHaptic('error');
    playSound('matchInvalid');
    onInvalidSelection?.(trio);
    const deselectTimer = setTimeout(() => {
      invalidDeselectTimersRef.current.delete(deselectTimer);
      if (invalidTrioIdsRef.current === trioIds) invalidTrioIdsRef.current = null;
      setSelectedCardsSync(prev => prev.filter(c => !trioIds.has(c.id)));
    }, CARD_MOTION.missHoldMs);
    invalidDeselectTimersRef.current.add(deselectTimer);
    return { valid: false, consumedIds: new Set() };
  };
  const commitThreeCardsRef = useRef(commitThreeCards);
  commitThreeCardsRef.current = commitThreeCards;

  const handleCardClick = (clickedCard: CardType) => {
    const card = cards.find(c => c.id === clickedCard.id) ?? (clickedCard as VisualCard);
    if (picked || !isPlayerTurn || playedIdsRef.current.has(card.id)) return;
    if (isCardUnmatchable(card)) return;

    if (pendingConfirmRef.current) {
      const pending = pendingConfirmRef.current;
      clearTimeout(pending.timer);
      pendingConfirmRef.current = null;
      if (pending.cards.some(c => c.id === card.id)) {
        setSelectedCardsSync(pending.cards.filter(c => c.id !== card.id));
        playSelect(0);
        return;
      }
      const { valid, consumedIds } = commitThreeCards(pending.cards);
      if (!valid) return;
      if (consumedIds.has(card.id)) { setSelectedCardsSync([]); return; }
      playSelect(1);
      setSelectedCardsSync([card]);
      return;
    }

    if (invalidTrioIdsRef.current) {
      invalidTrioIdsRef.current = null;
      invalidDeselectTimersRef.current.forEach(clearTimeout);
      invalidDeselectTimersRef.current.clear();
      if (missTimerRef.current) { clearTimeout(missTimerRef.current); missTimerRef.current = null; }
      setMissedCardIds([]);
      playSelect(1);
      setSelectedCardsSync([card]);
      return;
    }

    const currentSelected = selectedCardsRef.current;
    if (currentSelected.some(c => c.id === card.id)) {
      setSelectedCardsSync(currentSelected.filter(c => c.id !== card.id));
      playSelect(0);
      return;
    }

    const nextCount = Math.min(3, currentSelected.length + 1);
    playSelect(nextCount);
    let newSelectedCards: VisualCard[];
    if (currentSelected.length === 3) {
      newSelectedCards = [...currentSelected.slice(1), card];
    } else {
      newSelectedCards = [...currentSelected, card];
    }
    setSelectedCardsSync(newSelectedCards);

    if (newSelectedCards.length === 3) {
      const trio = newSelectedCards;
      const timer = setTimeout(() => {
        if (pendingConfirmRef.current?.timer === timer) pendingConfirmRef.current = null;
        commitThreeCardsRef.current(trio);
      }, CARD_MOTION.confirmMs);
      pendingConfirmRef.current = { timer, cards: trio };
    }
  };

  const handleCardClickRef = useRef(handleCardClick);
  handleCardClickRef.current = handleCardClick;
  const stableHandleCardClick = useCallback((card: CardType) => { handleCardClickRef.current(card); }, []);
  useEffect(() => {
    if (!tapRef) return;
    tapRef.current = slot => { const card = cardsRef.current[slot]; if (card) handleCardClickRef.current(card); };
    return () => { tapRef.current = null; };
  }, [tapRef]);

  const stableHandleSlotSelect = useCallback((slotIndex: number) => {
    if (!selectableSlotSetRef.current?.has(slotIndex)) return;
    playSelect(1);
    onSelectSlotRef.current?.(slotIndex);
  }, []);

  const [gridDims, setGridDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const handleGridLayout = useCallback((e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    setGridDims(prev => (Math.abs(prev.w - width) < 0.5 && Math.abs(prev.h - height) < 0.5 ? prev : { w: width, h: height }));
  }, []);
  const rowCount = Math.max(1, rows.length);
  const hasMeasuredGrid = gridDims.w > 24 && gridDims.h > 24;
  const cellW = hasMeasuredGrid ? (gridDims.w - GRID_PAD_X * 2 - (cols - 1) * GRID_GAP) / cols : 0;
  const cellH = hasMeasuredGrid ? (gridDims.h - (GRID_PAD_TOP + GRID_PAD_BOTTOM) - (rowCount - 1) * GRID_GAP) / rowCount : 0;
  const isCompactBoard = cellH > 0 && cellH < COMPACT_CARD_H;

  const { selectedSlots, connectedSlots } = useMemo(() => {
    const sel = isSlotPickerMode
      ? new Set(selectedSlotIndex !== null && selectedSlotIndex >= 0 ? [selectedSlotIndex] : [])
      : new Set(selectedCards.map(sc => cards.findIndex(c => c.id === sc.id)).filter(i => i >= 0));
    return {
      selectedSlots: sel,
      connectedSlots: new Set(connections.flatMap(c => [c.positionA, c.positionB])),
    };
  }, [connections, cards, selectedCards, isSlotPickerMode, selectedSlotIndex]);

  const activeAttrSet = useMemo(() => new Set<AttributeName>(activeAttributes), [activeAttributes]);
  const bestPower = showBestSpot ? Math.max(0, ...(slotPower ?? []).slice(0, cards.length)) : 0;
  const hasAnyMatTab = Boolean(slotPower || slotStamps || cairnSlot !== null || hotSlot !== null || againSlots?.length || usedSlots?.length || (oiledSlots && oiledSlots.length > 0));

  return (
    <CardCellProvider w={cellW} h={cellH}>
      <View testID="game-board" nativeID="gameboard-container" style={styles.container}>
        <View nativeID="gameboard-grid" style={styles.board} onLayout={handleGridLayout}>
          {mirrorSeamActive && hasMeasuredGrid && (
            <BoardMirrorSeam
              gridW={gridDims.w}
              gridH={gridDims.h}
              rowCount={rowCount}
              columns={cols}
              selectedSlots={selectedSlots}
            />
          )}
          {connections.length > 0 && hasMeasuredGrid && (
            <BoardLinkTethers
              connections={connections}
              cards={cards}
              selectedSlots={selectedSlots}
              maxHops={linkMaxHops}
              gridW={gridDims.w}
              gridH={gridDims.h}
              rowCount={rowCount}
              columns={cols}
            />
          )}
          {rows.map((row, rowIndex) => (
            <View key={rowIndex} nativeID={`card-row-${rowIndex}`} testID={`card-row-${rowIndex}`} style={styles.row}>
              {row.map((card, colIndex) => {
                const boardIndex = rowIndex * cols + colIndex;
                const slotPwr = slotPower?.[boardIndex] ?? 0;
                const isSlotOiled = Boolean(oiledSlotSet?.has(boardIndex));
                // Oil that lies on the card has its badge there. Only a spot that is oily under a clean card says so itself.
                const rawStamp: BoardMatStamp = slotStamps?.[boardIndex] ?? (isSlotOiled && !card.stamps?.includes('oil') ? 'oil' : 'none');
                const isCairn = cairnSlot === boardIndex;
                const isSlotSelectable = Boolean(selectableSlotSet?.has(boardIndex));
                const isSlotSelected = isSlotPickerMode
                  ? selectedSlotIndex === boardIndex
                  : selectedCards.some(c => c.id === card.id);
                const bombSec = bombCountdowns && Object.prototype.hasOwnProperty.call(bombCountdowns, boardIndex)
                  ? bombCountdowns[boardIndex]
                  : undefined;
                const slotLethalKind =
                  card.lethalTrapKind ??
                  (lethalTrap &&
                  card.isTrapBomb &&
                  !card.isBombedChest &&
                  (lethalTrap.slot === boardIndex || (lethalTrap.cardId !== undefined && lethalTrap.cardId === card.id))
                    ? lethalTrap.kind
                    : null);
                const filteredWildMask = activeWildMaskOf(card, activeAttrSet);

                return (
                  <View key={`${rowIndex}-${colIndex}`} ref={slotRef?.(boardIndex)} collapsable={false} onLayout={onSlotLayout}
                    nativeID={`card-slot-${rowIndex}-${colIndex}`} testID={`card-slot-${rowIndex}-${colIndex}`} style={styles.cardWrapper}>
                    {isSlotPickerMode && isSlotSelectable && (
                      <View testID={`board-slot-picker-target-${boardIndex}`} pointerEvents="none" style={styles.slotPickerTargetMat} />
                    )}
                    {hasAnyMatTab && (
                      <BoardSlotMatTab
                        slotIndex={boardIndex}
                        power={slotPwr}
                        stamp={rawStamp}
                        isCairn={isCairn}
                        isHot={hotSlot === boardIndex}
                        isAgain={Boolean(againSlots?.includes(boardIndex))}
                        isBest={bestPower > 0 && slotPwr >= bestPower}
                        isUsed={Boolean(usedSlots?.includes(boardIndex))}
                        compact={isCompactBoard}
                        textScale={textScale}
                      />
                    )}
                    <BoardSlotContent
                      boardIndex={boardIndex}
                      card={card}
                      isSelected={isSlotSelected}
                      isHint={!isSlotPickerMode && hintCardIds.includes(card.id)}
                      isMissed={!isSlotPickerMode && missedCardIds.includes(card.id)}
                      isConnected={connectedSlots.has(boardIndex)}
                      dealDelayMs={dealDelays.get(card.id) ?? 0}
                      isPlayerTurn={isPlayerTurn}
                      keepMissed={keepMissed}
                      spaciousSingle={spaciousSingleBoard}
                      bombCountdownSec={bombSec}
                      lethalTrapKind={slotLethalKind}
                      wildMaskOverride={filteredWildMask}
                      isOiled={isSlotOiled && rawStamp !== 'oil'}
                      isGleam={gleamSlot === boardIndex || Boolean(card.isGleamCard)}
                      treeSets={treeSets}
                      eggStoredStep={eggStoredStep}
                      isSlotPickerMode={isSlotPickerMode}
                      isSlotSelectable={isSlotSelectable}
                      onClick={stableHandleCardClick}
                      onSelectSlot={stableHandleSlotSelect}
                    />
                    <CardBack down={faceDown} />
                  </View>
                );
              })}
              {Array.from({ length: Math.max(0, cols - row.length) }).map((_, i) => (
                <View key={`empty-${rowIndex}-${i}`} style={styles.cardWrapper} />
              ))}
            </View>
          ))}
        </View>
      </View>
    </CardCellProvider>
  );
};

interface BoardSlotContentProps {
  boardIndex: number;
  card: VisualCard;
  isSelected: boolean;
  isHint: boolean;
  isMissed: boolean;
  isConnected: boolean;
  dealDelayMs: number;
  isPlayerTurn: boolean;
  keepMissed: boolean;
  spaciousSingle: boolean;
  bombCountdownSec?: number;
  lethalTrapKind?: 'guillotine_crown' | 'clockwork_snare' | null;
  wildMaskOverride?: WildTraitMask;
  isOiled: boolean;
  isGleam: boolean;
  treeSets?: number;
  eggStoredStep?: number;
  isSlotPickerMode: boolean;
  isSlotSelectable: boolean;
  onClick: (card: CardType) => void;
  onSelectSlot: (slotIndex: number) => void;
}

const BoardSlotContent: React.FC<BoardSlotContentProps> = memo(function BoardSlotContent({
  boardIndex, card, isSelected, isHint, isMissed, isConnected, dealDelayMs, isPlayerTurn, keepMissed,
  spaciousSingle, bombCountdownSec, lethalTrapKind, wildMaskOverride, isOiled, isGleam, treeSets, eggStoredStep, isSlotPickerMode, isSlotSelectable, onClick, onSelectSlot,
}) {
  const handlePress = useCallback((c: CardType) => {
    if (isSlotPickerMode) onSelectSlot(boardIndex);
    else onClick(c);
  }, [isSlotPickerMode, onSelectSlot, boardIndex, onClick]);

  const cardDisabled = isSlotPickerMode ? (!isPlayerTurn || !isSlotSelectable) : !isPlayerTurn;

  return (
    <CardMotion key={card.id} selected={isSelected} pointedOut={isHint} dealDelayMs={dealDelayMs} missed={isMissed} keepVisibleOnMiss={keepMissed} effects>
      <Card
        card={card}
        selected={isSelected}
        isHint={isHint}
        onClick={handlePress}
        disabled={cardDisabled}
        isConnected={isConnected}
        hideSelectionCheck={isMissed}
        spaciousSingle={spaciousSingle}
        bombCountdownSec={bombCountdownSec}
        lethalTrapKind={lethalTrapKind}
        wildMask={wildMaskOverride}
        isOiled={isOiled}
        isGleam={isGleam}
        treeSets={treeSets}
        eggStoredStep={eggStoredStep}
        activateOnPress={isSlotPickerMode}
      />
    </CardMotion>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'column', minHeight: 0, overflow: 'visible' },
  board: {
    position: 'relative', flex: 1, flexDirection: 'column',
    paddingHorizontal: GRID_PAD_X, paddingTop: GRID_PAD_TOP, paddingBottom: GRID_PAD_BOTTOM,
    gap: GRID_GAP, backgroundColor: 'transparent', minHeight: 0, overflow: 'visible',
  },
  row: { position: 'relative', zIndex: 2, flex: 1, flexDirection: 'row', gap: GRID_GAP, minHeight: 0, overflow: 'visible' },
  cardWrapper: { flex: 1, minWidth: 0, minHeight: 0, height: '100%', maxHeight: '100%', position: 'relative', overflow: 'visible' },
  mirrorSeamUnderlay: { ...StyleSheet.absoluteFillObject, zIndex: 0 },
  matTab: {
    position: 'absolute',
    alignSelf: 'center',
    maxWidth: '90%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    paddingHorizontal: 5.5,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    borderWidth: 1.25,
    zIndex: 6,
    ...PAPER_SHADOW.sm,
  },
  /** What a bingo pen leaves. */
  usedDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' },
  matTabText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    lineHeight: 12,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  slotPickerTargetMat: {
    position: 'absolute',
    top: -2.5,
    bottom: -2.5,
    left: -2.5,
    right: -2.5,
    borderRadius: RADIUS.module + 2,
    backgroundColor: 'rgba(250, 204, 21, 0.24)',
    borderWidth: 1.5,
    borderColor: 'rgba(202, 138, 4, 0.72)',
    zIndex: 0,
  },
});

export default memo(GameBoard);
