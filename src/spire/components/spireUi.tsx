/**
 * Shared Starfall Summit UI primitives & helpers deduplicating common
 * Co-Op ready barriers, ally target pickers, weapon-offer metadata, NB3 folder
 * tabs, crew row formations, and shared cardstock styles across `src/spire/components/`.
 */
import React, { useRef } from 'react';
import { StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperSurface, TornBanner, type CraftIconName } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { MAX_WEAPON_LEVEL } from '@/adventure/data/weaponStats';
import { getSynergyAttrMeta } from '@/adventure/ui/synergyMeta';
import type { OfferBadge } from '@/adventure/components/SharedCards';
import { AnimatedDisclosure } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import type { CharacterName } from '@/types';
import { clashesWithBelt, spireWeaponSynergyOverlap } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS } from '../engine/runState';
import type { SpireCoopPlayerView, SpireCoopReadyBarrier, SpireRun } from '../types';
import { SpireTactilePressable } from './SpireMotion';

/** Guard SVG primitive imports against partial Jest/RN mocks. */
export const isSvgEl = (v: unknown): boolean =>
  typeof v === 'function' || typeof v === 'string' || (typeof v === 'object' && v !== null);

/** Split 1–8 crew members into 1 balanced row (1–4P) or 2 balanced rows (5–8P). */
export function splitCrewRows<T>(members: readonly T[]): T[][] {
  if (members.length <= 4) return members.length > 0 ? [[...members]] : [];
  const topCount = Math.ceil(members.length / 2);
  return [members.slice(0, topCount), members.slice(topCount)];
}

/** Resolve the active Co-Op ally target for Shop gifting / Campfire triage. */
export function resolveTargetCoopAlly(
  allies: readonly SpireCoopPlayerView[] | undefined,
  selectedAllyId: string | null,
  fallback?: {
    allyName?: string;
    allyFighter?: CharacterName;
    allyHearts?: number;
    allyMaxHearts?: number;
    allyConnected?: boolean;
  },
) {
  const list = allies ?? [];
  const selected =
    list.find(a => a.playerId === selectedAllyId) ??
    list.find(a => a.connected) ??
    list[0] ??
    null;
  return {
    allies: list,
    id: selected?.playerId,
    name: selected?.name ?? fallback?.allyName ?? 'Ally',
    fighter: selected?.fighter ?? fallback?.allyFighter,
    hearts: selected?.hearts ?? fallback?.allyHearts ?? 5,
    maxHearts: selected?.maxHearts ?? fallback?.allyMaxHearts ?? 5,
    connected: selected?.connected ?? fallback?.allyConnected ?? false,
  };
}

/** Shared Co-Op phase-ready barrier status copy across Summit screens. */
export function formatCoopWaitText(
  ready: SpireCoopReadyBarrier,
  opts?: { duoWaitSuffix?: string; readySuffix?: string },
): string {
  const isSquad = (ready.totalPlayers ?? 2) > 2;
  if (ready.localReady && !ready.allyReady) {
    return isSquad
      ? `Waiting for ${ready.allyName} (${ready.readyCount ?? 1}/${ready.totalPlayers} ready)…`
      : `Waiting for ${ready.allyName}${opts?.duoWaitSuffix ?? ''}…`;
  }
  const sfxText = opts?.readySuffix ?? '';
  return isSquad ? `All allies ready${sfxText} ✓` : `${ready.allyName} is ready${sfxText} ✓`;
}

/** Shared Co-Op ready CTA button label, icon, and disabled state. */
export function getCoopReadyCta(
  ready: SpireCoopReadyBarrier | undefined,
  opts: { soloLabel: string; soloIcon: IconName; readyLabel: string; togetherLabel: string },
): { label: string; icon: IconName; disabled: boolean } {
  if (!ready) return { label: opts.soloLabel, icon: opts.soloIcon, disabled: false };
  const waiting = ready.localReady && !ready.allyReady;
  return {
    disabled: waiting,
    icon: waiting ? 'lorc/hourglass' : 'lorc/checked-shield',
    label: waiting
      ? `Waiting for ${ready.allyName}…`
      : ready.allyReady
        ? opts.togetherLabel
        : opts.readyLabel,
  };
}

