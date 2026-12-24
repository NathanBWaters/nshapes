/**
 * Shared tactile papercraft primitives, glyphs, peel-pop cards, and stage feedback
 * hooks used across `StyleStoreModal`, `WardrobeUnlockView`, and `WardrobeUnlockModal`.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable, StyleSheet, Text, View,
  type DimensionValue, type StyleProp, type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withSequence,
  withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { Circle, Path, Polygon, Rect, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { CraftIcon } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { PAPER } from '@/utils/colors';
import {
  BTN_PRESS, EASE, MS, OVERLAP, PHASE, SCALE, SPRING, SQUASH_TIER,
  reducedFadeMs, stayDelay, staySequence, stayTiming, volumeScale,
} from '@/utils/motion';
import {
  SkeletalRigRenderer,
  type CharacterAppearanceDef, type EmoteDef, type EyeStyleId, type RigReactionEvent, type RigReactionType,
} from '@/rig';
import type { CosmeticSwatchOption } from '@/rig/cosmetics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const INK = PAPER.ink;
export type HubPlateKind = keyof typeof NB3_HUB_SLICES;

export const cancelShared = (...vals: SharedValue<number>[]) => { for (const v of vals) cancelAnimation(v); };

export const HubPlate: React.FC<{ kind: HubPlateKind }> = React.memo(function HubPlate({ kind }) {
  const { slice, edgeWidth } = NB3_HUB_SLICES[kind];
  return <NineSlicePlate source={NB3_HUB_ASSETS[kind]} slice={slice} edgeWidth={edgeWidth} />;
});

export const isSwatchSelected = (opt: CosmeticSwatchOption, activeSwatchId?: string | null): boolean =>
  opt.isDefault ? !activeSwatchId || activeSwatchId === opt.aliasSwatchId : activeSwatchId === opt.value;

export function useRigStageFeedback() {
  const [activeEmote, setActiveEmote] = useState<EmoteDef | null>(null);
  const [emotePlayId, setEmotePlayId] = useState(0);
  const [reaction, setReaction] = useState<RigReactionEvent | null>(null);
  const reactionSeqRef = useRef(0);

  const triggerReaction = useCallback((type: RigReactionType) => {
    reactionSeqRef.current += 1;
    setReaction({ type, id: reactionSeqRef.current });
  }, []);

  const playEmoteOnStage = useCallback((emote: EmoteDef | null) => {
    setActiveEmote(emote);
    if (emote) setEmotePlayId((n) => n + 1);
  }, []);

  return { activeEmote, setActiveEmote, emotePlayId, playEmoteOnStage, reaction, setReaction, triggerReaction };
}

export const EyeFaceThumb: React.FC<{
  character: CharacterAppearanceDef; eyeStyle: EyeStyleId; size: number; coat?: string; iris?: string;
}> = React.memo(function EyeFaceThumb({ character, eyeStyle, size, coat, iris }) {
  return (
    <SkeletalRigRenderer
      character={character} eyeStyle={eyeStyle} coat={coat} iris={iris} emotion="neutral"
      size={size} animate={false} lightweight closeup="face" blinkStageOverride={0}
    />
  );
});

const isSvgComp = (c: unknown): boolean =>
  typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);
const HAS_DIORAMA_SVG = isSvgComp(Svg) && isSvgComp(Path) && isSvgComp(Polygon) && isSvgComp(Rect);
const HAS_DIORAMA_CIRCLE = isSvgComp(Circle);

export const NewBookmarkRibbon: React.FC = React.memo(function NewBookmarkRibbon() {
  return (
    <View style={wardrobeSt.newBookmarkHost}>
      <HubPlate kind="ribbonNewRed" />
      <Text style={wardrobeSt.newBookmarkText} numberOfLines={1}>NEW</Text>
    </View>
  );
});

export const LockedPadlockGlyph: React.FC<{ size?: number; light?: boolean }> = React.memo(
  function LockedPadlockGlyph({ size = 13, light = false }) {
    const bodyFill = light ? '#CFC2AE' : '#7C7062';
    const strokeCol = light ? '#3E3228' : '#5E5347';
    if (!HAS_DIORAMA_SVG) return <Icon name="lorc/padlock" size={size} color={bodyFill} noShadow />;
    return (
      <Svg width={size} height={size} viewBox="0 0 16 16">
        <Path d="M 5.2 7 V 5.2 C 5.2 3.3 6.45 2.1 8 2.1 C 9.55 2.1 10.8 3.3 10.8 5.2 V 7" fill="none" stroke={strokeCol} strokeWidth={1.8} strokeLinecap="round" />
        <Rect x={3.4} y={6.8} width={9.2} height={7.2} rx={1.8} fill={bodyFill} stroke={strokeCol} strokeWidth={1.1} />
        <Rect x={4.4} y={7.7} width={7.2} height={1.2} rx={0.6} fill={light ? '#ECE2D2' : '#96897A'} fillOpacity={0.55} />
        {HAS_DIORAMA_CIRCLE && <Circle cx={8} cy={10.4} r={1.15} fill={light ? '#3E3228' : '#CFC3B0'} />}
      </Svg>
    );
  }
);

const MutedTaupeStar: React.FC<{ size?: number }> = React.memo(function MutedTaupeStar({ size = 9.5 }) {
  if (!HAS_DIORAMA_SVG) return <View style={[wardrobeSt.mutedStarDot, { width: size * 0.7, height: size * 0.7, borderRadius: size }]} />;
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Polygon points="8,1.5 10.05,5.6 14.6,6.25 11.3,9.45 12.1,14 8,11.85 3.9,14 4.7,9.45 1.4,6.25 5.95,5.6" fill="#7C7062" stroke="#62574B" strokeWidth={0.85} strokeLinejoin="round" />
    </Svg>
  );
});

export const TealShieldBadge: React.FC<{ size?: number }> = React.memo(function TealShieldBadge({ size = 16 }) {
  if (!HAS_DIORAMA_SVG) return <CraftIcon name="check-badge" size={size} />;
  return (
    <Svg width={size} height={Math.round(size * 1.1)} viewBox="0 0 18 20">
      <Path d="M 9 1.6 L 15.8 4.1 V 9.8 C 15.8 14.1 12.8 17 9 18.5 C 5.2 17 2.2 14.1 2.2 9.8 V 4.1 Z" fill="#39857C" stroke="#225750" strokeWidth={1.35} strokeLinejoin="round" />
      <Path d="M 9 3.6 L 13.8 5.4 V 9.6 C 13.8 12.8 11.6 15.0 9 16.2 C 6.4 15.0 4.2 12.8 4.2 9.6 V 5.4 Z" fill="#53A399" stroke="#DCF2EE" strokeOpacity={0.75} strokeWidth={0.95} strokeLinejoin="round" />
      <Path d="M 9 3.9 V 15.9 C 11.5 14.8 13.6 12.6 13.6 9.6 V 5.5 Z" fill="#2D7169" fillOpacity={0.45} />
    </Svg>
  );
});

export const LockedHintLabel: React.FC<{ hint: string }> = React.memo(function LockedHintLabel({ hint }) {
  const starMatch = /^(.*?)\s*(★+)$/.exec(hint.trim());
  if (!starMatch) return <Text style={wardrobeSt.lockedCaptionText} numberOfLines={1}>{hint}</Text>;
  const prefix = starMatch[1].trim();
  return (
    <View style={wardrobeSt.lockedHintInline}>
      {prefix.length > 0 && <Text style={wardrobeSt.lockedCaptionText} numberOfLines={1}>{prefix}</Text>}
      <View style={wardrobeSt.lockedStarsRow}>
        {Array.from({ length: starMatch[2].length }).map((_, idx) => <MutedTaupeStar key={idx} size={9.5} />)}
      </View>
    </View>
  );
});

export interface StyleStoreStickerCardProps {
  testID?: string; selected: boolean; animatePeel?: boolean; peelSign?: 1 | -1;
  onPress: () => void; accessibilityLabel?: string; style?: StyleProp<ViewStyle>; children: React.ReactNode;
}

/** Mounted ONLY for the single card just equipped; idle/unselected tiles keep 0 Reanimated shared values. */
const StyleStorePeelStickerCard: React.FC<StyleStoreStickerCardProps> = React.memo(
  function StyleStorePeelStickerCard({ testID, selected, peelSign = 1, onPress, accessibilityLabel, style, children }) {
    const reducedMotion = useReducedMotion();
    const pressed = useSharedValue(0);
    const peelY = useSharedValue(0);
    const peelScaleY = useSharedValue(1);
    const peelRot = useSharedValue(0);
    const equipFade = useSharedValue(1);

    useEffect(() => {
      cancelShared(peelY, peelScaleY, peelRot, equipFade);
      if (reducedMotion) {
        const dur = reducedFadeMs(MS.feedback);
        equipFade.value = staySequence(
          stayTiming(0.76, { duration: dur, easing: EASE.ui }),
          stayTiming(1, { duration: dur, easing: EASE.ui })
        );
        return;
      }
      peelY.value = withSequence(withTiming(-5, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }), withSpring(0, SPRING.lively));
      peelScaleY.value = withSequence(
        withTiming(SCALE.pop, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }),
        withTiming(SQUASH_TIER.ui.squashY, { duration: PHASE.uiGatherMs, easing: EASE.ui }),
        withSpring(1, SPRING.lively)
      );
      peelRot.value = withSequence(withTiming(peelSign * 2.2, { duration: BTN_PRESS.pressInMs, easing: EASE.popSoft }), withSpring(0, SPRING.lively));
    }, [peelSign, reducedMotion, peelY, peelScaleY, peelRot, equipFade]);

    useEffect(() => () => cancelShared(pressed, peelY, peelScaleY, peelRot, equipFade), [pressed, peelY, peelScaleY, peelRot, equipFade]);

    const handlePressIn = useCallback(() => {
      cancelAnimation(pressed);
      pressed.value = reducedMotion
        ? stayTiming(1, { duration: reducedFadeMs(BTN_PRESS.pressInMs), easing: EASE.ui })
        : withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui });
    }, [pressed, reducedMotion]);

    const handlePressOut = useCallback(() => {
      cancelAnimation(pressed);
      pressed.value = reducedMotion
        ? stayTiming(0, { duration: reducedFadeMs(BTN_PRESS.pressInMs), easing: EASE.ui })
        : withSpring(0, SPRING.snappy);
    }, [pressed, reducedMotion]);

    const cardAnimStyle = useAnimatedStyle(() => {
      if (reducedMotion) {
        return {
          opacity: equipFade.value * (1 - pressed.value * (1 - BTN_PRESS.reducedOpacity)),
          transform: [{ translateY: 0 }, { scaleX: 1 }, { scaleY: 1 }, { rotate: '0deg' }],
        };
      }
      const vol = volumeScale(peelScaleY.value, SQUASH_TIER.ui.conserve);
      return {
        transform: [
          { translateY: peelY.value + pressed.value * BTN_PRESS.smallTranslateY },
          { scaleX: vol.scaleX * (1 + pressed.value * (SQUASH_TIER.ui.stretchY - 1)) },
          { scaleY: vol.scaleY * (1 - pressed.value * (1 - SQUASH_TIER.ui.squashY)) },
          { rotate: `${peelRot.value}deg` },
        ],
      };
    });

    return (
      <AnimatedPressable
        testID={testID} onPress={onPress} onPressIn={handlePressIn} onPressOut={handlePressOut}
        accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={accessibilityLabel}
        style={[style, cardAnimStyle]}
      >
        {children}
      </AnimatedPressable>
    );
  }
);

