#!/usr/bin/env node
/** Motion capture analyzer: timeline, element curves, machine hints, and SPRITE-POP continuity gate. */
import fs from 'node:fs';
import path from 'node:path';
import { activeRange, decodePng, frameName, png, readJson, round, runCli, sparkline } from './lib.mjs';
import { resolveShot } from './shots.mjs';

export const RULES = {
  responseFrames: 6, deadFrames: 12, linearMinFrames: 6, linearCv: 0.2, hardStopRatio: 0.55,
  minTravel: 4, minScale: 0.04, minOpacity: 0.1, minRotation: 3, allAtOnce: 4,
  spritePopSpikeMult: 3.8, spritePopMinAbsL1: 5.5, spritePopMinAbsRms: 14, spritePopCentroidRatio: 0.1,
  spriteActiveStepMinL1: 1.0, spriteRollingWindow: 16, spriteAutoClipShare: 0.25,
  spriteBridgeMinRun: 3, spriteBridgeNeighborRatio: 0.45, spriteBridgeMaxAbsL1: 13.5,
  spriteCadenceMinTicks: 3, spriteCadenceMinGap: 2, spriteCadenceMaxGap: 6,
  spriteCadenceMaxOutlierMult: 1.45, spriteCadenceMaxAbsL1: 22,
};

