import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { formatBigNumber } from '@/utils/bigNumber';
import { DamageStoryRace } from '../kit/DamageStoryRace';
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
 * Scene 6: Damage Autopsy — Headline stats strip (`71.4T DMG · 108 SETS · 0 MISTAKES · 52 EVOS`)
 * paired with the animated cumulative `DamageStoryRace` curve, inflection callout pin, and MVP Crown!
 */
export const DamageAutopsyScene: React.FC<SceneComponentProps> = ({
  dossier,
  scene,
  globalProgress,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerPop = spring({ frame, fps, config: SPRINGS.snappy });

  const stats = [
    {
      label: 'TOTAL DMG',
      value: formatBigNumber(dossier.totalDamage),
      icon: 'lorc/bright-explosion',
      accent: PALETTE.actionYellow,
      textColor: PALETTE.deepOnyx,
    },
    {
      label: 'SETS CLEARED',
      value: `${dossier.totalSets}`,
      icon: 'lorc/crystal-shine',
      accent: PALETTE.tealSurface,
      textColor: PALETTE.canvasWhite,
    },
    {
      label: 'MISTAKES',
      value: `${dossier.mistakes}`,
      icon: 'lorc/checked-shield',
      accent: dossier.mistakes === 0 ? '#15803D' : PALETTE.impactOrange,
      textColor: PALETTE.canvasWhite,
    },
    {
      label: dossier.evolutionsTriggered > 0 ? 'EVOS FIRED' : 'CLEAR TIME',
      value:
        dossier.evolutionsTriggered > 0
          ? `${dossier.evolutionsTriggered}`
          : formatDurationMs(dossier.clearMs),
      icon: dossier.evolutionsTriggered > 0 ? 'sbed/electric' : 'lorc/stopwatch',
      accent: PALETTE.violetDeep,
      textColor: PALETTE.canvasWhite,
    },
  ];

  return (
    <SafeZoneFrame
      theme={dossier.mode === 'summit' ? 'summit' : 'walnut'}
      kicker={scene.kicker || 'DAMAGE AUTOPSY'}
      globalProgress={globalProgress}
      rightPill={`${formatDurationMs(dossier.clearMs)} CLEAR`}
    >
      <div
        style={{
          position: 'absolute',
          top: SAFE.top + 8,
          bottom: SAFE.bottom + 148,
          left: SAFE.left,
          width: SAFE_W,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: 20,
        }}
      >
        {/* Headline */}
        <div
          style={{
            textAlign: 'center',
            fontFamily: FONTS.display,
            fontWeight: 900,
            fontSize: 48,
            lineHeight: 1.04,
            color: PALETTE.canvasWhite,
            WebkitTextStroke: `3.5px ${PALETTE.deepOnyx}`,
            paintOrder: 'stroke fill',
            textShadow: '0 6px 0 rgba(18,18,18,0.65)',
            transform: `translateY(${((1 - headerPop) * 16).toFixed(1)}px)`,
          }}
        >
          {scene.headline}
        </div>

        {/* 4 Chunky Tabular Headline Stat Cards */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            gap: 12,
            width: SAFE_W,
          }}
        >
          {stats.map((st, idx) => {
            const pop = spring({
              frame: Math.max(0, frame - (3 + idx * 3)),
              fps,
              config: SPRINGS.pop,
            });
            return (
              <div
                key={st.label}
                style={{
                  ...storybookCardStyle({
                    bg: st.accent,
                    borderColor: PALETTE.deepOnyx,
                    borderWidth: 4,
                    ledgeHeight: 8,
                    radius: 18,
                  }),
                  padding: '10px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                  transform: `scale(${(0.75 + pop * 0.25).toFixed(3)})`,
                  opacity: Math.min(1, pop * 1.4),
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <GameIcon name={st.icon} size={16} color={st.textColor} shadow={false} />
                  <span
                    style={{
                      fontFamily: FONTS.display,
                      fontWeight: 900,
                      fontSize: 12,
                      color: st.textColor,
                      letterSpacing: '0.05em',
                      opacity: 0.9,
                    }}
                  >
                    {st.label}
                  </span>
                </div>
                <span
                  style={{
                    fontFamily: FONTS.mono,
                    fontWeight: 900,
                    fontSize: 34,
                    lineHeight: 1.05,
                    color: st.textColor,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  {st.value}
                </span>
              </div>
            );
          })}
        </div>

        {/* Pure Frame-Driven DamageStory Chart + Ranked Damage Source Bars */}
        <DamageStoryRace dossier={dossier} startFrame={8} />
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
