/**
 * Seamless procedural papercraft textures & corrugated cardboard edge primitives.
 *
 * All 7 craft textures live in `assets/textures/` as tiny, toroidally seamless WebPs
 * (plus 2 pre-baked warm-sepia translucent alpha-grain WebPs for cream & kraft so
 * Web renders `blendMode="multiply"` at `mix-blend-mode: normal` with ZERO Safari/WebKit
 * offscreen compositor isolation layers!). Loaded via static `require(...)` so Metro
 * bundles them cleanly for Web, iOS, Android, and Jest with zero external dependencies.
 */
import React, { memo } from 'react';
import {
  Image,
  Platform,
  StyleSheet,
  View,
  type DimensionValue,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  Defs,
  LinearGradient,
  Path,
  Stop,
  Svg,
} from 'react-native-svg';

function isRenderableElementType(component: unknown): boolean {
  return (
    typeof component === 'function' ||
    typeof component === 'string' ||
    (typeof component === 'object' && component !== null)
  );
}

export type PaperTextureTone = 'cream' | 'kraft' | 'walnut' | 'navy' | 'felt';
export type PaperTextureKey = PaperTextureTone | 'corrugated' | 'corrugatedVertical';

/**
 * Static bundled craft textures (crisp WebP, ~46.5 KB total across all 9 files):
 * - `cream`, `kraft`, `walnut`, `navy`, `felt`: 256×256 toroidally seamless paper stocks.
 * - `corrugated`: 128×32 horizontally seamless corrugated cardboard edge strip (4:1 aspect).
 * - `corrugatedVertical`: 32×128 vertically seamless corrugated cardboard spine strip (1:4 aspect).
 */
export const PAPER_TEXTURE_ASSETS: Readonly<Record<PaperTextureKey, ImageSourcePropType>> = {
  cream: require('../../assets/textures/paper-cream.webp') as ImageSourcePropType,
  kraft: require('../../assets/textures/paper-kraft.webp') as ImageSourcePropType,
  walnut: require('../../assets/textures/paper-walnut.webp') as ImageSourcePropType,
  navy: require('../../assets/textures/paper-navy.webp') as ImageSourcePropType,
  felt: require('../../assets/textures/paper-felt.webp') as ImageSourcePropType,
  corrugated: require('../../assets/textures/corrugated-edge.webp') as ImageSourcePropType,
  corrugatedVertical: require('../../assets/textures/corrugated-edge-vertical.webp') as ImageSourcePropType,
};

/**
 * Pre-baked translucent warm-sepia fiber grain WebPs (`192×192`, RGBA) mathematically
 * calibrated to match `mix-blend-mode: multiply` over colored cardstock while compositing
 * at `mix-blend-mode: normal` (zero Safari/WebKit isolated GPU render-target passes).
 */
export const PAPER_MULTIPLY_GRAIN_ASSETS: Readonly<
  Partial<Record<PaperTextureTone, ImageSourcePropType>>
> = {
  cream: require('../../assets/textures/paper-cream-grain.webp') as ImageSourcePropType,
  kraft: require('../../assets/textures/paper-kraft-grain.webp') as ImageSourcePropType,
};

/** Exact mean base hex color for each procedural paper stock texture. */
export const PAPER_TEXTURE_BASE_HEX: Readonly<Record<PaperTextureTone, string>> = {
  cream: '#FAF5E8',
  kraft: '#D4B88C',
  walnut: '#44362B',
  navy: '#23303E',
  felt: '#29696A',
};

const CORRUGATED_ASPECT_RATIO = 4; // 128px / 32px
const DEFAULT_TILE_SIZE = 196;

/** Module-level URI resolution cache avoids repeated `Image.resolveAssetSource` work on every render. */
const URI_CACHE = new Map<ImageSourcePropType, string | null>();
const WEB_TILE_STYLE_CACHE = new Map<string, ViewStyle>();
const WEB_STRIP_STYLE_CACHE = new Map<string, ViewStyle>();
const RADIUS_STYLE_CACHE = new Map<number, ViewStyle>();

