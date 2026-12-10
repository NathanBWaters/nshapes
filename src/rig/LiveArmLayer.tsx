import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { Defs, LinearGradient, Path, Stop, Svg } from 'react-native-svg';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import type { CharacterPalette, LiveArmSpec, LiveArmTipStyle, RigFillRef } from './types';

const AnimatedPath = Animated.createAnimatedComponent(Path);

/**
 * 22-float mutable UI-thread buffer describing BOTH live-deforming CUBIC Bezier noodle arms:
 *   Left arm  (side = -1, off = 0):
 *     [0]=sx, [1]=sy, [2]=c1x, [3]=c1y, [4]=c2x, [5]=c2y, [6]=hx, [7]=hy,
 *     [8]=pawOpen, [9]=outwardBlend, [10]=wristDeg
 *   Right arm (side = +1, off = 11):
 *     [11]=sx, [12]=sy, [13]=c1x, [14]=c1y, [15]=c2x, [16]=c2y, [17]=hx, [18]=hy,
 *     [19]=pawOpen, [20]=outwardBlend, [21]=wristDeg
 */
export const ARM_STRIDE = 11;
export const ARM_BUF_LEN = ARM_STRIDE * 2;

export function makeRestArmBuffer(spec: LiveArmSpec): number[] {
  const buf = new Array<number>(ARM_BUF_LEN).fill(0);
  writeArmKinematicsInto(buf, 0, -1, spec, 0, 0, 0, 0, 1, spec.restPawOpen ?? 0.42, 0);
  writeArmKinematicsInto(buf, ARM_STRIDE, 1, spec, 0, 0, 0, 0, 1, spec.restPawOpen ?? 0.42, 0);
  return buf;
}

/**
 * Pure scalar C∞-smooth Box-Arch Perpendicular-Bisector IK worklet solver:
 * - Keeps shoulder root `(sx, sy)` strictly INSIDE the torso flank & below the chin cast shadow at all angles
 *   so unified Pass-1-Ink + Pass-2-Fill renders 100% seamless hand-drawn shoulder contours with ZERO stair-steps!
 * - Short, chubby Ref #08 resting belly arms (`0.68*L`, `-38°` inward curve) ending cleanly at mid-belly!
 * - Wide rounded `D`-handle Hip-Akimbo (`spanU = 0.04`, `akimboH = 1.72`): keeps C1 & C2 vertically separated
 *   (`R_curv ≈ 6.8u >> rE = 2.5u`) so inner-elbow swallowtail knots are MATHEMATICALLY IMPOSSIBLE while opening
 *   a bold ~10px cream daylight D-window on BOTH L & R in solid `#121212` silhouette!
 * - Smooth 150° Hermite polar unroll from akimbo -> straight outward breakdown -> joyful downward U-smile wave!
 */
export function writeArmKinematicsInto(
  out: number[],
  off: number,
  side: -1 | 1,
  spec: LiveArmSpec,
  armTx: number,
  armTy: number,
  armRotDeg: number,
  foreRotDeg: number,
  reachScale: number,
  pawOpen: number,
  wristDragDeg = 0,
  outfitClearance = false
): void {
  'worklet';
  const shrugX = armTx < -2.4 ? -2.4 : armTx > 2.4 ? 2.4 : armTx;
  const shrugY = armTy < -3.4 ? -3.4 : armTy > 1.8 ? 1.8 : armTy;

  // Outward-positive control coordinates (side=-1: +rot = out/up; side=+1: -rot = out/up)
  const uRot = -side * armRotDeg;
  const fRot = -side * foreRotDeg;

  // Smooth S-curve crossing the torso silhouette wall (slow-in at rest -> brisk whip across edge -> slow-out into raised hold)
  // Eliminates lingering stubby paw-warts on wave transitions while keeping peak derivative <= 1.5x (ZERO pop_frames!)
  const rawOpen = fRot / 98;
  const clampedOpen = rawOpen < 0 ? 0 : rawOpen > 1 ? 1 : rawOpen;
  const open = clampedOpen * clampedOpen * (3 - 2 * clampedOpen);

  // Smooth, non-cliff akimbo ramp strictly across negative `fRot ∈ [-8..-56]` (ZERO 1-frame elbow teleport on f20->f21 / f44->f45!)
  const rawAkimboU = (uRot - 54) / 28;
  const cAkU = rawAkimboU < 0 ? 0 : rawAkimboU > 1 ? 1 : rawAkimboU;
  const rawAkimboF = (-fRot - 8) / 48;
  const cAkF = rawAkimboF < 0 ? 0 : rawAkimboF > 1 ? 1 : rawAkimboF;
  const akimbo = cAkU * cAkU * (3 - 2 * cAkU) * (cAkF * cAkF * (3 - 2 * cAkF)) * (1 - open);

  const rawClapU = (uRot - 12) / 28;
  const cClU = rawClapU < 0 ? 0 : rawClapU > 1 ? 1 : rawClapU;
  const rawClapF = (-fRot - 12) / 26;
  const cClF = rawClapF < 0 ? 0 : rawClapF > 1 ? 1 : rawClapF;
  const clap = cClU * cClU * (3 - 2 * cClU) * (cClF * cClF * (3 - 2 * cClF)) * (1 - akimbo) * (1 - open);

  const ext = open > akimbo ? open : akimbo;
  const totalLen = spec.upperLen + spec.foreLen;

  const defaultBareRest = spec.restBaseDeg ?? -14;
  const isOutwardRest = defaultBareRest >= 20;

  // Deltoid root stays comfortably INSIDE outer torso shoulder flank (ZERO detached belly brackets & ZERO armpit corner bump!)
  // Outward-resting flippers (`restBaseDeg >= 20`) never pull inward into the cream belly during `clap`!
  const sx = 50 + side * (spec.shoulderDx + ext * 0.65 - (isOutwardRest ? 0 : clap * 0.5)) + shrugX * 0.45;
  const sy = spec.shoulderY + shrugY * 0.55 + ext * 0.7 - (isOutwardRest ? clap * 0.4 : clap * 0.9);

  // Constant-length Rest & Open endpoints + 3D SHOULDER-LEVEL FORESHORTENED QUADRATIC ARC `H(open)`:
  // - Bare Rest = Ref #08 open-belly drape (-14°), or species-specific `restBaseDeg` (e.g. +32° outward penguin flippers); Dressed Rest clears vest (+11°+).
  // - Smoothly clears the flank wall by mid-swing (`p1x` near outer shoulder edge + generous openRadius) so mid-angle poses NEVER leave 4px stub nubs!
  const restBaseDeg = outfitClearance ? (defaultBareRest > 11 ? defaultBareRest : 11) : defaultBareRest;
  const idleSwayDeg = (uRot < -16 ? -16 : uRot > 16 ? 16 : uRot) * 0.58 * (1 - akimbo);
  const rawTuckDeg = (restBaseDeg + idleSwayDeg - clap * (isOutwardRest ? 3 : 10)) * (1 - akimbo) + (isOutwardRest ? restBaseDeg : 6) * akimbo;
  const tuckDeg = isOutwardRest && rawTuckDeg < defaultBareRest - 4 ? defaultBareRest - 4 : rawTuckDeg;
  const tuckRad = (tuckDeg * Math.PI) / 180;

  const rawLift = (uRot - 30) / 70;
  const lift = rawLift < -0.25 ? -0.25 : rawLift > 1.45 ? 1.45 : rawLift;
  // Species-aware upward elevation: non-gilled fighters wave & cheer proudly UPWARD (`102..132°`, clear above tails!),
  // while Axolotl (`baseOpenDeg: 82, maxLiftDeg: 104`) keeps exact cleared-gill arcs!
  const baseOpen = spec.baseOpenDeg ?? 102;
  const maxLift = spec.maxLiftDeg ?? 132;
  const cheerThreshold = maxLift <= 108 ? 92 : 76;
  const cheerMax = maxLift <= 108 ? 14 : Math.max(14, maxLift - baseOpen - 12);
  const cheerSlope = maxLift <= 108 ? 0.72 : 0.85;
  const cheerBoost = uRot > cheerThreshold ? Math.min(cheerMax, (uRot - cheerThreshold) * cheerSlope) : 0;
  const liftGain = maxLift <= 108 ? 10 : 12;
  const rawOpenDeg = baseOpen + Math.min(liftGain, lift * liftGain) + cheerBoost - side * wristDragDeg * 0.05;
  const openDeg = rawOpenDeg > maxLift ? maxLift : rawOpenDeg;
  const openRad = (openDeg * Math.PI) / 180;

  const rBoost = reachScale < 0.9 ? 0.9 : reachScale > 1.45 ? 1.45 : reachScale;
  const restRadius = totalLen * ((0.72 - 0.06 * clap) * (1 - akimbo) + 0.76 * akimbo);
  const openRadius = totalLen * ((maxLift <= 108 ? 1.09 : 1.15) + (rBoost - 1) * 0.34);

  // Constant-length polar swing arc around shoulder `(sx, sy)`: preserves full graceful limb length at EVERY intermediate angle
  // (0 -> 1) so arms NEVER vanish or clip vest layers while preserving Axolotl's -14° -> +85° below-gill sweep!
  const swingRad = tuckRad + (openRad - tuckRad) * open;
  const swingRadius = restRadius + (openRadius - restRadius) * open;
  const hx = sx + side * Math.sin(swingRad) * swingRadius;
  const hy = sy + Math.cos(swingRad) * swingRadius - clap * 1.4 * (1 - open);

  // Non-Self-Intersecting Compact Chibi Box-Arch Controls (ZERO outward flank bulge -> ZERO hanging D-hook!):
  const dx = hx - sx;
  const dy = hy - sy;
  const chordLen = Math.sqrt(dx * dx + dy * dy) || 1;
  const ux = dx / chordLen;
  const uy = dy / chordLen;
  const perpX = side * uy;
  const perpY = -side * ux;

  const clampedLift = lift < 0 ? 0 : lift > 1 ? 1 : lift;
  const restH = isOutwardRest ? 0.08 : 0.2 + 0.07 * clap;
  const akimboH = isOutwardRest ? 0.12 : 0.3;
  // Early-ramping upward Disney `∪` smile-arc (`-0.17..-0.22`) that commits by `open = 0.40` -> ZERO dead-straight horizontal plank arms at 9/3 o'clock!
  // Outward flippers blend curvature smoothly over `[0.04..0.52]` so they never snap polarity mid-raise across 360° spins!
  const openH = -0.17 - 0.05 * clampedLift;
  const rawMix = isOutwardRest ? (open - 0.04) / 0.48 : (open - 0.14) / 0.26;
  const cMix = rawMix <= 0 ? 0 : rawMix >= 1 ? 1 : rawMix;
  const curvMix = cMix * cMix * (3 - 2 * cMix);
  const hFrac = (restH * (1 - akimbo) + akimboH * akimbo) * (1 - curvMix) + openH * curvMix;
  const hCtrl = hFrac * chordLen;

  // Smoothly blend shoulder handle `c1` from straight-down tucked (`0.16`) to soft open curve (`0.84`) with ZERO lateral wall pop!
  const c1Bulge = 0.16 + 0.68 * open + 0.45 * akimbo;
  const c2Bulge = 1.12 * (1 - open) + 0.96 * open;
  const spanU = 0.32 * (1 - akimbo) + 0.24 * akimbo;
  const c1x = sx + ux * (chordLen * spanU) + perpX * (hCtrl * c1Bulge);
  const c1y = sy + uy * (chordLen * spanU) + perpY * (hCtrl * c1Bulge);
  const c2x = hx - ux * (chordLen * spanU) + perpX * (hCtrl * c2Bulge);
  const c2y = hy - uy * (chordLen * spanU) + perpY * (hCtrl * c2Bulge) + open * (-side * wristDragDeg * 0.028);

  // Live wrist tangent angle in degrees (0° = straight down, +CW) for glued props!
  const wtx = hx - c2x;
  const wty = hy - c2y;
  const wristDeg = (Math.atan2(-wtx, wty) * 180) / Math.PI;

  out[off] = sx;
  out[off + 1] = sy;
  out[off + 2] = c1x;
  out[off + 3] = c1y;
  out[off + 4] = c2x;
  out[off + 5] = c2y;
  out[off + 6] = hx;
  out[off + 7] = hy;
  out[off + 8] = pawOpen < 0 ? 0 : pawOpen > 1 ? 1 : pawOpen;
  // Use pure outward swing `open` (NOT inward `akimbo`) so tucked arms NEVER vanish on dressed vests or mid-swing crossings!
  out[off + 9] = open;
  out[off + 10] = wristDeg;
}

