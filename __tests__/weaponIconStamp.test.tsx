import React from 'react';
import { render } from '@testing-library/react-native';
import { ALL_ARMORY_WEAPON_IDS, armoryBaseWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { resolveBeatWeaponArtwork } from '@/adventure/fx/dopamineMax/DopamineMaxLayer';
import {
  ACT1_ICON_STAMP_MS, evalStampFlashRingOpacity, evalStampFlashRingScale, evalStampMedallionOpacity, evalStampMedallionScale,
  evalStampMedallionTiltDeg, evalStampMorphWashOpacity, evalStampTelegraphOpacity, evalStampTelegraphScale, evalTopStampFlashRingOpacity,
  evalTopStampFlashRingScale, evalTopStampHaloOpacity, evalTopStampHaloScale, evalTopStampMorphWashOpacity, evalTopStampOpacity,
  evalTopStampScale, evalTopStampTelegraphOpacity, evalTopStampTelegraphScale, evalTopStampTiltDeg, TOP_ICON_STAMP_MS,
  TOP_ICON_STAMP_PHASES, WEAPON_ICON_STAMP_PHASES, WeaponIconStamp,
} from '@/adventure/fx/dopamineMax/WeaponIconStamp';
import {
  CARD_ICON_STAMP_MS, DopamineCardDestruction, evalAnticipationRotateDeg, evalAnticipationScaleX, evalAnticipationScaleY,
  evalAnticipationTrembleX, evalAnticipationTrembleY, ICON_STAMP_BREAK_SHIFT_T, mapBreakProgress,
} from '@/adventure/fx/dopamineMax/DopamineCardDestruction';
import { CARD_DESTRUCTION_STYLES, DESTRUCTION_STYLE_SPECS } from '@/adventure/fx/dopamineMax/destructionStyles';
import { WEAPON_DOPAMINE_PROFILES } from '@/adventure/fx/dopamineMax/weaponProfiles';
import { FX_BUDGET } from '@/adventure/fx/script';
import { Ghost } from '@/adventure/fx/visuals';
import type { Rect } from '@/adventure/fx/types';
import type { Card } from '@/types';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
const mockIconCalls: { name: string; size?: number; color?: string; noShadow?: boolean }[] = [];
jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon(props: { name: string; size?: number; color?: string; noShadow?: boolean }) {
    mockIconCalls.push(props);
    return <RNText testID={`mock-icon-${props.name}`}>{props.name}</RNText>;
  };
});

const SAMPLE_RECT: Rect = { x: 24, y: 120, w: 96, h: 124 };
const SAMPLE_CARD: Card = { id: 'card-stamp-test', shape: 'oval', color: 'purple', number: 3, shading: 'striped', background: 'white', selected: false, isHint: false, onFire: false };

beforeEach(() => { mockIconCalls.length = 0; });

