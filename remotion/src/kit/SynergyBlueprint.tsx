import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { MatchAnalysisDossier } from '@/director/storyboardSchema';
import { formatBigNumber } from '@/utils/bigNumber';
import { FighterStageSprite } from './FighterStageSprite';
import { GameIcon } from './GameIcon';
import { clamp01, FONTS, PALETTE, SPRINGS, storybookCardStyle } from './tokens';

export interface SynergyBlueprintProps {
  dossier: MatchAnalysisDossier;
  /** Optional list of weapon IDs to highlight with Action Yellow glow rings. */
  spotlightWeaponIds?: readonly string[];
  /** Frame offset to start card entrance springs (default: 6). */
  startFrame?: number;
}

/**
 * Animated Tactile Cardstock Build & Synergy Blueprint.
 * Shows the Mashimaro fighter + passive + scaling passive header, a crisp 2-column grid of
 * equipped weapons & evolutions with damage-share pills, and animated dashed SVG ink pipes
 * connecting shared synergy tags!
 */
export const SynergyBlueprint: React.FC<SynergyBlueprintProps> = ({
  dossier,
  spotlightWeaponIds,
  startFrame = 6,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const weapons = dossier.weapons.slice(0, 6);
  const highlightSet = new Set(spotlightWeaponIds ?? []);
  const headerPop = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: SPRINGS.snappy,
  });

  // Compute grid slot centers inside the 900px container for animated SVG synergy pipes
  const cardW = 432;
  const cardH = 166;
  const gapX = 20;
  const gapY = 18;
  const slotCenter = (idx: number) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    return {
      x: col * (cardW + gapX) + cardW / 2,
      y: row * (cardH + gapY) + cardH / 2,
    };
  };

  const weaponIndexById = new Map<string, number>();
  weapons.forEach((w, i) => weaponIndexById.set(w.id, i));

  const pipeProgress = clamp01((frame - (startFrame + Math.round(fps * 0.45))) / Math.round(fps * 0.45));

  return (
    <div
      style={{
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
      }}
    >
      {/* ─── 1. FIGHTER MASHIMARO + PASSIVE ENGINE BANNER ─── */}
      <div
        style={{
          ...storybookCardStyle({
            bg: PALETTE.ivoryCard,
            borderColor: PALETTE.deepOnyx,
            borderWidth: 4.5,
            ledgeHeight: 10,
            radius: 24,
          }),
          padding: '16px 22px',
          display: 'flex',
          alignItems: 'center',
          gap: 18,
          transform: `translateY(${((1 - headerPop) * 24).toFixed(1)}px) scale(${(0.92 + headerPop * 0.08).toFixed(3)})`,
          opacity: Math.min(1, headerPop * 1.4),
        }}
      >
        <div
          style={{
            width: 142,
            height: 142,
            borderRadius: 22,
            backgroundColor: PALETTE.paperBeige,
            border: `4px solid ${PALETTE.deepOnyx}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          <FighterStageSprite
            fighter={dossier.fighter}
            wardrobe={dossier.wardrobe}
            size={134}
            emotion="powerup_hype"
            auraColor={PALETTE.actionYellow}
          />
        </div>

        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <span
              style={{
                fontFamily: FONTS.display,
                fontWeight: 900,
                fontSize: 30,
                color: PALETTE.deepOnyx,
                lineHeight: 1.05,
              }}
            >
              {dossier.fighter}
            </span>
            <span
              style={{
                padding: '4px 12px',
                borderRadius: 999,
                backgroundColor: PALETTE.actionYellow,
                border: `2.5px solid ${PALETTE.deepOnyx}`,
                fontFamily: FONTS.mono,
                fontWeight: 900,
                fontSize: 13,
                color: PALETTE.deepOnyx,
                textTransform: 'uppercase',
              }}
            >
              {dossier.fighterPassiveName}
            </span>
          </div>

          <div
            style={{
              fontFamily: FONTS.body,
              fontWeight: 700,
              fontSize: 18,
              lineHeight: 1.32,
              color: PALETTE.slateCharcoal,
            }}
          >
            {dossier.fighterPassivePlain}
          </div>

          {dossier.scalingPassiveName && (
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 12px',
                borderRadius: 12,
                backgroundColor: '#2E1065',
                border: `2.5px solid ${PALETTE.deepOnyx}`,
                alignSelf: 'flex-start',
              }}
            >
              <GameIcon name="lorc/big-wave" size={18} color={PALETTE.prismViolet} shadow={false} />
              <span
                style={{
                  fontFamily: FONTS.display,
                  fontWeight: 800,
                  fontSize: 14,
                  color: PALETTE.canvasWhite,
                }}
              >
                {dossier.scalingPassiveName}:
              </span>
              <span
                style={{
                  fontFamily: FONTS.body,
                  fontWeight: 600,
                  fontSize: 14,
                  color: '#E9D5FF',
                }}
              >
                {dossier.scalingPassivePlain}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ─── 2. WEAPON + EVOLUTION DIAGRAM WITH ANIMATED SYNERGY PIPES ─── */}
      <div style={{ position: 'relative', width: cardW * 2 + gapX, margin: '0 auto' }}>
        {/* SVG Animated Synergy Connection Pipes + Glowing Link Nodes */}
        <svg
          width={cardW * 2 + gapX}
          height={Math.ceil(weapons.length / 2) * (cardH + gapY)}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 5, overflow: 'visible' }}
        >
          {dossier.synergyBridges.slice(0, 5).map((bridge, bIdx) => {
            const iA = weaponIndexById.get(bridge.fromWeaponId);
            const iB = weaponIndexById.get(bridge.toWeaponId);
            if (iA === undefined || iB === undefined) return null;
            const colA = iA % 2;
            const rowA = Math.floor(iA / 2);
            const colB = iB % 2;
            const rowB = Math.floor(iB / 2);

            // Connect cleanly between facing card borders so animated pipes never sit under text!
            let x1 = slotCenter(iA).x;
            let y1 = slotCenter(iA).y;
            let x2 = slotCenter(iB).x;
            let y2 = slotCenter(iB).y;

            if (rowA === rowB && colA !== colB) {
              x1 = colA < colB ? cardW - 2 : cardW + gapX + 2;
              x2 = colA < colB ? cardW + gapX + 2 : cardW - 2;
            } else if (colA === colB && rowA !== rowB) {
              const topRow = Math.min(rowA, rowB);
              y1 = topRow * (cardH + gapY) + cardH - 2;
              y2 = (topRow + 1) * (cardH + gapY) + 2;
            } else {
              // Diagonal bridge routes neatly along the center gutter
              x1 = colA === 0 ? cardW - 2 : cardW + gapX + 2;
              x2 = colB === 0 ? cardW - 2 : cardW + gapX + 2;
            }

            const mx = (x1 + x2) / 2;
            const my = (y1 + y2) / 2;
            const pipeColor = bIdx % 2 === 0 ? PALETTE.actionYellow : PALETTE.logicTeal;

            return (
              <g key={`pipe-${bIdx}`} opacity={pipeProgress}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={PALETTE.deepOnyx}
                  strokeWidth={12}
                  strokeLinecap="round"
                />
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={pipeColor}
                  strokeWidth={6}
                  strokeDasharray="10 7"
                  strokeDashoffset={-((frame / fps) * 55)}
                  strokeLinecap="round"
                />
                <circle
                  cx={mx}
                  cy={my}
                  r={10}
                  fill={pipeColor}
                  stroke={PALETTE.deepOnyx}
                  strokeWidth={3.5}
                />
                <circle cx={mx} cy={my} r={3.5} fill={PALETTE.deepOnyx} />
              </g>
            );
          })}
        </svg>

        {/* 2-Column Tactile Weapon Cards */}
        <div
          style={{
            position: 'relative',
            display: 'grid',
            gridTemplateColumns: `repeat(2, ${cardW}px)`,
            gap: `${gapY}px ${gapX}px`,
            zIndex: 2,
          }}
        >
          {weapons.map((w, idx) => {
            const cardPop = spring({
              frame: Math.max(0, frame - (startFrame + 8 + idx * 4)),
              fps,
              config: SPRINGS.pop,
            });
            const isHighlighted = highlightSet.size === 0 ? idx < 2 : highlightSet.has(w.id);

            return (
              <div
                key={w.id}
                style={{
                  ...storybookCardStyle({
                    bg: isHighlighted ? '#FFFBEB' : PALETTE.ivoryCard,
                    borderColor: isHighlighted ? PALETTE.deepOnyx : PALETTE.slateCharcoal,
                    borderWidth: 4,
                    ledgeHeight: 8,
                    radius: 20,
                  }),
                  height: cardH,
                  padding: '13px 16px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  boxShadow: isHighlighted
                    ? `0 0 0 3px ${PALETTE.actionYellow}, 0 12px 24px rgba(0,0,0,0.34)`
                    : '0 8px 18px rgba(0,0,0,0.28)',
                  transform: `scale(${(0.84 + cardPop * 0.16).toFixed(3)}) translateY(${((1 - cardPop) * 20).toFixed(1)}px)`,
                  opacity: Math.min(1, cardPop * 1.4),
                }}
              >
                {/* Header Row: Icon + Name + Damage Share Pill */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: 14,
                      backgroundColor: w.evolutionId ? '#3B0764' : PALETTE.paperBeige,
                      border: `3px solid ${PALETTE.deepOnyx}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    <GameIcon
                      name={w.icon}
                      size={32}
                      color={w.evolutionId ? PALETTE.actionYellow : PALETTE.deepOnyx}
                      shadow={false}
                    />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div
                      style={{
                        fontFamily: FONTS.display,
                        fontWeight: 900,
                        fontSize: 20,
                        color: PALETTE.deepOnyx,
                        lineHeight: 1.1,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {w.name}
                    </div>
                    {w.evolutionName ? (
                      <div
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          marginTop: 4,
                          padding: '2px 8px',
                          borderRadius: 8,
                          backgroundColor: PALETTE.violetDeep,
                          color: PALETTE.canvasWhite,
                          fontFamily: FONTS.display,
                          fontWeight: 800,
                          fontSize: 12,
                        }}
                      >
                        <GameIcon name="sbed/electric" size={12} color={PALETTE.actionYellow} shadow={false} />
                        <span>{w.evolutionName}</span>
                      </div>
                    ) : (
                      <div
                        style={{
                          fontFamily: FONTS.mono,
                          fontWeight: 800,
                          fontSize: 13,
                          color: PALETTE.tealSurface,
                          marginTop: 3,
                        }}
                      >
                        Lv {w.level}
                      </div>
                    )}
                  </div>

                  {/* Damage Share Badge */}
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        fontFamily: FONTS.mono,
                        fontWeight: 900,
                        fontSize: 20,
                        color: PALETTE.deepOnyx,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {Math.round(w.damageSharePct)}%
                    </span>
                    <span
                      style={{
                        fontFamily: FONTS.mono,
                        fontWeight: 700,
                        fontSize: 12,
                        color: PALETTE.tealSurface,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatBigNumber(w.totalDamage)}
                    </span>
                  </div>
                </div>

                {/* Plain-English Mom-Readable Mechanic Summary */}
                <div
                  style={{
                    fontFamily: FONTS.body,
                    fontWeight: 700,
                    fontSize: 15,
                    lineHeight: 1.28,
                    color: PALETTE.slateCharcoal,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                  }}
                >
                  {w.evolutionSummary || w.plainSummary}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ─── 3. SYNERGY LOOP THESIS CALLOUT STRIP ─── */}
      {dossier.synergyBridges.length > 0 && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexWrap: 'wrap',
            gap: 10,
            opacity: pipeProgress,
          }}
        >
          {dossier.synergyBridges.slice(0, 3).map((b, i) => (
            <div
              key={i}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 14px',
                borderRadius: 999,
                backgroundColor: PALETTE.deepOnyx,
                border: `3px solid ${PALETTE.actionYellow}`,
                fontFamily: FONTS.display,
                fontWeight: 800,
                fontSize: 14,
                color: PALETTE.ivoryCard,
              }}
            >
              <GameIcon name="lorc/linked-rings" size={16} color={PALETTE.actionYellow} shadow={false} />
              <span>
                {b.fromName} × {b.toName}
              </span>
              <span style={{ color: PALETTE.actionYellow }}>· {b.sharedTag}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
