#!/usr/bin/env node
/**
 * Reproducible Match VFX Microbenchmark & 1,000,000-Damage Stress Harness.
 *
 * Loads NShapes' real `DopamineParticleEngine` and `WEAPON_DOPAMINE_PROFILES`
 * directly via Babel (no build step, Node 20+ compatible) and measures:
 *   1. Enqueue + physics `step()` + Canvas2D `render()` JS cost (avg / p95 / max ms/frame)
 *   2. Exact Canvas2D API call volume per frame (pathOps, drawCalls, drawImage, save/restore, stateChanges)
 *   3. Heap allocation churn per frame (KB/frame)
 *   4. Normal damage (25 DMG), 8-weapon Hyper-Cascade, 1,000,000 DMG single-weapon (edge bounce ON),
 *      1,000,000 DMG 8-weapon Hyper-Cascade (edge bounce ON), and sustained multi-wave 1M DMG pressure
 *   5. 60+ weapon choreography variety audit (patterns, shapes, paths, duplicate clusters)
 *
 * Usage:
 *   node scripts/bench-vfx.mjs
 *   node scripts/bench-vfx.mjs --save /tmp/vfx-before.json
 *   node scripts/bench-vfx.mjs --compare /tmp/vfx-before.json
 *   node scripts/bench-vfx.mjs --json
 */
import fs from 'node:fs';
import path from 'node:path';
import Module from 'node:module';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import babel from '@babel/core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

// ─── Minimal Node TS + `@/` + RN-stub Loader (zero external runner deps) ────

function installTsAndRnStubLoader() {
  const originalResolve = Module._resolveFilename;
  const tsCache = new Map();

  const RN_STUB_ID = '\0nshapes-rn-stub';
  const MMKV_STUB_ID = '\0nshapes-mmkv-stub';
  const STUB_EXPORTS = {
    [RN_STUB_ID]: {
      Platform: { OS: 'web', select: obj => obj.web ?? obj.default },
      StyleSheet: { create: x => x, absoluteFillObject: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 } },
      Dimensions: { get: () => ({ width: 390, height: 844, scale: 2, fontScale: 1 }) },
    },
    [MMKV_STUB_ID]: {
      createMMKV: () => {
        const map = new Map();
        return {
          getString: k => map.get(k),
          set: (k, v) => map.set(k, String(v)),
          delete: k => map.delete(k),
          remove: k => map.delete(k),
          contains: k => map.has(k),
          getAllKeys: () => Array.from(map.keys()),
          clearAll: () => map.clear(),
        };
      },
    },
  };

  const tryWithExts = basePath => {
    const candidates = [
      basePath,
      `${basePath}.ts`,
      `${basePath}.tsx`,
      `${basePath}.js`,
      `${basePath}.mjs`,
      path.join(basePath, 'index.ts'),
      path.join(basePath, 'index.tsx'),
      path.join(basePath, 'index.js'),
    ];
    for (const c of candidates) {
      if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
    }
    return null;
  };

  Module._resolveFilename = function patchedResolve(request, parent, isMain, options) {
    if (request === 'react-native') return RN_STUB_ID;
    if (request === 'react-native-mmkv') return MMKV_STUB_ID;
    if (request.startsWith('@/')) {
      const resolved = tryWithExts(path.join(ROOT, 'src', request.slice(2)));
      if (resolved) return resolved;
    }
    if ((request.startsWith('./') || request.startsWith('../')) && parent?.filename) {
      const resolved = tryWithExts(path.resolve(path.dirname(parent.filename), request));
      if (resolved) return resolved;
    }
    return originalResolve.call(this, request, parent, isMain, options);
  };

  for (const id of Object.keys(STUB_EXPORTS)) {
    const m = new Module(id);
    m.filename = id;
    m.loaded = true;
    m.exports = STUB_EXPORTS[id];
    Module._cache[id] = m;
  }

  const compileTs = (mod, filename) => {
    let code = tsCache.get(filename);
    if (!code) {
      const src = fs.readFileSync(filename, 'utf8');
      const out = babel.transformSync(src, {
        filename,
        babelrc: false,
        configFile: false,
        presets: [['@babel/preset-typescript', { allExtensions: true, isTSX: filename.endsWith('.tsx') }]],
        plugins: ['@babel/plugin-transform-modules-commonjs'],
      });
      code = out?.code ?? '';
      tsCache.set(filename, code);
    }
    mod._compile(code, filename);
  };

  Module._extensions['.ts'] = compileTs;
  Module._extensions['.tsx'] = compileTs;

  return Module.createRequire(__filename);
}

