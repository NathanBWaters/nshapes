/**
 * The foe's health bar.
 */
import React,{ useEffect,useRef } from 'react';
import { StyleSheet,Text,View } from 'react-native';
import Animated,{ cancelAnimation,useAnimatedStyle,useSharedValue,withDelay,withTiming } from 'react-native-reanimated';
import { PaperTextureLayer } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS,NB3_BATTLE_UI_SLICES } from '@/components/papercraft/nb3BattleUiAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS,PAPER } from '@/utils/colors';
import { EASE,MS } from '@/utils/motion';
import { fxMs } from '@/fx/clock';
import { CENTER,FILL_LEFT,TABULAR,plateOffsets } from '@/components/hudShared';
import { INK } from '@/components/ui';

const formatHpValue = (n: number): string => {
  if (n >= 1_000_000_000) return `${Math.round(n / 100_000_000) / 10}B`.replace(/\.0B$/, 'B');
  if (n >= 1_000_000) return `${Math.round(n / 100_000) / 10}M`.replace(/\.0M$/, 'M');
  return n.toLocaleString('en-US');
};

/** Adaptive segment count (4–10) for the enemy HP bar based on max HP and boss status. */
export const hpSegmentCount = (max: number, isBoss = false): number => {
  if (isBoss) return 10;
  if (max <= 60) return 4;
  if (max <= 150) return 5;
  if (max <= 350) return 6;
  if (max <= 900) return 8;
  return 10;
};

/** Foe HP bar: vivid segmented red GPU-composited `scaleX` fill + delayed pale damage trail. */
export const HpBar: React.FC<{
  hp: number; max: number; endless?: boolean; isBoss?: boolean; rivalPacePct?: number | null; rivalName?: string;
  fromHp?: number; playNonce?: number; reduced?: boolean; effects?: boolean; hpSuffix?: string;
  /** The fight's bar: this high, with what is left and nothing else. */
  height?: number;
}> = ({ hp, max, endless, isBoss = false, rivalPacePct = null, rivalName, fromHp, playNonce = 0, reduced = false, effects = true, hpSuffix = '', height }) => {
  const appActive = useAppActive();
  const osReducedMotion = useReducedMotion();
  const reducedMotion = reduced || osReducedMotion;
  const motionOn = effects && appActive && !reducedMotion;
  const safeMax = Math.max(1, max);
  const pct = max > 0 ? Math.max(0, Math.min(1, hp / safeMax)) : 0;
  const fromPct = fromHp !== undefined ? Math.max(0, Math.min(1, fromHp / safeMax)) : pct;
  const isHighlightDrain = fromHp !== undefined;

  const fill = useSharedValue(isHighlightDrain ? fromPct : pct);
  const trail = useSharedValue(isHighlightDrain ? fromPct : pct);
  const trailTargetRef = useRef(pct);
  const trailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTrailTimer = () => {
    if (trailTimerRef.current) { clearTimeout(trailTimerRef.current); trailTimerRef.current = null; }
  };

  useEffect(() => {
    if (isHighlightDrain) {
      clearTrailTimer();
      cancelAnimation(fill); cancelAnimation(trail);
      if (!motionOn || Math.abs(fromPct - pct) < 0.001) {
        fill.value = pct; trail.value = pct; return;
      }
      fill.value = fromPct; trail.value = fromPct;
      fill.value = withDelay(MS.quick, withTiming(pct, { duration: fxMs(MS.move), easing: EASE.ui }));
      trail.value = withDelay(MS.quick + MS.feedback * 2, withTiming(pct, { duration: fxMs(MS.hero), easing: EASE.ui }));
      return;
    }

    const prevTarget = trailTargetRef.current;
    trailTargetRef.current = pct;
    if (!motionOn) {
      clearTrailTimer(); cancelAnimation(fill); cancelAnimation(trail);
      fill.value = pct; trail.value = pct; return;
    }

    fill.value = withTiming(pct, { duration: fxMs(MS.feedback), easing: EASE.ui });
    if (pct > prevTarget) {
      clearTrailTimer(); cancelAnimation(trail); trail.value = pct;
    } else if (!trailTimerRef.current) {
      trailTimerRef.current = setTimeout(() => {
        trailTimerRef.current = null;
        trail.value = withTiming(trailTargetRef.current, { duration: fxMs(MS.move), easing: EASE.ui });
      }, fxMs(MS.screen));
    }
  }, [isHighlightDrain, fromPct, pct, playNonce, motionOn, fill, trail]);

  useEffect(() => () => { clearTrailTimer(); cancelAnimation(fill); cancelAnimation(trail); }, [fill, trail]);

  const fillStyle = useAnimatedStyle(() => ({ opacity: fill.value <= 0.001 ? 0 : 1, transform: [{ scaleX: Math.max(0.0001, fill.value) }] }));
  const trailStyle = useAnimatedStyle(() => ({ opacity: trail.value <= 0.001 ? 0 : 1, transform: [{ scaleX: Math.max(0.0001, trail.value) }] }));
  const shownHp = Math.max(0, Math.round(hp));
  const shownMax = Math.round(max);
  const fillBg = endless ? '#C81E1E' : pct > 0.5 ? '#C81E1E' : pct > 0.25 ? '#B93815' : '#BE123C';
  const segments = endless ? 0 : hpSegmentCount(safeMax, isBoss);

  return (
    <View testID="run-foe-hp" style={[battleHudStyles.hpTrack, height ? { height } : null]} accessibilityLabel={endless ? 'Foe health: endless' : `Foe health ${shownHp} of ${shownMax}`}>
      <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.battleHpFrame} slice={NB3_BATTLE_UI_SLICES.battleHpFrame.slice} edgeWidth={NB3_BATTLE_UI_SLICES.battleHpFrame.edgeWidth} style={battleHudStyles.hpFramePlate} />
      <View pointerEvents="none" style={battleHudStyles.hpFillClip}>
        <Animated.View testID="run-foe-hp-trail" style={[battleHudStyles.hpFill, battleHudStyles.hpTrail, trailStyle]} />
        <Animated.View testID="run-foe-hp-fill" style={[battleHudStyles.hpFill, { backgroundColor: fillBg }, fillStyle]}>
          <PaperTextureLayer tone="cream" opacity={0.14} />
          <View pointerEvents="none" style={battleHudStyles.hpFillGloss} />
          <View pointerEvents="none" style={battleHudStyles.hpFillShade} />
        </Animated.View>
        <View pointerEvents="none" style={battleHudStyles.hpTopCatchlight} />
        {segments > 1 && (
          <View testID="run-foe-hp-segments" pointerEvents="none" style={battleHudStyles.hpSegmentsLayer}>
            {Array.from({ length: segments - 1 }, (_, i) => {
              const idx = i + 1;
              const isMajor = segments >= 10 && idx % 5 === 0;
              return (
                <View
                  key={idx}
                  testID={isMajor ? `run-foe-hp-tick-major-${idx}` : `run-foe-hp-tick-${idx}`}
                  style={[
                    battleHudStyles.hpSegmentTick,
                    isMajor && battleHudStyles.hpSegmentTickMajor,
                    { left: `${(idx / segments) * 100}%` },
                  ]}
                />
              );
            })}
          </View>
        )}
      </View>
      {!endless && rivalPacePct !== null && (
        <View
          testID="run-rival-pace-pip"
          pointerEvents="none"
          accessibilityLabel={rivalName ? `${rivalName}'s pace marker` : 'Rival pace marker'}
          style={[battleHudStyles.rivalPacePip, { left: `${Math.max(2, Math.min(98, Math.round(rivalPacePct * 100)))}%` }]}
        />
      )}
      {endless ? (
        <Text maxFontSizeMultiplier={1.25} style={[battleHudStyles.hpText, battleHudStyles.hpEndless]}>∞</Text>
      ) : (
        <View style={battleHudStyles.hpTextPill} pointerEvents="none">
          <Text maxFontSizeMultiplier={1.25} style={[battleHudStyles.hpText, height ? { fontSize: Math.round(height * 0.62), lineHeight: Math.round(height * 0.8) } : null]} numberOfLines={1}>{height ? formatHpValue(shownHp) : `${formatHpValue(shownHp)} / ${formatHpValue(shownMax)}${hpSuffix}`}</Text>
        </View>
      )}
    </View>
  );
};

