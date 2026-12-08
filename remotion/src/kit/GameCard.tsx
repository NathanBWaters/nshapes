import React, { useId } from 'react';
import type { Card } from '@/types';
import {
  CARD_SHAPE_GEOMETRY,
  CARD_STOCK_BORDER,
  CARD_STRIPE_PITCH,
  CARD_STROKE_WIDTH,
  CARD_SVG_HEIGHT,
  CARD_SVG_WIDTH,
  getCardShapeColor,
  getCardStockBackground,
} from '@/utils/cardVisuals';
import { formatBigNumber } from '@/utils/bigNumber';
import { GameIcon } from './GameIcon';
import { FONTS, PALETTE } from './tokens';

export interface GameCardProps {
  card: Card;
  width: number;
  height: number;
  /** Highlight with Action Yellow selection frame & glow. */
  selected?: boolean;
  /** Highlight as part of a FreezeSpotlight / Rainbow callout. */
  spotlight?: boolean;
  /** Rainbow shimmer border & sheen. */
  isRainbow?: boolean;
  /** Permanent board-slot power value (shown bottom-left if > 0). */
  slotBonus?: number;
  /** Visual dim factor when other cards are spotlighted (`0..1`). */
  dimmed?: boolean;
  /** Interactive tap-pop scale (1 = rest, >1 = popped). */
  popScale?: number;
  /** Tap order badge (`1`, `2`, `3`) displayed during tactical playback or spotlight. */
  tapOrder?: 1 | 2 | 3;
  /** Subtle animated sheen progress `0..1` for Holo/Rainbow cards. */
  shimmerProgress?: number;
  style?: React.CSSProperties;
}

/**
 * Exact TrioEvo geometric puzzle card rendered in pure deterministic DOM + SVG.
 * Uses `src/utils/cardVisuals.ts` 1:1 (Circle / Triangle / Bolt, -45° hatch, CVD-safe Orange/Blue/Pink,
 * White / Blueprint Mist / Charcoal stocks, chunky `#383838` ink borders + physical depth ledge).
 */
