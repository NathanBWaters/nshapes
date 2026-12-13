import React from 'react';
import { Text, View } from 'react-native';
import { render, renderHook, fireEvent, act, within } from '@testing-library/react-native';
import { FighterAvatar, FIGHTER_MOTION } from '@/components/fighters/FighterAvatar';
import { EnemyAvatar, ENEMY_MOTION } from '@/components/enemies/EnemyAvatar';
import { getEnemyPersonality, getEnemyRigPivots } from '@/components/enemies/enemyRegistry';
import { useCreatureMotion } from '@/components/creatures/useCreatureMotion';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import { BLINK, CREATURE_ACTING, ENEMY_ATTACK, HIT, THROW, hitstopHoldMs } from '@/utils/motion';
import { CHARACTERS } from '@/utils/gameDefinitions';
import { getFighterHealthState, FIGHTER_MOOD_MOTION, resolveFighterAmbientMood, resolveFighterExpression } from '@/utils/fighterAnimations';
import { TAU, advancePhase, computeVolumePreservedScale, createSecondOrderState, sampleOrganicBreath, sampleOverlappingWave, stepSecondOrder } from '@/utils/proceduralMotion';
import { getFighterPersonality } from '@/components/fighters/fighterRegistry';
import { computeMoodLoopRates, computeMoodPoseTargets } from '@/utils/creatureAnimations';
import { createNewSave } from '@/adventure/progress';
import { getLevel } from '@/adventure/data/levels';
import AdventureRun from '@/adventure/components/AdventureRun';
import Camp from '@/adventure/components/Camp';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import { CHARACTERS as RIG_CHARACTERS } from '@/rig/characters';
import { computeRigBattleWearLayout } from '@/rig/RigBattleWear';
import { makeReactionChannels } from './testUtils/audioFxTestHarness';
import { wrapSafeArea } from './testUtils/mockPresets';

const mockWithTiming = jest.fn();
const mockWithDelay = jest.fn();
const mockWithRepeat = jest.fn();
const mockCancelAnimation = jest.fn();

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true, ...actual, default: actual.default ?? actual,
    withTiming: (...a: unknown[]) => { mockWithTiming(...a); return actual.withTiming(...a); },
    withDelay: (...a: unknown[]) => { mockWithDelay(...a); return actual.withDelay(...a); },
    withRepeat: (...a: unknown[]) => { mockWithRepeat(...a); return actual.withRepeat(...a); },
    cancelAnimation: (...a: unknown[]) => { mockCancelAnimation(...a); return actual.cancelAnimation(...a); },
    useFrameCallback: (cb: unknown, autostart = true) => ({ setActive: jest.fn(), callbackId: 0, isActive: Boolean(autostart), cb }),
  };
});
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconFallbackView());
jest.mock('@/components/GameBoard', () => {
  const { View: RNView, Pressable: RNPressable } = require('react-native');
  return function MockGameBoard({ cards, onMatch, onInvalidSelection }: {
    cards: unknown[]; onMatch: (c: unknown[], r: { points: number }[]) => void; onInvalidSelection: (c: unknown[]) => void;
  }) {
    return (
      <RNView testID="mock-game-board">
        <RNPressable testID="mock-board-match" onPress={() => onMatch(cards.slice(0, 3), [{ points: 3 }])} />
        <RNPressable testID="mock-board-mistake" onPress={() => onInvalidSelection(cards.slice(0, 3))} />
      </RNView>
    );
  };
});

const clearAnimMocks = () => { for (const fn of [mockWithTiming, mockWithDelay, mockWithRepeat, mockCancelAnimation]) fn.mockClear(); };
const timingVals = () => mockWithTiming.mock.calls.map(([v]) => v as number);
const delayArgs = () => mockWithDelay.mock.calls.map(([ms]) => ms);