describe('WeaponIconStamp choreography math', () => {
  it('exposes canonical Act-1 timing contract synced with Act-2 explosion handoff', () => {
    expect([ACT1_ICON_STAMP_MS, CARD_ICON_STAMP_MS]).toEqual([95, 85]);
    expect(ICON_STAMP_BREAK_SHIFT_T).toBeCloseTo(0.34, 4);
    expect(WEAPON_ICON_STAMP_PHASES).toEqual({ popEndT: 0.42, holdEndT: 0.74, morphPeakT: 0.85, endT: 1.0 });
  });

  it('hits exact Disney anticipation pop-in, readable hold, and white-hot morph implosion poses', () => {
    expect(evalStampMedallionScale(0, false)).toBeCloseTo(0.28, 3);
    expect(evalStampMedallionOpacity(0, false)).toBe(0);
    expect(evalStampMedallionTiltDeg(0, false)).toBeCloseTo(-8, 3);
    expect(evalStampMedallionScale(0.21, false)).toBeGreaterThan(0.95);
    expect(evalStampMedallionOpacity(0.21, false)).toBe(1);
    expect(evalStampMedallionTiltDeg(0.21, false)).toBeGreaterThan(-3);
    expect(evalStampMedallionTiltDeg(0.21, false)).toBeLessThan(0);
    expect(evalStampMedallionScale(0.42, false)).toBeCloseTo(1.18, 3);
    expect(evalStampMedallionOpacity(0.42, false)).toBe(1);
    expect(evalStampMedallionTiltDeg(0.42, false)).toBeCloseTo(0, 3);

    expect(evalStampMedallionScale(0.58, false)).toBeGreaterThan(1.04);
    expect(evalStampMedallionScale(0.58, false)).toBeLessThan(1.18);
    expect([evalStampMedallionOpacity(0.58, false), evalStampMedallionTiltDeg(0.58, false), evalStampMedallionOpacity(0.74, false), evalStampMedallionTiltDeg(0.74, false)]).toEqual([1, 0, 1, 0]);
    expect(evalStampMedallionScale(0.74, false)).toBeCloseTo(1.04, 3);
    expect(evalStampMedallionScale(0.85, false)).toBeCloseTo(1.32, 3);
    expect(evalStampMedallionScale(1, false)).toBeCloseTo(0.12, 3);
    expect(evalStampMedallionOpacity(1, false)).toBe(0);

    expect([evalStampFlashRingOpacity(0.5, false), evalStampFlashRingOpacity(0.82, false), evalStampFlashRingOpacity(1, false)]).toEqual([0, 1, 0]);
    expect(evalStampFlashRingScale(0.74, false)).toBeCloseTo(1.0, 3);
    expect(evalStampFlashRingScale(0.87, false)).toBeGreaterThan(1.5);
    expect(evalStampFlashRingScale(1, false)).toBeCloseTo(1.9, 3);

    expect([evalStampMorphWashOpacity(0.5, false), evalStampMorphWashOpacity(1, false)]).toEqual([0, 0]);
    expect(evalStampMorphWashOpacity(0.85, false)).toBeCloseTo(0.92, 3);
    expect(evalStampTelegraphScale(0, false)).toBeCloseTo(0.56, 3);
    expect(evalStampTelegraphOpacity(0.3, false)).toBeCloseTo(0.95, 3);
    expect(evalStampTelegraphScale(0.8, false)).toBeCloseTo(1.44, 3);
    expect(evalStampTelegraphOpacity(0.85, false)).toBe(0);
  });

  it('uses static opacity-only flash under reduced motion (zero scale bounce, zero rotation, zero flash expansion)', () => {
    for (const t of [0, 0.1, 0.25, 0.42, 0.6, 0.74, 0.85, 0.95, 1]) {
      expect([evalStampMedallionScale(t, true), evalStampMedallionTiltDeg(t, true), evalStampTelegraphScale(t, true), evalStampFlashRingOpacity(t, true), evalStampMorphWashOpacity(t, true)]).toEqual([1, 0, 1, 0, 0]);
    }
    expect([evalStampMedallionOpacity(0, true), evalStampMedallionOpacity(1, true)]).toEqual([0, 0]);
    expect(evalStampMedallionOpacity(0.5, true)).toBeCloseTo(0.96, 3);
  });

  it('exposes TOP_ICON_STAMP_MS = 235 and keeps over-particles variant 100% opaque across Act-2 eruption (0.36..0.79)', () => {
    expect(TOP_ICON_STAMP_MS).toBe(235);
    expect(TOP_ICON_STAMP_PHASES).toEqual({ popPeakT: 0.18, act2BurstT: 0.36, recoilPeakT: 0.42, exitStartT: 0.79, exitPeakT: 0.87, endT: 1.0 });
    expect(evalTopStampScale(0, false)).toBeCloseTo(0.28, 3);
    expect(evalTopStampOpacity(0, false)).toBe(0);
    expect(evalTopStampTiltDeg(0, false)).toBeCloseTo(-8, 3);
    expect(evalTopStampScale(0.18, false)).toBeCloseTo(1.18, 3);
    expect(evalTopStampTiltDeg(0.18, false)).toBeCloseTo(0, 3);
    expect(evalTopStampScale(0.36, false)).toBeCloseTo(1.05, 3);
    expect(evalTopStampTelegraphScale(0, false)).toBeCloseTo(0.56, 3);
    expect(evalTopStampTelegraphOpacity(0.18, false)).toBeCloseTo(0.95, 3);
    expect(evalTopStampTelegraphOpacity(0.4, false)).toBe(0);

    for (const t of [0.36, 0.4, 0.42, 0.5, 0.6, 0.7, 0.79]) expect([evalTopStampOpacity(t, false), evalTopStampMorphWashOpacity(t, false)]).toEqual([1, 0]);
    expect(evalTopStampScale(0.42, false)).toBeCloseTo(1.24, 3);
    expect(evalTopStampScale(0.42, false)).toBeGreaterThan(evalTopStampScale(0.36, false));
    expect(evalTopStampScale(0.79, false)).toBeCloseTo(1.08, 3);

    expect(evalTopStampHaloOpacity(0.2, false)).toBe(0);
    expect(evalTopStampHaloOpacity(0.42, false)).toBeCloseTo(0.96, 3);
    expect(evalTopStampHaloScale(0.48, false)).toBeCloseTo(1.38, 3);
    expect([evalTopStampFlashRingOpacity(0.3, false), evalTopStampFlashRingOpacity(0.43, false), evalTopStampFlashRingOpacity(0.6, false)]).toEqual([0, 1, 0]);
    expect(evalTopStampFlashRingScale(0.6, false)).toBeCloseTo(1.95, 3);

    expect(evalTopStampScale(0.87, false)).toBeCloseTo(1.28, 3);
    expect(evalTopStampScale(1, false)).toBeCloseTo(0.18, 3);
    expect(evalTopStampOpacity(0.9, false)).toBeLessThan(1);
    expect(evalTopStampOpacity(0.9, false)).toBeGreaterThan(0);
    expect([evalTopStampOpacity(1, false), evalTopStampHaloOpacity(1, false)]).toEqual([0, 0]);
  });

  it('uses static opacity-only flash for over-particles variant under reduced motion', () => {
    for (const t of [0, 0.18, 0.36, 0.42, 0.6, 0.79, 0.87, 1]) {
      expect([evalTopStampScale(t, true), evalTopStampTiltDeg(t, true), evalTopStampTelegraphScale(t, true), evalTopStampHaloOpacity(t, true), evalTopStampFlashRingOpacity(t, true), evalTopStampMorphWashOpacity(t, true)]).toEqual([1, 0, 1, 0, 0, 0]);
    }
    expect([evalTopStampOpacity(0, true), evalTopStampOpacity(1, true)]).toEqual([0, 0]);
    expect(evalTopStampOpacity(0.5, true)).toBeCloseTo(0.96, 3);
  });
});

