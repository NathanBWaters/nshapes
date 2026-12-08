import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type {
  AnalyzedMove,
  DirectorCalloutAnnotation,
} from '@/director/storyboardSchema';
import { GameCard } from './GameCard';
import { GameIcon } from './GameIcon';
import { getBoardSlotRect, TACTICAL_LAYOUT } from './TacticalStage';
import { clamp01, FONTS, PALETTE, SAFE, SAFE_W, SPRINGS } from './tokens';

export interface FreezeSpotlightProps {
  move: AnalyzedMove;
  callout: DirectorCalloutAnnotation;
  /** Frame when the freeze-frame spotlight starts (relative to scene start). */
  startFrame: number;
  /** Frame when the freeze-frame ends and action resumes. */
  endFrame: number;
}

const BADGE_THEMES: Record<
  DirectorCalloutAnnotation['badgeStyle'],
  { bg: string; border: string; text: string; glow: string; icon: string }
> = {
  brilliant: {
    bg: '#00D2C6',
    border: PALETTE.deepOnyx,
    text: PALETTE.deepOnyx,
    glow: 'rgba(0, 210, 198, 0.65)',
    icon: 'lorc/crystal-shine',
  },
  great: {
    bg: PALETTE.actionYellow,
    border: PALETTE.deepOnyx,
    text: PALETTE.deepOnyx,
    glow: 'rgba(255, 222, 0, 0.65)',
    icon: 'lorc/flat-star',
  },
  clutch: {
    bg: PALETTE.impactOrange,
    border: PALETTE.deepOnyx,
    text: PALETTE.deepOnyx,
    glow: 'rgba(255, 149, 56, 0.65)',
    icon: 'lorc/checked-shield',
  },
  evo: {
    bg: PALETTE.prismViolet,
    border: PALETTE.deepOnyx,
    text: PALETTE.deepOnyx,
    glow: 'rgba(192, 132, 252, 0.65)',
    icon: 'sbed/electric',
  },
  parry: {
    bg: PALETTE.logicTeal,
    border: PALETTE.deepOnyx,
    text: PALETTE.canvasWhite,
    glow: 'rgba(22, 170, 152, 0.65)',
    icon: 'lorc/sword-clash',
  },
  ko: {
    bg: PALETTE.animeRed,
    border: PALETTE.deepOnyx,
    text: PALETTE.canvasWhite,
    glow: 'rgba(240, 72, 62, 0.72)',
    icon: 'lorc/bright-explosion',
  },
};

/**
 * Chess-meets-Anime Tactical Freeze Spotlight Overlay.
 * Dims the live stage (`rgba(18,18,18,0.74)`), elevates the 3 chosen cards at their EXACT board
 * slots with pulsing Action Yellow rings, draws animated SVG curved callout arrows
 * (`strokeDashoffset` reveal!), displays Trait Check ticks (`SHAPE ✓ · COLOR ✓ · NUMBER ✓`),
 * and stamps the Chess-style `!! BRILLIANT` comic burst badge + Stockfish proof pill!
 */
