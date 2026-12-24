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
import { act,render,renderHook } from '@testing-library/react-native';
import * as fc from 'fast-check';
import { chip,type Space } from '@/audio/chip';
import {
AudioConfigStore,
FACTORY_AUDIO_CONFIG,
resetAudioConfigForTests,
sanitizeAudioConfig,
setAudioVolume,
} from '@/audio/config';
import { WORLD_TONE,direct,NO_ALERTS } from '@/audio/director';
import { drum } from '@/audio/instruments';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { __resetKeyboardNavForTests,KEY_PRIORITY,useKeyboardNav } from '@/hooks/useKeyboardNav';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { CHARACTERS } from '@/rig/characters';
import { computeRigBattleWearLayout,gauzePathOf } from '@/rig/RigBattleWear';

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
});
