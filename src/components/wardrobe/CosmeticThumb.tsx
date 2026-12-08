/**
 * CosmeticThumb — Crisp isolated vector SVG thumbnail for any free Style Store cosmetic.
 *
 * Renders the cosmetic's declarative `RigShapeSpec[]` layers (including custom directional
 * linear gradients and soft feathered radial gradients) tightly framed around its canonical
 * plump mochi mannequin socket so hats, sunglasses, neckwear, outfits, capes, and props
 * read clearly at 44–68px card sizes with zero raster assets.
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
import Icon from '@/components/Icon';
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
  /** Wrap cosmetic SVG in a crisp `2px` `#FBF8F1` die-cut sticker border (default `true`). */
  paperCutout?: boolean;
  /** Optional testID */
  testID?: string;
}

const SLOT_VIEWBOX: Readonly<Record<CosmeticSlot, string>> = {
  hat: '18 -6 64 46',
  eyewear: '20 26 60 34',
  neck: '25 50 50 26',
  outfit: '14 51 72 44',
  cape: '4 44 92 52',
  prop: '59 39 44 46',
};

function getItemViewBox(item: CosmeticItemDef): string {
  // Star Bandana's fluttering right tie knot extends asymmetrically past x=75;
  // center its viewBox around x=54.5 so it fills the thumbnail crisply with zero clip!
  if (item.id === 'star_bandana') {
    return '28.5 50 52 26';
  }
  return SLOT_VIEWBOX[item.slot] ?? '0 0 100 100';
}

const DEFAULT_STROKE = MOCHI_INK;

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
      return token;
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
          stroke={spec.stroke ?? '#FFFBF2'}
          strokeWidth={spec.strokeWidth ?? 1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={spec.opacity ?? 0.65}
        />
      );
    }

    let fill = resolveColorToken(spec.fill, colors, 'none');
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
        stops: spec.radialGradient.stops,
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
                { offset: 0, color: g.lit },
                { offset: 0.52, color: g.base },
                { offset: 1, color: g.shadow },
              ],
      });
      fill = `url(#${gradId})`;
    }

    const stroke =
      spec.stroke !== undefined
        ? resolveColorToken(spec.stroke, colors, colors.stroke ?? DEFAULT_STROKE)
        : spec.strokeWidth
          ? colors.stroke ?? DEFAULT_STROKE
          : undefined;

    const common = {
      fill,
      stroke,
      strokeWidth: spec.strokeWidth,
      opacity: spec.opacity,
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
  const effectiveColors = colors ?? item?.defaultColors;
  const rawUid = useId();
  const safeUid = rawUid.replace(/[^a-zA-Z0-9_-]/g, '');

  const { nodes, grads, viewBox } = useMemo(() => {
    if (!item || !effectiveColors) {
      return { nodes: null, grads: [] as GradEntry[], viewBox: '0 0 100 100' };
    }
    const collectedGrads: GradEntry[] = [];
    const layers: React.ReactNode[] = [];
    const safePrefix = `${item.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${safeUid}`;

    if (item.renderBack) {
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

    return {
      nodes: layers,
      grads: collectedGrads,
      viewBox: getItemViewBox(item),
    };
  }, [item, effectiveColors, sockets, characterId, safeUid]);

  if (!item) {
    return (
      <View
        testID={testID ?? 'cosmetic-thumb-none'}
        style={[styles.emptyWrap, { width: size, height: size }]}
      >
        <Icon name="lorc/cross-mark" size={Math.round(size * 0.44)} color="#94A3B8" noShadow />
      </View>
    );
  }

  return (
    <View
      testID={testID ?? `cosmetic-thumb-${item.id}`}
      style={[styles.wrap, { width: size, height: size }]}
    >
      <PaperSticker borderPx={2} enabled={paperCutout}>
        <Svg width={size} height={size} viewBox={viewBox}>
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
    backgroundColor: 'rgba(56, 56, 56, 0.06)',
  },
});

export default CosmeticThumb;
