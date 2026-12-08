import React, { useMemo } from 'react';
import {
  AbsoluteFill,
  Audio,
  interpolate,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import type {
  DirectorRenderProps,
  DirectorScenePlan,
  DirectorStoryboard,
} from '@/director/storyboardSchema';
import { PALETTE } from './kit/tokens';
import { BuildBlueprintScene } from './scenes/BuildBlueprintScene';
import { ClimaxKoScene } from './scenes/ClimaxKoScene';
import { ColdOpenHookScene } from './scenes/ColdOpenHookScene';
import { DamageAutopsyScene } from './scenes/DamageAutopsyScene';
import { OutroCtaScene } from './scenes/OutroCtaScene';
import { RulesMicroOnboardScene } from './scenes/RulesMicroOnboardScene';
import { TacticalPlayScene } from './scenes/TacticalPlayScene';

export interface SceneFrameWindow {
  scene: DirectorScenePlan;
  from: number;
  durationInFrames: number;
}

/** Deterministic exact integer frame schedule shared between `<DirectorCut />` and `Root.tsx` `calculateMetadata`. */
export function computeSceneSchedule(storyboard: DirectorStoryboard): {
  windows: SceneFrameWindow[];
  totalFrames: number;
} {
  const fps = storyboard.fps || 60;
  let cursor = 0;
  const windows: SceneFrameWindow[] = storyboard.scenes.map((scene) => {
    const durationInFrames = Math.max(Math.round(fps * 1.2), Math.round(scene.durationSec * fps));
    const win: SceneFrameWindow = {
      scene,
      from: cursor,
      durationInFrames,
    };
    cursor += durationInFrames;
    return win;
  });

  const totalFrames = Math.max(fps, cursor, storyboard.totalFrames || 0);
  return { windows, totalFrames };
}

/** Snappy 6-frame comic wipe / zoom-punch entry transition between scenes. */
const SceneTransitionWrapper: React.FC<{
  sceneIndex: number;
  children: React.ReactNode;
}> = ({ sceneIndex, children }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  if (sceneIndex === 0) {
    return <AbsoluteFill>{children}</AbsoluteFill>;
  }

  const transFrames = Math.max(4, Math.round(fps * 0.11)); // ~6 frames at 60fps
  if (frame >= transFrames) {
    return <AbsoluteFill>{children}</AbsoluteFill>;
  }

  const progress = frame / transFrames;
  const scale = interpolate(progress, [0, 1], [1.06, 1]);
  const wipeX = interpolate(progress, [0, 1], [0, 1080]);
  const wipeOpacity = interpolate(progress, [0, 0.7, 1], [0.95, 0.75, 0]);

  return (
    <AbsoluteFill>
      <AbsoluteFill
        style={{
          transform: `scale(${scale.toFixed(4)})`,
          transformOrigin: '50% 50%',
        }}
      >
        {children}
      </AbsoluteFill>
      {/* Crisp Comic Diagonal Wipe Flash Bar */}
      <div
        style={{
          position: 'absolute',
          top: -120,
          bottom: -120,
          left: wipeX - 240,
          width: 260,
          background: `linear-gradient(90deg, ${PALETTE.deepOnyx} 0%, ${PALETTE.actionYellow} 55%, ${PALETTE.deepOnyx} 100%)`,
          transform: 'skewX(-12deg)',
          opacity: wipeOpacity,
          zIndex: 200,
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};

/**
 * Master 1080×1920 Remotion Composition (`DirectorCut`).
 * Sequences all 7 reusable scene types with snappy comic transitions and frame-locked audio layers
 * (per-scene Hype Analyst WAV voiceover + TrioEvo sidechain-ducked music bed + SFX stem).
 */
export const DirectorCut: React.FC<DirectorRenderProps> = ({
  dossier,
  storyboard,
  musicAudioSrc,
  sfxAudioSrc,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const { windows, totalFrames } = useMemo(
    () => computeSceneSchedule(storyboard),
    [storyboard],
  );

  const globalProgress = totalFrames > 0 ? Math.min(1, frame / totalFrames) : 0;

  const renderSceneBody = (win: SceneFrameWindow) => {
    const props = {
      dossier,
      scene: win.scene,
      durationFrames: win.durationInFrames,
      globalProgress,
    };

    switch (win.scene.kind) {
      case 'cold_open_hook':
        return <ColdOpenHookScene {...props} />;
      case 'rules_micro_onboard':
        return <RulesMicroOnboardScene {...props} />;
      case 'build_blueprint':
        return <BuildBlueprintScene {...props} />;
      case 'tactical_play':
        return <TacticalPlayScene {...props} />;
      case 'climax_ko':
        return <ClimaxKoScene {...props} />;
      case 'damage_autopsy':
        return <DamageAutopsyScene {...props} />;
      case 'outro_cta':
        return <OutroCtaScene {...props} />;
      default:
        return <TacticalPlayScene {...props} />;
    }
  };

  return (
    <AbsoluteFill style={{ backgroundColor: PALETTE.deepOnyx }}>
      {/* Global Sidechain-Ducked TrioEvo Music Bed */}
      {Boolean(musicAudioSrc) && (
        <Audio src={musicAudioSrc!} volume={0.85} />
      )}

      {/* Global Frame-Locked TrioEvo SFX Stem */}
      {Boolean(sfxAudioSrc) && (
        <Audio src={sfxAudioSrc!} volume={0.95} />
      )}

      {/* Scene Timeline + Per-Scene Narrator Voiceover Tracks */}
      {windows.map((win, idx) => {
        const voiceOffsetFrames = Math.max(
          0,
          Math.round((win.scene.voiceStartOffsetSec ?? 0.12) * fps),
        );
        return (
          <Sequence
            key={win.scene.id || `scene-${idx}`}
            from={win.from}
            durationInFrames={win.durationInFrames}
            name={`${idx + 1}-${win.scene.kind}`}
          >
            <SceneTransitionWrapper sceneIndex={idx}>
              {renderSceneBody(win)}
            </SceneTransitionWrapper>

            {Boolean(win.scene.voiceAudioSrc) && (
              <Sequence from={voiceOffsetFrames}>
                <Audio src={win.scene.voiceAudioSrc!} volume={1.0} />
              </Sequence>
            )}
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