const mean = a => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const std = a => { const m = mean(a); return Math.sqrt(mean(a.map(v => (v - m) ** 2))); };
const median = a => {
  if (!a.length) return 0;
  const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const rgbDist = (d, o, r, g, b) => Math.abs(d[o] - r) + Math.abs(d[o + 1] - g) + Math.abs(d[o + 2] - b);

function sampleBilinear(img, fx, fy, out, offset) {
  const { width, height, data } = img;
  const x = Math.max(0, Math.min(width - 1, fx)), y = Math.max(0, Math.min(height - 1, fy));
  const x0 = Math.floor(x), y0 = Math.floor(y), x1 = Math.min(width - 1, x0 + 1), y1 = Math.min(height - 1, y0 + 1);
  const tx = x - x0, ty = y - y0;
  const w00 = (1 - tx) * (1 - ty), w10 = tx * (1 - ty), w01 = (1 - tx) * ty, w11 = tx * ty;
  const o00 = (y0 * width + x0) * 4, o10 = (y0 * width + x1) * 4, o01 = (y1 * width + x0) * 4, o11 = (y1 * width + x1) * 4;
  for (let c = 0; c < 4; c++) out[offset + c] = Math.round(data[o00 + c] * w00 + data[o10 + c] * w10 + data[o01 + c] * w01 + data[o11 + c] * w11);
}

export function cropStabilizedFrame(img, cx, cy, width, height) {
  const w = Math.max(8, Math.floor(width)), h = Math.max(8, Math.floor(height));
  const data = new Uint8Array(w * h * 4), xStart = cx - w / 2, yStart = cy - h / 2;
  for (let y = 0, o = 0; y < h; y++)
    for (let x = 0; x < w; x++, o += 4) sampleBilinear(img, xStart + x, yStart + y, data, o);
  return { width: w, height: h, data };
}

export const SPRITE_VIEWPORT_KEYS = ['fighter-sprite-viewport', 'enemy-sprite-viewport'];
const SPRITE_VIEWPORT_TRACK_PREFIXES = {
  'fighter-sprite-viewport': ['fighter-sprite-viewport', 'main-menu-mascot', 'adventure-run-fighter', 'fighter-avatar'],
  'enemy-sprite-viewport': ['enemy-sprite-viewport', 'adventure-run-enemy', 'preview-enemy-avatar', 'results-enemy-avatar', 'enemy-avatar'],
};

function matchesTrackPrefix(label, pref) {
  if (typeof label !== 'string' || label.includes('"')) return false;
  const norm = label.startsWith('#') ? label.slice(1) : label;
  return norm.startsWith(pref) && (norm.length === pref.length || '› [.'.includes(norm[pref.length]));
}

export function resolveSpriteViewport(capture, preferredKey = null) {
  const regions = capture?.regions;
  if (typeof preferredKey === 'string' && preferredKey.length) {
    return { key: preferredKey, region: Array.isArray(regions?.[preferredKey]) ? regions[preferredKey] : null };
  }
  let bestKey = null, bestRegion = null, bestArea = -1;
  if (regions && typeof regions === 'object') {
    for (const key of SPRITE_VIEWPORT_KEYS) {
      const reg = regions[key];
      if (!Array.isArray(reg) || reg.length < 4) continue;
      const area = Math.max(0, reg[2]) * Math.max(0, reg[3]);
      if (area > bestArea) { bestArea = area; bestKey = key; bestRegion = reg; }
    }
  }
  if (bestKey) return { key: bestKey, region: bestRegion };
  if (Array.isArray(capture?.tracks)) {
    for (const key of SPRITE_VIEWPORT_KEYS) {
      if (capture.tracks.some(t => (SPRITE_VIEWPORT_TRACK_PREFIXES[key] ?? [key]).some(p => matchesTrackPrefix(t?.label, p)))) return { key, region: null };
    }
  }
  return { key: null, region: null };
}

const sampleByFrame = (byFrame, fallback, totalFrames, mapRow) => {
  const out = [];
  let last = byFrame.get(0) ?? fallback;
  for (let i = 0; i < totalFrames; i++) { last = byFrame.get(i) ?? last; out.push(mapRow(last)); }
  return out;
};

function resolveTrackedViewportCrops(capture, inset = 0, preferredViewportKey = null) {
  if (!Array.isArray(capture?.tracks) || !capture.tracks.length) return null;
  const { key: vpKey, region: vp } = resolveSpriteViewport(capture, preferredViewportKey);
  if (!vpKey) return null;
  const dpr = capture.dpr ?? 1, hasReg = Array.isArray(vp) && vp.length >= 4 && vp[2] > 0 && vp[3] > 0;
  const maxDim = (hasReg ? Math.max(vp[2], vp[3]) : Math.max(capture.size?.width ?? 256, capture.size?.height ?? 256)) * 1.25;
  const minDim = hasReg ? Math.min(vp[2], vp[3]) * 0.55 : 16;

  let chosen = [];
  for (const pref of SPRITE_VIEWPORT_TRACK_PREFIXES[vpKey] ?? [vpKey]) {
    chosen = capture.tracks.filter(t => matchesTrackPrefix(t?.label, pref) && t.s?.length && t.s[0][3] >= minDim && t.s[0][4] >= minDim && t.s[0][3] <= maxDim && t.s[0][4] <= maxDim);
    if (chosen.length) break;
  }
  if (!chosen.length) return null;
  const byFrame = new Map();
  for (const t of chosen) for (const r of t.s) if (!byFrame.has(r[0]) || r[5] > byFrame.get(r[0])[5]) byFrame.set(r[0], r);
  if (byFrame.size < Math.max(2, capture.frames * 0.5)) return null;
  const samples = [...byFrame.values()];
  return {
    key: vpKey,
    cropW: Math.max(16, Math.floor((median(samples.map(r => r[3])) - inset * 2) * dpr)),
    cropH: Math.max(16, Math.floor((median(samples.map(r => r[4])) - inset * 2) * dpr)),
    centers: sampleByFrame(byFrame, samples[0], capture.frames, r => ({ cx: r[1] * dpr, cy: r[2] * dpr })),
  };
}

const insetRoiBox = (roi, inset) =>
  !roi || !inset || inset <= 0 ? roi : { x: roi.x + inset, y: roi.y + inset, width: Math.max(16, roi.width - inset * 2), height: Math.max(16, roi.height - inset * 2) };

function resolveStageShakeOffsets(capture) {
  if (!Array.isArray(capture?.tracks) || !capture.tracks.length || !capture.frames) return null;
  const minSamples = Math.max(2, capture.frames * 0.5);
  const refTrack = ['#run-foe-hp-trail', '#run-foe-hp-fill', '#run-stage-backdrop', '#run-stage']
    .map(p => capture.tracks.find(t => typeof t?.label === 'string' && t.label.startsWith(p) && t.s?.length >= minSamples)).find(Boolean);
  if (!refTrack) return null;
  const dpr = capture.dpr ?? 1, byFrame = new Map(refTrack.s.map(r => [r[0], r])), r0 = byFrame.get(0) ?? refTrack.s[0];
  const left0 = r0[1] - r0[3] / 2, y0 = r0[2];
  let maxAbsDx = 0, maxPosDy = 0, minNegDy = 0;
  const offsets = sampleByFrame(byFrame, r0, capture.frames, r => {
    const dx = (r[1] - r[3] / 2 - left0) * dpr, dy = (r[2] - y0) * dpr;
    maxAbsDx = Math.max(maxAbsDx, Math.abs(dx)); maxPosDy = Math.max(maxPosDy, dy); minNegDy = Math.min(minNegDy, dy);
    return { dx, dy };
  });
  return Math.max(maxAbsDx, maxPosDy, Math.abs(minNegDy)) < 0.5 ? null : { offsets, maxAbsDx, maxPosDy, minNegDy };
}

function clampRoi(roi, width, height) {
  if (!roi) return { x: 0, y: 0, width, height };
  const [rx, ry, rw, rh] = Array.isArray(roi) ? roi : [roi.x, roi.y, roi.width, roi.height];
  const x0 = Math.max(0, Math.min(width - 1, Math.floor(rx ?? 0))), y0 = Math.max(0, Math.min(height - 1, Math.floor(ry ?? 0)));
  const x1 = Math.max(x0 + 1, Math.min(width, Math.ceil((rx ?? 0) + (rw ?? width)))), y1 = Math.max(y0 + 1, Math.min(height, Math.ceil((ry ?? 0) + (rh ?? height))));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

function computeFrameStepDiff(prevImg, currImg, roi) {
  const { width } = currImg, a = prevImg.data, b = currImg.data;
  const x0 = roi.x, y0 = roi.y, x1 = roi.x + roi.width, y1 = roi.y + roi.height;
  let sumL1 = 0, sumSq = 0, count = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0, o = (y * width + x0) * 4; x < x1; x++, o += 4) {
      const aA = a[o + 3], aB = b[o + 3];
      if (aA === 255 && aB === 255) {
        const dr = Math.abs(a[o] - b[o]), dg = Math.abs(a[o + 1] - b[o + 1]), db = Math.abs(a[o + 2] - b[o + 2]);
        sumL1 += (dr + dg + db) / 3; sumSq += (dr * dr + dg * dg + db * db) / 3;
      } else {
        const dr = Math.abs((a[o] * aA - b[o] * aB) / 255), dg = Math.abs((a[o + 1] * aA - b[o + 1] * aB) / 255), db = Math.abs((a[o + 2] * aA - b[o + 2] * aB) / 255), da = Math.abs(aA - aB);
        sumL1 += (dr + dg + db + da) / 4; sumSq += (dr * dr + dg * dg + db * db + da * da) / 4;
      }
      count++;
    }
  }
  return { l1: count ? sumL1 / count : 0, rms: count ? Math.sqrt(sumSq / count) : 0 };
}

function sampleRoiBorder(img, roi) {
  const { width, data: d } = img, x0 = roi.x, y0 = roi.y, x1 = roi.x + roi.width, y1 = roi.y + roi.height, total = roi.width * roi.height;
  if (total <= 0) return { mode: 'per-row', bgR: 0, bgG: 0, bgB: 0 };
  let transparent = 0;
  for (let y = y0; y < y1; y++) for (let x = x0, o = (y * width + x0) * 4; x < x1; x++, o += 4) if (d[o + 3] < 24) transparent++;
  if (transparent / total >= 0.15) return { mode: 'alpha', bgR: 0, bgG: 0, bgB: 0 };
  const bR = [], bG = [], bB = [];
  const push = (x, y) => { const o = (y * width + x) * 4; bR.push(d[o]); bG.push(d[o + 1]); bB.push(d[o + 2]); };
  for (let x = x0; x < x1; x++) { push(x, y0); if (y1 - 1 !== y0) push(x, y1 - 1); }
  for (let y = y0 + 1; y < y1 - 1; y++) { push(x0, y); if (x1 - 1 !== x0) push(x1 - 1, y); }
  const bgR = median(bR), bgG = median(bG), bgB = median(bB);
  let uniform = 0;
  for (let i = 0; i < bR.length; i++) if (Math.abs(bR[i] - bgR) + Math.abs(bG[i] - bgG) + Math.abs(bB[i] - bgB) <= 36) uniform++;
  return { mode: bR.length > 0 && uniform / bR.length >= 0.5 ? 'uniform' : 'per-row', bgR, bgG, bgB };
}

