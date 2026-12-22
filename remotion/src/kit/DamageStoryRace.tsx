import React from 'react';
import { spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { MatchAnalysisDossier } from '@/director/storyboardSchema';
import { formatBigNumber } from '@/utils/bigNumber';
import { GameIcon } from './GameIcon';
import { clamp01, easeOutCubic, FONTS, PALETTE, SPRINGS, storybookCardStyle } from './tokens';

export interface DamageStoryRaceProps {
  dossier: MatchAnalysisDossier;
  /** Frame when chart playhead sweep starts (default: 8). */
  startFrame?: number;
}

/**
 * Pure frame-driven SVG stacked area + glowing multi-line cumulative DamageStory chart with
 * golden playhead sweep, vertical inflection callout pin, ranked cumulative damage bars, and MVP Crown slam!
 */
export const DamageStoryRace: React.FC<DamageStoryRaceProps> = ({
  dossier,
  startFrame = 8,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const sweepDur = Math.max(24, Math.round(fps * 1.9));
  const sweepT = easeOutCubic(clamp01((frame - startFrame) / sweepDur));

  const curve = dossier.damageCurve;
  const series = dossier.damageSeries.slice(0, 5);
  const maxCum = Math.max(
    1,
    curve.length > 0 ? curve[curve.length - 1].totalCumulative : dossier.totalDamage,
  );
  const maxTMs = Math.max(
    1,
    curve.length > 0 ? curve[curve.length - 1].tMs : dossier.clearMs || 60000,
  );

  // Chart SVG coordinates inside 840×310 viewport
  const W = 840;
  const H = 300;
  const padL = 74;
  const padR = 26;
  const padT = 30;
  const padB = 38;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const toX = (tMs: number) => padL + clamp01(tMs / maxTMs) * plotW;
  const toY = (val: number) => padT + (1 - clamp01(val / maxCum)) * plotH;

  // Build main total cumulative path & per-source stacked area paths
  const totalPoints = curve.map((pt) => `${toX(pt.tMs).toFixed(1)},${toY(pt.totalCumulative).toFixed(1)}`);
  const totalLineD =
    totalPoints.length > 1
      ? `M ${totalPoints[0]} ` + totalPoints.slice(1).map((p) => `L ${p}`).join(' ')
      : `M ${padL},${padT + plotH} L ${padL + plotW},${padT}`;

  const totalAreaD =
    totalPoints.length > 1
      ? `${totalLineD} L ${toX(curve[curve.length - 1].tMs).toFixed(1)},${(padT + plotH).toFixed(1)} L ${padL},${(padT + plotH).toFixed(1)} Z`
      : '';

  // Stacked ribbons for top 3 sources
  const stackedAreas = series.slice(0, 3).map((s, sIdx) => {
    if (curve.length < 2) return null;
    const upper: string[] = [];
    const lower: string[] = [];
    for (let i = 0; i < curve.length; i++) {
      const pt = curve[i];
      let baseSum = 0;
      for (let k = 0; k < sIdx; k++) {
        baseSum += pt.bySource[series[k].id] ?? 0;
      }
      const topSum = baseSum + (pt.bySource[s.id] ?? 0);
      const x = toX(pt.tMs).toFixed(1);
      upper.push(`${x},${toY(topSum).toFixed(1)}`);
      lower.unshift(`${x},${toY(baseSum).toFixed(1)}`);
    }
    return {
      id: s.id,
      color: s.color,
      d: `M ${upper[0]} ${upper.slice(1).map((p) => `L ${p}`).join(' ')} ${lower.map((p) => `L ${p}`).join(' ')} Z`,
    };
  });

  const playheadX = padL + sweepT * plotW;

  // Inflection point pin reveal once playhead crosses it
  const infl = dossier.inflectionPoint;
  const inflX = infl ? toX(infl.tMs) : 0;
  const inflY = infl ? toY(infl.cumulativeAtPoint) : 0;
  const inflReached = infl ? playheadX >= inflX - 8 : false;
  const inflCrossFrame = infl
    ? startFrame + Math.round(clamp01(infl.tMs / maxTMs) * sweepDur * 0.72)
    : startFrame + 999;
  const inflPop = inflReached
    ? spring({
        frame: Math.max(0, frame - inflCrossFrame),
        fps,
        config: SPRINGS.pop,
      })
    : 0;

  // MVP Crown slam after playhead finishes (~75% through)
  const mvpSlamFrame = startFrame + Math.round(sweepDur * 0.78);
  const mvpCrownPop = spring({
    frame: Math.max(0, frame - mvpSlamFrame),
    fps,
    config: SPRINGS.slam,
  });

  const topSourceMax = Math.max(1, series[0]?.totalDamage ?? 1);

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* ─── 1. CUMULATIVE DAMAGESTORY CHART CARD ─── */}
      <div
        style={{
          ...storybookCardStyle({
            bg: PALETTE.ivoryCard,
            borderColor: PALETTE.deepOnyx,
            borderWidth: 4.5,
            ledgeHeight: 10,
            radius: 24,
          }),
          padding: '16px 20px 12px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 6,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <GameIcon name="delapouite/chart" size={24} color={PALETTE.deepOnyx} shadow={false} />
            <span
              style={{
                fontFamily: FONTS.display,
                fontWeight: 900,
                fontSize: 22,
                color: PALETTE.deepOnyx,
              }}
            >
              CUMULATIVE DAMAGE CURVE
            </span>
          </div>
          <span
            style={{
              padding: '4px 12px',
              borderRadius: 999,
              backgroundColor: PALETTE.actionYellow,
              border: `2.5px solid ${PALETTE.deepOnyx}`,
              fontFamily: FONTS.mono,
              fontWeight: 900,
              fontSize: 16,
              color: PALETTE.deepOnyx,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {formatBigNumber(maxCum * sweepT)} TOTAL
          </span>
        </div>

        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ display: 'block', width: '100%' }}>
          <defs>
            <clipPath id="dmg-sweep-clip">
              <rect x={padL} y={0} width={Math.max(2, sweepT * plotW)} height={H} />
            </clipPath>
            <linearGradient id="dmg-total-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={PALETTE.actionYellow} stopOpacity={0.55} />
              <stop offset="100%" stopColor={PALETTE.logicTeal} stopOpacity={0.08} />
            </linearGradient>
          </defs>

          {/* Horizontal Gridlines & Y-Axis Ticks */}
          {[0, 0.5, 1].map((frac) => {
            const y = padT + (1 - frac) * plotH;
            return (
              <g key={frac}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke={PALETTE.slateCharcoal}
                  strokeWidth={frac === 0 ? 2.5 : 1.5}
                  strokeDasharray={frac === 0 ? undefined : '6 6'}
                  opacity={frac === 0 ? 0.55 : 0.22}
                />
                <text
                  x={padL - 10}
                  y={y + 5}
                  textAnchor="end"
                  fill={PALETTE.slateCharcoal}
                  fontFamily={FONTS.mono}
                  fontWeight={800}
                  fontSize={13}
                >
                  {formatBigNumber(maxCum * frac)}
                </text>
              </g>
            );
          })}

          {/* Sweeping Clipped Area + Stacked Ribbons + Glowing Total Curve */}
          <g clipPath="url(#dmg-sweep-clip)">
            {totalAreaD && <path d={totalAreaD} fill="url(#dmg-total-grad)" />}
            {stackedAreas.map(
              (a) => a && <path key={a.id} d={a.d} fill={a.color} opacity={0.38} />,
            )}
            <path
              d={totalLineD}
              fill="none"
              stroke={PALETTE.deepOnyx}
              strokeWidth={9}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={totalLineD}
              fill="none"
              stroke={PALETTE.actionYellow}
              strokeWidth={5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>

          {/* Golden Playhead Sweep Line */}
          <line
            x1={playheadX}
            y1={padT - 8}
            x2={playheadX}
            y2={padT + plotH}
            stroke={PALETTE.impactCrimson}
            strokeWidth={3.5}
            strokeDasharray="6 4"
          />

          {/* Vertical Inflection Callout Pin */}
          {infl && inflPop > 0.02 && (
            <g opacity={Math.min(1, inflPop * 1.4)}>
              <line
                x1={inflX}
                y1={padT + 26}
                x2={inflX}
                y2={inflY}
                stroke={PALETTE.deepOnyx}
                strokeWidth={3.5}
                strokeDasharray="5 4"
              />
              <circle
                cx={inflX}
                cy={inflY}
                r={9}
                fill={PALETTE.actionYellow}
                stroke={PALETTE.deepOnyx}
                strokeWidth={3.5}
              />
              <rect
                x={Math.max(padL + 6, Math.min(W - 290, inflX - 135))}
                y={padT - 6}
                width={272}
                height={34}
                rx={10}
                fill={PALETTE.deepOnyx}
                stroke={PALETTE.actionYellow}
                strokeWidth={3}
              />
              <text
                x={Math.max(padL + 6, Math.min(W - 290, inflX - 135)) + 136}
                y={padT + 16}
                textAnchor="middle"
                fill={PALETTE.actionYellow}
                fontFamily={FONTS.display}
                fontWeight={900}
                fontSize={14}
              >
                {infl.label.toUpperCase()}
              </text>
            </g>
          )}

          {/* X-Axis Time Markers */}
          <text
            x={padL}
            y={H - 8}
            fill={PALETTE.slateCharcoal}
            fontFamily={FONTS.mono}
            fontWeight={800}
            fontSize={13}
          >
            0s
          </text>
          <text
            x={padL + plotW / 2}
            y={H - 8}
            textAnchor="middle"
            fill={PALETTE.slateCharcoal}
            fontFamily={FONTS.mono}
            fontWeight={800}
            fontSize={13}
          >
            {Math.round(maxTMs / 2000)}s
          </text>
          <text
            x={padL + plotW}
            y={H - 8}
            textAnchor="end"
            fill={PALETTE.slateCharcoal}
            fontFamily={FONTS.mono}
            fontWeight={800}
            fontSize={13}
          >
            {(maxTMs / 1000).toFixed(1)}s
          </text>
        </svg>
      </div>

      {/* ─── 2. RANKED DAMAGE SOURCE BARS + MVP CROWN SLAM ─── */}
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
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span
            style={{
              fontFamily: FONTS.display,
              fontWeight: 900,
              fontSize: 20,
              color: PALETTE.deepOnyx,
            }}
          >
            TOP DAMAGE BREAKDOWN
          </span>
          <span
            style={{
              fontFamily: FONTS.mono,
              fontWeight: 800,
              fontSize: 14,
              color: PALETTE.tealSurface,
            }}
          >
            BY ENGINE SOURCE
          </span>
        </div>

        {series.map((s, idx) => {
          const isMvp = idx === 0;
          const barPop = spring({
            frame: Math.max(0, frame - (startFrame + 10 + idx * 5)),
            fps,
            config: SPRINGS.snappy,
          });
          const fillPct = clamp01(s.totalDamage / topSourceMax) * barPop;

          return (
            <div
              key={s.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
              }}
            >
              {/* Source Icon Tile */}
              <div
                style={{
                  position: 'relative',
                  width: 46,
                  height: 46,
                  borderRadius: 12,
                  backgroundColor: isMvp ? PALETTE.actionYellow : PALETTE.paperBeige,
                  border: `3px solid ${PALETTE.deepOnyx}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <GameIcon name={s.icon} size={28} color={PALETTE.deepOnyx} shadow={false} />
                {isMvp && frame >= mvpSlamFrame && (
                  <div
                    style={{
                      position: 'absolute',
                      top: -16,
                      left: -10,
                      transform: `scale(${(0.3 + mvpCrownPop * 0.7).toFixed(3)}) rotate(-16deg)`,
                    }}
                  >
                    <GameIcon
                      name="lorc/crown"
                      size={26}
                      color={PALETTE.actionYellow}
                      shadowColor={PALETTE.deepOnyx}
                      shadowOffset={2}
                    />
                  </div>
                )}
              </div>

              {/* Label + Animated Fill Bar */}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span
                      style={{
                        fontFamily: FONTS.display,
                        fontWeight: 900,
                        fontSize: 18,
                        color: PALETTE.deepOnyx,
                      }}
                    >
                      {s.name}
                    </span>
                    {isMvp && frame >= mvpSlamFrame && (
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 999,
                          backgroundColor: PALETTE.actionYellow,
                          border: `2px solid ${PALETTE.deepOnyx}`,
                          fontFamily: FONTS.mono,
                          fontWeight: 900,
                          fontSize: 11,
                          color: PALETTE.deepOnyx,
                          transform: `scale(${(0.5 + mvpCrownPop * 0.5).toFixed(3)})`,
                        }}
                      >
                        MVP
                      </span>
                    )}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 10,
                      fontFamily: FONTS.mono,
                      fontVariantNumeric: 'tabular-nums',
                    }}
                  >
                    <span style={{ fontWeight: 900, fontSize: 19, color: PALETTE.deepOnyx }}>
                      {formatBigNumber(s.totalDamage * barPop)}
                    </span>
                    <span style={{ fontWeight: 800, fontSize: 14, color: PALETTE.slateCharcoal }}>
                      {Math.round(s.sharePct)}%
                    </span>
                  </div>
                </div>

                <div
                  style={{
                    height: 16,
                    borderRadius: 999,
                    backgroundColor: PALETTE.paperBeige,
                    border: `2.5px solid ${PALETTE.deepOnyx}`,
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${Math.max(3, fillPct * 100).toFixed(2)}%`,
                      height: '100%',
                      borderRadius: 999,
                      backgroundColor: s.color || PALETTE.logicTeal,
                      boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.4)',
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