/**
 * Synchronously extracts a CSS-usable URI from a Metro/Expo static `require(...)`
 * asset handle across Web, React Native, and Jest environments. Returns `null`
 * when no string URI is available (e.g. Jest numeric asset stub).
 */
export function resolvePaperTextureUri(source: ImageSourcePropType): string | null {
  if (source === null || source === undefined) return null;
  if (URI_CACHE.has(source)) {
    return URI_CACHE.get(source) ?? null;
  }

  let result: string | null = null;
  const raw: unknown = source;

  if (typeof raw === 'string') {
    result = raw.length > 0 ? raw : null;
  } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const record = raw as { uri?: unknown; default?: unknown };
    if (typeof record.uri === 'string' && record.uri.length > 0) {
      result = record.uri;
    } else if (typeof record.default === 'string' && record.default.length > 0) {
      result = record.default;
    } else if (
      record.default &&
      typeof record.default === 'object' &&
      'uri' in record.default &&
      typeof (record.default as { uri?: unknown }).uri === 'string'
    ) {
      const nestedUri = (record.default as { uri: string }).uri;
      result = nestedUri.length > 0 ? nestedUri : null;
    }
  }

  if (result === null && typeof Image.resolveAssetSource === 'function') {
    try {
      const resolved = Image.resolveAssetSource(source);
      if (resolved && typeof resolved.uri === 'string' && resolved.uri.length > 0) {
        result = resolved.uri;
      }
    } catch {
      result = null;
    }
  }

  // Only cache deterministic object/number/string handles (cap growth safely)
  if (URI_CACHE.size < 512) {
    URI_CACHE.set(source, result);
  }
  return result;
}

