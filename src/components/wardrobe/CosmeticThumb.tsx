/**
 * CosmeticThumb — Crisp isolated vector SVG thumbnail for any Style Store cosmetic.
 * Renders `RigShapeSpec[]` layers around the mochi mannequin socket with warm cocoa ink,
 * storybook pastel lifting, per-instance `useId()` gradient scoping, and die-cut rim.
 */
import React, { memo, useId, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop, Svg,
} from 'react-native-svg';
import { PaperSticker } from '@/components/papercraft/PaperSticker';
import { MANNEQUIN, MOCHI_INK } from '@/rig/mannequin';
import type {
  CharacterSockets, CosmeticColorSet, CosmeticItemDef, CosmeticLayerFn, CosmeticSlot,
  RigCharacterId, RigGradientStop, RigShapeSpec,
} from '@/rig/types';

export interface CosmeticThumbProps {
  item: CosmeticItemDef | null;
  slot?: CosmeticSlot;
  colors?: CosmeticColorSet;
  characterId?: RigCharacterId;
  sockets?: CharacterSockets;
  size?: number;
  paperCutout?: boolean;
  testID?: string;
}

const THUMB_WARM_INK = '#4D3A2A';
const DARK_INK_HEXES = new Set([
  '#231A16', '#1E1E1E', '#161412', '#121212', '#000000', '#1A1410', '#261B15', MOCHI_INK.toUpperCase(),
]);
const isDarkInkColor = (hex?: string): boolean => Boolean(hex && DARK_INK_HEXES.has(hex.trim().toUpperCase()));

