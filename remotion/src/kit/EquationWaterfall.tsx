import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { EquationStep } from '@/director/storyboardSchema';
import { GameIcon } from './GameIcon';
import { FONTS, PALETTE, SPRINGS } from './tokens';

export interface EquationWaterfallProps {
  steps: readonly EquationStep[];
  /** Frame when the waterfall begins slamming in (relative to scene start). */
  startFrame: number;
  /** Frames between each equation block slam (default: 7 frames at 60fps / 4 at 30fps). */
  staggerFrames?: number;
  /** Compact horizontal wrap mode vs tall vertical stack. */
  compact?: boolean;
  style?: React.CSSProperties;
}

const ACCENT_COLORS: Record<
  EquationStep['accent'],
  { bg: string; text: string; border: string; pill: string }
> = {
  gold: {
    bg: PALETTE.actionYellow,
    text: PALETTE.deepOnyx,
    border: PALETTE.deepOnyx,
    pill: '#B45309',
  },
  teal: {
    bg: PALETTE.tealSurface,
    text: PALETTE.canvasWhite,
    border: PALETTE.deepOnyx,
    pill: '#99F6E4',
  },
  crimson: {
    bg: PALETTE.impactCrimson,
    text: PALETTE.canvasWhite,
    border: PALETTE.deepOnyx,
    pill: '#FECACA',
  },
  violet: {
    bg: PALETTE.violetDeep,
    text: PALETTE.canvasWhite,
    border: PALETTE.deepOnyx,
    pill: '#E9D5FF',
  },
  ink: {
    bg: PALETTE.ivoryCard,
    text: PALETTE.deepOnyx,
    border: PALETTE.slateCharcoal,
    pill: '#64748B',
  },
};

/**
 * Cascading `JetBrains Mono` tabular-nums damage equation waterfall (`BASE` -> `×RAINBOW` ->
 * `×SURGE` -> `×EVO` -> `= 5.28T!`). Slams in sequentially with overshoot springs + gold star burst!
 */
export const EquationWaterfall: React.FC<EquationWaterfallProps> = ({
  steps,
  startFrame,
  staggerFrames,
  compact = false,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const stepStride = staggerFrames ?? Math.max(4, Math.round(fps * 0.13));

  if (frame < startFrame || steps.length === 0) return null;

  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'center',
        gap: compact ? 10 : 12,
        ...style,
      }}
    >
      {steps.map((step, idx) => {
        const localFrame = frame - (startFrame + idx * stepStride);
        if (localFrame < 0) return null;

        const isTotal = step.kind === 'total';
        const pop = spring({
          frame: localFrame,
          fps,
          config: isTotal ? SPRINGS.slam : SPRINGS.pop,
        });
        const colors = ACCENT_COLORS[step.accent] ?? ACCENT_COLORS.ink;
        const scale = (isTotal ? 1.06 : 1) * (0.45 + pop * 0.55);

        return (
          <React.Fragment key={`${step.label}-${idx}`}>
            {idx > 0 && (
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontWeight: 900,
                  fontSize: compact ? 22 : 26,
                  color: PALETTE.actionYellow,
                  WebkitTextStroke: `2px ${PALETTE.deepOnyx}`,
                  paintOrder: 'stroke fill',
                  opacity: Math.min(1, pop * 1.4),
                }}
              >
                {isTotal ? '=' : '→'}
              </span>
            )}
            <div
              style={{
                display: 'inline-flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: isTotal
                  ? compact
                    ? '10px 22px'
                    : '12px 26px'
                  : compact
                    ? '7px 14px'
                    : '8px 18px',
                borderRadius: isTotal ? 18 : 14,
                backgroundColor: colors.bg,
                border: `${isTotal ? 4.5 : 3.5}px solid ${colors.border}`,
                borderBottomWidth: isTotal ? 9 : 7,
                boxShadow: isTotal
                  ? '0 0 28px rgba(255, 222, 0, 0.72), 0 12px 24px rgba(0,0,0,0.45)'
                  : '0 8px 16px rgba(0,0,0,0.3)',
                transform: `scale(${scale.toFixed(3)}) translateY(${((1 - pop) * 18).toFixed(1)}px)`,
                opacity: Math.min(1, pop * 1.6),
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                  fontFamily: FONTS.display,
                  fontWeight: 900,
                  fontSize: compact ? 11 : 13,
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase',
                  color: colors.text,
                  opacity: 0.85,
                }}
              >
                {isTotal && (
                  <GameIcon
                    name="lorc/bright-explosion"
                    size={16}
                    color={colors.text}
                    shadow={false}
                  />
                )}
                <span>{step.label}</span>
              </div>
              <div
                style={{
                  fontFamily: FONTS.mono,
                  fontWeight: 900,
                  fontSize: isTotal ? (compact ? 34 : 42) : compact ? 22 : 26,
                  lineHeight: 1.05,
                  fontVariantNumeric: 'tabular-nums',
                  color: colors.text,
                  marginTop: 2,
                }}
              >
                {step.valueText}
              </div>
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};