function resolveSequenceBgModel(frames, roi, width, height) {
  let alpha = 0, uniform = 0, total = 0;
  const rs = [], gs = [], bs = [];
  for (const img of frames) {
    if (!img || img.width !== width || img.height !== height) continue;
    total++;
    const info = sampleRoiBorder(img, roi);
    if (info.mode === 'alpha') alpha++;
    else if (info.mode === 'uniform') { uniform++; rs.push(info.bgR); gs.push(info.bgG); bs.push(info.bgB); }
  }
  const n = total || 1;
  return alpha > n * 0.5 ? { mode: 'alpha' } : uniform >= n * 0.5 && rs.length ? { mode: 'uniform', bgR: median(rs), bgG: median(gs), bgB: median(bs) } : { mode: 'per-row' };
}

function computeForegroundCentroid(img, roi, bgModel = null) {
  const { width, data: d } = img, x0 = roi.x, y0 = roi.y, x1 = roi.x + roi.width, y1 = roi.y + roi.height, total = roi.width * roi.height;
  if (total <= 0) return null;
  const model = bgModel ?? sampleRoiBorder(img, roi);
  let sx = 0, sy = 0, sw = 0;
  for (let y = y0; y < y1; y++) {
    const oL = (y * width + x0) * 4, oR = (y * width + x1 - 1) * 4;
    const mR = (d[oL] + d[oR]) * 0.5, mG = (d[oL + 1] + d[oR + 1]) * 0.5, mB = (d[oL + 2] + d[oR + 2]) * 0.5;
    for (let x = x0, o = oL; x < x1; x++, o += 4) {
      let w = 0;
      if (model.mode === 'alpha') { if (d[o + 3] >= 24) w = d[o + 3] / 255; }
      else if (model.mode === 'uniform') { if (rgbDist(d, o, model.bgR, model.bgG, model.bgB) > 42) w = 1; }
      else if (Math.min(rgbDist(d, o, d[oL], d[oL + 1], d[oL + 2]), rgbDist(d, o, d[oR], d[oR + 1], d[oR + 2]), rgbDist(d, o, mR, mG, mB)) > 48) w = 1;
      if (w > 0) { sx += (x - x0) * w; sy += (y - y0) * w; sw += w; }
    }
  }
  return sw >= Math.max(12, total * 0.005) ? { cx: sx / sw, cy: sy / sw, mass: sw } : null;
}