export const SpireCoopReadyBanner: React.FC<{
  coopReady?: SpireCoopReadyBarrier;
  testID: string;
  compact?: boolean;
  showIcon?: boolean;
  duoWaitSuffix?: string;
  readySuffix?: string;
}> = ({ coopReady, testID, compact = false, showIcon = true, duoWaitSuffix, readySuffix }) => {
  const active = Boolean(coopReady && (coopReady.localReady || coopReady.allyReady));
  const lastReadyRef = useRef<SpireCoopReadyBarrier | null>(active && coopReady ? coopReady : null);
  if (active && coopReady) lastReadyRef.current = coopReady;
  const shown = active && coopReady ? coopReady : lastReadyRef.current;
  if (!shown) return null;
  const waiting = shown.localReady && !shown.allyReady;
  return (
    <AnimatedDisclosure visible={active}>
      <TornBanner
        tone="sage"
        icon={showIcon ? (waiting ? 'lorc/hourglass' : 'lorc/checked-shield') : undefined}
        testID={testID}
        contentStyle={compact ? spireUiStyles.coopBannerCompact : spireUiStyles.coopBannerInner}
      >
        <Text style={spireUiStyles.coopReadyText}>
          {formatCoopWaitText(shown, { duoWaitSuffix, readySuffix })}
        </Text>
      </TornBanner>
    </AnimatedDisclosure>
  );
};

/** Multi-ally pill picker shared by Shop gift targeting & Campfire heal/duo-forge targeting. */
export const SpireAllyTargetPicker: React.FC<{
  allies: readonly SpireCoopPlayerView[];
  selectedAllyId?: string;
  onSelect: (allyId: string) => void;
  label: string;
  containerTestID: string;
  itemTestIDPrefix: string;
  card?: boolean;
}> = ({ allies, selectedAllyId, onSelect, label, containerTestID, itemTestIDPrefix, card = false }) => {
  if (allies.length <= 1) return null;
  const pills = allies.map(ally => {
    const active = ally.playerId === selectedAllyId;
    return (
      <SpireTactilePressable
        key={ally.playerId}
        testID={`${itemTestIDPrefix}-${ally.playerId}`}
        small
        onPress={() => {
          sfx('click');
          onSelect(ally.playerId);
        }}
        style={[spireUiStyles.allyPill, active && spireUiStyles.allyPillActive]}
      >
        <FighterAvatar character={ally.fighter} size={18} animate={false} />
        <Text style={[spireUiStyles.allyPillText, active && spireUiStyles.allyPillTextActive]} numberOfLines={1}>
          {`${ally.name.split(' ')[0]} · ${ally.hearts}/${ally.maxHearts}♥`}
        </Text>
      </SpireTactilePressable>
    );
  });

  if (card) {
    return (
      <PaperSurface
        testID={containerTestID}
        tone="cream"
        stitched
        radius={11}
        borderColor={PAPER.teal}
        contentStyle={spireUiStyles.allyCardInner}
      >
        <Text style={spireUiStyles.allyLabelTeal}>{label}</Text>
        <View style={spireUiStyles.allyRow}>{pills}</View>
      </PaperSurface>
    );
  }
  return (
    <View style={spireUiStyles.allyRow} testID={containerTestID}>
      <Text style={spireUiStyles.allyLabelSage}>{label}</Text>
      {pills}
    </View>
  );
};

export interface WeaponOfferMeta {
  heldLv: number | undefined;
  isUpgrade: boolean;
  nextLv: number;
  needsSwap: boolean;
  synergyAttrs: ReturnType<typeof spireWeaponSynergyOverlap>;
  clashes: ReturnType<typeof clashesWithBelt>;
  badges: OfferBadge[];
}