export const StyleStoreStickerCard: React.FC<StyleStoreStickerCardProps> = React.memo(
  function StyleStoreStickerCard({ animatePeel = false, ...rest }) {
    const reducedMotion = useReducedMotion();
    if (rest.selected && animatePeel) return <StyleStorePeelStickerCard {...rest} />;
    return (
      <Pressable
        testID={rest.testID} onPress={rest.onPress} accessibilityRole="button"
        accessibilityState={{ selected: rest.selected }} accessibilityLabel={rest.accessibilityLabel}
        style={({ pressed }) => [
          rest.style,
          pressed && (reducedMotion ? wardrobeSt.itemCardPressedReduced : wardrobeSt.itemCardPressed),
        ]}
      >
        {rest.children}
      </Pressable>
    );
  }
);

export const EquippedBadgePop: React.FC<{ style?: StyleProp<ViewStyle>; children: React.ReactNode }> = React.memo(
  function EquippedBadgePop({ style, children }) {
    const reducedMotion = useReducedMotion();
    const scale = useSharedValue(reducedMotion ? 1 : 0.45);
    const opacity = useSharedValue(0);

    useEffect(() => {
      cancelShared(scale, opacity);
      if (reducedMotion) {
        scale.value = 1;
        opacity.value = stayTiming(1, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui });
        return () => cancelShared(scale, opacity);
      }
      scale.value = stayDelay(OVERLAP.primaryMs, withSpring(1, SPRING.playful));
      opacity.value = stayDelay(OVERLAP.primaryMs, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
      return () => cancelShared(scale, opacity);
    }, [reducedMotion, scale, opacity]);

    const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
    return <Animated.View style={[style, animStyle]}>{children}</Animated.View>;
  }
);