const requireFromRoot = installTsAndRnStubLoader();

// Provide a lightweight OffscreenCanvas shim in Node so spriteAtlas.ts exercises its
// real Canvas2DSpriteCache (`drawImage` blit) path instead of falling back to vector draw.
if (typeof globalThis.OffscreenCanvas === 'undefined') {
  const noop = () => {};
  const makeStub2dCtx = (w, h) => ({
    canvas: { width: w, height: h },
    fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1,
    globalCompositeOperation: 'source-over', lineCap: 'round', lineJoin: 'round',
    save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, transform: noop,
    setTransform: noop, resetTransform: noop, getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, bezierCurveTo: noop, arc: noop, arcTo: noop, ellipse: noop,
    rect: noop, roundRect: noop, clip: noop, fill: noop, stroke: noop,
    clearRect: noop, fillRect: noop, strokeRect: noop, drawImage: noop, setLineDash: noop,
  });
  globalThis.OffscreenCanvas = class NodeOffscreenCanvasShim {
    constructor(width, height) {
      this.width = width;
      this.height = height;
      this._ctx = makeStub2dCtx(width, height);
    }
    getContext(kind) {
      return kind === '2d' ? this._ctx : null;
    }
  };
}

// Load real NShapes VFX engine + weapon profiles
const engineMod = requireFromRoot(path.join(ROOT, 'src/adventure/fx/dopamineMax/particleEngine.ts'));
const profilesMod = requireFromRoot(path.join(ROOT, 'src/adventure/fx/dopamineMax/weaponProfiles.ts'));
const armoryMod = requireFromRoot(path.join(ROOT, 'src/adventure/data/armory.ts'));

const { DopamineParticleEngine, MAX_LIVE_PARTICLES } = engineMod;
const { WEAPON_DOPAMINE_PROFILES, resolveWeaponDopamineProfile } = profilesMod;
const { ALL_ARMORY_WEAPON_IDS } = armoryMod;

// ─── Instrumented Canvas2D Context (measures exact draw-call & state cost) ──

