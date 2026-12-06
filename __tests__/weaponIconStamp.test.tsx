import React from 'react';
import { render } from '@testing-library/react-native';
import {
  ACT1_ICON_STAMP_MS,
  evalStampFlashRingOpacity,
  evalStampFlashRingScale,
  evalStampMedallionOpacity,
  evalStampMedallionScale,
  evalStampMedallionTiltDeg,
  evalStampMorphWashOpacity,
  evalStampTelegraphOpacity,
  evalStampTelegraphScale,
  WEAPON_ICON_STAMP_PHASES,
  WeaponIconStamp,
} from '@/adventure/fx/dopamineMax/WeaponIconStamp';
import {
  CARD_ICON_STAMP_MS,
  DopamineCardDestruction,
  evalAnticipationRotateDeg,
  evalAnticipationScaleX,
  evalAnticipationScaleY,
  evalAnticipationTrembleX,
  evalAnticipationTrembleY,
  ICON_STAMP_BREAK_SHIFT_T,
  mapBreakProgress,
} from '@/adventure/fx/dopamineMax/DopamineCardDestruction';
import {
  CARD_DESTRUCTION_STYLES,
  DESTRUCTION_STYLE_SPECS,
} from '@/adventure/fx/dopamineMax/destructionStyles';
import { WEAPON_DOPAMINE_PROFILES } from '@/adventure/fx/dopamineMax/weaponProfiles';
import { FX_BUDGET } from '@/adventure/fx/script';
import { Ghost } from '@/adventure/fx/visuals';
import type { Rect } from '@/adventure/fx/types';
import type { Card } from '@/types';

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
}));

const mockIconCalls: { name: string; size?: number; color?: string; noShadow?: boolean }[] = [];

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon(props: { name: string; size?: number; color?: string; noShadow?: boolean }) {
    mockIconCalls.push(props);
    return <RNText testID={`mock-icon-${props.name}`}>{props.name}</RNText>;
  };
});

const SAMPLE_RECT: Rect = { x: 24, y: 120, w: 96, h: 124 };

const SAMPLE_CARD: Card = {
  id: 'card-stamp-test',
  shape: 'oval',
  color: 'purple',
  number: 3,
  shading: 'striped',
  background: 'white',
  selected: false,
  isHint: false,
  onFire: false,
};

beforeEach(() => {
  mockIconCalls.length = 0;
});