export function detectSpritePops(frames, options = {}) {
  const valid = Array.isArray(frames) ? frames.filter(Boolean) : [];
  const {
    who = 'fighter-sprite-viewport', snapFrames = [], maxSpikeMult = RULES.spritePopSpikeMult,
    maxCentroidShiftRatio = RULES.spritePopCentroidRatio, minAbsL1 = RULES.spritePopMinAbsL1,
    minAbsRms = RULES.spritePopMinAbsRms, activeStepMinL1 = RULES.spriteActiveStepMinL1,
    rollingWindow = RULES.spriteRollingWindow, startFrame = 0,
  } = options;
  if (valid.length < 2) {
    const roi = valid[0] ? clampRoi(options.roi, valid[0].width, valid[0].height) : { x: 0, y: 0, width: 0, height: 0 };
    return { findings: [], steps: [], summary: { who, roi, globalMedianL1: 0, maxSpikeMult: 0, maxCentroidShiftPx: 0, maxCentroidShiftRatio: 0, popCount: 0 } };
  }

  const { width, height } = valid[0], roi = clampRoi(options.roi, width, height);
  const snapSet = new Set(snapFrames.map(Number).filter(Number.isFinite));
  const bgModel = resolveSequenceBgModel(valid, roi, width, height);
  const centroids = valid.map(img => (img.width === width && img.height === height ? computeForegroundCentroid(img, roi, bgModel) : null));
  const rawSteps = [];
  for (let i = 1; i < valid.length; i++) {
    const prev = valid[i - 1], curr = valid[i];
    if (prev.width !== width || prev.height !== height || curr.width !== width || curr.height !== height) continue;
    const frame = startFrame + i, { l1, rms } = computeFrameStepDiff(prev, curr, roi);
    const cP = centroids[i - 1], cC = centroids[i], dcx = cP && cC ? cC.cx - cP.cx : 0, dcy = cP && cC ? cC.cy - cP.cy : 0;
    const centroidShiftPx = Math.hypot(dcx, dcy);
    rawSteps.push({ frame, l1, rms, dcx, dcy, centroidShiftPx, centroidShiftRatio: centroidShiftPx / Math.max(1, roi.width), snapped: snapSet.has(frame) });
  }

  const nonSnapActive = rawSteps.filter(s => !s.snapped && s.l1 >= activeStepMinL1).map(s => s.l1);
  const globalMedianL1 = nonSnapActive.length ? median(nonSnapActive) : activeStepMinL1;
  const cadenceTicks = [], cadenceTickSet = new Set();
  for (let j = 0; j < rawSteps.length; j++) {
    const cur = rawSteps[j];
    if (cur.snapped || cur.l1 < minAbsL1) continue;
    const pL1 = j > 0 && !rawSteps[j - 1].snapped ? rawSteps[j - 1].l1 : 0;
    const nL1 = j + 1 < rawSteps.length && !rawSteps[j + 1].snapped ? rawSteps[j + 1].l1 : 0;
    if (cur.l1 >= pL1 && cur.l1 >= nL1) { cadenceTicks.push(j); cadenceTickSet.add(j); }
  }

  const isValidCadenceAnchor = anchorIdx => {
    const anchor = rawSteps[anchorIdx];
    if (!anchor || anchor.snapped || anchor.l1 > RULES.spriteCadenceMaxAbsL1 || !cadenceTickSet.has(anchorIdx)) return false;
    const lo = Math.max(0, anchorIdx - rollingWindow), hi = Math.min(rawSteps.length - 1, anchorIdx + rollingWindow);
    const localTicks = cadenceTicks.filter(idx => idx >= lo && idx <= hi), pos = localTicks.indexOf(anchorIdx);
    if (pos < 0) return false;
    const inGap = (a, b) => b - a >= RULES.spriteCadenceMinGap && b - a <= RULES.spriteCadenceMaxGap;
    let s = pos, e = pos;
    while (s > 0 && inGap(localTicks[s - 1], localTicks[s])) s--;
    while (e + 1 < localTicks.length && inGap(localTicks[e], localTicks[e + 1])) e++;
    const chain = localTicks.slice(s, e + 1);
    if (chain.length < RULES.spriteCadenceMinTicks) return false;
    const med = median(chain.filter(idx => idx !== anchorIdx).map(idx => rawSteps[idx].l1));
    return med > 0 && anchor.l1 <= med * RULES.spriteCadenceMaxOutlierMult;
  };

  const findings = [], steps = [];
  let worstSpikeMult = 0, worstCentroidPx = 0, worstCentroidRatio = 0;
  for (let k = 0; k < rawSteps.length; k++) {
    const s = rawSteps[k];
    const poolOf = (lo, hi) => rawSteps.slice(lo, hi + 1).filter((r, idx) => lo + idx !== k && !r.snapped && r.l1 >= activeStepMinL1).map(r => r.l1);
    const localPool = poolOf(Math.max(0, k - rollingWindow), Math.min(rawSteps.length - 1, k + rollingWindow));
    const pool = localPool.length >= 3 ? localPool : poolOf(0, rawSteps.length - 1);
    const baselineL1 = Math.max(pool.length >= 3 ? median(pool) : activeStepMinL1, activeStepMinL1);
    const spikeMult = s.l1 / baselineL1, bridgeFloor = activeStepMinL1 * 2;
    let runLen = 0;
    if (!s.snapped && s.l1 >= bridgeFloor) {
      runLen = 1;
      for (let j = k - 1; j >= 0 && !rawSteps[j].snapped && rawSteps[j].l1 >= bridgeFloor; j--) runLen++;
      for (let j = k + 1; j < rawSteps.length && !rawSteps[j].snapped && rawSteps[j].l1 >= bridgeFloor; j++) runLen++;
    }
    const maxNbrL1 = Math.max(k > 0 && !rawSteps[k - 1].snapped ? rawSteps[k - 1].l1 : 0, k + 1 < rawSteps.length && !rawSteps[k + 1].snapped ? rawSteps[k + 1].l1 : 0);
    const isCentroidJump = !s.snapped && s.centroidShiftRatio > maxCentroidShiftRatio && s.l1 >= activeStepMinL1;
    const isBridge = !isCentroidJump && runLen >= RULES.spriteBridgeMinRun && maxNbrL1 >= s.l1 * RULES.spriteBridgeNeighborRatio && s.l1 < RULES.spriteBridgeMaxAbsL1;
    const isCadence = !s.snapped && !isCentroidJump && s.l1 <= RULES.spriteCadenceMaxAbsL1 &&
      (isValidCadenceAnchor(k) || (k > 0 && s.l1 <= rawSteps[k - 1].l1 && isValidCadenceAnchor(k - 1)) || (k + 1 < rawSteps.length && s.l1 <= rawSteps[k + 1].l1 && isValidCadenceAnchor(k + 1)));
    const isPixelSpike = !s.snapped && !isBridge && !isCadence && spikeMult > maxSpikeMult && s.l1 >= minAbsL1 && s.rms >= minAbsRms;
    const popped = isPixelSpike || isCentroidJump;

    if (!s.snapped) { worstSpikeMult = Math.max(worstSpikeMult, spikeMult); worstCentroidPx = Math.max(worstCentroidPx, s.centroidShiftPx); worstCentroidRatio = Math.max(worstCentroidRatio, s.centroidShiftRatio); }
    const row = { frame: s.frame, l1: round(s.l1, 2), rms: round(s.rms, 2), baselineL1: round(baselineL1, 2), spikeMult: round(spikeMult, 2), dcx: round(s.dcx, 2), dcy: round(s.dcy, 2), centroidShiftPx: round(s.centroidShiftPx, 2), centroidShiftRatio: round(s.centroidShiftRatio, 4) };
    steps.push({ ...row, snapped: s.snapped, popped });
    if (popped) {
      const reason = isPixelSpike && isCentroidJump ? 'both' : isPixelSpike ? 'pixel-spike' : 'centroid-jump';
      const l1Desc = `L1 ${round(s.l1, 1)} / RMS ${round(s.rms, 1)} = ${round(spikeMult, 1)}× rolling median ${round(baselineL1, 1)}`;
      const cDesc = `${round(s.centroidShiftPx, 1)} px (${round(s.centroidShiftRatio * 100, 1)}% of ${roi.width} px width; dx ${round(s.dcx, 1)}, dy ${round(s.dcy, 1)})`;
      const text = reason === 'both' ? `sprite popped in 1 frame (pixel ${l1Desc}; centroid jumped ${cDesc}). Align atlas registration, add recovery frames, or bridge with a 64–96 ms crossfade.`
        : reason === 'pixel-spike' ? `sprite pixel diff spiked in 1 frame (${l1Desc}). Likely an unbridged UV cell teleport or idle phase reset.`
          : `sprite silhouette centroid jumped ${cDesc} in 1 frame. Likely misaligned atlas registration or abrupt pose snap.`;
      findings.push({ code: 'SPRITE-POP', at: s.frame, who, text, reason, ...row });
    }
  }
  return {
    findings, steps,
    summary: { who, roi, globalMedianL1: round(globalMedianL1, 2), maxSpikeMult: round(worstSpikeMult, 2), maxCentroidShiftPx: round(worstCentroidPx, 2), maxCentroidShiftRatio: round(worstCentroidRatio, 4), popCount: findings.length },
  };
}