/** Compute upgrade/swap/synergy/clash metadata & badges for a Summit weapon offer. */
export function computeWeaponOfferMeta(
  run: SpireRun,
  weaponId: string,
  offerLevel: number,
  opts: {
    mode: 'compact' | 'detailed';
    requireInBelt?: boolean;
    maxUpgradeOnly?: boolean;
  } = { mode: 'compact' },
): WeaponOfferMeta {
  const heldLv = opts.requireInBelt
    ? run.weapons.includes(weaponId)
      ? run.weaponLevels[weaponId]
      : undefined
    : run.weaponLevels[weaponId];
  const isUpgrade = opts.maxUpgradeOnly
    ? heldLv !== undefined && heldLv < MAX_WEAPON_LEVEL
    : heldLv !== undefined;
  const nextLv =
    heldLv !== undefined ? Math.min(MAX_WEAPON_LEVEL, Math.max(heldLv + 1, offerLevel)) : offerLevel;
  const beltFull = run.weapons.length >= MAX_SUMMIT_WEAPONS;
  const needsSwap = beltFull && heldLv === undefined;
  const synergyAttrs = isUpgrade ? [] : spireWeaponSynergyOverlap(run, weaponId);
  const clashes = isUpgrade ? [] : clashesWithBelt(run.weapons, weaponId);
  const badges: OfferBadge[] = [];

  if (opts.mode === 'compact') {
    if (isUpgrade && heldLv !== undefined) {
      badges.push(
        heldLv >= MAX_WEAPON_LEVEL
          ? { text: `MAXED (Lv ${MAX_WEAPON_LEVEL})`, bg: '#6B7280' }
          : { icon: 'delapouite/upgrade', text: `LV ${heldLv} → ${nextLv}`, bg: '#D97706' },
      );
    }
    if (synergyAttrs.length > 0) {
      const top = getSynergyAttrMeta(synergyAttrs[0]);
      badges.push({
        icon: top.icon,
        text:
          synergyAttrs.length > 1
            ? `SYNERGY: ${top.label.toUpperCase()} +${synergyAttrs.length - 1}`
            : `SYNERGY: ${top.label.toUpperCase()}`,
        bg: top.color,
      });
    }
    if (clashes.length > 0) {
      badges.push({ icon: 'lorc/laser-warning', text: 'CLASH', bg: '#B91C1C' });
    }
  } else {
    if (isUpgrade && heldLv !== undefined) {
      badges.push({ icon: 'delapouite/upgrade', text: `Level ${heldLv} → ${nextLv}`, bg: '#D97706' });
    }
    if (clashes.length > 0) {
      badges.push({
        icon: 'lorc/laser-warning',
        text:
          clashes.length > 1
            ? `CLASHES WITH ${clashes[0].partnerName.toUpperCase()} +${clashes.length - 1}`
            : `CLASHES WITH ${clashes[0].partnerName.toUpperCase()}`,
        bg: '#B45309',
      });
    }
  }

  return { heldLv, isUpgrade, nextLv, needsSwap, synergyAttrs, clashes, badges };
}

