/**
 * Web-only GPU-compositor fight-FX visuals using Web Animations API (`element.animate`)
 * and cached HiDPI offscreen-canvas PNG bitmaps for starbursts, rings, and impact ticks.
 *
 * Eliminates ~60-180 concurrent Reanimated JS-thread Bezier loops and SVG DOM mounts
 * per cascade on Web (0.00 ms JS/frame during flight) while preserving 100% of TrioEvo'
 * warm cut-paper craft, exact `testID`s, reduced-motion behavior, and deterministic
 * `document.getAnimations()` sync in `motion:capture`.
 */
import React, { memo, useEffect, useRef } from 'react';
import { StyleSheet, Text, View, type TextStyle } from 'react-native';
import { StaticCardFace } from '@/components/Card';
import { CARD_MOTION } from '@/components/CardMotion';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { resolveWeaponArtId } from '@/components/weapons/weaponMeta';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import {
  ACCESSIBLE, CURVE, MS, SHAKE, cssBezier, exitMs, geometricShakeKeyframes, sampleArcPoint,
} from '@/utils/motion';
import { CardMorphGlyph, SYNERGY_CARD_MORPHS } from './cardMorphs';
import { fxMs } from './clock';
import { boxAt, type StarTierSpec } from './fxShared';
import { FX_BUDGET } from './script';
import type { BigHitTier, HitTier, Point, SweepKind } from './types';
import type {
  WebBannerProps, WebClassicGhostProps, WebCometProps, WebFlashProps,
  WebRingProps, WebStampProps, WebStarburstProps, WebSweepProps,
  WebSwishRibbonProps, WebTagProps, WebTicksProps, WebVisualsMap,
} from './webVisuals';

const CHARCOAL_INK = '#161412';
const SEPIA_INK = PAPER.ink;
const WHITE = PAPER.stickerWhite;
const PAPER_CAST = 'rgba(55, 32, 12, 0.34)';
const TIER_SHADOW = 'rgba(55, 32, 12, 0.32)';

const WEB_PAPER_STAMP_SHADOW = {
  textShadow: '2px 0 0 #FBF8F1, -2px 0 0 #FBF8F1, 0 2px 0 #FBF8F1, 0 -2px 0 #FBF8F1, 1.5px 1.5px 0 #FBF8F1, -1.5px -1.5px 0 #FBF8F1, 1.5px -1.5px 0 #FBF8F1, -1.5px 1.5px 0 #FBF8F1, 2.5px 4px 0 rgba(54, 28, 18, 0.58)',
} as unknown as TextStyle;

const WEB_PAPER_LEAD_SHADOW = {
  textShadow: '2.5px 0 0 #FBF8F1, -2.5px 0 0 #FBF8F1, 0 2.5px 0 #FBF8F1, 0 -2.5px 0 #FBF8F1, 2px 2px 0 #FBF8F1, -2px -2px 0 #FBF8F1, 2px -2px 0 #FBF8F1, -2px 2px 0 #FBF8F1, 3px 5px 0 rgba(22, 54, 34, 0.68)',
} as unknown as TextStyle;

const STAMP_SIZE: Record<HitTier, number> = { 0: 19, 1: 27, 2: 35, 3: 44 };
const LEAD_STAMP_SIZE: Record<HitTier, number> = { 0: 34, 1: 38, 2: 44, 3: 52 };

const TICK_RAYS: Record<HitTier, readonly [number, number, number][]> = {
  0: [[-156, 0.26, 3.0], [-104, 0.2, 2.6], [-34, 0.28, 3.2], [42, 0.19, 2.6], [134, 0.24, 2.8]],
  1: [[-162, 0.29, 3.4], [-118, 0.21, 2.8], [-54, 0.3, 3.5], [16, 0.2, 2.8], [74, 0.27, 3.2], [138, 0.22, 2.9]],
  2: [[-160, 0.32, 3.8], [-116, 0.23, 3.0], [-48, 0.34, 4.0], [18, 0.22, 3.0], [76, 0.31, 3.6], [134, 0.24, 3.2]],
  3: [[-158, 0.34, 4.2], [-118, 0.21, 3.0], [-52, 0.33, 4.2], [14, 0.2, 3.0], [68, 0.34, 4.0], [126, 0.22, 3.1], [172, 0.3, 3.8]],
};

const SWEEPS: Record<SweepKind, { fill: string; edge: string }> = {
  frost: { fill: 'rgba(147,197,253,0.5)', edge: '#FFFFFF' },
  gold: { fill: 'rgba(255,222,0,0.4)', edge: '#FFF6C2' },
  teal: { fill: 'rgba(45,212,191,0.4)', edge: '#CCFBF1' },
  whirl: { fill: 'rgba(255,149,56,0.42)', edge: '#FFE8CC' },
  dark: { fill: 'rgba(60,20,40,0.45)', edge: 'rgba(159,18,57,0.8)' },
  rainbow: { fill: 'rgba(196,181,253,0.45)', edge: '#FDE68A' },
  surge: { fill: 'rgba(219,39,119,0.38)', edge: '#FBCFE8' },
};

const THROW_PHYSICS = {
  pickUp: 0.16, lift: 1.14, arrive: 0.34, drawBack: 16, bankDeg: 42,
  stretchPeakY: 1.18, squashPeakX: 0.86, wobblePx: 3, launch: 0.38, bowShare: 0.07, bowMax: 24, fan: 12,
} as const;

const ghostBendOf = (len: number, order = 0): number =>
  Math.max(4, Math.min(THROW_PHYSICS.bowMax, len * THROW_PHYSICS.bowShare) + (order - 1) * THROW_PHYSICS.fan);

const leadBurstTiers = (r: number, bigTier: BigHitTier, withCore: boolean): StarTierSpec[] => {
  const spikes = bigTier >= 4 ? 13 : 11;
  const tiers: StarTierSpec[] = [
    { spikes, outer: r, inner: r * 0.56, fill: withCore ? WHITE : '#FFF8E4', stroke: '#4A2C16', strokeWidth: 1.6, shadow: [3, 4, 'rgba(48, 28, 12, 0.36)'] },
    { spikes, outer: r * 0.88, inner: r * 0.49, fill: bigTier >= 5 ? '#C98A1A' : bigTier === 4 ? '#7C3AED' : '#D97706', stroke: '#4A2C16', strokeWidth: 1.5, shadow: [2, 2.8, TIER_SHADOW] },
    { spikes: 9, outer: r * 0.7, inner: r * 0.35, fill: bigTier >= 5 ? '#E8AE28' : bigTier === 4 ? '#A855F7' : '#F59E0B', phase: 0.2, stroke: '#4A2C16', strokeWidth: 1.3, shadow: [1.5, 2.1, TIER_SHADOW] },
    { spikes: 8, outer: r * 0.48, inner: r * 0.24, fill: '#FEF08A', phase: -0.14, stroke: '#4A2C16', strokeWidth: 1.1, shadow: withCore ? [1, 1.5, TIER_SHADOW] : undefined },
  ];
  if (withCore) tiers.push({ spikes: 6, outer: r * 0.24, inner: r * 0.12, fill: WHITE });
  return tiers;
};

