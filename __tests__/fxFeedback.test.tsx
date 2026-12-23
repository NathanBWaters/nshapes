/**
 * Unified Visual FX & Sound FX Grading System (`weapon_fx` + `board_fx` + `weapon_sfx` + `board_sfx`):
 * catalogs, live Battle Music, sound layers, speed/damage scaling, Finisher preview & Change Ledger.
 */
import React from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { band, setMusicEnabled, setSfxOverride } from '@/audio';
import { SettingsSheet } from '@/components/SettingsSheet';
import {
  getCurrentCopySnapshot, getFeedbackCatalog, getFeedbackCatalogByType, getFxFeedbackCatalog,
  getFxFeedbackCatalogByType, getSfxFeedbackCatalog, getSfxFeedbackCatalogByType, lookupFeedbackItem,
} from '@/feedback/catalog';
import { FeedbackDeckScreen } from '@/feedback/components/FeedbackDeckScreen';
import { FxFeedbackDeckScreen } from '@/feedback/components/FxFeedbackDeckScreen';
import { buildShowcaseEvents, formatDamagePillLabel, FX_PREVIEW_DAMAGES, FX_PREVIEW_SPEEDS, loopIntervalMsForSpeed } from '@/feedback/components/FxPreviewStage';
import { FeedbackProvider } from '@/feedback/FeedbackContext';
import { __resetFeedbackStoreForTests, flushPendingFeedback, getFeedbackSnapshot, saveItemFeedback, syncMyFeedbackFromServer } from '@/feedback/store';
import { fxClock, fxClockSlowForSpeed, SLOWMO_RELEASE_MS } from '@/adventure/fx';
import {
  FINISHER_BANNER_DELAY_OFF, FinisherBannerDelayMsStorage, FinisherBulletSpeedStorage,
  FinisherDamageMultStorage, FinisherNormalLeadMsStorage, FinisherSlowMoEaseMsStorage,
  FinisherSlowMoHoldMsStorage, resetFinisherTuningDefaults,
} from '@/utils/fxSettingsStorage';
import { scaleCanvasFrameDtMs } from '@/adventure/fx/dopamineMax/DopamineCanvas.web';
import { band as realBand } from '@/audio/band';
import { playSounds } from '@/audio/fightAudio';
import { storage } from '@/utils/storage';
import { SocialProfileStorage } from '@/social/profile';
import type { ItemFeedbackEntry } from '@/feedback/protocol';
import { wrapSafeArea } from './testUtils/mockPresets';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/hooks/useGuardedFrameCallback', () => ({ useGuardedFrameCallback: () => ({ setActive: () => {}, isActive: false, callbackId: -1 }) }));
jest.mock('@/audio', () => ({
  sfx: jest.fn(), unlockAudio: jest.fn(),
  band: {
    inFight: false, current: null, gridMs: 62.5, sfxPace: 1, setSfxPace: jest.fn(), audition: jest.fn(),
    auditionEvolution: jest.fn(), fire: jest.fn(), setMood: jest.fn(), setSong: jest.fn(), enterFight: jest.fn(),
    leaveFight: jest.fn(), play: jest.fn(), stop: jest.fn(), setSoloWeapon: jest.fn(),
    stretch: jest.fn((fn: () => void) => { fn(); return 0; }),
    cue: jest.fn(), payout: jest.fn(), slowMoDefeat: jest.fn(), unmuffleMusic: jest.fn(), finale: jest.fn(),
    playKillCamRiser: jest.fn(), playKillCamShatter: jest.fn(),
  },
  music: { play: jest.fn(), stop: jest.fn() }, setMusicEnabled: jest.fn(), setSfxOverride: jest.fn(),
}));

