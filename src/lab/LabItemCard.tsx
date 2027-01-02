/**
 * How Summit Peak shows every card you can pick, buy, upgrade, evolve, craft, or dare (`LabItemCard.tsx`).
 *
 * ONE canonical item card across the entire mode: weapons (Lv 1..5), relics, 2-way evolutions (Lv 1..5),
 * craft actions, and Risk/Dare items all render through `LabItemCard` + pure Green `+` / Red `−` `LabBullets`.
 * A card is a sheet of cream paper with a big picture on colored paper: the color is the rarity (sand, blue, purple, red), and
 * Rare and Legendary shine. What it costs hangs under the picture (`price`), as on a market stall. The words stand beside it.
 * Never draw a second item card. Pass `price`, `corner`, `footer`, `level`, `upgradeFromLevel`, or `density` for layout variations.
 */
import React, { memo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { CraftIcon, type CraftIconName, ItemArtIcon, PaperTextureLayer, PassiveArtIcon, WeaponArtIcon } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import type { AttributeName, CharacterName } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabFighterPassive, LAB_ATTR_MAP, LAB_CRIMSON_DARE_MAP, LAB_RARITY_MAP, LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP } from './catalog';
import { clampWeaponLevel, getLabWeaponEvoBranch, getLabWeaponLevel, MAX_WEAPON_LEVEL } from './engine';
import { resolveLabItemArt } from './itemArt';
import { LAB_CRAFT_BULLETS, LAB_DARE_BULLETS, labHeroBullets, LAB_RELIC_BULLETS, labWeaponBullets } from './itemBullets';
import { LabBullets, LabWhen } from './LabBullets';
import type { CardDensity } from './useFitDensity';
import type { LabAttrId, LabBullets as Bullets, LabRarity, LabRunState, LabShopOfferKind, LabWeaponLevel, LabWeaponSlot } from './types';

export type LabItemKind = LabShopOfferKind;
export type LabCardKind = LabShopOfferKind | 'hero';

export interface LabItemInfo {
  id: string; kind: LabCardKind; name: string; icon: IconName; accent: string; rarity: LabRarity;
  /** What it does, for the card (pure Green + / Red − bullets). */
  bullets: Bullets;
  /** A painted picture instead of the plain icon: the items made for one hero have one. */
  artId?: string;
}

const NO_BULLETS: Bullets = { good: [] };

/** Everything a card needs to know about an item, whichever list it lives in (supports Lv 1..5 & Branch A/B evos). */
export const labItemInfo = (
  kind: LabItemKind,
  id: string,
  evolved = false,
  branch: 'A' | 'B' = 'A',
  level = 1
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
      bullets: labWeaponBullets(id, evolved, branch, level) ?? NO_BULLETS,
    };
  }
  if (kind === 'craft') {
    const c = LAB_SHOP_CRAFT_MAP.get(id);
    if (!c) return null;
    return { id, kind, name: c.name, icon: c.icon, accent: c.accent, rarity: c.rarity, bullets: LAB_CRAFT_BULLETS[id] ?? NO_BULLETS };
  }
  if (kind === 'dare') {
    const d = LAB_CRIMSON_DARE_MAP.get(id);
    return d ? { id, kind, name: d.name, icon: d.icon, accent: d.accent, rarity: d.rarity, bullets: LAB_DARE_BULLETS[id] ?? NO_BULLETS } : null;
  }
  const r = LAB_RELIC_MAP.get(id);
  return r ? { id, kind, name: r.name, icon: r.icon, accent: r.accent, rarity: r.rarity, bullets: LAB_RELIC_BULLETS[id] ?? NO_BULLETS, artId: r.artId } : null;
};

/** Canonical `LabItemInfo` adapter for a playable Hero's passive rule. */
export const labHeroItemInfo = (fighter: CharacterName): LabItemInfo => {
  const passive = getLabFighterPassive(fighter);
  return {
    id: fighter,
    kind: 'hero',
    name: fighter,
    icon: passive.icon,
    accent: passive.accent,
    rarity: 3,
    bullets: labHeroBullets(fighter),
  };
};