export const FreezeSpotlight: React.FC<FreezeSpotlightProps> = ({
  move,
  callout,
  startFrame,
  endFrame,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (frame < startFrame || frame >= endFrame) return null;

  const localFrame = frame - startFrame;
  const remainFrames = endFrame - frame;
  const fadeIn = clamp01(localFrame / Math.max(4, Math.round(fps * 0.14)));
  const fadeOut = clamp01(remainFrames / Math.max(4, Math.round(fps * 0.12)));
  const overlayAlpha = Math.min(fadeIn, fadeOut);

  const badgePop = spring({
    frame: Math.max(0, localFrame - 3),
    fps,
    config: SPRINGS.slam,
  });
  const pillPop = spring({
    frame: Math.max(0, localFrame - Math.round(fps * 0.18)),
    fps,
    config: SPRINGS.pop,
  });
  const arrowDraw = clamp01((localFrame - Math.round(fps * 0.1)) / Math.max(8, Math.round(fps * 0.28)));

  const theme = BADGE_THEMES[callout.badgeStyle] ?? BADGE_THEMES.brilliant;
  const slots = callout.highlightSlots.length > 0 ? callout.highlightSlots : move.chosenSlots;
  const totalCards = move.boardBefore.length || 15;
  const slotRects = slots.map((s) => ({
    slot: s,
    card: move.boardBefore[s],
    rect: getBoardSlotRect(s, totalCards),
  }));

  // Anchor callout header banner cleanly over the GearBelt/Arena transition
  const badgeAnchorX = SAFE.left + SAFE_W * 0.5;
  const badgeAnchorY = TACTICAL_LAYOUT.boardTop - 26;

  const spotSec = (Math.max(120, move.spotTimeMs) / 1000).toFixed(2);
  const ratioStr = `${Math.max(1, move.damageRatioVsMedian).toFixed(1)}×`;
  const stockfishProof =
    callout.subText ||
    `#${move.rankAmongLegalSets} OF ${move.legalSetCount} LEGAL SETS · ${ratioStr} STRONGER · ${spotSec}s SPOT`;

  const shimmerProgress = ((frame / fps) * 0.85) % 1;

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 52,
        opacity: overlayAlpha,
        pointerEvents: 'none',
      }}
    >
      {/* Dramatic Spotlight Dim Backdrop */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          backgroundColor: 'rgba(14, 13, 18, 0.74)',
        }}
      />

      {/* Animated SVG Curved Callout Arrows + Pulsing Ink Rings around Chosen Cards */}
      <svg
        width={1080}
        height={1920}
        style={{ position: 'absolute', inset: 0, overflow: 'visible', zIndex: 55 }}
      >
        <defs>
          <marker
            id="spot-arrow-head"
            viewBox="0 0 12 12"
            refX="8"
            refY="6"
            markerWidth="9"
            markerHeight="9"
            orient="auto-start-reverse"
          >
            <path d="M 1 1 L 11 6 L 1 11 z" fill={theme.bg} stroke={PALETTE.deepOnyx} strokeWidth="1.5" />
          </marker>
        </defs>

        {slotRects.map(({ slot, rect }, idx) => {
          const sx = badgeAnchorX + (idx - 1) * 195;
          const sy = badgeAnchorY;
          const isTopRow = rect.top < TACTICAL_LAYOUT.boardTop + 45;
          const tx = rect.cx;
          const ty = rect.top - 10;
          const midX = isTopRow
            ? (sx + tx) * 0.5
            : (sx + tx) * 0.5 + (tx < badgeAnchorX ? -55 : 55);
          const midY = isTopRow ? sy + 14 : (sy + ty) * 0.5 - 18;
          const pathLen = 740;
          const dashOff = pathLen * (1 - arrowDraw);
          const ringPulse = 1 + Math.sin((frame / fps) * 8 + idx) * 0.03;

          return (
            <g key={`arrow-${slot}`}>
              {!isTopRow && (
                <>
                  {/* Curved Ink Shadow Stroke */}
                  <path
                    d={`M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`}
                    fill="none"
                    stroke={PALETTE.deepOnyx}
                    strokeWidth={10}
                    strokeLinecap="round"
                    strokeDasharray={pathLen}
                    strokeDashoffset={dashOff}
                  />
                  {/* Curved Colored Callout Arrow */}
                  <path
                    d={`M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${tx.toFixed(1)} ${ty.toFixed(1)}`}
                    fill="none"
                    stroke={theme.bg}
                    strokeWidth={5.5}
                    strokeLinecap="round"
                    strokeDasharray={pathLen}
                    strokeDashoffset={dashOff}
                    markerEnd={arrowDraw > 0.7 ? 'url(#spot-arrow-head)' : undefined}
                  />
                </>
              )}
              {/* Pulsing Outer Halo Ring */}
              <rect
                x={rect.left - 10}
                y={rect.top - 10}
                width={rect.width + 20}
                height={rect.height + 20}
                rx={24}
                fill="none"
                stroke={theme.bg}
                strokeWidth={4.5}
                strokeDasharray="16 10"
                strokeDashoffset={-((frame / fps) * 60)}
                transform={`translate(${rect.cx} ${rect.cy}) scale(${ringPulse.toFixed(3)}) translate(${-rect.cx} ${-rect.cy})`}
              />
            </g>
          );
        })}
      </svg>

      {/* Elevated Spotlight Copies of the 3 Chosen Cards */}
      {slotRects.map(({ slot, card, rect }, idx) => {
        if (!card) return null;
        const cardPop = spring({
          frame: Math.max(0, localFrame - idx * 3),
          fps,
          config: SPRINGS.pop,
        });
        return (
          <div
            key={`spot-card-${slot}`}
            style={{
              position: 'absolute',
              left: rect.left,
              top: rect.top,
              zIndex: 58,
              transform: `scale(${(1 + cardPop * 0.08).toFixed(3)}) translateY(${(-cardPop * 6).toFixed(1)}px)`,
            }}
          >
            <GameCard
              card={card}
              width={rect.width}
              height={rect.height}
              spotlight
              isRainbow={move.isRainbow}
              slotBonus={move.slotBonus[slot] ?? 0}
              tapOrder={(idx + 1) as 1 | 2 | 3}
              shimmerProgress={shimmerProgress}
            />
          </div>
        );
      })}

      {/* Chess-Style "!! BRILLIANT" Comic Burst Stamp + Stockfish Proof + Trait Ticks */}
      <div
        style={{
          position: 'absolute',
          left: SAFE.left,
          width: SAFE_W,
          top: TACTICAL_LAYOUT.arenaTop + 148,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 12,
          zIndex: 64,
        }}
      >
        {/* Main Comic Stamp Badge */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            padding: '14px 34px',
            borderRadius: 24,
            backgroundColor: theme.bg,
            border: `5px solid ${theme.border}`,
            borderBottomWidth: 11,
            boxShadow: `0 0 36px ${theme.glow}, 0 14px 28px rgba(0,0,0,0.55)`,
            transform: `scale(${(0.35 + badgePop * 0.65).toFixed(3)}) rotate(-2.2deg)`,
          }}
        >
          <GameIcon name={theme.icon} size={36} color={theme.text} shadow={false} />
          <span
            style={{
              fontFamily: FONTS.display,
              fontWeight: 900,
              fontSize: 48,
              lineHeight: 1,
              letterSpacing: '0.02em',
              color: theme.text,
              textTransform: 'uppercase',
            }}
          >
            {callout.badgeText}
          </span>
        </div>

        {/* Stockfish Counterfactual Proof Pill */}
        {callout.showStockfishPill !== false && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '10px 22px',
              borderRadius: 999,
              backgroundColor: PALETTE.deepOnyx,
              border: `3.5px solid ${PALETTE.actionYellow}`,
              borderBottomWidth: 6,
              boxShadow: '0 10px 24px rgba(0,0,0,0.5)',
              transform: `scale(${(0.75 + pillPop * 0.25).toFixed(3)})`,
              opacity: Math.min(1, pillPop * 1.4),
            }}
          >
            <GameIcon
              name="lorc/brain"
              size={22}
              color={PALETTE.actionYellow}
              shadow={false}
            />
            <span
              style={{
                fontFamily: FONTS.mono,
                fontWeight: 900,
                fontSize: 20,
                color: PALETTE.ivoryCard,
                letterSpacing: '0.03em',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {stockfishProof}
            </span>
          </div>
        )}

        {/* Crisp Trait Check Ticks (`SHAPE ✓ · COLOR ✓ · NUMBER ✓`) */}
        {callout.showTraitTicks !== false && move.traitChecks.length > 0 && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 8,
              opacity: Math.min(1, pillPop * 1.4),
            }}
          >
            {move.traitChecks.slice(0, 4).map((tc) => (
              <div
                key={tc.trait}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 14px',
                  borderRadius: 12,
                  backgroundColor: PALETTE.ivoryCard,
                  border: `3px solid ${PALETTE.deepOnyx}`,
                  borderBottomWidth: 5,
                }}
              >
                <span
                  style={{
                    fontFamily: FONTS.display,
                    fontWeight: 900,
                    fontSize: 14,
                    color: PALETTE.slateCharcoal,
                    textTransform: 'uppercase',
                  }}
                >
                  {tc.label}
                </span>
                <span
                  style={{
                    padding: '2px 7px',
                    borderRadius: 6,
                    backgroundColor:
                      tc.relation === 'all_different' ? PALETTE.prismViolet : PALETTE.tealSurface,
                    fontFamily: FONTS.mono,
                    fontWeight: 900,
                    fontSize: 12,
                    color: PALETTE.canvasWhite,
                  }}
                >
                  {tc.relation === 'all_different' ? 'ALL DIFF' : 'ALL SAME'}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
