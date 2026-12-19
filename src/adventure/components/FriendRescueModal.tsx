/**
 * Friend Rescue Modal: full scrollable friend picker + Golden Key cage-shatter celebration.
 */
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { band, sfx } from '@/audio';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, PaperRibbon, PaperTextureLayer, PaperTitle, StitchedButton, TheaterPedestal, WashiTape } from '@/components/papercraft';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { selectionHaptic, triggerHaptic } from '@/utils/haptics';
import {
  ARC, BTN_PRESS, EASE, MS, OVERLAP, SCALE, SPRING, STAGGER,
  exitMs, reducedFadeMs, reducedStaggerDelay, sampleArcPoint, sampleJumpArcY, stayTiming, volumeScale,
} from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { CharacterName } from '@/types';
import type { AdventureSave, FighterDef } from '../types';
import { FIGHTER_RESCUE_BADGES, getFighter, isAdvancedFighter } from '../data/fighters';
import { lockedFightersForKey, type MapKeyDef } from '../data/mapKeys';
import { companionVoice } from '../coach';
import CompanionBubble, { LivingBreath } from './CompanionBubble';
import { CageBarsSvg, CagePadlockSvg, GoldenKeyArt } from './RescueArt';
import { RotatingCaret } from './armoryHudShared';
import { FighterPassivesList } from './SharedCards';
import { HubPlate, NO_INSETS, Rise, cancelAll, insetStitchStyle } from './storybookChrome';
import { AnimatedDisclosure, DARK, INK, PopIn, TactilePressable } from './ui';

const KEY_SLIDE_MS = MS.move;
const KEY_TURN_AT = KEY_SLIDE_MS + OVERLAP.primaryMs;
const KEY_TURN_MS = MS.quick;
const BREAK_AT = KEY_TURN_AT + KEY_TURN_MS;
const DETAIL_AT = (k: number) => BREAK_AT + MS.feedback + OVERLAP.primaryMs + k * STAGGER.item;

interface Props {
  keyDef: MapKeyDef | null;
  save: AdventureSave;
  onRescue: (keyId: string, fighter: CharacterName) => void;
  onUseFighter: (fighter: CharacterName) => void;
  onClose: (deferred: boolean) => void;
  allowDefer?: boolean;
  rewardStepLabel?: string;
}