/** Resolves a `LabWeaponSlot` into canonical `LabItemInfo` (handling Lv 1..5 upgrades & Branch A/B evolutions). */
export const labWeaponSlotInfo = (
  run: LabRunState,
  slot: LabWeaponSlot
): { item: LabItemInfo; evolved: boolean; branch?: 'A' | 'B'; level: LabWeaponLevel } | null => {
  const rawBranch = slot.evolvedBranch ?? getLabWeaponEvoBranch(run, slot.id) ?? undefined;
  const evolved = Boolean(rawBranch || run.evolvedWeapons.includes(slot.id));
  const branch = evolved ? (rawBranch ?? 'A') : undefined;
  const level = clampWeaponLevel(slot.level ?? getLabWeaponLevel(run, slot.id));
  const item = labItemInfo('weapon', slot.id, evolved, branch ?? 'A', level);
  if (!item) return null;
  return { item, evolved, branch, level };
};

/** The look of whoever a `weapon:` or `relic:` ref stands for, as this climb owns it (including level & evolution). */
export const labOwnedInfo = (run: LabRunState, ref: string): { item: LabItemInfo; evolved: boolean; level?: LabWeaponLevel } | null => {
  const id = ref.slice(ref.indexOf(':') + 1);
  if (ref.startsWith('weapon:')) {
    const slot = run.weaponSlots?.find(s => s.id === id);
    if (slot) return labWeaponSlotInfo(run, slot);
    const rawBranch = getLabWeaponEvoBranch(run, id);
    const evolved = Boolean(rawBranch || run.evolvedWeapons.includes(id));
    const level = getLabWeaponLevel(run, id);
    const item = labItemInfo('weapon', id, evolved, rawBranch ?? 'A', level);
    return item && { item, evolved, level };
  }
  const item = ref.startsWith('relic:') ? labItemInfo('relic', id) : null;
  return item && { item, evolved: false };
};

/** Compact 5-pip level indicator (`Lv 1..5`) for weapon cards, upgrade previews, and evolution choices. */
export const WeaponLevelPips: React.FC<{
  level: number;
  upgradeFrom?: number;
  evolved?: boolean;
  slim?: boolean;
  hidePips?: boolean;
  testID?: string;
}> = memo(function WeaponLevelPips({ level, upgradeFrom, evolved = false, slim = false, hidePips = false, testID }) {
  const textScale = useTextScale();
  const cur = clampWeaponLevel(level);
  const from = upgradeFrom !== undefined ? clampWeaponLevel(upgradeFrom) : undefined;
  const isUpgrade = from !== undefined && cur > from;
  const isMax = cur >= MAX_WEAPON_LEVEL;
  const pipSize = slim ? 6.5 : 8;
  const label = isUpgrade
    ? isMax
      ? `▲ MAX Lv ${cur}`
      : `▲ Lv ${from}→${cur}`
    : isMax
      ? `★ Lv ${cur}`
      : `Lv ${cur}`;
  return (
    <View
      testID={testID}
      style={[
        s.lvBadge,
        slim && s.lvBadgeSlim,
        isUpgrade ? (isMax ? s.lvBadgeMaxUp : s.lvBadgeUp) : isMax ? s.lvBadgeMax : evolved ? s.lvBadgeEvo : s.lvBadgeBase,
      ]}
      accessible
      accessibilityLabel={isUpgrade ? `Upgrade from level ${from} to level ${cur}` : `Level ${cur} of ${MAX_WEAPON_LEVEL}`}
    >
      <Text
        style={[
          s.lvText,
          { fontSize: scaleText(slim ? 10 : 11, textScale) },
          isUpgrade || isMax || evolved ? s.lvTextLight : s.lvTextDark,
        ]}
        numberOfLines={1}
      >
        {label}
      </Text>
      {!hidePips && (
        <View style={s.lvPips}>
          {[1, 2, 3, 4, 5].map(n => {
            const isNewPip = isUpgrade && n > from! && n <= cur;
            const isFilled = n <= (isUpgrade ? from! : cur);
            return (
              <View
                key={n}
                style={[
                  s.lvPip,
                  { width: pipSize, height: pipSize, borderRadius: pipSize / 2 },
                  isNewPip
                    ? s.lvPipNew
                    : isFilled
                      ? isUpgrade || isMax || evolved
                        ? s.lvPipFilledLight
                        : s.lvPipFilled
                      : isUpgrade || isMax || evolved
                        ? s.lvPipEmptyLight
                        : s.lvPipEmpty,
                ]}
              />
            );
          })}
        </View>
      )}
    </View>
  );
});

