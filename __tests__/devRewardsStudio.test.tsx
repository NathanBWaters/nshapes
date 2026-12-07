import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { WardrobeProvider } from '@/context/WardrobeContext';
import { FeedbackProvider } from '@/feedback/FeedbackContext';
import { SettingsSheet } from '@/components/SettingsSheet';
import FightDebugDrawer from '@/adventure/components/FightDebugDrawer';
import {
  RewardsStudioHost,
  closeRewardsStudio,
  isRewardsStudioOpen,
} from '@/dev/RewardsStudioHost';
import {
  buildAdventureRewardPreview,
  buildSummitEndPreview,
  buildSummitFloorRewardPreview,
  REWARD_STUDIO_OUTFITS,
} from '@/dev/rewardsStudioData';

import DevRewardsStudio from '../app/dev/rewards';
import DevSummit from '../app/dev/summit';

const mockRouterPush = jest.fn();
const mockRouterReplace = jest.fn();
let mockSearchParams: Record<string, string | undefined> = {};

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(View, props, props?.children as React.ReactNode);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    },
  );
});

jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: () => ({ setActive: jest.fn(), isActive: false }),
}));

const capturedLoadouts: (Record<string, unknown> | undefined)[] = [];

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text } = require('react-native');
  return {
    FighterAvatar: (props: Record<string, unknown>) => {
      capturedLoadouts.push(props.loadoutOverride as Record<string, unknown> | undefined);
      return ReactActual.createElement(
        Text,
        { testID: props.testID },
        typeof props.character === 'string' ? props.character : 'Fighter',
      );
    },
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) => ReactActual.createElement(Text, null, name),
  };
});