describe('WeaponIconStamp component', () => {
  it('renders centered over rect with pointerEvents="none" and real <Icon noShadow color="#161412" />', () => {
    const utils = render(<WeaponIconStamp rect={SAMPLE_RECT} icon="lorc/bright-explosion" primaryColor="#FF5A1F" secondaryColor="#D91C24" coreColor="#FFF5B8" inkColor="#161412" />);
    for (const id of ['weapon-icon-stamp', 'weapon-icon-stamp-telegraph', 'weapon-icon-stamp-medallion', 'weapon-icon-stamp-flash']) {
      expect(utils.getByTestId(id).props.pointerEvents).toBe('none');
    }
    expect(utils.getByTestId('mock-icon-lorc/bright-explosion')).toBeTruthy();
    expect(mockIconCalls).toHaveLength(1);
    expect(mockIconCalls[0]).toMatchObject({ name: 'lorc/bright-explosion', color: '#161412', noShadow: true });
    expect(mockIconCalls[0].size).toBeGreaterThanOrEqual(17);
    expect(mockIconCalls[0].size).toBeLessThanOrEqual(36);
    utils.unmount();
  });

  it('supports delayMs, reduced mode, custom testID, and tiny/zero rects cleanly', () => {
    const utils = render(<WeaponIconStamp rect={{ x: 0, y: 0, w: 0, h: 0 }} icon="lorc/clover" primaryColor="#22C55E" secondaryColor="#FACC15" coreColor="#FFFDF5" ms={85} delayMs={32} reduced testID="custom-stamp" />);
    expect([utils.getByTestId('custom-stamp').props.pointerEvents, utils.getByTestId('custom-stamp-medallion').props.pointerEvents]).toEqual(['none', 'none']);
    expect(utils.getByTestId('mock-icon-lorc/clover')).toBeTruthy();
    utils.unmount();
  });

  it('renders variant="over-particles" with contrast halo & shock ring BEHIND the topmost medallion', () => {
    const utils = render(<WeaponIconStamp rect={SAMPLE_RECT} icon="lorc/bright-explosion" primaryColor="#38BDF8" secondaryColor="#0284C7" coreColor="#FFFDF5" variant="over-particles" testID="top-stamp" />);
    for (const id of ['top-stamp', 'top-stamp-telegraph', 'top-stamp-halo', 'top-stamp-flash', 'top-stamp-medallion']) expect(utils.getByTestId(id).props.pointerEvents).toBe('none');
    expect(utils.getByTestId('mock-icon-lorc/bright-explosion')).toBeTruthy();
    const tree = utils.toJSON() as { children?: { props?: { testID?: string } }[] } | null;
    expect((tree?.children ?? []).map(c => c?.props?.testID)).toEqual(['top-stamp-telegraph', 'top-stamp-halo', 'top-stamp-flash', 'top-stamp-medallion']);
    utils.unmount();
  });

  it('renders the unified NB3 <WeaponArtIcon> sticker when weaponName matches a weapon and skips monochrome <Icon>', () => {
    const utils = render(<WeaponIconStamp rect={SAMPLE_RECT} weaponName="Glass Sword" weaponRarity="rare" icon="lorc/bright-explosion" primaryColor="#38BDF8" secondaryColor="#0284C7" coreColor="#FFFDF5" variant="over-particles" testID="weapon-art-stamp" />);
    const artNode = utils.getByTestId('weapon-art-stamp-weapon-artwork');
    expect([artNode.props.accessibilityLabel, artNode.props.pointerEvents, mockIconCalls.length]).toEqual(['Glass Sword', 'none', 0]);
    utils.unmount();
  });

  it('resolves unified NB3 weapon art for 100% of all Armory weapons and their evolutions', () => {
    expect(ALL_ARMORY_WEAPON_IDS.length).toBeGreaterThanOrEqual(56);
    for (const id of ALL_ARMORY_WEAPON_IDS) {
      const base = armoryBaseWeapon(id)!;
      const art = resolveBeatWeaponArtwork({ event: { id: 1, type: 'hit', source: `weapon:${id}` }, source: { ref: `weapon:${id}`, name: base.name, anchor: `weapon:${id}` }, row: { color: '#FF5A1F' } });
      expect(art).not.toBeNull();
      expect([art?.weaponName, art?.weaponRarity]).toEqual([base.name, base.rarity]);
    }
    const sampleEvo = WEAPON_EVOLUTIONS[0], parent = armoryBaseWeapon(sampleEvo.weaponId)!;
    expect(resolveBeatWeaponArtwork({ event: { id: 2, type: 'evolution_start', source: `evo:${sampleEvo.id}` }, source: { ref: `evo:${sampleEvo.id}`, name: sampleEvo.name, anchor: `weapon:${sampleEvo.weaponId}` }, row: { color: '#F5B800' } })).toEqual({ weaponId: parent.id, weaponName: parent.name, weaponRarity: 'legendary' });
    expect(resolveBeatWeaponArtwork({ event: { id: 3, type: 'heal' }, source: { ref: 'node:nine_lives', name: 'Nine Lives', anchor: 'fighter' }, row: { color: '#16AA98', bump: ['passive:nine_lives'] } })).toBeNull();
  });
});

