/**
 * Shared domain UI cards reused across Adventure Mode AND Starfall Spire.
 *
 * Keeps fighters, skill nodes, armed evolutions, weapon offer rows,
 * foe abilities, and board hazards looking & behaving identically across modes
 * with zero duplicated markup.
 */
import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { WeaponAvatar } from '@/components/weapons';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { sfx } from '@/audio';
import { COLORS } from '@/utils/colors';
import type { CharacterName, Weapon } from '@/types';
import type { LevelHazards, ScalingPassiveId, WeaponEvolutionDef } from '../types';
import { armoryBaseWeapon, weaponLevelSuffix } from '../data/armory';
import { evolutionConditionShort } from '../data/evolutions';
import { getFighter } from '../data/fighters';
import type { FoeDisplay } from '../data/foes';
import { getPassive, getScalingPassive } from '../data/passives';
import { getSkillNode } from '../data/skillTrees';
import { resolveEvolutionLifecycle } from '../ui/evolutionViewModel';
import type { SynergyBeltLink } from '../ui/synergyMeta';
import { INK, TONE } from './ui';

const evoLifecycleSubLabel = (evolution: WeaponEvolutionDef, labTier = 0): string => {
  const lc = resolveEvolutionLifecycle(evolution);
  if (lc === 'permanent') return '∞ Permanent';
  if (lc === 'one_shot') return 'One-Shot';
  const secs = Math.round((evolution.durationMs + Math.max(0, labTier) * 2000) / 1000);
  return `${secs}s`;
};

/** Displays a fighter's innate passive(s) and optional active late-game Passive in a clean list (optionally frameless inside a parent card). */
export const FighterPassivesList: React.FC<{
  fighter: CharacterName;
  scalingPassive?: ScalingPassiveId | null;
  compact?: boolean;
  /** Strip the inner bordered beige box to avoid cards-in-cards inside parent fighter cards. */
  frameless?: boolean;
  /** Optional prefix for per-passive row testIDs (e.g. "camp-passive" → "camp-passive-nine_lives") */
  itemTestIdPrefix?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ fighter, scalingPassive, compact = false, frameless = false, itemTestIdPrefix, testID, style }) => {
  const { openItemFeedback } = useItemFeedback();
  const def = getFighter(fighter);
  const stance = getScalingPassive(scalingPassive);
  return (
    <View
      testID={testID}
      style={[
        frameless ? st.passivesFrameless : st.passivesBox,
        compact && (frameless ? st.passivesFramelessCompact : st.passivesBoxCompact),
        style,
      ]}
    >
      {def.passives.map(pid => {
        const p = getPassive(pid);
        return (
          <View key={pid} testID={itemTestIdPrefix ? `${itemTestIdPrefix}-${pid}` : undefined} style={st.passiveLine}>
            <Icon name={p.icon} size={compact ? 14 : 15} color={INK} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={st.passiveName}>{p.name}</Text>
              <Text style={st.passiveText}>{p.text}</Text>
            </View>
          </View>
        );
      })}
      {stance && (
        <TouchableOpacity
          testID={itemTestIdPrefix ? `${itemTestIdPrefix}-scaling-${stance.id}` : `scaling-passive-row-${stance.id}`}
          onLongPress={() => {
            sfx('confirm');
            openItemFeedback({ targetType: 'passive', targetId: stance.id });
          }}
          delayLongPress={900}
          activeOpacity={0.9}
          style={[st.passiveLine, st.scalingPassiveRow]}
        >
          <Icon name={stance.icon} size={compact ? 14 : 15} color={stance.accent ?? '#7C3AED'} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={st.scalingNameRow}>
              <Text style={st.passiveName}>{stance.name}</Text>
              <Text style={[st.scalingTag, { color: stance.accent ?? '#7C3AED' }]}>PASSIVE</Text>
            </View>
            <Text style={st.passiveText}>{stance.tagline}</Text>
          </View>
        </TouchableOpacity>
      )}
    </View>
  );
};

