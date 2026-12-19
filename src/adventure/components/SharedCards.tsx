/**
 * Shared domain UI cards reused across Adventure Mode AND Starfall Spire.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { CraftIcon, PaperTextureLayer, TornBanner, type CraftIconName } from '@/components/papercraft';
import { PassiveArtIcon, WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { sfx } from '@/audio';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { CharacterName, Weapon } from '@/types';
import type { LevelHazards, WeaponEvolutionDef } from '../types';
import { armoryBaseWeapon, weaponLevelSuffix } from '../data/armory';
import { evolutionConditionShort } from '../data/evolutions';
import { getFighter } from '../data/fighters';
import type { FoeDisplay } from '../data/foes';
import { getPassive } from '../data/passives';
import { weaponSummary } from '../data/weaponSummaries';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import type { SynergyBeltLink } from '../ui/synergyMeta';
import { CENTER, FLEX_MIN, ROW, ROW_BETWEEN, RotatingCaret, TABULAR, paperPill, paperShadowBox, solidSynergyBorder, solidSynergyFill } from './armoryHudShared';
import { AnimatedDisclosure, INK, TONE, TactilePressable } from './ui';

/** Maps common monochrome IconNames onto cohesive cel-shaded CraftIcons. */
export const ICON_TO_CRAFT_ICON: Readonly<Partial<Record<IconName, CraftIconName>>> = {
  'lorc/cat': 'paw', 'lorc/fist': 'fist', 'lorc/fireball': 'flame', 'lorc/flame-spin': 'flame',
  'lorc/turtle-shell': 'shield', 'lorc/checked-shield': 'shield', 'lorc/hourglass': 'stopwatch',
  'lorc/stopwatch': 'stopwatch', 'delapouite/speedometer': 'stopwatch', 'lorc/rainbow-star': 'sparkles',
  'delapouite/sparkles': 'sparkles', 'lorc/crystal-shine': 'sparkles', 'lorc/drama-masks': 'jester',
  'lorc/crown': 'crown', 'lorc/shining-heart': 'heart', 'lorc/archery-target': 'target',
  'lorc/padlock': 'lock', 'lorc/linked-rings': 'chain-link', 'lorc/two-shadows': 'people',
  'lorc/campfire': 'campfire', 'lorc/light-bulb': 'lightbulb', 'lorc/open-book': 'book',
  'lorc/gems': 'briefcase', 'lorc/gear-hammer': 'gear', 'lorc/crossed-swords': 'swords',
  'lorc/flat-star': 'star', 'lorc/trophy': 'trophy', 'delapouite/sound-on': 'speaker',
};

export const PassiveCraftIcon: React.FC<{ icon: IconName; size: number; color?: string }> = ({ icon, size, color = INK }) => (
  <Icon name={icon} size={Math.round(size + 2)} color={color} noShadow />
);

const evoLifecycleSubLabel = (evolution: WeaponEvolutionDef, labTier = 0): string => {
  const lc = resolveEvolutionLifecycle(evolution);
  if (lc === 'permanent') return '∞ Permanent';
  if (lc === 'one_shot') return 'One-Shot';
  return `${Math.round((evolution.durationMs + Math.max(0, labTier) * 2000) / 1000)}s`;
};

const useItemLongPress = (targetType: 'evolution' | 'weapon', targetId: string) => {
  const { openItemFeedback } = useItemFeedback();
  if (!__DEV__) return undefined;
  return () => { sfx('confirm'); openItemFeedback({ targetType, targetId }); };
};