export function resolveSpriteGateConfig(capture, shotDef = null) {
  let resolvedShot = shotDef;
  if (!resolvedShot && capture?.shot?.id) { try { resolvedShot = resolveShot(capture.shot.id); } catch { resolvedShot = null; } }
  const explicit = capture?.shot?.spriteGate !== undefined ? capture.shot.spriteGate : resolvedShot?.spriteGate;
  if (explicit === false) return null;
  if (explicit && typeof explicit === 'object') return { ...explicit, auto: false };
  if (explicit === true) return { auto: false };
  if (!capture?.clip) return null;
  const { key, region: vp } = resolveSpriteViewport(capture);
  if (!vp || !key) return null;
  const clipArea = Math.max(1, (capture.size?.width ?? 0) * (capture.size?.height ?? 0));
  return (Math.max(0, vp[2]) * Math.max(0, vp[3])) / clipArea >= RULES.spriteAutoClipShare ? { auto: true, viewportKey: key } : null;
}

function runSpriteGate(dir, capture) {
  const gate = resolveSpriteGateConfig(capture), framesDir = path.join(dir, 'frames');
  if (!gate || !png() || !fs.existsSync(framesDir)) return null;
  const decoded = [];
  for (let i = 0; i < capture.frames; i++) {
    const file = path.join(framesDir, frameName(i));
    if (!fs.existsSync(file)) break;
    const img = decodePng(fs.readFileSync(file));
    if (img) decoded.push(img);
  }
  if (decoded.length < 2) return null;
  const dpr = capture.dpr ?? 1, { key: vpKey, region: vp } = resolveSpriteViewport(capture, gate.viewportKey ?? null);
  let framesToAnalyze = decoded, roi = gate.roi ?? null, trackedKey = null;

  if (!roi && gate.trackViewport) {
    const tracked = resolveTrackedViewportCrops(capture, gate.roiInset ?? 0, gate.viewportKey ?? vpKey);
    if (tracked) {
      trackedKey = tracked.key;
      framesToAnalyze = decoded.map((img, i) => { const c = tracked.centers[Math.min(i, tracked.centers.length - 1)]; return cropStabilizedFrame(img, c.cx, c.cy, tracked.cropW, tracked.cropH); });
    }
  }
  if (!roi && framesToAnalyze === decoded && vp) {
    roi = insetRoiBox({ x: Math.floor(vp[0] * dpr), y: Math.floor(vp[1] * dpr), width: Math.ceil(vp[2] * dpr), height: Math.ceil(vp[3] * dpr) }, Math.max(0, Math.round((gate.roiInset ?? 0) * dpr)));
  }
  if (gate.stabilizeStageShake !== false && framesToAnalyze === decoded) {
    const shake = resolveStageShakeOffsets(capture);
    if (shake) {
      const base = clampRoi(roi, decoded[0].width, decoded[0].height);
      const topPad = (capture.regions?.['run-foe-hp'] || capture.regions?.['run-foe-inspect']) ? Math.min(Math.floor(base.height * 0.2), Math.ceil(shake.maxPosDy) * 2 + 4) : Math.ceil(shake.maxPosDy);
      const cropW = Math.max(16, base.width), cropH = Math.max(16, base.height - topPad), baseCx = base.x + base.width / 2, baseCy = base.y + topPad + cropH / 2;
      framesToAnalyze = decoded.map((img, i) => { const off = shake.offsets[Math.min(i, shake.offsets.length - 1)]; return cropStabilizedFrame(img, baseCx + off.dx, baseCy + off.dy, cropW, cropH); });
      roi = null;
    }
  }
  return detectSpritePops(framesToAnalyze, { ...gate, roi, who: gate.who ?? ((vp ? vpKey : trackedKey) || capture.shot?.id || 'sprite') });
}

function describeSeries(values, frames, { eps, minChange }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  if (hi - lo < minChange) return null;
  let a = -1, b = -1;
  for (let i = 1; i < values.length; i++) if (Math.abs(values[i] - values[i - 1]) > eps) { if (a < 0) a = i - 1; b = i; }
  if (a < 0) return null;
  const start = values[a], end = values[b], span = b - a, net = end - start;
  const out = { from: frames[a], to: frames[b], frames: span, start, end, lo, hi };
  if (Math.abs(net) < (hi - lo) * 0.35) {
    let reversals = 0, lastSign = 0;
    for (let i = a + 1; i <= b; i++) {
      const d = values[i] - values[i - 1], sign = Math.abs(d) <= eps ? 0 : Math.sign(d);
      if (sign && lastSign && sign !== lastSign) reversals++;
      if (sign) lastSign = sign;
    }
    const peak = Math.abs(hi - start) >= Math.abs(lo - start) ? hi : lo;
    return { ...out, kind: reversals > 2 ? 'oscillation' : 'pulse', reversals, peak, peakAt: frames[values.indexOf(peak)] };
  }
  const p = values.slice(a, b + 1).map(v => (v - start) / net), speed = p.slice(1).map((v, i) => Math.abs(v - p[i]));
  const top = Math.max(...speed), topAt = speed.indexOf(top) / Math.max(1, speed.length - 1);
  const overshoot = Math.max(0, Math.max(...p) - 1), undershoot = Math.max(0, -Math.min(...p));
  const cv = mean(speed) > 0 ? std(speed) / mean(speed) : 0;
  const endRatio = top > 0 ? speed[speed.length - 1] / top : 0, startRatio = top > 0 ? speed[0] / top : 0;
  const curve = span <= 2 ? 'instant' : overshoot > 0.02 ? 'overshoot' : span >= RULES.linearMinFrames && cv < RULES.linearCv ? 'linear' : topAt < 0.34 ? 'ease-out' : topAt > 0.66 ? 'ease-in' : 'ease-in-out';
  return { ...out, kind: 'transition', curve, overshoot, undershoot, cv, endRatio, startRatio };
}

