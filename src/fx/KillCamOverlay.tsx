/** Expedition 33–inspired Clair-Obscur Slow-Mo Defeat Finisher (`KillCamOverlay`). */
import React,{ memo,useCallback,useEffect,useRef,useState } from 'react';
import { Platform,Pressable,StyleSheet,Text,View,type ViewStyle } from 'react-native';
import Animated,{
Easing,useAnimatedStyle,useSharedValue,withDelay,withSequence,withTiming,type SharedValue,
} from 'react-native-reanimated';
import Svg,{ Polygon } from 'react-native-svg';
import { band } from '@/audio';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { PAPER,PAPER_SHADOW } from '@/utils/colors';
import { LabYouWin } from '@/lab/LabYouWin';
import {
FINISHER_BANNER_DELAY_OFF,ScreenFlashStorage,useFinisherBannerDelayMs,useFinisherSlowMoEaseMs,useFinisherSlowMoHoldMs,
} from '@/utils/fxSettingsStorage';
import { EASE,MS,YOU_WIN,exitMs,stayTiming,viewportShakeScale } from '@/utils/motion';
import type { Anchors } from './anchors';
import { fxMs,releaseBulletTime,setBulletTime } from './clock';
import { cancelAll } from './fxShared';

export const SLOWMO_IMPACT_DELAY_MS = 290;
export const SLOWMO_BOSS_EXTRA_HOLD_MS = 200;
export const SLOWMO_RELEASE_MS = 240;
export const SLOWMO_SETTLE_PAD_MS = 64;
export const SLOWMO_REDUCED_TOTAL_MS = 1400;
export const SLOWMO_SKIP_GUARD_MS = 250;
export const SLOWMO_SKIP_HINT_MS = 350;

/** The Set that knocked the foe out. */
export interface KnockoutBlow { id: number; damage: number }

interface Props {
  /** Set while the knockout plays; null the rest of the time. */
  blow: KnockoutBlow | null; heartsLeft: number; foeName?: string; isBoss?: boolean; isElite?: boolean;
  impactDelayMs?: number; holdMs?: number; bannerDelayMs?: number; easeInMs?: number;
  onSkip?: () => void; onImpact?: () => void;
  /** "WIN!" lands. */
  onWinSlam?: () => void;
  anchors: Anchors; stageSize: { w: number; h: number }; reduced?: boolean;
}

/** The line under "YOU WIN!". */
const winLine = (foeName: string | undefined, heartsLeft: number, isBoss: boolean): string =>
  !isBoss && heartsLeft === 1 ? 'With 1 heart left!' : `${foeName || 'The foe'} is beaten!`;

const LETTERBOX_H = 52;
const EASE_SLOWMO_DRIFT = Easing.bezier(0.06, 0.94, 0.14, 1);

type ShardTuple = readonly [deg: number, dist: number, lift: number, size: number, color: string, delay: number, spin: number];
const CHROMA_SHARDS: readonly ShardTuple[] = [
  [-162, 148, -18, 17, '#FFE84D', 0, -115], [-134, 108, -36, 13, '#FFFDF5', 14, 95], [-102, 112, -42, 18, '#F5B800', 8, -80],
  [-68, 96, -32, 12, '#FB923C', 22, 125], [-36, 126, -16, 15, '#FFE84D', 10, 105], [-10, 106, -8, 13, '#16AA98', 18, -90],
  [18, 134, 6, 18, '#F5B800', 4, 115], [48, 116, 22, 13, '#FFFDF5', 20, -100], [82, 132, 32, 16, '#FFE84D', 12, 85],
  [116, 114, 26, 12, '#FB923C', 24, -120], [146, 154, 14, 17, '#F5B800', 6, 100], [172, 124, -4, 13, '#16AA98', 16, -85],
  [-148, 84, -12, 11, '#FFFDF5', 28, 70], [128, 168, 44, 15, '#FFE84D', 16, -95],
];
const BOSS_EXTRA_SHARDS: readonly ShardTuple[] = [
  [-174, 182, -24, 19, '#FFE84D', 12, -140], [-118, 166, -48, 18, '#FFFDF5', 20, 130], [-52, 174, -28, 19, '#F5B800', 16, -125],
  [6, 184, 12, 17, '#FFE84D', 24, 135], [64, 172, 38, 19, '#F5B800', 18, -130], [158, 188, 22, 18, '#FFFDF5', 28, 145],
];

