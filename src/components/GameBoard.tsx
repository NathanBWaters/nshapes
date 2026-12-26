import React, { memo, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import type { AttributeName, BoardConnection, Card as CardType } from '@/types';
import Card, { isCardSticky } from './Card';
import { CardCellProvider } from './cardCell';
import CardMotion, { CARD_MOTION } from './CardMotion';
import { BoardLinkTethers } from './BoardLinkTethers';
import { getLinkedDestructionPositions } from '@/utils/connectionUtils';
import { recordComponentRender } from '@/utils/perfWatchdog';
import { isValidCombination } from '@/utils/gameUtils';
import { STAGGER } from '@/utils/motion';
import { triggerHaptic } from '@/utils/haptics';
import { playLinkBurst, playSelect, playSound } from '@/utils/sounds';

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

interface GameBoardProps {
  cards: CardType[];
  columns: number;
  activeAttributes: AttributeName[];
  isPlayerTurn: boolean;
  onMatch: (trio: CardType[]) => void;
  /** The moment a Set is found, before `onMatch`. */
  onMatchStart?: () => void;
  onInvalidSelection: (trio: CardType[]) => void;
  /** Every change of what is picked, also when it is put down again. */
  onSelectionChange?: (picked: readonly CardType[]) => void;
  connections?: BoardConnection[];
  hintCardIds?: readonly string[];
  /** Missed cards stay in sight while somebody explains them. */
  keepMissed?: boolean;
  slotRef?: (index: number) => (node: View | null) => void;
  onSlotLayout?: () => void;
}

const NO_LINKS: BoardConnection[] = [];
const NO_HINTS: readonly string[] = [];

/** The cards you play with: picking three, telling a Set from a miss, and dealing new cards in. What a Set does is the engine's job. */
const GameBoard: React.FC<GameBoardProps> = ({
  cards, columns: cols, activeAttributes, isPlayerTurn, onMatch, onMatchStart, onInvalidSelection, onSelectionChange,
  connections = NO_LINKS, hintCardIds = NO_HINTS, keepMissed = false, slotRef, onSlotLayout,
}) => {
  recordComponentRender('GameBoard');

  const [selectedCards, selectedCardsRef, setSelectedCardsSync] = useSyncedState<CardType[]>([]);
  useEffect(() => { onSelectionChange?.(selectedCards); }, [onSelectionChange, selectedCards]);
  /** Cards of a Set already played, until the engine deals over them: they cannot be picked again. */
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

  const pendingConfirmRef = useRef<{ timer: ReturnType<typeof setTimeout>; cards: CardType[] } | null>(null);
  const invalidDeselectTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const invalidTrioIdsRef = useRef<Set<string> | null>(null);
  const isPlayerTurnRef = useRef(isPlayerTurn); isPlayerTurnRef.current = isPlayerTurn;
  const cardsRef = useRef(cards); cardsRef.current = cards;

  const spaciousSingleBoard = !activeAttributes.includes('number');
  const rows: CardType[][] = [];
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
      const refreshed = pendingConfirmRef.current.cards.map(c => liveById.get(c.id)).filter((c): c is CardType => c !== undefined);
      if (refreshed.length !== 3) { clearTimeout(pendingConfirmRef.current.timer); pendingConfirmRef.current = null; }
      else pendingConfirmRef.current = { ...pendingConfirmRef.current, cards: refreshed };
    }
    setSelectedCardsSync(prev => {
      const next = prev.map(c => liveById.get(c.id)).filter((c): c is CardType => c !== undefined);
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

  const commitThreeCards = (picked: CardType[]): { valid: boolean; consumedIds: Set<string> } => {
    if (!isPlayerTurnRef.current) return { valid: false, consumedIds: new Set() };
    const board = cardsRef.current;
    const trio = picked.map(c => board.find(b => b.id === c.id)).filter((c): c is CardType => c !== undefined);
    if (trio.length !== 3) {
      setSelectedCardsSync(trio);
      return { valid: false, consumedIds: new Set() };
    }
    const trioIds = new Set(trio.map(c => c.id));

    if (isValidCombination(trio, activeAttributes).isValid) {
      onMatchStart?.();
      playSound('matchValid');
      const visited = new Set<number>();
      const linked = trio
        .flatMap(c => getLinkedDestructionPositions(connections, board.findIndex(b => b.id === c.id), visited))
        .map(pos => board[pos]).filter(c => c && !trioIds.has(c.id));
      if (linked.length > 0) playLinkBurst(linked.length);
      const consumedIds = new Set([...trio, ...linked].filter(c => !isCardSticky(c)).map(c => c.id));
      consumedIds.forEach(id => playedIdsRef.current.add(id));
      setSelectedCardsSync(prev => prev.filter(c => !trioIds.has(c.id)));
      onMatch(trio);
      return { valid: true, consumedIds };
    }

    markMissed(trio.map(c => c.id));
    invalidTrioIdsRef.current = trioIds;
    triggerHaptic('error');
    playSound('matchInvalid');
    onInvalidSelection(trio);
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
    const card = cards.find(c => c.id === clickedCard.id) ?? clickedCard;
    if (!isPlayerTurn || playedIdsRef.current.has(card.id)) return;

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
    let newSelectedCards: CardType[];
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

  const [gridDims, setGridDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const handleGridLayout = useCallback((e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    setGridDims(prev => (Math.abs(prev.w - width) < 0.5 && Math.abs(prev.h - height) < 0.5 ? prev : { w: width, h: height }));
  }, []);
  const rowCount = Math.max(1, rows.length);
  const hasMeasuredGrid = gridDims.w > 24 && gridDims.h > 24;
  const cellW = hasMeasuredGrid ? (gridDims.w - 18 - (cols - 1) * 9) / cols : 0;
  const cellH = hasMeasuredGrid ? (gridDims.h - 16 - (rowCount - 1) * 9) / rowCount : 0;

  const { selectedSlots, connectedSlots } = useMemo(() => ({
    selectedSlots: new Set(selectedCards.map(sc => cards.findIndex(c => c.id === sc.id)).filter(i => i >= 0)),
    connectedSlots: new Set(connections.flatMap(c => [c.positionA, c.positionB])),
  }), [connections, cards, selectedCards]);

  return (
    <CardCellProvider w={cellW} h={cellH}>
    <View testID="game-board" nativeID="gameboard-container" style={styles.container}>
      <View nativeID="gameboard-grid" style={styles.board} onLayout={handleGridLayout}>
        {connections.length > 0 && hasMeasuredGrid && (
          <BoardLinkTethers
            connections={connections}
            cards={cards}
            selectedSlots={selectedSlots}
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
              return (
                <View key={`${rowIndex}-${colIndex}`} ref={slotRef?.(boardIndex)} collapsable={false} onLayout={onSlotLayout}
                  nativeID={`card-slot-${rowIndex}-${colIndex}`} testID={`card-slot-${rowIndex}-${colIndex}`} style={styles.cardWrapper}>
                  <BoardSlotContent
                    card={card} isSelected={selectedCards.some(c => c.id === card.id)} isHint={hintCardIds.includes(card.id)}
                    isMissed={missedCardIds.includes(card.id)} isConnected={connectedSlots.has(boardIndex)}
                    dealDelayMs={dealDelays.get(card.id) ?? 0} isPlayerTurn={isPlayerTurn} keepMissed={keepMissed}
                    spaciousSingle={spaciousSingleBoard} onClick={stableHandleCardClick}
                  />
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
  card: CardType; isSelected: boolean; isHint: boolean; isMissed: boolean; isConnected: boolean;
  dealDelayMs: number; isPlayerTurn: boolean; keepMissed: boolean; spaciousSingle: boolean; onClick: (card: CardType) => void;
}

const BoardSlotContent: React.FC<BoardSlotContentProps> = memo(function BoardSlotContent({
  card, isSelected, isHint, isMissed, isConnected, dealDelayMs, isPlayerTurn, keepMissed, spaciousSingle, onClick,
}) {
  return (
    <CardMotion key={card.id} selected={isSelected} pointedOut={isHint} dealDelayMs={dealDelayMs} missed={isMissed} keepVisibleOnMiss={keepMissed} effects>
      <Card card={card} selected={isSelected} isHint={isHint} onClick={onClick} disabled={!isPlayerTurn}
        isConnected={isConnected} hideSelectionCheck={isMissed} spaciousSingle={spaciousSingle} />
    </CardMotion>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'column', minHeight: 0 },
  board: { position: 'relative', flex: 1, flexDirection: 'column', paddingHorizontal: 9, paddingTop: 7, paddingBottom: 9, gap: 9, backgroundColor: 'transparent', minHeight: 0 },
  row: { position: 'relative', zIndex: 2, flex: 1, flexDirection: 'row', gap: 9, minHeight: 0 },
  cardWrapper: { flex: 1, minWidth: 0, minHeight: 0, height: '100%', maxHeight: '100%', position: 'relative' },
});

export default memo(GameBoard);
