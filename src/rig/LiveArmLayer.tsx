import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedProps } from 'react-native-reanimated';
import { Defs, Path, RadialGradient, Stop, Svg } from 'react-native-svg';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import { DIE_CUT_CARDSTOCK, lerpHexColor } from '@/theme/storybookArtTokens';
import type { CharacterPalette, LiveArmSpec, LiveArmTipStyle, RigFillRef } from './types';

const AnimatedPath = Animated.createAnimatedComponent(Path);

export const ARM_STRIDE = 11;
export const ARM_BUF_LEN = ARM_STRIDE * 2;

function clamp(v: number, lo: number, hi: number): number {
  'worklet';
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(v: number): number {
  'worklet';
  const c = v < 0 ? 0 : v > 1 ? 1 : v;
  return c * c * (3 - 2 * c);
}

function r1(n: number): number {
  'worklet';
  return Math.round(n * 10) / 10;
}

export function makeRestArmBuffer(spec: LiveArmSpec): number[] {
  const buf = new Array<number>(ARM_BUF_LEN).fill(0);
  const paw = spec.restPawOpen ?? 0.42;
  writeArmKinematicsInto(buf, 0, -1, spec, 0, 0, 0, 0, 1, paw, 0);
  writeArmKinematicsInto(buf, ARM_STRIDE, 1, spec, 0, 0, 0, 0, 1, paw, 0);
  return buf;
}

export function writeArmKinematicsInto(
  out: number[], off: number, side: -1 | 1, spec: LiveArmSpec,
  armTx: number, armTy: number, armRotDeg: number, foreRotDeg: number,
  reachScale: number, pawOpen: number, wristDragDeg = 0, outfitClearance = false,
  bodyYawSin = 0
): void {
  'worklet';
  const shrugX = clamp(armTx, -2.4, 2.4);
  const shrugY = clamp(armTy, -3.4, 1.8);
  const uRot = -side * armRotDeg;
  const fRot = -side * foreRotDeg;

  const open = smoothstep(fRot / 98);
  const akimbo = smoothstep((uRot - 54) / 28) * smoothstep((-fRot - 8) / 48) * (1 - open);
  const clap = smoothstep((uRot - 12) / 28) * smoothstep((-fRot - 12) / 26) * (1 - akimbo) * (1 - open);
  const ext = open > akimbo ? open : akimbo;
  const totalLen = spec.upperLen + spec.foreLen;

  const defaultBareRest = spec.restBaseDeg ?? -14;
  const isOutwardRest = defaultBareRest >= 20;
  // 3/4 yaw-aware arm staging: far/left shoulder tucks subtly back while near/right combat arm leads toward foe
  const yawLead = side * bodyYawSin;
  const yawShoulderShift = bodyYawSin * (yawLead < 0 ? 2.8 : 1.4) * (1 - open * 0.45);
  const yawTuckDeg = yawLead * (yawLead > 0 ? 18 : 7) * (1 - open * 0.65);
  const yawReachFactor = 1 + yawLead * 0.07 * (1 - open * 0.5);
  const yawReadyLift = yawLead > 0 ? yawLead * 1.8 * (1 - open) : 0;

  const sx = 50 + side * (spec.shoulderDx + ext * 0.65 - (isOutwardRest ? 0 : clap * 0.5)) + shrugX * 0.45 + yawShoulderShift;
  const sy = spec.shoulderY + shrugY * 0.55 + ext * 0.7 - (isOutwardRest ? clap * 0.4 : clap * 0.9);

  const restBaseDeg = (outfitClearance ? Math.max(defaultBareRest, 11) : defaultBareRest) + yawTuckDeg;
  const idleSwayDeg = clamp(uRot, -16, 16) * 0.58 * (1 - akimbo);
  const rawTuckDeg = (restBaseDeg + idleSwayDeg - clap * (isOutwardRest ? 3 : 10)) * (1 - akimbo) + (isOutwardRest ? restBaseDeg : 6) * akimbo;
  const tuckRad = ((isOutwardRest && rawTuckDeg < defaultBareRest - 4 ? defaultBareRest - 4 : rawTuckDeg) * Math.PI) / 180;

  const lift = clamp((uRot - 30) / 70, -0.25, 1.45);
  const baseOpen = spec.baseOpenDeg ?? 102;
  const maxLift = spec.maxLiftDeg ?? 132;
  const lowCap = maxLift <= 108;
  const cheerThreshold = lowCap ? 92 : 76;
  const cheerMax = lowCap ? 14 : Math.max(14, maxLift - baseOpen - 12);
  const cheerBoost = uRot > cheerThreshold ? Math.min(cheerMax, (uRot - cheerThreshold) * (lowCap ? 0.72 : 0.85)) : 0;
  const liftGain = lowCap ? 10 : 12;
  const openDeg = Math.min(maxLift, baseOpen + Math.min(liftGain, lift * liftGain) + cheerBoost - side * wristDragDeg * 0.05);
  const openRad = (openDeg * Math.PI) / 180;

  const rBoost = clamp(reachScale, 0.9, 1.45);
  const restRadius = totalLen * ((0.72 - 0.06 * clap) * (1 - akimbo) + 0.76 * akimbo) * yawReachFactor;
  const openRadius = totalLen * ((lowCap ? 1.09 : 1.15) + (rBoost - 1) * 0.34);

  const swingRad = tuckRad + (openRad - tuckRad) * open;
  const swingRadius = restRadius + (openRadius - restRadius) * open;
  const hx = sx + side * Math.sin(swingRad) * swingRadius;
  const hy = sy + Math.cos(swingRad) * swingRadius - clap * 1.4 * (1 - open) - yawReadyLift;

  const dx = hx - sx, dy = hy - sy;
  const chordLen = Math.sqrt(dx * dx + dy * dy) || 1;
  const ux = dx / chordLen, uy = dy / chordLen;
  const perpX = side * uy, perpY = -side * ux;

  const restH = isOutwardRest ? 0.08 : 0.2 + 0.07 * clap;
  const akimboH = isOutwardRest ? 0.12 : 0.3;
  const openH = -0.17 - 0.05 * clamp(lift, 0, 1);
  const curvMix = smoothstep(isOutwardRest ? (open - 0.04) / 0.48 : (open - 0.14) / 0.26);
  const hCtrl = ((restH * (1 - akimbo) + akimboH * akimbo) * (1 - curvMix) + openH * curvMix) * chordLen;

  const c1Bulge = 0.16 + 0.68 * open + 0.45 * akimbo;
  const c2Bulge = 1.12 * (1 - open) + 0.96 * open;
  const spanU = 0.32 * (1 - akimbo) + 0.24 * akimbo;
  const c1x = sx + ux * (chordLen * spanU) + perpX * (hCtrl * c1Bulge);
  const c1y = sy + uy * (chordLen * spanU) + perpY * (hCtrl * c1Bulge);
  const c2x = hx - ux * (chordLen * spanU) + perpX * (hCtrl * c2Bulge);
  const c2y = hy - uy * (chordLen * spanU) + perpY * (hCtrl * c2Bulge) + open * (-side * wristDragDeg * 0.028);

  out[off] = sx; out[off + 1] = sy; out[off + 2] = c1x; out[off + 3] = c1y;
  out[off + 4] = c2x; out[off + 5] = c2y; out[off + 6] = hx; out[off + 7] = hy;
  out[off + 8] = clamp(pawOpen, 0, 1);
  out[off + 9] = open;
  out[off + 10] = (Math.atan2(-(hx - c2x), hy - c2y) * 180) / Math.PI;
}

export function buildLiveArmPath(
  sx: number, sy: number, c1x: number, c1y: number, c2x: number, c2y: number, hx: number, hy: number,
  rS: number, rE: number, rW: number, pawOpen: number, outwardBlend: number,
  side: -1 | 1, tipStyle: LiveArmTipStyle, mode: 0 | 1 | 2 | 3 | 4 | 5, accentFrac = 0.42
): string {
  'worklet';
  const open = clamp(pawOpen, 0, 1);
  const ob = clamp(outwardBlend, 0, 1);
  if (mode === 4 && ob >= 0.56) return '';

  const chDx = hx - sx, chDy = hy - sy;
  const chLen = Math.sqrt(chDx * chDx + chDy * chDy) || 1;
  const akGeom = ob * clamp(((chDy / chLen) - 0.44) / 0.34, 0, 1);

  const isStrokeMode = mode === 4 || mode === 5 || mode === 1;
  const tOuter0 = isStrokeMode ? 0.14 + 0.16 * ob : mode === 2 ? Math.max(0.24, 1 - accentFrac) : 0.02;
  const tInner0 = isStrokeMode ? 0.26 + 0.16 * ob : mode === 2 ? tOuter0 : 0.02;
  const plumpMult = 1 + ob * 0.08 - akGeom * 0.04;
  const rSAdj = rS * (1 + ob * 0.06), rEAdj = rE * plumpMult, rWAdj = rW * plumpMult;

  let l0x = 0, l0y = 0, l1x = 0, l1y = 0, l2x = 0, l2y = 0, l3x = 0, l3y = 0, l4x = 0, l4y = 0, l5x = 0, l5y = 0, l6x = 0, l6y = 0;
  let r0x = 0, r0y = 0, r1x = 0, r1y = 0, r2x = 0, r2y = 0, r3x = 0, r3y = 0, r4x = 0, r4y = 0, r5x = 0, r5y = 0, r6x = 0, r6y = 0;
  let startTx = 0, startTy = 1, endTx = 0, endTy = 1;

  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    const tL = tOuter0 + (1 - tOuter0) * u, mtL = 1 - tL, mtL2 = mtL * mtL, tL2 = tL * tL;
    const bxL = mtL2 * mtL * sx + 3 * mtL2 * tL * c1x + 3 * mtL * tL2 * c2x + tL2 * tL * hx;
    const byL = mtL2 * mtL * sy + 3 * mtL2 * tL * c1y + 3 * mtL * tL2 * c2y + tL2 * tL * hy;
    let txL = 3 * mtL2 * (c1x - sx) + 6 * mtL * tL * (c2x - c1x) + 3 * tL2 * (hx - c2x);
    let tyL = 3 * mtL2 * (c1y - sy) + 6 * mtL * tL * (c2y - c1y) + 3 * tL2 * (hy - c2y);
    const tmL = Math.sqrt(txL * txL + tyL * tyL) || 1;
    txL /= tmL; tyL /= tmL;
    const radL = mtL2 * rSAdj + 2 * mtL * tL * rEAdj + tL2 * rWAdj;
    const lx = r1(bxL + side * tyL * radL), ly = r1(byL - side * txL * radL);

    const tR = tInner0 + (1 - tInner0) * u, mtR = 1 - tR, mtR2 = mtR * mtR, tR2 = tR * tR;
    const bxR = mtR2 * mtR * sx + 3 * mtR2 * tR * c1x + 3 * mtR * tR2 * c2x + tR2 * tR * hx;
    const byR = mtR2 * mtR * sy + 3 * mtR2 * tR * c1y + 3 * mtR * tR2 * c2y + tR2 * tR * hy;
    let txR = 3 * mtR2 * (c1x - sx) + 6 * mtR * tR * (c2x - c1x) + 3 * tR2 * (hx - c2x);
    let tyR = 3 * mtR2 * (c1y - sy) + 6 * mtR * tR * (c2y - c1y) + 3 * tR2 * (hy - c2y);
    const tmR = Math.sqrt(txR * txR + tyR * tyR) || 1;
    txR /= tmR; tyR /= tmR;
    const radR = (mtR2 * rSAdj + 2 * mtR * tR * rEAdj + tR2 * rWAdj) * (1 - 0.1 * akGeom * Math.sin(tR * Math.PI));
    const rx = r1(bxR - side * tyR * radR), ry = r1(byR + side * txR * radR);

    if (i === 0) { l0x = lx; l0y = ly; r0x = rx; r0y = ry; startTx = txL; startTy = tyL; }
    else if (i === 1) { l1x = lx; l1y = ly; r1x = rx; r1y = ry; }
    else if (i === 2) { l2x = lx; l2y = ly; r2x = rx; r2y = ry; }
    else if (i === 3) { l3x = lx; l3y = ly; r3x = rx; r3y = ry; }
    else if (i === 4) { l4x = lx; l4y = ly; r4x = rx; r4y = ry; }
    else if (i === 5) { l5x = lx; l5y = ly; r5x = rx; r5y = ry; }
    else { l6x = lx; l6y = ly; r6x = rx; r6y = ry; endTx = txL; endTy = tyL; }
  }

  let tipSeg = '';
  const T = endTx, Ty = endTy, N = side * Ty, Ny = -side * T;
  if (tipStyle === 'salamander_3toe') {
    const effRW = rW * (1.05 + ob * 0.05 - akGeom * 0.02);
    const fLen = effRW * (0.86 + 0.14 * open), spread = 0.82 + 0.06 * open, vd = 0.62 - 0.04 * open;
    const f1x = r1(hx + T * fLen * 0.84 + N * effRW * spread), f1y = r1(hy + Ty * fLen * 0.84 + Ny * effRW * spread);
    const v1x = r1(hx + T * fLen * vd + N * effRW * 0.44), v1y = r1(hy + Ty * fLen * vd + Ny * effRW * 0.44);
    const f2x = r1(hx + T * fLen * 1.1), f2y = r1(hy + Ty * fLen * 1.1);
    const v2x = r1(hx + T * fLen * vd - N * effRW * 0.44), v2y = r1(hy + Ty * fLen * vd - Ny * effRW * 0.44);
    const f3x = r1(hx + T * fLen * 0.8 - N * effRW * spread), f3y = r1(hy + Ty * fLen * 0.8 - Ny * effRW * spread);
    tipSeg =
      ` Q ${r1(l6x + T * fLen * 0.72 + N * effRW * 0.28)} ${r1(l6y + Ty * fLen * 0.72 + Ny * effRW * 0.28)} ${f1x} ${f1y}` +
      ` Q ${r1(f1x + T * fLen * 0.22 - N * effRW * 0.34)} ${r1(f1y + Ty * fLen * 0.22 - Ny * effRW * 0.34)} ${v1x} ${v1y}` +
      ` Q ${r1(v1x + T * fLen * 0.66 + N * effRW * 0.22)} ${r1(v1y + Ty * fLen * 0.66 + Ny * effRW * 0.22)} ${f2x} ${f2y}` +
      ` Q ${r1(v2x + T * fLen * 0.66 - N * effRW * 0.22)} ${r1(v2y + Ty * fLen * 0.66 - Ny * effRW * 0.22)} ${v2x} ${v2y}` +
      ` Q ${r1(f3x + T * fLen * 0.22 + N * effRW * 0.34)} ${r1(f3y + Ty * fLen * 0.22 + Ny * effRW * 0.34)} ${f3x} ${f3y}` +
      ` Q ${r1(r6x + T * fLen * 0.68 - N * effRW * 0.26)} ${r1(r6y + Ty * fLen * 0.68 - Ny * effRW * 0.26)} ${r6x} ${r6y}`;
  } else if (tipStyle === 'flipper' || tipStyle === 'tendril') {
    const k = tipStyle === 'flipper' ? 1.65 : 1.85, ck = tipStyle === 'flipper' ? 1.05 : 1.0;
    tipSeg = ` Q ${r1(l6x + T * rW * ck)} ${r1(l6y + Ty * rW * ck)} ${r1(hx + T * rW * k)} ${r1(hy + Ty * rW * k)} Q ${r1(r6x + T * rW * ck)} ${r1(r6y + Ty * rW * ck)} ${r6x} ${r6y}`;
  } else if (tipStyle === 'claw_3' || tipStyle === 'webbed_3') {
    const effRW = rW * (1.06 + ob * 0.1), fLen = effRW * (1.05 + 0.32 * open), sp = effRW * (0.86 + 0.18 * open);
    const p1x = r1(hx + T * fLen * 0.84 + N * sp), p1y = r1(hy + Ty * fLen * 0.84 + Ny * sp);
    const p2x = r1(hx + T * fLen * 1.16), p2y = r1(hy + Ty * fLen * 1.16);
    const p3x = r1(hx + T * fLen * 0.8 - N * sp), p3y = r1(hy + Ty * fLen * 0.8 - Ny * sp);
    const m1x = r1(hx + T * fLen * 0.54 + N * effRW * 0.42), m1y = r1(hy + Ty * fLen * 0.54 + Ny * effRW * 0.42);
    const m2x = r1(hx + T * fLen * 0.54 - N * effRW * 0.42), m2y = r1(hy + Ty * fLen * 0.54 - Ny * effRW * 0.42);
    tipSeg =
      ` Q ${r1(l6x + T * effRW * 0.66)} ${r1(l6y + Ty * effRW * 0.66)} ${p1x} ${p1y}` +
      ` Q ${r1(p1x - N * effRW * 0.24)} ${r1(p1y - Ny * effRW * 0.24)} ${m1x} ${m1y}` +
      ` Q ${r1(m1x + T * fLen * 0.66)} ${r1(m1y + Ty * fLen * 0.66)} ${p2x} ${p2y}` +
      ` Q ${r1(m2x + T * fLen * 0.66)} ${r1(m2y + Ty * fLen * 0.66)} ${m2x} ${m2y}` +
      ` Q ${r1(p3x + N * effRW * 0.24)} ${r1(p3y + Ny * effRW * 0.24)} ${p3x} ${p3y}` +
      ` Q ${r1(r6x + T * effRW * 0.66)} ${r1(r6y + Ty * effRW * 0.66)} ${r6x} ${r6y}`;
  } else if (tipStyle === 'tentacle_curl') {
    const curlX = r1(hx + T * rW * 1.55 + N * rW * (0.45 + 0.65 * open));
    const curlY = r1(hy + Ty * rW * 1.55 + Ny * rW * (0.45 + 0.65 * open));
    tipSeg = ` Q ${r1(l6x + T * rW * 1.15 + N * rW * 0.55)} ${r1(l6y + Ty * rW * 1.15 + Ny * rW * 0.55)} ${curlX} ${curlY} Q ${r1(r6x + T * rW * 1.25 - N * rW * 0.15)} ${r1(r6y + Ty * rW * 1.25 - Ny * rW * 0.15)} ${r6x} ${r6y}`;
  } else {
    const dome = rW * (1.16 + 0.14 * open);
    tipSeg = ` C ${r1(l6x + T * dome)} ${r1(l6y + Ty * dome)} ${r1(r6x + T * dome)} ${r1(r6y + Ty * dome)} ${r6x} ${r6y}`;
  }

  if (mode === 4) {
    return `M ${l5x} ${l5y} Q ${r1((l5x + l6x) * 0.5)} ${r1((l5y + l6y) * 0.5)} ${l6x} ${l6y}${tipSeg} Q ${r1((r6x + r5x) * 0.5)} ${r1((r6y + r5y) * 0.5)} ${r5x} ${r5y}`;
  }

  const outerSeg =
    ` Q ${l1x} ${l1y} ${r1((l1x + l2x) * 0.5)} ${r1((l1y + l2y) * 0.5)}` +
    ` Q ${l2x} ${l2y} ${r1((l2x + l3x) * 0.5)} ${r1((l2y + l3y) * 0.5)}` +
    ` Q ${l3x} ${l3y} ${r1((l3x + l4x) * 0.5)} ${r1((l3y + l4y) * 0.5)}` +
    ` Q ${l4x} ${l4y} ${r1((l4x + l5x) * 0.5)} ${r1((l4y + l5y) * 0.5)} Q ${l5x} ${l5y} ${l6x} ${l6y}`;
  const innerFull =
    ` Q ${r5x} ${r5y} ${r1((r5x + r4x) * 0.5)} ${r1((r5y + r4y) * 0.5)}` +
    ` Q ${r4x} ${r4y} ${r1((r4x + r3x) * 0.5)} ${r1((r4y + r3y) * 0.5)}` +
    ` Q ${r3x} ${r3y} ${r1((r3x + r2x) * 0.5)} ${r1((r3y + r2y) * 0.5)}` +
    ` Q ${r2x} ${r2y} ${r1((r2x + r1x) * 0.5)} ${r1((r2y + r1y) * 0.5)} Q ${r1x} ${r1y} ${r0x} ${r0y}`;

  if (mode === 1 || mode === 5) return `M ${l0x} ${l0y}${outerSeg}${tipSeg}${innerFull}`;
  const capOffset = mode === 2 ? rE * 0.34 : -(mode === 0 ? rS * 0.28 : rS * (0.42 + 0.16 * ob));
  return `M ${l0x} ${l0y}${outerSeg}${tipSeg}${innerFull} Q ${r1((l0x + r0x) * 0.5 + startTx * capOffset)} ${r1((l0y + r0y) * 0.5 + startTy * capOffset)} ${l0x} ${l0y} Z`;
}

