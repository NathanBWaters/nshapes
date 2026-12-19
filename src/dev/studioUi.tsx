/**
 * Shared dev-studio UI primitives, theme tokens, and query-param helpers.
 */
import React, { useEffect } from 'react';
import {
  ScrollView, StyleSheet, Text, View,
  type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import { TactilePressable } from '@/adventure/components/ui';
import Icon, { type IconName } from '@/components/Icon';
import { FIGHTERS } from '@/adventure/data/fighters';
import { SpotlightStorage, useSpotlightOptional } from '@/spotlight';
import type { CharacterName } from '@/types';
import { COLORS, RADIUS } from '@/utils/colors';
import { normalizeFighterName } from '@/utils/fighterMigration';
import { BTN_PRESS } from '@/utils/motion';

export const STUDIO_THEME = {
  ink: COLORS.slateCharcoal, paper: COLORS.paperBeige, ivory: COLORS.ivoryCard,
  white: COLORS.canvasWhite, yellow: COLORS.actionYellow, teal: '#0F766E',
  tealSurface: COLORS.tealSurface, coral: '#DA6D78', amber: '#B45309',
  parchment: '#F3E9D8', darkBg: '#0F172A', darkCard: '#162033',
  darkSurface: '#1E293B', darkBorder: '#334155', darkBorderSoft: '#475569',
  darkText: '#F1F5F9', darkMuted: '#94A3B8', sky: '#38BDF8', skyBorder: '#0284C7', pink: '#EC4899',
} as const;
const T = STUDIO_THEME;

export const firstParam = (raw?: string | string[]): string | undefined => (Array.isArray(raw) ? raw[0] : raw);

export function parseBoolParam(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  const v = raw.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' ? true : v === '0' || v === 'false' || v === 'no' ? false : fallback;
}

export function parseFloatParam(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
}

export function resolveDevFighter(raw?: string): CharacterName | undefined {
  if (!raw?.trim()) return undefined;
  const norm = normalizeFighterName(raw.trim()).toLowerCase();
  return FIGHTERS.find(f => f.name.toLowerCase() === norm)?.name;
}

export function useDevSpotlightMode(enable = false): void {
  const spotlight = useSpotlightOptional();
  const setAuto = spotlight?.setAutoEnabled;
  const dismiss = spotlight?.dismissTransient;
  useEffect(() => {
    if (!setAuto || !dismiss) return;
    if (enable) SpotlightStorage.resetAll();
    setAuto(enable);
    return () => { dismiss(); setAuto(true); };
  }, [setAuto, dismiss, enable]);
}

export type ChipTone = 'light' | 'fx' | 'preset' | 'dark' | 'primary' | 'teal' | 'coral' | 'pill';

export const StudioChip: React.FC<{
  label: string; active?: boolean; tone?: ChipTone; icon?: IconName;
  onPress: () => void; testID?: string; style?: StyleProp<ViewStyle>;
}> = ({ label, active, tone = 'light', icon, onPress, testID, style }) => {
  const isDark = tone === 'dark' || tone === 'primary';
  const base =
    tone === 'fx' ? studioStyles.fxChip
    : tone === 'preset' ? studioStyles.presetChip
    : tone === 'pill' ? studioStyles.pillChip
    : isDark ? studioStyles.darkChip
    : studioStyles.lightChip;
  const activeStyle = active
    ? (tone === 'fx' || tone === 'pill' ? studioStyles.chipYellow : tone === 'dark' ? studioStyles.darkChipActive : studioStyles.chipTeal)
    : null;
  const toneStyle =
    tone === 'primary' ? studioStyles.darkChipPrimary
    : tone === 'teal' ? studioStyles.chipTealSolid
    : tone === 'coral' ? studioStyles.chipCoral
    : null;
  const darkText =
    tone === 'primary' || tone === 'fx' || tone === 'pill' ||
    (tone === 'dark' && active) || ((tone === 'light' || tone === 'preset') && !active);
  const iconColor = darkText ? T.ink : isDark ? '#E2E8F0' : T.white;

  return (
    <TactilePressable
      testID={testID} onPress={onPress} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
      style={[base, activeStyle, toneStyle, style]}
      accessibilityRole="button" accessibilityState={{ selected: Boolean(active) }}
    >
      {icon && <Icon name={icon} size={13} color={iconColor} noShadow />}
      <Text style={[isDark ? studioStyles.darkChipText : studioStyles.lightChipText, darkText ? studioStyles.textInk : studioStyles.textLight]} numberOfLines={1}>
        {label}
      </Text>
    </TactilePressable>
  );
};

export const StudioHeader: React.FC<{
  eyebrow: string; title: string; onBack: () => void;
  backTestID?: string; backLabel?: string; bg?: string; eyebrowColor?: string;
  roundBack?: boolean; right?: React.ReactNode;
}> = ({ eyebrow, title, onBack, backTestID, backLabel = 'Back', bg = T.yellow, eyebrowColor, roundBack = true, right }) => (
  <View style={[studioStyles.header, { backgroundColor: bg }]}>
    <TactilePressable testID={backTestID} onPress={onBack} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
      style={[studioStyles.backBtn, !roundBack && studioStyles.backBtnSquare]} accessibilityRole="button" accessibilityLabel={backLabel}>
      <Icon name="ui/back-arrow" size={18} color={T.ink} noShadow />
    </TactilePressable>
    <View style={studioStyles.headerTitleCol}>
      <Text style={[studioStyles.eyebrow, eyebrowColor ? { color: eyebrowColor, opacity: 1 } : null]}>{eyebrow}</Text>
      <Text style={studioStyles.title} numberOfLines={1}>{title}</Text>
    </View>
    {right}
  </View>
);

export const StudioPanel: React.FC<{
  title?: string; icon?: IconName; iconColor?: string; dark?: boolean;
  right?: React.ReactNode; testID?: string; style?: StyleProp<ViewStyle>;
  titleStyle?: StyleProp<TextStyle>; children: React.ReactNode;
}> = ({ title, icon, iconColor, dark, right, testID, style, titleStyle, children }) => (
  <View style={[dark ? studioStyles.darkSection : studioStyles.panel, style]} testID={testID}>
    {(title || right) && (
      <View style={studioStyles.panelHeadRow}>
        {icon && <Icon name={icon} size={14} color={iconColor ?? T.yellow} noShadow />}
        {title && <Text style={[dark ? studioStyles.darkSectionTitle : studioStyles.panelTitle, titleStyle]}>{title}</Text>}
        {right}
      </View>
    )}
    {children}
  </View>
);

export const StudioStepper: React.FC<{
  valueText: string; onDec: () => void; onInc: () => void;
  decLabel?: string; incLabel?: string; decTestID?: string; incTestID?: string; valueTestID?: string;
}> = ({ valueText, onDec, onInc, decLabel = '−', incLabel = '+', decTestID, incTestID, valueTestID }) => (
  <View style={studioStyles.stepperGroup}>
    <TactilePressable testID={decTestID} accessibilityRole="button" pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
      onPress={onDec} style={studioStyles.stepperBtn}>
      <Text style={studioStyles.stepperText}>{decLabel}</Text>
    </TactilePressable>
    <View style={studioStyles.stepperValBox}>
      <Text style={studioStyles.stepperText} testID={valueTestID}>{valueText}</Text>
    </View>
    <TactilePressable testID={incTestID} accessibilityRole="button" pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
      onPress={onInc} style={studioStyles.stepperBtn}>
      <Text style={studioStyles.stepperText}>{incLabel}</Text>
    </TactilePressable>
  </View>
);

export const HorizontalChipRow: React.FC<{ testID?: string; children: React.ReactNode }> = ({ testID, children }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={studioStyles.horizRow} testID={testID}>
    {children}
  </ScrollView>
);

export const studioStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: T.paper },
  darkRoot: { flex: 1, backgroundColor: T.darkBg },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: 2, borderBottomColor: T.ink },
  backBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: T.ink, backgroundColor: T.white, alignItems: 'center', justifyContent: 'center' },
  backBtnSquare: { borderRadius: 10 },
  headerTitleCol: { flex: 1, minWidth: 140 },
  eyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.3, color: T.ink, opacity: 0.72 },
  title: { flexShrink: 1, fontSize: 16, fontWeight: '900', letterSpacing: 0.9, color: T.ink },
  panel: { backgroundColor: T.ivory, borderRadius: RADIUS.module, borderWidth: 2, borderColor: T.ink, padding: 12, gap: 8 },
  card: { backgroundColor: T.white, borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: T.ink, padding: 12, gap: 8 },
  panelHeadRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  panelTitle: { flexShrink: 1, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, color: T.ink },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  chipRowTight: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  horizRow: { flexDirection: 'row', gap: 5, paddingVertical: 1 },
  lightChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: T.ink, backgroundColor: T.paper },
  fxChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 6, borderWidth: 2, borderColor: T.ink, backgroundColor: T.white },
  presetChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: RADIUS.button, borderWidth: 1.5, borderBottomWidth: 3, borderColor: T.ink, backgroundColor: T.yellow },
  pillChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1.5, borderColor: T.ink, backgroundColor: T.white },
  darkChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: T.darkSurface, borderRadius: 7, borderWidth: 1, borderColor: T.darkBorderSoft, paddingHorizontal: 8, paddingVertical: 5 },
  darkChipActive: { backgroundColor: T.sky, borderColor: T.skyBorder },
  darkChipPrimary: { backgroundColor: T.yellow, borderColor: T.ink },
  chipYellow: { backgroundColor: T.yellow },
  chipTeal: { backgroundColor: T.tealSurface },
  chipTealSolid: { backgroundColor: T.teal },
  chipCoral: { backgroundColor: T.coral },
  lightChipText: { flexShrink: 1, fontSize: 11.5, fontWeight: '800' },
  darkChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800' },
  textInk: { color: T.ink },
  textLight: { color: T.white },
  darkSection: { backgroundColor: T.darkCard, borderRadius: 10, borderWidth: 1, borderColor: '#2B3A55', padding: 9, gap: 7 },
  darkSectionTitle: { flex: 1, flexShrink: 1, fontSize: 10.5, fontWeight: '900', letterSpacing: 1.1, color: '#F8FAFC' },
  darkSubLabel: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.9, color: T.darkMuted, marginTop: 2 },
  stepperGroup: { flexDirection: 'row', alignItems: 'center', borderWidth: 2, borderColor: T.ink, borderRadius: 7, overflow: 'hidden', backgroundColor: T.white },
  stepperBtn: { paddingHorizontal: 8, paddingVertical: 4, backgroundColor: T.yellow },
  stepperValBox: { paddingHorizontal: 8, paddingVertical: 4, borderLeftWidth: 1.5, borderRightWidth: 1.5, borderColor: T.ink },
  stepperText: { fontSize: 11.5, fontWeight: '900', color: T.ink, fontVariant: ['tabular-nums'] },
});
