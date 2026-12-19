/**
 * Regression test suite for Audio, 16-Bone Rigs & Character Visuals bug fixes (BUG-AR-01 .. BUG-AR-30).
 */
import React from 'react';
import { PanResponder, ScrollView, TextInput, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { useSharedValue } from 'react-native-reanimated';
import { Path as SvgPath, Polygon as SvgPolygon } from 'react-native-svg';
import fs from 'node:fs';
import path from 'node:path';
import { chip } from '@/audio/chip';
import { ambience } from '@/audio/ambience';
import { band } from '@/audio/band';
import { AudioConfigStore, FACTORY_AUDIO_CONFIG, resetAudioConfigForTests, sanitizeAudioConfig, setAudioVolume } from '@/audio/config';
import { drum } from '@/audio/instruments';
import { audioFlags } from '@/audio/settings';
import { renderOffline, sfx, setMusicEnabled, setSfxEnabled, unlockAudio } from '@/audio';
import { AudioSlider, StepGrid16 } from '@/components/audio-studio/AudioControls';
import { StageTab } from '@/components/audio-studio/StageTab';
import { AudioStudio } from '@/components/audio-studio/AudioStudio';
import { SynthTab } from '@/components/audio-studio/SynthTab';
import { useCreatureMotion } from '@/components/creatures/useCreatureMotion';
import { FIGHTER_MOTION } from '@/components/fighters/FighterAvatar';
import { CreatureDamageOverlay } from '@/components/creatures/CreatureDamageOverlay';
import { CreatureStage } from '@/components/creatures/CreatureStage';
import { FighterBuildAura } from '@/components/fighters/FighterBuildAura';
import { EnemyEffectsOverlay } from '@/components/enemies/EnemyEffectsOverlay';
import { getEnemyPersonality } from '@/components/enemies/enemyRegistry';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { FaceRig } from '@/rig/FaceRig';
import { CHARACTERS, COSMETICS_BY_ID, EMOTES, MANNEQUIN, RIG_REACTION_HOLD_MS, SkeletalRigRenderer, computeEyewearFit, sampleEmotePose } from '@/rig';
import { randomizeLoadoutForCharacter } from '@/rig/wardrobeStore';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import {
  createInspectableAudioContext, makeMood, walkJson, withAudioCtx, withWebAudioEnv, wrapWardrobe,
  type InspectableAudioContext,
} from './testUtils/audioFxTestHarness';

const mockWithRepeat = jest.fn();
let mockReducedMotionFlag = false;

jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotionFlag }));
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('@/hooks/useGuardedFrameCallback', () => ({ useGuardedFrameCallback: () => ({ setActive: jest.fn(), callbackId: 0, isActive: false }) }));
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true, ...actual, default: actual.default ?? actual,
    withRepeat: (...args: unknown[]) => { mockWithRepeat(...args); return actual.withRepeat(...args); },
  };
});