export function buildLiveArmRibbonPath(
  sx: number, sy: number, c1x: number, c1y: number, c2x: number, c2y: number, hx: number, hy: number,
  rS: number, rE: number, rW: number, outwardBlend: number, side: -1 | 1, strokeWidth: number
): string {
  'worklet';
  const ob = clamp(outwardBlend, 0, 1);
  if (ob >= 0.42) return '';
  const halfOuterFull = strokeWidth * 0.43 * (ob > 0.16 ? 1 - smoothstep((ob - 0.16) / 0.2) : 1);
  const halfInnerFull = strokeWidth * 0.43 * (ob > 0.18 ? 1 - smoothstep((ob - 0.18) / 0.22) : 1);
  if (halfOuterFull < 0.06 && halfInnerFull < 0.06) return '';

  const chDx = hx - sx, chDy = hy - sy;
  const chLen = Math.sqrt(chDx * chDx + chDy * chDy) || 1;
  const akGeom = ob * clamp(((chDy / chLen) - 0.44) / 0.34, 0, 1);
  const tOuter0 = 0.09 + 0.16 * ob, tInner0 = 0.14 + 0.16 * ob;
  const plumpMult = 1 + ob * 0.08 - akGeom * 0.04;
  const rSAdj = rS * (1 + ob * 0.06), rEAdj = rE * plumpMult, rWAdj = rW * plumpMult;

  let lo0x = 0, lo0y = 0, lo1x = 0, lo1y = 0, lo2x = 0, lo2y = 0, lo3x = 0, lo3y = 0, lo4x = 0, lo4y = 0, lo5x = 0, lo5y = 0, lo6x = 0, lo6y = 0;
  let li1x = 0, li1y = 0, li2x = 0, li2y = 0, li3x = 0, li3y = 0, li4x = 0, li4y = 0, li5x = 0, li5y = 0, li6x = 0, li6y = 0;
  let ro0x = 0, ro0y = 0, ro1x = 0, ro1y = 0, ro2x = 0, ro2y = 0, ro3x = 0, ro3y = 0, ro4x = 0, ro4y = 0, ro5x = 0, ro5y = 0, ro6x = 0, ro6y = 0;
  let ri1x = 0, ri1y = 0, ri2x = 0, ri2y = 0, ri3x = 0, ri3y = 0, ri4x = 0, ri4y = 0, ri5x = 0, ri5y = 0, ri6x = 0, ri6y = 0;

  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    const taper = smoothstep(u < 0.34 ? u / 0.34 : 1);
    const hwOuter = halfOuterFull * taper, hwInner = halfInnerFull * taper;

    const tL = tOuter0 + (1 - tOuter0) * u, mtL = 1 - tL, mtL2 = mtL * mtL, tL2 = tL * tL;
    const bxL = mtL2 * mtL * sx + 3 * mtL2 * tL * c1x + 3 * mtL * tL2 * c2x + tL2 * tL * hx;
    const byL = mtL2 * mtL * sy + 3 * mtL2 * tL * c1y + 3 * mtL * tL2 * c2y + tL2 * tL * hy;
    let txL = 3 * mtL2 * (c1x - sx) + 6 * mtL * tL * (c2x - c1x) + 3 * tL2 * (hx - c2x);
    let tyL = 3 * mtL2 * (c1y - sy) + 6 * mtL * tL * (c2y - c1y) + 3 * tL2 * (hy - c2y);
    const tmL = Math.sqrt(txL * txL + tyL * tyL) || 1;
    txL /= tmL; tyL /= tmL;
    const nxL = side * tyL, nyL = -side * txL;
    const radL = mtL2 * rSAdj + 2 * mtL * tL * rEAdj + tL2 * rWAdj;
    const lox = r1(bxL + nxL * (radL + hwOuter)), loy = r1(byL + nyL * (radL + hwOuter));
    const lix = r1(bxL + nxL * (radL - hwOuter)), liy = r1(byL + nyL * (radL - hwOuter));

    const tR = tInner0 + (1 - tInner0) * u, mtR = 1 - tR, mtR2 = mtR * mtR, tR2 = tR * tR;
    const bxR = mtR2 * mtR * sx + 3 * mtR2 * tR * c1x + 3 * mtR * tR2 * c2x + tR2 * tR * hx;
    const byR = mtR2 * mtR * sy + 3 * mtR2 * tR * c1y + 3 * mtR * tR2 * c2y + tR2 * tR * hy;
    let txR = 3 * mtR2 * (c1x - sx) + 6 * mtR * tR * (c2x - c1x) + 3 * tR2 * (hx - c2x);
    let tyR = 3 * mtR2 * (c1y - sy) + 6 * mtR * tR * (c2y - c1y) + 3 * tR2 * (hy - c2y);
    const tmR = Math.sqrt(txR * txR + tyR * tyR) || 1;
    txR /= tmR; tyR /= tmR;
    const nxR = side * tyR, nyR = -side * txR;
    const radR = (mtR2 * rSAdj + 2 * mtR * tR * rEAdj + tR2 * rWAdj) * (1 - 0.1 * akGeom * Math.sin(tR * Math.PI));
    const rox = r1(bxR - nxR * (radR + hwInner)), roy = r1(byR - nyR * (radR + hwInner));
    const rix = r1(bxR - nxR * (radR - hwInner)), riy = r1(byR - nyR * (radR - hwInner));

    if (i === 0) { lo0x = lox; lo0y = loy; ro0x = rox; ro0y = roy; }
    else if (i === 1) { lo1x = lox; lo1y = loy; li1x = lix; li1y = liy; ro1x = rox; ro1y = roy; ri1x = rix; ri1y = riy; }
    else if (i === 2) { lo2x = lox; lo2y = loy; li2x = lix; li2y = liy; ro2x = rox; ro2y = roy; ri2x = rix; ri2y = riy; }
    else if (i === 3) { lo3x = lox; lo3y = loy; li3x = lix; li3y = liy; ro3x = rox; ro3y = roy; ri3x = rix; ri3y = riy; }
    else if (i === 4) { lo4x = lox; lo4y = loy; li4x = lix; li4y = liy; ro4x = rox; ro4y = roy; ri4x = rix; ri4y = riy; }
    else if (i === 5) { lo5x = lox; lo5y = loy; li5x = lix; li5y = liy; ro5x = rox; ro5y = roy; ri5x = rix; ri5y = riy; }
    else { lo6x = lox; lo6y = loy; li6x = lix; li6y = liy; ro6x = rox; ro6y = roy; ri6x = rix; ri6y = riy; }
  }

  const outerRibbon = halfOuterFull >= 0.06
    ? `M ${lo0x} ${lo0y} L ${lo1x} ${lo1y} L ${lo2x} ${lo2y} L ${lo3x} ${lo3y} L ${lo4x} ${lo4y} L ${lo5x} ${lo5y} L ${lo6x} ${lo6y} L ${li6x} ${li6y} L ${li5x} ${li5y} L ${li4x} ${li4y} L ${li3x} ${li3y} L ${li2x} ${li2y} L ${li1x} ${li1y} Z`
    : '';
  const innerRibbon = halfInnerFull >= 0.06
    ? `M ${ro0x} ${ro0y} L ${ro1x} ${ro1y} L ${ro2x} ${ro2y} L ${ro3x} ${ro3y} L ${ro4x} ${ro4y} L ${ro5x} ${ro5y} L ${ro6x} ${ro6y} L ${ri6x} ${ri6y} L ${ri5x} ${ri5y} L ${ri4x} ${ri4y} L ${ri3x} ${ri3y} L ${ri2x} ${ri2y} L ${ri1x} ${ri1y} Z`
    : '';
  return outerRibbon && innerRibbon ? `${outerRibbon} ${innerRibbon}` : outerRibbon || innerRibbon;
}

