import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(__dirname, '..');

const ESM_PIXEL_HELPERS = `
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { analyze, detectSpritePops, resolveSpriteGateConfig } from './scripts/motion/analyze.mjs';
const { PNG } = createRequire(import.meta.url)('pngjs');
const tmpBase = process.env.MOTION_TEST_PAYLOAD ? JSON.parse(process.env.MOTION_TEST_PAYLOAD).tmpBase : '';
const popsOf = out => out.hints.filter(h => h.code === 'SPRITE-POP');

const makeCanvas = (W, H, draw) => {
  const data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4;
    const [r, g, b, a = 255] = draw(x, y);
    data[o] = r; data[o + 1] = g; data[o + 2] = b; data[o + 3] = a;
  }
  return { width: W, height: H, data };
};
const ellipseFrame = (W, H, { cx, cy, rx, ry, color, bg = [250, 246, 238, 255] }) =>
  makeCanvas(W, H, (x, y) => (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 ? [...color, 255] : bg));
const blend = (a, b, alpha) => {
  const data = new Uint8Array(a.data.length);
  for (let i = 0; i < data.length; i++) data[i] = Math.round(a.data[i] * (1 - alpha) + b.data[i] * alpha);
  return { width: a.width, height: a.height, data };
};
const writeCapture = (dir, { W = 96, H = 96, frames = 24, drawFrame, shot, regions = {}, tracks = [], clip, size, url = 'http://localhost:8099/dev/fighters', activityVal = 10 }) => {
  const framesDir = path.join(dir, 'frames');
  fs.mkdirSync(framesDir, { recursive: true });
  for (let f = 0; f < frames; f++) {
    const png = new PNG({ width: W, height: H });
    const px = drawFrame(f);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const [r, g, b, a = 255] = px(x, y);
      png.data[o] = r; png.data[o + 1] = g; png.data[o + 2] = b; png.data[o + 3] = a;
    }
    fs.writeFileSync(path.join(framesDir, 'f' + String(f).padStart(3, '0') + '.png'), PNG.sync.write(png));
  }
  const capture = {
    shot, label: 'test', url, sha: 'testsha', step: 16, dpr: 1, viewport: { width: 390, height: 844 },
    clip: clip === undefined ? { x: 0, y: 0, width: W, height: H } : clip,
    size: size ?? { x: 0, y: 0, width: W, height: H }, preroll: 0, ambient: 0, frames,
    activity: Array.from({ length: frames }, (_, i) => (i === 0 ? 0 : activityVal)),
    boxes: Array.from({ length: frames }, () => [0, 0, W, H]), regions, tracks,
  };
  fs.writeFileSync(path.join(dir, 'capture.json'), JSON.stringify(capture));
  return capture;
};
const buildMovingCard = (sub, { shot, regions, trackLabel, baseCx, shiftXVal, shiftYVal, teleportAt = null, popDx, baseCol, popCol, drawBorder }) => {
  const d = path.join(tmpBase, sub);
  const rows = [];
  writeCapture(d, {
    W: 120, H: 96, frames: 32, url: 'http://localhost:8099' + shot.path, activityVal: 12, shot, regions,
    tracks: [{ id: 1, label: trackLabel, first: 0, s: rows, last: 31 }],
    drawFrame: f => {
      const sx0 = f >= 10 && f < 22 ? shiftXVal : 0, sy0 = f >= 10 && f < 22 ? shiftYVal : 0;
      const vpCx = baseCx + sx0, vpCy = 46 + sy0;
      rows.push([f, vpCx, vpCy, 74, 74, 1, 0]);
      const p = ((Math.floor(f / 4) % 8) / 8) * Math.PI * 2;
      const pop = teleportAt != null && f >= teleportAt;
      const cx = vpCx + (pop ? popDx : Math.sin(p) * 1.4), cy = vpCy + Math.cos(p) * 1.2;
      return (x, y) => drawBorder(x, y, sx0, sy0) ?? (Math.hypot(x - cx, y - cy) <= 18 ? (pop ? popCol : baseCol) : [255, 255, 255]);
    },
  });
  return analyze(d);
};
`;

const runNodeEsm = <T = unknown>(code: string, payload?: unknown, withHelpers = true): T => {
  const env = { ...process.env, MOTION_TEST_PAYLOAD: payload !== undefined ? JSON.stringify(payload) : '' };
  const stdout = execFileSync('node', ['--input-type=module', '-e', withHelpers ? `${ESM_PIXEL_HELPERS}\n${code}` : code], { cwd: ROOT, encoding: 'utf8', env });
  return JSON.parse(stdout.trim()) as T;
};

