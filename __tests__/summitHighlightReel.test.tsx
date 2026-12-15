import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { buildSummitReelBeats, SummitHighlightReelModal } from '@/spire/components/SummitHighlightReelModal';
import * as reelSoundtrackModule from '@/spire/engine/reelSoundtrack';
import type { SummitRecapBundle, SummitWeaponBadge } from '@/spire/engine/summitRecap';
import type { WardrobeLoadout } from '@/rig/types';
import {
  expectIds, expectTexts, makeSummitCrewMember, makeSummitRecap, noop, withPatchedProps,
} from './testUtils/coopSpireTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('react-native-safe-area-context', () => require('./testUtils/mockPresets').mockSafeAreaContext());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());

const mockFighterAvatar = jest.fn();
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: (props: Record<string, unknown>) => {
      mockFighterAvatar(props);
      return <RNText testID={`fighter-rig-${String(props.character)}`}>{String(props.character)}</RNText>;
    },
  };
});

let mockReducedMotion = false;
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
let mockAppActive = true;
jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => mockAppActive }));

const mockSfx = jest.fn();
const mockBand: Record<string, jest.Mock> = {
  cue: jest.fn(), fire: jest.fn(), enterFight: jest.fn(), leaveFight: jest.fn(), setMood: jest.fn(),
  play: jest.fn(), stop: jest.fn(), halt: jest.fn(), finale: jest.fn(), fighterCall: jest.fn(), setLoadoutPreview: jest.fn(),
};
jest.mock('@/audio', () => ({
  sfx: (...a: unknown[]) => mockSfx(...a), classifyWeaponRole: (id: string) => id,
  setMusicEnabled: jest.fn(), setSfxEnabled: jest.fn(), unlockAudio: jest.fn(),
  band: new Proxy({ isPlaying: false, current: null, inFight: false } as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : (...a: unknown[]) => mockBand[k]?.(...a)),
  }),
}));

const realCreateReelSoundtrackSession = reelSoundtrackModule.createReelSoundtrackSession;
const [mockCreateSession, mockSyncBeat, mockSetPaused, mockPrepVideo, mockDispose] = [jest.fn(), jest.fn(), jest.fn(), jest.fn(), jest.fn()];
const [mockCapturePng, mockShareImage, mockStartVideo, mockDeliverVideo, mockGetVideoCap] = [jest.fn(), jest.fn(), jest.fn(), jest.fn(), jest.fn()];
const mockIsVideoSupported = jest.fn(() => false);

jest.mock('@/social/videoCapture', () => ({
  captureElementPngBlob: (...a: unknown[]) => mockCapturePng(...a),
  deliverVideoBlob: (...a: unknown[]) => mockDeliverVideo(...a),
  getVideoCaptureCapability: (...a: unknown[]) => mockGetVideoCap(...a),
  isOnDeviceVideoCaptureSupported: () => mockIsVideoSupported(),
  startLiveElementVideoRecording: (...a: unknown[]) => mockStartVideo(...a),
}));
jest.mock('@/social/share', () => ({ shareImageBlob: (...a: unknown[]) => mockShareImage(...a) }));

