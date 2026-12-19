import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Notification, { defaultNotificationDurationMs } from '@/components/Notification';
import { useGuardedFrameCallback } from '@/hooks/useGuardedFrameCallback';
import { REWARD_REVEAL_MS } from '@/components/GameBoard';
import { DEFAULT_REWARD_HOLD_MS, computeRewardRevealHoldMs } from '@/components/RewardReveal';
import { EvoHudPill } from '@/components/EvoBadge';
import { RollingNumber } from '@/components/RollingNumber';
import RoundFunPrompt from '@/components/RoundFunPrompt';
import { ManilaTabs, PaperSlider, ScallopedHeader, StitchedButton, TheaterCurtain } from '@/components/papercraft';
import PointingHand, { pointingHandRippleOpacity } from '@/spotlight/PointingHand';
import { SocialSubModal, WeaponExplainerModal, NO_INSETS } from '@/social/components/socialUi';
import { resolveReplayTheaterPayload } from '@/social/components/ReplayTheaterModal';
import UsernameModal from '@/social/components/UsernameModal';
import RivalComparisonCard from '@/social/components/RivalComparisonCard';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { CARD_MOTION } from '@/components/CardMotion';
import { HOLD, MS, exitMs, textHoldMs } from '@/utils/motion';

const INITIAL_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrapSafe = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={INITIAL_METRICS}>{node}</SafeAreaProvider>
);

const flattenStyle = (style: unknown): Record<string, unknown> =>
  (StyleSheet.flatten(style as never) ?? {}) as Record<string, unknown>;