describe('Audio engine regression fixes (BUG-AR-01 .. BUG-AR-09, BUG-AR-30)', () => {
  beforeEach(() => { __setAppActiveForTests(true); resetAudioConfigForTests(); setMusicEnabled(true); setSfxEnabled(true); });
  afterEach(() => { band.stop(); ambience.stop(); jest.useRealTimers(); jest.restoreAllMocks(); });

  it('BUG-AR-01: renderOffline restores chip/audioFlags/config BEFORE startRendering resolves and guards unknown arrangements', async () => {
    const liveMock = createInspectableAudioContext({ strict: true, initialTime: 2.0 });
    const restoreLive = chip.useContext(liveMock.ctx);
    let resolveRender!: (buf: AudioBuffer) => void;
    const DeferredOffline = function () {
      return createInspectableAudioContext({ strict: true, offline: true, startRendering: () => new Promise<AudioBuffer>(r => { resolveRender = r; }) }).ctx;
    };
    try {
      await withWebAudioEnv({ OfflineAudioContextCtor: DeferredOffline, resetChip: false }, async () => {
        audioFlags.music = false; audioFlags.sfx = false;
        const p = renderOffline({ plan: [{ arrangement: 'nonexistent_world_xyz', bars: 1 }], song: 'cloudline-drift' });
        expect([chip.ctx, chip.isOffline, audioFlags.music, audioFlags.sfx]).toEqual([liveMock.ctx, false, false, false]);
        resolveRender({ numberOfChannels: 1, length: 256, sampleRate: 44100, duration: 256 / 44100, getChannelData: () => new Float32Array(256) } as unknown as AudioBuffer);
        expect(await p).not.toBeNull();
      });
    } finally { restoreLive(); }
  });

  it('BUG-AR-02: ChipEngine.ensure() recovers cleanly when live AudioContext is closed', async () => {
    const instances: InspectableAudioContext[] = [];
    const FakeCtx = function () { const m = createInspectableAudioContext({ strict: true, initialTime: 0.5 }); instances.push(m); return m.ctx; };
    await withWebAudioEnv({ AudioContextCtor: FakeCtx }, () => {
      expect([chip.ensure(), instances.length, chip.liveContext]).toEqual([true, 1, instances[0].ctx]);
      instances[0].state = 'closed';
      expect([chip.ensure(), instances.length, chip.liveContext, chip.ctx]).toEqual([true, 2, instances[1].ctx, instances[1].ctx]);
    });
  });

  it('BUG-AR-03: ChipEngine tone/play/noise reject NaN/<=0 params and never produce reversed short-duration ramps', () => {
    withAudioCtx({ strict: true, initialTime: 1.0 }, () => {
      const patch = FACTORY_AUDIO_CONFIG.instruments.bell;
      for (const fn of [
        () => chip.tone({ voice: 'pulse1', freq: Number.NaN, at: 1.0, dur: 0.1 }),
        () => chip.tone({ voice: 'pulse1', freq: -440, at: 1.0, dur: 0.1 }),
        () => chip.tone({ voice: 'pulse1', freq: 440, at: 1.0, dur: 0 }),
        () => chip.tone({ voice: 'pulse1', freq: 440, at: 1.0, dur: -0.2 }),
        () => chip.tone({ voice: 'pulse1', freq: 440, at: 1.0, dur: 0.005, slideTo: -100, vol: Number.NaN }),
        () => chip.play(patch, { freq: -220, at: 1.0, dur: 0.2 }),
        () => chip.play(patch, { freq: 440, at: 1.0, dur: Number.NaN }),
        () => chip.play(patch, { freq: 440, at: 1.0, dur: 0.05, slideTo: -50, vol: Number.NaN }),
        () => chip.noise({ at: 1.0, dur: -0.1, vol: 0.5 }),
        () => chip.noise({ at: 1.0, dur: 0.05, vol: Number.NaN, filter: Number.NaN, sweepTo: -10, attack: -0.02 }),
      ]) expect(fn).not.toThrow();
    });
  });

  it('BUG-AR-04: Ambience cleans up partial sources/nodes when startBed throws and skips OfflineAudioContext', () => {
    withAudioCtx({ strict: true, failOnSourceIndex: 2 }, failMock => {
      try {
        ambience.setBiome('camp');
        expect([
          ambience.isPlaying, failMock.bufferSources.length, failMock.bufferSources[0].stop.mock.calls.length,
          failMock.bufferSources[0].disconnect.mock.calls.length > 0, failMock.oscs.length, failMock.oscs[0].stop.mock.calls.length,
          failMock.oscs[0].disconnect.mock.calls.length > 0,
        ]).toEqual([false, 1, 1, true, 1, 1, true]);
      } finally { ambience.stop(); }
    });

    const chipInternals = chip as unknown as { live: AudioContext | null };
    const prevLive = chipInternals.live;
    chipInternals.live = null;
    try {
      withAudioCtx({ strict: true, offline: true }, offlineMock => {
        try {
          expect(chip.isOffline).toBe(true);
          ambience.setBiome('camp');
          expect([ambience.isPlaying, offlineMock.bufferSources.length]).toEqual([false, 0]);
        } finally { ambience.stop(); }
      });
    } finally { chipInternals.live = prevLive; }
  });

  it('BUG-AR-05: Offline SFX reel does not poison live lastPlayed timestamps when live clock is earlier', async () => {
    const InstantOffline = function () { return createInspectableAudioContext({ strict: true, offline: true }).ctx; };
    const liveMock = createInspectableAudioContext({ strict: true, initialTime: 0.1 });
    const restoreLive = chip.useContext(liveMock.ctx);
    try {
      await withWebAudioEnv({ OfflineAudioContextCtor: InstantOffline, resetChip: false }, async () => {
        await renderOffline({ sfxReel: Array.from({ length: 10 }, () => 'coin' as const) });
        const oscBefore = liveMock.oscs.length;
        sfx('coin');
        expect(liveMock.oscs.length).toBeGreaterThan(oscBefore);
      });
    } finally { restoreLive(); }
  });

  it('BUG-AR-06: band offline renders snapshot soloWeapon/cooldowns, suppress slowMoDefeat timers, and normalize fighterCall keys', () => {
    jest.useFakeTimers();
    withAudioCtx({ strict: true, initialTime: 2.0 }, liveMock => {
      try {
        band.play('meadow');
        band.setSoloWeapon('blast-powder');
        expect(band.isPlaying).toBe(true);
        const haltSpy = jest.spyOn(band, 'halt');
        band.renderScript(1.0, [{ at: 0.1, run: b => { b.slowMoDefeat({ boss: true }); b.fighterCall('Chill Capybara'); } }], 0.05);
        jest.advanceTimersByTime(500);
        expect([band.soloWeapon, haltSpy.mock.calls.length, band.isPlaying]).toEqual(['blast-powder', 0, true]);

        liveMock.currentTime = 10.0;
        expect([band.fighterCall('Chill Capybara'), band.fighterCall('chill capybara')]).toEqual([true, false]);
        liveMock.currentTime = 0.2;
        expect(band.fighterCall('Chill Capybara')).toBe(true);
      } finally { band.setSoloWeapon(null); band.stop(); }
    });
  });

  it('BUG-AR-07: band.refreshLiveConfig() preserves Free Play lounge & Story Hero Ionian mixes', () => {
    withAudioCtx({ strict: true, initialTime: 1.0 }, () => {
      try {
        band.playScreenMusic('freeplay');
        expect([band.currentMix.lounge, band.currentMix.filterHz]).toEqual([true, 4200]);
        band.refreshLiveConfig();
        expect([band.currentMix.lounge, band.currentMix.filterHz]).toEqual([true, 4200]);
        band.playScreenMusic('storyHero');
        expect(band.currentMix.mode).toBe('ionian');
        band.refreshLiveConfig();
        expect(band.currentMix.mode).toBe('ionian');
      } finally { band.stop(); }
    });
  });

  it('BUG-AR-08: sanitizeAudioConfig preserves default drum space and setAudioVolume rejects NaN', () => {
    const sanitized = sanitizeAudioConfig({ drums: { voices: { timpani: { gain: 0.9 } } } });
    expect([FACTORY_AUDIO_CONFIG.drums.voices.timpani.space, sanitized.drums.voices.timpani.space]).toEqual(['default', 'default']);
    setAudioVolume('master', 0.75);
    setAudioVolume('master', Number.NaN);
    setAudioVolume('master', Number.POSITIVE_INFINITY);
    expect(AudioConfigStore.getDraft().volumes.master).toBe(0.75);
  });

  it('BUG-AR-09: drum("impactPunch") scales toneDecay linearly (not squared) and forwards space', () => {
    withAudioCtx({ strict: true, initialTime: 1.0 }, () => {
      AudioConfigStore.update(d => { d.drums.voices.impactPunch.toneDecay = 0.096; });
      const playSpy = jest.spyOn(chip, 'play');
      drum('impactPunch', 1.5, 1, 'sfx', 0, false, 'A', 'hall');
      expect([playSpy.mock.calls.length, playSpy.mock.calls[0][1].space]).toEqual([1, 'hall']);
      expect(playSpy.mock.calls[0][1].dur).toBeCloseTo(0.096, 4);
    });
  });

  it('BUG-AR-30 (RT-09): ChipEngine.ensure() probes autoplay at most once without pre-gesture resume spam, starts immediately when running, and unlocks on unlockAudio()', async () => {
    const ctorSpy = jest.fn();
    let nextInitialState: AudioContextState = 'suspended';
    let createdMock: InspectableAudioContext | null = null;
    const WebAudioMock = function () {
      ctorSpy();
      createdMock = createInspectableAudioContext({ strict: true, initialTime: 0, state: nextInitialState, autoResolveResume: false });
      return createdMock.ctx;
    };
    const resetProbe = () => { ctorSpy.mockClear(); createdMock = null; };

    await withWebAudioEnv({ AudioContextCtor: WebAudioMock, navigator: { userActivation: { hasBeenActive: false }, getAutoplayPolicy: () => 'disallowed' } }, () => {
      expect([chip.ensure(), chip.ensure(), chip.isAwaitingUserGesture, ctorSpy.mock.calls.length]).toEqual([false, false, true, 0]);
      unlockAudio();
      expect([ctorSpy.mock.calls.length, createdMock!.resumeMock.mock.calls.length]).toEqual([1, 1]);
    });

    resetProbe(); nextInitialState = 'suspended';
    await withWebAudioEnv({ AudioContextCtor: WebAudioMock, navigator: { userActivation: { hasBeenActive: false } } }, () => {
      expect([chip.ensure(), chip.ensure(), chip.isAwaitingUserGesture, ctorSpy.mock.calls.length, createdMock!.resumeMock.mock.calls.length]).toEqual([false, false, true, 1, 0]);
      unlockAudio();
      expect([ctorSpy.mock.calls.length, createdMock!.resumeMock.mock.calls.length, chip.ensure()]).toEqual([1, 1, false]);
      createdMock!.state = 'running';
      expect([chip.ensure(), chip.isAwaitingUserGesture]).toEqual([true, false]);
    });

    resetProbe(); nextInitialState = 'running';
    await withWebAudioEnv({ AudioContextCtor: WebAudioMock, navigator: { userActivation: { hasBeenActive: false } } }, () => {
      expect([chip.ensure(), chip.isAwaitingUserGesture, ctorSpy.mock.calls.length, createdMock!.resumeMock.mock.calls.length]).toEqual([true, false, 1, 0]);
    });
  });
});

