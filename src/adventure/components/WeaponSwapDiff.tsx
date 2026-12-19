/**
 * Pure Before -> After rule-diff & celebratory swap visualization shared across
 * WeaponExplainer, Adventure Swap Lens Tray/Drawer, Starfall Summit Swap Forge,
 * and Trophy Blueprint Vault.
 *
 * Strictly follows `WeaponUpgradeDelta.tsx`'s boundary: `WeaponSwapDiff` renders
 * ONLY Before -> After rule replacement diffs (never weapon name, avatar, role,
 * or evolutions), preserving `WeaponExplainer.tsx` as the sole weapon card.
 */
import React, { useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Weapon } from '@/types';
import { useColorblind } from '@/utils/cardColors';
import { COLORS } from '@/utils/colors';
import { BTN_PRESS, EASE, MS, SCALE, SPRING, reducedFadeMs, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { SwapSlotKind, WeaponSwapDiffVM } from '../swaps/types';
import { SYNERGY_ATTR_META } from '../ui/synergyMeta';
import { INK, TactilePressable } from './ui';

const MOTION_INSTANT =
  typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

const PLAIN_SLOT_EYEBROWS: Readonly<Record<SwapSlotKind, string>> = {
  base_trigger: 'TRIGGER SWAP',
  evo_condition: 'EVOLUTION UNLOCK SWAP',
  trait: 'TRAIT SWAP',
  evo_rule: 'EVOLUTION RULE SWAP',
  cross_weapon: 'CROSS-WEAPON SWAP',
};

const applyCvdText = (text: string, colorblind: boolean): string => {
  if (!colorblind || !text) return text;
  return text
    .replace(/\bOrange\b(?!\s*\(O\))/g, 'Orange (O)')
    .replace(/\bBlue\b(?!\s*\(B\))/g, 'Blue (B)')
    .replace(/\bPurple\b(?!\s*\(P\))/g, 'Purple (P)');
};

const resolveSlotEyebrow = (diff: WeaponSwapDiffVM): string => {
  const base =
    diff.slotLabel && !/\bSlot\s+[A-Z]\b/i.test(diff.slotLabel)
      ? diff.slotLabel
      : PLAIN_SLOT_EYEBROWS[diff.slot] ?? 'TRIGGER SWAP';
  if (diff.targetScope !== 'weapon' && diff.targetEvoName) {
    const evoLabel = diff.targetEvoName.toUpperCase();
    return /\bEVOLUTION\b/i.test(base)
      ? `${base} · ${evoLabel}`
      : `${base} · EVOLUTION: ${evoLabel}`;
  }
  return base;
};

export interface WeaponSwapDiffProps {
  diff: WeaponSwapDiffVM;
  variant?: 'sentence' | 'compact';
  showEyebrow?: boolean;
  showPowerBadge?: boolean;
  showSynergyChips?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Pure Before -> After rule diff block.
 * - `sentence`: inline `prefixText` + rose struck-through pill + `→` + bold emerald/teal pill + `suffixText`
 * - `compact`: crisp 2-line `Before` (struck) / `After` (bold teal) layout
 */
export const WeaponSwapDiff: React.FC<WeaponSwapDiffProps> = ({
  diff,
  variant = 'sentence',
  showEyebrow = true,
  showPowerBadge = true,
  showSynergyChips = false,
  style,
  testID,
}) => {
  const colorblind = useColorblind();
  const textScale = useTextScale();

  const eyebrow = resolveSlotEyebrow(diff);
  const accent = diff.accent || '#0F766E';
  const prefix = applyCvdText(diff.prefixText.trim(), colorblind);
  const beforePhrase = applyCvdText(diff.beforePhrase.trim() || diff.beforeText.trim(), colorblind);
  const afterPhrase = applyCvdText(diff.afterPhrase.trim() || diff.afterText.trim(), colorblind);
  const suffix = applyCvdText(diff.suffixText.trim(), colorblind);
  const beforeFull = applyCvdText(diff.beforeText.trim() || beforePhrase, colorblind);
  const afterFull = applyCvdText(diff.afterText.trim() || afterPhrase, colorblind);
  const hasPowerBoost = Boolean(diff.powerBadge && diff.powerBadge !== 'Guaranteed');

  const bodyFontSize = scaleText(variant === 'compact' ? 12.5 : 13.5, textScale);
  const bodyLineHeight = Math.round(bodyFontSize * 1.38);

  const a11yLabel = `${eyebrow}: Before ${beforeFull}. After ${afterFull}${
    showPowerBadge && diff.powerBadge ? `. ${diff.powerBadge}` : ''
  }`;

  return (
    <View
      testID={testID}
      accessibilityLabel={a11yLabel}
      style={[
        st.box,
        variant === 'compact' && st.boxCompact,
        { borderColor: accent },
        style,
      ]}
    >
      {(showEyebrow || (showPowerBadge && Boolean(diff.powerBadge))) && (
        <View style={st.eyebrowRow}>
          {showEyebrow && (
            <View style={st.eyebrowLeft}>
              <Icon name={diff.icon} size={12} color={accent} noShadow />
              <Text
                style={[st.eyebrowText, { color: accent, fontSize: scaleText(11, textScale) }]}
              >
                {eyebrow}
              </Text>
            </View>
          )}
          {showPowerBadge && diff.powerBadge && (
            <View
              testID={testID ? `${testID}-power-badge` : undefined}
              style={[
                st.powerPill,
                hasPowerBoost ? st.powerPillBoost : st.powerPillGuaranteed,
              ]}
            >
              <Text
                style={[
                  st.powerPillText,
                  hasPowerBoost ? st.powerPillTextBoost : st.powerPillTextGuaranteed,
                  { fontSize: scaleText(11, textScale) },
                ]}
                numberOfLines={1}
              >
                {diff.powerBadge}
              </Text>
            </View>
          )}
        </View>
      )}

      {variant === 'sentence' ? (
        <View style={st.sentenceFlow}>
          {prefix.length > 0 && (
            <Text style={[st.plainText, { fontSize: bodyFontSize, lineHeight: bodyLineHeight }]}>
              {prefix}
            </Text>
          )}
          <View style={[st.beforePill, colorblind && st.beforePillCvd]}>
            <Text
              style={[
                st.beforePillText,
                { fontSize: bodyFontSize, lineHeight: bodyLineHeight },
              ]}
            >
              {colorblind ? `− ${beforePhrase}` : beforePhrase}
            </Text>
          </View>
          <Text
            style={[st.arrowText, { fontSize: bodyFontSize, lineHeight: bodyLineHeight }]}
            accessibilityElementsHidden
          >
            →
          </Text>
          <View style={[st.afterPill, colorblind && st.afterPillCvd]}>
            <Text
              style={[
                st.afterPillText,
                { fontSize: bodyFontSize, lineHeight: bodyLineHeight },
              ]}
            >
              {colorblind ? `+ ${afterPhrase}` : afterPhrase}
            </Text>
          </View>
          {suffix.length > 0 && (
            <Text style={[st.plainText, { fontSize: bodyFontSize, lineHeight: bodyLineHeight }]}>
              {suffix}
            </Text>
          )}
        </View>
      ) : (
        <View style={st.compactRows}>
          <View style={st.compactLine}>
            <View style={[st.compactTag, st.compactTagBefore, colorblind && st.beforePillCvd]}>
              <Text style={[st.compactTagBeforeText, { fontSize: scaleText(11, textScale) }]}>
                {colorblind ? '− BEFORE' : 'BEFORE'}
              </Text>
            </View>
            <Text
              style={[
                st.compactBeforeText,
                { fontSize: bodyFontSize, lineHeight: bodyLineHeight },
              ]}
            >
              {beforeFull}
            </Text>
          </View>
          <View style={st.compactLine}>
            <View style={[st.compactTag, st.compactTagAfter, colorblind && st.afterPillCvd]}>
              <Text style={[st.compactTagAfterText, { fontSize: scaleText(11, textScale) }]}>
                {colorblind ? '+ AFTER' : 'AFTER'}
              </Text>
            </View>
            <Text
              style={[
                st.compactAfterText,
                { fontSize: bodyFontSize, lineHeight: bodyLineHeight },
              ]}
            >
              {afterFull}
            </Text>
          </View>
        </View>
      )}

      {showSynergyChips && diff.addedSynergies.length > 0 && (
        <View style={st.synergyRow}>
          {diff.addedSynergies.map(attr => {
            const meta = SYNERGY_ATTR_META[attr];
            if (!meta) return null;
            return (
              <View
                key={attr}
                style={[
                  st.synergyChip,
                  { backgroundColor: meta.paleBg, borderColor: '#0F766E' },
                ]}
              >
                <Text style={st.synergyPlus}>+</Text>
                <Icon name={meta.icon} size={10} color={meta.color} noShadow />
                <Text style={[st.synergyLabel, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
                  {meta.label}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
};

export interface WeaponSwapCelebrationProps {
  weapon: Weapon;
  diff: WeaponSwapDiffVM;
  partnerWeapon?: Weapon | null;
  partnerDiff?: WeaponSwapDiffVM | null;
  eyebrow?: string;
  onDismiss?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Post-forge celebratory swap banner mirroring `WeaponUpgradeCelebration`:
 * animated weapon avatar pop (`SCALE.pop`, `MS.feedback`, `SPRING.snappy`) +
 * Before -> After diff(s) + newly linked Synergy chips.
 */
export const WeaponSwapCelebration: React.FC<WeaponSwapCelebrationProps> = ({
  weapon,
  diff,
  partnerWeapon,
  partnerDiff,
  eyebrow,
  onDismiss,
  style,
  testID,
}) => {
  const reduced = useReducedMotion();
  const textScale = useTextScale();
  const isCross = Boolean(partnerWeapon && partnerDiff);
  const resolvedEyebrow = eyebrow ?? (isCross ? 'CROSS-WEAPON SWAP FORGED!' : 'WEAPON SWAP FORGED!');

  const instant = MOTION_INSTANT;
  const cardScale = useSharedValue(instant || reduced ? 1 : 0.94);
  const cardOp = useSharedValue(instant ? 1 : 0);
  const avatarScale = useSharedValue(instant || reduced ? 1 : 0.86);

  useEffect(() => {
    if (instant) {
      cardScale.value = 1;
      cardOp.value = 1;
      avatarScale.value = 1;
      return;
    }
    cardOp.value = stayTiming(1, {
      duration: reduced ? reducedFadeMs(MS.quick) : MS.quick,
      easing: EASE.ui,
    });
    if (reduced) {
      cardScale.value = 1;
      avatarScale.value = 1;
    } else {
      cardScale.value = withSpring(1, SPRING.snappy);
      avatarScale.value = 0.86;
      avatarScale.value = withSequence(
        withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(1, SPRING.snappy)
      );
    }
    return () => {
      cancelAnimation(cardScale);
      cancelAnimation(cardOp);
      cancelAnimation(avatarScale);
    };
  }, [instant, reduced, weapon.id, diff.swapName, partnerWeapon?.id, cardScale, cardOp, avatarScale]);

  const cardAnim = useAnimatedStyle(() => ({
    opacity: cardOp.value,
    transform: [{ scale: cardScale.value }],
  }));
  const avatarAnim = useAnimatedStyle(() => ({
    transform: [{ scale: avatarScale.value }],
  }));

  return (
    <Animated.View style={[st.celebCard, cardAnim, style]} testID={testID}>
      <View style={st.celebHeader}>
        <Animated.View style={[st.celebAvatars, avatarAnim]}>
          <WeaponAvatar weapon={weapon} size={42} />
          {partnerWeapon && (
            <>
              <View style={st.crossSwapIcon}>
                <Icon name="lorc/body-swapping" size={14} color="#B45309" noShadow />
              </View>
              <WeaponAvatar weapon={partnerWeapon} size={42} />
            </>
          )}
        </Animated.View>

        <View style={st.celebTitleCol}>
          <View style={st.celebEyebrowRow}>
            <Icon name="delapouite/sparkles" size={13} color="#0F766E" noShadow />
            <Text style={[st.celebEyebrow, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
              {resolvedEyebrow}
            </Text>
          </View>
          <Text style={[st.celebName, { fontSize: scaleText(15, textScale) }]} numberOfLines={2}>
            {partnerWeapon ? `${weapon.name} ⇄ ${partnerWeapon.name}` : weapon.name}
          </Text>
        </View>

        {onDismiss && (
          <TactilePressable
            testID={testID ? `${testID}-dismiss` : undefined}
            accessibilityRole="button"
            accessibilityLabel="Dismiss swap summary"
            onPress={onDismiss}
            translateY={BTN_PRESS.smallTranslateY}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={st.dismissBtn}
          >
            <Text style={st.dismissText}>✕</Text>
          </TactilePressable>
        )}
      </View>

      {isCross && partnerWeapon && partnerDiff ? (
        <View style={st.crossStack}>
          <View style={st.crossPairBlock}>
            <Text style={[st.crossPairName, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>
              {weapon.name}
            </Text>
            <WeaponSwapDiff
              diff={diff}
              variant="compact"
              showEyebrow
              showPowerBadge
              showSynergyChips
              testID={testID ? `${testID}-diff-a` : undefined}
            />
          </View>
          <View style={st.crossPairBlock}>
            <Text style={[st.crossPairName, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>
              {partnerWeapon.name}
            </Text>
            <WeaponSwapDiff
              diff={partnerDiff}
              variant="compact"
              showEyebrow={false}
              showPowerBadge
              showSynergyChips
              testID={testID ? `${testID}-diff-b` : undefined}
            />
          </View>
        </View>
      ) : (
        <WeaponSwapDiff
          diff={diff}
          variant="sentence"
          showEyebrow
          showPowerBadge
          showSynergyChips
          testID={testID ? `${testID}-diff` : undefined}
        />
      )}
    </Animated.View>
  );
};

const st = StyleSheet.create({
  box: {
    backgroundColor: '#F0FDFA',
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 9,
    paddingVertical: 7,
    gap: 6,
    minWidth: 0,
  },
  boxCompact: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 5,
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    minWidth: 0,
  },
  eyebrowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
    flexShrink: 1,
    minWidth: 0,
  },
  powerPill: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    flexShrink: 0,
  },
  powerPillBoost: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  powerPillGuaranteed: {
    backgroundColor: '#CCFBF1',
    borderColor: '#0F766E',
  },
  powerPillText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.2,
  },
  powerPillTextBoost: {
    color: '#92400E',
  },
  powerPillTextGuaranteed: {
    color: '#065F46',
  },

  // Sentence variant
  sentenceFlow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  plainText: {
    color: INK,
    fontWeight: '600',
    flexShrink: 1,
    minWidth: 0,
  },
  beforePill: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
  },
  beforePillCvd: {
    borderStyle: 'dashed',
    borderColor: '#991B1B',
  },
  beforePillText: {
    color: '#991B1B',
    fontWeight: '700',
    textDecorationLine: 'line-through',
    flexShrink: 1,
    minWidth: 0,
  },
  arrowText: {
    color: INK,
    fontWeight: '900',
  },
  afterPill: {
    backgroundColor: '#CCFBF1',
    borderColor: '#0F766E',
    borderWidth: 1.5,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
  },
  afterPillCvd: {
    borderWidth: 2,
    borderColor: '#065F46',
  },
  afterPillText: {
    color: '#065F46',
    fontWeight: '900',
    flexShrink: 1,
    minWidth: 0,
  },

  // Compact variant
  compactRows: {
    gap: 4,
    minWidth: 0,
  },
  compactLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    minWidth: 0,
  },
  compactTag: {
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    marginTop: 1,
    flexShrink: 0,
  },
  compactTagBefore: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FCA5A5',
  },
  compactTagAfter: {
    backgroundColor: '#CCFBF1',
    borderColor: '#0F766E',
  },
  compactTagBeforeText: {
    color: '#991B1B',
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  compactTagAfterText: {
    color: '#065F46',
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  compactBeforeText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    color: '#991B1B',
    fontWeight: '600',
    textDecorationLine: 'line-through',
  },
  compactAfterText: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    color: '#065F46',
    fontWeight: '800',
  },

  // Added Synergy chips
  synergyRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    paddingTop: 2,
    minWidth: 0,
  },
  synergyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    maxWidth: '100%',
    flexShrink: 1,
  },
  synergyPlus: {
    fontSize: 11,
    fontWeight: '900',
    color: '#065F46',
  },
  synergyLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
    flexShrink: 1,
  },

  // Celebratory card
  celebCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#0F766E',
    borderBottomWidth: 4,
    padding: 11,
    gap: 9,
    minWidth: 0,
  },
  celebHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minWidth: 0,
  },
  celebAvatars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  crossSwapIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#D97706',
    alignItems: 'center',
    justifyContent: 'center',
  },
  celebTitleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  celebEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  celebEyebrow: {
    fontSize: 11,
    fontWeight: '900',
    color: '#0F766E',
    letterSpacing: 0.7,
    flexShrink: 1,
  },
  celebName: {
    fontSize: 15,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  dismissBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: COLORS.paperBeige,
    borderWidth: 1,
    borderColor: '#D6CFC4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  crossStack: {
    gap: 7,
    minWidth: 0,
  },
  crossPairBlock: {
    gap: 3,
    minWidth: 0,
  },
  crossPairName: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
});

export default WeaponSwapDiff;
