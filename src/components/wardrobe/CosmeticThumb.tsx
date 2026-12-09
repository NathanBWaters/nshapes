/**
 * CosmeticThumb — Crisp isolated vector SVG thumbnail for any free Style Store cosmetic.
 *
 * Renders the cosmetic's declarative `RigShapeSpec[]` layers (including custom directional
 * linear gradients and soft feathered radial gradients) tightly framed around its canonical
 * plump mochi mannequin socket with refined warm cocoa ink (`#4D3A2A`), bright storybook
 * pastel cel-shading, and a crisp pure-white `#FFFFFF` die-cut sticker rim.
 */
import React, { memo, useId, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
  Svg,
} from 'react-native-svg';
import { PaperSticker } from '@/components/papercraft/PaperSticker';
import { MANNEQUIN, MOCHI_INK } from '@/rig/mannequin';
import type {
  CharacterSockets,
  CosmeticColorSet,
  CosmeticItemDef,
  CosmeticSlot,
  RigCharacterId,
  RigGradientStop,
  RigShapeSpec,
} from '@/rig/types';

export interface CosmeticThumbProps {
  /** Cosmetic to preview, or null to render the clean "None / Natural" icon */
  item: CosmeticItemDef | null;
  /** Slot context (used when `item` is null for fallback styling) */
  slot?: CosmeticSlot;
  /** Optional colorway override (defaults to `item.defaultColors`) */
  colors?: CosmeticColorSet;
  /** Optional character ID for species-reactive cosmetics (defaults to `'orange_tabby'`) */
  characterId?: RigCharacterId;
  /** Optional custom sockets (defaults to `MANNEQUIN.defaultSockets`) */
  sockets?: CharacterSockets;
  /** Pixel width & height of the thumbnail (default 52) */
  size?: number;
  /** Wrap cosmetic SVG in a crisp pure-white `#FFFFFF` die-cut sticker border (default `true`). */
  paperCutout?: boolean;
  /** Optional testID */
  testID?: string;
}

/** Refined warm cocoa-brown storybook ink (softer and warmer than harsh near-black at thumb scale). */
const THUMB_WARM_INK = '#4D3A2A';

const DARK_INK_HEXES = new Set([
  '#231A16',
  '#1E1E1E',
  '#161412',
  '#121212',
  '#000000',
  '#1A1410',
  '#261B15',
  MOCHI_INK.toUpperCase(),
]);

function isDarkInkColor(hex: string | undefined): boolean {
  if (!hex) return false;
  return DARK_INK_HEXES.has(hex.trim().toUpperCase());
}

function parseHexRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace('#', '');
  if (clean.length !== 6) return null;
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function liftWarmPastel(hex: string, amount = 0.14): string {
  const rgb = parseHexRgb(hex);
  if (!rgb) return hex;
  // Blend gently toward warm sunlit cream (#FFFDF7) to keep dark/muddy fills joyful & storybook-bright
  const r = Math.min(255, Math.round(rgb[0] + (255 - rgb[0]) * amount));
  const g = Math.min(255, Math.round(rgb[1] + (253 - rgb[1]) * amount));
  const b = Math.min(255, Math.round(rgb[2] + (247 - rgb[2]) * amount));
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

/**
 * Curated joyful storybook pastel palettes applied when a cosmetic is shown in its
 * default colorway inside Style Store / Reward Theater thumbnails (custom user swatches
 * are honored verbatim with warm cocoa linework).
 */
const DEFAULT_THUMB_PALETTE_LIFT: Readonly<Record<string, Partial<CosmeticColorSet>>> = {
  party_cone: { primary: '#F36C78', secondary: '#FFE164', accent: '#5BCBE3' },
  sleepy_nightcap: { primary: '#BDB5ED', secondary: '#FFFBF3', accent: '#968CD1' },
  propeller_beanie: { primary: '#EC5E52', secondary: '#5299DF', accent: '#FFDC54' },
  floppy_bunny_ears: { primary: '#FFFDF8', secondary: '#F8B5C2', accent: '#FFE6ED' },
  sunbeam_shades: { primary: '#F4BC3F', secondary: '#CE8643', accent: '#FFFFFF' },
  gecko_goggles: { primary: '#DDA54B', secondary: '#F2DE8E', accent: '#8E6242' },
  ribbed_knit_beanie: { primary: '#B49581', secondary: '#967763', accent: '#D8C0AE' },
  explorer_cap: { primary: '#E2CCA4', secondary: '#C4A778', accent: '#F4E5C6' },
  tiny_green_fedora: { primary: '#7BAE6E', secondary: '#55844B', accent: '#B4D6A6' },
  perched_tangerine: { primary: '#FA9738', secondary: '#FCD282', accent: '#6CA858' },
  tiny_top_hat: { primary: '#6E6873', secondary: '#9E96A4', accent: '#F4CB5C' },
  royal_crown: { primary: '#FDE168', secondary: '#E4AA24', accent: '#E85C52' },
  rubber_duck_perch: { primary: '#FFE15A', secondary: '#F59A34', accent: '#FFF9D8' },
  wizard_hat: { primary: '#8172BA', secondary: '#FFE266', accent: '#68B8E0' },
  frog_bucket_hat: { primary: '#92C77C', secondary: '#6BA257', accent: '#F8B8BE' },
};

function resolveThumbColors(
  item: CosmeticItemDef,
  colors: CosmeticColorSet
): CosmeticColorSet {
  const isDefaultSwatch =
    colors.primary === item.defaultColors.primary &&
    colors.secondary === item.defaultColors.secondary &&
    colors.accent === item.defaultColors.accent;

  const curated = isDefaultSwatch ? DEFAULT_THUMB_PALETTE_LIFT[item.id] : undefined;
  if (curated) {
    return {
      ...colors,
      ...curated,
      stroke: THUMB_WARM_INK,
    };
  }

  return {
    ...colors,
    primary: isDefaultSwatch ? liftWarmPastel(colors.primary, 0.12) : colors.primary,
    secondary: isDefaultSwatch ? liftWarmPastel(colors.secondary, 0.1) : colors.secondary,
    stroke: isDarkInkColor(colors.stroke) || !colors.stroke ? THUMB_WARM_INK : colors.stroke,
  };
}

const SLOT_VIEWBOX: Readonly<Record<CosmeticSlot, string>> = {
  hat: '21 -2 58 35',
  eyewear: '26 32 48 21',
  neck: '27 51 46 22',
  outfit: '18 52 64 40',
  cape: '10 46 80 48',
  prop: '62 41 38 40',
};

function getItemViewBox(item: CosmeticItemDef): string {
  // Star Bandana's fluttering right tie knot extends asymmetrically past x=75;
  // center its viewBox around x=54.5 so it fills the thumbnail crisply with zero clip!
  if (item.id === 'star_bandana') {
    return '30 51 48 22';
  }
  // Party Cone sits upright (0°) and centered like a festive die-cut sticker.
  if (item.id === 'party_cone') {
    return '27 -3 46 35';
  }
  return SLOT_VIEWBOX[item.slot] ?? '0 0 100 100';
}

const DEFAULT_STROKE = THUMB_WARM_INK;

function buildStarPoints(cx: number, cy: number, outer: number, inner: number, tips = 5): string {
  const pts: string[] = [];
  const total = Math.max(3, tips) * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / Math.max(3, tips);
    const x = Math.round((cx + Math.cos(angle) * r) * 100) / 100;
    const y = Math.round((cy + Math.sin(angle) * r) * 100) / 100;
    pts.push(`${x},${y}`);
  }
  return pts.join(' ');
}

function buildSparklePath(cx: number, cy: number, r: number): string {
  const k = r * 0.28;
  return `M ${cx} ${cy - r} Q ${cx + k} ${cy - k} ${cx + r} ${cy} Q ${cx + k} ${cy + k} ${cx} ${cy + r} Q ${cx - k} ${cy + k} ${cx - r} ${cy} Q ${cx - k} ${cy - k} ${cx} ${cy - r} Z`;
}

function resolveColorToken(
  token: string | undefined,
  colors: CosmeticColorSet,
  fallback: string
): string {
  if (!token) return fallback;
  switch (token) {
    case 'primary':
      return colors.primary;
    case 'secondary':
      return colors.secondary;
    case 'accent':
      return colors.accent;
    case 'marking':
      return colors.secondary;
    case 'cheek':
      return colors.accent;
    case 'stroke':
      return colors.stroke ?? DEFAULT_STROKE;
    case 'none':
      return 'none';
    default:
      return isDarkInkColor(token) ? THUMB_WARM_INK : token;
  }
}

