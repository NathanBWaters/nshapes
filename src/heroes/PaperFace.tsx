import React, { memo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop, Svg } from 'react-native-svg';
import { STORYBOOK_INK } from '@/theme/storybookArtTokens';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import type { EyeStyleId, RigEmotionId } from '@/rig/types';
import { EXPRESSIONS } from './faces';
import { FACE } from './pose';
import type { EyeSpot, HeroFace, HeroPart, MouthKind } from './types';

const INK = STORYBOOK_INK;
const PUPIL = '#1C100B';
const PAPER = '#FFFDF7';
const n = (v: number) => Math.round(v * 100) / 100;

export interface LivePose { pose: SharedValue<number[]>; tick: SharedValue<number>; }

export interface PaperFaceProps {
  face: HeroFace;
  emotion: RigEmotionId;
  /** Null keeps the hero's own painted eyes. */
  eyeStyle: EyeStyleId | null;
  irisColor?: string;
  nose?: HeroPart;
  unit: number;
  uid: string;
  live?: LivePose;
  still: readonly number[];
  hideEyes?: boolean;
}

/* ---------------------------------- layers ---------------------------------- */

const Sheet: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.sheet}>{children}</Svg>
);

type StyleFn = (p: readonly number[]) => ViewStyle;

const LiveLayer: React.FC<{ live: LivePose; fn: StyleFn; children: React.ReactNode }> = ({ live, fn, children }) => {
  const { pose, tick } = live;
  const style = useAnimatedStyle(() => (tick.value < 0 ? {} : fn(pose.value)), [fn, pose, tick]);
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>;
};

/** One moving piece of the face: animated when the puppet is live, a plain view when it is still. */
const Layer: React.FC<{ live?: LivePose; still: readonly number[]; fn: StyleFn; children: React.ReactNode }> = ({ live, still, fn, children }) =>
  live
    ? <LiveLayer live={live} fn={fn}>{children}</LiveLayer>
    : <View pointerEvents="none" style={[StyleSheet.absoluteFill, fn(still)]}>{children}</View>;

/* ----------------------------------- eyes ----------------------------------- */

