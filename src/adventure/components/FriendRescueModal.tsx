/**
 * Angry Birds 2–style Friend Rescue Modal.
 *
 * Triggered when the player walks over (or taps) a Golden Rescue Key along
 * the Adventure Map road. Shows every remaining caged friend with their
 * passives (reusing shared `FighterPassivesList`) so the player chooses ANY
 * friend to free first.
 *
 * Motion (brief: docs/motion/reviews/friend-rescue.md):
 * - Phase 1 (`pick`): modal dark backdrop fades in (`MS.quick`), picker sheet rises
 *   softly (`MS.move`, `EASE.enterSoft`).
 * - Phase 2 (`rescued`): Golden Key glides into the brass padlock (`MS.move`,
 *   `EASE.enter`), locks in for 2 frames, cranks 90° (`MS.quick`, `EASE.ui`,
 *   `keyFound` cue), then ON THE BREAK FRAME both forged iron cage halves burst
 *   outward (`MS.move`, `EASE.enter`), the padlock drops, one gold shockwave
 *   ring expands (`MS.panel`, `EASE.enterSoft`), `friendRescued` lands, and the
 *   freed friend leaps into `mood="victory"` (`SPRING.playful`). Details and
 *   buttons rise cleanly after the break (`STAGGER.item`).
 * - Reduced motion: skips travel/shatter/springs and cross-fades (`STAYS`,
 *   `MS.quick`) straight to the settled `FRIEND FREED!` celebration.
 */
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { band, sfx } from '@/audio';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import {
  CorrugatedFrame,
  PaperRibbon,
  PaperTextureLayer,
  PaperTitle,
  StitchedButton,
  TheaterPedestal,
  WashiTape,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { useModalMotion } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  ARC,
  BTN_PRESS,
  EASE,
  MS,
  OVERLAP,
  SCALE,
  SPRING,
  STAGGER,
  STAYS,
  exitMs,
  reducedMs,
  sampleArcPoint,
  sampleJumpArcY,
  staggerDelay,
  volumeScale,
} from '@/utils/motion';
import type { CharacterName } from '@/types';
import type { AdventureSave, FighterDef } from '../types';
import { FIGHTER_RESCUE_BADGES, getFighter, sortLockedFightersByComplexity } from '../data/fighters';
import { lockedFighters, type MapKeyDef } from '../data/mapKeys';
import { companionVoice } from '../coach';
import CompanionBubble, { LivingBreath } from './CompanionBubble';
import { CageBarsSvg, CagePadlockSvg, GoldenKeyArt } from './RescueArt';
import { FighterPassivesList } from './SharedCards';
import { DARK, INK, PopIn } from './ui';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Curated rescue batch size: show only 3 complexity-ordered caged friends at a time. */
export const RESCUE_OFFER_LIMIT = 3;

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

/** Timing table for Phase 2 (Key-Turn → Split-Cage Shatter) in ms, built from `motion.ts` tokens */
const KEY_SLIDE_MS = MS.move;                // 280 ms: key rises on subtle arc into brass padlock
const KEY_HOLD_MS = OVERLAP.primaryMs;       // 2 frames (32 ms): mechanical seat before turn
const KEY_TURN_AT = KEY_SLIDE_MS + KEY_HOLD_MS;
const KEY_TURN_MS = MS.quick;                // 180 ms: key cranks 0° → 90°
const BREAK_AT = KEY_TURN_AT + KEY_TURN_MS;  // 492 ms (~f31): bars burst on gravity arcs + sound lands + friend leaps!
const DETAIL_AT = (k: number) => BREAK_AT + MS.feedback + OVERLAP.primaryMs + k * STAGGER.item;

interface Props {
  keyDef: MapKeyDef | null;
  save: AdventureSave;
  /** Called immediately when the player confirms who to free (persists unlock & key claim). */
  onRescue: (keyId: string, fighter: CharacterName) => void;
  /** Switch active fighter to the newly rescued friend. */
  onUseFighter: (fighter: CharacterName) => void;
  /** Close modal (either after rescuing or after tapping "Save key for later"). */
  onClose: (deferred: boolean) => void;
  /**
   * When false (post-battle rewards flow), hides "Save key for later" and blocks
   * Esc/Back dismissal before picking a friend so the player can never miss their key.
   * Defaults to true when opened directly by tapping a key on the map.
   */
  allowDefer?: boolean;
  /** Optional step progress label (e.g. "3 OF 4") when shown inside the post-battle rewards flow. */
  rewardStepLabel?: string;
}