/** The item's picture on its rarity tile. */
export const LabItemArt: React.FC<{ item: LabItemInfo; size?: number; evolved?: boolean }> = memo(function LabItemArt({ item, size = 50, evolved = false }) {
  const rarity = LAB_RARITY_MAP[item.rarity];
  // About 72% of the tile, in fixed steps so CI can check that the picture is sharp at each one.
  const art = size >= 54 ? 38 : size >= 50 ? 36 : size >= 44 ? 32 : size >= 38 ? 28 : size >= 34 ? 24 : 15;
  const resolved = item.kind === 'hero'
    ? ({ kind: 'icon', name: item.icon } as const)
    : resolveLabItemArt(item.kind, item.id, item.icon, item.artId);
  return (
    <View style={[s.art, { width: size, height: size, borderRadius: Math.round(size * 0.26), backgroundColor: rarity.iconBg }]}>
      {resolved.kind === 'weapon'
        ? <WeaponArtIcon weaponId={resolved.id} fallbackIcon={item.icon} size={art} color={item.accent} />
        : resolved.kind === 'item'
          ? <ItemArtIcon itemId={resolved.id} fallbackIcon={item.icon} size={art} color={item.accent} />
          : resolved.kind === 'passive'
            ? <PassiveArtIcon passiveId={resolved.id} fallbackIcon={item.icon} size={art} color={item.accent} />
            : <Icon name={resolved.name} size={Math.round(art * 0.92)} color={item.accent} noShadow />}
      {(evolved || item.rarity === 4) && (
        <View style={s.artStar}><CraftIcon name={evolved ? 'sparkles' : 'star'} size={Math.max(15, Math.round(size * 0.34))} /></View>
      )}
    </View>
  );
});

/** Rays of paper behind something Rare. Twelve, wide enough to reach the corners of any panel. */
const RAYS = Array.from({ length: 12 }, (_, i) => {
  const at = (deg: number) => `${(50 + 90 * Math.cos((deg * Math.PI) / 180)).toFixed(1)},${(50 + 90 * Math.sin((deg * Math.PI) / 180)).toFixed(1)}`;
  return `50,50 ${at(i * 30 - 7)} ${at(i * 30 + 7)}`;
});

/** How big a card is drawn, by the room the screen has for it. */
const DENSITY = {
  grand: { panel: 132, name: 23, line: 18.5 },
  roomy: { panel: 94, name: 17.5, line: 15 },
  compact: { panel: 82, name: 16.5, line: 14 },
  snug: { panel: 78, name: 15.5, line: 13.25 },
  tight: { panel: 54, name: 13.5, line: 12 },
} as const satisfies Record<CardDensity, { panel: number; name: number; line: number }>;

/** Only the picture. In fixed steps, so CI can check that it is sharp at each one. */
export const LabItemPicture: React.FC<{ item: LabItemInfo; size: 84 | 56 | 48 | 44 | 38 }> = memo(function LabItemPicture({ item, size }) {
  const painted = 38;
  const px = size === 84 ? 84 : size === 56 ? 56 : size === 48 ? 48 : size === 44 ? 44 : 38;
  const iconPx = size === 84 ? 64 : size === 56 ? 50 : size === 48 ? 44 : size === 44 ? 40 : 36;
  const resolved = item.kind === 'hero'
    ? ({ kind: 'icon', name: item.icon } as const)
    : resolveLabItemArt(item.kind, item.id, item.icon, item.artId);
  if (resolved.kind === 'weapon') return <WeaponArtIcon weaponId={resolved.id} fallbackIcon={item.icon} size={px} color={item.accent} />;
  if (resolved.kind === 'item') return <ItemArtIcon itemId={resolved.id} fallbackIcon={item.icon} size={iconPx} color={item.accent} />;
  if (resolved.kind === 'passive') return <PassiveArtIcon passiveId={resolved.id} fallbackIcon={item.icon} size={painted} color={item.accent} />;
  return <Icon name={resolved.name} size={iconPx} color={item.accent} noShadow />;
});

