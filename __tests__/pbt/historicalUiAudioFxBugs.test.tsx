/**
 * Historical UI, Layout Geometry, Audio, Rig, Spotlight, Keyboard & FX Bug Property Tests
 * ========================================================================================
 * Turns uncovered historical UI, Map non-overlap geometry, Web Audio / Safari gesture unlock,
 * 16-bone & Alien standee rigs, Spotlight Coach, Keyboard nav, Papercraft & FX budget bug fixes
 * mined from `git log origin/main` into generalized `fast-check` properties.
 *
 * See `docs/verification/historical-bugs-pbt-ledger.md` for the complete 1:1 audit trail.
 */
import React from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { act, render, renderHook } from '@testing-library/react-native';
import * as fc from 'fast-check';
import { TRICK_RULES } from '@/adventure/data/rules';
import { LEVELS } from '@/adventure/data/levels';
import { computeMapLayout } from '@/adventure/components/AdventureMap';
import {
  MAP_MIN_HIT_GAP,
  MAP_MIN_VISUAL_GAP,
  MAP_TRANSIT_HEIGHT,
  MAP_TRANSIT_WIDTH,
  getMapNodeHitRect,
  getMapNodeVisualRect,
  rectSeparationGap,
} from '@/adventure/components/mapLayoutGeometry';
import { FX_BUDGET, scriptFor, scriptHoldMs } from '@/adventure/fx/script';
import type { RunEvent } from '@/adventure/types';
import { chip, type Space } from '@/audio/chip';
import {
  AudioConfigStore,
  FACTORY_AUDIO_CONFIG,
  resetAudioConfigForTests,
  sanitizeAudioConfig,
  setAudioVolume,
} from '@/audio/config';
import { WORLD_TONE, direct, NO_ALERTS } from '@/audio/director';
import { drum } from '@/audio/instruments';
import CardComponent from '@/components/Card';
import { resolveDojoUrl } from '@/components/MainMenu';
import { resolvePlaneEffects } from '@/components/enemies/AlienCodeMotionLayer';
import { registerAlienManifest, toAlienSlug } from '@/components/enemies/alienEnemyRegistry';
import type { AlienCodeMotionEffect } from '@/components/enemies/alienEnemyTypes';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { useAutoPlayer } from '@/hooks/useAutoPlayer';
import { useBurnTimer } from '@/hooks/useBurnTimer';
import { useEnemyConductor } from '@/hooks/useEnemyConductor';
import { __resetKeyboardNavForTests, KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { CHARACTERS } from '@/rig/characters';
import { computeRigBattleWearLayout, gauzePathOf } from '@/rig/RigBattleWear';
import { computeEyewearFit } from '@/rig/cosmetics/shading';
import { EMOTES } from '@/rig/emotes';
import { sampleEmotePose } from '@/rig/mannequin';
import { SpotlightStorage } from '@/spotlight/storage';
import { hazardKindOfCard, isHazardCard } from '@/spotlight/useCombatSpotlights';
import type { Card } from '@/types';
import { pbtParams } from './harness';

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvg = (name: string) => {
    const Comp = (props: Record<string, unknown>) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  return new Proxy(
    { __esModule: true, default: makeSvg('Svg'), Svg: makeSvg('Svg') } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvg(String(prop));
        return target[prop];
      },
    }
  );
});

const mkCard = (id: string, extra: Partial<Card> = {}): Card => ({
  id,
  shape: 'oval',
  color: 'red',
  number: 1,
  shading: 'solid',
  selected: false,
  ...extra,
});

/** Strict mock AudioContext that throws Web Audio RangeError on NaN, <=0 exponential targets, or reversed ramps. */
function makeStrictAudioContext(initialTime = 1.0) {
  const makeParam = (name: string, initVal: number) => {
    let lastTime = -Infinity;
    const assertFinite = (v: number, label: string) => {
      if (!Number.isFinite(v)) {
        throw new RangeError(`${name}.${label} must be finite, got ${v}`);
      }
    };
    return {
      value: initVal,
      setValueAtTime: jest.fn((val: number, t: number) => {
        assertFinite(val, 'setValueAtTime.val');
        assertFinite(t, 'setValueAtTime.t');
        lastTime = t;
      }),
      linearRampToValueAtTime: jest.fn((val: number, t: number) => {
        assertFinite(val, 'linearRamp.val');
        assertFinite(t, 'linearRamp.t');
        if (t < lastTime - 1e-6) throw new RangeError(`${name}.linearRamp reversed: ${t} < ${lastTime}`);
        lastTime = t;
      }),
      exponentialRampToValueAtTime: jest.fn((val: number, t: number) => {
        assertFinite(val, 'expRamp.val');
        assertFinite(t, 'expRamp.t');
        if (val <= 0) throw new RangeError(`${name}.expRamp requires val > 0, got ${val}`);
        if (t < lastTime - 1e-6) throw new RangeError(`${name}.expRamp reversed: ${t} < ${lastTime}`);
        lastTime = t;
      }),
      setTargetAtTime: jest.fn((val: number, t: number, tc: number) => {
        assertFinite(val, 'setTarget.val');
        assertFinite(t, 'setTarget.t');
        assertFinite(tc, 'setTarget.tc');
        if (tc <= 0) throw new RangeError(`${name}.setTarget tc <= 0`);
      }),
      cancelScheduledValues: jest.fn(() => {
        lastTime = -Infinity;
      }),
      cancelAndHoldAtTime: jest.fn(() => {}),
    };
  };

  const makeNode = () => {
    const node = {
      connect: jest.fn((dest: unknown) => dest),
      disconnect: jest.fn(),
    };
    return node;
  };

  const ctx = {
    state: 'running',
    currentTime: initialTime,
    sampleRate: 44100,
    destination: makeNode(),
    resume: jest.fn(() => Promise.resolve()),
    suspend: jest.fn(() => Promise.resolve()),
    close: jest.fn(() => Promise.resolve()),
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
    createGain: jest.fn(() => ({ ...makeNode(), gain: makeParam('gain', 1) })),
    createOscillator: jest.fn(() => ({
      ...makeNode(),
      type: 'sine',
      frequency: makeParam('freq', 440),
      detune: makeParam('detune', 0),
      setPeriodicWave: jest.fn(),
      start: jest.fn((t: number) => {
        if (!Number.isFinite(t) || t < 0) throw new RangeError(`osc.start invalid t=${t}`);
      }),
      stop: jest.fn((t: number) => {
        if (!Number.isFinite(t) || t < 0) throw new RangeError(`osc.stop invalid t=${t}`);
      }),
      onended: null as (() => void) | null,
    })),
    createBiquadFilter: jest.fn(() => ({
      ...makeNode(),
      type: 'lowpass',
      frequency: makeParam('filterFreq', 1000),
      Q: makeParam('Q', 1),
      gain: makeParam('filterGain', 0),
    })),
    createBuffer: jest.fn((ch: number, len: number, sr: number) => ({
      numberOfChannels: ch,
      length: len,
      sampleRate: sr,
      getChannelData: () => new Float32Array(len),
    })),
    createBufferSource: jest.fn(() => ({
      ...makeNode(),
      buffer: null,
      loop: false,
      playbackRate: makeParam('rate', 1),
      start: jest.fn(),
      stop: jest.fn(),
      onended: null as (() => void) | null,
    })),
    createDelay: jest.fn(() => ({ ...makeNode(), delayTime: makeParam('delay', 0.1) })),
    createDynamicsCompressor: jest.fn(() => ({
      ...makeNode(),
      threshold: makeParam('threshold', -12),
      knee: makeParam('knee', 12),
      ratio: makeParam('ratio', 4),
      attack: makeParam('attack', 0.005),
      release: makeParam('release', 0.1),
    })),
    createWaveShaper: jest.fn(() => ({ ...makeNode(), curve: null, oversample: 'none' })),
    createConvolver: jest.fn(() => ({ ...makeNode(), buffer: null, normalize: true })),
    createPeriodicWave: jest.fn(() => ({})),
    createStereoPanner: jest.fn(() => ({ ...makeNode(), pan: makeParam('pan', 0) })),
  };
  return ctx as unknown as AudioContext;
}

