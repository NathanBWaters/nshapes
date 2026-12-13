/** Seamless procedural papercraft textures & corrugated cardboard edge primitives. */
import React, { memo } from 'react';
import { Image, Platform, StyleSheet, View, type DimensionValue, type ImageSourcePropType, type StyleProp, type ViewStyle } from 'react-native';
import { Defs, LinearGradient, Path, Stop, Svg } from 'react-native-svg';

const isRenderable = (c: unknown): boolean => typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);

export type PaperTextureTone = 'cream' | 'kraft' | 'walnut' | 'navy' | 'felt';
export type PaperTextureKey = PaperTextureTone | 'corrugated' | 'corrugatedVertical';

export const PAPER_TEXTURE_ASSETS: Readonly<Record<PaperTextureKey, ImageSourcePropType>> = {
  cream: require('../../assets/textures/paper-cream.webp') as ImageSourcePropType,
  kraft: require('../../assets/textures/paper-kraft.webp') as ImageSourcePropType,
  walnut: require('../../assets/textures/paper-walnut.webp') as ImageSourcePropType,
  navy: require('../../assets/textures/paper-navy.webp') as ImageSourcePropType,
  felt: require('../../assets/textures/paper-felt.webp') as ImageSourcePropType,
  corrugated: require('../../assets/textures/corrugated-edge.webp') as ImageSourcePropType,
  corrugatedVertical: require('../../assets/textures/corrugated-edge-vertical.webp') as ImageSourcePropType,
};

/** Pre-baked translucent sepia fiber-grain WebPs replacing CSS mix-blend-mode:multiply on WebKit. */
export const PAPER_MULTIPLY_GRAIN_ASSETS: Readonly<Partial<Record<PaperTextureTone, ImageSourcePropType>>> = {
  cream: require('../../assets/textures/paper-cream-grain.webp') as ImageSourcePropType,
  kraft: require('../../assets/textures/paper-kraft-grain.webp') as ImageSourcePropType,
};

export const PAPER_TEXTURE_BASE_HEX: Readonly<Record<PaperTextureTone, string>> = {
  cream: '#FAF5E8', kraft: '#D4B88C', walnut: '#44362B', navy: '#23303E', felt: '#29696A',
};