describe('Audio Studio UI regression fixes (BUG-AR-10 .. BUG-AR-11)', () => {
  beforeEach(() => { __setAppActiveForTests(true); resetAudioConfigForTests(); });
  afterEach(() => { band.stop(); ambience.stop(); jest.useRealTimers(); jest.restoreAllMocks(); });

  it('BUG-AR-10: AudioSlider keeps PanResponder stable across value updates & StepGrid16 allows typing', () => {
    const createSpy = jest.spyOn(PanResponder, 'create');
    const { rerender } = render(<AudioSlider label="Test Gain" value={0.5} min={0} max={1} step={0.05} onChange={jest.fn()} />);
    const initialCalls = createSpy.mock.calls.length;
    rerender(<AudioSlider label="Test Gain" value={0.75} min={0} max={1} step={0.05} onChange={jest.fn()} />);
    rerender(<AudioSlider label="Test Gain" value={0.9} min={0} max={1} step={0.05} onChange={jest.fn()} />);
    expect(createSpy.mock.calls.length).toBe(initialCalls);

    const onPattern = jest.fn();
    const input = render(<StepGrid16 label="Kick" pattern="x...x...x...x..." tokens={['.', 'x']} onChange={onPattern} />).UNSAFE_getByType(TextInput);
    expect(input.props.maxLength).toBeUndefined();
    fireEvent.changeText(input, 'xx...x...x...x...');
    expect(onPattern).toHaveBeenCalledWith('xx...x...x...x..');
  });

  it('BUG-AR-11: StageTab clears Kill-Cam timers on unmount, AudioStudio stops auditioned ambience, SynthTab LP default matches track mode', () => {
    jest.useFakeTimers();
    const [slowMoSpy, shatterSpy] = [jest.spyOn(band, 'slowMoDefeat').mockImplementation(() => undefined), jest.spyOn(band, 'playKillCamShatter').mockImplementation(() => undefined)];
    jest.spyOn(band, 'playKillCamRiser').mockImplementation(() => undefined);
    const stage = render(<StageTab cfg={FACTORY_AUDIO_CONFIG} mood={makeMood({ waves: 1 })} running={false} onPatchMood={jest.fn()} onStartWithMood={jest.fn()} onStop={jest.fn()} />);
    fireEvent.press(stage.getByText('Kill-Cam 3-Beat Arc'));
    stage.unmount();
    jest.advanceTimersByTime(600);
    expect([slowMoSpy.mock.calls.length, shatterSpy.mock.calls.length]).toEqual([0, 0]);

    withAudioCtx({ strict: true, initialTime: 1.0 }, () => {
      const stopAmbSpy = jest.spyOn(ambience, 'stop');
      const studio = render(<AudioStudio initialTab="synth" />);
      fireEvent.press(studio.getByText('Biome Ambience Beds (4 Profiles + 10-Biome Map)'));
      fireEvent.press(studio.getByText('Campfire Crackle'));
      stopAmbSpy.mockClear();
      studio.unmount();
      expect(stopAmbSpy).toHaveBeenCalled();
    });

    const cfg = AudioConfigStore.getDraft();
    const synth = render(<SynthTab cfg={{ ...cfg, instruments: { ...cfg.instruments, bell: { ...cfg.instruments.bell, lp: { hz: 2400, q: 0.7 } } } }} activeAmbience={null} onToggleAmbience={jest.fn()} />);
    expect(synth.getByText('LP Cutoff (Hz)')).toBeTruthy();
  });
});