export const FighterPassivesList: React.FC<{
  fighter: CharacterName; compact?: boolean; frameless?: boolean;
  itemTestIdPrefix?: string; testID?: string; style?: StyleProp<ViewStyle>;
}> = ({ fighter, compact = false, frameless = false, itemTestIdPrefix, testID, style }) => {
  const def = getFighter(fighter);
  const textScale = useTextScale();
  return (
    <View testID={testID} style={[frameless ? st.passivesFrameless : st.passivesBox, compact && (frameless ? st.passivesFramelessCompact : st.passivesBoxCompact), style]}>
      {def.passives.map(pid => {
        const p = getPassive(pid);
        return (
          <View key={pid} testID={itemTestIdPrefix ? `${itemTestIdPrefix}-${pid}` : undefined} style={st.passiveLine}>
            <PassiveArtIcon passiveId={pid} fallbackIcon={p.icon} size={compact ? 26 : 34} color={INK} />
            <View style={FLEX_MIN}>
              <Text style={[st.passiveName, { fontSize: scaleText(12.5, textScale) }]}>{p.name}</Text>
              <Text style={[st.passiveText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(16.5, textScale)) }]}>{p.text}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
};

export const WeaponEvolutionChip: React.FC<{
  evolution: WeaponEvolutionDef; weapon?: Weapon; labTier?: number;
  colorblind?: boolean; onPress?: () => void; testID?: string;
}> = ({ evolution, weapon, labTier = 0, colorblind = false, onPress, testID }) => {
  const handleFeedback = useItemLongPress('evolution', evolution.id);
  const textScale = useTextScale();
  const owner = weapon ?? armoryBaseWeapon(evolution.weaponId);
  const cond = evolutionConditionShort(evolution, colorblind);
  return (
    <TactilePressable
      testID={testID}
      onPress={onPress}
      onLongPress={handleFeedback}
      delayLongPress={900}
      translateY={BTN_PRESS.smallTranslateY}
      style={st.evoChip}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? `${owner?.name ?? evolution.weaponId} evolution: ${evolution.name}, ${cond}` : undefined}
    >
      {owner ? <WeaponArtIcon weaponId={owner.id} fallbackIcon={owner.icon} size={26} /> : <CraftIcon name="sparkles" size={16} />}
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Text style={[st.evoChipName, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{evolution.name}</Text>
        <Text style={[st.evoChipSub, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{cond} · {evoLifecycleSubLabel(evolution, labTier)}</Text>
      </View>
    </TactilePressable>
  );
};

export const WeaponEvolutionRow: React.FC<{
  evolution: WeaponEvolutionDef; weapon?: Weapon; labTier?: number;
  colorblind?: boolean; onPress?: () => void; testID?: string;
}> = ({ evolution, weapon, labTier = 0, colorblind = false, onPress, testID }) => {
  const handleFeedback = useItemLongPress('evolution', evolution.id);
  const textScale = useTextScale();
  const owner = weapon ?? armoryBaseWeapon(evolution.weaponId);
  return (
    <TactilePressable testID={testID} onPress={onPress} onLongPress={handleFeedback} delayLongPress={900} translateY={BTN_PRESS.smallTranslateY} style={st.evoRow}>
      <PaperTextureLayer tone="cream" opacity={0.32} blendMode="multiply" borderRadius={9} />
      <PassiveCraftIcon icon={evolution.icon} size={18} color={TONE.evoReady} />
      <View style={[FLEX_MIN, { gap: 1 }]}>
        <Text style={[st.evoName, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{evolution.name}{owner ? ` · ${owner.name}` : ''}</Text>
        <Text style={[st.evoCondSub, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>Trigger: {evolutionConditionShort(evolution, colorblind)} · {evoLifecycleSubLabel(evolution, labTier)}</Text>
        <Text style={[st.cardDesc, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(16.5, textScale)) }]}>{evolution.summary}</Text>
      </View>
    </TactilePressable>
  );
};

export const SynergySummaryChips: React.FC<{
  links: readonly SynergyBeltLink[]; emptyText?: string; inline?: boolean; testID?: string; style?: StyleProp<ViewStyle>;
}> = ({ links, emptyText, inline = false, testID, style }) => {
  if (links.length === 0) return emptyText ? <Text style={st.cardDesc} testID={testID}>{emptyText}</Text> : null;
  return (
    <View testID={testID} style={[st.synergyRow, inline && st.synergyRowInline, style]}>
      {links.map(link => (
        <View
          key={link.attr}
          style={inline
            ? [st.synergyInlinePill, { backgroundColor: link.meta.paleBg }]
            : [st.synergyBadge, { backgroundColor: solidSynergyFill(link.attr, link.meta.color), borderColor: solidSynergyBorder(link.attr, link.meta.color) }]}
        >
          <Icon name={link.meta.icon} size={inline ? 11 : 12} color={inline ? link.meta.color : '#FFFFFF'} noShadow />
          <Text style={inline ? st.synergyInlineText : st.synergyBadgeText} numberOfLines={1}>{link.meta.label} ×{link.count}</Text>
        </View>
      ))}
    </View>
  );
};

export const FoeAbilityCard: React.FC<{ foe: FoeDisplay; showAvatar?: boolean; style?: StyleProp<ViewStyle> }> = ({ foe, showAvatar = true, style }) => {
  const textScale = useTextScale();
  if (!foe.ability) return null;
  return (
    <TornBanner tone="rose" tape="cream" tapePosition="sides" style={style} contentStyle={st.abilityBannerContent}>
      {showAvatar ? (
        <EnemyAvatar enemy={foe} size={30} mood="menacing" variant="closeup" showStandeeBase={false} animate={false} lightweight />
      ) : (
        <CraftIcon name="swords" size={18} />
      )}
      <Text style={[st.abilityText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(16.5, textScale)) }]}>
        <Text style={st.abilityLabel}>{foe.name}&apos;s Trick: </Text>
        {foe.ability}
      </Text>
    </TornBanner>
  );
};

const MODIFIER_HIT_SLOP = { top: 4, bottom: 4, left: 0, right: 0 };

const ExpandableModifierRow: React.FC<{
  testID?: string; icon: CraftIconName; title: string; meta: string; stat: string;
  detail: string; a11yPrefix: string; tone?: 'hazard' | 'surge'; defaultExpanded?: boolean;
}> = ({ testID, icon, title, meta, stat, detail, a11yPrefix, tone = 'hazard', defaultExpanded = false }) => {
  const [open, setOpen] = useState(defaultExpanded);
  const textScale = useTextScale();
  return (
    <TactilePressable
      testID={testID}
      onPress={() => { sfx('click'); setOpen(v => !v); }}
      translateY={BTN_PRESS.smallTranslateY}
      hitSlop={MODIFIER_HIT_SLOP}
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      accessibilityLabel={`${a11yPrefix}. Tap to ${open ? 'hide' : 'show'} details`}
      style={st.modifierRow}
    >
      <View style={st.modifierHead}>
        <View style={st.modifierLeft}>
          <CraftIcon name={icon} size={16} />
          <Text style={[st.modifierTitle, { fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{title}</Text>
          <Text style={[st.modifierMeta, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{meta}</Text>
        </View>
        <View style={st.modifierRight}>
          <View style={tone === 'surge' ? st.surgeStatChip : st.hazardStatChip}>
            <Text style={[tone === 'surge' ? st.surgeStatChipText : st.hazardStatChipText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{stat}</Text>
          </View>
          <RotatingCaret open={open} size={11} color={PAPER.inkMuted} />
        </View>
      </View>
      <AnimatedDisclosure visible={open} travelY={6}>
        <View style={st.modifierDetailWrap}><Text style={[st.modifierDetailText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(16.5, textScale)) }]}>{detail}</Text></View>
      </AnimatedDisclosure>
    </TactilePressable>
  );
};

export const HazardNotices: React.FC<{ hazards: LevelHazards; testID?: string; defaultExpanded?: boolean }> = ({
  hazards, testID = 'preview-hazards', defaultExpanded = false,
}) => {
  if (!hazards.timeBombs && !hazards.snares) return null;
  return (
    <View style={{ gap: 6 }} testID={testID}>
      {hazards.timeBombs && (
        <ExpandableModifierRow
          icon="stopwatch" title="Time Bombs" meta={`· ${hazards.timeBombs.seconds}s`} stat="−1♥ / +24"
          detail="Match ticking cards before 0s (−1♥). Defuse under 8s (+14) or 5s (+24) for bonus damage!"
          a11yPrefix={`Time Bombs, ${hazards.timeBombs.seconds} seconds, minus 1 heart or plus 24 clutch bonus`}
          defaultExpanded={defaultExpanded}
        />
      )}
      {hazards.snares && (
        <ExpandableModifierRow
          icon="target" title="Snares" meta="· Match arrow" stat="+8"
          detail="Avoid snared cards (−1♥); match the card its arrow points at to disarm it for +8 bonus damage."
          a11yPrefix="Snares, match arrow target for plus 8 bonus damage"
          defaultExpanded={defaultExpanded}
        />
      )}
    </View>
  );
};

export const ShadingSurgeNotice: React.FC<{ defaultExpanded?: boolean; testID?: string }> = ({
  defaultExpanded = false, testID = 'preview-shading-surge',
}) => (
  <ExpandableModifierRow
    testID={testID} icon="shapes-trio" title="Trait Surge" meta="· 45s" stat="+1 Trait · up to ×5" tone="surge"
    detail="An extra card trait (like solid, striped, or open shading) turns on for 22s every 45s — adding the 4th trait leaps every Match by ×5!"
    a11yPrefix="Trait Surge every 45 seconds, plus 1 trait and up to times 5 damage"
    defaultExpanded={defaultExpanded}
  />
);

export interface OfferBadge { text: string; bg: string; fg?: string; icon?: IconName; }

export const WeaponOfferRow: React.FC<{
  weapon: Weapon; level?: number; subtitle?: string; badges?: OfferBadge[]; focused?: boolean;
  dimmed?: boolean; right?: React.ReactNode; triggerKey?: number;
  onPress?: () => void; disabled?: boolean; testID?: string; style?: StyleProp<ViewStyle>;
}> = ({ weapon, level = 1, subtitle, badges, focused = false, dimmed = false, right, onPress, disabled, testID, style }) => {
  const handleFeedback = useItemLongPress('weapon', weapon.id);
  const textScale = useTextScale();
  const inner = (
    <>
      <PaperTextureLayer tone="cream" opacity={0.36} blendMode="multiply" borderRadius={10} />
      <View style={st.iconBox}><WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={38} /></View>
      <View style={[FLEX_MIN, { gap: 2 }]}>
        <View style={st.nameRow}>
          <Text style={[st.cardTitle, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{`${weapon.name}${weaponLevelSuffix(level)}`}</Text>
          {badges?.map((b, i) => (
            <View key={i} style={[st.badge, { backgroundColor: b.bg }]}>
              {b.icon && <Icon name={b.icon} size={10} color={b.fg ?? COLORS.canvasWhite} noShadow />}
              <Text style={[st.badgeText, b.fg ? { color: b.fg } : null, { fontSize: scaleText(11, textScale) }]}>{b.text}</Text>
            </View>
          ))}
        </View>
        <Text style={[st.cardDesc, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(16.5, textScale)) }]}>{subtitle ?? weaponSummary(weapon)}</Text>
      </View>
    </>
  );
  const rowStyle = [st.weaponRow, focused && st.weaponRowFocused, dimmed && { opacity: 0.45 }, style];
  if (right) {
    return (
      <View style={rowStyle}>
        <TactilePressable testID={onPress ? testID : undefined} disabled={onPress ? disabled : undefined} onPress={onPress} onLongPress={handleFeedback} delayLongPress={900} translateY={BTN_PRESS.smallTranslateY} style={st.weaponLeft}>
          {inner}
        </TactilePressable>
        {right}
      </View>
    );
  }
  return (
    <TactilePressable testID={testID} disabled={onPress ? disabled : undefined} onPress={onPress} onLongPress={handleFeedback} delayLongPress={900} translateY={BTN_PRESS.smallTranslateY} style={rowStyle}>
      {inner}
    </TactilePressable>
  );
};

export const WeaponChip: React.FC<{
  weapon: Weapon; level?: number; label?: string; active?: boolean;
  onPress?: () => void; testID?: string; style?: StyleProp<ViewStyle>;
}> = ({ weapon, level = 1, label, active = false, onPress, testID, style }) => {
  const handleFeedback = useItemLongPress('weapon', weapon.id);
  const textScale = useTextScale();
  return (
    <TactilePressable testID={testID} onPress={onPress} onLongPress={handleFeedback} delayLongPress={900} translateY={BTN_PRESS.smallTranslateY} style={[st.weaponChip, active && st.weaponChipActive, style]}>
      <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={8} />
      <WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={24} />
      <Text style={[st.weaponChipText, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{label ?? `${weapon.name}${weaponLevelSuffix(level)}`}</Text>
    </TactilePressable>
  );
};

export const UpgradeOfferRow: React.FC<{
  icon: IconName; name: string; description: string; right?: React.ReactNode; dimmed?: boolean; style?: StyleProp<ViewStyle>;
}> = ({ icon, name, description, right, dimmed, style }) => {
  const textScale = useTextScale();
  return (
    <View style={[st.weaponRow, dimmed && { opacity: 0.45 }, style]}>
      <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={10} />
      <View style={st.weaponLeft}>
        <View style={st.iconBox}><PassiveCraftIcon icon={icon} size={22} color={INK} /></View>
        <View style={FLEX_MIN}>
          <Text style={[st.cardTitle, { fontSize: scaleText(13.5, textScale) }]}>{name}</Text>
          <Text style={[st.cardDesc, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(16.5, textScale)) }]}>{description}</Text>
        </View>
      </View>
      {right}
    </View>
  );
};

const statChip = (bg: string, borderColor: string) => ({ backgroundColor: bg, borderRadius: 999, borderWidth: 1, borderColor, paddingHorizontal: 7, paddingVertical: 2 });
const statChipText = (color: string) => ({ ...TABULAR, flexShrink: 1, fontSize: 11, fontWeight: '900' as const, color });

const st = StyleSheet.create({
  passivesBox: { backgroundColor: PAPER.creamDeep, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#CBB89A', padding: 9, gap: 6 },
  passivesBoxCompact: { padding: 8, gap: 5 },
  passivesFrameless: { borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A8', paddingTop: 8, gap: 6 },
  passivesFramelessCompact: { borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A8', paddingTop: 6, gap: 5 },
  passiveLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  passiveName: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink },
  passiveText: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, color: PAPER.inkMuted },
  iconBox: { ...CENTER, width: 44, height: 44, borderRadius: 10, borderWidth: 1.5, borderColor: '#D2C0A4', backgroundColor: PAPER.creamDeep },
  cardTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.ink },
  cardDesc: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16.5 },
  evoRow: { position: 'relative', flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: '#F5EEFA', borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#9E7AC4', padding: 9 },
  evoName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink },
  evoCondSub: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#5B21B6' },
  evoChip: paperShadowBox(PAPER.cream, '#8E62B8', 9, { ...ROW, gap: 5, paddingHorizontal: 8, paddingVertical: 4, maxWidth: '100%' }),
  evoChipName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink },
  evoChipSub: { flexShrink: 1, fontSize: 11, fontWeight: '700', color: '#5B21B6' },
  synergyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  synergyRowInline: { gap: 4, alignItems: 'center' },
  synergyBadge: paperPill('transparent', 'transparent', { gap: 4, borderBottomWidth: 2, paddingHorizontal: 9, paddingVertical: 3, ...PAPER_SHADOW.sm }),
  synergyBadgeText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  synergyInlinePill: { ...ROW, gap: 3, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 },
  synergyInlineText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  abilityBannerContent: { paddingVertical: 5, paddingHorizontal: 12, gap: 8 },
  abilityLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.crimsonDark },
  abilityText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.ink, lineHeight: 16.5 },
  modifierRow: paperShadowBox(PAPER.cream, '#D8C7AE', 10, { borderWidth: 1.25, borderBottomColor: '#C5B191', paddingHorizontal: 10, paddingVertical: 7, minHeight: 44, justifyContent: 'center' }),
  modifierHead: { ...ROW_BETWEEN, gap: 8 },
  modifierLeft: { ...ROW, ...FLEX_MIN, gap: 6 },
  modifierTitle: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink, flexShrink: 1 },
  modifierMeta: { ...TABULAR, fontSize: 11.5, fontWeight: '700', color: PAPER.inkMuted, flexShrink: 1 },
  modifierRight: { ...ROW, gap: 6, flexShrink: 0 },
  hazardStatChip: statChip('#FDE8B0', PAPER.goldDark),
  hazardStatChipText: statChipText('#7C4B08'),
  surgeStatChip: statChip(PAPER.roseBanner, '#D69E9A'),
  surgeStatChipText: statChipText('#881B43'),
  modifierChevron: { fontSize: 11, fontWeight: '900', color: PAPER.inkMuted },
  modifierDetailWrap: { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D8C7AE' },
  modifierDetailText: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: PAPER.inkMuted },
  weaponRow: paperShadowBox(PAPER.cream, '#D6C4A8', 11, { ...ROW, position: 'relative', gap: 8, borderBottomColor: '#C2AE8E', padding: 8 }),
  weaponRowFocused: { borderColor: PAPER.goldEdge, borderBottomColor: PAPER.goldDark, backgroundColor: '#FFF7DD' },
  weaponLeft: { ...ROW, ...FLEX_MIN, gap: 8 },
  nameRow: { ...ROW, flexWrap: 'wrap', gap: 5 },
  badge: { ...ROW, gap: 3, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1.5 },
  badgeText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.3 },
  weaponChip: paperShadowBox(PAPER.cream, '#CEBC9E', 9, { ...ROW, position: 'relative', gap: 5, paddingHorizontal: 8, paddingVertical: 5, maxWidth: '100%' }),
  weaponChipActive: { backgroundColor: '#FFF5D1', borderColor: PAPER.goldEdge },
  weaponChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink },
});