const CORRUGATED_ASPECT_RATIO = 4;
const DEFAULT_TILE_SIZE = 196;
const A11Y_HIDDEN = { pointerEvents: 'none' as const, accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' as const };

const URI_CACHE = new Map<ImageSourcePropType, string | null>();
const WEB_TILE_CACHE = new Map<string, ViewStyle>();
const WEB_STRIP_CACHE = new Map<string, ViewStyle>();
const RADIUS_CACHE = new Map<number, ViewStyle>();

function cached<K, V>(map: Map<K, V>, max: number, key: K, make: () => V): V {
  const hit = map.get(key);
  if (hit !== undefined) return hit;
  const val = make();
  if (map.size < max) map.set(key, val);
  return val;
}

/** Synchronously extract a CSS-usable URI from a Metro/Expo asset handle. */
export function resolvePaperTextureUri(source: ImageSourcePropType): string | null {
  if (source == null) return null;
  if (URI_CACHE.has(source)) return URI_CACHE.get(source) ?? null;
  let result: string | null = null;
  const raw: unknown = source;
  if (typeof raw === 'string') {
    result = raw || null;
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as { uri?: unknown; default?: unknown };
    const candidate = typeof rec.uri === 'string' ? rec.uri
      : typeof rec.default === 'string' ? rec.default
      : rec.default && typeof rec.default === 'object' && 'uri' in rec.default && typeof (rec.default as { uri?: unknown }).uri === 'string'
        ? (rec.default as { uri: string }).uri : '';
    result = candidate || null;
  }
  if (result === null && typeof Image.resolveAssetSource === 'function') {
    try { const r = Image.resolveAssetSource(source); if (r && typeof r.uri === 'string' && r.uri) result = r.uri; } catch { result = null; }
  }
  if (URI_CACHE.size < 512) URI_CACHE.set(source, result);
  return result;
}

const escapeCssUrl = (uri: string): string => uri.replace(/"/g, '%22').replace(/\n|\r/g, '');
const getCachedRadiusStyle = (r: number | undefined): ViewStyle | undefined =>
  typeof r === 'number' && r > 0 ? cached(RADIUS_CACHE, 64, r, () => ({ borderRadius: r, overflow: 'hidden' })) : undefined;
const getCachedWebTileStyle = (uri: string, tile: number, blend: 'normal' | 'multiply' | 'soft-light' | 'overlay'): ViewStyle =>
  cached(WEB_TILE_CACHE, 128, `${uri}|${tile}|${blend}`, () => ({
    backgroundImage: `url("${escapeCssUrl(uri)}")`, backgroundRepeat: 'repeat', backgroundSize: `${tile}px ${tile}px`,
    backgroundPosition: '0 0', contain: 'layout style paint', ...(blend !== 'normal' ? { mixBlendMode: blend } : {}),
  }) as unknown as ViewStyle);
const getCachedWebStripStyle = (uri: string, orientation: 'horizontal' | 'vertical', wPx: number, hPx: number): ViewStyle =>
  cached(WEB_STRIP_CACHE, 64, `${uri}|${orientation}|${wPx}x${hPx}`, () => ({
    backgroundImage: `url("${escapeCssUrl(uri)}")`, backgroundRepeat: orientation === 'vertical' ? 'repeat-y' : 'repeat-x',
    backgroundSize: `${wPx}px ${hPx}px`, backgroundPosition: '0 0',
  }) as unknown as ViewStyle);

export interface PaperTextureLayerProps {
  tone?: PaperTextureTone; opacity?: number; tileSize?: number; borderRadius?: number;
  blendMode?: 'normal' | 'multiply' | 'soft-light' | 'overlay'; style?: StyleProp<ViewStyle>; testID?: string;
}

export const PaperTextureLayer: React.FC<PaperTextureLayerProps> = memo(function PaperTextureLayer({
  tone = 'cream', opacity = 0.66, tileSize = DEFAULT_TILE_SIZE, borderRadius, blendMode = 'normal', style, testID,
}) {
  const baseSource = PAPER_TEXTURE_ASSETS[tone] ?? PAPER_TEXTURE_ASSETS.cream;
  const radiusStyle = getCachedRadiusStyle(borderRadius);
  if (Platform.OS === 'web') {
    const prebaked = blendMode === 'multiply' ? PAPER_MULTIPLY_GRAIN_ASSETS[tone] : undefined;
    const uri = resolvePaperTextureUri(prebaked ?? baseSource);
    if (uri) {
      const tileStyle = getCachedWebTileStyle(uri, Math.max(64, Math.round(tileSize)), prebaked ? 'normal' : blendMode);
      return React.createElement(View, { ...A11Y_HIDDEN, testID, style: [styles.fill, radiusStyle, { opacity }, tileStyle, style] });
    }
  }
  return React.createElement(
    View, { ...A11Y_HIDDEN, testID, style: [styles.fill, styles.clip, radiusStyle, style] },
    React.createElement(Image, { source: baseSource, resizeMode: 'repeat', accessibilityIgnoresInvertColors: true, style: [styles.nativeTileImage, { opacity }] }),
  );
});

export interface CorrugatedStripProps {
  orientation?: 'horizontal' | 'vertical'; height?: number; width?: DimensionValue; length?: DimensionValue;
  borderRadius?: number; topRadius?: number; bottomRadius?: number; curveDepth?: number;
  variant?: 'auto' | 'image' | 'svg'; opacity?: number; style?: StyleProp<ViewStyle>; testID?: string;
}

const LINER_A: [string, string][] = [['0', '#EFE0BE'], ['0.55', '#D8BD92'], ['1', '#9A774A']];
const LINER_B: [string, string][] = [['0', '#DFC69B'], ['0.6', '#C5A270'], ['1', '#7B5B35']];

const CorrugatedSvg: React.FC<{ orientation: 'horizontal' | 'vertical'; thickness: number; curveDepth: number; opacity: number }> =
  memo(function CorrugatedSvg({ orientation, thickness, curveDepth, opacity }) {
    const uid = React.useId().replace(/[^a-zA-Z0-9_-]/g, '');
    const isV = orientation === 'vertical', size = Math.max(6, thickness), curve = isV ? 0 : Math.max(0, curveDepth), totalH = size + curve;

    if (!isRenderable(Svg) || !isRenderable(Path)) {
      const bw = Math.max(isV ? 1.2 : 1.5, Math.round(size * 0.2));
      return React.createElement(View, {
        style: {
          width: isV ? size : '100%', height: isV ? '100%' : totalH, opacity, backgroundColor: '#765634',
          ...(isV ? { borderLeftWidth: bw, borderLeftColor: '#DFC59A', borderRightWidth: bw, borderRightColor: '#C5A270' }
            : { borderTopWidth: bw, borderTopColor: '#DFC59A', borderBottomWidth: bw, borderBottomColor: '#C5A270' }),
        },
      });
    }

    const span = 256, liner = Math.max(isV ? 1.5 : 1.8, size * (isV ? 0.2 : 0.19)), mid = size * 0.5;
    const amp = Math.max(isV ? 1.1 : 1.2, (size - 2 * (liner + (isV ? 0.5 : 0.6))) * 0.44);
    const period = Math.max(8, Math.round(size * (isV ? 1.15 : 1.05))), ctrlCurve = curve * 1.35;
    const bowAt = (p: number) => { if (curve <= 0) return 0; const t = Math.max(0, Math.min(1, p / span)); return 2 * t * (1 - t) * ctrlCurve; };
    const f2 = (n: number) => n.toFixed(2);
    const segs: string[] = [isV ? `M ${f2(mid)} 0` : `M 0 ${f2(mid + bowAt(0))}`];
    for (let p = 0; p < span; p += period) {
      const [p1, p2, p3, p4] = [p + period * 0.25, p + period * 0.5, p + period * 0.75, p + period];
      segs.push(
        ...(isV
          ? [`Q ${f2(mid - amp * 1.35)} ${f2(p1)} ${f2(mid)} ${f2(p2)}`, `Q ${f2(mid + amp * 1.35)} ${f2(p3)} ${f2(mid)} ${f2(p4)}`]
          : [`Q ${f2(p1)} ${f2(mid - amp * 1.35 + bowAt(p1))} ${f2(p2)} ${f2(mid + bowAt(p2))}`, `Q ${f2(p3)} ${f2(mid + amp * 1.35 + bowAt(p3))} ${f2(p4)} ${f2(mid + bowAt(p4))}`]),
      );
    }
    const wavePath = segs.join(' ');
    const hBand = (y0: number, y1: number) =>
      curve > 0 ? `M 0 ${y0} Q ${span * 0.5} ${y0 + ctrlCurve} ${span} ${y0} L ${span} ${y1} Q ${span * 0.5} ${y1 + ctrlCurve} 0 ${y1} Z` : `M 0 ${y0} H ${span} V ${y1} H 0 Z`;
    const [bandPath, linerAPath, linerBPath] = isV
      ? [`M 0 0 H ${size} V ${span} H 0 Z`, `M 0 0 H ${liner} V ${span} H 0 Z`, `M ${size - liner} 0 H ${size} V ${span} H ${size - liner} Z`]
      : [hBand(0, size), hBand(0, liner), hBand(size - liner, size)];

    const gA = `corrugated${isV ? 'Left' : 'Top'}Grad-${uid}`, gB = `corrugated${isV ? 'Right' : 'Bot'}Grad-${uid}`;
    const hasGrads = isRenderable(Defs) && isRenderable(LinearGradient) && isRenderable(Stop);
    const mkGrad = (id: string, stops: [string, string][]) =>
      React.createElement(LinearGradient, { id, x1: '0', y1: '0', x2: isV ? '1' : '0', y2: isV ? '0' : '1' },
        ...stops.map(([offset, stopColor]) => React.createElement(Stop, { key: offset, offset, stopColor })));
    const strokes: [string, number, number, number?][] = [['#593D21', isV ? 1.4 : 1.5, 0.24], ['#CFAF7E', isV ? 1.05 : 1.15, 0.16], ['#EBD5AE', isV ? 0.5 : 0.55, 0.065, 0.72]];

    return React.createElement(
      Svg, { width: isV ? size : '100%', height: isV ? '100%' : totalH, viewBox: isV ? `0 0 ${size} ${span}` : `0 0 ${span} ${totalH}`, preserveAspectRatio: 'none', style: { opacity } },
      hasGrads ? React.createElement(Defs, null, mkGrad(gA, LINER_A), mkGrad(gB, LINER_B)) : null,
      React.createElement(Path, { d: bandPath, fill: '#745332' }),
      ...strokes.map(([stroke, minW, mult, op], idx) =>
        React.createElement(Path, { key: idx, d: wavePath, fill: 'none', stroke, strokeWidth: Math.max(minW, size * mult), strokeLinecap: 'round', ...(op !== undefined ? { opacity: op } : {}) })),
      React.createElement(Path, { d: linerAPath, fill: hasGrads ? `url(#${gA})` : '#DFC59A' }),
      React.createElement(Path, { d: linerBPath, fill: hasGrads ? `url(#${gB})` : '#C8A676' }),
    );
  });

export const CorrugatedStrip: React.FC<CorrugatedStripProps> = memo(function CorrugatedStrip({
  orientation = 'horizontal', height = 10, width = '100%', length = '100%', borderRadius = 0, topRadius = 0,
  bottomRadius, curveDepth = 0, variant = 'auto', opacity = 1, style, testID,
}) {
  const isV = orientation === 'vertical', safeHeight = Math.max(6, height);
  const thickness = isV && typeof width === 'number' ? Math.max(6, width) : safeHeight;
  const safeCurve = isV ? 0 : Math.max(0, curveDepth), botR = bottomRadius ?? borderRadius;
  const radiusStyle: ViewStyle | undefined = topRadius > 0 || botR > 0
    ? { borderTopLeftRadius: topRadius, borderTopRightRadius: topRadius, borderBottomLeftRadius: botR, borderBottomRightRadius: botR } : undefined;
  const boxSize: ViewStyle = isV ? { width: thickness, height: length } : { width, height: safeHeight + safeCurve };

  const renderSvg = (withFallbackBg: boolean, curve: number) =>
    React.createElement(View, { ...A11Y_HIDDEN, testID, style: [styles.corrugatedBase, withFallbackBg && styles.corrugatedFallbackBg, boxSize, curve === 0 ? radiusStyle : undefined, style] },
      React.createElement(CorrugatedSvg, { orientation, thickness, curveDepth: curve, opacity }));

  if (variant === 'svg' || (variant === 'auto' && safeCurve > 0)) return renderSvg(false, safeCurve);

  const source = isV ? PAPER_TEXTURE_ASSETS.corrugatedVertical : PAPER_TEXTURE_ASSETS.corrugated;
  if (Platform.OS === 'web') {
    const uri = resolvePaperTextureUri(source);
    if (uri) {
      const tileSpan = Math.max(24, Math.round(thickness * CORRUGATED_ASPECT_RATIO));
      const stripStyle = getCachedWebStripStyle(uri, orientation, isV ? thickness : tileSpan, isV ? tileSpan : safeHeight);
      return React.createElement(View, { ...A11Y_HIDDEN, testID, style: [styles.corrugatedBase, styles.corrugatedFallbackBg, { ...boxSize, opacity }, radiusStyle, stripStyle, style] });
    }
  }
  if (variant === 'image') {
    return React.createElement(View, { ...A11Y_HIDDEN, testID, style: [styles.corrugatedBase, styles.corrugatedFallbackBg, boxSize, radiusStyle, style] },
      React.createElement(Image, { source, resizeMode: 'repeat', accessibilityIgnoresInvertColors: true, style: isV ? { width: thickness, height: '100%', opacity } : { width: '100%', height: safeHeight, opacity } }));
  }
  return renderSvg(true, 0);
});

const styles = StyleSheet.create({
  fill: { ...StyleSheet.absoluteFillObject },
  clip: { overflow: 'hidden' },
  nativeTileImage: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  corrugatedBase: { overflow: 'hidden' },
  corrugatedFallbackBg: { backgroundColor: '#825F3A' },
});