/** Displays a fighter Skill Tree node (used in drafts, campfires, events, and build inspection). */
export const SkillNodeRow: React.FC<{
  nodeId: string;
  onPress?: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ nodeId, onPress, testID, style }) => {
  const node = getSkillNode(nodeId);
  if (!node) return null;

  const content = (
    <>
      <View style={[st.iconBox, st.skillIconBox]}>
        <Icon name={node.icon} size={22} color={TONE.upside} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.cardTitle}>{node.name}</Text>
        <Text style={st.cardDesc}>{node.text}</Text>
      </View>
    </>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        onPress={onPress}
        activeOpacity={0.85}
        style={[st.skillCard, style]}
      >
        {content}
      </TouchableOpacity>
    );
  }

  return (
    <View testID={testID} style={[st.rowCard, style]}>
      {content}
    </View>
  );
};

/** Compact pill for one equipped per-weapon Evolution (used in LevelPreview & SpireBuildModal). */
export const WeaponEvolutionChip: React.FC<{
  evolution: WeaponEvolutionDef;
  weapon?: Weapon;
  labTier?: number;
  colorblind?: boolean;
  onPress?: () => void;
  testID?: string;
}> = ({ evolution, weapon, labTier = 0, colorblind = false, onPress, testID }) => {
  const { openItemFeedback } = useItemFeedback();
  const owner = weapon ?? armoryBaseWeapon(evolution.weaponId);
  const lifecycleTag = evoLifecycleSubLabel(evolution, labTier);
  const cond = evolutionConditionShort(evolution, colorblind);
  const handleFeedback = () => {
    sfx('confirm');
    openItemFeedback({ targetType: 'evolution', targetId: evolution.id });
  };
  const inner = (
    <>
      {owner ? (
        <WeaponAvatar weapon={owner} size={20} />
      ) : (
        <Icon name={evolution.icon} size={14} color={TONE.evoReady} noShadow />
      )}
      <View style={{ flexShrink: 1, minWidth: 0 }}>
        <Text style={st.evoChipName} numberOfLines={1}>{evolution.name}</Text>
        <Text style={st.evoChipSub} numberOfLines={1}>{cond} · {lifecycleTag}</Text>
      </View>
    </>
  );
  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        onPress={onPress}
        onLongPress={handleFeedback}
        delayLongPress={900}
        activeOpacity={0.85}
        style={st.evoChip}
        accessibilityRole="button"
        accessibilityLabel={`${owner?.name ?? evolution.weaponId} evolution: ${evolution.name}, ${cond}`}
      >
        {inner}
      </TouchableOpacity>
    );
  }
  return (
    <TouchableOpacity
      testID={testID}
      onLongPress={handleFeedback}
      delayLongPress={900}
      activeOpacity={0.92}
      style={st.evoChip}
    >
      {inner}
    </TouchableOpacity>
  );
};

/** Displays a full per-weapon Evolution row (used in LevelPreview, SpireBuildModal & FieldGuide). */
export const WeaponEvolutionRow: React.FC<{
  evolution: WeaponEvolutionDef;
  weapon?: Weapon;
  labTier?: number;
  colorblind?: boolean;
  onPress?: () => void;
  testID?: string;
}> = ({ evolution, weapon, labTier = 0, colorblind = false, onPress, testID }) => {
  const { openItemFeedback } = useItemFeedback();
  const owner = weapon ?? armoryBaseWeapon(evolution.weaponId);
  const lifecycleTag = evoLifecycleSubLabel(evolution, labTier);
  const cond = evolutionConditionShort(evolution, colorblind);
  const handleFeedback = () => {
    sfx('confirm');
    openItemFeedback({ targetType: 'evolution', targetId: evolution.id });
  };
  const body = (
    <>
      <Icon name={evolution.icon} size={18} color={TONE.evoReady} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={st.evoName} numberOfLines={1}>
          {evolution.name}{owner ? ` · ${owner.name}` : ''}
        </Text>
        <Text style={st.evoCondSub} numberOfLines={1}>
          Trigger: {cond} · {lifecycleTag}
        </Text>
        <Text style={st.cardDesc}>{evolution.tagline}</Text>
      </View>
    </>
  );
  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        onPress={onPress}
        onLongPress={handleFeedback}
        delayLongPress={900}
        activeOpacity={0.85}
        style={st.evoRow}
      >
        {body}
      </TouchableOpacity>
    );
  }
  return (
    <TouchableOpacity
      testID={testID}
      onLongPress={handleFeedback}
      delayLongPress={900}
      activeOpacity={0.92}
      style={st.evoRow}
    >
      {body}
    </TouchableOpacity>
  );
};