function createInstrumentedCanvasCtx() {
  const ops = {
    saveRestore: 0,
    transforms: 0,
    pathOps: 0,
    fillCalls: 0,
    strokeCalls: 0,
    rectCalls: 0,
    drawImageCalls: 0,
    stateWrites: 0,
    clipCalls: 0,
  };

  let fillStyle = '#000';
  let strokeStyle = '#000';
  let lineWidth = 1;
  let globalAlpha = 1;
  let globalCompositeOperation = 'source-over';
  let lineCap = 'butt';
  let lineJoin = 'miter';
  let shadowBlur = 0;
  let shadowColor = 'transparent';
  let tx = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };

  const ctx = {
    canvas: { width: 780, height: 1688 },
    get fillStyle() { return fillStyle; },
    set fillStyle(v) { if (v !== fillStyle) ops.stateWrites++; fillStyle = v; },
    get strokeStyle() { return strokeStyle; },
    set strokeStyle(v) { if (v !== strokeStyle) ops.stateWrites++; strokeStyle = v; },
    get lineWidth() { return lineWidth; },
    set lineWidth(v) { if (v !== lineWidth) ops.stateWrites++; lineWidth = v; },
    get globalAlpha() { return globalAlpha; },
    set globalAlpha(v) { if (v !== globalAlpha) ops.stateWrites++; globalAlpha = v; },
    get globalCompositeOperation() { return globalCompositeOperation; },
    set globalCompositeOperation(v) { if (v !== globalCompositeOperation) ops.stateWrites++; globalCompositeOperation = v; },
    get lineCap() { return lineCap; },
    set lineCap(v) { if (v !== lineCap) ops.stateWrites++; lineCap = v; },
    get lineJoin() { return lineJoin; },
    set lineJoin(v) { if (v !== lineJoin) ops.stateWrites++; lineJoin = v; },
    get shadowBlur() { return shadowBlur; },
    set shadowBlur(v) { if (v !== shadowBlur) ops.stateWrites++; shadowBlur = v; },
    get shadowColor() { return shadowColor; },
    set shadowColor(v) { if (v !== shadowColor) ops.stateWrites++; shadowColor = v; },

    save() { ops.saveRestore++; },
    restore() { ops.saveRestore++; },
    getTransform() { ops.transforms++; return { ...tx }; },
    setTransform(a, b, c, d, e, f) {
      ops.transforms++;
      if (typeof a === 'object' && a !== null) { tx = { a: a.a, b: a.b, c: a.c, d: a.d, e: a.e, f: a.f }; }
      else { tx = { a, b, c, d, e, f }; }
    },
    resetTransform() { ops.transforms++; tx = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    translate() { ops.transforms++; },
    rotate() { ops.transforms++; },
    scale() { ops.transforms++; },
    transform() { ops.transforms++; },

    beginPath() { ops.pathOps++; },
    closePath() { ops.pathOps++; },
    moveTo() { ops.pathOps++; },
    lineTo() { ops.pathOps++; },
    quadraticCurveTo() { ops.pathOps++; },
    bezierCurveTo() { ops.pathOps++; },
    arc() { ops.pathOps++; },
    arcTo() { ops.pathOps++; },
    ellipse() { ops.pathOps++; },
    rect() { ops.pathOps++; },
    roundRect() { ops.pathOps++; },

    clip() { ops.clipCalls++; },
    fill() { ops.fillCalls++; },
    stroke() { ops.strokeCalls++; },
    clearRect() { ops.rectCalls++; },
    fillRect() { ops.rectCalls++; ops.fillCalls++; },
    strokeRect() { ops.rectCalls++; ops.strokeCalls++; },
    drawImage() { ops.drawImageCalls++; },
    setLineDash() { ops.stateWrites++; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    measureText() { return { width: 10 }; },
    fillText() { ops.fillCalls++; },
    strokeText() { ops.strokeCalls++; },
  };

  const resetOps = () => {
    for (const k of Object.keys(ops)) ops[k] = 0;
  };
  const snapshotOps = () => ({
    ...ops,
    totalOps:
      ops.saveRestore +
      ops.transforms +
      ops.pathOps +
      ops.fillCalls +
      ops.strokeCalls +
      ops.rectCalls +
      ops.drawImageCalls +
      ops.stateWrites +
      ops.clipCalls,
  });

  return { ctx, resetOps, snapshotOps };
}

// ─── Shared Mobile Viewport & Board Geometry (375×667 old-phone portrait) ───

const VIEWPORT = { width: 375, height: 667 };
const BOARD_RECT = { x: 44, y: 210, w: 287, h: 390 };
const FOE_CONTACT = { x: 312, y: 58 };
const SLOTS = Array.from({ length: 12 }, (_, i) => {
  const row = Math.floor(i / 3);
  const col = i % 3;
  return {
    x: BOARD_RECT.x + col * 97,
    y: BOARD_RECT.y + row * 98,
    w: 91,
    h: 92,
  };
});

function makeBurst(weaponId, opts = {}) {
  const profile = resolveWeaponDopamineProfile(weaponId);
  const slots = (opts.slotIndices ?? [0, 4, 8]).map(i => SLOTS[i % SLOTS.length]);
  return {
    id: opts.id ?? `bench-${weaponId}-${opts.seed ?? 1}`,
    profile,
    sourcePoint: opts.sourcePoint === undefined ? { x: 110, y: 168 } : opts.sourcePoint,
    slotRects: slots,
    targetPoint: FOE_CONTACT,
    boardRect: BOARD_RECT,
    step: opts.step ?? 2,
    bigTier: opts.bigTier ?? 2,
    isLeadSet: Boolean(opts.isLeadSet),
    isRainbow: Boolean(opts.isRainbow),
    delayMs: opts.delayMs ?? 0,
    explosionDelayMs: opts.explosionDelayMs ?? 0,
    homingTargetPoint: opts.homing === false ? null : FOE_CONTACT,
    homingCount: opts.homingCount ?? 8,
    damage: opts.damage ?? 25,
    isDominantOnSlot: opts.isDominantOnSlot ?? true,
    cardDestruction: profile.destruction,
    isFoeOrSour: false,
    isFinishingBlow: Boolean(opts.isFinishingBlow),
    edgeBounce: Boolean(opts.edgeBounce),
    seed: opts.seed ?? 424242,
  };
}

const HYPER_WEAPONS = [
  ['blast-powder', [1, 3, 7]],
  ['prismatic-ray', [3, 4, 5]],
  ['chaos-shard', [2, 6, 11]],
  ['flint-spark', [5, 9]],
  ['pinata', [10, 4]],
  ['glass-sword', [0, 4, 8]],
  ['ice-block', [2, 5, 8]],
  ['fortunes-favor', [0, 3, 6]],
];

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p));
  return sorted[idx];
}

