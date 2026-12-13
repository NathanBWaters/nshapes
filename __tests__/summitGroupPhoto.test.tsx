/**
 * Starfall Summit Commemorative Group Photo Studio tests (`SummitGroupPhotoModal`).
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { WardrobeLoadout } from '@/rig/types';
import {
  GROUP_PHOTO_BACKDROPS, GROUP_PHOTO_POSES, GROUP_PHOTO_SQUAD_PRESETS, type SummitRecapBundle,
} from '@/spire/engine/summitRecap';
import { SummitGroupPhotoModal } from '@/spire/components/SummitGroupPhotoModal';
import { expectIds, expectTexts, makeSummitCrewMember, makeSummitRecap, noop } from './testUtils/coopSpireTestHarness';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());

interface CapturedFighterAvatarProps {
  character?: string; size?: number; loadoutOverride?: WardrobeLoadout | null; closeup?: 'full' | 'face';
  emote?: { id: string } | null; emotePlayId?: number; emotion?: string | null; animate?: boolean; testID?: string;
}

const mockFighterAvatarCalls: CapturedFighterAvatarProps[] = [];
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: (props: CapturedFighterAvatarProps) => {
      mockFighterAvatarCalls.push(props);
      return <RNText testID={props.testID}>{`${props.character}|${props.emote?.id ?? 'none'}|${props.emotion ?? 'none'}|${props.emotePlayId ?? 0}`}</RNText>;
    },
  };
});

const mockCapturePng = jest.fn();
const mockShareImage = jest.fn();
jest.mock('@/social/videoCapture', () => ({ captureElementPngBlob: (...a: unknown[]) => mockCapturePng(...a) }));
jest.mock('@/social/share', () => ({ shareImageBlob: (...a: unknown[]) => mockShareImage(...a) }));
jest.mock('@/audio', () => ({ sfx: jest.fn() }));
jest.mock('@/audio/chip', () => ({ chip: { now: 0, ensure: jest.fn(() => true), noise: jest.fn(), tone: jest.fn() } }));

const makeSoloRecap = (over: Partial<SummitRecapBundle> = {}): SummitRecapBundle => makeSummitRecap(over);
const renderPhoto = (recap: SummitRecapBundle, over: Partial<React.ComponentProps<typeof SummitGroupPhotoModal>> = {}) =>
  render(<SummitGroupPhotoModal visible recap={recap} onClose={noop} {...over} />);

function makeCoop3Recap(): SummitRecapBundle {
  const m1 = makeSummitCrewMember({ wardrobe: { hat: 'hat_golden_crown', cape: 'cape_royal' } as WardrobeLoadout, greatestHitValue: '4.2K' });
  const m2 = makeSummitCrewMember({
    id: 'p2', playerName: 'Maya', fighter: 'Sly Fox', color: '#16AA98', isLocal: false,
    wardrobe: { eyewear: 'eyewear_cool_shades', outfit: 'outfit_ninja' } as WardrobeLoadout,
    title: 'LIGHTNING HANDS', titleBadgeIcon: 'delapouite/speedometer', compliment: 'Blink-and-you-miss-it 1.18s sets all climb',
    greatestHitValue: '1.18s', suggestedEmoteId: 'happy_zoomies_spin', suggestedEmotion: 'ecstatic_joy', totalDamage: 2900, damageSharePct: 33,
  });
  const m3 = makeSummitCrewMember({
    id: 'p3', playerName: 'Leo', fighter: 'Panda', color: '#EC4899', isLocal: false,
    wardrobe: { hat: 'hat_beret', prop: 'prop_bamboo' } as WardrobeLoadout,
    title: 'IRON AEGIS', titleBadgeIcon: 'lorc/checked-shield', compliment: 'Ice-cold reads — 12 enemy strikes shut down',
    greatestHitValue: '12', suggestedEmoteId: 'counter_stance', suggestedEmotion: 'counter_parry', totalDamage: 1800, damageSharePct: 20,
  });
  return makeSummitRecap({
    isCoop: true, seed: 'CREW99', ascent: 7, totalCrewDamage: 8900, totalCrewSets: 74, totalDurationLabel: '3:18',
    headline: 'SQUAD CONQUERED THE SUMMIT!', subheadline: '3P Co-Op Cleared Ascension 7',
    crewTagline: '3 heroes · 8.9K combined damage · 74 Sets', ensembleWeapons: m1.weapons, crew: [m1, m2, m3],
  });
}

const latestPropsFor = (testID: string) => {
  for (let i = mockFighterAvatarCalls.length - 1; i >= 0; i--) {
    if (mockFighterAvatarCalls[i].testID === testID) return mockFighterAvatarCalls[i];
  }
  return undefined;
};

describe('SummitGroupPhotoModal', () => {
  beforeEach(() => { mockFighterAvatarCalls.length = 0; mockCapturePng.mockReset(); mockShareImage.mockReset(); });

  it('returns null when visible is false', () => {
    expect(renderPhoto(makeSoloRecap(), { visible: false }).queryByTestId('summit-group-photo-modal')).toBeNull();
  });

  it('renders 1P solo studio stage with outfit, badass title, commemorative framing, and ZERO MVP badge', () => {
    const recap = makeSoloRecap();
    const view = renderPhoto(recap);
    expect(view.getByTestId('summit-photo-stage')).toBeTruthy();
    expectTexts(view, ['SUMMIT SHATTERED!', 'ASCENT 4 · FL 10/10', 'Nathan', 'BOSS MELTER', '2.4K', 'TRIOEVO • STARFALL SUMMIT']);
    expect([view.queryByTestId('summit-photo-mvp-badge'), view.queryByText(/\bMVP\b/i), view.queryByTestId('summit-photo-back-to-reel')]).toEqual([null, null, null]);

    const rigProps = latestPropsFor('summit-photo-rig-p1');
    expect(rigProps).toMatchObject({ character: 'Orange Tabby', closeup: 'full', loadoutOverride: recap.crew[0].wardrobe, emotion: 'fired_up' });
    expect(rigProps?.emote?.id).toBe('muscle_flex');
  });

  it('renders 3P Co-Op crew with equal badass studio stature, equipped outfits, unique titles, and ZERO MVP badges', () => {
    const recap = makeCoop3Recap();
    const view = renderPhoto(recap);
    expectTexts(view, ['SQUAD CONQUERED THE SUMMIT!', 'BOSS MELTER', 'LIGHTNING HANDS', 'IRON AEGIS', '4.2K', '1.18s', '12']);
    expect([view.queryByTestId('summit-photo-mvp-badge'), view.queryByText(/\bMVP\b/i)]).toEqual([null, null]);

    const [p1, p2, p3] = ['p1', 'p2', 'p3'].map(id => latestPropsFor(`summit-photo-rig-${id}`));
    expect([p1?.loadoutOverride, p2?.loadoutOverride, p3?.loadoutOverride]).toEqual(recap.crew.map(c => c.wardrobe));
    expect(new Set([p1?.size, p2?.size, p3?.size]).size).toBe(1);
    expectIds(view, ['summit-photo-select-p1', 'summit-photo-select-p2', 'summit-photo-select-p3']);
  });

  it('renders 4P Co-Op squad in balanced 2x2 equal-stature formation without dropping members', () => {
    const base = makeCoop3Recap();
    const m4 = makeSummitCrewMember({
      id: 'p4', playerName: 'Sam', fighter: 'Corgi', color: '#8B5CF6', isLocal: false,
      wardrobe: { hat: 'hat_party' } as WardrobeLoadout, title: 'CLUTCH SAVIOR', titleBadgeIcon: 'lorc/shining-heart',
      greatestHitValue: '4', suggestedEmoteId: 'hero_bow', suggestedEmotion: 'victory_proud',
    });
    const view = renderPhoto({ ...base, crew: [...base.crew, m4] });
    expect(view.getByText('CLUTCH SAVIOR')).toBeTruthy();
    expect(view.queryByText(/\bMVP\b/i)).toBeNull();
    expectIds(view, ['p1', 'p2', 'p3', 'p4'].map(id => `summit-photo-rig-${id}`));
    expect(latestPropsFor('summit-photo-rig-p4')?.loadoutOverride).toEqual(m4.wardrobe);
    expect(new Set(['p1', 'p2', 'p3', 'p4'].map(id => latestPropsFor(`summit-photo-rig-${id}`)?.size)).size).toBe(1);
  });

  it('renders 8P Co-Op raid in balanced 4+4 equal-stature formation with all 8 rigs, outfits, and selector pills', () => {
    const base = makeCoop3Recap();
    const extraFighters = ['Corgi', 'Axolotl', 'Cairn Turtle', 'Ember Tiger', 'Emperor Penguin'] as const;
    const extraTitles = ['CLUTCH SAVIOR', 'RAINBOW ARCHITECT', 'STEEL BULWARK', 'SPEED DEMON', 'FLAWLESS ACE'] as const;
    const extraColors = ['#8B5CF6', '#F97316', '#38BDF8', '#84CC16', '#EF4444'] as const;
    const extras = extraFighters.map((fighter, i) => makeSummitCrewMember({
      id: `p${i + 4}`, playerName: `Ally${i + 4}`, fighter, color: extraColors[i], isLocal: false,
      wardrobe: { hat: `hat_${i + 4}` } as WardrobeLoadout, title: extraTitles[i], titleBadgeIcon: 'lorc/shining-heart',
      greatestHitValue: `${i + 4}K`, suggestedEmoteId: 'hero_bow', suggestedEmotion: 'victory_proud',
    }));

    const view = renderPhoto({ ...base, crew: [...base.crew, ...extras] });
    expect(view.getByText('FLAWLESS ACE')).toBeTruthy();
    expect(view.queryByText(/\bMVP\b/i)).toBeNull();
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
    expectIds(view, ids.flatMap(id => [`summit-photo-rig-${id}`, `summit-photo-select-${id}`]));
    expect(latestPropsFor('summit-photo-rig-p8')?.loadoutOverride).toEqual(extras[4].wardrobe);
    expect(new Set(ids.map(id => latestPropsFor(`summit-photo-rig-${id}`)?.size)).size).toBe(1);
  });

  it('selects a fighter and updates only their pose, emotePlayId, and mirror flip', () => {
    const view = renderPhoto(makeCoop3Recap());
    fireEvent.press(view.getByTestId('summit-photo-member-p2'));
    expect(view.getByText('POSING: MAYA')).toBeTruthy();

    const [p1Before, p2Before] = [latestPropsFor('summit-photo-rig-p1'), latestPropsFor('summit-photo-rig-p2')];
    const coolPose = GROUP_PHOTO_POSES.find(p => p.id === 'cool_flex')!;
    fireEvent.press(view.getByTestId(`summit-photo-pose-${coolPose.id}`));

    const [p1After, p2After] = [latestPropsFor('summit-photo-rig-p1'), latestPropsFor('summit-photo-rig-p2')];
    expect([p2After?.emote?.id, p2After?.emotion, p2After?.emotePlayId]).toEqual([coolPose.emoteId, coolPose.emotion, (p2Before?.emotePlayId ?? 0) + 1]);
    expect([p1After?.emote?.id, p1After?.emotePlayId]).toEqual([p1Before?.emote?.id, p1Before?.emotePlayId]);

    fireEvent.press(view.getByTestId('summit-photo-flip'));
    expect(latestPropsFor('summit-photo-rig-p2')?.emotePlayId).toBe((p2After?.emotePlayId ?? 0) + 1);
  });

  it('choreographs the entire crew at once when applying a Squad Preset and supports Randomize', () => {
    const view = renderPhoto(makeCoop3Recap());
    const preset = GROUP_PHOTO_SQUAD_PRESETS.find(p => p.id === 'chaotic_spin')!;
    const before = ['p1', 'p2', 'p3'].map(id => latestPropsFor(`summit-photo-rig-${id}`)?.emotePlayId ?? 0);

    fireEvent.press(view.getByTestId(`summit-photo-preset-${preset.id}`));
    ['p1', 'p2', 'p3'].forEach((id, i) => {
      const expected = GROUP_PHOTO_POSES.find(p => p.id === preset.memberPoses[i])!;
      expect([latestPropsFor(`summit-photo-rig-${id}`)?.emote?.id, latestPropsFor(`summit-photo-rig-${id}`)?.emotePlayId]).toEqual([expected.emoteId, before[i] + 1]);
    });

    fireEvent.press(view.getByTestId('summit-photo-randomize'));
    ['p1', 'p2', 'p3'].forEach((id, i) => { expect(latestPropsFor(`summit-photo-rig-${id}`)?.emotePlayId).toBe(before[i] + 2); });
  });

  it('switches cleanly between all 4 selectable backdrops', () => {
    const view = renderPhoto(makeSoloRecap());
    for (const bg of GROUP_PHOTO_BACKDROPS) {
      const btn = view.getByTestId(`summit-photo-backdrop-${bg.id}`);
      fireEvent.press(btn);
      expect(btn.props.accessibilityState?.selected).toBe(true);
      const stage = view.getByTestId('summit-photo-stage');
      const flatStyle = Array.isArray(stage.props.style) ? Object.assign({}, ...stage.props.style) : stage.props.style;
      expect(flatStyle.backgroundColor).toBe(bg.bgColors[0]);
    }
  });

  it('snaps a 1080x1350 PNG via captureElementPngBlob, shares via shareImageBlob, saves PNG, and retakes', async () => {
    const fakeBlob = new Blob(['fake-png-bytes'], { type: 'image/png' });
    mockCapturePng.mockResolvedValue(fakeBlob);
    mockShareImage.mockResolvedValue({ ok: true, channel: 'web_share_file', message: 'Shared photo!' });

    const view = renderPhoto(makeCoop3Recap());
    expect(view.getByTestId('summit-photo-selection-ring')).toBeTruthy();

    fireEvent.press(view.getByTestId('summit-photo-snap'));
    await waitFor(() => { expect(mockCapturePng).toHaveBeenCalledTimes(1); expect(view.getByTestId('summit-photo-ready-bar')).toBeTruthy(); });
    const [stageEl, w, h] = mockCapturePng.mock.calls[0];
    expect([Boolean(stageEl), w, h, view.queryByTestId('summit-photo-selection-ring')]).toEqual([true, 1080, 1350, null]);

    fireEvent.press(view.getByTestId('summit-photo-share'));
    await waitFor(() => expect(mockShareImage).toHaveBeenCalledTimes(1));
    const [sharedBlob, shareOpts] = mockShareImage.mock.calls[0];
    expect(sharedBlob).toBe(fakeBlob);
    expect(shareOpts.fileName).toContain('CREW99');
    expect(shareOpts.text).toContain('BOSS MELTER');
    expect(shareOpts.text).toContain('LIGHTNING HANDS');
    expect(shareOpts.text).not.toMatch(/\bmvp\b/i);
    expect(view.getByText(/Shared photo!/)).toBeTruthy();

    fireEvent.press(view.getByTestId('summit-photo-download'));
    await waitFor(() => expect(mockShareImage).toHaveBeenCalledTimes(2));

    fireEvent.press(view.getByTestId('summit-photo-retake'));
    expect(view.queryByTestId('summit-photo-ready-bar')).toBeNull();
    expectIds(view, ['summit-photo-snap', 'summit-photo-selection-ring']);
  });

  it('invokes onBackToReel and onClose callbacks when buttons are pressed', () => {
    const [onClose, onBackToReel] = [jest.fn(), jest.fn()];
    const view = renderPhoto(makeSoloRecap(), { onClose, onBackToReel });
    fireEvent.press(view.getByTestId('summit-photo-back-to-reel')); expect(onBackToReel).toHaveBeenCalledTimes(1);
    fireEvent.press(view.getByTestId('summit-photo-close')); expect(onClose).toHaveBeenCalledTimes(1);
  });
});