interface LinearGradEntry {
  kind: 'linear';
  id: string;
  x1: number | string;
  y1: number | string;
  x2: number | string;
  y2: number | string;
  stops: readonly RigGradientStop[];
}

interface RadialGradEntry {
  kind: 'radial';
  id: string;
  cx: number | string;
  cy: number | string;
  r: number | string;
  fx?: number | string;
  fy?: number | string;
  stops: readonly RigGradientStop[];
}

type GradEntry = LinearGradEntry | RadialGradEntry;

function renderShapes(
  shapes: readonly RigShapeSpec[],
  colors: CosmeticColorSet,
  keyPrefix: string,
  grads: GradEntry[]
): React.ReactNode[] {
  return shapes.map((spec, idx) => {
    const key = `${keyPrefix}-${idx}`;

    if (spec.kind === 'group') {
      return (
        <G key={key} transform={spec.transform} opacity={spec.opacity}>
          {renderShapes(spec.children, colors, key, grads)}
        </G>
      );
    }

    if (spec.kind === 'rim') {
      return (
        <Path
          key={key}
          d={spec.d}
          fill="none"
          stroke={spec.stroke ?? '#FFFDF6'}
          strokeWidth={spec.strokeWidth ? Math.max(1.1, Number((spec.strokeWidth * 0.85).toFixed(2))) : 1.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={Math.min(0.92, (spec.opacity ?? 0.65) + 0.14)}
        />
      );
    }

    // Soften dark brim cast-shadow slivers so isolated thumbnails stay clean & airy
    const isCastShadow =
      isDarkInkColor(spec.fill) && spec.opacity !== undefined && spec.opacity <= 0.32;

    let fill = isCastShadow
      ? '#6E523A'
      : resolveColorToken(spec.fill, colors, 'none');

    if (spec.radialGradient) {
      const gradId = `ct-rg-${key}`;
      grads.push({
        kind: 'radial',
        id: gradId,
        cx: spec.radialGradient.cx,
        cy: spec.radialGradient.cy,
        r: spec.radialGradient.r,
        fx: spec.radialGradient.fx,
        fy: spec.radialGradient.fy,
        stops: spec.radialGradient.stops.map((st, sIdx) => ({
          ...st,
          color: sIdx === spec.radialGradient!.stops.length - 1
            ? liftWarmPastel(st.color, 0.1)
            : st.color,
        })),
      });
      fill = `url(#${gradId})`;
    } else if (spec.gradient) {
      const gradId = `ct-g-${key}`;
      const g = spec.gradient;
      grads.push({
        kind: 'linear',
        id: gradId,
        x1: g.x1 ?? 0.16,
        y1: g.y1 ?? 0.06,
        x2: g.x2 ?? 0.86,
        y2: g.y2 ?? 0.94,
        stops:
          g.stops && g.stops.length > 0
            ? g.stops
            : [
                { offset: 0, color: liftWarmPastel(g.lit, 0.08) },
                { offset: 0.52, color: g.base },
                { offset: 1, color: liftWarmPastel(g.shadow, 0.12) },
              ],
      });
      fill = `url(#${gradId})`;
    }

    const rawStroke =
      spec.stroke !== undefined
        ? resolveColorToken(spec.stroke, colors, colors.stroke ?? DEFAULT_STROKE)
        : spec.strokeWidth
          ? colors.stroke ?? DEFAULT_STROKE
          : undefined;

    const strokeIsWarmInk =
      rawStroke === THUMB_WARM_INK || isDarkInkColor(spec.stroke) || spec.stroke === 'stroke';

    const scaledStrokeWidth =
      spec.strokeWidth !== undefined
        ? Math.max(
            0.95,
            Number((spec.strokeWidth * (strokeIsWarmInk ? 0.62 : 0.9)).toFixed(2))
          )
        : undefined;

    const common = {
      fill,
      stroke: rawStroke,
      strokeWidth: scaledStrokeWidth,
      opacity: isCastShadow ? Number(((spec.opacity ?? 0.22) * 0.55).toFixed(2)) : spec.opacity,
      strokeLinecap: spec.lineCap ?? ('round' as const),
      strokeLinejoin: spec.lineJoin ?? ('round' as const),
      strokeDasharray: spec.dashArray,
      transform: spec.transform,
    };

    switch (spec.kind) {
      case 'path':
        return <Path key={key} d={spec.d} {...common} />;
      case 'circle':
        return <Circle key={key} cx={spec.cx} cy={spec.cy} r={spec.r} {...common} />;
      case 'ellipse':
        return (
          <Ellipse
            key={key}
            cx={spec.cx}
            cy={spec.cy}
            rx={spec.rx}
            ry={spec.ry}
            {...common}
          />
        );
      case 'rect':
        return (
          <Rect
            key={key}
            x={spec.x}
            y={spec.y}
            width={spec.width}
            height={spec.height}
            rx={spec.rx}
            ry={spec.ry}
            {...common}
          />
        );
      case 'polygon':
        return <Polygon key={key} points={spec.points} {...common} />;
      case 'line':
        return (
          <Line
            key={key}
            x1={spec.x1}
            y1={spec.y1}
            x2={spec.x2}
            y2={spec.y2}
            {...common}
          />
        );
      case 'star':
        return (
          <Polygon
            key={key}
            points={buildStarPoints(spec.cx, spec.cy, spec.outer, spec.inner, spec.tips)}
            {...common}
          />
        );
      case 'sparkle':
        return <Path key={key} d={buildSparklePath(spec.cx, spec.cy, spec.r)} {...common} />;
      default:
        return null;
    }
  });
}

export const CosmeticThumb: React.FC<CosmeticThumbProps> = memo(function CosmeticThumb({
  item,
  colors,
  characterId = 'orange_tabby',
  sockets = MANNEQUIN.defaultSockets,
  size = 52,
  paperCutout = true,
  testID,
}) {
  const baseColors = colors ?? item?.defaultColors;
  const effectiveColors = useMemo(
    () => (item && baseColors ? resolveThumbColors(item, baseColors) : undefined),
    [item, baseColors]
  );
  const rawUid = useId();
  const safeUid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');

  const { nodes, grads, viewBox } = useMemo(() => {
    if (!item || !effectiveColors) {
      return { nodes: null, grads: [] as GradEntry[], viewBox: '0 0 100 100' };
    }
    const collectedGrads: GradEntry[] = [];
    const layers: React.ReactNode[] = [];
    const safePrefix = `${item.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${safeUid}`;

    // Party Cone's detached behind-the-ear chin ribbon reads like a sideways skew in
    // isolated thumbnails; omit it here and counter-rotate (-5°) so the cone stands upright (0°).
    const isPartyCone = item.id === 'party_cone';

    if (item.renderBack && !isPartyCone) {
      const shapes = item.renderBack(sockets, effectiveColors, characterId);
      layers.push(
        <G key="back">{renderShapes(shapes, effectiveColors, `${safePrefix}-b`, collectedGrads)}</G>
      );
    }

    if (item.outfitLayers) {
      if (item.outfitLayers.armBack) {
        const shapes = item.outfitLayers.armBack(sockets, effectiveColors, characterId);
        layers.push(
          <G key="armBack">
            {renderShapes(shapes, effectiveColors, `${safePrefix}-ab`, collectedGrads)}
          </G>
        );
      }
      if (item.outfitLayers.torso) {
        const shapes = item.outfitLayers.torso(sockets, effectiveColors, characterId);
        layers.push(
          <G key="torso">
            {renderShapes(shapes, effectiveColors, `${safePrefix}-t`, collectedGrads)}
          </G>
        );
      }
      if (item.outfitLayers.neck) {
        const shapes = item.outfitLayers.neck(sockets, effectiveColors, characterId);
        layers.push(
          <G key="neck">
            {renderShapes(shapes, effectiveColors, `${safePrefix}-n`, collectedGrads)}
          </G>
        );
      }
      if (item.outfitLayers.armFront) {
        const shapes = item.outfitLayers.armFront(sockets, effectiveColors, characterId);
        layers.push(
          <G key="armFront">
            {renderShapes(shapes, effectiveColors, `${safePrefix}-af`, collectedGrads)}
          </G>
        );
      }
    }

    if (item.renderFront) {
      const shapes = item.renderFront(sockets, effectiveColors, characterId);
      layers.push(
        <G key="front">
          {renderShapes(shapes, effectiveColors, `${safePrefix}-f`, collectedGrads)}
        </G>
      );
    }

    if (item.renderAnimated) {
      const shapes = item.renderAnimated(sockets, effectiveColors, characterId);
      layers.push(
        <G key="animated">
          {renderShapes(shapes, effectiveColors, `${safePrefix}-an`, collectedGrads)}
        </G>
      );
    }

    // Extra crisp white specular glints on showcase eyewear thumbnails (Ref 08!)
    if (item.id === 'sunbeam_shades' || item.id === 'gecko_goggles') {
      layers.push(
        <G key="eyewear-sparkle">
          <Path
            d="M 35.6 38.2 L 38.4 43.2"
            stroke="#FFFFFF"
            strokeWidth={1.25}
            strokeLinecap="round"
            opacity={0.78}
          />
          <Path
            d="M 57.6 38.2 L 60.4 43.2"
            stroke="#FFFFFF"
            strokeWidth={1.25}
            strokeLinecap="round"
            opacity={0.78}
          />
          <Path
            d={buildSparklePath(65.2, 39.2, 2.0)}
            fill="#FFFFFF"
            opacity={0.92}
          />
        </G>
      );
    }

    const finalNodes = isPartyCone ? (
      <G transform="rotate(-5 50 18)">{layers}</G>
    ) : (
      layers
    );

    return {
      nodes: finalNodes,
      grads: collectedGrads,
      viewBox: getItemViewBox(item),
    };
  }, [item, effectiveColors, sockets, characterId, safeUid]);

  if (!item) {
    const noneIconSize = Math.round(size * 0.72);
    return (
      <View
        testID={testID ?? 'cosmetic-thumb-none'}
        style={[styles.emptyWrap, { width: size, height: size }]}
      >
        <Svg width={noneIconSize} height={noneIconSize} viewBox="0 0 32 32">
          {/* Cel-shaded forest-teal crossed-circle "None" emblem (Ref 10!) */}
          <Circle
            cx={16}
            cy={16}
            r={12}
            fill="rgba(41, 105, 106, 0.10)"
            stroke="#2D7878"
            strokeWidth={3.1}
          />
          <Path
            d="M 8.4 10.6 A 9.6 9.6 0 0 1 20.6 7.4"
            fill="none"
            stroke="#7FCAC5"
            strokeWidth={1.3}
            strokeLinecap="round"
          />
          <Line
            x1={7.8}
            y1={7.8}
            x2={24.2}
            y2={24.2}
            stroke="#2D7878"
            strokeWidth={3.1}
            strokeLinecap="round"
          />
          <Line
            x1={9.4}
            y1={8.6}
            x2={23.2}
            y2={22.4}
            stroke="#62B6B0"
            strokeWidth={1.05}
            strokeLinecap="round"
          />
        </Svg>
      </View>
    );
  }

  // Tight, razor-clean pure-white die-cut rim (zero puffy halo bloat) + generous eyewear scale
  const stickerBorderPx = size >= 52 ? 2.4 : 2.0;
  const artSize = Math.round(size * (item.slot === 'eyewear' ? 1.24 : 1.16));

  return (
    <View
      testID={testID ?? `cosmetic-thumb-${item.id}`}
      style={[styles.wrap, { width: size, height: size }]}
    >
      <PaperSticker borderPx={stickerBorderPx} enabled={paperCutout}>
        <Svg width={artSize} height={artSize} viewBox={viewBox}>
          {grads.length > 0 && (
            <Defs>
              {grads.map((g) =>
                g.kind === 'radial' ? (
                  <RadialGradient
                    key={g.id}
                    id={g.id}
                    cx={g.cx}
                    cy={g.cy}
                    r={g.r}
                    fx={g.fx ?? g.cx}
                    fy={g.fy ?? g.cy}
                  >
                    {g.stops.map((st, idx) => (
                      <Stop
                        key={idx}
                        offset={st.offset}
                        stopColor={st.color}
                        stopOpacity={st.opacity ?? 1}
                      />
                    ))}
                  </RadialGradient>
                ) : (
                  <LinearGradient
                    key={g.id}
                    id={g.id}
                    x1={g.x1}
                    y1={g.y1}
                    x2={g.x2}
                    y2={g.y2}
                  >
                    {g.stops.map((st, idx) => (
                      <Stop
                        key={idx}
                        offset={st.offset}
                        stopColor={st.color}
                        stopOpacity={st.opacity ?? 1}
                      />
                    ))}
                  </LinearGradient>
                )
              )}
            </Defs>
          )}
          {nodes}
        </Svg>
      </PaperSticker>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
  },
});

export default CosmeticThumb;