/** Displays active shared Synergy Graph links across a weapon belt (e.g., Burn ×2, Blast ×3). */
export const SynergySummaryChips: React.FC<{
  links: readonly SynergyBeltLink[];
  emptyText?: string;
  /** Compact frameless inline variant for dark walnut belt headers (no heavy borders). */
  inline?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ links, emptyText, inline = false, testID, style }) => {
  if (links.length === 0) {
    return emptyText ? (
      <Text style={st.cardDesc} testID={testID}>{emptyText}</Text>
    ) : null;
  }
  return (
    <View testID={testID} style={[st.synergyRow, inline && st.synergyRowInline, style]}>
      {links.map(link => (
        <View
          key={link.attr}
          style={
            inline
              ? [st.synergyInlinePill, { backgroundColor: link.meta.paleBg }]
              : [st.synergyBadge, { backgroundColor: link.meta.paleBg, borderColor: link.meta.color }]
          }
        >
          <Icon name={link.meta.icon} size={inline ? 11 : 12} color={link.meta.color} noShadow />
          <Text style={inline ? st.synergyInlineText : st.synergyBadgeText} numberOfLines={1}>
            {link.meta.label} ×{link.count}
          </Text>
        </View>
      ))}
    </View>
  );
};

/** Displays a foe's passive/active combat ability banner (shared by LevelPreview & SpireEncounterPreview). */
export const FoeAbilityCard: React.FC<{
  foe: FoeDisplay;
  showAvatar?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ foe, showAvatar = true, style }) => {
  if (!foe.ability) return null;
  return (
    <View style={[st.abilityBox, style]}>
      {showAvatar ? (
        <EnemyAvatar enemy={foe} size={26} mood="menacing" lightweight />
      ) : (
        <Icon name="lorc/crossed-swords" size={14} color="#991B1B" noShadow />
      )}
      <Text style={st.abilityText}>
        <Text style={st.abilityLabel}>{foe.name}&apos;s Trick: </Text>
        {foe.ability}
      </Text>
    </View>
  );
};

/** Displays board hazard notices (Time Bombs & Snares) as calm tap-to-peek modifier rows. */
export const HazardNotices: React.FC<{
  hazards: LevelHazards;
  testID?: string;
  defaultExpanded?: boolean;
}> = ({ hazards, testID = 'preview-hazards', defaultExpanded = false }) => {
  const [bombsOpen, setBombsOpen] = useState(defaultExpanded);
  const [snaresOpen, setSnaresOpen] = useState(defaultExpanded);
  if (!hazards.timeBombs && !hazards.snares) return null;
  return (
    <View style={{ gap: 6 }} testID={testID}>
      {hazards.timeBombs && (
        <TouchableOpacity
          onPress={() => {
            sfx('click');
            setBombsOpen(v => !v);
          }}
          activeOpacity={0.82}
          hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
          accessibilityRole="button"
          accessibilityState={{ expanded: bombsOpen }}
          accessibilityLabel={`Time Bombs, ${hazards.timeBombs.seconds} seconds, minus 1 heart or plus 24 clutch bonus. Tap to ${bombsOpen ? 'hide' : 'show'} details`}
          style={st.modifierRow}
        >
          <View style={st.modifierHead}>
            <View style={st.modifierLeft}>
              <Icon name="lorc/time-bomb" size={14} color="#B45309" noShadow />
              <Text style={st.modifierTitle} numberOfLines={1}>Time Bombs</Text>
              <Text style={st.modifierMeta} numberOfLines={1}>· {hazards.timeBombs.seconds}s</Text>
            </View>
            <View style={st.modifierRight}>
              <View style={st.hazardStatChip}>
                <Text style={st.hazardStatChipText} numberOfLines={1}>−1♥ / +24</Text>
              </View>
              <Text style={st.modifierChevron} importantForAccessibility="no">
                {bombsOpen ? '▴' : '▾'}
              </Text>
            </View>
          </View>
          {bombsOpen && (
            <View style={st.modifierDetailWrap}>
              <Text style={st.modifierDetailText}>
                Match ticking cards before 0s (−1♥). Defuse under 8s (+14) or 5s (+24) for bonus damage!
              </Text>
            </View>
          )}
        </TouchableOpacity>
      )}
      {hazards.snares && (
        <TouchableOpacity
          onPress={() => {
            sfx('click');
            setSnaresOpen(v => !v);
          }}
          activeOpacity={0.82}
          hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
          accessibilityRole="button"
          accessibilityState={{ expanded: snaresOpen }}
          accessibilityLabel={`Snares, match arrow target for plus 8 bonus damage. Tap to ${snaresOpen ? 'hide' : 'show'} details`}
          style={st.modifierRow}
        >
          <View style={st.modifierHead}>
            <View style={st.modifierLeft}>
              <Icon name="lorc/wolf-trap" size={14} color="#B45309" noShadow />
              <Text style={st.modifierTitle} numberOfLines={1}>Snares</Text>
              <Text style={st.modifierMeta} numberOfLines={1}>· Match arrow</Text>
            </View>
            <View style={st.modifierRight}>
              <View style={st.hazardStatChip}>
                <Text style={st.hazardStatChipText} numberOfLines={1}>+8</Text>
              </View>
              <Text style={st.modifierChevron} importantForAccessibility="no">
                {snaresOpen ? '▴' : '▾'}
              </Text>
            </View>
          </View>
          {snaresOpen && (
            <View style={st.modifierDetailWrap}>
              <Text style={st.modifierDetailText}>
                Avoid snared cards (−1♥); match the card its arrow points at to disarm it for +8 bonus damage.
              </Text>
            </View>
          )}
        </TouchableOpacity>
      )}
    </View>
  );
};