/** Synergy strip + clash caution panel rendered below detailed Shop/Reward weapon offers. */
export const SpireOfferSynergyNotes: React.FC<{
  synergyAttrs: ReturnType<typeof spireWeaponSynergyOverlap>;
  clashes: ReturnType<typeof clashesWithBelt>;
  synergyTestID: string;
  clashTestID: string;
  clashStyle?: 'caution' | 'shop';
}> = ({ synergyAttrs, clashes, synergyTestID, clashTestID, clashStyle = 'caution' }) => (
  <>
    {synergyAttrs.length > 0 && (() => {
      const primary = getSynergyAttrMeta(synergyAttrs[0]);
      const labelList = synergyAttrs.slice(0, 3).map(attr => getSynergyAttrMeta(attr).label).join(' · ');
      return (
        <View style={spireUiStyles.synergyStrip} testID={synergyTestID}>
          <Icon name={primary.icon} size={11} color={primary.color} noShadow />
          <Text style={[spireUiStyles.synergyText, { color: primary.color }]} numberOfLines={1}>
            {`Synergy: ${labelList}`}
          </Text>
        </View>
      );
    })()}
    {clashes.length > 0 && (
      <View style={spireUiStyles.clashBox} testID={clashTestID}>
        {clashes.map(c =>
          clashStyle === 'shop' ? (
            <View key={c.partnerId} style={spireUiStyles.clashShopRow}>
              <Icon name="lorc/laser-warning" size={12} color="#92400E" noShadow />
              <Text style={[spireUiStyles.clashText, spireUiStyles.flexOne]}>
                Clash with {c.partnerName}: {c.reason}
              </Text>
            </View>
          ) : (
            <Text key={c.partnerId} style={spireUiStyles.clashText}>
              Caution vs {c.partnerName}: {c.reason}
            </Text>
          ),
        )}
      </View>
    )}
  </>
);

export interface SpireFolderTabItem<T extends string> {
  id: T;
  label: string;
  icon: CraftIconName;
  iconSize?: number;
  badge?: string;
  accessibilityLabel?: string;
  testID: string;
}