export interface StoreGridTileProps {
  testID: string; selected: boolean; unlocked?: boolean; isNew?: boolean;
  newTestID?: string; lockedTestID?: string; shortHint?: string; animatePeel: boolean;
  peelSign: 1 | -1; accessibilityLabel: string; isWide: boolean; width: DimensionValue;
  name: string; nameLines?: number; fitNameCompact?: boolean; tagline?: string;
  wrapLabel?: boolean; badgeIcon?: 'check' | 'shield'; onPress: () => void; media: React.ReactNode;
}

export const StoreGridTile: React.FC<StoreGridTileProps> = React.memo(function StoreGridTile({
  testID, selected, unlocked = true, isNew = false, newTestID, lockedTestID, shortHint,
  animatePeel, peelSign, accessibilityLabel, isWide, width, name, nameLines = 1,
  fitNameCompact = false, tagline, wrapLabel = false, badgeIcon = 'check', onPress, media,
}) {
  const plateKind: HubPlateKind = !unlocked ? 'cardLocked' : selected ? 'cardEquipped' : 'cardCream';
  const labels = (
    <>
      <Text style={[wardrobeSt.itemName, !isWide && wardrobeSt.itemNameCompact, !unlocked && wardrobeSt.itemNameLocked]} numberOfLines={nameLines} adjustsFontSizeToFit={fitNameCompact && !isWide} minimumFontScale={0.76}>
        {name}
      </Text>
      {isWide && tagline ? <Text style={wardrobeSt.itemTagline} numberOfLines={2}>{tagline}</Text> : null}
      {!unlocked && shortHint ? (
        <View style={wardrobeSt.lockedCaptionRow} testID={lockedTestID}><LockedHintLabel hint={shortHint} /></View>
      ) : null}
    </>
  );

  return (
    <StyleStoreStickerCard testID={testID} selected={selected} animatePeel={animatePeel} peelSign={peelSign} onPress={onPress} accessibilityLabel={accessibilityLabel} style={[wardrobeSt.itemCard, !isWide && wardrobeSt.itemCardCompact, { width }]}>
      <HubPlate kind={plateKind} />
      {!unlocked && <View pointerEvents="none" style={wardrobeSt.lockedCornerPadlock}><LockedPadlockGlyph size={13} /></View>}
      {isNew && <View style={wardrobeSt.newCornerRibbonWrap} testID={newTestID}><NewBookmarkRibbon /></View>}
      {selected && !isNew && (
        <EquippedBadgePop style={wardrobeSt.wornCornerCheck}>
          {badgeIcon === 'shield' ? <TealShieldBadge size={16} /> : <CraftIcon name="check-badge" size={18} />}
        </EquippedBadgePop>
      )}
      {media}
      {wrapLabel ? <View style={wardrobeSt.itemLabelBlock}>{labels}</View> : labels}
    </StyleStoreStickerCard>
  );
});