function pathFromBuf(
  b: readonly number[], off: number, rS: number, rE: number, rW: number,
  side: -1 | 1, tipStyle: LiveArmTipStyle, mode: 0 | 1 | 2 | 3 | 4 | 5, accentFrac: number
): string {
  'worklet';
  return buildLiveArmPath(
    b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5],
    b[off + 6], b[off + 7], rS, rE, rW, b[off + 8], b[off + 9], side, tipStyle, mode, accentFrac
  );
}

function resolveArmFillColor(
  ref: RigFillRef | undefined, palette: CharacterPalette, gradP: string, gradS: string, silhouette: boolean
): string {
  if (silhouette) return SILHOUETTE_INK;
  if (!ref || ref === 'primary') return `url(#${gradP})`;
  if (ref === 'secondary') return `url(#${gradS})`;
  if (ref === 'accent') return palette.accent;
  if (ref === 'marking') return palette.marking;
  if (ref === 'cheek') return palette.cheek;
  if (ref === 'stroke') return palette.stroke;
  if (ref === 'none') return 'none';
  return ref;
}

export type LiveArmRenderPass = 'under' | 'fill' | 'detail' | 'both' | 'paperRim';

export interface LiveArmLayerProps {
  side: -1 | 1;
  spec: LiveArmSpec;
  armBuf?: SharedValue<number[]>;
  frameTick?: SharedValue<number>;
  palette: CharacterPalette;
  silhouette: boolean;
  uid: string;
  staticArmBuf?: readonly number[] | null;
  pass?: LiveArmRenderPass;
  suppressFingers?: boolean;
  inkScale?: number;
  rimColor?: string;
  rimExpand?: number;
}

