import React from 'react';
import { render } from '@testing-library/react-native';
import { ALIEN_CODE_MOTION_EFFECTS,AlienCodeMotionLayer,AlienStandeeRig,alienHitTierFromLegacyHitTier,clearRuntimeAlienRegistryForTest,resolvePlaneEffects } from '@/components/enemies';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { resetPerfViolations } from '@/utils/perfWatchdog';

const mockUseFrameCallback = jest.fn();
const mockSetActive = jest.fn();
const mockUseSharedValue = jest.fn();
const mockUseAnimatedStyle = jest.fn();

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true, ...actual, default: actual.default ?? actual,
    useSharedValue: (init: unknown) => { mockUseSharedValue(init); return actual.useSharedValue(init); },
    useAnimatedStyle: (fn: () => unknown) => { mockUseAnimatedStyle(fn); return actual.useAnimatedStyle(fn); },
    useFrameCallback: (...args: unknown[]) => {
      mockUseFrameCallback(...args);
      if (typeof actual.useFrameCallback === 'function') {
        const handle = actual.useFrameCallback(...args);
        if (handle && typeof handle.setActive === 'function') {
          const orig = handle.setActive;
          return { ...handle, setActive: (next: boolean) => { mockSetActive(next); return orig(next); } };
        }
        return handle;
      }
      return { setActive: mockSetActive, callbackId: 0, isActive: Boolean(args[1] ?? true) };
    },
  };
});
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

beforeEach(() => {
  __setAppActiveForTests(true); clearRuntimeAlienRegistryForTest(); resetPerfViolations();
  for (const fn of [mockUseFrameCallback, mockSetActive, mockUseSharedValue, mockUseAnimatedStyle]) fn.mockClear();
});
afterEach(() => { __setAppActiveForTests(true); clearRuntimeAlienRegistryForTest(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('Alien Enemy Types, Thresholds, and Registry Contracts', () => {

  it('maps legacy HitTier (0..3) and crit fallback cleanly when numeric damage is omitted', () => {
    const cases: [Parameters<typeof alienHitTierFromLegacyHitTier>[0], boolean, string][] = [
      [0, false, 'light'], [0, true, 'medium'], [1, false, 'medium'], [2, false, 'medium'], [3, false, 'heavy'], [undefined, false, 'light'], [undefined, true, 'medium'],
    ];
    for (const [tier, crit, expected] of cases) expect(alienHitTierFromLegacyHitTier(tier, crit)).toBe(expected);
  });

  it('splits back/front code motion effects properly, gates dizzy_stars strictly on defeat, and keeps closeup clean', () => {
    const effects = ['ufo_hover_beam', 'orbiting_cards', 'rotating_eye', 'lightning_halo', 'dizzy_stars'] as const;
    expect([
      resolvePlaneEffects(effects, 'back', false, false), resolvePlaneEffects(effects, 'front', false, false),
      resolvePlaneEffects(['brain_pulse'], 'front', true, false), resolvePlaneEffects(['standee_pedestal', 'dizzy_stars'], 'front', true, false),
      resolvePlaneEffects(effects, 'back', false, true), resolvePlaneEffects(effects, 'front', false, true),
    ]).toEqual([
      ['ufo_hover_beam', 'orbiting_cards', 'lightning_halo'], ['orbiting_cards', 'rotating_eye', 'lightning_halo'],
      ['dizzy_stars'], ['dizzy_stars'], [], [],
    ]);
  });
});

describe('AlienStandeeRig 3-Tier Hit-Reaction State Machine & Closeup Rendering', () => {

  it('renders graceful papercraft SVG fallback when an alien slug has no generated WebP assets yet', () => {
    const view = render(<AlienStandeeRig slug="unbuilt-cosmic-alien" enemyName="Unbuilt Cosmic Alien" size={80} hp={100} maxHp={100} codeMotionLayers={['orbiting_cards', 'brain_pulse']} />);
    expect([Boolean(view.getByTestId('alien-pose-idle')), Boolean(view.getByTestId('alien-standee-fallback')), view.queryByTestId('alien-standee-image')]).toEqual([true, true, null]);
    view.rerender(<AlienStandeeRig slug="unbuilt-cosmic-alien" enemyName="Unbuilt Cosmic Alien" size={80} hp={10} maxHp={100} lastHitDamage={320} hitReactionNonce={1} quiet />);
    expect([Boolean(view.getByTestId('alien-pose-hit_heavy')), Boolean(view.getByTestId('alien-standee-fallback'))]).toEqual([true, true]);
  });

  it('renders all 10 AlienCodeMotionLayer effects cleanly across back/front planes and hides them in silhouette mode', () => {
    const backView = render(<AlienCodeMotionLayer layer="back" effects={ALIEN_CODE_MOTION_EFFECTS} size={96} seedKey="finale-boss" />);
    for (const id of ['standee-pedestal', 'ufo-beam', 'brain-pulse', 'lightning-halo-back', 'orbiting-cards-back', 'orbiting-shapes-back']) expect(backView.getByTestId(`alien-motion-${id}`)).toBeTruthy();
    backView.unmount();

    const frontView = render(<AlienCodeMotionLayer layer="front" effects={ALIEN_CODE_MOTION_EFFECTS} size={96} seedKey="finale-boss" defeated />);
    for (const id of ['orbiting-cards', 'orbiting-shapes', 'rotating-eye', 'lightning-halo-front', 'musical-notes', 'spark-burst', 'dizzy-stars']) expect(frontView.getByTestId(`alien-motion-${id}`)).toBeTruthy();
    frontView.unmount();

    expect(render(<AlienCodeMotionLayer layer="front" effects={ALIEN_CODE_MOTION_EFFECTS} size={96} silhouette />).toJSON()).toBeNull();
  });
});