function summarizeMs(samples) {
  if (samples.length === 0) return { avg: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sorted = [...samples].sort((a, b) => a - b);
  const avg = samples.reduce((s, v) => s + v, 0) / samples.length;
  return {
    avg,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: sorted[sorted.length - 1],
  };
}

function runScenario({ name, frames, repeats, edgeBounce, buildBursts, waveIntervalFrames = 0 }) {
  const { ctx, resetOps, snapshotOps } = createInstrumentedCanvasCtx();

  // Warmup (2 runs so V8 TurboFan optimizes hot paths)
  for (let w = 0; w < 2; w++) {
    const eng = new DopamineParticleEngine();
    eng.setViewport(VIEWPORT.width, VIEWPORT.height);
    eng.setEdgeBounce(edgeBounce);
    for (const b of buildBursts(0)) eng.enqueue(b);
    for (let f = 0; f < Math.min(20, frames); f++) {
      eng.step(16.6667);
      eng.render(ctx, VIEWPORT.width, VIEWPORT.height);
    }
  }

  const enqueueSamples = [];
  const stepSamples = [];
  const renderSamples = [];
  const totalSamples = [];
  let peakParticles = 0;
  let activeFrames = 0;
  let totalCanvasOps = 0;
  let totalPathOps = 0;
  let totalDrawCalls = 0;
  let totalDrawImageCalls = 0;
  let totalSaveRestore = 0;
  let totalTransforms = 0;
  let totalStateWrites = 0;
  let peakCanvasOps = 0;
  let bounceEventsObserved = 0;
  let collisionEventsObserved = 0;

  if (global.gc) global.gc();
  const heapBefore = process.memoryUsage().heapUsed;

  for (let r = 0; r < repeats; r++) {
    const eng = new DopamineParticleEngine();
    eng.setViewport(VIEWPORT.width, VIEWPORT.height);
    eng.setEdgeBounce(edgeBounce);

    const initialBursts = buildBursts(r * 100);
    const tEnq0 = performance.now();
    for (const b of initialBursts) eng.enqueue(b);
    enqueueSamples.push(performance.now() - tEnq0);

    for (let f = 0; f < frames; f++) {
      if (waveIntervalFrames > 0 && f > 0 && f % waveIntervalFrames === 0) {
        const waveBursts = buildBursts(r * 100 + f);
        const tw0 = performance.now();
        for (const b of waveBursts) eng.enqueue(b);
        enqueueSamples.push(performance.now() - tw0);
      }

      const t0 = performance.now();
      eng.step(16.6667);
      const t1 = performance.now();
      resetOps();
      eng.render(ctx, VIEWPORT.width, VIEWPORT.height);
      const t2 = performance.now();

      const stats = eng.getStats();
      if (stats.particles > peakParticles) peakParticles = stats.particles;

      // Only collect active-frame timing (ignore trailing idle frames)
      if (!eng.isIdle() || f === 0) {
        activeFrames++;
        const sMs = t1 - t0;
        const rMs = t2 - t1;
        stepSamples.push(sMs);
        renderSamples.push(rMs);
        totalSamples.push(sMs + rMs);

        const opSnap = snapshotOps();
        totalCanvasOps += opSnap.totalOps;
        totalPathOps += opSnap.pathOps;
        totalDrawCalls += opSnap.fillCalls + opSnap.strokeCalls + opSnap.drawImageCalls;
        totalDrawImageCalls += opSnap.drawImageCalls;
        totalSaveRestore += opSnap.saveRestore;
        totalTransforms += opSnap.transforms;
        totalStateWrites += opSnap.stateWrites;
        if (opSnap.totalOps > peakCanvasOps) peakCanvasOps = opSnap.totalOps;
      }
    }

    if (typeof eng.getPerfMetrics === 'function') {
      const m = eng.getPerfMetrics();
      bounceEventsObserved += m.bounces ?? 0;
      collisionEventsObserved += m.collisions ?? 0;
    }
  }

  const heapAfter = process.memoryUsage().heapUsed;
  const heapDeltaKb = (heapAfter - heapBefore) / 1024;
  const heapKbPerFrame = activeFrames > 0 ? heapDeltaKb / activeFrames : 0;

  const step = summarizeMs(stepSamples);
  const render = summarizeMs(renderSamples);
  const total = summarizeMs(totalSamples);
  const enq = summarizeMs(enqueueSamples);

  // Measure WebGL2 instanced staging (`renderWebGL`) + draw-call count if available
  let webglRenderMs = null;
  let webglDrawCallsPerFrame = null;
  let webglInstancesPerFrame = null;
  if (typeof DopamineParticleEngine.prototype.renderWebGL === 'function') {
    const cap = 2048;
    const pBuf = new ArrayBuffer(cap * 16 * 4);
    const sBuf = new ArrayBuffer(cap * 9 * 4);
    let drawCallsTotal = 0;
    let instancesTotal = 0;
    let glFrames = 0;
    const mockGl = {
      particleF32: new Float32Array(pBuf),
      particleU32: new Uint32Array(pBuf),
      streakF32: new Float32Array(sBuf),
      streakU32: new Uint32Array(sBuf),
      particleCount: 0,
      streakCount: 0,
      flush() {
        if (this.streakCount > 0) drawCallsTotal += 2;
        if (this.particleCount > 0) drawCallsTotal += 2;
        instancesTotal += this.particleCount;
      },
    };
    const glSamples = [];
    const glEng = new DopamineParticleEngine();
    glEng.setViewport(VIEWPORT.width, VIEWPORT.height);
    glEng.setEdgeBounce(edgeBounce);
    for (const b of buildBursts(0)) glEng.enqueue(b);
    for (let f = 0; f < frames; f++) {
      if (waveIntervalFrames > 0 && f > 0 && f % waveIntervalFrames === 0) {
        for (const b of buildBursts(f)) glEng.enqueue(b);
      }
      glEng.step(16.6667);
      if (!glEng.isIdle() || f === 0) {
        const tg0 = performance.now();
        glEng.renderWebGL(mockGl, VIEWPORT.width, VIEWPORT.height, VIEWPORT.width * 2, VIEWPORT.height * 2);
        glSamples.push(performance.now() - tg0);
        glFrames++;
      }
    }
    webglRenderMs = summarizeMs(glSamples);
    webglDrawCallsPerFrame = glFrames > 0 ? drawCallsTotal / glFrames : 0;
    webglInstancesPerFrame = glFrames > 0 ? instancesTotal / glFrames : 0;
  }

  return {
    name,
    edgeBounce,
    repeats,
    activeFrames,
    peakParticles,
    maxLiveParticlesCap: MAX_LIVE_PARTICLES,
    enqueueMs: enq,
    stepMs: step,
    renderMs: render,
    totalMs: total,
    webglRenderMs,
    webglDrawCallsPerFrame,
    webglInstancesPerFrame,
    avgCanvasOpsPerFrame: activeFrames > 0 ? totalCanvasOps / activeFrames : 0,
    peakCanvasOpsPerFrame: peakCanvasOps,
    avgPathOpsPerFrame: activeFrames > 0 ? totalPathOps / activeFrames : 0,
    avgDrawCallsPerFrame: activeFrames > 0 ? totalDrawCalls / activeFrames : 0,
    avgDrawImagePerFrame: activeFrames > 0 ? totalDrawImageCalls / activeFrames : 0,
    avgSaveRestorePerFrame: activeFrames > 0 ? totalSaveRestore / activeFrames : 0,
    avgTransformsPerFrame: activeFrames > 0 ? totalTransforms / activeFrames : 0,
    avgStateWritesPerFrame: activeFrames > 0 ? totalStateWrites / activeFrames : 0,
    heapKbPerFrame,
    bounceEventsObserved,
    collisionEventsObserved,
    // Throughput metric: active particles processed+prepped per ms
    particlesPerMs: total.avg > 0 ? peakParticles / total.avg : 0,
  };
}

// ─── 60-Weapon Variety Audit ────────────────────────────────────────────────

function auditWeaponVariety() {
  const allIds = Object.keys(WEAPON_DOPAMINE_PROFILES);
  const armoryIds = ALL_ARMORY_WEAPON_IDS;
  const patterns = new Map();
  const primaryShapes = new Map();
  const shapePairs = new Map();
  const patternShapePairs = new Map();
  const fullChoreoKeys = new Map();
  const speedBuckets = new Map();

  for (const id of allIds) {
    const p = WEAPON_DOPAMINE_PROFILES[id];
    const sp = p.particles;
    const pat = sp.pattern;
    const pathMode = sp.path ?? sp.flightPath ?? sp.motionPath ?? 'ballistic';
    const prim = sp.primary;
    const sec = sp.secondary ?? 'none';
    const spBucket = `${Math.round(sp.speedMin / 25) * 25}-${Math.round(sp.speedMax / 25) * 25}`;

    patterns.set(pat, (patterns.get(pat) ?? 0) + 1);
    primaryShapes.set(prim, (primaryShapes.get(prim) ?? 0) + 1);

    const pairKey = `${prim}+${sec}`;
    shapePairs.set(pairKey, (shapePairs.get(pairKey) ?? 0) + 1);

    const patPairKey = `${pat}|${pathMode}|${prim}+${sec}`;
    patternShapePairs.set(patPairKey, [...(patternShapePairs.get(patPairKey) ?? []), id]);

    const choreoKey = `${p.destruction}|${p.signature}|${pat}|${pathMode}|${prim}+${sec}`;
    fullChoreoKeys.set(choreoKey, [...(fullChoreoKeys.get(choreoKey) ?? []), id]);

    speedBuckets.set(spBucket, (speedBuckets.get(spBucket) ?? 0) + 1);
  }

  const duplicatePatternShapeClusters = [...patternShapePairs.entries()]
    .filter(([, list]) => list.length > 1)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([key, weapons]) => ({ key, count: weapons.length, weapons }));

  const duplicateFullChoreoClusters = [...fullChoreoKeys.entries()]
    .filter(([, list]) => list.length > 1)
    .sort((a, b) => b[1].length - a[1].length)
    .map(([key, weapons]) => ({ key, count: weapons.length, weapons }));

  return {
    totalProfiles: allIds.length,
    armoryWeaponCount: armoryIds.length,
    uniquePatterns: patterns.size,
    patternDistribution: Object.fromEntries([...patterns.entries()].sort((a, b) => b[1] - a[1])),
    uniquePrimaryShapes: primaryShapes.size,
    uniqueShapePairs: shapePairs.size,
    uniquePatternPathShapePairs: patternShapePairs.size,
    duplicatePatternPathShapeCount: duplicatePatternShapeClusters.reduce((s, c) => s + c.count - 1, 0),
    duplicatePatternPathShapeClusters: duplicatePatternShapeClusters.slice(0, 12),
    uniqueFullChoreos: fullChoreoKeys.size,
    duplicateFullChoreoClusters: duplicateFullChoreoClusters.slice(0, 10),
  };
}

