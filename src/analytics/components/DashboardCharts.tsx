import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { COLORS, RADIUS } from '@/utils/colors';
import type { BalanceRow, BalanceStatus, FunnelRow, RetentionPoint, SegmentFunMetric } from '../dashboardEngine';

export const STATUS_COLORS: Record<BalanceStatus, { bg: string; fg: string; label: string }> = {
  overpowered: { bg: '#FFE6CE', fg: '#9A4400', label: 'OP' },
  undertuned: { bg: '#FFE1DE', fg: '#A32018', label: 'UNDER' },
  frustrating: { bg: '#FAD4D0', fg: '#8B1A12', label: 'FRUST' },
  crowd_pleaser: { bg: '#DCF5F2', fg: '#0B6B5F', label: 'PLEASER' },
  balanced: { bg: '#EEEAE3', fg: COLORS.slateCharcoal, label: 'OK' },
  low_sample: { bg: '#F2F0EC', fg: '#7A756D', label: 'LOW N' },
};

const pct = (v: number | null, d = 0): string => (v === null || !Number.isFinite(v) ? '—' : `${(v * 100).toFixed(d)}%`);

function ChartCard({ testID, title, subtitle, children }: { testID: string; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <View style={styles.card} testID={testID}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.sub}>{subtitle}</Text>
      </View>
      {children}
    </View>
  );
}

function YAxisGrid({ ticks, padL, padR, padT, chartW, plotH }: { ticks: number[]; padL: number; padR: number; padT: number; chartW: number; plotH: number }) {
  return (
    <>
      {ticks.map(t => {
        const y = padT + plotH * (1 - t);
        return (
          <React.Fragment key={t}>
            <Line x1={padL} y1={y} x2={chartW - padR} y2={y} stroke="#E5DFD5" strokeWidth={1} />
            <SvgText x={padL - 5} y={y + 3} fontSize={9} fill="#767067" textAnchor="end">{`${Math.round(t * 100)}%`}</SvgText>
          </React.Fragment>
        );
      })}
    </>
  );
}