const ChromaShard: React.FC<{ originX: number; originY: number; shard: ShardTuple; distScale: number; holdMs: number }> = ({
  originX, originY, shard: [deg, rawDist, rawLift, size, color, delay, spin], distScale, holdMs,
}) => {
  const p = useSharedValue(0), fade = useSharedValue(0);
  useEffect(() => {
    const start = fxMs(delay);
    p.value = withDelay(start, withTiming(1, { duration: Math.max(240, fxMs(holdMs + SLOWMO_RELEASE_MS - 120 - delay)), easing: EASE_SLOWMO_DRIFT }));
    fade.value = withDelay(start, withSequence(withTiming(1, { duration: fxMs(64), easing: EASE.ui }), withDelay(fxMs(Math.max(120, holdMs - 180 - delay)), withTiming(0, { duration: fxMs(SLOWMO_RELEASE_MS), easing: EASE.exitSoft }))));
    return () => cancelAll(p, fade);
  }, [delay, holdMs, p, fade]);
  const rad = (deg * Math.PI) / 180, dist = Math.round(rawDist * distScale), dx = Math.cos(rad) * dist, dy = Math.sin(rad) * dist + Math.round(rawLift * distScale), gravity = Math.round(44 * distScale), half = size / 2;
  const anim = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [
      { translateX: originX + dx * p.value - half },
      { translateY: originY + dy * p.value + gravity * p.value * p.value - half },
      { scale: 0.45 + Math.sin(Math.min(1, p.value * 1.4) * Math.PI * 0.5) * 0.65 },
      { rotate: `${deg + spin * p.value}deg` },
    ],
  }));
  return (
    <Animated.View pointerEvents="none" style={[st.shardWrap, { width: size, height: size }, anim]}>
      <Svg width={size} height={size} viewBox="0 0 22 22">
        <Polygon points="11.8,1.8 14.4,8.6 21.2,11.8 14.4,14.4 11.8,21.2 8.6,14.4 1.8,11.8 8.6,8.6" fill="rgba(44, 28, 18, 0.32)" />
        <Polygon points="11,0.8 13.8,8.0 21.2,11 13.8,14.0 11,21.2 8.2,14.0 0.8,11 8.2,8.0" fill={PAPER.stickerWhite} stroke={PAPER.stickerWhite} strokeWidth="1.6" strokeLinejoin="round" />
        <Polygon points="11,2.2 13.2,8.4 19.6,11 13.2,13.6 11,19.8 8.8,13.6 2.4,11 8.8,8.4" fill={color} stroke="#161412" strokeWidth="1.4" strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );
};

const WEB_TARANTINO_WIN_GRADE: ViewStyle | undefined = Platform.OS === 'web'
  ? ({ backgroundImage: 'radial-gradient(ellipse at center, rgba(16, 12, 8, 0.04) 46%, rgba(10, 7, 6, 0.36) 100%)' } as unknown as ViewStyle)
  : undefined;

const fireSlashAnim = (scaleSv: SharedValue<number>, opSv: SharedValue<number>, delayMs: number, scaleMs: number, inMs: number, holdMs: number, outMs: number) => {
  scaleSv.value = 0.08;
  const sc = withTiming(1, { duration: fxMs(scaleMs), easing: EASE.enter });
  const op = withSequence(withTiming(1, { duration: fxMs(inMs), easing: EASE.ui }), withDelay(fxMs(holdMs), withTiming(0, { duration: fxMs(outMs), easing: EASE.exitSoft })));
  scaleSv.value = delayMs > 0 ? withDelay(fxMs(delayMs), sc) : sc;
  opSv.value = delayMs > 0 ? withDelay(fxMs(delayMs), op) : op;
};

const KillSlash: React.FC<{ testID: string; origin: { x: number; y: number }; len: number; coreLen: number; boss?: boolean; animStyle: object }> = ({
  testID, origin, len, coreLen, boss, animStyle,
}) => (
  <Animated.View testID={testID} pointerEvents="none" style={[st.slashWrap, { width: len, left: origin.x - len / 2, top: origin.y - 4 }, animStyle]}>
    <View style={[st.slashOuter, boss && st.slashOuterBoss, { width: len }]}><View style={[st.slashCore, { width: coreLen }]} /></View>
  </Animated.View>
);

