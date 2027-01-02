import React, { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import type { BoardConnection, Card as CardType } from '@/types';
import { groupConnectionComponents } from '@/utils/connectionUtils';

/** High-contrast papercraft-friendly circuit colors (distinct from SET Orange/Blue/Pink). */
export const LINK_CIRCUIT_PALETTE = ['#0D9488', '#7C3AED', '#D97706', '#0284C7'] as const;
const HALO_COLOR = '#FFFDF7';

/**
 * Exact hop-limited BFS matching `engine.ts` (`snapConnectedComponents`) so board previews and tap
 * consumption only highlight / consume linked cards within actual pop range (`1` hop base/B, `2` hops Evo A).
 */
export const getReachableWithinHops = (
  connections: readonly BoardConnection[],
  seedSlots: Iterable<number>,
  maxHops = Infinity,
): { reachableSlots: Set<number>; reachableEdgeIndices: Set<number> } => {
  const reachableSlots = new Set<number>(seedSlots);
  const reachableEdgeIndices = new Set<number>();
  if (connections.length === 0 || maxHops <= 0 || reachableSlots.size === 0) {
    return { reachableSlots, reachableEdgeIndices };
  }
  let frontier = [...reachableSlots];
  for (let hop = 0; hop < maxHops && frontier.length > 0; hop++) {
    const nextFrontier: number[] = [];
    for (const cur of frontier) {
      for (let i = 0; i < connections.length; i++) {
        const edge = connections[i];
        if (edge.positionA === cur) {
          reachableEdgeIndices.add(i);
          if (!reachableSlots.has(edge.positionB)) {
            reachableSlots.add(edge.positionB);
            nextFrontier.push(edge.positionB);
          }
        } else if (edge.positionB === cur) {
          reachableEdgeIndices.add(i);
          if (!reachableSlots.has(edge.positionA)) {
            reachableSlots.add(edge.positionA);
            nextFrontier.push(edge.positionA);
          }
        }
      }
    }
    frontier = nextFrontier;
  }
  return { reachableSlots, reachableEdgeIndices };
};

export interface BoardLinkTethersProps {
  connections: readonly BoardConnection[];
  cards: readonly CardType[];
  selectedSlots?: ReadonlySet<number>;
  /** Maximum hop distance popped on a Match (`1` base/B, `2` Neural Web Evo A, `Infinity` default). */
  maxHops?: number;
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
  color: string;
  isPreviewed: boolean;
  dimmed: boolean;
}

interface UnderCardHalo {
  key: string;
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  isPreviewed: boolean;
  dimmed: boolean;
}

const slotBox = (
  slot: number,
  columns: number,
  cellW: number,
  cellH: number,
  padX: number,
  padTop: number,
  gap: number
): { x: number; y: number; w: number; h: number; cx: number; cy: number } => {
  const row = Math.floor(slot / columns);
  const col = slot % columns;
  const x = padX + col * (cellW + gap);
  const y = padTop + row * (cellH + gap);
  return { x, y, w: cellW, h: cellH, cx: x + cellW * 0.5, cy: y + cellH * 0.5 };
};

/**
 * Pure memoized SVG board tether layer rendered strictly BEHIND the cards (`zIndex: 0`):
 * - Cords thread underneath cards across the board gutters from card center to card center.
 * - Subtle colored under-card halos peek cleanly behind linked card edges (and brighten when
 *   a partner is selected), with zero UI elements ever covering any card face.
 * Zero frame loops / battery cost.
 */
export const BoardLinkTethers: React.FC<BoardLinkTethersProps> = memo(function BoardLinkTethers({
  connections,
  cards,
  selectedSlots,
  maxHops = Infinity,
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
  const { segments, halos } = useMemo<{ segments: TetherSegment[]; halos: UnderCardHalo[] }>(() => {
    if (connections.length === 0 || gridW <= 24 || gridH <= 24 || rowCount <= 0) {
      return { segments: [], halos: [] };
    }
    const cellW = (gridW - padX * 2 - (columns - 1) * gap) / columns;
    const cellH = (gridH - padTop - padBottom - (rowCount - 1) * gap) / rowCount;
    if (cellW <= 4 || cellH <= 4) return { segments: [], halos: [] };

    const { componentBySlot, componentOfConn } = groupConnectionComponents(connections);
    const selectedLinkedSlots: number[] = [];
    if (selectedSlots) {
      for (const s of selectedSlots) {
        if (componentBySlot.has(s)) selectedLinkedSlots.push(s);
      }
    }
    const hasLinkedSelection = selectedLinkedSlots.length > 0;
    const { reachableSlots, reachableEdgeIndices } = hasLinkedSelection
      ? getReachableWithinHops(connections, selectedLinkedSlots, maxHops)
      : { reachableSlots: new Set<number>(), reachableEdgeIndices: new Set<number>() };

    const outSegments: TetherSegment[] = [];

    for (let i = 0; i < connections.length; i++) {
      const conn = connections[i];
      if (conn.positionA < 0 || conn.positionB < 0 || conn.positionA >= cards.length || conn.positionB >= cards.length) {
        continue;
      }
      const rowA = Math.floor(conn.positionA / columns);
      const rowB = Math.floor(conn.positionB / columns);
      if (rowA >= rowCount || rowB >= rowCount) continue;

      const compIdx = componentOfConn[i] ?? 0;
      const baseColor = LINK_CIRCUIT_PALETTE[compIdx % LINK_CIRCUIT_PALETTE.length];
      const isPreviewed = reachableEdgeIndices.has(i);
      const dimmed = hasLinkedSelection && !isPreviewed;

      const boxA = slotBox(conn.positionA, columns, cellW, cellH, padX, padTop, gap);
      const boxB = slotBox(conn.positionB, columns, cellW, cellH, padX, padTop, gap);

      const mx = (boxA.cx + boxB.cx) * 0.5;
      const my = (boxA.cy + boxB.cy) * 0.5;
      const dx = boxB.cx - boxA.cx;
      const dy = boxB.cy - boxA.cy;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;

      // Gently bow long same-row/same-col tethers behind intermediate cards so they peek cleanly across the gutters
      const colSpan = Math.abs((conn.positionA % columns) - (conn.positionB % columns));
      const rowSpan = Math.abs(rowA - rowB);
      const crossesIntermediate = (rowSpan === 0 && colSpan >= 2) || (colSpan === 0 && rowSpan >= 2);
      const bowSign = (conn.positionA + conn.positionB) % 2 === 0 ? 1 : -1;
      const bowMag = crossesIntermediate ? Math.min(28, dist * 0.16) : Math.min(10, dist * 0.06);
      const cx = mx + nx * bowMag * bowSign;
      const cy = my + ny * bowMag * bowSign;

      outSegments.push({
        key: conn.id || `link-${i}-${conn.positionA}-${conn.positionB}`,
        pathD: `M ${boxA.cx.toFixed(1)} ${boxA.cy.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${boxB.cx.toFixed(1)} ${boxB.cy.toFixed(1)}`,
        color: baseColor,
        isPreviewed,
        dimmed,
      });
    }

    const outHalos: UnderCardHalo[] = [];
    for (const [slot, comp] of componentBySlot.entries()) {
      if (slot < 0 || slot >= cards.length) continue;
      const row = Math.floor(slot / columns);
      if (row >= rowCount) continue;
      const card = cards[slot];
      if (!card) continue;

      const color = LINK_CIRCUIT_PALETTE[comp % LINK_CIRCUIT_PALETTE.length];
      const isPreviewed = reachableSlots.has(slot);
      const dimmed = hasLinkedSelection && !isPreviewed;
      const bleed = isPreviewed ? 4 : 2.5;
      const box = slotBox(slot, columns, cellW, cellH, padX, padTop, gap);

      outHalos.push({
        key: `halo-${slot}`,
        x: box.x - bleed,
        y: box.y - bleed,
        w: box.w + bleed * 2,
        h: box.h + bleed * 2,
        color,
        isPreviewed,
        dimmed,
      });
    }

    return { segments: outSegments, halos: outHalos };
  }, [connections, cards, selectedSlots, maxHops, gridW, gridH, rowCount, columns, padX, padTop, padBottom, gap]);

  if (segments.length === 0 && halos.length === 0) return null;

  return (
    <Svg testID={testID} pointerEvents="none" width={gridW} height={gridH} style={styles.underlay}>
      {segments.map(seg => {
        const strokeOpacity = seg.dimmed ? 0.3 : seg.isPreviewed ? 1 : 0.88;
        const haloWidth = seg.isPreviewed ? 9.5 : 7;
        const lineWidth = seg.isPreviewed ? 5.2 : 3.8;
        return (
          <React.Fragment key={seg.key}>
            <Path
              d={seg.pathD}
              fill="none"
              stroke={HALO_COLOR}
              strokeWidth={haloWidth}
              strokeLinecap="round"
              strokeOpacity={seg.dimmed ? 0.25 : 0.9}
            />
            <Path
              d={seg.pathD}
              fill="none"
              stroke={seg.color}
              strokeWidth={lineWidth}
              strokeLinecap="round"
              strokeOpacity={strokeOpacity}
            />
          </React.Fragment>
        );
      })}
      {halos.map(h => (
        <Rect
          key={h.key}
          x={h.x}
          y={h.y}
          width={h.w}
          height={h.h}
          rx={13}
          ry={13}
          fill={h.color}
          fillOpacity={h.dimmed ? 0.12 : h.isPreviewed ? 0.42 : 0.22}
          stroke={h.color}
          strokeWidth={h.isPreviewed ? 2.4 : 1.5}
          strokeOpacity={h.dimmed ? 0.28 : h.isPreviewed ? 0.95 : 0.72}
        />
      ))}
    </Svg>
  );
});

const styles = StyleSheet.create({
  underlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
});

export default BoardLinkTethers;
