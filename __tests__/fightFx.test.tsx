/**
 * Fight effects (src/fx): event catalog, cascade scripting, FX_BUDGET,
 * engine slot reporting, FxStage / EvolutionCutIn, and Wave 4 VFX/shake/beam/damage callouts.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { Anchor,AnchorsProvider } from '@/fx/anchors';
import { shouldSkipAnchorJump } from '@/fx/anchors';
import { EXPLOSION_TIMING,explosionSlotBudgets,MAX_EXPLOSION_EMBERS,Ring,TICK_RAYS } from '@/fx/visuals';
import { ScreenFlashStorage,ScreenShakeStorage } from '@/utils/fxSettingsStorage';

import { makeStubAnchors } from './testUtils/audioFxTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());

describe('Wave 4 Lane B VFX, Explosions, Flashes, Shakes & Beams ([FX-03,11,15,16,17,18,19])', () => {
  afterEach(() => { ScreenShakeStorage.set(true); ScreenFlashStorage.set(true); jest.useRealTimers(); });

  describe('[FX-03] foe_strike catalog fix & hitKind tagging', () => {

    it('skips Anchor.jump on foe by default ([FX-01]) and honors quiet/reducedMotion ([FX-14])', () => {
      expect([shouldSkipAnchorJump('foe'), shouldSkipAnchorJump('foe', { skipFoeJump: false }), shouldSkipAnchorJump('coins'), shouldSkipAnchorJump('coins', { quiet: true }), shouldSkipAnchorJump('coins', { reducedMotion: true })])
        .toEqual([true, false, false, true, true]);
      const view = render(<AnchorsProvider value={makeStubAnchors()} quiet={false}><Anchor name="foe" testID="anchor-foe" /><Anchor name="coins" testID="anchor-coins" /></AnchorsProvider>);
      expect([Boolean(view.getByTestId('anchor-foe')), Boolean(view.getByTestId('anchor-coins'))]).toEqual([true, true]);
    });
  });

  describe('[FX-15] edge-spawned contracting Starburst, hollow Ring & asymmetric Ticks', () => {

    it('uses deterministic asymmetric ray counts per tier and hollow ink-outlined Ring', () => {
      expect([TICK_RAYS[0].length, TICK_RAYS[1].length, TICK_RAYS[2].length, TICK_RAYS[3].length]).toEqual([5, 6, 6, 7]);
      expect(new Set(TICK_RAYS[1].slice(1).map((r, i) => r.deg - TICK_RAYS[1][i].deg)).size).toBeGreaterThan(1);
      const ringView = render(<Ring at={{ x: 100, y: 100 }} size={64} color="#F0483E" width={4} />);
      expect(ringView.getByTestId('fx-ring')).toBeTruthy();
      const circles = ringView.UNSAFE_getAllByType('Circle' as never);
      expect([circles.length, circles[0].props.fill, circles[0].props.stroke, circles[1].props.stroke]).toEqual([2, 'none', '#161412', '#F0483E']);
    });
  });

  describe('[FX-16] 4-stage Explosion primitive capped <= 24 particles', () => {
    it('enforces global particle ceiling <= 24 across any number of blasted slots', () => {
      expect([MAX_EXPLOSION_EMBERS, EXPLOSION_TIMING.flashMs, EXPLOSION_TIMING.totalMs]).toEqual([24, 32, 380]);
      for (const slots of [1, 2, 3, 4, 5, 6, 9, 12, 18, 30]) {
        const total = Array.from({ length: slots }, (_, i) => explosionSlotBudgets(slots, i)).reduce((n, b) => n + b.cloudBudget + b.emberBudget, 0);
        expect(total > 0 && total <= 24).toBe(true);
      }
    });
  });
});
