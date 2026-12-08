/**
 * End-to-end unit & UI tests for the Unified Visual FX & Sound FX Grading System
 * (`weapon_fx` + `board_fx` + `weapon_sfx` + `board_sfx`):
 * - Complete 103-item Visual FX + 103-item Sound FX catalogs (60 Weapons + 43 Board FX)
 * - Live Battle Music toggle, 6-song selector, Classic worlds, weapon-in-band toggle
 * - Per-weapon sound layer auditions (Full Proc, Sting, 1-Bar Riff, Evo A/B/C)
 * - Independent Visual FX vs. Sound FX grading on the same weapon with automatic
 *   Song Context (`songId`, `songTitle`, `musicPlaying`, `sfxMode`) saved to DB
 * - Entry points from SettingsSheet, FeedbackDeckScreen switcher, and Change Ledger
 */
import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { band, setMusicEnabled, setSfxOverride } from '@/audio';
import { SettingsSheet } from '@/components/SettingsSheet';
import {
  getCurrentCopySnapshot,
  getFeedbackCatalog,
  getFeedbackCatalogByType,
  getFxFeedbackCatalog,
  getFxFeedbackCatalogByType,
  getSfxFeedbackCatalog,
  getSfxFeedbackCatalogByType,
  lookupFeedbackItem,
} from '@/feedback/catalog';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { FxFeedbackDeckScreen } from '@/feedback/components/FxFeedbackDeckScreen';
import {
  buildShowcaseEvents,
  formatDamagePillLabel,
  FX_PREVIEW_DAMAGES,
  FX_PREVIEW_SPEEDS,
  loopIntervalMsForSpeed,
} from '@/feedback/components/FxPreviewStage';
import { FeedbackProvider } from '@/feedback/FeedbackContext';
import {
  __resetFeedbackStoreForTests,
  flushPendingFeedback,
  getFeedbackSnapshot,
  saveItemFeedback,
  syncMyFeedbackFromServer,
} from '@/feedback/store';
import { fxClock, fxClockSlowForSpeed, SLOWMO_RELEASE_MS } from '@/adventure/fx';
import {
  FINISHER_BANNER_DELAY_OFF,
  FinisherBannerDelayMsStorage,
  FinisherBulletSpeedStorage,
  FinisherDamageMultStorage,
  FinisherNormalLeadMsStorage,
  FinisherSlowMoEaseMsStorage,
  FinisherSlowMoHoldMsStorage,
  resetFinisherTuningDefaults,
} from '@/utils/fxSettingsStorage';
import { scaleCanvasFrameDtMs } from '@/adventure/fx/dopamineMax/DopamineCanvas.web';
import { band as realBand } from '@/audio/band';
import { playSounds } from '@/audio/fightAudio';
import { storage } from '@/utils/storage';
import type { ItemFeedbackEntry } from '@/feedback/protocol';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  Pattern: 'Pattern',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
  Mask: 'Mask',
  Text: 'SvgText',
}));

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => ReactActual.createElement(Text, null, name),
  };
});

jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: () => ({ setActive: () => {}, isActive: false, callbackId: -1 }),
}));

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  unlockAudio: jest.fn(),
  band: {
    inFight: false,
    current: null,
    gridMs: 62.5,
    sfxPace: 1,
    setSfxPace: jest.fn(),
    audition: jest.fn(),
    auditionEvolution: jest.fn(),
    fire: jest.fn(),
    setMood: jest.fn(),
    setSong: jest.fn(),
    enterFight: jest.fn(),
    leaveFight: jest.fn(),
    play: jest.fn(),
    stop: jest.fn(),
    setSoloWeapon: jest.fn(),
    stretch: jest.fn((fn: () => void) => {
      fn();
      return 0;
    }),
    cue: jest.fn(),
    payout: jest.fn(),
    slowMoDefeat: jest.fn(),
    unmuffleMusic: jest.fn(),
    finale: jest.fn(),
    playKillCamRiser: jest.fn(),
    playKillCamShatter: jest.fn(),
  },
  music: { play: jest.fn(), stop: jest.fn() },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>
    <FeedbackProvider>{node}</FeedbackProvider>
  </SafeAreaProvider>
);

beforeEach(() => {
  jest.clearAllMocks();
  storage.clearAll();
  __resetFeedbackStoreForTests();
  fxClock.slow = 1;
  (global as unknown as { fetch?: unknown }).fetch = jest.fn(() =>
    Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) }),
  );
});

afterEach(() => {
  fxClock.slow = 1;
});

