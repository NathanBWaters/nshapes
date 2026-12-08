import React, { useMemo } from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { formatBigNumber } from '@/utils/bigNumber';
import { CameraRig, type CameraImpactHit } from '../kit/CameraRig';
import { EquationWaterfall } from '../kit/EquationWaterfall';
import { FreezeSpotlight } from '../kit/FreezeSpotlight';
import { GameIcon } from '../kit/GameIcon';
import { ImpactFrame } from '../kit/ImpactFrame';
import { KineticCaptions } from '../kit/KineticCaptions';
import { SafeZoneFrame } from '../kit/SafeZoneFrame';
import {
  buildTacticalTimeline,
  sampleTacticalClock,
  TACTICAL_LAYOUT,
  TacticalStage,
} from '../kit/TacticalStage';
import { clamp01, FONTS, PALETTE, SAFE, SAFE_W, SPRINGS } from '../kit/tokens';
import type { SceneComponentProps } from './ColdOpenHookScene';

/**
 * Scene 5: Climax KO — Escalating zoom into the Boss Arena, 0.3× Bullet-Time cascade,
 * Persona/Spider-Verse ImpactFrame at exact finishing blow, Boss HP evaporation + shatter,
 * cascading EquationWaterfall, and giant `5.28T / K.O.!` smash banner!
 */