/** Shared NB3 stitched manila folder tabs used by SpireSetup and SpireEncounterPreview. */
export function SpireFolderTabs<T extends string>({
  tabs,
  activeId,
  onSelect,
  compact = false,
  layout = 'stacked',
  testID,
  showShelfRule = false,
  innerStyle,
  containerStyle,
  overlay,
}: {
  tabs: readonly SpireFolderTabItem<T>[];
  activeId: T;
  onSelect: (id: T) => void;
  compact?: boolean;
  layout?: 'stacked' | 'inline';
  testID?: string;
  showShelfRule?: boolean;
  innerStyle?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  overlay?: React.ReactNode;
}): React.ReactElement {
  const { width: winW } = useWindowDimensions();
  const isNarrow = winW > 0 && winW < 360;
  const isStacked = layout === 'stacked';
  const isFourPlus = tabs.length >= 4;
  const defaultIconSize = isStacked
    ? (isNarrow || tabs.length >= 5 ? 22 : isFourPlus || compact ? 25 : 26)
    : (compact || isNarrow ? 15 : 17);

  return (
    <View style={containerStyle} testID={testID}>
      <View style={innerStyle} accessibilityRole="tablist">
        <View style={[spireUiStyles.nb3TabsRow, isFourPlus && spireUiStyles.nb3TabsRowFour]}>
          {tabs.map(item => {
            const active = activeId === item.id;
            const slice = active ? NB3_SUMMIT_SLICES.tabActive : NB3_SUMMIT_SLICES.tabInactive;
            const hasBadge = Boolean(item.badge);
            return (
              <SpireTactilePressable
                key={item.id}
                testID={item.testID}
                small
                accessibilityRole="tab"
                accessibilityLabel={item.accessibilityLabel ?? item.label}
                accessibilityState={{ selected: active }}
                hitSlop={{ top: 6, bottom: 4, left: 2, right: 2 }}
                onPress={() => onSelect(item.id)}
                style={[
                  WEB_POINTER,
                  WEB_TAP_CLEAN,
                  spireUiStyles.nb3TabBtn,
                  isStacked
                    ? (compact || isFourPlus ? spireUiStyles.nb3TabBtnStackedCompact : spireUiStyles.nb3TabBtnStacked)
                    : (compact ? spireUiStyles.nb3TabBtnCompact : spireUiStyles.nb3TabBtnInline),
                  isNarrow && isStacked && spireUiStyles.nb3TabBtnStackedNarrow,
                  active
                    ? (isStacked ? spireUiStyles.nb3TabActiveStacked : spireUiStyles.nb3TabActive)
                    : (isStacked ? spireUiStyles.nb3TabInactiveStacked : spireUiStyles.nb3TabInactive),
                ]}
              >
                <NineSlicePlate
                  source={active ? NB3_SUMMIT_ASSETS.tabActive : NB3_SUMMIT_ASSETS.tabInactive}
                  slice={slice.slice}
                  edgeWidth={slice.edgeWidth}
                  style={spireUiStyles.plateFill}
                />
                {isStacked ? (
                  <View style={spireUiStyles.nb3TabLabelCol}>
                    <View style={!active && spireUiStyles.nb3TabIconInactive}>
                      <CraftIcon name={item.icon} size={item.iconSize ?? defaultIconSize} />
                    </View>
                    <Text
                      adjustsFontSizeToFit
                      minimumFontScale={0.85}
                      style={[
                        spireUiStyles.nb3TabLabel,
                        spireUiStyles.nb3TabLabelStacked,
                        !compact && !isFourPlus && !isNarrow && spireUiStyles.nb3TabLabelStackedRegular,
                        isNarrow && spireUiStyles.nb3TabLabelStackedNarrow,
                        !active && spireUiStyles.nb3TabLabelInactive,
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  </View>
                ) : (
                  <View style={spireUiStyles.nb3TabLabelRow}>
                    <View style={!active && spireUiStyles.nb3TabIconInactive}>
                      <CraftIcon name={item.icon} size={item.iconSize ?? defaultIconSize} />
                    </View>
                    <Text
                      adjustsFontSizeToFit
                      minimumFontScale={0.82}
                      style={[
                        spireUiStyles.nb3TabLabel,
                        compact && spireUiStyles.nb3TabLabelCompact,
                        !active && spireUiStyles.nb3TabLabelInactive,
                      ]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                    {hasBadge ? (
                      <View style={spireUiStyles.nb3TabBadge}>
                        <Text numberOfLines={1} style={spireUiStyles.nb3TabBadgeText}>{item.badge}</Text>
                      </View>
                    ) : null}
                  </View>
                )}

                {hasBadge && isStacked ? (
                  <View pointerEvents="none" style={[spireUiStyles.nb3TabCornerBadge, active && spireUiStyles.nb3TabCornerBadgeActive]}>
                    <Text numberOfLines={1} style={spireUiStyles.nb3TabCornerBadgeText}>{item.badge}</Text>
                  </View>
                ) : null}
              </SpireTactilePressable>
            );
          })}
        </View>
      </View>
      {overlay}
      {showShelfRule && <View style={spireUiStyles.tabShelfRule} />}
    </View>
  );
}

export const spireUiStyles = StyleSheet.create({
  rootWalnut: { flex: 1, minHeight: 0, backgroundColor: PAPER.walnut, position: 'relative', overflow: 'hidden' },
  plateFill: { zIndex: 0 },
  fullImg: { width: '100%', height: '100%' },
  flexOne: { flex: 1, minHeight: 0 },
  flexMinZero: { flex: 1, minWidth: 0 },
  coopBannerInner: { justifyContent: 'center', paddingVertical: 5 },
  coopBannerCompact: { justifyContent: 'center', paddingVertical: 4 },
  coopReadyText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.tealDark },
  allyCardInner: { padding: 10, gap: 6 },
  allyRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  allyLabelSage: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7, color: PAPER.sageHeader },
  allyLabelTeal: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7, color: PAPER.teal },
  allyPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.cream,
    borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.teal, paddingHorizontal: 8, paddingVertical: 3.5,
  },
  allyPillActive: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  allyPillText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.teal, fontVariant: ['tabular-nums'] },
  allyPillTextActive: { color: '#FFFFFF' },
  synergyStrip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 6, paddingVertical: 1 },
  synergyText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800' },
  clashBox: { backgroundColor: '#FBF2D6', borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.goldDark, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6, gap: 2 },
  clashShopRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  clashText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#7C4B0C', lineHeight: 16 },
  fullPill: { backgroundColor: PAPER.goldBanner, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.goldDark, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1.5 },
  fullPillText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.5, color: '#6D460A' },
  nb3TabsRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  nb3TabsRowFour: { gap: 4 },
  nb3TabBtn: { flex: 1, flexBasis: 0, minWidth: 0, position: 'relative', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  nb3TabBtnInline: { minHeight: 38, paddingHorizontal: 10, paddingVertical: 7 },
  nb3TabBtnCompact: { minHeight: 34, paddingHorizontal: 6, paddingVertical: 5 },
  nb3TabBtnStacked: { minHeight: 58, paddingTop: 7, paddingBottom: 6, paddingHorizontal: 5 },
  nb3TabBtnStackedCompact: { minHeight: 54, paddingTop: 6, paddingBottom: 5, paddingHorizontal: 3 },
  nb3TabBtnStackedNarrow: { paddingHorizontal: 2 },
  nb3TabActive: { zIndex: 6, marginBottom: -3, paddingBottom: 10 },
  nb3TabActiveStacked: { zIndex: 6, marginBottom: -3, paddingBottom: 9 },
  nb3TabInactive: { zIndex: 1, marginTop: 4, minHeight: 34 },
  nb3TabInactiveStacked: { zIndex: 1, marginTop: 4 },
  nb3TabIconInactive: { opacity: 0.78 },
  nb3TabLabelCol: { position: 'relative', zIndex: 2, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, width: '100%' },
  nb3TabLabelRow: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, maxWidth: '100%' },
  nb3TabLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.15 },
  nb3TabLabelCompact: { fontSize: 12 },
  nb3TabLabelStacked: { fontSize: 11, lineHeight: 13, letterSpacing: 0.1, textAlign: 'center', maxWidth: '100%' },
  nb3TabLabelStackedRegular: { fontSize: 11.5, lineHeight: 14 },
  nb3TabLabelStackedNarrow: { letterSpacing: 0 },
  nb3TabLabelInactive: { color: '#5C4A3A', fontWeight: '800' },
  nb3TabBadge: { backgroundColor: PAPER.creamDeep, borderColor: PAPER.kraftDark, borderWidth: 1, borderRadius: 6, paddingHorizontal: 4, paddingVertical: 0.5 },
  nb3TabBadgeText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  nb3TabCornerBadge: {
    position: 'absolute', top: 4, right: 5, zIndex: 10, minWidth: 16,
    paddingHorizontal: 4, paddingVertical: 0.5, borderRadius: 999, borderWidth: 1,
    borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream, alignItems: 'center', justifyContent: 'center',
  },
  nb3TabCornerBadgeActive: { backgroundColor: PAPER.goldLight, borderColor: PAPER.goldEdge },
  nb3TabCornerBadgeText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, lineHeight: 12, fontWeight: '900', color: PAPER.ink },
  tabShelfRule: { height: 3.5, width: '100%', maxWidth: 560, borderRadius: 2, alignSelf: 'center', backgroundColor: PAPER.cream, borderBottomWidth: 1.5, borderBottomColor: 'rgba(38, 26, 17, 0.56)', marginTop: -1, zIndex: 4 },
  roundPaperBtn: {
    width: 36, height: 36, borderRadius: 18, borderWidth: 1.5, borderBottomWidth: 3,
    borderColor: '#C5AF8E', borderBottomColor: '#987E5C', backgroundColor: '#EFE4CE',
    alignItems: 'center', justifyContent: 'center', position: 'relative', flexShrink: 0, ...PAPER_SHADOW.sm,
  },
  roundPaperStitch: {
    position: 'absolute', top: 2.5, right: 2.5, bottom: 2.5, left: 2.5, borderRadius: 15,
    borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(116, 86, 52, 0.42)',
  },
  monoTabular: { fontFamily: MONO_FONT, fontVariant: ['tabular-nums'] },
});