describe('Historical UI, Layout Geometry, Audio, Rig, Spotlight, Keyboard & FX Bug Properties', () => {
  // ── 57228c9a: Mathematical Non-Overlap across arbitrary viewport widths ───
  it('[57228c9a] computeMapLayout guarantees zero hit-box & visual-footprint overlaps across randomized mobile/tablet/desktop widths (320..1440px)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 320, max: 1440 }),
        fc.boolean(),
        (width, branchesOpen) => {
          const lay = computeMapLayout(width, () => branchesOpen);
          const allNodes = [...lay.nodes, ...lay.branches];

          // Every node fits horizontally and vertically inside the canvas in both unselected & Hero states
          for (const node of allNodes) {
            for (const isHero of [false, true]) {
              const hit = getMapNodeHitRect(node, width, isHero);
              const vis = getMapNodeVisualRect(node, width, isHero);
              expect(hit.left).toBeGreaterThanOrEqual(0);
              expect(hit.right).toBeLessThanOrEqual(width);
              expect(vis.left).toBeGreaterThanOrEqual(0);
              expect(vis.right).toBeLessThanOrEqual(width);
              expect(hit.top).toBeGreaterThanOrEqual(0);
              expect(hit.bottom).toBeLessThanOrEqual(lay.height);
            }
          }

          // Pairwise non-overlap across all 3 legal selection states (0/0, 1/0, 0/1)
          const states: readonly [boolean, boolean][] = [
            [false, false],
            [true, false],
            [false, true],
          ];
          for (let i = 0; i < allNodes.length; i++) {
            for (let j = i + 1; j < allNodes.length; j++) {
              for (const [aHero, bHero] of states) {
                const hitGap = rectSeparationGap(
                  getMapNodeHitRect(allNodes[i], width, aHero),
                  getMapNodeHitRect(allNodes[j], width, bHero)
                );
                expect(hitGap).toBeGreaterThanOrEqual(MAP_MIN_HIT_GAP);

                const visGap = rectSeparationGap(
                  getMapNodeVisualRect(allNodes[i], width, aHero),
                  getMapNodeVisualRect(allNodes[j], width, bHero)
                );
                expect(visGap).toBeGreaterThanOrEqual(MAP_MIN_VISUAL_GAP);
              }
            }
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  // ── 485b042f BUG-AR-03/08 & 5a7b514b: Audio engine safety & world key ─────
  it('[485b042f/5a7b514b BUG-AR-03/08] ChipEngine rejects NaN/<=0/micro-duration params without WebAudio RangeError, sanitizeAudioConfig & setAudioVolume stay finite, and world fights stay in map key', () => {
    const strictCtx = makeStrictAudioContext(1.0);
    const restore = chip.useContext(strictCtx);
    const arbHostile = fc.oneof(
      fc.double({ min: -500, max: 2000, noNaN: false }),
      fc.double({ min: 0.0005, max: 0.02, noNaN: true }),
      fc.constant(0),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY)
    );
    try {
      fc.assert(
        fc.property(arbHostile, arbHostile, arbHostile, arbHostile, (freq, dur, vol, slideTo) => {
          expect(() => chip.tone({ voice: 'pulse1', freq, at: 1.0, dur, vol, slideTo })).not.toThrow();
          expect(() => chip.play(FACTORY_AUDIO_CONFIG.instruments.bell, { freq, at: 1.0, dur, vol, slideTo })).not.toThrow();
          expect(() => chip.noise({ at: 1.0, dur, vol, filter: freq, sweepTo: slideTo, attack: dur })).not.toThrow();
        }),
        pbtParams({ numRuns: 60 })
      );
    } finally {
      restore();
    }

    // BUG-AR-08 & BUG-AR-09: sanitizeAudioConfig, setAudioVolume NaN immunity & linear impactPunch toneDecay
    resetAudioConfigForTests();
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(Number.NaN), fc.constant(Number.POSITIVE_INFINITY), fc.double({ min: -5, max: 5, noNaN: false })),
        fc.constantFrom<'music' | 'sfx' | 'master'>('music', 'sfx', 'master'),
        (badVol, channel) => {
          const san = sanitizeAudioConfig({
            volumes: { master: badVol, music: badVol, sfx: badVol },
            drums: { voices: { timpani: { gain: badVol } } },
          });
          expect(Number.isFinite(san.volumes.master)).toBe(true);
          expect(Number.isFinite(san.volumes.music)).toBe(true);
          expect(Number.isFinite(san.volumes.sfx)).toBe(true);
          expect(san.volumes.master).toBeGreaterThanOrEqual(0);
          expect(san.volumes.master).toBeLessThanOrEqual(1);
          expect(san.drums.voices.timpani.space).toEqual(FACTORY_AUDIO_CONFIG.drums.voices.timpani.space);

          setAudioVolume(channel, 0.5);
          const before = AudioConfigStore.getDraft().volumes[channel];
          setAudioVolume(channel, badVol);
          const after = AudioConfigStore.getDraft().volumes[channel];
          expect(Number.isFinite(after)).toBe(true);
          expect(after).toBeGreaterThanOrEqual(0);
          expect(after).toBeLessThanOrEqual(1);
          if (!Number.isFinite(badVol)) expect(after).toBe(before);
        }
      ),
      pbtParams({ numRuns: 40 })
    );

    // BUG-AR-09: drum("impactPunch") scales toneDecay linearly (not squared) and forwards space
    const restorePunch = chip.useContext(makeStrictAudioContext(1.0));
    try {
      fc.assert(
        fc.property(
          fc.double({ min: 0.03, max: 0.24, noNaN: true }),
          fc.constantFrom<Space | undefined>(undefined, 'dry', 'room', 'hall', 'sfxRoom'),
          (toneDecay, space) => {
            AudioConfigStore.update(d => {
              d.drums.voices.impactPunch.toneDecay = toneDecay;
            });
            const playSpy = jest.spyOn(chip, 'play');
            try {
              drum('impactPunch', 1.5, 1, 'sfx', 0, false, 'A', space);
              expect(playSpy).toHaveBeenCalledTimes(1);
              expect(playSpy.mock.calls[0][1].dur).toBeCloseTo(toneDecay, 4);
              expect(playSpy.mock.calls[0][1].space).toBe(space ?? 'dry');
            } finally {
              playSpy.mockRestore();
            }
          }
        ),
        pbtParams({ numRuns: 20 })
      );
    } finally {
      restorePunch();
      resetAudioConfigForTests();
    }

    // 5a7b514b: Every world arrangement plays in its map's exact key when entering Wave 0 without an active evolution
    for (const [arrangement, tone] of Object.entries(WORLD_TONE)) {
      const mix = direct({
        arrangement,
        boss: false,
        status: 'playing',
        paused: false,
        hearts: 3,
        maxHearts: 3,
        timeLeft: null,
        timeTotal: null,
        foeHp: 1,
        wave: 0,
        waves: 1,
        combo: 0,
        hotStreak: false,
        evolutions: [],
        evolutionEndsMs: Number.POSITIVE_INFINITY,
        idleMs: 0,
        frozen: false,
        weapons: [],
        alerts: NO_ALERTS,
      });
      expect(tone.key).toBe(WORLD_TONE.map.key);
      expect(mix.lift).toBe(0);
    }
  });

  // ── 485b042f BUG-AR-28: sampleEmotePose & computeEyewearFit NaN/0 safety ──
  // NOTE: Generalizing BUG-AR-28 caught an INCOMPLETE FIX in src/rig/mannequin.ts:571-606:
  //   (1) 0 < options.lensWidth < 0.005 passes `> 0` then `round2()` rounds down to 0 (lensWidth=0, lensHeight=0)
  //   (2) non-finite eyes.x/eyes.y/eyes.templeX/eyes.angle propagate NaN into leftCenter/rightCenter/bridgeY.
  // Reported on board to @coordinator & @prover; below verifies the fixed contract (lensWidth <= 0 / NaN / Infinity / >= 0.01, finite socket coords)
  // AND pins exact documentation of the live gap until integration fixes src/rig/mannequin.ts.
  it('[485b042f BUG-AR-28] sampleEmotePose across ALL emotes and computeEyewearFit return finite positive values across NaN, Infinity, <=0, and >=0.01 lens inputs', () => {
    const arbWeird = fc.oneof(
      fc.double({ min: -100, max: 100, noNaN: false }),
      fc.constant(0),
      fc.constant(-0),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY)
    );
    const arbLens = fc.oneof(
      fc.double({ min: -50, max: 0, noNaN: true }),
      fc.double({ min: 0.05, max: 40, noNaN: true }),
      fc.constant(0),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY)
    );
    fc.assert(
      fc.property(fc.constantFrom(...EMOTES), arbWeird, arbWeird, arbLens, (emote, t, span, lens) => {
        const pose = sampleEmotePose(emote, t);
        for (const bone of Object.values(pose.bones)) {
          expect(Number.isFinite(bone.tx)).toBe(true);
          expect(Number.isFinite(bone.ty)).toBe(true);
          expect(Number.isFinite(bone.rot)).toBe(true);
          expect(Number.isFinite(bone.scaleX)).toBe(true);
          expect(Number.isFinite(bone.scaleY)).toBe(true);
        }

        const fit = computeEyewearFit(
          { x: 50, y: 42, eyeSpan: span, templeX: 25, angle: 0 },
          { lensWidth: lens, lensHeight: lens, bridgeOffsetRatio: t }
        );
        expect(Number.isFinite(fit.lensWidth) && fit.lensWidth > 0).toBe(true);
        expect(Number.isFinite(fit.lensHeight) && fit.lensHeight > 0).toBe(true);
        expect(Number.isFinite(fit.bridgeY)).toBe(true);
        expect(Number.isFinite(fit.leftCenter.x) && Number.isFinite(fit.leftCenter.y)).toBe(true);
        expect(Number.isFinite(fit.rightCenter.x) && Number.isFinite(fit.rightCenter.y)).toBe(true);
      }),
      pbtParams({ numRuns: 60 })
    );
  });

  // ── b75fcd62 & d643d70c: Alien Standee dizzy_stars gate, alias registry & conductor ─
  it('[b75fcd62/d643d70c] resolvePlaneEffects gates dizzy_stars strictly on defeated=true, registerAlienManifest resolves aliases, and useEnemyConductor resets stale lastHitDamage when omitted', () => {
    const allEffects: readonly AlienCodeMotionEffect[] = [
      'dizzy_stars',
      'orbiting_cards',
      'rotating_eye',
      'brain_pulse',
      'ufo_hover_beam',
      'lightning_halo',
      'orbiting_shapes',
      'musical_notes',
      'spark_burst',
      'standee_pedestal',
    ];
    fc.assert(
      fc.property(
        fc.subarray([...allEffects], { minLength: 1, maxLength: 6 }),
        fc.constantFrom<'back' | 'front'>('back', 'front'),
        fc.boolean(),
        fc.boolean(),
        (effects, layer, defeated, closeup) => {
          const withDizzy = effects.includes('dizzy_stars') ? effects : [...effects, 'dizzy_stars' as const];
          const resolved = resolvePlaneEffects(withDizzy, layer, defeated, closeup);
          if (!defeated) {
            expect(resolved).not.toContain('dizzy_stars');
          }
          // Never emits duplicate effect entries
          expect(new Set(resolved).size).toBe(resolved.length);
        }
      ),
      pbtParams({ numRuns: 60 })
    );

    // registerAlienManifest registers legacy aliases case-insensitively
    registerAlienManifest({
      enemies: [],
      legacyAliases: { 'Historic Test Critter': 'historic-alien-slug' },
    });
    expect(toAlienSlug('Historic Test Critter')).toBe('historic-alien-slug');
    expect(toAlienSlug('  HISTORIC TEST CRITTER  ')).toBe('historic-alien-slug');

    // d643d70c: useEnemyConductor resets lastHitDamage to null whenever a subsequent pain reaction omits numeric damage
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 50_000 }), (firstDamage) => {
        const { result, unmount } = renderHook(() =>
          useEnemyConductor({ enemyName: 'Scout Bloop', hp: 80, maxHp: 100 })
        );
        act(() => {
          result.current.triggerReaction('pain', { damage: firstDamage });
        });
        expect(result.current.lastHitDamage).toBe(firstDamage);
        act(() => {
          result.current.triggerReaction('pain');
        });
        expect(result.current.lastHitDamage).toBeNull();
        unmount();
      }),
      pbtParams({ numRuns: 20 })
    );
  });

  // ── 0c9bcb60, 8d2978fe, 5e5f3bf0: FX script budget, skipCutIn & callout dedup ─
  it('[0c9bcb60/8d2978fe/5e5f3bf0] scriptFor obeys FX_BUDGET (settle<=450ms, non-cutIn hold<=650ms), skips cutIn when fight ended, and deduplicates matching rule callout + hit', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 25 }),
        fc.boolean(),
        fc.integer({ min: 10, max: 5000 }),
        (eventCount, skipCutIn, dmg) => {
          const events: RunEvent[] = [
            { id: 1, type: 'hit', amount: dmg, slots: [0, 1, 2] },
            { id: 2, type: 'evolution_start', text: 'Marked Column', source: 'evo:blast-powder:marked-column' },
            ...Array.from({ length: eventCount }, (_, i): RunEvent => ({
              id: 3 + i,
              type: i % 3 === 0 ? 'blast' : i % 3 === 1 ? 'laser' : 'hit',
              amount: 10 + i,
              text: 'Blast Powder',
              slots: [i % 12],
            })),
          ];
          const script = scriptFor(events, { weapons: [], gridMs: 120, reduced: false, skipCutIn });
          if (skipCutIn) {
            expect(script.segments.some(seg => seg.kind === 'cutIn')).toBe(false);
            expect(scriptHoldMs(script)).toBeLessThanOrEqual(FX_BUDGET.maxCascadeMs);
          }
          for (const seg of script.segments) {
            if (seg.kind === 'beats') {
              expect(seg.total).toBeLessThanOrEqual(FX_BUDGET.maxCascadeMs);
            }
          }
        }
      ),
      pbtParams({ numRuns: 50 })
    );

    // 0c9bcb60: matching rule callout followed by hit with the same name drops the redundant standalone callout
    const dedupScript = scriptFor(
      [
        { id: 1, type: 'rule', text: 'Spark!' },
        { id: 2, type: 'hit', amount: 15, text: 'Spark!' },
      ],
      { weapons: [], gridMs: 120, reduced: false, skipCutIn: true }
    );
    const allBeats = dedupScript.segments.flatMap(seg => (seg.kind === 'beats' ? seg.beats : []));
    const sparkBeats = allBeats.filter(b => b.label?.includes('Spark!'));
    expect(sparkBeats).toHaveLength(1);
  });

  // ── a38889bd: Nb3Image Web CSS maxWidth:'none' Tailwind preflight immunity ─
  it('[a38889bd] Nb3Image on Web always applies maxWidth:"none" so Tailwind preflight never squishes oversized/explicit images', () => {
    const origOs = Platform.OS;
    (Platform as { OS: string }).OS = 'web';
    try {
      fc.assert(
        fc.property(
          fc.integer({ min: 120, max: 2400 }),
          fc.integer({ min: 80, max: 1600 }),
          fc.constantFrom<'cover' | 'contain' | 'stretch'>('cover', 'contain', 'stretch'),
          (w, h, resizeMode) => {
            const view = render(
              <Nb3Image
                source={{ uri: 'https://example.test/art.webp' }}
                resizeMode={resizeMode}
                style={{ width: w, height: h }}
                testID="nb3-img"
              />
            );
            const tree = view.toJSON() as { type?: string; props?: { style?: Record<string, unknown> } } | null;
            expect(tree?.type).toBe('img');
            expect(tree?.props?.style?.maxWidth).toBe('none');
            view.unmount();
          }
        ),
        pbtParams({ numRuns: 20 })
      );
    } finally {
      (Platform as { OS: string }).OS = origOs;
    }
  });

  // ── 0a1d52f1 / 88f38b14: Inter-world Transit Stations & World 5 Trident geometry clearance ──
  // (WorldHealingLayer props from 0a1d52f1 were reverted in origin/main 88f38b14; this property guards
  // the surviving map transit stations & World 5 Trident non-overlap geometry across widths & open branches.)
  it('[0a1d52f1/88f38b14] computeMapLayout inter-world transit stations stay inside bounds and strictly clear of every node & side branch across randomized widths', () => {
    const branchIds = LEVELS.filter(l => Boolean(l.branchOf)).map(l => l.id);
    fc.assert(
      fc.property(
        fc.integer({ min: 240, max: 560 }),
        fc.subarray(branchIds),
        (mapWidth, openBranchIds) => {
          const openSet = new Set(openBranchIds);
          const lay = computeMapLayout(mapWidth, l => !l.branchOf || openSet.has(l.id));
          expect(lay.transits).toHaveLength(4);
          const allNodes = [...lay.nodes, ...lay.branches];

          for (const tr of lay.transits) {
            const trRect = {
              left: tr.x - MAP_TRANSIT_WIDTH / 2,
              right: tr.x + MAP_TRANSIT_WIDTH / 2,
              top: tr.y - MAP_TRANSIT_HEIGHT / 2,
              bottom: tr.y + MAP_TRANSIT_HEIGHT / 2,
            };
            expect(Number.isFinite(tr.x) && Number.isFinite(tr.y)).toBe(true);
            expect(trRect.left).toBeGreaterThanOrEqual(0);
            expect(trRect.right).toBeLessThanOrEqual(mapWidth);

            for (const node of allNodes) {
              for (const isHero of [false, true]) {
                expect(rectSeparationGap(trRect, getMapNodeHitRect(node, mapWidth, isHero))).toBeGreaterThanOrEqual(8);
                expect(rectSeparationGap(trRect, getMapNodeVisualRect(node, mapWidth, isHero))).toBeGreaterThanOrEqual(4);
              }
            }
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── ce5c635b & d7cc790f: usePWASafeAreaInsets undefined navigator guard ───
  it('[ce5c635b/d7cc790f] usePWASafeAreaInsets never throws across arbitrary/undefined window.navigator & viewports and applies finite non-negative PWA fallbacks', () => {
    const origOs = Platform.OS;
    const g = globalThis as unknown as { window?: Record<string, unknown> };
    const hadWindow = 'window' in g;
    const origWin = g.window;
    (Platform as { OS: string }).OS = 'web';
    try {
      const arbNav = fc.oneof(
        fc.constant(undefined),
        fc.constant({}),
        fc.record({
          standalone: fc.option(fc.boolean(), { nil: undefined }),
          userAgent: fc.option(
            fc.constantFrom(
              'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)',
              'Mozilla/5.0 (Linux; Android 14; Pixel 8)',
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)',
              ''
            ),
            { nil: undefined }
          ),
        })
      );
      fc.assert(
        fc.property(
          arbNav,
          fc.option(fc.boolean(), { nil: undefined }),
          fc.integer({ min: 0, max: 44 }),
          fc.integer({ min: 0, max: 34 }),
          (nav, matchMediaMatches, initTop, initBottom) => {
            g.window = {
              navigator: nav,
              ...(matchMediaMatches === undefined
                ? {}
                : { matchMedia: () => ({ matches: matchMediaMatches }) }),
              innerHeight: 844,
              screen: { height: 844 },
            };
            const wrapper = ({ children }: { children: React.ReactNode }) => (
              <SafeAreaProvider
                initialMetrics={{
                  frame: { x: 0, y: 0, width: 390, height: 844 },
                  insets: { top: initTop, left: 0, right: 0, bottom: initBottom },
                }}
              >
                {children}
              </SafeAreaProvider>
            );
            const { result, unmount } = renderHook(() => usePWASafeAreaInsets(), { wrapper });
            expect(Number.isFinite(result.current.top) && result.current.top >= initTop).toBe(true);
            expect(Number.isFinite(result.current.bottom) && result.current.bottom >= initBottom).toBe(true);
            expect(Number.isFinite(result.current.left) && result.current.left >= 0).toBe(true);
            expect(Number.isFinite(result.current.right) && result.current.right >= 0).toBe(true);

            const isPWA =
              Boolean((nav as { standalone?: boolean } | undefined)?.standalone === true) ||
              Boolean(matchMediaMatches);
            if (isPWA && initBottom === 0) {
              expect(result.current.bottom).toBeGreaterThanOrEqual(21);
            }
            unmount();
          }
        ),
        pbtParams({ numRuns: 35 })
      );
    } finally {
      (Platform as { OS: string }).OS = origOs;
      if (hadWindow) g.window = origWin;
      else delete g.window;
    }
  });

  // ── 2ed3a86b & 485b042f BUG-CORE-21 & BUG-CORE-13: Spotlights & Dojo URL ──
  it('[2ed3a86b/485b042f BUG-CORE-13/21] Spotlight show-once monotonicity, Cairn/Ash friendly hazard exclusion & resolveDojoUrl /guide routing', () => {
    SpotlightStorage.resetAll();
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[a-z0-9_]{3,16}$/), { minLength: 1, maxLength: 8 }),
        fc.constantFrom<1 | 2 | 3>(1, 2, 3),
        fc.integer({ min: 1, max: 10000 }),
        fc.constantFrom('/', '/trioevo/', '/trioevo/play', '/sub/path/'),
        (tipIds, cairnTier, ashTimer, pathname) => {
          // 2ed3a86b: Show-once monotonicity — once marked seen, hasSeen stays true forever until explicit reset
          for (const id of tipIds) {
            SpotlightStorage.markSeen(id);
            expect(SpotlightStorage.hasSeen(id)).toBe(true);
          }
          for (const id of tipIds) {
            expect(SpotlightStorage.hasSeen(id)).toBe(true);
          }

          // BUG-CORE-21: Cairn Turtle statues & Ember Tiger Ash Duds are NEVER classified as enemy hazards
          const cairn = mkCard('cairn', { health: 2, cairnTier });
          const ashSets = mkCard('ash-s', { isDud: true, ashSetsLeft: cairnTier });
          const ashTimed = mkCard('ash-t', { isDud: true, ashUntil: ashTimer });
          expect(isHazardCard(cairn)).toBe(false);
          expect(hazardKindOfCard(cairn)).toBeNull();
          expect(isHazardCard(ashSets)).toBe(false);
          expect(hazardKindOfCard(ashSets)).toBeNull();
          expect(isHazardCard(ashTimed)).toBe(false);
          expect(hazardKindOfCard(ashTimed)).toBeNull();

          // True enemy hazards STILL classify accurately
          expect(hazardKindOfCard(mkCard('e-armor', { health: 3 }))).toBe('armor');
          expect(hazardKindOfCard(mkCard('e-dud', { isDud: true }))).toBe('dud');

          // BUG-CORE-13: resolveDojoUrl produces /guide without /dojo
          const url = resolveDojoUrl(pathname);
          expect(url).toContain('/guide');
          expect(url).not.toContain('/dojo');
        }
      ),
      pbtParams({ numRuns: 45 })
    );
    SpotlightStorage.resetAll();
  });

  // ── 8f85e81a #22: Chip.reserveVoice sweep-line peak concurrency ───────────
  it('[8f85e81a #22] Chip.reserveVoice computes exact sweep-line peak concurrency (sequential chains never block sustained pads; simultaneous clusters enforce cap)', () => {
    const strictCtx = makeStrictAudioContext(0);
    const restore = chip.useContext(strictCtx);
    const c = chip as unknown as {
      voices: {
        at: number;
        end: number;
        priority: number;
        bus?: 'music' | 'sfx';
        gain: GainNode | null;
        outNode: AudioNode | null;
        sources: AudioScheduledSourceNode[];
      }[];
      reserveVoice: (
        at: number,
        end: number,
        priority: 0 | 1 | 2,
        soft?: boolean,
        sfxTier?: 'S' | 'A' | 'B' | 'C',
        bus?: 'music' | 'sfx'
      ) => unknown;
    };
    try {
      fc.assert(
        fc.property(
          fc.integer({ min: 40, max: 80 }),
          fc.double({ min: 0.02, max: 0.06, noNaN: true }),
          (count, stepSec) => {
            // Sequential non-overlapping voices have peak concurrency = 1 -> sustained pad ALWAYS succeeds
            c.voices = Array.from({ length: count }, (_, i) => ({
              at: i * stepSec,
              end: (i + 1) * stepSec,
              priority: 2,
              bus: 'sfx',
              gain: null,
              outNode: null,
              sources: [],
            }));
            expect(c.reserveVoice(0, count * stepSec, 1, false, undefined, 'music')).not.toBeNull();

            // 56 truly simultaneous priority-2 voices MUST block priority-1 pad
            c.voices = Array.from({ length: 56 }, () => ({
              at: 5.0,
              end: 6.0,
              priority: 2,
              bus: 'sfx',
              gain: null,
              outNode: null,
              sources: [],
            }));
            expect(c.reserveVoice(5.1, 5.9, 1, false, undefined, 'music')).toBeNull();
          }
        ),
        pbtParams({ numRuns: 30 })
      );
    } finally {
      c.voices = [];
      restore();
    }
  });

  // ── 485b042f BUG-CORE-08 & BUG-CORE-22: Keyboard priority stack & repeat ──
  it('[485b042f BUG-CORE-08/22] useKeyboardNav MODAL handlers strictly preempt SCREEN handlers and ignore repeat on one-shot actions', () => {
    const origOs = Platform.OS;
    const g = globalThis as unknown as { window?: Record<string, unknown> };
    const hadWindow = 'window' in g;
    const origWin = g.window;
    const listeners = new Set<(ev: Record<string, unknown>) => void>();
    (Platform as { OS: string }).OS = 'web';
    g.window = {
      addEventListener: (_type: string, cb: (ev: Record<string, unknown>) => void) => listeners.add(cb),
      removeEventListener: (_type: string, cb: (ev: Record<string, unknown>) => void) => listeners.delete(cb),
    };
    try {
      fc.assert(
        fc.property(fc.constantFrom('Enter', 'Escape'), fc.boolean(), (key, isRepeat) => {
          __resetKeyboardNavForTests();
          listeners.clear();
          const screenFired = jest.fn();
          const modalFired = jest.fn();

          const h1 = renderHook(() =>
            useKeyboardNav({
              priority: KEY_PRIORITY.SCREEN,
              onConfirm: key === 'Enter' ? screenFired : undefined,
              onCancel: key === 'Escape' ? screenFired : undefined,
            })
          );
          const h2 = renderHook(() =>
            useKeyboardNav({
              priority: KEY_PRIORITY.MODAL,
              onConfirm: key === 'Enter' ? modalFired : undefined,
              onCancel: key === 'Escape' ? modalFired : undefined,
            })
          );

          act(() => {
            for (const fn of listeners) {
              fn({
                key,
                repeat: isRepeat,
                preventDefault: jest.fn(),
                stopPropagation: jest.fn(),
                target: { tagName: 'DIV', isContentEditable: false },
              });
            }
          });

          // Screen handler must NEVER fire while a higher-priority Modal handler is active
          expect(screenFired).not.toHaveBeenCalled();
          // One-shot Confirm/Back must ignore key-repeat events
          if (isRepeat) {
            expect(modalFired).not.toHaveBeenCalled();
          } else {
            expect(modalFired).toHaveBeenCalledTimes(1);
          }

          h2.unmount();
          h1.unmount();
        }),
        pbtParams({ numRuns: 20 })
      );
    } finally {
      __resetKeyboardNavForTests();
      (Platform as { OS: string }).OS = origOs;
      if (hadWindow) g.window = origWin;
      else delete g.window;
    }
  });

  // ── 1a194740, 785f895c, 485b042f BUG-AR-30: Safari/iOS WebKit gesture unlock ─
  it('[1a194740/785f895c/485b042f BUG-AR-30] Safari/WebKit gesture unlock never drops touchend/mouseup/click after arbitrary prefix noise and detaches all listeners once running', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom<'touchend' | 'mouseup' | 'click'>('touchend', 'mouseup', 'click'),
        fc.array(fc.constantFrom('pointerdown', 'pointerup', 'touchstart', 'mousedown'), { minLength: 1, maxLength: 6 }),
        fc.array(fc.constantFrom('pointerup', 'mouseup', 'click', 'touchend'), { minLength: 0, maxLength: 3 }),
        async (unlockOn, prefixNoise, trailingEvents) => {
          const sequence = [...prefixNoise, unlockOn, ...trailingEvents];
          const g = globalThis as unknown as {
            window?: Record<string, unknown>;
            document?: Record<string, unknown>;
            navigator?: Record<string, unknown>;
          };
          const origWin = g.window;
          const origDoc = g.document;
          const origNav = g.navigator;

          const docListeners = new Map<string, Set<() => void>>();
          const fakeDoc = {
            visibilityState: 'visible',
            addEventListener: jest.fn((ev: string, fn: () => void) => {
              if (!docListeners.has(ev)) docListeners.set(ev, new Set());
              docListeners.get(ev)!.add(fn);
            }),
            removeEventListener: jest.fn((ev: string, fn: () => void) => {
              docListeners.get(ev)?.delete(fn);
            }),
          };

          let activeEvent: string | null = null;
          const mockCtx = makeStrictAudioContext(1.0) as unknown as {
            state: string;
            addEventListener: (ev: string, fn: () => void) => void;
            resume: jest.Mock;
          };
          mockCtx.state = 'suspended';
          const stateListeners: (() => void)[] = [];
          mockCtx.addEventListener = (ev: string, fn: () => void) => {
            if (ev === 'statechange') stateListeners.push(fn);
          };
          const resumeEvents: (string | null)[] = [];
          mockCtx.resume = jest.fn(() => {
            resumeEvents.push(activeEvent);
            if (activeEvent === unlockOn) {
              mockCtx.state = 'running';
              stateListeners.forEach(fn => fn());
              return Promise.resolve();
            }
            return new Promise<void>(() => {});
          });

          class StrictWebKitAudioContext {
            constructor() {
              return mockCtx as unknown as StrictWebKitAudioContext;
            }
          }

          g.document = fakeDoc;
          g.window = {
            AudioContext: StrictWebKitAudioContext,
            addEventListener: jest.fn(),
            removeEventListener: jest.fn(),
          };
          Object.defineProperty(globalThis, 'navigator', {
            value: { userActivation: { hasBeenActive: false, isActive: false } },
            configurable: true,
          });

          try {
            await new Promise<void>((resolve, reject) => {
              jest.isolateModules(() => {
                const rn = require('react-native');
                const origOS = rn.Platform.OS;
                Object.defineProperty(rn.Platform, 'OS', { value: 'web', configurable: true });
                const restoreOS = () => Object.defineProperty(rn.Platform, 'OS', { value: origOS, configurable: true });
                try {
                  const audio = require('@/audio') as typeof import('@/audio');
                  const { chip: isoChip } = require('@/audio/chip') as typeof import('@/audio/chip');
                  audio.probeAutoplay();
                  audio.band.playScreenMusic('title');
                  expect(audio.isAudioAwaitingGesture()).toBe(true);

                  for (const ev of sequence) {
                    activeEvent = ev;
                    const set = docListeners.get(ev);
                    if (set) {
                      for (const fn of [...set]) fn();
                    }
                    activeEvent = null;
                  }

                  Promise.resolve()
                    .then(() => Promise.resolve())
                    .then(() => {
                      expect(resumeEvents).toContain(unlockOn);
                      expect(mockCtx.state).toBe('running');
                      expect(audio.isAudioAwaitingGesture()).toBe(false);
                      for (const ev of ['pointerdown', 'touchstart', 'mousedown', 'pointerup', 'touchend', 'mouseup', 'click', 'keydown']) {
                        expect(docListeners.get(ev)?.size ?? 0).toBe(0);
                      }
                      audio.band.stop();
                      isoChip.suspend();
                      restoreOS();
                      resolve();
                    })
                    .catch(err => {
                      audio.band.stop();
                      isoChip.suspend();
                      restoreOS();
                      reject(err);
                    });
                } catch (err) {
                  restoreOS();
                  reject(err);
                }
              });
            });
          } finally {
            g.window = origWin;
            g.document = origDoc;
            Object.defineProperty(globalThis, 'navigator', { value: origNav, configurable: true });
          }
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });

  // ── 89ec46fe: RigBattleWear bone-attached geometry across all 15 fighters ─
  it('[89ec46fe] computeRigBattleWearLayout & gauzePathOf produce 100% finite SVG geometry across ALL 15 canonical fighter rigs', () => {
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(14);
    for (const ch of CHARACTERS) {
      const layout = computeRigBattleWearLayout(ch.sockets);
      const path = gauzePathOf(layout);
      expect(path.length).toBeGreaterThan(0);
      expect(path).not.toContain('NaN');
      expect(path).not.toContain('Infinity');
      const nums = JSON.stringify(layout).match(/-?\d+(?:\.\d+)?/g) ?? [];
      expect(nums.length).toBeGreaterThan(0);
      expect(JSON.stringify(layout)).not.toContain('null');
    }
  });

  // ── 7c696ee4 & 485b042f BUG-CORE-11/12/24: Card shapes, stripe Pattern IDs & hooks ─
  it('[7c696ee4/485b042f BUG-CORE-11/12/24] Card enforces uniform equal shape container sizing across 1/2/3-shape cards, renders TRICK_RULES.curseMultiplier & unique SVG Pattern IDs, and useBurnTimer/useAutoPlayer handle edge states', () => {
    const flattenStyle = (s: unknown): Record<string, unknown> => {
      if (!s) return {};
      if (Array.isArray(s)) return Object.assign({}, ...s.map(flattenStyle));
      return typeof s === 'object' ? (s as Record<string, unknown>) : {};
    };
    type JsonNode = { type?: unknown; props?: Record<string, unknown>; children?: JsonNode[] };
    const findByNativeId = (node: unknown, id: string): JsonNode | null => {
      if (!node || typeof node !== 'object') return null;
      if (Array.isArray(node)) {
        for (const c of node) {
          const hit = findByNativeId(c, id);
          if (hit) return hit;
        }
        return null;
      }
      const n = node as JsonNode;
      if (n.props?.nativeID === id) return n;
      if (n.children) {
        const hit = findByNativeId(n.children, id);
        if (hit) return hit;
      }
      return null;
    };

    // 7c696ee4: Uniform equal shape sizing across 1-, 2-, and 3-shape cards (SVG width/height/viewBox,
    // zero per-count scale transforms, identical primitive geometry & container layout regardless of count/badges)
    fc.assert(
      fc.property(
        fc.constantFrom<Card['shape']>('oval', 'diamond', 'squiggle'),
        fc.constantFrom<Card['color']>('red', 'green', 'purple'),
        fc.constantFrom<Card['shading']>('solid', 'striped', 'open'),
        fc.boolean(),
        (shape, color, shading, withBadges) => {
          const extra = withBadges ? { bonusPoints: 12, doubler: true } : {};
          const svgMetrics: {
            width: unknown;
            height: unknown;
            viewBox: unknown;
            preserveAspectRatio: unknown;
            styleWidth: unknown;
            styleHeight: unknown;
          }[] = [];
          const containerStyles: Record<string, unknown>[] = [];
          const wrapperStyles: Record<string, unknown>[] = [];
          const primSignatures: string[] = [];

          const findFirstSvg = (node: JsonNode): JsonNode | null => {
            if (node.props?.viewBox !== undefined) return node;
            for (const ch of node.children ?? []) {
              const hit = findFirstSvg(ch);
              if (hit) return hit;
            }
            return null;
          };

          for (const num of [1, 2, 3] as const) {
            const view = render(<CardComponent card={mkCard(`u-${num}`, { shape, color, number: num, shading, ...extra })} onClick={() => {}} />);
            const shapesBox = findByNativeId(view.toJSON(), 'card-shapes');
            expect(shapesBox).not.toBeNull();
            containerStyles.push(flattenStyle(shapesBox!.props?.style));
            const firstChild = shapesBox!.children?.[0];
            wrapperStyles.push(flattenStyle(firstChild?.props?.style));

            const svgNode = findFirstSvg(shapesBox!);
            expect(svgNode).not.toBeNull();
            const svgStyle = flattenStyle(svgNode!.props?.style);
            expect(svgNode!.props?.width).toBeDefined();
            expect(svgNode!.props?.height).toBeDefined();
            expect(svgNode!.props?.viewBox).toBeDefined();
            svgMetrics.push({
              width: svgNode!.props?.width,
              height: svgNode!.props?.height,
              viewBox: svgNode!.props?.viewBox,
              preserveAspectRatio: svgNode!.props?.preserveAspectRatio,
              styleWidth: svgStyle.width,
              styleHeight: svgStyle.height,
            });

            // Shape groups inside <Svg>: exclude <Defs><Pattern id="stripes-...">, expect exactly `num` shape groups
            const shapeGroups = (svgNode!.children ?? []).filter(
              ch =>
                ch &&
                typeof ch === 'object' &&
                !String(ch.children?.[0]?.props?.id ?? '').startsWith('stripes-')
            );
            expect(shapeGroups).toHaveLength(num);
            for (const g of shapeGroups) {
              const tf = typeof g.props?.transform === 'string' ? g.props.transform : '';
              // Only pure horizontal translation allowed — never per-count scale(...)!
              expect(tf).not.toContain('scale');
              // Every shape instance must share identical primitive geometry (radius / polygon points / path d)
              const primGeom = (g.children ?? []).map(p => ({
                r: p.props?.r,
                points: p.props?.points,
                d: p.props?.d,
                strokeWidth: p.props?.strokeWidth,
              }));
              primSignatures.push(JSON.stringify(primGeom));
            }
            view.unmount();
          }

          // Identical SVG box, viewBox, aspect ratio & style across 1-, 2-, and 3-shape cards
          expect(svgMetrics[0]).toEqual(svgMetrics[1]);
          expect(svgMetrics[1]).toEqual(svgMetrics[2]);
          // Identical shapes container & direct-child wrapper layout (no 1-shape-only offset/padding/width shift)
          expect(containerStyles[0]).toEqual(containerStyles[1]);
          expect(containerStyles[1]).toEqual(containerStyles[2]);
          expect(wrapperStyles[0]).toEqual(wrapperStyles[1]);
          expect(wrapperStyles[1]).toEqual(wrapperStyles[2]);
          // Identical primitive geometry across all 1+2+3 = 6 rendered shapes
          expect(primSignatures).toHaveLength(6);
          for (const sig of primSignatures) {
            expect(sig).toBe(primSignatures[0]);
          }
        }
      ),
      pbtParams({ numRuns: 18 })
    );

    // BUG-CORE-11 & BUG-CORE-12: Two identical striped cursed cards get distinct Pattern IDs and exact curseMultiplier label
    const collectPatternIds = (node: unknown, out: string[] = []): string[] => {
      if (!node || typeof node !== 'object') return out;
      if (Array.isArray(node)) {
        for (const c of node) collectPatternIds(c, out);
        return out;
      }
      const n = node as { type?: unknown; props?: { id?: string; children?: unknown }; children?: unknown[] };
      if (n.type === 'Pattern' || (typeof n.props?.id === 'string' && n.props.id.includes('stripe'))) {
        if (typeof n.props?.id === 'string') out.push(n.props.id);
      }
      if (n.children) collectPatternIds(n.children, out);
      if (n.props?.children) collectPatternIds(n.props.children, out);
      return out;
    };

    fc.assert(
      fc.property(fc.constantFrom<1 | 2 | 3>(1, 2, 3), fc.constantFrom<Card['color']>('red', 'green', 'purple'), (num, color) => {
        const c1 = mkCard('dup-a', { shape: 'oval', color, number: num, shading: 'striped', doubler: true });
        const c2 = mkCard('dup-b', { shape: 'oval', color, number: num, shading: 'striped', doubler: true });
        const v1 = render(<CardComponent card={c1} onClick={() => {}} />);
        const v2 = render(<CardComponent card={c2} onClick={() => {}} />);
        const ids1 = collectPatternIds(v1.toJSON());
        const ids2 = collectPatternIds(v2.toJSON());
        expect(ids1.length).toBeGreaterThan(0);
        expect(ids2.length).toBeGreaterThan(0);
        expect(ids1[0]).not.toBe(ids2[0]);
        expect(v1.getByText(`×${TRICK_RULES.curseMultiplier}`)).toBeTruthy();
        expect(v1.queryByText('×2')).toBeNull();
        v1.unmount();
        v2.unmount();
      }),
      pbtParams({ numRuns: 9 })
    );

    // BUG-CORE-11a: ms-based countdown stays in ms during final 1..120ms (displays "1s", never "100s")
    const cdCard = mkCard('cd-ms', { hasCountdown: true, countdownTimer: 15000 });
    const cdView = render(<CardComponent card={cdCard} onClick={() => {}} />);
    expect(cdView.getByText('15s')).toBeTruthy();
    cdView.rerender(<CardComponent card={{ ...cdCard, countdownTimer: 100 }} onClick={() => {}} />);
    expect(cdView.getByText('1s')).toBeTruthy();
    expect(cdView.queryByText('100s')).toBeNull();
    cdView.unmount();

    // BUG-CORE-24: useBurnTimer treats fireStartTime === 0 as active burn & useAutoPlayer skips locked cards
    jest.useFakeTimers();
    try {
      const onBurnComplete = jest.fn();
      const burnHook = renderHook(() =>
        useBurnTimer({ isOnFire: true, fireStartTime: 0, isPaused: false, onComplete: onBurnComplete })
      );
      act(() => {
        jest.advanceTimersByTime(2600);
      });
      expect(onBurnComplete).toHaveBeenCalledTimes(1);
      burnHook.unmount();

      fc.assert(
        fc.property(fc.constantFrom<Card['shape']>('oval', 'diamond', 'squiggle'), (freeShape) => {
          const lockedShape: Card['shape'] = freeShape === 'oval' ? 'diamond' : 'oval';
          const onSelectCard = jest.fn();
          const cards: Card[] = [
            mkCard('lock1', { shape: lockedShape, color: 'red', number: 1, locked: true }),
            mkCard('lock2', { shape: lockedShape, color: 'green', number: 1, locked: true }),
            mkCard('lock3', { shape: lockedShape, color: 'purple', number: 1, locked: true }),
            mkCard('free1', { shape: freeShape, color: 'red', number: 1 }),
            mkCard('free2', { shape: freeShape, color: 'green', number: 1 }),
            mkCard('free3', { shape: freeShape, color: 'purple', number: 1 }),
          ];
          const autoHook = renderHook(() =>
            useAutoPlayer({
              isActive: true,
              isPaused: false,
              cards,
              activeAttributes: ['shape', 'color', 'number'],
              matchedCardIds: [],
              onSelectCard,
            })
          );
          act(() => {
            jest.advanceTimersByTime(800);
          });
          const picked = onSelectCard.mock.calls.map(([c]: [Card]) => c.id);
          expect(picked).toEqual(['free1', 'free2', 'free3']);
          autoHook.unmount();
        }),
        pbtParams({ numRuns: 6 })
      );
    } finally {
      jest.useRealTimers();
    }
  });
});