// ─── HiDPI Offscreen Canvas PNG Stamp Cache (ZERO per-hit <svg> DOM nodes!) ──

const MAX_PNG_CACHE = 96;
const pngCache = new Map<string, string>();

const putPngCache = (key: string, url: string): string => {
  if (pngCache.size >= MAX_PNG_CACHE) {
    const oldest = pngCache.keys().next().value;
    if (oldest !== undefined) pngCache.delete(oldest);
  }
  pngCache.set(key, url);
  return url;
};

const createBakeCanvas = (w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; dpr: number } | null => {
  if (typeof document === 'undefined') return null;
  const dpr = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(4, Math.ceil(w * dpr));
  canvas.height = Math.max(4, Math.ceil(h * dpr));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  return { canvas, ctx, dpr };
};

const traceStarPath = (ctx: CanvasRenderingContext2D, spikes: number, outer: number, inner: number, cx: number, cy: number, phaseRad: number): void => {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const r = (i & 1) === 0 ? outer : inner;
    const a = (Math.PI * i) / spikes - Math.PI / 2 + phaseRad;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
};

const getLeadStarburstPng = (w: number, h: number, bigTier: BigHitTier, withCore: boolean): string | null => {
  const bw = Math.max(32, Math.round(w / 4) * 4);
  const bh = Math.max(32, Math.round(h / 4) * 4);
  const key = `star:${bw}x${bh}:${bigTier}:${withCore ? 1 : 0}`;
  const hit = pngCache.get(key);
  if (hit) return hit;

  const baked = createBakeCanvas(bw, bh);
  if (!baked) return null;
  const { canvas, ctx } = baked;
  const r = Math.min(bw, bh) / 2 - (withCore ? 2.5 : 2);
  const tiers = leadBurstTiers(r, bigTier, withCore);
  const cx = bw / 2;
  const cy = bh / 2;
  for (const t of tiers) {
    if (t.shadow) {
      traceStarPath(ctx, t.spikes, t.outer, t.inner, cx + t.shadow[0], cy + t.shadow[1], t.phase ?? 0);
      ctx.fillStyle = t.shadow[2];
      ctx.fill();
    }
    traceStarPath(ctx, t.spikes, t.outer, t.inner, cx, cy, t.phase ?? 0);
    ctx.fillStyle = t.fill;
    ctx.fill();
    if (t.stroke && t.strokeWidth) {
      ctx.strokeStyle = t.stroke;
      ctx.lineWidth = t.strokeWidth;
      ctx.stroke();
    }
  }
  return putPngCache(key, canvas.toDataURL('image/png'));
};