function computeStaticArmGeometry(
  side: -1 | 1, spec: LiveArmSpec, palette: CharacterPalette, silhouette: boolean,
  uid: string, staticArmBuf: readonly number[] | null | undefined, pass: LiveArmRenderPass,
  suppressFingers: boolean, inkScale: number, rimColor: string, rimExpand: number
) {
  const off = side === -1 ? 0 : ARM_STRIDE;
  const tag = `${side < 0 ? 'l' : 'r'}-${pass}`;
  const gradP = `${uid}-larmp-${tag}`, gradS = `${uid}-larms-${tag}`;
  const init = staticArmBuf ?? makeRestArmBuffer(spec);
  const rS = spec.shoulderRadius, rE = spec.elbowRadius;
  const rW = suppressFingers ? spec.wristRadius * 0.84 : spec.wristRadius;
  const tipStyle: LiveArmTipStyle = suppressFingers ? 'plush_paw' : spec.tipStyle;
  const hasAccent = !silhouette && (pass === 'fill' || pass === 'both') && Boolean(spec.tipAccentFill && (spec.tipAccentFrac ?? 0) > 0.05);
  const accentFrac = spec.tipAccentFrac ?? 0.42;
  const accentFracSoft = Math.min(0.64, accentFrac + 0.16);
  const accentFracMid = Math.min(0.56, accentFrac + 0.05);
  const accentFracDeep = Math.max(0.24, accentFrac - 0.05);
  const baseStrokeWidth = (spec.strokeWidth ?? 1.75) * inkScale;
  const underStrokeWidth = baseStrokeWidth * 1.5;
  const rimStrokeWidth = underStrokeWidth + rimExpand * 2;
  const p = (mode: 0 | 1 | 2 | 3 | 4 | 5, frac = accentFrac) => pathFromBuf(init, off, rS, rE, rW, side, tipStyle, mode, frac);
  const initTipFade = 1 - smoothstep((init[off + 9] - 0.28) / 0.26);
  const useSecondaryPool = spec.fill === 'secondary';

  return {
    off, gradP, gradS, rS, rE, rW, tipStyle, hasAccent, accentFrac, accentFracSoft, accentFracMid, accentFracDeep,
    strokeWidth: baseStrokeWidth,
    underStrokeWidth,
    rimStrokeWidth,
    rimColor,
    poolStrokeColor: useSecondaryPool ? palette.secondaryShadow : palette.shadow,
    fallbackUnderD: pass === 'under' || pass === 'paperRim' ? p(3) : '',
    fallbackFillD: pass === 'fill' || pass === 'both' ? p(0) : '',
    fallbackRibbonD: pass === 'detail' ? buildLiveArmRibbonPath(init[off], init[off + 1], init[off + 2], init[off + 3], init[off + 4], init[off + 5], init[off + 6], init[off + 7], rS, rE, rW, init[off + 9], side, baseStrokeWidth * 0.88) : '',
    fallbackStrokeD: pass === 'detail' || pass === 'both' ? p(pass === 'detail' ? 4 : 1) : '',
    fallbackStrokeW: pass === 'detail' ? baseStrokeWidth * 0.78 * initTipFade : baseStrokeWidth * 1.65,
    fallbackAccentSoftD: hasAccent ? p(2, accentFracSoft) : '',
    fallbackAccentMidD: hasAccent ? p(2, accentFracMid) : '',
    fallbackAccentD: hasAccent ? p(2, accentFracDeep) : '',
    suppressTuckedDetail: pass === 'detail' && (spec.restBaseDeg ?? -14) >= 20,
    fillColor: resolveArmFillColor(spec.fill, palette, gradP, gradS, silhouette),
    accentColor: resolveArmFillColor(spec.tipAccentFill, palette, gradP, gradS, silhouette),
    strokeColor: silhouette ? SILHOUETTE_INK : palette.stroke,
  };
}