const isDark = (hex: string): boolean => {
  const v = parseInt(hex.slice(1), 16);
  return ((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11 < 150;
};

/** Where a slanted lid line crosses the eye, left end then right end. */
function lidEnds(e: EyeSpot, at: number, slantDeg: number): [number, number, number, number] {
  const m = Math.tan((slantDeg * Math.PI) / 180);
  const y0 = -e.ry + 2 * e.ry * at;
  const a = 1 / (e.rx * e.rx) + (m * m) / (e.ry * e.ry), b = (2 * m * y0) / (e.ry * e.ry), c = (y0 * y0) / (e.ry * e.ry) - 1;
  const root = Math.sqrt(Math.max(0, b * b - 4 * a * c));
  const x1 = (-b - root) / (2 * a), x2 = (-b + root) / (2 * a);
  return [e.x + x1, e.y + y0 + m * x1, e.x + x2, e.y + y0 + m * x2];
}

const star = (cx: number, cy: number, r: number, inner = 0.45, tips = 5): string => {
  let d = '';
  for (let i = 0; i < tips * 2; i++) {
    const a = (Math.PI * i) / tips - Math.PI / 2, k = i % 2 ? r * inner : r;
    d += `${i ? 'L' : 'M'} ${n(cx + Math.cos(a) * k)} ${n(cy + Math.sin(a) * k)} `;
  }
  return `${d}Z`;
};

const spiral = (cx: number, cy: number, r: number, dir: 1 | -1): string => {
  let d = `M ${n(cx)} ${n(cy)}`;
  for (let i = 1; i <= 26; i++) {
    const a = (i / 26) * Math.PI * 4.4 * dir, k = (i / 26) * r;
    d += ` L ${n(cx + Math.cos(a) * k)} ${n(cy + Math.sin(a) * k)}`;
  }
  return d;
};

type LineEye = 'happy' | 'shut' | 'wince' | 'dizzy' | 'flat' | 'cross';

function lineEye(kind: LineEye, e: EyeSpot, inner: 1 | -1, color: string): React.ReactNode {
  const s = { fill: 'none', stroke: color, strokeWidth: 1.55, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const { x, y } = e, w = e.rx * 0.86, h = e.ry;
  switch (kind) {
    case 'happy': return <Path d={`M ${n(x - w)} ${n(y + h * 0.42)} Q ${n(x)} ${n(y - h * 1.12)} ${n(x + w)} ${n(y + h * 0.42)}`} {...s} />;
    case 'shut': return (
      <G>
        <Path d={`M ${n(x - w)} ${n(y + h * 0.1)} Q ${n(x)} ${n(y + h * 1.08)} ${n(x + w)} ${n(y + h * 0.1)}`} {...s} />
        <Path d={`M ${n(x - w * 0.5 * inner)} ${n(y + h * 0.62)} l ${n(-1.1 * inner)} 1.1`} {...s} strokeWidth={0.9} />
      </G>
    );
    case 'wince': return <Path d={`M ${n(x - w * 0.8 * inner)} ${n(y - h * 0.62)} L ${n(x + w * 0.72 * inner)} ${n(y + 0.2)} L ${n(x - w * 0.8 * inner)} ${n(y + h * 0.78)}`} {...s} strokeWidth={1.7} />;
    case 'dizzy': return <Path d={spiral(x, y, e.ry * 0.95, inner)} {...s} strokeWidth={1.15} />;
    case 'flat': return <Path d={`M ${n(x - w)} ${n(y)} Q ${n(x)} ${n(y + 0.7)} ${n(x + w)} ${n(y)}`} {...s} strokeWidth={1.8} />;
    case 'cross': return <Path d={`M ${n(x - w * 0.7)} ${n(y)} H ${n(x + w * 0.7)} M ${n(x)} ${n(y - w * 0.7)} V ${n(y + w * 0.7)}`} {...s} strokeWidth={2} />;
  }
}

interface EyeLook { spot: EyeSpot; irisR: number; lid: number; low: number; slant: number; mark: 'glint' | 'star' | 'heart' | 'diamond' | 'rings' | 'dot'; line: LineEye | null; }

/** What an eye looks like right now: the emotion first, then the chosen eye style, then the hero's own. */
function lookOf(face: HeroFace, i: 0 | 1, emotion: RigEmotionId, style: EyeStyleId | null): EyeLook {
  const e = face.eyes[i], x = EXPRESSIONS[emotion], inner = i === 0 ? 1 : -1;
  const cross = face.slant + x.slant;
  let lid = Math.min(0.62, face.lid[i] * (x.pupil > 1.04 || x.browLift > 1.5 ? 0.45 : 1) + x.lid);
  // A slanted lid needs something to slant: a cross or worried eye always shows a little of it.
  if (Math.abs(cross) > 5) lid = Math.max(lid, Math.min(0.24, Math.abs(cross) * 0.014));
  const look: EyeLook = {
    spot: e, irisR: Math.min(e.rx, e.ry) * face.iris[i], lid, low: x.low, slant: cross * inner, mark: x.spark ?? 'glint',
    line: x.eye === 'open' ? null : x.eye,
  };
  if (!style || look.line) return look;
  const calm = emotion === 'neutral' || emotion === 'confident' || emotion === 'focused';
  const big = { ...e, rx: Math.max(e.rx, 5), ry: Math.max(e.ry, 5) };
  switch (style) {
    case 'happy_arcs': return calm ? { ...look, line: 'happy' } : look;
    case 'chill_lines': return calm ? { ...look, line: 'flat' } : look;
    case 'plus_cross': return calm ? { ...look, line: 'cross' } : look;
    case 'spiral_swirl': return calm ? { ...look, line: 'dizzy' } : look;
    case 'sleepy_lids': return { ...look, lid: Math.max(0.46, look.lid) };
    case 'diamond_gleam': return { ...look, irisR: big.ry * 0.84, spot: big, mark: 'diamond' };
    case 'star_eyes': return { ...look, irisR: big.ry * 0.84, spot: big, mark: 'star' };
    case 'googly_wide': return { ...look, spot: { ...big, rx: big.rx * 1.16, ry: big.ry * 1.16 }, irisR: big.ry * 0.46, lid: 0 };
    case 'target_rings': return { ...look, spot: { ...big, rx: big.rx * 1.08, ry: big.ry * 1.08 }, irisR: big.ry * 0.7, lid: 0, mark: 'rings' };
    case 'cozy_dots': return { ...look, spot: { ...e, rx: 3.4, ry: 3.7 }, irisR: 3.5, lid: 0, mark: 'dot' };
  }
}

function Iris({ look, color, id }: { look: EyeLook; color: string; id: string }) {
  const { spot: { x, y }, irisR: r, mark } = look;
  if (mark === 'rings') {
    return <G><Circle cx={x} cy={y} r={r} fill={PUPIL} /><Circle cx={x} cy={y} r={r * 0.64} fill={PAPER} /><Circle cx={x} cy={y} r={r * 0.34} fill={PUPIL} /></G>;
  }
  return (
    <G>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.3" stopColor="#24140D" /><Stop offset="0.72" stopColor={color} /><Stop offset="1" stopColor={color} />
        </LinearGradient>
      </Defs>
      <Circle cx={x} cy={y} r={r} fill={mark === 'dot' ? PUPIL : `url(#${id})`} stroke={PUPIL} strokeWidth={0.5} />
      {mark !== 'dot' && <Ellipse cx={x} cy={y - r * 0.12} rx={r * 0.56} ry={r * 0.6} fill={PUPIL} />}
      {mark !== 'dot' && <Path d={`M ${n(x - r * 0.5)} ${n(y + r * 0.56)} Q ${n(x)} ${n(y + r * 0.98)} ${n(x + r * 0.5)} ${n(y + r * 0.56)}`} fill="none" stroke="#E9A267" strokeWidth={r * 0.13} strokeLinecap="round" opacity={0.55} />}
      {mark === 'star' && <Path d={star(x, y - r * 0.02, r * 0.66)} fill="#FFE27A" stroke="#FFF7DC" strokeWidth={0.4} strokeLinejoin="round" />}
      {mark === 'heart' && <Path d={`M ${n(x)} ${n(y + r * 0.55)} C ${n(x - r)} ${n(y - r * 0.05)} ${n(x - r * 0.45)} ${n(y - r * 0.8)} ${n(x)} ${n(y - r * 0.2)} C ${n(x + r * 0.45)} ${n(y - r * 0.8)} ${n(x + r)} ${n(y - r * 0.05)} ${n(x)} ${n(y + r * 0.55)} Z`} fill="#FF8FA0" />}
      {mark === 'diamond' && <Path d={star(x, y, r * 0.86, 0.26, 4)} fill={PAPER} />}
      {(mark === 'glint' || mark === 'dot') && (
        <G>
          <Ellipse cx={x - r * 0.3} cy={y - r * 0.4} rx={r * 0.29} ry={r * 0.34} fill="#FFFFFF" transform={`rotate(28 ${n(x - r * 0.3)} ${n(y - r * 0.4)})`} />
          <Circle cx={x + r * 0.42} cy={y + r * 0.42} r={r * 0.14} fill="#FFFFFF" opacity={0.78} />
          <Circle cx={x + r * 0.06} cy={y - r * 0.06} r={r * 0.07} fill="#FFFFFF" opacity={0.5} />
        </G>
      )}
    </G>
  );
}

function EyeFront({ look, lidColor, side, lashes }: { look: EyeLook; lidColor: string; side: 1 | -1; lashes?: boolean }) {
  const { spot: e, lid, low, slant, mark } = look;
  if (mark === 'dot') return null;
  const o = 0.45, big = { x: e.x, y: e.y, rx: e.rx + o, ry: e.ry + o };
  const round = { fill: 'none', stroke: INK, strokeLinecap: 'round' } as const;
  const parts: React.ReactNode[] = [];
  if (lid > 0.03) {
    const [x1, y1, x2, y2] = lidEnds(big, lid, slant);
    const drop = lid > 0.5 ? 0 : 1;
    parts.push(
      <Path key="lid" d={`M ${n(x1)} ${n(y1)} A ${n(big.rx)} ${n(big.ry)} 0 ${lid > 0.5 ? 1 : 0} 1 ${n(x2)} ${n(y2)} Z`} fill={lidColor} stroke={lidColor} strokeWidth={0.7} />,
      <Path key="low" d={`M ${n(x1)} ${n(y1)} A ${n(big.rx)} ${n(big.ry)} 0 ${drop} 0 ${n(x2)} ${n(y2)}`} {...round} strokeWidth={0.85} />,
      <Path key="line" d={`M ${n(x1 - (side < 0 ? 0.9 : 0.2))} ${n(y1 + (side < 0 ? 0.5 : 0))} Q ${n((x1 + x2) / 2)} ${n((y1 + y2) / 2 - 0.7)} ${n(x2 + (side > 0 ? 0.9 : 0.2))} ${n(y2 + (side > 0 ? 0.5 : 0))}`} {...round} strokeWidth={1.5} />,
    );
  } else {
    parts.push(
      <Ellipse key="ring" cx={e.x} cy={e.y} rx={e.rx + 0.15} ry={e.ry + 0.15} fill="none" stroke={INK} strokeWidth={0.85} />,
      <Path key="line" d={`M ${n(e.x - e.rx - 0.1)} ${n(e.y - e.ry * 0.1)} A ${n(e.rx + 0.1)} ${n(e.ry + 0.1)} 0 0 1 ${n(e.x + e.rx + 0.1)} ${n(e.y - e.ry * 0.1)}`} {...round} strokeWidth={1.45} />,
    );
  }
  if (low > 0.03) {
    const [x1, y1, x2, y2] = lidEnds(big, 1 - low, 0);
    parts.push(
      <Path key="lowlid" d={`M ${n(x1)} ${n(y1)} Q ${n(e.x)} ${n(y1 - 1.4)} ${n(x2)} ${n(y2)} A ${n(big.rx)} ${n(big.ry)} 0 0 1 ${n(x1)} ${n(y1)} Z`} fill={lidColor} stroke={lidColor} strokeWidth={0.6} />,
      <Path key="lowline" d={`M ${n(x1)} ${n(y1)} Q ${n(e.x)} ${n(y1 - 1.4)} ${n(x2)} ${n(y2)}`} {...round} strokeWidth={0.9} />,
    );
  }
  if (lashes) {
    for (const [a, l] of [[-28, 2.4], [-50, 2.7], [-72, 2.2]] as const) {
      const r = (a * Math.PI) / 180, cx = e.x + Math.cos(r) * e.rx * side, cy = e.y + Math.sin(r) * e.ry;
      parts.push(<Path key={a} d={`M ${n(cx)} ${n(cy)} q ${n(l * 0.55 * side)} -0.2 ${n(l * 0.8 * side)} ${n(-l * 0.72)}`} {...round} strokeWidth={1} />);
    }
  }
  return <G>{parts}</G>;
}

/* ----------------------------------- mouth ---------------------------------- */

const OPENS = new Set<MouthKind>(['open', 'big', 'o', 'yawn']);

function Mouth({ face, kind, uid }: { face: HeroFace; kind: MouthKind; uid: string }) {
  const { x, y, w } = face.mouth;
  const s = { fill: 'none', stroke: INK, strokeWidth: 1.15, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  if (face.billColor) {
    if (!OPENS.has(kind) && kind !== 'blep') return null;
    const h = kind === 'big' || kind === 'yawn' ? 8.2 : 6.4;
    return (
      <G>
        <Path d={`M ${n(x - w * 0.84)} ${n(y - 1.4)} C ${n(x - w * 0.8)} ${n(y + h)} ${n(x + w * 0.8)} ${n(y + h)} ${n(x + w * 0.84)} ${n(y - 1.4)} Z`} fill={face.billColor} stroke={INK} strokeWidth={1.1} strokeLinejoin="round" />
        <Path d={`M ${n(x - w * 0.62)} ${n(y - 1.4)} C ${n(x - w * 0.56)} ${n(y + h * 0.68)} ${n(x + w * 0.56)} ${n(y + h * 0.68)} ${n(x + w * 0.62)} ${n(y - 1.4)} Z`} fill="#6A2925" />
        <Ellipse cx={x} cy={y + h * 0.36} rx={w * 0.36} ry={h * 0.17} fill="#EE8A80" />
      </G>
    );
  }
  const curl = (dx: number, dy: number) => `M ${n(x + dx)} ${n(y + dy)} l ${dx < 0 ? -0.7 : 0.7} -0.75`;
  const catLine = `M ${n(x - w)} ${n(y - 0.5)} C ${n(x - w * 0.9)} ${n(y + 2.1)} ${n(x - w * 0.12)} ${n(y + 2.1)} ${n(x)} ${n(y)} C ${n(x + w * 0.12)} ${n(y + 2.1)} ${n(x + w * 0.9)} ${n(y + 2.1)} ${n(x + w)} ${n(y - 0.5)}`;
  switch (kind) {
    case 'none': return null;
    case 'cat': return (
      <G>
        <Path d={`${catLine} M ${n(x)} ${n(y)} V ${n(y - 1.7)}`} {...s} />
        {face.teeth === 'fang' && <Path d={`M ${n(x + w * 0.58)} ${n(y + 1.25)} l 0.75 1.9 l 0.95 -2.1 Z`} fill={PAPER} stroke={INK} strokeWidth={0.75} strokeLinejoin="round" />}
      </G>
    );
    case 'smile': return <Path d={`M ${n(x - w)} ${n(y)} Q ${n(x)} ${n(y + w * 0.58)} ${n(x + w)} ${n(y)} ${curl(-w, 0)} ${curl(w, 0)}`} {...s} />;
    case 'smirk': return (
      <G>
        <Path d={`M ${n(x - w * 0.1)} ${n(y + 1.3)} Q ${n(x + w * 0.5)} ${n(y + 1.1)} ${n(x + w * 0.76)} ${n(y - 0.7)} Q ${n(x + w * 0.62)} ${n(y + 4.4)} ${n(x + w * 0.1)} ${n(y + 3.7)} Q ${n(x - w * 0.12)} ${n(y + 3.2)} ${n(x - w * 0.1)} ${n(y + 1.3)} Z`} fill="#6A2925" stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
        <Path d={`M ${n(x + w * 0.1)} ${n(y + 3.2)} Q ${n(x + w * 0.35)} ${n(y + 1.9)} ${n(x + w * 0.55)} ${n(y + 2.2)} Q ${n(x + w * 0.42)} ${n(y + 3.9)} ${n(x + w * 0.1)} ${n(y + 3.2)} Z`} fill="#EE8A80" />
        <Path d={`M ${n(x - w * 0.86)} ${n(y + 0.3)} Q ${n(x)} ${n(y + 2.6)} ${n(x + w * 0.9)} ${n(y - 1.5)} M ${n(x + w * 0.62)} ${n(y - 1.8)} l 1.9 0.4`} {...s} />
      </G>
    );
    case 'wavy': return <Path d={`M ${n(x - w)} ${n(y - 0.8)} C ${n(x - w * 0.62)} ${n(y + 1.6)} ${n(x - w * 0.3)} ${n(y + 0.8)} ${n(x)} ${n(y + 0.8)} C ${n(x + w * 0.3)} ${n(y + 0.8)} ${n(x + w * 0.62)} ${n(y + 1.8)} ${n(x + w)} ${n(y)} ${curl(w, 0)}`} {...s} />;
    case 'flat': return <Path d={`M ${n(x - 2.7)} ${n(y + 0.7)} Q ${n(x)} ${n(y + 0.2)} ${n(x + 2.7)} ${n(y + 0.7)}`} {...s} />;
    case 'frown': return <Path d={`M ${n(x - 3.4)} ${n(y + 2.2)} Q ${n(x)} ${n(y - 1.5)} ${n(x + 3.4)} ${n(y + 2.2)}`} {...s} />;
    case 'wobble': return <Path d={`M ${n(x - 4.2)} ${n(y + 1.4)} q 1.4 -2.1 2.8 0 t 2.8 0 t 2.8 0`} {...s} />;
    case 'grit': return (
      <G>
        <Rect x={x - 4.3} y={y - 0.5} width={8.6} height={3.7} rx={1.6} fill={PAPER} stroke={INK} strokeWidth={1.05} />
        <Path d={`M ${n(x - 4)} ${n(y + 1.35)} H ${n(x + 4)} M ${n(x - 1.6)} ${n(y - 0.3)} V ${n(y + 3)} M ${n(x + 1.6)} ${n(y - 0.3)} V ${n(y + 3)}`} {...s} strokeWidth={0.6} />
      </G>
    );
    case 'blep': return (
      <G>
        <Path d={`M ${n(x - 0.6)} ${n(y + 1)} v 2.4 a 1.75 1.75 0 0 0 3.5 0 v -2.4 Z`} fill="#F08E86" stroke={INK} strokeWidth={0.8} />
        <Path d={`M ${n(x + 1.15)} ${n(y + 1.8)} v 1.5`} {...s} stroke="#C8574F" strokeWidth={0.55} />
        <Path d={catLine} {...s} />
      </G>
    );
    case 'o': return (
      <G><Ellipse cx={x} cy={y + 1.7} rx={2.3} ry={2.6} fill="#6A2925" stroke={INK} strokeWidth={1} /><Ellipse cx={x} cy={y + 3.1} rx={1.4} ry={0.8} fill="#EE8A80" /></G>
    );
    default: {
      const wide = kind === 'big' ? Math.max(w * 0.78, 5) : Math.max(w * 0.6, 3.2), h = kind === 'yawn' ? 9 : kind === 'big' ? 7.2 : 5.6;
      const cave = `M ${n(x - wide)} ${n(y + 0.5)} Q ${n(x - wide * 0.5)} ${n(y + 1.7)} ${n(x)} ${n(y + 0.6)} Q ${n(x + wide * 0.5)} ${n(y + 1.7)} ${n(x + wide)} ${n(y + 0.5)} C ${n(x + wide * 0.86)} ${n(y + h * 1.18)} ${n(x - wide * 0.86)} ${n(y + h * 1.18)} ${n(x - wide)} ${n(y + 0.5)} Z`;
      const lip = Math.max(w, wide + 1);
      const clip = `${uid}-m`;
      return (
        <G>
          <Defs><ClipPath id={clip}><Path d={cave} /></ClipPath></Defs>
          <Path d={cave} fill="#642622" />
          <G clipPath={`url(#${clip})`}>
            <Ellipse cx={x + wide * 0.08} cy={y + h * 0.88} rx={wide * 0.66} ry={h * 0.33} fill="#EE8A80" />
            {face.teeth === 'buck' && <Path d={`M ${n(x - 1.95)} ${n(y)} h 3.9 l -0.25 3.5 q -1.7 0.5 -3.4 0 Z`} fill={PAPER} stroke={INK} strokeWidth={0.55} />}
            {face.teeth === 'buck' && <Line x1={x} y1={y} x2={x} y2={y + 3.4} stroke={INK} strokeWidth={0.45} />}
            {face.teeth === 'fang' && <Path d={`M ${n(x - wide * 0.72)} ${n(y + 0.4)} l 0.95 2.3 l 1 -1.9 Z M ${n(x + wide * 0.72)} ${n(y + 0.4)} l -0.95 2.3 l -1 -1.9 Z`} fill={PAPER} />}
          </G>
          <Path d={cave} fill="none" stroke={INK} strokeWidth={1.05} strokeLinejoin="round" />
          <Path d={`M ${n(x - lip)} ${n(y - 0.6)} Q ${n(x - lip * 0.55)} ${n(y + 2)} ${n(x)} ${n(y + 0.6)} Q ${n(x + lip * 0.55)} ${n(y + 2)} ${n(x + lip)} ${n(y - 0.6)}`} {...s} />
        </G>
      );
    }
  }
}

/* ----------------------------------- face ----------------------------------- */

export const PaperFace: React.FC<PaperFaceProps> = memo(function PaperFace({
  face, emotion, eyeStyle, irisColor, nose, unit, uid, live, still, hideEyes = false,
}) {
  const x = EXPRESSIONS[emotion];
  const mouthKind = x.mouth === 'home' ? face.mouth.home : x.mouth;
  const opens = OPENS.has(mouthKind);
  const lineColor = isDark(face.lidColor) ? '#FFF6E4' : INK;
  const px = (v: number) => (v - 50) * unit;

  const mouthY = px(face.mouth.y), mouthX = px(face.mouth.x);
  const mouthFn: StyleFn = (p) => {
    'worklet';
    const o = p[FACE.open];
    const sy = opens ? 0.3 + 0.8 * Math.min(1.25, Math.max(0, o)) : 1 + 0.15 * o;
    return { transform: [{ translateX: mouthX }, { translateY: mouthY }, { scaleX: p[FACE.wide] }, { scaleY: sy }, { translateX: -mouthX }, { translateY: -mouthY }] };
  };
  const cheekFn: StyleFn = (p) => {
    'worklet';
    return { opacity: Math.min(1, 0.5 + 0.36 * p[FACE.cheek]), transform: [{ translateY: -0.7 * (p[FACE.cheek] - 1) * unit }] };
  };

  const eyes = ([0, 1] as const).map((i) => {
    const look = lookOf(face, i, emotion, eyeStyle);
    const e = look.spot, side = i === 0 ? -1 : 1;
    const cx = px(e.x), cy = px(e.y + e.ry * 0.3), px2 = px(e.x), py2 = px(e.y);
    const slackX = Math.max(0, e.rx - look.irisR) + 0.35, slackY = Math.max(0, e.ry - look.irisR) + 0.3;
    const slot = i === 0 ? FACE.blinkL : FACE.blinkR;
    const browSlot = i === 0 ? FACE.browL : FACE.browR, browRot = i === 0 ? FACE.browLRot : FACE.browRRot;
    if (look.line) return <Sheet key={i}>{lineEye(look.line, e, i === 0 ? 1 : -1, lineColor)}</Sheet>;
    const openFn: StyleFn = (p) => {
      'worklet';
      const b = p[slot];
      return {
        opacity: b > 0.86 ? 0 : 1,
        transform: [{ translateX: cx }, { translateY: cy }, { scaleX: 1 + b * 0.08 }, { scaleY: Math.max(0.1, 1 - b) }, { translateX: -cx }, { translateY: -cy }],
      };
    };
    const shutFn: StyleFn = (p) => { 'worklet'; return { opacity: p[slot] > 0.86 ? 1 : 0 }; };
    const irisFn: StyleFn = (p) => {
      'worklet';
      const k = p[FACE.pupil];
      return {
        transform: [
          { translateX: p[FACE.gazeX] * slackX * unit + px2 }, { translateY: p[FACE.gazeY] * slackY * unit + py2 },
          { scale: k }, { translateX: -px2 }, { translateY: -py2 },
        ],
      };
    };
    const brow = face.brows?.at[i];
    const browFn: StyleFn = (p) => {
      'worklet';
      const bx = brow ? (brow[0] - 50) * unit : 0, by = brow ? (brow[1] - 50) * unit : 0;
      return { transform: [{ translateX: bx }, { translateY: by + p[browSlot] * unit }, { rotate: `${p[browRot]}deg` }, { translateX: -bx }, { translateY: -by }] };
    };
    return (
      <React.Fragment key={i}>
        <Layer live={live} still={still} fn={openFn}>
          <Sheet>
            {look.mark !== 'dot' && <Ellipse cx={e.x} cy={e.y} rx={e.rx} ry={e.ry} fill={PAPER} />}
            {look.mark !== 'dot' && <Path d={`M ${n(e.x - e.rx)} ${n(e.y)} A ${n(e.rx)} ${n(e.ry)} 0 0 1 ${n(e.x + e.rx)} ${n(e.y)} Q ${n(e.x)} ${n(e.y - e.ry * 0.95)} ${n(e.x - e.rx)} ${n(e.y)} Z`} fill="#CFC6DA" opacity={0.75} />}
          </Sheet>
          <Layer live={live} still={still} fn={irisFn}><Sheet><Iris look={look} color={irisColor ?? face.irisColor} id={`${uid}-i${i}`} /></Sheet></Layer>
          <Sheet><EyeFront look={look} lidColor={face.lidColor} side={side} lashes={face.lashes} /></Sheet>
        </Layer>
        <Layer live={live} still={still} fn={shutFn}><Sheet>{lineEye('shut', e, i === 0 ? 1 : -1, lineColor)}</Sheet></Layer>
        {brow && face.brows && (
          <Layer live={live} still={still} fn={browFn}>
            <Sheet>
              {face.brows.kind === 'dab'
                ? <Ellipse cx={brow[0]} cy={brow[1]} rx={2} ry={1.05} fill={face.brows.color} stroke={isDark(face.brows.color) ? 'none' : INK} strokeWidth={0.5} transform={`rotate(${brow[2]} ${brow[0]} ${brow[1]})`} />
                : <Path d={`M ${n(brow[0] - 1.9)} ${n(brow[1] + 0.3)} Q ${n(brow[0])} ${n(brow[1] - 1)} ${n(brow[0] + 1.9)} ${n(brow[1] + 0.3)}`} fill="none" stroke={face.brows.color} strokeWidth={1.1} strokeLinecap="round" transform={`rotate(${brow[2]} ${brow[0]} ${brow[1]})`} />}
            </Sheet>
          </Layer>
        )}
      </React.Fragment>
    );
  });

  const mouth = <Layer live={live} still={still} fn={mouthFn}><Sheet><Mouth face={face} kind={mouthKind} uid={uid} /></Sheet></Layer>;
  const blush = `${uid}-b`;
  return (
    <>
      <Layer live={live} still={still} fn={cheekFn}>
        <Sheet>
          <Defs>
            <RadialGradient id={blush} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0" stopColor={face.cheekColor} stopOpacity={0.62} /><Stop offset="0.62" stopColor={face.cheekColor} stopOpacity={0.46} /><Stop offset="1" stopColor={face.cheekColor} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          {face.cheeks.map(([cx, cy], i) => (
            <G key={i}>
              <Ellipse cx={cx} cy={cy} rx={5} ry={3.5} fill={`url(#${blush})`} />
              {[-2.1, -0.7, 0.7, 2.1].map((dx) => <Line key={dx} x1={cx + dx + 0.55} y1={cy - 0.95} x2={cx + dx - 0.5} y2={cy + 0.95} stroke="#D65A52" strokeWidth={0.42} strokeLinecap="round" opacity={0.62} />)}
            </G>
          ))}
        </Sheet>
      </Layer>
      {!hideEyes && eyes}
      {face.billColor && mouth}
      {nose && <Nb3Image source={nose.src} resizeMode="stretch" style={{ position: 'absolute', left: nose.box[0] * unit, top: nose.box[1] * unit, width: nose.box[2] * unit, height: nose.box[3] * unit }} />}
      {!face.billColor && mouth}
      {(face.whiskers || x.tear) && (
        <Sheet>
          {face.whiskers && <Path d="M 68.4 43.9 L 75.4 43.5 M 68.4 46.3 L 77 47.4 M 26 45.2 L 18.4 44.2 M 26.4 48 L 19.2 49.4" fill="none" stroke={INK} strokeWidth={0.7} strokeLinecap="round" />}
          {x.tear && face.eyes.map((e, i) => {
            const tx = e.x + (i ? 1 : -1) * e.rx * 0.95, ty = e.y + e.ry * 0.75;
            return <Path key={i} d={`M ${n(tx)} ${n(ty)} q 1.9 2.6 0 3.6 q -1.9 -1 0 -3.6 Z`} fill="#A9DBF0" stroke="#5C93B5" strokeWidth={0.45} />;
          })}
        </Sheet>
      )}
    </>
  );
});

const styles = StyleSheet.create({ sheet: { ...StyleSheet.absoluteFillObject, overflow: 'visible' } });
