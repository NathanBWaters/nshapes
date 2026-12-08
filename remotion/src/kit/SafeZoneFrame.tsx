import React from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { GameIcon } from './GameIcon';
import { FONTS, PALETTE, SAFE, SAFE_W, STAGE_H, STAGE_W } from './tokens';

export type StageBackdropTheme = 'storybook' | 'walnut' | 'onyx' | 'summit';

export interface SafeZoneFrameProps {
  theme?: StageBackdropTheme;
  /** Scene chapter kicker shown inside the persistent top-left comic pill. */
  kicker?: string;
  /** Global video progress `0..1` for the sleek top ticker bar. */
  globalProgress?: number;
  /** Optional top-right micro badge (strictly kept inside safe right margin `136px`). */
  rightPill?: string;
  /** Hide top chrome (e.g. during stark full-frame ImpactFrame cut-ins). */
  hideChrome?: boolean;
  children: React.ReactNode;
}

const BACKDROP_STYLES: Record<
  StageBackdropTheme,
  { bg: string; dotColor: string; gridColor: string; pillBg: string; pillText: string }
> = {
  storybook: {
    bg: 'radial-gradient(ellipse at 32% 18%, #FFFDF7 0%, #F4EFEA 55%, #E7DDD3 100%)',
    dotColor: 'rgba(56, 56, 56, 0.08)',
    gridColor: 'rgba(56, 56, 56, 0.05)',
    pillBg: PALETTE.deepOnyx,
    pillText: PALETTE.actionYellow,
  },
  walnut: {
    bg: 'radial-gradient(ellipse at 35% 15%, #463E38 0%, #322E2B 58%, #211D1B 100%)',
    dotColor: 'rgba(255, 253, 247, 0.07)',
    gridColor: 'rgba(255, 222, 0, 0.04)',
    pillBg: PALETTE.actionYellow,
    pillText: PALETTE.deepOnyx,
  },
  onyx: {
    bg: 'radial-gradient(ellipse at 50% 24%, #242129 0%, #16141A 55%, #0D0C10 100%)',
    dotColor: 'rgba(255, 222, 0, 0.07)',
    gridColor: 'rgba(192, 132, 252, 0.06)',
    pillBg: PALETTE.actionYellow,
    pillText: PALETTE.deepOnyx,
  },
  summit: {
    bg: 'radial-gradient(ellipse at 30% 12%, #3A2C63 0%, #241B40 52%, #151026 100%)',
    dotColor: 'rgba(255, 222, 0, 0.09)',
    gridColor: 'rgba(192, 132, 252, 0.07)',
    pillBg: PALETTE.actionYellow,
    pillText: PALETTE.deepOnyx,
  },
};

/**
 * Tabletop Storybook backdrop + TikTok/Reels/Shorts Safe-Zone layout frame.
 * Enforces `DIRECTOR_SAFE_ZONE` (`top: 144, bottom: 336, left: 44, right: 136`) so NO captions,
 * badges, or headlines are ever obscured by short-form video player UI icons.
 */
export const SafeZoneFrame: React.FC<SafeZoneFrameProps> = ({
  theme = 'walnut',
  kicker,
  globalProgress = 0,
  rightPill,
  hideChrome = false,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palette = BACKDROP_STYLES[theme];
  const drift = ((frame / fps) * 14) % 36;

  return (
    <AbsoluteFill
      style={{
        width: STAGE_W,
        height: STAGE_H,
        background: palette.bg,
        overflow: 'hidden',
        fontFamily: FONTS.body,
      }}
    >
      {/* Subtle Comic Halftone Paper-Dot Texture */}
      <div
        style={{
          position: 'absolute',
          inset: -40,
          backgroundImage: `radial-gradient(${palette.dotColor} 2px, transparent 2px)`,
          backgroundSize: '24px 24px',
          backgroundPosition: `${drift}px ${drift * 0.6}px`,
          pointerEvents: 'none',
        }}
      />

      {/* Subtle Storybook Vignette Framing */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            theme === 'storybook'
              ? 'radial-gradient(ellipse at center, transparent 62%, rgba(35,26,22,0.16) 100%)'
              : 'radial-gradient(ellipse at center, transparent 56%, rgba(0,0,0,0.48) 100%)',
          pointerEvents: 'none',
        }}
      />

      {/* Persistent Top Safe-Zone Brand Pill + Progress Ticker */}
      {!hideChrome && (
        <div
          style={{
            position: 'absolute',
            top: SAFE.top - 56,
            left: SAFE.left,
            width: SAFE_W,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            zIndex: 60,
            pointerEvents: 'none',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '7px 16px',
                borderRadius: 999,
                backgroundColor: palette.pillBg,
                border: `3px solid ${PALETTE.deepOnyx}`,
                borderBottomWidth: 5,
                boxShadow: '0 6px 16px rgba(0,0,0,0.28)',
              }}
            >
              <GameIcon
                name="lorc/crystal-shine"
                size={18}
                color={palette.pillText}
                shadow={false}
              />
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontWeight: 900,
                  fontSize: 16,
                  letterSpacing: '0.08em',
                  color: palette.pillText,
                  textTransform: 'uppercase',
                }}
              >
                TRIO EVO
              </span>
              <span
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: palette.pillText,
                  opacity: 0.6,
                }}
              />
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontWeight: 800,
                  fontSize: 14,
                  letterSpacing: '0.06em',
                  color: palette.pillText,
                  textTransform: 'uppercase',
                }}
              >
                {kicker || "DIRECTOR'S CUT"}
              </span>
            </div>

            {rightPill && (
              <div
                style={{
                  padding: '6px 14px',
                  borderRadius: 999,
                  backgroundColor: 'rgba(18,18,18,0.78)',
                  border: `2.5px solid rgba(255,253,247,0.24)`,
                  fontFamily: FONTS.mono,
                  fontWeight: 800,
                  fontSize: 14,
                  color: PALETTE.ivoryCard,
                  letterSpacing: '0.05em',
                }}
              >
                {rightPill}
              </div>
            )}
          </div>

          {/* Crisp Progress Ticker Bar */}
          <div
            style={{
              width: '100%',
              height: 6,
              borderRadius: 999,
              backgroundColor:
                theme === 'storybook' ? 'rgba(56,56,56,0.16)' : 'rgba(255,253,247,0.16)',
              overflow: 'hidden',
              border: `1.5px solid rgba(18,18,18,0.35)`,
            }}
          >
            <div
              style={{
                width: `${Math.max(2, Math.min(100, globalProgress * 100)).toFixed(2)}%`,
                height: '100%',
                borderRadius: 999,
                background: `linear-gradient(90deg, ${PALETTE.actionYellow} 0%, ${PALETTE.logicTeal} 100%)`,
              }}
            />
          </div>
        </div>
      )}

      {/* Main Content Container */}
      <AbsoluteFill>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};
