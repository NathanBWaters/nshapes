import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { GameIcon } from '../kit/GameIcon';
import { KineticCaptions } from '../kit/KineticCaptions';
import { SafeZoneFrame } from '../kit/SafeZoneFrame';
import { SynergyBlueprint } from '../kit/SynergyBlueprint';
import { FONTS, PALETTE, SAFE, SAFE_W, SPRINGS } from '../kit/tokens';
import type { SceneComponentProps } from './ColdOpenHookScene';

/**
 * Scene 3: Build & Synergy Blueprint — Explains how the Fighter passive, scaling passive,
 * and 6 evolved Armory weapons lock together to break the damage curve!
 */
export const BuildBlueprintScene: React.FC<SceneComponentProps> = ({
  dossier,
  scene,
  globalProgress,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headerPop = spring({ frame, fps, config: SPRINGS.snappy });

  return (
    <SafeZoneFrame
      theme={dossier.mode === 'summit' ? 'summit' : 'walnut'}
      kicker={scene.kicker || 'BUILD BLUEPRINT'}
      globalProgress={globalProgress}
      rightPill={`${dossier.weapons.length} WEAPONS`}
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
        {/* Top Archetype Header */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            textAlign: 'center',
            gap: 6,
            transform: `translateY(${((1 - headerPop) * 18).toFixed(1)}px)`,
            opacity: Math.min(1, headerPop * 1.4),
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 16px',
              borderRadius: 999,
              backgroundColor: PALETTE.actionYellow,
              border: `3px solid ${PALETTE.deepOnyx}`,
              fontFamily: FONTS.mono,
              fontWeight: 900,
              fontSize: 15,
              color: PALETTE.deepOnyx,
              textTransform: 'uppercase',
            }}
          >
            <GameIcon name="lorc/gear-hammer" size={18} color={PALETTE.deepOnyx} shadow={false} />
            <span>{dossier.buildArchetypeTitle}</span>
          </div>

          <div
            style={{
              fontFamily: FONTS.display,
              fontWeight: 900,
              fontSize: 48,
              lineHeight: 1.04,
              color: PALETTE.canvasWhite,
              WebkitTextStroke: `3.5px ${PALETTE.deepOnyx}`,
              paintOrder: 'stroke fill',
              textShadow: '0 6px 0 rgba(18,18,18,0.6)',
            }}
          >
            {scene.headline}
          </div>
        </div>

        {/* Animated Tactile Synergy Diagram */}
        <SynergyBlueprint
          dossier={dossier}
          spotlightWeaponIds={scene.spotlightWeaponIds}
          startFrame={5}
        />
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
