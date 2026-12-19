import React from 'react';
import { Platform, Pressable, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, { SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import { PaperStandee } from '@/components/papercraft/PaperStandee';
import type { BiomeId } from '@/adventure/types';
import { BIOME_LIGHTING } from '@/theme/storybookArtTokens';
import type { CreatureScaleTier } from './RigLayers';
import type { PartStyle } from './useCreatureMotion';

interface StageFrame { borderColor: string; backgroundColor: string }

export interface StaticCreatureStageProps {
  size: number; frame?: StageFrame; scaleTier?: CreatureScaleTier; biomeId?: BiomeId;
  testID: string; accessibilityLabel: string;
  paperCutout?: boolean; showStandeeBase?: boolean; cutoutBorderPx?: number;
  silhouetteMode?: boolean; animatedCutout?: boolean; disableWebCutoutFilter?: boolean;
  rig: React.ReactNode; children?: React.ReactNode;
}

interface CreatureStageProps extends StaticCreatureStageProps {
  interactive: boolean; onPress: () => void;
  shadow?: {
    testID: string; minWidth: number; minHeight: number; style: PartStyle;
    penumbraStyle?: PartStyle; bodyTy?: SharedValue<number>; squashY?: SharedValue<number>;
  };
  rigRootStyle: PartStyle;
}

const SHADOW_SCALE: Record<CreatureScaleTier, { w: number; h: number; minH: number; core: string; halo: string }> = {
  standard: { w: 0.58, h: 0.11, minH: 0, core: 'rgba(44, 30, 18, 0.28)', halo: 'rgba(44, 30, 18, 0.13)' },
  elite: { w: 0.66, h: 0.128, minH: 1, core: 'rgba(44, 30, 18, 0.32)', halo: 'rgba(44, 30, 18, 0.15)' },
  boss: { w: 0.74, h: 0.145, minH: 4, core: 'rgba(44, 30, 18, 0.38)', halo: 'rgba(44, 30, 18, 0.19)' },
};

const WEB_CONTAIN: ViewStyle | undefined = Platform.OS === 'web' ? ({ contain: 'layout style' } as ViewStyle) : undefined;

export const resolveCutoutBorderPx = (size: number, override?: number) =>
  override ?? (size >= 96 ? 2.9 : size >= 64 ? 2.5 : size >= 44 ? 2.1 : 1.5);

const frameStyleFor = (size: number, frame?: StageFrame): ViewStyle =>
  frame
    ? { width: size, height: size, borderRadius: Math.max(10, Math.round(size * 0.24)), borderWidth: 2, borderColor: frame.borderColor, backgroundColor: frame.backgroundColor }
    : { width: size, height: size };

const wrapStandee = (p: StaticCreatureStageProps) =>
  p.paperCutout && !p.silhouetteMode ? (
    <PaperStandee
      size={p.size} showStandeeBase={p.showStandeeBase ?? false} baseWidthRatio={0.56} baseOffsetY={1}
      borderPx={resolveCutoutBorderPx(p.size, p.cutoutBorderPx)} silhouetteMode={p.silhouetteMode ?? false}
      animated={p.animatedCutout} disableWebFilter={p.disableWebCutoutFilter ?? false} fill
    >
      {p.rig}
    </PaperStandee>
  ) : p.rig;

const BossHalo = ({ size, scaleTier, frame }: { size: number; scaleTier: CreatureScaleTier; frame?: StageFrame }) =>
  scaleTier === 'boss' && !frame ? (
    <View
      pointerEvents="none" testID="boss-atmospheric-halo"
      style={[styles.bossHalo, { width: Math.round(size * 0.96), height: Math.round(size * 0.92), borderRadius: Math.round(size * 0.48) }]}
    />
  ) : null;

function useShadowLiftStyle(isPenumbra: boolean, size: number, bodyTy?: SharedValue<number>, squashY?: SharedValue<number>) {
  return useAnimatedStyle(() => {
    const ty = bodyTy ? bodyTy.value : 0, sqY = squashY ? squashY.value : 1;
    const lift = Math.min(1, Math.max(0, -ty) / Math.max(8, size * 0.28));
    const stomp = Math.min(1, Math.max(0, ty) / Math.max(6, size * 0.14));
    const sq = Math.max(0, 1 - sqY);
    if (isPenumbra) {
      return {
        opacity: Math.max(0.08, Math.min(1, (1 + sq * 0.2 + stomp * 0.12) * (1 - lift * 0.42))),
        transform: [{ translateX: lift * size * 0.045 }, { scaleX: 1 + sq * 0.26 + stomp * 0.16 + lift * 0.06 }, { scaleY: Math.max(0.7, 1 + sq * 0.1 - lift * 0.18) }],
      };
    }
    return {
      opacity: Math.max(0.12, Math.min(1, (1 + sq * 0.25 + stomp * 0.16) * (1 - lift * 0.58))),
      transform: [{ scaleX: (1 + sq * 0.32 + stomp * 0.14) * (1 - lift * 0.28) }, { scaleY: Math.max(0.6, (1 + sq * 0.12 + stomp * 0.08) * (1 - lift * 0.32)) }],
    };
  }) as PartStyle;
}

const ShadowPlate: React.FC<{
  testID: string; box: ViewStyle & { borderRadius: number }; color: string; outerStyle: PartStyle; coupledStyle?: PartStyle;
}> = ({ testID, box, color, outerStyle, coupledStyle }) =>
  coupledStyle ? (
    <Animated.View pointerEvents="none" testID={testID} style={[styles.groundShadow, box, outerStyle]}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: box.borderRadius, backgroundColor: color }, coupledStyle]} />
    </Animated.View>
  ) : (
    <Animated.View pointerEvents="none" testID={testID} style={[styles.groundShadow, box, { backgroundColor: color }, outerStyle]} />
  );