/** Exact canonical portrait/battle HUD styles. */
export const battleHudStyles = StyleSheet.create({
  hpTrack: { ...CENTER, position: 'relative', height: 22, borderRadius: 9, backgroundColor: 'transparent', overflow: 'visible' },
  hpFramePlate: plateOffsets(-2, -3, -3, -3),
  hpFillClip: { position: 'absolute', top: 3, bottom: 3.5, left: 4, right: 4, borderRadius: 6, overflow: 'hidden', zIndex: 1 },
  hpTopCatchlight: { position: 'absolute', top: 0, left: 0, right: 0, height: 2, backgroundColor: 'rgba(24, 14, 12, 0.22)' },
  hpFillGloss: { position: 'absolute', top: 1, left: 2, right: 2, height: 4.5, borderRadius: 3, backgroundColor: 'rgba(255, 255, 255, 0.34)' },
  hpFillShade: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 3.5, backgroundColor: 'rgba(64, 14, 12, 0.26)' },
  hpSegmentsLayer: { ...StyleSheet.absoluteFillObject, zIndex: 3 },
  hpSegmentTick: { position: 'absolute', top: 0, bottom: 0, width: 1.5, marginLeft: -0.75, backgroundColor: 'rgba(20, 16, 14, 0.58)' },
  hpSegmentTickMajor: { width: 2.25, marginLeft: -1.125, backgroundColor: 'rgba(18, 12, 10, 0.78)' },
  hpFill: { ...FILL_LEFT, overflow: 'hidden' },
  rivalPacePip: { position: 'absolute', top: 1, bottom: 1, width: 4, marginLeft: -2, borderRadius: 2, backgroundColor: PAPER.gold, borderWidth: 1, borderColor: INK, zIndex: 4 },
  hpTrail: { backgroundColor: PAPER.goldLight },
  hpTextPill: { paddingHorizontal: 7, paddingVertical: 0.5, zIndex: 5 },
  hpText: { ...TABULAR, flexShrink: 1, textAlign: 'center', fontWeight: '900', fontSize: 12, color: '#FFFDF7', textShadowColor: 'rgba(24, 10, 8, 0.72)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  hpEndless: { fontSize: 15, lineHeight: 16, color: COLORS.canvasWhite },
});