export const GameCard: React.FC<GameCardProps> = ({
  card,
  width,
  height,
  selected = false,
  spotlight = false,
  isRainbow = false,
  slotBonus = 0,
  dimmed = false,
  popScale = 1,
  tapOrder,
  shimmerProgress = 0,
  style,
}) => {
  const rawUid = useId();
  const safeId = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');
  const stockBg = getCardStockBackground(card.background);
  const shapeColor = getCardShapeColor(card.color, card.background);
  const isCharcoal = card.background === 'charcoal';
  const stockBorder =
    selected || spotlight
      ? PALETTE.actionYellow
      : card.background && CARD_STOCK_BORDER[card.background]
        ? CARD_STOCK_BORDER[card.background]!
        : PALETTE.slateCharcoal;

  const borderW = Math.max(3, Math.round(width * 0.028));
  const ledgeW = Math.max(6, Math.round(height * 0.068));
  const radius = Math.max(12, Math.round(width * 0.11));

  // Symbol dimensions calibrated cleanly for 1, 2, or 3 symbols side-by-side
  const symbolW = Math.round(width * 0.255);
  const symbolH = Math.round(symbolW * (CARD_SVG_HEIGHT / CARD_SVG_WIDTH));
  const symbolGap = Math.max(4, Math.round(width * 0.036));
  const count = card.number === 1 || card.number === 2 || card.number === 3 ? card.number : 1;

  const patternId = `stripe-${safeId}`;
  const isHolo = Boolean(card.holo || isRainbow);
  const cardPower = card.bonusPoints ?? 0;
  const isSticky = (card.health ?? 1) > 1;
  const isMarked = Boolean(card.marked || card.magnet);

  const fillAttr =
    card.shading === 'solid'
      ? shapeColor
      : card.shading === 'striped'
        ? `url(#${patternId})`
        : 'none';

  const renderShapeSvg = (idx: number) => (
    <svg
      key={idx}
      width={symbolW}
      height={symbolH}
      viewBox={`0 0 ${CARD_SVG_WIDTH} ${CARD_SVG_HEIGHT}`}
      style={{ display: 'block', overflow: 'visible' }}
    >
      {card.shading === 'striped' && idx === 0 && (
        <defs>
          <pattern
            id={patternId}
            width={CARD_STRIPE_PITCH}
            height={CARD_STRIPE_PITCH}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(-45)"
          >
            <line
              x1={0}
              y1={0}
              x2={0}
              y2={CARD_STRIPE_PITCH}
              stroke={shapeColor}
              strokeWidth={1.65}
            />
          </pattern>
        </defs>
      )}
      {card.shape === 'oval' && (
        <circle
          cx={CARD_SHAPE_GEOMETRY.circle.cx}
          cy={CARD_SHAPE_GEOMETRY.circle.cy}
          r={CARD_SHAPE_GEOMETRY.circle.r}
          fill={fillAttr}
          stroke={shapeColor}
          strokeWidth={CARD_STROKE_WIDTH}
          strokeLinejoin="round"
        />
      )}
      {card.shape === 'diamond' && (
        <polygon
          points={CARD_SHAPE_GEOMETRY.trianglePoints}
          fill={fillAttr}
          stroke={shapeColor}
          strokeWidth={CARD_STROKE_WIDTH}
          strokeLinejoin="round"
        />
      )}
      {card.shape === 'squiggle' && (
        <polygon
          points={CARD_SHAPE_GEOMETRY.boltPoints}
          fill={fillAttr}
          stroke={shapeColor}
          strokeWidth={CARD_STROKE_WIDTH}
          strokeLinejoin="round"
        />
      )}
    </svg>
  );

  // Subtle metallic/holographic sheen band
  const sheenPos = -40 + shimmerProgress * 180;

  return (
    <div
      style={{
        position: 'relative',
        width,
        height,
        borderRadius: radius,
        backgroundColor: card.isDud ? '#D6D3CE' : stockBg,
        border: `${selected || spotlight ? borderW + 2 : borderW}px solid ${stockBorder}`,
        borderBottomWidth: selected || spotlight ? ledgeW + 2 : ledgeW,
        boxShadow: spotlight
          ? `0 0 0 4px ${PALETTE.deepOnyx}, 0 0 32px rgba(255, 222, 0, 0.85), 0 18px 34px rgba(0,0,0,0.45)`
          : selected
            ? `0 0 0 3px ${PALETTE.deepOnyx}, 0 0 22px rgba(255, 222, 0, 0.72), 0 10px 20px rgba(0,0,0,0.32)`
            : isHolo
              ? `0 0 18px rgba(192, 132, 252, 0.55), 0 8px 16px rgba(18,18,18,0.22)`
              : `0 6px 14px rgba(18, 18, 18, 0.22), inset 0 2px 0 ${isCharcoal ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.8)'}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        transform: `scale(${popScale})`,
        opacity: dimmed ? 0.34 : 1,
        filter: dimmed ? 'saturate(0.45) brightness(0.75)' : undefined,
        boxSizing: 'border-box',
        overflow: 'visible',
        ...style,
      }}
    >
      {/* Inner clipped layer for Rainbow/Holo sheen & Blueprint dot hint */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: Math.max(4, radius - borderW),
          overflow: 'hidden',
          pointerEvents: 'none',
        }}
      >
        {isHolo && (
          <div
            style={{
              position: 'absolute',
              inset: -20,
              background:
                'linear-gradient(125deg, rgba(255,222,0,0.16) 0%, rgba(22,170,152,0.18) 35%, rgba(192,132,252,0.28) 65%, rgba(240,72,62,0.18) 100%)',
            }}
          />
        )}
        {isHolo && (
          <div
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${sheenPos}%`,
              width: '32%',
              background:
                'linear-gradient(90deg, transparent, rgba(255,255,255,0.52), transparent)',
              transform: 'skewX(-22deg)',
            }}
          />
        )}
      </div>

      {/* Geometric Card Symbols */}
      {card.isFaceDown ? (
        <GameIcon
          name="lorc/crystal-shine"
          size={Math.round(width * 0.34)}
          color={PALETTE.slateCharcoal}
          shadow={false}
        />
      ) : card.isDud ? (
        <GameIcon
          name="lorc/stone-block"
          size={Math.round(width * 0.34)}
          color="#78716C"
          shadow={false}
        />
      ) : (
        <div
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: symbolGap,
            zIndex: 2,
          }}
        >
          {Array.from({ length: count }).map((_, idx) => renderShapeSvg(idx))}
        </div>
      )}

      {/* Tap Order Comic Number Pill (1 / 2 / 3) */}
      {tapOrder && (
        <div
          style={{
            position: 'absolute',
            top: -12,
            left: -10,
            width: Math.max(26, Math.round(width * 0.2)),
            height: Math.max(26, Math.round(width * 0.2)),
            borderRadius: 999,
            backgroundColor: PALETTE.actionYellow,
            border: `3px solid ${PALETTE.deepOnyx}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: FONTS.mono,
            fontWeight: 900,
            fontSize: Math.max(14, Math.round(width * 0.11)),
            color: PALETTE.deepOnyx,
            boxShadow: '0 3px 8px rgba(0,0,0,0.4)',
            zIndex: 6,
          }}
        >
          {tapOrder}
        </div>
      )}

      {/* Permanent Board-Slot Bonus Pill (+N) */}
      {slotBonus > 0 && (
        <div
          style={{
            position: 'absolute',
            bottom: 4,
            left: 6,
            padding: '2px 7px',
            borderRadius: 8,
            backgroundColor: PALETTE.tealSurface,
            border: `2px solid ${PALETTE.deepOnyx}`,
            fontFamily: FONTS.mono,
            fontWeight: 800,
            fontSize: Math.max(11, Math.round(width * 0.085)),
            color: PALETTE.canvasWhite,
            fontVariantNumeric: 'tabular-nums',
            zIndex: 5,
          }}
        >
          +{formatBigNumber(slotBonus)}
        </div>
      )}

      {/* Temporary Card Power Pill */}
      {cardPower > 0 && (
        <div
          style={{
            position: 'absolute',
            top: 4,
            right: 6,
            padding: '2px 7px',
            borderRadius: 8,
            backgroundColor: PALETTE.actionYellow,
            border: `2px solid ${PALETTE.deepOnyx}`,
            fontFamily: FONTS.mono,
            fontWeight: 900,
            fontSize: Math.max(11, Math.round(width * 0.085)),
            color: PALETTE.deepOnyx,
            fontVariantNumeric: 'tabular-nums',
            zIndex: 5,
          }}
        >
          +{formatBigNumber(cardPower)}
        </div>
      )}

      {/* Marked / Sticky Micro-Icon */}
      {(isMarked || isSticky) && (
        <div
          style={{
            position: 'absolute',
            bottom: 4,
            right: 6,
            width: Math.max(20, Math.round(width * 0.15)),
            height: Math.max(20, Math.round(width * 0.15)),
            borderRadius: 999,
            backgroundColor: isSticky ? PALETTE.impactOrange : PALETTE.prismViolet,
            border: `2px solid ${PALETTE.deepOnyx}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 5,
          }}
        >
          <GameIcon
            name={isSticky ? 'lorc/checked-shield' : 'lorc/bullseye'}
            size={Math.max(12, Math.round(width * 0.1))}
            color={PALETTE.canvasWhite}
            shadow={false}
          />
        </div>
      )}
    </div>
  );
};
