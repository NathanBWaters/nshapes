import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import {
  buildSummitReelBeats,
  SummitHighlightReelModal,
} from '@/spire/components/SummitHighlightReelModal';
import * as reelSoundtrackModule from '@/spire/engine/reelSoundtrack';
import type { SummitRecapBundle, SummitWeaponBadge } from '@/spire/engine/summitRecap';
import type { WardrobeLoadout } from '@/rig/types';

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
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = require('react');
  return {
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    SafeAreaInsetsContext: ReactActual.createContext({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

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
jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

let mockAppActive = true;
jest.mock('@/hooks/useAppActive', () => ({
  useAppActive: () => mockAppActive,
}));

const mockSfx = jest.fn();
const mockBandCue = jest.fn();
const mockBandFire = jest.fn();
const mockBandEnterFight = jest.fn();
const mockBandLeaveFight = jest.fn();
const mockBandSetMood = jest.fn();
const mockBandPlay = jest.fn();
const mockBandStop = jest.fn();
const mockBandHalt = jest.fn();
const mockBandFinale = jest.fn();
const mockFighterCall = jest.fn();
jest.mock('@/audio', () => ({
  sfx: (...args: unknown[]) => mockSfx(...args),
  classifyWeaponRole: (id: string) => id,
  setMusicEnabled: jest.fn(),
  setSfxEnabled: jest.fn(),
  unlockAudio: jest.fn(),
  band: {
    cue: (...args: unknown[]) => mockBandCue(...args),
    fire: (...args: unknown[]) => mockBandFire(...args),
    enterFight: (...args: unknown[]) => mockBandEnterFight(...args),
    leaveFight: (...args: unknown[]) => mockBandLeaveFight(...args),
    setMood: (...args: unknown[]) => mockBandSetMood(...args),
    play: (...args: unknown[]) => mockBandPlay(...args),
    stop: (...args: unknown[]) => mockBandStop(...args),
    halt: (...args: unknown[]) => mockBandHalt(...args),
    finale: (...args: unknown[]) => mockBandFinale(...args),
    fighterCall: (...args: unknown[]) => mockFighterCall(...args),
    setLoadoutPreview: jest.fn(),
    isPlaying: false,
    current: null,
    inFight: false,
  },
}));

const realCreateReelSoundtrackSession = reelSoundtrackModule.createReelSoundtrackSession;
const mockCreateReelSoundtrackSession = jest.fn();
const mockSessionSyncBeat = jest.fn();
const mockSessionSetPaused = jest.fn();
const mockSessionPrepareForVideoCapture = jest.fn();
const mockSessionDispose = jest.fn();

const mockCaptureElementPngBlob = jest.fn();
const mockShareImageBlob = jest.fn();
const mockStartLiveElementVideoRecording = jest.fn();
const mockDeliverVideoBlob = jest.fn();
const mockGetVideoCaptureCapability = jest.fn();
const mockIsOnDeviceVideoCaptureSupported = jest.fn(() => false);

jest.mock('@/social/videoCapture', () => ({
  captureElementPngBlob: (...args: unknown[]) => mockCaptureElementPngBlob(...args),
  deliverVideoBlob: (...args: unknown[]) => mockDeliverVideoBlob(...args),
  getVideoCaptureCapability: (...args: unknown[]) => mockGetVideoCaptureCapability(...args),
  isOnDeviceVideoCaptureSupported: () => mockIsOnDeviceVideoCaptureSupported(),
  startLiveElementVideoRecording: (...args: unknown[]) => mockStartLiveElementVideoRecording(...args),
}));

jest.mock('@/social/share', () => ({
  shareImageBlob: (...args: unknown[]) => mockShareImageBlob(...args),
}));

const HAT_WARDROBE: WardrobeLoadout = {
  hat: 'crown_gold',
  eyewear: null,
  neck: null,
  outfit: 'starfall_jacket',
  cape: 'cape_starfall',
  prop: null,
};

const SIX_WEAPONS: SummitWeaponBadge[] = [
  {
    id: 'blast-powder',
    name: 'Blast Powder',
    icon: 'lorc/fireball',
    level: 4,
    starforge: 1,
    evolutionId: 'blast-powder:cluster-charge',
    evolutionName: 'Cluster Charge',
    evolutionIcon: 'lorc/bright-explosion',
    evolutionAccent: '#F97316',
  },
  {
    id: 'prismatic-ray',
    name: 'Prismatic Ray',
    icon: 'lorc/lightning-helix',
    level: 3,
    evolutionId: 'prismatic-ray:sweep-beam',
    evolutionName: 'Sweep Beam',
    evolutionIcon: 'lorc/laser-blast',
    evolutionAccent: '#38BDF8',
  },
  { id: 'rainbow-charm', name: 'Rainbow Charm', icon: 'lorc/rainbow-star', level: 3 },
  { id: 'amplifier-coil', name: 'Amplifier Coil', icon: 'lorc/lightning-helix', level: 2 },
  { id: 'mending-charm', name: 'Mending Charm', icon: 'lorc/shining-heart', level: 2 },
  { id: 'mirror-shard', name: 'Mirror Shard', icon: 'lorc/mirror-mirror', level: 2 },
];

const ONE_WEAPON: SummitWeaponBadge[] = [
  { id: 'snowball', name: 'Snowball', icon: 'lorc/snowflake-1', level: 4 },
];

const THREE_WEAPONS: SummitWeaponBadge[] = [
  {
    id: 'mending-charm',
    name: 'Mending Charm',
    icon: 'lorc/shining-heart',
    level: 4,
    evolutionId: 'mending-charm:immortal-bloom',
    evolutionName: 'Immortal Bloom',
    evolutionIcon: 'lorc/shining-heart',
    evolutionAccent: '#4ADE80',
  },
  { id: 'rally-horn', name: 'Rally Horn', icon: 'lorc/crossed-swords', level: 3 },
  { id: 'clarity-lens', name: 'Clarity Lens', icon: 'lorc/spectacle-lenses', level: 2 },
];

function makeCoopRecap(): SummitRecapBundle {
  return {
    won: true,
    isCoop: true,
    seed: '#STAR-99',
    ascent: 7,
    floorsCleared: 14,
    totalFloors: 14,
    totalCrewDamage: 42500,
    totalCrewSets: 86,
    totalDurationLabel: '6:14',
    headline: 'SUMMIT CONQUERED!',
    subheadline: '3-Player Crew · 42.5K Total Damage · Ascent 7',
    crewTagline: '3 heroes · 42.5K combined damage · 86 Sets',
    ensembleWeapons: SIX_WEAPONS,
    crew: [
      {
        id: 'p1',
        playerName: 'Nova',
        fighter: 'Orange Tabby',
        color: '#F5B800',
        isLocal: true,
        wardrobe: HAT_WARDROBE,
        title: 'BOSS MELTER',
        titleBadgeIcon: 'lorc/fireball',
        subtitle: 'Anchored 48% of crew damage output',
        compliment: 'Melted bosses for 20.4K total carnage with Solar Flare',
        greatestHitLabel: 'TOTAL CARNAGE',
        greatestHitValue: '20.4K',
        greatestHitDetail: 'Powered by Solar Flare across 32 Sets',
        keyStats: [
          { label: 'DAMAGE', value: '20.4K', accent: '#F5B800' },
          { label: 'BEST HIT', value: '4.2K', accent: '#F0483E' },
          { label: 'FASTEST SET', value: '1.35s', accent: '#38BDF8' },
        ],
        weapons: SIX_WEAPONS,
        totalDamage: 20400,
        damageSharePct: 48,
        sets: 32,
        suggestedEmoteId: 'muscle_flex',
        suggestedEmotion: 'fired_up',
      },
      {
        id: 'p2',
        playerName: 'Kairo',
        fighter: 'Sly Fox',
        color: '#16AA98',
        isLocal: false,
        title: 'CHAIN-REACTION MENACE',
        titleBadgeIcon: 'lorc/lightning-helix',
        subtitle: 'Stacked a ×11 speed combo chain',
        compliment: 'Unstoppable chain builder with 11× peak combo',
        greatestHitLabel: 'PEAK COMBO',
        greatestHitValue: '11×',
        greatestHitDetail: 'Unbroken momentum chain',
        keyStats: [
          { label: 'DAMAGE', value: '13.6K', accent: '#F5B800' },
          { label: 'BEST HIT', value: '2.1K', accent: '#F0483E' },
          { label: 'MAX COMBO', value: '11×', accent: '#C084FC' },
        ],
        weapons: ONE_WEAPON,
        totalDamage: 13600,
        damageSharePct: 32,
        sets: 30,
        suggestedEmoteId: 'happy_zoomies_spin',
        suggestedEmotion: 'ecstatic_joy',
      },
      {
        id: 'p3',
        playerName: 'Mochi',
        fighter: 'Panda',
        color: '#EC4899',
        isLocal: false,
        title: 'IRON AEGIS',
        titleBadgeIcon: 'lorc/checked-shield',
        subtitle: 'Landed 9 Parries (4 Perfect!)',
        compliment: 'Ice-cold reads — 9 enemy strikes shut down (4 Golden!)',
        greatestHitLabel: 'GOLDEN PARRIES',
        greatestHitValue: '4',
        greatestHitDetail: '9 total counters landed',
        keyStats: [
          { label: 'DAMAGE', value: '8.5K', accent: '#F5B800' },
          { label: 'PARRIES', value: '9 (4★)', accent: '#4ADE80' },
          { label: 'SETS', value: '24', accent: '#16AA98' },
        ],
        weapons: THREE_WEAPONS,
        totalDamage: 8500,
        damageSharePct: 20,
        sets: 24,
        suggestedEmoteId: 'counter_stance',
        suggestedEmotion: 'counter_parry',
      },
    ],
    greatestHitsTimeline: [
      {
        id: 'coop-hit-p1',
        memberId: 'p1',
        playerName: 'Nova',
        fighter: 'Orange Tabby',
        color: '#F5B800',
        headline: 'TOTAL CARNAGE',
        metricValue: '20.4K',
        detail: 'Nova · Powered by Solar Flare across 32 Sets',
        badgeIcon: 'lorc/fireball',
      },
    ],
  };
}

function makeSoloRecap(weapons: SummitWeaponBadge[] = ONE_WEAPON): SummitRecapBundle {
  return {
    won: true,
    isCoop: false,
    seed: 'DAILY 2026-12-06',
    ascent: 12,
    floorsCleared: 14,
    totalFloors: 14,
    totalCrewDamage: 18900,
    totalCrewSets: 44,
    totalDurationLabel: '4:52',
    headline: 'SUMMIT CHAMPION!',
    subheadline: 'Axolotl · 18.9K Total Damage · Ascent 12',
    crewTagline: 'Axolotl · 18.9K total damage · 44 Sets',
    ensembleWeapons: weapons,
    crew: [
      {
        id: 'local',
        playerName: 'Nathan',
        fighter: 'Axolotl',
        color: '#F5B800',
        isLocal: true,
        wardrobe: HAT_WARDROBE,
        title: 'ONE-TAP SURGEON',
        titleBadgeIcon: 'skoll/bullseye',
        subtitle: 'Dropped a 3.4K single-Set nuke',
        compliment: 'Vaporized Starfall Leviathan with a 3.4K single-Set detonation',
        greatestHitLabel: 'BIGGEST SINGLE HIT',
        greatestHitValue: '3.4K',
        greatestHitDetail: 'Prism Ray vs Starfall Leviathan (Fl 14)',
        keyStats: [
          { label: 'TOTAL DMG', value: '18.9K', accent: '#F5B800' },
          { label: 'BEST HIT', value: '3.4K', accent: '#F0483E' },
          { label: 'FASTEST SET', value: '1.18s', accent: '#38BDF8' },
        ],
        weapons,
        totalDamage: 18900,
        damageSharePct: 100,
        sets: 44,
        suggestedEmoteId: 'cool_shades_flex',
        suggestedEmotion: 'cool_shades',
      },
    ],
    greatestHitsTimeline: [
      {
        id: 'hit-peak-local',
        memberId: 'local',
        playerName: 'Nathan',
        fighter: 'Axolotl',
        color: '#F5B800',
        headline: 'MONSTER DETONATION',
        metricValue: '3.4K',
        detail: 'Prism Ray crushed Starfall Leviathan on Floor 14',
        badgeIcon: 'skoll/bullseye',
      },
      {
        id: 'hit-speed-local',
        memberId: 'local',
        playerName: 'Nathan',
        fighter: 'Axolotl',
        color: '#38BDF8',
        headline: 'LIGHTNING HANDS',
        metricValue: '1.18s',
        detail: 'Instant Set snap on Floor 9',
        badgeIcon: 'delapouite/speedometer',
      },
    ],
  };
}

describe('SummitHighlightReelModal', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockReducedMotion = false;
    mockAppActive = true;
    jest
      .spyOn(reelSoundtrackModule, 'createReelSoundtrackSession')
      .mockImplementation(() => {
        mockCreateReelSoundtrackSession();
        const real = realCreateReelSoundtrackSession();
        return {
          syncBeat: (input, opts) => {
            mockSessionSyncBeat(input, opts);
            real.syncBeat(input, opts);
          },
          setPaused: paused => {
            mockSessionSetPaused(paused);
            real.setPaused(paused);
          },
          prepareForVideoCapture: () => {
            mockSessionPrepareForVideoCapture();
            real.prepareForVideoCapture();
          },
          dispose: () => {
            mockSessionDispose();
            real.dispose();
          },
        };
      });
    mockIsOnDeviceVideoCaptureSupported.mockReturnValue(false);
    mockGetVideoCaptureCapability.mockResolvedValue({
      canRecordVideo: false,
      canCaptureDomPng: true,
      mimeType: null,
      reason: 'Video export requires Chrome or Edge Web.',
    });
    mockCaptureElementPngBlob.mockResolvedValue(new Blob(['png'], { type: 'image/png' }));
    mockShareImageBlob.mockResolvedValue({
      ok: true,
      channel: 'download',
      message: 'Saved nshapes-summit-card.png!',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('builds 3-act equal-badass beat sequences with zero MVP beat for both 3P Co-Op and Solo recaps', () => {
    const coopBeats = buildSummitReelBeats(makeCoopRecap());
    expect(coopBeats.map(b => b.kind)).toEqual([
      'cold_open',
      'member_spotlight',
      'member_spotlight',
      'member_spotlight',
      'finale',
    ]);
    expect(coopBeats.every(b => b.actNumber >= 1 && b.actNumber <= 3)).toBe(true);

    const soloBeats = buildSummitReelBeats(makeSoloRecap());
    expect(soloBeats.map(b => b.kind)).toEqual([
      'cold_open',
      'member_spotlight',
      'greatest_hit_spotlight',
      'finale',
    ]);
  });

  it('renders 3P Co-Op recap with ZERO MVP, personalized compliments, 6/1/3 weapon showcases, and equal All-Star Crew Finale', () => {
    const recap = makeCoopRecap();
    const onClose = jest.fn();

    const screen = render(
      <SummitHighlightReelModal visible recap={recap} onClose={onClose} />,
    );
    const { getByTestId, getByText, getAllByText, queryByTestId, queryByText } = screen;

    // Zero MVP jump button or text anywhere
    expect(queryByTestId('summit-reel-jump-mvp')).toBeNull();
    expect(queryByText(/\bMVP\b/i)).toBeNull();

    // Act 1: Cold Open renders ALL 3 crew avatars equally + crewTagline
    expect(getByTestId('summit-reel-act-cold-open')).toBeTruthy();
    expect(getByTestId('summit-reel-cold-crest')).toBeTruthy();
    expect(getByText('SUMMIT CONQUERED!')).toBeTruthy();
    expect(getByText(recap.crewTagline)).toBeTruthy();
    expect(getByText('TRIOEVO • STARFALL SUMMIT')).toBeTruthy();
    expect(mockFighterAvatar).toHaveBeenCalledWith(
      expect.objectContaining({
        character: 'Orange Tabby',
        closeup: 'full',
        loadoutOverride: HAT_WARDROBE,
      }),
    );

    // Act 2: Beat 1 -> Nova (6 weapons + personalized compliment)
    fireEvent.press(getByTestId('summit-reel-next'));
    expect(getByTestId('summit-reel-act-spotlight')).toBeTruthy();
    expect(getByText('BOSS MELTER')).toBeTruthy();
    expect(getByText(recap.crew[0].compliment)).toBeTruthy();
    expect(getByText('TOTAL CARNAGE')).toBeTruthy();
    expect(getByTestId('summit-reel-weapons')).toBeTruthy();
    for (let i = 0; i < 6; i++) {
      expect(getByTestId(`summit-reel-weapon-${i}`)).toBeTruthy();
    }
    expect(getByText('Blast Powder')).toBeTruthy();
    expect(getByText('Mirror Shard')).toBeTruthy();

    // Act 2: Beat 2 -> Kairo (1 weapon showcase + personalized compliment)
    fireEvent.press(getByTestId('summit-reel-tap-next'));
    expect(getByText('Kairo')).toBeTruthy();
    expect(getByText('CHAIN-REACTION MENACE')).toBeTruthy();
    expect(getByText(recap.crew[1].compliment)).toBeTruthy();
    expect(getAllByText('11×').length).toBeGreaterThanOrEqual(1);
    expect(getByTestId('summit-reel-weapon-0')).toBeTruthy();
    expect(queryByTestId('summit-reel-weapon-1')).toBeNull();
    expect(getByText('Snowball')).toBeTruthy();

    // Act 2: Beat 3 -> Mochi (3 weapons showcase + personalized compliment)
    fireEvent.press(getByTestId('summit-reel-next'));
    expect(getByText('Mochi')).toBeTruthy();
    expect(getByText('IRON AEGIS')).toBeTruthy();
    expect(getByText(recap.crew[2].compliment)).toBeTruthy();
    expect(getByText('GOLDEN PARRIES')).toBeTruthy();
    expect(getByTestId('summit-reel-weapon-0')).toBeTruthy();
    expect(getByTestId('summit-reel-weapon-1')).toBeTruthy();
    expect(getByTestId('summit-reel-weapon-2')).toBeTruthy();

    // Prev button steps back to Kairo
    fireEvent.press(getByTestId('summit-reel-prev'));
    expect(getByText('CHAIN-REACTION MENACE')).toBeTruthy();

    // Act 3: Jump to All-Star Crew Finale — equal sizes for all 3 heroes, title tags, Crew Damage Share bar, ZERO MVP!
    mockFighterAvatar.mockClear();
    fireEvent.press(getByTestId('summit-reel-jump-finale'));
    expect(getByTestId('summit-reel-act-finale')).toBeTruthy();
    expect(getByTestId('summit-reel-damage-share')).toBeTruthy();
    expect(getByTestId('fighter-rig-Orange Tabby')).toBeTruthy();
    expect(getByTestId('fighter-rig-Sly Fox')).toBeTruthy();
    expect(getByTestId('fighter-rig-Panda')).toBeTruthy();
    expect(getByText('BOSS MELTER')).toBeTruthy();
    expect(getByText('CHAIN-REACTION MENACE')).toBeTruthy();
    expect(getByText('IRON AEGIS')).toBeTruthy();
    expect(getByText('TRIOEVO • STARFALL SUMMIT')).toBeTruthy();
    expect(queryByText(/\bMVP\b/i)).toBeNull();

    // Equal stature: all 3 finale rigs share the exact same size
    const finaleSizes = mockFighterAvatar.mock.calls.map(c => (c[0] as { size?: number }).size);
    expect(finaleSizes).toHaveLength(3);
    expect(new Set(finaleSizes).size).toBe(1);

    // Non-halting audio cues fired ONCE via reelSoundtrack on Finale (NEVER sfx('victory') or band.finale()!)
    const storyClimaxCalls = mockBandCue.mock.calls.filter(c => c[0] === 'storyClimax');
    const starCalls = mockBandCue.mock.calls.filter(c => c[0] === 'star');
    expect(storyClimaxCalls).toHaveLength(1);
    expect(starCalls).toHaveLength(1);
    expect(starCalls[0]).toEqual(['star', { amount: 3, afterMs: 120 }]);
    expect(mockSfx).not.toHaveBeenCalledWith('victory');
    expect(mockBandFinale).not.toHaveBeenCalled();
  });

  it('renders Solo recap for both 1-weapon and 6-weapon builds including the dedicated Greatest Hit Spotlight beat', () => {
    const recap = makeSoloRecap(SIX_WEAPONS);
    const { getByTestId, getByText, queryByText } = render(
      <SummitHighlightReelModal visible recap={recap} onClose={jest.fn()} />,
    );

    expect(getByText('SUMMIT CHAMPION!')).toBeTruthy();
    expect(queryByText(/\bMVP\b/i)).toBeNull();

    // Beat 1: Solo Hero Spotlight with all 6 weapons + compliment
    fireEvent.press(getByTestId('summit-reel-next'));
    expect(getByTestId('summit-reel-act-spotlight')).toBeTruthy();
    expect(getByText('ONE-TAP SURGEON')).toBeTruthy();
    expect(getByText(recap.crew[0].compliment)).toBeTruthy();
    expect(getByText('BIGGEST SINGLE HIT')).toBeTruthy();
    for (let i = 0; i < 6; i++) {
      expect(getByTestId(`summit-reel-weapon-${i}`)).toBeTruthy();
    }

    // Beat 2: Dedicated Top Greatest Hit Spotlight from greatestHitsTimeline
    fireEvent.press(getByTestId('summit-reel-next'));
    expect(getByTestId('summit-reel-act-greatest-hit')).toBeTruthy();
    expect(getByText('MONSTER DETONATION')).toBeTruthy();
    expect(getByText('3.4K')).toBeTruthy();
    expect(getByText('Prism Ray crushed Starfall Leviathan on Floor 14')).toBeTruthy();
    expect(getByText('LIGHTNING HANDS')).toBeTruthy();
  });

  it('invokes onOpenGroupPhoto when pressing Take Crew Photo', () => {
    const onOpenGroupPhoto = jest.fn();
    const { getByTestId } = render(
      <SummitHighlightReelModal
        visible
        recap={makeCoopRecap()}
        onClose={jest.fn()}
        onOpenGroupPhoto={onOpenGroupPhoto}
      />,
    );

    fireEvent.press(getByTestId('summit-reel-open-photo'));
    expect(onOpenGroupPhoto).toHaveBeenCalledTimes(1);
  });

  it('captures a 1080x1920 PNG and shares it via captureElementPngBlob + shareImageBlob', async () => {
    const fakeBlob = new Blob(['fake-png-bytes'], { type: 'image/png' });
    mockCaptureElementPngBlob.mockResolvedValueOnce(fakeBlob);
    mockShareImageBlob.mockResolvedValueOnce({
      ok: true,
      channel: 'web_share_file',
      message: 'Shared photo!',
    });

    const { getByTestId, getByText } = render(
      <SummitHighlightReelModal visible recap={makeCoopRecap()} onClose={jest.fn()} />,
    );

    fireEvent.press(getByTestId('summit-reel-share-card'));

    await waitFor(() => {
      expect(mockCaptureElementPngBlob).toHaveBeenCalledWith(expect.anything(), 1080, 1920);
      expect(mockShareImageBlob).toHaveBeenCalledWith(
        fakeBlob,
        expect.objectContaining({
          title: expect.stringContaining('SUMMIT CONQUERED!'),
          text: expect.not.stringMatching(/\bmvp\b/i),
          fileName: expect.stringMatching(/\.png$/),
        }),
      );
    });
    expect(getByText('Shared photo!')).toBeTruthy();
  });

  it('records live stage video via startLiveElementVideoRecording + deliverVideoBlob on supported Web and degrades gracefully when unsupported', async () => {
    const originalOs = Platform.OS;

    // 1. Unsupported Web browser degrades cleanly without crashing
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    mockGetVideoCaptureCapability.mockResolvedValue({
      canRecordVideo: false,
      canCaptureDomPng: true,
      mimeType: null,
      reason: 'Browser does not support MediaRecorder video encoding.',
    });

    const { getByTestId, getByText, unmount } = render(
      <SummitHighlightReelModal visible recap={makeSoloRecap()} onClose={jest.fn()} />,
    );

    fireEvent.press(getByTestId('summit-reel-save-video'));
    await waitFor(() => {
      expect(getByText('Browser does not support MediaRecorder video encoding.')).toBeTruthy();
    });
    expect(mockStartLiveElementVideoRecording).not.toHaveBeenCalled();
    unmount();

    // 2. Supported Web browser records from Beat 0 through Finale and delivers video blob
    jest.useFakeTimers();
    const fakeVideoBlob = new Blob(['mp4'], { type: 'video/mp4' });
    const fakeHandle = {
      stopAndExport: jest.fn().mockResolvedValue({
        ok: true,
        supported: true,
        mimeType: 'video/mp4',
        framesCaptured: 72,
        blob: fakeVideoBlob,
        message: 'Recorded!',
      }),
      cancel: jest.fn(),
      getFrameCount: jest.fn(() => 72),
      refreshAssets: jest.fn(),
    };
    mockIsOnDeviceVideoCaptureSupported.mockReturnValue(true);
    mockGetVideoCaptureCapability.mockResolvedValue({
      canRecordVideo: true,
      canCaptureDomPng: true,
      mimeType: 'video/mp4',
    });
    mockStartLiveElementVideoRecording.mockReturnValue(fakeHandle);
    mockDeliverVideoBlob.mockResolvedValue({
      ok: true,
      supported: true,
      mimeType: 'video/mp4',
      channel: 'download',
      framesCaptured: 72,
      message: 'Saved nshapes-summit-reel.mp4!',
    });

    const rendered2 = render(
      <SummitHighlightReelModal visible recap={makeSoloRecap()} onClose={jest.fn()} />,
    );

    await act(async () => {
      fireEvent.press(rendered2.getByTestId('summit-reel-save-video'));
      await Promise.resolve();
    });

    expect(mockStartLiveElementVideoRecording).toHaveBeenCalledWith(
      expect.objectContaining({
        width: 720,
        height: 1280,
        skipDelivery: true,
      }),
    );

    // Advance cleanly through all 4 Solo beats (2000 + 3200 + 3200 + 1500 Finale hold)
    for (const ms of [2100, 3300, 3300, 1600]) {
      await act(async () => {
        jest.advanceTimersByTime(ms);
        await Promise.resolve();
      });
    }

    expect(fakeHandle.stopAndExport).toHaveBeenCalledTimes(1);
    expect(mockDeliverVideoBlob).toHaveBeenCalledWith(
      fakeVideoBlob,
      'video/mp4',
      expect.stringContaining('trioevo-summit-reel-'),
      72,
    );

    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('respects reducedMotion: disables avatar idle animations across beats', () => {
    mockReducedMotion = true;
    const recap = makeCoopRecap();

    const { getByTestId, queryByText } = render(
      <SummitHighlightReelModal visible recap={recap} onClose={jest.fn()} />,
    );

    // Jump directly to All-Star Crew Finale cleanly with zero MVP text
    fireEvent.press(getByTestId('summit-reel-jump-finale'));
    expect(getByTestId('summit-reel-act-finale')).toBeTruthy();
    expect(queryByText(/\bMVP\b/i)).toBeNull();

    // Every mounted FighterAvatar receives animate={false}
    expect(mockFighterAvatar).toHaveBeenCalled();
    for (const call of mockFighterAvatar.mock.calls) {
      expect(call[0]).toEqual(expect.objectContaining({ animate: false }));
    }
  });

  it('wires reelSoundtrack across cold_open, 6-weapon & 1-weapon hero spotlights, Solo greatest_hit, crew_finale, and replay with zero cue double-firing', () => {
    const recap = makeCoopRecap();
    const { getByTestId, getByText, unmount } = render(
      <SummitHighlightReelModal visible recap={recap} onClose={jest.fn()} />,
    );

    const expectedSix = SIX_WEAPONS.map(w =>
      w.evolutionId
        ? { id: w.id, level: w.level, evolutionId: w.evolutionId }
        : { id: w.id, level: w.level },
    );
    const expectedOne = ONE_WEAPON.map(w => ({ id: w.id, level: w.level }));
    const expectedThree = THREE_WEAPONS.map(w =>
      w.evolutionId
        ? { id: w.id, level: w.level, evolutionId: w.evolutionId }
        : { id: w.id, level: w.level },
    );

    // 1. Opening starts session and syncs cold_open with ensembleWeapons
    expect(mockCreateReelSoundtrackSession).toHaveBeenCalledTimes(1);
    expect(mockSessionSyncBeat).toHaveBeenCalledTimes(1);
    expect(mockSessionSyncBeat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'cold_open',
        won: true,
        weapons: expectedSix,
        ensembleWeapons: expectedSix,
        paused: false,
      }),
      { triggerStings: true },
    );
    expect(getByTestId('summit-reel-soundtrack-pill')).toBeTruthy();
    expect(getByText('♫ 6 INSTRUMENTS LIVE')).toBeTruthy();

    // 2. Beat 1: 6-weapon hero spotlight (Nova / Orange Tabby)
    mockFighterCall.mockClear();
    fireEvent.press(getByTestId('summit-reel-next'));
    expect(mockSessionSyncBeat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'member_spotlight',
        won: true,
        fighter: 'Orange Tabby',
        weapons: expectedSix,
        ensembleWeapons: expectedSix,
        spotlightIndex: 0,
        spotlightTotal: 3,
      }),
      { triggerStings: true },
    );
    expect(getByText('♫ 6 INSTRUMENTS LIVE')).toBeTruthy();
    // Fighter cheer fired ONCE by reelSoundtrack, NOT double-fired by modal
    expect(mockFighterCall).toHaveBeenCalledTimes(1);
    expect(mockFighterCall).toHaveBeenCalledWith('Orange Tabby', 'cheer', { bypassCooldown: true });

    // 3. Beat 2: 1-weapon hero spotlight (Kairo / Sly Fox)
    mockFighterCall.mockClear();
    fireEvent.press(getByTestId('summit-reel-next'));
    expect(mockSessionSyncBeat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'member_spotlight',
        won: true,
        fighter: 'Sly Fox',
        weapons: expectedOne,
        ensembleWeapons: expectedSix,
        spotlightIndex: 1,
        spotlightTotal: 3,
      }),
      { triggerStings: true },
    );
    expect(getByText('♫ 1 INSTRUMENT LIVE')).toBeTruthy();
    expect(mockFighterCall).toHaveBeenCalledTimes(1);
    expect(mockFighterCall).toHaveBeenCalledWith('Sly Fox', 'cheer', { bypassCooldown: true });

    // 4. Beat 3: 3-weapon hero spotlight (Mochi / Panda)
    fireEvent.press(getByTestId('summit-reel-next'));
    expect(mockSessionSyncBeat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'member_spotlight',
        won: true,
        fighter: 'Panda',
        weapons: expectedThree,
        ensembleWeapons: expectedSix,
        spotlightIndex: 2,
        spotlightTotal: 3,
      }),
      { triggerStings: true },
    );
    expect(getByText('♫ 3 INSTRUMENTS LIVE')).toBeTruthy();

    // 5. Finale -> crew_finale with ensembleWeapons, single storyClimax/star cue, never victory/finale
    mockBandCue.mockClear();
    fireEvent.press(getByTestId('summit-reel-jump-finale'));
    expect(mockSessionSyncBeat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'crew_finale',
        won: true,
        weapons: expectedSix,
        ensembleWeapons: expectedSix,
      }),
      { triggerStings: true },
    );
    expect(getByText('♫ 6 INSTRUMENTS LIVE')).toBeTruthy();
    expect(mockBandCue.mock.calls.filter(c => c[0] === 'storyClimax')).toHaveLength(1);
    expect(mockBandCue.mock.calls.filter(c => c[0] === 'star')).toHaveLength(1);
    expect(mockSfx).not.toHaveBeenCalledWith('victory');
    expect(mockBandFinale).not.toHaveBeenCalled();

    // 6. Replay restarts cold_open cleanly
    const callsBeforeReplay = mockSessionSyncBeat.mock.calls.length;
    fireEvent.press(getByTestId('summit-reel-replay'));
    expect(mockSessionSyncBeat.mock.calls.length).toBe(callsBeforeReplay + 1);
    expect(mockSessionSyncBeat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'cold_open',
        weapons: expectedSix,
        ensembleWeapons: expectedSix,
      }),
      { triggerStings: true },
    );

    unmount();

    // 7. Solo recap maps greatest_hit_spotlight -> kind: 'greatest_hit' with hero's exact weapons
    mockSessionSyncBeat.mockClear();
    const soloScreen = render(
      <SummitHighlightReelModal visible recap={makeSoloRecap(ONE_WEAPON)} onClose={jest.fn()} />,
    );
    fireEvent.press(soloScreen.getByTestId('summit-reel-next')); // member_spotlight
    fireEvent.press(soloScreen.getByTestId('summit-reel-next')); // greatest_hit_spotlight
    expect(mockSessionSyncBeat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'greatest_hit',
        won: true,
        fighter: 'Axolotl',
        weapons: expectedOne,
        ensembleWeapons: expectedOne,
      }),
      { triggerStings: true },
    );
    soloScreen.unmount();
  });

  it('calls setPaused(true) on pause & backgrounding, and setPaused(false) on resume without re-firing syncBeat', () => {
    const recap = makeCoopRecap();
    const { getByTestId, rerender } = render(
      <SummitHighlightReelModal visible recap={recap} onClose={jest.fn()} />,
    );

    expect(mockSessionSyncBeat).toHaveBeenCalledTimes(1);
    expect(mockSessionSetPaused).not.toHaveBeenCalled();

    // Pause playback
    fireEvent.press(getByTestId('summit-reel-play-pause'));
    expect(mockSessionSetPaused).toHaveBeenCalledTimes(1);
    expect(mockSessionSetPaused).toHaveBeenLastCalledWith(true);
    expect(mockSessionSyncBeat).toHaveBeenCalledTimes(1);

    // Resume playback
    fireEvent.press(getByTestId('summit-reel-play-pause'));
    expect(mockSessionSetPaused).toHaveBeenCalledTimes(2);
    expect(mockSessionSetPaused).toHaveBeenLastCalledWith(false);
    expect(mockSessionSyncBeat).toHaveBeenCalledTimes(1);

    // App backgrounding pauses soundtrack cleanly, foregrounding resumes
    mockAppActive = false;
    rerender(<SummitHighlightReelModal visible recap={recap} onClose={jest.fn()} />);
    expect(mockSessionSetPaused).toHaveBeenLastCalledWith(true);

    mockAppActive = true;
    rerender(<SummitHighlightReelModal visible recap={recap} onClose={jest.fn()} />);
    expect(mockSessionSetPaused).toHaveBeenLastCalledWith(false);
  });

  it('toggles sound mute cleanly without stopping visual playback and silences subsequent stings until unmuted', () => {
    jest.useFakeTimers();
    const recap = makeCoopRecap();
    const { getByTestId, queryByTestId, getByText } = render(
      <SummitHighlightReelModal visible recap={recap} onClose={jest.fn()} />,
    );

    // Sound starts live
    expect(getByTestId('summit-reel-soundtrack-pill')).toBeTruthy();
    expect(getByText('♫ 6 INSTRUMENTS LIVE')).toBeTruthy();

    // Toggle sound mute ON
    mockBandHalt.mockClear();
    mockSfx.mockClear();
    fireEvent.press(getByTestId('summit-reel-sound-toggle'));
    expect(mockSessionSetPaused).toHaveBeenLastCalledWith(true);
    expect(mockBandHalt).toHaveBeenCalled();
    expect(queryByTestId('summit-reel-soundtrack-pill')).toBeNull();

    // Visual playback continues auto-advancing to Beat 1 while muted, with triggerStings: false and no whoosh SFX
    act(() => {
      jest.advanceTimersByTime(2100);
    });
    expect(getByTestId('summit-reel-act-spotlight')).toBeTruthy();
    expect(mockSessionSyncBeat).toHaveBeenLastCalledWith(
      expect.objectContaining({
        kind: 'member_spotlight',
        fighter: 'Orange Tabby',
        paused: true,
      }),
      { triggerStings: false },
    );
    expect(mockSfx).not.toHaveBeenCalledWith('whoosh');

    // Toggle sound mute OFF (unmute) -> resumes soundtrack and restores live badge
    fireEvent.press(getByTestId('summit-reel-sound-toggle'));
    expect(mockSessionSetPaused).toHaveBeenLastCalledWith(false);
    expect(getByTestId('summit-reel-soundtrack-pill')).toBeTruthy();
    expect(getByText('♫ 6 INSTRUMENTS LIVE')).toBeTruthy();
  });

  it('calls prepareForVideoCapture() before startLiveElementVideoRecording when tapping Save Video', async () => {
    const originalOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });

    const callOrder: string[] = [];
    mockSessionPrepareForVideoCapture.mockImplementation(() => {
      callOrder.push('prepareForVideoCapture');
    });
    mockIsOnDeviceVideoCaptureSupported.mockReturnValue(true);
    mockGetVideoCaptureCapability.mockResolvedValue({
      canRecordVideo: true,
      canCaptureDomPng: true,
      mimeType: 'video/mp4',
    });
    mockStartLiveElementVideoRecording.mockImplementation(() => {
      callOrder.push('startLiveElementVideoRecording');
      return {
        stopAndExport: jest.fn().mockResolvedValue({ ok: true, supported: true }),
        cancel: jest.fn(),
        getFrameCount: jest.fn(() => 0),
        refreshAssets: jest.fn(),
      };
    });

    const { getByTestId, unmount } = render(
      <SummitHighlightReelModal visible recap={makeCoopRecap()} onClose={jest.fn()} />,
    );

    await act(async () => {
      fireEvent.press(getByTestId('summit-reel-save-video'));
      await Promise.resolve();
    });

    expect(mockSessionPrepareForVideoCapture).toHaveBeenCalledTimes(1);
    expect(mockStartLiveElementVideoRecording).toHaveBeenCalledTimes(1);
    expect(callOrder).toEqual(['prepareForVideoCapture', 'startLiveElementVideoRecording']);

    unmount();
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
  });

  it('disposes the soundtrack session cleanly on visible=false, close press, and unmount without leaks', () => {
    const recap = makeCoopRecap();

    // 1. Closing via visible=false disposes once
    const onClose1 = jest.fn();
    const screen1 = render(
      <SummitHighlightReelModal visible recap={recap} onClose={onClose1} />,
    );
    expect(mockSessionDispose).not.toHaveBeenCalled();

    screen1.rerender(
      <SummitHighlightReelModal visible={false} recap={recap} onClose={onClose1} />,
    );
    expect(mockSessionDispose).toHaveBeenCalledTimes(1);
    screen1.unmount();
    expect(mockSessionDispose).toHaveBeenCalledTimes(1);

    // 2. Pressing close button + unmounting disposes cleanly without double-dispose
    mockSessionDispose.mockClear();
    const onClose2 = jest.fn();
    const screen2 = render(
      <SummitHighlightReelModal visible recap={recap} onClose={onClose2} />,
    );
    fireEvent.press(screen2.getByTestId('summit-reel-close'));
    expect(onClose2).toHaveBeenCalledTimes(1);
    expect(mockSessionDispose).toHaveBeenCalledTimes(1);
    screen2.unmount();
    expect(mockSessionDispose).toHaveBeenCalledTimes(1);

    // 3. Direct unmount while visible disposes once
    mockSessionDispose.mockClear();
    const screen3 = render(
      <SummitHighlightReelModal visible recap={recap} onClose={jest.fn()} />,
    );
    screen3.unmount();
    expect(mockSessionDispose).toHaveBeenCalledTimes(1);
  });

  it('builds 10 beats (cold_open + 8 spotlights + finale) and renders all 8 heroes in Act 1 and Act 3 for 8P Co-Op', () => {
    const base = makeCoopRecap();
    const extraFighters = ['Emperor Penguin', 'Corgi', 'Axolotl', 'Cairn Turtle', 'Ember Tiger'] as const;
    const extraColors = ['#8B5CF6', '#F97316', '#38BDF8', '#84CC16', '#EF4444'] as const;
    const extraCrew = extraFighters.map((fighter, idx) => ({
      ...base.crew[idx % base.crew.length],
      id: `p${idx + 4}`,
      playerName: `Raider${idx + 4}`,
      fighter,
      color: extraColors[idx],
      isLocal: false,
      title: `STAR HERO ${idx + 4}`,
      damageSharePct: 10,
    }));
    const raidRecap: SummitRecapBundle = {
      ...base,
      crew: [...base.crew, ...extraCrew],
    };

    const beats = buildSummitReelBeats(raidRecap);
    expect(beats).toHaveLength(10);
    expect(beats[0].kind).toBe('cold_open');
    expect(beats.slice(1, 9).every(b => b.kind === 'member_spotlight')).toBe(true);
    expect(beats[9].kind).toBe('finale');

    const { getByTestId, getByText } = render(
      <SummitHighlightReelModal visible recap={raidRecap} onClose={jest.fn()} />,
    );
    expect(getByTestId('summit-reel-act-cold-open')).toBeTruthy();
    expect(getByText('Raider8')).toBeTruthy();

    fireEvent.press(getByTestId('summit-reel-jump-finale'));
    expect(getByTestId('summit-reel-act-finale')).toBeTruthy();
    expect(getByText('STAR HERO 5')).toBeTruthy();
    expect(getByText('Raider8 10%')).toBeTruthy();
  });
});