describe('Visual FX & Sound FX Feedback Catalog', () => {
  it('covers all 60 Armory weapons and 43 Board FX for BOTH Visuals and Sound FX with full snapshots', () => {
    const weaponFx = getFxFeedbackCatalogByType('weapon_fx');
    const boardFx = getFxFeedbackCatalogByType('board_fx');
    const weaponSfx = getSfxFeedbackCatalogByType('weapon_sfx');
    const boardSfx = getSfxFeedbackCatalogByType('board_sfx');

    expect(weaponFx).toHaveLength(ALL_ARMORY_WEAPON_IDS.length);
    expect(weaponSfx).toHaveLength(ALL_ARMORY_WEAPON_IDS.length);
    expect(boardFx.length).toBeGreaterThanOrEqual(40);
    expect(boardSfx).toHaveLength(boardFx.length);
    expect(getFxFeedbackCatalog()).toHaveLength(weaponFx.length + boardFx.length);
    expect(getSfxFeedbackCatalog()).toHaveLength(weaponSfx.length + boardSfx.length);

    // Existing 300-item catalog stays cleanly separated while lookup resolves all 8 types
    expect(getFeedbackCatalog()).toHaveLength(300);
    expect(getFeedbackCatalogByType('weapon_sfx')).toHaveLength(ALL_ARMORY_WEAPON_IDS.length);
    expect(getFeedbackCatalogByType('board_sfx')).toHaveLength(boardSfx.length);

    const seenKeys = new Set<string>();
    for (const item of getFxFeedbackCatalog()) {
      expect(seenKeys.has(item.key)).toBe(false);
      seenKeys.add(item.key);
      expect(item.copySnapshot).toContain('Break:');
      expect(lookupFeedbackItem(item.targetType, item.targetId)?.key).toBe(item.key);
      expect(getCurrentCopySnapshot(item.targetType, item.targetId)).toBe(item.copySnapshot);
    }

    for (const item of getSfxFeedbackCatalog()) {
      expect(seenKeys.has(item.key)).toBe(false);
      seenKeys.add(item.key);
      expect(item.copySnapshot.length).toBeGreaterThan(10);
      if (item.targetType === 'weapon_sfx') {
        expect(item.fxSpec.audio.inst).toBeTruthy();
        expect(item.fxSpec.audio.riff).toBeTruthy();
        expect(item.fxSpec.audio.evolutions).toHaveLength(3);
      }
      expect(lookupFeedbackItem(item.targetType, item.targetId)?.key).toBe(item.key);
      expect(getCurrentCopySnapshot(item.targetType, item.targetId)).toBe(item.copySnapshot);
    }
  });
});