type StaticArmGeometry = ReturnType<typeof computeStaticArmGeometry>;

const ArmGradientDefs: React.FC<{ gradP: string; gradS: string; palette: CharacterPalette }> = ({ gradP, gradS, palette }) => {
  const pLit = palette.lit ?? palette.base;
  const pShad = palette.shadow ?? palette.base;
  const sLit = palette.secondaryLit ?? palette.secondary;
  const sShad = palette.secondaryShadow ?? palette.secondary;
  return (
    <Defs>
      <RadialGradient id={gradP} cx="0.34" cy="0.26" r="0.78" fx="0.26" fy="0.20">
        <Stop offset="0" stopColor={pLit} stopOpacity={1} />
        <Stop offset="0.30" stopColor={lerpHexColor(pLit, palette.base, 0.55)} stopOpacity={1} />
        <Stop offset="0.58" stopColor={palette.base} stopOpacity={1} />
        <Stop offset="0.82" stopColor={lerpHexColor(palette.base, pShad, 0.48)} stopOpacity={1} />
        <Stop offset="1" stopColor={pShad} stopOpacity={1} />
      </RadialGradient>
      <RadialGradient id={gradS} cx="0.34" cy="0.26" r="0.78" fx="0.26" fy="0.20">
        <Stop offset="0" stopColor={sLit} stopOpacity={1} />
        <Stop offset="0.30" stopColor={lerpHexColor(sLit, palette.secondary, 0.55)} stopOpacity={1} />
        <Stop offset="0.58" stopColor={palette.secondary} stopOpacity={1} />
        <Stop offset="0.82" stopColor={lerpHexColor(palette.secondary, sShad, 0.48)} stopOpacity={1} />
        <Stop offset="1" stopColor={sShad} stopOpacity={1} />
      </RadialGradient>
    </Defs>
  );
};