/** Zero-Reanimated-hook static stage shared by static lightweight enemies and fighters. */
export const StaticCreatureStage: React.FC<StaticCreatureStageProps> = (props) => (
  <View
    style={[styles.stageBase, WEB_CONTAIN, frameStyleFor(props.size, props.frame)]}
    testID={props.testID} accessibilityRole="image" accessibilityLabel={props.accessibilityLabel}
  >
    <BossHalo size={props.size} scaleTier={props.scaleTier ?? 'standard'} frame={props.frame} />
    <View style={StyleSheet.absoluteFill}>{wrapStandee(props)}</View>
    {props.children}
  </View>
);

export const CreatureStage: React.FC<CreatureStageProps> = (props) => {
  const { size, frame, testID, accessibilityLabel, interactive, onPress, shadow, scaleTier = 'standard', rigRootStyle, children } = props;
  const hasDirectCoupling = shadow?.bodyTy !== undefined || shadow?.squashY !== undefined;
  const coreLiftStyle = useShadowLiftStyle(false, size, shadow?.bodyTy, shadow?.squashY);
  const penumbraLiftStyle = useShadowLiftStyle(true, size, shadow?.bodyTy, shadow?.squashY);

  const tierCfg = SHADOW_SCALE[scaleTier];
  const biomeShadow = props.biomeId && scaleTier === 'standard' ? BIOME_LIGHTING[props.biomeId] : undefined;
  const shadowCoreColor = biomeShadow?.shadowCore ?? tierCfg.core;
  const shadowHaloColor = biomeShadow?.shadowHalo ?? tierCfg.halo;
  const shadowW = shadow ? Math.max(shadow.minWidth, Math.round(size * tierCfg.w)) : 0;
  const shadowH = shadow ? Math.max(shadow.minHeight + tierCfg.minH, Math.round(size * tierCfg.h)) : 0;
  const outerW = Math.round(shadowW * 1.18), outerH = Math.round(shadowH * 1.32);

  const stage = (
    <View
      style={[styles.stageBase, WEB_CONTAIN, frameStyleFor(size, frame)]}
      testID={testID} accessibilityRole={interactive ? 'button' : 'image'} accessibilityLabel={accessibilityLabel}
    >
      <BossHalo size={size} scaleTier={scaleTier} frame={frame} />
      {shadow && (
        <>
          <ShadowPlate
            testID={`${shadow.testID}-penumbra`} color={shadowHaloColor}
            box={{ width: outerW, height: outerH, borderRadius: outerH, bottom: Math.max(1, Math.round(size * 0.048)), marginLeft: Math.round(size * 0.03) }}
            outerStyle={shadow.penumbraStyle ?? shadow.style} coupledStyle={hasDirectCoupling ? penumbraLiftStyle : undefined}
          />
          <ShadowPlate
            testID={shadow.testID} color={shadowCoreColor}
            box={{ width: shadowW, height: shadowH, borderRadius: shadowH, bottom: Math.max(2, Math.round(size * 0.062)), marginLeft: Math.round(size * 0.018) }}
            outerStyle={shadow.style} coupledStyle={hasDirectCoupling ? coreLiftStyle : undefined}
          />
        </>
      )}
      <Animated.View style={[StyleSheet.absoluteFill, rigRootStyle]}>
        {wrapStandee({ ...props, animatedCutout: props.animatedCutout ?? true })}
      </Animated.View>
      {children}
    </View>
  );

  return interactive ? <Pressable onPress={onPress} hitSlop={4} testID={`${testID}-pressable`}>{stage}</Pressable> : stage;
};

const styles = StyleSheet.create({
  stageBase: { position: 'relative', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  groundShadow: { position: 'absolute' },
  bossHalo: { position: 'absolute', backgroundColor: 'rgba(215, 190, 150, 0.24)', borderWidth: 1.5, borderColor: 'rgba(251, 248, 241, 0.42)' },
});