/** Displays Shading Surge rule notice as a calm tap-to-peek modifier row. */
export const ShadingSurgeNotice: React.FC<{
  defaultExpanded?: boolean;
  testID?: string;
}> = ({ defaultExpanded = false, testID = 'preview-shading-surge' }) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  return (
    <TouchableOpacity
      testID={testID}
      onPress={() => {
        sfx('click');
        setExpanded(v => !v);
      }}
      activeOpacity={0.82}
      hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
      accessibilityRole="button"
      accessibilityState={{ expanded }}
      accessibilityLabel={`Shading Surge every 45 seconds, plus 12 and times 1.8 damage. Tap to ${expanded ? 'hide' : 'show'} details`}
      style={st.modifierRow}
    >
      <View style={st.modifierHead}>
        <View style={st.modifierLeft}>
          <Icon name="lorc/stone-block" size={14} color={TONE.surge} noShadow />
          <Text style={st.modifierTitle} numberOfLines={1}>Shading Surge</Text>
          <Text style={st.modifierMeta} numberOfLines={1}>· 45s</Text>
        </View>
        <View style={st.modifierRight}>
          <View style={st.surgeStatChip}>
            <Text style={st.surgeStatChipText} numberOfLines={1}>+12 · ×1.8</Text>
          </View>
          <Text style={st.modifierChevron} importantForAccessibility="no">
            {expanded ? '▴' : '▾'}
          </Text>
        </View>
      </View>
      {expanded && (
        <View style={st.modifierDetailWrap}>
          <Text style={st.modifierDetailText}>
            Card shading (solid, striped, or open) turns on for 15s every 45s — every Match deals +12 damage and ×1.8!
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
};

export interface OfferBadge {
  text: string;
  bg: string;
  fg?: string;
  icon?: IconName;
}

/**
 * Shared weapon offer / pick / shop / forge row used across Adventure Mode's
 * in-fight Level-Up picks AND Starfall Spire's Drafts, Shops,
 * Campfire Forging, Vaults, and Events.
 */
export const WeaponOfferRow: React.FC<{
  weapon: Weapon;
  level?: number;
  subtitle?: string;
  badges?: OfferBadge[];
  focused?: boolean;
  dimmed?: boolean;
  right?: React.ReactNode;
  triggerKey?: number;
  onPress?: () => void;
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}> = ({
  weapon,
  level = 1,
  subtitle,
  badges,
  focused = false,
  dimmed = false,
  right,
  triggerKey,
  onPress,
  disabled,
  testID,
  style,
}) => {
  const { openItemFeedback } = useItemFeedback();
  const handleFeedback = () => {
    sfx('confirm');
    openItemFeedback({ targetType: 'weapon', targetId: weapon.id });
  };
  const label = `${weapon.name}${weaponLevelSuffix(level)}`;
  const inner = (
    <>
      <View style={st.iconBox}>
        <WeaponAvatar weapon={weapon} size={30} triggerKey={triggerKey} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={st.nameRow}>
          <Text style={st.cardTitle} numberOfLines={1}>{label}</Text>
          {badges?.map((b, i) => (
            <View key={i} style={[st.badge, { backgroundColor: b.bg }]}>
              {b.icon && (
                <Icon
                  name={b.icon}
                  size={10}
                  color={b.fg ?? COLORS.canvasWhite}
                  noShadow
                />
              )}
              <Text style={[st.badgeText, b.fg ? { color: b.fg } : null]}>{b.text}</Text>
            </View>
          ))}
        </View>
        <Text style={st.cardDesc}>{subtitle ?? weapon.shortDescription}</Text>
      </View>
    </>
  );

  if (right) {
    return (
      <View style={[st.weaponRow, focused && st.weaponRowFocused, dimmed && { opacity: 0.45 }, style]}>
        {onPress ? (
          <TouchableOpacity
            testID={testID}
            disabled={disabled}
            onPress={onPress}
            onLongPress={handleFeedback}
            delayLongPress={900}
            activeOpacity={0.85}
            style={st.weaponLeft}
          >
            {inner}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onLongPress={handleFeedback}
            delayLongPress={900}
            activeOpacity={0.92}
            style={st.weaponLeft}
          >
            {inner}
          </TouchableOpacity>
        )}
        {right}
      </View>
    );
  }

  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        disabled={disabled}
        onPress={onPress}
        onLongPress={handleFeedback}
        delayLongPress={900}
        activeOpacity={0.85}
        style={[st.weaponRow, focused && st.weaponRowFocused, dimmed && { opacity: 0.45 }, style]}
      >
        {inner}
      </TouchableOpacity>
    );
  }

  return (
    <TouchableOpacity
      testID={testID}
      onLongPress={handleFeedback}
      delayLongPress={900}
      activeOpacity={0.92}
      style={[st.weaponRow, focused && st.weaponRowFocused, dimmed && { opacity: 0.45 }, style]}
    >
      {inner}
    </TouchableOpacity>
  );
};