export const wardrobeSt = StyleSheet.create({
  itemCard: { position: 'relative', paddingVertical: 12, paddingHorizontal: 10, alignItems: 'center', gap: 5, overflow: 'visible' },
  itemCardCompact: { height: 108, paddingTop: 8, paddingBottom: 11, paddingHorizontal: 5, justifyContent: 'space-between', gap: 2 },
  itemCardPressed: { transform: [{ translateY: BTN_PRESS.smallTranslateY }, { scale: BTN_PRESS.scale }] },
  itemCardPressedReduced: { opacity: BTN_PRESS.reducedOpacity },
  itemLabelBlock: { width: '100%', alignItems: 'center', gap: 1.5 },
  itemName: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: INK, textAlign: 'center', width: '100%' },
  itemNameCompact: { fontSize: 9.4, lineHeight: 11.5, letterSpacing: -0.25 },
  itemNameLocked: { color: '#3A2E24' },
  itemTagline: { fontFamily: BODY_FONT, fontSize: 10.5, lineHeight: 13.5, color: INK, opacity: 0.72, textAlign: 'center', minHeight: 27 },
  newCornerRibbonWrap: { position: 'absolute', top: 3, right: -3, zIndex: 6 },
  newBookmarkHost: { position: 'relative', minWidth: 44, height: 19, alignItems: 'center', justifyContent: 'center', paddingLeft: 10, paddingRight: 6, paddingBottom: 1.5 },
  newBookmarkText: { fontFamily: DISPLAY_FONT, fontSize: 8.4, fontWeight: '900', letterSpacing: 0.45, color: '#FFFFFF' },
  mutedStarDot: { backgroundColor: '#7C7062' },
  lockedCornerPadlock: { position: 'absolute', top: 6, left: 6, zIndex: 4 },
  wornCornerCheck: { position: 'absolute', top: 5, right: 5, zIndex: 5, alignItems: 'center', justifyContent: 'center' },
  lockedCaptionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, maxWidth: '100%' },
  lockedHintInline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2.5, maxWidth: '100%' },
  lockedStarsRow: { flexDirection: 'row', alignItems: 'center', gap: 0.5, flexShrink: 0 },
  lockedCaptionText: { fontFamily: BODY_FONT, flexShrink: 1, fontSize: 9.5, fontWeight: '800', color: '#5A4A38' },
});
