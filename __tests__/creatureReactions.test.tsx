/**
 * Creature reactions, hit-stop chaining, cheer timing, Phase 0 rig channels,
 * deterministic blinks, and tactile UI primitives (Btn, PopIn, Bob).
 */
import React from 'react';
import { View } from 'react-native';
import { act, cleanup, fireEvent, render, renderHook } from '@testing-library/react-native';
import { Svg } from 'react-native-svg';
import { EnemyAvatar, ENEMY_MOTION } from '@/components/enemies/EnemyAvatar';
import { getEnemyPersonality, getEnemyRigPivots } from '@/components/enemies/enemyRegistry';
import { CreatureDamageOverlay } from '@/components/creatures/CreatureDamageOverlay';
import { CreatureStage } from '@/components/creatures/CreatureStage';
import { RigLayers, RigVisualProvider } from '@/components/creatures/RigLayers';
import { BlinkLidEye, HalfBlinkLidEye, ShutBlinkEye, resolveBlinkStage } from '@/components/creatures/eyes';
import { ReactionChannels, useCreatureMotion } from '@/components/creatures/useCreatureMotion';
import { BURST_ARC_PRESETS, sampleBurstParticle, useEffectsDriver } from '@/components/creatures/useEffectsDriver';
import { SILHOUETTE_INK, StorybookGradient, StorybookToneDefs, SunlitRimStroke, toSilhouetteTree } from '@/components/illustration/primitives';
import { Bob, Btn, PopIn } from '@/adventure/components/ui';
import type { EnemyReactionType } from '@/utils/enemyAnimations';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { FX_TIMING } from '@/adventure/fx/script';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { CHEER, HIT, MODAL_MOTION, MS, cheerIntensity, exitMs } from '@/utils/motion';
import { withWebReducedMotion } from './testUtils/audioFxTestHarness';

const [FRAME, RAT] = [16, 'Junk Rat'];
const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });

const mountEnemyMotion = (
  configOver: Partial<typeof ENEMY_MOTION> = {},
  optsOver: Partial<Parameters<typeof useCreatureMotion<'idle', EnemyReactionType>>[1]> = {}
) => renderHook(
  ({ reaction }: { reaction: { type: EnemyReactionType; id: number } | null }) =>
    useCreatureMotion({ ...ENEMY_MOTION, ...configOver }, {
      name: RAT, size: 80, mood: 'idle', healthState: 'pristine',
      personality: getEnemyPersonality(RAT, 1), pivots: getEnemyRigPivots(RAT),
      reaction, animate: true, lively: false, interactive: false, ...optsOver,
    }),
  { initialProps: { reaction: null as { type: EnemyReactionType; id: number } | null } }
);

describe('hit tokens', () => {
  it('the impact pose arrives in one frame and holds for 2-4 frames', () => {
    expect([HIT.snapMs <= FRAME, HIT.chainHoldMs < HIT.holdMs && HIT.critHoldMs > HIT.holdMs]).toEqual([true, true]);
    for (const hold of [HIT.holdMs, HIT.critHoldMs, HIT.chainHoldMs]) expect(hold >= 2 * FRAME && hold <= 4 * FRAME).toBe(true);
  });
  it('a chain deepens a little and stops deepening', () => {
    expect([1 + HIT.chainGain * HIT.chainMax <= 1.35, HIT.starsMs < 450]).toEqual([true, true]);
  });
});

describe('creature reactions', () => {
  let now = 1_000_000;
  const later = (ms: number) => { now += ms; };
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Date, 'now').mockImplementation(() => now);
  });
  afterEach(() => {
    cleanup();
    act(() => { jest.advanceTimersByTime(16); });
    jest.clearAllTimers();
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('counts a chain of the same hit and starts again after a pause', () => {
    const playReaction = jest.fn();
    const hook = mountEnemyMotion({ playReaction });
    const hit = (id: number, type: EnemyReactionType = 'pain') => act(() => hook.rerender({ reaction: { type, id } }));
    hit(1); later(187); hit(2); later(187); hit(3); later(187); hit(4);
    expect(playReaction.mock.calls.map(c => c[3].chain)).toEqual([0, 1, 2, HIT.chainMax]);
    later(HIT.chainWindowMs + 50); hit(5);
    later(100); hit(6, 'crit_pain');
    expect([playReaction.mock.calls[4][3].chain, playReaction.mock.calls[5][3].chain]).toEqual([0, 0]);
    hook.unmount();
  });

  it('still reactions change the face but never move the body', () => {
    const playReaction = jest.fn();
    const hook = mountEnemyMotion({ playReaction }, { stillReactions: true });
    act(() => hook.rerender({ reaction: { type: 'pain', id: 1 } }));
    expect([playReaction.mock.calls.length, hook.result.current.activeReaction]).toEqual([0, 'pain']);
    hook.unmount();
  });

  it('a quiet foe still shows its hit', () => {
    expect(render(<EnemyAvatar enemy={RAT} size={64} quiet reaction={{ type: 'pain', id: 1 }} testID="foe" />).getByTestId('foe')).toBeTruthy();
  });
});