/** Compact weapon pill/chip (used in Build Inspector, Forge pickers, and Arsenal summaries). */
export const WeaponChip: React.FC<{
  weapon: Weapon;
  level?: number;
  label?: string;
  active?: boolean;
  onPress?: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ weapon, level = 1, label, active = false, onPress, testID, style }) => {
  const { openItemFeedback } = useItemFeedback();
  const handleFeedback = () => {
    sfx('confirm');
    openItemFeedback({ targetType: 'weapon', targetId: weapon.id });
  };
  const text = label ?? `${weapon.name}${weaponLevelSuffix(level)}`;
  const body = (
    <>
      <WeaponAvatar weapon={weapon} size={22} />
      <Text style={st.weaponChipText} numberOfLines={1}>{text}</Text>
    </>
  );
  if (onPress) {
    return (
      <TouchableOpacity
        testID={testID}
        onPress={onPress}
        onLongPress={handleFeedback}
        delayLongPress={900}
        activeOpacity={0.8}
        style={[st.weaponChip, active && st.weaponChipActive, style]}
      >
        {body}
      </TouchableOpacity>
    );
  }
  return (
    <TouchableOpacity
      testID={testID}
      onLongPress={handleFeedback}
      delayLongPress={900}
      activeOpacity={0.92}
      style={[st.weaponChip, active && st.weaponChipActive, style]}
    >
      {body}
    </TouchableOpacity>
  );
};

/** Compact icon + label upgrade row (used by Workshop / Bazaar upgrades). */
export const UpgradeOfferRow: React.FC<{
  icon: IconName;
  name: string;
  description: string;
  right?: React.ReactNode;
  dimmed?: boolean;
  style?: StyleProp<ViewStyle>;
}> = ({ icon, name, description, right, dimmed, style }) => (
  <View style={[st.weaponRow, dimmed && { opacity: 0.45 }, style]}>
    <View style={st.weaponLeft}>
      <View style={st.iconBox}>
        <Icon name={icon} size={22} color={INK} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={st.cardTitle}>{name}</Text>
        <Text style={st.cardDesc}>{description}</Text>
      </View>
    </View>
    {right}
  </View>
);