describe('Shared UI, Social, Spotlight & Papercraft Animation Principles', () => {
  it('Notification derives readable default hold from MS.quick + textHoldMs(words) and exposes ARIA alert', () => {
    expect(defaultNotificationDurationMs('Saved!')).toBe(MS.quick + textHoldMs(1));
    expect(defaultNotificationDurationMs('One two three four five six seven eight nine ten')).toBe(
      MS.quick + textHoldMs(10),
    );
    expect(defaultNotificationDurationMs('One two three four five six seven eight nine ten')).toBeGreaterThan(3500);

    jest.useFakeTimers();
    try {
      const onClose = jest.fn();
      const view = render(<Notification message="Saved cleanly!" type="success" onClose={onClose} />);
      const root = view.UNSAFE_root;
      const alertNode = root.findAll((n: { props?: Record<string, unknown> }) => n.props?.accessibilityRole === 'alert')[0];
      expect(alertNode).toBeTruthy();
      expect(alertNode.props.accessibilityLiveRegion).toBe('polite');
      expect(alertNode.props.pointerEvents).toBe('none');

      act(() => { jest.advanceTimersByTime(1000); });
      expect(onClose).not.toHaveBeenCalled();

      act(() => { jest.advanceTimersByTime(defaultNotificationDurationMs('Saved cleanly!')); });
      expect(onClose).toHaveBeenCalledTimes(1);
      // Synchronous Reanimated completion callback must not leave a rogue fallback timer armed.
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('PointingHand ripple envelope is 0 at rest/approach (p=0) and wrap (p=1), blooming on fingertip contact', () => {
    expect(pointingHandRippleOpacity(0)).toBe(0);
    expect(pointingHandRippleOpacity(0.0005)).toBe(0);
    expect(pointingHandRippleOpacity(1)).toBe(0);
    expect(pointingHandRippleOpacity(0.9995)).toBe(0);
    expect(pointingHandRippleOpacity(0.25)).toBeGreaterThan(0.7);
    expect(pointingHandRippleOpacity(0.5)).toBeGreaterThan(0.5);

    const view = render(<PointingHand x={120} y={240} direction="down" active />);
    expect(view.getByTestId('spotlight-pointing-hand')).toBeTruthy();
    view.unmount();
  });

  it('GameBoard and RewardReveal align on 1500 ms hold with HOLD.flashWordMs floor and tokenized CARD_MOTION.missHoldMs', () => {
    expect(REWARD_REVEAL_MS).toBe(1500);
    expect(DEFAULT_REWARD_HOLD_MS).toBe(REWARD_REVEAL_MS);
    expect(CARD_MOTION.missHoldMs).toBeGreaterThan(0);

    const enterDur = MS.quick;
    const outDur = exitMs(MS.quick);
    expect(computeRewardRevealHoldMs(DEFAULT_REWARD_HOLD_MS, enterDur, outDur)).toBe(DEFAULT_REWARD_HOLD_MS - enterDur - outDur);
    expect(computeRewardRevealHoldMs(DEFAULT_REWARD_HOLD_MS, enterDur, outDur)).toBeGreaterThan(1000);
    // Clamps short holdMs to readable Disney #9 HOLD.flashWordMs floor
    expect(computeRewardRevealHoldMs(320, enterDur, outDur)).toBe(HOLD.flashWordMs);
  });

  it('ReplayTheaterModal atomically retains the active (replay, plan) pair on close without reviving a stale counterpart', () => {
    const fakeReplay = { replayId: 'R1' } as never;
    const fakePlan = { mode: 'adventure' } as never;

    // 1) Open with replay only -> close retains replay only
    const afterReplay = resolveReplayTheaterPayload(fakeReplay, null, { replay: null, plan: null });
    expect(afterReplay).toEqual({ replay: fakeReplay, plan: null });
    expect(resolveReplayTheaterPayload(null, null, afterReplay)).toEqual({ replay: fakeReplay, plan: null });

    // 2) Switch same mounted modal to plan only -> close must NOT revive fakeReplay
    const afterPlan = resolveReplayTheaterPayload(null, fakePlan, afterReplay);
    expect(afterPlan).toEqual({ replay: null, plan: fakePlan });
    expect(resolveReplayTheaterPayload(null, null, afterPlan)).toEqual({ replay: null, plan: fakePlan });

    // 3) Switch back to replay only -> close must NOT revive fakePlan
    const backToReplay = resolveReplayTheaterPayload(fakeReplay, null, afterPlan);
    expect(backToReplay).toEqual({ replay: fakeReplay, plan: null });
    expect(resolveReplayTheaterPayload(null, null, backToReplay)).toEqual({ replay: fakeReplay, plan: null });
  });

  it('EvoHudPill shows delta badge on count change and cleans up timers', () => {
    jest.useFakeTimers();
    try {
      const onPress = jest.fn();
      const view = render(<EvoHudPill count={2} onPress={onPress} testID="evo-test-pill" />);
      expect(view.getByText('2')).toBeTruthy();

      view.rerender(<EvoHudPill count={5} onPress={onPress} testID="evo-test-pill" />);
      expect(view.getByText('+3')).toBeTruthy();

      fireEvent.press(view.getByTestId('evo-test-pill'));
      expect(onPress).toHaveBeenCalledTimes(1);

      act(() => { jest.advanceTimersByTime(1200); });
      expect(view.queryByText('+3')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('PaperSlider uses GPU transform positioning/scale and TactilePressable step buttons', () => {
    const onChange = jest.fn();
    const view = render(<PaperSlider value={0.5} min={0} max={1} step={0.1} label="Music" onChange={onChange} testID="test-paper-slider" />);
    fireEvent.press(view.getByTestId('test-paper-slider-inc'));
    expect(onChange).toHaveBeenCalledWith(0.6);
    fireEvent.press(view.getByTestId('test-paper-slider-dec'));
    expect(onChange).toHaveBeenCalledWith(0.4);

    // Track fill must not animate percentage width dynamically — it stays width: '100%' + transformOrigin left
    const track = view.getByTestId('test-paper-slider-track');
    const fillNodes = track.findAll((n: { props?: Record<string, unknown> }) => flattenStyle(n.props?.style).transformOrigin === 'left center');
    expect(fillNodes.length).toBeGreaterThan(0);
    expect(flattenStyle(fillNodes[0].props.style).width).toBe('100%');
  });

  it('Papercraft StitchedButton, ManilaTabs, ScallopedHeader, and TheaterCurtain render and respond cleanly', () => {
    const onPress = jest.fn();
    const onSelect = jest.fn();
    const onClose = jest.fn();

    const btn = render(<StitchedButton label="Fight" onPress={onPress} disabled testID="stitched-disabled" />);
    expect(btn.getByTestId('stitched-disabled').props.accessibilityState?.disabled).toBe(true);

    const tabs = render(
      <ManilaTabs
        testID="test-tabs"
        activeKey="a"
        onSelect={onSelect}
        tabs={[
          { key: 'a', label: 'Tab A' },
          { key: 'b', label: 'Tab B' },
        ]}
      />,
    );
    fireEvent.press(tabs.getByTestId('test-tabs-b'));
    expect(onSelect).toHaveBeenCalledWith('b');

    const hdr = render(<ScallopedHeader title="Title" onClose={onClose} closeTestID="hdr-close" />);
    fireEvent.press(hdr.getByTestId('hdr-close'));
    expect(onClose).toHaveBeenCalledTimes(1);

    const curtain = render(<TheaterCurtain showPedestal={false} showSpotlight showStars animateReveal testID="test-curtain" />);
    expect(curtain.getByTestId('test-curtain')).toBeTruthy();
  });

  it('SocialSubModal and WeaponExplainerModal wire useModalMotion and close cleanly', () => {
    const onCloseSub = jest.fn();
    const sub = render(
      <SocialSubModal visible insets={NO_INSETS} onClose={onCloseSub} testID="test-sub-modal">
        <RollingNumber value={42} popOnChange testID="sub-rolling" />
      </SocialSubModal>,
    );
    expect(sub.getByTestId('test-sub-modal')).toBeTruthy();
    expect(sub.getByTestId('sub-rolling')).toBeTruthy();
    sub.rerender(
      <SocialSubModal visible={false} insets={NO_INSETS} onClose={onCloseSub} testID="test-sub-modal">
        <RollingNumber value={42} popOnChange testID="sub-rolling" />
      </SocialSubModal>,
    );
    expect(sub.queryByTestId('test-sub-modal')).toBeNull();

    const weapon = getArmoryWeapon('blast-powder');
    expect(weapon).toBeTruthy();
    const onCloseWeapon = jest.fn();
    const wView = render(
      <WeaponExplainerModal
        visible
        weapon={weapon ?? null}
        evolutionUnlockContext="adventure"
        insets={NO_INSETS}
        closeTestID="weapon-close-btn"
        onClose={onCloseWeapon}
      />,
    );
    fireEvent.press(wView.getByTestId('weapon-close-btn'));
    expect(onCloseWeapon).toHaveBeenCalledTimes(1);
  });

  it('RoundFunPrompt, UsernameModal refusal feedback, and RivalComparisonCard render and animate cleanly', () => {
    const onChange = jest.fn();
    const fun = render(<RoundFunPrompt rating="up" tags={[]} onChange={onChange} testIDPrefix="fun-test" />);
    expect(fun.getByTestId('fun-test-saved')).toBeTruthy();
    expect(fun.getByTestId('fun-test-tags')).toBeTruthy();
    fun.rerender(<RoundFunPrompt rating={null} tags={[]} onChange={onChange} testIDPrefix="fun-test" />);
    expect(fun.queryByTestId('fun-test-saved')).toBeNull();

    const onCloseUser = jest.fn();
    const userView = render(wrapSafe(<UsernameModal visible onClose={onCloseUser} testID="test-username" />));
    fireEvent.changeText(userView.getByTestId('username-modal-input'), 'a');
    fireEvent(userView.getByTestId('username-modal-input'), 'submitEditing');
    expect(userView.getByTestId('username-modal-error')).toBeTruthy();

    const rivalView = render(
      <RivalComparisonCard
        selfName="Alice"
        selfFighter="Orange Tabby"
        selfStats={{ dpm: 420, clearMs: 32000, biggestHit: 95, totalDamage: 224, matches: 14, mistakes: 0, stars: 3, victory: true }}
        selfTrace={[{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: 16000, foeHpPct: 0.4, dmg: 134 }, { tMs: 32000, foeHpPct: 0, dmg: 224 }]}
        rival={{
          relation: 'challenged',
          dpmDelta: 40,
          clearMsDelta: -2500,
          biggestHitDelta: 15,
          entry: {
            rank: 1,
            replayId: 'RIVAL1',
            playerId: 'p-rival',
            displayName: 'Bob',
            fighter: 'Sly Fox',
            friendCode: 'FOX123',
            mode: 'adventure',
            scope: 'adventure:1-1',
            seed: 7,
            stats: { dpm: 380, clearMs: 34500, biggestHit: 80, totalDamage: 218, matches: 15, mistakes: 1, stars: 3, victory: true },
            build: { fighter: 'Sly Fox', weapons: [] },
            paceTrace: [{ tMs: 0, foeHpPct: 1, dmg: 0 }, { tMs: 18000, foeHpPct: 0.55, dmg: 98 }, { tMs: 34500, foeHpPct: 0, dmg: 218 }],
            hasRecording: true,
            isSelf: false,
            isFriend: true,
            createdAt: Date.now(),
          },
        }}
        onWatchRival={jest.fn()}
        onRematchRival={jest.fn()}
      />,
    );
    expect(rivalView.getByTestId('rival-comparison-card')).toBeTruthy();
    expect(rivalView.getByTestId('rival-watch-btn')).toBeTruthy();
    expect(rivalView.getByTestId('rival-rematch-btn')).toBeTruthy();
  });

  it('useGuardedFrameCallback does not race FrameCallbackRegistryJS or spawn 0ms fake-timer loops in Jest', () => {
    jest.useFakeTimers();
    try {
      const cb = jest.fn(() => {
        'worklet';
      });
      const active = true;
      const { unmount } = renderHook(() => useGuardedFrameCallback(cb, active, 'test-fake-timer-safety'));
      expect(() => {
        act(() => {
          jest.advanceTimersByTime(500);
        });
      }).not.toThrow();
      expect(jest.getTimerCount()).toBe(0);
      unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});