describe('WeaponIconStamp choreography math', () => {
  it('exposes canonical Act-1 timing contract synced with Act-2 explosion handoff', () => {
    expect(ACT1_ICON_STAMP_MS).toBe(95);
    expect(CARD_ICON_STAMP_MS).toBe(85);
    expect(ICON_STAMP_BREAK_SHIFT_T).toBeCloseTo(0.34, 4);
    expect(WEAPON_ICON_STAMP_PHASES).toEqual({
      popEndT: 0.42,
      holdEndT: 0.74,
      morphPeakT: 0.85,
      endT: 1.0,
    });
  });

  it('hits exact Disney anticipation pop-in, readable hold, and white-hot morph implosion poses', () => {
    // 0.00 -> 0.42: snappy anticipation pop-in (scale 0.28 -> 1.18, opacity 0 -> 1, tilt -8 -> 0)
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

    // 0.42 -> 0.74: crisp readable hold (scale 1.18 -> 1.04, solid opacity 1, dead-level tilt 0)
    expect(evalStampMedallionScale(0.58, false)).toBeGreaterThan(1.04);
    expect(evalStampMedallionScale(0.58, false)).toBeLessThan(1.18);
    expect(evalStampMedallionOpacity(0.58, false)).toBe(1);
    expect(evalStampMedallionTiltDeg(0.58, false)).toBe(0);

    expect(evalStampMedallionScale(0.74, false)).toBeCloseTo(1.04, 3);
    expect(evalStampMedallionOpacity(0.74, false)).toBe(1);
    expect(evalStampMedallionTiltDeg(0.74, false)).toBe(0);

    // 0.74 -> 1.00: white-hot morph flash ring (1.0 -> 1.9) & medallion burst-implosion (1.04 -> 1.32 -> 0.12, op 1 -> 0)
    expect(evalStampMedallionScale(0.85, false)).toBeCloseTo(1.32, 3);
    expect(evalStampMedallionScale(1, false)).toBeCloseTo(0.12, 3);
    expect(evalStampMedallionOpacity(1, false)).toBe(0);

    expect(evalStampFlashRingOpacity(0.5, false)).toBe(0);
    expect(evalStampFlashRingScale(0.74, false)).toBeCloseTo(1.0, 3);
    expect(evalStampFlashRingOpacity(0.82, false)).toBe(1);
    expect(evalStampFlashRingScale(0.87, false)).toBeGreaterThan(1.5);
    expect(evalStampFlashRingScale(1, false)).toBeCloseTo(1.9, 3);
    expect(evalStampFlashRingOpacity(1, false)).toBe(0);

    // Surface white-hot morph wash only flashes during morph phase
    expect(evalStampMorphWashOpacity(0.5, false)).toBe(0);
    expect(evalStampMorphWashOpacity(0.85, false)).toBeCloseTo(0.92, 3);
    expect(evalStampMorphWashOpacity(1, false)).toBe(0);

    // Outer telegraph ring expands smoothly and clears before morph climax
    expect(evalStampTelegraphScale(0, false)).toBeCloseTo(0.56, 3);
    expect(evalStampTelegraphOpacity(0.3, false)).toBeCloseTo(0.95, 3);
    expect(evalStampTelegraphScale(0.8, false)).toBeCloseTo(1.44, 3);
    expect(evalStampTelegraphOpacity(0.85, false)).toBe(0);
  });

  it('uses static opacity-only flash under reduced motion (zero scale bounce, zero rotation, zero flash expansion)', () => {
    for (const t of [0, 0.1, 0.25, 0.42, 0.6, 0.74, 0.85, 0.95, 1]) {
      expect(evalStampMedallionScale(t, true)).toBe(1);
      expect(evalStampMedallionTiltDeg(t, true)).toBe(0);
      expect(evalStampTelegraphScale(t, true)).toBe(1);
      expect(evalStampFlashRingOpacity(t, true)).toBe(0);
      expect(evalStampMorphWashOpacity(t, true)).toBe(0);
    }
    expect(evalStampMedallionOpacity(0, true)).toBe(0);
    expect(evalStampMedallionOpacity(0.5, true)).toBeCloseTo(0.96, 3);
    expect(evalStampMedallionOpacity(1, true)).toBe(0);
  });
});

describe('WeaponIconStamp component', () => {
  it('renders centered over rect with pointerEvents="none" and real <Icon noShadow color="#161412" />', () => {
    const utils = render(
      <WeaponIconStamp
        rect={SAMPLE_RECT}
        icon="lorc/bright-explosion"
        primaryColor="#FF5A1F"
        secondaryColor="#D91C24"
        coreColor="#FFF5B8"
        inkColor="#161412"
      />,
    );

    const root = utils.getByTestId('weapon-icon-stamp');
    expect(root.props.pointerEvents).toBe('none');
    expect(utils.getByTestId('weapon-icon-stamp-telegraph').props.pointerEvents).toBe('none');
    expect(utils.getByTestId('weapon-icon-stamp-medallion').props.pointerEvents).toBe('none');
    expect(utils.getByTestId('weapon-icon-stamp-flash').props.pointerEvents).toBe('none');
    expect(utils.getByTestId('mock-icon-lorc/bright-explosion')).toBeTruthy();

    expect(mockIconCalls).toHaveLength(1);
    expect(mockIconCalls[0]).toMatchObject({
      name: 'lorc/bright-explosion',
      color: '#161412',
      noShadow: true,
    });
    expect(mockIconCalls[0].size).toBeGreaterThanOrEqual(17);
    expect(mockIconCalls[0].size).toBeLessThanOrEqual(36);
    utils.unmount();
  });

  it('supports delayMs, reduced mode, custom testID, and tiny/zero rects cleanly', () => {
    const utils = render(
      <WeaponIconStamp
        rect={{ x: 0, y: 0, w: 0, h: 0 }}
        icon="lorc/clover"
        primaryColor="#22C55E"
        secondaryColor="#FACC15"
        coreColor="#FFFDF5"
        ms={85}
        delayMs={32}
        reduced={true}
        testID="custom-stamp"
      />,
    );

    expect(utils.getByTestId('custom-stamp').props.pointerEvents).toBe('none');
    expect(utils.getByTestId('custom-stamp-medallion').props.pointerEvents).toBe('none');
    expect(utils.getByTestId('mock-icon-lorc/clover')).toBeTruthy();
    utils.unmount();
  });
});