const runTmpNodeEsm = <T = unknown>(prefix: string, code: string): T => {
  const tmpBase = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  try { return runNodeEsm<T>(code, { tmpBase }); } finally { fs.rmSync(tmpBase, { recursive: true, force: true }); }
};

type ShotSpec = { id: string; frames: number; path: string; actionFrames: number[]; spriteGate?: { viewportKey?: string; snapFrames?: number[]; trackViewport?: boolean; roiInset?: number; stabilizeStageShake?: boolean } };
const readShotSpecs = (modPath: string, ids: string[], requiredListed: string[]): Record<string, ShotSpec> => {
  const listOut = execFileSync('node', [path.join(ROOT, 'scripts/motion/capture.mjs'), '--list'], { cwd: ROOT, encoding: 'utf8' });
  for (const id of requiredListed) expect(listOut).toContain(id);
  return runNodeEsm<Record<string, ShotSpec>>(`
    import shots from '${modPath}';
    const ids = ${JSON.stringify(ids)};
    console.log(JSON.stringify(Object.fromEntries(ids.map(id => {
      const s = shots[id];
      return [id, { id: s.id, frames: s.frames, path: s.path, actionFrames: Array.isArray(s.actions) ? s.actions.map(a => a.at) : [], spriteGate: s.spriteGate }];
    }))));
  `, undefined, false);
};