const FriendRescueModal: React.FC<Props> = ({
  keyDef, save, onRescue, onUseFighter, onClose, allowDefer = true, rewardStepLabel,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const reduced = useReducedMotion();
  const [rescued, setRescued] = useState<CharacterName | null>(null);
  const [selected, setSelected] = useState<CharacterName | null>(null);
  const [cagedList, setCagedList] = useState<FighterDef[]>([]);
  const rescuedRef = useRef(false);
  const closeFiredRef = useRef(false);
  const lastKeyDefRef = useRef<MapKeyDef | null>(keyDef);
  if (keyDef) lastKeyDefRef.current = keyDef;

  const openKeyId = keyDef?.id ?? null;
  useEffect(() => {
    if (!openKeyId) return;
    rescuedRef.current = false; closeFiredRef.current = false;
    const orderedLocked = lockedFightersForKey(save, keyDef);
    setCagedList(orderedLocked);
    setRescued(null); setSelected(orderedLocked[0]?.name ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKeyId]);

  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(
    Boolean(keyDef && (rescued || cagedList.length > 0)),
    { travelY: 28 }
  );

  useEffect(() => {
    if (!rendered && !openKeyId) {
      rescuedRef.current = false; closeFiredRef.current = false;
      setRescued(null); setSelected(null); setCagedList([]);
    }
  }, [rendered, openKeyId]);

  const activeKeyDef = keyDef ?? lastKeyDefRef.current;
  if (!rendered || !activeKeyDef || (!rescued && cagedList.length === 0)) return null;

  const chosenFighter = selected ? getFighter(selected) : cagedList[0];
  const handleConfirmRescue = () => {
    if (!chosenFighter || closing || rescuedRef.current) return;
    rescuedRef.current = true;
    sfx('confirm');
    onRescue(activeKeyDef.id, chosenFighter.name);
    setRescued(chosenFighter.name);
  };
  const handleCloseOnce = (deferred: boolean, afterAction?: () => void) => {
    if (closing || closeFiredRef.current) return;
    closeFiredRef.current = true;
    afterAction?.();
    onClose(deferred);
  };

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={() => { if (rescued || allowDefer) handleCloseOnce(!rescued); }}>
      <View testID="friend-rescue-modal" pointerEvents={closing ? 'none' : 'auto'} style={[st.overlay, { paddingTop: Math.max(insets.top + 8, 16), paddingBottom: Math.max(insets.bottom + 10, 16) }]}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]} />
        <Animated.View style={[st.frame, panelStyle]}>
          <CorrugatedFrame innerTone="navy" stitched framePadding={7} corrugatedDepth={6} radius={18} showStackedPages style={st.fullBox} innerStyle={st.corrugatedInner}>
            <PaperTextureLayer tone="navy" opacity={0.78} />
            <Animated.View style={[st.shrinkMax, contentStyle]}>
              {rescued ? (
                <RescueCelebration
                  key={rescued} fighter={rescued} currentFighter={save.selectedFighter} location={activeKeyDef.location} reduced={reduced}
                  onUse={() => handleCloseOnce(false, () => { sfx('confirm'); onUseFighter(rescued); })}
                  onKeep={() => handleCloseOnce(false, () => sfx('click'))}
                />
              ) : (
                <RescuePicker
                  keyDef={activeKeyDef} caged={cagedList}
                  selected={chosenFighter?.name ?? null} reduced={reduced} allowDefer={allowDefer} rewardStepLabel={rewardStepLabel}
                  onSelect={name => { sfx('click'); void selectionHaptic?.(); setSelected(name); }}
                  onConfirm={handleConfirmRescue}
                  onLater={() => handleCloseOnce(true, () => sfx('click'))}
                />
              )}
            </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const RescuePickerCard: React.FC<{
  fighter: FighterDef; index: number; count: number; isSelected: boolean; reduced: boolean; onSelect: (name: CharacterName) => void;
}> = ({ fighter: f, index, count, isSelected, reduced, onSelect }) => {
  const textScale = useTextScale();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const pressed = useSharedValue(0);
  const lean = useSharedValue(isSelected ? 1 : 0);

  useEffect(() => { lean.value = reduced ? (isSelected ? 1 : 0) : withSpring(isSelected ? 1 : 0, SPRING.snappy); }, [isSelected, reduced, lean]);
  useEffect(() => () => { cancelAnimation(pressed); cancelAnimation(lean); }, [pressed, lean]);

  const cardAnimStyle = useAnimatedStyle(() =>
    reduced
      ? { opacity: 1 - pressed.value * (1 - BTN_PRESS.reducedOpacity), transform: [{ scale: 1 }] }
      : { opacity: 1, transform: [{ scale: 1 - pressed.value * (1 - BTN_PRESS.scale) }] }
  );
  const portraitLeanStyle = useAnimatedStyle(() => ({ transform: reduced ? [] : [{ translateY: -lean.value * 2.5 }, { scale: 1 + lean.value * 0.06 }] }));

  return (
    <PopIn delay={reducedStaggerDelay(index, 4, STAGGER.card, reduced)}>
      <Animated.View style={cardAnimStyle}>
        <View style={[st.nb3PickerCard, isSelected && st.cardSelectedSurface]}>
          <HubPlate kind={isSelected ? 'cardEquipped' : 'cardCream'} edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }} />
          <View style={st.cardSurfaceContent}>
            <Pressable
              testID={`rescue-option-${f.name}`}
              onPress={() => onSelect(f.name)}
              onPressIn={() => { pressed.value = stayTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui }); }}
              onPressOut={() => { pressed.value = reduced ? stayTiming(0, { duration: BTN_PRESS.pressInMs, easing: EASE.ui }) : withSpring(0, SPRING.snappy); }}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`Select ${f.name} to rescue: ${f.summary}`}
              style={st.cardTop}
            >
              <View style={[st.cageThumb, isSelected && st.cageThumbSelected]}>
                <Animated.View style={portraitLeanStyle}>
                  <LivingBreath seedKey={`rescue-pick-${f.name}`} size={52}>
                    <FighterAvatar character={f.name} size={52} mood={isSelected ? 'anticipation' : 'urgent'} animate={false} />
                  </LivingBreath>
                </Animated.View>
                <View style={StyleSheet.absoluteFill} pointerEvents="none"><CageBarsSvg width={66} height={66} side="full" /></View>
                <View style={st.miniLock} pointerEvents="none"><CagePadlockSvg size={18} /></View>
              </View>
              <View style={st.cardInfo}>
                <View style={st.cardNameRow}>
                  <Text style={[st.cardName, { fontSize: scaleText(16, textScale) }]}>{f.name}</Text>
                  {FIGHTER_RESCUE_BADGES[f.name] && <View style={st.rolePill}><Text style={[st.rolePillText, { fontSize: scaleText(11, textScale) }]}>{FIGHTER_RESCUE_BADGES[f.name]}</Text></View>}
                  {isAdvancedFighter(f.name) && (
                    <View testID={`rescue-advanced-badge-${f.name}`} style={st.advancedPill}>
                      <Text style={[st.advancedPillText, { fontSize: scaleText(11, textScale) }]}>ADVANCED</Text>
                    </View>
                  )}
                  {isSelected && <View style={st.selectedPill}><Text style={[st.selectedPillText, { fontSize: scaleText(11, textScale) }]}>PICKED</Text></View>}
                </View>
                <Text style={[st.cardBlurb, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.35) }]} testID={`rescue-summary-${f.name}`}>{f.summary}</Text>
              </View>
            </Pressable>
            <View style={st.detailsBar}>
              <TactilePressable
                testID={`rescue-details-toggle-${f.name}`}
                onPress={e => { e?.stopPropagation?.(); sfx('click'); setDetailsOpen(v => !v); }}
                translateY={BTN_PRESS.smallTranslateY}
                hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
                accessibilityRole="button" accessibilityState={{ expanded: detailsOpen }}
                accessibilityLabel={`${detailsOpen ? 'Hide' : 'Show'} details for ${f.name}`}
                style={[st.detailsToggleBtn, st.detailsToggleRow]}
              >
                <Text style={[st.detailsToggleText, { fontSize: scaleText(11, textScale) }]}>{detailsOpen ? 'Hide details' : 'Details'}</Text>
                <RotatingCaret open={detailsOpen} size={11} color={PAPER.teal} />
              </TactilePressable>
            </View>
            <AnimatedDisclosure visible={detailsOpen} travelY={6}>
              <FighterPassivesList fighter={f.name} compact itemTestIdPrefix="rescue-passive" />
            </AnimatedDisclosure>
          </View>
        </View>
      </Animated.View>
    </PopIn>
  );
};

