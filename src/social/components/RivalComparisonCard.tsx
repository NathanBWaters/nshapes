/**
 * Post-Fight "You vs. Friend" Head-to-Head Card for Adventure & Summit Results.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import type { CharacterName } from '@/types';
import Icon, { type IconName } from '@/components/Icon';
import { PaperRibbon, PaperSurface } from '@/components/papercraft';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { INK } from '@/adventure/components/ui';
import { safeDisplayNameForViewer } from '../moderation';
import { useSocialProfile } from '../profile';
import { formatClearTime, resolveFrozenWardrobe, type PaceTracePoint, type SocialRivalSummary, type SocialRunStats } from '../protocol';
import { FaceAvatar, socialStyles } from './socialUi';

interface Props {
  selfName?: string; selfFighter: CharacterName; selfStats: SocialRunStats;
  selfTrace: readonly PaceTracePoint[]; rival: SocialRivalSummary;
  onWatchRival?: (replayId: string) => void; onCopyRivalBuild?: () => void;
  onRematchRival?: () => void; testID?: string;
}

const CHART_W = 300;
const CHART_H = 82;
const PAD = 10;

const plotPoint = (pt: PaceTracePoint, maxT: number) => ({
  x: PAD + (Math.min(maxT, Math.max(0, pt.tMs)) / Math.max(1000, maxT)) * (CHART_W - PAD * 2),
  y: PAD + (1 - Math.max(0, Math.min(1, pt.foeHpPct))) * (CHART_H - PAD * 2),
});

const traceToPath = (trace: readonly PaceTracePoint[], maxT: number): string =>
  trace.map((pt, i) => { const { x, y } = plotPoint(pt, maxT); return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`; }).join(' ');

const RivalComparisonCard: React.FC<Props> = ({
  selfName, selfFighter, selfStats, selfTrace, rival, onWatchRival, onCopyRivalBuild, onRematchRival,
  testID = 'rival-comparison-card',
}) => {
  const liveProfile = useSocialProfile();
  const effectiveSelfName = selfName ?? liveProfile?.displayName ?? 'You';
  const { entry, relation } = rival;
  const rivalName = safeDisplayNameForViewer(entry.displayName);
  const rivalWardrobe = useMemo(() => resolveFrozenWardrobe(entry.appearance), [entry.appearance]);
  const rivalTrace = useMemo(() => entry.paceTrace ?? [], [entry.paceTrace]);
  const wonHeadToHead = (selfStats.victory && !entry.stats.victory) || (selfStats.victory === entry.stats.victory && rival.dpmDelta >= 0);

  const headline = useMemo(() => {
    if (selfStats.victory && entry.stats.victory && rival.clearMsDelta < -150) return `You beat ${rivalName} by ${(Math.abs(rival.clearMsDelta) / 1000).toFixed(1)}s!`;
    if (rival.dpmDelta > 0) return `You outpaced ${rivalName} by +${rival.dpmDelta.toLocaleString('en-US')} DPM!`;
    if (rival.dpmDelta < 0) return `${Math.abs(rival.dpmDelta).toLocaleString('en-US')} DPM behind ${rivalName}`;
    return `Tied with ${rivalName}!`;
  }, [rivalName, entry.stats.victory, rival.clearMsDelta, rival.dpmDelta, selfStats.victory]);

  const maxT = useMemo(
    () => Math.max(1000, selfTrace[selfTrace.length - 1]?.tMs ?? selfStats.clearMs, rivalTrace[rivalTrace.length - 1]?.tMs ?? entry.stats.clearMs),
    [selfTrace, rivalTrace, selfStats.clearMs, entry.stats.clearMs],
  );
  const selfPath = useMemo(() => traceToPath(selfTrace, maxT), [selfTrace, maxT]);
  const rivalPath = useMemo(() => traceToPath(rivalTrace, maxT), [rivalTrace, maxT]);
  const selfEnd = selfTrace.length > 0 ? plotPoint(selfTrace[selfTrace.length - 1], maxT) : null;
  const rivalEnd = rivalTrace.length > 0 ? plotPoint(rivalTrace[rivalTrace.length - 1], maxT) : null;

  const actions: { key: string; testID: string; icon: IconName; label: string; onPress: () => void; tone?: 'teal' | 'gold' }[] = [
    ...(onWatchRival && entry.hasRecording ? [{ key: 'watch', testID: 'rival-watch-btn', icon: 'delapouite/eye-target' as IconName, label: `Watch ${rivalName}`, onPress: () => onWatchRival(entry.replayId), tone: 'teal' as const }] : []),
    ...(onCopyRivalBuild ? [{ key: 'copy', testID: 'rival-copy-build-btn', icon: 'lorc/belt-buckles' as IconName, label: 'Copy Build', onPress: onCopyRivalBuild }] : []),
    ...(onRematchRival ? [{ key: 'rematch', testID: 'rival-rematch-btn', icon: 'lorc/crossed-swords' as IconName, label: 'Rematch', onPress: onRematchRival, tone: 'gold' as const }] : []),
  ];

  return (
    <PaperSurface testID={testID} tone={wonHeadToHead ? 'sage' : 'cream'} stitched elevation="md" radius={14} borderWidth={1.5} borderColor={wonHeadToHead ? '#9BB894' : '#D6C6AC'} style={{ alignSelf: 'stretch' }} contentStyle={{ padding: 11, gap: 8 }}>
      <View style={st.header}>
        <PaperRibbon tone={wonHeadToHead ? 'gold' : 'terracotta'} size="xs" icon="lorc/crossed-swords" label={relation === 'challenged' ? 'CHALLENGE RESULT' : wonHeadToHead ? 'FRIEND BEATEN' : 'NEXT FRIEND TO BEAT'} style={{ alignSelf: 'center' }} />
        <Text style={st.headline} numberOfLines={2}>{headline}</Text>
      </View>

      <View style={st.matchup}>
        <View style={st.side}><FaceAvatar character={selfFighter} size={38} /><Text style={st.playerName} numberOfLines={1}>{effectiveSelfName}</Text></View>
        <View style={st.deltas}>
          {[
            { label: 'DPM', left: selfStats.dpm.toLocaleString('en-US'), right: entry.stats.dpm.toLocaleString('en-US'), win: selfStats.dpm >= entry.stats.dpm },
            { label: 'Time', left: formatClearTime(selfStats.clearMs), right: formatClearTime(entry.stats.clearMs), win: selfStats.victory && (!entry.stats.victory || selfStats.clearMs <= entry.stats.clearMs) },
            { label: 'Big Hit', left: selfStats.biggestHit.toLocaleString('en-US'), right: entry.stats.biggestHit.toLocaleString('en-US'), win: selfStats.biggestHit >= entry.stats.biggestHit },
          ].map(r => (
            <View key={r.label} style={st.deltaRow}>
              <Text style={[st.deltaVal, r.win && { color: PAPER.teal }]}>{r.left}</Text>
              <Text style={st.deltaLabel}>{r.label}</Text>
              <Text style={[st.deltaVal, !r.win && { color: '#C24E1A' }]}>{r.right}</Text>
            </View>
          ))}
        </View>
        <View style={st.side}><FaceAvatar character={entry.fighter} size={38} loadoutOverride={rivalWardrobe} /><Text style={st.playerName} numberOfLines={1}>{rivalName}</Text></View>
      </View>

      {selfTrace.length >= 2 && rivalTrace.length >= 2 && (
        <View style={st.chartBox}>
          <View style={st.chartLegend}>
            <Text style={st.chartTitle}>FOE HP RACE</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {[{ color: COLORS.logicTeal, name: effectiveSelfName }, { color: COLORS.impactOrange, name: rivalName }].map((item, i) => (
                <View key={i} style={st.legendDotRow}>
                  <View style={[st.dot, { backgroundColor: item.color }]} />
                  <Text style={st.legendLabel}>{item.name}</Text>
                </View>
              ))}
            </View>
          </View>
          <Svg width="100%" height={CHART_H} viewBox={`0 0 ${CHART_W} ${CHART_H}`}>
            <Line x1={PAD} y1={PAD} x2={CHART_W - PAD} y2={PAD} stroke="#E2DBD0" strokeWidth={1} strokeDasharray="3,3" />
            <Line x1={PAD} y1={CHART_H / 2} x2={CHART_W - PAD} y2={CHART_H / 2} stroke="#E2DBD0" strokeWidth={1} strokeDasharray="3,3" />
            <Line x1={PAD} y1={CHART_H - PAD} x2={CHART_W - PAD} y2={CHART_H - PAD} stroke="#1A1715" strokeWidth={1.5} opacity={0.25} />
            <Path d={rivalPath} fill="none" stroke={COLORS.impactOrange} strokeWidth={2.5} strokeDasharray="5,3" strokeLinecap="round" strokeLinejoin="round" />
            <Path d={selfPath} fill="none" stroke={COLORS.logicTeal} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            {selfEnd && <Circle cx={selfEnd.x} cy={selfEnd.y} r={4} fill={COLORS.logicTeal} stroke={INK} strokeWidth={1.5} />}
            {rivalEnd && <Circle cx={rivalEnd.x} cy={rivalEnd.y} r={4} fill={COLORS.impactOrange} stroke={INK} strokeWidth={1.5} />}
          </Svg>
        </View>
      )}

      <View style={st.actions}>
        {actions.map(act => (
          <TouchableOpacity key={act.key} testID={act.testID} style={[st.actionBtn, act.tone === 'teal' && st.actionBtnTeal, act.tone === 'gold' && st.actionBtnPrimary]} onPress={act.onPress} activeOpacity={0.85} accessibilityRole="button">
            <Icon name={act.icon} size={14} color={act.tone === 'teal' ? COLORS.canvasWhite : PAPER.ink} noShadow />
            <Text style={[st.actionText, act.tone === 'teal' && socialStyles.lightText]}>{act.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </PaperSurface>
  );
};

const st = StyleSheet.create({
  header: { alignItems: 'center', gap: 5 },
  headline: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  matchup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  side: { width: 60, alignItems: 'center', gap: 3 },
  playerName: { fontSize: 10.5, fontWeight: '800', color: PAPER.ink },
  deltas: { flex: 1, gap: 3, backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.25, borderColor: '#D6C6AC', paddingHorizontal: 8, paddingVertical: 5 },
  deltaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  deltaVal: { fontSize: 11.5, fontWeight: '900', color: PAPER.inkMuted, minWidth: 46, textAlign: 'center' },
  deltaLabel: { fontSize: 9.5, fontWeight: '800', color: PAPER.inkSoft, textTransform: 'uppercase' },
  chartBox: { backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.25, borderColor: '#D6C6AC', paddingHorizontal: 8, paddingTop: 6, paddingBottom: 2 },
  chartLegend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 2 },
  chartTitle: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.9, color: PAPER.inkSoft },
  legendDotRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  legendLabel: { fontSize: 9.5, fontWeight: '800', color: PAPER.ink },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' },
  actionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream, ...PAPER_SHADOW.sm },
  actionBtnTeal: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  actionBtnPrimary: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  actionText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
});

export default RivalComparisonCard;