const StaticLiveArmContent: React.FC<{
  geom: StaticArmGeometry; silhouette: boolean; pass: LiveArmRenderPass;
}> = memo(({ geom, silhouette, pass }) => {
  if (pass === 'paperRim') {
    return geom.fallbackUnderD ? <Path d={geom.fallbackUnderD} fill={geom.rimColor} stroke={geom.rimColor} strokeWidth={geom.rimStrokeWidth} strokeLinecap="round" strokeLinejoin="round" /> : null;
  }
  if (pass === 'under') {
    return geom.fallbackUnderD ? <Path d={geom.fallbackUnderD} fill={geom.strokeColor} stroke={geom.strokeColor} strokeWidth={geom.underStrokeWidth} strokeLinecap="round" strokeLinejoin="round" /> : null;
  }
  if (pass === 'detail') {
    return (
      <>
        {geom.fallbackRibbonD ? <Path d={geom.fallbackRibbonD} fill={geom.strokeColor} stroke="none" /> : null}
        {geom.fallbackStrokeD && geom.fallbackStrokeW > 0.02 ? <Path d={geom.fallbackStrokeD} fill="none" stroke={geom.strokeColor} strokeWidth={geom.fallbackStrokeW} strokeLinecap="round" strokeLinejoin="round" /> : null}
      </>
    );
  }
  return (
    <>
      {pass === 'both' && geom.fallbackStrokeD && <Path d={geom.fallbackStrokeD} fill="none" stroke={geom.strokeColor} strokeWidth={geom.underStrokeWidth} strokeLinecap="round" strokeLinejoin="round" />}
      <Path
        d={geom.fallbackFillD}
        fill={geom.fillColor}
        stroke={silhouette ? 'none' : geom.poolStrokeColor}
        strokeWidth={silhouette ? 0 : 1.5}
        strokeOpacity={silhouette ? 0 : 0.24}
        strokeLinejoin="round"
      />
      {geom.hasAccent && (
        <>
          <Path d={geom.fallbackAccentSoftD} fill={geom.accentColor} opacity={0.22} stroke="none" />
          <Path d={geom.fallbackAccentMidD} fill={geom.accentColor} opacity={0.5} stroke="none" />
          <Path d={geom.fallbackAccentD} fill={geom.accentColor} stroke="none" />
        </>
      )}
    </>
  );
});
StaticLiveArmContent.displayName = 'StaticLiveArmContent';

