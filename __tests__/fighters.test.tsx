import React from 'react';
import { render,renderHook,fireEvent,act,within } from '@testing-library/react-native';
import { FighterAvatar,FIGHTER_MOTION } from '@/components/fighters/FighterAvatar';
import { EnemyAvatar,ENEMY_MOTION } from '@/components/enemies/EnemyAvatar';
import { getEnemyPersonality,getEnemyRigPivots } from '@/components/enemies/enemyRegistry';
import { useCreatureMotion } from '@/components/creatures/useCreatureMotion';
import { BLINK,CREATURE_ACTING,ENEMY_ATTACK,HIT,THROW,hitstopHoldMs } from '@/utils/motion';
import { CHARACTERS } from '@/utils/gameDefinitions';
import { getFighterHealthState,FIGHTER_MOOD_MOTION } from '@/utils/fighterAnimations';
import { TAU,advancePhase,computeVolumePreservedScale,sampleOrganicBreath,sampleOverlappingWave } from '@/utils/proceduralMotion';
import { getFighterPersonality } from '@/components/fighters/fighterRegistry';
import { computeMoodLoopRates,computeMoodPoseTargets } from '@/utils/creatureAnimations';
import { CHARACTERS as RIG_CHARACTERS } from '@/rig/characters';
import { computeRigBattleWearLayout } from '@/rig/RigBattleWear';
import { makeReactionChannels } from './testUtils/audioFxTestHarness';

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