describe('Rigs, creatures, fighters, enemies & wardrobe regression fixes (BUG-AR-18 .. BUG-AR-28)', () => {
  afterEach(() => { mockReducedMotionFlag = false; jest.useRealTimers(); jest.restoreAllMocks(); });

  it('BUG-AR-18: useCreatureMotion with animate=false (all 14 skeletal fighters) releases activeReaction instead of locking forever', () => {
    jest.useFakeTimers();
    let handle!: ReturnType<typeof useCreatureMotion>;
    const Harness = ({ reaction }: { reaction?: { type: 'throw' | 'parry'; id: number } | null }) => {
      handle = useCreatureMotion(FIGHTER_MOTION, {
        name: 'Chill Capybara', size: 120, mood: 'idle', healthState: 'pristine',
        personality: { breathCycleMs: 2600, breathIntensity: 1, earSwayDeg: 4, tailCycleMs: 1800, tailWagDeg: 6, idleTiltDeg: 2 },
        pivots: { head: { x: 50, y: 46 }, leftEar: { x: 34, y: 28 }, rightEar: { x: 66, y: 28 }, tail: { x: 24, y: 68 }, paws: { x: 50, y: 74 } },
        massClass: 'heavy', reaction: reaction ?? null, animate: false, lively: false, interactive: false,
      });
      return <View testID="motion-harness" />;
    };
    const view = render(<Harness reaction={null} />);
    expect(handle.activeReaction).toBeNull();
    for (const [type, id] of [['throw', 1], ['parry', 2]] as const) {
      view.rerender(<Harness reaction={{ type, id }} />);
      expect(handle.activeReaction).toBe(type);
      act(() => { jest.advanceTimersByTime(1500); });
      expect(handle.activeReaction).toBeNull();
    }
  });

  it('BUG-AR-19: SkeletalRigRenderer auto-clears mount-time reaction and survives reducedMotion toggle without stranding reaction', () => {
    jest.useFakeTimers();
    const capybara = CHARACTERS.find(c => c.id === 'chill_capybara') ?? CHARACTERS[0];
    const FaceRigInner = ((FaceRig as unknown as { type?: React.ComponentType }).type ?? FaceRig) as React.ComponentType<Record<string, unknown>>;
    const view = render(<SkeletalRigRenderer character={capybara} size={120} reaction={{ type: 'parry', id: 99 }} />);
    expect(view.UNSAFE_getByType(FaceRigInner).props.emotion).toBe('counter_parry');
    mockReducedMotionFlag = true;
    view.rerender(<SkeletalRigRenderer character={capybara} size={120} reaction={{ type: 'parry', id: 99 }} />);
    expect(view.UNSAFE_getByType(FaceRigInner).props.emotion).toBe('counter_parry');
    act(() => { jest.advanceTimersByTime((RIG_REACTION_HOLD_MS.parry ?? 850) + 120); });
    expect(view.UNSAFE_getByType(FaceRigInner).props.emotion).toBe('neutral');
  });

  it('BUG-AR-20: CreatureDamageOverlay nests headStyle and badgePopStyle/sweatStyle so transforms compose', () => {
    mockReducedMotionFlag = true;
    const tree = render(<CreatureDamageOverlay healthState="battered" headStyle={{ transform: [{ rotate: '14deg' }] }} animate={false} />);
    expect(JSON.stringify(tree.toJSON())).toContain('14deg');
    const headWrappers = ((tree.toJSON() as { children?: { props?: { style?: unknown } }[] }).children ?? []).filter(n =>
      Array.isArray(n?.props?.style) && n.props.style.some((item: { transform?: { rotate?: string }[] }) => item?.transform?.[0]?.rotate === '14deg')
    );
    expect(headWrappers.length).toBeGreaterThanOrEqual(2);
    for (const w of headWrappers) expect((w.props?.style as { transform?: unknown }[]).filter(s => s && s.transform)).toHaveLength(1);
  });

  it('BUG-AR-21: CreatureStage preserves shadow.style & width while nesting direct lift coupling', () => {
    const StageHarness = () => {
      const bodyTy = useSharedValue(-6);
      return <CreatureStage size={120} testID="stage-test" accessibilityLabel="Test stage" interactive={false} onPress={jest.fn()} rigRootStyle={undefined} rig={<View />} shadow={{ testID: 'coupled-shadow', minWidth: 44, minHeight: 12, style: { transform: [{ translateX: 11 }] }, bodyTy }} />;
    };
    const shadowNode = render(<StageHarness />).getByTestId('coupled-shadow');
    const styleArr = shadowNode.props.style as Record<string, unknown>[];
    const transforms = styleArr.filter(s => s && s.transform);
    expect([styleArr.some(s => s && typeof s.width === 'number'), transforms.length, (transforms[0].transform as { translateX?: number }[])[0].translateX, shadowNode.children.length]).toEqual([true, 1, 11, 1]);
  });

  it('BUG-AR-22: CosmeticThumb scopes SVG gradient IDs per instance via useId to prevent swatch color collisions', () => {
    const gradItem = Object.values(COSMETICS_BY_ID).find(c => c.renderFront?.(MANNEQUIN.defaultSockets, c.defaultColors, 'orange_tabby')?.some(s => 'gradient' in s || 'radialGradient' in s)) ?? Object.values(COSMETICS_BY_ID)[0];
    const tree = render(<View><CosmeticThumb item={gradItem} colors={gradItem.defaultColors} testID="thumb-a" /><CosmeticThumb item={gradItem} colors={{ ...gradItem.defaultColors, primary: '#10B981' }} testID="thumb-b" /></View>);
    const ids: string[] = [];
    walkJson(tree.toJSON() as Parameters<typeof walkJson>[0], el => { if ((el.type === 'LinearGradient' || el.type === 'RadialGradient') && typeof el.props?.id === 'string') ids.push(el.props.id); });
    expect(ids.length >= 2 && new Set(ids).size === ids.length).toBe(true);
  });

  it('BUG-AR-23: FighterBuildAura gates infinite orbit spin loop on theme.evolved', () => {
    mockWithRepeat.mockClear();
    const baseTheme = { id: 'ember', label: 'Ember', dominantRole: 'damage' as const, primary: '#F97316', secondary: '#FDE047', glow: '#FB923C', evolved: false };
    const view = render(<FighterBuildAura theme={baseTheme} size={120} />);
    expect(mockWithRepeat).toHaveBeenCalledTimes(1);
    mockWithRepeat.mockClear();
    view.rerender(<FighterBuildAura theme={{ ...baseTheme, evolved: true }} size={120} />);
    expect(mockWithRepeat).toHaveBeenCalledTimes(1);
  });

  it('BUG-AR-24: EnemyEffectsOverlay uses unified @/hooks/useReducedMotion hook', () => {
    mockReducedMotionFlag = true;
    expect(render(<EnemyEffectsOverlay activeReaction="attack" reactionId={1} mood="enraged" personality={getEnemyPersonality('Goblin Scout')} />).toJSON()).toBeTruthy();
    const src = fs.readFileSync(path.join(process.cwd(), 'src/components/enemies/EnemyEffectsOverlay.tsx'), 'utf8');
    expect(src).toContain("from '@/hooks/useReducedMotion'");
    expect(src).not.toMatch(/import[\s\S]*?useReducedMotion[\s\S]*?from 'react-native-reanimated'/);
  });

  it('BUG-AR-25: StyleStoreModal clamps wide desktop character bar right-scroll and syncs 3D clip on Reset/Surprise', () => {
    const dimSpy = jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width: 1280, height: 800, scale: 1, fontScale: 1 });
    const scrollToSpy = jest.fn();
    const origScrollTo = (ScrollView.prototype as unknown as { scrollTo?: unknown }).scrollTo;
    (ScrollView.prototype as unknown as { scrollTo?: unknown }).scrollTo = scrollToSpy;
    try {
      const view = render(wrapWardrobe(<StyleStoreModal visible onClose={jest.fn()} />));
      const charScroll = view.getByTestId('style-store-char-switcher').findByType(ScrollView);
      fireEvent(charScroll, 'layout', { nativeEvent: { layout: { width: 600, height: 48 } } });
      fireEvent(charScroll, 'contentSizeChange', 900, 48);
      const rightBtn = view.getByTestId('style-store-char-scroll-right');
      fireEvent.press(rightBtn); fireEvent.press(rightBtn); fireEvent.press(rightBtn);
      expect(scrollToSpy.mock.calls.map((c: [{ x?: number }]) => c[0]?.x ?? 0)).toEqual([280, 300, 300]);
    } finally { dimSpy.mockRestore(); (ScrollView.prototype as unknown as { scrollTo?: unknown }).scrollTo = origScrollTo; }
  });

  it('BUG-AR-26: SkeletalRigRenderer two-pass ink strokeWidth applies to star and sparkle shapes', () => {
    const liveArmChar = CHARACTERS.find(c => Boolean(c.liveArm)) ?? CHARACTERS[0];
    const tree = render(<SkeletalRigRenderer character={{ ...liveArmChar, parts: { ...liveArmChar.parts, torsoBase: [
      { kind: 'star' as const, cx: 50, cy: 64, outer: 10, inner: 5, fill: '#FFD700', stroke: 'ink', strokeWidth: 1.5 },
      { kind: 'sparkle' as const, cx: 50, cy: 64, r: 7, fill: '#FFFFFF', stroke: 'ink', strokeWidth: 1.4 },
    ] } }} size={120} />);
    const polyW = tree.UNSAFE_getAllByType(SvgPolygon).map(n => n.props.strokeWidth).filter((w): w is number => typeof w === 'number');
    const sparkW = tree.UNSAFE_getAllByType(SvgPath).filter(n => typeof n.props.d === 'string' && n.props.d.startsWith('M 50 57 Q 50 64 57 64')).map(n => n.props.strokeWidth).filter((w): w is number => typeof w === 'number');
    expect([polyW.some(w => w >= 2.2), polyW.some(w => w === 0), sparkW.some(w => w >= 2.2), sparkW.some(w => w === 0)]).toEqual([true, true, true, true]);
  });

  it('BUG-AR-27: randomizeLoadoutForCharacter never leaks locked eyeStyles when catalog.eyeStyles is empty []', () => {
    for (let i = 0; i < 40; i++) {
      expect(randomizeLoadoutForCharacter({ bySlot: { hat: [], eyewear: [], neck: [], outfit: [], cape: [], prop: [] }, eyeStyles: [], emotes: [] }, () => 0.1).eyeStyle).toBe('default');
    }
  });

  it('BUG-AR-28: sampleEmotePose and computeEyewearFit guard NaN / Infinity / zero inputs', () => {
    for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const bone of Object.values(sampleEmotePose(EMOTES[0], bad).bones)) expect([bone.tx, bone.ty, bone.rot, bone.scaleX, bone.scaleY].every(Number.isFinite)).toBe(true);
    }
    const fit = computeEyewearFit({ x: 50, y: 42, eyeSpan: 0, templeX: 25, angle: 0 }, { lensWidth: 0, lensHeight: Number.NaN, bridgeOffsetRatio: Number.NaN });
    expect([fit.lensWidth, fit.lensHeight, fit.bridgeY, fit.leftCenter.x, fit.rightCenter.x].every(Number.isFinite) && fit.lensWidth > 0 && fit.lensHeight > 0).toBe(true);
  });
});