function analyzeTrack(track, step) {
  const live = track.s.filter(r => r[0] >= 0);
  if (live.length < 2) return null;
  const frames = live.map(r => r[0]), xs = live.map(r => r[1]), ys = live.map(r => r[2]);
  const size = live.map(r => Math.sqrt(Math.max(1, r[3]) * Math.max(1, r[4]))), opacity = live.map(r => r[5]), rot = live.map(r => r[6]);

  let a = -1, b = -1, pathLen = 0;
  for (let i = 1; i < live.length; i++) { const d = Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]); pathLen += d; if (d > 0.3) { if (a < 0) a = i - 1; b = i; } }
  let pos = null;
  if (a >= 0 && pathLen >= RULES.minTravel) {
    const dx = xs[b] - xs[a], dy = ys[b] - ys[a], chord = Math.hypot(dx, dy);
    if (chord >= pathLen * 0.35 && chord >= RULES.minTravel) {
      let bow = 0;
      const along = Array.from({ length: b - a + 1 }, (_, k) => {
        const px = xs[a + k] - xs[a], py = ys[a + k] - ys[a];
        bow = Math.max(bow, Math.abs(px * dy - py * dx) / chord);
        return (px * dx + py * dy) / chord;
      });
      const d = describeSeries(along, frames.slice(a, b + 1), { eps: 0.3, minChange: RULES.minTravel });
      if (d) pos = { ...d, travel: round(chord), path: round(pathLen), dx: round(dx), dy: round(dy), bow: round(bow), arc: bow >= Math.max(5, chord * 0.02) };
    } else {
      const dist = live.map((_, i) => Math.hypot(xs[i] - xs[a], ys[i] - ys[a]));
      const d = describeSeries(dist, frames, { eps: 0.3, minChange: RULES.minTravel });
      if (d) pos = { ...d, kind: d.kind === 'transition' ? 'pulse' : d.kind, travel: round(Math.max(...dist)), path: round(pathLen) };
    }
  }
  const base = size[0] || 1;
  const scale = describeSeries(size.map(v => v / base), frames, { eps: 0.003, minChange: RULES.minScale });
  const fade = describeSeries(opacity, frames, { eps: 0.004, minChange: RULES.minOpacity });
  const turn = describeSeries(rot, frames, { eps: 0.2, minChange: RULES.minRotation });
  if (!pos && !scale && !fade && !turn) return null;

  const area = Math.max(...live.map(r => r[3] * r[4])), parts = [pos, scale, fade, turn].filter(Boolean);
  const from = Math.min(...parts.map(q => q.from)), to = Math.max(...parts.map(q => q.to)), head = live[0];
  return {
    id: track.id, label: `${track.label} ${Math.round(head[3])}×${Math.round(head[4])}`, at: [Math.round(head[1]), Math.round(head[2])],
    appears: track.first > 0 ? track.first : null, leaves: track.gone ?? null, from, to, ms: (to - from) * step, pos, scale, fade, turn, area: Math.round(area),
    salience: Math.sqrt(area) * ((pos ? pos.path / 20 : 0) + (scale ? Math.abs(scale.hi - scale.lo) * 8 : 0) + (fade ? Math.abs(fade.hi - fade.lo) * 2 : 0) + (turn ? (turn.hi - turn.lo) / 30 : 0)),
    firstOpacity: opacity[0], lastOpacity: opacity[opacity.length - 1], firstSize: size[0], peakSize: Math.max(...size), lastSize: size[size.length - 1],
  };
}

const f = (n, places = 2) => String(round(n, places));

function shapeOf(m, step) {
  const bits = [], len = q => `${q.frames}f/${Math.round(q.frames * step)}ms`, ov = q => (q.overshoot > 0.02 ? ` (+${Math.round(q.overshoot * 100)}%)` : '');
  if (m.pos) bits.push(m.pos.kind === 'transition' ? `moves ${Math.round(m.pos.travel)}px ${m.pos.arc ? `on an arc (bows ${Math.round(m.pos.bow)}px)` : 'straight'} in ${len(m.pos)}, ${m.pos.curve}${ov(m.pos)}` : `${m.pos.kind === 'oscillation' ? `shakes ±${Math.round(m.pos.travel)}px, ${m.pos.reversals} reversals` : `hops ${Math.round(m.pos.travel)}px and back`} in ${len(m.pos)}`);
  if (m.scale) bits.push(m.scale.kind === 'transition' && m.scale.overshoot <= 0.25 ? `scale ×${f(m.scale.start)}→×${f(m.scale.end)} in ${len(m.scale)}, ${m.scale.curve}${ov(m.scale)}` : m.scale.kind === 'transition' ? `scale ×${f(m.scale.start)}→peak ×${f(m.scale.hi)}→×${f(m.scale.end)} in ${len(m.scale)}` : `scale ${m.scale.kind} ×${f(m.scale.start)}→×${f(m.scale.peak)}→×${f(m.scale.end)} in ${len(m.scale)} (peak +${m.scale.peakAt - m.scale.from}f)`);
  if (m.fade) bits.push(m.fade.kind === 'transition' ? `opacity ${f(m.fade.start)}→${f(m.fade.end)} in ${len(m.fade)}` : `opacity ${f(m.fade.start)}→${f(m.fade.peak)}→${f(m.fade.end)} in ${len(m.fade)}`);
  if (m.turn) bits.push(m.turn.kind === 'transition' ? `turns ${f(m.turn.start, 0)}°→${f(m.turn.end, 0)}° in ${len(m.turn)}, ${m.turn.curve}` : `rocks ${f(m.turn.lo, 0)}°…${f(m.turn.hi, 0)}° in ${len(m.turn)}`);
  return bits.join(' · ');
}

function groupMovers(movers, step) {
  const groups = new Map();
  for (const m of movers) {
    const shape = shapeOf(m, step), key = `${m.label}|${shape}|${m.appears != null}|${m.leaves != null}`;
    const g = groups.get(key) ?? (groups.set(key, { label: m.label, shape, members: [], salience: 0 }), groups.get(key));
    g.members.push(m); g.salience = Math.max(g.salience, m.salience);
  }
  return [...groups.values()].sort((a, b) => b.salience - a.salience);
}

