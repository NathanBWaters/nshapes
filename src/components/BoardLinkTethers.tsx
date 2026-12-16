import React, { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { BoardConnection, Card as CardType } from '@/types';
import { groupConnectionComponents } from '@/utils/connectionUtils';

/** High-contrast papercraft-friendly circuit colors (distinct from SET Orange/Blue/Pink). */
export const LINK_CIRCUIT_PALETTE = ['#0D9488', '#7C3AED', '#D97706', '#0284C7'] as const;
export const CHAIN_GANG_TETHER_COLOR = '#334155';
export const CHAIN_GANG_CLASP_COLOR = '#F59E0B';
const HALO_COLOR = '#FFFDF7';

export interface BoardLinkTethersProps {
  connections: readonly BoardConnection[];
  cards: readonly CardType[];
  selectedSlots?: ReadonlySet<number>;
  gridW: number;
  gridH: number;
  rowCount: number;
  columns?: number;
  padX?: number;
  padTop?: number;
  padBottom?: number;
  gap?: number;
  testID?: string;
}

interface TetherSegment {
  key: string;
  pathD: string;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  color: string;
  claspColor: string;
  isChainGang: boolean;
  isPreviewed: boolean;
  dimmed: boolean;
}

const slotCenter = (
  slot: number,
  cards: readonly CardType[],
  columns: number,
  cellW: number,
  cellH: number,
  padX: number,
  padTop: number,
  gap: number
): { x: number; y: number; halfW: number; halfH: number } => {
  const row = Math.floor(slot / columns);
  const col = slot % columns;
  const card = cards[slot];
  if (card?.isGiant) {
    const x = padX + col * (cellW + gap) + cellW + gap * 0.5;
    const y = padTop + row * (cellH + gap) + cellH + gap * 0.5;
    return { x, y, halfW: cellW + gap * 0.5, halfH: cellH + gap * 0.5 };
  }
  const x = padX + col * (cellW + gap) + cellW * 0.5;
  const y = padTop + row * (cellH + gap) + cellH * 0.5;
  return { x, y, halfW: cellW * 0.5, halfH: cellH * 0.5 };
};

/**
 * Anchor the tether cleanly near the card's inner edge facing its partner so
 * card shapes in the center remain unobstructed while keeping the connection unmistakable.
 */
const edgeAnchor = (
  from: { x: number; y: number; halfW: number; halfH: number },
  to: { x: number; y: number }
): { x: number; y: number } => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) return { x: from.x, y: from.y };
  const marginW = Math.max(4, from.halfW * 0.72);
  const marginH = Math.max(4, from.halfH * 0.72);
  const tx = Math.abs(dx) > 0.01 ? marginW / Math.abs(dx) : Infinity;
  const ty = Math.abs(dy) > 0.01 ? marginH / Math.abs(dy) : Infinity;
  const t = Math.min(0.45, Math.min(tx, ty));
  return { x: from.x + dx * t, y: from.y + dy * t };
};

/**
 * Pure memoized SVG board tether layer showing which cards are Linked together
 * (color-coded by connected circuit, iron-chained for Chain Gang, and highlighted
 * live whenever a card in that circuit is selected). Zero frame loops / battery cost.
 */