describe('SPRITE-POP pixel-continuity & centroid-jump gate (scripts/motion/analyze.mjs)', () => {
  it('catches synthetic 1-frame UV-cell teleport spikes while passing smooth 16fps idle loops', () => {
    const result = runNodeEsm<{
      smooth: { findings: { code: string; at: number }[]; summary: { popCount: number; maxSpikeMult: number } };
      teleported: { findings: { code: string; at: number; reason: string; spikeMult: number; l1: number; rms: number }[]; summary: { popCount: number } };
    }>(`
      const makeFrame = ({ cx, cy, rx, ry, color, bg = [250, 246, 238, 255], earShift = 0, stripePhase = 0 }) =>
        makeCanvas(96, 96, (x, y) => {
          const inFig = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 || Math.hypot(x - (cx - 12), y - (cy - ry + 2 + earShift)) <= 8 || Math.hypot(x - (cx + 12), y - (cy - ry + 2 - earShift)) <= 8;
          if (!inFig) return bg;
          const st = ((x + y + stripePhase) % 10) < 3 ? 28 : 0;
          return [Math.max(0, color[0] - st), Math.max(0, color[1] - st), Math.max(0, color[2] - st), 255];
        });
      const smoothFrames = Array.from({ length: 68 }, (_, f) => {
        const p = ((Math.floor(f / 4) % 32) / 32) * Math.PI * 2;
        return makeFrame({ cx: 48 + Math.sin(p) * 2, cy: 52 + Math.cos(p) * 2, rx: 24 + Math.sin(p) * 1.2, ry: 22 + Math.cos(p) * 1.2, color: [228, 124, 38], earShift: Math.sin(p) * 2.5, stripePhase: Math.round(Math.sin(p) * 2) });
      });
      const lunge = makeFrame({ cx: 53, cy: 45, rx: 34, ry: 15, color: [45, 70, 170], earShift: 5, stripePhase: 4 });
      const teleportFrames = smoothFrames.map((fr, f) => (f >= 24 && f < 36 ? lunge : { width: fr.width, height: fr.height, data: new Uint8Array(fr.data) }));
      console.log(JSON.stringify({ smooth: detectSpritePops(smoothFrames, { snapFrames: [] }), teleported: detectSpritePops(teleportFrames, { snapFrames: [] }) }));
    `);
    expect([result.smooth.findings.length, result.smooth.summary.popCount]).toEqual([0, 0]);
    expect(result.smooth.summary.maxSpikeMult).toBeLessThan(3.8);
    expect(result.teleported.findings.map(f => f.at)).toEqual(expect.arrayContaining([24, 36]));
    const f24 = result.teleported.findings.find(f => f.at === 24);
    expect(f24?.code).toBe('SPRITE-POP');
    expect(f24!.spikeMult > 3.8 && f24!.l1 >= 5.5).toBe(true);
  });

  it('catches synthetic -12px sideways centroid registration snaps even with identical pose art', () => {
    const result = runNodeEsm<{ findings: { code: string; at: number; reason: string; dcx: number; centroidShiftPx: number; centroidShiftRatio: number }[] }>(`
      const frames = Array.from({ length: 32 }, (_, f) =>
        ellipseFrame(100, 100, { cx: 56 + (f >= 16 ? -12 : 0), cy: 52 + Math.sin((Math.floor(f / 4) / 8) * Math.PI * 2) * 1.2, rx: 18, ry: 18, color: [220, 110, 30], bg: [0, 0, 0, 0] })
      );
      console.log(JSON.stringify(detectSpritePops(frames, { snapFrames: [] })));
    `);
    const f16 = result.findings.find(f => f.at === 16);
    expect(f16?.code).toBe('SPRITE-POP');
    expect(f16!.dcx <= -11 && f16!.centroidShiftPx >= 11 && f16!.centroidShiftRatio > 0.1).toBe(true);
    expect(['centroid-jump', 'both']).toContain(f16?.reason);
  });

  it('ignores whitelisted Sakurai snapFrames while still flagging unwhitelisted recovery teleports', () => {
    const result = runNodeEsm<{ findings: { code: string; at: number }[]; steps: { frame: number; snapped: boolean; popped: boolean }[] }>(`
      const frames = Array.from({ length: 48 }, (_, f) => {
        const p = ((Math.floor(f / 4) % 12) / 12) * Math.PI * 2;
        return f >= 4 && f <= 37
          ? ellipseFrame(96, 96, { cx: 62, cy: 46, rx: 30, ry: 14, color: [40, 80, 210], bg: [255, 255, 255, 255] })
          : ellipseFrame(96, 96, { cx: 48 + Math.sin(p) * 1.5, cy: 52 + Math.cos(p) * 1.5, rx: 22, ry: 22, color: [230, 125, 35], bg: [255, 255, 255, 255] });
      });
      console.log(JSON.stringify(detectSpritePops(frames, { snapFrames: [2, 3, 4, 5, 6, 7, 8, 9] })));
    `);
    expect(result.findings.map(f => f.at)).not.toContain(4);
    expect(result.findings.map(f => f.at)).toContain(38);
    expect([result.steps.find(s => s.frame === 4)?.snapped, result.steps.find(s => s.frame === 38)?.popped]).toEqual([true, true]);
  });

  it('passes smooth 64ms (4-frame) dual-layer crossfades with zero false positives while catching the 1-frame hard cut of the same poses', () => {
    const result = runNodeEsm<{ hardCut: { findings: { at: number }[] }; crossfade: { findings: { at: number }[]; summary: { popCount: number; maxCentroidShiftRatio: number } } }>(`
      const idleAt = f => {
        const p = ((Math.floor(f / 4) % 16) / 16) * Math.PI * 2;
        return ellipseFrame(96, 96, { cx: 48 + Math.sin(p) * 1.8, cy: 52 + Math.cos(p) * 1.6, rx: 22, ry: 22, color: [225, 128, 42], bg: [248, 244, 236, 255] });
      };
      const coil = ellipseFrame(96, 96, { cx: 43, cy: 56, rx: 26, ry: 17, color: [155, 80, 145], bg: [248, 244, 236, 255] });
      const hardFrames = Array.from({ length: 56 }, (_, f) => (f >= 20 && f < 36 ? coil : idleAt(f)));
      const fadeFrames = Array.from({ length: 56 }, (_, f) =>
        f >= 20 && f < 24 ? blend(idleAt(19), coil, (f - 19) / 4) : f >= 24 && f < 36 ? coil : f >= 36 && f < 40 ? blend(coil, idleAt(f), (f - 35) / 4) : idleAt(f)
      );
      console.log(JSON.stringify({ hardCut: detectSpritePops(hardFrames, { snapFrames: [] }), crossfade: detectSpritePops(fadeFrames, { snapFrames: [] }) }));
    `);
    expect(result.hardCut.findings.map(f => f.at)).toEqual(expect.arrayContaining([20, 36]));
    expect([result.crossfade.findings.length, result.crossfade.summary.popCount]).toEqual([0, 0]);
    expect(result.crossfade.summary.maxCentroidShiftRatio).toBeLessThan(0.1);
  });

  it('wires SPRITE-POP into analyze(dir) for spriteGate / primary sprite clips and leaves non-sprite shots untouched', () => {
    const res = runTmpNodeEsm<{
      nonSpritePops: number; nonSpriteHasContinuity: boolean;
      gatePopFrames: number[]; spriteGateReport: string; autoPopFrames: number[];
    }>('trioevo-sprite-pop-', `
      const drawFrame = f => {
        const cx = f === 4 ? 66 : f >= 14 ? 36 : 50 + (f % 4 === 0 ? 1 : 0);
        const col = f === 4 ? [40, 70, 220] : f >= 14 ? [30, 150, 90] : [225, 125, 40];
        return (x, y) => (Math.hypot(x - cx, y - 50) <= 18 ? [...col, 255] : [255, 255, 255, 255]);
      };
      const mk = (sub, shot, extra = {}) => {
        const d = path.join(tmpBase, sub);
        writeCapture(d, { drawFrame, shot, regions: { 'fighter-sprite-viewport': [0, 0, 96, 96] }, ...extra });
        return analyze(d);
      };
      const nonSprite = mk('non-sprite', { id: 'synthetic-fullscreen-board', about: 'Non-sprite', path: '/', mute: [] }, { clip: null, size: { x: 0, y: 0, width: 390, height: 844 }, regions: { 'fighter-sprite-viewport': [14, 63, 44, 44] } });
      const gate = mk('sprite-gate', { id: 'synthetic-sprite-gate', about: 'Gate', path: '/dev/fighters', mute: [], spriteGate: { snapFrames: [4, 5] } });
      const auto = mk('auto-clip', { id: 'synthetic-auto-sprite', about: 'Auto', path: '/dev/fighters', mute: [] });
      console.log(JSON.stringify({ nonSpritePops: popsOf(nonSprite).length, nonSpriteHasContinuity: Boolean(nonSprite.spriteContinuity), gatePopFrames: popsOf(gate).map(h => h.at), spriteGateReport: gate.report, autoPopFrames: popsOf(auto).map(h => h.at) }));
    `);
    expect([res.nonSpriteHasContinuity, res.nonSpritePops]).toEqual([false, 0]);
    expect(res.gatePopFrames).not.toContain(4);
    expect(res.gatePopFrames).not.toContain(5);
    expect(res.gatePopFrames).toContain(14);
    expect(res.spriteGateReport).toContain('**SPRITE-POP** f14');
    expect(res.spriteGateReport).toContain('Sprite continuity');
    expect(res.autoPopFrames).toEqual(expect.arrayContaining([4, 14]));
  });

  it('registers updated fighter-sprite-idle-loop (68f) and all 5 mandatory fighter transition shots', () => {
    const required = ['fighter-sprite-idle-loop', 'fighter-tx-mood-tempo', 'fighter-tx-throw-full-cycle', 'fighter-tx-combat-interrupt', 'fighter-tx-sleepy-wake', 'fighter-tx-mainmenu-press'];
    const specs = readShotSpecs('./scripts/motion/shots/fighters.mjs', ['fighter-panda-jab', ...required], required);
    expect([specs['fighter-sprite-idle-loop'].frames, specs['fighter-sprite-idle-loop'].spriteGate?.snapFrames]).toEqual([68, []]);
    expect([specs['fighter-panda-jab'].spriteGate?.snapFrames, specs['fighter-panda-jab'].spriteGate?.stabilizeStageShake]).toEqual([[2, 3, 4, 5, 6, 7, 8, 9, 10], true]);
    expect([specs['fighter-tx-mood-tempo'].frames, specs['fighter-tx-mood-tempo'].spriteGate?.snapFrames]).toEqual([72, []]);
    expect([specs['fighter-tx-throw-full-cycle'].frames, specs['fighter-tx-throw-full-cycle'].spriteGate?.snapFrames, specs['fighter-tx-throw-full-cycle'].spriteGate?.stabilizeStageShake]).toEqual([84, [2, 3, 4, 5, 6, 7, 8, 9], true]);
    expect(specs['fighter-tx-combat-interrupt'].frames).toBe(64);
    expect(specs['fighter-tx-combat-interrupt'].spriteGate?.snapFrames?.length).toBeGreaterThan(0);
    expect([specs['fighter-tx-sleepy-wake'].frames, specs['fighter-tx-sleepy-wake'].spriteGate?.snapFrames]).toEqual([60, []]);
    expect([specs['fighter-tx-mainmenu-press'].frames, specs['fighter-tx-mainmenu-press'].path, specs['fighter-tx-mainmenu-press'].spriteGate?.trackViewport]).toEqual([72, '/', true]);
    expect(specs['fighter-tx-mainmenu-press'].spriteGate?.roiInset).toBeGreaterThanOrEqual(4);
  });

  it('tracks moving viewport containers via trackViewport + roiInset so heroCard yellow border motion never triggers false centroid pops while real sprite teleports still fail', () => {
    const res = runTmpNodeEsm<{ smoothPressPops: { at: number }[]; teleportPressPops: { at: number }[] }>('trioevo-sprite-track-', `
      const base = {
        shot: { id: 'synthetic-moving-card', about: 'Moving card', path: '/', mute: [], spriteGate: { snapFrames: [], trackViewport: true, roiInset: 4 } },
        regions: { 'fighter-sprite-viewport': [13, 9, 80, 77] }, trackLabel: 'fighter-sprite-viewport›div',
        baseCx: 50, shiftXVal: 5.5, shiftYVal: 2.6, popDx: -12, baseCol: [228, 124, 38], popCol: [35, 85, 200],
        drawBorder: (x, y, sx, sy) => (x < 10 + sx || y < 6 + sy ? [244, 196, 48] : x < 13 + sx || y < 9 + sy ? [18, 18, 18] : null),
      };
      console.log(JSON.stringify({ smoothPressPops: popsOf(buildMovingCard('smooth-card', base)), teleportPressPops: popsOf(buildMovingCard('pop-card', { ...base, teleportAt: 18 })) }));
    `);
    expect(res.smoothPressPops).toHaveLength(0);
    expect(res.teleportPressPops.map(p => p.at)).toContain(18);
  });

  it('distinguishes smooth multi-frame eased crossfades / continuous lunges from isolated 1-frame teleports and 2-frame flickers', () => {
    const res = runNodeEsm<{ easedCrossfadePops: { at: number }[]; flickerPops: { at: number }[]; isolatedTeleportPops: { at: number }[] }>(`
      const poseA = ellipseFrame(96, 96, { cx: 48, cy: 50, rx: 22, ry: 22, color: [225, 125, 40] });
      const poseB = ellipseFrame(96, 96, { cx: 46, cy: 54, rx: 27, ry: 17, color: [145, 75, 155] });
      const alphas = [0.18, 0.54, 0.86, 1.0];
      const eased = Array.from({ length: 36 }, (_, f) => f < 16 ? poseA : f < 20 ? blend(poseA, poseB, alphas[f - 16]) : poseB);
      const flicker = Array.from({ length: 36 }, (_, f) => (f === 16 ? poseB : poseA));
      const teleport = Array.from({ length: 36 }, (_, f) => (f >= 16 ? poseB : poseA));
      console.log(JSON.stringify({
        easedCrossfadePops: detectSpritePops(eased, { snapFrames: [] }).findings,
        flickerPops: detectSpritePops(flicker, { snapFrames: [] }).findings,
        isolatedTeleportPops: detectSpritePops(teleport, { snapFrames: [] }).findings,
      }));
    `);
    expect(res.easedCrossfadePops).toHaveLength(0);
    expect(res.flickerPops.map(p => p.at)).toEqual(expect.arrayContaining([16, 17]));
    expect(res.isolatedTeleportPops.map(p => p.at)).toContain(16);
  });

  it('compensates rigid battle-stage camera shake (e.g. multSlam vertical shake & header dip) without missing real sprite teleports', () => {
    const res = runTmpNodeEsm<{ smoothShakePops: { at: number }[]; teleportUnderShakePops: { at: number }[] }>('trioevo-stage-shake-', `
      const shakeMap = { 12: 1.9, 13: 3.1, 14: 3.1, 15: -2.1, 16: -2.2, 17: 1.5, 18: 1.6, 19: -1.0, 20: -1.1 };
      const build = (sub, teleportAt) => {
        const d = path.join(tmpBase, sub);
        const hpRows = [];
        writeCapture(d, {
          W: 128, H: 112, frames: 36, url: 'http://localhost:8099/dev/adventure', activityVal: 14,
          clip: { x: 0, y: 17, width: 128, height: 112 }, size: { x: 0, y: 17, width: 128, height: 112 },
          shot: { id: 'synthetic-stage-shake', about: 'Stage shake', path: '/dev/adventure', mute: [], spriteGate: { snapFrames: [] } },
          regions: { 'run-foe-hp': [20, 4, 100, 14], 'fighter-sprite-viewport': [0, 6, 112, 100] },
          tracks: [{ id: 1, label: '#run-foe-hp-trail', first: 0, s: hpRows, last: 35 }],
          drawFrame: f => {
            const camDy = shakeMap[f] ?? 0, hpW = Math.max(40, 100 - Math.max(0, f - 11) * 6);
            hpRows.push([f, 20 + hpW / 2, 10 + camDy, hpW, 12, 1, 0]);
            const p = ((Math.floor(f / 4) % 8) / 8) * Math.PI * 2, pop = teleportAt != null && f >= teleportAt;
            const cx = 56 + (pop ? -13 : Math.sin(p) * 1.4), cy = 62 + camDy + Math.cos(p) * 1.2;
            const col = pop ? [40, 80, 210] : [228, 124, 38];
            return (x, y) => {
              if (Math.hypot(x - cx, y - cy) <= 20) return col;
              const sy = y - camDy;
              return sy < 12 ? ((x % 8 < 4) ? [28, 28, 28] : [250, 244, 230]) : sy > 76 ? [128 + ((x * 7) % 24), 178 + ((Math.floor(sy) * 5) % 20), 98] : [232, 240, 216];
            };
          },
        });
        return popsOf(analyze(d));
      };
      console.log(JSON.stringify({ smoothShakePops: build('smooth-shake', null), teleportUnderShakePops: build('pop-shake', 26) }));
    `);
    expect(res.smoothShakePops).toHaveLength(0);
    expect(res.teleportUnderShakePops.map(p => p.at)).toContain(26);
  });

  it('recognizes regular periodic 16fps cadence trains under 60Hz overlay FX while still catching violent outlier whips and isolated teleports', () => {
    const res = runNodeEsm<{ smoothCadencePops: { at: number }[]; violentWhipPops: { at: number }[]; isolatedPopPops: { at: number }[] }>(`
      const makeCheer = ({ poseStep, heartY, whip = false, isolatedPop = false }) => {
        const ang = (poseStep / 6) * Math.PI * 2;
        const rx = whip ? 28 : isolatedPop ? 26 : 18 + Math.sin(ang) * 3, ry = whip ? 29 : isolatedPop ? 10 : 18 - Math.sin(ang) * 3;
        const cy = whip ? 30 : 34 - Math.abs(Math.sin(ang)) * 2.5, col = whip ? [15, 30, 175] : isolatedPop ? [20, 170, 90] : [225, 115, 35];
        return makeCanvas(64, 64, (x, y) => {
          if (Math.hypot(x - 52, y - heartY) <= 5) return [235, 60, 110];
          if (((x - 32) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) {
            const band = ((x + y + poseStep * 5) % 12) < 5 ? 65 : 0;
            return [Math.max(0, col[0] - band), Math.max(0, col[1] - band), Math.max(0, col[2] - band)];
          }
          return [255, 255, 255];
        });
      };
      const smooth = Array.from({ length: 32 }, (_, f) => makeCheer({ poseStep: f === 7 ? 1.45 : Math.floor(f / 4), heartY: 56 - f * 1.4 }));
      const whip = Array.from({ length: 32 }, (_, f) => makeCheer({ poseStep: Math.floor(f / 4), heartY: 56 - f * 1.4, whip: f >= 16 && f < 20 }));
      const isolated = Array.from({ length: 32 }, (_, f) => makeCheer({ poseStep: 0, heartY: 56 - f * 1.4, isolatedPop: f >= 16 }));
      console.log(JSON.stringify({
        smoothCadencePops: detectSpritePops(smooth, { snapFrames: [] }).findings,
        violentWhipPops: detectSpritePops(whip, { snapFrames: [] }).findings,
        isolatedPopPops: detectSpritePops(isolated, { snapFrames: [] }).findings,
      }));
    `);
    expect(res.smoothCadencePops).toHaveLength(0);
    expect(res.violentWhipPops.map(p => p.at)).toContain(16);
    expect(res.isolatedPopPops.map(p => p.at)).toContain(16);
  });

  it('auto-activates on enemy-sprite-viewport, honors explicit spriteGate.viewportKey when both viewports exist, and leaves non-sprite shots untouched', () => {
    const res = runTmpNodeEsm<{
      autoConfig: { auto: boolean; viewportKey: string } | null; nonSpriteConfig: unknown;
      autoEnemyPops: { at: number; who: string }[]; autoEnemyReport: string;
      explicitEnemyPops: { at: number; who: string }[]; explicitEnemyWho: string;
      nonSpriteHasContinuity: boolean; nonSpritePopCount: number;
    }>('trioevo-enemy-sprite-pop-', `
      const mk = (sub, { shot, W = 96, H = 96, regions, clip, duel = false }) => {
        const d = path.join(tmpBase, sub);
        const cap = writeCapture(d, {
          W, H, shot, regions, clip,
          drawFrame: f => (x, y) => {
            if (duel && x < 96) {
              const fcx = f >= 10 ? 32 : 50 + (f % 4 === 0 ? 1 : 0);
              return Math.hypot(x - fcx, y - 48) <= 18 ? (f >= 10 ? [210, 45, 45] : [225, 130, 40]) : [255, 255, 255];
            }
            const cx = (duel ? 96 : 0) + (f === 4 ? 66 : f >= 14 ? (duel ? 32 : 34) : 50 + (f % 4 === 0 ? 1 : 0));
            const col = f === 4 ? [40, 70, 220] : f >= 14 ? [30, 150, 90] : [135, 70, 190];
            return Math.hypot(x - cx, y - 48) <= 18 ? col : [255, 255, 255];
          },
        });
        return { cap, out: analyze(d) };
      };
      const auto = mk('auto-enemy', { shot: { id: 'synthetic-auto-enemy', about: 'Auto', path: '/dev/fighters', mute: [] }, regions: { 'enemy-sprite-viewport': [0, 0, 96, 96] } });
      const explicit = mk('explicit-enemy', { shot: { id: 'synthetic-explicit-enemy', about: 'Explicit', path: '/dev/adventure', mute: [], spriteGate: { viewportKey: 'enemy-sprite-viewport', snapFrames: [4, 5] } }, W: 192, duel: true, regions: { 'fighter-sprite-viewport': [0, 0, 96, 96], 'enemy-sprite-viewport': [96, 0, 96, 96] } });
      const nonSprite = mk('non-sprite-enemy', { shot: { id: 'synthetic-fullscreen-enemy', about: 'Full', path: '/', mute: [] }, clip: null, regions: { 'enemy-sprite-viewport': [280, 64, 48, 48] } });
      console.log(JSON.stringify({
        autoConfig: resolveSpriteGateConfig(auto.cap), nonSpriteConfig: resolveSpriteGateConfig(nonSprite.cap),
        autoEnemyPops: popsOf(auto.out), autoEnemyReport: auto.out.report,
        explicitEnemyPops: popsOf(explicit.out), explicitEnemyWho: explicit.out.spriteContinuity?.summary?.who ?? '',
        nonSpriteHasContinuity: Boolean(nonSprite.out.spriteContinuity), nonSpritePopCount: popsOf(nonSprite.out).length,
      }));
    `);
    expect(res.autoConfig).toEqual({ auto: true, viewportKey: 'enemy-sprite-viewport' });
    expect(res.autoEnemyPops.map(p => p.at)).toEqual(expect.arrayContaining([4, 14]));
    expect(res.autoEnemyPops.every(p => p.who === 'enemy-sprite-viewport')).toBe(true);
    expect(res.autoEnemyReport).toContain('Sprite continuity (enemy-sprite-viewport');
    expect(res.explicitEnemyWho).toBe('enemy-sprite-viewport');
    const ef = res.explicitEnemyPops.map(p => p.at);
    expect(ef).toContain(14);
    for (const skipped of [4, 5, 10]) expect(ef).not.toContain(skipped);
    expect([res.nonSpriteConfig, res.nonSpriteHasContinuity, res.nonSpritePopCount]).toEqual([null, false, 0]);
  });

  it('tracks moving enemy-sprite-viewport containers via trackViewport + roiInset (including track-only lookup without regions) while catching internal teleports', () => {
    const res = runTmpNodeEsm<{ smoothPops: { at: number }[]; smoothWho: string; teleportPops: { at: number; who: string }[]; trackOnlySmoothPops: { at: number }[]; trackOnlyWho: string }>('trioevo-enemy-track-', `
      const base = {
        shot: { id: 'synthetic-moving-enemy-card', about: 'Moving enemy', path: '/dev/fighters', mute: [], spriteGate: { viewportKey: 'enemy-sprite-viewport', snapFrames: [], trackViewport: true, roiInset: 4 } },
        regions: { 'enemy-sprite-viewport': [19, 9, 80, 77] }, trackLabel: 'enemy-sprite-viewport›div',
        baseCx: 62, shiftXVal: -6, shiftYVal: 2.5, popDx: 12, baseCol: [132, 68, 185], popCol: [35, 165, 95],
        drawBorder: (x, y, sx, sy) => (x > 102 + sx || y < 6 + sy ? [124, 58, 237] : x > 99 + sx || y < 9 + sy ? [22, 22, 22] : null),
      };
      const [smooth, pop, trackOnly] = [
        buildMovingCard('smooth-enemy-card', base),
        buildMovingCard('pop-enemy-card', { ...base, teleportAt: 18 }),
        buildMovingCard('track-only-enemy-card', { ...base, regions: {}, trackLabel: '#adventure-run-enemy' }),
      ];
      console.log(JSON.stringify({
        smoothPops: popsOf(smooth), smoothWho: smooth.spriteContinuity?.summary?.who ?? '',
        teleportPops: popsOf(pop), trackOnlySmoothPops: popsOf(trackOnly), trackOnlyWho: trackOnly.spriteContinuity?.summary?.who ?? '',
      }));
    `);
    expect([res.smoothPops.length, res.smoothWho, res.trackOnlySmoothPops.length, res.trackOnlyWho]).toEqual([0, 'enemy-sprite-viewport', 0, 'enemy-sprite-viewport']);
    expect(res.teleportPops.map(p => p.at)).toContain(18);
    expect(res.teleportPops[0]?.who).toBe('enemy-sprite-viewport');
  });

  it('registers all 5 Wave 1 enemy sprite transition shots with enemy-sprite-viewport spriteGate configs', () => {
    const required = ['enemy-sprite-idle-loop', 'enemy-tx-boss-attack', 'enemy-tx-hit-recoil', 'enemy-tx-sleepy-wake', 'enemy-tx-taunt-mood'];
    const specs = readShotSpecs('./scripts/motion/shots/enemies.mjs', required, required);
    expect([specs['enemy-sprite-idle-loop'].frames, specs['enemy-sprite-idle-loop'].path, specs['enemy-sprite-idle-loop'].spriteGate]).toEqual([68, '/dev/fighters', { viewportKey: 'enemy-sprite-viewport', snapFrames: [] }]);
    expect([specs['enemy-tx-boss-attack'].frames, specs['enemy-tx-boss-attack'].path, specs['enemy-tx-boss-attack'].spriteGate?.viewportKey]).toEqual([84, '/dev/fighters', 'enemy-sprite-viewport']);
    expect(specs['enemy-tx-boss-attack'].spriteGate?.snapFrames).toEqual(expect.arrayContaining([12, 17]));
    expect(Math.max(...(specs['enemy-tx-boss-attack'].spriteGate?.snapFrames ?? []))).toBeLessThan(20);
    expect([specs['enemy-tx-hit-recoil'].frames, specs['enemy-tx-hit-recoil'].spriteGate?.viewportKey, specs['enemy-tx-hit-recoil'].spriteGate?.stabilizeStageShake]).toEqual([84, 'enemy-sprite-viewport', true]);
    expect(specs['enemy-tx-hit-recoil'].path).toContain('/dev/adventure');
    expect(specs['enemy-tx-hit-recoil'].path).toContain('level=1-3');
    expect(specs['enemy-tx-hit-recoil'].spriteGate?.snapFrames).toEqual(expect.arrayContaining([5, 20, 21]));
    expect(specs['enemy-tx-hit-recoil'].spriteGate?.snapFrames).not.toContain(10);
    expect(Math.max(...(specs['enemy-tx-hit-recoil'].spriteGate?.snapFrames ?? []))).toBeLessThan(27);
    expect([specs['enemy-tx-sleepy-wake'].frames, specs['enemy-tx-sleepy-wake'].path, specs['enemy-tx-sleepy-wake'].spriteGate, specs['enemy-tx-sleepy-wake'].actionFrames.length]).toEqual([64, '/dev/fighters', { viewportKey: 'enemy-sprite-viewport', snapFrames: [] }, 2]);
    expect([specs['enemy-tx-taunt-mood'].frames, specs['enemy-tx-taunt-mood'].path, specs['enemy-tx-taunt-mood'].spriteGate, specs['enemy-tx-taunt-mood'].actionFrames.length]).toEqual([72, '/dev/fighters', { viewportKey: 'enemy-sprite-viewport', snapFrames: [] }, 4]);
  });

  it('locks foreground centroid background mode across the sequence so borderline border uniformity never fabricates a mid-shot centroid jump', () => {
    const res = runNodeEsm<{ stablePops: { at: number }[]; stableMaxShiftPx: number; teleportPops: { at: number }[] }>(`
      const makeBorderline = ({ rightWhite, shiftX = 0, bob = 0 }) =>
        makeCanvas(100, 100, (x, y) => {
          if (Math.hypot(x - (64 + shiftX), y - (56 + bob)) <= 18) return [38, 132, 52];
          if (y >= 98 || (rightWhite && (x >= 98 || (x < 6 && y < 12)))) return [255, 255, 255];
          return y < 60 ? [228, 236, 214] : [122, 166, 96];
        });
      const stable = Array.from({ length: 32 }, (_, f) => makeBorderline({ rightWhite: f < 16, bob: (Math.floor(f / 4) % 2) * 0.8 }));
      const teleport = Array.from({ length: 32 }, (_, f) => makeBorderline({ rightWhite: f < 16, bob: (Math.floor(f / 4) % 2) * 0.8, shiftX: f >= 22 ? -18 : 0 }));
      const sOut = detectSpritePops(stable, { snapFrames: [] });
      console.log(JSON.stringify({ stablePops: sOut.findings, stableMaxShiftPx: sOut.summary.maxCentroidShiftPx, teleportPops: detectSpritePops(teleport, { snapFrames: [] }).findings }));
    `);
    expect(res.stablePops).toHaveLength(0);
    expect(res.stableMaxShiftPx).toBeLessThan(3);
    expect(res.teleportPops.map(p => p.at)).toContain(22);
  });
});