const wrap = (node: React.ReactElement) => wrapSafeArea(<FeedbackProvider>{node}</FeedbackProvider>);
const press = (q: { getByTestId: (id: string) => unknown }, id: string) => fireEvent.press(q.getByTestId(id) as never);
const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const withFakeFxTimers = (fn: () => void, resetFinisher = false) => {
  jest.useFakeTimers({ doNotFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
  if (resetFinisher) resetFinisherTuningDefaults();
  try { fn(); } finally {
    if (resetFinisher) resetFinisherTuningDefaults();
    jest.clearAllTimers();
    jest.useRealTimers();
  }
};

beforeEach(() => {
  jest.clearAllMocks(); storage.clearAll(); __resetFeedbackStoreForTests(); fxClock.slow = 1;
  (global as unknown as { fetch?: unknown }).fetch = jest.fn(() => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) }));
});
afterEach(() => { fxClock.slow = 1; });

describe('Visual FX & Sound FX Feedback Catalog', () => {
  it('covers all 60 Armory weapons and 43 Board FX for BOTH Visuals and Sound FX with full snapshots', () => {
    const [weaponFx, boardFx, weaponSfx, boardSfx] = [
      getFxFeedbackCatalogByType('weapon_fx'), getFxFeedbackCatalogByType('board_fx'),
      getSfxFeedbackCatalogByType('weapon_sfx'), getSfxFeedbackCatalogByType('board_sfx'),
    ];
    expect([
      weaponFx.length, weaponSfx.length, boardSfx.length, getFxFeedbackCatalog().length, getSfxFeedbackCatalog().length,
      getFeedbackCatalog().length, getFeedbackCatalogByType('weapon_sfx').length, getFeedbackCatalogByType('board_sfx').length,
    ]).toEqual([
      ALL_ARMORY_WEAPON_IDS.length, ALL_ARMORY_WEAPON_IDS.length, boardFx.length,
      weaponFx.length + boardFx.length, weaponSfx.length + boardSfx.length, 311, ALL_ARMORY_WEAPON_IDS.length, boardSfx.length,
    ]);
    expect(boardFx.length).toBeGreaterThanOrEqual(40);

    const seenKeys = new Set<string>();
    for (const item of [...getFxFeedbackCatalog(), ...getSfxFeedbackCatalog()]) {
      const snapOk = item.targetType.endsWith('_fx') ? item.copySnapshot.includes('Break:') : item.copySnapshot.length > 10;
      expect([seenKeys.has(item.key), snapOk, lookupFeedbackItem(item.targetType, item.targetId)?.key, getCurrentCopySnapshot(item.targetType, item.targetId)]).toEqual([false, true, item.key, item.copySnapshot]);
      seenKeys.add(item.key);
      if (item.targetType === 'weapon_sfx') expect(Boolean(item.fxSpec.audio.inst && item.fxSpec.audio.riff) && item.fxSpec.audio.evolutions?.length === 3).toBe(true);
    }
  });
});