describe('FxFeedbackDeckScreen (Unified Visual FX + Sound FX + Battle Music)', () => {
  it('opens on Wrong Match (X) first by default, runs 1-2-3 card taps over 1s, and stamps full-card crimson Xs on tap 3', () => {
    jest.useFakeTimers({ doNotFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    try {
      const boardFx = getFxFeedbackCatalogByType('board_fx');
      expect(boardFx[0]?.targetId).toBe('mistake');
      expect(boardFx[0]?.name).toBe('Wrong Match (X)');

      const view = render(wrap(<FxFeedbackDeckScreen />));
      expect(view.getByTestId('fx-feedback-deck-counter')).toHaveTextContent(
        new RegExp(`1 of ${boardFx.length}`),
      );
      expect(view.getAllByText(/Wrong Match \(X\)/).length).toBeGreaterThan(0);

      // Measure stage so live loop starts
      fireEvent(view.getByTestId('fx-preview-stage'), 'layout', {
        nativeEvent: { layout: { width: 360, height: 390 } },
      });

      // Startup 140ms -> Tap 1 lights up (no X yet)
      act(() => {
        jest.advanceTimersByTime(160);
      });
      expect(view.getByTestId('fx-preview-tap-badge-1')).toBeTruthy();
      expect(view.queryAllByTestId('card-miss-x')).toHaveLength(0);

      // +500ms -> Tap 2 lights up
      act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(view.getByTestId('fx-preview-tap-badge-2')).toBeTruthy();
      expect(view.queryAllByTestId('card-miss-x')).toHaveLength(0);

      // +500ms (exact 1.0s span) -> Tap 3 lands & immediately stamps full-card X on all 3 wrong cards!
      act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(view.getAllByTestId('card-miss-x')).toHaveLength(3);

      jest.clearAllTimers();
      jest.useRealTimers();
      view.unmount();
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  it('supports looping Visuals & Sound FX, live Battle Music song selection, per-weapon sound layers, and independent Visual vs Sound grading with Song Context', () => {
    const firstWeaponId = ALL_ARMORY_WEAPON_IDS[0];
    const secondWeaponId = ALL_ARMORY_WEAPON_IDS[1];

    const view = render(wrap(<FxFeedbackDeckScreen initialType="weapon_fx" />));

    expect(view.getByTestId('fx-feedback-deck-screen')).toBeTruthy();
    expect(view.getByTestId('fx-preview-stage')).toBeTruthy();
    expect(view.getByTestId('fx-preview-sfx-panel')).toBeTruthy();
    expect(view.getByTestId('fx-preview-recipe')).toBeTruthy();
    expect(view.getByTestId('fx-feedback-music-bar')).toBeTruthy();
    expect(view.getByTestId('fx-feedback-deck-counter')).toHaveTextContent(
      new RegExp(`1 of ${ALL_ARMORY_WEAPON_IDS.length}`),
    );

    // Turn ON Battle Music & switch to Redline Interceptor
    fireEvent.press(view.getByTestId('fx-feedback-music-toggle'));
    expect(setMusicEnabled).toHaveBeenCalledWith(true);
    expect(setSfxOverride).toHaveBeenCalledWith(true);
    expect(band.enterFight).toHaveBeenCalled();

    fireEvent.press(view.getByTestId('fx-feedback-song-redline-interceptor'));
    expect(band.setSong).toHaveBeenCalledWith('redline-interceptor', { persist: false });
    expect(view.getByTestId('fx-preview-song-adaptation')).toHaveTextContent(/Redline Interceptor/);

    // Switch to Classic NShapes -> reveals classic battle world picker
    fireEvent.press(view.getByTestId('fx-feedback-song-classic'));
    expect(view.getByTestId('fx-feedback-classic-worlds')).toBeTruthy();
    fireEvent.press(view.getByTestId('fx-feedback-world-boss'));
    expect(band.play).toHaveBeenCalledWith('boss');

    // Switch back to Velvet Guillotine for grading
    fireEvent.press(view.getByTestId('fx-feedback-song-velvet-guillotine'));

    // Audition every sound layer this weapon adds (Sting, 1-Bar Riff, Evo A)
    fireEvent.press(view.getByTestId('fx-sfx-mode-sting'));
    expect(band.fire).toHaveBeenCalledWith(firstWeaponId, 0, 0, 1);

    fireEvent.press(view.getByTestId('fx-sfx-mode-riff'));
    expect(band.audition).toHaveBeenCalledWith(firstWeaponId);

    fireEvent.press(view.getByTestId('fx-sfx-mode-evo_0'));
    expect(band.auditionEvolution).toHaveBeenCalled();

    // Loop & playback speed controls work cleanly across all 5 speeds (0.1×, 0.5×, 1×, 2×, 4×)
    fireEvent.press(view.getByTestId('fx-preview-speed-0.1'));
    expect(fxClock.slow).toBeCloseTo(10, 5);
    expect(band.setSfxPace).toHaveBeenCalledWith(0.1);

    fireEvent.press(view.getByTestId('fx-preview-speed-0.5'));
    expect(fxClock.slow).toBeCloseTo(2, 5);
    expect(band.setSfxPace).toHaveBeenCalledWith(0.5);

    fireEvent.press(view.getByTestId('fx-preview-speed-2'));
    expect(fxClock.slow).toBeCloseTo(0.5, 5);
    expect(band.setSfxPace).toHaveBeenCalledWith(2);

    fireEvent.press(view.getByTestId('fx-preview-speed-4'));
    expect(fxClock.slow).toBeCloseTo(0.25, 5);
    expect(band.setSfxPace).toHaveBeenCalledWith(4);

    fireEvent.press(view.getByTestId('fx-preview-speed-1'));
    expect(fxClock.slow).toBeCloseTo(1, 5);
    expect(band.setSfxPace).toHaveBeenCalledWith(1);

    // Finisher 2× and Edge Bounce toggles work cleanly in the VFX debugger bar
    const finisherBtn = view.getByTestId('fx-preview-finisher-toggle');
    expect(finisherBtn.props.accessibilityState?.selected).toBe(false);
    fireEvent.press(finisherBtn);
    expect(view.getByTestId('fx-preview-finisher-toggle').props.accessibilityState?.selected).toBe(true);
    expect(view.getByTestId('fx-preview-finisher-toggle')).toHaveTextContent('★ Finisher 2×');
    fireEvent.press(view.getByTestId('fx-preview-finisher-toggle'));
    expect(view.getByTestId('fx-preview-finisher-toggle').props.accessibilityState?.selected).toBe(false);

    const bounceBtn = view.getByTestId('fx-preview-bounce-toggle');
    expect(bounceBtn.props.accessibilityState?.selected).toBe(true);
    expect(bounceBtn).toHaveTextContent('⇄ Edge Bounce ON');
    fireEvent.press(bounceBtn);
    expect(view.getByTestId('fx-preview-bounce-toggle').props.accessibilityState?.selected).toBe(false);
    fireEvent.press(view.getByTestId('fx-preview-bounce-toggle'));
    expect(view.getByTestId('fx-preview-bounce-toggle').props.accessibilityState?.selected).toBe(true);
    expect(view.getByTestId('fx-preview-bounce-toggle')).toHaveTextContent('⇄ Edge Bounce ON');

    fireEvent.press(view.getByTestId('fx-preview-loop-toggle'));
    expect(view.getByTestId('fx-preview-loop-status')).toHaveTextContent('PAUSED');
    fireEvent.press(view.getByTestId('fx-preview-loop-toggle'));

    // 1. Grade Visual FX on first weapon
    const vfxComposer = view.getByTestId(`feedback-composer-weapon_fx-${firstWeaponId}`);
    expect(within(vfxComposer).getByTestId('feedback-tag-fx_weak_card_break')).toBeTruthy();
    fireEvent.press(within(vfxComposer).getByTestId('feedback-verdict-love'));
    fireEvent.press(within(vfxComposer).getByTestId('feedback-tag-fx_hype_juice'));
    fireEvent.press(within(vfxComposer).getByTestId('feedback-save-btn'));

    // 2. Flip to Sound FX on the EXACT SAME weapon without leaving!
    fireEvent.press(view.getByTestId('fx-feedback-grade-sound'));
    const sfxComposer = view.getByTestId(`feedback-composer-weapon_sfx-${firstWeaponId}`);
    expect(within(sfxComposer).getByTestId('feedback-tag-sfx_clashes_music')).toBeTruthy();
    expect(within(sfxComposer).getByTestId('feedback-tag-sfx_fits_song')).toBeTruthy();
    expect(within(sfxComposer).getByTestId('feedback-song-context-badge')).toHaveTextContent(
      /Velvet Guillotine · Music ON/,
    );

    // Submit Sound FX grade & advance via Save & Next
    fireEvent.press(within(sfxComposer).getByTestId('feedback-verdict-needs_work'));
    fireEvent.press(within(sfxComposer).getByTestId('feedback-tag-sfx_too_quiet'));
    fireEvent.press(within(sfxComposer).getByTestId('feedback-tag-sfx_clashes_music'));
    fireEvent.changeText(
      within(sfxComposer).getByTestId('feedback-note-input'),
      'Boost sting presence over the slap bass in Velvet Guillotine.',
    );
    fireEvent.press(within(sfxComposer).getByTestId('feedback-save-next-btn'));

    // Verify BOTH Visual FX and Sound FX saved independently AND Song Context is stored!
    const snap = getFeedbackSnapshot();
    const savedVfx = snap.entriesByKey[`weapon_fx:${firstWeaponId}`];
    const savedSfx = snap.entriesByKey[`weapon_sfx:${firstWeaponId}`];
    expect(savedVfx.verdict).toBe('love');
    expect(savedSfx.verdict).toBe('needs_work');
    expect(savedSfx.tags).toEqual(['sfx_too_quiet', 'sfx_clashes_music']);
    expect(savedSfx.fightContext?.songId).toBe('velvet-guillotine');
    expect(savedSfx.fightContext?.songTitle).toBe('Velvet Guillotine');
    expect(savedSfx.fightContext?.musicPlaying).toBe(true);
    expect(savedSfx.fightContext?.sfxMode).toContain('Evo A:');

    // Advanced to next unreviewed Sound FX weapon
    expect(view.getByTestId(`feedback-composer-weapon_sfx-${secondWeaponId}`)).toBeTruthy();

    // Switch to Board FX tab -> List mode -> jump to perfect_parry SFX
    fireEvent.press(view.getByTestId('fx-feedback-tab-board_fx'));
    fireEvent.press(view.getByTestId('fx-feedback-mode-list'));
    fireEvent.changeText(view.getByTestId('fx-feedback-search-input'), 'perfect_parry');
    fireEvent.press(view.getByTestId('fx-feedback-list-row-board_sfx-perfect_parry'));
    expect(view.getByTestId('feedback-composer-board_sfx-perfect_parry')).toBeTruthy();

    // Unmounting restores real-time fxClock, SFX pace, AND cleanly tears down battle music
    view.unmount();
    expect(fxClock.slow).toBe(1);
    expect(band.setSfxPace).toHaveBeenLastCalledWith(1);
    expect(band.leaveFight).toHaveBeenCalled();
    expect(setSfxOverride).toHaveBeenCalledWith(null);
  });

  it('scales Canvas2D dtMs, loop intervals, and audio cascade spacing faithfully across 0.1×, 0.5×, 1×, 2×, and 4×', () => {
    expect(FX_PREVIEW_SPEEDS).toEqual([0.1, 0.5, 1, 2, 4]);

    // 1. Duration multiplier (`fxClockSlowForSpeed`) & Canvas2D frame dtMs scale accurately in BOTH directions
    const dt1x = scaleCanvasFrameDtMs(16, fxClockSlowForSpeed(1));
    const dt01x = scaleCanvasFrameDtMs(16, fxClockSlowForSpeed(0.1));
    const dt05x = scaleCanvasFrameDtMs(16, fxClockSlowForSpeed(0.5));
    const dt2x = scaleCanvasFrameDtMs(16, fxClockSlowForSpeed(2));
    const dt4x = scaleCanvasFrameDtMs(16, fxClockSlowForSpeed(4));

    expect(dt01x).toBeCloseTo(1.6, 5);
    expect(dt05x).toBeCloseTo(8, 5);
    expect(dt1x).toBeCloseTo(16, 5);
    expect(dt2x).toBeCloseTo(32, 5);
    expect(dt4x).toBeCloseTo(64, 5);

    // 2. Loop intervals are strictly monotonic (0.1× > 0.5× > 1× > 2× > 4×) and leave full slow-mo room
    const intervals = FX_PREVIEW_SPEEDS.map(s =>
      loopIntervalMsForSpeed(s, { sfxMode: 'full_proc', hasCascade: false, chainWithSet: false }),
    );
    expect(intervals[0]).toBeGreaterThanOrEqual(9000); // 0.1× gives full 10× slow-mo room
    for (let i = 1; i < intervals.length; i++) {
      expect(intervals[i]).toBeLessThan(intervals[i - 1]);
    }
    // 4× loops dramatically faster than 1×
    expect(intervals[4]).toBeLessThan(intervals[2] * 0.5);

    // 3. playSounds & realBand.setSfxPace scale cascade stride & afterMs by paceScale
    const stretchSpy = jest.spyOn(realBand, 'stretch').mockImplementation((fn: () => void) => {
      fn();
      return 0;
    });
    const cueSpy = jest.spyOn(realBand, 'cue').mockImplementation(() => {});
    const fireSpy = jest.spyOn(realBand, 'fire').mockImplementation(() => {});
    try {
      const sampleSounds = [
        { kind: 'cue' as const, name: 'blast' as const, amount: 24, slot: 2, after: 120 },
        { kind: 'sting' as const, weapon: 'blast-powder', slot: 4, after: 120 },
      ];
      realBand.setSfxPace(4);
      expect(realBand.sfxPace).toBe(4);
      playSounds(sampleSounds, 2);
      expect(cueSpy).toHaveBeenCalledWith('blast', { amount: 24, slot: 1, afterMs: 30 });
      expect(fireSpy).toHaveBeenCalledWith('blast-powder', 2, 30);

      cueSpy.mockClear();
      fireSpy.mockClear();
      realBand.setSfxPace(0.5);
      expect(realBand.sfxPace).toBe(0.5);
      playSounds(sampleSounds, 2);
      expect(cueSpy).toHaveBeenCalledWith('blast', { amount: 24, slot: 8, afterMs: 240 });
      expect(fireSpy).toHaveBeenCalledWith('blast-powder', 16, 240);

      cueSpy.mockClear();
      fireSpy.mockClear();
      realBand.setSfxPace(0.1);
      expect(realBand.sfxPace).toBe(0.1);
      playSounds(sampleSounds, 1);
      expect(cueSpy).toHaveBeenCalledWith('blast', { amount: 24, slot: 20, afterMs: 1200 });
      expect(fireSpy).toHaveBeenCalledWith('blast-powder', 40, 1200);
    } finally {
      realBand.setSfxPace(1);
      stretchSpy.mockRestore();
      cueSpy.mockRestore();
      fireSpy.mockRestore();
    }
  });

  it('shows Change Ledger rounds for addressed Sound FX and opens from SettingsSheet & Item Deck switcher', async () => {
    const initial = saveItemFeedback({
      targetType: 'weapon_sfx',
      targetId: 'glass-sword',
      verdict: 'needs_work',
      tags: ['sfx_harsh_pitch'],
      note: 'Glass harmonica rings slightly sharp on Redline Interceptor.',
      fightContext: {
        songId: 'redline-interceptor',
        songTitle: 'Redline Interceptor',
        musicPlaying: true,
        sfxMode: 'Weapon Sting',
      },
    });

    const addressed: ItemFeedbackEntry = {
      ...initial,
      id: 'srv-sfx-1',
      status: 'addressed',
      agentReply: 'Lowered glass-sword cueLpHz by 250Hz and dropped octave 1 step in Redline Interceptor.',
      resolvedInVersion: '0.1.295',
      history: [
        {
          id: 'hist-sfx-1',
          round: 1,
          verdict: 'needs_work',
          tags: ['sfx_harsh_pitch'],
          note: 'Glass harmonica rings slightly sharp on Redline Interceptor.',
          copySnapshot: initial.copySnapshot,
          appVersion: '0.1.294',
          balanceEra: 'E44',
          submittedAt: initial.updatedAt,
          agentReply: 'Lowered glass-sword cueLpHz by 250Hz and dropped octave 1 step in Redline Interceptor.',
          resolvedInVersion: '0.1.295',
          resolvedAt: initial.updatedAt + 5000,
        },
      ],
      updatedAt: initial.updatedAt + 5000,
    };

    const mockFetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/feedback') && init?.method === 'POST') {
        return {
          ok: true,
          status: 201,
          json: async () => ({ entry: { ...addressed, status: 'open' }, created: true }),
        } as Response;
      }
      if (url.includes('/feedback/mine')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ entries: [addressed], playerId: 'p-sfx' }),
        } as Response;
      }
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });

    await flushPendingFeedback({ fetchImpl: mockFetch as unknown as typeof fetch });
    await syncMyFeedbackFromServer({ fetchImpl: mockFetch as unknown as typeof fetch });

    const deck = render(
      wrap(<FxFeedbackDeckScreen initialType="weapon_sfx" initialItemId="glass-sword" />),
    );
    const composer = deck.getByTestId('feedback-composer-weapon_sfx-glass-sword');
    expect(within(composer).getByTestId('feedback-change-ledger')).toBeTruthy();
    expect(within(composer).getByTestId('feedback-ledger-round-1')).toHaveTextContent(
      /Redline Interceptor/,
    );
    deck.unmount();

    // Open FX & Audio Deck directly from SettingsSheet
    const onClose = jest.fn();
    const settings = render(wrap(<SettingsSheet visible onClose={onClose} />));
    fireEvent.press(settings.getByTestId('options-fx-feedback-open'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(settings.getByTestId('fx-feedback-deck-modal')).toBeTruthy();
    settings.unmount();

    // Verify top-bar switcher between Item Feedback Deck and FX & Audio Deck
    const onSwitchToFx = jest.fn();
    const itemDeck = render(wrap(<FeedbackDeckScreen onSwitchToFx={onSwitchToFx} />));
    fireEvent.press(itemDeck.getByTestId('feedback-deck-switch-fx'));
    expect(onSwitchToFx).toHaveBeenCalledTimes(1);
  });

  it('keeps Visual FX and Sound FX locked to the exact same weapon on Save and lens flips under Unreviewed filter (no desync teleport)', () => {
    const firstWeaponId = ALL_ARMORY_WEAPON_IDS[0];
    const secondWeaponId = ALL_ARMORY_WEAPON_IDS[1];
    expect(firstWeaponId).toBe('blast-powder');

    const view = render(wrap(<FxFeedbackDeckScreen initialType="weapon_sfx" />));

    // Initial state: Unreviewed filter, Sound FX lens, locked on Blast Powder
    expect(view.getByTestId(`fx-preview-card-weapon_fx-${firstWeaponId}`)).toBeTruthy();
    expect(view.getByTestId('fx-feedback-synced-item-label')).toHaveTextContent(
      /Synced · Blast Powder/,
    );
    const initialSfxComposer = view.getByTestId(`feedback-composer-weapon_sfx-${firstWeaponId}`);

    // Rate Blast Powder Sound FX and tap Save (NOT Save & Next)
    fireEvent.press(within(initialSfxComposer).getByTestId('feedback-verdict-needs_work'));
    fireEvent.press(within(initialSfxComposer).getByTestId('feedback-tag-sfx_too_quiet'));
    fireEvent.changeText(
      within(initialSfxComposer).getByTestId('feedback-note-input'),
      'Boost blast sting presence over the bassline.',
    );
    fireEvent.press(within(initialSfxComposer).getByTestId('feedback-save-btn'));

    // Stage, synced label, AND composer MUST stay locked on Blast Powder (never jump to weapon #2!)
    expect(view.getByTestId(`fx-preview-card-weapon_fx-${firstWeaponId}`)).toBeTruthy();
    expect(view.getByTestId('fx-feedback-synced-item-label')).toHaveTextContent(
      /Synced · Blast Powder/,
    );
    const pinnedSfxComposer = view.getByTestId(`feedback-composer-weapon_sfx-${firstWeaponId}`);
    expect(
      within(pinnedSfxComposer).getByTestId(`feedback-saved-badge-weapon_sfx-${firstWeaponId}`),
    ).toHaveTextContent(/Needs work/);

    // Tap Visual FX -> BOTH stage AND composer stay locked on Blast Powder with fresh unrated form & empty note
    fireEvent.press(view.getByTestId('fx-feedback-grade-visual'));
    expect(view.getByTestId(`fx-preview-card-weapon_fx-${firstWeaponId}`)).toBeTruthy();
    expect(view.getByTestId('fx-feedback-synced-item-label')).toHaveTextContent(
      /Synced · Blast Powder/,
    );
    const vfxComposer = view.getByTestId(`feedback-composer-weapon_fx-${firstWeaponId}`);
    expect(
      within(vfxComposer).queryByTestId(`feedback-saved-badge-weapon_fx-${firstWeaponId}`),
    ).toBeNull();
    expect(within(vfxComposer).getByText('Not rated yet')).toBeTruthy();
    expect(within(vfxComposer).getByTestId('feedback-note-input').props.value).toBe('');

    // Tap Sound FX via top-right VFX|SFX toggle -> STILL locked on Blast Powder with saved Sound FX verdict & note!
    fireEvent.press(view.getByTestId('fx-feedback-lens-sound'));
    expect(view.getByTestId(`fx-preview-card-weapon_fx-${firstWeaponId}`)).toBeTruthy();
    const returnedSfxComposer = view.getByTestId(`feedback-composer-weapon_sfx-${firstWeaponId}`);
    expect(
      within(returnedSfxComposer).getByTestId(`feedback-saved-badge-weapon_sfx-${firstWeaponId}`),
    ).toHaveTextContent(/Needs work/);
    expect(within(returnedSfxComposer).getByTestId('feedback-note-input').props.value).toBe(
      'Boost blast sting presence over the bassline.',
    );

    // Also verify flipping Visual FX via top-right toggle and back via dual switcher stays pinned
    fireEvent.press(view.getByTestId('fx-feedback-lens-visual'));
    expect(view.getByTestId(`feedback-composer-weapon_fx-${firstWeaponId}`)).toBeTruthy();
    fireEvent.press(view.getByTestId('fx-feedback-grade-sound'));
    const sfxBeforeAdvance = view.getByTestId(`feedback-composer-weapon_sfx-${firstWeaponId}`);

    // Tap Save & Next -> unpins Blast Powder and advances cleanly to the next unreviewed weapon!
    fireEvent.press(within(sfxBeforeAdvance).getByTestId('feedback-save-next-btn'));
    expect(view.getByTestId(`fx-preview-card-weapon_fx-${secondWeaponId}`)).toBeTruthy();
    expect(view.getByTestId(`feedback-composer-weapon_sfx-${secondWeaponId}`)).toBeTruthy();
    expect(view.getByTestId('fx-feedback-deck-counter')).toHaveTextContent(
      new RegExp(`1 of ${ALL_ARMORY_WEAPON_IDS.length - 1}`),
    );

    // Explicit Next -> advances to weapon #3 cleanly
    const thirdWeaponId = ALL_ARMORY_WEAPON_IDS[2];
    fireEvent.press(view.getByTestId('fx-feedback-deck-next'));
    expect(view.getByTestId(`fx-preview-card-weapon_fx-${thirdWeaponId}`)).toBeTruthy();
    expect(view.getByTestId(`feedback-composer-weapon_sfx-${thirdWeaponId}`)).toBeTruthy();

    view.unmount();
  });

  it('supports 30 / 100 / 1K / 10K damage preview switcher pills, damage-scaled showcase events, and high-damage loop interval room', () => {
    expect(FX_PREVIEW_DAMAGES).toEqual([30, 100, 1000, 10000]);
    expect(FX_PREVIEW_DAMAGES.map(formatDamagePillLabel)).toEqual(['30', '100', '1K', '10K']);

    // 1. UI pills in FxPreviewStage toggle cleanly across all 4 tiers
    const view = render(wrap(<FxFeedbackDeckScreen />));
    const dmgGroup = view.getByTestId('fx-preview-damage-group');
    expect(within(dmgGroup).getByText('DMG')).toBeTruthy();
    expect(view.getByTestId('fx-preview-dmg-30').props.accessibilityState?.selected).toBe(true);

    for (const dmg of FX_PREVIEW_DAMAGES) {
      fireEvent.press(view.getByTestId(`fx-preview-dmg-${dmg}`));
      for (const other of FX_PREVIEW_DAMAGES) {
        expect(view.getByTestId(`fx-preview-dmg-${other}`).props.accessibilityState?.selected).toBe(
          other === dmg,
        );
      }
    }
    view.unmount();

    // 2. buildShowcaseEvents applies previewDamage to damage-bearing weapons/events while preserving utility resource amounts
    const catalog = getFxFeedbackCatalog();
    const blastWeapon = catalog.find(i => i.targetType === 'weapon_fx' && i.targetId === 'blast-powder')!;
    const flintWeapon = catalog.find(i => i.targetType === 'weapon_fx' && i.targetId === 'flint-spark')!;
    const coinWeapon = catalog.find(i => i.targetType === 'weapon_fx' && i.targetId === 'fortunes-favor')!;
    const timeWeapon = catalog.find(i => i.targetType === 'weapon_fx' && i.targetId === 'time-drop')!;
    const hyperCascade = catalog.find(i => i.targetType === 'board_fx' && i.targetId === 'hyper-cascade')!;
    const boardCoins = catalog.find(i => i.targetType === 'board_fx' && i.targetId === 'coins')!;
    const boardBlast = catalog.find(i => i.targetType === 'board_fx' && i.targetId === 'blast')!;

    expect(buildShowcaseEvents(blastWeapon, false, 30)[0].amount).toBe(30);
    expect(buildShowcaseEvents(blastWeapon, false, 100)[0].amount).toBe(100);
    expect(buildShowcaseEvents(blastWeapon, false, 1000)[0].amount).toBe(1000);
    expect(buildShowcaseEvents(blastWeapon, false, 10000)[0].amount).toBe(10000);

    // Chained Set + Weapon keeps showcased weapon dominant over the Set lead
    const chained10k = buildShowcaseEvents(blastWeapon, true, 10000);
    expect(chained10k).toHaveLength(2);
    expect(chained10k[0].amount).toBe(2500);
    expect(chained10k[1].amount).toBe(10000);

    // Fire / link / echo weapons scale cleanly too
    expect(buildShowcaseEvents(flintWeapon, false, 1000)[0].amount).toBe(1000);

    // Utility weapons & utility board events NEVER turn +24¢ / +24s / +8¢ into +10000¢
    expect(buildShowcaseEvents(coinWeapon, false, 10000)[0].amount).toBe(24);
    expect(buildShowcaseEvents(timeWeapon, false, 10000)[0].amount).toBe(24);
    expect(buildShowcaseEvents(boardCoins, false, 10000)[0].amount).toBe(8);
    expect(buildShowcaseEvents(boardBlast, false, 30)[0].amount).toBe(22);
    expect(buildShowcaseEvents(boardBlast, false, 10000)[0].amount).toBe(10000);

    // Hyper-cascade scales lead & primary weapons cleanly while keeping coins & heal natural
    const hyperBase = buildShowcaseEvents(hyperCascade, false, 30);
    expect(hyperBase.find(e => e.type === 'rainbow')?.amount).toBe(54);
    expect(hyperBase.find(e => e.type === 'coins')?.amount).toBe(18);
    expect(hyperBase.find(e => e.type === 'heal')?.amount).toBe(2);

    const hyper10k = buildShowcaseEvents(hyperCascade, false, 10000);
    expect(hyper10k.find(e => e.type === 'rainbow')?.amount).toBe(10000);
    expect(hyper10k.find(e => e.type === 'blast')?.amount).toBe(10000);
    expect(hyper10k.find(e => e.type === 'laser')?.amount).toBe(9000);
    expect(hyper10k.find(e => e.type === 'ricochet')?.amount).toBe(8000);
    expect(hyper10k.find(e => e.type === 'pinata_break')?.amount).toBe(10000);
    expect(hyper10k.find(e => e.type === 'coins')?.amount).toBe(18);
    expect(hyper10k.find(e => e.type === 'heal')?.amount).toBe(2);

    // 3. loopIntervalMsForSpeed gives extra active tail room for 1K (*1.4) and 10K (*1.85)
    const baseOpts = { sfxMode: 'full_proc' as const, hasCascade: false, chainWithSet: false };
    const iDefault = loopIntervalMsForSpeed(1, baseOpts);
    const i30 = loopIntervalMsForSpeed(1, { ...baseOpts, previewDamage: 30 });
    const i100 = loopIntervalMsForSpeed(1, { ...baseOpts, previewDamage: 100 });
    const i1k = loopIntervalMsForSpeed(1, { ...baseOpts, previewDamage: 1000 });
    const i10k = loopIntervalMsForSpeed(1, { ...baseOpts, previewDamage: 10000 });

    expect(i30).toBe(iDefault);
    expect(i100).toBe(i30);
    expect(i1k).toBeGreaterThan(i100);
    expect(i10k).toBeGreaterThan(i1k);
    expect(i10k).toBeGreaterThanOrEqual(2500);

    // Monotonicity across speeds holds even at 10K damage
    const speedsAt10k = FX_PREVIEW_SPEEDS.map(s =>
      loopIntervalMsForSpeed(s, { ...baseOpts, previewDamage: 10000 }),
    );
    for (let i = 1; i < speedsAt10k.length; i++) {
      expect(speedsAt10k[i]).toBeLessThan(speedsAt10k[i - 1]);
    }
  });

  it('plays 1-2-3 taps (1s) -> immediate 1× pop -> eased 0.1× unobstructed slow-mo -> 2.3s delayed banner -> unmuffle release when Finisher mode is ON', () => {
    jest.useFakeTimers({ doNotFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    resetFinisherTuningDefaults();
    try {
      const view = render(wrap(<FxFeedbackDeckScreen initialType="weapon_fx" />));

      // Measure stage so stageReady === true and live loops run
      fireEvent(view.getByTestId('fx-preview-stage'), 'layout', {
        nativeEvent: { layout: { width: 360, height: 390 } },
      });

      // Set playback to 0.1× first -> toggling Finisher ON must snap speed back to 1×!
      fireEvent.press(view.getByTestId('fx-preview-speed-0.1'));
      expect(fxClock.slow).toBeCloseTo(10, 5);

      // Enable live battle music so we verify slowMoDefeat muffle + unmuffleMusic bloom without finale() halt
      fireEvent.press(view.getByTestId('fx-feedback-music-toggle'));
      (band.slowMoDefeat as jest.Mock).mockClear();
      (band.unmuffleMusic as jest.Mock).mockClear();
      (band.finale as jest.Mock).mockClear();

      // Toggle Finisher 2× ON
      fireEvent.press(view.getByTestId('fx-preview-finisher-toggle'));
      expect(fxClock.slow).toBeCloseTo(1, 5);
      expect(view.getByTestId('fx-preview-finisher-drawer')).toBeTruthy();
      expect(view.getByTestId('fx-preview-finisher-phase')).toBeTruthy();

      // Advance past 28ms restart delay -> 1-2-3 tap phase begins at 1× speed!
      act(() => {
        jest.advanceTimersByTime(40);
      });
      expect(fxClock.bulletTime).toBe(1);
      expect(view.getByTestId('fx-preview-tap-badge-1')).toBeTruthy();
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/1-2-3 TAPPING/);

      // Mid-taps (+500ms) -> Tap 2 lights up
      act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(view.getByTestId('fx-preview-tap-badge-2')).toBeTruthy();

      // Exact 1.0s tap span (+500ms) -> Tap 3 lands & IMMEDIATELY pops match at full 1× normal speed!
      act(() => {
        jest.advanceTimersByTime(500);
      });
      expect(fxClock.bulletTime).toBe(1);
      expect(view.queryByTestId('kill-cam-overlay')).toBeNull();
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/1× MATCH POP/);

      // After 260ms 1× normal window -> eases into 0.1× bullet-time + KillCamOverlay (NO FLAWLESS VICTORY yet!)
      act(() => {
        jest.advanceTimersByTime(260);
      });
      expect(fxClock.bulletTime).toBeCloseTo(10, 5);
      expect(view.getByTestId('kill-cam-overlay')).toBeTruthy();
      expect(view.queryByTestId('kill-cam-headline')).toBeNull();
      expect(band.slowMoDefeat).toHaveBeenCalled();
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/EASING|SLOW-MO CHAOS/);

      // Still unobstructed at +1.5s into slow-mo (0.8s left until 2.3s screen reveal!)
      act(() => {
        jest.advanceTimersByTime(1500);
      });
      expect(view.queryByTestId('kill-cam-headline')).toBeNull();
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/SLOW-MO CHAOS/);

      // After 2.3s (+850ms more = 2350ms into slow-mo): victory banner arrives cleanly!
      act(() => {
        jest.advanceTimersByTime(850);
      });
      expect(view.getByTestId('kill-cam-headline')).toHaveTextContent('FLAWLESS VICTORY!');
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/VICTORY SEAL/);

      // At hold end (4280ms total hold) -> music blooms back via unmuffleMusic (NEVER halts via finale!)
      (band.unmuffleMusic as jest.Mock).mockClear();
      act(() => {
        jest.advanceTimersByTime(1960);
      });
      expect(band.unmuffleMusic).toHaveBeenCalled();
      expect(band.finale).not.toHaveBeenCalled();

      // After release fade completes -> restores 1× cleanly & unmounts KillCamOverlay before next 1-2-3 loop
      act(() => {
        jest.advanceTimersByTime(SLOWMO_RELEASE_MS + 60);
      });
      expect(fxClock.bulletTime).toBe(1);
      expect(view.queryByTestId('kill-cam-overlay')).toBeNull();

      // All inline MMKV tuners persist cleanly
      fireEvent.press(view.getByTestId('fx-preview-finisher-hold-minus'));
      expect(FinisherSlowMoHoldMsStorage.get()).toBe(3780);
      fireEvent.press(view.getByTestId('fx-preview-finisher-speed-0.05'));
      expect(FinisherBulletSpeedStorage.get()).toBe(0.05);
      fireEvent.press(view.getByTestId('fx-preview-finisher-mult-3'));
      expect(FinisherDamageMultStorage.get()).toBe(3);
      expect(view.getByTestId('fx-preview-finisher-toggle')).toHaveTextContent('★ Finisher 3×');
      fireEvent.press(view.getByTestId('fx-preview-finisher-lead-400'));
      expect(FinisherNormalLeadMsStorage.get()).toBe(400);
      fireEvent.press(view.getByTestId('fx-preview-finisher-ease-380'));
      expect(FinisherSlowMoEaseMsStorage.get()).toBe(380);
      fireEvent.press(view.getByTestId('fx-preview-finisher-banner-off'));
      expect(FinisherBannerDelayMsStorage.get()).toBe(FINISHER_BANNER_DELAY_OFF);

      // Loop mode toggles between Every Hit and Normal <-> Finisher A/B
      fireEvent.press(view.getByTestId('fx-preview-finisher-loop-mode'));
      expect(view.getByTestId('fx-preview-finisher-loop-mode')).toHaveTextContent('Loop: Normal ↔ Finisher');

      // loopIntervalMsForSpeed allocates full 1s tap lead + normal lead + hold + release + calm rest room
      const finisherLoopMs = loopIntervalMsForSpeed(1, {
        sfxMode: 'full_proc',
        hasCascade: false,
        chainWithSet: false,
        isFinishingBlow: true,
        finisherHoldMs: 4280,
        finisherLeadMs: 260,
        tapLeadMs: 1000,
      });
      expect(finisherLoopMs).toBeGreaterThanOrEqual(6400);

      jest.clearAllTimers();
      jest.useRealTimers();
      view.unmount();
      expect(fxClock.bulletTime).toBe(1);
      expect(fxClock.slow).toBe(1);
    } finally {
      resetFinisherTuningDefaults();
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });
});
