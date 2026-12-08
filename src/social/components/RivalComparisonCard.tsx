/**
 * Post-Fight "You vs. Friend" Head-to-Head Card for Adventure & Summit Results.
 *
 * Zero mid-fight clutter: renders a crisp dual Enemy-HP racing curve (You vs. Rival),
 * side-by-side DPM / Clear Time / Biggest Hit deltas, and 1-tap Watch / Copy Build / Rematch.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import type { CharacterName } from '@/types';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { PaperRibbon, PaperSurface } from '@/components/papercraft';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { INK } from '@/adventure/components/ui';
import { safeDisplayNameForViewer } from '../moderation';
import { useSocialProfile } from '../profile';
import {
  formatClearTime,
  resolveFrozenWardrobe,
  type PaceTracePoint,
  type SocialRivalSummary,
  type SocialRunStats,
} from '../protocol';

interface Props {
  selfName?: string;
  selfFighter: CharacterName;
  selfStats: SocialRunStats;
  selfTrace: readonly PaceTracePoint[];
  rival: SocialRivalSummary;
  onWatchRival?: (replayId: string) => void;
  onCopyRivalBuild?: () => void;
  onRematchRival?: () => void;
  testID?: string;
}

const CHART_W = 300;
const CHART_H = 82;
const PAD_X = 10;
const PAD_Y = 10;

function traceToPath(trace: readonly PaceTracePoint[], maxT: number): string {
  if (trace.length === 0) return '';
  const safeMaxT = Math.max(1000, maxT);
  const innerW = CHART_W - PAD_X * 2;
  const innerH = CHART_H - PAD_Y * 2;
  return trace
    .map((pt, idx) => {
      const x = PAD_X + (Math.min(safeMaxT, Math.max(0, pt.tMs)) / safeMaxT) * innerW;
      // Y-axis: 100% enemy HP at top, 0% (KO) at bottom
      const y = PAD_Y + (1 - Math.max(0, Math.min(1, pt.foeHpPct))) * innerH;
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

const RivalComparisonCard: React.FC<Props> = ({
  selfName,
  selfFighter,
  selfStats,
  selfTrace,
  rival,
  onWatchRival,
  onCopyRivalBuild,
  onRematchRival,
  testID = 'rival-comparison-card',
}) => {
  const liveProfile = useSocialProfile();
  const effectiveSelfName = selfName ?? liveProfile?.displayName ?? 'You';
  const { entry, relation } = rival;
  const rivalDisplayName = safeDisplayNameForViewer(entry.displayName);
  const rivalWardrobe = useMemo(() => resolveFrozenWardrobe(entry.appearance), [entry.appearance]);
  const rivalTrace = useMemo(() => entry.paceTrace ?? [], [entry.paceTrace]);
  const wonHeadToHead =
    (selfStats.victory && !entry.stats.victory) ||
    (selfStats.victory === entry.stats.victory && rival.dpmDelta >= 0);

  const headline = useMemo(() => {
    if (selfStats.victory && entry.stats.victory && rival.clearMsDelta < -150) {
      const sec = (Math.abs(rival.clearMsDelta) / 1000).toFixed(1);
      return `You beat ${rivalDisplayName} by ${sec}s!`;
    }
    if (rival.dpmDelta > 0) {
      return `You outpaced ${rivalDisplayName} by +${rival.dpmDelta.toLocaleString('en-US')} DPM!`;
    }
    if (rival.dpmDelta < 0) {
      return `${Math.abs(rival.dpmDelta).toLocaleString('en-US')} DPM behind ${rivalDisplayName}`;
    }
    return `Tied with ${rivalDisplayName}!`;
  }, [rivalDisplayName, entry.stats.victory, rival.clearMsDelta, rival.dpmDelta, selfStats.victory]);

  const maxT = useMemo(() => {
    const a = selfTrace[selfTrace.length - 1]?.tMs ?? selfStats.clearMs;
    const b = rivalTrace[rivalTrace.length - 1]?.tMs ?? entry.stats.clearMs;
    return Math.max(1000, a, b);
  }, [selfTrace, rivalTrace, selfStats.clearMs, entry.stats.clearMs]);

  const selfPath = useMemo(() => traceToPath(selfTrace, maxT), [selfTrace, maxT]);
  const rivalPath = useMemo(() => traceToPath(rivalTrace, maxT), [rivalTrace, maxT]);
  const showGraph = selfTrace.length >= 2 && rivalTrace.length >= 2;

  const badgeLabel =
    relation === 'challenged'
      ? 'CHALLENGE RESULT'
      : wonHeadToHead
        ? 'FRIEND BEATEN'
        : 'NEXT FRIEND TO BEAT';

  return (
    <PaperSurface
      testID={testID}
      tone={wonHeadToHead ? 'sage' : 'cream'}
      stitched
      elevation="md"
      radius={14}
      borderWidth={1.5}
      borderColor={wonHeadToHead ? '#9BB894' : '#D6C6AC'}
      style={st.card}
      contentStyle={st.cardContent}
    >
      <View style={st.header}>
        <PaperRibbon
          tone={wonHeadToHead ? 'gold' : 'terracotta'}
          size="xs"
          icon="lorc/crossed-swords"
          label={badgeLabel}
          style={st.badgeRibbon}
        />
        <Text style={st.headline} numberOfLines={2}>
          {headline}
        </Text>
      </View>

      {/* Dual Avatars + Stat Comparison */}
      <View style={st.matchup}>
        <View style={st.side}>
          <FighterAvatar character={selfFighter} size={38} animate={false} closeup="face" showStandeeBase={false} />
          <Text style={st.playerName} numberOfLines={1}>{effectiveSelfName}</Text>
        </View>
        <View style={st.deltas}>
          <DeltaRow
            label="DPM"
            left={selfStats.dpm.toLocaleString('en-US')}
            right={entry.stats.dpm.toLocaleString('en-US')}
            win={selfStats.dpm >= entry.stats.dpm}
          />
          <DeltaRow
            label="Time"
            left={formatClearTime(selfStats.clearMs)}
            right={formatClearTime(entry.stats.clearMs)}
            win={selfStats.victory && (!entry.stats.victory || selfStats.clearMs <= entry.stats.clearMs)}
          />
          <DeltaRow
            label="Big Hit"
            left={selfStats.biggestHit.toLocaleString('en-US')}
            right={entry.stats.biggestHit.toLocaleString('en-US')}
            win={selfStats.biggestHit >= entry.stats.biggestHit}
          />
        </View>
        <View style={st.side}>
          <FighterAvatar
            character={entry.fighter as CharacterName}
            size={38}
            animate={false}
            closeup="face"
            showStandeeBase={false}
            loadoutOverride={rivalWardrobe}
          />
          <Text style={st.playerName} numberOfLines={1}>{rivalDisplayName}</Text>
        </View>
      </View>

      {/* Dual Enemy-HP Racing Curve */}
      {showGraph && (
        <View style={st.chartBox}>
          <View style={st.chartLegend}>
            <Text style={st.chartTitle}>FOE HP RACE</Text>
            <View style={st.legendItems}>
              <View style={st.legendDotRow}>
                <View style={[st.dot, { backgroundColor: COLORS.logicTeal }]} />
                <Text style={st.legendLabel}>{effectiveSelfName}</Text>
              </View>
              <View style={st.legendDotRow}>
                <View style={[st.dot, { backgroundColor: COLORS.impactOrange }]} />
                <Text style={st.legendLabel}>{rivalDisplayName}</Text>
              </View>
            </View>
          </View>
          <Svg width="100%" height={CHART_H} viewBox={`0 0 ${CHART_W} ${CHART_H}`}>
            {/* Grid baseline (KO) and 50% line */}
            <Line x1={PAD_X} y1={PAD_Y} x2={CHART_W - PAD_X} y2={PAD_Y} stroke="#E2DBD0" strokeWidth={1} strokeDasharray="3,3" />
            <Line x1={PAD_X} y1={CHART_H / 2} x2={CHART_W - PAD_X} y2={CHART_H / 2} stroke="#E2DBD0" strokeWidth={1} strokeDasharray="3,3" />
            <Line x1={PAD_X} y1={CHART_H - PAD_Y} x2={CHART_W - PAD_X} y2={CHART_H - PAD_Y} stroke="#1A1715" strokeWidth={1.5} opacity={0.25} />
            {/* Rival line */}
            <Path d={rivalPath} fill="none" stroke={COLORS.impactOrange} strokeWidth={2.5} strokeDasharray="5,3" strokeLinecap="round" strokeLinejoin="round" />
            {/* Player line */}
            <Path d={selfPath} fill="none" stroke={COLORS.logicTeal} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            {/* End dots */}
            {selfTrace.length > 0 && (
              <Circle
                cx={PAD_X + (selfTrace[selfTrace.length - 1].tMs / maxT) * (CHART_W - PAD_X * 2)}
                cy={PAD_Y + (1 - selfTrace[selfTrace.length - 1].foeHpPct) * (CHART_H - PAD_Y * 2)}
                r={4}
                fill={COLORS.logicTeal}
                stroke={INK}
                strokeWidth={1.5}
              />
            )}
            {rivalTrace.length > 0 && (
              <Circle
                cx={PAD_X + (rivalTrace[rivalTrace.length - 1].tMs / maxT) * (CHART_W - PAD_X * 2)}
                cy={PAD_Y + (1 - rivalTrace[rivalTrace.length - 1].foeHpPct) * (CHART_H - PAD_Y * 2)}
                r={4}
                fill={COLORS.impactOrange}
                stroke={INK}
                strokeWidth={1.5}
              />
            )}
          </Svg>
        </View>
      )}

      {/* Quick Actions */}
      <View style={st.actions}>
        {onWatchRival && entry.hasRecording && (
          <TouchableOpacity
            testID="rival-watch-btn"
            style={[st.actionBtn, st.actionBtnTeal]}
            onPress={() => onWatchRival(entry.replayId)}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Icon name="delapouite/eye-target" size={14} color={COLORS.canvasWhite} noShadow />
            <Text style={[st.actionText, st.actionTextLight]}>Watch {rivalDisplayName}</Text>
          </TouchableOpacity>
        )}
        {onCopyRivalBuild && (
          <TouchableOpacity
            testID="rival-copy-build-btn"
            style={st.actionBtn}
            onPress={onCopyRivalBuild}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Icon name="lorc/belt-buckles" size={14} color={PAPER.ink} noShadow />
            <Text style={st.actionText}>Copy Build</Text>
          </TouchableOpacity>
        )}
        {onRematchRival && (
          <TouchableOpacity
            testID="rival-rematch-btn"
            style={[st.actionBtn, st.actionBtnPrimary]}
            onPress={onRematchRival}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Icon name="lorc/crossed-swords" size={14} color={PAPER.ink} noShadow />
            <Text style={st.actionText}>Rematch</Text>
          </TouchableOpacity>
        )}
      </View>
    </PaperSurface>
  );
};