const FriendRescueModal: React.FC<Props> = ({
  keyDef,
  save,
  onRescue,
  onUseFighter,
  onClose,
  allowDefer = true,
  rewardStepLabel,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const reduced = useReducedMotion();

  const [rescued, setRescued] = useState<CharacterName | null>(null);
  const [selected, setSelected] = useState<CharacterName | null>(null);
  const [cagedList, setCagedList] = useState<FighterDef[]>([]);
  const [totalLockedCount, setTotalLockedCount] = useState(0);
  const rescuedRef = useRef(false);
  const closeFiredRef = useRef(false);
  const lastKeyDefRef = useRef<MapKeyDef | null>(keyDef);
  if (keyDef) lastKeyDefRef.current = keyDef;

  // Reset modal session cleanly whenever a new key opens
  const openKeyId = keyDef?.id ?? null;
  useEffect(() => {
    if (!openKeyId) return;
    rescuedRef.current = false;
    closeFiredRef.current = false;
    const orderedLocked = sortLockedFightersByComplexity(lockedFighters(save));
    const offered = orderedLocked.slice(0, RESCUE_OFFER_LIMIT);
    setTotalLockedCount(orderedLocked.length);
    setCagedList(offered);
    setRescued(null);
    setSelected(offered[0]?.name ?? null);
    // Snapshot locked list on open so claiming a friend doesn't yank the UI out from under Phase 2
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKeyId]);

  // Modal presence & enter/exit choreography (`MODAL_MOTION`, instant in Jest)
  const isOpen = Boolean(keyDef && (rescued || cagedList.length > 0));
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(isOpen, {
    travelY: 28,
  });

  // Clear local snapshot once exit transition finishes unmounting
  useEffect(() => {
    if (!rendered && !openKeyId) {
      rescuedRef.current = false;
      closeFiredRef.current = false;
      setRescued(null);
      setSelected(null);
      setCagedList([]);
      setTotalLockedCount(0);
    }
  }, [rendered, openKeyId]);

  const activeKeyDef = keyDef ?? lastKeyDefRef.current;
  if (!rendered || !activeKeyDef) return null;
  // Guard: if all friends are already unlocked and we aren't celebrating a rescue right now, render nothing
  if (!rescued && cagedList.length === 0) return null;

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
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={() => {
        if (!rescued && !allowDefer) return;
        handleCloseOnce(!rescued);
      }}
    >
      <View
        testID="friend-rescue-modal"
        pointerEvents={closing ? 'none' : 'auto'}
        style={[st.overlay, { paddingTop: Math.max(insets.top + 8, 16), paddingBottom: Math.max(insets.bottom + 10, 16) }]}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdrop, backdropStyle]} />

        <Animated.View style={[st.frame, panelStyle]}>
          <CorrugatedFrame
            innerTone="navy"
            stitched
            framePadding={7}
            corrugatedDepth={6}
            radius={18}
            showStackedPages
            style={st.corrugatedOuter}
            innerStyle={st.corrugatedInner}
          >
            <PaperTextureLayer tone="navy" opacity={0.78} />
            <Animated.View style={[st.frameContent, contentStyle]}>
              {rescued ? (
                <RescueCelebration
                  key={rescued}
                  fighter={rescued}
                  currentFighter={save.selectedFighter}
                  location={activeKeyDef.location}
                  reduced={reduced}
                  onUse={() => {
                    handleCloseOnce(false, () => {
                      sfx('confirm');
                      onUseFighter(rescued);
                    });
                  }}
                  onKeep={() => {
                    handleCloseOnce(false, () => sfx('click'));
                  }}
                />
              ) : (
                <RescuePicker
                  keyDef={activeKeyDef}
                  caged={cagedList}
                  totalLockedCount={totalLockedCount}
                  selected={chosenFighter?.name ?? null}
                  reduced={reduced}
                  allowDefer={allowDefer}
                  rewardStepLabel={rewardStepLabel}
                  onSelect={name => {
                    sfx('click');
                    setSelected(name);
                  }}
                  onConfirm={handleConfirmRescue}
                  onLater={() => {
                    handleCloseOnce(true, () => sfx('click'));
                  }}
                />
              )}
            </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

// Phase 1: Choose ANY Caged Friend to Free