describe('DopamineCardDestruction Act 1 -> Act 2 icon morph integration', () => {
  it('holds break progress at 0 across Act 1 tremble (0..0.34) and maps Act 2 smoothly across 0.34..1.0', () => {
    // Unshifted when no icon is provided
    expect(mapBreakProgress(0, 0)).toBe(0);
    expect(mapBreakProgress(0.34, 0)).toBeCloseTo(0.34, 4);
    expect(mapBreakProgress(1, 0)).toBe(1);

    // Shifted when weapon icon stamp runs first
    expect(mapBreakProgress(0, ICON_STAMP_BREAK_SHIFT_T)).toBe(0);
    expect(mapBreakProgress(0.17, ICON_STAMP_BREAK_SHIFT_T)).toBe(0);
    expect(mapBreakProgress(0.34, ICON_STAMP_BREAK_SHIFT_T)).toBe(0);
    expect(mapBreakProgress(0.67, ICON_STAMP_BREAK_SHIFT_T)).toBeCloseTo(0.5, 3);
    expect(mapBreakProgress(1, ICON_STAMP_BREAK_SHIFT_T)).toBe(1);

    // Anticipation tremble starts at rest, shakes during (0, 0.34), and hands off cleanly at 0.34
    expect(evalAnticipationTrembleX(0, ICON_STAMP_BREAK_SHIFT_T)).toBe(0);
    expect(evalAnticipationScaleX(0, ICON_STAMP_BREAK_SHIFT_T)).toBe(1);
    expect(evalAnticipationScaleY(0, ICON_STAMP_BREAK_SHIFT_T)).toBe(1);
    expect(evalAnticipationRotateDeg(0, ICON_STAMP_BREAK_SHIFT_T)).toBe(0);

    const midTrembleRaw = ICON_STAMP_BREAK_SHIFT_T * 0.125;
    expect(Math.abs(evalAnticipationTrembleX(midTrembleRaw, ICON_STAMP_BREAK_SHIFT_T))).toBeGreaterThan(2);
    expect(Math.abs(evalAnticipationTrembleY(midTrembleRaw, ICON_STAMP_BREAK_SHIFT_T))).toBeGreaterThan(0.5);
    expect(evalAnticipationScaleX(ICON_STAMP_BREAK_SHIFT_T * 0.5, ICON_STAMP_BREAK_SHIFT_T)).toBeCloseTo(1.045, 3);
    expect(evalAnticipationScaleY(ICON_STAMP_BREAK_SHIFT_T * 0.5, ICON_STAMP_BREAK_SHIFT_T)).toBeCloseTo(0.965, 3);
    expect(Math.abs(evalAnticipationRotateDeg(midTrembleRaw, ICON_STAMP_BREAK_SHIFT_T))).toBeGreaterThan(1.5);

    // Zero discontinuity at Act 1 -> Act 2 handoff (`raw >= 0.34`)
    for (const raw of [ICON_STAMP_BREAK_SHIFT_T, 0.6, 1]) {
      expect(evalAnticipationTrembleX(raw, ICON_STAMP_BREAK_SHIFT_T)).toBe(0);
      expect(evalAnticipationTrembleY(raw, ICON_STAMP_BREAK_SHIFT_T)).toBe(0);
      expect(evalAnticipationScaleX(raw, ICON_STAMP_BREAK_SHIFT_T)).toBe(1);
      expect(evalAnticipationScaleY(raw, ICON_STAMP_BREAK_SHIFT_T)).toBe(1);
      expect(evalAnticipationRotateDeg(raw, ICON_STAMP_BREAK_SHIFT_T)).toBe(0);
    }
  });

  it.each(CARD_DESTRUCTION_STYLES)(
    'mounts WeaponIconStamp only when broken=true and preserves card piece counts & pointerEvents="none" for %s',
    styleKind => {
      const baseProps = {
        rect: SAMPLE_RECT,
        card: SAMPLE_CARD,
        styleKind,
        primaryColor: '#FF5A1F',
        secondaryColor: '#FACC15',
        coreColor: '#FFFDF5',
        icon: 'lorc/bright-explosion' as const,
        ms: FX_BUDGET.ghostBreakMs.shatter,
      };

      // Covering ghost (`broken=false`): stamp has not fired yet
      const unbroken = render(<DopamineCardDestruction {...baseProps} broken={false} />);
      expect(unbroken.queryByTestId('weapon-icon-stamp')).toBeNull();
      unbroken.unmount();

      // Active breaking state (`broken=true`): stamp mounts cleanly on top of trembling card
      const breaking = render(<DopamineCardDestruction {...baseProps} broken={true} />);
      expect(breaking.getByTestId('weapon-icon-stamp')).toBeTruthy();
      expect(breaking.getByTestId('weapon-icon-stamp').props.pointerEvents).toBe('none');
      expect(breaking.getByTestId('mock-icon-lorc/bright-explosion')).toBeTruthy();

      // Physical card-piece counts remain exact (zero extra duplicate cards)
      const spec = DESTRUCTION_STYLE_SPECS[styleKind];
      const expectedPieces =
        spec.mode === 'quad-shatter'
          ? 4
          : spec.mode === 'scanline-bands'
            ? 3
            : spec.mode === 'split-halves'
              ? 2
              : 1;
      expect(breaking.getAllByTestId('card-oval-purple-3-striped')).toHaveLength(expectedPieces);
      breaking.unmount();

      // Reduced motion still renders the static icon stamp flash + single card
      const reduced = render(<DopamineCardDestruction {...baseProps} broken={true} reduced={true} />);
      expect(reduced.getByTestId('weapon-icon-stamp')).toBeTruthy();
      expect(reduced.getAllByTestId('card-oval-purple-3-striped')).toHaveLength(1);
      reduced.unmount();
    },
  );

  it('forwards dopamineProfile.icon from <Ghost> into <DopamineCardDestruction> for collateral weapon breaks (and never hijacks thrown Set cards)', () => {
    const blastProfile = WEAPON_DOPAMINE_PROFILES['blast-powder'];
    expect(blastProfile.icon).toBeTruthy();

    const collateral = render(
      <Ghost
        rect={SAMPLE_RECT}
        card={SAMPLE_CARD}
        broken={true}
        how="shatter"
        color={blastProfile.primaryColor}
        ms={FX_BUDGET.ghostBreakMs.shatter}
        dopamineMax={true}
        dopamineProfile={blastProfile}
      />,
    );
    expect(collateral.getByTestId(`dopamine-destruct-${blastProfile.destruction}`)).toBeTruthy();
    expect(collateral.getByTestId('weapon-icon-stamp')).toBeTruthy();
    expect(collateral.getByTestId(`mock-icon-${blastProfile.icon}`)).toBeTruthy();
    collateral.unmount();

    // Thrown lead Set cards keep their throw flight path (no card destruction stamp)
    const thrown = render(
      <Ghost
        rect={SAMPLE_RECT}
        card={SAMPLE_CARD}
        broken={true}
        how="throw"
        color={blastProfile.primaryColor}
        to={{ x: 240, y: 60 }}
        ms={FX_BUDGET.ghostBreakMs.throw}
        dopamineMax={true}
        dopamineProfile={blastProfile}
      />,
    );
    expect(thrown.queryByTestId('weapon-icon-stamp')).toBeNull();
    thrown.unmount();
  });
});
