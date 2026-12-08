import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { FONTS, PALETTE, STAGE_H, STAGE_W } from './tokens';

export interface ImpactFrameProps {
  /** Frame when the impact flash fires (relative to parent `<Sequence>`). */
  triggerFrame: number;
  /** Length of the impact flash in frames (default: `5` frames at 60fps / `3` at 30fps). */
  durationFrames?: number;
  /** Optional explosive comic callout text stamped across the flash (e.g. `"5.28T!"`, `"K.O.!"`). */
  calloutText?: string;
  /** Focal point X/Y in 1080×1920 stage space (default: center-upper arena). */
  focalX?: number;
  focalY?: number;
}

/**
 * Persona / Spider-Verse 3–5 frame high-contrast black-and-white + Action Yellow radial speedline
 * comic impact cut-in. Fires strictly on climax frames for unmistakable anime impact punch.
 */
export const ImpactFrame: React.FC<ImpactFrameProps> = ({
  triggerFrame,
  durationFrames = 5,
  calloutText,
  focalX = STAGE_W * 0.54,
  focalY = STAGE_H * 0.38,
}) => {
  const frame = useCurrentFrame();
  const dt = frame - triggerFrame;
  if (dt < 0 || dt >= durationFrames) return null;

  // Frame 0: stark pure white flash + onyx speedlines
  // Frame 1: inverted pure onyx + blinding Action Yellow radial spikes
  // Frame 2: high-contrast Action Yellow + crimson halftone smash
  // Frame 3+: crisp bright snap fade-out
  const phase = dt % 3;
  const bg =
    phase === 0 ? PALETTE.canvasWhite : phase === 1 ? PALETTE.deepOnyx : PALETTE.actionYellow;
  const spikePrimary =
    phase === 0 ? PALETTE.deepOnyx : phase === 1 ? PALETTE.actionYellow : PALETTE.deepOnyx;
  const spikeSecondary =
    phase === 0 ? PALETTE.actionYellow : phase === 1 ? PALETTE.canvasWhite : PALETTE.animeRed;

  const opacity = dt === durationFrames - 1 ? 0.72 : 0.96;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: bg,
        opacity,
        zIndex: 120,
        pointerEvents: 'none',
        overflow: 'hidden',
      }}
    >
      {/* Radial Anime Speedlines & Starburst Shards */}
      <svg
        width={STAGE_W}
        height={STAGE_H}
        viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}
        style={{ position: 'absolute', inset: 0 }}
      >
        {Array.from({ length: 32 }).map((_, i) => {
          const angle = (i / 32) * Math.PI * 2 + dt * 0.08;
          const innerR = i % 2 === 0 ? 115 : 195;
          const outerR = 1480;
          const halfSpread = i % 3 === 0 ? 0.048 : 0.024;
          const x1 = focalX + Math.cos(angle) * innerR;
          const y1 = focalY + Math.sin(angle) * innerR;
          const x2 = focalX + Math.cos(angle - halfSpread) * outerR;
          const y2 = focalY + Math.sin(angle - halfSpread) * outerR;
          const x3 = focalX + Math.cos(angle + halfSpread) * outerR;
          const y3 = focalY + Math.sin(angle + halfSpread) * outerR;
          return (
            <polygon
              key={i}
              points={`${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x3.toFixed(1)},${y3.toFixed(1)}`}
              fill={i % 2 === 0 ? spikePrimary : spikeSecondary}
            />
          );
        })}

        {/* Jagged Center Comic Flash Star */}
        <polygon
          points={Array.from({ length: 24 })
            .map((_, i) => {
              const a = (i / 24) * Math.PI * 2 + dt * 0.15;
              const r = i % 2 === 0 ? 270 : 120;
              return `${(focalX + Math.cos(a) * r).toFixed(1)},${(focalY + Math.sin(a) * r).toFixed(1)}`;
            })
            .join(' ')}
          fill={phase === 1 ? PALETTE.canvasWhite : PALETTE.actionYellow}
          stroke={PALETTE.deepOnyx}
          strokeWidth={10}
          strokeLinejoin="miter"
        />
      </svg>

      {/* Optional Giant Comic Impact Stamp */}
      {calloutText && (
        <div
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: focalY - 76,
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <div
            style={{
              fontFamily: FONTS.display,
              fontWeight: 900,
              fontSize: 138,
              lineHeight: 0.95,
              color: phase === 1 ? PALETTE.deepOnyx : PALETTE.canvasWhite,
              WebkitTextStroke: `8px ${PALETTE.deepOnyx}`,
              paintOrder: 'stroke fill',
              letterSpacing: '-0.03em',
              transform: `rotate(${phase === 1 ? -6 : 5}deg) scale(${phase === 0 ? 1.18 : 1.05})`,
              textShadow: `10px 10px 0 ${PALETTE.deepOnyx}`,
            }}
          >
            {calloutText}
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};