/** One caged friend picker row with living GPU breath and eager select lean. */
const RescuePickerCard: React.FC<{
  fighter: FighterDef;
  index: number;
  count: number;
  isSelected: boolean;
  reduced: boolean;
  onSelect: (name: CharacterName) => void;
}> = ({ fighter: f, index, count, isSelected, reduced, onSelect }) => {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const pressed = useSharedValue(0);
  const lean = useSharedValue(isSelected ? 1 : 0);

  useEffect(() => {
    lean.value = reduced
      ? isSelected
        ? 1
        : 0
      : withSpring(isSelected ? 1 : 0, SPRING.snappy);
  }, [isSelected, reduced, lean]);

  useEffect(() => () => {
    cancelAnimation(pressed);
    cancelAnimation(lean);
  }, [pressed, lean]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: reduced ? 1 : 1 - pressed.value * (1 - BTN_PRESS.scale) },
    ],
  }));

  const portraitLeanStyle = useAnimatedStyle(() => ({
    transform: reduced
      ? []
      : [
          { translateY: -lean.value * 2.5 },
          { scale: 1 + lean.value * 0.06 },
        ],
  }));

  return (
    <PopIn delay={staggerDelay(index, count, STAGGER.card)}>
      <AnimatedPressable
        testID={`rescue-option-${f.name}`}
        onPress={() => onSelect(f.name)}
        onPressIn={() => {
          pressed.value = withTiming(1, { duration: BTN_PRESS.pressInMs, easing: EASE.ui });
        }}
        onPressOut={() => {
          pressed.value = withSpring(0, SPRING.snappy);
        }}
        accessibilityRole="button"
        accessibilityState={{ selected: isSelected }}
        accessibilityLabel={`Select ${f.name} to rescue: ${f.summary}`}
        style={cardAnimStyle}
      >
        <View style={[st.nb3PickerCard, isSelected && st.cardSelectedSurface]}>
          <NineSlicePlate
            source={isSelected ? NB3_HUB_ASSETS.cardEquipped : NB3_HUB_ASSETS.cardCream}
            slice={isSelected ? NB3_HUB_SLICES.cardEquipped.slice : NB3_HUB_SLICES.cardCream.slice}
            edgeWidth={{ top: 11, right: 11, bottom: 12, left: 11 }}
          />
          <View style={st.cardSurfaceContent}>
            <View style={st.cardTop}>
              {/* Caged friend portrait — living GPU breath (0 frame loops) + eager lean on select */}
              <View style={[st.cageThumb, isSelected && st.cageThumbSelected]}>
                <Animated.View style={portraitLeanStyle}>
                  <LivingBreath seedKey={`rescue-pick-${f.name}`} size={52}>
                    <FighterAvatar
                      character={f.name}
                      size={52}
                      mood={isSelected ? 'anticipation' : 'urgent'}
                      animate={false}
                    />
                  </LivingBreath>
                </Animated.View>
                <View style={StyleSheet.absoluteFill} pointerEvents="none">
                  <CageBarsSvg width={66} height={66} side="full" />
                </View>
                <View style={st.miniLock} pointerEvents="none">
                  <CagePadlockSvg size={18} />
                </View>
              </View>

              <View style={st.cardInfo}>
                <View style={st.cardNameRow}>
                  <Text style={st.cardName}>{f.name}</Text>
                  {FIGHTER_RESCUE_BADGES[f.name] && (
                    <View style={st.rolePill}>
                      <Text style={st.rolePillText}>{FIGHTER_RESCUE_BADGES[f.name]}</Text>
                    </View>
                  )}
                  {isSelected && (
                    <View style={st.selectedPill}>
                      <Text style={st.selectedPillText}>PICKED</Text>
                    </View>
                  )}
                </View>
                <Text style={st.cardBlurb} testID={`rescue-summary-${f.name}`}>{f.summary}</Text>
              </View>
            </View>

            {/* Expandable details toggle: keeps the first read to 1 simple sentence */}
            <View style={st.detailsBar}>
              <TouchableOpacity
                testID={`rescue-details-toggle-${f.name}`}
                onPress={e => {
                  e?.stopPropagation?.();
                  sfx('click');
                  setDetailsOpen(v => !v);
                }}
                activeOpacity={0.78}
                hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityState={{ expanded: detailsOpen }}
                accessibilityLabel={`${detailsOpen ? 'Hide' : 'Show'} details for ${f.name}`}
                style={st.detailsToggleBtn}
              >
                <Text style={st.detailsToggleText}>
                  {detailsOpen ? 'Hide details ▴' : 'Details ▾'}
                </Text>
              </TouchableOpacity>
            </View>

            {detailsOpen && (
              <FighterPassivesList
                fighter={f.name}
                compact
                itemTestIdPrefix="rescue-passive"
                style={st.passivesInset}
              />
            )}
          </View>
        </View>
      </AnimatedPressable>
    </PopIn>
  );
};