const KillCamOverlayActive: React.FC<Props & { blow: KnockoutBlow }> = ({
  blow, heartsLeft, foeName, isBoss = false, isElite = false,
  impactDelayMs = SLOWMO_IMPACT_DELAY_MS, holdMs: holdMsProp, bannerDelayMs: bannerDelayMsProp,
  easeInMs: easeInMsProp, onSkip, onImpact, onWinSlam, anchors, stageSize, reduced = false,
}) => {
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [origin, setOrigin] = useState({ x: 260, y: 120 });
  const [canSkip, setCanSkip] = useState(false);
  const [showSkipHint, setShowSkipHint] = useState(false);
  const [showBanner, setShowBanner] = useState(false);

  const firedKey = useRef<string | null>(null), skippedRef = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]), waitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSkipRef = useRef(onSkip); onSkipRef.current = onSkip;
  const onImpactRef = useRef(onImpact); onImpactRef.current = onImpact;

  const sysReduced = useReducedMotion();
  const insets = usePWASafeAreaInsets();
  const flashEnabled = ScreenFlashStorage.get();
  const noirOp = useSharedValue(0), barIn = useSharedValue(0), slashScale = useSharedValue(0), slashOp = useSharedValue(0);
  const slash2Scale = useSharedValue(0), slash2Op = useSharedValue(0);
  const skipHintOp = useSharedValue(0);

  const configuredHoldMs = useFinisherSlowMoHoldMs();
  const configuredBannerDelayMs = useFinisherBannerDelayMs();
  const configuredEaseInMs = useFinisherSlowMoEaseMs();
  const resolvedBannerDelayMs = bannerDelayMsProp ?? configuredBannerDelayMs;
  const resolvedEaseInMs = Math.max(0, easeInMsProp ?? configuredEaseInMs);
  const isQuiet = reduced || sysReduced;
  const holdDurationMs = Math.max(400, holdMsProp ?? configuredHoldMs) + (isBoss ? SLOWMO_BOSS_EXTRA_HOLD_MS : 0);
  const bannersEnabled = resolvedBannerDelayMs !== FINISHER_BANNER_DELAY_OFF && resolvedBannerDelayMs >= 0;
  const minBannerHoldMs = Math.min(450, Math.max(200, Math.round(holdDurationMs * 0.35)));
  const maxBannerDelayMs = Math.max(48, holdDurationMs - minBannerHoldMs);
  const effectiveBannerDelayMs = bannersEnabled ? Math.min(resolvedBannerDelayMs, maxBannerDelayMs) : FINISHER_BANNER_DELAY_OFF;
  const shouldShowFullBanner = bannersEnabled && effectiveBannerDelayMs < holdDurationMs - 140;
  const bannerAtMs = Math.max(48, effectiveBannerDelayMs);
  const distScale = viewportShakeScale(stageSize.w);
  const letterboxH = stageSize.h > 0 && stageSize.h < 520 ? Math.max(24, Math.round(stageSize.h * 0.082)) : LETTERBOX_H;
  const topLetterboxH = Math.max(letterboxH, insets.top + 8);
  const botLetterboxH = Math.max(letterboxH, insets.bottom + 14);
  const triggerKey = `win:${blow.id}`;

  const clearWaitTimer = useCallback(() => { if (waitTimerRef.current !== null) { clearTimeout(waitTimerRef.current); waitTimerRef.current = null; } }, []);
  const clearAllTimers = useCallback(() => { clearWaitTimer(); timers.current.forEach(clearTimeout); timers.current = []; }, [clearWaitTimer]);
  const cancelAllAnims = useCallback(() => cancelAll(noirOp, barIn, slashScale, slashOp, slash2Scale, slash2Op, skipHintOp), [noirOp, barIn, slashScale, slashOp, slash2Scale, slash2Op, skipHintOp]);
  const teardownUi = useCallback(() => { setBulletTime(false); setCanSkip(false); setShowSkipHint(false); setShowBanner(false); setActiveKey(null); }, []);

  const handleSkip = useCallback(() => {
    if (!canSkip || skippedRef.current || !activeKey) return;
    skippedRef.current = true;
    clearAllTimers(); cancelAllAnims(); teardownUi();
    band?.finale?.(true);
    onSkipRef.current?.();
  }, [canSkip, activeKey, clearAllTimers, cancelAllAnims, teardownUi]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !activeKey || !canSkip) return;
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSkip(); } };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeKey, canSkip, handleSkip]);

  useEffect(() => { if (!isQuiet) band?.playKillCamRiser?.(0); }, [triggerKey, isQuiet]);

  useEffect(() => {
    if (firedKey.current === triggerKey) return;
    clearWaitTimer();

    const start = () => {
      if (firedKey.current === triggerKey) return;
      clearAllTimers(); firedKey.current = triggerKey; skippedRef.current = false;
      const foeRect = anchors.rect('foe');
      setOrigin({ x: foeRect ? foeRect.x + foeRect.w / 2 : stageSize.w * 0.72, y: foeRect ? foeRect.y + foeRect.h / 2 : Math.min(130, stageSize.h * 0.22) });
      setCanSkip(false); setShowSkipHint(false); setShowBanner(isQuiet); setActiveKey(triggerKey);
      onImpactRef.current?.();

      if (isQuiet) {
        noirOp.value = 0; barIn.value = 0; slashOp.value = 0; slash2Op.value = 0; skipHintOp.value = 0;
        timers.current.push(setTimeout(() => setCanSkip(true), fxMs(YOU_WIN.readMs)));
        timers.current.push(setTimeout(() => setActiveKey(cur => (cur === triggerKey ? null : cur)), fxMs(SLOWMO_REDUCED_TOTAL_MS)));
        return;
      }
      setBulletTime(true, resolvedEaseInMs);
      band?.slowMoDefeat?.({ boss: isBoss || isElite });
      if (isBoss || isElite) band?.playKillCamShatter?.(48);
      const holdMs = fxMs(holdDurationMs), relMs = fxMs(SLOWMO_RELEASE_MS);
      skipHintOp.value = 0;
      // A tap meant for a card (a friend lands the last blow while you look for a Set) must not skip past "YOU WIN!".
      const readAtMs = shouldShowFullBanner ? bannerAtMs + YOU_WIN.readMs : SLOWMO_SKIP_GUARD_MS;
      timers.current.push(setTimeout(() => setCanSkip(true), fxMs(readAtMs)));
      timers.current.push(setTimeout(() => {
        setShowSkipHint(true);
        skipHintOp.value = stayTiming(1, { duration: fxMs(MS.quick), easing: EASE.ui });
      }, fxMs(readAtMs + SLOWMO_SKIP_HINT_MS - SLOWMO_SKIP_GUARD_MS)));
      noirOp.value = withSequence(withTiming(1, { duration: fxMs(MS.feedback), easing: EASE.enter }), withDelay(Math.max(40, holdMs - fxMs(MS.feedback)), withTiming(0, { duration: relMs, easing: EASE.exitSoft })));
      barIn.value = withSequence(withTiming(1, { duration: fxMs(MS.move), easing: EASE.enterSoft }), withDelay(Math.max(40, holdMs - fxMs(MS.move)), withTiming(0, { duration: fxMs(exitMs(MS.move)), easing: EASE.exitSoft })));
      fireSlashAnim(slashScale, slashOp, 0, MS.feedback, 48, 220, exitMs(MS.feedback));
      if (isBoss) fireSlashAnim(slash2Scale, slash2Op, 72, MS.feedback, 48, 240, exitMs(MS.feedback));
      else slash2Op.value = 0;

      if (shouldShowFullBanner) timers.current.push(setTimeout(() => setShowBanner(true), fxMs(bannerAtMs)));
      timers.current.push(setTimeout(() => releaseBulletTime(relMs), holdMs)); // time rushes back as the bars open
      timers.current.push(setTimeout(() => { setBulletTime(false); setCanSkip(false); setShowSkipHint(false); setShowBanner(false); setActiveKey(cur => (cur === triggerKey ? null : cur)); }, holdMs + relMs));
    };

    const waitMs = isQuiet ? 0 : fxMs(impactDelayMs);
    if (waitMs > 0) waitTimerRef.current = setTimeout(() => { waitTimerRef.current = null; start(); }, waitMs);
    else start();
    return () => clearWaitTimer();
  }, [triggerKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => { setBulletTime(false); clearAllTimers(); cancelAllAnims(); }, [clearAllTimers, cancelAllAnims]);

  const noirStyle = useAnimatedStyle(() => ({ opacity: noirOp.value }));
  const topBarStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, barIn.value * 4), transform: [{ translateY: -(1 - barIn.value) * (topLetterboxH + 4) }] }));
  const botBarStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, barIn.value * 4), transform: [{ translateY: (1 - barIn.value) * (botLetterboxH + 4) }] }));
  const slashStyle = useAnimatedStyle(() => ({ opacity: slashOp.value, transform: [{ rotate: '-18deg' }, { scaleX: slashScale.value }] }));
  const slash2Style = useAnimatedStyle(() => ({ opacity: slash2Op.value, transform: [{ rotate: '16deg' }, { scaleX: slash2Scale.value }] }));
  const skipHintStyle = useAnimatedStyle(() => ({ opacity: skipHintOp.value }));

  if (activeKey !== triggerKey) return null;
  const shards = isBoss ? [...CHROMA_SHARDS, ...BOSS_EXTRA_SHARDS] : CHROMA_SHARDS;
  const slashLen = Math.round(220 * distScale), slashCoreLen = Math.round(190 * distScale);

  return (
    <View testID="kill-cam-overlay" pointerEvents={canSkip ? 'auto' : 'none'} style={st.root}>
      {!isQuiet && (
        <>
          <Animated.View style={[st.noirWash, WEB_TARANTINO_WIN_GRADE, noirStyle]} />
          <Animated.View style={[st.letterbox, st.letterboxTop, { height: topLetterboxH }, topBarStyle]} />
          <Animated.View style={[st.letterbox, st.letterboxBottom, { height: botLetterboxH }, botBarStyle]} />
        </>
      )}
      {!isQuiet && flashEnabled && <KillSlash testID="kill-cam-slash-1" origin={origin} len={slashLen} coreLen={slashCoreLen} animStyle={slashStyle} />}
      {!isQuiet && flashEnabled && isBoss && <KillSlash testID="kill-cam-boss-slash-2" origin={origin} len={slashLen} coreLen={slashCoreLen} boss animStyle={slash2Style} />}
      {!isQuiet && shards.map((shard, idx) => <ChromaShard key={`${activeKey}-${idx}`} originX={origin.x} originY={origin.y} shard={shard} distScale={distScale} holdMs={holdDurationMs} />)}
      {showBanner && (
        <LabYouWin line={winLine(foeName, heartsLeft, isBoss)} stage={stageSize} showMs={isQuiet ? fxMs(SLOWMO_REDUCED_TOTAL_MS) : fxMs(holdDurationMs - bannerAtMs + SLOWMO_RELEASE_MS * 0.5)} onSlam={onWinSlam} reduced={isQuiet} />
      )}
      {!isQuiet && canSkip && showSkipHint && (
        <Animated.View testID="kill-cam-skip-hint" pointerEvents="none" style={[st.skipHint, { bottom: botLetterboxH + 8 }, skipHintStyle]}>
          <Text style={st.skipHintText}>Tap to continue</Text>
        </Animated.View>
      )}
      {/* On its own, not around the scene: on the web a view that becomes a button is a new element, and everything in it would play again. */}
      {canSkip && <Pressable testID="kill-cam-skip" onPress={handleSkip} accessibilityRole="button" accessibilityLabel="Continue" style={StyleSheet.absoluteFill} />}
    </View>
  );
};