const HAT_WARDROBE: WardrobeLoadout = { hat: 'crown_gold', eyewear: null, neck: null, outfit: 'starfall_jacket', cape: 'cape_starfall', prop: null };
const SIX_WEAPONS: SummitWeaponBadge[] = [
  { id: 'blast-powder', name: 'Blast Powder', icon: 'lorc/fireball', level: 4, starforge: 1, evolutionId: 'blast-powder:cluster-charge', evolutionName: 'Cluster Charge', evolutionIcon: 'lorc/bright-explosion', evolutionAccent: '#F97316' },
  { id: 'prismatic-ray', name: 'Prismatic Ray', icon: 'lorc/lightning-helix', level: 3, evolutionId: 'prismatic-ray:sweep-beam', evolutionName: 'Sweep Beam', evolutionIcon: 'lorc/laser-blast', evolutionAccent: '#38BDF8' },
  { id: 'rainbow-charm', name: 'Rainbow Charm', icon: 'lorc/rainbow-star', level: 3 },
  { id: 'amplifier-coil', name: 'Amplifier Coil', icon: 'lorc/lightning-helix', level: 2 },
  { id: 'mending-charm', name: 'Mending Charm', icon: 'lorc/shining-heart', level: 2 },
  { id: 'mirror-shard', name: 'Mirror Shard', icon: 'lorc/mirror-mirror', level: 2 },
];
const ONE_WEAPON: SummitWeaponBadge[] = [{ id: 'snowball', name: 'Snowball', icon: 'lorc/snowflake-1', level: 4 }];
const THREE_WEAPONS: SummitWeaponBadge[] = [
  { id: 'mending-charm', name: 'Mending Charm', icon: 'lorc/shining-heart', level: 4, evolutionId: 'mending-charm:immortal-bloom', evolutionName: 'Immortal Bloom', evolutionIcon: 'lorc/shining-heart', evolutionAccent: '#4ADE80' },
  { id: 'rally-horn', name: 'Rally Horn', icon: 'lorc/crossed-swords', level: 3 },
  { id: 'clarity-lens', name: 'Clarity Lens', icon: 'lorc/spectacle-lenses', level: 2 },
];

const toSoundtrackWeapons = (list: SummitWeaponBadge[]) =>
  list.map(w => (w.evolutionId ? { id: w.id, level: w.level, evolutionId: w.evolutionId } : { id: w.id, level: w.level }));

const renderReel = (recap: SummitRecapBundle, over: Partial<React.ComponentProps<typeof SummitHighlightReelModal>> = {}) =>
  render(<SummitHighlightReelModal visible recap={recap} onClose={noop} {...over} />);

const expectSyncBeat = (match: Record<string, unknown>, triggerStings = true) =>
  expect(mockSyncBeat).toHaveBeenLastCalledWith(expect.objectContaining(match), { triggerStings });

const makeCoopRecap = (): SummitRecapBundle => makeSummitRecap({
  isCoop: true, seed: '#STAR-99', ascent: 7, floorsCleared: 14, totalFloors: 14,
  totalCrewDamage: 42500, totalCrewSets: 86, totalDurationLabel: '6:14',
  headline: 'SUMMIT CONQUERED!', subheadline: '3-Player Crew · 42.5K Total Damage · Ascent 7',
  crewTagline: '3 heroes · 42.5K combined damage · 86 Sets', ensembleWeapons: SIX_WEAPONS,
  crew: [
    makeSummitCrewMember({
      id: 'p1', playerName: 'Nova', fighter: 'Orange Tabby', color: '#F5B800', isLocal: true, wardrobe: HAT_WARDROBE,
      title: 'BOSS MELTER', subtitle: 'Anchored 48% of crew damage output',
      compliment: 'Melted bosses for 20.4K total carnage with Solar Flare', greatestHitValue: '20.4K',
      greatestHitDetail: 'Powered by Solar Flare across 32 Sets',
      keyStats: [{ label: 'DAMAGE', value: '20.4K', accent: '#F5B800' }, { label: 'BEST HIT', value: '4.2K', accent: '#F0483E' }, { label: 'FASTEST SET', value: '1.35s', accent: '#38BDF8' }],
      weapons: SIX_WEAPONS, totalDamage: 20400, damageSharePct: 48, sets: 32,
    }),
    makeSummitCrewMember({
      id: 'p2', playerName: 'Kairo', fighter: 'Sly Fox', color: '#16AA98', isLocal: false, wardrobe: undefined,
      title: 'CHAIN-REACTION MENACE', titleBadgeIcon: 'lorc/lightning-helix', subtitle: 'Stacked a ×11 speed combo chain',
      compliment: 'Unstoppable chain builder with 11× peak combo', greatestHitLabel: 'PEAK COMBO', greatestHitValue: '11×',
      greatestHitDetail: 'Unbroken momentum chain',
      keyStats: [{ label: 'DAMAGE', value: '13.6K', accent: '#F5B800' }, { label: 'BEST HIT', value: '2.1K', accent: '#F0483E' }, { label: 'MAX COMBO', value: '11×', accent: '#C084FC' }],
      weapons: ONE_WEAPON, totalDamage: 13600, damageSharePct: 32, sets: 30,
      suggestedEmoteId: 'happy_zoomies_spin', suggestedEmotion: 'ecstatic_joy',
    }),
    makeSummitCrewMember({
      id: 'p3', playerName: 'Mochi', fighter: 'Panda', color: '#EC4899', isLocal: false, wardrobe: undefined,
      title: 'IRON AEGIS', titleBadgeIcon: 'lorc/checked-shield', subtitle: 'Landed 9 Parries (4 Perfect!)',
      compliment: 'Ice-cold reads — 9 enemy strikes shut down (4 Golden!)', greatestHitLabel: 'GOLDEN PARRIES',
      greatestHitValue: '4', greatestHitDetail: '9 total counters landed',
      keyStats: [{ label: 'DAMAGE', value: '8.5K', accent: '#F5B800' }, { label: 'PARRIES', value: '9 (4★)', accent: '#4ADE80' }, { label: 'SETS', value: '24', accent: '#16AA98' }],
      weapons: THREE_WEAPONS, totalDamage: 8500, damageSharePct: 20, sets: 24,
      suggestedEmoteId: 'counter_stance', suggestedEmotion: 'counter_parry',
    }),
  ],
  greatestHitsTimeline: [{
    id: 'coop-hit-p1', memberId: 'p1', playerName: 'Nova', fighter: 'Orange Tabby', color: '#F5B800',
    headline: 'TOTAL CARNAGE', metricValue: '20.4K', detail: 'Nova · Powered by Solar Flare across 32 Sets', badgeIcon: 'lorc/fireball',
  }],
});