function r1(n: number): number {
  'worklet';
  return Math.round(n * 10) / 10;
}

/**
 * Pure scalar worklet SVG builder for ONE continuous cubic-Bezier cartoon limb (`S -> C1 -> C2 -> H`).
 * Modes:
 *   - `mode = 0`: closed fleshy fill with compact rounded deltoid root strictly inside torso (Pass 2!)
 *   - `mode = 1`: open calligraphic stroke (used for standalone `pass="both"`)
 *   - `mode = 2`: optional dipped-paw / mitten accent overlay near hand tip
 *   - `mode = 3`: closed rounded-shoulder silhouette path rendered behind `torsoBase` fill (Pass 1 unified ink!)
 *   - `mode = 4`: foreground paw-tip arc ONLY (`l5 -> l6 -> tip -> r6 -> r5`) for tucked poses (`ob < 0.56`);
 *                 endpoints `l5`/`r5` bury seamlessly inside `buildLiveArmRibbonPath` (ZERO brackets, ZERO splinters!)
 *   - `mode = 5`: open outline (`tOuter0..1`, `tInner0..1`) for `pass="both"` compatibility
 */
export function buildLiveArmPath(
  sx: number,
  sy: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  hx: number,
  hy: number,
  rS: number,
  rE: number,
  rW: number,
  pawOpen: number,
  outwardBlend: number,
  side: -1 | 1,
  tipStyle: LiveArmTipStyle,
  mode: 0 | 1 | 2 | 3 | 4 | 5,
  accentFrac = 0.42
): string {
  'worklet';
  const open = pawOpen < 0 ? 0 : pawOpen > 1 ? 1 : pawOpen;
  const ob = outwardBlend < 0 ? 0 : outwardBlend > 1 ? 1 : outwardBlend;

  // Mode 4 (foreground paw-tip arc in `pass="detail"`): stay continuous until polar arc exits torso flank (`ob < 0.56`)
  // while `strokeProps` smoothly tapers `strokeWidth -> 0` across `ob ∈ [0.28..0.54]` (ZERO double-stroke & ZERO unstroked gap!)
  if (mode === 4 && ob >= 0.56) {
    return '';
  }

  // Detect akimbo geometry directly from chord drop (`chDy/chLen > 0.65` with `ob > 0.35`)
  const chDx = hx - sx;
  const chDy = hy - sy;
  const chLen = Math.sqrt(chDx * chDx + chDy * chDy) || 1;
  const rawAk = ((chDy / chLen) - 0.44) / 0.34;
  const akGeom = ob * (rawAk < 0 ? 0 : rawAk > 1 ? 1 : rawAk);

  const tOuterStart = 0.14 + 0.16 * ob;
  const tInnerStart = 0.26 + 0.16 * ob;
  const tOuter0 =
    mode === 4 || mode === 5 || mode === 1
      ? tOuterStart
      : mode === 2
        ? Math.max(0.24, 1 - accentFrac)
        : 0.02;
  const tInner0 =
    mode === 4 || mode === 5 || mode === 1
      ? tInnerStart
      : mode === 2
        ? tOuter0
        : 0.02;
  const steps = 6;

  let l0x = 0, l0y = 0, l1x = 0, l1y = 0, l2x = 0, l2y = 0, l3x = 0, l3y = 0, l4x = 0, l4y = 0, l5x = 0, l5y = 0, l6x = 0, l6y = 0;
  let r0x = 0, r0y = 0, r1x = 0, r1y = 0, r2x = 0, r2y = 0, r3x = 0, r3y = 0, r4x = 0, r4y = 0, r5x = 0, r5y = 0, r6x = 0, r6y = 0;
  let startTx = 0, startTy = 1;
  let endTx = 0, endTy = 1;

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;

    // Outer edge sample at tL ∈ [tOuter0, 1]
    const tL = tOuter0 + (1 - tOuter0) * u;
    const mtL = 1 - tL;
    const mtL2 = mtL * mtL;
    const tL2 = tL * tL;
    const bxL = mtL2 * mtL * sx + 3 * mtL2 * tL * c1x + 3 * mtL * tL2 * c2x + tL2 * tL * hx;
    const byL = mtL2 * mtL * sy + 3 * mtL2 * tL * c1y + 3 * mtL * tL2 * c2y + tL2 * tL * hy;
    let txL = 3 * mtL2 * (c1x - sx) + 6 * mtL * tL * (c2x - c1x) + 3 * tL2 * (hx - c2x);
    let tyL = 3 * mtL2 * (c1y - sy) + 6 * mtL * tL * (c2y - c1y) + 3 * tL2 * (hy - c2y);
    const tmL = Math.sqrt(txL * txL + tyL * tyL) || 1;
    txL /= tmL;
    tyL /= tmL;
    const nxL = side * tyL;
    const nyL = -side * txL;
    const plumpMult = 1 + ob * 0.08 - akGeom * 0.04;
    const radL = mtL2 * (rS * (1 + ob * 0.06)) + 2 * mtL * tL * (rE * plumpMult) + tL2 * (rW * plumpMult);
    const lx = r1(bxL + nxL * radL);
    const ly = r1(byL + nyL * radL);

    // Inner edge sample at tR ∈ [tInner0, 1] (stays plump & smooth at mid-elbow!)
    const tR = tInner0 + (1 - tInner0) * u;
    const mtR = 1 - tR;
    const mtR2 = mtR * mtR;
    const tR2 = tR * tR;
    const bxR = mtR2 * mtR * sx + 3 * mtR2 * tR * c1x + 3 * mtR * tR2 * c2x + tR2 * tR * hx;
    const byR = mtR2 * mtR * sy + 3 * mtR2 * tR * c1y + 3 * mtR * tR2 * c2y + tR2 * tR * hy;
    let txR = 3 * mtR2 * (c1x - sx) + 6 * mtR * tR * (c2x - c1x) + 3 * tR2 * (hx - c2x);
    let tyR = 3 * mtR2 * (c1y - sy) + 6 * mtR * tR * (c2y - c1y) + 3 * tR2 * (hy - c2y);
    const tmR = Math.sqrt(txR * txR + tyR * tyR) || 1;
    txR /= tmR;
    tyR /= tmR;
    const nxR = side * tyR;
    const nyR = -side * txR;
    const innerArchSlim = 1 - 0.1 * akGeom * Math.sin(tR * Math.PI);
    const radR =
      (mtR2 * (rS * (1 + ob * 0.06)) + 2 * mtR * tR * (rE * plumpMult) + tR2 * (rW * plumpMult)) * innerArchSlim;
    const rx = r1(bxR - nxR * radR);
    const ry = r1(byR - nyR * radR);

    if (i === 0) {
      l0x = lx; l0y = ly; r0x = rx; r0y = ry;
      startTx = txL; startTy = tyL;
    } else if (i === 1) { l1x = lx; l1y = ly; r1x = rx; r1y = ry; }
    else if (i === 2) { l2x = lx; l2y = ly; r2x = rx; r2y = ry; }
    else if (i === 3) { l3x = lx; l3y = ly; r3x = rx; r3y = ry; }
    else if (i === 4) { l4x = lx; l4y = ly; r4x = rx; r4y = ry; }
    else if (i === 5) { l5x = lx; l5y = ly; r5x = rx; r5y = ry; }
    else { l6x = lx; l6y = ly; r6x = rx; r6y = ry; endTx = txL; endTy = tyL; }
  }

  let tipSeg = '';
  const T = endTx;
  const Ty = endTy;
  const N = side * Ty;
  const Ny = -side * T;

  if (tipStyle === 'salamander_3toe') {
    // Clean, softly scalloped Ref #08 / Omni Pose0 3-fingered paws (plump readable lobes cleanly inside belly contour!)
    const effRW = rW * (1.05 + ob * 0.05 - akGeom * 0.02);
    const fLen = effRW * (0.86 + 0.14 * open);
    const spread = 0.82 + 0.06 * open;
    const valleyDepth = 0.62 - 0.04 * open;

    const f1x = r1(hx + T * (fLen * 0.84) + N * (effRW * spread));
    const f1y = r1(hy + Ty * (fLen * 0.84) + Ny * (effRW * spread));
    const v1x = r1(hx + T * (fLen * valleyDepth) + N * (effRW * 0.44));
    const v1y = r1(hy + Ty * (fLen * valleyDepth) + Ny * (effRW * 0.44));

    const f2x = r1(hx + T * (fLen * 1.1));
    const f2y = r1(hy + Ty * (fLen * 1.1));
    const v2x = r1(hx + T * (fLen * valleyDepth) - N * (effRW * 0.44));
    const v2y = r1(hy + Ty * (fLen * valleyDepth) - Ny * (effRW * 0.44));

    const f3x = r1(hx + T * (fLen * 0.8) - N * (effRW * spread));
    const f3y = r1(hy + Ty * (fLen * 0.8) - Ny * (effRW * spread));

    const q1ax = r1(l6x + T * (fLen * 0.72) + N * (effRW * 0.28));
    const q1ay = r1(l6y + Ty * (fLen * 0.72) + Ny * (effRW * 0.28));
    const q1bx = r1(f1x + T * (fLen * 0.22) - N * (effRW * 0.34));
    const q1by = r1(f1y + Ty * (fLen * 0.22) - Ny * (effRW * 0.34));

    const q2ax = r1(v1x + T * (fLen * 0.66) + N * (effRW * 0.22));
    const q2ay = r1(v1y + Ty * (fLen * 0.66) + Ny * (effRW * 0.22));
    const q2bx = r1(v2x + T * (fLen * 0.66) - N * (effRW * 0.22));
    const q2by = r1(v2y + Ty * (fLen * 0.66) - Ny * (effRW * 0.22));

    const q3ax = r1(f3x + T * (fLen * 0.22) + N * (effRW * 0.34));
    const q3ay = r1(f3y + Ty * (fLen * 0.22) + Ny * (effRW * 0.34));
    const q3bx = r1(r6x + T * (fLen * 0.68) - N * (effRW * 0.26));
    const q3by = r1(r6y + Ty * (fLen * 0.68) - Ny * (effRW * 0.26));

    tipSeg =
      ` Q ${q1ax} ${q1ay} ${f1x} ${f1y}` +
      ` Q ${q1bx} ${q1by} ${v1x} ${v1y}` +
      ` Q ${q2ax} ${q2ay} ${f2x} ${f2y}` +
      ` Q ${q2bx} ${q2by} ${v2x} ${v2y}` +
      ` Q ${q3ax} ${q3ay} ${f3x} ${f3y}` +
      ` Q ${q3bx} ${q3by} ${r6x} ${r6y}`;
  } else if (tipStyle === 'flipper') {
    const tipX = r1(hx + T * (rW * 1.65));
    const tipY = r1(hy + Ty * (rW * 1.65));
    const c1xT = r1(l6x + T * (rW * 1.05));
    const c1yT = r1(l6y + Ty * (rW * 1.05));
    const c2xT = r1(r6x + T * (rW * 1.05));
    const c2yT = r1(r6y + Ty * (rW * 1.05));
    tipSeg = ` Q ${c1xT} ${c1yT} ${tipX} ${tipY} Q ${c2xT} ${c2yT} ${r6x} ${r6y}`;
  } else if (tipStyle === 'claw_3' || tipStyle === 'webbed_3') {
    const effRW = rW * (1.06 + ob * 0.1);
    const fLen = effRW * (1.05 + 0.32 * open);
    const p1x = r1(hx + T * (fLen * 0.84) + N * (effRW * (0.86 + 0.18 * open)));
    const p1y = r1(hy + Ty * (fLen * 0.84) + Ny * (effRW * (0.86 + 0.18 * open)));
    const p2x = r1(hx + T * (fLen * 1.16));
    const p2y = r1(hy + Ty * (fLen * 1.16));
    const p3x = r1(hx + T * (fLen * 0.8) - N * (effRW * (0.86 + 0.18 * open)));
    const p3y = r1(hy + Ty * (fLen * 0.8) - Ny * (effRW * (0.86 + 0.18 * open)));
    const m1x = r1(hx + T * (fLen * 0.54) + N * (effRW * 0.42));
    const m1y = r1(hy + Ty * (fLen * 0.54) + Ny * (effRW * 0.42));
    const m2x = r1(hx + T * (fLen * 0.54) - N * (effRW * 0.42));
    const m2y = r1(hy + Ty * (fLen * 0.54) - Ny * (effRW * 0.42));
    tipSeg =
      ` Q ${r1(l6x + T * effRW * 0.66)} ${r1(l6y + Ty * effRW * 0.66)} ${p1x} ${p1y}` +
      ` Q ${r1(p1x - N * effRW * 0.24)} ${r1(p1y - Ny * effRW * 0.24)} ${m1x} ${m1y}` +
      ` Q ${r1(m1x + T * fLen * 0.66)} ${r1(m1y + Ty * fLen * 0.66)} ${p2x} ${p2y}` +
      ` Q ${r1(m2x + T * fLen * 0.66)} ${r1(m2y + Ty * fLen * 0.66)} ${m2x} ${m2y}` +
      ` Q ${r1(p3x + N * effRW * 0.24)} ${r1(p3y + Ny * effRW * 0.24)} ${p3x} ${p3y}` +
      ` Q ${r1(r6x + T * effRW * 0.66)} ${r1(r6y + Ty * effRW * 0.66)} ${r6x} ${r6y}`;
  } else if (tipStyle === 'tentacle_curl') {
    const curlX = r1(hx + T * (rW * 1.55) + N * (rW * (0.45 + 0.65 * open)));
    const curlY = r1(hy + Ty * (rW * 1.55) + Ny * (rW * (0.45 + 0.65 * open)));
    const c1xT = r1(l6x + T * (rW * 1.15) + N * (rW * 0.55));
    const c1yT = r1(l6y + Ty * (rW * 1.15) + Ny * (rW * 0.55));
    const c2xT = r1(r6x + T * (rW * 1.25) - N * (rW * 0.15));
    const c2yT = r1(r6y + Ty * (rW * 1.25) - Ny * (rW * 0.15));
    tipSeg = ` Q ${c1xT} ${c1yT} ${curlX} ${curlY} Q ${c2xT} ${c2yT} ${r6x} ${r6y}`;
  } else if (tipStyle === 'tendril') {
    const tipX = r1(hx + T * (rW * 1.85));
    const tipY = r1(hy + Ty * (rW * 1.85));
    tipSeg = ` Q ${r1(l6x + T * rW)} ${r1(l6y + Ty * rW)} ${tipX} ${tipY} Q ${r1(r6x + T * rW)} ${r1(r6y + Ty * rW)} ${r6x} ${r6y}`;
  } else {
    // Clean, plump, symmetric rounded plush-paw mitten dome aligned strictly to forearm tangent (ZERO downward drooping claw-hook!)
    const dome = rW * (1.16 + 0.14 * open);
    const c1xT = r1(l6x + T * dome);
    const c1yT = r1(l6y + Ty * dome);
    const c2xT = r1(r6x + T * dome);
    const c2yT = r1(r6y + Ty * dome);
    tipSeg = ` C ${c1xT} ${c1yT} ${c2xT} ${c2yT} ${r6x} ${r6y}`;
  }

  const outerSeg =
    ` Q ${l1x} ${l1y} ${r1((l1x + l2x) * 0.5)} ${r1((l1y + l2y) * 0.5)}` +
    ` Q ${l2x} ${l2y} ${r1((l2x + l3x) * 0.5)} ${r1((l2y + l3y) * 0.5)}` +
    ` Q ${l3x} ${l3y} ${r1((l3x + l4x) * 0.5)} ${r1((l3y + l4y) * 0.5)}` +
    ` Q ${l4x} ${l4y} ${r1((l4x + l5x) * 0.5)} ${r1((l4y + l5y) * 0.5)}` +
    ` Q ${l5x} ${l5y} ${l6x} ${l6y}`;

  const innerFull =
    ` Q ${r5x} ${r5y} ${r1((r5x + r4x) * 0.5)} ${r1((r5y + r4y) * 0.5)}` +
    ` Q ${r4x} ${r4y} ${r1((r4x + r3x) * 0.5)} ${r1((r4y + r3y) * 0.5)}` +
    ` Q ${r3x} ${r3y} ${r1((r3x + r2x) * 0.5)} ${r1((r3y + r2y) * 0.5)}` +
    ` Q ${r2x} ${r2y} ${r1((r2x + r1x) * 0.5)} ${r1((r2y + r1y) * 0.5)}` +
    ` Q ${r1x} ${r1y} ${r0x} ${r0y}`;

  if (mode === 4) {
    // Foreground paw-tip arc ONLY (`l5 -> l6 -> tipSeg -> r6 -> r5`): both round caps bury invisibly
    // inside the full-width calligraphic tapered ribbons from `buildLiveArmRibbonPath`!
    return `M ${l5x} ${l5y} Q ${r1((l5x + l6x) * 0.5)} ${r1((l5y + l6y) * 0.5)} ${l6x} ${l6y}${tipSeg} Q ${r1((r6x + r5x) * 0.5)} ${r1((r6y + r5y) * 0.5)} ${r5x} ${r5y}`;
  }

  if (mode === 1 || mode === 5) {
    return `M ${l0x} ${l0y}${outerSeg}${tipSeg}${innerFull}`;
  }

  if (mode === 2) {
    // Organic rounded convex fur-cuff seam curving gently into the forearm (eliminates harsh straight-cut boxy glove line!)
    const cuffMidX = r1((l0x + r0x) * 0.5 + startTx * rE * 0.34);
    const cuffMidY = r1((l0y + r0y) * 0.5 + startTy * rE * 0.34);
    return `M ${l0x} ${l0y}${outerSeg}${tipSeg}${innerFull} Q ${cuffMidX} ${cuffMidY} ${l0x} ${l0y} Z`;
  }

  // Mode 0 (Pass 2 fill) & Mode 3 (Pass 1 unified silhouette ink):
  // Compact rounded deltoid root strictly INSIDE torso flank (`0.28 * rS` on fill -> ZERO outer torso-outline erasure!)
  const capBack = mode === 0 ? rS * 0.28 : rS * (0.42 + 0.16 * ob);
  const capMidX = r1((l0x + r0x) * 0.5 - startTx * capBack);
  const capMidY = r1((l0y + r0y) * 0.5 - startTy * capBack);
  return `M ${l0x} ${l0y}${outerSeg}${tipSeg}${innerFull} Q ${capMidX} ${capMidY} ${l0x} ${l0y} Z`;
}