jest.mock('expo-router', () => ({
  router: {
    push: (...args: unknown[]) => mockRouterPush(...args),
    replace: (...args: unknown[]) => mockRouterReplace(...args),
  },
  useLocalSearchParams: () => mockSearchParams,
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>
    <WardrobeProvider>
      <FeedbackProvider>{node}</FeedbackProvider>
    </WardrobeProvider>
  </SafeAreaProvider>
);

describe('Victory, Rewards & Summit Recap Dev Studio (/dev/rewards & /dev/summit)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockSearchParams = {};
    mockRouterPush.mockClear();
    mockRouterReplace.mockClear();
    capturedLoadouts.length = 0;
    closeRewardsStudio();
  });

  afterEach(() => {
    closeRewardsStudio();
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('builds deterministic Adventure, Summit Floor, and 1P-4P Summit End fixtures with all outfit presets', () => {
    expect(REWARD_STUDIO_OUTFITS.map(o => o.id)).toEqual([
      'royal',
      'wizard',
      'cyber',
      'equipped',
      'bare',
    ]);

    const star3 = buildAdventureRewardPreview({ preset: 'star3', fighter: 'Orange Tabby' });
    expect(star3.stars).toBe(3);
    expect(star3.run.status).toBe('won');

    const star1 = buildAdventureRewardPreview({ preset: 'star1', fighter: 'Sly Fox' });
    expect(star1.stars).toBe(1);
    expect(star1.run.fighter).toBe('Sly Fox');

    const unlock = buildAdventureRewardPreview({ preset: 'unlock', fighter: 'Panda' });
    expect(unlock.unlocks.some(u => u.kind === 'fighter' && u.name === 'Sly Fox')).toBe(true);

    const bossFloor = buildSummitFloorRewardPreview({ kind: 'boss', fighter: 'Axolotl' });
    expect(bossFloor.reward.isActBoss).toBe(true);
    expect(bossFloor.reward.weaponOptions.length).toBe(3);
    expect(bossFloor.reward.skillOptions.length).toBeGreaterThan(0);
    expect(bossFloor.reward.evolutionOptions?.length).toBe(3);
    expect(bossFloor.reward.passiveOptions?.length).toBe(3);

    const soloEnd = buildSummitEndPreview({ victory: true, crewSize: 1, fighter: 'Corgi', weaponCount: 1 });
    expect(soloEnd.coopPlayers).toBeNull();
    expect(soloEnd.run.coopPartySize).toBe(1);
    expect(soloEnd.run.weapons).toHaveLength(1);

    const squadEnd = buildSummitEndPreview({
      victory: true,
      crewSize: 8,
      fighter: 'Corgi',
      weaponCount: 6,
      shuffleIdx: 2,
    });
    expect(squadEnd.coopPlayers).toHaveLength(8);
    expect(squadEnd.coopComparison?.players).toHaveLength(8);
    expect(squadEnd.run.coopPartySize).toBe(8);
    expect(squadEnd.run.weapons).toHaveLength(6);
    for (const player of squadEnd.coopPlayers ?? []) {
      expect(player.build?.weapons).toHaveLength(6);
      expect(Object.keys(player.build?.equippedEvolutions ?? {}).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('renders /dev/rewards and switches Adventure Victory presets (1★/2★/3★/Unlock/Defeat), fighters, outfits & replay cleanly', () => {
    const view = render(wrap(<DevRewardsStudio />));

    expect(view.getByTestId('dev-rewards-studio')).toBeTruthy();
    expect(view.getByTestId('rewards-studio-menu')).toBeTruthy();
    expect(view.getByTestId('results-title')).toBeTruthy();

    // Switch through 2★, 1★, Defeat, and First Clear + Unlock
    fireEvent.press(view.getByTestId('rewards-adv-star2'));
    expect(view.getByTestId('results-title')).toBeTruthy();

    fireEvent.press(view.getByTestId('rewards-adv-star1'));
    expect(view.getByTestId('results-title')).toBeTruthy();

    fireEvent.press(view.getByTestId('rewards-adv-defeat'));
    expect(view.getByTestId('results-title')).toBeTruthy();

    // Switch Fighter and Outfit presets and verify loadoutOverride flows to Hero Medallion
    fireEvent.press(view.getByTestId('rewards-fighter-Sly Fox'));
    fireEvent.press(view.getByTestId('rewards-outfit-wizard'));
    expect(capturedLoadouts.some(l => l?.hat === 'wizard_hat')).toBe(true);
    fireEvent.press(view.getByTestId('rewards-outfit-cyber'));
    expect(capturedLoadouts.some(l => l?.eyewear === 'cyber_visor')).toBe(true);
    fireEvent.press(view.getByTestId('rewards-outfit-bare'));
    fireEvent.press(view.getByTestId('rewards-outfit-equipped'));
    fireEvent.press(view.getByTestId('rewards-outfit-royal'));
    expect(capturedLoadouts.some(l => l?.hat === 'royal_crown')).toBe(true);

    // Replay animation
    fireEvent.press(view.getByTestId('rewards-replay-anim'));
    expect(view.getByTestId('results-title')).toBeTruthy();

    // Launch Unlock Reveal directly
    fireEvent.press(view.getByTestId('rewards-open-unlock-reveal'));
    expect(view.getByTestId('unlock-modal')).toBeTruthy();

    // Toggle menu open & collapsed via floating pill
    fireEvent.press(view.getByTestId('rewards-menu-toggle'));
    expect(view.getByTestId('rewards-studio-menu')).toBeTruthy();
    fireEvent.press(view.getByTestId('rewards-menu-close'));
    expect(view.queryByTestId('rewards-studio-menu')).toBeNull();
  });

  it('switches to Summit Floor Rewards (Skirmish / Elite / Act Boss) and Summit End Screen (1P / 3P / 4P + Defeat)', () => {
    const view = render(wrap(<DevRewardsStudio />));

    // Summit Floor Rewards: Skirmish → Elite → Act Boss
    fireEvent.press(view.getByTestId('rewards-floor-skirmish'));
    expect(view.getByTestId('spire-reward-coins')).toBeTruthy();

    fireEvent.press(view.getByTestId('rewards-floor-elite'));
    expect(view.getByTestId('spire-reward-stage-tabs')).toBeTruthy();

    fireEvent.press(view.getByTestId('rewards-floor-boss'));
    expect(view.getByTestId('spire-reward-stage-pill-weapon')).toBeTruthy();
    expect(view.getByTestId('spire-reward-stage-pill-evolution')).toBeTruthy();
    expect(view.getByTestId('spire-reward-stage-pill-passive')).toBeTruthy();

    // Summit End Screen across 1P, 3P, 4P, and Defeat
    fireEvent.press(view.getByTestId('rewards-summit-victory'));
    fireEvent.press(view.getByTestId('rewards-crew-1'));
    expect(view.getByText('SUMMIT CONQUERED!')).toBeTruthy();

    fireEvent.press(view.getByTestId('rewards-crew-3'));
    expect(view.getByText('SUMMIT CONQUERED!')).toBeTruthy();

    fireEvent.press(view.getByTestId('rewards-crew-4'));
    expect(view.getByText('SUMMIT CONQUERED!')).toBeTruthy();

    fireEvent.press(view.getByTestId('rewards-crew-8'));
    expect(view.getByText('SUMMIT CONQUERED!')).toBeTruthy();

    fireEvent.press(view.getByTestId('rewards-summit-defeat'));
    expect(view.getByText('CLIMB ENDED')).toBeTruthy();
  });

  it('launches Highlight Reel and Crew Photo modals directly, tests 1–6 Weapons selector, shuffles crew, and shows ZERO MVP text', () => {
    const view = render(wrap(<DevRewardsStudio />));

    fireEvent.press(view.getByTestId('rewards-crew-3'));
    expect(view.queryByText(/\bMVP\b/i)).toBeNull();
    const beforeSummary = String(
      view.getByTestId('rewards-crew-summary').props.children[1]?.props?.children ?? '',
    );
    expect(beforeSummary).not.toMatch(/\bmvp\b/i);

    // 1–6 Weapons selector updates preview cleanly across 1 weapon -> 6 weapons
    expect(view.getByTestId('rewards-weapon-count-picker')).toBeTruthy();
    fireEvent.press(view.getByTestId('rewards-weapons-1'));
    expect(view.getByText(/ACTIVE CREW PREVIEW · 1 WEAPON EACH/i)).toBeTruthy();

    // Launch Highlight Reel with 1 weapon and verify spotlight shows exactly 1 weapon
    fireEvent.press(view.getByTestId('rewards-launch-reel'));
    expect(view.getByTestId('summit-highlight-reel-modal')).toBeTruthy();
    fireEvent.press(view.getByTestId('summit-reel-next'));
    expect(view.getByTestId('summit-reel-weapon-0')).toBeTruthy();
    expect(view.queryByTestId('summit-reel-weapon-1')).toBeNull();
    expect(view.queryByText(/\bMVP\b/i)).toBeNull();
    fireEvent.press(view.getByTestId('summit-reel-close'));

    // Re-open menu, switch to 6 weapons, shuffle crew, and verify spotlight renders all 6 weapons
    fireEvent.press(view.getByTestId('rewards-menu-toggle'));
    fireEvent.press(view.getByTestId('rewards-weapons-6'));
    expect(view.getByText(/ACTIVE CREW PREVIEW · 6 WEAPONS EACH/i)).toBeTruthy();

    fireEvent.press(view.getByTestId('rewards-shuffle-crew'));
    const afterSummary = String(
      view.getByTestId('rewards-crew-summary').props.children[1]?.props?.children ?? '',
    );
    expect(afterSummary).not.toEqual(beforeSummary);
    expect(afterSummary).not.toMatch(/\bmvp\b/i);

    fireEvent.press(view.getByTestId('rewards-launch-reel'));
    expect(view.getByTestId('summit-highlight-reel-modal')).toBeTruthy();
    fireEvent.press(view.getByTestId('summit-reel-next'));
    for (let i = 0; i < 6; i++) {
      expect(view.getByTestId(`summit-reel-weapon-${i}`)).toBeTruthy();
    }

    // Re-open menu and launch Crew Photo directly
    fireEvent.press(view.getByTestId('rewards-menu-toggle'));
    fireEvent.press(view.getByTestId('rewards-launch-photo'));
    expect(view.getByTestId('summit-group-photo-modal')).toBeTruthy();
    expect(view.queryByText(/\bMVP\b/i)).toBeNull();
  });

  it('provides an unobtrusive floating Dev Switcher on /dev/summit while preserving ?view= query params', () => {
    // 1. Default /dev/summit shows collapsed floating switcher pill that opens quick jumps
    const view = render(wrap(<DevSummit />));
    expect(view.getByTestId('summit-dev-switcher')).toBeTruthy();
    expect(view.queryByTestId('summit-dev-switcher-panel')).toBeNull();

    fireEvent.press(view.getByTestId('summit-dev-switcher-toggle'));
    expect(view.getByTestId('summit-dev-switcher-panel')).toBeTruthy();

    fireEvent.press(view.getByTestId('summit-dev-win-4p'));
    expect(view.getByText('SUMMIT CONQUERED!')).toBeTruthy();

    fireEvent.press(view.getByTestId('summit-dev-switcher-toggle'));
    fireEvent.press(view.getByTestId('summit-dev-open-photo'));
    expect(view.getByTestId('summit-group-photo-modal')).toBeTruthy();

    fireEvent.press(view.getByTestId('summit-dev-switcher-toggle'));
    fireEvent.press(view.getByTestId('summit-dev-open-rewards-studio'));
    expect(mockRouterPush).toHaveBeenCalledWith('/dev/rewards');

    // 2. Existing ?view=victory-coop-reel query param still opens straight into Highlight Reel cleanly
    mockSearchParams = { view: 'victory-coop-reel', seed: '4242' };
    const reelView = render(wrap(<DevSummit />));
    expect(reelView.getByTestId('summit-highlight-reel-modal')).toBeTruthy();
  });

  it('exposes Victory & Summit Studio in SettingsSheet even when __DEV__ is false and opens RewardsStudioHost without Expo Router', () => {
    const g = globalThis as unknown as { __DEV__: boolean };
    const prevDev = g.__DEV__;
    g.__DEV__ = false;

    try {
      const onClose = jest.fn();
      const view = render(
        wrap(
          <>
            <SettingsSheet visible onClose={onClose} />
            <RewardsStudioHost />
          </>,
        ),
      );

      // Lazy-mounted: studio modal is not mounted while closed
      expect(view.queryByTestId('rewards-studio-host-modal')).toBeNull();
      expect(isRewardsStudioOpen()).toBe(false);

      // Even in production PWA (__DEV__ === false), Victory & Summit Studio is visible
      // while dev-only Weapon FX Studio remains hidden
      expect(view.getByTestId('options-dev-rewards-row')).toBeTruthy();
      expect(view.getByText('Victory & Summit Studio')).toBeTruthy();
      expect(view.queryByTestId('options-dev-fx-row')).toBeNull();

      // Tapping OPEN closes SettingsSheet and opens RewardsStudioHost without touching Expo Router
      fireEvent.press(view.getByTestId('options-dev-rewards-open'));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(mockRouterPush).not.toHaveBeenCalled();
      expect(isRewardsStudioOpen()).toBe(true);
      expect(view.getByTestId('rewards-studio-host-modal')).toBeTruthy();
      expect(view.getByTestId('dev-rewards-studio')).toBeTruthy();

      // Adventure Win is active initially
      expect(view.getByTestId('results-title')).toBeTruthy();

      // Switch to Summit Floor Rewards
      fireEvent.press(view.getByTestId('rewards-floor-boss'));
      expect(view.getByTestId('spire-reward-stage-pill-weapon')).toBeTruthy();

      // Switch to Summit Victory across 1P / 2P / 3P / 4P
      fireEvent.press(view.getByTestId('rewards-summit-victory'));
      fireEvent.press(view.getByTestId('rewards-crew-1'));
      expect(view.getByText('SUMMIT CONQUERED!')).toBeTruthy();
      fireEvent.press(view.getByTestId('rewards-crew-2'));
      expect(view.getByText('SUMMIT CONQUERED!')).toBeTruthy();
      fireEvent.press(view.getByTestId('rewards-crew-3'));
      expect(view.getByText('SUMMIT CONQUERED!')).toBeTruthy();
      fireEvent.press(view.getByTestId('rewards-crew-4'));
      expect(view.getByText('SUMMIT CONQUERED!')).toBeTruthy();

      // Launch Highlight Reel & Crew Photo inside RewardsStudioHost
      fireEvent.press(view.getByTestId('rewards-launch-reel'));
      expect(view.getByTestId('summit-highlight-reel-modal')).toBeTruthy();

      fireEvent.press(view.getByTestId('rewards-menu-toggle'));
      fireEvent.press(view.getByTestId('rewards-launch-photo'));
      expect(view.getByTestId('summit-group-photo-modal')).toBeTruthy();

      // Dev-only jump links are omitted in PWA modal mode
      fireEvent.press(view.getByTestId('rewards-menu-toggle'));
      expect(view.queryByTestId('rewards-jump-hub')).toBeNull();

      // Closing returns cleanly to underlying screen
      fireEvent.press(view.getByTestId('rewards-top-back-hub'));
      expect(isRewardsStudioOpen()).toBe(false);
      expect(view.queryByTestId('rewards-studio-host-modal')).toBeNull();
    } finally {
      g.__DEV__ = prevDev;
    }

    mockRouterPush.mockClear();
    const drawer = render(wrap(<FightDebugDrawer initialOpen />));
    fireEvent.press(drawer.getByTestId('debug-open-rewards-studio'));
    expect(mockRouterPush).toHaveBeenCalledWith('/dev/rewards');
  });
});