const st = StyleSheet.create({
  bold: { fontWeight: '900' },
  passivesBox: { backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1.5, borderColor: '#D6CFC4', padding: 8, gap: 6 },
  passivesBoxCompact: { padding: 8, gap: 5 },
  passivesFrameless: { borderTopWidth: 1, borderTopColor: '#EAE3D8', paddingTop: 8, gap: 6 },
  passivesFramelessCompact: { borderTopWidth: 1, borderTopColor: '#EAE3D8', paddingTop: 6, gap: 5 },
  passiveLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  scalingPassiveRow: { borderTopWidth: 1, borderTopColor: '#D6CFC4', paddingTop: 6, marginTop: 2 },
  scalingNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  scalingTag: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  passiveName: { fontSize: 12, fontWeight: '900', color: INK },
  passiveText: { fontSize: 12, lineHeight: 16, color: INK, opacity: 0.88 },

  rowCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 2, borderColor: INK, padding: 10 },
  rowInteractive: { borderBottomWidth: 4 },
  iconBox: { width: 42, height: 42, borderRadius: 8, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { flexShrink: 1, fontSize: 13.5, fontWeight: '900', color: INK },
  cardDesc: { fontSize: 12, color: INK, opacity: 0.85, lineHeight: 16 },

  skillCard: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, borderWidth: 2, borderBottomWidth: 4, borderColor: TONE.upside, backgroundColor: '#F0FDFA', padding: 10 },
  skillIconBox: { backgroundColor: '#CCFBF1', borderColor: TONE.upside },

  evoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: TONE.coinPale, borderRadius: 8, borderWidth: 1.5, borderColor: TONE.evoReady, padding: 8 },
  evoName: { flexShrink: 1, fontSize: 12.5, fontWeight: '900', color: INK },
  evoCondSub: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#5B21B6' },
  evoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FAF5FF',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    paddingHorizontal: 7,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  evoChipName: { flexShrink: 1, fontSize: 11.5, fontWeight: '900', color: INK },
  evoChipSub: { flexShrink: 1, fontSize: 11, fontWeight: '700', color: '#5B21B6' },
  synergyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  synergyRowInline: { gap: 4, alignItems: 'center' },
  synergyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  synergyBadgeText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK },
  synergyInlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  synergyInlineText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },

  abilityBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD2',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  abilityLabel: { fontWeight: '900', color: '#991B1B' },
  abilityText: { flex: 1, flexShrink: 1, fontSize: 12, color: INK, lineHeight: 16.5 },
  modifierRow: {
    backgroundColor: '#FAF7F2',
    borderWidth: 1,
    borderColor: '#E5DDD2',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 36,
    justifyContent: 'center',
  },
  modifierHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  modifierLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modifierTitle: {
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  modifierMeta: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#6B6258',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  modifierRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  hazardStatChip: {
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  hazardStatChipText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#92400E',
    fontVariant: ['tabular-nums'],
  },
  surgeStatChip: {
    backgroundColor: '#FDF2F8',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  surgeStatChipText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#9D174D',
    fontVariant: ['tabular-nums'],
  },
  modifierChevron: {
    fontSize: 11,
    fontWeight: '900',
    color: '#78716C',
  },
  modifierDetailWrap: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#EAE2D6',
  },
  modifierDetailText: {
    fontSize: 12,
    lineHeight: 16.5,
    fontWeight: '600',
    color: '#57534E',
  },

  weaponRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 2, borderColor: '#D6CFC4', padding: 8 },
  weaponRowFocused: { borderColor: INK, backgroundColor: TONE.selected },
  weaponLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1.5 },
  badgeText: { fontSize: 8.5, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  weaponChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: COLORS.paperBeige, borderWidth: 2, borderColor: '#C9C2B8', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, maxWidth: '100%' },
  weaponChipActive: { backgroundColor: TONE.selected, borderColor: INK },
  weaponChipText: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: INK },
});