describe('DopamineCardDestruction Act 1 -> Act 2 icon morph integration', () => {
  it('holds break progress at 0 across Act 1 tremble (0..0.34) and maps Act 2 smoothly across 0.34..1.0', () => {
    expect([mapBreakProgress(0, 0), mapBreakProgress(1, 0), mapBreakProgress(0, ICON_STAMP_BREAK_SHIFT_T), mapBreakProgress(0.17, ICON_STAMP_BREAK_SHIFT_T), mapBreakProgress(0.34, ICON_STAMP_BREAK_SHIFT_T), mapBreakProgress(1, ICON_STAMP_BREAK_SHIFT_T)]).toEqual([0, 1, 0, 0, 0, 1]);
    expect(mapBreakProgress(0.34, 0)).toBeCloseTo(0.34, 4);
    expect(mapBreakProgress(0.67, ICON_STAMP_BREAK_SHIFT_T)).toBeCloseTo(0.5, 3);

    const midRaw = ICON_STAMP_BREAK_SHIFT_T * 0.125;
    expect(Math.abs(evalAnticipationTrembleX(midRaw, ICON_STAMP_BREAK_SHIFT_T))).toBeGreaterThan(2);
    expect(Math.abs(evalAnticipationTrembleY(midRaw, ICON_STAMP_BREAK_SHIFT_T))).toBeGreaterThan(0.5);
    expect(evalAnticipationScaleX(ICON_STAMP_BREAK_SHIFT_T * 0.5, ICON_STAMP_BREAK_SHIFT_T)).toBeCloseTo(1.045, 3);
    expect(evalAnticipationScaleY(ICON_STAMP_BREAK_SHIFT_T * 0.5, ICON_STAMP_BREAK_SHIFT_T)).toBeCloseTo(0.965, 3);
    expect(Math.abs(evalAnticipationRotateDeg(midRaw, ICON_STAMP_BREAK_SHIFT_T))).toBeGreaterThan(1.5);

    for (const raw of [0, ICON_STAMP_BREAK_SHIFT_T, 0.6, 1]) {
      expect([evalAnticipationTrembleX(raw, ICON_STAMP_BREAK_SHIFT_T), evalAnticipationTrembleY(raw, ICON_STAMP_BREAK_SHIFT_T), evalAnticipationScaleX(raw, ICON_STAMP_BREAK_SHIFT_T), evalAnticipationScaleY(raw, ICON_STAMP_BREAK_SHIFT_T), evalAnticipationRotateDeg(raw, ICON_STAMP_BREAK_SHIFT_T)]).toEqual([0, 0, 1, 1, 0]);
    }
  });

  it.each(CARD_DESTRUCTION_STYLES)('mounts WeaponIconStamp only when broken=true and preserves card piece counts & pointerEvents="none" for %s', styleKind => {
    const baseProps = { rect: SAMPLE_RECT, card: SAMPLE_CARD, styleKind, primaryColor: '#FF5A1F', secondaryColor: '#FACC15', coreColor: '#FFFDF5', icon: 'lorc/bright-explosion' as const, ms: FX_BUDGET.ghostBreakMs.shatter };
    const unbroken = render(<DopamineCardDestruction {...baseProps} broken={false} />);
    expect(unbroken.queryByTestId('weapon-icon-stamp')).toBeNull();
    unbroken.unmount();

    const breaking = render(<DopamineCardDestruction {...baseProps} broken />);
    expect(breaking.getByTestId('weapon-icon-stamp').props.pointerEvents).toBe('none');
    expect(breaking.getByTestId('mock-icon-lorc/bright-explosion')).toBeTruthy();
    const mode = DESTRUCTION_STYLE_SPECS[styleKind].mode;
    expect(breaking.getAllByTestId('card-oval-purple-3-striped')).toHaveLength(mode === 'quad-shatter' ? 4 : mode === 'scanline-bands' ? 3 : mode === 'split-halves' ? 2 : 1);
    breaking.unmount();

    const reduced = render(<DopamineCardDestruction {...baseProps} broken reduced />);
    expect(reduced.getByTestId('weapon-icon-stamp')).toBeTruthy();
    expect(reduced.getAllByTestId('card-oval-purple-3-striped')).toHaveLength(1);
    reduced.unmount();
  });

  it('forwards dopamineProfile.icon from <Ghost> into <DopamineCardDestruction> for collateral weapon breaks (and never hijacks thrown Set cards)', () => {
    const blastProfile = WEAPON_DOPAMINE_PROFILES['blast-powder'];
    expect(blastProfile.icon).toBeTruthy();
    const collateral = render(<Ghost rect={SAMPLE_RECT} card={SAMPLE_CARD} broken how="shatter" color={blastProfile.primaryColor} ms={FX_BUDGET.ghostBreakMs.shatter} dopamineMax dopamineProfile={blastProfile} />);
    expect(collateral.getByTestId(`dopamine-destruct-${blastProfile.destruction}`)).toBeTruthy();
    expect(collateral.getByTestId('weapon-icon-stamp')).toBeTruthy();
    expect(collateral.getByTestId(`mock-icon-${blastProfile.icon}`)).toBeTruthy();
    collateral.unmount();

    const thrown = render(<Ghost rect={SAMPLE_RECT} card={SAMPLE_CARD} broken how="throw" color={blastProfile.primaryColor} to={{ x: 240, y: 60 }} ms={FX_BUDGET.ghostBreakMs.throw} dopamineMax dopamineProfile={blastProfile} />);
    expect(thrown.queryByTestId('weapon-icon-stamp')).toBeNull();
    thrown.unmount();
  });
});
