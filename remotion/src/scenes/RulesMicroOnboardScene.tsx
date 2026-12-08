import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { GameCard } from '../kit/GameCard';
import { GameIcon } from '../kit/GameIcon';
import { KineticCaptions } from '../kit/KineticCaptions';
import { SafeZoneFrame } from '../kit/SafeZoneFrame';
import {
  clamp01,
  FONTS,
  PALETTE,
  SAFE,
  SAFE_W,
  SPRINGS,
  storybookCardStyle,
} from '../kit/tokens';
import type { SceneComponentProps } from './ColdOpenHookScene';

/**
 * Scene 2: Rules Micro-Onboarding — 3–6 second crystal-clear newcomer visual explainer using the
 * ACTUAL 3 cards from this fight sliding side-by-side with trait checkmarks + animated arrow firing
 * directly into the GearBelt ("3 CARDS → VALID SET → FIRES EVERY WEAPON!").
 */
export const RulesMicroOnboardScene: React.FC<SceneComponentProps> = ({
  dossier,
  scene,
  globalProgress,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const refMove =
    dossier.signatureMoves.find((m) => m.moveIndex === scene.moveIndex) ??
    dossier.signatureMoves[0];

  const cards = refMove?.chosenCards.slice(0, 3) ?? [];
  const checks = refMove?.traitChecks.slice(0, 4) ?? [];
  const weapons = dossier.weapons.slice(0, 6);

  const headerPop = spring({ frame, fps, config: SPRINGS.snappy });
  const arrowDraw = clamp01((frame - Math.round(fps * 0.72)) / Math.round(fps * 0.38));
  const beltPulseStart = Math.round(fps * 1.05);
  const shimmer = ((frame / fps) * 0.65) % 1;

  return (
    <SafeZoneFrame
      theme="storybook"
      kicker={scene.kicker || 'HOW TRIO EVO WORKS'}
      globalProgress={globalProgress}
      rightPill="3-SECOND RULES"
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
          alignItems: 'center',
          justifyContent: 'center',
          gap: 28,
        }}
      >
        {/* Clean Storybook Headline */}
        <div
          style={{
            textAlign: 'center',
            transform: `translateY(${((1 - headerPop) * 18).toFixed(1)}px)`,
            opacity: Math.min(1, headerPop * 1.4),
          }}
        >
          <div
            style={{
              fontFamily: FONTS.display,
              fontWeight: 900,
              fontSize: 54,
              lineHeight: 1.05,
              color: PALETTE.deepOnyx,
              letterSpacing: '-0.025em',
            }}
          >
            {scene.headline || '3 Cards. One Valid Set.'}
          </div>
          <div
            style={{
              marginTop: 8,
              fontFamily: FONTS.body,
              fontWeight: 700,
              fontSize: 22,
              color: PALETTE.slateCharcoal,
            }}
          >
            {scene.subline || 'Every trait is ALL SAME or ALL DIFFERENT — and fires your whole build!'}
          </div>
        </div>

        {/* Step 1: Actual 3 Cards from this Fight Sliding Side-by-Side */}
        <div
          style={{
            ...storybookCardStyle({
              bg: PALETTE.canvasWhite,
              borderColor: PALETTE.deepOnyx,
              borderWidth: 4.5,
              ledgeHeight: 10,
              radius: 26,
            }),
            width: SAFE_W,
            padding: '26px 24px 24px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 22,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 20,
              width: '100%',
            }}
          >
            {cards.map((card, idx) => {
              const cardPop = spring({
                frame: Math.max(0, frame - (4 + idx * 5)),
                fps,
                config: SPRINGS.pop,
              });
              const slideX = (1 - cardPop) * (idx === 0 ? -90 : idx === 2 ? 90 : 0);
              const slideY = (1 - cardPop) * 40;

              return (
                <div
                  key={`${card.id}-${idx}`}
                  style={{
                    transform: `translate(${slideX.toFixed(1)}px, ${slideY.toFixed(1)}px) scale(${(0.75 + cardPop * 0.25).toFixed(3)})`,
                    opacity: Math.min(1, cardPop * 1.4),
                  }}
                >
                  <GameCard
                    card={card}
                    width={262}
                    height={164}
                    selected
                    isRainbow={Boolean(refMove?.isRainbow)}
                    tapOrder={(idx + 1) as 1 | 2 | 3}
                    shimmerProgress={shimmer}
                  />
                </div>
              );
            })}
          </div>

          {/* Trait Verification Check Pills */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: 12,
              width: '100%',
            }}
          >
            {checks.map((tc, idx) => {
              const tickPop = spring({
                frame: Math.max(0, frame - (Math.round(fps * 0.4) + idx * 4)),
                fps,
                config: SPRINGS.pop,
              });
              const isAllDiff = tc.relation === 'all_different';

              return (
                <div
                  key={tc.trait}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 16px',
                    borderRadius: 16,
                    backgroundColor: PALETTE.paperBeige,
                    border: `3px solid ${PALETTE.deepOnyx}`,
                    borderBottomWidth: 6,
                    transform: `scale(${(0.75 + tickPop * 0.25).toFixed(3)})`,
                    opacity: Math.min(1, tickPop * 1.5),
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span
                      style={{
                        fontFamily: FONTS.display,
                        fontWeight: 900,
                        fontSize: 16,
                        color: PALETTE.deepOnyx,
                        textTransform: 'uppercase',
                      }}
                    >
                      {tc.label}
                    </span>
                    <span
                      style={{
                        fontFamily: FONTS.body,
                        fontWeight: 700,
                        fontSize: 14,
                        color: PALETTE.slateCharcoal,
                      }}
                    >
                      {tc.values.join(' · ')}
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      padding: '5px 11px',
                      borderRadius: 999,
                      backgroundColor: isAllDiff ? PALETTE.violetDeep : PALETTE.tealSurface,
                      border: `2.5px solid ${PALETTE.deepOnyx}`,
                      fontFamily: FONTS.mono,
                      fontWeight: 900,
                      fontSize: 13,
                      color: PALETTE.canvasWhite,
                    }}
                  >
                    <span>{isAllDiff ? 'ALL DIFF' : 'ALL SAME'}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Step 2: Animated Energy Arrow Firing Down Into GearBelt */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 16,
            height: 82,
          }}
        >
          <svg width={90} height={80} viewBox="0 0 90 80" style={{ overflow: 'visible' }}>
            <path
              d="M 45 4 L 45 64"
              stroke={PALETTE.deepOnyx}
              strokeWidth={14}
              strokeLinecap="round"
              strokeDasharray={70}
              strokeDashoffset={70 * (1 - arrowDraw)}
            />
            <path
              d="M 45 4 L 45 64"
              stroke={PALETTE.actionYellow}
              strokeWidth={8}
              strokeLinecap="round"
              strokeDasharray={70}
              strokeDashoffset={70 * (1 - arrowDraw)}
            />
            {arrowDraw > 0.65 && (
              <polygon
                points="45,78 24,52 66,52"
                fill={PALETTE.actionYellow}
                stroke={PALETTE.deepOnyx}
                strokeWidth={4}
                strokeLinejoin="round"
              />
            )}
          </svg>

          <div
            style={{
              padding: '10px 22px',
              borderRadius: 999,
              backgroundColor: PALETTE.actionYellow,
              border: `4px solid ${PALETTE.deepOnyx}`,
              borderBottomWidth: 7,
              fontFamily: FONTS.display,
              fontWeight: 900,
              fontSize: 24,
              color: PALETTE.deepOnyx,
              opacity: arrowDraw,
              transform: `scale(${(0.8 + arrowDraw * 0.2).toFixed(3)})`,
            }}
          >
            VALID SET → FIRES EVERY WEAPON!
          </div>
        </div>

        {/* Step 3: Live GearBelt Ignition Preview */}
        <div
          style={{
            ...storybookCardStyle({
              bg: PALETTE.walnutFrame,
              borderColor: PALETTE.deepOnyx,
              borderWidth: 4.5,
              ledgeHeight: 10,
              radius: 24,
            }),
            width: SAFE_W,
            padding: '18px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
          }}
        >
          {weapons.map((w, idx) => {
            const fireFrame = beltPulseStart + idx * Math.max(3, Math.round(fps * 0.08));
            const lit = frame >= fireFrame;
            const pop = lit
              ? spring({
                  frame: frame - fireFrame,
                  fps,
                  config: SPRINGS.pop,
                })
              : 0;

            return (
              <div
                key={w.id}
                style={{
                  flex: 1,
                  height: 112,
                  borderRadius: 16,
                  backgroundColor: lit ? PALETTE.actionYellow : PALETTE.walnutSurface,
                  border: `3.5px solid ${lit ? PALETTE.canvasWhite : PALETTE.deepOnyx}`,
                  borderBottomWidth: 7,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  padding: '6px 4px',
                  transform: `scale(${(1 + Math.sin(clamp01(pop) * Math.PI) * 0.14).toFixed(3)})`,
                  boxShadow: lit ? '0 0 22px rgba(255, 222, 0, 0.72)' : 'none',
                  boxSizing: 'border-box',
                }}
              >
                <GameIcon
                  name={w.icon}
                  size={40}
                  color={lit ? PALETTE.deepOnyx : PALETTE.ivoryCard}
                  shadow={false}
                />
                <span
                  style={{
                    fontFamily: FONTS.display,
                    fontWeight: 900,
                    fontSize: 13,
                    color: lit ? PALETTE.deepOnyx : PALETTE.ivoryCard,
                    textAlign: 'center',
                    lineHeight: 1.1,
                    maxWidth: '94%',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {w.name}
                </span>
              </div>
            );
          })}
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