describe('FxFeedbackDeckScreen (Unified Visual FX + Sound FX + Battle Music)', () => {
  it('opens on Wrong Match (X) first by default, runs 1-2-3 card taps over 1s, and stamps full-card crimson Xs on tap 3', () => {
    withFakeFxTimers(() => {
      const boardFx = getFxFeedbackCatalogByType('board_fx');
      expect([boardFx[0]?.targetId, boardFx[0]?.name]).toEqual(['mistake', 'Wrong Match (X)']);
      const view = render(wrap(<FxFeedbackDeckScreen />));
      expect(view.getByTestId('fx-feedback-deck-counter')).toHaveTextContent(new RegExp(`1 of ${boardFx.length}`));
      expect(view.getAllByText(/Wrong Match \(X\)/).length).toBeGreaterThan(0);

      fireEvent(view.getByTestId('fx-preview-stage'), 'layout', { nativeEvent: { layout: { width: 360, height: 390 } } });
      advance(160);
      expect([Boolean(view.getByTestId('fx-preview-tap-badge-1')), view.queryAllByTestId('card-miss-x').length]).toEqual([true, 0]);
      advance(500);
      expect([Boolean(view.getByTestId('fx-preview-tap-badge-2')), view.queryAllByTestId('card-miss-x').length]).toEqual([true, 0]);
      advance(500);
      expect(view.getAllByTestId('card-miss-x')).toHaveLength(3);
      jest.clearAllTimers(); jest.useRealTimers(); view.unmount();
    });
  });

  it('supports looping Visuals & Sound FX, live Battle Music song selection, per-weapon sound layers, and independent Visual vs Sound grading with Song Context', () => {
    const [firstId, secondId] = ALL_ARMORY_WEAPON_IDS;
    const view = render(wrap(<FxFeedbackDeckScreen initialType="weapon_fx" />));
    for (const id of ['fx-feedback-deck-screen', 'fx-preview-stage', 'fx-preview-sfx-panel', 'fx-preview-recipe', 'fx-feedback-music-bar']) expect(view.getByTestId(id)).toBeTruthy();
    expect(view.getByTestId('fx-feedback-deck-counter')).toHaveTextContent(new RegExp(`1 of ${ALL_ARMORY_WEAPON_IDS.length}`));

    press(view, 'fx-feedback-music-toggle');
    expect(setMusicEnabled).toHaveBeenCalledWith(true);
    expect(setSfxOverride).toHaveBeenCalledWith(true);
    expect(band.enterFight).toHaveBeenCalled();

    press(view, 'fx-feedback-song-redline-interceptor');
    expect(band.setSong).toHaveBeenCalledWith('redline-interceptor', { persist: false });
    expect(view.getByTestId('fx-preview-song-adaptation')).toHaveTextContent(/Redline Interceptor/);

    expect(view.queryByTestId('fx-feedback-song-classic')).toBeNull();
    expect(view.queryByTestId('fx-feedback-classic-worlds')).toBeNull();

    press(view, 'fx-feedback-song-velvet-guillotine');
    press(view, 'fx-sfx-mode-sting');
    expect(band.fire).toHaveBeenCalledWith(firstId, 0, 0, 1);
    press(view, 'fx-sfx-mode-riff');
    expect(band.audition).toHaveBeenCalledWith(firstId);
    press(view, 'fx-sfx-mode-evo_0');
    expect(band.auditionEvolution).toHaveBeenCalled();

    for (const [spd, slow] of [[0.1, 10], [0.5, 2], [2, 0.5], [4, 0.25], [1, 1]] as const) {
      press(view, `fx-preview-speed-${spd}`);
      expect(fxClock.slow).toBeCloseTo(slow, 5);
      expect(band.setSfxPace).toHaveBeenCalledWith(spd);
    }

    const finId = 'fx-preview-finisher-toggle';
    expect(view.getByTestId(finId).props.accessibilityState?.selected).toBe(false);
    press(view, finId);
    expect(view.getByTestId(finId).props.accessibilityState?.selected).toBe(true);
    expect(view.getByTestId(finId)).toHaveTextContent('★ Finisher 5×');
    press(view, finId);
    expect(view.getByTestId(finId).props.accessibilityState?.selected).toBe(false);

    const bounceId = 'fx-preview-bounce-toggle';
    expect(view.getByTestId(bounceId).props.accessibilityState?.selected).toBe(true);
    expect(view.getByTestId(bounceId)).toHaveTextContent('⇄ Edge Bounce ON');
    press(view, bounceId);
    expect(view.getByTestId(bounceId).props.accessibilityState?.selected).toBe(false);
    press(view, bounceId);
    expect(view.getByTestId(bounceId).props.accessibilityState?.selected).toBe(true);
    expect(view.getByTestId(bounceId)).toHaveTextContent('⇄ Edge Bounce ON');

    press(view, 'fx-preview-loop-toggle');
    expect(view.getByTestId('fx-preview-loop-status')).toHaveTextContent('PAUSED');
    press(view, 'fx-preview-loop-toggle');

    const vfx = within(view.getByTestId(`feedback-composer-weapon_fx-${firstId}`));
    expect(vfx.getByTestId('feedback-tag-fx_weak_card_break')).toBeTruthy();
    for (const id of ['feedback-verdict-love', 'feedback-tag-fx_hype_juice', 'feedback-save-btn']) press(vfx, id);

    press(view, 'fx-feedback-grade-sound');
    const sfx = within(view.getByTestId(`feedback-composer-weapon_sfx-${firstId}`));
    expect([Boolean(sfx.getByTestId('feedback-tag-sfx_clashes_music')), Boolean(sfx.getByTestId('feedback-tag-sfx_fits_song'))]).toEqual([true, true]);
    expect(sfx.getByTestId('feedback-song-context-badge')).toHaveTextContent(/Velvet Guillotine · Music ON/);
    for (const id of ['feedback-verdict-needs_work', 'feedback-tag-sfx_too_quiet', 'feedback-tag-sfx_clashes_music']) press(sfx, id);
    fireEvent.changeText(sfx.getByTestId('feedback-note-input'), 'Boost sting presence over the slap bass in Velvet Guillotine.');
    press(sfx, 'feedback-save-next-btn');

    const snap = getFeedbackSnapshot();
    expect(snap.entriesByKey[`weapon_fx:${firstId}`].verdict).toBe('love');
    expect(snap.entriesByKey[`weapon_sfx:${firstId}`]).toMatchObject({
      verdict: 'needs_work', tags: ['sfx_too_quiet', 'sfx_clashes_music'],
      fightContext: { songId: 'velvet-guillotine', songTitle: 'Velvet Guillotine', musicPlaying: true },
    });
    expect(snap.entriesByKey[`weapon_sfx:${firstId}`].fightContext?.sfxMode).toContain('Evo A:');
    expect(view.getByTestId(`feedback-composer-weapon_sfx-${secondId}`)).toBeTruthy();

    press(view, 'fx-feedback-tab-board_fx');
    press(view, 'fx-feedback-mode-list');
    fireEvent.changeText(view.getByTestId('fx-feedback-search-input'), 'perfect_parry');
    press(view, 'fx-feedback-list-row-board_sfx-perfect_parry');
    expect(view.getByTestId('feedback-composer-board_sfx-perfect_parry')).toBeTruthy();

    view.unmount();
    expect(fxClock.slow).toBe(1);
    expect(band.setSfxPace).toHaveBeenLastCalledWith(1);
    expect(band.leaveFight).toHaveBeenCalled();
    expect(setSfxOverride).toHaveBeenCalledWith(null);
  });

  it('scales Canvas2D dtMs, loop intervals, and audio cascade spacing faithfully across 0.1×, 0.5×, 1×, 2×, and 4×', () => {
    expect(FX_PREVIEW_SPEEDS).toEqual([0.1, 0.5, 1, 2, 4]);
    for (const [s, dt] of [[0.1, 1.6], [0.5, 8], [1, 16], [2, 32], [4, 64]] as const) expect(scaleCanvasFrameDtMs(16, fxClockSlowForSpeed(s))).toBeCloseTo(dt, 5);

    const intervals = FX_PREVIEW_SPEEDS.map(s => loopIntervalMsForSpeed(s, { sfxMode: 'full_proc', hasCascade: false, chainWithSet: false }));
    expect(intervals[0] >= 9000 && intervals[4] < intervals[2] * 0.5).toBe(true);
    for (let i = 1; i < intervals.length; i++) expect(intervals[i]).toBeLessThan(intervals[i - 1]);

    const stretchSpy = jest.spyOn(realBand, 'stretch').mockImplementation((fn: () => void) => { fn(); return 0; });
    const [cueSpy, fireSpy] = [jest.spyOn(realBand, 'cue').mockImplementation(() => {}), jest.spyOn(realBand, 'fire').mockImplementation(() => {})];
    try {
      const sounds = [{ kind: 'cue' as const, name: 'blast' as const, amount: 24, slot: 2, after: 120 }, { kind: 'sting' as const, weapon: 'blast-powder', slot: 4, after: 120 }];
      for (const [pace, stride, cueSlot, fireSlot, afterMs] of [[4, 2, 1, 2, 30], [0.5, 2, 8, 16, 240], [0.1, 1, 20, 40, 1200]] as const) {
        cueSpy.mockClear(); fireSpy.mockClear();
        realBand.setSfxPace(pace);
        expect(realBand.sfxPace).toBe(pace);
        playSounds(sounds, stride);
        expect(cueSpy).toHaveBeenCalledWith('blast', { amount: 24, slot: cueSlot, afterMs });
        expect(fireSpy).toHaveBeenCalledWith('blast-powder', fireSlot, afterMs);
      }
    } finally { realBand.setSfxPace(1); stretchSpy.mockRestore(); cueSpy.mockRestore(); fireSpy.mockRestore(); }
  });

  it('shows Change Ledger rounds for addressed Sound FX and opens from SettingsSheet & Item Deck switcher', async () => {
    SocialProfileStorage.save({
      playerId: 'p-sfx', token: 'tok_fx_feedback_test', friendCode: 'FXF123',
      displayName: 'Player', hasCustomName: true, fighter: 'Orange Tabby', createdAt: 1000, updatedAt: 1000,
    });
    const initial = saveItemFeedback({
      targetType: 'weapon_sfx', targetId: 'glass-sword', verdict: 'needs_work', tags: ['sfx_harsh_pitch'],
      note: 'Glass harmonica rings slightly sharp on Redline Interceptor.',
      fightContext: { songId: 'redline-interceptor', songTitle: 'Redline Interceptor', musicPlaying: true, sfxMode: 'Weapon Sting' },
    });
    const reply = 'Lowered glass-sword cueLpHz by 250Hz and dropped octave 1 step in Redline Interceptor.';
    const addressed: ItemFeedbackEntry = {
      ...initial, id: 'srv-sfx-1', status: 'addressed', agentReply: reply, resolvedInVersion: '0.1.295', updatedAt: initial.updatedAt + 5000,
      history: [{ id: 'hist-sfx-1', round: 1, verdict: 'needs_work', tags: ['sfx_harsh_pitch'], note: initial.note, copySnapshot: initial.copySnapshot, appVersion: '0.1.294', balanceEra: 'E44', submittedAt: initial.updatedAt, agentReply: reply, resolvedInVersion: '0.1.295', resolvedAt: initial.updatedAt + 5000 }],
    };
    const mockFetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/feedback') && init?.method === 'POST') return { ok: true, status: 201, json: async () => ({ entry: { ...addressed, status: 'open' }, created: true }) } as Response;
      if (url.includes('/feedback/mine')) return { ok: true, status: 200, json: async () => ({ entries: [addressed], playerId: 'p-sfx' }) } as Response;
      return { ok: false, status: 404, json: async () => ({}) } as Response;
    });
    await flushPendingFeedback({ fetchImpl: mockFetch as unknown as typeof fetch });
    await syncMyFeedbackFromServer({ fetchImpl: mockFetch as unknown as typeof fetch });

    const deck = render(wrap(<FxFeedbackDeckScreen initialType="weapon_sfx" initialItemId="glass-sword" />));
    const composer = within(deck.getByTestId('feedback-composer-weapon_sfx-glass-sword'));
    expect(composer.getByTestId('feedback-change-ledger')).toBeTruthy();
    expect(composer.getByTestId('feedback-ledger-round-1')).toHaveTextContent(/Redline Interceptor/);
    deck.unmount();

    const [onClose, onSwitchToFx] = [jest.fn(), jest.fn()];
    const settings = render(wrap(<SettingsSheet visible onClose={onClose} />));
    press(settings, 'options-fx-feedback-open');
    expect([onClose.mock.calls.length, Boolean(settings.getByTestId('fx-feedback-deck-modal'))]).toEqual([1, true]);
    settings.unmount();

    const itemDeck = render(wrap(<FeedbackDeckScreen onSwitchToFx={onSwitchToFx} />));
    press(itemDeck, 'feedback-deck-switch-fx');
    expect(onSwitchToFx).toHaveBeenCalledTimes(1);
  });

  it('keeps Visual FX and Sound FX locked to the exact same weapon on Save and lens flips under Unreviewed filter (no desync teleport)', () => {
    const [firstId, secondId, thirdId] = ALL_ARMORY_WEAPON_IDS;
    expect(firstId).toBe('blast-powder');
    const view = render(wrap(<FxFeedbackDeckScreen initialType="weapon_sfx" />));
    const assertPinned = () => {
      expect(view.getByTestId(`fx-preview-card-weapon_fx-${firstId}`)).toBeTruthy();
      expect(view.getByTestId('fx-feedback-synced-item-label')).toHaveTextContent(/Synced · Blast Powder/);
    };
    assertPinned();

    const initSfx = within(view.getByTestId(`feedback-composer-weapon_sfx-${firstId}`));
    for (const id of ['feedback-verdict-needs_work', 'feedback-tag-sfx_too_quiet']) press(initSfx, id);
    fireEvent.changeText(initSfx.getByTestId('feedback-note-input'), 'Boost blast sting presence over the bassline.');
    press(initSfx, 'feedback-save-btn');
    assertPinned();
    expect(within(view.getByTestId(`feedback-composer-weapon_sfx-${firstId}`)).getByTestId(`feedback-saved-badge-weapon_sfx-${firstId}`)).toHaveTextContent(/Needs work/);

    press(view, 'fx-feedback-grade-visual');
    assertPinned();
    const vfx = within(view.getByTestId(`feedback-composer-weapon_fx-${firstId}`));
    expect([vfx.queryByTestId(`feedback-saved-badge-weapon_fx-${firstId}`), Boolean(vfx.getByText('Not rated yet')), vfx.getByTestId('feedback-note-input').props.value]).toEqual([null, true, '']);

    press(view, 'fx-feedback-lens-sound');
    expect(view.getByTestId(`fx-preview-card-weapon_fx-${firstId}`)).toBeTruthy();
    const retSfx = within(view.getByTestId(`feedback-composer-weapon_sfx-${firstId}`));
    expect(retSfx.getByTestId(`feedback-saved-badge-weapon_sfx-${firstId}`)).toHaveTextContent(/Needs work/);
    expect(retSfx.getByTestId('feedback-note-input').props.value).toBe('Boost blast sting presence over the bassline.');

    press(view, 'fx-feedback-lens-visual');
    expect(view.getByTestId(`feedback-composer-weapon_fx-${firstId}`)).toBeTruthy();
    press(view, 'fx-feedback-grade-sound');
    press(within(view.getByTestId(`feedback-composer-weapon_sfx-${firstId}`)), 'feedback-save-next-btn');
    expect([Boolean(view.getByTestId(`fx-preview-card-weapon_fx-${secondId}`)), Boolean(view.getByTestId(`feedback-composer-weapon_sfx-${secondId}`))]).toEqual([true, true]);
    expect(view.getByTestId('fx-feedback-deck-counter')).toHaveTextContent(new RegExp(`1 of ${ALL_ARMORY_WEAPON_IDS.length - 1}`));

    press(view, 'fx-feedback-deck-next');
    expect([Boolean(view.getByTestId(`fx-preview-card-weapon_fx-${thirdId}`)), Boolean(view.getByTestId(`feedback-composer-weapon_sfx-${thirdId}`))]).toEqual([true, true]);
    view.unmount();
  });

  it('supports 30 / 100 / 1K / 10K damage preview switcher pills, damage-scaled showcase events, and high-damage loop interval room', () => {
    expect([FX_PREVIEW_DAMAGES, FX_PREVIEW_DAMAGES.map(formatDamagePillLabel)]).toEqual([[30, 100, 1000, 10000], ['30', '100', '1K', '10K']]);
    const view = render(wrap(<FxFeedbackDeckScreen />));
    expect([Boolean(within(view.getByTestId('fx-preview-damage-group')).getByText('DMG')), view.getByTestId('fx-preview-dmg-30').props.accessibilityState?.selected]).toEqual([true, true]);
    for (const dmg of FX_PREVIEW_DAMAGES) {
      press(view, `fx-preview-dmg-${dmg}`);
      for (const other of FX_PREVIEW_DAMAGES) expect(view.getByTestId(`fx-preview-dmg-${other}`).props.accessibilityState?.selected).toBe(other === dmg);
    }
    view.unmount();

    const catalog = getFxFeedbackCatalog();
    const item = (type: string, id: string) => catalog.find(i => i.targetType === type && i.targetId === id)!;
    const blastWeapon = item('weapon_fx', 'blast-powder');
    expect(([30, 100, 1000, 10000] as const).map(d => buildShowcaseEvents(blastWeapon, false, d)[0].amount)).toEqual([30, 100, 1000, 10000]);
    const chained10k = buildShowcaseEvents(blastWeapon, true, 10000);
    expect([chained10k.length, chained10k[0].amount, chained10k[1].amount]).toEqual([2, 2500, 10000]);
    expect([
      buildShowcaseEvents(item('weapon_fx', 'flint-spark'), false, 1000)[0].amount,
      buildShowcaseEvents(item('weapon_fx', 'fortunes-favor'), false, 10000)[0].amount,
      buildShowcaseEvents(item('weapon_fx', 'time-drop'), false, 10000)[0].amount,
      buildShowcaseEvents(item('board_fx', 'coins'), false, 10000)[0].amount,
      buildShowcaseEvents(item('board_fx', 'blast'), false, 30)[0].amount,
      buildShowcaseEvents(item('board_fx', 'blast'), false, 10000)[0].amount,
    ]).toEqual([1000, 24, 24, 8, 22, 10000]);

    const hyper = item('board_fx', 'hyper-cascade');
    expect(['rainbow', 'coins', 'heal'].map(t => buildShowcaseEvents(hyper, false, 30).find(e => e.type === t)?.amount)).toEqual([54, 18, 2]);
    expect(['rainbow', 'blast', 'laser', 'ricochet', 'pinata_break', 'coins', 'heal'].map(t => buildShowcaseEvents(hyper, false, 10000).find(e => e.type === t)?.amount)).toEqual([10000, 10000, 9000, 8000, 10000, 18, 2]);

    const baseOpts = { sfxMode: 'full_proc' as const, hasCascade: false, chainWithSet: false };
    const [iDef, i30, i100, i1k, i10k] = ([undefined, 30, 100, 1000, 10000] as const).map(d => loopIntervalMsForSpeed(1, { ...baseOpts, previewDamage: d }));
    expect(i30 === iDef && i100 === i30 && i1k > i100 && i10k > i1k && i10k >= 2500).toBe(true);
    const speeds10k = FX_PREVIEW_SPEEDS.map(s => loopIntervalMsForSpeed(s, { ...baseOpts, previewDamage: 10000 }));
    for (let i = 1; i < speeds10k.length; i++) expect(speeds10k[i]).toBeLessThan(speeds10k[i - 1]);
  });

  it('plays 1-2-3 taps (1s) -> immediate 1× pop -> eased 0.1× unobstructed slow-mo -> 2.3s delayed banner -> unmuffle release when Finisher mode is ON', () => {
    withFakeFxTimers(() => {
      const view = render(wrap(<FxFeedbackDeckScreen initialType="weapon_fx" />));
      fireEvent(view.getByTestId('fx-preview-stage'), 'layout', { nativeEvent: { layout: { width: 360, height: 390 } } });
      press(view, 'fx-preview-speed-0.1');
      expect(fxClock.slow).toBeCloseTo(10, 5);

      press(view, 'fx-feedback-music-toggle');
      for (const fn of [band.slowMoDefeat, band.unmuffleMusic, band.finale]) (fn as jest.Mock).mockClear();
      press(view, 'fx-preview-finisher-toggle');
      expect(fxClock.slow).toBeCloseTo(1, 5);
      expect([Boolean(view.getByTestId('fx-preview-finisher-drawer')), Boolean(view.getByTestId('fx-preview-finisher-phase'))]).toEqual([true, true]);

      advance(40);
      expect([fxClock.bulletTime, Boolean(view.getByTestId('fx-preview-tap-badge-1'))]).toEqual([1, true]);
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/1-2-3 TAPPING/);

      advance(500);
      expect(view.getByTestId('fx-preview-tap-badge-2')).toBeTruthy();
      advance(500);
      expect([fxClock.bulletTime, view.queryByTestId('kill-cam-overlay')]).toEqual([1, null]);
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/1× MATCH POP/);

      advance(80);
      expect(fxClock.bulletTime).toBeCloseTo(10, 5);
      expect([Boolean(view.getByTestId('kill-cam-overlay')), view.queryByTestId('kill-cam-headline')]).toEqual([true, null]);
      expect(band.slowMoDefeat).toHaveBeenCalled();
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/EASING|SLOW-MO CHAOS/);

      // Banner stays unobstructed for first 700ms (SLOW-MO CHAOS), then mounts at 800ms (0.1× VICTORY SEAL)!
      advance(700);
      expect(view.queryByTestId('kill-cam-headline')).toBeNull();
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/SLOW-MO CHAOS/);
      advance(300);
      expect(view.getByTestId('kill-cam-headline')).toBeTruthy();
      expect(view.getByTestId('fx-preview-finisher-phase')).toHaveTextContent(/VICTORY SEAL/);

      (band.unmuffleMusic as jest.Mock).mockClear();
      advance(840);
      expect([Boolean((band.unmuffleMusic as jest.Mock).mock.calls.length), (band.finale as jest.Mock).mock.calls.length]).toEqual([true, 0]);

      advance(SLOWMO_RELEASE_MS + 60);
      expect([fxClock.bulletTime, view.queryByTestId('kill-cam-overlay')]).toEqual([1, null]);

      const tuners: [string, () => number, number][] = [
        ['fx-preview-finisher-hold-minus', () => FinisherSlowMoHoldMsStorage.get(), 1300],
        ['fx-preview-finisher-speed-0.05', () => FinisherBulletSpeedStorage.get(), 0.05],
        ['fx-preview-finisher-mult-3', () => FinisherDamageMultStorage.get(), 3],
        ['fx-preview-finisher-lead-400', () => FinisherNormalLeadMsStorage.get(), 400],
        ['fx-preview-finisher-ease-220', () => FinisherSlowMoEaseMsStorage.get(), 220],
        ['fx-preview-finisher-banner-off', () => FinisherBannerDelayMsStorage.get(), FINISHER_BANNER_DELAY_OFF],
      ];
      for (const [tid, get, expected] of tuners) { press(view, tid); expect(get()).toBe(expected); }
      expect(view.getByTestId('fx-preview-finisher-toggle')).toHaveTextContent('★ Finisher 3×');

      press(view, 'fx-preview-finisher-loop-mode');
      expect(view.getByTestId('fx-preview-finisher-loop-mode')).toHaveTextContent('Loop: Normal ↔ Finisher');
      expect(loopIntervalMsForSpeed(1, { sfxMode: 'full_proc', hasCascade: false, chainWithSet: false, isFinishingBlow: true, finisherHoldMs: 1800, finisherLeadMs: 80, tapLeadMs: 1000 })).toBeGreaterThanOrEqual(3800);

      jest.clearAllTimers(); jest.useRealTimers(); view.unmount();
      expect([fxClock.bulletTime, fxClock.slow]).toEqual([1, 1]);
    }, true);
  });

  it('routes crystal-orb away from punchy blast percussion and scales board_fx:fire & link_burst VFX cleanly', () => {
    const crystalSfx = getSfxFeedbackCatalog().find(i => i.targetType === 'weapon_sfx' && i.targetId === 'crystal-orb')!;
    expect(crystalSfx.fxSpec.eventType).toBe('freeze');
    expect(crystalSfx.fxSpec.audio.eventCue).toBe('freeze');

    const fireEvent = getFxFeedbackCatalog().find(i => i.targetType === 'board_fx' && i.targetId === 'fire')!;
    const lowFire = buildShowcaseEvents(fireEvent, false, 30);
    const highFire = buildShowcaseEvents(fireEvent, false, 10000);
    expect([lowFire.length, lowFire[1].type, lowFire[1].text, lowFire[1].amount]).toEqual([2, 'hit', 'Burn', 12]);
    expect([highFire.length, highFire[1].type, highFire[1].text, highFire[1].amount]).toEqual([2, 'hit', 'Burn', 10000]);
  });
});