const RescuePicker: React.FC<{
  keyDef: MapKeyDef; caged: FighterDef[]; selected: CharacterName | null;
  reduced: boolean; allowDefer: boolean; rewardStepLabel?: string;
  onSelect: (name: CharacterName) => void; onConfirm: () => void; onLater: () => void;
}> = ({ keyDef, caged, selected, reduced, allowDefer, rewardStepLabel, onSelect, onConfirm, onLater }) => {
  const textScale = useTextScale();
  const { height: winH } = useWindowDimensions();
  const listMaxH = Math.max(140, Math.min(390, Math.round(winH * 0.44)));
  const chosen = caged.find(f => f.name === selected) ?? caged[0];

  useKeyboardNav({
    enabled: caged.length > 0, priority: KEY_PRIORITY.OVERLAY, onConfirm, onCancel: allowDefer ? onLater : undefined,
    onNavigate: dir => {
      if (caged.length <= 1) return;
      const curIdx = Math.max(0, caged.findIndex(f => f.name === chosen?.name));
      const next = caged[(curIdx + (dir === 'up' || dir === 'left' ? -1 : 1) + caged.length) % caged.length];
      if (next) onSelect(next.name);
    },
  });

  const subtitle = caged.length === 1
    ? 'Your last caged friend is waiting — unlock their cage!'
    : `Pick any of your ${caged.length} caged friends to free right now!`;

  return (
    <View style={st.shrinkMax} testID="rescue-picker">
      <View style={st.header}>
        <WashiTape variant="gold" angle={-14} width={44} height={13} style={[st.tape, { left: 10 }]} />
        <WashiTape variant="cream" angle={12} width={42} height={13} style={[st.tape, { right: 10 }]} />
        <View style={st.keyCrest}>
          <View pointerEvents="none" style={st.keyCrestStitch} />
          <Image source={NB3_ASSETS.mapIconKey} resizeMode="contain" accessibilityIgnoresInvertColors style={{ width: 40, height: 40 }} />
        </View>
        <PaperRibbon
          tone="gold" size="xs" stitched style={st.headerRibbon} textStyle={[st.headerRibbonText, { fontSize: scaleText(11, textScale) }]}
          label={rewardStepLabel ? `GOLDEN KEY · ${rewardStepLabel}` : `GOLDEN KEY · ${keyDef.location.toUpperCase()}`}
        />
        <PaperTitle text="FREE A FRIEND!" size={scaleText(23, textScale)} color={PAPER.goldLight} outlineColor={PAPER.ink} extrudeColor={PAPER.corrugatedDark} outlineWidth={2.4} extrudeDepth={2.4} />
        <Text style={[st.subtitle, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.4) }]}>{subtitle}</Text>
      </View>

      <ScrollView style={[st.list, { maxHeight: listMaxH }]} contentContainerStyle={st.listContent} showsVerticalScrollIndicator={false}>
        {caged.map((f, idx) => (
          <RescuePickerCard key={f.name} fighter={f} index={idx} count={caged.length} isSelected={f.name === chosen?.name} reduced={reduced} onSelect={onSelect} />
        ))}
      </ScrollView>

      <View style={st.footer}>
        <StitchedButton testID="rescue-confirm-btn" onPress={onConfirm} variant="gold" size="md" fullWidth accessibilityLabel={chosen ? `Free ${chosen.name}` : 'Free friend'}>
          <GoldenKeyArt size={22} />
          <Text numberOfLines={1} style={[st.confirmBtnText, { fontSize: scaleText(15, textScale) }]}>{chosen ? `FREE ${chosen.name.toUpperCase()}!` : 'FREE FRIEND!'}</Text>
        </StitchedButton>
        {allowDefer && (
          <TactilePressable testID="rescue-later-btn" onPress={onLater} translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" style={st.laterBtn}>
            <Text style={[st.laterBtnText, { fontSize: scaleText(12.5, textScale) }]}>Save key for later</Text>
          </TactilePressable>
        )}
      </View>
    </View>
  );
};