// ─── Run All Scenarios ──────────────────────────────────────────────────────

function runAll() {
  const scenarios = [
    runScenario({
      name: 'normal_single_25dmg',
      frames: 60,
      repeats: 30,
      edgeBounce: false,
      buildBursts: seed => [makeBurst('blast-powder', { damage: 25, bigTier: 1, step: 0, edgeBounce: false, seed: 1000 + seed })],
    }),
    runScenario({
      name: 'normal_hyper_8weapons',
      frames: 90,
      repeats: 15,
      edgeBounce: false,
      buildBursts: seed =>
        HYPER_WEAPONS.map(([wid, slots], idx) =>
          makeBurst(wid, {
            id: `norm-${seed}-${idx}`,
            slotIndices: slots,
            damage: 18 + idx * 5,
            step: idx,
            bigTier: idx === 0 ? 3 : 2,
            isLeadSet: idx === 0,
            isRainbow: idx === 0,
            edgeBounce: false,
            seed: 2000 + seed + idx * 17,
          }),
        ),
    }),
    runScenario({
      name: 'stress_1m_single_bounce',
      frames: 120,
      repeats: 15,
      edgeBounce: true,
      buildBursts: seed => [
        makeBurst('blast-powder', {
          id: `1m-single-${seed}`,
          slotIndices: [0, 1, 3, 4, 7, 8],
          damage: 1_000_000,
          bigTier: 4,
          step: 5,
          isLeadSet: true,
          isRainbow: true,
          isFinishingBlow: true,
          edgeBounce: true,
          seed: 3000 + seed,
        }),
      ],
    }),
    runScenario({
      name: 'stress_1m_hyper_8weapons_bounce',
      frames: 150,
      repeats: 12,
      edgeBounce: true,
      buildBursts: seed =>
        HYPER_WEAPONS.map(([wid, slots], idx) =>
          makeBurst(wid, {
            id: `1m-hyper-${seed}-${idx}`,
            slotIndices: slots,
            damage: 1_000_000,
            step: idx + 1,
            bigTier: 4,
            isLeadSet: idx === 0,
            isRainbow: idx === 0 || idx === 4,
            isFinishingBlow: idx === 0,
            edgeBounce: true,
            seed: 4000 + seed + idx * 31,
          }),
        ),
    }),
    runScenario({
      name: 'stress_1m_sustained_waves_bounce',
      frames: 180,
      repeats: 8,
      edgeBounce: true,
      waveIntervalFrames: 25,
      buildBursts: seed =>
        HYPER_WEAPONS.slice(0, 6).map(([wid, slots], idx) =>
          makeBurst(wid, {
            id: `1m-wave-${seed}-${idx}`,
            slotIndices: slots,
            damage: 1_000_000,
            step: idx + 2,
            bigTier: 4,
            isLeadSet: idx === 0,
            isRainbow: idx % 2 === 0,
            edgeBounce: true,
            seed: 5000 + seed + idx * 47,
          }),
        ),
    }),
    runScenario({
      name: 'all_60_weapons_sweep',
      frames: 45,
      repeats: 3,
      edgeBounce: true,
      buildBursts: seed => {
        const ids = Object.keys(WEAPON_DOPAMINE_PROFILES);
        return ids.slice(0, 12).map((wid, idx) =>
          makeBurst(wid, {
            id: `w60-${seed}-${idx}`,
            slotIndices: [idx % 12],
            damage: 100_000,
            step: idx % 6,
            bigTier: 3,
            edgeBounce: true,
            seed: 6000 + seed + idx * 13,
          }),
        );
      },
    }),
  ];

  const variety = auditWeaponVariety();
  return {
    timestamp: new Date().toISOString(),
    nodeVersion: process.version,
    maxLiveParticlesCap: MAX_LIVE_PARTICLES,
    scenarios,
    variety,
  };
}