/**
 * Pure scalar zero-allocation calligraphic tapered brush-ribbon polygon builder for `pass="detail"`:
 * - Draws BOTH outer (`l0..l6`) and inner (`r0..r6`) arm ink edges as closed filled polygons (`fill={ink}, stroke="none"`).
 * - Width tapers organically from exact **`0.0u` razor-soft brush tip at `l0` & `r0`** -> full `strokeWidth` by `u = 0.34`,
 *   eliminating 100% of flat `[` / `]` butt-cap brackets, round-cap dots, wrist slivers, and grey translucent alpha!
 * - Smoothly tapers ribbon width `1.0 -> 0.0` across `ob ∈ [0.42..0.68]` (returns `""` for `ob >= 0.68`) as the arm swings
 *   outside the torso where `pass="under"` already supplies the 100% opaque outer outline!
 */
export function buildLiveArmRibbonPath(
  sx: number,
  sy: number,
  c1x: number,
  c1y: number,
  c2x: number,
  c2y: number,
  hx: number,
  hy: number,
  rS: number,
  rE: number,
  rW: number,
  outwardBlend: number,
  side: -1 | 1,
  strokeWidth: number
): string {
  'worklet';
  const ob = outwardBlend < 0 ? 0 : outwardBlend > 1 ? 1 : outwardBlend;
  if (ob >= 0.42) return '';

  // Synchronized smoothstep taper across `ob ∈ [0.16..0.38]` so outer & inner ribbons feather off cleanly together as `pass="under"` takes over (ZERO torso-outline wrist slice!)
  let obOuter = 1;
  if (ob > 0.16) {
    const k = ob >= 0.36 ? 1 : (ob - 0.16) / 0.2;
    obOuter = 1 - k * k * (3 - 2 * k);
  }
  let obInner = 1;
  if (ob > 0.18) {
    const k = ob >= 0.4 ? 1 : (ob - 0.18) / 0.22;
    obInner = 1 - k * k * (3 - 2 * k);
  }
  // Delicate Ref #08 foreground ink weight (0.43 * strokeWidth half-width -> crisp slender arms matching Target Reference!)
  const halfOuterFull = strokeWidth * 0.43 * obOuter;
  const halfInnerFull = strokeWidth * 0.43 * obInner;
  if (halfOuterFull < 0.06 && halfInnerFull < 0.06) return '';

  const chDx = hx - sx;
  const chDy = hy - sy;
  const chLen = Math.sqrt(chDx * chDx + chDy * chDy) || 1;
  const rawAk = ((chDy / chLen) - 0.44) / 0.34;
  const akGeom = ob * (rawAk < 0 ? 0 : rawAk > 1 ? 1 : rawAk);

  const tOuter0 = 0.09 + 0.16 * ob;
  const tInner0 = 0.14 + 0.16 * ob;
  const steps = 6;

  // Outer ribbon: forward outer boundary (`lo0..lo6`) + reverse inner boundary (`li6..li0`)
  let lo0x = 0, lo0y = 0, lo1x = 0, lo1y = 0, lo2x = 0, lo2y = 0, lo3x = 0, lo3y = 0, lo4x = 0, lo4y = 0, lo5x = 0, lo5y = 0, lo6x = 0, lo6y = 0;
  let li1x = 0, li1y = 0, li2x = 0, li2y = 0, li3x = 0, li3y = 0, li4x = 0, li4y = 0, li5x = 0, li5y = 0, li6x = 0, li6y = 0;
  // Inner ribbon: forward outer-facing (`ro0..ro6`) + reverse arm-facing (`ri6..ri0`)
  let ro0x = 0, ro0y = 0, ro1x = 0, ro1y = 0, ro2x = 0, ro2y = 0, ro3x = 0, ro3y = 0, ro4x = 0, ro4y = 0, ro5x = 0, ro5y = 0, ro6x = 0, ro6y = 0;
  let ri1x = 0, ri1y = 0, ri2x = 0, ri2y = 0, ri3x = 0, ri3y = 0, ri4x = 0, ri4y = 0, ri5x = 0, ri5y = 0, ri6x = 0, ri6y = 0;

  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    // Silky calligraphic brush feathering from exact 0.00 at u=0 up to 1.00 by u=0.34 (crisp BEFORE crossing belly color seams, zero blunt cap!)
    const rawW = u < 0.34 ? u / 0.34 : 1;
    const taper = rawW * rawW * (3 - 2 * rawW);
    const hwOuter = halfOuterFull * taper;
    const hwInner = halfInnerFull * taper;

    // Outer arm contour (`tL`)
    const tL = tOuter0 + (1 - tOuter0) * u;
    const mtL = 1 - tL;
    const mtL2 = mtL * mtL;
    const tL2 = tL * tL;
    const bxL = mtL2 * mtL * sx + 3 * mtL2 * tL * c1x + 3 * mtL * tL2 * c2x + tL2 * tL * hx;
    const byL = mtL2 * mtL * sy + 3 * mtL2 * tL * c1y + 3 * mtL * tL2 * c2y + tL2 * tL * hy;
    let txL = 3 * mtL2 * (c1x - sx) + 6 * mtL * tL * (c2x - c1x) + 3 * tL2 * (hx - c2x);
    let tyL = 3 * mtL2 * (c1y - sy) + 6 * mtL * tL * (c2y - c1y) + 3 * tL2 * (hy - c2y);
    const tmL = Math.sqrt(txL * txL + tyL * tyL) || 1;
    txL /= tmL;
    tyL /= tmL;
    const nxL = side * tyL;
    const nyL = -side * txL;
    const plumpMult = 1 + ob * 0.08 - akGeom * 0.04;
    const radL = mtL2 * (rS * (1 + ob * 0.06)) + 2 * mtL * tL * (rE * plumpMult) + tL2 * (rW * plumpMult);
    const lox = r1(bxL + nxL * (radL + hwOuter));
    const loy = r1(byL + nyL * (radL + hwOuter));
    const lix = r1(bxL + nxL * (radL - hwOuter));
    const liy = r1(byL + nyL * (radL - hwOuter));

    // Inner arm contour (`tR`)
    const tR = tInner0 + (1 - tInner0) * u;
    const mtR = 1 - tR;
    const mtR2 = mtR * mtR;
    const tR2 = tR * tR;
    const bxR = mtR2 * mtR * sx + 3 * mtR2 * tR * c1x + 3 * mtR * tR2 * c2x + tR2 * tR * hx;
    const byR = mtR2 * mtR * sy + 3 * mtR2 * tR * c1y + 3 * mtR * tR2 * c2y + tR2 * tR * hy;
    let txR = 3 * mtR2 * (c1x - sx) + 6 * mtR * tR * (c2x - c1x) + 3 * tR2 * (hx - c2x);
    let tyR = 3 * mtR2 * (c1y - sy) + 6 * mtR * tR * (c2y - c1y) + 3 * tR2 * (hy - c2y);
    const tmR = Math.sqrt(txR * txR + tyR * tyR) || 1;
    txR /= tmR;
    tyR /= tmR;
    const nxR = side * tyR;
    const nyR = -side * txR;
    const innerArchSlim = 1 - 0.1 * akGeom * Math.sin(tR * Math.PI);
    const radR =
      (mtR2 * (rS * (1 + ob * 0.06)) + 2 * mtR * tR * (rE * plumpMult) + tR2 * (rW * plumpMult)) * innerArchSlim;
    const rox = r1(bxR - nxR * (radR + hwInner));
    const roy = r1(byR - nyR * (radR + hwInner));
    const rix = r1(bxR - nxR * (radR - hwInner));
    const riy = r1(byR - nyR * (radR - hwInner));

    if (i === 0) { lo0x = lox; lo0y = loy; ro0x = rox; ro0y = roy; }
    else if (i === 1) { lo1x = lox; lo1y = loy; li1x = lix; li1y = liy; ro1x = rox; ro1y = roy; ri1x = rix; ri1y = riy; }
    else if (i === 2) { lo2x = lox; lo2y = loy; li2x = lix; li2y = liy; ro2x = rox; ro2y = roy; ri2x = rix; ri2y = riy; }
    else if (i === 3) { lo3x = lox; lo3y = loy; li3x = lix; li3y = liy; ro3x = rox; ro3y = roy; ri3x = rix; ri3y = riy; }
    else if (i === 4) { lo4x = lox; lo4y = loy; li4x = lix; li4y = liy; ro4x = rox; ro4y = roy; ri4x = rix; ri4y = riy; }
    else if (i === 5) { lo5x = lox; lo5y = loy; li5x = lix; li5y = liy; ro5x = rox; ro5y = roy; ri5x = rix; ri5y = riy; }
    else { lo6x = lox; lo6y = loy; li6x = lix; li6y = liy; ro6x = rox; ro6y = roy; ri6x = rix; ri6y = riy; }
  }

  const outerRibbon =
    halfOuterFull >= 0.06
      ? `M ${lo0x} ${lo0y} L ${lo1x} ${lo1y} L ${lo2x} ${lo2y} L ${lo3x} ${lo3y} L ${lo4x} ${lo4y} L ${lo5x} ${lo5y} L ${lo6x} ${lo6y}` +
        ` L ${li6x} ${li6y} L ${li5x} ${li5y} L ${li4x} ${li4y} L ${li3x} ${li3y} L ${li2x} ${li2y} L ${li1x} ${li1y} Z`
      : '';
  const innerRibbon =
    halfInnerFull >= 0.06
      ? `M ${ro0x} ${ro0y} L ${ro1x} ${ro1y} L ${ro2x} ${ro2y} L ${ro3x} ${ro3y} L ${ro4x} ${ro4y} L ${ro5x} ${ro5y} L ${ro6x} ${ro6y}` +
        ` L ${ri6x} ${ri6y} L ${ri5x} ${ri5y} L ${ri4x} ${ri4y} L ${ri3x} ${ri3y} L ${ri2x} ${ri2y} L ${ri1x} ${ri1y} Z`
      : '';

  return outerRibbon && innerRibbon ? `${outerRibbon} ${innerRibbon}` : outerRibbon || innerRibbon;
}

