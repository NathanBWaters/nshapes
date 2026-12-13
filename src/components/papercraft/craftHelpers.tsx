import React, { useId } from 'react';
import { Platform, StyleSheet, View, type ViewStyle } from 'react-native';
import { Circle, Defs, Line, LinearGradient, Path, Pattern, Polygon, Rect, Stop, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { PAPER } from '@/utils/colors';
import { PaperTextureLayer, type PaperTextureTone } from '@/utils/paperTextures';
import { CraftIcon, type CraftIconName } from './CraftIcons';

const isEl = (c: unknown): boolean =>
  typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);

export const SVG_CAPS = {
  svg: isEl(Svg), path: isEl(Path), polygon: isEl(Polygon), rect: isEl(Rect),
  circle: isEl(Circle), line: isEl(Line),
  gradient: isEl(Defs) && isEl(LinearGradient) && isEl(Stop),
  pattern: isEl(Defs) && isEl(Pattern) && isEl(Rect),
};

export const useSafeSvgId = (): string => useId().replace(/[^a-zA-Z0-9_-]/g, '');

export function LinearGrad({
  id, x1 = 0, y1 = 0, x2 = 0, y2 = 1, stops,
}: {
  id: string; x1?: number | string; y1?: number | string; x2?: number | string; y2?: number | string;
  stops: readonly (readonly [string, string, (number | string)?])[];
}) {
  return (
    <LinearGradient id={id} x1={x1} y1={y1} x2={x2} y2={y2}>
      {stops.map(([offset, stopColor, stopOpacity]) => (
        <Stop key={offset} offset={offset} stopColor={stopColor} {...(stopOpacity !== undefined ? { stopOpacity } : {})} />
      ))}
    </LinearGradient>
  );
}

export function CraftSlotIcon({
  craftIcon, craftSize, sticker = false, icon, iconSize, iconColor,
}: {
  craftIcon?: CraftIconName; craftSize: number; sticker?: boolean;
  icon?: IconName; iconSize: number; iconColor: string;
}): React.ReactElement | null {
  if (craftIcon) return <CraftIcon name={craftIcon} size={craftSize} sticker={sticker} />;
  if (icon) return <Icon name={icon} size={iconSize} color={iconColor} noShadow />;
  return null;
}

export interface TornEdgeStripProps {
  height: number; viewBox: string; clipPolygon: string; fillPath: string; edgePath: string;
  fillColor: string; highlightColor: string; highlightOpacity: number; highlightWidth: number;
  highlightOffsetY?: number; borderColor?: string; borderOpacity?: number; borderWidth?: number;
  nativeShadowDy?: number; textureTone?: PaperTextureTone; textureOpacity?: number;
  textureBlend?: 'normal' | 'multiply' | 'soft-light'; showTexture?: boolean; fallbackStyle?: ViewStyle;
}

export const TornEdgeStrip: React.FC<TornEdgeStripProps> = ({
  height, viewBox, clipPolygon, fillPath, edgePath, fillColor,
  highlightColor, highlightOpacity, highlightWidth, highlightOffsetY = 0,
  borderColor, borderOpacity = 0.72, borderWidth = 0.95, nativeShadowDy,
  textureTone = 'cream', textureOpacity = 0.44, textureBlend = 'multiply', showTexture = true,
  fallbackStyle,
}) => {
  const hasSvg = SVG_CAPS.svg && SVG_CAPS.path;
  const edgeStrokes = (
    <>
      <Path
        d={edgePath} fill="none" stroke={highlightColor} strokeOpacity={highlightOpacity} strokeWidth={highlightWidth}
        transform={highlightOffsetY ? `translate(0, ${highlightOffsetY})` : undefined}
      />
      {borderColor ? <Path d={edgePath} fill="none" stroke={borderColor} strokeOpacity={borderOpacity} strokeWidth={borderWidth} /> : null}
    </>
  );

  if (Platform.OS === 'web') {
    return (
      <>
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFillObject, { backgroundColor: fillColor, clipPath: clipPolygon, WebkitClipPath: clipPolygon } as unknown as ViewStyle]}
        >
          {showTexture ? <PaperTextureLayer tone={textureTone} opacity={textureOpacity} blendMode={textureBlend} /> : null}
        </View>
        {hasSvg && (
          <Svg width="100%" height={height} viewBox={viewBox} preserveAspectRatio="none" style={StyleSheet.absoluteFillObject}>
            {edgeStrokes}
          </Svg>
        )}
      </>
    );
  }

  if (!hasSvg) return fallbackStyle ? <View style={[fallbackStyle, { backgroundColor: fillColor }]} /> : null;
  return (
    <Svg width="100%" height={height} viewBox={viewBox} preserveAspectRatio="none">
      {nativeShadowDy !== undefined && <Path d={fillPath} fill={PAPER.ink} fillOpacity={0.14} transform={`translate(0, ${nativeShadowDy})`} />}
      <Path d={fillPath} fill={fillColor} />
      {edgeStrokes}
    </Svg>
  );
};

export const craftBaseStyles = StyleSheet.create({
  fullImg: { width: '100%', height: '100%' },
  centered: { position: 'relative', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  fillCentered: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  topEdge: { position: 'absolute', top: 0, left: 0, right: 0 },
});