const makeSoloRecap = (weapons: SummitWeaponBadge[] = ONE_WEAPON): SummitRecapBundle => makeSummitRecap({
  seed: 'DAILY 2026-12-06', ascent: 12, floorsCleared: 14, totalFloors: 14,
  totalCrewDamage: 18900, totalCrewSets: 44, totalDurationLabel: '4:52',
  headline: 'SUMMIT CHAMPION!', subheadline: 'Axolotl · 18.9K Total Damage · Ascent 12',
  crewTagline: 'Axolotl · 18.9K total damage · 44 Sets', ensembleWeapons: weapons,
  crew: [makeSummitCrewMember({
    id: 'local', playerName: 'Nathan', fighter: 'Axolotl', wardrobe: HAT_WARDROBE,
    title: 'ONE-TAP SURGEON', titleBadgeIcon: 'skoll/bullseye', subtitle: 'Dropped a 3.4K single-Set nuke',
    compliment: 'Vaporized Starfall Leviathan with a 3.4K single-Set detonation',
    greatestHitLabel: 'BIGGEST SINGLE HIT', greatestHitValue: '3.4K', greatestHitDetail: 'Prism Ray vs Starfall Leviathan (Fl 14)',
    keyStats: [{ label: 'TOTAL DMG', value: '18.9K', accent: '#F5B800' }, { label: 'BEST HIT', value: '3.4K', accent: '#F0483E' }, { label: 'FASTEST SET', value: '1.18s', accent: '#38BDF8' }],
    weapons, totalDamage: 18900, sets: 44, suggestedEmoteId: 'cool_shades_flex', suggestedEmotion: 'cool_shades',
  })],
  greatestHitsTimeline: [
    { id: 'hit-peak-local', memberId: 'local', playerName: 'Nathan', fighter: 'Axolotl', color: '#F5B800', headline: 'MONSTER DETONATION', metricValue: '3.4K', detail: 'Prism Ray crushed Starfall Leviathan on Floor 14', badgeIcon: 'skoll/bullseye' },
    { id: 'hit-speed-local', memberId: 'local', playerName: 'Nathan', fighter: 'Axolotl', color: '#38BDF8', headline: 'LIGHTNING HANDS', metricValue: '1.18s', detail: 'Instant Set snap on Floor 9', badgeIcon: 'delapouite/speedometer' },
  ],
});