function resolveArmFillColor(
  ref: RigFillRef | undefined,
  palette: CharacterPalette,
  gradPrimaryId: string,
  gradSecondaryId: string,
  silhouette: boolean
): string {
  if (silhouette) return SILHOUETTE_INK;
  if (!ref || ref === 'primary') return `url(#${gradPrimaryId})`;
  if (ref === 'secondary') return `url(#${gradSecondaryId})`;
  if (ref === 'accent') return palette.accent;
  if (ref === 'marking') return palette.marking;
  if (ref === 'cheek') return palette.cheek;
  if (ref === 'stroke') return palette.stroke;
  if (ref === 'none') return 'none';
  return ref;
}

export type LiveArmRenderPass = 'under' | 'fill' | 'detail' | 'both';

export interface LiveArmLayerProps {
  side: -1 | 1;
  spec: LiveArmSpec;
  armBuf?: SharedValue<number[]>;
  frameTick?: SharedValue<number>;
  palette: CharacterPalette;
  silhouette: boolean;
  uid: string;
  /** Optional static precomputed buffer for lightweight / static scrub renders (0 Reanimated hooks!) */
  staticArmBuf?: readonly number[] | null;
  /**
   * True Unified Two-Pass Silhouette Architecture:
   * - `'under'`: Pass 1 unified outer ink silhouette rendered BEHIND `torsoBase` fill (fades in when ob > 0.04)
   * - `'fill'`: Pass 2 seamless matching-gradient arm fill + tipAccent (ZERO strokes!) rendered ABOVE `torsoBase` fill & BELOW `outfit`!
   * - `'detail'`: Pass 3 selective foreground detail rendered ABOVE `outfit` (rest belly-arms when ob < 0.28, AND forearm+paw only on akimbo so vest pocket NEVER chops hand!)
   * - `'both'` (default): standalone full arm layer for tests & direct callers
   */
  pass?: LiveArmRenderPass;
  /** Suppresses splayed fingers / claws when a hand prop (e.g. #1 Foam Finger mitt) encloses the paw! */
  suppressFingers?: boolean;
}