describe('Fighter Animation System', () => {
  describe('getFighterHealthState (progressive wear-and-tear)', () => {
    it('maps standard 3-heart fighter health cleanly', () => {
      expect([3, 2, 1, 0, -1].map(h => getFighterHealthState(h, 3))).toEqual(['pristine', 'scuffed', 'critical', 'knocked_out', 'knocked_out']);
    });
    it('maps 4+ heart fighters through all 5 wear tiers (including battered)', () => {
      expect([4, 3, 2, 1, 0].map(h => getFighterHealthState(h, 4))).toEqual(['pristine', 'scuffed', 'battered', 'critical', 'knocked_out']);
      expect([8, 6, 4, 2].map(h => getFighterHealthState(h, 8))).toEqual(['pristine', 'scuffed', 'battered', 'critical']);
    });
    it('defaults omitted health to pristine', () => { expect(getFighterHealthState(undefined, 3)).toBe('pristine'); });
  });

  describe('resolveFighterAmbientMood', () => {
    it('prioritizes defeat at 0 HP and urgent clock-panic at <=10s', () => {
      expect([
        resolveFighterAmbientMood({ health: 0, remainingTime: 50, selectedCount: 2 }),
        resolveFighterAmbientMood({ health: 2, remainingTime: 8, score: 5, targetScore: 15, selectedCount: 2 }),
        resolveFighterAmbientMood({ health: 2, remainingTime: 8, score: 15, targetScore: 15, selectedCount: 0 }),
      ]).toEqual(['defeat', 'urgent', 'idle']);
    });
    it('responds to card selection curiosity (1) and anticipation (2)', () => {
      expect([1, 2].map(selectedCount => resolveFighterAmbientMood({ health: 3, selectedCount }))).toEqual(['curious', 'anticipation']);
    });
    it('enters streak at 3+ consecutive matches and sleepy when board is idle', () => {
      expect([
        resolveFighterAmbientMood({ health: 3, streak: 3, isBoardIdle: true }),
        resolveFighterAmbientMood({ health: 3, streak: 2, isBoardIdle: true }),
        resolveFighterAmbientMood({ health: 3 }),
      ]).toEqual(['streak', 'sleepy', 'idle']);
    });
  });

  describe('resolveFighterExpression', () => {
    it('gives one-shot reactions priority over resting states', () => {
      expect([
        resolveFighterExpression({ healthState: 'critical', mood: 'idle', activeReaction: 'joy', isBlinking: false }),
        resolveFighterExpression({ healthState: 'pristine', mood: 'idle', activeReaction: 'pain', isBlinking: true }),
        resolveFighterExpression({ healthState: 'scuffed', mood: 'idle', activeReaction: 'relief', isBlinking: false }),
      ]).toEqual(['happy', 'wince', 'relieved']);
    });
    it('reflects progressive grit expressions as health drops when idle', () => {
      const states = ['pristine', 'scuffed', 'battered', 'critical'] as const;
      expect(states.map(healthState => resolveFighterExpression({ healthState, mood: 'idle', activeReaction: null, isBlinking: false }))).toEqual(['normal', 'determined', 'bruised_grit', 'bruised_grit']);
      expect(resolveFighterExpression({ healthState: 'knocked_out', mood: 'idle', activeReaction: 'joy', isBlinking: false })).toBe('ko');
    });
  });

  describe('FighterAvatar component & bespoke creature rigs', () => {
    it('renders all 6 playable characters plus fallback character cleanly', () => {
      for (const character of CHARACTERS) {
        const { getByTestId, unmount } = render(<FighterAvatar character={character} size={64} testID={`avatar-${character.name}`} />);
        expect([Boolean(getByTestId(`avatar-${character.name}`)), getFighterPersonality(character.name).name]).toEqual([true, character.name]);
        unmount();
      }
      expect(render(<FighterAvatar character="Mystery Capybara" size={64} testID="avatar-fallback" />).getByTestId('avatar-fallback')).toBeTruthy();
    });

    it('progressively adds battle wear-and-tear overlays as health decreases', () => {
      const { queryByTestId, rerender } = render(<FighterAvatar character="Panda" health={4} maxHealth={4} />);
      expect([queryByTestId('fighter-damage-pristine'), queryByTestId('fighter-damage-scuffed')]).toEqual([null, null]);
      for (const [hp, tier] of [[3, 'scuffed'], [2, 'battered'], [1, 'critical'], [0, 'knocked_out']] as const) {
        rerender(<FighterAvatar character="Panda" health={hp} maxHealth={4} />);
        expect(queryByTestId(`fighter-damage-${tier}`)).toBeTruthy();
      }
    });

    it('renders match joy, mistake pain, phew relief, and streak badge overlays', () => {
      const { getByTestId, rerender } = render(<FighterAvatar character="Sly Fox" framed streak={3} reaction={{ type: 'joy', id: 1 }} />);
      expect([Boolean(getByTestId('fighter-fx-joy')), Boolean(getByTestId('fighter-streak-badge'))]).toEqual([true, true]);
      rerender(<FighterAvatar character="Emperor Penguin" framed streak={0} reaction={{ type: 'pain', id: 2 }} />);
      expect(getByTestId('fighter-fx-pain')).toBeTruthy();
      rerender(<FighterAvatar character="Axolotl" framed reaction={{ type: 'relief', id: 3 }} />);
      expect(getByTestId('fighter-fx-relief')).toBeTruthy();
    });

    it('supports tap-to-pet blush and 5-tap dizzy_joy zoomie easter egg', () => {
      const onPet = jest.fn();
      const { getByTestId } = render(<FighterAvatar character="Corgi" interactive onPet={onPet} testID="corgi" />);
      const pressable = getByTestId('corgi-pressable');
      fireEvent.press(pressable);
      expect(onPet).toHaveBeenLastCalledWith('pet');
      expect(getByTestId('fighter-fx-pet')).toBeTruthy();
      for (let i = 0; i < 4; i++) fireEvent.press(pressable);
      expect(onPet).toHaveBeenLastCalledWith('dizzy_joy');
      expect(getByTestId('fighter-fx-dizzy_joy')).toBeTruthy();
    });
  });

  describe('useFighterConductor gameplay hook', () => {
    function ConductorHarness({ health, maxHealth = 3, onReady }: { health: number; maxHealth?: number; onReady: (api: ReturnType<typeof useFighterConductor>) => void }) {
      const api = useFighterConductor({ health, maxHealth, remainingTime: 45, score: 3, targetScore: 12, isActiveRound: true });
      onReady(api);
      return <View><Text testID="mood">{api.mood}</Text><Text testID="reaction">{api.reaction?.type ?? 'none'}</Text><Text testID="streak">{String(api.streak)}</Text></View>;
    }

    it('cheers every Set the same way (a streak raises it, never a spin) and resets on mistake', () => {
      let latest!: ReturnType<typeof useFighterConductor>;
      const { getByTestId } = render(<ConductorHarness health={3} onReady={api => { latest = api; }} />);
      for (const n of ['1', '2', '3']) {
        act(() => { latest.triggerMatch(); });
        expect([getByTestId('reaction').props.children, getByTestId('streak').props.children]).toEqual(['joy', n]);
      }
      expect(getByTestId('mood').props.children).toBe('streak');
      act(() => { latest.triggerMistake(); });
      expect([getByTestId('reaction').props.children, getByTestId('streak').props.children]).toEqual(['pain', '0']);
    });

    it('automatically triggers pain on external HP loss and heal on HP gain', () => {
      let latest!: ReturnType<typeof useFighterConductor>;
      const { getByTestId, rerender } = render(<ConductorHarness health={3} maxHealth={4} onReady={api => { latest = api; }} />);
      rerender(<ConductorHarness health={2} maxHealth={4} onReady={api => { latest = api; }} />);
      expect(getByTestId('reaction').props.children).toBe('pain');

      const realNow = Date.now;
      Date.now = () => realNow() + 500;
      try {
        rerender(<ConductorHarness health={3} maxHealth={4} onReady={api => { latest = api; }} />);
        expect(getByTestId('reaction').props.children).toBe('heal');
      } finally { Date.now = realNow; }

      act(() => { latest.setSelectedCount(2); });
      expect(getByTestId('mood').props.children).toBe('anticipation');
    });
  });

  describe('Adventure Mode v2 integration', () => {
    it('renders pristine FighterAvatar in heartless tutorial level 1-1', () => {
      const { getByTestId, queryByTestId } = render(
        wrapSafeArea(<AdventureRun level={getLevel('1-1')} save={createNewSave()} seed={12345} onFinish={() => {}} onQuit={() => {}} onRestart={() => {}} onCoachMarkSeen={() => {}} />)
      );
      expect(getByTestId('adventure-run-fighter').props.accessibilityLabel).toContain('pristine');
      expect(queryByTestId('fighter-damage-knocked_out')).toBeNull();
      for (const [btn, fx] of [['mock-board-match', 'throw'], ['mock-board-match', 'throw'], ['mock-board-match', 'joy'], ['mock-board-mistake', 'pain']] as const) {
        fireEvent.press(getByTestId(btn));
        expect(getByTestId(`fighter-fx-${fx}`)).toBeTruthy();
      }
    });

    it('renders FighterAvatar for unlocked fighters at Camp while keeping locked fighters secret', () => {
      const { getByTestId, queryByTestId } = render(wrapSafeArea(<Camp save={createNewSave()} initialTab="fighters" onChange={() => {}} onClose={() => {}} />));
      expect([Boolean(getByTestId('camp-fighter-avatar-Orange Tabby')), queryByTestId('camp-fighter-avatar-Sly Fox'), Boolean(getByTestId('camp-fighter-caged-Sly Fox')), Boolean(getByTestId('camp-fighter-silhouette-Sly Fox'))]).toEqual([true, null, true, true]);
    });

    it('keeps silhouette before reveal and showcases living FighterAvatar upon reveal in UnlockReveal', () => {
      jest.useFakeTimers();
      try {
        const { getByTestId, queryByTestId } = render(
          <UnlockReveal unlocks={[{ kind: 'fighter', name: 'Sly Fox', star: 1 }]} save={createNewSave()} onUseFighter={() => {}} onEquipCharm={() => {}} onDone={() => {}} />
        );
        expect(queryByTestId('unlock-revealed-fighter')).toBeNull();
        fireEvent.press(getByTestId('unlock-reveal'));
        act(() => { jest.advanceTimersByTime(1000); });
        expect(getByTestId('unlock-revealed-fighter').props.accessibilityLabel).toContain('Sly Fox');
        expect(queryByTestId('fighter-fx-ecstatic')).toBeNull();
      } finally { jest.useRealTimers(); }
    });
  });

  describe('Procedural Motion & Seamless State Transition Engine', () => {
    it('maintains strict C0 phase continuity across abrupt loop frequency changes', () => {
      const dt = 1 / 60;
      const before = advancePhase(1.234, 0.3, dt);
      const delta = Math.abs(advancePhase(before, 2.4, dt) - before);
      const wrapped = advancePhase(TAU - 0.01, 1.0, 0.02);
      expect(delta > 0 && delta < TAU * 2.4 * dt + 1e-6 && wrapped >= 0 && wrapped < TAU).toBe(true);
    });

    it('produces asymmetric organic breathing and phase-lagged overlapping waves', () => {
      const [inhale, exhale] = [sampleOrganicBreath(Math.PI * 0.45, 0.5), sampleOrganicBreath(Math.PI * 1.45, 0.5)];
      expect(inhale > 0 && exhale < 0 && Math.abs(inhale + exhale) > 0.01).toBe(true);
      const [torso, head, ear] = [0, 0.68, 1.28].map(lag => sampleOverlappingWave(1.1, lag));
      expect(torso).not.toBeCloseTo(head, 2);
      expect(head).not.toBeCloseTo(ear, 2);
    });

    it('preserves momentum across mid-flight reversals and remains stable on frame hitches', () => {
      let state = createSecondOrderState(0);
      for (let i = 0; i < 8; i++) state = stepSecondOrder(state, 12, 1 / 60, 3.0, 0.65, 0.2);
      expect(state.y > 1 && state.yd > 0).toBe(true);
      let settled = stepSecondOrder(state, -10, 1 / 60, 3.0, 0.65, 0.2);
      expect(Math.abs(settled.y - state.y)).toBeLessThan(2.5);
      for (let i = 0; i < 90; i++) settled = stepSecondOrder(settled, -10, 1 / 60, 3.0, 0.65, 0.2);
      expect(settled.y).toBeCloseTo(-10, 1);
      const hitched = stepSecondOrder(createSecondOrderState(0), 100, 0.25, 4.0, 0.5, 0.5);
      expect(Number.isFinite(hitched.y) && Number.isFinite(hitched.yd)).toBe(true);
    });

    it('enforces constant-area volume conservation (scaleX * scaleY === 1)', () => {
      const [squash, stretch, clamped] = [0.8, 1.2, 0.2].map(v => computeVolumePreservedScale(v));
      expect(squash.scaleY).toBeCloseTo(0.8, 5);
      expect(squash.scaleX).toBeCloseTo(1.25, 5);
      expect(clamped.scaleY).toBe(0.72);
      for (const s of [squash, stretch, clamped]) expect(s.scaleX * s.scaleY).toBeCloseTo(1, 5);
    });

    it('renders grounded contact shadow and transitions rapidly across moods & reactions cleanly', () => {
      expect(computeMoodLoopRates(FIGHTER_MOOD_MOTION, 'anticipation', 'pristine', 2400, 1400).wagHz).toBeGreaterThan(computeMoodLoopRates(FIGHTER_MOOD_MOTION, 'idle', 'pristine', 2400, 1400).wagHz);
      expect(computeMoodPoseTargets(FIGHTER_MOOD_MOTION, 'curious', 'pristine', 64, 0.65, -0.32).headTiltDeg).toBeGreaterThan(5);
      const { getByTestId, rerender } = render(<FighterAvatar character="Orange Tabby" size={72} mood="idle" testID="smooth-tabby" />);
      expect(getByTestId('fighter-ground-shadow')).toBeTruthy();
      rerender(<FighterAvatar character="Orange Tabby" size={72} mood="curious" reaction={{ type: 'joy', id: 1 }} testID="smooth-tabby" />);
      expect(getByTestId('fighter-fx-joy')).toBeTruthy();
      rerender(<FighterAvatar character="Orange Tabby" size={72} mood="anticipation" health={1} maxHealth={3} reaction={{ type: 'ecstatic', id: 2 }} testID="smooth-tabby" />);
      expect([Boolean(getByTestId('fighter-fx-ecstatic')), Boolean(getByTestId('fighter-damage-critical'))]).toEqual([true, true]);
    });
  });

  describe('Wave 4 Game Feel & Creature Acting ([FX-02..13])', () => {
    beforeEach(clearAnimMocks);
    afterEach(() => { jest.restoreAllMocks(); jest.useRealTimers(); });

    it('gives FighterAvatar a subtle combat gaze bias facing right and dedicated throw lunge pose ([FX-09], [FX-02])', () => {
      const idleGaze = FIGHTER_MOTION.resolveGaze({ mood: 'idle', healthState: 'pristine', activeReaction: null, idleGaze: { x: 0, y: 0 } });
      expect(idleGaze.x).toBeCloseTo(CREATURE_ACTING.fighterCombatGazeX, 3);
      expect(idleGaze.x > 0 && FIGHTER_MOTION.resolveGaze({ mood: 'idle', healthState: 'pristine', activeReaction: 'throw', idleGaze: { x: 0, y: 0 } }).x > idleGaze.x).toBe(true);

      const { getByTestId } = render(<FighterAvatar character="Orange Tabby" size={64} reaction={{ type: 'throw', id: 1 }} testID="throw-tabby" />);
      expect([Boolean(getByTestId('throw-tabby')), Boolean(getByTestId('fighter-fx-throw'))]).toEqual([true, true]);

      mockWithTiming.mockClear();
      const ch = makeReactionChannels(); ch.bodyTy.value = 5;
      FIGHTER_MOTION.playReaction('throw', ch, 64, { chain: 0, intensity: 0, compact: false });
      expect(ch.bodyTy.value).toBe(0);
      const calls = mockWithTiming.mock.calls.map(([toValue, cfg]) => ({ toValue, duration: (cfg as { duration?: number } | undefined)?.duration }));
      expect(calls.some(c => c.toValue === 64 * THROW.windTxRatio && c.duration === THROW.windMs)).toBe(true);
      expect(calls.some(c => c.toValue === 64 * THROW.lungeTxRatio && c.duration === THROW.lungeMs)).toBe(true);
      expect(calls.some(c => c.duration === HIT.snapMs)).toBe(true);
    });

    it('migrates FighterAvatar pain to Sakurai HIT 1-frame snap, hitstop hold, micro-vibration, and single directional recoil ([FX-07])', () => {
      const ch = makeReactionChannels(); ch.bodyTy.value = 4;
      FIGHTER_MOTION.playReaction('pain', ch, 64, { chain: 0, intensity: 0, hitTier: 0, compact: false });
      expect(ch.bodyTy.value).toBe(0);

      const recoilPx = Math.max(4, 64 * 0.14);
      const peakTx = -recoilPx * HIT.fighterPainRecoilMult;
      for (const expected of [peakTx, HIT.fighterPainSquash, HIT.fighterPainRotateDeg]) {
        expect(mockWithTiming.mock.calls.some(([v, cfg]) => v === expected && (cfg as { duration?: number })?.duration === HIT.snapMs)).toBe(true);
      }
      const txSteps = timingVals().filter(v => Math.abs(v - peakTx) <= recoilPx * 0.5);
      expect(txSteps.length >= 4 && txSteps.every(v => v < 0)).toBe(true);
      expect(delayArgs()).toEqual(expect.arrayContaining([HIT.holdMs, HIT.snapMs]));
    });

    it('honors optional cheerReleaseMs on FighterAvatar and FighterEffectsOverlay ([FX-23])', () => {
      FIGHTER_MOTION.playReaction('joy', makeReactionChannels(), 64, { chain: 0, intensity: 0.5, cheerReleaseMs: 300 });
      expect(delayArgs()).toContain(240);
      const { getByTestId } = render(<FighterAvatar character="Corgi" size={64} cheerReleaseMs={300} reaction={{ type: 'joy', id: 1 }} testID="synced-cheer-corgi" />);
      expect([Boolean(getByTestId('synced-cheer-corgi')), Boolean(getByTestId('fighter-fx-joy'))]).toEqual([true, true]);
    });

    it('enforces grounded bodyTy=0 on throw/zap enemy hits, airborne lift on blast, and tier-scaled hitstop ([FX-02], [FX-04], [FX-06], [FX-12])', () => {
      const chThrow = makeReactionChannels(); chThrow.bodyTy.value = 6;
      ENEMY_MOTION.playReaction('pain', chThrow, 64, { chain: 0, intensity: 0, hitTier: 3, hitKind: 'throw', compact: false });
      expect(chThrow.bodyTy.value).toBe(0);
      expect(delayArgs()).toContain(hitstopHoldMs(3));

      clearAnimMocks();
      ENEMY_MOTION.playReaction('pain', makeReactionChannels(), 64, { chain: 0, intensity: 0, hitTier: 2, hitKind: 'blast', compact: false });
      const expectedLift = -Math.max(6, 64 * 0.16) * HIT.blastLiftMult * (1 + 2 * 0.1);
      expect(timingVals().some(v => typeof v === 'number' && Math.abs(v - expectedLift) < 0.01)).toBe(true);

      clearAnimMocks();
      const chZap = makeReactionChannels(); chZap.bodyTy.value = 3;
      ENEMY_MOTION.playReaction('pain', chZap, 64, { chain: 0, intensity: 0, hitTier: 1, hitKind: 'zap', compact: false });
      expect([chZap.bodyTy.value, timingVals().includes(HIT.zapStretchY + 0.02)]).toEqual([0, true]);

      clearAnimMocks();
      ENEMY_MOTION.playReaction('pain', makeReactionChannels(), 48, { chain: 0, intensity: 0, hitTier: 0, hitKind: 'throw', compact: true });
      expect(timingVals()).toContain(HIT.tierRotateDeg[0] * CREATURE_ACTING.compactRotateBoost);
      expect([
        ENEMY_MOTION.resolveReactionHoldMs?.('pain', { chain: 0, intensity: 0, hitTier: 0 }),
        ENEMY_MOTION.resolveReactionHoldMs?.('pain', { chain: 0, intensity: 0, hitTier: 3 }),
      ]).toEqual([540, 540 + (136 - 48)]);
    });

    it('rebuilds EnemyAvatar attack and regen with snap anticipation, holds, and follow-through ([FX-10])', () => {
      ENEMY_MOTION.playReaction('attack', makeReactionChannels(), 64, { chain: 0, intensity: 0, compact: false });
      expect(mockWithTiming.mock.calls.map(([, cfg]) => (cfg as { duration?: number })?.duration)).toEqual(expect.arrayContaining([ENEMY_ATTACK.windMs, ENEMY_ATTACK.strikeMs]));
      expect(delayArgs()).toEqual(expect.arrayContaining([ENEMY_ATTACK.coilHoldMs, ENEMY_ATTACK.apexHoldMs]));

      clearAnimMocks();
      ENEMY_MOTION.playReaction('regen', makeReactionChannels(), 64, { chain: 0, intensity: 0, compact: false });
      expect(timingVals()).toEqual(expect.arrayContaining([0.87, 1.13]));
    });

    it('supports hideImpactStars, zap rim overlay, lightweight GPU breathing, and smooth 3-step blinks ([FX-12], [FX-13], [FX-15])', () => {
      const { queryByTestId, rerender } = render(<EnemyAvatar enemy="Junk Rat" size={64} hitKind="zap" reaction={{ type: 'pain', id: 1 }} />);
      expect([Boolean(queryByTestId('enemy-fx-pain')), Boolean(queryByTestId('enemy-fx-zap-rim'))]).toEqual([true, true]);
      rerender(<EnemyAvatar enemy="Junk Rat" size={64} hitKind="zap" hideImpactStars reaction={{ type: 'pain', id: 2 }} />);
      expect(queryByTestId('enemy-fx-pain')).toBeNull();

      clearAnimMocks();
      const lw = render(<EnemyAvatar enemy="Dozy Bunny" size={44} lightweight testID="lw-bunny" />);
      expect(lw.getByTestId('lw-bunny')).toBeTruthy();
      expect(mockWithRepeat).toHaveBeenCalled();
      lw.unmount();
      expect(mockCancelAnimation).toHaveBeenCalled();

      jest.useFakeTimers();
      jest.spyOn(Math, 'random').mockReturnValue(0.5);
      const hook = renderHook(() => useCreatureMotion(ENEMY_MOTION, {
        name: 'Junk Rat', size: 48, mood: 'menacing', healthState: 'pristine',
        personality: getEnemyPersonality('Junk Rat', 1), pivots: getEnemyRigPivots('Junk Rat'),
        reaction: null, animate: true, lively: true, interactive: false,
      }));
      expect(hook.result.current.blinkStage === 0 && hook.result.current.gaze.x < 0).toBe(true);
      for (const [ms, stage, blinking] of [[4100, 1, false], [BLINK.closeMs, 2, true], [BLINK.holdMs, 1, false], [BLINK.openMs, 0, false]] as const) {
        act(() => { jest.advanceTimersByTime(ms); });
        expect([hook.result.current.blinkStage, hook.result.current.isBlinking]).toEqual([stage, blinking]);
      }
      hook.unmount();
    });

    it('mounts Mashimaro fighter battle-wear inside SkeletalRigRenderer bones (not as a detached static sibling) across animated and static paths', () => {
      for (const ch of RIG_CHARACTERS) {
        const l = computeRigBattleWearLayout(ch.sockets);
        expect(l.cheekCx >= 25 && l.cheekCx <= 45 && l.gauzeCx - l.gauzeHalfBot >= 24 && l.gauzeCx + l.gauzeHalfBot <= 76 && l.gauzeBotY < ch.sockets.eyes.y).toBe(true);
      }
      for (const animate of [true, false]) {
        const view = render(<FighterAvatar character="Sly Fox" size={118} health={1} maxHealth={3} animate={animate} />);
        expect(view.getAllByTestId('fighter-damage-critical')).toHaveLength(1);
        expect(within(view.getByTestId('fighter-skeletal-rig')).getByTestId('fighter-damage-critical')).toBeTruthy();
        view.unmount();
      }
    });
  });
});
