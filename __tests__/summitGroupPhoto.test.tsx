/**
 * Starfall Summit Commemorative Group Photo Studio tests (`SummitGroupPhotoModal`).
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { WardrobeLoadout } from '@/rig/types';
import {
  GROUP_PHOTO_BACKDROPS,
  GROUP_PHOTO_POSES,
  GROUP_PHOTO_SQUAD_PRESETS,
  type SummitCrewMemberRecap,
  type SummitRecapBundle,
} from '@/spire/engine/summitRecap';
import { SummitGroupPhotoModal } from '@/spire/components/SummitGroupPhotoModal';

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

interface CapturedFighterAvatarProps {
  character?: string;
  size?: number;
  loadoutOverride?: WardrobeLoadout | null;
  closeup?: 'full' | 'face';
  emote?: { id: string } | null;
  emotePlayId?: number;
  emotion?: string | null;
  animate?: boolean;
  testID?: string;
}

const mockFighterAvatarCalls: CapturedFighterAvatarProps[] = [];

jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: (props: CapturedFighterAvatarProps) => {
      mockFighterAvatarCalls.push(props);
      return (
        <RNText testID={props.testID}>
          {`${props.character}|${props.emote?.id ?? 'none'}|${props.emotion ?? 'none'}|${props.emotePlayId ?? 0}`}
        </RNText>
      );
    },
  };
});

const mockCaptureElementPngBlob = jest.fn();
jest.mock('@/social/videoCapture', () => ({
  captureElementPngBlob: (...args: unknown[]) => mockCaptureElementPngBlob(...args),
}));

const mockShareImageBlob = jest.fn();
jest.mock('@/social/share', () => ({
  shareImageBlob: (...args: unknown[]) => mockShareImageBlob(...args),
}));

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
}));

jest.mock('@/audio/chip', () => ({
  chip: {
    now: 0,
    ensure: jest.fn(() => true),
    noise: jest.fn(),
    tone: jest.fn(),
  },
}));

function makeMember(overrides: Partial<SummitCrewMemberRecap> = {}): SummitCrewMemberRecap {
  return {
    id: 'p1',
    playerName: 'Nathan',
    fighter: 'Orange Tabby',
    color: '#F5B800',
    isLocal: true,
    wardrobe: {
      hat: 'hat_crown',
      outfit: 'outfit_cape_hero',
      prop: 'prop_star_wand',
    } as WardrobeLoadout,
    title: 'BOSS MELTER',
    titleBadgeIcon: 'lorc/fireball',
    subtitle: 'Unleashed 2.4K total summit damage',
    compliment: 'Melted bosses for 2.4K total carnage with Blast Powder',
    greatestHitLabel: 'TOTAL CARNAGE',
    greatestHitValue: '2.4K',
    greatestHitDetail: 'Powered by Blast Powder across 28 Sets',
    keyStats: [
      { label: 'Damage', value: '2.4K' },
      { label: 'Sets', value: '28' },
    ],
    weapons: [
      { id: 'blast-powder', name: 'Blast Powder', icon: 'lorc/fireball', level: 4 },
    ],
    totalDamage: 2400,
    damageSharePct: 100,
    sets: 28,
    suggestedEmoteId: 'muscle_flex',
    suggestedEmotion: 'fired_up',
    ...overrides,
  };
}

function makeSoloRecap(overrides: Partial<SummitRecapBundle> = {}): SummitRecapBundle {
  const hero = makeMember();
  return {
    won: true,
    isCoop: false,
    seed: 'SOLO77',
    ascent: 4,
    floorsCleared: 10,
    totalFloors: 10,
    totalCrewDamage: 2400,
    totalCrewSets: 28,
    totalDurationLabel: '2:45',
    headline: 'SUMMIT SHATTERED!',
    subheadline: 'Orange Tabby conquered Ascension 4.',
    crewTagline: 'Orange Tabby · 2.4K total damage · 28 Sets',
    ensembleWeapons: hero.weapons,
    crew: [hero],
    greatestHitsTimeline: [],
    ...overrides,
  };
}

function makeCoop3Recap(): SummitRecapBundle {
  const m1 = makeMember({
    id: 'p1',
    playerName: 'Nathan',
    fighter: 'Orange Tabby',
    color: '#F5B800',
    isLocal: true,
    wardrobe: { hat: 'hat_golden_crown', cape: 'cape_royal' } as WardrobeLoadout,
    title: 'BOSS MELTER',
    titleBadgeIcon: 'lorc/fireball',
    greatestHitValue: '4.2K',
    suggestedEmoteId: 'muscle_flex',
    suggestedEmotion: 'fired_up',
  });
  const m2 = makeMember({
    id: 'p2',
    playerName: 'Maya',
    fighter: 'Sly Fox',
    color: '#16AA98',
    isLocal: false,
    wardrobe: { eyewear: 'eyewear_cool_shades', outfit: 'outfit_ninja' } as WardrobeLoadout,
    title: 'LIGHTNING HANDS',
    titleBadgeIcon: 'delapouite/speedometer',
    compliment: 'Blink-and-you-miss-it 1.18s sets all climb',
    greatestHitValue: '1.18s',
    suggestedEmoteId: 'happy_zoomies_spin',
    suggestedEmotion: 'ecstatic_joy',
    totalDamage: 2900,
    damageSharePct: 33,
  });
  const m3 = makeMember({
    id: 'p3',
    playerName: 'Leo',
    fighter: 'Panda',
    color: '#EC4899',
    isLocal: false,
    wardrobe: { hat: 'hat_beret', prop: 'prop_bamboo' } as WardrobeLoadout,
    title: 'IRON AEGIS',
    titleBadgeIcon: 'lorc/checked-shield',
    compliment: 'Ice-cold reads — 12 enemy strikes shut down',
    greatestHitValue: '12',
    suggestedEmoteId: 'counter_stance',
    suggestedEmotion: 'counter_parry',
    totalDamage: 1800,
    damageSharePct: 20,
  });

  return {
    won: true,
    isCoop: true,
    seed: 'CREW99',
    ascent: 7,
    floorsCleared: 10,
    totalFloors: 10,
    totalCrewDamage: 8900,
    totalCrewSets: 74,
    totalDurationLabel: '3:18',
    headline: 'SQUAD CONQUERED THE SUMMIT!',
    subheadline: '3P Co-Op Cleared Ascension 7',
    crewTagline: '3 heroes · 8.9K combined damage · 74 Sets',
    ensembleWeapons: m1.weapons,
    crew: [m1, m2, m3],
    greatestHitsTimeline: [],
  };
}

function latestPropsFor(testID: string): CapturedFighterAvatarProps | undefined {
  for (let i = mockFighterAvatarCalls.length - 1; i >= 0; i--) {
    if (mockFighterAvatarCalls[i].testID === testID) {
      return mockFighterAvatarCalls[i];
    }
  }
  return undefined;
}

describe('SummitGroupPhotoModal', () => {
  beforeEach(() => {
    mockFighterAvatarCalls.length = 0;
    mockCaptureElementPngBlob.mockReset();
    mockShareImageBlob.mockReset();
  });

  it('returns null when visible is false', () => {
    const { queryByTestId } = render(
      <SummitGroupPhotoModal visible={false} recap={makeSoloRecap()} onClose={jest.fn()} />,
    );
    expect(queryByTestId('summit-group-photo-modal')).toBeNull();
  });

  it('renders 1P solo studio stage with outfit, badass title, commemorative framing, and ZERO MVP badge', () => {
    const recap = makeSoloRecap();
    const { getByText, getByTestId, queryByTestId, queryByText } = render(
      <SummitGroupPhotoModal visible recap={recap} onClose={jest.fn()} />,
    );

    expect(getByTestId('summit-photo-stage')).toBeTruthy();
    expect(getByText('SUMMIT SHATTERED!')).toBeTruthy();
    expect(getByText('ASCENT 4 · FL 10/10')).toBeTruthy();
    expect(getByText('Nathan')).toBeTruthy();
    expect(getByText('BOSS MELTER')).toBeTruthy();
    expect(getByText('2.4K')).toBeTruthy();
    expect(getByText('TRIOEVO • STARFALL SUMMIT')).toBeTruthy();
    expect(queryByTestId('summit-photo-mvp-badge')).toBeNull();
    expect(queryByText(/\bMVP\b/i)).toBeNull();
    // No Highlight Reel button when onBackToReel is omitted
    expect(queryByTestId('summit-photo-back-to-reel')).toBeNull();

    const rigProps = latestPropsFor('summit-photo-rig-p1');
    expect(rigProps?.character).toBe('Orange Tabby');
    expect(rigProps?.closeup).toBe('full');
    expect(rigProps?.loadoutOverride).toEqual(recap.crew[0].wardrobe);
    expect(rigProps?.emote?.id).toBe('muscle_flex');
    expect(rigProps?.emotion).toBe('fired_up');
  });

  it('renders 3P Co-Op crew with equal badass studio stature, equipped outfits, unique titles, and ZERO MVP badges', () => {
    const recap = makeCoop3Recap();
    const { getByText, getByTestId, queryByTestId, queryByText } = render(
      <SummitGroupPhotoModal visible recap={recap} onClose={jest.fn()} />,
    );

    expect(getByText('SQUAD CONQUERED THE SUMMIT!')).toBeTruthy();
    expect(getByText('BOSS MELTER')).toBeTruthy();
    expect(getByText('LIGHTNING HANDS')).toBeTruthy();
    expect(getByText('IRON AEGIS')).toBeTruthy();
    expect(getByText('4.2K')).toBeTruthy();
    expect(getByText('1.18s')).toBeTruthy();
    expect(getByText('12')).toBeTruthy();
    // Zero MVP badges or text anywhere
    expect(queryByTestId('summit-photo-mvp-badge')).toBeNull();
    expect(queryByText(/\bMVP\b/i)).toBeNull();

    // Every teammate keeps their synced wardrobe loadout AND identical avatar size (equal stature!)
    const p1 = latestPropsFor('summit-photo-rig-p1');
    const p2 = latestPropsFor('summit-photo-rig-p2');
    const p3 = latestPropsFor('summit-photo-rig-p3');
    expect(p1?.loadoutOverride).toEqual(recap.crew[0].wardrobe);
    expect(p2?.loadoutOverride).toEqual(recap.crew[1].wardrobe);
    expect(p3?.loadoutOverride).toEqual(recap.crew[2].wardrobe);
    expect(p1?.size).toBe(p2?.size);
    expect(p2?.size).toBe(p3?.size);

    // Crew selector pills exist for all 3 members
    expect(getByTestId('summit-photo-select-p1')).toBeTruthy();
    expect(getByTestId('summit-photo-select-p2')).toBeTruthy();
    expect(getByTestId('summit-photo-select-p3')).toBeTruthy();
  });

  it('renders 4P Co-Op squad in balanced 2x2 equal-stature formation without dropping members', () => {
    const base = makeCoop3Recap();
    const m4 = makeMember({
      id: 'p4',
      playerName: 'Sam',
      fighter: 'Corgi',
      color: '#8B5CF6',
      isLocal: false,
      wardrobe: { hat: 'hat_party' } as WardrobeLoadout,
      title: 'CLUTCH SAVIOR',
      titleBadgeIcon: 'lorc/shining-heart',
      greatestHitValue: '4',
      suggestedEmoteId: 'hero_bow',
      suggestedEmotion: 'victory_proud',
    });
    const recap: SummitRecapBundle = {
      ...base,
      crew: [...base.crew, m4],
    };

    const { getByText, getByTestId, queryByText } = render(
      <SummitGroupPhotoModal visible recap={recap} onClose={jest.fn()} />,
    );

    expect(getByText('CLUTCH SAVIOR')).toBeTruthy();
    expect(queryByText(/\bMVP\b/i)).toBeNull();
    expect(getByTestId('summit-photo-rig-p1')).toBeTruthy();
    expect(getByTestId('summit-photo-rig-p2')).toBeTruthy();
    expect(getByTestId('summit-photo-rig-p3')).toBeTruthy();
    expect(getByTestId('summit-photo-rig-p4')).toBeTruthy();
    expect(latestPropsFor('summit-photo-rig-p4')?.loadoutOverride).toEqual(m4.wardrobe);
    // All 4 heroes stand at identical size in the 2×2 studio lineup
    const quadSizes = ['p1', 'p2', 'p3', 'p4'].map(id => latestPropsFor(`summit-photo-rig-${id}`)?.size);
    expect(new Set(quadSizes).size).toBe(1);
  });

  it('renders 8P Co-Op raid in balanced 4+4 equal-stature formation with all 8 rigs, outfits, and selector pills', () => {
    const base = makeCoop3Recap();
    const extraFighters = ['Corgi', 'Axolotl', 'Cairn Turtle', 'Ember Tiger', 'Emperor Penguin'] as const;
    const extraTitles = ['CLUTCH SAVIOR', 'RAINBOW ARCHITECT', 'STEEL BULWARK', 'SPEED DEMON', 'FLAWLESS ACE'] as const;
    const extraColors = ['#8B5CF6', '#F97316', '#38BDF8', '#84CC16', '#EF4444'] as const;
    const extras = extraFighters.map((fighter, i) =>
      makeMember({
        id: `p${i + 4}`,
        playerName: `Ally${i + 4}`,
        fighter,
        color: extraColors[i],
        isLocal: false,
        wardrobe: { hat: `hat_${i + 4}` } as WardrobeLoadout,
        title: extraTitles[i],
        titleBadgeIcon: 'lorc/shining-heart',
        greatestHitValue: `${i + 4}K`,
        suggestedEmoteId: 'hero_bow',
        suggestedEmotion: 'victory_proud',
      }),
    );
    const recap: SummitRecapBundle = {
      ...base,
      crew: [...base.crew, ...extras],
    };

    const { getByText, getByTestId, queryByText } = render(
      <SummitGroupPhotoModal visible recap={recap} onClose={jest.fn()} />,
    );

    expect(getByText('FLAWLESS ACE')).toBeTruthy();
    expect(queryByText(/\bMVP\b/i)).toBeNull();
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    for (const id of ids) {
      expect(getByTestId(`summit-photo-rig-${id}`)).toBeTruthy();
      expect(getByTestId(`summit-photo-select-${id}`)).toBeTruthy();
    }
    expect(latestPropsFor('summit-photo-rig-p8')?.loadoutOverride).toEqual(extras[4].wardrobe);
    const raidSizes = ids.map(id => latestPropsFor(`summit-photo-rig-${id}`)?.size);
    expect(new Set(raidSizes).size).toBe(1);
  });

  it('selects a fighter and updates only their pose, emotePlayId, and mirror flip', () => {
    const recap = makeCoop3Recap();
    const { getByTestId, getByText } = render(
      <SummitGroupPhotoModal visible recap={recap} onClose={jest.fn()} />,
    );

    // Tap Maya on stage to focus her
    fireEvent.press(getByTestId('summit-photo-member-p2'));
    expect(getByText('POSING: MAYA')).toBeTruthy();

    const p1Before = latestPropsFor('summit-photo-rig-p1');
    const p2Before = latestPropsFor('summit-photo-rig-p2');

    // Pick "Cool Flex" pose for Maya
    const coolPose = GROUP_PHOTO_POSES.find(p => p.id === 'cool_flex')!;
    fireEvent.press(getByTestId(`summit-photo-pose-${coolPose.id}`));

    const p1After = latestPropsFor('summit-photo-rig-p1');
    const p2After = latestPropsFor('summit-photo-rig-p2');

    // Maya updated & re-triggered emotePlayId; Nathan stayed untouched
    expect(p2After?.emote?.id).toBe(coolPose.emoteId);
    expect(p2After?.emotion).toBe(coolPose.emotion);
    expect(p2After?.emotePlayId).toBe((p2Before?.emotePlayId ?? 0) + 1);
    expect(p1After?.emote?.id).toBe(p1Before?.emote?.id);
    expect(p1After?.emotePlayId).toBe(p1Before?.emotePlayId);

    // Toggle Flip on Maya
    fireEvent.press(getByTestId('summit-photo-flip'));
    const p2Flipped = latestPropsFor('summit-photo-rig-p2');
    expect(p2Flipped?.emotePlayId).toBe((p2After?.emotePlayId ?? 0) + 1);
  });

  it('choreographs the entire crew at once when applying a Squad Preset and supports Randomize', () => {
    const recap = makeCoop3Recap();
    const { getByTestId } = render(
      <SummitGroupPhotoModal visible recap={recap} onClose={jest.fn()} />,
    );

    const preset = GROUP_PHOTO_SQUAD_PRESETS.find(p => p.id === 'chaotic_spin')!;
    const p1Before = latestPropsFor('summit-photo-rig-p1')?.emotePlayId ?? 0;
    const p2Before = latestPropsFor('summit-photo-rig-p2')?.emotePlayId ?? 0;
    const p3Before = latestPropsFor('summit-photo-rig-p3')?.emotePlayId ?? 0;

    fireEvent.press(getByTestId(`summit-photo-preset-${preset.id}`));

    const expectedPose0 = GROUP_PHOTO_POSES.find(p => p.id === preset.memberPoses[0])!;
    const expectedPose1 = GROUP_PHOTO_POSES.find(p => p.id === preset.memberPoses[1])!;
    const expectedPose2 = GROUP_PHOTO_POSES.find(p => p.id === preset.memberPoses[2])!;

    expect(latestPropsFor('summit-photo-rig-p1')?.emote?.id).toBe(expectedPose0.emoteId);
    expect(latestPropsFor('summit-photo-rig-p2')?.emote?.id).toBe(expectedPose1.emoteId);
    expect(latestPropsFor('summit-photo-rig-p3')?.emote?.id).toBe(expectedPose2.emoteId);
    expect(latestPropsFor('summit-photo-rig-p1')?.emotePlayId).toBe(p1Before + 1);
    expect(latestPropsFor('summit-photo-rig-p2')?.emotePlayId).toBe(p2Before + 1);
    expect(latestPropsFor('summit-photo-rig-p3')?.emotePlayId).toBe(p3Before + 1);

    // Randomize increments every crew member's emotePlayId again
    fireEvent.press(getByTestId('summit-photo-randomize'));
    expect(latestPropsFor('summit-photo-rig-p1')?.emotePlayId).toBe(p1Before + 2);
    expect(latestPropsFor('summit-photo-rig-p2')?.emotePlayId).toBe(p2Before + 2);
    expect(latestPropsFor('summit-photo-rig-p3')?.emotePlayId).toBe(p3Before + 2);
  });

  it('switches cleanly between all 4 selectable backdrops', () => {
    const recap = makeSoloRecap();
    const { getByTestId } = render(
      <SummitGroupPhotoModal visible recap={recap} onClose={jest.fn()} />,
    );

    for (const bg of GROUP_PHOTO_BACKDROPS) {
      const btn = getByTestId(`summit-photo-backdrop-${bg.id}`);
      fireEvent.press(btn);
      expect(btn.props.accessibilityState?.selected).toBe(true);
      const stage = getByTestId('summit-photo-stage');
      const flatStyle = Array.isArray(stage.props.style)
        ? Object.assign({}, ...stage.props.style)
        : stage.props.style;
      expect(flatStyle.backgroundColor).toBe(bg.bgColors[0]);
    }
  });

  it('snaps a 1080x1350 PNG via captureElementPngBlob, shares via shareImageBlob, saves PNG, and retakes', async () => {
    const fakeBlob = new Blob(['fake-png-bytes'], { type: 'image/png' });
    mockCaptureElementPngBlob.mockResolvedValue(fakeBlob);
    mockShareImageBlob.mockResolvedValue({
      ok: true,
      channel: 'web_share_file',
      message: 'Shared photo!',
    });

    const recap = makeCoop3Recap();
    const { getByTestId, queryByTestId, getByText } = render(
      <SummitGroupPhotoModal visible recap={recap} onClose={jest.fn()} />,
    );

    // Selection ring is visible before snapping
    expect(getByTestId('summit-photo-selection-ring')).toBeTruthy();

    fireEvent.press(getByTestId('summit-photo-snap'));

    await waitFor(() => {
      expect(mockCaptureElementPngBlob).toHaveBeenCalledTimes(1);
      expect(getByTestId('summit-photo-ready-bar')).toBeTruthy();
    });

    // Verified 1080x1350 4:5 export dimensions and hidden selection ring
    const [stageEl, w, h] = mockCaptureElementPngBlob.mock.calls[0];
    expect(stageEl).toBeTruthy();
    expect(w).toBe(1080);
    expect(h).toBe(1350);
    expect(queryByTestId('summit-photo-selection-ring')).toBeNull();

    // Share Photo invokes shareImageBlob with the captured Blob and commemorative metadata
    fireEvent.press(getByTestId('summit-photo-share'));
    await waitFor(() => {
      expect(mockShareImageBlob).toHaveBeenCalledTimes(1);
    });
    const [sharedBlob, shareOpts] = mockShareImageBlob.mock.calls[0];
    expect(sharedBlob).toBe(fakeBlob);
    expect(shareOpts.fileName).toContain('CREW99');
    expect(shareOpts.text).toContain('BOSS MELTER');
    expect(shareOpts.text).toContain('LIGHTNING HANDS');
    expect(shareOpts.text).not.toMatch(/\bmvp\b/i);
    expect(getByText(/Shared photo!/)).toBeTruthy();

    // Save PNG triggers download/share fallback cleanly
    fireEvent.press(getByTestId('summit-photo-download'));
    await waitFor(() => {
      expect(mockShareImageBlob).toHaveBeenCalledTimes(2);
    });

    // Retake returns cleanly to live pose controls and restores selection ring
    fireEvent.press(getByTestId('summit-photo-retake'));
    expect(queryByTestId('summit-photo-ready-bar')).toBeNull();
    expect(getByTestId('summit-photo-snap')).toBeTruthy();
    expect(getByTestId('summit-photo-selection-ring')).toBeTruthy();
  });

  it('invokes onBackToReel and onClose callbacks when buttons are pressed', () => {
    const onClose = jest.fn();
    const onBackToReel = jest.fn();
    const { getByTestId } = render(
      <SummitGroupPhotoModal
        visible
        recap={makeSoloRecap()}
        onClose={onClose}
        onBackToReel={onBackToReel}
      />,
    );

    fireEvent.press(getByTestId('summit-photo-back-to-reel'));
    expect(onBackToReel).toHaveBeenCalledTimes(1);

    fireEvent.press(getByTestId('summit-photo-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