const KillCamOverlay: React.FC<Props> = memo(function KillCamOverlay({ blow, ...rest }) { return blow ? <KillCamOverlayActive key={blow.id} blow={blow} {...rest} /> : null; });

const st = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 255, overflow: 'hidden' },
  noirWash: { ...StyleSheet.absoluteFillObject, backgroundColor: Platform.OS === 'web' ? 'rgba(28, 19, 14, 0.14)' : 'rgba(28, 19, 14, 0.24)', borderWidth: 6, borderColor: 'rgba(242, 199, 68, 0.28)' },
  letterbox: { position: 'absolute', left: 0, right: 0, height: LETTERBOX_H, backgroundColor: '#221914' },
  letterboxTop: { top: 0, borderBottomWidth: 3, borderBottomColor: PAPER.gold },
  letterboxBottom: { bottom: 0, borderTopWidth: 3, borderTopColor: PAPER.gold },
  slashWrap: { position: 'absolute', width: 220, height: 9, alignItems: 'center', justifyContent: 'center' },
  slashOuter: { width: 220, height: 8, borderRadius: 999, backgroundColor: PAPER.gold, borderWidth: 1.8, borderColor: PAPER.stickerWhite, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  slashOuterBoss: { backgroundColor: '#F6C844', borderColor: PAPER.crimson },
  slashCore: { width: 190, height: 2.5, borderRadius: 999, backgroundColor: PAPER.stickerWhite },
  shardWrap: { position: 'absolute', left: 0, top: 0 },
  skipHint: { position: 'absolute', right: 14, bottom: LETTERBOX_H + 10, backgroundColor: PAPER.cream, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftDark, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4, ...PAPER_SHADOW.sm },
  skipHintText: { fontSize: 10.5, fontWeight: '800', color: PAPER.ink, letterSpacing: 0.4 },
});

export default KillCamOverlay;
