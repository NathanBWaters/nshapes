import React, { useMemo } from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { getBiome } from '@/adventure/data/biomes';
import type {
  AnalyzedMove,
  EvaluatedCascadeBeat,
  MatchAnalysisDossier,
} from '@/director/storyboardSchema';
import { formatBigNumber } from '@/utils/bigNumber';
import { FighterStageSprite } from './FighterStageSprite';
import { FoeStageSprite } from './FoeStageSprite';
import { GameCard } from './GameCard';
import { GameIcon } from './GameIcon';
import { clamp01, easeOutCubic, FONTS, PALETTE, SAFE, SAFE_W, SPRINGS } from './tokens';

/* -------------------------------------------------------------------------- */
/* Shared Pixel-Exact Tactical Stage Geometry (used by FreezeSpotlight too!)  */
/* -------------------------------------------------------------------------- */

export const TACTICAL_LAYOUT = {
  stageLeft: SAFE.left, // 44
  stageWidth: SAFE_W, // 900
  arenaTop: 238,
  arenaHeight: 294,
  gearBeltTop: 546,
  gearBeltHeight: 108,
  boardTop: 672,
  boardHeight: 688,
  boardPadX: 24,
  boardPadY: 16,
  fighterCenterX: SAFE.left + 210,
  fighterCenterY: 238 + 188,
  foeCenterX: SAFE.left + SAFE_W - 210,
  foeCenterY: 238 + 184,
} as const;