function useArmPathProps(
  armBuf: SharedValue<number[]>, frameTick: SharedValue<number>,
  off: number, rS: number, rE: number, rW: number, side: -1 | 1, tipStyle: LiveArmTipStyle,
  mode: 0 | 1 | 2 | 3 | 4 | 5, frac: number, fallbackD: string
) {
  return useAnimatedProps(() => ({
    d: frameTick.value < 0 ? fallbackD : pathFromBuf(armBuf.value, off, rS, rE, rW, side, tipStyle, mode, frac),
  }));
}

interface DynamicPassProps {
  side: -1 | 1;
  geom: StaticArmGeometry;
  armBuf: SharedValue<number[]>;
  frameTick: SharedValue<number>;
}

const DynamicPaperRimPath: React.FC<DynamicPassProps> = memo(({ side, geom, armBuf, frameTick }) => {
  const rimProps = useArmPathProps(armBuf, frameTick, geom.off, geom.rS, geom.rE, geom.rW, side, geom.tipStyle, 3, geom.accentFrac, geom.fallbackUnderD);
  return (
    <AnimatedPath
      d={geom.fallbackUnderD}
      animatedProps={rimProps}
      fill={geom.rimColor}
      stroke={geom.rimColor}
      strokeWidth={geom.rimStrokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
});
DynamicPaperRimPath.displayName = 'DynamicPaperRimPath';

const DynamicUnderPath: React.FC<DynamicPassProps> = memo(({ side, geom, armBuf, frameTick }) => {
  const underProps = useArmPathProps(armBuf, frameTick, geom.off, geom.rS, geom.rE, geom.rW, side, geom.tipStyle, 3, geom.accentFrac, geom.fallbackUnderD);
  return (
    <AnimatedPath
      d={geom.fallbackUnderD}
      animatedProps={underProps}
      fill={geom.strokeColor}
      stroke={geom.strokeColor}
      strokeWidth={geom.underStrokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
});
DynamicUnderPath.displayName = 'DynamicUnderPath';

const DynamicDetailPaths: React.FC<DynamicPassProps> = memo(({ side, geom, armBuf, frameTick }) => {
  const { off, rS, rE, rW, tipStyle, accentFrac, strokeWidth, fallbackRibbonD, fallbackStrokeD, fallbackStrokeW, strokeColor } = geom;
  const ribbonProps = useAnimatedProps(() => {
    if (frameTick.value < 0) return { d: fallbackRibbonD };
    const b = armBuf.value;
    return { d: buildLiveArmRibbonPath(b[off], b[off + 1], b[off + 2], b[off + 3], b[off + 4], b[off + 5], b[off + 6], b[off + 7], rS, rE, rW, b[off + 9], side, strokeWidth * 0.88) };
  });
  const strokeProps = useAnimatedProps(() => {
    if (frameTick.value < 0) return { d: fallbackStrokeD, strokeWidth: fallbackStrokeW };
    const b = armBuf.value;
    const fade = 1 - smoothstep((b[off + 9] - 0.28) / 0.26);
    if (fade <= 0.02) return { d: '', strokeWidth: 0 };
    return { d: pathFromBuf(b, off, rS, rE, rW, side, tipStyle, 4, accentFrac), strokeWidth: strokeWidth * 0.78 * fade };
  });
  return (
    <>
      <AnimatedPath d={fallbackRibbonD} animatedProps={ribbonProps} fill={strokeColor} stroke="none" />
      <AnimatedPath d={fallbackStrokeD} animatedProps={strokeProps} fill="none" stroke={strokeColor} strokeWidth={fallbackStrokeW} strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
});
DynamicDetailPaths.displayName = 'DynamicDetailPaths';

const DynamicBothStrokePath: React.FC<DynamicPassProps> = memo(({ side, geom, armBuf, frameTick }) => {
  const strokeProps = useArmPathProps(armBuf, frameTick, geom.off, geom.rS, geom.rE, geom.rW, side, geom.tipStyle, 1, geom.accentFrac, geom.fallbackStrokeD);
  return (
    <AnimatedPath
      d={geom.fallbackStrokeD}
      animatedProps={strokeProps}
      fill="none"
      stroke={geom.strokeColor}
      strokeWidth={geom.underStrokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
});
DynamicBothStrokePath.displayName = 'DynamicBothStrokePath';

const DynamicFillPath: React.FC<DynamicPassProps & { silhouette: boolean }> = memo(({ side, geom, armBuf, frameTick, silhouette }) => {
  const fillProps = useArmPathProps(armBuf, frameTick, geom.off, geom.rS, geom.rE, geom.rW, side, geom.tipStyle, 0, geom.accentFrac, geom.fallbackFillD);
  return (
    <AnimatedPath
      d={geom.fallbackFillD}
      animatedProps={fillProps}
      fill={geom.fillColor}
      stroke={silhouette ? 'none' : geom.poolStrokeColor}
      strokeWidth={silhouette ? 0 : 1.5}
      strokeOpacity={silhouette ? 0 : 0.24}
      strokeLinejoin="round"
    />
  );
});
DynamicFillPath.displayName = 'DynamicFillPath';

const DynamicAccentPaths: React.FC<DynamicPassProps> = memo(({ side, geom, armBuf, frameTick }) => {
  const { off, rS, rE, rW, tipStyle, accentFracSoft, accentFracMid, accentFracDeep, fallbackAccentSoftD, fallbackAccentMidD, fallbackAccentD, accentColor } = geom;
  const accentSoftProps = useArmPathProps(armBuf, frameTick, off, rS, rE, rW, side, tipStyle, 2, accentFracSoft, fallbackAccentSoftD);
  const accentMidProps = useArmPathProps(armBuf, frameTick, off, rS, rE, rW, side, tipStyle, 2, accentFracMid, fallbackAccentMidD);
  const accentProps = useArmPathProps(armBuf, frameTick, off, rS, rE, rW, side, tipStyle, 2, accentFracDeep, fallbackAccentD);
  return (
    <>
      <AnimatedPath d={fallbackAccentSoftD} animatedProps={accentSoftProps} fill={accentColor} opacity={0.22} stroke="none" />
      <AnimatedPath d={fallbackAccentMidD} animatedProps={accentMidProps} fill={accentColor} opacity={0.5} stroke="none" />
      <AnimatedPath d={fallbackAccentD} animatedProps={accentProps} fill={accentColor} stroke="none" />
    </>
  );
});
DynamicAccentPaths.displayName = 'DynamicAccentPaths';

const AnimatedLiveArmContent: React.FC<{
  side: -1 | 1; geom: StaticArmGeometry; armBuf: SharedValue<number[]>; frameTick: SharedValue<number>;
  silhouette: boolean; pass: LiveArmRenderPass;
}> = memo(({ side, geom, armBuf, frameTick, silhouette, pass }) => {
  if (pass === 'paperRim') {
    return <DynamicPaperRimPath side={side} geom={geom} armBuf={armBuf} frameTick={frameTick} />;
  }
  if (pass === 'under') {
    return <DynamicUnderPath side={side} geom={geom} armBuf={armBuf} frameTick={frameTick} />;
  }
  if (pass === 'detail') {
    return <DynamicDetailPaths side={side} geom={geom} armBuf={armBuf} frameTick={frameTick} />;
  }
  return (
    <>
      {pass === 'both' && <DynamicBothStrokePath side={side} geom={geom} armBuf={armBuf} frameTick={frameTick} />}
      <DynamicFillPath side={side} geom={geom} armBuf={armBuf} frameTick={frameTick} silhouette={silhouette} />
      {geom.hasAccent && <DynamicAccentPaths side={side} geom={geom} armBuf={armBuf} frameTick={frameTick} />}
    </>
  );
});
AnimatedLiveArmContent.displayName = 'AnimatedLiveArmContent';

export const LiveArmLayer: React.FC<LiveArmLayerProps> = memo(
  ({
    side, spec, armBuf, frameTick, palette, silhouette, uid, staticArmBuf,
    pass = 'both', suppressFingers = false, inkScale = 1,
    rimColor = DIE_CUT_CARDSTOCK, rimExpand = 2.1,
  }) => {
    const geom = computeStaticArmGeometry(side, spec, palette, silhouette, uid, staticArmBuf, pass, suppressFingers, inkScale, rimColor, rimExpand);
    if (geom.suppressTuckedDetail || (pass !== 'under' && silhouette)) return null;
    const isStatic = Boolean(staticArmBuf || !armBuf || !frameTick);
    if (isStatic && pass === 'detail' && !geom.fallbackRibbonD && (!geom.fallbackStrokeD || geom.fallbackStrokeW <= 0.02)) {
      return null;
    }
    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <Svg width="100%" height="100%" viewBox="0 0 100 100" style={styles.svg} pointerEvents="none">
          {!silhouette && (pass === 'fill' || pass === 'both') && <ArmGradientDefs gradP={geom.gradP} gradS={geom.gradS} palette={palette} />}
          {isStatic ? (
            <StaticLiveArmContent geom={geom} silhouette={silhouette} pass={pass} />
          ) : (
            <AnimatedLiveArmContent side={side} geom={geom} armBuf={armBuf!} frameTick={frameTick!} silhouette={silhouette} pass={pass} />
          )}
        </Svg>
      </View>
    );
  }
);
LiveArmLayer.displayName = 'LiveArmLayer';

const styles = StyleSheet.create({
  svg: { ...StyleSheet.absoluteFillObject, overflow: 'visible' },
});
