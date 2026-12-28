/**
 * How Summit Peak shows every card you can pick, buy, evolve, fuse, craft, or dare (`LabItemCard.tsx`).
 *
 * ONE canonical item card across the entire mode: weapons, relics, 2-way evolutions, unions, craft actions,
 * and Crimson Dares all render through `LabItemCard` + pure Green `+` / Red `−` `LabBullets`.
 * Never draw a second item card. Pass `corner`, `footer`, `tab`, or `compact` for layout variations.
 */
import React, { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { CraftIcon, type CraftIconName, PaperTextureLayer, PassiveArtIcon, WeaponArtIcon } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import type { AttributeName } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_ATTR_MAP, LAB_CRIMSON_DARE_MAP, LAB_RARITY_MAP, LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP } from './catalog';
import { LAB_VOICE_MAP } from './engine';
import { LAB_RELIC_BULLETS, labWeaponBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import type { LabComposedUnion } from './unions';
import type { CrimsonDareDef, LabAttrId, LabBullets as Bullets, LabRarity, LabShopOfferKind } from './types';

export type LabItemKind = LabShopOfferKind;
export type LabCardKind = LabShopOfferKind | 'union';

export interface LabItemInfo {
  id: string; kind: LabCardKind; name: string; icon: IconName; accent: string; rarity: LabRarity;
  /** What it does, for the card (pure Green + / Red − bullets). */
  bullets: Bullets;
  /** A painted picture instead of the plain icon: the items made for one hero have one. */
  artId?: string;
  /** The full rule in one sentence, for the few items whose card leaves a small extra off. */
  fullRule: string;
}

const NO_BULLETS: Bullets = { good: [] };

/** Everything a card needs to know about an item, whichever list it lives in (supports Branch A / B evos). */
export const labItemInfo = (
  kind: LabItemKind,
  id: string,
  evolved = false,
  branch: 'A' | 'B' = 'A'
): LabItemInfo | null => {
  if (kind === 'weapon') {
    const w = LAB_WEAPON_MAP.get(id);
    if (!w) return null;
    const evoBranch = branch === 'B' ? w.evolutionB : w.evolutionA;
    return {
      id,
      kind,
      name: evolved ? evoBranch.name : w.name,
      icon: evolved && evoBranch.icon ? evoBranch.icon : w.icon,
      accent: w.accent,
      rarity: w.rarity,
      bullets: labWeaponBullets(id, evolved, branch) ?? NO_BULLETS,
      fullRule: evolved ? evoBranch.desc : w.summary,
    };
  }
  if (kind === 'craft') {
    const c = LAB_SHOP_CRAFT_MAP.get(id);
    if (!c) return null;
    return labCraftItemInfo({
      id: c.id,
      name: c.name,
      icon: c.icon,
      accent: c.accent,
      goodText: c.goodText,
      badText: c.badText,
      rarity: c.rarity,
    });
  }
  if (kind === 'dare') {
    const d = LAB_CRIMSON_DARE_MAP.get(id);
    return d ? labDareItemInfo(d) : null;
  }
  const r = LAB_RELIC_MAP.get(id);
  return r ? { id, kind, name: r.name, icon: r.icon, accent: r.accent, rarity: r.rarity, bullets: LAB_RELIC_BULLETS[id] ?? NO_BULLETS, artId: r.artId, fullRule: r.summary } : null;
};

/** Canonical `LabItemInfo` adapter for a fused Weapon Union (`unions.ts`). */
export const labUnionItemInfo = (union: LabComposedUnion): LabItemInfo => ({
  id: union.id,
  kind: 'union',
  name: union.name,
  icon: union.icon,
  accent: union.accent,
  rarity: 4,
  bullets: {
    good: [{ icon: 'evolve', text: union.greenText }],
    ...(union.redText ? { bad: { icon: 'mistake', text: union.redText } } : null),
  },
  fullRule: union.desc,
});

/** Canonical `LabItemInfo` adapter for an optional Green `+` / Red `−` Crimson Dare (`catalog.ts`). */
export const labDareItemInfo = (dare: CrimsonDareDef): LabItemInfo => ({
  id: dare.id,
  kind: 'dare',
  name: dare.name,
  icon: dare.icon,
  accent: dare.accent,
  rarity: dare.isTrap ? 4 : 3,
  bullets: {
    good: [{ icon: 'evolve', text: dare.goodText }],
    bad: { icon: 'mistake', text: dare.badText },
  },
  fullRule: dare.summary,
});

/** Canonical `LabItemInfo` adapter for a rotating Shop Craft or Board Forge action. */
export const labCraftItemInfo = (spec: {
  id: string;
  name: string;
  icon: IconName;
  accent: string;
  goodText: string;
  badText?: string;
  rarity?: LabRarity;
}): LabItemInfo => ({
  id: spec.id,
  kind: 'craft',
  name: spec.name,
  icon: spec.icon,
  accent: spec.accent,
  rarity: spec.rarity ?? 2,
  bullets: {
    good: [{ icon: 'evolve', text: spec.goodText }],
    ...(spec.badText ? { bad: { icon: 'mistake', text: spec.badText } } : null),
  },
  fullRule: spec.badText ? `${spec.goodText}. ${spec.badText}.` : `${spec.goodText}.`,
});

/** The item's picture on its rarity tile. */
export const LabItemArt: React.FC<{ item: LabItemInfo; size?: number; evolved?: boolean }> = memo(function LabItemArt({ item, size = 50, evolved = false }) {
  const rarity = LAB_RARITY_MAP[item.rarity];
  // About 72% of the tile, in fixed steps so CI can check that the picture is sharp at each one.
  const art = size >= 54 ? 38 : size >= 50 ? 36 : size >= 44 ? 32 : size >= 38 ? 28 : size >= 34 ? 24 : 15;
  return (
    <View style={[s.art, { width: size, height: size, borderRadius: Math.round(size * 0.26), backgroundColor: rarity.iconBg }]}>
      {item.kind === 'weapon'
        ? <WeaponArtIcon weaponId={LAB_VOICE_MAP[item.id] ?? item.id} fallbackIcon={item.icon} size={art} color={item.accent} />
        : item.artId ? <PassiveArtIcon passiveId={item.artId} fallbackIcon={item.icon} size={art} color={item.accent} />
        : <Icon name={item.icon} size={Math.round(art * 0.92)} color={item.accent} noShadow />}
      {(evolved || item.rarity === 4) && (
        <View style={s.artStar}><CraftIcon name={evolved ? 'sparkles' : 'star'} size={Math.max(15, Math.round(size * 0.34))} /></View>
      )}
    </View>
  );
});

const Glyph: React.FC<{ id: LabAttrId; size: number }> = ({ id, size }) => {
  const a = LAB_ATTR_MAP[id];
  return (
    <View style={[s.glyph, { width: size, height: size, borderRadius: size / 2, backgroundColor: a.bg, borderColor: `${a.color}66` }]}>
      <Icon name={a.icon} size={Math.round(size * 0.64)} color={a.color} noShadow />
    </View>
  );
};

/** The effects in a loop, as pictures. */
export const LabEffectGlyphs: React.FC<{ to: readonly LabAttrId[]; size?: number }> = memo(function LabEffectGlyphs({ to, size = 22 }) {
  return (
    <View style={s.glyphRow} accessible accessibilityLabel={to.map(id => LAB_ATTR_MAP[id].label).join(' and ')}>
      {to.map(id => <Glyph key={id} id={id} size={size} />)}
    </View>
  );
});

const NUMBER = /([+−-]?\d+(?:\.\d+)?(?:%|×|¢)?)/g;

/** A rule in plain words, with its numbers easy to find and its price in red. */
export const LabSentence: React.FC<{ text: string; size?: number; style?: StyleProp<ViewStyle> }> = memo(function LabSentence({ text, size = 13, style }) {
  const textScale = useTextScale();
  const px = scaleText(size, textScale);
  return (
    <View style={style}>
      <Text style={[s.sentence, { fontSize: px, lineHeight: Math.round(px * 1.36) }]}>
        {text.split(NUMBER).map((part, i, parts) =>
          // The hyphen of "All-2s" is not a minus sign.
          i % 2 === 1 ? <Text key={i} style={/^[−-]/.test(part) && !/\w$/.test(parts[i - 1]) ? s.numberCost : s.number}>{part}</Text> : part
        )}
      </Text>
    </View>
  );
});

/** A price, or the word that stands where a price would. */
export const LabPriceTag: React.FC<{ coins?: number; word?: string; tone?: 'gold' | 'cant' | 'free' | 'quiet' | 'saved' | 'blood'; testID?: string }> = ({ coins, word, tone = 'gold', testID }) => {
  const textScale = useTextScale();
  return (
    <View testID={testID} style={[s.price, s[`price_${tone}`]]}>
      {tone === 'blood' ? <CraftIcon name="heart" size={14} /> : word === undefined ? <CraftIcon name="coin" size={16} /> : null}
      <Text style={[s.priceText, { fontSize: scaleText(word ? 12 : 14, textScale), color: PRICE_INK[tone] }]} numberOfLines={1}>{word ?? coins}</Text>
    </View>
  );
};
const PRICE_INK = { gold: '#4A3208', cant: '#A11D1D', free: '#FFFDF7', quiet: '#5C4A3A', saved: '#FFFDF7', blood: '#991B1B' } as const;

export interface LabItemCardProps {
  item: LabItemInfo;
  /** `tile` stands in a grid; `row` runs the full width. */
  layout?: 'tile' | 'row';
  /** Compact density for slim Craft / Dare strip tiles (`~88px`). */
  compact?: boolean;
  /** The weapon's name before it evolved, shown small above the new one. */
  formerName?: string;
  evolved?: boolean;
  /** A tab on the card's top edge, such as "Fits your build". */
  tab?: { text: string; craftIcon: CraftIconName; color: string; testID?: string } | null;
  corner?: React.ReactNode;
  footer?: React.ReactNode;
  borderColor?: string;
  dimmed?: boolean;
  used?: boolean;
  disabled?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityExpanded?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export const LabItemCard: React.FC<LabItemCardProps> = memo(function LabItemCard({
  item, layout = 'tile', compact = false, formerName, evolved = false, tab, corner, footer, borderColor,
  dimmed = false, used = false, disabled = false, onPress, accessibilityLabel, accessibilityExpanded, testID, style,
}) {
  const textScale = useTextScale();
  const rarity = LAB_RARITY_MAP[item.rarity];
  const isRow = layout === 'row';
  const name = (
    <View style={s.nameCol}>
      {formerName ? <Text style={[s.former, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{formerName} becomes</Text> : null}
      <Text style={[s.name, { fontSize: scaleText(compact ? 13.5 : isRow ? 15.5 : 15, textScale) }]} numberOfLines={compact && isRow ? 1 : 2}>{item.name}</Text>
    </View>
  );
  const body = (
    <>
      <PaperTextureLayer tone="cream" opacity={0.3} borderRadius={13} />
      {tab ? (
        <View style={[s.tab, { backgroundColor: tab.color }]} testID={tab.testID}>
          <CraftIcon name={tab.craftIcon} size={14} />
          <Text style={[s.tabText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{tab.text}</Text>
        </View>
      ) : null}
      <View style={[s.body, isRow && s.bodyRow, compact && s.bodyCompact, tab ? s.bodyUnderTab : null, used && s.used]}>
        {isRow ? (
          <View style={[s.rowHead, compact && s.rowHeadCompact]}>
            <LabItemArt item={item} size={compact ? 34 : 50} evolved={evolved} />
            {name}
            {corner}
          </View>
        ) : (
          <>
            <View style={[s.tileHead, compact && s.tileHeadCompact]}>
              <LabItemArt item={item} size={compact ? 34 : 54} evolved={evolved} />
              <View style={s.tileCorner}>{corner}</View>
            </View>
            {name}
          </>
        )}
        <LabBullets bullets={item.bullets} size={compact ? 11.5 : isRow ? 14 : 13} />
        {footer}
      </View>
    </>
  );
  const interactive = Boolean(onPress) && !used && !disabled;
  const box = [
    s.card, PAPER_SHADOW.sm,
    { backgroundColor: used ? '#EFE8DA' : rarity.cardBg, borderColor: borderColor ?? (used ? PAPER.kraftRim : rarity.border) },
    interactive ? s.raised : s.flat, dimmed && s.dimmed, style,
  ];
  return onPress ? (
    <TactilePressable testID={testID} onPress={onPress} disabled={disabled} style={box} accessibilityRole="button"
      accessibilityState={accessibilityExpanded === undefined ? { disabled } : { disabled, expanded: accessibilityExpanded }}
      accessibilityLabel={accessibilityLabel ?? item.name}>
      {body}
    </TactilePressable>
  ) : (
    <View testID={testID} style={box}>{body}</View>
  );
});

// ─── Small shared pieces of the Summit screens ───────────────────────────────

const TRAITS: Partial<Record<AttributeName, { label: string; color: string; bg: string }>> = {
  shape: { label: 'Shape', color: '#92400E', bg: '#FEF3C7' },
  color: { label: 'Color', color: '#0F6B62', bg: '#CCFBF1' },
  number: { label: 'Count', color: '#1D4ED8', bg: '#DBEAFE' },
  shading: { label: 'Shading', color: '#6D28D9', bg: '#EDE9FE' },
};

/** Which card traits count against this foe. */
export const LabTraitChips: React.FC<{ traits: readonly AttributeName[]; changes?: boolean }> = memo(function LabTraitChips({ traits, changes = false }) {
  const textScale = useTextScale();
  const chip = (key: string, label: string, color: string, bg: string) => (
    <View key={key} style={[s.trait, { backgroundColor: bg }]}><Text style={[s.traitText, { color, fontSize: scaleText(11, textScale) }]}>{label}</Text></View>
  );
  return (
    <View style={s.traitRow} accessible accessibilityLabel={`Match on ${traits.map(t => TRAITS[t]?.label ?? t).join(', ')}${changes ? '. Changes during the fight' : ''}`}>
      {traits.length >= 4
        ? chip('all', `All ${traits.length} traits`, '#6D28D9', '#EDE9FE')
        : traits.map(t => chip(t, TRAITS[t]?.label ?? t, TRAITS[t]?.color ?? INK, TRAITS[t]?.bg ?? PAPER.cream))}
      {changes && chip('changes', 'then more', '#9F1239', '#FFE4E6')}
    </View>
  );
});

/** A picture you press for one small job (Lock, Roll, Heal), with its price under it. */
export const LabToolButton: React.FC<{
  craftIcon: CraftIconName; label: string; coins?: number; note?: string; tone?: 'plain' | 'on' | 'free';
  onPress: () => void; disabled?: boolean; selected?: boolean; accessibilityLabel?: string; testID?: string; style?: StyleProp<ViewStyle>;
}> = memo(function LabToolButton({ craftIcon, label, coins, note, tone = 'plain', onPress, disabled = false, selected, accessibilityLabel, testID, style }) {
  const textScale = useTextScale();
  const light = tone !== 'plain';
  const ink = light ? '#FFFDF7' : INK;
  return (
    <TactilePressable testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? { disabled } : { disabled, selected }}
      style={[s.tool, tone === 'on' && s.toolOn, tone === 'free' && s.toolFree, disabled && s.toolOff, style]}>
      <CraftIcon name={craftIcon} size={24} />
      <Text style={[s.toolLabel, { color: ink, fontSize: scaleText(12.5, textScale) }]} numberOfLines={1}>{label}</Text>
      {coins !== undefined ? (
        <View style={s.toolCost}><CraftIcon name="coin" size={12} /><Text style={[s.toolCostText, { color: ink, fontSize: scaleText(12, textScale) }]}>{coins}</Text></View>
      ) : note ? <Text style={[s.toolCostText, { color: ink, fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{note}</Text> : null}
    </TactilePressable>
  );
});

const s = StyleSheet.create({
  card: { position: 'relative', borderRadius: 15, borderWidth: 2, minWidth: 0 },
  raised: { borderBottomWidth: 4.5 },
  flat: { borderBottomWidth: 2 },
  dimmed: { opacity: 0.62 },
  used: { opacity: 0.5 },
  body: { padding: 10, gap: 6, zIndex: 2 },
  bodyRow: { gap: 7 },
  bodyCompact: { padding: 8, gap: 4 },
  bodyUnderTab: { paddingTop: 15 },
  tileHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 6 },
  tileHeadCompact: { alignItems: 'center', gap: 4 },
  tileCorner: { alignItems: 'flex-end', flexShrink: 1 },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowHeadCompact: { gap: 6 },
  nameCol: { flexGrow: 1, flexShrink: 1, minWidth: 0, gap: 3 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1 },
  former: { fontFamily: BODY_FONT, fontWeight: '700', color: '#5C4A3A', flexShrink: 1 },
  tab: { position: 'absolute', top: -10, left: 9, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 6, paddingRight: 9, paddingVertical: 2.5, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.stickerWhite, zIndex: 5, maxWidth: '92%' },
  tabText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.2, flexShrink: 1 },

  art: { position: 'relative', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: PAPER.stickerWhite, flexShrink: 0 },
  artStar: { position: 'absolute', top: -7, right: -7 },

  glyphRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  glyph: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },

  sentence: { fontFamily: BODY_FONT, fontWeight: '600', color: '#3B2C1E' },
  number: { fontWeight: '900', color: INK },
  numberCost: { fontWeight: '900', color: '#B42318' },

  price: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 10, borderWidth: 1.5, paddingLeft: 6, paddingRight: 8, paddingVertical: 3.5, minHeight: 27, flexShrink: 0 },
  price_gold: { backgroundColor: PAPER.goldLight, borderColor: PAPER.goldDark },
  price_cant: { backgroundColor: '#FDE7E4', borderColor: '#D9867C' },
  price_free: { backgroundColor: '#15803D', borderColor: '#14532D', paddingLeft: 8 },
  price_quiet: { backgroundColor: PAPER.creamDeep, borderColor: PAPER.kraftRim, paddingLeft: 8 },
  price_saved: { backgroundColor: '#8A4B0F', borderColor: '#5F320A', paddingLeft: 8 },
  price_blood: { backgroundColor: '#FDE7E4', borderColor: '#B42318', paddingLeft: 6 },
  priceText: { flexShrink: 1, fontFamily: MONO_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },

  traitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 4 },
  trait: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  traitText: { fontFamily: BODY_FONT, fontWeight: '800' },

  tool: { flex: 1, minWidth: 0, minHeight: 70, alignItems: 'center', justifyContent: 'center', gap: 1, paddingVertical: 6, paddingHorizontal: 3, backgroundColor: PAPER.stickerWhite, borderRadius: 13, borderWidth: 1.5, borderBottomWidth: 4, borderColor: '#BCA380' },
  toolOn: { backgroundColor: '#8A4B0F', borderColor: '#5F320A' },
  toolFree: { backgroundColor: '#15803D', borderColor: '#14532D' },
  toolOff: { opacity: 0.45, borderBottomWidth: 1.5 },
  toolLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', flexShrink: 1 },
  toolCost: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  toolCostText: { flexShrink: 1, fontFamily: MONO_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