export const BoardLinkTethers: React.FC<BoardLinkTethersProps> = memo(function BoardLinkTethers({
  connections,
  cards,
  selectedSlots,
  gridW,
  gridH,
  rowCount,
  columns = 3,
  padX = 9,
  padTop = 7,
  padBottom = 9,
  gap = 9,
  testID = 'board-link-tethers',
}) {
  const segments = useMemo<TetherSegment[]>(() => {
    if (connections.length === 0 || gridW <= 24 || gridH <= 24 || rowCount <= 0) return [];
    const cellW = (gridW - padX * 2 - (columns - 1) * gap) / columns;
    const cellH = (gridH - padTop - padBottom - (rowCount - 1) * gap) / rowCount;
    if (cellW <= 4 || cellH <= 4) return [];

    const { componentBySlot, componentOfConn } = groupConnectionComponents(connections);
    const hasSelection = Boolean(selectedSlots && selectedSlots.size > 0);
    const activeComponents = new Set<number>();
    if (selectedSlots) {
      for (const s of selectedSlots) {
        const comp = componentBySlot.get(s);
        if (comp !== undefined) activeComponents.add(comp);
      }
    }

    const out: TetherSegment[] = [];
    for (let i = 0; i < connections.length; i++) {
      const conn = connections[i];
      if (conn.positionA < 0 || conn.positionB < 0 || conn.positionA >= cards.length || conn.positionB >= cards.length) {
        continue;
      }
      const rowA = Math.floor(conn.positionA / columns);
      const rowB = Math.floor(conn.positionB / columns);
      if (rowA >= rowCount || rowB >= rowCount) continue;

      const cardA = cards[conn.positionA];
      const cardB = cards[conn.positionB];
      const isChainGang = Boolean(cardA?.shackle && cardB?.shackle && cardA.shackle === cardB.id && cardB.shackle === cardA.id);
      const compIdx = componentOfConn[i] ?? 0;
      const baseColor = isChainGang
        ? CHAIN_GANG_TETHER_COLOR
        : LINK_CIRCUIT_PALETTE[compIdx % LINK_CIRCUIT_PALETTE.length];
      const claspColor = isChainGang ? CHAIN_GANG_CLASP_COLOR : baseColor;
      const isPreviewed = activeComponents.has(compIdx);
      const dimmed = hasSelection && activeComponents.size > 0 && !isPreviewed;

      const cA = slotCenter(conn.positionA, cards, columns, cellW, cellH, padX, padTop, gap);
      const cB = slotCenter(conn.positionB, cards, columns, cellW, cellH, padX, padTop, gap);
      const a = edgeAnchor(cA, cB);
      const b = edgeAnchor(cB, cA);

      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;

      // Gently bow long or same-row/same-col links so curves never obscure intermediate card shapes
      const colSpan = Math.abs((conn.positionA % columns) - (conn.positionB % columns));
      const rowSpan = Math.abs(rowA - rowB);
      const crossesIntermediate = (rowSpan === 0 && colSpan >= 2) || (colSpan === 0 && rowSpan >= 2);
      const bowSign = (conn.positionA + conn.positionB) % 2 === 0 ? 1 : -1;
      const bowMag = crossesIntermediate ? Math.min(20, dist * 0.14) : Math.min(11, dist * 0.08);
      const cx = mx + nx * bowMag * bowSign;
      const cy = my + ny * bowMag * bowSign;

      out.push({
        key: conn.id || `link-${i}-${conn.positionA}-${conn.positionB}`,
        pathD: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        color: baseColor,
        claspColor,
        isChainGang,
        isPreviewed,
        dimmed,
      });
    }
    return out;
  }, [connections, cards, selectedSlots, gridW, gridH, rowCount, columns, padX, padTop, padBottom, gap]);

  if (segments.length === 0) return null;

  return (
    <Svg testID={testID} pointerEvents="none" width={gridW} height={gridH} style={styles.overlay}>
      {segments.map(seg => {
        const strokeOpacity = seg.dimmed ? 0.34 : seg.isPreviewed ? 1 : 0.86;
        const haloWidth = seg.isPreviewed ? 8.5 : seg.isChainGang ? 7.2 : 6;
        const lineWidth = seg.isPreviewed ? 4.2 : seg.isChainGang ? 3.8 : 3;
        const nodeR = seg.isPreviewed ? 5.2 : 4.2;
        return (
          <React.Fragment key={seg.key}>
            <Path
              d={seg.pathD}
              fill="none"
              stroke={seg.isPreviewed && seg.isChainGang ? CHAIN_GANG_CLASP_COLOR : HALO_COLOR}
              strokeWidth={haloWidth}
              strokeLinecap="round"
              strokeOpacity={seg.dimmed ? 0.28 : 0.88}
            />
            <Path
              d={seg.pathD}
              fill="none"
              stroke={seg.color}
              strokeWidth={lineWidth}
              strokeLinecap="round"
              strokeDasharray={seg.isChainGang ? '7,4' : undefined}
              strokeOpacity={strokeOpacity}
            />
            {seg.isChainGang && (
              <Path
                d={seg.pathD}
                fill="none"
                stroke={CHAIN_GANG_CLASP_COLOR}
                strokeWidth={1.4}
                strokeLinecap="round"
                strokeDasharray="2,9"
                strokeOpacity={strokeOpacity}
              />
            )}
            <Circle
              cx={seg.ax}
              cy={seg.ay}
              r={nodeR}
              fill={seg.claspColor}
              stroke={HALO_COLOR}
              strokeWidth={2}
              opacity={strokeOpacity}
            />
            <Circle
              cx={seg.bx}
              cy={seg.by}
              r={nodeR}
              fill={seg.claspColor}
              stroke={HALO_COLOR}
              strokeWidth={2}
              opacity={strokeOpacity}
            />
          </React.Fragment>
        );
      })}
    </Svg>
  );
});

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 14,
  },
});

export default BoardLinkTethers;