interface StaticArmGeometry {
  off: number;
  gradP: string;
  gradS: string;
  rS: number;
  rE: number;
  rW: number;
  tipStyle: LiveArmTipStyle;
  hasAccent: boolean;
  accentFrac: number;
  accentFracSoft: number;
  accentFracMid: number;
  accentFracDeep: number;
  strokeWidth: number;
  fallbackUnderD: string;
  fallbackFillD: string;
  fallbackRibbonD: string;
  fallbackStrokeD: string;
  fallbackStrokeW: number;
  fallbackAccentSoftD: string;
  fallbackAccentMidD: string;
  fallbackAccentD: string;
  suppressTuckedDetail: boolean;
  fillColor: string;
  accentColor: string;
  strokeColor: string;
}

function computeStaticArmGeometry(
  side: -1 | 1,
  spec: LiveArmSpec,
  palette: CharacterPalette,
  silhouette: boolean,
  uid: string,
  staticArmBuf: readonly number[] | null | undefined,
  pass: LiveArmRenderPass,
  suppressFingers: boolean
): StaticArmGeometry {
  const off = side === -1 ? 0 : ARM_STRIDE;
  const tag = `${side < 0 ? 'l' : 'r'}-${pass}`;
  const gradP = `${uid}-larmp-${tag}`;
  const gradS = `${uid}-larms-${tag}`;

  const init = staticArmBuf ?? makeRestArmBuffer(spec);
  const rS = spec.shoulderRadius;
  const rE = spec.elbowRadius;
  const rW = suppressFingers ? spec.wristRadius * 0.84 : spec.wristRadius;
  const tipStyle: LiveArmTipStyle = suppressFingers ? 'plush_paw' : spec.tipStyle;
  const hasAccent =
    !silhouette &&
    (pass === 'fill' || pass === 'both') &&
    Boolean(spec.tipAccentFill && (spec.tipAccentFrac ?? 0) > 0.05);
  const accentFrac = spec.tipAccentFrac ?? 0.42;
  const strokeWidth = spec.strokeWidth ?? 1.75;

  const fallbackUnderD =
    pass === 'under'
      ? buildLiveArmPath(
          init[off], init[off + 1], init[off + 2], init[off + 3], init[off + 4], init[off + 5],
          init[off + 6], init[off + 7], rS, rE, rW, init[off + 8], init[off + 9], side, tipStyle, 3, accentFrac
        )
      : '';

  const fallbackFillD =
    pass === 'fill' || pass === 'both'
      ? buildLiveArmPath(
          init[off], init[off + 1], init[off + 2], init[off + 3], init[off + 4], init[off + 5],
          init[off + 6], init[off + 7], rS, rE, rW, init[off + 8], init[off + 9], side, tipStyle, 0, accentFrac
        )
      : '';

  const fallbackRibbonD =
    pass === 'detail'
      ? buildLiveArmRibbonPath(
          init[off], init[off + 1], init[off + 2], init[off + 3], init[off + 4], init[off + 5],
          init[off + 6], init[off + 7], rS, rE, rW, init[off + 9], side, strokeWidth
        )
      : '';

  const fallbackStrokeD =
    pass === 'detail' || pass === 'both'
      ? buildLiveArmPath(
          init[off], init[off + 1], init[off + 2], init[off + 3], init[off + 4], init[off + 5],
          init[off + 6], init[off + 7], rS, rE, rW, init[off + 8], init[off + 9], side, tipStyle,
          pass === 'detail' ? 4 : 1,
          accentFrac
        )
      : '';

  const accentFracSoft = Math.min(0.64, accentFrac + 0.16);
  const accentFracMid = Math.min(0.56, accentFrac + 0.05);
  const accentFracDeep = Math.max(0.24, accentFrac - 0.05);

  const fallbackAccentSoftD = hasAccent
    ? buildLiveArmPath(
        init[off], init[off + 1], init[off + 2], init[off + 3], init[off + 4], init[off + 5],
        init[off + 6], init[off + 7], rS, rE, rW, init[off + 8], init[off + 9], side, tipStyle, 2, accentFracSoft
      )
    : '';

  const fallbackAccentMidD = hasAccent
    ? buildLiveArmPath(
        init[off], init[off + 1], init[off + 2], init[off + 3], init[off + 4], init[off + 5],
        init[off + 6], init[off + 7], rS, rE, rW, init[off + 8], init[off + 9], side, tipStyle, 2, accentFracMid
      )
    : '';

  const fallbackAccentD = hasAccent
    ? buildLiveArmPath(
        init[off], init[off + 1], init[off + 2], init[off + 3], init[off + 4], init[off + 5],
        init[off + 6], init[off + 7], rS, rE, rW, init[off + 8], init[off + 9], side, tipStyle, 2, accentFracDeep
      )
    : '';

  const initTipOb = init[off + 9];
  const initTipK = initTipOb <= 0.28 ? 0 : initTipOb >= 0.54 ? 1 : (initTipOb - 0.28) / 0.26;
  const initTipFade = 1 - initTipK * initTipK * (3 - 2 * initTipK);
  const fallbackStrokeW = pass === 'detail' ? strokeWidth * 0.86 * initTipFade : strokeWidth * 2.0;

  return {
    off,
    gradP,
    gradS,
    rS,
    rE,
    rW,
    tipStyle,
    hasAccent,
    accentFrac,
    accentFracSoft,
    accentFracMid,
    accentFracDeep,
    strokeWidth,
    fallbackUnderD,
    fallbackFillD,
    fallbackRibbonD,
    fallbackStrokeD,
    fallbackStrokeW,
    fallbackAccentSoftD,
    fallbackAccentMidD,
    fallbackAccentD,
    suppressTuckedDetail: pass === 'detail' && (spec.restBaseDeg ?? -14) >= 20,
    fillColor: resolveArmFillColor(spec.fill, palette, gradP, gradS, silhouette),
    accentColor: resolveArmFillColor(spec.tipAccentFill, palette, gradP, gradS, silhouette),
    strokeColor: silhouette ? SILHOUETTE_INK : palette.stroke,
  };
}