function describeGroup(g) {
  const ms = g.members.slice().sort((a, b) => a.from - b.from), first = ms[0], starts = ms.map(m => `f${m.from}`);
  const life = [first.appears != null ? `mounts f${[...new Set(ms.map(m => m.appears))].join(',')}` : '', first.leaves != null ? `unmounts f${[...new Set(ms.map(m => m.leaves))].join(',')}` : ''].filter(Boolean).join(', ');
  return `**${ms.length > 1 ? `${ms.length}× ${g.label}` : `${g.label} @${first.at[0]},${first.at[1]}`}** — ${g.shape} — ${ms.length > 1 ? `starts ${starts.slice(0, 10).join(' ')}${starts.length > 10 ? ' …' : ''}` : `f${first.from}→f${first.to}`}${life ? ` [${life}]` : ''}`;
}

function hintsFor(movers, timeline, capture) {
  const raw = [], add = (code, at, who, text) => raw.push({ code, at, who, text });
  const step = capture.step, boxes = capture.boxes ?? [];
  const changedAt = (frame, m) => {
    const b = boxes[frame + capture.preroll];
    if (!b) return false;
    const half = Math.sqrt(m.area) / 2 + 6;
    return b[0] < m.at[0] + half && b[0] + b[2] > m.at[0] - half && b[1] < m.at[1] + half && b[1] + b[3] > m.at[1] - half;
  };
  if (timeline.firstChange == null) add('NO-CHANGE', 0, '', 'Nothing on screen changed after the trigger. Wrong trigger, wrong clip, or the effect is off.');
  else if (timeline.firstChange > RULES.responseFrames) add('SLOW-RESPONSE', timeline.firstChange, '', `First visible change is f${timeline.firstChange} (${timeline.firstChange * step} ms after the trigger). A tap should be answered within ${RULES.responseFrames} frames (~100 ms).`);
  for (const d of timeline.dead) add('DEAD-STRETCH', d.from, '', `Nothing changes f${d.from}–f${d.to} (${(d.to - d.from + 1) * step} ms) in the middle of the effect.`);

  for (const m of movers) {
    for (const [name, q] of [['position', m.pos], ['scale', m.scale]]) {
      if (!q || q.kind !== 'transition') continue;
      if (q.curve === 'linear') add('LINEAR', q.from, m.label, `${name} changes at constant speed for ${q.frames} frames. Use a spring or an ease; linear is for rotation, progress bars and loop phase only.`);
      else if ((q.curve === 'ease-out' || q.curve === 'ease-in-out') && q.endRatio > RULES.hardStopRatio && q.frames >= 5 && q.to < capture.frames - 1)
        add('HARD-STOP', q.to, m.label, `${name} is still at ${Math.round(q.endRatio * 100)}% of its top speed on its last frame, then stops dead. Let it settle (a spring, or a longer ease-out).`);
      if (q.curve === 'instant' && Math.abs(q.end - q.start) >= (name === 'position' ? 24 : 0.2) && changedAt(q.to, m))
        add('JUMP', q.from, m.label, `${name} jumps in ${q.frames} frame(s). A teleport, unless it is meant as a cut.`);
    }
    if (m.fade && m.fade.kind !== 'transition' && m.fade.frames <= 8 && Math.abs(m.fade.peak - m.fade.start) > 0.15 && m.fade.reversals > 1)
      add('FLICKER', m.fade.from, m.label, `opacity reverses ${m.fade.reversals} times within ${m.fade.frames} frames. Opacity must not bounce: it reads as a flicker.`);
    if (m.appears != null && m.firstOpacity >= 0.9 && !((m.pos && m.pos.from <= m.appears + 1) || (m.scale && m.scale.from <= m.appears + 1)) && changedAt(m.appears, m))
      add('POP-IN', m.appears, m.label, 'appears at full size and opacity in one frame, with no entrance.');
    if (m.leaves != null && m.lastOpacity >= 0.9 && !((m.pos && m.pos.to >= m.leaves - 2) || (m.scale && m.scale.to >= m.leaves - 2)) && changedAt(m.leaves, m))
      add('POP-OUT', m.leaves, m.label, 'is still at full size and opacity on its last frame, then gone. No exit.');
    if (m.fade && m.fade.kind === 'transition' && !m.pos && !m.scale && !m.turn && m.area > 2500)
      add('FADE-ONLY', m.fade.from, m.label, `only its opacity changes (${f(m.fade.start)}→${f(m.fade.end)}). A plain fade is the default look; give it a move or a scale with a purpose, or leave it if it is a backdrop.`);
  }
  const byStart = new Map();
  for (const m of movers.filter(m => m.salience > 8)) byStart.set(m.from, (byStart.get(m.from) ?? 0) + 1);
  for (const [frame, count] of byStart) if (count >= RULES.allAtOnce && byStart.size <= 2)
    add('ALL-AT-ONCE', frame, '', `${count} elements start moving on f${frame} and almost nothing starts later. Stagger them (start the next when the previous is 30–50% done) or pick one hero.`);
  if (capture.seam && capture.seam.ratio > 0.002)
    add('LOOP-SEAM', capture.seam.frame, '', `frame f${capture.seam.frame} differs from f0 in ${f(capture.seam.ratio * 100)}% of pixels. The last frame of a loop must flow into the first.`);

  const merged = new Map();
  for (const h of raw) {
    const key = `${h.code}|${h.who}|${h.text}`, m = merged.get(key);
    if (m) m.frames.push(h.at); else merged.set(key, { code: h.code, who: h.who, text: h.text, frames: [h.at] });
  }
  return [...merged.values()].map(h => ({ ...h, at: Math.min(...h.frames) })).sort((x, y) => x.at - y.at);
}

