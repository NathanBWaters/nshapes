import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type {
  DirectorScenePlan,
  MatchAnalysisDossier,
} from '@/director/storyboardSchema';
import { formatBigNumber } from '@/utils/bigNumber';
import { CameraRig } from '../kit/CameraRig';
import { FighterStageSprite } from '../kit/FighterStageSprite';
import { FoeStageSprite } from '../kit/FoeStageSprite';
import { GameIcon } from '../kit/GameIcon';
import { ImpactFrame } from '../kit/ImpactFrame';
import { KineticCaptions } from '../kit/KineticCaptions';
import { SafeZoneFrame } from '../kit/SafeZoneFrame';
import {
  FONTS,
  PALETTE,
  SAFE,
  SAFE_W,
  SPRINGS,
  storybookCardStyle,
} from '../kit/tokens';

export interface SceneComponentProps {
  dossier: MatchAnalysisDossier;
  scene: DirectorScenePlan;
  durationFrames: number;
  globalProgress: number;
}

/**
 * Scene 1: Cold Open Hook — Flash-forward glimpse of the biggest explosion / KO,
 * giant comic headline slam, Fighter vs. Boss clash plate, and suspense teaser!
 */
export const ColdOpenHookScene: React.FC<SceneComponentProps> = ({
  dossier,
  scene,
  durationFrames,
  globalProgress,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const impactAt = Math.round(fps * 0.28);
  const headlinePop = spring({
    frame: Math.max(0, frame - 2),
    fps,
    config: SPRINGS.slam,
  });
  const clashPop = spring({
    frame: Math.max(0, frame - Math.round(fps * 0.22)),
    fps,
    config: SPRINGS.pop,
  });
  const bigNumPop = spring({
    frame: Math.max(0, frame - (impactAt + 3)),
    fps,
    config: SPRINGS.slam,
  });

  const zoom = 1 + Math.min(0.06, (frame / Math.max(1, durationFrames)) * 0.06);
  const hitFlash =
    frame >= impactAt && frame < impactAt + Math.round(fps * 0.32)
      ? 1 - (frame - impactAt) / Math.round(fps * 0.32)
      : 0;

  return (
    <SafeZoneFrame
      theme={dossier.mode === 'summit' ? 'summit' : 'onyx'}
      kicker={scene.kicker || 'COLD OPEN'}
      globalProgress={globalProgress}
      rightPill={dossier.recordedMeta?.leaderboardRank ? `#${dossier.recordedMeta.leaderboardRank} GLOBAL` : dossier.mode.toUpperCase()}
    >
      <CameraRig
        zoom={zoom}
        impacts={[
          { atFrame: impactAt, intensity: 24, durationFrames: Math.round(fps * 0.32) },
        ]}
      >
        {/* Radial Speedlines Backdrop */}
        <svg
          width={1080}
          height={1920}
          style={{ position: 'absolute', inset: 0, opacity: 0.22, pointerEvents: 'none' }}
        >
          {Array.from({ length: 24 }).map((_, i) => {
            const a = (i / 24) * Math.PI * 2 + (frame / fps) * 0.25;
            const cx = 494;
            const cy = 780;
            return (
              <polygon
                key={i}
                points={`${cx},${cy} ${cx + Math.cos(a - 0.03) * 1400},${cy + Math.sin(a - 0.03) * 1400} ${cx + Math.cos(a + 0.03) * 1400},${cy + Math.sin(a + 0.03) * 1400}`}
                fill={i % 2 === 0 ? PALETTE.actionYellow : PALETTE.prismViolet}
              />
            );
          })}
        </svg>

        {/* Safe-Zone Vertical Stack (balanced above KineticCaptions) */}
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
            gap: 26,
          }}
        >
          {/* Eyebrow Player Tag */}
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 20px',
              borderRadius: 999,
              backgroundColor: PALETTE.actionYellow,
              border: `4px solid ${PALETTE.deepOnyx}`,
              borderBottomWidth: 7,
              transform: `scale(${(0.75 + headlinePop * 0.25).toFixed(3)})`,
            }}
          >
            <GameIcon name="lorc/trophy" size={22} color={PALETTE.deepOnyx} shadow={false} />
            <span
              style={{
                fontFamily: FONTS.display,
                fontWeight: 900,
                fontSize: 20,
                color: PALETTE.deepOnyx,
                letterSpacing: '0.05em',
                textTransform: 'uppercase',
              }}
            >
              {dossier.displayName} · {dossier.levelName}
            </span>
          </div>

          {/* Giant Comic Headline Slam */}
          <div
            style={{
              textAlign: 'center',
              fontFamily: FONTS.display,
              fontWeight: 900,
              fontSize: 74,
              lineHeight: 0.98,
              color: PALETTE.canvasWhite,
              letterSpacing: '-0.03em',
              WebkitTextStroke: `5px ${PALETTE.deepOnyx}`,
              paintOrder: 'stroke fill',
              textShadow: `0 10px 0 ${PALETTE.deepOnyx}, 0 18px 34px rgba(0,0,0,0.55)`,
              transform: `scale(${(0.6 + headlinePop * 0.4).toFixed(3)}) translateY(${((1 - headlinePop) * -30).toFixed(1)}px)`,
              maxWidth: SAFE_W - 12,
            }}
          >
            {scene.headline}
          </div>

          {/* Flash-Forward Arena Clash Plate */}
          <div
            style={{
              ...storybookCardStyle({
                bg: PALETTE.ivoryCard,
                borderColor: PALETTE.deepOnyx,
                borderWidth: 5,
                ledgeHeight: 12,
                radius: 28,
              }),
              width: SAFE_W,
              padding: '26px 28px 22px',
              position: 'relative',
              overflow: 'hidden',
              background:
                'linear-gradient(135deg, #FFFDF7 0%, #F5F0FF 52%, #FFE4E6 100%)',
              transform: `scale(${(0.84 + clashPop * 0.16).toFixed(3)})`,
            }}
          >
            {/* Diagonal Comic Clash Divider */}
            <div
              style={{
                position: 'absolute',
                top: -40,
                bottom: -40,
                left: '48%',
                width: 10,
                backgroundColor: PALETTE.deepOnyx,
                transform: 'rotate(11deg)',
                opacity: 0.18,
              }}
            />

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                position: 'relative',
                zIndex: 2,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 320 }}>
                <FighterStageSprite
                  fighter={dossier.fighter}
                  wardrobe={dossier.wardrobe}
                  size={290}
                  emotion="attack_fierce"
                  lunge={hitFlash * 0.85}
                  auraColor={PALETTE.actionYellow}
                />
                <div
                  style={{
                    marginTop: -6,
                    padding: '6px 18px',
                    borderRadius: 999,
                    backgroundColor: PALETTE.deepOnyx,
                    color: PALETTE.actionYellow,
                    fontFamily: FONTS.display,
                    fontWeight: 900,
                    fontSize: 20,
                  }}
                >
                  {dossier.fighter}
                </div>
              </div>

              {/* Center VS + Explosion Burst */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <div
                  style={{
                    width: 84,
                    height: 84,
                    borderRadius: 999,
                    backgroundColor: PALETTE.animeRed,
                    border: `5px solid ${PALETTE.deepOnyx}`,
                    borderBottomWidth: 9,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontFamily: FONTS.display,
                    fontWeight: 900,
                    fontSize: 32,
                    color: PALETTE.canvasWhite,
                    transform: 'rotate(-8deg)',
                    boxShadow: '0 8px 20px rgba(220,38,38,0.45)',
                  }}
                >
                  VS
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: 320 }}>
                <FoeStageSprite
                  foeName={dossier.foeName}
                  foeIcon={dossier.foeIcon}
                  tier={dossier.foeTier}
                  size={278}
                  hitFlash={hitFlash}
                  staggered={hitFlash > 0.2}
                />
                <div
                  style={{
                    marginTop: 6,
                    padding: '6px 18px',
                    borderRadius: 999,
                    backgroundColor: PALETTE.impactCrimson,
                    border: `3px solid ${PALETTE.deepOnyx}`,
                    color: PALETTE.canvasWhite,
                    fontFamily: FONTS.display,
                    fontWeight: 900,
                    fontSize: 20,
                  }}
                >
                  {dossier.foeName}
                </div>
              </div>
            </div>
          </div>

          {/* Massive Damage Teaser Stamp */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 18,
              width: SAFE_W,
              transform: `scale(${(0.5 + bigNumPop * 0.5).toFixed(3)})`,
              opacity: Math.min(1, bigNumPop * 1.5),
            }}
          >
            <div
              style={{
                flex: 1,
                ...storybookCardStyle({
                  bg: PALETTE.actionYellow,
                  borderColor: PALETTE.deepOnyx,
                  borderWidth: 4.5,
                  ledgeHeight: 10,
                  radius: 22,
                }),
                padding: '16px 22px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontWeight: 900,
                  fontSize: 16,
                  letterSpacing: '0.08em',
                  color: PALETTE.deepOnyx,
                  textTransform: 'uppercase',
                }}
              >
                TOTAL DAMAGE
              </span>
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontWeight: 900,
                  fontSize: 58,
                  lineHeight: 1.05,
                  color: PALETTE.deepOnyx,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatBigNumber(dossier.totalDamage)}
              </span>
            </div>

            <div
              style={{
                flex: 1,
                ...storybookCardStyle({
                  bg: PALETTE.deepOnyx,
                  borderColor: PALETTE.actionYellow,
                  borderWidth: 4.5,
                  ledgeHeight: 10,
                  radius: 22,
                }),
                padding: '16px 22px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontWeight: 900,
                  fontSize: 16,
                  letterSpacing: '0.08em',
                  color: PALETTE.actionYellow,
                  textTransform: 'uppercase',
                }}
              >
                BIGGEST SINGLE HIT
              </span>
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontWeight: 900,
                  fontSize: 58,
                  lineHeight: 1.05,
                  color: PALETTE.canvasWhite,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatBigNumber(dossier.biggestHit)}
              </span>
            </div>
          </div>

          {/* Subline Suspense Teaser Pill */}
          {scene.subline && (
            <div
              style={{
                padding: '12px 24px',
                borderRadius: 18,
                backgroundColor: 'rgba(18,18,18,0.84)',
                border: `3px solid ${PALETTE.prismViolet}`,
                fontFamily: FONTS.display,
                fontWeight: 800,
                fontSize: 22,
                color: PALETTE.ivoryCard,
                textAlign: 'center',
              }}
            >
              {scene.subline}
            </div>
          )}
        </div>
      </CameraRig>

      {/* Brief Persona Impact Cut-in on the Cold Open Flash */}
      <ImpactFrame
        triggerFrame={impactAt}
        durationFrames={Math.max(3, Math.round(fps * 0.08))}
        calloutText={`${formatBigNumber(dossier.biggestHit)}!`}
        focalX={540}
        focalY={760}
      />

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