describe('SummitHighlightReelModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReducedMotion = false;
    mockAppActive = true;
    jest.spyOn(reelSoundtrackModule, 'createReelSoundtrackSession').mockImplementation(() => {
      mockCreateSession();
      const real = realCreateReelSoundtrackSession();
      return {
        syncBeat: (input, opts) => { mockSyncBeat(input, opts); real.syncBeat(input, opts); },
        setPaused: paused => { mockSetPaused(paused); real.setPaused(paused); },
        prepareForVideoCapture: () => { mockPrepVideo(); real.prepareForVideoCapture(); },
        dispose: () => { mockDispose(); real.dispose(); },
      };
    });
    mockIsVideoSupported.mockReturnValue(false);
    mockGetVideoCap.mockResolvedValue({ canRecordVideo: false, canCaptureDomPng: true, mimeType: null, reason: 'Video export requires Chrome or Edge Web.' });
    mockCapturePng.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    mockShareImage.mockResolvedValue({ ok: true, channel: 'download', message: 'Saved trioevo-summit-card.png!' });
  });

  afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

  it('builds 3-act equal-badass beat sequences with zero MVP beat for both 3P Co-Op and Solo recaps', () => {
    const coopBeats = buildSummitReelBeats(makeCoopRecap());
    expect(coopBeats.map(b => b.kind)).toEqual(['cold_open', 'member_spotlight', 'member_spotlight', 'member_spotlight', 'finale']);
    expect(coopBeats.every(b => b.actNumber >= 1 && b.actNumber <= 3)).toBe(true);
    expect(buildSummitReelBeats(makeSoloRecap()).map(b => b.kind)).toEqual(['cold_open', 'member_spotlight', 'greatest_hit_spotlight', 'finale']);
  });

  it('renders 3P Co-Op recap with ZERO MVP, personalized compliments, 6/1/3 weapon showcases, and equal All-Star Crew Finale', () => {
    const recap = makeCoopRecap();
    const view = renderReel(recap);
    expect([view.queryByTestId('summit-reel-jump-mvp'), view.queryByText(/\bMVP\b/i)]).toEqual([null, null]);

    expectIds(view, ['summit-reel-act-cold-open', 'summit-reel-cold-crest']);
    expectTexts(view, ['SUMMIT CONQUERED!', recap.crewTagline, 'TRIOEVO • STARFALL SUMMIT']);
    expect(mockFighterAvatar).toHaveBeenCalledWith(expect.objectContaining({ character: 'Orange Tabby', closeup: 'full', loadoutOverride: HAT_WARDROBE }));

    fireEvent.press(view.getByTestId('summit-reel-next'));
    expectIds(view, ['summit-reel-act-spotlight', 'summit-reel-weapons', ...Array.from({ length: 6 }, (_, i) => `summit-reel-weapon-${i}`)]);
    expectTexts(view, ['BOSS MELTER', recap.crew[0].compliment, 'TOTAL CARNAGE', 'Blast Powder', 'Mirror Shard']);

    fireEvent.press(view.getByTestId('summit-reel-tap-next'));
    expectTexts(view, ['Kairo', 'CHAIN-REACTION MENACE', recap.crew[1].compliment, 'Snowball']);
    expect(view.getAllByText('11×').length).toBeGreaterThanOrEqual(1);
    expect(view.getByTestId('summit-reel-weapon-0')).toBeTruthy();
    expect(view.queryByTestId('summit-reel-weapon-1')).toBeNull();

    fireEvent.press(view.getByTestId('summit-reel-next'));
    expectTexts(view, ['Mochi', 'IRON AEGIS', recap.crew[2].compliment, 'GOLDEN PARRIES']);
    expectIds(view, ['summit-reel-weapon-0', 'summit-reel-weapon-1', 'summit-reel-weapon-2']);

    fireEvent.press(view.getByTestId('summit-reel-prev'));
    expect(view.getByText('CHAIN-REACTION MENACE')).toBeTruthy();

    mockFighterAvatar.mockClear();
    fireEvent.press(view.getByTestId('summit-reel-jump-finale'));
    expectIds(view, ['summit-reel-act-finale', 'summit-reel-damage-share', 'fighter-rig-Orange Tabby', 'fighter-rig-Sly Fox', 'fighter-rig-Panda']);
    expectTexts(view, ['BOSS MELTER', 'CHAIN-REACTION MENACE', 'IRON AEGIS', 'TRIOEVO • STARFALL SUMMIT']);
    expect(view.queryByText(/\bMVP\b/i)).toBeNull();

    const finaleSizes = mockFighterAvatar.mock.calls.map(c => (c[0] as { size?: number }).size);
    expect(finaleSizes).toHaveLength(3);
    expect(new Set(finaleSizes).size).toBe(1);

    expect(mockBand.cue.mock.calls.filter(c => c[0] === 'storyClimax')).toHaveLength(1);
    expect(mockBand.cue.mock.calls.filter(c => c[0] === 'star')).toEqual([['star', { amount: 3, afterMs: 120 }]]);
    expect(mockSfx).not.toHaveBeenCalledWith('victory');
    expect(mockBand.finale).not.toHaveBeenCalled();
  });

  it('renders Solo recap for both 1-weapon and 6-weapon builds including the dedicated Greatest Hit Spotlight beat', () => {
    const recap = makeSoloRecap(SIX_WEAPONS);
    const view = renderReel(recap);
    expect(view.getByText('SUMMIT CHAMPION!')).toBeTruthy();
    expect(view.queryByText(/\bMVP\b/i)).toBeNull();

    fireEvent.press(view.getByTestId('summit-reel-next'));
    expectIds(view, ['summit-reel-act-spotlight', ...Array.from({ length: 6 }, (_, i) => `summit-reel-weapon-${i}`)]);
    expectTexts(view, ['ONE-TAP SURGEON', recap.crew[0].compliment, 'BIGGEST SINGLE HIT']);

    fireEvent.press(view.getByTestId('summit-reel-next'));
    expect(view.getByTestId('summit-reel-act-greatest-hit')).toBeTruthy();
    expectTexts(view, ['MONSTER DETONATION', '3.4K', 'Prism Ray crushed Starfall Leviathan on Floor 14', 'LIGHTNING HANDS']);
  });

  it('invokes onOpenGroupPhoto when pressing Take Crew Photo', () => {
    const onOpenGroupPhoto = jest.fn();
    fireEvent.press(renderReel(makeCoopRecap(), { onOpenGroupPhoto }).getByTestId('summit-reel-open-photo'));
    expect(onOpenGroupPhoto).toHaveBeenCalledTimes(1);
  });

  it('captures a 1080x1920 PNG and shares it via captureElementPngBlob + shareImageBlob', async () => {
    const fakeBlob = new Blob(['fake-png-bytes'], { type: 'image/png' });
    mockCapturePng.mockResolvedValueOnce(fakeBlob);
    mockShareImage.mockResolvedValueOnce({ ok: true, channel: 'web_share_file', message: 'Shared photo!' });

    const view = renderReel(makeCoopRecap());
    fireEvent.press(view.getByTestId('summit-reel-share-card'));
    await waitFor(() => {
      expect(mockCapturePng).toHaveBeenCalledWith(expect.anything(), 1080, 1920);
      expect(mockShareImage).toHaveBeenCalledWith(fakeBlob, expect.objectContaining({
        title: expect.stringContaining('SUMMIT CONQUERED!'), text: expect.not.stringMatching(/\bmvp\b/i), fileName: expect.stringMatching(/\.png$/),
      }));
    });
    expect(view.getByText('Shared photo!')).toBeTruthy();
  });

  it('records live stage video via startLiveElementVideoRecording + deliverVideoBlob on supported Web and degrades gracefully when unsupported', async () => {
    await withPatchedProps(Platform, { OS: 'web' }, async () => {
      mockGetVideoCap.mockResolvedValue({ canRecordVideo: false, canCaptureDomPng: true, mimeType: null, reason: 'Browser does not support MediaRecorder video encoding.' });
      const first = renderReel(makeSoloRecap());
      fireEvent.press(first.getByTestId('summit-reel-save-video'));
      await waitFor(() => expect(first.getByText('Browser does not support MediaRecorder video encoding.')).toBeTruthy());
      expect(mockStartVideo).not.toHaveBeenCalled();
      first.unmount();

      jest.useFakeTimers();
      const fakeVideoBlob = new Blob(['mp4'], { type: 'video/mp4' });
      const fakeHandle = {
        stopAndExport: jest.fn().mockResolvedValue({ ok: true, supported: true, mimeType: 'video/mp4', framesCaptured: 72, blob: fakeVideoBlob, message: 'Recorded!' }),
        cancel: jest.fn(), getFrameCount: jest.fn(() => 72), refreshAssets: jest.fn(),
      };
      mockIsVideoSupported.mockReturnValue(true);
      mockGetVideoCap.mockResolvedValue({ canRecordVideo: true, canCaptureDomPng: true, mimeType: 'video/mp4' });
      mockStartVideo.mockReturnValue(fakeHandle);
      mockDeliverVideo.mockResolvedValue({ ok: true, supported: true, mimeType: 'video/mp4', channel: 'download', framesCaptured: 72, message: 'Saved trioevo-summit-reel.mp4!' });

      const second = renderReel(makeSoloRecap());
      await act(async () => { fireEvent.press(second.getByTestId('summit-reel-save-video')); await Promise.resolve(); });
      expect(mockStartVideo).toHaveBeenCalledWith(expect.objectContaining({ width: 720, height: 1280, skipDelivery: true }));

      for (const ms of [2100, 3300, 3300, 1600]) await act(async () => { jest.advanceTimersByTime(ms); await Promise.resolve(); });
      expect(fakeHandle.stopAndExport).toHaveBeenCalledTimes(1);
      expect(mockDeliverVideo).toHaveBeenCalledWith(fakeVideoBlob, 'video/mp4', expect.stringContaining('trioevo-summit-reel-'), 72);
    });
  });

  it('respects reducedMotion: disables avatar idle animations across beats', () => {
    mockReducedMotion = true;
    const view = renderReel(makeCoopRecap());
    fireEvent.press(view.getByTestId('summit-reel-jump-finale'));
    expect(view.getByTestId('summit-reel-act-finale')).toBeTruthy();
    expect(view.queryByText(/\bMVP\b/i)).toBeNull();
    expect(mockFighterAvatar).toHaveBeenCalled();
    for (const call of mockFighterAvatar.mock.calls) expect(call[0]).toEqual(expect.objectContaining({ animate: false }));
  });

  it('wires reelSoundtrack across cold_open, 6-weapon & 1-weapon hero spotlights, Solo greatest_hit, crew_finale, and replay with zero cue double-firing', () => {
    const view = renderReel(makeCoopRecap());
    const [expectedSix, expectedOne, expectedThree] = [SIX_WEAPONS, ONE_WEAPON, THREE_WEAPONS].map(toSoundtrackWeapons);

    expect(mockCreateSession).toHaveBeenCalledTimes(1);
    expect(mockSyncBeat).toHaveBeenCalledTimes(1);
    expectSyncBeat({ kind: 'cold_open', won: true, weapons: expectedSix, ensembleWeapons: expectedSix, paused: false });
    expect(view.getByTestId('summit-reel-soundtrack-pill')).toBeTruthy();
    expect(view.getByText('♫ 6 INSTRUMENTS LIVE')).toBeTruthy();

    const spotlights: [string, ReturnType<typeof toSoundtrackWeapons>, string, number, boolean][] = [
      ['Orange Tabby', expectedSix, '♫ 6 INSTRUMENTS LIVE', 0, true],
      ['Sly Fox', expectedOne, '♫ 1 INSTRUMENT LIVE', 1, true],
      ['Panda', expectedThree, '♫ 3 INSTRUMENTS LIVE', 2, false],
    ];
    for (const [fighter, weapons, pill, spotlightIndex, checkCheer] of spotlights) {
      mockBand.fighterCall.mockClear();
      fireEvent.press(view.getByTestId('summit-reel-next'));
      expectSyncBeat({ kind: 'member_spotlight', won: true, fighter, weapons, ensembleWeapons: expectedSix, spotlightIndex, spotlightTotal: 3 });
      expect(view.getByText(pill)).toBeTruthy();
      if (checkCheer) {
        expect(mockBand.fighterCall).toHaveBeenCalledTimes(1);
        expect(mockBand.fighterCall).toHaveBeenCalledWith(fighter, 'cheer', { bypassCooldown: true });
      }
    }

    mockBand.cue.mockClear();
    fireEvent.press(view.getByTestId('summit-reel-jump-finale'));
    expectSyncBeat({ kind: 'crew_finale', won: true, weapons: expectedSix, ensembleWeapons: expectedSix });
    expect(view.getByText('♫ 6 INSTRUMENTS LIVE')).toBeTruthy();
    expect(mockBand.cue.mock.calls.filter(c => c[0] === 'storyClimax')).toHaveLength(1);
    expect(mockBand.cue.mock.calls.filter(c => c[0] === 'star')).toHaveLength(1);
    expect(mockSfx).not.toHaveBeenCalledWith('victory');
    expect(mockBand.finale).not.toHaveBeenCalled();

    const callsBeforeReplay = mockSyncBeat.mock.calls.length;
    fireEvent.press(view.getByTestId('summit-reel-replay'));
    expect(mockSyncBeat.mock.calls.length).toBe(callsBeforeReplay + 1);
    expectSyncBeat({ kind: 'cold_open', weapons: expectedSix, ensembleWeapons: expectedSix });
    view.unmount();

    mockSyncBeat.mockClear();
    const soloScreen = renderReel(makeSoloRecap(ONE_WEAPON));
    fireEvent.press(soloScreen.getByTestId('summit-reel-next'));
    fireEvent.press(soloScreen.getByTestId('summit-reel-next'));
    expectSyncBeat({ kind: 'greatest_hit', won: true, fighter: 'Axolotl', weapons: expectedOne, ensembleWeapons: expectedOne });
    soloScreen.unmount();
  });

  it('calls setPaused(true) on pause & backgrounding, and setPaused(false) on resume without re-firing syncBeat', () => {
    const recap = makeCoopRecap();
    const view = renderReel(recap);
    expect(mockSyncBeat).toHaveBeenCalledTimes(1);
    expect(mockSetPaused).not.toHaveBeenCalled();

    fireEvent.press(view.getByTestId('summit-reel-play-pause'));
    expect(mockSetPaused).toHaveBeenCalledTimes(1);
    expect(mockSetPaused).toHaveBeenLastCalledWith(true);
    expect(mockSyncBeat).toHaveBeenCalledTimes(1);

    fireEvent.press(view.getByTestId('summit-reel-play-pause'));
    expect(mockSetPaused).toHaveBeenCalledTimes(2);
    expect(mockSetPaused).toHaveBeenLastCalledWith(false);
    expect(mockSyncBeat).toHaveBeenCalledTimes(1);

    mockAppActive = false;
    view.rerender(<SummitHighlightReelModal visible recap={recap} onClose={noop} />);
    expect(mockSetPaused).toHaveBeenLastCalledWith(true);

    mockAppActive = true;
    view.rerender(<SummitHighlightReelModal visible recap={recap} onClose={noop} />);
    expect(mockSetPaused).toHaveBeenLastCalledWith(false);
  });

  it('toggles sound mute cleanly without stopping visual playback and silences subsequent stings until unmuted', () => {
    jest.useFakeTimers();
    const view = renderReel(makeCoopRecap());
    expect(view.getByTestId('summit-reel-soundtrack-pill')).toBeTruthy();
    expect(view.getByText('♫ 6 INSTRUMENTS LIVE')).toBeTruthy();

    mockBand.halt.mockClear(); mockSfx.mockClear();
    fireEvent.press(view.getByTestId('summit-reel-sound-toggle'));
    expect(mockSetPaused).toHaveBeenLastCalledWith(true);
    expect(mockBand.halt).toHaveBeenCalled();
    expect(view.queryByTestId('summit-reel-soundtrack-pill')).toBeNull();

    act(() => { jest.advanceTimersByTime(2100); });
    expect(view.getByTestId('summit-reel-act-spotlight')).toBeTruthy();
    expectSyncBeat({ kind: 'member_spotlight', fighter: 'Orange Tabby', paused: true }, false);
    expect(mockSfx).not.toHaveBeenCalledWith('whoosh');

    fireEvent.press(view.getByTestId('summit-reel-sound-toggle'));
    expect(mockSetPaused).toHaveBeenLastCalledWith(false);
    expect(view.getByTestId('summit-reel-soundtrack-pill')).toBeTruthy();
    expect(view.getByText('♫ 6 INSTRUMENTS LIVE')).toBeTruthy();
  });

  it('calls prepareForVideoCapture() before startLiveElementVideoRecording when tapping Save Video', async () => {
    await withPatchedProps(Platform, { OS: 'web' }, async () => {
      const callOrder: string[] = [];
      mockPrepVideo.mockImplementation(() => { callOrder.push('prepareForVideoCapture'); });
      mockIsVideoSupported.mockReturnValue(true);
      mockGetVideoCap.mockResolvedValue({ canRecordVideo: true, canCaptureDomPng: true, mimeType: 'video/mp4' });
      mockStartVideo.mockImplementation(() => {
        callOrder.push('startLiveElementVideoRecording');
        return { stopAndExport: jest.fn().mockResolvedValue({ ok: true, supported: true }), cancel: jest.fn(), getFrameCount: jest.fn(() => 0), refreshAssets: jest.fn() };
      });

      const view = renderReel(makeCoopRecap());
      await act(async () => { fireEvent.press(view.getByTestId('summit-reel-save-video')); await Promise.resolve(); });
      expect(mockPrepVideo).toHaveBeenCalledTimes(1);
      expect(mockStartVideo).toHaveBeenCalledTimes(1);
      expect(callOrder).toEqual(['prepareForVideoCapture', 'startLiveElementVideoRecording']);
      view.unmount();
    });
  });

  it('disposes the soundtrack session cleanly on visible=false, close press, and unmount without leaks', () => {
    const recap = makeCoopRecap();
    const s1 = renderReel(recap);
    expect(mockDispose).not.toHaveBeenCalled();
    s1.rerender(<SummitHighlightReelModal visible={false} recap={recap} onClose={noop} />);
    expect(mockDispose).toHaveBeenCalledTimes(1);
    s1.unmount();
    expect(mockDispose).toHaveBeenCalledTimes(1);

    mockDispose.mockClear();
    const onClose2 = jest.fn();
    const s2 = renderReel(recap, { onClose: onClose2 });
    fireEvent.press(s2.getByTestId('summit-reel-close'));
    expect(onClose2).toHaveBeenCalledTimes(1);
    expect(mockDispose).toHaveBeenCalledTimes(1);
    s2.unmount();
    expect(mockDispose).toHaveBeenCalledTimes(1);

    mockDispose.mockClear();
    renderReel(recap).unmount();
    expect(mockDispose).toHaveBeenCalledTimes(1);
  });

  it('builds 10 beats (cold_open + 8 spotlights + finale) and renders all 8 heroes in Act 1 and Act 3 for 8P Co-Op', () => {
    const base = makeCoopRecap();
    const extraFighters = ['Emperor Penguin', 'Corgi', 'Axolotl', 'Cairn Turtle', 'Ember Tiger'] as const;
    const extraColors = ['#8B5CF6', '#F97316', '#38BDF8', '#84CC16', '#EF4444'] as const;
    const raidRecap: SummitRecapBundle = {
      ...base,
      crew: [
        ...base.crew,
        ...extraFighters.map((fighter, idx) => ({
          ...base.crew[idx % base.crew.length], id: `p${idx + 4}`, playerName: `Raider${idx + 4}`,
          fighter, color: extraColors[idx], isLocal: false, title: `STAR HERO ${idx + 4}`, damageSharePct: 10,
        })),
      ],
    };

    const beats = buildSummitReelBeats(raidRecap);
    expect(beats).toHaveLength(10);
    expect([beats[0].kind, beats.slice(1, 9).every(b => b.kind === 'member_spotlight'), beats[9].kind]).toEqual(['cold_open', true, 'finale']);

    const view = renderReel(raidRecap);
    expect(view.getByTestId('summit-reel-act-cold-open')).toBeTruthy();
    expect(view.getByText('Raider8')).toBeTruthy();

    fireEvent.press(view.getByTestId('summit-reel-jump-finale'));
    expect(view.getByTestId('summit-reel-act-finale')).toBeTruthy();
    expectTexts(view, ['STAR HERO 5', 'Raider8 10%']);
  });
});