export function RetentionChart({ data, width }: { data: RetentionPoint[]; width: number }) {
  const chartW = Math.max(260, width), chartH = 156, padL = 32, padR = 12, padT = 18, padB = 34;
  const plotW = chartW - padL - padR, plotH = chartH - padT - padB;
  const stepW = data.length > 0 ? plotW / data.length : plotW;
  const barW = Math.min(36, Math.max(16, stepW * 0.56));

  return (
    <ChartCard testID="analytics-retention-chart" title="Cohort Retention Curve (D0 → D30)" subtitle="Eligible players returning on day N+">
      <Svg width={chartW} height={chartH}>
        <YAxisGrid ticks={[0, 0.25, 0.5, 0.75, 1]} padL={padL} padR={padR} padT={padT} chartW={chartW} plotH={plotH} />
        {data.map((pt, idx) => {
          const h = Math.max(2, pt.rate * plotH);
          const x = padL + idx * stepW + (stepW - barW) / 2;
          const y = padT + plotH - h;
          const cx = x + barW / 2;
          const fill = pt.eligiblePlayers === 0 ? '#D7D1C7' : pt.day === 0 ? COLORS.slateCharcoal : pt.rate >= 0.35 ? COLORS.logicTeal : COLORS.impactOrange;
          return (
            <React.Fragment key={pt.label}>
              <Rect x={x} y={y} width={barW} height={h} rx={4} fill={fill} />
              <SvgText x={cx} y={Math.max(11, y - 4)} fontSize={9} fontWeight="700" fill={COLORS.slateCharcoal} textAnchor="middle">
                {pt.eligiblePlayers > 0 ? pct(pt.rate) : '—'}
              </SvgText>
              <SvgText x={cx} y={chartH - 15} fontSize={10} fontWeight="700" fill={COLORS.slateCharcoal} textAnchor="middle">{pt.label}</SvgText>
              <SvgText x={cx} y={chartH - 4} fontSize={8} fill="#767067" textAnchor="middle">{`${pt.retainedPlayers}/${pt.eligiblePlayers}`}</SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </ChartCard>
  );
}

export function CampaignFunnelChart({ rows, width }: { rows: FunnelRow[]; width: number }) {
  const visible = rows.slice(0, 18);
  const chartW = Math.max(260, width), chartH = 166, padL = 32, padR = 10, padT = 18, padB = 28;
  const plotW = chartW - padL - padR, plotH = chartH - padT - padB;
  const stepW = visible.length > 0 ? plotW / visible.length : plotW;
  const barW = Math.max(8, Math.min(24, stepW * 0.65));

  return (
    <ChartCard testID="analytics-funnel-chart" title="Level Reach & Churn Walls" subtitle="Orange / Red = high churn wall score">
      <Svg width={chartW} height={chartH}>
        <YAxisGrid ticks={[0, 0.5, 1]} padL={padL} padR={padR} padT={padT} chartW={chartW} plotH={plotH} />
        {visible.map((row, idx) => {
          const h = Math.max(3, Math.max(0, Math.min(1, row.funnelPct)) * plotH);
          const x = padL + idx * stepW + (stepW - barW) / 2;
          const fill = row.churnWallScore >= 40 ? COLORS.impactRed : row.churnWallScore >= 25 ? COLORS.impactOrange : COLORS.logicTeal;
          return (
            <React.Fragment key={row.levelId}>
              <Rect x={x} y={padT + plotH - h} width={barW} height={h} rx={3} fill={fill} />
              {(idx % 2 === 0 || visible.length <= 10) && (
                <SvgText x={x + barW / 2} y={chartH - 8} fontSize={8} fontWeight="700" fill={COLORS.slateCharcoal} textAnchor="middle">
                  {row.levelId}
                </SvgText>
              )}
            </React.Fragment>
          );
        })}
      </Svg>
    </ChartCard>
  );
}

export function BalanceQuadrantChart({ rows, overallFunRate, width }: { rows: BalanceRow[]; overallFunRate: number | null; width: number }) {
  const plottable = rows.filter(r => r.adjustedWinDelta !== null && r.funRate !== null && r.decidedCount >= 3);
  const chartW = Math.max(260, width), chartH = 210, padL = 38, padR = 18, padT = 20, padB = 34;
  const plotW = chartW - padL - padR, plotH = chartH - padT - padB;
  const midX = padL + plotW * 0.5, midY = padT + plotH * (1 - (overallFunRate ?? 0.65));
  const corners = [
    { x: padL + 6, y: padT + 12, fill: '#0B6B5F', text: 'Fun Underdog' },
    { x: padL + plotW - 6, y: padT + 12, fill: '#9A4400', text: 'OP Watch', anchor: 'end' as const },
    { x: padL + 6, y: padT + plotH - 6, fill: '#A32018', text: 'Weak & Unfun' },
    { x: padL + plotW - 6, y: padT + plotH - 6, fill: '#8B1A12', text: 'Stale / Frustrating', anchor: 'end' as const },
  ];

  return (
    <ChartCard testID="analytics-balance-chart" title="Power Δ vs. Enjoyment Quadrant" subtitle="X: Level-adjusted Win Δ (-25% to +25%) • Y: Fun Rate (0–100%)">
      {plottable.length === 0 ? (
        <Text style={styles.empty}>Need at least 3 decided & rated fights per item to plot quadrant outliers.</Text>
      ) : (
        <Svg width={chartW} height={chartH}>
          <Rect x={padL} y={padT} width={plotW} height={plotH} fill="#FAF7F2" stroke="#E5DFD5" strokeWidth={1} />
          <Line x1={midX} y1={padT} x2={midX} y2={padT + plotH} stroke="#9E978B" strokeWidth={1} strokeDasharray="4,4" />
          <Line x1={padL} y1={midY} x2={padL + plotW} y2={midY} stroke="#9E978B" strokeWidth={1} strokeDasharray="4,4" />
          {corners.map(c => (
            <SvgText key={c.text} x={c.x} y={c.y} fontSize={9} fill={c.fill} fontWeight="700" textAnchor={c.anchor}>{c.text}</SvgText>
          ))}
          <SvgText x={padL} y={chartH - 10} fontSize={9} fill="#767067">-25% Win Δ</SvgText>
          <SvgText x={midX} y={chartH - 10} fontSize={9} fill="#767067" textAnchor="middle">0% Balanced</SvgText>
          <SvgText x={padL + plotW} y={chartH - 10} fontSize={9} fill="#767067" textAnchor="end">+25% Win Δ</SvgText>
          {plottable.map((row, idx) => {
            const cx = padL + ((Math.max(-0.25, Math.min(0.25, row.adjustedWinDelta ?? 0)) + 0.25) / 0.5) * plotW;
            const cy = padT + plotH * (1 - Math.max(0, Math.min(1, row.funRate ?? 0.5)));
            const r = Math.max(5, Math.min(11, Math.sqrt(row.usedCount) * 1.15));
            return (
              <React.Fragment key={row.id}>
                <Circle cx={cx} cy={cy} r={r} fill={STATUS_COLORS[row.status].fg} fillOpacity={0.82} stroke={COLORS.canvasWhite} strokeWidth={1.5} />
                {(row.status !== 'balanced' || idx < 3) && (
                  <SvgText x={cx} y={Math.max(padT + 10, cy - r - 3)} fontSize={8} fontWeight="700" fill={COLORS.slateCharcoal} textAnchor="middle">
                    {row.name.slice(0, 13)}
                  </SvgText>
                )}
              </React.Fragment>
            );
          })}
        </Svg>
      )}
    </ChartCard>
  );
}

export function SegmentFunChart({ segments, width }: { segments: SegmentFunMetric[]; width: number }) {
  const chartW = Math.max(260, width), labelW = Math.min(148, chartW * 0.44), rowH = 26;
  const chartH = Math.max(80, segments.length * rowH + 12), barMaxW = Math.max(80, chartW - labelW - 56);

  return (
    <ChartCard testID="analytics-enjoyment-chart" title="Fun Rate by Experience Segment" subtitle="% of 👍 ratings inside each gameplay condition">
      <Svg width={chartW} height={chartH}>
        {segments.map((seg, idx) => {
          const y = 8 + idx * rowH, rate = seg.funRate ?? 0;
          const w = seg.sample > 0 ? Math.max(4, rate * barMaxW) : 0;
          const fill = seg.sample === 0 ? '#D7D1C7' : rate >= 0.7 ? COLORS.logicTeal : rate >= 0.5 ? COLORS.impactOrange : COLORS.impactRed;
          return (
            <React.Fragment key={seg.label}>
              <SvgText x={labelW - 6} y={y + 13} fontSize={10} fontWeight="600" fill={COLORS.slateCharcoal} textAnchor="end">{seg.label}</SvgText>
              <Rect x={labelW} y={y + 3} width={barMaxW} height={14} rx={4} fill={COLORS.paperBeige} />
              {w > 0 && <Rect x={labelW} y={y + 3} width={w} height={14} rx={4} fill={fill} />}
              <SvgText x={labelW + barMaxW + 6} y={y + 13} fontSize={10} fontWeight="700" fill={COLORS.slateCharcoal}>
                {seg.sample > 0 ? `${pct(seg.funRate)} (${seg.sample})` : '—'}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </ChartCard>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.canvasWhite, borderRadius: RADIUS.module, borderWidth: 2, borderColor: COLORS.slateCharcoal, padding: 12, gap: 8 },
  header: { gap: 2 },
  title: { fontSize: 14, fontWeight: '800', color: COLORS.slateCharcoal },
  sub: { fontSize: 11, color: '#6E685F' },
  empty: { fontSize: 12, color: '#6E685F', paddingVertical: 16, textAlign: 'center' },
});