const DeltaRow: React.FC<{ label: string; left: string; right: string; win: boolean }> = ({
  label,
  left,
  right,
  win,
}) => (
  <View style={st.deltaRow}>
    <Text style={[st.deltaVal, win && st.deltaWin]}>{left}</Text>
    <Text style={st.deltaLabel}>{label}</Text>
    <Text style={[st.deltaVal, !win && st.deltaRival]}>{right}</Text>
  </View>
);

const st = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
  },
  cardContent: {
    padding: 11,
    gap: 8,
  },
  header: {
    alignItems: 'center',
    gap: 5,
  },
  badgeRibbon: {
    alignSelf: 'center',
  },
  headline: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: PAPER.ink,
    textAlign: 'center',
  },
  matchup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  side: {
    width: 60,
    alignItems: 'center',
    gap: 3,
  },
  playerName: {
    fontSize: 10.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  deltas: {
    flex: 1,
    gap: 3,
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.25,
    borderColor: '#D6C6AC',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  deltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  deltaVal: {
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.inkMuted,
    minWidth: 46,
    textAlign: 'center',
  },
  deltaWin: {
    color: PAPER.teal,
  },
  deltaRival: {
    color: '#C24E1A',
  },
  deltaLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: PAPER.inkSoft,
    textTransform: 'uppercase',
  },
  chartBox: {
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.25,
    borderColor: '#D6C6AC',
    paddingHorizontal: 8,
    paddingTop: 6,
    paddingBottom: 2,
  },
  chartLegend: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  chartTitle: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: PAPER.inkSoft,
  },
  legendItems: {
    flexDirection: 'row',
    gap: 10,
  },
  legendDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  legendLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
  },
  actionBtnTeal: {
    backgroundColor: PAPER.teal,
    borderColor: PAPER.tealDark,
  },
  actionBtnPrimary: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
  },
  actionText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  actionTextLight: {
    color: COLORS.canvasWhite,
  },
});

export default RivalComparisonCard;
