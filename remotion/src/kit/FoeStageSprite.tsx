import React, { useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import type { IconName } from '@/components/Icon';
import { GameIcon } from './GameIcon';
import { FONTS, PALETTE } from './tokens';

const enemyArtCtx = require.context('../../../assets/enemies', false, /\.webp$/);

function findEnemyArtwork(foeName: string): string | null {
  const slug = foeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const candidates = [
    `./${slug}.webp`,
    `./the-${slug}.webp`,
    `./${slug.replace(/^the-/, '')}.webp`,
  ];
  for (const key of candidates) {
    try {
      const mod = enemyArtCtx(key) as string | { default: string };
      return typeof mod === 'string' ? mod : mod?.default ?? null;
    } catch {
      // Try next
    }
  }
  // Partial word match for boss variants (e.g. "Ancient Dragon" -> ancient-dragon.webp)
  const keys = enemyArtCtx.keys();
  const fuzzy = keys.find((k) => {
    const base = k.replace('./', '').replace('.webp', '');
    return slug.includes(base) || base.includes(slug);
  });
  if (fuzzy) {
    const mod = enemyArtCtx(fuzzy) as string | { default: string };
    return typeof mod === 'string' ? mod : mod?.default ?? null;
  }
  return null;
}

export interface FoeStageSpriteProps {
  foeName: string;
  foeIcon: IconName | string;
  tier?: 1 | 2 | 3 | 4;
  size?: number;
  /** Hit recoil & squash intensity (`0..1`). */
  hitFlash?: number;
  /** True when Staggered / Parried (crimson cracks + dizzy rings). */
  staggered?: boolean;
  /** KO shatter dissolve progress (`0..1`). */
  koProgress?: number;
  style?: React.CSSProperties;
}

const TIER_COLORS: Record<number, { ring: string; bg: string; glow: string; label: string }> = {
  1: { ring: '#64748B', bg: '#F4EFEA', glow: 'rgba(100,116,139,0.28)', label: 'FOE' },
  2: { ring: '#D97706', bg: '#FEF3C7', glow: 'rgba(217,119,6,0.38)', label: 'ELITE' },
  3: { ring: '#DC2626', bg: '#FEE2E2', glow: 'rgba(220,38,38,0.45)', label: 'CHAMPION' },
  4: { ring: '#9333EA', bg: '#F3E8FF', glow: 'rgba(147,51,234,0.52)', label: 'BOSS' },
};

/**
 * Frame-driven Foe & Boss Stage Sprite.
 * Uses real TrioEvo `assets/enemies/*.webp` artwork when present, or renders a chunky Storybook
 * Boss Crest Medallion backed by TrioEvo's real `GameIcon` (with painted directional rim light,
 * grounding shadow, tier crown, hit-squash, white impact flash, and KO shatter).
 */
export const FoeStageSprite: React.FC<FoeStageSpriteProps> = ({
  foeName,
  foeIcon,
  tier = 3,
  size = 240,
  hitFlash = 0,
  staggered = false,
  koProgress = 0,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const tSec = frame / fps;

  const artworkSrc = useMemo(() => findEnemyArtwork(foeName), [foeName]);
  const tierMeta = TIER_COLORS[tier] ?? TIER_COLORS[3];

  // Heavy menacing boss float + hit squash/stretch recoil
  const idleY = Math.sin(tSec * 2.1 + 1.2) * (tier >= 3 ? 4.5 : 3);
  const idleRot = Math.sin(tSec * 1.3) * 1.8;
  const hitRecoilX = hitFlash * 18;
  const hitSquashX = 1 + hitFlash * 0.16;
  const hitSquashY = 1 - hitFlash * 0.14;
  const koScale = Math.max(0.01, 1 - koProgress * 0.45);
  const koOpacity = Math.max(0, 1 - koProgress * 1.15);

  return (
    <div
      style={{
        position: 'relative',
        width: size,
        height: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        ...style,
      }}
    >
      {/* Grounding Dual-Layer Boss Shadow (per style_guide.md §7) */}
      <div
        style={{
          position: 'absolute',
          bottom: 4,
          width: size * 0.78,
          height: size * 0.16,
          borderRadius: '50%',
          background: `radial-gradient(ellipse at center, rgba(18,18,18,0.44) 0%, rgba(18,18,18,0.16) 55%, transparent 78%)`,
          opacity: koOpacity,
        }}
      />

      {/* Menace Halo Ring behind Elite/Boss foes */}
      {tier >= 2 && (
        <div
          style={{
            position: 'absolute',
            width: size * 0.88,
            height: size * 0.88,
            borderRadius: '50%',
            background: `radial-gradient(circle, ${tierMeta.glow} 0%, transparent 70%)`,
            transform: `scale(${1 + Math.sin(tSec * 3.4) * 0.05})`,
            opacity: koOpacity,
            pointerEvents: 'none',
          }}
        />
      )}

      {/* Main Foe Body */}
      <div
        style={{
          position: 'relative',
          width: size * 0.86,
          height: size * 0.86,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transform: `translate(${hitRecoilX.toFixed(1)}px, ${idleY.toFixed(1)}px) rotate(${(idleRot + hitFlash * 7).toFixed(2)}deg) scale(${(hitSquashX * koScale).toFixed(3)}, ${(hitSquashY * koScale).toFixed(3)})`,
          opacity: koOpacity,
          filter: hitFlash > 0.35 ? `brightness(${1 + hitFlash * 1.8}) contrast(1.25)` : undefined,
        }}
      >
        {artworkSrc ? (
          <img
            src={artworkSrc}
            alt={foeName}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              filter: 'drop-shadow(0 8px 14px rgba(18,18,18,0.34))',
            }}
          />
        ) : (
          /* Tactile Storybook Boss Medallion Crest for foes without bespoke .webp */
          <div
            style={{
              position: 'relative',
              width: size * 0.78,
              height: size * 0.78,
              borderRadius: '50%',
              background: `linear-gradient(135deg, #FFFDF7 0%, ${tierMeta.bg} 45%, ${tierMeta.ring}33 100%)`,
              border: `6px solid ${PALETTE.deepOnyx}`,
              boxShadow: `0 10px 0 ${PALETTE.deepOnyx}, inset 0 0 0 5px ${tierMeta.ring}`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {/* Subtle Boss Crown Crest atop Medallion (yields to STAGGERED! badge on parry) */}
            {tier >= 3 && !staggered && (
              <div
                style={{
                  position: 'absolute',
                  top: -24,
                  backgroundColor: PALETTE.actionYellow,
                  border: `4px solid ${PALETTE.deepOnyx}`,
                  borderRadius: 999,
                  padding: '4px 10px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <GameIcon
                  name="lorc/crown"
                  size={18}
                  color={PALETTE.deepOnyx}
                  shadow={false}
                />
                <span
                  style={{
                    fontFamily: FONTS.display,
                    fontWeight: 900,
                    fontSize: 13,
                    color: PALETTE.deepOnyx,
                    letterSpacing: '0.06em',
                  }}
                >
                  {tierMeta.label}
                </span>
              </div>
            )}
            <GameIcon
              name={foeIcon}
              size={Math.round(size * 0.48)}
              color={PALETTE.deepOnyx}
              shadow
              shadowColor={`${tierMeta.ring}88`}
              shadowOffset={4}
            />
          </div>
        )}

        {/* White Anime Hit Flash Overlay */}
        {hitFlash > 0.15 && (
          <div
            style={{
              position: 'absolute',
              inset: 4,
              borderRadius: '50%',
              backgroundColor: '#FFFFFF',
              opacity: Math.min(0.85, hitFlash * 0.75),
              mixBlendMode: 'screen',
              pointerEvents: 'none',
            }}
          />
        )}

        {/* Staggered / Parried Warning Badge */}
        {staggered && (
          <div
            style={{
              position: 'absolute',
              top: -12,
              right: -12,
              backgroundColor: PALETTE.impactCrimson,
              border: `3.5px solid ${PALETTE.deepOnyx}`,
              borderRadius: 12,
              padding: '4px 10px',
              fontFamily: FONTS.display,
              fontWeight: 900,
              fontSize: 14,
              color: PALETTE.canvasWhite,
              letterSpacing: '0.05em',
              transform: 'rotate(8deg)',
              boxShadow: '0 4px 10px rgba(0,0,0,0.4)',
            }}
          >
            STAGGERED!
          </div>
        )}
      </div>

      {/* KO Comic Shatter Shards */}
      {koProgress > 0.05 && (
        <svg
          width={size * 1.4}
          height={size * 1.4}
          viewBox="-70 -70 140 140"
          style={{ position: 'absolute', pointerEvents: 'none', overflow: 'visible' }}
        >
          {Array.from({ length: 10 }).map((_, i) => {
            const angle = (i / 10) * Math.PI * 2 + 0.3;
            const dist = 14 + koProgress * 68;
            const x = Math.cos(angle) * dist;
            const y = Math.sin(angle) * dist;
            const s = (1 - koProgress * 0.7) * (i % 2 === 0 ? 11 : 7);
            return (
              <polygon
                key={i}
                points={`${x},${y - s} ${x + s * 0.7},${y + s * 0.5} ${x - s * 0.7},${y + s * 0.5}`}
                fill={i % 3 === 0 ? PALETTE.actionYellow : i % 3 === 1 ? PALETTE.animeRed : PALETTE.canvasWhite}
                stroke={PALETTE.deepOnyx}
                strokeWidth={2}
                opacity={Math.max(0, 1 - koProgress)}
                transform={`rotate(${(i * 47 + koProgress * 160).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)})`}
              />
            );
          })}
        </svg>
      )}
    </div>
  );
};
