/**
 * Shared pre-battle Set-Parry briefing row reused across LevelPreview, HudInspector, and Starfall Summit.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { sfx } from '@/audio';
import Icon from '@/components/Icon';
import { CraftIcon, PaperTextureLayer } from '@/components/papercraft';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { useColorblind } from '@/utils/cardColors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { ParrySpec } from '../types';
import { PARRY_RULES, parryPenaltyText } from '../data/parry';
import { ROW, ROW_BETWEEN, RotatingCaret, TABULAR, dashedInset, parryCraftIconFor } from './armoryHudShared';
import { AnimatedDisclosure, INK, TactilePressable } from './ui';

interface Props {
  spec: ParrySpec;
  compact?: boolean;
  isNew?: boolean;
  defaultExpanded?: boolean;
  testID?: string;
}

const shortPenaltyLabel = (spec: ParrySpec): string =>
  spec.penalty === 'heart' ? `−${spec.penaltyAmount ?? 1}♥`
    : spec.penalty === 'time' ? `−${spec.penaltyAmount ?? 8}s`
    : spec.penalty === 'glancing' ? 'glancing'
    : parryPenaltyText(spec.penalty, spec.penaltyAmount).replace(/^Unparried:\s*/i, '').replace('non-lethal', "won't knock you out");

const formatCounterAction = (label: string): string => {
  const trimmed = label.trim();
  const article = /^[aeiou]/i.test(trimmed) ? 'an' : 'a';
  return /match$/i.test(trimmed) ? `Make ${article} ${trimmed}` : `Make ${article} ${trimmed} match`;
};

const HIT_SLOP = { top: 4, bottom: 4, left: 0, right: 0 };

const ParryPreviewCard: React.FC<Props> = ({ spec, compact = false, isNew = false, defaultExpanded, testID = 'preview-parry-card' }) => {
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const [expanded, setExpanded] = useState<boolean>(defaultExpanded ?? isNew);
  useEffect(() => { setExpanded(defaultExpanded ?? isNew); }, [defaultExpanded, isNew, spec.attackName]);

  const meta = formatParryCounterMeta(spec.counter, colorblind);
  const isSpecific = spec.counter.kind !== 'any';
  const windupSec = Math.round(spec.windupMs / 1000);
  const penaltyShort = shortPenaltyLabel(spec);
  const helperCopy = isSpecific
    ? `${formatCounterAction(meta.label)} during wind-up to Counter (+${PARRY_RULES.counterParryFlat} & ×${PARRY_RULES.counterParryMult}) — Gold Zone explodes for +${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult}!`
    : `Make any match during wind-up to Counter (+${PARRY_RULES.anyParryFlat} & ×${PARRY_RULES.anyParryMult}) — Gold Zone explodes for +${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult}!`;
  const craftIcon = parryCraftIconFor(spec.icon);

  return (
    <TactilePressable
      testID={testID}
      onPress={() => { sfx('click'); setExpanded(v => !v); }}
      translateY={BTN_PRESS.smallTranslateY}
      hitSlop={HIT_SLOP}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`${spec.attackName}, ${windupSec} seconds, ${penaltyShort}, Counter: ${meta.shortLabel}. Tap to ${expanded ? 'hide' : 'show'} parry details`}
      style={[st.card, isNew && st.cardNew, compact && st.cardCompact]}
    >
      <PaperTextureLayer tone="cream" opacity={0.38} borderRadius={10} />
      <View pointerEvents="none" style={st.cardTopRim} />
      {isNew && <View pointerEvents="none" style={st.cardNewStitch} />}
      <View style={st.headerRow}>
        <View style={st.leftCol}>
          <View style={st.titleLine}>
            {craftIcon ? <CraftIcon name={craftIcon} size={16} /> : <Icon name={spec.icon} size={15} color={meta.color} noShadow />}
            {isNew && <View testID="parry-new-badge" style={st.newPill}><Text style={[st.newPillText, { fontSize: scaleText(11, textScale) }]}>NEW</Text></View>}
            <Text style={[st.title, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{spec.attackName}</Text>
          </View>
          <Text style={[st.metaSub, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{windupSec}s · {penaltyShort}</Text>
        </View>
        <View style={st.rightGroup}>
          <View style={[st.counterPill, isSpecific ? { borderColor: meta.color, backgroundColor: PAPER.cream } : st.counterPillGold]}>
            <PaperTextureLayer tone="cream" opacity={0.24} borderRadius={6} />
            <View pointerEvents="none" style={[st.counterPillStitch, { borderColor: isSpecific ? 'rgba(92, 68, 44, 0.28)' : 'rgba(138, 96, 18, 0.50)' }]} />
            <Text style={[st.counterPillText, { color: isSpecific ? meta.color : PAPER.ink, fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
              COUNTER: {meta.shortLabel}
            </Text>
          </View>
          <RotatingCaret open={expanded} size={11} color={PAPER.inkMuted} />
        </View>
      </View>
      <AnimatedDisclosure visible={expanded} travelY={6}>
        <View style={st.detailWrap}><Text style={[st.helperText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.38) }]}>{helperCopy}</Text></View>
      </AnimatedDisclosure>
    </TactilePressable>
  );
};

const st = StyleSheet.create({
  card: { position: 'relative', backgroundColor: PAPER.cream, borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#CBB592', borderBottomColor: '#AC926B', paddingHorizontal: 10, paddingVertical: 8, minHeight: 44, justifyContent: 'center', overflow: 'hidden', ...PAPER_SHADOW.sm },
  cardTopRim: { position: 'absolute', top: 0, left: 2, right: 2, height: 1.2, backgroundColor: PAPER_RIM.light },
  cardNew: { backgroundColor: '#FFF9E4', borderWidth: 2, borderBottomWidth: 3.5, borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge, ...PAPER_SHADOW.md },
  cardNewStitch: dashedInset(3, 7, 'rgba(182, 132, 24, 0.45)'),
  cardCompact: { paddingHorizontal: 8, paddingVertical: 6.5 },
  headerRow: { ...ROW_BETWEEN, flexWrap: 'wrap', gap: 5 },
  leftCol: { flexGrow: 1, flexShrink: 1, minWidth: 100, gap: 1.5 },
  titleLine: { ...ROW, gap: 5, minWidth: 0 },
  newPill: { backgroundColor: PAPER.gold, borderRadius: 5, borderWidth: 1, borderColor: PAPER.goldEdge, paddingHorizontal: 5, paddingVertical: 1, flexShrink: 0 },
  newPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: INK, letterSpacing: 0.4 },
  title: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', letterSpacing: 0.1, color: PAPER.ink, flexShrink: 1 },
  metaSub: { ...TABULAR, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, paddingLeft: 20 },
  rightGroup: { ...ROW, gap: 4, flexShrink: 0, maxWidth: '100%' },
  counterPill: { ...ROW, position: 'relative', maxWidth: '100%', paddingHorizontal: 8.5, paddingVertical: 3.5, borderRadius: 7, borderWidth: 1.5, borderBottomWidth: 2.5, overflow: 'hidden', ...PAPER_SHADOW.sm },
  counterPillGold: { backgroundColor: PAPER.gold, borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  counterPillStitch: dashedInset(2, 4.5, 'transparent'),
  counterPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.2, flexShrink: 1 },
  detailWrap: { marginTop: 7, paddingTop: 7, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A8' },
  helperText: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: PAPER.inkMuted },
});

export default ParryPreviewCard;