const CageBarHalf: React.FC<{ side: 'left' | 'right'; barsT: SharedValue<number>; barsO: SharedValue<number> }> = ({
  side, barsT, barsO,
}) => {
  const dir = side === 'left' ? -1 : 1;
  const style = useAnimatedStyle(() => {
    const t = barsT.value;
    return {
      opacity: barsO.value,
      transform: [
        { translateX: dir * 88 * t },
        { translateY: sampleJumpArcY(t, 28, ARC.jumpApexT) + 46 * t * t },
        { rotate: `${dir * (26 * t + 12 * t * t)}deg` },
      ],
    };
  });
  return <Animated.View pointerEvents="none" style={[st.cageOverlay, style]}><CageBarsSvg width={156} height={156} side={side} /></Animated.View>;
};

const RescueCelebration: React.FC<{
  fighter: CharacterName; currentFighter: CharacterName; location: string; reduced: boolean; onUse: () => void; onKeep: () => void;
}> = ({ fighter, currentFighter, location, reduced, onUse, onKeep }) => {
  const textScale = useTextScale();
  const { height: winH } = useWindowDimensions();
  const celMaxH = Math.max(240, Math.round(winH * 0.86));
  const def = getFighter(fighter);
  const voice = companionVoice(fighter);
  const [freed, setFreed] = useState(reduced);
  const [celDetailsOpen, setCelDetailsOpen] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useKeyboardNav({ enabled: true, priority: KEY_PRIORITY.OVERLAY, onConfirm: onUse, onCancel: onKeep });

  const keyT = useSharedValue(reduced ? 1 : 0);
  const keyRot = useSharedValue(0);
  const keyO = useSharedValue(reduced ? 0 : 1);
  const barsT = useSharedValue(0);
  const barsO = useSharedValue(reduced ? 0 : 1);
  const lockT = useSharedValue(0);
  const lockWiggle = useSharedValue(0);
  const lockO = useSharedValue(reduced ? 0 : 1);
  const ringScale = useSharedValue(0.5);
  const ringO = useSharedValue(0);
  const heroY = useSharedValue(0);
  const heroScaleY = useSharedValue(reduced ? 1 : 0.94);
  const heroO = useSharedValue(reduced ? 0 : 1);
  const unlockingO = useSharedValue(reduced ? 0 : 1);
  const unlockingY = useSharedValue(0);

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (reduced) {
      cancelAll(keyT, keyRot, keyO, barsT, barsO, lockT, lockWiggle, lockO, ringScale, ringO, heroY, heroScaleY, unlockingO, unlockingY);
      keyO.value = 0; barsO.value = 0; lockO.value = 0; ringO.value = 0; unlockingO.value = 0;
      heroY.value = 0; heroScaleY.value = 1;
      setFreed(true);
      heroO.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      band.cue('friendRescued');
      void triggerHaptic?.('success');
      return () => cancelAnimation(heroO);
    }

    keyT.value = withTiming(1, { duration: KEY_SLIDE_MS, easing: EASE.enter });
    keyRot.value = withDelay(KEY_TURN_AT, withTiming(90, { duration: KEY_TURN_MS, easing: EASE.ui }));
    lockWiggle.value = withDelay(KEY_TURN_AT, withSequence(
      withTiming(-7, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
      withTiming(7, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
      withTiming(-5, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
      withTiming(0, { duration: OVERLAP.primaryMs, easing: EASE.ui })
    ));
    timers.current.push(setTimeout(() => band.cue('keyFound'), KEY_TURN_AT));

    const unlockOutAt = Math.max(0, BREAK_AT - OVERLAP.exitContentLeadMs);
    const unlockOutDur = exitMs(MS.feedback);
    unlockingO.value = withDelay(unlockOutAt, withTiming(0, { duration: unlockOutDur, easing: EASE.exitSoft }));
    unlockingY.value = withDelay(unlockOutAt, withTiming(-10, { duration: unlockOutDur, easing: EASE.exitSoft }));

    keyO.value = withDelay(BREAK_AT, withTiming(0, { duration: exitMs(MS.quick), easing: EASE.exitSoft }));
    barsT.value = withDelay(BREAK_AT, withTiming(1, { duration: MS.move, easing: EASE.enterSoft }));
    barsO.value = withDelay(BREAK_AT + MS.feedback, withTiming(0, { duration: exitMs(MS.move), easing: EASE.exitSoft }));
    lockT.value = withDelay(BREAK_AT, withTiming(1, { duration: MS.move, easing: EASE.enter }));
    lockO.value = withDelay(BREAK_AT + OVERLAP.secondaryMs, withTiming(0, { duration: exitMs(MS.move), easing: EASE.exitSoft }));
    ringO.value = withDelay(BREAK_AT, withSequence(withTiming(0.88, { duration: OVERLAP.uiContentMs, easing: EASE.ui }), withTiming(0, { duration: MS.panel, easing: EASE.exitSoft })));
    ringScale.value = withDelay(BREAK_AT, withTiming(1.9, { duration: MS.panel, easing: EASE.enterSoft }));

    heroY.value = withSequence(
      withDelay(KEY_TURN_AT, withTiming(3, { duration: Math.round(KEY_TURN_MS * 0.7), easing: EASE.ui })),
      withDelay(Math.round(KEY_TURN_MS * 0.3), withTiming(-11, { duration: MS.feedback, easing: EASE.enter })),
      withSpring(0, SPRING.snappy)
    );
    heroScaleY.value = withSequence(
      withDelay(KEY_TURN_AT, withTiming(SCALE.windup, { duration: Math.round(KEY_TURN_MS * 0.7), easing: EASE.ui })),
      withDelay(Math.round(KEY_TURN_MS * 0.3), withTiming(1.12, { duration: Math.round(MS.feedback * 0.8), easing: EASE.enter })),
      withTiming(0.93, { duration: OVERLAP.secondaryMs, easing: EASE.ui }),
      withSpring(1, SPRING.playful)
    );
    timers.current.push(setTimeout(() => { setFreed(true); band.cue('friendRescued'); void triggerHaptic?.('success'); }, BREAK_AT));

    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      cancelAll(keyT, keyRot, keyO, barsT, barsO, lockT, lockWiggle, lockO, ringScale, ringO, heroY, heroScaleY, heroO, unlockingO, unlockingY);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fighter, reduced]);

  const unlockingStyle = useAnimatedStyle(() => ({ opacity: unlockingO.value, transform: [{ translateY: unlockingY.value }] }));
  const keyStyle = useAnimatedStyle(() => {
    const pt = sampleArcPoint(14, 26, 0, 0, keyT.value, -10, -0.15);
    return { opacity: keyO.value, transform: [{ translateX: pt.x }, { translateY: pt.y }, { rotate: `${keyRot.value}deg` }] };
  });
  const lockStyle = useAnimatedStyle(() => {
    const t = lockT.value;
    return { opacity: lockO.value, transform: [{ translateX: 14 * t }, { translateY: sampleJumpArcY(t, 12, 0.34) + 58 * t * t }, { rotate: `${lockWiggle.value + 32 * t}deg` }] };
  });
  const ringStyle = useAnimatedStyle(() => ({ opacity: ringO.value, transform: [{ scale: ringScale.value }] }));
  const heroStyle = useAnimatedStyle(() => {
    const vs = volumeScale(heroScaleY.value, 0.85, 0.82, 1.18);
    return { opacity: heroO.value, transform: [{ translateY: heroY.value }, { scaleX: vs.scaleX }, { scaleY: vs.scaleY }] };
  });

  return (
    <ScrollView style={{ maxHeight: celMaxH }} contentContainerStyle={st.celRoot} showsVerticalScrollIndicator={false} testID="rescue-celebration">
      <PaperRibbon
        tone="gold" size="xs" stitched style={st.headerRibbon} textStyle={[st.headerRibbonText, { fontSize: scaleText(11, textScale) }]}
        label={freed ? `FRIEND FREED · ${location.toUpperCase()}` : `GOLDEN KEY · ${location.toUpperCase()}`}
      />
      <View style={st.stage}>
        <View pointerEvents="none" style={st.pedestalUnder}><TheaterPedestal width={166} /></View>
        <Animated.View pointerEvents="none" style={[st.shockRing, ringStyle]} />
        <View style={[st.medallion, freed && st.medallionFreed]}>
          <View pointerEvents="none" style={st.medallionStitch} />
          <Animated.View style={heroStyle}>
            <FighterAvatar testID="rescue-celebration-avatar" character={fighter} size={112} mood={freed ? 'victory' : 'urgent'} reaction={freed ? { type: 'ecstatic', id: 1 } : null} animate={!reduced} />
          </Animated.View>
        </View>
        <CageBarHalf side="left" barsT={barsT} barsO={barsO} />
        <CageBarHalf side="right" barsT={barsT} barsO={barsO} />
        <Animated.View pointerEvents="none" style={[st.lockAnchor, lockStyle]}><CagePadlockSvg size={38} open={freed} /></Animated.View>
        <Animated.View pointerEvents="none" style={[st.keyAnchor, keyStyle]}><GoldenKeyArt size={50} /></Animated.View>
      </View>

      <View style={st.celHeadSlot}>
        {!reduced && (
          <Animated.View pointerEvents="none" style={[st.unlockingOverlay, unlockingStyle]}>
            <Text style={[st.celEyebrow, { fontSize: scaleText(12, textScale) }]}>UNLOCKING CAGE…</Text>
            <Text style={[st.celName, { fontSize: scaleText(25, textScale) }]}>{def.name}</Text>
            <Text style={[st.celBlurb, { fontSize: scaleText(13, textScale), lineHeight: Math.round(scaleText(13, textScale) * 1.4) }]}>{def.summary}</Text>
          </Animated.View>
        )}
        <Rise delay={reduced ? 0 : DETAIL_AT(0)} reduced={reduced} dy={12} style={st.celHead}>
          <Text style={[st.celEyebrow, { fontSize: scaleText(12, textScale) }]}>RESCUED!</Text>
          <Text style={[st.celName, { fontSize: scaleText(25, textScale) }]}>{def.name}</Text>
          <Text style={[st.celBlurb, { fontSize: scaleText(13, textScale), lineHeight: Math.round(scaleText(13, textScale) * 1.4) }]}>{def.summary}</Text>
        </Rise>
      </View>

      <Rise delay={reduced ? 0 : DETAIL_AT(1)} reduced={reduced} dy={12} style={st.celDetails}>
        <CompanionBubble character={fighter} text={`${voice.hello} ${voice.cheer} Thanks for springing me!`} mood="victory" animate={!reduced} avatarSize={34} />
        <TactilePressable
          testID="rescue-cel-details-toggle"
          onPress={() => { sfx('click'); setCelDetailsOpen(v => !v); }}
          translateY={BTN_PRESS.smallTranslateY}
          accessibilityRole="button" accessibilityState={{ expanded: celDetailsOpen }}
          accessibilityLabel={`${celDetailsOpen ? 'Hide' : 'Show'} ability details for ${def.name}`}
          style={[st.celDetailsToggleBtn, st.detailsToggleRow]}
        >
          <Text style={[st.celDetailsToggleText, { fontSize: scaleText(11.5, textScale) }]}>{celDetailsOpen ? 'Hide ability details' : 'Ability details'}</Text>
          <RotatingCaret open={celDetailsOpen} size={11.5} color={PAPER.goldLight} />
        </TactilePressable>
        <AnimatedDisclosure visible={celDetailsOpen} travelY={6}>
          <FighterPassivesList fighter={fighter} style={st.celPassives} />
        </AnimatedDisclosure>
      </Rise>

      <Rise delay={reduced ? 0 : DETAIL_AT(2)} reduced={reduced} dy={12} style={st.celActions}>
        <StitchedButton testID="rescue-use-fighter" onPress={onUse} variant="gold" size="md" fullWidth label={`PLAY AS ${def.name.toUpperCase()}!`} accessibilityLabel={`Play as ${def.name}`} textStyle={[st.confirmBtnText, { fontSize: scaleText(15, textScale) }]} />
        <StitchedButton testID="rescue-keep-fighter" onPress={onKeep} variant="dark" size="md" fullWidth label={`Keep ${currentFighter}`} textStyle={[st.keepBtnText, { fontSize: scaleText(13.5, textScale) }]} />
      </Rise>
    </ScrollView>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14 },
  backdrop: { backgroundColor: 'rgba(14, 21, 29, 0.84)' },
  frame: { width: '100%', maxWidth: 444, maxHeight: '94%', flexShrink: 1 },
  fullBox: { width: '100%', maxHeight: '100%', flexShrink: 1 },
  corrugatedInner: { flexShrink: 1, position: 'relative' },
  shrinkMax: { maxHeight: '100%', flexShrink: 1 },
  header: { position: 'relative', alignItems: 'center', paddingTop: 14, paddingBottom: 10, paddingHorizontal: 16, borderBottomWidth: 1.5, borderStyle: 'dashed', borderBottomColor: DARK.goldEdge(0.32), backgroundColor: 'rgba(18, 28, 38, 0.52)', gap: 5 },
  tape: { position: 'absolute', top: 8, zIndex: 6 },
  keyCrest: { width: 52, height: 52, borderRadius: 26, backgroundColor: PAPER.navySurface, borderWidth: 2, borderColor: PAPER.gold, alignItems: 'center', justifyContent: 'center', marginBottom: 2, ...PAPER_SHADOW.sm },
  keyCrestStitch: insetStitchStyle(3, 23, 'rgba(249, 223, 123, 0.55)'),
  headerRibbon: { alignSelf: 'center', maxWidth: '100%' },
  headerRibbonText: { fontSize: 11, letterSpacing: 1 },
  subtitle: { fontFamily: BODY_FONT, color: PAPER.creamMuted, fontSize: 12.5, fontWeight: '600', textAlign: 'center', lineHeight: 17.5, flexShrink: 1 },
  list: { flexGrow: 0, maxHeight: 400 },
  listContent: { padding: 12, gap: 10 },
  nb3PickerCard: { position: 'relative', width: '100%', borderRadius: 12, ...PAPER_SHADOW.sm },
  cardSelectedSurface: { borderBottomWidth: 4 },
  cardSurfaceContent: { padding: 10, gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cageThumb: { width: 66, height: 66, borderRadius: 12, backgroundColor: PAPER.creamMuted, borderWidth: 2, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  cageThumbSelected: { backgroundColor: '#FBF0C9', borderColor: PAPER.goldEdge },
  miniLock: { position: 'absolute', bottom: 1, right: 2 },
  cardInfo: { flex: 1, minWidth: 0, gap: 2 },
  cardNameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  cardName: { fontFamily: DISPLAY_FONT, color: INK, fontSize: 16, fontWeight: '900' },
  rolePill: { backgroundColor: PAPER.creamMuted, borderRadius: 5, borderWidth: 1, borderColor: PAPER.kraftDark, paddingHorizontal: 6, paddingVertical: 1.5 },
  rolePillText: { fontFamily: DISPLAY_FONT, color: PAPER.inkMuted, fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  advancedPill: { backgroundColor: '#FCE8D5', borderRadius: 5, borderWidth: 1.25, borderColor: '#C2592B', paddingHorizontal: 6, paddingVertical: 1.5 },
  advancedPillText: { fontFamily: DISPLAY_FONT, color: '#8C2F0F', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  selectedPill: { backgroundColor: PAPER.gold, borderRadius: 5, borderWidth: 1.5, borderColor: PAPER.goldEdge, paddingHorizontal: 6, paddingVertical: 1 },
  selectedPillText: { fontFamily: DISPLAY_FONT, color: INK, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  cardBlurb: { fontFamily: BODY_FONT, color: PAPER.inkMuted, fontSize: 12, fontWeight: '600', lineHeight: 16, flexShrink: 1 },
  detailsBar: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: -2 },
  detailsToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  detailsToggleBtn: { backgroundColor: PAPER.creamDeep, borderRadius: 999, borderWidth: 1.25, borderColor: '#D6C4A8', paddingHorizontal: 10, paddingVertical: 4, minHeight: 32, justifyContent: 'center' },
  detailsToggleText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.teal },
  celDetailsToggleBtn: { alignSelf: 'center', backgroundColor: 'rgba(255, 250, 238, 0.12)', borderRadius: 999, borderWidth: 1.25, borderColor: DARK.goldEdge(0.45), paddingHorizontal: 14, paddingVertical: 8, minHeight: 44, justifyContent: 'center' },
  celDetailsToggleText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.goldLight },
  footer: { padding: 12, paddingBottom: 10, borderTopWidth: 1.5, borderStyle: 'dashed', borderTopColor: DARK.goldEdge(0.32), backgroundColor: 'rgba(18, 28, 38, 0.62)', gap: 4 },
  confirmBtnText: { fontFamily: DISPLAY_FONT, color: INK, fontSize: 15, fontWeight: '900', letterSpacing: 1, flexShrink: 1 },
  laterBtn: { alignItems: 'center', justifyContent: 'center', minHeight: 44, paddingVertical: 6 },
  laterBtnText: { fontFamily: BODY_FONT, color: PAPER.creamMuted, fontSize: 12.5, fontWeight: '700' },
  celRoot: { alignItems: 'center', paddingHorizontal: 18, paddingTop: 18, paddingBottom: 16, gap: 12 },
  stage: { width: 176, height: 184, alignItems: 'center', justifyContent: 'center', marginVertical: 12, position: 'relative' },
  pedestalUnder: { position: 'absolute', bottom: -16, alignItems: 'center', justifyContent: 'center' },
  shockRing: { position: 'absolute', width: 136, height: 136, borderRadius: 68, borderWidth: 5, borderColor: PAPER.gold },
  medallion: { width: 144, height: 144, borderRadius: 72, backgroundColor: PAPER.navySurface, borderWidth: 3, borderColor: PAPER.kraftDark, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.md },
  medallionFreed: { backgroundColor: '#3A3420', borderColor: PAPER.gold },
  medallionStitch: insetStitchStyle(5, 67, 'rgba(249, 223, 123, 0.5)', 1.2),
  cageOverlay: { position: 'absolute', width: 156, height: 156, alignItems: 'center', justifyContent: 'center' },
  lockAnchor: { position: 'absolute', bottom: 10, alignItems: 'center', justifyContent: 'center' },
  keyAnchor: { position: 'absolute', bottom: 0, alignItems: 'center', justifyContent: 'center' },
  celHeadSlot: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  unlockingOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 3 },
  celHead: { alignItems: 'center', gap: 3 },
  celEyebrow: { fontFamily: DISPLAY_FONT, color: PAPER.goldLight, fontSize: 12, fontWeight: '900', letterSpacing: 2 },
  celName: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontSize: 25, fontWeight: '900', textAlign: 'center' },
  celBlurb: { fontFamily: BODY_FONT, color: PAPER.creamMuted, fontSize: 13, fontWeight: '600', textAlign: 'center', lineHeight: 18, flexShrink: 1 },
  celDetails: { alignSelf: 'stretch', gap: 10 },
  celPassives: { backgroundColor: PAPER.cream },
  celActions: { alignSelf: 'stretch', gap: 8, marginTop: 4 },
  keepBtnText: { fontFamily: DISPLAY_FONT, color: PAPER.cream, fontSize: 13.5, fontWeight: '800', letterSpacing: 0.4 },
});

export default FriendRescueModal;
