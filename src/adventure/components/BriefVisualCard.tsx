/**
 * Visual-first hero card for the pre-battle `Brief` tab.
 * Shows what's new or the core rule in ONE short plain sentence + ONE big unmistakable graphic.
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Circle, Line, Path, Polygon, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { CraftIcon, PaperSurface } from '@/components/papercraft';
import { CARD_PALETTES } from '@/utils/cardColors';
import { COLORS, PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { LevelDef, MechanicDef, ParrySpec } from '../types';
import { isSvgEl } from './armoryHudShared';
import { Btn, INK } from './ui';

export interface BriefVisualCardProps {
  level: LevelDef;
  mech: MechanicDef;
  foeName: string;
  isNew: boolean;
  displayMoves?: number;
  displayTimer?: number;
  displayHearts: number;
  parrySpec?: ParrySpec | null;
  practice?: boolean;
  onMore?: () => void;
  onOpenCamp?: (tab: NonNullable<MechanicDef['camp']>['tab']) => void;
  testID?: string;
}

type VisualKind =
  | 'practice'
  | 'hearts'
  | 'trio_unique'
  | 'trio_number'
  | 'trio_rainbow'
  | 'trio_shading'
  | 'power_cards'
  | 'bomb'
  | 'snare'
  | 'armor'
  | 'counter'
  | 'waves'
  | 'boss'
  | 'timer'
  | 'moves'
  | 'mechanic';

const HAS_SVG = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(Circle) && isSvgEl(Polygon) && isSvgEl(Line);
const CARD_HEX = CARD_PALETTES.standard.light;

const resolveBriefVisual = (p: BriefVisualCardProps): {
  kind: VisualKind;
  headline: string;
  sentence: string;
  badgeText?: string;
} => {
  const { level, mech, foeName, isNew, displayMoves, displayTimer, displayHearts, parrySpec, practice } = p;
  if (practice) {
    return {
      kind: 'practice',
      headline: 'Practice Arena',
      sentence: 'No clock, no losing — test your weapons at your own pace!',
    };
  }

  // Hearts debut (1-2)
  if (mech.id === 'hearts') {
    const heartCount = Math.max(1, displayHearts || 3);
    return {
      kind: 'hearts',
      headline: `${heartCount} Hearts`,
      sentence: isNew ? mech.tagline : `You have ${heartCount} hearts — wrong matches cost 1!`,
    };
  }

  // Core card-trait / match-pattern visuals
  if (mech.id === 'set_rule') {
    return {
      kind: 'trio_unique',
      headline: 'How to Match',
      sentence: mech.tagline,
    };
  }
  if (mech.id === 'attr_number') {
    return {
      kind: 'trio_number',
      headline: 'Numbers: 1, 2, 3',
      sentence: isNew ? mech.tagline : 'Check color, shape, and number — 1, 2, and 3 make a match!',
    };
  }
  if (mech.id === 'all_different') {
    return {
      kind: 'trio_unique',
      headline: 'All Unique Match',
      sentence: isNew ? mech.tagline : 'Three different shapes and three different colors make a match!',
    };
  }
  if (mech.id === 'rainbow') {
    return {
      kind: 'trio_rainbow',
      headline: 'Rainbow Matches',
      sentence: isNew ? mech.tagline : 'Match all three different colors — orange, blue, and pink!',
    };
  }
  if (mech.id === 'attr_shading' || mech.id === 'surge_stack') {
    return {
      kind: 'trio_shading',
      headline: mech.id === 'attr_shading' ? 'Shading Surges' : 'Ride the Surge',
      sentence: isNew ? mech.tagline : 'Solid, striped, and open join during Surges for huge damage!',
    };
  }
  if (mech.id === 'power_cards') {
    return {
      kind: 'power_cards',
      headline: 'Power & Holo Cards',
      sentence: isNew ? mech.tagline : 'Grab glowing Power and Holo cards for big bonus damage!',
    };
  }

  // Hazard visuals
  if (mech.id === 'time_bombs' || mech.id === 'bombs' || mech.id === 'countdown' || mech.id === 'bomb_swarm') {
    const secs = level.rules.hazards?.timeBombs?.seconds;
    return {
      kind: 'bomb',
      headline: mech.title,
      sentence: isNew ? mech.tagline : 'Match the ticking bomb card before its fuse hits zero!',
      badgeText: secs ? `${secs}s` : 'FUSE',
    };
  }
  if (mech.id === 'snares') {
    return {
      kind: 'snare',
      headline: 'Snare Arrows',
      sentence: isNew ? mech.tagline : 'Skip the snared card — match the card its arrow points at!',
    };
  }
  if (mech.id === 'triple_card' || mech.id === 'double_armor') {
    return {
      kind: 'armor',
      headline: mech.title,
      sentence: isNew ? mech.tagline : `Match ${foeName}'s armored card 3 times to crack it open!`,
      badgeText: '3 HITS',
    };
  }

  // Counter / Parry visuals
  if (mech.id === 'set_parry' || mech.id === 'counter_parry') {
    return {
      kind: 'counter',
      headline: mech.title,
      sentence: mech.tagline,
    };
  }

  // Clock debut (2-1)
  if (mech.id === 'timer' && displayTimer) {
    return {
      kind: 'timer',
      headline: `${displayTimer}s Clock`,
      sentence: isNew ? mech.tagline : `Defeat ${foeName} before the ${displayTimer}-second clock runs out!`,
      badgeText: `${displayTimer}s`,
    };
  }

  // Waves / multi-wave encounters
  if (mech.id === 'waves' || mech.id === 'coin_rush') {
    return {
      kind: 'waves',
      headline: `${level.foes.length} Waves`,
      sentence: isNew ? mech.tagline : `Defeat all ${level.foes.length} waves in a row to win!`,
      badgeText: `${level.foes.length} WAVES`,
    };
  }

  // New mechanic spotlight (Weapon Belt, Big Hits, Evolutions, Hints, Overshields, Foe Tricks, Fighter Trials)
  if (isNew) {
    if (level.isBoss) {
      return { kind: 'boss', headline: mech.title, sentence: mech.tagline, badgeText: 'BOSS' };
    }
    return { kind: 'mechanic', headline: mech.title, sentence: mech.tagline };
  }

  // Boss fallback (already-seen mechanic)
  if (level.isBoss) {
    return {
      kind: 'boss',
      headline: `Boss: ${foeName}`,
      sentence: displayMoves
        ? `${displayMoves} moves to topple ${foeName} — let's go!`
        : displayTimer
          ? `Defeat ${foeName} before the ${displayTimer}s clock runs out!`
          : `Defeat ${foeName} to conquer this stage!`,
      badgeText: 'BOSS',
    };
  }

  // Multi-wave fallback
  if (level.foes.length > 1) {
    return {
      kind: 'waves',
      headline: `${level.foes.length} Waves`,
      sentence: displayTimer
        ? `Defeat all ${level.foes.length} waves in ${displayTimer} seconds!`
        : `Defeat all ${level.foes.length} waves to clear the stage!`,
      badgeText: `${level.foes.length} WAVES`,
    };
  }

  // Counter-heavy foe fallback
  if (parrySpec && parrySpec.counter.kind !== 'any') {
    return {
      kind: 'counter',
      headline: 'Watch for Counters',
      sentence: displayTimer
        ? `Watch ${foeName}'s Counter bar and win within ${displayTimer} seconds!`
        : `${displayMoves ?? 10} moves to beat ${foeName} — watch the Counter bar!`,
    };
  }

  // Clean Move-Limited or Timed hero fallback
  if (displayMoves) {
    return {
      kind: 'moves',
      headline: `${displayMoves} Moves`,
      sentence: `${displayMoves} moves to defeat ${foeName} — let's go!`,
      badgeText: `${displayMoves}`,
    };
  }
  if (displayTimer) {
    return {
      kind: 'timer',
      headline: `${displayTimer} Seconds`,
      sentence: `Defeat ${foeName} before the ${displayTimer}s clock runs out!`,
      badgeText: `${displayTimer}s`,
    };
  }

  return {
    kind: 'mechanic',
    headline: mech.title,
    sentence: mech.tagline,
  };
};

const MiniShapeGlyph: React.FC<{
  shape: 'triangle' | 'circle' | 'bolt';
  color: string;
  shading?: 'solid' | 'striped' | 'open';
  size?: number;
}> = ({ shape, color, shading = 'solid', size = 15 }) => {
  if (!HAS_SVG) {
    return <View style={{ width: size * 0.7, height: size * 0.7, borderRadius: shape === 'circle' ? size : 3, backgroundColor: shading === 'open' ? 'transparent' : color, borderWidth: 2, borderColor: color }} />;
  }
  const fill = shading === 'solid' ? color : shading === 'striped' ? `${color}40` : 'none';
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      {shape === 'circle' && (
        <>
          <Circle cx={10} cy={10} r={7.2} fill={fill} stroke={color} strokeWidth={2.2} />
          {shading === 'striped' && (
            <>
              <Line x1={5} y1={8} x2={15} y2={8} stroke={color} strokeWidth={1.6} />
              <Line x1={5} y1={12} x2={15} y2={12} stroke={color} strokeWidth={1.6} />
            </>
          )}
        </>
      )}
      {shape === 'triangle' && (
        <Polygon points="10,2.5 17.5,16.8 2.5,16.8" fill={fill} stroke={color} strokeWidth={2.2} strokeLinejoin="round" />
      )}
      {shape === 'bolt' && (
        <Path d="M 11.8 2 L 5 11.2 H 10.2 L 8.2 18 L 15 8.8 H 9.8 Z" fill={fill} stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
      )}
    </Svg>
  );
};

const MiniTrioVisual: React.FC<{ variant: 'unique' | 'number' | 'rainbow' | 'shading' }> = ({ variant }) => {
  if (variant === 'number') {
    return (
      <View style={st.trioRow} testID="brief-visual-trio-number">
        {[1, 2, 3].map(n => (
          <View key={n} style={st.miniCard}>
            <View style={st.miniCardStack}>
              {Array.from({ length: n }, (_, idx) => (
                <MiniShapeGlyph key={idx} shape="circle" color={CARD_HEX.green} size={n === 3 ? 8 : n === 2 ? 10 : 12} />
              ))}
            </View>
            <Text style={st.miniCardNum}>{n}</Text>
          </View>
        ))}
      </View>
    );
  }
  if (variant === 'shading') {
    const shades: ('solid' | 'striped' | 'open')[] = ['solid', 'striped', 'open'];
    return (
      <View style={st.trioRow} testID="brief-visual-trio-shading">
        {shades.map(sh => (
          <View key={sh} style={st.miniCard}>
            <MiniShapeGlyph shape="circle" color={CARD_HEX.purple} shading={sh} size={18} />
          </View>
        ))}
      </View>
    );
  }
  if (variant === 'rainbow') {
    const colors = [CARD_HEX.red, CARD_HEX.green, CARD_HEX.purple];
    return (
      <View style={st.trioRow} testID="brief-visual-trio-rainbow">
        {colors.map((c, idx) => (
          <View key={idx} style={st.miniCard}>
            <MiniShapeGlyph shape="circle" color={c} size={18} />
          </View>
        ))}
      </View>
    );
  }
  const items: { shape: 'triangle' | 'circle' | 'bolt'; color: string }[] = [
    { shape: 'triangle', color: CARD_HEX.red },
    { shape: 'circle', color: CARD_HEX.green },
    { shape: 'bolt', color: CARD_HEX.purple },
  ];
  return (
    <View style={st.trioRow} testID="brief-visual-trio-unique">
      {items.map((it, idx) => (
        <View key={idx} style={st.miniCard}>
          <MiniShapeGlyph shape={it.shape} color={it.color} size={18} />
        </View>
      ))}
    </View>
  );
};

const BriefHeroGraphic: React.FC<{
  kind: VisualKind;
  mech: MechanicDef;
  displayHearts: number;
  badgeText?: string;
}> = ({ kind, mech, displayHearts, badgeText }) => {
  switch (kind) {
    case 'hearts': {
      const count = Math.min(5, Math.max(1, displayHearts || 3));
      return (
        <View style={[st.graphicStage, st.stageRose]} testID="brief-visual-hearts">
          <View style={st.heartsRow}>
            {Array.from({ length: count }, (_, i) => (
              <CraftIcon key={i} name="heart" size={count > 3 ? 20 : 25} />
            ))}
          </View>
        </View>
      );
    }
    case 'trio_unique':
      return <View style={[st.graphicStage, st.stageWarm]}><MiniTrioVisual variant="unique" /></View>;
    case 'trio_number':
      return <View style={[st.graphicStage, st.stageSky]}><MiniTrioVisual variant="number" /></View>;
    case 'trio_rainbow':
      return <View style={[st.graphicStage, st.stageWarm]}><MiniTrioVisual variant="rainbow" /></View>;
    case 'trio_shading':
      return <View style={[st.graphicStage, st.stageLavender]}><MiniTrioVisual variant="shading" /></View>;
    case 'power_cards':
      return (
        <View style={[st.graphicStage, st.stageGold]} testID="brief-visual-power">
          <View style={st.trioRow}>
            <View style={[st.miniCard, st.powerMiniCard]}>
              <Text style={st.powerMiniLabel}>+5</Text>
            </View>
            <View style={[st.miniCard, st.holoMiniCard]}>
              <CraftIcon name="sparkles" size={16} />
            </View>
          </View>
        </View>
      );
    case 'bomb':
      return (
        <View style={[st.graphicStage, st.stageCrimson]} testID="brief-visual-bomb">
          <Icon name="lorc/time-bomb" size={28} color="#991B1B" noShadow />
          {badgeText ? <View style={st.stagePillCrimson}><Text style={st.stagePillLightText}>{badgeText}</Text></View> : null}
        </View>
      );
    case 'snare':
      return (
        <View style={[st.graphicStage, st.stageGold]} testID="brief-visual-snare">
          <View style={st.snareRow}>
            <Icon name="lorc/wolf-trap" size={22} color="#92400E" noShadow />
            <Icon name="delapouite/plain-arrow" size={15} color={PAPER.tealDark} noShadow />
            <CraftIcon name="check-badge" size={20} />
          </View>
        </View>
      );
    case 'armor':
      return (
        <View style={[st.graphicStage, st.stageSky]} testID="brief-visual-armor">
          <Icon name="lorc/turtle-shell" size={26} color="#1E3A8A" noShadow />
          {badgeText ? <View style={st.stagePillDark}><Text style={st.stagePillLightText}>{badgeText}</Text></View> : null}
        </View>
      );
    case 'counter':
      return (
        <View style={[st.graphicStage, st.stageGold]} testID="brief-visual-counter">
          <CraftIcon name="shield" size={28} />
          <View style={st.stagePillGold}><Text style={st.stagePillInkText}>COUNTER</Text></View>
        </View>
      );
    case 'waves':
      return (
        <View style={[st.graphicStage, st.stageLavender]} testID="brief-visual-waves">
          <CraftIcon name="swords" size={24} />
          {badgeText ? <View style={st.stagePillDark}><Text style={st.stagePillLightText}>{badgeText}</Text></View> : null}
        </View>
      );
    case 'boss':
      return (
        <View style={[st.graphicStage, st.stageCrimson]} testID="brief-visual-boss">
          <CraftIcon name="crown" size={30} />
          <View style={st.stagePillCrimson}><Text style={st.stagePillLightText}>BOSS</Text></View>
        </View>
      );
    case 'timer':
      return (
        <View style={[st.graphicStage, st.stageSky]} testID="brief-visual-timer">
          <CraftIcon name="stopwatch" size={26} />
          {badgeText ? <Text style={st.bigMetricText}>{badgeText}</Text> : null}
        </View>
      );
    case 'moves':
      return (
        <View style={[st.graphicStage, st.stageMint]} testID="brief-visual-moves">
          <Text style={st.bigMetricNumber}>{badgeText}</Text>
          <Text style={st.bigMetricSub}>MOVES</Text>
        </View>
      );
    case 'practice':
      return (
        <View style={[st.graphicStage, st.stageGold]} testID="brief-visual-practice">
          <CraftIcon name="target" size={30} />
        </View>
      );
    default:
      return (
        <View style={[st.graphicStage, st.stageWarm]} testID="brief-visual-mechanic">
          <Icon name={mech.icon} size={30} color={INK} noShadow />
        </View>
      );
  }
};

export const BriefVisualCard: React.FC<BriefVisualCardProps> = (props) => {
  const { mech, isNew, displayHearts, onMore, onOpenCamp, practice, testID = 'preview-lesson' } = props;
  const textScale = useTextScale();
  const resolved = resolveBriefVisual(props);

  return (
    <PaperSurface
      testID={testID}
      tone="cream"
      elevation="none"
      radius={13}
      borderWidth={1.5}
      borderColor={isNew ? PAPER.goldEdge : '#D8C7AE'}
      contentStyle={[st.card, isNew && st.cardNew]}
    >
      <View style={st.row} testID="preview-brief-visual-card">
        <BriefHeroGraphic
          kind={resolved.kind}
          mech={mech}
          displayHearts={displayHearts}
          badgeText={resolved.badgeText}
        />
        <View style={st.textCol}>
          <View style={st.headRow}>
            {isNew && !practice && (
              <View testID="preview-lesson-new-tag" style={st.newPill}>
                <Text style={st.newPillText}>NEW</Text>
              </View>
            )}
            <Text style={[st.headline, { fontSize: scaleText(15, textScale) }]} numberOfLines={1}>
              {resolved.headline}
            </Text>
          </View>
          <Text style={[st.sentence, { fontSize: scaleText(12.5, textScale), lineHeight: scaleText(17, textScale) }]}>
            {resolved.sentence}
          </Text>
          {(!practice && onMore) || (mech.camp && onOpenCamp) ? (
            <View style={st.actionsRow}>
              {!practice && onMore && (
                <TouchableOpacity
                  testID="preview-lesson-more"
                  onPress={onMore}
                  activeOpacity={0.75}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Learn more about ${mech.title}`}
                  style={st.moreLink}
                >
                  <Text style={st.moreLinkText}>{mech.demo?.type === 'set' ? 'See example ›' : 'How it works ›'}</Text>
                </TouchableOpacity>
              )}
              {mech.camp && onOpenCamp && (
                <Btn
                  testID="preview-lesson-camp"
                  small
                  variant="secondary"
                  icon="lorc/campfire"
                  label={mech.camp.label}
                  onPress={() => onOpenCamp(mech.camp!.tab)}
                />
              )}
            </View>
          ) : null}
        </View>
      </View>
    </PaperSurface>
  );
};

const st = StyleSheet.create({
  card: { paddingHorizontal: 11, paddingVertical: 10 },
  cardNew: { backgroundColor: '#FFFBF0' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  graphicStage: {
    width: 92,
    minHeight: 68,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 3,
    flexShrink: 0,
  },
  stageWarm: { backgroundColor: '#FBF1DA', borderColor: '#DCC49C' },
  stageRose: { backgroundColor: '#FEECEE', borderColor: '#E8A5AE' },
  stageSky: { backgroundColor: '#E7F3FC', borderColor: '#A9CBE8' },
  stageMint: { backgroundColor: '#E6F5EC', borderColor: '#9BCDB2' },
  stageLavender: { backgroundColor: '#F2ECFB', borderColor: '#C4B1E1' },
  stageGold: { backgroundColor: '#FEF3CC', borderColor: PAPER.goldEdge },
  stageCrimson: { backgroundColor: '#FDE8E8', borderColor: '#E09B9B' },
  heartsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 2 },
  trioRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  miniCard: {
    width: 24,
    height: 36,
    borderRadius: 5,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.25,
    borderColor: '#CBB89A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  miniCardStack: { alignItems: 'center', justifyContent: 'center', gap: 1 },
  miniCardNum: { fontFamily: DISPLAY_FONT, fontSize: 8.5, fontWeight: '900', color: PAPER.inkMuted, marginTop: 1 },
  powerMiniCard: { width: 32, height: 38, backgroundColor: '#FEF3C7', borderColor: PAPER.goldDark, borderWidth: 1.5 },
  powerMiniLabel: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: '#92400E' },
  holoMiniCard: { width: 32, height: 38, backgroundColor: '#EDE9FE', borderColor: '#7C3AED', borderWidth: 1.5 },
  snareRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  stagePillCrimson: { backgroundColor: '#B91C1C', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  stagePillDark: { backgroundColor: '#3E2F23', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  stagePillGold: { backgroundColor: PAPER.gold, borderRadius: 999, borderWidth: 1, borderColor: PAPER.goldEdge, paddingHorizontal: 6, paddingVertical: 1 },
  stagePillLightText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.5 },
  stagePillInkText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  bigMetricNumber: { fontFamily: DISPLAY_FONT, fontSize: 26, fontWeight: '900', color: '#1B6640', lineHeight: 28, fontVariant: ['tabular-nums'] },
  bigMetricSub: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 1, color: '#276A47' },
  bigMetricText: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: '#1E4A7A', fontVariant: ['tabular-nums'] },
  textCol: { flex: 1, minWidth: 0, gap: 4 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  newPill: { backgroundColor: PAPER.gold, borderRadius: 5, borderWidth: 1, borderColor: PAPER.goldEdge, paddingHorizontal: 6, paddingVertical: 1.5, flexShrink: 0 },
  newPillText: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  headline: { flex: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink },
  sentence: { fontFamily: BODY_FONT, fontWeight: '700', color: PAPER.inkMuted },
  actionsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  moreLink: { paddingVertical: 2 },
  moreLinkText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.teal },
});

export default BriefVisualCard;
