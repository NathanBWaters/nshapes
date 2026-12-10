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
import { CraftIcon, PaperTextureLayer, TornBanner, type CraftIconName } from '@/components/papercraft';
import { PassiveArtIcon, WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { sfx } from '@/audio';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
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
import { EvoRichText } from './EvoRichText';

/** Maps common monochrome IconNames onto cohesive cel-shaded CraftIcons (zero harsh silhouettes). */
export const ICON_TO_CRAFT_ICON: Readonly<Partial<Record<IconName, CraftIconName>>> = {
  'lorc/cat': 'paw',
  'lorc/fist': 'fist',
  'lorc/fireball': 'flame',
  'lorc/flame-spin': 'flame',
  'lorc/turtle-shell': 'shield',
  'lorc/checked-shield': 'shield',
  'lorc/hourglass': 'stopwatch',
  'lorc/stopwatch': 'stopwatch',
  'delapouite/speedometer': 'stopwatch',
  'lorc/rainbow-star': 'sparkles',
  'delapouite/sparkles': 'sparkles',
  'lorc/crystal-shine': 'sparkles',
  'lorc/drama-masks': 'jester',
  'lorc/crown': 'crown',
  'lorc/shining-heart': 'heart',
  'lorc/archery-target': 'target',
  'lorc/padlock': 'lock',
  'lorc/linked-rings': 'chain-link',
  'lorc/two-shadows': 'people',
  'lorc/campfire': 'campfire',
  'lorc/light-bulb': 'lightbulb',
  'lorc/open-book': 'book',
  'lorc/gems': 'briefcase',
  'lorc/gear-hammer': 'gear',
  'lorc/crossed-swords': 'swords',
  'lorc/flat-star': 'star',
  'lorc/trophy': 'trophy',
  'delapouite/sound-on': 'speaker',
};

/** Renders a cel-shaded CraftIcon when available for `icon`, falling back to clean `noShadow` Icon. */
export const PassiveCraftIcon: React.FC<{
  icon: IconName;
  size: number;
  color?: string;
}> = ({ icon, size, color = INK }) => {
  const craftName = ICON_TO_CRAFT_ICON[icon];
  if (craftName) {
    return <CraftIcon name={craftName} size={Math.round(size + 2)} />;
  }
  return <Icon name={icon} size={size} color={color} noShadow />;
};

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
            <PassiveArtIcon passiveId={pid} fallbackIcon={p.icon} size={compact ? 20 : 22} color={INK} />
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
          <PassiveArtIcon
            passiveId={stance.id}
            fallbackIcon={stance.icon}
            size={compact ? 20 : 22}
            color={stance.accent ?? '#7C3AED'}
          />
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
      <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={10} />
      <View style={[st.iconBox, st.skillIconBox]}>
        <PassiveCraftIcon icon={node.icon} size={22} color={TONE.upside} />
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
        <WeaponArtIcon weaponId={owner.id} fallbackIcon={owner.icon} size={26} />
      ) : (
        <CraftIcon name="sparkles" size={16} />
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
      <PaperTextureLayer tone="cream" opacity={0.32} blendMode="multiply" borderRadius={9} />
      <PassiveCraftIcon icon={evolution.icon} size={18} color={TONE.evoReady} />
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <Text style={st.evoName} numberOfLines={1}>
          {evolution.name}{owner ? ` · ${owner.name}` : ''}
        </Text>
        <Text style={st.evoCondSub} numberOfLines={1}>
          Trigger: {cond} · {lifecycleTag}
        </Text>
        <EvoRichText text={evolution.tagline} evoScaling={evolution.evoScaling} style={st.cardDesc} />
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
      {links.map(link => {
        const solidBg = link.attr === 'destruction' ? '#E68448' : link.meta.color;
        const solidBorder = link.attr === 'destruction' ? '#CA6B34' : link.meta.color;
        return (
          <View
            key={link.attr}
            style={
              inline
                ? [st.synergyInlinePill, { backgroundColor: link.meta.paleBg }]
                : [st.synergyBadge, { backgroundColor: solidBg, borderColor: solidBorder }]
            }
          >
            <Icon name={link.meta.icon} size={inline ? 11 : 12} color={inline ? link.meta.color : '#FFFFFF'} noShadow />
            <Text style={inline ? st.synergyInlineText : st.synergyBadgeText} numberOfLines={1}>
              {link.meta.label} ×{link.count}
            </Text>
          </View>
        );
      })}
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
    <TornBanner
      tone="rose"
      tape="cream"
      tapePosition="sides"
      style={style}
      contentStyle={st.abilityBannerContent}
    >
      {showAvatar ? (
        <EnemyAvatar enemy={foe} size={30} mood="menacing" showStandeeBase={false} animate={false} lightweight />
      ) : (
        <CraftIcon name="swords" size={18} />
      )}
      <Text style={st.abilityText}>
        <Text style={st.abilityLabel}>{foe.name}&apos;s Trick: </Text>
        {foe.ability}
      </Text>
    </TornBanner>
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
              <CraftIcon name="stopwatch" size={16} />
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
              <CraftIcon name="target" size={16} />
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
          <CraftIcon name="shapes-trio" size={16} />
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
      <PaperTextureLayer tone="cream" opacity={0.36} blendMode="multiply" borderRadius={10} />
      <View style={st.iconBox}>
        <WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={38} />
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
      <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={8} />
      <WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={24} />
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
    <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={10} />
    <View style={st.weaponLeft}>
      <View style={st.iconBox}>
        <PassiveCraftIcon icon={icon} size={22} color={INK} />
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
  passivesBox: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBB89A',
    padding: 9,
    gap: 6,
  },
  passivesBoxCompact: { padding: 8, gap: 5 },
  passivesFrameless: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#D6C4A8',
    paddingTop: 8,
    gap: 6,
  },
  passivesFramelessCompact: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#D6C4A8',
    paddingTop: 6,
    gap: 5,
  },
  passiveLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  scalingPassiveRow: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#CEBC9E',
    paddingTop: 6,
    marginTop: 2,
  },
  scalingNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  scalingTag: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  passiveName: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink },
  passiveText: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, color: PAPER.inkMuted },

  rowCard: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PAPER.cream,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D6C4A8',
    borderBottomColor: '#C2AE8E',
    padding: 10,
    ...PAPER_SHADOW.sm,
  },
  rowInteractive: { borderBottomWidth: 3.5 },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D2C0A4',
    backgroundColor: PAPER.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.ink },
  cardDesc: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16.5 },

  skillCard: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.teal,
    backgroundColor: '#EAF6F2',
    padding: 10,
    ...PAPER_SHADOW.sm,
  },
  skillIconBox: { backgroundColor: '#D2EFE6', borderColor: PAPER.teal },

  evoRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: '#F5EEFA',
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#9E7AC4',
    padding: 9,
  },
  evoName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink },
  evoCondSub: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#5B21B6' },
  evoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#8E62B8',
    paddingHorizontal: 8,
    paddingVertical: 4,
    maxWidth: '100%',
    ...PAPER_SHADOW.sm,
  },
  evoChipName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink },
  evoChipSub: { flexShrink: 1, fontSize: 11, fontWeight: '700', color: '#5B21B6' },
  synergyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  synergyRowInline: { gap: 4, alignItems: 'center' },
  synergyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2,
    paddingHorizontal: 9,
    paddingVertical: 3,
    ...PAPER_SHADOW.sm,
  },
  synergyBadgeText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  synergyInlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  synergyInlineText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: PAPER.ink },

  abilityBannerContent: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    gap: 8,
  },
  abilityLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.crimsonDark },
  abilityText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.ink, lineHeight: 16.5 },
  modifierRow: {
    backgroundColor: PAPER.cream,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: '#D8C7AE',
    borderBottomColor: '#C5B191',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 38,
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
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
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: PAPER.ink,
    flexShrink: 1,
  },
  modifierMeta: {
    fontSize: 11.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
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
    backgroundColor: '#FDE8B0',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.goldDark,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  hazardStatChipText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#7C4B08',
    fontVariant: ['tabular-nums'],
  },
  surgeStatChip: {
    backgroundColor: PAPER.roseBanner,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D69E9A',
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  surgeStatChipText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#881B43',
    fontVariant: ['tabular-nums'],
  },
  modifierChevron: {
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.inkMuted,
  },
  modifierDetailWrap: {
    marginTop: 6,
    paddingTop: 6,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#D8C7AE',
  },
  modifierDetailText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 16.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
  },

  weaponRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PAPER.cream,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D6C4A8',
    borderBottomColor: '#C2AE8E',
    padding: 8,
    ...PAPER_SHADOW.sm,
  },
  weaponRowFocused: {
    borderColor: PAPER.goldEdge,
    borderBottomColor: PAPER.goldDark,
    backgroundColor: '#FFF7DD',
  },
  weaponLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1.5 },
  badgeText: { fontSize: 8.5, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  weaponChip: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#CEBC9E',
    borderRadius: 9,
    paddingHorizontal: 8,
    paddingVertical: 5,
    maxWidth: '100%',
    ...PAPER_SHADOW.sm,
  },
  weaponChipActive: { backgroundColor: '#FFF5D1', borderColor: PAPER.goldEdge },
  weaponChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink },
});