/** Zero-hook static arm layer (0 `useAnimatedStyle`, 0 `useAnimatedProps`, plain `<View>` + `<Path>`). */
const StaticLiveArmLayer: React.FC<{
  geom: StaticArmGeometry;
  palette: CharacterPalette;
  silhouette: boolean;
  pass: LiveArmRenderPass;
}> = memo(({ geom, palette, silhouette, pass }) => {
  if (geom.suppressTuckedDetail) return null;
  if (pass !== 'under' && silhouette) return null;
  if (pass === 'detail' && !geom.fallbackRibbonD && (!geom.fallbackStrokeD || geom.fallbackStrokeW <= 0.02)) {
    return null;
  }

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svg} pointerEvents="none">
        {!silhouette && (pass === 'fill' || pass === 'both') && (
          <Defs>
            <LinearGradient id={geom.gradP} gradientUnits="userSpaceOnUse" x1="22" y1="20" x2="78" y2="90">
              <Stop offset="0" stopColor={palette.lit ?? palette.base} stopOpacity={1} />
              <Stop offset="0.34" stopColor={palette.base} stopOpacity={1} />
              <Stop offset="0.93" stopColor={palette.base} stopOpacity={1} />
              <Stop offset="1" stopColor={palette.shadow ?? palette.base} stopOpacity={1} />
            </LinearGradient>
            <LinearGradient id={geom.gradS} gradientUnits="userSpaceOnUse" x1="22" y1="20" x2="78" y2="90">
              <Stop offset="0" stopColor={palette.secondaryLit ?? palette.secondary} stopOpacity={1} />
              <Stop offset="0.36" stopColor={palette.secondary} stopOpacity={1} />
              <Stop offset="0.93" stopColor={palette.secondary} stopOpacity={1} />
              <Stop offset="1" stopColor={palette.secondaryShadow ?? palette.secondary} stopOpacity={1} />
            </LinearGradient>
          </Defs>
        )}
        {pass === 'under' ? (
          geom.fallbackUnderD ? (
            <Path
              d={geom.fallbackUnderD}
              fill={geom.strokeColor}
              stroke={geom.strokeColor}
              strokeWidth={geom.strokeWidth * 1.95}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null
        ) : pass === 'detail' ? (
          <>
            {geom.fallbackRibbonD ? (
              <Path d={geom.fallbackRibbonD} fill={geom.strokeColor} stroke="none" />
            ) : null}
            {geom.fallbackStrokeD && geom.fallbackStrokeW > 0.02 ? (
              <Path
                d={geom.fallbackStrokeD}
                fill="none"
                stroke={geom.strokeColor}
                strokeWidth={geom.fallbackStrokeW}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ) : null}
          </>
        ) : (
          <>
            {pass === 'both' && geom.fallbackStrokeD && (
              <Path
                d={geom.fallbackStrokeD}
                fill="none"
                stroke={geom.strokeColor}
                strokeWidth={geom.strokeWidth * 2.0}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            <Path d={geom.fallbackFillD} fill={geom.fillColor} stroke="none" />
            {geom.hasAccent && (
              <>
                <Path d={geom.fallbackAccentSoftD} fill={geom.accentColor} opacity={0.22} stroke="none" />
                <Path d={geom.fallbackAccentMidD} fill={geom.accentColor} opacity={0.5} stroke="none" />
                <Path d={geom.fallbackAccentD} fill={geom.accentColor} stroke="none" />
              </>
            )}
          </>
        )}
      </Svg>
    </View>
  );
});

StaticLiveArmLayer.displayName = 'StaticLiveArmLayer';

interface AnimatedLiveArmLayerProps {
  side: -1 | 1;
  geom: StaticArmGeometry;
  armBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
  palette: CharacterPalette;
  silhouette: boolean;
  pass: LiveArmRenderPass;
}

const AnimatedLiveArmLayer: React.FC<AnimatedLiveArmLayerProps> = memo(
  ({ side, geom, armBuf, frameTick, palette, silhouette, pass }) => {
    const {
      off,
      gradP,
      gradS,
      rS,
      rE,
      rW,
      tipStyle,
      hasAccent,
      accentFrac,
      accentFracSoft,
      accentFracMid,
      accentFracDeep,
      strokeWidth,
      fallbackUnderD,
      fallbackFillD,
      fallbackRibbonD,
      fallbackStrokeD,
      fallbackStrokeW,
      fallbackAccentSoftD,
      fallbackAccentMidD,
      fallbackAccentD,
      suppressTuckedDetail,
      fillColor,
      accentColor,
      strokeColor,
    } = geom;

    // 100% OPAQUE ink at EVERY angle — ZERO translucent grey ghost-arm fade on static emotions or transitions!
    // Outward-resting limbs (`restBaseDeg >= 20`, e.g. penguin flippers) already get crisp unified outlines from `pass="under"`,
    // so suppressing tucked-on-belly `pass="detail"` eliminates proximal shoulder teeth & socket slashes!
    const layerVisibilityStyle = useAnimatedStyle(() => {
      if (frameTick.value < 0 || suppressTuckedDetail) return { opacity: 0 };
      if (pass === 'under') return { opacity: 1 };
      if (silhouette) return { opacity: 0 };
      return { opacity: 1 };
    });

    const underProps = useAnimatedProps(() => {
      if (pass !== 'under' || frameTick.value < 0) return { d: fallbackUnderD };
      const b = armBuf.value;
      return {
        d: buildLiveArmPath(
          b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5],
          b[off + 6], b[off + 7], rS, rE, rW, b[off + 8], b[off + 9], side, tipStyle, 3, accentFrac
        ),
      };
    });

    const fillProps = useAnimatedProps(() => {
      if ((pass !== 'fill' && pass !== 'both') || frameTick.value < 0) return { d: fallbackFillD };
      const b = armBuf.value;
      return {
        d: buildLiveArmPath(
          b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5],
          b[off + 6], b[off + 7], rS, rE, rW, b[off + 8], b[off + 9], side, tipStyle, 0, accentFrac
        ),
      };
    });

    const accentSoftProps = useAnimatedProps(() => {
      if (!hasAccent || frameTick.value < 0) return { d: fallbackAccentSoftD };
      const b = armBuf.value;
      return {
        d: buildLiveArmPath(
          b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5],
          b[off + 6], b[off + 7], rS, rE, rW, b[off + 8], b[off + 9], side, tipStyle, 2, accentFracSoft
        ),
      };
    });

    const accentMidProps = useAnimatedProps(() => {
      if (!hasAccent || frameTick.value < 0) return { d: fallbackAccentMidD };
      const b = armBuf.value;
      return {
        d: buildLiveArmPath(
          b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5],
          b[off + 6], b[off + 7], rS, rE, rW, b[off + 8], b[off + 9], side, tipStyle, 2, accentFracMid
        ),
      };
    });

    const accentProps = useAnimatedProps(() => {
      if (!hasAccent || frameTick.value < 0) return { d: fallbackAccentD };
      const b = armBuf.value;
      return {
        d: buildLiveArmPath(
          b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5],
          b[off + 6], b[off + 7], rS, rE, rW, b[off + 8], b[off + 9], side, tipStyle, 2, accentFracDeep
        ),
      };
    });

    const ribbonProps = useAnimatedProps(() => {
      if (pass !== 'detail' || frameTick.value < 0) return { d: fallbackRibbonD };
      const b = armBuf.value;
      return {
        d: buildLiveArmRibbonPath(
          b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5],
          b[off + 6], b[off + 7], rS, rE, rW, b[off + 9], side, strokeWidth
        ),
      };
    });

    const strokeProps = useAnimatedProps(() => {
      if ((pass !== 'detail' && pass !== 'both') || frameTick.value < 0) {
        return { d: fallbackStrokeD, strokeWidth: fallbackStrokeW };
      }
      const b = armBuf.value;
      const ob = b[off + 9];
      if (pass === 'detail') {
        const k = ob <= 0.28 ? 0 : ob >= 0.54 ? 1 : (ob - 0.28) / 0.26;
        const fade = 1 - k * k * (3 - 2 * k);
        if (fade <= 0.02) {
          return { d: '', strokeWidth: 0 };
        }
        return {
          d: buildLiveArmPath(
            b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5],
            b[off + 6], b[off + 7], rS, rE, rW, b[off + 8], ob, side, tipStyle, 4, accentFrac
          ),
          strokeWidth: strokeWidth * 0.86 * fade,
        };
      }
      return {
        d: buildLiveArmPath(
          b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5],
          b[off + 6], b[off + 7], rS, rE, rW, b[off + 8], ob, side, tipStyle, 1, accentFrac
        ),
        strokeWidth: strokeWidth * 2.0,
      };
    });

    return (
      <Animated.View style={[StyleSheet.absoluteFill, layerVisibilityStyle]} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svg} pointerEvents="none">
          {!silhouette && (pass === 'fill' || pass === 'both') && (
            <Defs>
              {/* Exact 4-stop match to RigSvgLayer torso primary/secondary gradients -> 100% invisible shoulder melt! */}
              <LinearGradient id={gradP} gradientUnits="userSpaceOnUse" x1="22" y1="20" x2="78" y2="90">
                <Stop offset="0" stopColor={palette.lit ?? palette.base} stopOpacity={1} />
                <Stop offset="0.34" stopColor={palette.base} stopOpacity={1} />
                <Stop offset="0.93" stopColor={palette.base} stopOpacity={1} />
                <Stop offset="1" stopColor={palette.shadow ?? palette.base} stopOpacity={1} />
              </LinearGradient>
              <LinearGradient id={gradS} gradientUnits="userSpaceOnUse" x1="22" y1="20" x2="78" y2="90">
                <Stop offset="0" stopColor={palette.secondaryLit ?? palette.secondary} stopOpacity={1} />
                <Stop offset="0.36" stopColor={palette.secondary} stopOpacity={1} />
                <Stop offset="0.93" stopColor={palette.secondary} stopOpacity={1} />
                <Stop offset="1" stopColor={palette.secondaryShadow ?? palette.secondary} stopOpacity={1} />
              </LinearGradient>
            </Defs>
          )}
          {pass === 'under' ? (
            <AnimatedPath
              d={fallbackUnderD}
              animatedProps={underProps}
              fill={strokeColor}
              stroke={strokeColor}
              strokeWidth={strokeWidth * 1.95}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : pass === 'detail' ? (
            <>
              {/* Pure-fill 0u-to-crisp calligraphic tapered arm ribbons + delicate Ref #08 paw-tip arc -> ZERO brackets, ZERO flank knots! */}
              <AnimatedPath d={fallbackRibbonD} animatedProps={ribbonProps} fill={strokeColor} stroke="none" />
              <AnimatedPath
                d={fallbackStrokeD}
                animatedProps={strokeProps}
                fill="none"
                stroke={strokeColor}
                strokeWidth={fallbackStrokeW}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </>
          ) : (
            <>
              {pass === 'both' && (
                <AnimatedPath
                  d={fallbackStrokeD}
                  animatedProps={strokeProps}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={strokeWidth * 2.0}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              <AnimatedPath d={fallbackFillD} animatedProps={fillProps} fill={fillColor} stroke="none" />
              {hasAccent && (
                <>
                  {/* Feathered 3-layer storybook fur-gradient paw-dip matching soft ear-tip blends! */}
                  <AnimatedPath d={fallbackAccentSoftD} animatedProps={accentSoftProps} fill={accentColor} opacity={0.22} stroke="none" />
                  <AnimatedPath d={fallbackAccentMidD} animatedProps={accentMidProps} fill={accentColor} opacity={0.5} stroke="none" />
                  <AnimatedPath d={fallbackAccentD} animatedProps={accentProps} fill={accentColor} stroke="none" />
                </>
              )}
            </>
          )}
        </Svg>
      </Animated.View>
    );
  }
);

AnimatedLiveArmLayer.displayName = 'AnimatedLiveArmLayer';

export const LiveArmLayer: React.FC<LiveArmLayerProps> = memo(
  ({
    side,
    spec,
    armBuf,
    frameTick,
    palette,
    silhouette,
    uid,
    staticArmBuf,
    pass = 'both',
    suppressFingers = false,
  }) => {
    const geom = computeStaticArmGeometry(
      side,
      spec,
      palette,
      silhouette,
      uid,
      staticArmBuf,
      pass,
      suppressFingers
    );
    if (staticArmBuf || !armBuf || !frameTick) {
      return (
        <StaticLiveArmLayer
          geom={geom}
          palette={palette}
          silhouette={silhouette}
          pass={pass}
        />
      );
    }
    return (
      <AnimatedLiveArmLayer
        side={side}
        geom={geom}
        armBuf={armBuf}
        frameTick={frameTick}
        palette={palette}
        silhouette={silhouette}
        pass={pass}
      />
    );
  }
);

LiveArmLayer.displayName = 'LiveArmLayer';

const styles = StyleSheet.create({
  svg: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'visible',
  },
});