// ─── CLI Formatting & Compare ───────────────────────────────────────────────

const fmt = (n, d = 3) => (Number.isFinite(n) ? n.toFixed(d) : 'NaN');
const fmtInt = n => Math.round(n).toLocaleString('en-US');

function printReport(report, baseline) {
  console.log(`\n══════════════════════════════════════════════════════════════════════════════`);
  console.log(`  NShapes Match VFX Microbenchmark (${report.nodeVersion}) · MAX_LIVE_PARTICLES = ${report.maxLiveParticlesCap}`);
  console.log(`══════════════════════════════════════════════════════════════════════════════\n`);

  const baseByName = new Map((baseline?.scenarios ?? []).map(s => [s.name, s]));

  console.log(
    `${'Scenario'.padEnd(32)} ${'PeakP'.padStart(6)} ${'Step ms'.padStart(9)} ${'Rend ms'.padStart(9)} ${'Tot ms'.padStart(9)} ${'p95 ms'.padStart(9)} ${'Ops/f'.padStart(8)} ${'Path/f'.padStart(8)} ${'Img/f'.padStart(7)} ${'S/R/f'.padStart(7)}`,
  );
  console.log('─'.repeat(110));

  for (const s of report.scenarios) {
    console.log(
      `${s.name.padEnd(32)} ${String(s.peakParticles).padStart(6)} ${fmt(s.stepMs.avg, 3).padStart(9)} ${fmt(s.renderMs.avg, 3).padStart(9)} ${fmt(s.totalMs.avg, 3).padStart(9)} ${fmt(s.totalMs.p95, 3).padStart(9)} ${fmtInt(s.avgCanvasOpsPerFrame).padStart(8)} ${fmtInt(s.avgPathOpsPerFrame).padStart(8)} ${fmtInt(s.avgDrawImagePerFrame).padStart(7)} ${fmtInt(s.avgSaveRestorePerFrame).padStart(7)}`,
    );
    const b = baseByName.get(s.name);
    if (b) {
      const jsSpeedup = s.totalMs.avg > 0 ? b.totalMs.avg / s.totalMs.avg : Infinity;
      const opsReduction = s.avgCanvasOpsPerFrame > 0 ? b.avgCanvasOpsPerFrame / s.avgCanvasOpsPerFrame : Infinity;
      const pathReduction = s.avgPathOpsPerFrame > 0 ? b.avgPathOpsPerFrame / s.avgPathOpsPerFrame : Infinity;
      const perParticleSpeedup =
        b.peakParticles > 0 && s.peakParticles > 0 && s.totalMs.avg > 0
          ? (b.totalMs.avg / b.peakParticles) / (s.totalMs.avg / s.peakParticles)
          : jsSpeedup;
      console.log(
        `  ↳ vs BEFORE: JS ${fmt(jsSpeedup, 1)}× faster (${fmt(perParticleSpeedup, 1)}×/particle) · CanvasOps ${fmt(opsReduction, 1)}× fewer · PathOps ${fmt(pathReduction, 1)}× fewer · PeakP ${b.peakParticles} → ${s.peakParticles}`,
      );
    }
  }

  console.log(`\n─── Detailed 1,000,000-Damage Stress Breakdown ───`);
  const stress = report.scenarios.find(s => s.name === 'stress_1m_hyper_8weapons_bounce');
  if (stress) {
    console.log(`  Enqueue (8 weapons @ 1M DMG): avg ${fmt(stress.enqueueMs.avg, 3)} ms | max ${fmt(stress.enqueueMs.max, 3)} ms`);
    console.log(`  Physics step():               avg ${fmt(stress.stepMs.avg, 4)} ms | p95 ${fmt(stress.stepMs.p95, 4)} ms | max ${fmt(stress.stepMs.max, 4)} ms`);
    console.log(`  Canvas2D render() prep:       avg ${fmt(stress.renderMs.avg, 4)} ms | p95 ${fmt(stress.renderMs.p95, 4)} ms | max ${fmt(stress.renderMs.max, 4)} ms`);
    console.log(`  Combined step+render:         avg ${fmt(stress.totalMs.avg, 4)} ms | p95 ${fmt(stress.totalMs.p95, 4)} ms | p99 ${fmt(stress.totalMs.p99, 4)} ms`);
    console.log(`  Canvas2D ops / active frame:  avg ${fmtInt(stress.avgCanvasOpsPerFrame)} | peak ${fmtInt(stress.peakCanvasOpsPerFrame)} (pathOps=${fmtInt(stress.avgPathOpsPerFrame)}, drawCalls=${fmtInt(stress.avgDrawCallsPerFrame)}, drawImage=${fmtInt(stress.avgDrawImagePerFrame)}, save/restore=${fmtInt(stress.avgSaveRestorePerFrame)}, transforms=${fmtInt(stress.avgTransformsPerFrame)}, stateWrites=${fmtInt(stress.avgStateWritesPerFrame)})`);
    console.log(`  Peak live particles:          ${stress.peakParticles} (cap=${stress.maxLiveParticlesCap}) · bounces=${fmtInt(stress.bounceEventsObserved)} · collisions=${fmtInt(stress.collisionEventsObserved ?? 0)}`);
    if (stress.webglRenderMs) {
      const bStress = baseByName.get('stress_1m_hyper_8weapons_bounce');
      const drawReduction = bStress && stress.webglDrawCallsPerFrame > 0
        ? bStress.avgCanvasOpsPerFrame / stress.webglDrawCallsPerFrame
        : null;
      const glTotalAvg = stress.stepMs.avg + stress.webglRenderMs.avg;
      const glPerPartSpeedup = bStress && bStress.peakParticles > 0 && stress.peakParticles > 0 && glTotalAvg > 0
        ? (bStress.totalMs.avg / bStress.peakParticles) / (glTotalAvg / stress.peakParticles)
        : null;
      console.log(`  WebGL2 Instanced staging:     avg ${fmt(stress.webglRenderMs.avg, 4)} ms | p95 ${fmt(stress.webglRenderMs.p95, 4)} ms · avg ${fmt(stress.webglDrawCallsPerFrame, 1)} GPU draw calls/f (${fmtInt(stress.webglInstancesPerFrame)} instances/f)${drawReduction ? ` · ${fmt(drawReduction, 0)}× fewer API ops vs BEFORE` : ''}${glPerPartSpeedup ? ` · ${fmt(glPerPartSpeedup, 1)}× faster JS/particle` : ''}`);
    }
  }

  const v = report.variety;
  console.log(`\n─── Weapon Choreography Variety Audit (${v.totalProfiles} profiles / ${v.armoryWeaponCount} Armory weapons) ───`);
  console.log(`  Unique burst patterns:             ${v.uniquePatterns} (${Object.entries(v.patternDistribution).map(([k, n]) => `${k}:${n}`).join(', ')})`);
  console.log(`  Unique primary shapes:             ${v.uniquePrimaryShapes}`);
  console.log(`  Unique (primary+secondary) pairs:  ${v.uniqueShapePairs} / ${v.totalProfiles}`);
  console.log(`  Unique (pattern+path+shapePair):   ${v.uniquePatternPathShapePairs} / ${v.totalProfiles} (${v.duplicatePatternPathShapeCount} duplicate collisions)`);
  if (v.duplicatePatternPathShapeClusters.length > 0) {
    console.log(`  Top duplicate clusters:`);
    for (const c of v.duplicatePatternPathShapeClusters.slice(0, 8)) {
      console.log(`    - [${c.count}×] ${c.key} → ${c.weapons.join(', ')}`);
    }
  }
  console.log('');
}

const args = process.argv.slice(2);
const argVal = flag => {
  const i = args.indexOf(flag);
  return i >= 0 ? args[i + 1] : null;
};

const report = runAll();
const savePath = argVal('--save');
if (savePath) {
  fs.mkdirSync(path.dirname(path.resolve(savePath)), { recursive: true });
  fs.writeFileSync(savePath, JSON.stringify(report, null, 2));
}

const comparePath = argVal('--compare');
const baseline = comparePath ? JSON.parse(fs.readFileSync(comparePath, 'utf8')) : null;

if (args.includes('--json')) {
  console.log(JSON.stringify(report, null, 2));
} else {
  printReport(report, baseline);
}