function escapeCssUrl(uri: string): string {
  return uri.replace(/"/g, '%22').replace(/\n|\r/g, '');
}

function getCachedRadiusStyle(borderRadius: number | undefined): ViewStyle | undefined {
  if (typeof borderRadius !== 'number' || borderRadius <= 0) return undefined;
  let cached = RADIUS_STYLE_CACHE.get(borderRadius);
  if (!cached) {
    cached = { borderRadius, overflow: 'hidden' };
    if (RADIUS_STYLE_CACHE.size < 64) {
      RADIUS_STYLE_CACHE.set(borderRadius, cached);
    }
  }
  return cached;
}

function getCachedWebTileStyle(
  uri: string,
  clampedTile: number,
  cssBlend: 'normal' | 'multiply' | 'soft-light' | 'overlay'
): ViewStyle {
  const key = `${uri}|${clampedTile}|${cssBlend}`;
  let cached = WEB_TILE_STYLE_CACHE.get(key);
  if (!cached) {
    cached = {
      backgroundImage: `url("${escapeCssUrl(uri)}")`,
      backgroundRepeat: 'repeat',
      backgroundSize: `${clampedTile}px ${clampedTile}px`,
      backgroundPosition: '0 0',
      contain: 'layout style paint',
      ...(cssBlend !== 'normal' ? { mixBlendMode: cssBlend } : {}),
    } as unknown as ViewStyle;
    if (WEB_TILE_STYLE_CACHE.size < 128) {
      WEB_TILE_STYLE_CACHE.set(key, cached);
    }
  }
  return cached;
}

function getCachedWebStripStyle(
  uri: string,
  orientation: 'horizontal' | 'vertical',
  wPx: number,
  hPx: number
): ViewStyle {
  const key = `${uri}|${orientation}|${wPx}x${hPx}`;
  let cached = WEB_STRIP_STYLE_CACHE.get(key);
  if (!cached) {
    cached = {
      backgroundImage: `url("${escapeCssUrl(uri)}")`,
      backgroundRepeat: orientation === 'vertical' ? 'repeat-y' : 'repeat-x',
      backgroundSize: `${wPx}px ${hPx}px`,
      backgroundPosition: '0 0',
    } as unknown as ViewStyle;
    if (WEB_STRIP_STYLE_CACHE.size < 64) {
      WEB_STRIP_STYLE_CACHE.set(key, cached);
    }
  }
  return cached;
}

export interface PaperTextureLayerProps {
  /** Which procedural craft paper stock to tile. Defaults to `'cream'`. */
  tone?: PaperTextureTone;
  /** Overlay opacity (0–1). Defaults to `0.66` so matte cotton/kraft fiber & pulp grain read crisply. */
  opacity?: number;
  /** Logical tile size in px on Web (defaults to `196` for crisp retina supersampling). */
  tileSize?: number;
  /** Optional border radius to clip the overlay cleanly to its parent card/panel. */
  borderRadius?: number;
  /** Optional CSS blend mode on Web (`'normal' | 'multiply' | 'soft-light' | 'overlay'`). */
  blendMode?: 'normal' | 'multiply' | 'soft-light' | 'overlay';
  /** Optional extra ViewStyle overrides merged after `StyleSheet.absoluteFill`. */
  style?: StyleProp<ViewStyle>;
  /** Optional testID for unit/E2E assertions. */
  testID?: string;
}

/**
 * Non-interactive (`pointerEvents="none"`) seamless tiled paper-texture overlay.
 *
 * - Web: uses CSS `backgroundImage` + `backgroundRepeat: 'repeat'` + `backgroundSize`
 *   for razor-sharp, zero-stretch tiling across any viewport or card size. When
 *   `blendMode === 'multiply'` is requested for `cream`/`kraft`, swaps seamlessly to
 *   the pre-baked translucent warm-sepia fiber grain WebP at `mix-blend-mode: normal`
 *   so iOS Safari / WebKit allocates ZERO offscreen blend-isolation render targets.
 * - Native (iOS / Android) & Jest: renders `<Image resizeMode="repeat" />`.
 */
export const PaperTextureLayer: React.FC<PaperTextureLayerProps> = memo(
  function PaperTextureLayer({
    tone = 'cream',
    opacity = 0.66,
    tileSize = DEFAULT_TILE_SIZE,
    borderRadius,
    blendMode = 'normal',
    style,
    testID,
  }) {
    const baseSource = PAPER_TEXTURE_ASSETS[tone] ?? PAPER_TEXTURE_ASSETS.cream;
    const clampedTile = Math.max(64, Math.round(tileSize));
    const radiusStyle = getCachedRadiusStyle(borderRadius);

    if (Platform.OS === 'web') {
      // Substitute pre-baked alpha-grain texture for `multiply` to avoid WebKit isolation layers
      const prebakedGrain =
        blendMode === 'multiply' ? PAPER_MULTIPLY_GRAIN_ASSETS[tone] : undefined;
      const webSource = prebakedGrain ?? baseSource;
      const effectiveBlend: 'normal' | 'multiply' | 'soft-light' | 'overlay' =
        prebakedGrain ? 'normal' : blendMode;

      const uri = resolvePaperTextureUri(webSource);
      if (uri) {
        const webTileStyle = getCachedWebTileStyle(uri, clampedTile, effectiveBlend);
        return React.createElement(View, {
          pointerEvents: 'none',
          testID,
          accessibilityElementsHidden: true,
          importantForAccessibility: 'no-hide-descendants',
          style: [styles.fill, radiusStyle, { opacity }, webTileStyle, style],
        });
      }
    }

    return React.createElement(
      View,
      {
        pointerEvents: 'none',
        testID,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants',
        style: [styles.fill, styles.clip, radiusStyle, style],
      },
      React.createElement(Image, {
        source: baseSource,
        resizeMode: 'repeat',
        accessibilityIgnoresInvertColors: true,
        style: [styles.nativeTileImage, { opacity }],
      })
    );
  }
);

export interface CorrugatedStripProps {
  /** Strip orientation: `'horizontal'` (bottom/top lips) or `'vertical'` (left/right clipboard spines). Defaults to `'horizontal'`. */
  orientation?: 'horizontal' | 'vertical';
  /** Strip thickness in logical pixels (or vertical strip thickness when `width` is not a number). Defaults to `10`. */
  height?: number;
  /** Optional explicit width (`'100%'` for horizontal strips, or numeric strip thickness in px for vertical strips). */
  width?: DimensionValue;
  /** Optional explicit length along the vertical axis when `orientation === 'vertical'`. Defaults to `'100%'`. */
  length?: DimensionValue;
  /** Convenience bottom corner radius when `bottomRadius` is not separately specified. */
  borderRadius?: number;
  /** Top corner radius override. Defaults to `0`. */
  topRadius?: number;
  /** Bottom corner radius override. Defaults to `borderRadius ?? 0`. */
  bottomRadius?: number;
  /**
   * Optional gentle downward bow depth (in px) for rounded pedestals or curved stage lips.
   * When `> 0`, automatically switches to the crisp curved SVG renderer.
   */
  curveDepth?: number;
  /**
   * Rendering mode:
   * - `'auto'` (default): tiles `corrugated-edge.webp` / `corrugated-edge-vertical.webp` along the
   *   strip axis on straight strips, and falls back to crisp SVG flutes when `curveDepth > 0`.
   * - `'image'`: always uses the tiled WebP corrugated strip.
   * - `'svg'`: always uses crisp vector corrugated kraft flutes.
   */
  variant?: 'auto' | 'image' | 'svg';
  /** Visual opacity (0–1). Defaults to `1`. */
  opacity?: number;
  /** Optional extra container style. */
  style?: StyleProp<ViewStyle>;
  /** Optional testID for unit/E2E assertions. */
  testID?: string;
}

/**
 * Crisp SVG corrugated-cardboard edge renderer (supports straight, rounded, and curved lips).
 *
 * Draws the corrugated flute wave directly with `<Path>` (no `<Pattern>` / `<ClipPath>`
 * requirement) and guards optional gradient/SVG primitives so partial Jest `react-native-svg`
 * mocks render cleanly without throwing.
 */
const CorrugatedHorizontalSvg: React.FC<{
  height: number;
  curveDepth: number;
  opacity: number;
}> = memo(function CorrugatedHorizontalSvg({ height, curveDepth, opacity }) {
  const rawId = React.useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const totalH = Math.max(6, height) + Math.max(0, curveDepth);

  if (!isRenderableElementType(Svg) || !isRenderableElementType(Path)) {
    return React.createElement(View, {
      style: {
        width: '100%',
        height: totalH,
        opacity,
        backgroundColor: '#765634',
        borderTopWidth: Math.max(1.5, Math.round(height * 0.2)),
        borderTopColor: '#DFC59A',
        borderBottomWidth: Math.max(1.5, Math.round(height * 0.2)),
        borderBottomColor: '#C5A270',
      },
    });
  }

  const viewW = 256;
  const topH = Math.max(1.8, height * 0.19);
  const botH = Math.max(1.8, height * 0.19);
  const waveTop = topH + 0.6;
  const waveBot = height - botH - 0.6;
  const midY = (waveTop + waveBot) * 0.5;
  const amp = Math.max(1.2, (waveBot - waveTop) * 0.44);
  const period = Math.max(8, Math.round(height * 1.05));
  const halfP = period * 0.5;
  const qtrP = period * 0.25;

  const topGradId = `corrugatedTopGrad-${uid}`;
  const botGradId = `corrugatedBotGrad-${uid}`;

  const hasCurve = curveDepth > 0;
  const ctrlCurve = curveDepth * 1.35;
  const bowOffsetAt = (x: number): number => {
    if (!hasCurve) return 0;
    const t = Math.max(0, Math.min(1, x / viewW));
    return 2 * t * (1 - t) * ctrlCurve;
  };

  const bandPath = hasCurve
    ? `M 0 0 Q ${viewW * 0.5} ${ctrlCurve} ${viewW} 0 L ${viewW} ${height} Q ${viewW * 0.5} ${height + ctrlCurve} 0 ${height} Z`
    : `M 0 0 H ${viewW} V ${height} H 0 Z`;

  const topLinerPath = hasCurve
    ? `M 0 0 Q ${viewW * 0.5} ${ctrlCurve} ${viewW} 0 L ${viewW} ${topH} Q ${viewW * 0.5} ${topH + ctrlCurve} 0 ${topH} Z`
    : `M 0 0 H ${viewW} V ${topH} H 0 Z`;

  const botLinerPath = hasCurve
    ? `M 0 ${height - botH} Q ${viewW * 0.5} ${height - botH + ctrlCurve} ${viewW} ${height - botH} L ${viewW} ${height} Q ${viewW * 0.5} ${height + ctrlCurve} 0 ${height} Z`
    : `M 0 ${height - botH} H ${viewW} V ${height} H 0 Z`;

  const segments: string[] = [`M 0 ${(midY + bowOffsetAt(0)).toFixed(2)}`];
  for (let x = 0; x < viewW; x += period) {
    const x1 = x + qtrP;
    const x2 = x + halfP;
    const x3 = x + halfP + qtrP;
    const x4 = x + period;
    segments.push(
      `Q ${x1.toFixed(2)} ${(midY - amp * 1.35 + bowOffsetAt(x1)).toFixed(2)} ${x2.toFixed(2)} ${(midY + bowOffsetAt(x2)).toFixed(2)}`,
      `Q ${x3.toFixed(2)} ${(midY + amp * 1.35 + bowOffsetAt(x3)).toFixed(2)} ${x4.toFixed(2)} ${(midY + bowOffsetAt(x4)).toFixed(2)}`
    );
  }
  const fluteWavePath = segments.join(' ');

  const hasGradients =
    isRenderableElementType(Defs) &&
    isRenderableElementType(LinearGradient) &&
    isRenderableElementType(Stop);

  const defsEl = hasGradients
    ? React.createElement(
        Defs,
        null,
        React.createElement(
          LinearGradient,
          { id: topGradId, x1: '0', y1: '0', x2: '0', y2: '1' },
          React.createElement(Stop, { offset: '0', stopColor: '#EFE0BE' }),
          React.createElement(Stop, { offset: '0.55', stopColor: '#D8BD92' }),
          React.createElement(Stop, { offset: '1', stopColor: '#9A774A' })
        ),
        React.createElement(
          LinearGradient,
          { id: botGradId, x1: '0', y1: '0', x2: '0', y2: '1' },
          React.createElement(Stop, { offset: '0', stopColor: '#DFC69B' }),
          React.createElement(Stop, { offset: '0.6', stopColor: '#C5A270' }),
          React.createElement(Stop, { offset: '1', stopColor: '#7B5B35' })
        )
      )
    : null;

  return React.createElement(
    Svg,
    {
      width: '100%',
      height: totalH,
      viewBox: `0 0 ${viewW} ${totalH}`,
      preserveAspectRatio: 'none',
      style: { opacity },
    },
    defsEl,
    React.createElement(Path, {
      d: bandPath,
      fill: '#745332',
    }),
    React.createElement(Path, {
      d: fluteWavePath,
      fill: 'none',
      stroke: '#593D21',
      strokeWidth: Math.max(1.5, height * 0.24),
      strokeLinecap: 'round',
    }),
    React.createElement(Path, {
      d: fluteWavePath,
      fill: 'none',
      stroke: '#CFAF7E',
      strokeWidth: Math.max(1.15, height * 0.16),
      strokeLinecap: 'round',
    }),
    React.createElement(Path, {
      d: fluteWavePath,
      fill: 'none',
      stroke: '#EBD5AE',
      strokeWidth: Math.max(0.55, height * 0.065),
      strokeLinecap: 'round',
      opacity: 0.72,
    }),
    React.createElement(Path, {
      d: topLinerPath,
      fill: hasGradients ? `url(#${topGradId})` : '#DFC59A',
    }),
    React.createElement(Path, {
      d: botLinerPath,
      fill: hasGradients ? `url(#${botGradId})` : '#C8A676',
    })
  );
});

/**
 * Crisp vertical SVG corrugated-cardboard spine renderer for left/right modal edges.
 */
const CorrugatedVerticalSvg: React.FC<{
  thickness: number;
  opacity: number;
}> = memo(function CorrugatedVerticalSvg({ thickness, opacity }) {
  const rawId = React.useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const safeW = Math.max(6, thickness);

  if (!isRenderableElementType(Svg) || !isRenderableElementType(Path)) {
    return React.createElement(View, {
      style: {
        width: safeW,
        height: '100%',
        opacity,
        backgroundColor: '#765634',
        borderLeftWidth: Math.max(1.2, Math.round(safeW * 0.2)),
        borderLeftColor: '#DFC59A',
        borderRightWidth: Math.max(1.2, Math.round(safeW * 0.2)),
        borderRightColor: '#C5A270',
      },
    });
  }

  const viewH = 256;
  const linerW = Math.max(1.5, safeW * 0.2);
  const waveLeft = linerW + 0.5;
  const waveRight = safeW - linerW - 0.5;
  const midX = (waveLeft + waveRight) * 0.5;
  const amp = Math.max(1.1, (waveRight - waveLeft) * 0.44);
  const period = Math.max(8, Math.round(safeW * 1.15));
  const halfP = period * 0.5;
  const qtrP = period * 0.25;

  const leftGradId = `corrugatedLeftGrad-${uid}`;
  const rightGradId = `corrugatedRightGrad-${uid}`;

  const segments: string[] = [`M ${midX.toFixed(2)} 0`];
  for (let y = 0; y < viewH; y += period) {
    const y1 = y + qtrP;
    const y2 = y + halfP;
    const y3 = y + halfP + qtrP;
    const y4 = y + period;
    segments.push(
      `Q ${(midX - amp * 1.35).toFixed(2)} ${y1.toFixed(2)} ${midX.toFixed(2)} ${y2.toFixed(2)}`,
      `Q ${(midX + amp * 1.35).toFixed(2)} ${y3.toFixed(2)} ${midX.toFixed(2)} ${y4.toFixed(2)}`
    );
  }
  const fluteWavePath = segments.join(' ');

  const hasGradients =
    isRenderableElementType(Defs) &&
    isRenderableElementType(LinearGradient) &&
    isRenderableElementType(Stop);

  const defsEl = hasGradients
    ? React.createElement(
        Defs,
        null,
        React.createElement(
          LinearGradient,
          { id: leftGradId, x1: '0', y1: '0', x2: '1', y2: '0' },
          React.createElement(Stop, { offset: '0', stopColor: '#EFE0BE' }),
          React.createElement(Stop, { offset: '0.55', stopColor: '#D8BD92' }),
          React.createElement(Stop, { offset: '1', stopColor: '#9A774A' })
        ),
        React.createElement(
          LinearGradient,
          { id: rightGradId, x1: '0', y1: '0', x2: '1', y2: '0' },
          React.createElement(Stop, { offset: '0', stopColor: '#DFC69B' }),
          React.createElement(Stop, { offset: '0.6', stopColor: '#C5A270' }),
          React.createElement(Stop, { offset: '1', stopColor: '#7B5B35' })
        )
      )
    : null;

  return React.createElement(
    Svg,
    {
      width: safeW,
      height: '100%',
      viewBox: `0 0 ${safeW} ${viewH}`,
      preserveAspectRatio: 'none',
      style: { opacity },
    },
    defsEl,
    React.createElement(Path, {
      d: `M 0 0 H ${safeW} V ${viewH} H 0 Z`,
      fill: '#745332',
    }),
    React.createElement(Path, {
      d: fluteWavePath,
      fill: 'none',
      stroke: '#593D21',
      strokeWidth: Math.max(1.4, safeW * 0.24),
      strokeLinecap: 'round',
    }),
    React.createElement(Path, {
      d: fluteWavePath,
      fill: 'none',
      stroke: '#CFAF7E',
      strokeWidth: Math.max(1.05, safeW * 0.16),
      strokeLinecap: 'round',
    }),
    React.createElement(Path, {
      d: fluteWavePath,
      fill: 'none',
      stroke: '#EBD5AE',
      strokeWidth: Math.max(0.5, safeW * 0.065),
      strokeLinecap: 'round',
      opacity: 0.72,
    }),
    React.createElement(Path, {
      d: `M 0 0 H ${linerW} V ${viewH} H 0 Z`,
      fill: hasGradients ? `url(#${leftGradId})` : '#DFC59A',
    }),
    React.createElement(Path, {
      d: `M ${safeW - linerW} 0 H ${safeW} V ${viewH} H ${safeW - linerW} Z`,
      fill: hasGradients ? `url(#${rightGradId})` : '#C8A676',
    })
  );
});

/**
 * Seamlessly tiled corrugated cardboard edge strip (horizontal or vertical).
 *
 * Uses `assets/textures/corrugated-edge.webp` (horizontal) or
 * `assets/textures/corrugated-edge-vertical.webp` (vertical) on straight strips,
 * with a crisp SVG fallback for curved/rounded lips and non-URI test environments.
 */
export const CorrugatedStrip: React.FC<CorrugatedStripProps> = memo(
  function CorrugatedStrip({
    orientation = 'horizontal',
    height = 10,
    width = '100%',
    length = '100%',
    borderRadius = 0,
    topRadius = 0,
    bottomRadius,
    curveDepth = 0,
    variant = 'auto',
    opacity = 1,
    style,
    testID,
  }) {
    const safeHeight = Math.max(6, height);
    const safeCurve = Math.max(0, curveDepth);
    const resolvedBottomRadius = bottomRadius ?? borderRadius;

    const radiusStyle: ViewStyle | undefined =
      topRadius > 0 || resolvedBottomRadius > 0
        ? {
            borderTopLeftRadius: topRadius,
            borderTopRightRadius: topRadius,
            borderBottomLeftRadius: resolvedBottomRadius,
            borderBottomRightRadius: resolvedBottomRadius,
          }
        : undefined;

    if (orientation === 'vertical') {
      const stripThickness =
        typeof width === 'number' ? Math.max(6, width) : safeHeight;
      const stripHeight: DimensionValue = length;

      if (variant === 'svg') {
        return React.createElement(
          View,
          {
            pointerEvents: 'none',
            testID,
            accessibilityElementsHidden: true,
            importantForAccessibility: 'no-hide-descendants',
            style: [
              styles.corrugatedBase,
              { width: stripThickness, height: stripHeight },
              radiusStyle,
              style,
            ],
          },
          React.createElement(CorrugatedVerticalSvg, {
            thickness: stripThickness,
            opacity,
          })
        );
      }

      const verticalSource = PAPER_TEXTURE_ASSETS.corrugatedVertical;

      if (Platform.OS === 'web') {
        const uri = resolvePaperTextureUri(verticalSource);
        if (uri) {
          const tileH = Math.max(24, Math.round(stripThickness * CORRUGATED_ASPECT_RATIO));
          const webStripStyle = getCachedWebStripStyle(uri, 'vertical', stripThickness, tileH);

          return React.createElement(View, {
            pointerEvents: 'none',
            testID,
            accessibilityElementsHidden: true,
            importantForAccessibility: 'no-hide-descendants',
            style: [
              styles.corrugatedBase,
              styles.corrugatedFallbackBg,
              { width: stripThickness, height: stripHeight, opacity },
              radiusStyle,
              webStripStyle,
              style,
            ],
          });
        }
      }

      if (variant === 'image') {
        return React.createElement(
          View,
          {
            pointerEvents: 'none',
            testID,
            accessibilityElementsHidden: true,
            importantForAccessibility: 'no-hide-descendants',
            style: [
              styles.corrugatedBase,
              styles.corrugatedFallbackBg,
              { width: stripThickness, height: stripHeight },
              radiusStyle,
              style,
            ],
          },
          React.createElement(Image, {
            source: verticalSource,
            resizeMode: 'repeat',
            accessibilityIgnoresInvertColors: true,
            style: { width: stripThickness, height: '100%', opacity },
          })
        );
      }

      return React.createElement(
        View,
        {
          pointerEvents: 'none',
          testID,
          accessibilityElementsHidden: true,
          importantForAccessibility: 'no-hide-descendants',
          style: [
            styles.corrugatedBase,
            styles.corrugatedFallbackBg,
            { width: stripThickness, height: stripHeight },
            radiusStyle,
            style,
          ],
        },
        React.createElement(CorrugatedVerticalSvg, {
          thickness: stripThickness,
          opacity,
        })
      );
    }

    const shouldUseSvg =
      variant === 'svg' || (variant === 'auto' && safeCurve > 0);

    if (shouldUseSvg) {
      return React.createElement(
        View,
        {
          pointerEvents: 'none',
          testID,
          accessibilityElementsHidden: true,
          importantForAccessibility: 'no-hide-descendants',
          style: [
            styles.corrugatedBase,
            { width, height: safeHeight + safeCurve },
            safeCurve === 0 ? radiusStyle : undefined,
            style,
          ],
        },
        React.createElement(CorrugatedHorizontalSvg, {
          height: safeHeight,
          curveDepth: safeCurve,
          opacity,
        })
      );
    }

    const source = PAPER_TEXTURE_ASSETS.corrugated;

    if (Platform.OS === 'web') {
      const uri = resolvePaperTextureUri(source);
      if (uri) {
        const tileW = Math.max(24, Math.round(safeHeight * CORRUGATED_ASPECT_RATIO));
        const webStripStyle = getCachedWebStripStyle(uri, 'horizontal', tileW, safeHeight);

        return React.createElement(View, {
          pointerEvents: 'none',
          testID,
          accessibilityElementsHidden: true,
          importantForAccessibility: 'no-hide-descendants',
          style: [
            styles.corrugatedBase,
            styles.corrugatedFallbackBg,
            { width, height: safeHeight, opacity },
            radiusStyle,
            webStripStyle,
            style,
          ],
        });
      }
    }

    if (variant === 'image') {
      return React.createElement(
        View,
        {
          pointerEvents: 'none',
          testID,
          accessibilityElementsHidden: true,
          importantForAccessibility: 'no-hide-descendants',
          style: [
            styles.corrugatedBase,
            styles.corrugatedFallbackBg,
            { width, height: safeHeight },
            radiusStyle,
            style,
          ],
        },
        React.createElement(Image, {
          source,
          resizeMode: 'repeat',
          accessibilityIgnoresInvertColors: true,
          style: { width: '100%', height: safeHeight, opacity },
        })
      );
    }

    return React.createElement(
      View,
      {
        pointerEvents: 'none',
        testID,
        accessibilityElementsHidden: true,
        importantForAccessibility: 'no-hide-descendants',
        style: [
          styles.corrugatedBase,
          styles.corrugatedFallbackBg,
          { width, height: safeHeight },
          radiusStyle,
          style,
        ],
      },
      React.createElement(CorrugatedHorizontalSvg, {
        height: safeHeight,
        curveDepth: 0,
        opacity,
      })
    );
  }
);

const styles = StyleSheet.create({
  fill: {
    ...StyleSheet.absoluteFillObject,
  },
  clip: {
    overflow: 'hidden',
  },
  nativeTileImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  corrugatedBase: {
    overflow: 'hidden',
  },
  corrugatedFallbackBg: {
    backgroundColor: '#825F3A',
  },
});