export const ClimaxKoScene: React.FC<SceneComponentProps> = ({
  dossier,
  scene,
  durationFrames,
  globalProgress,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const move = useMemo(() => {
    if (scene.moveIndex !== undefined) {
      const exact = dossier.signatureMoves.find((m) => m.moveIndex === scene.moveIndex);
      if (exact) return exact;
    }
    const clincher = dossier.signatureMoves.find((m) => m.moveIndex === dossier.clincherMoveIndex);
    return clincher ?? dossier.signatureMoves[dossier.signatureMoves.length - 1];
  }, [dossier.signatureMoves, dossier.clincherMoveIndex, scene.moveIndex]);

  const hasFreeze = Boolean(scene.callout);
  const timeline = useMemo(
    () =>
      buildTacticalTimeline({
        fps,
        hasFreeze,
        freezeSec: hasFreeze ? Math.min(1.5, scene.durationSec * 0.24) : 0,
        useBulletTime: scene.useBulletTime !== false,
        pickSec: 0.55,
      }),
    [fps, hasFreeze, scene.useBulletTime, scene.durationSec],
  );

  const impacts = useMemo<CameraImpactHit[]>(() => {
    if (!move) return [];
    const scale = Math.max(0.2, timeline.cascadeTimeScale);
    return move.cascadeBeats.slice(0, 8).map((b) => {
      const impactRealMs = (b.atMs + b.flightMs) / scale;
      return {
        atFrame: timeline.cascadeStartFrame + Math.round((impactRealMs / 1000) * fps),
        intensity: b.isFinishingBlow ? 32 : b.kind === 'evo' ? 22 : 14,
        durationFrames: Math.max(8, Math.round(fps * 0.28)),
      };
    });
  }, [move, timeline, fps]);

  if (!move) return null;

  const clock = sampleTacticalClock(frame, fps, move, timeline);

  // Escalating zoom as cascade builds into the finishing blow
  const zoomRamp =
    clock.phase === 'cascade'
      ? clamp01((frame - timeline.cascadeStartFrame) / Math.max(15, durationFrames * 0.45))
      : 0;
  const zoom = interpolate(zoomRamp, [0, 1], [1.0, 1.09]);
  const panY = interpolate(zoomRamp, [0, 1], [0, 34]);

  const climaxImpactFrame =
    impacts.length > 0
      ? impacts[impacts.length - 1].atFrame
      : timeline.cascadeStartFrame + Math.round(fps * 0.55);

  const koBannerStart = climaxImpactFrame + Math.max(4, Math.round(fps * 0.08));
  const koBannerPop =
    frame >= koBannerStart
      ? spring({
          frame: frame - koBannerStart,
          fps,
          config: SPRINGS.slam,
        })
      : 0;

  const equationStartFrame = timeline.cascadeStartFrame + Math.round(fps * 0.14);
  const displayDmg = Math.max(move.chosenDamage, dossier.biggestHit);

  return (
    <SafeZoneFrame
      theme="onyx"
      kicker={scene.kicker || 'FINISHING BLOW'}
      globalProgress={globalProgress}
      rightPill={dossier.won ? 'K.O. VICTORY' : 'CLIMAX'}
    >
      {/* Dramatic Top Climax Headline */}
      <div
        style={{
          position: 'absolute',
          top: SAFE.top + 8,
          left: SAFE.left,
          width: SAFE_W,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          zIndex: 70,
        }}
      >
        <div
          style={{
            fontFamily: FONTS.display,
            fontWeight: 900,
            fontSize: 42,
            lineHeight: 1.04,
            color: PALETTE.actionYellow,
            WebkitTextStroke: `3.5px ${PALETTE.deepOnyx}`,
            paintOrder: 'stroke fill',
            textShadow: '0 6px 0 rgba(0,0,0,0.75)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flex: 1,
          }}
        >
          {scene.headline}
        </div>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 14px',
            borderRadius: 999,
            backgroundColor: PALETTE.animeRed,
            border: `3px solid ${PALETTE.deepOnyx}`,
            fontFamily: FONTS.mono,
            fontWeight: 900,
            fontSize: 16,
            color: PALETTE.canvasWhite,
          }}
        >
          <GameIcon name="lorc/bright-explosion" size={18} color={PALETTE.actionYellow} shadow={false} />
          <span>{formatBigNumber(displayDmg)}</span>
        </div>
      </div>

      {/* Escalating CameraRig + Bullet-Time TacticalStage */}
      <CameraRig zoom={zoom} panY={panY} origin="50% 34%" impacts={impacts}>
        <TacticalStage
          dossier={dossier}
          move={move}
          timeline={timeline}
          dimNonChosen={clock.isFrozen}
          enableKoShatter
          showBulletTimeBadge
        />

        {scene.callout && hasFreeze && (
          <FreezeSpotlight
            move={move}
            callout={scene.callout}
            startFrame={timeline.freezeStartFrame}
            endFrame={timeline.cascadeStartFrame}
          />
        )}
      </CameraRig>

      {/* Giant `5.28T` / `K.O.!` Comic Smash Banner */}
      {frame >= koBannerStart && (
        <div
          style={{
            position: 'absolute',
            left: SAFE.left,
            width: SAFE_W,
            top: TACTICAL_LAYOUT.gearBeltTop - 16,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 10,
            zIndex: 82,
            pointerEvents: 'none',
            transform: `scale(${(0.35 + koBannerPop * 0.65).toFixed(3)}) rotate(-2.5deg)`,
            opacity: Math.min(1, koBannerPop * 1.5),
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 18,
              padding: '16px 38px',
              borderRadius: 28,
              background: `linear-gradient(135deg, ${PALETTE.actionYellow} 0%, #FFB800 100%)`,
              border: `6px solid ${PALETTE.deepOnyx}`,
              borderBottomWidth: 13,
              boxShadow: '0 0 48px rgba(255, 222, 0, 0.85), 0 18px 36px rgba(0,0,0,0.6)',
            }}
          >
            <GameIcon name="lorc/bright-explosion" size={56} color={PALETTE.impactCrimson} shadow={false} />
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontWeight: 900,
                  fontSize: 22,
                  color: PALETTE.impactCrimson,
                  letterSpacing: '0.1em',
                  lineHeight: 1,
                }}
              >
                {dossier.won ? 'KNOCKOUT FINISH!' : 'PEAK STRIKE!'}
              </span>
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontWeight: 900,
                  fontSize: 72,
                  lineHeight: 0.96,
                  color: PALETTE.deepOnyx,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {formatBigNumber(displayDmg)}!
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Cascading Damage Equation Waterfall */}
      {move.equationSteps.length > 0 && frame >= equationStartFrame && (
        <div
          style={{
            position: 'absolute',
            left: SAFE.left,
            width: SAFE_W,
            top: TACTICAL_LAYOUT.boardTop + TACTICAL_LAYOUT.boardHeight - 168,
            zIndex: 78,
            padding: '14px 16px',
            borderRadius: 22,
            backgroundColor: 'rgba(18, 18, 18, 0.9)',
            border: `4px solid ${PALETTE.actionYellow}`,
            boxShadow: '0 14px 36px rgba(0,0,0,0.62)',
            boxSizing: 'border-box',
          }}
        >
          <EquationWaterfall
            steps={move.equationSteps}
            startFrame={equationStartFrame}
            compact
          />
        </div>
      )}

      {/* Persona / Spider-Verse 5-Frame High-Contrast Impact Cut-in */}
      <ImpactFrame
        triggerFrame={climaxImpactFrame}
        durationFrames={Math.max(4, Math.round(fps * 0.09))}
        calloutText={dossier.won ? 'K.O.!!' : `${formatBigNumber(displayDmg)}!`}
        focalX={TACTICAL_LAYOUT.foeCenterX}
        focalY={TACTICAL_LAYOUT.foeCenterY}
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