const RescuePicker: React.FC<{
  keyDef: MapKeyDef;
  caged: FighterDef[];
  totalLockedCount: number;
  selected: CharacterName | null;
  reduced: boolean;
  allowDefer: boolean;
  rewardStepLabel?: string;
  onSelect: (name: CharacterName) => void;
  onConfirm: () => void;
  onLater: () => void;
}> = ({ keyDef, caged, totalLockedCount, selected, reduced, allowDefer, rewardStepLabel, onSelect, onConfirm, onLater }) => {
  const { height: winH } = useWindowDimensions();
  const listMaxH = Math.max(140, Math.min(390, Math.round(winH * 0.44)));
  const chosen = caged.find(f => f.name === selected) ?? caged[0];

  // Web keyboard controls for Friend Rescue picker (Arrow cycle, Enter/Space confirm; Esc only when deferrable)
  useKeyboardNav({
    enabled: caged.length > 0,
    priority: KEY_PRIORITY.OVERLAY,
    onConfirm,
    onCancel: allowDefer ? onLater : undefined,
    onNavigate: dir => {
      if (caged.length <= 1) return;
      const curIdx = Math.max(0, caged.findIndex(f => f.name === chosen?.name));
      const delta = dir === 'up' || dir === 'left' ? -1 : 1;
      const next = caged[(curIdx + delta + caged.length) % caged.length];
      if (next) onSelect(next.name);
    },
  });

  return (
    <View style={st.pickerRoot} testID="rescue-picker">
      {/* Header crest with subtle craft tape corners */}
      <View style={st.header}>
        <WashiTape variant="gold" angle={-14} width={44} height={13} style={st.tapeLeft} />
        <WashiTape variant="cream" angle={12} width={42} height={13} style={st.tapeRight} />
        <View style={st.keyCrest}>
          <View pointerEvents="none" style={st.keyCrestStitch} />
          <Image
            source={NB3_ASSETS.mapIconKey}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={{ width: 40, height: 40 }}
          />
        </View>
        <PaperRibbon
          tone="gold"
          size="xs"
          stitched
          label={
            rewardStepLabel
              ? `GOLDEN KEY · ${rewardStepLabel}`
              : `GOLDEN KEY · ${keyDef.location.toUpperCase()}`
          }
          style={st.headerRibbon}
          textStyle={st.headerRibbonText}
        />
        <PaperTitle
          text="FREE A FRIEND!"
          size={23}
          color={PAPER.goldLight}
          outlineColor={PAPER.ink}
          extrudeColor={PAPER.corrugatedDark}
          outlineWidth={2.4}
          extrudeDepth={2.4}
        />
        <Text style={st.subtitle}>
          {caged.length === 1
            ? 'Your last caged friend is waiting—unlock their cage!'
            : totalLockedCount > caged.length
              ? `Pick 1 of these ${caged.length} friends to free now — your next Golden Key reveals more (${totalLockedCount - caged.length} more still caged).`
              : `Pick 1 of your last ${caged.length} caged friends to rescue right now.`}
        </Text>
      </View>

      {/* Scrollable roster of all remaining caged friends */}
      <ScrollView
        style={[st.list, { maxHeight: listMaxH }]}
        contentContainerStyle={st.listContent}
        showsVerticalScrollIndicator={false}
      >
        {caged.map((f, idx) => (
          <RescuePickerCard
            key={f.name}
            fighter={f}
            index={idx}
            count={caged.length}
            isSelected={f.name === chosen?.name}
            reduced={reduced}
            onSelect={onSelect}
          />
        ))}
      </ScrollView>

      {/* Pinned action bar */}
      <View style={st.footer}>
        <StitchedButton
          testID="rescue-confirm-btn"
          onPress={onConfirm}
          variant="gold"
          size="md"
          fullWidth
          accessibilityLabel={chosen ? `Free ${chosen.name}` : 'Free friend'}
        >
          <GoldenKeyArt size={22} />
          <Text numberOfLines={1} style={st.confirmBtnText}>
            {chosen ? `FREE ${chosen.name.toUpperCase()}!` : 'FREE FRIEND!'}
          </Text>
        </StitchedButton>
        {allowDefer && (
          <TouchableOpacity
            testID="rescue-later-btn"
            onPress={onLater}
            activeOpacity={0.75}
            accessibilityRole="button"
            style={st.laterBtn}
          >
            <Text style={st.laterBtnText}>Save key for later</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

// ---------------------------------------------------------------------------
// Phase 2: Key-Turn → Parabolic Split-Cage Shatter → Joyous Leap Celebration
// ---------------------------------------------------------------------------

const RescueCelebration: React.FC<{
  fighter: CharacterName;
  currentFighter: CharacterName;
  location: string;
  reduced: boolean;
  onUse: () => void;
  onKeep: () => void;
}> = ({ fighter, currentFighter, location, reduced, onUse, onKeep }) => {
  const { height: winH } = useWindowDimensions();
  const celMaxH = Math.max(240, Math.round(winH * 0.86));
  const def = getFighter(fighter);
  const voice = companionVoice(fighter);
  const [freed, setFreed] = useState(reduced);
  const [celDetailsOpen, setCelDetailsOpen] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Web keyboard controls on celebration screen (Enter/Space play as rescued friend, Esc keep current)
  useKeyboardNav({
    enabled: true,
    priority: KEY_PRIORITY.OVERLAY,
    onConfirm: onUse,
    onCancel: onKeep,
  });

  // Animated values (strictly GPU transform + opacity, true Disney arcs & volume conservation)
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

  const d0O = useSharedValue(0);
  const d0Y = useSharedValue(reduced ? 0 : 12);
  const d1O = useSharedValue(0);
  const d1Y = useSharedValue(reduced ? 0 : 12);
  const d2O = useSharedValue(0);
  const d2Y = useSharedValue(reduced ? 0 : 12);

  // Pre-break status line (fills the lower body during f0–f29 and tucks upward cleanly before RESCUED! rises)
  const unlockingO = useSharedValue(reduced ? 0 : 1);
  const unlockingY = useSharedValue(0);

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];

    if (reduced) {
      // Reduced motion: calm opacity cross-fade straight into settled unlocked state
      const fadeDur = reducedMs(MS.quick);
      heroO.value = withTiming(1, { duration: fadeDur, easing: EASE.ui, ...STAYS });
      d0O.value = withTiming(1, { duration: fadeDur, easing: EASE.ui, ...STAYS });
      d1O.value = withDelay(OVERLAP.uiContentMs, withTiming(1, { duration: fadeDur, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      d2O.value = withDelay(OVERLAP.tertiaryMs, withTiming(1, { duration: fadeDur, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      band.cue('friendRescued');
      return () => {
        cancelAnimation(heroO);
        cancelAnimation(d0O);
        cancelAnimation(d1O);
        cancelAnimation(d2O);
      };
    }

    // 1. Key glides along a subtle curved arc up into brass padlock (0 → KEY_SLIDE_MS)
    keyT.value = withTiming(1, { duration: KEY_SLIDE_MS, easing: EASE.enter });

    // 2. Mechanical seat (2 frames), then crank 90° while brass padlock rattles under tension & friend crouches
    keyRot.value = withDelay(KEY_TURN_AT, withTiming(90, { duration: KEY_TURN_MS, easing: EASE.ui }));
    lockWiggle.value = withDelay(
      KEY_TURN_AT,
      withSequence(
        withTiming(-7, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
        withTiming(7, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
        withTiming(-5, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
        withTiming(0, { duration: OVERLAP.primaryMs, easing: EASE.ui })
      )
    );
    timers.current.push(setTimeout(() => band.cue('keyFound'), KEY_TURN_AT));

    // Pre-break label tucks upward + exits OVERLAP.exitContentLeadMs BEFORE break
    const unlockOutAt = Math.max(0, BREAK_AT - OVERLAP.exitContentLeadMs);
    const unlockOutDur = exitMs(MS.feedback);
    unlockingO.value = withDelay(unlockOutAt, withTiming(0, { duration: unlockOutDur, easing: EASE.exitSoft }));
    unlockingY.value = withDelay(unlockOutAt, withTiming(-10, { duration: unlockOutDur, easing: EASE.exitSoft }));

    // 3. Key pops out cleanly right as cage bursts
    keyO.value = withDelay(BREAK_AT, withTiming(0, { duration: exitMs(MS.quick), easing: EASE.exitSoft }));

    // 4. HERO MOMENT (BREAK_AT): forged iron cage halves launch fast on true parabolic gravity arcs + tumble!
    barsT.value = withDelay(BREAK_AT, withTiming(1, { duration: MS.move, easing: EASE.enterSoft }));
    barsO.value = withDelay(BREAK_AT + MS.feedback, withTiming(0, { duration: exitMs(MS.move), easing: EASE.exitSoft }));

    lockT.value = withDelay(BREAK_AT, withTiming(1, { duration: MS.move, easing: EASE.enter }));
    lockO.value = withDelay(BREAK_AT + OVERLAP.secondaryMs, withTiming(0, { duration: exitMs(MS.move), easing: EASE.exitSoft }));

    ringO.value = withDelay(
      BREAK_AT,
      withSequence(
        withTiming(0.88, { duration: OVERLAP.uiContentMs, easing: EASE.ui }),
        withTiming(0, { duration: MS.panel, easing: EASE.enterSoft })
      )
    );
    ringScale.value = withDelay(BREAK_AT, withTiming(1.9, { duration: MS.panel, easing: EASE.enterSoft }));

    // Anticipation crouch during key crank → volume-preserving stretch leap on exact break frame → joyful settle!
    heroY.value = withSequence(
      withDelay(KEY_TURN_AT, withTiming(3, { duration: Math.round(KEY_TURN_MS * 0.7), easing: EASE.ui })),
      withDelay(Math.round(KEY_TURN_MS * 0.3), withTiming(-11, { duration: MS.feedback, easing: EASE.enter })),
      withSpring(0, SPRING.snappy)
    );
    heroScaleY.value = withSequence(
      withDelay(KEY_TURN_AT, withTiming(SCALE.windup, { duration: Math.round(KEY_TURN_MS * 0.7), easing: EASE.ui })),
      withDelay(
        Math.round(KEY_TURN_MS * 0.3),
        withTiming(1.12, { duration: Math.round(MS.feedback * 0.8), easing: EASE.enter })
      ),
      withTiming(0.93, { duration: OVERLAP.secondaryMs, easing: EASE.ui }),
      withSpring(1, SPRING.playful)
    );

    timers.current.push(
      setTimeout(() => {
        setFreed(true);
        band.cue('friendRescued');
      }, BREAK_AT)
    );

    // 5. Support details rise smoothly in order after the break
    d0O.value = withDelay(DETAIL_AT(0), withTiming(1, { duration: MS.quick, easing: EASE.ui }));
    d0Y.value = withDelay(DETAIL_AT(0), withTiming(0, { duration: MS.move, easing: EASE.enterSoft }));
    d1O.value = withDelay(DETAIL_AT(1), withTiming(1, { duration: MS.quick, easing: EASE.ui }));
    d1Y.value = withDelay(DETAIL_AT(1), withTiming(0, { duration: MS.move, easing: EASE.enterSoft }));
    d2O.value = withDelay(DETAIL_AT(2), withTiming(1, { duration: MS.quick, easing: EASE.ui }));
    d2Y.value = withDelay(DETAIL_AT(2), withTiming(0, { duration: MS.move, easing: EASE.enterSoft }));

    return () => {
      timers.current.forEach(clearTimeout);
      timers.current = [];
      cancelAnimation(keyT);
      cancelAnimation(keyRot);
      cancelAnimation(keyO);
      cancelAnimation(barsT);
      cancelAnimation(barsO);
      cancelAnimation(lockT);
      cancelAnimation(lockWiggle);
      cancelAnimation(lockO);
      cancelAnimation(ringScale);
      cancelAnimation(ringO);
      cancelAnimation(heroY);
      cancelAnimation(heroScaleY);
      cancelAnimation(heroO);
      cancelAnimation(unlockingO);
      cancelAnimation(unlockingY);
      cancelAnimation(d0O);
      cancelAnimation(d0Y);
      cancelAnimation(d1O);
      cancelAnimation(d1Y);
      cancelAnimation(d2O);
      cancelAnimation(d2Y);
    };
    // Run once per rescued fighter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fighter, reduced]);

  const unlockingStyle = useAnimatedStyle(() => ({
    opacity: unlockingO.value,
    transform: [{ translateY: unlockingY.value }],
  }));

  const keyStyle = useAnimatedStyle(() => {
    const pt = sampleArcPoint(14, 26, 0, 0, keyT.value, -10, -0.15);
    return {
      opacity: keyO.value,
      transform: [{ translateX: pt.x }, { translateY: pt.y }, { rotate: `${keyRot.value}deg` }],
    };
  });
  const leftBarStyle = useAnimatedStyle(() => {
    const t = barsT.value;
    const arcY = sampleJumpArcY(t, 28, ARC.jumpApexT) + 46 * t * t;
    const rot = -(26 * t + 12 * t * t);
    return {
      opacity: barsO.value,
      transform: [{ translateX: -88 * t }, { translateY: arcY }, { rotate: `${rot}deg` }],
    };
  });
  const rightBarStyle = useAnimatedStyle(() => {
    const t = barsT.value;
    const arcY = sampleJumpArcY(t, 28, ARC.jumpApexT) + 46 * t * t;
    const rot = 26 * t + 12 * t * t;
    return {
      opacity: barsO.value,
      transform: [{ translateX: 88 * t }, { translateY: arcY }, { rotate: `${rot}deg` }],
    };
  });
  const lockStyle = useAnimatedStyle(() => {
    const t = lockT.value;
    const arcY = sampleJumpArcY(t, 12, 0.34) + 58 * t * t;
    return {
      opacity: lockO.value,
      transform: [{ translateX: 14 * t }, { translateY: arcY }, { rotate: `${lockWiggle.value + 32 * t}deg` }],
    };
  });
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ringO.value,
    transform: [{ scale: ringScale.value }],
  }));
  const heroStyle = useAnimatedStyle(() => {
    const vs = volumeScale(heroScaleY.value, 0.85, 0.82, 1.18);
    return {
      opacity: heroO.value,
      transform: [{ translateY: heroY.value }, { scaleX: vs.scaleX }, { scaleY: vs.scaleY }],
    };
  });
  const d0Style = useAnimatedStyle(() => ({ opacity: d0O.value, transform: [{ translateY: d0Y.value }] }));
  const d1Style = useAnimatedStyle(() => ({ opacity: d1O.value, transform: [{ translateY: d1Y.value }] }));
  const d2Style = useAnimatedStyle(() => ({ opacity: d2O.value, transform: [{ translateY: d2Y.value }] }));

  return (
    <ScrollView
      style={{ maxHeight: celMaxH }}
      contentContainerStyle={st.celRoot}
      showsVerticalScrollIndicator={false}
      testID="rescue-celebration"
    >
      <PaperRibbon
        tone="gold"
        size="xs"
        stitched
        label={freed ? `FRIEND FREED · ${location.toUpperCase()}` : `GOLDEN KEY · ${location.toUpperCase()}`}
        style={st.headerRibbon}
        textStyle={st.headerRibbonText}
      />

      {/* Spotlight theater stage: golden pedestal + stitched medallion + cage + padlock + key */}
      <View style={st.stage}>
        {/* Scalloped golden paper pedestal beneath the medallion */}
        <View pointerEvents="none" style={st.pedestalUnder}>
          <TheaterPedestal width={166} />
        </View>

        {/* Single golden shockwave ring */}
        <Animated.View pointerEvents="none" style={[st.shockRing, ringStyle]} />

        {/* Medallion backdrop */}
        <View style={[st.medallion, freed && st.medallionFreed]}>
          <View pointerEvents="none" style={st.medallionStitch} />
          <Animated.View style={heroStyle}>
            <FighterAvatar
              testID="rescue-celebration-avatar"
              character={fighter}
              size={112}
              mood={freed ? 'victory' : 'urgent'}
              reaction={freed ? { type: 'ecstatic', id: 1 } : null}
              animate={!reduced}
            />
          </Animated.View>
        </View>

        {/* Split forged iron cage halves */}
        <Animated.View pointerEvents="none" style={[st.cageOverlay, leftBarStyle]}>
          <CageBarsSvg width={156} height={156} side="left" />
        </Animated.View>
        <Animated.View pointerEvents="none" style={[st.cageOverlay, rightBarStyle]}>
          <CageBarsSvg width={156} height={156} side="right" />
        </Animated.View>

        {/* Brass padlock at bottom-center of cage */}
        <Animated.View pointerEvents="none" style={[st.lockAnchor, lockStyle]}>
          <CagePadlockSvg size={38} open={freed} />
        </Animated.View>

        {/* Golden Key gliding up into the lock and turning */}
        <Animated.View pointerEvents="none" style={[st.keyAnchor, keyStyle]}>
          <GoldenKeyArt size={50} />
        </Animated.View>
      </View>

      {/* Pre-break unlocking status occupies the heading slot while the key turns (zero empty hole) */}
      <View style={st.celHeadSlot}>
        {!reduced && (
          <Animated.View pointerEvents="none" style={[st.unlockingOverlay, unlockingStyle]}>
            <Text style={st.celEyebrow}>UNLOCKING CAGE…</Text>
            <Text style={st.celName}>{def.name}</Text>
            <Text style={st.celBlurb}>{def.summary}</Text>
          </Animated.View>
        )}
        <Animated.View style={[st.celHead, d0Style]}>
          <Text style={st.celEyebrow}>RESCUED!</Text>
          <Text style={st.celName}>{def.name}</Text>
          <Text style={st.celBlurb}>{def.summary}</Text>
        </Animated.View>
      </View>

      <Animated.View style={[st.celDetails, d1Style]}>
        <CompanionBubble
          character={fighter}
          text={`${voice.hello} ${voice.cheer} Thanks for springing me!`}
          mood="victory"
          animate={!reduced}
          avatarSize={34}
        />
        <TouchableOpacity
          testID="rescue-cel-details-toggle"
          onPress={() => {
            sfx('click');
            setCelDetailsOpen(v => !v);
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityState={{ expanded: celDetailsOpen }}
          accessibilityLabel={`${celDetailsOpen ? 'Hide' : 'Show'} ability details for ${def.name}`}
          style={st.celDetailsToggleBtn}
        >
          <Text style={st.celDetailsToggleText}>
            {celDetailsOpen ? 'Hide ability details ▴' : 'Ability details ▾'}
          </Text>
        </TouchableOpacity>
        {celDetailsOpen && <FighterPassivesList fighter={fighter} style={st.celPassives} />}
      </Animated.View>

      <Animated.View style={[st.celActions, d2Style]}>
        <StitchedButton
          testID="rescue-use-fighter"
          onPress={onUse}
          variant="gold"
          size="md"
          fullWidth
          label={`PLAY AS ${def.name.toUpperCase()}!`}
          accessibilityLabel={`Play as ${def.name}`}
          textStyle={st.confirmBtnText}
        />
        <StitchedButton
          testID="rescue-keep-fighter"
          onPress={onKeep}
          variant="dark"
          size="md"
          fullWidth
          label={`Keep ${currentFighter}`}
          textStyle={st.keepBtnText}
        />
      </Animated.View>
    </ScrollView>
  );
};

const st = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  backdrop: {
    backgroundColor: 'rgba(14, 21, 29, 0.84)',
  },
  frame: {
    width: '100%',
    maxWidth: 444,
    maxHeight: '94%',
    flexShrink: 1,
  },
  corrugatedOuter: {
    width: '100%',
    maxHeight: '100%',
    flexShrink: 1,
  },
  corrugatedInner: {
    flexShrink: 1,
    position: 'relative',
  },
  frameContent: {
    maxHeight: '100%',
    flexShrink: 1,
  },
  pickerRoot: {
    maxHeight: '100%',
    flexShrink: 1,
  },
  header: {
    position: 'relative',
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1.5,
    borderStyle: 'dashed',
    borderBottomColor: DARK.goldEdge(0.32),
    backgroundColor: 'rgba(18, 28, 38, 0.52)',
    gap: 5,
  },
  tapeLeft: {
    position: 'absolute',
    top: 8,
    left: 10,
    zIndex: 6,
  },
  tapeRight: {
    position: 'absolute',
    top: 8,
    right: 10,
    zIndex: 6,
  },
  keyCrest: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: PAPER.navySurface,
    borderWidth: 2,
    borderColor: PAPER.gold,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
    ...PAPER_SHADOW.sm,
  },
  keyCrestStitch: {
    position: 'absolute',
    top: 3,
    right: 3,
    bottom: 3,
    left: 3,
    borderRadius: 23,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(249, 223, 123, 0.55)',
  },
  headerRibbon: {
    alignSelf: 'center',
    maxWidth: '100%',
  },
  headerRibbonText: {
    fontSize: 10,
    letterSpacing: 1,
  },
  subtitle: {
    fontFamily: BODY_FONT,
    color: PAPER.creamMuted,
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 17.5,
    flexShrink: 1,
  },
  list: {
    flexGrow: 0,
    maxHeight: 400,
  },
  listContent: {
    padding: 12,
    gap: 10,
  },
  nb3PickerCard: {
    position: 'relative',
    width: '100%',
    borderRadius: 12,
    ...PAPER_SHADOW.sm,
  },
  cardSurface: {
    width: '100%',
  },
  cardSelectedSurface: {
    borderBottomWidth: 4,
  },
  cardSurfaceContent: {
    padding: 10,
    gap: 8,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cageThumb: {
    width: 66,
    height: 66,
    borderRadius: 12,
    backgroundColor: PAPER.creamMuted,
    borderWidth: 2,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cageThumbSelected: {
    backgroundColor: '#FBF0C9',
    borderColor: PAPER.goldEdge,
  },
  miniLock: {
    position: 'absolute',
    bottom: 1,
    right: 2,
  },
  cardInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  cardNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  cardName: {
    fontFamily: DISPLAY_FONT,
    color: INK,
    fontSize: 16,
    fontWeight: '900',
  },
  rolePill: {
    backgroundColor: PAPER.creamMuted,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  rolePillText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.inkMuted,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  selectedPill: {
    backgroundColor: PAPER.gold,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  selectedPillText: {
    fontFamily: DISPLAY_FONT,
    color: INK,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  cardBlurb: {
    fontFamily: BODY_FONT,
    color: PAPER.inkMuted,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    flexShrink: 1,
  },
  passivesInset: {
    marginTop: 0,
  },
  detailsBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: -2,
  },
  detailsToggleBtn: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: '#D6C4A8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    minHeight: 28,
    justifyContent: 'center',
  },
  detailsToggleText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.teal,
  },
  celDetailsToggleBtn: {
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 250, 238, 0.12)',
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: DARK.goldEdge(0.45),
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  celDetailsToggleText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.goldLight,
  },
  footer: {
    padding: 12,
    paddingBottom: 10,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderTopColor: DARK.goldEdge(0.32),
    backgroundColor: 'rgba(18, 28, 38, 0.62)',
    gap: 4,
  },
  confirmBtnText: {
    fontFamily: DISPLAY_FONT,
    color: INK,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 1,
    flexShrink: 1,
  },
  laterBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    paddingVertical: 6,
  },
  laterBtnText: {
    fontFamily: BODY_FONT,
    color: PAPER.creamMuted,
    fontSize: 12.5,
    fontWeight: '700',
  },
  // Celebration phase
  celRoot: {
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    gap: 12,
  },
  stage: {
    width: 176,
    height: 184,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    marginBottom: 12,
    position: 'relative',
  },
  pedestalUnder: {
    position: 'absolute',
    bottom: -16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shockRing: {
    position: 'absolute',
    width: 136,
    height: 136,
    borderRadius: 68,
    borderWidth: 5,
    borderColor: PAPER.gold,
  },
  medallion: {
    width: 144,
    height: 144,
    borderRadius: 72,
    backgroundColor: PAPER.navySurface,
    borderWidth: 3,
    borderColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.md,
  },
  medallionFreed: {
    backgroundColor: '#3A3420',
    borderColor: PAPER.gold,
  },
  medallionStitch: {
    position: 'absolute',
    top: 5,
    right: 5,
    bottom: 5,
    left: 5,
    borderRadius: 67,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(249, 223, 123, 0.5)',
  },
  cageOverlay: {
    position: 'absolute',
    width: 156,
    height: 156,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockAnchor: {
    position: 'absolute',
    bottom: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyAnchor: {
    position: 'absolute',
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  celHeadSlot: {
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unlockingOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  celHead: {
    alignItems: 'center',
    gap: 3,
  },
  celEyebrow: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.goldLight,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 2,
  },
  celName: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.cream,
    fontSize: 25,
    fontWeight: '900',
    textAlign: 'center',
  },
  celBlurb: {
    fontFamily: BODY_FONT,
    color: PAPER.creamMuted,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 18,
    flexShrink: 1,
  },
  celDetails: {
    alignSelf: 'stretch',
    gap: 10,
  },
  celPassives: {
    backgroundColor: PAPER.cream,
  },
  celActions: {
    alignSelf: 'stretch',
    gap: 8,
    marginTop: 4,
  },
  keepBtnText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.cream,
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});

export default FriendRescueModal;