export function analyze(dir) {
  const capture = readJson(path.join(dir, 'capture.json')), { step } = capture;
  const { first: firstChange, last: lastChange, ambient, quiet, live } = activeRange(capture);
  const dead = [];
  if (firstChange != null) {
    for (let i = firstChange, run = null; i <= lastChange; i++) {
      if (live[i] <= quiet) run = run ?? i;
      else { if (run != null && i - run >= RULES.deadFrames) dead.push({ from: run, to: i - 1 }); run = null; }
    }
  }
  const timeline = { firstChange, lastChange, ambient, dead, activeFrames: firstChange == null ? 0 : lastChange - firstChange + 1 };
  const movers = capture.tracks.map(t => analyzeTrack(t, step)).filter(Boolean).sort((a, b) => b.salience - a.salience);
  const spriteResult = runSpriteGate(dir, capture);
  const spriteHints = spriteResult ? spriteResult.findings.map(i => ({ code: i.code, who: i.who, text: i.text, frames: [i.at], at: i.at })) : [];
  const mute = new Set(capture.shot.mute ?? []);
  const hints = [...hintsFor(movers, timeline, capture), ...spriteHints].filter(h => !mute.has(h.code)).sort((x, y) => x.at - y.at);
  const total = capture.frames, groups = groupMovers(movers, step);
  const lines = [
    `# Motion capture: ${capture.shot.id}  [${capture.label}]  @ ${capture.sha}`, '', `${capture.shot.about ?? ''}`.trim(),
    `url ${capture.url} · ${total} frames × ${step} ms = ${total * step} ms · viewport ${capture.viewport.width}×${capture.viewport.height}${capture.reduced ? ' · REDUCED MOTION' : ''}${capture.seed != null ? ` · random seed ${capture.seed}` : ''}`,
    '', '## Timeline (one mark per frame from f0; height = how much of the picture changed)', '', '```',
    ...Array.from({ length: Math.ceil(live.length / 50) }, (_, k) => `f${String(k * 50).padStart(3, '0')} ${sparkline(live.slice(k * 50, k * 50 + 50))}`),
    '```',
    ...(firstChange == null ? ['- Nothing changed after the trigger.'] : [
      `- Response: first visible change on **f${firstChange}** (${firstChange * step} ms after the trigger).`,
      `- Length: last change on **f${lastChange}** (${lastChange * step} ms). Active for ${timeline.activeFrames} frames (${timeline.activeFrames * step} ms).`,
      dead.length ? `- Dead stretches: ${dead.map(d => `f${d.from}–f${d.to}`).join(', ')}.` : '- No dead stretch inside the effect.',
    ]),
    ...(ambient > 0 ? [`- Ambient motion before the trigger: up to ${ambient} px per frame (subtracted above).`] : []),
    ...(spriteResult ? [`- Sprite continuity (${spriteResult.summary.who} ${spriteResult.summary.roi.width}×${spriteResult.summary.roi.height}): median active L1 ${f(spriteResult.summary.globalMedianL1)}, peak ${f(spriteResult.summary.maxSpikeMult)}×, max centroid shift ${f(spriteResult.summary.maxCentroidShiftPx)} px (${f(spriteResult.summary.maxCentroidShiftRatio * 100)}%) — ${spriteResult.summary.popCount === 0 ? '0 pops' : `${spriteResult.summary.popCount} pop(s) flagged`}.`] : []),
    ...(capture.stopped ? [`- Capture ${capture.stopped}.`] : []),
    ...(capture.determinism ? [`- Determinism: ${capture.determinism}`] : []),
    '', `## Movers (${movers.length} elements in ${groups.length} groups, biggest first; size is the element's box at the start)`, '',
    ...(!movers.length ? ['_No tracked element moved. (Canvas / SVG-internal motion is not tracked per element; read the strip.)_'] : []),
    ...groups.slice(0, 16).map((g, i) => `${i + 1}. ${describeGroup(g)}`),
    ...(groups.length > 16 ? [`…and ${groups.length - 16} smaller groups (see analysis.json).`] : []),
    '', '## Hints (machine-detected; confirm each one on the strip before acting)', '',
    ...(!hints.length ? ['_None._'] : []),
    ...(mute.size ? [`_Not reported for this shot (meant): ${[...mute].join(', ')}._`] : []),
    ...hints.slice(0, 20).map(h => {
      const fr = [...new Set(h.frames)].sort((a, b) => a - b);
      return `- **${h.code}** ${fr.length > 1 ? `f${fr[0]}–f${fr[fr.length - 1]} (×${h.frames.length})` : `f${fr[0]}`}${h.who ? ` · ${h.who}` : ''}: ${h.text}`;
    }),
    ...(hints.length > 20 ? [`- …and ${hints.length - 20} more (see analysis.json).`] : []), '',
  ];
  if (capture.cues) {
    lines.push("## Sound cues (when each will be heard; a cue belongs on its picture's frame or one frame after, never before)", '');
    if (!capture.cues.length) lines.push('_None after the trigger._');
    const byName = new Map();
    for (const c of capture.cues) byName.set(c.name, [...(byName.get(c.name) ?? []), c.frame]);
    for (const [name, fr] of byName) lines.push(`- \`${name}\`: ${fr.slice(0, 14).map(x => `f${x}`).join(' ')}${fr.length > 14 ? ' …' : ''}`);
    lines.push('');
  }
  const report = lines.join('\n');
  fs.writeFileSync(path.join(dir, 'report.md'), report + '\n');
  fs.writeFileSync(path.join(dir, 'analysis.json'), JSON.stringify({
    timeline, groups: groups.map(g => ({ label: g.label, shape: g.shape, starts: g.members.map(m => m.from) })), movers, hints,
    ...(spriteResult ? { spriteContinuity: { summary: spriteResult.summary, findings: spriteResult.findings } } : {}),
  }, null, 1));
  return { report, timeline, movers, hints, capture, ...(spriteResult ? { spriteContinuity: spriteResult } : {}) };
}

runCli(import.meta.url, () => {
  const dir = process.argv[2];
  if (!dir) { console.error('usage: node scripts/motion/analyze.mjs motion-out/<shot>/<label>'); process.exit(2); }
  console.log(analyze(path.resolve(dir)).report);
});