function liftWarmPastel(hex: string, amount = 0.14): string {
  const clean = hex.trim().replace('#', '');
  const n = clean.length === 6 ? parseInt(clean, 16) : Number.NaN;
  if (Number.isNaN(n)) return hex;
  const blend = (c: number, t: number) => Math.min(255, Math.round(c + (t - c) * amount));
  const [r, g, b] = [blend((n >> 16) & 255, 255), blend((n >> 8) & 255, 253), blend(n & 255, 247)];
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const DEFAULT_THUMB_PALETTE_LIFT: Readonly<Record<string, readonly [string, string, string]>> = {
  party_cone: ['#F36C78', '#FFE164', '#5BCBE3'],
  sleepy_nightcap: ['#BDB5ED', '#FFFBF3', '#968CD1'],
  propeller_beanie: ['#EC5E52', '#5299DF', '#FFDC54'],
  floppy_bunny_ears: ['#FFFDF8', '#F8B5C2', '#FFE6ED'],
  sunbeam_shades: ['#F4BC3F', '#CE8643', '#FFFFFF'],
  gecko_goggles: ['#DDA54B', '#F2DE8E', '#8E6242'],
  ribbed_knit_beanie: ['#B49581', '#967763', '#D8C0AE'],
  explorer_cap: ['#E2CCA4', '#C4A778', '#F4E5C6'],
  tiny_green_fedora: ['#7BAE6E', '#55844B', '#B4D6A6'],
  perched_tangerine: ['#FA9738', '#FCD282', '#6CA858'],
  tiny_top_hat: ['#6E6873', '#9E96A4', '#F4CB5C'],
  royal_crown: ['#FDE168', '#E4AA24', '#E85C52'],
  rubber_duck_perch: ['#FFE15A', '#F59A34', '#FFF9D8'],
  wizard_hat: ['#8172BA', '#FFE266', '#68B8E0'],
  frog_bucket_hat: ['#92C77C', '#6BA257', '#F8B8BE'],
};

const SLOT_VIEWBOX: Readonly<Record<CosmeticSlot, string>> = {
  hat: '21 -2 58 35', eyewear: '26 32 48 21', neck: '27 51 46 22',
  outfit: '18 52 64 40', cape: '10 46 80 48', prop: '62 41 38 40',
};
const ITEM_VIEWBOX: Readonly<Record<string, string>> = {
  star_bandana: '30 51 48 22', party_cone: '27 -3 46 35',
};

function resolveThumbColors(item: CosmeticItemDef, colors: CosmeticColorSet): CosmeticColorSet {
  const isDefault =
    colors.primary === item.defaultColors.primary &&
    colors.secondary === item.defaultColors.secondary &&
    colors.accent === item.defaultColors.accent;
  const curated = isDefault ? DEFAULT_THUMB_PALETTE_LIFT[item.id] : undefined;
  if (curated) return { ...colors, primary: curated[0], secondary: curated[1], accent: curated[2], stroke: THUMB_WARM_INK };
  return {
    ...colors,
    primary: isDefault ? liftWarmPastel(colors.primary, 0.12) : colors.primary,
    secondary: isDefault ? liftWarmPastel(colors.secondary, 0.1) : colors.secondary,
    stroke: isDarkInkColor(colors.stroke) || !colors.stroke ? THUMB_WARM_INK : colors.stroke,
  };
}

function buildStarPoints(cx: number, cy: number, outer: number, inner: number, tips = 5): string {
  const n = Math.max(3, tips);
  return Array.from({ length: n * 2 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = -Math.PI / 2 + (i * Math.PI) / n;
    return `${Math.round((cx + Math.cos(a) * r) * 100) / 100},${Math.round((cy + Math.sin(a) * r) * 100) / 100}`;
  }).join(' ');
}

const buildSparklePath = (cx: number, cy: number, r: number): string => {
  const k = r * 0.28;
  return `M ${cx} ${cy - r} Q ${cx + k} ${cy - k} ${cx + r} ${cy} Q ${cx + k} ${cy + k} ${cx} ${cy + r} Q ${cx - k} ${cy + k} ${cx - r} ${cy} Q ${cx - k} ${cy - k} ${cx} ${cy - r} Z`;
};

function resolveColorToken(token: string | undefined, colors: CosmeticColorSet, fallback: string): string {
  if (!token) return fallback;
  if (token === 'primary') return colors.primary;
  if (token === 'secondary' || token === 'marking') return colors.secondary;
  if (token === 'accent' || token === 'cheek') return colors.accent;
  if (token === 'stroke') return colors.stroke ?? THUMB_WARM_INK;
  return token === 'none' ? 'none' : isDarkInkColor(token) ? THUMB_WARM_INK : token;
}

type GradEntry =
  | { kind: 'linear'; id: string; x1: number | string; y1: number | string; x2: number | string; y2: number | string; stops: readonly RigGradientStop[] }
  | { kind: 'radial'; id: string; cx: number | string; cy: number | string; r: number | string; fx?: number | string; fy?: number | string; stops: readonly RigGradientStop[] };

function renderShapes(shapes: readonly RigShapeSpec[], colors: CosmeticColorSet, keyPrefix: string, grads: GradEntry[]): React.ReactNode[] {
  return shapes.map((spec, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (spec.kind === 'group') return <G key={key} transform={spec.transform} opacity={spec.opacity}>{renderShapes(spec.children, colors, key, grads)}</G>;
    if (spec.kind === 'rim') {
      return (
        <Path
          key={key} d={spec.d} fill="none" stroke={spec.stroke ?? '#FFFDF6'}
          strokeWidth={spec.strokeWidth ? Math.max(1.1, Number((spec.strokeWidth * 0.85).toFixed(2))) : 1.5}
          strokeLinecap="round" strokeLinejoin="round" opacity={Math.min(0.92, (spec.opacity ?? 0.65) + 0.14)}
        />
      );
    }

    const isCastShadow = isDarkInkColor(spec.fill) && spec.opacity !== undefined && spec.opacity <= 0.32;
    let fill = isCastShadow ? '#6E523A' : resolveColorToken(spec.fill, colors, 'none');
    if (spec.radialGradient) {
      const rg = spec.radialGradient;
      const id = `ct-rg-${key}`;
      grads.push({
        kind: 'radial', id, cx: rg.cx, cy: rg.cy, r: rg.r, fx: rg.fx, fy: rg.fy,
        stops: rg.stops.map((st, sIdx) => ({ ...st, color: sIdx === rg.stops.length - 1 ? liftWarmPastel(st.color, 0.1) : st.color })),
      });
      fill = `url(#${id})`;
    } else if (spec.gradient) {
      const g = spec.gradient;
      const id = `ct-g-${key}`;
      grads.push({
        kind: 'linear', id, x1: g.x1 ?? 0.16, y1: g.y1 ?? 0.06, x2: g.x2 ?? 0.86, y2: g.y2 ?? 0.94,
        stops: g.stops?.length ? g.stops : [{ offset: 0, color: liftWarmPastel(g.lit, 0.08) }, { offset: 0.52, color: g.base }, { offset: 1, color: liftWarmPastel(g.shadow, 0.12) }],
      });
      fill = `url(#${id})`;
    }

    const rawStroke = spec.stroke !== undefined
      ? resolveColorToken(spec.stroke, colors, colors.stroke ?? THUMB_WARM_INK)
      : spec.strokeWidth ? (colors.stroke ?? THUMB_WARM_INK) : undefined;
    const warmInk = rawStroke === THUMB_WARM_INK || isDarkInkColor(spec.stroke) || spec.stroke === 'stroke';
    const common = {
      fill, stroke: rawStroke,
      strokeWidth: spec.strokeWidth !== undefined ? Math.max(0.95, Number((spec.strokeWidth * (warmInk ? 0.62 : 0.9)).toFixed(2))) : undefined,
      opacity: isCastShadow ? Number(((spec.opacity ?? 0.22) * 0.55).toFixed(2)) : spec.opacity,
      strokeLinecap: spec.lineCap ?? ('round' as const), strokeLinejoin: spec.lineJoin ?? ('round' as const),
      strokeDasharray: spec.dashArray, transform: spec.transform,
    };

    switch (spec.kind) {
      case 'path': return <Path key={key} d={spec.d} {...common} />;
      case 'circle': return <Circle key={key} cx={spec.cx} cy={spec.cy} r={spec.r} {...common} />;
      case 'ellipse': return <Ellipse key={key} cx={spec.cx} cy={spec.cy} rx={spec.rx} ry={spec.ry} {...common} />;
      case 'rect': return <Rect key={key} x={spec.x} y={spec.y} width={spec.width} height={spec.height} rx={spec.rx} ry={spec.ry} {...common} />;
      case 'polygon': return <Polygon key={key} points={spec.points} {...common} />;
      case 'line': return <Line key={key} x1={spec.x1} y1={spec.y1} x2={spec.x2} y2={spec.y2} {...common} />;
      case 'star': return <Polygon key={key} points={buildStarPoints(spec.cx, spec.cy, spec.outer, spec.inner, spec.tips)} {...common} />;
      case 'sparkle': return <Path key={key} d={buildSparklePath(spec.cx, spec.cy, spec.r)} {...common} />;
      default: return null;
    }
  });
}

const renderStops = (stops: readonly RigGradientStop[]) =>
  stops.map((st, idx) => <Stop key={idx} offset={st.offset} stopColor={st.color} stopOpacity={st.opacity ?? 1} />);

export const CosmeticThumb: React.FC<CosmeticThumbProps> = memo(function CosmeticThumb({
  item, colors, characterId = 'orange_tabby', sockets = MANNEQUIN.defaultSockets, size = 52, paperCutout = true, testID,
}) {
  const baseColors = colors ?? item?.defaultColors;
  const effectiveColors = useMemo(() => (item && baseColors ? resolveThumbColors(item, baseColors) : undefined), [item, baseColors]);
  const safeUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  const { nodes, grads, viewBox } = useMemo(() => {
    if (!item || !effectiveColors) return { nodes: null, grads: [] as GradEntry[], viewBox: '0 0 100 100' };
    const collectedGrads: GradEntry[] = [];
    const layers: React.ReactNode[] = [];
    const safePrefix = `${item.id.replace(/[^a-zA-Z0-9_-]/g, '')}-${safeUid}`;
    const isPartyCone = item.id === 'party_cone';
    const layerFns: readonly [string, string, CosmeticLayerFn | undefined][] = [
      ['back', 'b', isPartyCone ? undefined : item.renderBack],
      ['armBack', 'ab', item.outfitLayers?.armBack], ['torso', 't', item.outfitLayers?.torso],
      ['neck', 'n', item.outfitLayers?.neck], ['armFront', 'af', item.outfitLayers?.armFront],
      ['front', 'f', item.renderFront], ['animated', 'an', item.renderAnimated],
    ];
    for (const [key, suffix, fn] of layerFns) {
      if (fn) layers.push(<G key={key}>{renderShapes(fn(sockets, effectiveColors, characterId), effectiveColors, `${safePrefix}-${suffix}`, collectedGrads)}</G>);
    }
    if (item.id === 'sunbeam_shades' || item.id === 'gecko_goggles') {
      layers.push(
        <G key="eyewear-sparkle">
          <Path d="M 35.6 38.2 L 38.4 43.2" stroke="#FFFFFF" strokeWidth={1.25} strokeLinecap="round" opacity={0.78} />
          <Path d="M 57.6 38.2 L 60.4 43.2" stroke="#FFFFFF" strokeWidth={1.25} strokeLinecap="round" opacity={0.78} />
          <Path d={buildSparklePath(65.2, 39.2, 2.0)} fill="#FFFFFF" opacity={0.92} />
        </G>
      );
    }
    return {
      nodes: isPartyCone ? <G transform="rotate(-5 50 18)">{layers}</G> : layers,
      grads: collectedGrads,
      viewBox: ITEM_VIEWBOX[item.id] ?? SLOT_VIEWBOX[item.slot] ?? '0 0 100 100',
    };
  }, [item, effectiveColors, sockets, characterId, safeUid]);

  if (!item) {
    const noneIconSize = Math.round(size * 0.72);
    return (
      <View testID={testID ?? 'cosmetic-thumb-none'} style={[styles.emptyWrap, { width: size, height: size }]}>
        <Svg width={noneIconSize} height={noneIconSize} viewBox="0 0 32 32">
          <Circle cx={16} cy={16} r={12} fill="rgba(41, 105, 106, 0.10)" stroke="#2D7878" strokeWidth={3.1} />
          <Path d="M 8.4 10.6 A 9.6 9.6 0 0 1 20.6 7.4" fill="none" stroke="#7FCAC5" strokeWidth={1.3} strokeLinecap="round" />
          <Line x1={7.8} y1={7.8} x2={24.2} y2={24.2} stroke="#2D7878" strokeWidth={3.1} strokeLinecap="round" />
          <Line x1={9.4} y1={8.6} x2={23.2} y2={22.4} stroke="#62B6B0" strokeWidth={1.05} strokeLinecap="round" />
        </Svg>
      </View>
    );
  }

  const artSize = Math.round(size * (item.slot === 'eyewear' ? 1.24 : 1.16));
  return (
    <View testID={testID ?? `cosmetic-thumb-${item.id}`} style={[styles.wrap, { width: size, height: size }]}>
      <PaperSticker borderPx={size >= 52 ? 2.4 : 2.0} enabled={paperCutout}>
        <Svg width={artSize} height={artSize} viewBox={viewBox}>
          {grads.length > 0 && (
            <Defs>
              {grads.map((g) => g.kind === 'radial' ? (
                <RadialGradient key={g.id} id={g.id} cx={g.cx} cy={g.cy} r={g.r} fx={g.fx ?? g.cx} fy={g.fy ?? g.cy}>{renderStops(g.stops)}</RadialGradient>
              ) : (
                <LinearGradient key={g.id} id={g.id} x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2}>{renderStops(g.stops)}</LinearGradient>
              ))}
            </Defs>
          )}
          {nodes}
        </Svg>
      </PaperSticker>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  emptyWrap: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
});

export default CosmeticThumb;
