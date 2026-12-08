import React, { useMemo } from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { CameraRig, type CameraImpactHit } from '../kit/CameraRig';
import { EquationWaterfall } from '../kit/EquationWaterfall';
import { FreezeSpotlight } from '../kit/FreezeSpotlight';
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
 * Scene 4: Tactical Play Breakdown — Full TrioEvo Battle Stage with real recorded 1-2-3 card picks,
 * Chess-style `!! BRILLIANT` FreezeSpotlight + Stockfish counterfactual proof, deterministic
 * cascade lasers & explosions, cascading `EquationWaterfall`, and optional Persona `ImpactFrame`!
 */
export const TacticalPlayScene: React.FC<SceneComponentProps> = ({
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
    return dossier.signatureMoves[0];
  }, [dossier.signatureMoves, scene.moveIndex]);

  const hasFreeze = Boolean(scene.callout);
  // Proportion freeze window cleanly to scene duration so both FreezeSpotlight AND cascade shine!
  const freezeSec = hasFreeze
    ? Math.max(1.4, Math.min(scene.durationSec * 0.42, 3.2))
    : 0;

  const timeline = useMemo(
    () =>
      buildTacticalTimeline({
        fps,
        hasFreeze,
        freezeSec,
        useBulletTime: Boolean(scene.useBulletTime),
        pickSec: Math.min(0.85, scene.durationSec * 0.14),
      }),
    [fps, hasFreeze, freezeSec, scene.useBulletTime, scene.durationSec],
  );

  const headerPop = spring({ frame, fps, config: SPRINGS.snappy });

  // Compute deterministic camera impacts aligned to move.cascadeBeats!
  const impacts = useMemo<CameraImpactHit[]>(() => {
    if (!move) return [];
    const scale = Math.max(0.15, timeline.cascadeTimeScale);
    return move.cascadeBeats.slice(0, 6).map((b) => {
      const impactRealMs = (b.atMs + b.flightMs) / scale;
      return {
        atFrame: timeline.cascadeStartFrame + Math.round((impactRealMs / 1000) * fps),
        intensity: b.isFinishingBlow || b.kind === 'evo' ? 20 : 11,
        durationFrames: Math.max(6, Math.round(fps * 0.22)),
      };
    });
  }, [move, timeline, fps]);

  if (!move) return null;

  const clock = sampleTacticalClock(frame, fps, move, timeline);

  // Subtle tactical zoom-in during FreezeSpotlight, smooth snap back during cascade
  const freezeEase = clock.isFrozen
    ? clamp01((frame - timeline.freezeStartFrame) / Math.max(6, Math.round(fps * 0.18)))
    : clock.phase === 'cascade'
      ? Math.max(0, 1 - (frame - timeline.cascadeStartFrame) / Math.max(6, Math.round(fps * 0.18)))
      : 0;
  const zoom = interpolate(freezeEase, [0, 1], [1, 1.035]);

  const peakImpactFrame =
    impacts.length > 0
      ? impacts[impacts.length - 1].atFrame
      : timeline.cascadeStartFrame + Math.round(fps * 0.35);

  const equationStartFrame = timeline.cascadeStartFrame + Math.round(fps * 0.22);

  return (
    <SafeZoneFrame
      theme={dossier.mode === 'summit' ? 'summit' : 'walnut'}
      kicker={scene.kicker || `SET #${move.setNumber}`}
      globalProgress={globalProgress}
      rightPill={`RANK #${move.rankAmongLegalSets}/${move.legalSetCount}`}
    >
      {/* Crisp Compact Tactical Scene Headline Header (strictly above Arena y=238!) */}
      <div
        style={{
          position: 'absolute',
          top: SAFE.top + 8,
          left: SAFE.left,
          width: SAFE_W,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          zIndex: 70,
          transform: `translateY(${((1 - headerPop) * 14).toFixed(1)}px)`,
          opacity: Math.min(1, headerPop * 1.4),
        }}
      >
        <div
          style={{
            fontFamily: FONTS.display,
            fontWeight: 900,
            fontSize: 40,
            lineHeight: 1.05,
            color: PALETTE.canvasWhite,
            WebkitTextStroke: `3px ${PALETTE.deepOnyx}`,
            paintOrder: 'stroke fill',
            textShadow: '0 5px 0 rgba(18,18,18,0.65)',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            flex: 1,
          }}
        >
          {scene.headline}
        </div>
        {move.isRainbow && (
          <div
            style={{
              padding: '6px 14px',
              borderRadius: 999,
              background: 'linear-gradient(90deg, #FFDE00, #16AA98, #C084FC)',
              border: `3px solid ${PALETTE.deepOnyx}`,
              fontFamily: FONTS.mono,
              fontWeight: 900,
              fontSize: 15,
              color: PALETTE.deepOnyx,
              flexShrink: 0,
            }}
          >
            RAINBOW SET
          </div>
        )}
      </div>

      {/* Camera-Rigged Battle Stage + FreezeSpotlight */}
      <CameraRig zoom={zoom} origin="50% 56%" impacts={impacts}>
        <TacticalStage
          dossier={dossier}
          move={move}
          timeline={timeline}
          dimNonChosen={clock.isFrozen}
          showBulletTimeBadge={Boolean(scene.useBulletTime)}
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

      {/* Cascading Equation Waterfall during post-launch cascade */}
      {scene.showEquationWaterfall !== false &&
        move.equationSteps.length > 0 &&
        frame >= equationStartFrame &&
        frame < durationFrames && (
          <div
            style={{
              position: 'absolute',
              left: SAFE.left,
              width: SAFE_W,
              top: TACTICAL_LAYOUT.boardTop + TACTICAL_LAYOUT.boardHeight - 156,
              zIndex: 75,
              padding: '14px 16px',
              borderRadius: 22,
              backgroundColor: 'rgba(18, 18, 18, 0.86)',
              border: `3.5px solid ${PALETTE.actionYellow}`,
              boxShadow: '0 14px 32px rgba(0,0,0,0.55)',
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

      {/* Optional Persona Anime Impact Cut-in on peak hit */}
      {scene.useImpactFrame && (
        <ImpactFrame
          triggerFrame={peakImpactFrame}
          durationFrames={Math.max(3, Math.round(fps * 0.08))}
          calloutText={move.isPerfectParry ? 'PARRY!!' : undefined}
          focalX={TACTICAL_LAYOUT.foeCenterX}
          focalY={TACTICAL_LAYOUT.foeCenterY}
        />
      )}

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
