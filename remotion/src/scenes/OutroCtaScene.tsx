import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { formatBigNumber } from '@/utils/bigNumber';
import { FighterStageSprite } from '../kit/FighterStageSprite';
import { GameIcon } from '../kit/GameIcon';
import { KineticCaptions } from '../kit/KineticCaptions';
import { SafeZoneFrame } from '../kit/SafeZoneFrame';
import {
  FONTS,
  formatDurationMs,
  PALETTE,
  SAFE,
  SAFE_W,
  SPRINGS,
  storybookCardStyle,
} from '../kit/tokens';
import type { SceneComponentProps } from './ColdOpenHookScene';

/**
 * Scene 7: Outro & Challenge Ticket CTA — Tactile Ivory Cardstock Victory/Challenge ticket
 * (`PLAY TRIOEVO.COM · BEAT JARED'S RUN`) with celebratory Mashimaro Fighter trophy pose,
 * 3-Star rating, and shareable replay code pill!
 */
export const OutroCtaScene: React.FC<SceneComponentProps> = ({
  dossier,
  scene,
  globalProgress,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tSec = frame / fps;

  const ticketPop = spring({ frame: Math.max(0, frame - 2), fps, config: SPRINGS.slam });
  const ctaPop = spring({
    frame: Math.max(0, frame - Math.round(fps * 0.35)),
    fps,
    config: SPRINGS.pop,
  });
  const cheerBounce = Math.abs(Math.sin(tSec * 4.4)) * 0.85;
  const ctaPulse = 1 + Math.sin(tSec * 5.2) * 0.025;

  const cleanCode = (dossier.replayId || 'TRIOEVO').toUpperCase();
  const playerUpper = (dossier.displayName || 'THIS').toUpperCase();

  return (
    <SafeZoneFrame
      theme="storybook"
      kicker={scene.kicker || 'CHALLENGE ISSUED'}
      globalProgress={globalProgress}
      rightPill="TRIOEVO.COM"
    >
      {/* Celebratory Confetti Stars */}
      <svg
        width={1080}
        height={1920}
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0.85 }}
      >
        {Array.from({ length: 18 }).map((_, i) => {
          const x = 90 + ((i * 173) % 860);
          const baseY = 160 + ((i * 211) % 1080);
          const y = baseY + Math.sin(tSec * 2.5 + i) * 18;
          const rot = tSec * 70 * (i % 2 === 0 ? 1 : -1) + i * 35;
          const col =
            i % 4 === 0
              ? PALETTE.actionYellow
              : i % 4 === 1
                ? PALETTE.logicTeal
                : i % 4 === 2
                  ? PALETTE.prismViolet
                  : PALETTE.animeRed;
          return (
            <rect
              key={i}
              x={x}
              y={y}
              width={i % 2 === 0 ? 18 : 13}
              height={i % 2 === 0 ? 18 : 13}
              rx={4}
              fill={col}
              stroke={PALETTE.deepOnyx}
              strokeWidth={2.5}
              transform={`rotate(${rot.toFixed(1)} ${x + 8} ${y + 8})`}
            />
          );
        })}
      </svg>

      {/* Main Tactile Victory / Challenge Ticket */}
      <div
        style={{
          position: 'absolute',
          top: SAFE.top + 8,
          bottom: SAFE.bottom + 148,
          left: SAFE.left,
          width: SAFE_W,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 24,
        }}
      >
        <div
          style={{
            ...storybookCardStyle({
              bg: PALETTE.ivoryCard,
              borderColor: PALETTE.deepOnyx,
              borderWidth: 5.5,
              ledgeHeight: 14,
              radius: 32,
            }),
            width: SAFE_W,
            padding: '32px 34px 30px',
            position: 'relative',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 18,
            transform: `scale(${(0.75 + ticketPop * 0.25).toFixed(3)}) translateY(${((1 - ticketPop) * 40).toFixed(1)}px)`,
          }}
        >
          {/* Top Eyebrow Ribbon */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 22px',
              borderRadius: 999,
              backgroundColor: PALETTE.deepOnyx,
              color: PALETTE.actionYellow,
              fontFamily: FONTS.mono,
              fontWeight: 900,
              fontSize: 18,
              letterSpacing: '0.08em',
            }}
          >
            <GameIcon name="lorc/trophy" size={22} color={PALETTE.actionYellow} shadow={false} />
            <span>{dossier.won ? 'OFFICIAL VICTORY TICKET' : 'OFFICIAL RUN TICKET'}</span>
          </div>

          {/* 3-Star Victory Rating (chunky inked 5-point storybook stars) */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            {[1, 2, 3].map((starIdx) => {
              const earned = starIdx <= Math.max(1, dossier.stars);
              const starPop = spring({
                frame: Math.max(0, frame - (10 + starIdx * 4)),
                fps,
                config: SPRINGS.slam,
              });
              const sz = starIdx === 2 ? 72 : 58;
              return (
                <div
                  key={starIdx}
                  style={{
                    transform: `scale(${(0.4 + starPop * 0.6).toFixed(3)}) translateY(${starIdx === 2 ? -10 : 0}px)`,
                  }}
                >
                  <svg width={sz} height={sz} viewBox="0 0 64 64" style={{ display: 'block', overflow: 'visible' }}>
                    <polygon
                      points="32,5 40,22 59,24 45,37 49,56 32,46 15,56 19,37 5,24 24,22"
                      fill={PALETTE.deepOnyx}
                      transform="translate(3 4)"
                      opacity={0.85}
                    />
                    <polygon
                      points="32,5 40,22 59,24 45,37 49,56 32,46 15,56 19,37 5,24 24,22"
                      fill={earned ? PALETTE.actionYellow : '#D6D3D1'}
                      stroke={PALETTE.deepOnyx}
                      strokeWidth={4}
                      strokeLinejoin="round"
                    />
                    {earned && (
                      <polygon
                        points="32,12 36,23 47,25 38,31 32,20 26,31 17,25 28,23"
                        fill="#FFFDF5"
                        opacity={0.55}
                      />
                    )}
                  </svg>
                </div>
              );
            })}
          </div>

          {/* Mashimaro Fighter Celebratory Trophy Pose */}
          <div
            style={{
              width: 310,
              height: 300,
              borderRadius: 32,
              background: 'radial-gradient(circle at 50% 42%, #FFFBEB 0%, #F4EFEA 72%, #E7DDD3 100%)',
              border: `4.5px solid ${PALETTE.deepOnyx}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <FighterStageSprite
              fighter={dossier.fighter}
              wardrobe={dossier.wardrobe}
              size={285}
              emotion="victory_proud"
              cheer={cheerBounce}
              auraColor={PALETTE.actionYellow}
            />
          </div>

          {/* Ticket Headline */}
          <div
            style={{
              textAlign: 'center',
              fontFamily: FONTS.display,
              fontWeight: 900,
              fontSize: 54,
              lineHeight: 1.02,
              color: PALETTE.deepOnyx,
              letterSpacing: '-0.025em',
            }}
          >
            {scene.headline || `BEAT ${playerUpper}'S RUN!`}
          </div>

          {/* Compact Record Summary Strip */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexWrap: 'wrap',
              gap: 12,
            }}
          >
            <span
              style={{
                padding: '8px 16px',
                borderRadius: 14,
                backgroundColor: PALETTE.paperBeige,
                border: `3px solid ${PALETTE.deepOnyx}`,
                fontFamily: FONTS.mono,
                fontWeight: 900,
                fontSize: 20,
                color: PALETTE.deepOnyx,
              }}
            >
              {formatBigNumber(dossier.totalDamage)} DMG
            </span>
            <span
              style={{
                padding: '8px 16px',
                borderRadius: 14,
                backgroundColor: PALETTE.paperBeige,
                border: `3px solid ${PALETTE.deepOnyx}`,
                fontFamily: FONTS.mono,
                fontWeight: 900,
                fontSize: 20,
                color: PALETTE.tealSurface,
              }}
            >
              {dossier.totalSets} SETS · {formatDurationMs(dossier.clearMs)}
            </span>
            <span
              style={{
                padding: '8px 16px',
                borderRadius: 14,
                backgroundColor: PALETTE.paperBeige,
                border: `3px solid ${PALETTE.deepOnyx}`,
                fontFamily: FONTS.mono,
                fontWeight: 900,
                fontSize: 20,
                color: PALETTE.violetDeep,
              }}
            >
              {dossier.fighter}
            </span>
          </div>

          {/* Perforated Ticket Divider */}
          <div
            style={{
              width: '100%',
              borderTop: `4px dashed ${PALETTE.slateCharcoal}`,
              opacity: 0.35,
              margin: '4px 0',
            }}
          />

          {/* Bold Action Yellow CTA Button + Replay Code */}
          <div
            style={{
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 14,
              transform: `scale(${((0.8 + ctaPop * 0.2) * ctaPulse).toFixed(3)})`,
            }}
          >
            <div
              style={{
                width: '100%',
                padding: '20px 28px',
                borderRadius: 22,
                backgroundColor: PALETTE.actionYellow,
                border: `5px solid ${PALETTE.deepOnyx}`,
                borderBottomWidth: 11,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 14,
                boxShadow: '0 12px 24px rgba(0,0,0,0.22)',
                boxSizing: 'border-box',
              }}
            >
              <GameIcon name="lorc/crossed-swords" size={34} color={PALETTE.deepOnyx} shadow={false} />
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontWeight: 900,
                  fontSize: 34,
                  color: PALETTE.deepOnyx,
                  letterSpacing: '0.02em',
                }}
              >
                PLAY FREE AT TRIOEVO.COM
              </span>
            </div>

            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 20px',
                borderRadius: 999,
                backgroundColor: PALETTE.deepOnyx,
                color: PALETTE.ivoryCard,
                fontFamily: FONTS.mono,
                fontWeight: 800,
                fontSize: 19,
                letterSpacing: '0.06em',
              }}
            >
              <GameIcon name="lorc/bookmarklet" size={20} color={PALETTE.actionYellow} shadow={false} />
              <span>REPLAY: TRIOEVO.COM/R/{cleanCode}</span>
            </div>
          </div>
        </div>
      </div>

      <KineticCaptions
        captions={scene.captions}
        fallbackText={scene.narration}
        emphasisWords={scene.emphasisWords}
        startOffsetSec={scene.voiceStartOffsetSec}
        sceneDurationSec={scene.durationSec}
      />
    </SafeZoneFrame>
  );
};