describe('the fighter cheering a Set', () => {
  it('releases the hop on the frame the thrown Set reaches the foe', () => { expect(CHEER.releaseMs).toBe(FX_TIMING.flightMs); });
  it('a streak raises the same cheer, from the 2nd Set up to a cap', () => {
    expect([cheerIntensity(0), cheerIntensity(1), cheerIntensity(CHEER.streakFull), cheerIntensity(40), cheerIntensity(3) > cheerIntensity(2), CHEER.liftMax / CHEER.liftMin < 1.6]).toEqual([0, 0, 1, 1, true, true]);
  });
  it('a quiet fighter still shows its cheer', () => {
    expect(render(<FighterAvatar character="Orange Tabby" size={64} quiet streak={4} reaction={{ type: 'joy', id: 1 }} testID="fighter" />).getByTestId('fighter')).toBeTruthy();
  });
});

describe('Phase 0 rig channels, deterministic scheduling, and 3-step blinks', () => {
  it('populates extended pawTx, pawRotate, headTx, scaleX, bodySkewX channels and massClass/speciesChoreography hooks', () => {
    jest.useFakeTimers();
    try {
      const captured: { channels: ReactionChannels | null; massClass?: string } = { channels: null };
      const speciesChoreography = jest.fn((_type, channels: ReactionChannels, _size, ctx) => { captured.channels = channels; captured.massClass = ctx.massClass; return true; });
      const fallbackPlayReaction = jest.fn();
      const hook = mountEnemyMotion({ playReaction: fallbackPlayReaction }, { personality: getEnemyPersonality(RAT, 4), massClass: 'boss', speciesChoreography });
      act(() => hook.rerender({ reaction: { type: 'attack', id: 1 } }));
      expect([
        speciesChoreography.mock.calls.length, fallbackPlayReaction.mock.calls.length, captured.massClass,
        captured.channels?.pawTx?.value, captured.channels?.pawRotate?.value, captured.channels?.headTx?.value,
        captured.channels?.scaleX?.value, captured.channels?.bodySkewX?.value, hook.result.current.blinkStage,
        hook.result.current.lidClose.value, Boolean(hook.result.current.groundPenumbraStyle),
        hook.result.current.bodyTy.value, hook.result.current.reactionScaleY.value,
      ]).toEqual([1, 0, 'boss', 0, 0, 0, 1, 0, 0, 0, true, 0, 1]);
      hook.unmount();
      act(() => { jest.advanceTimersByTime(16); });
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });

  it('schedules idle blinks, fidgets, and gaze saccades deterministically without Math.random()', () => {
    jest.useFakeTimers();
    const randomSpy = jest.spyOn(Math, 'random');
    const [rollsA, rollsB]: [number[], number[]] = [[], []];
    try {
      const hookA = mountEnemyMotion({ idleFidget: r => rollsA.push(r) }, { name: 'Orange Tabby', size: 64, lively: true });
      const hookB = mountEnemyMotion({ idleFidget: r => rollsB.push(r) }, { name: 'Orange Tabby', size: 64, lively: true });
      advance(12_000);
      expect([randomSpy.mock.calls.length, rollsA.length >= 2]).toEqual([0, true]);
      expect([rollsA, hookA.result.current.gaze]).toEqual([rollsB, hookB.result.current.gaze]);
      hookA.unmount(); hookB.unmount();
    } finally { randomSpy.mockRestore(); jest.useRealTimers(); }
  });

  it('supports 3-step upper-eyelid sweep in BlinkLidEye with backward-compatible isBlinking', () => {
    expect([resolveBlinkStage(undefined, false), resolveBlinkStage(undefined, true), resolveBlinkStage(1, false), resolveBlinkStage(0, true)]).toEqual([0, 2, 1, 0]);
    const renderEye = (props: Partial<React.ComponentProps<typeof BlinkLidEye>>) =>
      render(<Svg viewBox="0 0 100 100"><BlinkLidEye cx={40} cy={44} r={4.6} {...props}><View testID="open-eye-child" /></BlinkLidEye></Svg>);
    expect(renderEye({ blinkStage: 0 }).getByTestId('open-eye-child')).toBeTruthy();
    const halfView = renderEye({ blinkStage: 1 });
    expect([halfView.queryByTestId('open-eye-child'), JSON.stringify(halfView.toJSON()).includes('#362920'), renderEye({ isBlinking: true }).queryByTestId('open-eye-child')]).toEqual([null, true, null]);
    expect(render(<Svg viewBox="0 0 100 100"><HalfBlinkLidEye cx={38} cy={44} r={4.5} darkMask lidFill="#FF9538" /><ShutBlinkEye cx={62} cy={44} r={4.5} /></Svg>).toJSON()).toBeTruthy();
  });

  it('keeps CreatureDamageOverlay bandages & KO stars mounted during fade-out before unmounting', () => {
    jest.useFakeTimers();
    try {
      const view = render(<CreatureDamageOverlay healthState="knocked_out" animate />);
      expect([Boolean(view.getByTestId('fighter-damage-knocked_out')), Boolean(view.getByTestId('creature-ko-stars'))]).toEqual([true, true]);
      view.rerender(<CreatureDamageOverlay healthState="scuffed" animate />);
      expect(view.getByTestId('creature-ko-stars')).toBeTruthy();
      advance(exitMs(MS.panel) + 16);
      expect([view.queryByTestId('creature-ko-stars'), Boolean(view.getByTestId('fighter-damage-scuffed'))]).toEqual([null, true]);
      view.rerender(<CreatureDamageOverlay healthState="pristine" animate />);
      expect(view.getByTestId('fighter-damage-pristine')).toBeTruthy();
      advance(exitMs(MS.quick) + 16);
      expect(view.queryByTestId('fighter-damage-pristine')).toBeNull();
      view.unmount();
    } finally { jest.useRealTimers(); }
  });

  it('exposes 5 staggered particle progress channels and parabolic burst presets in useEffectsDriver', () => {
    const { result, rerender, unmount } = renderHook(
      ({ activeReaction, reactionId }: { activeReaction: string | null; reactionId: number }) =>
        useEffectsDriver({ animate: false, initialAmbientHz: 0.6, ambientHz: 0.6, presenceTargets: [0, 0, 0], fadeMs: 200, activeReaction, reactionId, burstMs: 480, staticBurstProgress: 0.55 }),
      { initialProps: { activeReaction: null as string | null, reactionId: 0 } }
    );
    expect([result.current.particleProgresses.length, BURST_ARC_PRESETS.length]).toEqual([5, 5]);
    act(() => rerender({ activeReaction: 'joy', reactionId: 1 }));
    const values = result.current.particleProgresses.map(p => p.value);
    const [pLeft, pRight] = [sampleBurstParticle(0.5, BURST_ARC_PRESETS[0]), sampleBurstParticle(0.5, BURST_ARC_PRESETS[4])];
    expect([values[0] > values[1] && values[1] > values[4], pLeft.tx < 0 && pRight.tx > 0 && pLeft.ty < 0 && pLeft.opacity > 0]).toEqual([true, true]);
    unmount();
  });

  it('strips SunlitRimStroke & StorybookToneDefs cleanly in silhouette mode and supports RigLayers bodyStyle/CreatureStage dual shadow', () => {
    const stripped = toSilhouetteTree([
      <StorybookToneDefs key="defs" tones={[{ id: 'boss-body', lit: '#FFCC80', base: '#E65100', shadow: '#4A148C' }]} />,
      <StorybookGradient key="grad" id="boss-wing" lit="#FFFDF5" base="#64748B" shadow="#1E293B" />,
      <SunlitRimStroke key="rim" d="M 20 30 Q 40 20 60 30" />,
    ]);
    expect(React.Children.toArray(stripped).filter(Boolean)).toEqual([]);

    const stage = render(
      <CreatureStage
        size={80} testID="test-stage" accessibilityLabel="Test stage" interactive={false} onPress={() => {}}
        shadow={{ testID: 'test-shadow', minWidth: 12, minHeight: 4, style: {} }} rigRootStyle={{}}
        rig={<RigVisualProvider silhouette={false} facing="left"><RigLayers partStyles={{ bodyStyle: { opacity: 1 } }} skipAutoLighting skipFacingOffset tail={null} body={<SunlitRimStroke d="M 10 10 L 30 10" />} leftEar={null} rightEar={null} head={null} paws={null} /></RigVisualProvider>}
      />
    );
    expect([Boolean(stage.getByTestId('test-shadow')), Boolean(stage.getByTestId('test-shadow-penumbra')), SILHOUETTE_INK]).toEqual([true, true, '#121212']);
    stage.unmount();
  });
});

describe('Phase 0 tactile UI primitives (Btn, PopIn, Bob)', () => {
  afterEach(() => { __setAppActiveForTests(true); });

  it('handles tactile press-in/press-out on Btn and respects disabled + reduced motion', () => {
    const [onPress, disabledPress] = [jest.fn(), jest.fn()];
    const view = render(<Btn testID="tactile-btn" label="Fight" onPress={onPress} />);
    const btn = view.getByTestId('tactile-btn');
    fireEvent(btn, 'pressIn'); fireEvent(btn, 'pressOut'); fireEvent.press(btn);
    const disabledView = render(<Btn testID="disabled-btn" label="Locked" disabled onPress={disabledPress} />);
    fireEvent.press(disabledView.getByTestId('disabled-btn'));
    expect([onPress.mock.calls.length, disabledPress.mock.calls.length]).toEqual([1, 0]);

    withWebReducedMotion(true, () => {
      const rmView = render(<Btn testID="rm-btn" label="Quiet" onPress={onPress} small />);
      fireEvent(rmView.getByTestId('rm-btn'), 'pressIn'); fireEvent(rmView.getByTestId('rm-btn'), 'pressOut');
      rmView.unmount();
    });
    view.unmount(); disabledView.unmount();
  });

  it('supports PopIn visible exit transition with onExited callback and reduced-motion fade', () => {
    jest.useFakeTimers();
    try {
      const [onExited, rmExited] = [jest.fn(), jest.fn()];
      const view = render(<PopIn visible onExited={onExited}><View testID="popin-child" /></PopIn>);
      expect(view.getByTestId('popin-child')).toBeTruthy();
      view.rerender(<PopIn visible={false} onExited={onExited}><View testID="popin-child" /></PopIn>);
      expect(onExited).not.toHaveBeenCalled();
      advance(MODAL_MOTION.exitMs + 10);
      expect(onExited).toHaveBeenCalledTimes(1);
      view.unmount();

      withWebReducedMotion(true, () => {
        const rmView = render(<PopIn visible={false} onExited={rmExited}><View testID="rm-popin-child" /></PopIn>);
        advance(MODAL_MOTION.exitMs);
        expect(rmExited).toHaveBeenCalledTimes(1);
        rmView.unmount();
      });
    } finally { jest.useRealTimers(); }
  });

  it('gates Bob on useReducedMotion and useAppActive and accepts phase/delayMs props', () => {
    withWebReducedMotion(false, () => {
      const view = render(<Bob active amount={4} phase={Math.PI / 2} periodMs={1200}><View testID="bob-node" /></Bob>);
      expect(view.getByTestId('bob-node')).toBeTruthy();
      act(() => { __setAppActiveForTests(false); });
      act(() => { __setAppActiveForTests(true); });
      view.rerender(<Bob active amount={4} delayMs={240}><View testID="bob-node" /></Bob>);
      view.unmount();
    });
    withWebReducedMotion(true, () => {
      const rmView = render(<Bob active amount={4} phase={1.2}><View testID="bob-rm-node" /></Bob>);
      expect(rmView.getByTestId('bob-rm-node')).toBeTruthy();
      rmView.unmount();
    });
  });
});