export interface BoardSlotRect {
  left: number;
  top: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

/** Deterministic pixel rect in `1080×1920` stage coordinates for any card index on a 12- or 15-card board. */
export function getBoardSlotRect(slotIndex: number, totalCards: number): BoardSlotRect {
  const cols = 3;
  const rows = Math.max(4, Math.ceil(Math.max(12, totalCards) / cols));
  const gapX = 18;
  const gapY = rows >= 5 ? 14 : 18;
  const innerW = TACTICAL_LAYOUT.stageWidth - TACTICAL_LAYOUT.boardPadX * 2;
  const innerH = TACTICAL_LAYOUT.boardHeight - TACTICAL_LAYOUT.boardPadY * 2;
  const cardW = Math.floor((innerW - gapX * (cols - 1)) / cols);
  const cardH = Math.floor((innerH - gapY * (rows - 1)) / rows);

  const col = slotIndex % cols;
  const row = Math.floor(slotIndex / cols);
  const left = TACTICAL_LAYOUT.stageLeft + TACTICAL_LAYOUT.boardPadX + col * (cardW + gapX);
  const top = TACTICAL_LAYOUT.boardTop + TACTICAL_LAYOUT.boardPadY + row * (cardH + gapY);

  return {
    left,
    top,
    width: cardW,
    height: cardH,
    cx: left + cardW / 2,
    cy: top + cardH / 2,
  };
}

/* -------------------------------------------------------------------------- */
/* Deterministic Time-Remapping Clock: Normal -> Freeze Callout -> 0.3x Slow  */
/* -------------------------------------------------------------------------- */

export interface TacticalTimelineConfig {
  /** Frame when card picks start (default: 8). */
  pickStartFrame: number;
  /** Duration of the 1-2-3 card selection cadence in frames. */
  pickDurationFrames: number;
  /** Frame when FreezeSpotlight time-stop starts (equals pickStart + pickDuration). */
  freezeStartFrame: number;
  /** Duration of complete time-stop (`0` if no freeze callout). */
  freezeDurationFrames: number;
  /** Frame when the Set launches and cascade begins. */
  cascadeStartFrame: number;
  /** Playback speed multiplier during cascade (`0.3` for bullet-time, `1.0` for full speed). */
  cascadeTimeScale: number;
}

export interface TacticalClockSample {
  phase: 'intro' | 'pick' | 'freeze' | 'cascade';
  /** Number of chosen cards picked so far (`0..3`). */
  pickedCount: number;
  /** Per-chosen-card pick frame (in scene frames) for tap-pop springs. */
  pickFrames: [number, number, number];
  /** True while inside complete FreezeSpotlight time-stop. */
  isFrozen: boolean;
  /** Normalized progress `0..1` inside the freeze window. */
  freezeProgress: number;
  /** Remapped gameplay cascade time in milliseconds (`0` before cascadeStartFrame). */
  cascadeMs: number;
  /** Raw real-time elapsed ms since cascadeStartFrame. */
  rawCascadeMs: number;
}

export function buildTacticalTimeline(opts: {
  fps: number;
  hasFreeze: boolean;
  freezeSec?: number;
  useBulletTime?: boolean;
  pickSec?: number;
}): TacticalTimelineConfig {
  const { fps, hasFreeze, freezeSec = 2.1, useBulletTime = false, pickSec = 0.85 } = opts;
  const pickStartFrame = Math.round(fps * 0.16);
  const pickDurationFrames = Math.max(12, Math.round(fps * pickSec));
  const freezeStartFrame = pickStartFrame + pickDurationFrames;
  const freezeDurationFrames = hasFreeze ? Math.max(18, Math.round(fps * freezeSec)) : 0;
  const cascadeStartFrame = freezeStartFrame + freezeDurationFrames;
  return {
    pickStartFrame,
    pickDurationFrames,
    freezeStartFrame,
    freezeDurationFrames,
    cascadeStartFrame,
    cascadeTimeScale: useBulletTime ? 0.34 : 0.72,
  };
}

export function sampleTacticalClock(
  frame: number,
  fps: number,
  move: AnalyzedMove,
  timeline: TacticalTimelineConfig,
): TacticalClockSample {
  // Normalize player's recorded pickOffsetsMs cleanly across pickDurationFrames
  const rawOffsets = move.pickOffsetsMs.length >= 3 ? move.pickOffsetsMs : [0, 260, 540];
  const maxOff = Math.max(1, rawOffsets[2] - rawOffsets[0]);
  const f1 = timeline.pickStartFrame;
  const f2 =
    timeline.pickStartFrame +
    Math.round(((rawOffsets[1] - rawOffsets[0]) / maxOff) * (timeline.pickDurationFrames * 0.78));
  const f3 =
    timeline.pickStartFrame + Math.round(timeline.pickDurationFrames * 0.82);
  const pickFrames: [number, number, number] = [f1, Math.max(f1 + 4, f2), Math.max(f2 + 4, f3)];

  let pickedCount = 0;
  if (frame >= pickFrames[0]) pickedCount = 1;
  if (frame >= pickFrames[1]) pickedCount = 2;
  if (frame >= pickFrames[2]) pickedCount = 3;

  if (frame < timeline.pickStartFrame) {
    return {
      phase: 'intro',
      pickedCount: 0,
      pickFrames,
      isFrozen: false,
      freezeProgress: 0,
      cascadeMs: 0,
      rawCascadeMs: 0,
    };
  }

  if (frame < timeline.freezeStartFrame) {
    return {
      phase: 'pick',
      pickedCount,
      pickFrames,
      isFrozen: false,
      freezeProgress: 0,
      cascadeMs: 0,
      rawCascadeMs: 0,
    };
  }

  if (timeline.freezeDurationFrames > 0 && frame < timeline.cascadeStartFrame) {
    const freezeProgress = clamp01(
      (frame - timeline.freezeStartFrame) / timeline.freezeDurationFrames,
    );
    return {
      phase: 'freeze',
      pickedCount: 3,
      pickFrames,
      isFrozen: true,
      freezeProgress,
      cascadeMs: 0,
      rawCascadeMs: 0,
    };
  }

  const rawCascadeMs = ((frame - timeline.cascadeStartFrame) / fps) * 1000;
  // Smooth ease-out of time-scale so bullet-time ramps dramatically on big bursts
  const cascadeMs = rawCascadeMs * timeline.cascadeTimeScale;
  return {
    phase: 'cascade',
    pickedCount: 3,
    pickFrames,
    isFrozen: false,
    freezeProgress: 1,
    cascadeMs,
    rawCascadeMs,
  };
}

/* -------------------------------------------------------------------------- */
/* TacticalStage Component                                                    */
/* -------------------------------------------------------------------------- */

export interface TacticalStageProps {
  dossier: MatchAnalysisDossier;
  move: AnalyzedMove;
  timeline: TacticalTimelineConfig;
  /** Override to dim non-chosen board cards during FreezeSpotlight. */
  dimNonChosen?: boolean;
  /** Show KO shatter effect on the foe when HP reaches 0. */
  enableKoShatter?: boolean;
  /** Show "0.3× BULLET TIME" badge during slow-motion cascades. */
  showBulletTimeBadge?: boolean;
}

function getBeatAccent(kind: EvaluatedCascadeBeat['kind']): string {
  switch (kind) {
    case 'laser':
      return '#38BDF8';
    case 'blast':
    case 'burn':
      return PALETTE.impactOrange;
    case 'evo':
      return PALETTE.actionYellow;
    case 'parry':
      return PALETTE.logicTeal;
    case 'link_burst':
    case 'ricochet':
      return PALETTE.prismViolet;
    case 'echo':
      return '#F472B6';
    case 'hit':
    default:
      return PALETTE.canvasWhite;
  }
}

export const TacticalStage: React.FC<TacticalStageProps> = ({
  dossier,
  move,
  timeline,
  dimNonChosen = false,
  enableKoShatter = false,
  showBulletTimeBadge = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const biome = useMemo(() => {
    try {
      return getBiome(dossier.biomeId);
    } catch {
      return getBiome('summit');
    }
  }, [dossier.biomeId]);

  const clock = sampleTacticalClock(frame, fps, move, timeline);
  const beats = move.cascadeBeats;
  const chosenSet = useMemo(() => new Set(move.chosenSlots), [move.chosenSlots]);
  const board = move.boardBefore;
  const totalCards = board.length || 15;

  // Compute cumulative HP damage landed so far from cascadeBeats
  const { currentHp, ghostHp, foeHitFlash, fighterLunge, activeWeaponIds, landedBeats } =
    useMemo(() => {
      if (clock.phase !== 'cascade' || beats.length === 0) {
        return {
          currentHp: move.foeHpBefore,
          ghostHp: move.foeHpBefore,
          foeHitFlash: 0,
          fighterLunge: 0,
          activeWeaponIds: new Set<string>(),
          landedBeats: [] as { beat: EvaluatedCascadeBeat; ageMs: number; idx: number }[],
        };
      }

      const totalBeatDmg = beats.reduce((acc, b) => acc + Math.max(0, b.amount), 0);
      const hpDropBudget = Math.max(0, move.foeHpBefore - move.foeHpAfter);
      let landedDmg = 0;
      let ghostLandedDmg = 0;
      let hitFlash = 0;
      let lunge = 0;
      const weaponSet = new Set<string>();
      const landed: { beat: EvaluatedCascadeBeat; ageMs: number; idx: number }[] = [];

      for (let i = 0; i < beats.length; i++) {
        const b = beats[i];
        const impactAt = b.atMs + b.flightMs;
        const ageMs = clock.cascadeMs - impactAt;
        // Weapon trigger glow starts slightly before impact
        if (clock.cascadeMs >= b.atMs - 20 && clock.cascadeMs <= impactAt + 240) {
          if (b.sourceWeaponId) weaponSet.add(b.sourceWeaponId);
        }
        // Fighter lunge peak on launch
        if (clock.cascadeMs >= b.atMs && clock.cascadeMs <= b.atMs + 160) {
          const p = 1 - (clock.cascadeMs - b.atMs) / 160;
          lunge = Math.max(lunge, p);
        }
        if (ageMs >= 0) {
          landedDmg += Math.max(0, b.amount);
          landed.push({ beat: b, ageMs, idx: i });
          if (ageMs < 180) {
            hitFlash = Math.max(hitFlash, 1 - ageMs / 180);
          }
        }
        // Ghost bar trails damage by ~220ms
        if (ageMs >= 220) {
          ghostLandedDmg += Math.max(0, b.amount);
        }
      }

      const frac = totalBeatDmg > 0 ? clamp01(landedDmg / totalBeatDmg) : 1;
      const ghostFrac = totalBeatDmg > 0 ? clamp01(ghostLandedDmg / totalBeatDmg) : 1;

      return {
        currentHp: Math.max(0, move.foeHpBefore - hpDropBudget * frac),
        ghostHp: Math.max(0, move.foeHpBefore - hpDropBudget * ghostFrac),
        foeHitFlash: hitFlash,
        fighterLunge: lunge,
        activeWeaponIds: weaponSet,
        landedBeats: landed,
      };
    }, [clock.phase, clock.cascadeMs, beats, move.foeHpBefore, move.foeHpAfter]);

  const maxHp = Math.max(1, move.foeMaxHp || dossier.foeMaxHp || 1);
  const hpPct = clamp01(currentHp / maxHp);
  const ghostPct = clamp01(ghostHp / maxHp);

  // KO shatter when foe hits 0 HP in climax
  const koProgress =
    enableKoShatter && currentHp <= 0 && clock.phase === 'cascade'
      ? clamp01((clock.rawCascadeMs - 550) / 700)
      : 0;

  const shimmerProgress = ((frame / fps) * 0.55) % 1;
  const cardsLaunched = clock.phase === 'cascade' && clock.cascadeMs > 40;
  const launchProgress = clock.phase === 'cascade' ? clamp01(clock.cascadeMs / 240) : 0;

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      {/* ─── 1. BIOME BATTLE ARENA DIORAMA + BOSS HP BAR ─── */}
      <div
        style={{
          position: 'absolute',
          left: TACTICAL_LAYOUT.stageLeft,
          top: TACTICAL_LAYOUT.arenaTop,
          width: TACTICAL_LAYOUT.stageWidth,
          height: TACTICAL_LAYOUT.arenaHeight,
          borderRadius: 24,
          border: `4.5px solid ${PALETTE.deepOnyx}`,
          borderBottomWidth: 9,
          overflow: 'hidden',
          background: `linear-gradient(180deg, ${biome.colors.skyTop} 0%, ${biome.colors.skyHorizon} 62%, ${biome.colors.ground} 100%)`,
          boxShadow: '0 14px 32px rgba(0, 0, 0, 0.36)',
          boxSizing: 'border-box',
        }}
      >
        {/* Painted Paper-Cut Biome Hills Silhouette */}
        <svg
          width={TACTICAL_LAYOUT.stageWidth}
          height={TACTICAL_LAYOUT.arenaHeight}
          viewBox="0 0 900 294"
          style={{ position: 'absolute', inset: 0 }}
        >
          <path
            d="M 0 185 Q 190 120 410 170 T 900 155 L 900 294 L 0 294 Z"
            fill={biome.colors.hillFar}
            opacity={0.78}
          />
          <path
            d="M 0 222 Q 260 168 540 212 T 900 198 L 900 294 L 0 294 Z"
            fill={biome.colors.hillNear}
          />
          <rect x={0} y={248} width={900} height={46} fill={biome.colors.ground} />
          <line
            x1={0}
            y1={248}
            x2={900}
            y2={248}
            stroke={biome.colors.ink}
            strokeWidth={3}
            opacity={0.28}
          />
        </svg>

        {/* Top Battle HUD Strip: Hearts + Set Counter + Boss HP Bar */}
        <div
          style={{
            position: 'absolute',
            top: 12,
            left: 16,
            right: 16,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 14,
            zIndex: 10,
          }}
        >
          {/* Fighter Hearts + Combo Pill */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                padding: '6px 12px',
                borderRadius: 12,
                backgroundColor: PALETTE.ivoryCard,
                border: `3px solid ${PALETTE.deepOnyx}`,
                borderBottomWidth: 5,
              }}
            >
              {Array.from({ length: Math.min(5, Math.max(1, move.maxHearts)) }).map((_, i) => {
                const filled = i < move.heartsBefore;
                return (
                  <svg
                    key={i}
                    width={22}
                    height={22}
                    viewBox="0 0 24 24"
                    style={{ display: 'block', overflow: 'visible' }}
                  >
                    <path
                      d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                      fill={filled ? PALETTE.impactCrimson : '#D6D3D1'}
                      stroke={PALETTE.deepOnyx}
                      strokeWidth={2.2}
                      strokeLinejoin="round"
                    />
                    {filled && (
                      <ellipse cx={8.2} cy={7.8} rx={2.0} ry={1.2} fill="#FFFDF5" opacity={0.65} transform="rotate(-25 8.2 7.8)" />
                    )}
                  </svg>
                );
              })}
            </div>
            <div
              style={{
                padding: '6px 12px',
                borderRadius: 12,
                backgroundColor: PALETTE.deepOnyx,
                border: `3px solid ${PALETTE.slateCharcoal}`,
                fontFamily: FONTS.mono,
                fontWeight: 900,
                fontSize: 16,
                color: PALETTE.actionYellow,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              SET #{move.setNumber}
            </div>
            {move.surgeMultiplier > 1.05 && (
              <div
                style={{
                  padding: '6px 12px',
                  borderRadius: 12,
                  backgroundColor: PALETTE.tealSurface,
                  border: `3px solid ${PALETTE.deepOnyx}`,
                  fontFamily: FONTS.mono,
                  fontWeight: 900,
                  fontSize: 15,
                  color: PALETTE.canvasWhite,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                ×{move.surgeMultiplier.toFixed(1)} SURGE
              </div>
            )}
          </div>

          {/* Boss HP Bar with Glowing Trailing Damage Ghost Bar */}
          <div style={{ flex: 1, maxWidth: 440, display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 4px',
              }}
            >
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontWeight: 900,
                  fontSize: 16,
                  color: PALETTE.deepOnyx,
                  textShadow: '0 1px 0 rgba(255,255,255,0.75)',
                  letterSpacing: '0.02em',
                }}
              >
                {dossier.foeName}
              </span>
              <span
                style={{
                  fontFamily: FONTS.mono,
                  fontWeight: 900,
                  fontSize: 16,
                  color: PALETTE.deepOnyx,
                  fontVariantNumeric: 'tabular-nums',
                  textShadow: '0 1px 0 rgba(255,255,255,0.75)',
                }}
              >
                {formatBigNumber(currentHp)} / {formatBigNumber(maxHp)} HP
              </span>
            </div>
            <div
              style={{
                position: 'relative',
                height: 24,
                borderRadius: 12,
                backgroundColor: PALETTE.deepOnyx,
                border: `3.5px solid ${PALETTE.deepOnyx}`,
                overflow: 'hidden',
                boxShadow: '0 4px 10px rgba(0,0,0,0.28)',
              }}
            >
              {/* Glowing White Trailing Ghost Bar */}
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: `${(ghostPct * 100).toFixed(2)}%`,
                  backgroundColor: '#FFFDF7',
                  opacity: 0.9,
                }}
              />
              {/* Active Crimson HP Fill */}
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 0,
                  bottom: 0,
                  width: `${(hpPct * 100).toFixed(2)}%`,
                  background: `linear-gradient(90deg, ${PALETTE.impactCrimson} 0%, ${PALETTE.animeRed} 65%, #FB7185 100%)`,
                  boxShadow: 'inset 0 3px 0 rgba(255,255,255,0.35)',
                }}
              />
            </div>
          </div>
        </div>

        {/* Bullet-Time Indicator Pill */}
        {showBulletTimeBadge && clock.phase === 'cascade' && timeline.cascadeTimeScale < 0.5 && (
          <div
            style={{
              position: 'absolute',
              top: 66,
              left: '50%',
              transform: 'translateX(-50%)',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              padding: '5px 16px',
              borderRadius: 999,
              backgroundColor: PALETTE.deepOnyx,
              border: `3px solid ${PALETTE.actionYellow}`,
              fontFamily: FONTS.mono,
              fontWeight: 900,
              fontSize: 15,
              color: PALETTE.actionYellow,
              letterSpacing: '0.08em',
              zIndex: 14,
            }}
          >
            <GameIcon name="lorc/stopwatch" size={18} color={PALETTE.actionYellow} shadow={false} />
            <span>0.3× BULLET TIME</span>
          </div>
        )}

        {/* Fighter (Left) vs Foe (Right) */}
        <div
          style={{
            position: 'absolute',
            left: 86,
            bottom: 12,
            zIndex: 6,
          }}
        >
          <FighterStageSprite
            fighter={dossier.fighter}
            wardrobe={dossier.wardrobe}
            size={206}
            emotion={
              clock.phase === 'cascade'
                ? 'attack_fierce'
                : clock.isFrozen
                  ? 'fired_up'
                  : 'confident'
            }
            lunge={fighterLunge}
            cheer={koProgress > 0.2 ? Math.sin(koProgress * Math.PI) : 0}
            auraColor={move.isRainbow || move.triggeredEvolutions.length > 0 ? PALETTE.actionYellow : undefined}
          />
        </div>

        <div
          style={{
            position: 'absolute',
            right: 84,
            bottom: 14,
            zIndex: 6,
          }}
        >
          <FoeStageSprite
            foeName={dossier.foeName}
            foeIcon={dossier.foeIcon}
            tier={dossier.foeTier}
            size={212}
            hitFlash={foeHitFlash}
            staggered={move.isParry || move.isPerfectParry}
            koProgress={koProgress}
          />
        </div>
      </div>

      {/* ─── 2. GEARBELT (EQUIPPED WEAPONS + ACTIVE EVOLUTION GLOWS) ─── */}
      <div
        style={{
          position: 'absolute',
          left: TACTICAL_LAYOUT.stageLeft,
          top: TACTICAL_LAYOUT.gearBeltTop,
          width: TACTICAL_LAYOUT.stageWidth,
          height: TACTICAL_LAYOUT.gearBeltHeight,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: '8px 14px',
          borderRadius: 20,
          backgroundColor: 'rgba(24, 21, 19, 0.88)',
          border: `3.5px solid ${PALETTE.slateCharcoal}`,
          borderBottomWidth: 7,
          boxSizing: 'border-box',
        }}
      >
        {dossier.weapons.slice(0, 6).map((w) => {
          const isFiring = activeWeaponIds.has(w.id);
          const hasEvo = Boolean(w.evolutionId);
          const evoTriggered = move.triggeredEvolutions.some((e) => e.weaponId === w.id);
          const glowPulse = isFiring ? 1.12 : 1;

          return (
            <div
              key={w.id}
              style={{
                position: 'relative',
                flex: 1,
                maxWidth: 138,
                height: 86,
                borderRadius: 14,
                backgroundColor: isFiring
                  ? PALETTE.actionYellow
                  : hasEvo
                    ? '#2E2347'
                    : PALETTE.ivoryCard,
                border: `3.5px solid ${isFiring ? PALETTE.canvasWhite : hasEvo ? PALETTE.prismViolet : PALETTE.deepOnyx}`,
                borderBottomWidth: 6,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 4,
                transform: `scale(${glowPulse})`,
                boxShadow: isFiring
                  ? '0 0 24px rgba(255,222,0,0.9)'
                  : evoTriggered && clock.phase === 'cascade'
                    ? '0 0 18px rgba(192,132,252,0.75)'
                    : '0 4px 10px rgba(0,0,0,0.3)',
                boxSizing: 'border-box',
              }}
            >
              <GameIcon
                name={w.icon}
                size={36}
                color={isFiring ? PALETTE.deepOnyx : hasEvo ? PALETTE.actionYellow : PALETTE.slateCharcoal}
                shadow={false}
              />
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontWeight: 800,
                  fontSize: 12,
                  color: isFiring ? PALETTE.deepOnyx : hasEvo ? PALETTE.ivoryCard : PALETTE.slateCharcoal,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '92%',
                }}
              >
                {w.name}
              </span>
              {/* Level Badge */}
              <div
                style={{
                  position: 'absolute',
                  top: -8,
                  right: -6,
                  padding: '2px 7px',
                  borderRadius: 8,
                  backgroundColor: hasEvo ? PALETTE.prismViolet : PALETTE.tealSurface,
                  border: `2.5px solid ${PALETTE.deepOnyx}`,
                  fontFamily: FONTS.mono,
                  fontWeight: 900,
                  fontSize: 11,
                  color: PALETTE.canvasWhite,
                }}
              >
                {hasEvo ? 'EVO' : `Lv${w.level}`}
              </div>
            </div>
          );
        })}
      </div>

      {/* ─── 3. REAL 15-CARD / 12-CARD TRIOEVO BOARD + CARD-LINK CABLES ─── */}
      <div
        style={{
          position: 'absolute',
          left: TACTICAL_LAYOUT.stageLeft,
          top: TACTICAL_LAYOUT.boardTop,
          width: TACTICAL_LAYOUT.stageWidth,
          height: TACTICAL_LAYOUT.boardHeight,
          borderRadius: 24,
          backgroundColor: 'rgba(244, 239, 234, 0.94)',
          border: `4.5px solid ${PALETTE.slateCharcoal}`,
          borderBottomWidth: 10,
          boxShadow: '0 16px 36px rgba(0, 0, 0, 0.36)',
          boxSizing: 'border-box',
        }}
      />

      {/* Card-Link Electric Cables (`move.connections`) */}
      {move.connections.length > 0 && !cardsLaunched && (
        <svg
          width={1080}
          height={1920}
          style={{ position: 'absolute', inset: 0, zIndex: 18, pointerEvents: 'none' }}
        >
          {move.connections.map((conn, idx) => {
            const a = getBoardSlotRect(conn.positionA, totalCards);
            const b = getBoardSlotRect(conn.positionB, totalCards);
            const pulse = 0.72 + Math.sin((frame / fps) * 8 + idx) * 0.25;
            return (
              <g key={conn.id || idx} opacity={pulse}>
                <line
                  x1={a.cx}
                  y1={a.cy}
                  x2={b.cx}
                  y2={b.cy}
                  stroke={PALETTE.deepOnyx}
                  strokeWidth={11}
                  strokeLinecap="round"
                />
                <line
                  x1={a.cx}
                  y1={a.cy}
                  x2={b.cx}
                  y2={b.cy}
                  stroke={PALETTE.prismViolet}
                  strokeWidth={6}
                  strokeLinecap="round"
                  strokeDasharray="16 10"
                  strokeDashoffset={-((frame / fps) * 90)}
                />
                <circle cx={a.cx} cy={a.cy} r={8} fill={PALETTE.actionYellow} stroke={PALETTE.deepOnyx} strokeWidth={3} />
                <circle cx={b.cx} cy={b.cy} r={8} fill={PALETTE.actionYellow} stroke={PALETTE.deepOnyx} strokeWidth={3} />
              </g>
            );
          })}
        </svg>
      )}

      {/* Actual Board Cards */}
      {board.map((card, slotIdx) => {
        const rect = getBoardSlotRect(slotIdx, totalCards);
        const orderIdx = move.chosenSlots.indexOf(slotIdx);
        const isChosen = orderIdx !== -1;
        const isPicked = isChosen && orderIdx < clock.pickedCount;
        const tapFrame = isChosen ? clock.pickFrames[orderIdx] : 0;
        const tapSpring = isPicked
          ? spring({
              frame: Math.max(0, frame - tapFrame),
              fps,
              config: SPRINGS.cardTap,
            })
          : 0;
        const popScale = isPicked ? 1 + Math.sin(clamp01(tapSpring) * Math.PI) * 0.14 + 0.04 : 1;

        // When cards launch toward foe, hide resting card on board smoothly
        const launchedHide = isChosen && cardsLaunched ? Math.max(0, 1 - launchProgress * 2.4) : 1;

        return (
          <div
            key={`${card.id}-${slotIdx}`}
            style={{
              position: 'absolute',
              left: rect.left,
              top: rect.top,
              zIndex: isChosen ? 22 : 12,
              opacity: launchedHide,
            }}
          >
            <GameCard
              card={card}
              width={rect.width}
              height={rect.height}
              selected={isPicked}
              isRainbow={isChosen && move.isRainbow}
              slotBonus={move.slotBonus[slotIdx] ?? 0}
              dimmed={dimNonChosen && !isChosen}
              popScale={popScale}
              tapOrder={isPicked ? ((orderIdx + 1) as 1 | 2 | 3) : undefined}
              shimmerProgress={shimmerProgress}
            />
          </div>
        );
      })}

      {/* ─── 4. LAUNCHING CARD GHOSTS + LASER BEAMS + SHOCKWAVES + DAMAGE BURSTS ─── */}
      {clock.phase === 'cascade' && (
        <div style={{ position: 'absolute', inset: 0, zIndex: 35, pointerEvents: 'none' }}>
          {/* Parabolic Flying Card Ghosts launching from board to Foe */}
          {launchProgress < 1 &&
            move.chosenSlots.map((slotIdx, idx) => {
              const card = board[slotIdx];
              if (!card) return null;
              const startRect = getBoardSlotRect(slotIdx, totalCards);
              const t = easeOutCubic(clamp01((clock.cascadeMs - idx * 24) / 210));
              if (t <= 0 || t >= 1) return null;
              const x = interpolate(t, [0, 1], [startRect.left, TACTICAL_LAYOUT.foeCenterX - 70]);
              const arcY = -Math.sin(t * Math.PI) * 140;
              const y = interpolate(t, [0, 1], [startRect.top, TACTICAL_LAYOUT.foeCenterY - 40]) + arcY;
              const scale = interpolate(t, [0, 0.4, 1], [1.05, 0.82, 0.32]);
              const rot = (idx - 1) * 18 + t * 28;
              return (
                <div
                  key={`ghost-${slotIdx}`}
                  style={{
                    position: 'absolute',
                    left: x,
                    top: y,
                    transform: `scale(${scale.toFixed(3)}) rotate(${rot.toFixed(1)}deg)`,
                    opacity: 1 - t * 0.45,
                  }}
                >
                  <GameCard
                    card={card}
                    width={startRect.width}
                    height={startRect.height}
                    selected
                    isRainbow={move.isRainbow}
                  />
                </div>
              );
            })}

          {/* Deterministic SVG FX Layer: Lasers, Shockwave Rings, Shatter Shards */}
          <svg
            width={1080}
            height={1920}
            style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
          >
            {beats.map((b, idx) => {
              const accent = getBeatAccent(b.kind);
              const inFlight =
                clock.cascadeMs >= b.atMs && clock.cascadeMs <= b.atMs + b.flightMs + 90;
              const impactAt = b.atMs + b.flightMs;
              const impactAge = clock.cascadeMs - impactAt;
              const foeX = TACTICAL_LAYOUT.foeCenterX;
              const foeY = TACTICAL_LAYOUT.foeCenterY;
              const srcX = TACTICAL_LAYOUT.fighterCenterX + 45;
              const srcY = TACTICAL_LAYOUT.fighterCenterY - 10;

              return (
                <g key={`fx-${idx}`}>
                  {/* Laser / Energy Beam in flight */}
                  {inFlight && (
                    <g opacity={clamp01(1 - Math.max(0, impactAge) / 90)}>
                      <line
                        x1={srcX}
                        y1={srcY}
                        x2={foeX}
                        y2={foeY}
                        stroke={PALETTE.deepOnyx}
                        strokeWidth={b.kind === 'laser' || b.kind === 'evo' ? 22 : 14}
                        strokeLinecap="round"
                      />
                      <line
                        x1={srcX}
                        y1={srcY}
                        x2={foeX}
                        y2={foeY}
                        stroke={accent}
                        strokeWidth={b.kind === 'laser' || b.kind === 'evo' ? 14 : 8}
                        strokeLinecap="round"
                      />
                      <line
                        x1={srcX}
                        y1={srcY}
                        x2={foeX}
                        y2={foeY}
                        stroke={PALETTE.canvasWhite}
                        strokeWidth={4}
                        strokeLinecap="round"
                      />
                    </g>
                  )}

                  {/* Concentric Anime Impact Shockwave Rings + Spark Shards */}
                  {impactAge >= 0 && impactAge < 320 && (
                    <g opacity={1 - impactAge / 320}>
                      <circle
                        cx={foeX}
                        cy={foeY}
                        r={24 + (impactAge / 320) * (b.isFinishingBlow ? 220 : 145)}
                        fill="none"
                        stroke={accent}
                        strokeWidth={b.isFinishingBlow ? 12 : 7}
                      />
                      <circle
                        cx={foeX}
                        cy={foeY}
                        r={12 + (impactAge / 320) * 95}
                        fill="none"
                        stroke={PALETTE.canvasWhite}
                        strokeWidth={4}
                      />
                      {Array.from({ length: 6 }).map((_, si) => {
                        const ang = (si / 6) * Math.PI * 2 + idx * 0.7;
                        const dist = 34 + (impactAge / 320) * 140;
                        const sx = foeX + Math.cos(ang) * dist;
                        const sy = foeY + Math.sin(ang) * dist;
                        return (
                          <circle
                            key={si}
                            cx={sx}
                            cy={sy}
                            r={Math.max(2, 8 * (1 - impactAge / 320))}
                            fill={accent}
                            stroke={PALETTE.deepOnyx}
                            strokeWidth={2}
                          />
                        );
                      })}
                    </g>
                  )}
                </g>
              );
            })}
          </svg>

          {/* Floating Comic Damage Popups over Foe */}
          {landedBeats.slice(-2).map(({ beat, ageMs, idx }, visIdx) => {
            if (ageMs > 620) return null;
            const rise = easeOutCubic(clamp01(ageMs / 520)) * 54;
            const opacity = ageMs < 420 ? 1 : clamp01(1 - (ageMs - 420) / 200);
            const popScale = ageMs < 90 ? 0.65 + (ageMs / 90) * 0.48 : 1.02;
            const offsetX = visIdx === 0 ? -74 : 52;
            const offsetY = visIdx === 0 ? 12 : -28;
            const accent = getBeatAccent(beat.kind);
            const isHuge = beat.isFinishingBlow || beat.kind === 'evo';

            return (
              <div
                key={`dmg-${idx}`}
                style={{
                  position: 'absolute',
                  left: TACTICAL_LAYOUT.foeCenterX - 115 + offsetX,
                  top: TACTICAL_LAYOUT.foeCenterY - 26 + offsetY - rise,
                  width: 230,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  opacity,
                  transform: `scale(${popScale.toFixed(3)})`,
                }}
              >
                <div
                  style={{
                    fontFamily: FONTS.mono,
                    fontWeight: 900,
                    fontSize: isHuge ? 54 : 38,
                    lineHeight: 1,
                    color: isHuge ? PALETTE.actionYellow : accent,
                    WebkitTextStroke: `4px ${PALETTE.deepOnyx}`,
                    paintOrder: 'stroke fill',
                    textShadow: '0 6px 0 rgba(18,18,18,0.65)',
                    fontVariantNumeric: 'tabular-nums',
                  }}
                >
                  -{formatBigNumber(beat.amount)}
                </div>
                <div
                  style={{
                    marginTop: 2,
                    padding: '2px 9px',
                    borderRadius: 8,
                    backgroundColor: PALETTE.deepOnyx,
                    color: PALETTE.ivoryCard,
                    fontFamily: FONTS.display,
                    fontWeight: 800,
                    fontSize: 12,
                    letterSpacing: '0.05em',
                    textTransform: 'uppercase',
                  }}
                >
                  {beat.sourceLabel}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