/** The thing itself, big, on the colored paper of its rarity, with its price under it. */
const ItemOnShow: React.FC<{ item: LabItemInfo; density: CardDensity; evolved: boolean; faded: boolean; tile: boolean; price?: React.ReactNode }> = memo(function ItemOnShow({ item, density, evolved, faded, tile, price }) {
  const paper = LAB_RARITY_MAP[item.rarity];
  const art = density === 'grand' ? 84 : density === 'roomy' ? 56 : density === 'compact' ? 48 : density === 'snug' ? 44 : 38;
  const { panel } = DENSITY[density];
  return (
    <View style={[s.show, tile ? s.showTile : { width: panel }, density === 'tight' && s.showTight, { backgroundColor: faded ? '#D9CDB6' : paper.paper }]}>
      <View pointerEvents="none" style={s.showPaper}><PaperTextureLayer tone="cream" opacity={0.35} /></View>
      <View style={[s.showArt, { width: art + 12, height: art + 12 }]}>
        <View pointerEvents="none" style={s.showLight}>
          {item.rarity >= 3 && !faded && <Svg width={360} height={360} viewBox="-40 -40 180 180" style={s.showRays}>{RAYS.map(points => <Polygon key={points} points={points} fill={paper.paperLight} />)}</Svg>}
          <View style={{ width: art + 14, height: art + 14, borderRadius: (art + 14) / 2, backgroundColor: faded ? '#E8DFCC' : paper.paperLight }} />
        </View>
        <View style={faded && s.showArtFaded}>
          <LabItemPicture item={item} size={art} />
        </View>
      </View>
      {(evolved || item.rarity === 4) && <View style={s.showStar}><CraftIcon name={evolved ? 'sparkles' : 'star'} size={density === 'tight' ? 16 : 20} /></View>}
      {price}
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
export const LabPriceTag: React.FC<{
  coins?: number;
  /** Original price before a discount (e.g. Abyssal Hook half-price lock), shown struck through. */
  strikeCoins?: number;
  /** Permanent Max Heart cost on top of a Free/coin price (e.g. Black Market gift or Chest offer on a heart-priced relic). */
  heartCost?: number;
  word?: string;
  tone?: 'gold' | 'cant' | 'free' | 'quiet' | 'saved' | 'blood';
  locked?: boolean;
  lockedTestID?: string;
  /** Under the picture of a `tight` card. */
  slim?: boolean;
  big?: boolean;
  testID?: string;
}> = ({ coins, strikeCoins, heartCost = 0, word, tone = 'gold', locked = false, lockedTestID, slim = false, big = false, testID }) => {
  const textScale = useTextScale();
  const mainFontSize = scaleText(slim ? (word ? 11 : 13) : big ? (word ? 16 : 20) : word ? 12.5 : 15, textScale);
  return (
    <View testID={testID} style={[s.price, s[`price_${tone}`], slim && s.priceSlim, big && s.priceBig]}>
      {locked ? (
        <View testID={lockedTestID} style={s.lockBadge}>
          <CraftIcon name="lock" size={13} />
        </View>
      ) : null}
      {tone === 'blood' ? <CraftIcon name="heart" size={14} /> : word === undefined ? <CraftIcon name="coin" size={slim ? 13 : big ? 22 : 16} /> : null}
      {strikeCoins !== undefined && word === undefined ? (
        <Text style={[s.priceStrike, { fontSize: scaleText(slim ? 10 : 12, textScale), color: PRICE_INK[tone] }]} numberOfLines={1}>
          {strikeCoins}
        </Text>
      ) : null}
      <Text style={[s.priceText, { fontSize: mainFontSize, color: PRICE_INK[tone] }]} numberOfLines={word ? 2 : 1}>{word ?? coins}</Text>
      {heartCost > 0 ? (
        <View style={s.priceHeart}>
          <CraftIcon name="heart" size={slim ? 11 : 13} />
          <Text style={[s.priceText, { fontSize: scaleText(slim ? 10.5 : 12.5, textScale), color: PRICE_INK[tone] }]} numberOfLines={1}>
            {`−${heartCost}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
};
const PRICE_INK = { gold: '#4A3208', cant: '#A11D1D', free: '#FFFDF7', quiet: '#5C4A3A', saved: '#FFFDF7', blood: '#991B1B' } as const;

export interface LabItemCardProps {
  item: LabItemInfo;
  /** `tile` stands in a grid; `row` runs the full width. */
  layout?: 'tile' | 'row';
  /** How big, from `roomy` down to `tight`: three of those fit the shortest phone. A screen of three finds its own (`useFitDensity`). */
  density?: CardDensity;
  /** The weapon's name before it evolved, shown small above the new one. */
  formerName?: string;
  evolved?: boolean;
  /** Current weapon level (`1..5`), rendered as a compact 5-pip badge. */
  level?: number;
  /** Previous level when previewing an in-place Shop/Chest upgrade (`Lv X → Lv Y`). */
  upgradeFromLevel?: number;
  /** Previous level's bullets so improved numbers render inline as `old → new`. */
  upgradeFromBullets?: Bullets;
  /** What it costs, under the picture. */
  price?: React.ReactNode;
  /** A mark beside the name. */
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
  item, layout = 'tile', density = 'roomy', formerName, evolved = false, level, upgradeFromLevel, upgradeFromBullets,
  price, corner, footer, borderColor,
  dimmed = false, used = false, disabled = false, onPress, accessibilityLabel, accessibilityExpanded, testID, style,
}) {
  const textScale = useTextScale();
  const paper = LAB_RARITY_MAP[item.rarity];
  const isRow = layout === 'row';
  const tight = density === 'tight';
  const size = DENSITY[density];
  /** Out of reach or already yours: the paper loses its color, the words stay easy to read. */
  const faded = dimmed || used;
  const isUpgradePreview = upgradeFromLevel !== undefined && level !== undefined && level > upgradeFromLevel;
  const showLevelBadge = item.kind === 'weapon' && level !== undefined && (isUpgradePreview || level > 1);
  /** "Every 3rd Match" goes beside the name when both fit on a line. A Match drawn as cards keeps its own line. */
  const when = item.bullets.set ? undefined : item.bullets.when;
  const prevWhen = upgradeFromBullets && !upgradeFromBullets.set ? upgradeFromBullets.when : undefined;
  const body = (
    <View style={[s.inside, isRow ? s.insideRow : s.insideTile]}>
      <ItemOnShow item={item} density={density} evolved={evolved} faded={faded} tile={!isRow} price={price} />
      <View style={[s.copy, density === 'grand' ? s.copyGrand : density !== 'roomy' && s.copyCompact, tight && s.copyTight, !isRow && s.copyTile]}>
        <PaperTextureLayer tone="cream" opacity={0.3} />
        <View style={s.nameRow}>
          <View style={s.nameCol}>
            {formerName ? <Text style={[s.former, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{formerName} becomes</Text> : null}
            <View style={s.nameLine}>
              <Text style={[s.name, { fontSize: scaleText(size.name, textScale) }]} numberOfLines={2}>{item.name}</Text>
              {showLevelBadge ? (
                <WeaponLevelPips
                  level={level!}
                  upgradeFrom={upgradeFromLevel}
                  evolved={evolved}
                  slim={tight || density === 'snug'}
                  hidePips={tight}
                  testID={testID ? `${testID}-level` : undefined}
                />
              ) : null}
              {when ? <LabWhen when={when} prevWhen={prevWhen} size={size.line - 0.5} /> : null}
            </View>
          </View>
          {corner}
        </View>
        <LabBullets bullets={item.bullets} upgradeFrom={upgradeFromBullets} size={size.line} tight={tight} withoutWhen={Boolean(when)} />
        {footer}
      </View>
    </View>
  );
  const interactive = Boolean(onPress) && !used && !disabled;
  const resolvedBorder =
    borderColor ??
    (faded ? '#B5A17F' : isUpgradePreview ? (level === MAX_WEAPON_LEVEL ? '#B45309' : '#15803D') : paper.paperEdge);
  const box = [
    s.card, PAPER_SHADOW.sm,
    { backgroundColor: faded ? '#EFE6D3' : isUpgradePreview ? '#F4FBF1' : '#FFFBF1', borderColor: resolvedBorder },
    interactive ? s.raised : s.flat, style,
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
export const LabTraitChips: React.FC<{ traits: readonly AttributeName[]; compact?: boolean }> = memo(function LabTraitChips({ traits, compact = false }) {
  const textScale = useTextScale();
  const chip = (key: string, label: string, color: string, bg: string) => (
    <View key={key} style={[s.trait, compact && s.traitCompact, { backgroundColor: bg }]}><Text style={[s.traitText, { color, fontSize: scaleText(compact ? 10.5 : 11, textScale) }]}>{label}</Text></View>
  );
  return (
    <View style={[s.traitRow, compact && s.traitRowCompact]} accessible accessibilityLabel={`Match on ${traits.map(t => TRAITS[t]?.label ?? t).join(', ')}`}>
      {traits.length >= 4
        ? chip('all', `All ${traits.length} traits`, '#6D28D9', '#EDE9FE')
        : traits.map(t => chip(t, TRAITS[t]?.label ?? t, TRAITS[t]?.color ?? INK, TRAITS[t]?.bg ?? PAPER.cream))}
    </View>
  );
});

/** A picture you press for one small job (Lock, Roll, Auto Buy, Heal), with its price under it. */
export const LabToolButton: React.FC<{
  craftIcon: CraftIconName; label: string; coins?: number; /** Paid on top of the coins. */ hearts?: number; note?: string; tone?: 'plain' | 'on' | 'free' | 'stop';
  onPress: () => void; disabled?: boolean; selected?: boolean; accessibilityLabel?: string; testID?: string; style?: StyleProp<ViewStyle>;
  /** The picture beside the words instead of over them. */
  row?: boolean;
  /** Tighter label sizing for 4-up rows on 320px phones. */
  tight?: boolean;
}> = memo(function LabToolButton({ row = false, tight = false, craftIcon, label, coins, hearts = 0, note, tone = 'plain', onPress, disabled = false, selected, accessibilityLabel, testID, style }) {
  const textScale = useTextScale();
  const ink = tone === 'on' || tone === 'free' ? '#FFFDF7' : tone === 'stop' ? '#991B1B' : INK;
  // Tight spacing: both lines stay inside the stitching, with large letters too.
  const said = (px: number) => ({ color: ink, fontSize: scaleText(px, textScale), lineHeight: Math.round(scaleText(px, textScale) * 1.16) });
  const name = said(row ? (tight ? 14 : 15.5) : tight ? 11.5 : 12.5);
  const cost = said(tight ? 11 : 12);
  return (
    <TactilePressable testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={selected === undefined ? { disabled } : { disabled, selected }}
      style={[s.tool, row && s.toolRow, tight && (row ? s.toolRowTight : s.toolTight), tone === 'on' && s.toolOn, tone === 'free' && s.toolFree, tone === 'stop' && s.toolStop, disabled && s.toolOff, style]}>
      <View pointerEvents="none" style={[s.toolStitch, (tone === 'on' || tone === 'free') && s.toolStitchLight]} />
      <CraftIcon name={craftIcon} size={row ? (tight ? 26 : 32) : tight ? 22 : 24} />
      <View style={row ? s.toolWords : s.toolWordsUnder}>
      <Text style={[s.toolLabel, name]} numberOfLines={1}>{label}</Text>
      {coins !== undefined ? (
        <View style={s.toolCost}>
          <CraftIcon name="coin" size={12} /><Text style={[s.toolCostText, cost]} numberOfLines={1}>{coins}</Text>
          {hearts > 0 && <><CraftIcon name="heart" size={12} /><Text style={[s.toolCostText, cost]} numberOfLines={1}>{hearts}</Text></>}
        </View>
      ) : note ? (
        hearts > 0 ? (
          <View style={s.toolCost}>
            <Text style={[s.toolCostText, cost]} numberOfLines={1}>{note}</Text>
            <CraftIcon name="heart" size={12} />
            <Text style={[s.toolCostText, cost]} numberOfLines={1}>{hearts}</Text>
          </View>
        ) : (
          <Text style={[s.toolCostText, cost]} numberOfLines={1}>{note}</Text>
        )
      ) : hearts > 0 ? (
        <View style={s.toolCost}>
          <CraftIcon name="heart" size={12} />
          <Text style={[s.toolCostText, cost]} numberOfLines={1}>{hearts}</Text>
        </View>
      ) : null}
      </View>
    </TactilePressable>
  );
});

const s = StyleSheet.create({
  card: { position: 'relative', borderRadius: 15, borderWidth: 2, minWidth: 0 },
  raised: { borderBottomWidth: 4.5 },
  flat: { borderBottomWidth: 2 },

  inside: { flexGrow: 1, borderRadius: 12.5, overflow: 'hidden', minWidth: 0 },
  insideRow: { flexDirection: 'row', alignItems: 'stretch' },
  insideTile: { flexDirection: 'column' },

  show: { position: 'relative', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, paddingHorizontal: 4, flexShrink: 0, borderRightWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(92, 68, 44, 0.34)' },
  showTile: { width: '100%', paddingVertical: 12, borderRightWidth: 0, borderBottomWidth: 1.5 },
  showTight: { gap: 2, paddingVertical: 4, paddingHorizontal: 2 },
  showPaper: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  showArt: { alignItems: 'center', justifyContent: 'center' },
  showLight: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  showRays: { position: 'absolute', opacity: 0.5 },
  showArtFaded: { opacity: 0.5 },
  showStar: { position: 'absolute', top: 4, right: 4 },

  copy: { flex: 1, minWidth: 0, justifyContent: 'center', gap: 7, paddingVertical: 11, paddingHorizontal: 12 },
  copyGrand: { gap: 11, paddingVertical: 16, paddingHorizontal: 20 },
  copyCompact: { gap: 5, paddingVertical: 8, paddingHorizontal: 10 },
  copyTight: { gap: 2, paddingVertical: 4, paddingHorizontal: 6 },
  copyTile: { flexGrow: 1, flexBasis: 'auto', justifyContent: 'flex-start' },

  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameCol: { flexGrow: 1, flexShrink: 1, minWidth: 0 },
  nameLine: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 2 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1 },
  former: { fontFamily: BODY_FONT, fontWeight: '700', color: '#5C4A3A', flexShrink: 1 },
  lockBadge: { marginRight: 1 },

  lvBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 999, borderWidth: 1.25, flexShrink: 0 },
  lvBadgeSlim: { gap: 3, paddingHorizontal: 5, paddingVertical: 1.5 },
  lvBadgeBase: { backgroundColor: '#F3E5C8', borderColor: '#C5A267' },
  lvBadgeEvo: { backgroundColor: '#5B21B6', borderColor: '#3B0764' },
  lvBadgeUp: { backgroundColor: '#15803D', borderColor: '#14532D' },
  lvBadgeMaxUp: { backgroundColor: '#B45309', borderColor: '#78350F' },
  lvBadgeMax: { backgroundColor: '#92400E', borderColor: '#78350F' },
  lvText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
  lvTextDark: { color: '#5B3E16' },
  lvTextLight: { color: '#FFFDF7' },
  lvPips: { flexDirection: 'row', alignItems: 'center', gap: 2.5 },
  lvPip: { borderWidth: 1.25 },
  lvPipFilled: { backgroundColor: '#B45309', borderColor: '#78350F' },
  lvPipFilledLight: { backgroundColor: '#FDE047', borderColor: '#FFFDF7' },
  lvPipNew: { backgroundColor: '#4ADE80', borderColor: '#FEF08A', transform: [{ scale: 1.18 }] },
  lvPipEmpty: { backgroundColor: 'transparent', borderColor: '#BCA176' },
  lvPipEmptyLight: { backgroundColor: 'transparent', borderColor: 'rgba(255, 253, 247, 0.45)' },

  art: { position: 'relative', alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: PAPER.stickerWhite, flexShrink: 0 },
  artStar: { position: 'absolute', top: -7, right: -7 },

  glyphRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  glyph: { alignItems: 'center', justifyContent: 'center', borderWidth: 1 },

  sentence: { fontFamily: BODY_FONT, fontWeight: '600', color: '#3B2C1E' },
  number: { fontWeight: '900', color: INK },
  numberCost: { fontWeight: '900', color: '#B42318' },

  price: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 3, rowGap: 1, maxWidth: '100%', borderRadius: 10, borderWidth: 1.5, paddingLeft: 6, paddingRight: 8, paddingVertical: 3.5, minHeight: 27, flexShrink: 0 },
  price_gold: { backgroundColor: PAPER.goldLight, borderColor: PAPER.goldDark },
  price_cant: { backgroundColor: '#FDE7E4', borderColor: '#D9867C' },
  price_free: { backgroundColor: '#15803D', borderColor: '#14532D', paddingLeft: 8 },
  price_quiet: { backgroundColor: PAPER.creamDeep, borderColor: PAPER.kraftRim, paddingLeft: 8 },
  price_saved: { backgroundColor: '#8A4B0F', borderColor: '#5F320A', paddingLeft: 8 },
  price_blood: { backgroundColor: '#FDE7E4', borderColor: '#B42318', paddingLeft: 6 },
  priceSlim: { columnGap: 2, rowGap: 1, paddingLeft: 4, paddingRight: 5, paddingVertical: 2, minHeight: 22 },
  priceBig: { gap: 5, paddingLeft: 9, paddingRight: 11, paddingVertical: 5, borderRadius: 13 },
  priceStrike: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '800', textDecorationLine: 'line-through', opacity: 0.65, fontVariant: ['tabular-nums'] },
  priceHeart: { flexDirection: 'row', alignItems: 'center', gap: 1.5 },
  priceText: { flexShrink: 1, textAlign: 'center', fontFamily: DISPLAY_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },

  traitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 4 },
  traitRowCompact: { gap: 2.5 },
  trait: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  traitCompact: { paddingHorizontal: 4.5, paddingVertical: 1.5 },
  traitText: { fontFamily: BODY_FONT, fontWeight: '800' },

  tool: { flex: 1, minWidth: 0, minHeight: 70, alignItems: 'center', justifyContent: 'center', gap: 1, paddingVertical: 6, paddingHorizontal: 3, backgroundColor: PAPER.stickerWhite, borderRadius: 13, borderWidth: 1.5, borderBottomWidth: 4, borderColor: '#BCA380' },
  toolTight: { paddingHorizontal: 2, minHeight: 66 },
  toolRow: { flexDirection: 'row', minHeight: 56, gap: 8, paddingVertical: 6, borderRadius: 15, backgroundColor: '#FFF8E8' },
  toolRowTight: { minHeight: 38, paddingVertical: 3, gap: 6 },
  toolStitch: { position: 'absolute', top: 3, right: 3, bottom: 3, left: 3, borderRadius: 11, borderWidth: 1.25, borderStyle: 'dashed', borderColor: 'rgba(92, 68, 44, 0.34)' },
  toolStitchLight: { borderColor: 'rgba(255, 250, 238, 0.6)' },
  toolWords: { flexShrink: 1, minWidth: 0, alignItems: 'flex-start' },
  toolWordsUnder: { maxWidth: '100%', alignItems: 'center', gap: 1 },
  toolOn: { backgroundColor: '#8A4B0F', borderColor: '#5F320A' },
  toolFree: { backgroundColor: '#2C7A4B', borderColor: '#17492C' },
  toolStop: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  toolOff: { opacity: 0.45, borderBottomWidth: 1.5 },
  toolLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', flexShrink: 1 },
  toolCost: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  toolCostText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
});