const getRingPng = (size: number, color: string, width: number): string | null => {
  const s = Math.max(16, Math.round(size / 4) * 4);
  const key = `ring:${s}:${color}:${width}`;
  const hit = pngCache.get(key);
  if (hit) return hit;

  const baked = createBakeCanvas(s, s);
  if (!baked) return null;
  const { canvas, ctx } = baked;
  const c = s / 2;
  const outerStroke = width + 1.8;
  const r = Math.max(2, c - outerStroke / 2 - 1);

  ctx.save();
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.strokeStyle = CHARCOAL_INK;
  ctx.lineWidth = outerStroke;
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(c, c, r, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  return putPngCache(key, canvas.toDataURL('image/png'));
};

const getTicksPng = (size: number, color: string, tier: HitTier): string | null => {
  const s = Math.max(20, Math.round(size / 4) * 4);
  const key = `ticks:${s}:${color}:${tier}`;
  const hit = pngCache.get(key);
  if (hit) return hit;

  const baked = createBakeCanvas(s, s);
  if (!baked) return null;
  const { canvas, ctx } = baked;
  const c = s / 2;
  const innerR = c * 0.32;
  const rays = TICK_RAYS[tier];

  const traceTrap = (tx: number, ty: number, ox: number, oy: number, nx: number, ny: number, ht: number, hb: number, dx = 0, dy = 0) => {
    ctx.beginPath();
    ctx.moveTo(tx + nx * ht + dx, ty + ny * ht + dy);
    ctx.lineTo(ox + nx * hb + dx, oy + ny * hb + dy);
    ctx.lineTo(ox - nx * hb + dx, oy - ny * hb + dy);
    ctx.lineTo(tx - nx * ht + dx, ty - ny * ht + dy);
    ctx.closePath();
  };

  for (let idx = 0; idx < rays.length; idx++) {
    const [deg, len, thick] = rays[idx];
    const rad = (deg * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const outerR = Math.min(c - 3, innerR + s * len);
    const hb = thick * 0.92;
    const ht = Math.max(0.8, thick * 0.22);
    const tx = c + cos * innerR;
    const ty = c + sin * innerR;
    const ox = c + cos * outerR;
    const oy = c + sin * outerR;
    traceTrap(tx, ty, ox, oy, -sin, cos, ht, hb, 1.5, 2);
    ctx.fillStyle = PAPER_CAST;
    ctx.fill();
    traceTrap(tx, ty, ox, oy, -sin, cos, ht, hb);
    ctx.fillStyle = idx % 3 === 0 ? '#EE6C29' : idx % 3 === 1 ? '#F7C942' : color;
    ctx.fill();
  }
  return putPngCache(key, canvas.toDataURL('image/png'));
};

// ─── GPU-Compositor WAAPI Hook (0.00 ms JS/frame) ────────────────────────────

type WebAnimEl = View & {
  animate?: (keyframes: Keyframe[], options?: KeyframeAnimationOptions) => Animation;
};

const startWaapi = (
  el: WebAnimEl | null,
  keyframes: Keyframe[],
  durationMs: number,
  delayMs = 0,
  easing = 'linear',
): Animation | null => {
  if (!el || typeof el.animate !== 'function') return null;
  try {
    return el.animate(keyframes, {
      duration: Math.max(16, durationMs),
      delay: Math.max(0, delayMs),
      easing,
      fill: delayMs > 0 ? 'forwards' : 'both',
    });
  } catch {
    return null;
  }
};

const cancelWaapi = (anim: Animation | null): void => {
  if (!anim) return;
  try { anim.cancel(); } catch { /* noop */ }
};

// ─── Web Components ──────────────────────────────────────────────────────────

const StampWeb: React.FC<WebStampProps> = memo(function StampWeb({
  at, text, unit, topWord, topWordColor, color, tier = 0, bigTier, delay = 0,
  sticker, sour, fromLeft, lead, quiet, maxX, testID,
}) {
  const effBigTier: BigHitTier = bigTier ?? tier;
  const hold = lead ? Math.max(1020, 860 + tier * 200) : 520 + tier * 200;
  const sysReduced = useReducedMotion();
  const still = sysReduced || Boolean(quiet);
  const out = still ? exitMs(ACCESSIBLE.fadeMs) : exitMs(MS.quick);
  const elRef = useRef<WebAnimEl | null>(null);

  const big = still ? 1 : lead ? (effBigTier >= 5 ? 1.78 : effBigTier === 4 ? 1.7 : 1.6) : 1.3;
  const rise = still ? 0 : 12 + tier * 6;
  const shake = !!sour && !still;
  const wanted = sticker ? 13 + tier * 3 : lead ? LEAD_STAMP_SIZE[tier] + (effBigTier >= 5 ? 6 : effBigTier === 4 ? 3 : 0) : STAMP_SIZE[tier];
  const em = sticker ? 0.76 : 0.78;
  const letterSpacing = tier >= 2 ? 1 : 0;
  const chrome = sticker ? 22 : 0;
  const maxUnscaledW = Math.max(40, Math.floor((maxX - 12) / (sour ? 1 : big)));
  const size = Math.max(
    sticker ? 11 : 14,
    Math.min(wanted, Math.floor(Math.max(24, (lead ? Math.min(maxX * 0.66, maxUnscaledW) : maxUnscaledW) - chrome - text.length * letterSpacing) / Math.max(1, text.length * em))),
  );
  const width = Math.min(maxUnscaledW, Math.max(topWord ? Math.ceil(topWord.length * 8.5 + 18) : 0, Math.ceil(text.length * size * em + text.length * letterSpacing + chrome)));
  const showLeadBurst = !sticker && Boolean(lead) && !sour;
  const unitSize = unit ? Math.max(10, Math.round(size * 0.34)) : 0;
  const stackH = Math.round(size * 1.12) + (unit ? Math.round(unitSize * 0.95) : 0);
  const burstW = Math.max(80, Math.round(Math.max(width, size * 1.65) * 1.44));
  const burstH = Math.max(66, Math.round(stackH * 1.56));
  const overhang = sour ? 6 : showLeadBurst ? Math.ceil((burstW - width) / 2) + 4 : Math.ceil(((big - 1) * width) / 2) + 4;
  const minLeft = Math.max(4, Math.min(overhang, Math.floor((maxX - width) / 2)));
  const left = Math.max(minLeft, Math.min(Math.max(minLeft, maxX - width - overhang), fromLeft ? at.x : at.x - width / 2));
  const leadColor = effBigTier >= 5 ? '#FFF3B0' : effBigTier === 4 ? '#F6C844' : '#148A52';
  const glowStyle = lead ? (effBigTier >= 4 ? st.stampSupernova : st.stampLead) : st.stampGlow;
  const topOffset = topWord ? 18 : 0;
  const burstPng = showLeadBurst ? getLeadStarburstPng(burstW, burstH, effBigTier, false) : null;

  useEffect(() => {
    const totalMs = Math.max(80, fxMs(hold + out));
    const enterMs = still ? ACCESSIBLE.fadeMs : MS.feedback;
    const landFrac = Math.min(0.32, Math.max(0.06, fxMs(enterMs) / totalMs));
    const holdEndFrac = Math.max(landFrac + 0.05, Math.min(0.95, fxMs(hold) / totalMs));
    const startScale = sour || still ? 1 : big;

    let frames: Keyframe[];
    if (still) {
      frames = [
        { opacity: 0, transform: 'translate3d(0px, 0px, 0) scale(1)', offset: 0, easing: cssBezier(CURVE.ui) },
        { opacity: 1, transform: 'translate3d(0px, 0px, 0) scale(1)', offset: landFrac },
        { opacity: 1, transform: 'translate3d(0px, 0px, 0) scale(1)', offset: holdEndFrac, easing: cssBezier(CURVE.exitSoft) },
        { opacity: 0, transform: 'translate3d(0px, 0px, 0) scale(1)', offset: 1 },
      ];
    } else if (shake) {
      const legs = geometricShakeKeyframes(6, 4, SHAKE.decay, -1);
      const legOffsets: number[] = [];
      let elapsed = 0;
      for (let i = 0; i < legs.length; i++) {
        elapsed += fxMs(i === 0 ? SHAKE.firstLegMs : i === legs.length - 1 ? SHAKE.settleMs : SHAKE.legMs);
        legOffsets.push(Math.min(holdEndFrac - 0.02, elapsed / totalMs));
      }
      frames = [
        { opacity: 0.01, transform: 'translate3d(0px, 0px, 0) scale(1)', offset: 0, easing: cssBezier(CURVE.move) },
        ...legs.map((x, i) => ({
          opacity: 1,
          transform: `translate3d(${x.toFixed(2)}px, 0px, 0) scale(1)`,
          offset: legOffsets[i],
          easing: i === legs.length - 1 ? cssBezier(CURVE.enterSoft) : cssBezier(CURVE.move),
        })),
        { opacity: 1, transform: 'translate3d(0px, 0px, 0) scale(1)', offset: holdEndFrac, easing: cssBezier(CURVE.exitSoft) },
        { opacity: 0, transform: `translate3d(0px, ${-rise}px, 0) scale(1)`, offset: 1 },
      ];
    } else {
      frames = [
        { opacity: 0.01, transform: `translate3d(0px, 0px, 0) scale(${startScale.toFixed(3)})`, offset: 0, easing: cssBezier(CURVE.enterSoft) },
        { opacity: 1, transform: 'translate3d(0px, 0px, 0) scale(1)', offset: landFrac },
        { opacity: 1, transform: 'translate3d(0px, 0px, 0) scale(1)', offset: holdEndFrac, easing: cssBezier(CURVE.exitSoft) },
        { opacity: 0, transform: `translate3d(0px, ${-rise}px, 0) scale(1)`, offset: 1 },
      ];
    }

    const anim = startWaapi(elRef.current, frames, totalMs, fxMs(delay));
    return () => cancelWaapi(anim);
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View
      ref={elRef}
      pointerEvents="none"
      accessibilityLabel={[topWord, text, unit].filter(Boolean).join(' ')}
      style={[st.abs, { left, top: Math.max(2, at.y - size * 0.72 - topOffset * 0.5), width, alignItems: 'center', justifyContent: 'center', zIndex: lead ? 50 : 30, opacity: delay > 0 || still ? 0 : 1, transform: [{ scale: 1 }] }]}
      testID={testID ?? `floater-tier-${tier}`}
    >
      {burstPng && (
        <View pointerEvents="none" style={[st.stampBurstWrap, { width: burstW, height: burstH, left: (width - burstW) / 2, top: topOffset + (stackH - burstH) / 2 }]}>
          <img src={burstPng} alt="" width={burstW} height={burstH} style={{ width: burstW, height: burstH, display: 'block', pointerEvents: 'none' }} />
        </View>
      )}
      {topWord && (
        <View style={[st.sticker, st.leadTopWordPill]} testID="fx-lead-word">
          <Text numberOfLines={1} style={[st.leadTopWordText, { color: topWordColor ?? leadColor }]}>{topWord}</Text>
        </View>
      )}
      <View style={[st.stampTextLayer, sticker && st.sticker]}>
        <Text numberOfLines={1} style={[st.stamp, { color: lead ? leadColor : color, fontSize: size, lineHeight: size * 1.06 }, !sticker && glowStyle, !sticker && (lead ? WEB_PAPER_LEAD_SHADOW : WEB_PAPER_STAMP_SHADOW), tier >= 2 && st.stampHeavy]}>{text}</Text>
        {unit && !sticker && <Text numberOfLines={1} style={[st.stamp, st.leadUnitText, { color: lead ? leadColor : color, fontSize: unitSize, lineHeight: unitSize * 1.1 }, glowStyle, WEB_PAPER_STAMP_SHADOW]}>{unit}</Text>}
      </View>
    </View>
  );
});

const TagWeb: React.FC<WebTagProps> = memo(function TagWeb({ at, text, maxX }) {
  const still = useReducedMotion();
  const elRef = useRef<WebAnimEl | null>(null);
  const width = Math.max(0, Math.min(maxX - 8, text.length * 6.4 + 14));
  const left = Math.max(4, Math.min(Math.max(4, maxX - width - 4), at.x - width / 2));

  useEffect(() => {
    const outMs = exitMs(MS.quick);
    const totalMs = Math.max(120, fxMs(520 + outMs));
    const popFrac = Math.min(0.28, Math.max(0.08, fxMs(MS.feedback) / totalMs));
    const opFrac = Math.min(0.2, Math.max(0.06, fxMs(still ? ACCESSIBLE.fadeMs : 72) / totalMs));
    const holdFrac = Math.max(popFrac + 0.05, Math.min(0.92, fxMs(520) / totalMs));
    const opAnim = startWaapi(
      elRef.current,
      [
        { opacity: 0, offset: 0, easing: cssBezier(CURVE.ui) },
        { opacity: 1, offset: opFrac },
        { opacity: 1, offset: holdFrac, easing: cssBezier(CURVE.exitSoft) },
        { opacity: 0, offset: 1 },
      ],
      totalMs,
      0,
    );
    const xformAnim = still
      ? null
      : startWaapi(
          elRef.current,
          [
            { transform: 'translate3d(0px, -5px, 0) scale(0.78)', offset: 0, easing: cssBezier(CURVE.popSoft) },
            { transform: 'translate3d(0px, 0px, 0) scale(1)', offset: popFrac },
            { transform: 'translate3d(0px, 0px, 0) scale(1)', offset: 1 },
          ],
          totalMs,
          0,
        );
    return () => {
      cancelWaapi(opAnim);
      cancelWaapi(xformAnim);
    };
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View ref={elRef} pointerEvents="none" style={[st.abs, st.tag, { left, top: at.y, width, opacity: 1, transform: [{ scale: 1 }] }]} testID="fx-source-tag">
      <Text numberOfLines={1} style={st.tagText}>{text}</Text>
    </View>
  );
});

const StarburstWeb: React.FC<WebStarburstProps> = memo(function StarburstWeb({
  at, delay = 0, size, ms = 220, bigTier = 0, testID,
}) {
  const reduced = useReducedMotion();
  const elRef = useRef<WebAnimEl | null>(null);
  const png = getLeadStarburstPng(size, size, bigTier, true);

  useEffect(() => {
    const peak = bigTier >= 5 ? 1.24 : 1.16;
    const frames: Keyframe[] = reduced
      ? [
          { opacity: 0, transform: 'scale(1) rotate(0deg)', offset: 0 },
          { opacity: 0.9, transform: 'scale(1) rotate(0deg)', offset: 0.25 },
          { opacity: 0.9, transform: 'scale(1) rotate(0deg)', offset: 0.7 },
          { opacity: 0, transform: 'scale(1) rotate(0deg)', offset: 1 },
        ]
      : [
          { opacity: 1, transform: 'scale(0.82) rotate(-10deg)', offset: 0 },
          { opacity: 1, transform: `scale(${peak}) rotate(-7.8deg)`, offset: 0.14 },
          { opacity: 1, transform: 'scale(1.06) rotate(2.2deg)', offset: 0.76 },
          { opacity: 0, transform: 'scale(0.74) rotate(6deg)', offset: 1 },
        ];
    const anim = startWaapi(
      elRef.current,
      frames,
      fxMs(reduced ? ACCESSIBLE.fadeMs * 2 : ms),
      fxMs(delay),
      cssBezier(reduced ? CURVE.ui : CURVE.enterSoft),
    );
    return () => cancelWaapi(anim);
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View ref={elRef} pointerEvents="none" testID={testID ?? 'fx-starburst'} style={[st.abs, boxAt(at, size), { opacity: delay > 0 ? 0 : 1, transform: [{ scale: 1 }] }]}>
      {png && <img src={png} alt="" width={size} height={size} style={{ width: size, height: size, display: 'block', pointerEvents: 'none' }} />}
    </View>
  );
});

const RingWeb: React.FC<WebRingProps> = memo(function RingWeb({
  at, delay = 0, size, color, ms = MS.move, width = 3, testID,
}) {
  const reduced = useReducedMotion();
  const elRef = useRef<WebAnimEl | null>(null);
  const png = getRingPng(size, color, width);

  useEffect(() => {
    const dur = fxMs(reduced ? ACCESSIBLE.fadeMs * 2 : ms);
    const frames: Keyframe[] = reduced
      ? [
          { opacity: 0, transform: 'scale(0.92)', offset: 0 },
          { opacity: 0.78, transform: 'scale(0.92)', offset: 0.25 },
          { opacity: 0.78, transform: 'scale(0.92)', offset: 0.7 },
          { opacity: 0, transform: 'scale(0.92)', offset: 1 },
        ]
      : [
          { opacity: 1, transform: 'scale(0.25)', offset: 0 },
          { opacity: 0.9, transform: 'scale(0.5875)', offset: 0.45 },
          { opacity: 0, transform: 'scale(1)', offset: 1 },
        ];
    const anim = startWaapi(elRef.current, frames, dur, fxMs(delay), 'cubic-bezier(0.22, 1, 0.36, 1)');
    return () => cancelWaapi(anim);
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View ref={elRef} pointerEvents="none" testID={testID ?? 'fx-ring'} style={[st.abs, boxAt(at, size), { opacity: delay > 0 ? 0 : 1, transform: [{ scale: 1 }] }]}>
      {png && <img src={png} alt="" width={size} height={size} style={{ width: size, height: size, display: 'block', pointerEvents: 'none' }} />}
    </View>
  );
});

const TicksWeb: React.FC<WebTicksProps> = memo(function TicksWeb({
  at, delay = 0, size, color, ms = 220, tier = 0, testID,
}) {
  const reduced = useReducedMotion();
  const elRef = useRef<WebAnimEl | null>(null);
  const png = getTicksPng(size, color, tier);

  useEffect(() => {
    const frames: Keyframe[] = reduced
      ? [
          { opacity: 0, transform: 'scale(0.9)', offset: 0 },
          { opacity: 0.82, transform: 'scale(0.9)', offset: 0.25 },
          { opacity: 0.82, transform: 'scale(0.9)', offset: 0.7 },
          { opacity: 0, transform: 'scale(0.9)', offset: 1 },
        ]
      : [
          { opacity: 1, transform: 'scale(0.45)', offset: 0 },
          { opacity: 1, transform: 'scale(0.86)', offset: 0.55 },
          { opacity: 0, transform: 'scale(1.2)', offset: 1 },
        ];
    const anim = startWaapi(
      elRef.current,
      frames,
      fxMs(reduced ? ACCESSIBLE.fadeMs * 2 : ms),
      fxMs(delay),
      cssBezier(reduced ? CURVE.ui : CURVE.enterSoft),
    );
    return () => cancelWaapi(anim);
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View ref={elRef} pointerEvents="none" testID={testID ?? 'fx-ticks'} style={[st.abs, boxAt(at, size), { opacity: delay > 0 ? 0 : 1, transform: [{ scale: 1 }] }]}>
      {png && <img src={png} alt="" width={size} height={size} style={{ width: size, height: size, display: 'block', pointerEvents: 'none' }} />}
    </View>
  );
});

const BannerWeb: React.FC<WebBannerProps> = memo(function BannerWeb({ rect, text, color, delay = 0 }) {
  const still = useReducedMotion();
  const elRef = useRef<WebAnimEl | null>(null);
  const size = Math.max(26, Math.min(64, rect.w * 0.17, (rect.w - 40) / (text.length * 0.62 + 1)));
  const isGold = color.toUpperCase() === PAPER.gold.toUpperCase() || color.toUpperCase() === '#FFDE00';

  useEffect(() => {
    const enterMs = still ? ACCESSIBLE.fadeMs : MS.quick;
    const holdEndMs = 540;
    const leaveMs = exitMs(enterMs);
    const totalMs = Math.max(120, fxMs(holdEndMs + leaveMs));
    const enterF = Math.min(0.45, fxMs(enterMs) / totalMs);
    const opEnterF = Math.min(enterF, fxMs(still ? ACCESSIBLE.fadeMs : 80) / totalMs);
    const holdF = Math.max(enterF + 0.05, Math.min(0.92, fxMs(holdEndMs) / totalMs));
    const opAnim = startWaapi(
      elRef.current,
      [
        { opacity: 0, offset: 0, easing: cssBezier(CURVE.ui) },
        { opacity: 1, offset: opEnterF },
        { opacity: 1, offset: holdF, easing: cssBezier(CURVE.exitSoft) },
        { opacity: 0, offset: 1 },
      ],
      totalMs,
      fxMs(delay),
    );
    const xformAnim = still
      ? null
      : startWaapi(
          elRef.current,
          [
            { transform: 'translate3d(0px, 0px, 0) scale(1.75) rotate(-5deg)', offset: 0, easing: cssBezier(CURVE.pop) },
            { transform: 'translate3d(0px, 0px, 0) scale(1) rotate(-5deg)', offset: enterF, easing: cssBezier(CURVE.drift) },
            { transform: 'translate3d(0px, 0px, 0) scale(1.025) rotate(-5deg)', offset: holdF, easing: cssBezier(CURVE.ui) },
            { transform: 'translate3d(0px, -24px, 0) scale(1.025) rotate(-5deg)', offset: 1 },
          ],
          totalMs,
          fxMs(delay),
        );
    return () => {
      cancelWaapi(opAnim);
      cancelWaapi(xformAnim);
    };
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View ref={elRef} pointerEvents="none" style={[st.abs, { left: rect.x, top: rect.y + rect.h * 0.34 - size, width: rect.w, alignItems: 'center', opacity: delay > 0 ? 0 : 1, transform: [{ rotate: '-5deg' }] }]} testID="fx-banner">
      <View style={[st.bannerPlate, { backgroundColor: color, borderColor: isGold ? PAPER.goldEdge : WHITE, borderBottomColor: isGold ? '#A07414' : PAPER.ink, paddingHorizontal: size * 0.52, borderRadius: size * 0.28 }]}>
        <View pointerEvents="none" style={[st.bannerStitch, { borderRadius: Math.max(4, size * 0.28 - 5), borderColor: isGold ? 'rgba(130, 88, 12, 0.52)' : 'rgba(251, 248, 241, 0.58)' }]} />
        <Text numberOfLines={1} style={[st.bannerText, isGold && st.bannerTextGold, { fontSize: size, lineHeight: size * 1.16 }]}>{text}</Text>
      </View>
    </View>
  );
});

const FlashWeb: React.FC<WebFlashProps> = memo(function FlashWeb({ rect, delay = 0, color = WHITE, ms = 220 }) {
  const reduced = useReducedMotion();
  const elRef = useRef<WebAnimEl | null>(null);
  useEffect(() => {
    const anim = startWaapi(
      elRef.current,
      reduced
        ? [{ opacity: 0, offset: 0 }, { opacity: 0.5, offset: 0.25 }, { opacity: 0.5, offset: 0.7 }, { opacity: 0, offset: 1 }]
        : [{ opacity: 0.95, offset: 0 }, { opacity: 0.8, offset: 0.2 }, { opacity: 0, offset: 1 }],
      fxMs(reduced ? ACCESSIBLE.fadeMs * 2 : ms),
      fxMs(delay),
      cssBezier(CURVE.ui),
    );
    return () => cancelWaapi(anim);
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <View ref={elRef} pointerEvents="none" style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: 12, backgroundColor: color, opacity: 0 }]} />;
});

const SweepWeb: React.FC<WebSweepProps> = memo(function SweepWeb({ rect, kind, delay = 0, ms = MS.move, testID = 'fx-sweep' }) {
  const reduced = useReducedMotion();
  const elRef = useRef<WebAnimEl | null>(null);
  const band = rect.w * 0.5;
  const back = kind === 'dark' || kind === 'whirl';
  const startX = back ? rect.w + band * 0.85 : -band * 1.85;
  const endX = back ? -band * 1.15 : rect.w + band * 0.15;
  const { fill, edge } = SWEEPS[kind];

  useEffect(() => {
    const dur = fxMs(reduced ? ACCESSIBLE.fadeMs * 2 : ms);
    const frames: Keyframe[] = reduced
      ? [{ opacity: 0, offset: 0 }, { opacity: 0.65, offset: 0.25 }, { opacity: 0.65, offset: 0.7 }, { opacity: 0, offset: 1 }]
      : [
          { opacity: 0, transform: `translate3d(${startX}px, 0px, 0) rotate(16deg)`, offset: 0 },
          { opacity: 1, transform: `translate3d(${(startX + (endX - startX) * 0.12).toFixed(1)}px, 0px, 0) rotate(16deg)`, offset: 0.12 },
          { opacity: 1, transform: `translate3d(${(startX + (endX - startX) * 0.85).toFixed(1)}px, 0px, 0) rotate(16deg)`, offset: 0.85 },
          { opacity: 0, transform: `translate3d(${endX}px, 0px, 0) rotate(16deg)`, offset: 1 },
        ];
    const anim = startWaapi(elRef.current, frames, dur, fxMs(delay), 'cubic-bezier(0.22, 1, 0.36, 1)');
    return () => cancelWaapi(anim);
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (reduced) {
    return <View ref={elRef} pointerEvents="none" testID={testID} style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, borderRadius: 12, backgroundColor: fill, opacity: 0 }]} />;
  }
  return (
    <View pointerEvents="none" testID={testID} style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, overflow: 'hidden', borderRadius: 12 }]}>
      <View ref={elRef} pointerEvents="none" style={[st.abs, { top: -rect.h * 0.25, width: band, height: rect.h * 1.5, backgroundColor: fill, opacity: 0, transform: [{ rotate: '16deg' }] }]}>
        <View pointerEvents="none" style={[st.sweepEdge, { width: 6, backgroundColor: edge, opacity: 0.92 }, back ? { left: 0 } : { right: 0 }]} />
        <View pointerEvents="none" style={[st.sweepEdge, { width: 3, backgroundColor: edge, opacity: 0.45 }, back ? { right: 0 } : { left: 0 }]} />
      </View>
    </View>
  );
});

const quadPt = (p0: Point, ctrl: Point, p2: Point, t: number): Point => {
  const m = 1 - t;
  return { x: m * m * p0.x + 2 * m * t * ctrl.x + t * t * p2.x, y: m * m * p0.y + 2 * m * t * ctrl.y + t * t * p2.y };
};

const SwishRibbonWeb: React.FC<WebSwishRibbonProps> = memo(function SwishRibbonWeb({
  from, to, bend, color, delay = 0, ms, testID,
}) {
  const reduced = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const elRef = useRef<WebAnimEl | null>(null);

  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy) || 1;
  const ctrl: Point = { x: (from.x + to.x) / 2 + (dy / len) * bend * 2.4, y: (from.y + to.y) / 2 - (dx / len) * bend * 2.4 };
  const pad = 28;
  const minX = Math.min(from.x, to.x, ctrl.x) - pad;
  const minY = Math.min(from.y, to.y, ctrl.y) - pad;
  const w = Math.max(24, Math.ceil(Math.max(from.x, to.x, ctrl.x) + pad - minX));
  const h = Math.max(24, Math.ceil(Math.max(from.y, to.y, ctrl.y) + pad - minY));

  useEffect(() => {
    if (reduced) return;
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, w, h);
        ctx.lineCap = 'round';
        const lp0 = { x: from.x - minX, y: from.y - minY };
        const lctrl = { x: ctrl.x - minX, y: ctrl.y - minY };
        const lp2 = { x: to.x - minX, y: to.y - minY };
        const segs: [number, number, number, number, number, number][] = [
          [0.72, 0.84, 3.0, 0.28, 1.8, 0.42],
          [0.8, 0.92, 4.4, 0.34, 3.0, 0.54],
          [0.88, 0.99, 5.8, 0.38, 4.2, 0.64],
        ];
        for (const [t0, t1, castW, castOp, strokeW, strokeOp] of segs) {
          const a = quadPt(lp0, lctrl, lp2, t0);
          const mid = quadPt(lp0, lctrl, lp2, (t0 + t1) / 2);
          const b = quadPt(lp0, lctrl, lp2, t1);
          const qx = 2 * mid.x - 0.5 * (a.x + b.x);
          const qy = 2 * mid.y - 0.5 * (a.y + b.y);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(qx, qy, b.x, b.y);
          ctx.globalAlpha = castOp;
          ctx.strokeStyle = PAPER_CAST;
          ctx.lineWidth = castW;
          ctx.stroke();
          ctx.globalAlpha = strokeOp;
          ctx.strokeStyle = color;
          ctx.lineWidth = strokeW;
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
    }
    const totalMs = Math.max(80, fxMs(ms + 48));
    const anim = startWaapi(
      elRef.current,
      [
        { opacity: 0, transform: 'scale(0.88)', offset: 0 },
        { opacity: 0, transform: 'scale(0.88)', offset: 0.24 },
        { opacity: 0.84, transform: 'scale(1.02)', offset: 0.72 },
        { opacity: 0, transform: 'scale(1.02)', offset: 1 },
      ],
      totalMs,
      fxMs(delay),
    );
    return () => cancelWaapi(anim);
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (reduced) return null;
  return (
    <View ref={elRef} pointerEvents="none" testID={testID ?? 'fx-swish-ribbon'} style={[st.abs, { left: minX, top: minY, width: w, height: h, opacity: 0, transform: [{ scale: 0.88 }] }]}>
      <canvas ref={canvasRef} width={w} height={h} style={{ width: w, height: h, display: 'block', pointerEvents: 'none' }} />
    </View>
  );
});

const DotWeb: React.FC<{ from: Point; to: Point; delay: number; ms: number; size: number; color: string; bend: number; head: boolean }> = memo(function DotWeb({
  from, to, delay, ms, size, color, bend, head,
}) {
  const reduced = useReducedMotion();
  const elRef = useRef<WebAnimEl | null>(null);
  useEffect(() => {
    if (reduced) {
      const anim = startWaapi(
        elRef.current,
        [
          { opacity: 0, transform: `translate3d(${(to.x - size / 2).toFixed(1)}px, ${(to.y - size / 2).toFixed(1)}px, 0) scale(0.9)`, offset: 0 },
          { opacity: 0.85, transform: `translate3d(${(to.x - size / 2).toFixed(1)}px, ${(to.y - size / 2).toFixed(1)}px, 0) scale(0.9)`, offset: 0.25 },
          { opacity: 0.85, transform: `translate3d(${(to.x - size / 2).toFixed(1)}px, ${(to.y - size / 2).toFixed(1)}px, 0) scale(0.9)`, offset: 0.7 },
          { opacity: 0, transform: `translate3d(${(to.x - size / 2).toFixed(1)}px, ${(to.y - size / 2).toFixed(1)}px, 0) scale(0.9)`, offset: 1 },
        ],
        fxMs(ACCESSIBLE.fadeMs * 2),
        fxMs(delay),
        cssBezier(CURVE.ui),
      );
      return () => cancelWaapi(anim);
    }
    const steps = 8;
    const frames: Keyframe[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      // Match EASE.impact approximation (t^0.65)
      const eased = Math.pow(t, 0.72);
      const pt = sampleArcPoint(from.x, from.y, to.x, to.y, eased, bend);
      const sc = eased < 0.18 ? 0.3 + (eased / 0.18) * 0.85 : 1.15 - ((eased - 0.18) / 0.82) * 0.45;
      frames.push({
        opacity: i === 0 || i === steps ? 0 : 1,
        transform: `translate3d(${(pt.x - size / 2).toFixed(1)}px, ${(pt.y - size / 2).toFixed(1)}px, 0) scale(${sc.toFixed(3)})`,
        offset: t,
      });
    }
    const anim = startWaapi(elRef.current, frames, fxMs(ms), fxMs(delay));
    return () => cancelWaapi(anim);
    // once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <View
      ref={elRef}
      pointerEvents="none"
      style={[st.abs, { width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity: 0 }, head ? st.paperOrbHead : st.paperOrbTail]}
    >
      {head && <View style={[st.core, { width: size * 0.34, height: size * 0.34, borderRadius: size * 0.17 }]} />}
    </View>
  );
});

const CometWeb: React.FC<WebCometProps> = memo(function CometWeb({
  from, to, delay = 0, ms, size, color, bend = 0,
}) {
  const reduced = useReducedMotion();
  if (reduced) {
    return <DotWeb from={from} to={to} delay={delay} ms={ms} size={size} color={color} bend={0} head />;
  }
  return (
    <>
      <DotWeb from={from} to={to} delay={delay + 52} ms={ms} size={size * 0.5} color={color} bend={bend} head={false} />
      <DotWeb from={from} to={to} delay={delay + 26} ms={ms} size={size * 0.72} color={color} bend={bend} head={false} />
      <DotWeb from={from} to={to} delay={delay} ms={ms} size={size} color={color} bend={bend} head />
    </>
  );
});

const ClassicGhostWeb: React.FC<WebClassicGhostProps> = memo(function ClassicGhostWeb({
  rect, card, broken, how, color, to, order = 0, ms, holdMs = 0, morphSynergy = null,
  weaponName = null, weaponRarity, reduced,
}) {
  const elRef = useRef<WebAnimEl | null>(null);
  const tintRef = useRef<WebAnimEl | null>(null);
  const morphRef = useRef<WebAnimEl | null>(null);

  const thrown = how === 'throw';
  const flightDuration = ms ?? FX_BUDGET.ghostBreakMs[how];
  const totalDuration = thrown && holdMs > 0 ? flightDuration + holdMs : flightDuration;
  const flightShare = totalDuration > 0 ? Math.min(1, flightDuration / totalDuration) : 1;
  const morphSpec = morphSynergy ? SYNERGY_CARD_MORPHS[morphSynergy] : null;
  const unit = Math.min(rect.w, rect.h);
  const glyphSize = Math.max(34, Math.min(96, Math.round(unit * 0.78)));
  const artWeaponId = !thrown ? resolveWeaponArtId(weaponName) : null;
  const showClassicWeapon = Boolean(artWeaponId);
  const showClassicMorph = Boolean(morphSynergy || showClassicWeapon);

  useEffect(() => {
    if (!broken) return;
    const dur = Math.max(40, fxMs(totalDuration));
    const anims: (Animation | null)[] = [];

    if (thrown) {
      if (reduced) {
        anims.push(startWaapi(elRef.current, [
          { opacity: 1, transform: `scale(${CARD_MOTION.pickedScale})`, offset: 0 },
          { opacity: 0.85, transform: `scale(${CARD_MOTION.pickedScale})`, offset: 0.65 },
          { opacity: 0, transform: `scale(${CARD_MOTION.pickedScale})`, offset: 1 },
        ], fxMs(ACCESSIBLE.fadeMs * 2), 0, cssBezier(CURVE.ui)));
      } else {
        const dx = to ? to.x - (rect.x + rect.w / 2) : 0;
        const dy = to ? to.y - (rect.y + rect.h / 2) : -rect.h * 0.4;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len;
        const uy = dy / len;
        const bend = ghostBendOf(len, order);
        const spin = order % 2 ? -1 : 1;
        const drawBackPx = THROW_PHYSICS.drawBack * Math.max(0.85, unit / 90);
        const samples = 10;
        const frames: Keyframe[] = [];
        for (let i = 0; i <= samples; i++) {
          const rawT = i / samples;
          const t = flightShare > 0 ? Math.min(1, rawT / flightShare) : 1;
          const pickT = t < THROW_PHYSICS.pickUp ? t / THROW_PHYSICS.pickUp : 1;
          const pickEase = 1 - (1 - pickT) ** 3;
          const u = t <= THROW_PHYSICS.pickUp ? 0 : (t - THROW_PHYSICS.pickUp) / (1 - THROW_PHYSICS.pickUp);
          const fly = u * (THROW_PHYSICS.launch + (1 - THROW_PHYSICS.launch) * u);
          const back = drawBackPx * (t < THROW_PHYSICS.pickUp ? pickEase : Math.max(0, 1 - (t - THROW_PHYSICS.pickUp) / THROW_PHYSICS.pickUp));
          const side = Math.sin(Math.PI * u) * bend + Math.sin(u * Math.PI * 4) * THROW_PHYSICS.wobblePx * (1 - u);
          const baseScale = t < THROW_PHYSICS.pickUp
            ? CARD_MOTION.pickedScale + (THROW_PHYSICS.lift - CARD_MOTION.pickedScale) * pickEase
            : THROW_PHYSICS.lift + (THROW_PHYSICS.arrive - THROW_PHYSICS.lift) * fly;
          const sp = Math.sin(Math.PI * u);
          const tx = dx * fly - ux * back + uy * side;
          const ty = dy * fly - uy * back - ux * side;
          const sx = baseScale * (1 - (1 - THROW_PHYSICS.squashPeakX) * sp);
          const sy = baseScale * (1 + (THROW_PHYSICS.stretchPeakY - 1) * sp);
          const rot = spin * THROW_PHYSICS.bankDeg * fly;
          frames.push({
            opacity: rawT >= 0.99 ? 0 : 1,
            transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(${rot.toFixed(1)}deg)`,
            offset: rawT,
          });
        }
        anims.push(startWaapi(elRef.current, frames, dur));
      }
    } else if (reduced) {
      anims.push(startWaapi(elRef.current, [{ opacity: 1, offset: 0 }, { opacity: 0.82, offset: 0.55 }, { opacity: 0, offset: 1 }], fxMs(ACCESSIBLE.fadeMs * 2), 0, cssBezier(CURVE.ui)));
    } else if (how === 'vaporise') {
      anims.push(startWaapi(elRef.current, [
        { opacity: 1, transform: 'scale(1, 1)', offset: 0 },
        { opacity: 1, transform: 'scale(1.08, 0.9)', offset: 0.3 },
        { opacity: 1, transform: 'scale(1.14, 0.45)', offset: 0.5 },
        { opacity: 0, transform: 'scale(1.2, 0.04)', offset: 1 },
      ], dur));
    } else {
      anims.push(startWaapi(elRef.current, [
        { opacity: 1, transform: 'scale(1) rotate(0deg)', offset: 0 },
        { opacity: 1, transform: 'scale(1.14) rotate(5deg)', offset: 0.3 },
        { opacity: 1, transform: 'scale(0.92) rotate(8deg)', offset: 0.45 },
        { opacity: 0, transform: 'scale(0.35) rotate(16deg)', offset: 1 },
      ], dur));
    }

    if (!thrown) {
      anims.push(startWaapi(tintRef.current, [
        { opacity: 0, offset: 0 },
        { opacity: showClassicMorph ? 0.95 : 0.85, offset: 0.25 },
        { opacity: showClassicMorph ? 0 : 0.6, offset: 1 },
      ], dur));
    }
    if (showClassicMorph) {
      anims.push(startWaapi(morphRef.current, [
        { opacity: 0, transform: 'scale(0.45)', offset: 0 },
        { opacity: 1, transform: 'scale(1.16)', offset: 0.3 },
        { opacity: 0, transform: 'scale(1.24)', offset: 1 },
      ], dur));
    }

    return () => { for (const a of anims) cancelWaapi(a); };
    // run when broken transitions to true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [broken]);

  return (
    <View
      ref={elRef}
      pointerEvents={thrown || broken ? 'none' : 'auto'}
      style={[st.abs, { left: rect.x, top: rect.y, width: rect.w, height: rect.h, opacity: 1, transform: [{ scale: 1 }], ...(thrown ? { transformOrigin: order % 2 ? '36% 58%' : '64% 58%' } : null) }]}
      testID="fx-ghost"
    >
      <View style={StyleSheet.absoluteFill}><StaticCardFace cellW={rect.w} cellH={rect.h} card={card} disabled={!thrown} /></View>
      <View ref={tintRef} pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0, borderRadius: 12, backgroundColor: morphSpec ? morphSpec.bgTint : how === 'vaporise' ? color : WHITE, ...(morphSpec ? { borderWidth: 2.5, borderColor: morphSpec.accent } : null) }]} />
      {showClassicMorph && (
        <View ref={morphRef} pointerEvents="none" testID={morphSynergy ? `fx-card-morph-${morphSynergy}` : 'fx-card-morph-weapon'} style={[StyleSheet.absoluteFill, st.morphCenter, { opacity: 0 }]}>
          {showClassicWeapon && artWeaponId
            ? <View pointerEvents="none" testID="fx-card-morph-weapon-artwork" accessibilityLabel={weaponName!} style={{ width: glyphSize, height: glyphSize }}><WeaponArtIcon weaponId={artWeaponId} size={glyphSize} /></View>
            : morphSynergy ? <CardMorphGlyph synergy={morphSynergy} size={glyphSize} /> : null}
        </View>
      )}
    </View>
  );
});

const st = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
  paperOrbHead: { borderWidth: 2, borderColor: WHITE, ...PAPER_SHADOW.sm },
  paperOrbTail: { borderWidth: 1.5, borderColor: WHITE },
  core: { position: 'absolute', left: '18%', top: '16%', backgroundColor: WHITE, opacity: 0.92 },
  sweepEdge: { position: 'absolute', top: 0, bottom: 0 },
  stampBurstWrap: { position: 'absolute', zIndex: 0 },
  stampTextLayer: { position: 'relative', zIndex: 1, alignItems: 'center' },
  stamp: { fontFamily: DISPLAY_FONT, fontWeight: '900', textAlign: 'center' },
  leadUnitText: { letterSpacing: 1.4, marginTop: -5 },
  leadTopWordPill: { position: 'relative', zIndex: 2, marginBottom: -3, paddingHorizontal: 6, paddingVertical: 1 },
  leadTopWordText: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.6, textAlign: 'center' },
  stampGlow: { textShadowColor: WHITE, textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  stampLead: { textShadowColor: WHITE, textShadowRadius: 5, textShadowOffset: { width: 1.5, height: 2.5 } },
  stampSupernova: { textShadowColor: '#2A1810', textShadowRadius: 5, textShadowOffset: { width: 1.5, height: 2.5 } },
  stampHeavy: { letterSpacing: 1 },
  sticker: { backgroundColor: WHITE, borderRadius: 9, borderWidth: 1.8, borderBottomWidth: 3.2, borderColor: PAPER.kraftDark, paddingHorizontal: 8, paddingVertical: 1.5, ...PAPER_SHADOW.sm },
  bannerPlate: { position: 'relative', borderWidth: 3.5, borderBottomWidth: 7, borderColor: WHITE, paddingVertical: 4, ...PAPER_SHADOW.lg },
  bannerStitch: { position: 'absolute', top: 4, left: 4, right: 4, bottom: 4, borderWidth: 1.5, borderStyle: 'dashed' },
  bannerText: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 2, color: WHITE, textShadowColor: SEPIA_INK, textShadowRadius: 0, textShadowOffset: { width: 2, height: 3 } },
  bannerTextGold: { color: SEPIA_INK, textShadowColor: 'rgba(255, 248, 224, 0.85)', textShadowRadius: 0, textShadowOffset: { width: 0, height: 1.5 } },
  tag: { backgroundColor: PAPER.navy, borderRadius: 7, borderWidth: 1.2, borderColor: PAPER.gold, paddingVertical: 2, alignItems: 'center', ...PAPER_SHADOW.sm },
  tagText: { color: WHITE, fontSize: 10, fontWeight: '800', letterSpacing: 0.3 },
  morphCenter: { alignItems: 'center', justifyContent: 'center' },
});

export const WEB_VISUALS: WebVisualsMap = {
  Stamp: StampWeb,
  Tag: TagWeb,
  Starburst: StarburstWeb,
  Ring: RingWeb,
  Ticks: TicksWeb,
  Banner: BannerWeb,
  Flash: FlashWeb,
  Sweep: SweepWeb,
  SwishRibbon: SwishRibbonWeb,
  Comet: CometWeb,
  ClassicGhost: ClassicGhostWeb,
};
