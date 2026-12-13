import React from 'react';
import fs from 'fs';
import path from 'path';
import { render } from '@testing-library/react-native';
import { Svg } from 'react-native-svg';
import type { SharedValue } from 'react-native-reanimated';
import { RigVisualProvider } from '@/components/creatures/RigLayers';
import { EnemyAvatar, ENEMY_MOTION, playEnemySpeciesReaction, playEnemySpeciesFidget } from '@/components/enemies/EnemyAvatar';
import { EnemyEyes, EnemyBlinkProvider } from '@/components/enemies/EnemyEyes';
import { EnemyCreatureRig, getEnemyDefaultTier, getEnemyMassClass, getEnemySpeciesClass, isBossEnemy } from '@/components/enemies/enemyRegistry';
import { buildEnemyPersonality, getEnemyAttackTimings, resolveEnemyExpression } from '@/utils/enemyAnimations';
import { MASS_CLASS, OVERLAP, PHASE, SPRING } from '@/utils/motion';
import type { ReactionChannels } from '@/components/creatures/types';

const mockWithTiming = jest.fn(), mockWithSpring = jest.fn(), mockWithDelay = jest.fn();
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true, ...actual, default: actual.default ?? actual,
    withTiming: (...a: unknown[]) => { mockWithTiming(...a); return actual.withTiming(...a); },
    withSpring: (...a: unknown[]) => { mockWithSpring(...a); return actual.withSpring(...a); },
    withDelay: (...a: unknown[]) => { mockWithDelay(...a); return actual.withDelay(...a); },
  };
});
jest.mock('@/components/Icon', () => {
  const R = require('react'), { View } = require('react-native');
  return { __esModule: true, default: (p: Record<string, unknown>) => R.createElement(View, { testID: `mock-icon-${String(p.name ?? 'icon')}` }) };
});

const sv = (initial: number) => ({ value: initial }) as unknown as SharedValue<number>;
const makeChannels = (): ReactionChannels => ({
  bodyTx: sv(0), bodyTy: sv(0), bodyRotate: sv(0), bodySkewX: sv(0), scaleX: sv(1), reactionScaleY: sv(1),
  headRotate: sv(0), headTx: sv(0), headTy: sv(0), leftEarExtra: sv(0), rightEarExtra: sv(0),
  tailExtra: sv(0), pawBounce: sv(0), pawTx: sv(0), pawRotate: sv(0),
});

const UPGRADED_BOSSES = ['Ancient Dragon', 'The Hydra', "Kraken's Grasp", 'The Reaper', 'World Eater', 'Iron Shell', 'Hyena Boss', 'Dusty Mammoth', 'Stone Sentinel'] as const;

describe('Lane 2: Loop seams, 3-step blinks, mass-scaled boss kinematics, species acting & 3/4 boss craft', () => {
  beforeEach(() => { mockWithTiming.mockClear(); mockWithSpring.mockClear(); mockWithDelay.mockClear(); });

  describe('1. Integer loop harmonics & smooth rage_spin settle', () => {
    it('uses exact integer harmonic tremorFreq=2 in ENEMY_MOTION.look (zero wrap seam)', () => {
      expect([ENEMY_MOTION.look?.tremorFreq, Number.isInteger(ENEMY_MOTION.look?.tremorFreq)]).toEqual([2, true]);
    });
    it('uses exact integer harmonic sin(ambientPhase * 2) in EnemyEffectsOverlay (no 2.2 seam)', () => {
      const src = fs.readFileSync(path.resolve(__dirname, '../src/components/enemies/EnemyEffectsOverlay.tsx'), 'utf8');
      expect(src).not.toContain('ambientPhase.value * 2.2');
      expect(src).toContain('ambientPhase.value * 2');
    });
    it('replaces rage_spin 0ms snap with smooth spring settle to -360deg', () => {
      ENEMY_MOTION.playReaction('rage_spin', makeChannels(), 64, { chain: 0, intensity: 0, compact: false });
      expect(mockWithTiming.mock.calls.filter(([, cfg]) => (cfg as { duration?: number } | undefined)?.duration === 0)).toHaveLength(0);
      expect(mockWithSpring.mock.calls.map(([t]) => t)).toContain(-360);
    });
  });

  describe('2. 3-step eyelid blinks (0 -> 1 half-lid -> 2 shut)', () => {
    it('renders distinct open, half-lid droop, and shut blink states via EnemyBlinkProvider', () => {
      const renderStage = (stage: 0 | 1 | 2) => JSON.stringify(render(<EnemyBlinkProvider blinkStage={stage}><Svg viewBox="0 0 100 100"><EnemyEyes expression="menacing" /></Svg></EnemyBlinkProvider>).toJSON());
      const [openT, halfT, shutT] = ([0, 1, 2] as const).map(renderStage);
      expect(openT).not.toEqual(halfT); expect(halfT).not.toEqual(shutT); expect(openT).not.toEqual(shutT);
    });

    it('resolves blinkStage=2 to blink expression while keeping stage=1 expressive for HalfBlinkLidEye', () => {
      const base = { healthState: 'pristine' as const, mood: 'menacing' as const, activeReaction: null, isBlinking: false };
      expect(resolveEnemyExpression({ ...base, blinkStage: 0 })).toBe('menacing');
      expect(resolveEnemyExpression({ ...base, blinkStage: 1 })).toBe('menacing');
      expect(resolveEnemyExpression({ ...base, blinkStage: 2 })).toBe('blink');
      expect(resolveEnemyExpression({ ...base, healthState: 'knocked_out', mood: 'defeat', blinkStage: 2 })).toBe('ko');
      expect(resolveEnemyExpression({ ...base, mood: 'sleepy', blinkStage: 2 })).toBe('sleepy');
    });
  });

  describe('3. Mass-scaled boss kinematics & species-class acting', () => {
    it('classifies all 9 iconic bosses as boss tier/massClass and nimble/winged/pincer species accurately', () => {
      for (const b of UPGRADED_BOSSES) expect([isBossEnemy(b), getEnemyMassClass(b)]).toEqual([true, 'boss']);
      expect([getEnemyDefaultTier('Ancient Dragon'), getEnemyDefaultTier('Iron Shell')]).toEqual([4, 3]);
      expect([getEnemySpeciesClass('The Hydra'), getEnemySpeciesClass('Swift Bee'), getEnemySpeciesClass('Wet Crab'), getEnemyMassClass('Swift Bee'), getEnemyMassClass('Charging Boar')]).toEqual(['hydra', 'winged', 'pincer', 'nimble', 'heavy']);
    });

    it('scales boss attack timing with PHASE.bossWindMs / bossCoilHoldMs and reduces boss knockback recoil', () => {
      const bossT = getEnemyAttackTimings('boss'), stdT = getEnemyAttackTimings('standard');
      expect([bossT.windMs, bossT.coilHoldMs, bossT.apexHoldMs]).toEqual([PHASE.bossWindMs, PHASE.bossCoilHoldMs, PHASE.bossApexHoldMs]);
      expect(bossT.windMs).toBeGreaterThan(stdT.windMs);

      ENEMY_MOTION.playReaction('pain', makeChannels(), 64, { chain: 0, intensity: 0, hitTier: 1, hitKind: 'throw', compact: false, massClass: 'standard' });
      const stdBodyTx = mockWithTiming.mock.calls[1]?.[0] as number;
      mockWithTiming.mockClear(); mockWithSpring.mockClear();
      ENEMY_MOTION.playReaction('pain', makeChannels(), 64, { chain: 0, intensity: 0, hitTier: 1, hitKind: 'throw', compact: false, massClass: 'boss' });
      const bossBodyTx = mockWithTiming.mock.calls[1]?.[0] as number;
      expect(stdBodyTx).toBeGreaterThan(10); expect(bossBodyTx).toBeGreaterThan(5);
      expect(bossBodyTx).toBeLessThan(stdBodyTx * (MASS_CLASS.boss.recoilMult + 0.06));
      expect(mockWithSpring.mock.calls.some(([, cfg]) => cfg === SPRING.boss)).toBe(true);
    });

    it('drives distinct species-class acting for Hydra 3-head cascade, Winged dive-flap, Pincer snap & Reaper scythe', () => {
      expect(playEnemySpeciesReaction('The Hydra', 'hydra', 'attack', makeChannels(), 64, { chain: 0, intensity: 0, massClass: 'boss' })).toBe(true);
      const hydraDelays = mockWithDelay.mock.calls.map(([ms]) => ms);
      expect(hydraDelays).toContain(PHASE.bossCoilHoldMs + OVERLAP.primaryMs);
      expect(hydraDelays).toContain(PHASE.bossCoilHoldMs + OVERLAP.secondaryMs);

      mockWithTiming.mockClear();
      expect(playEnemySpeciesReaction('Swift Bee', 'winged', 'attack', makeChannels(), 64, { chain: 0, intensity: 0, massClass: 'nimble' })).toBe(true);
      expect(mockWithTiming.mock.calls.some(([v]) => v === -30)).toBe(true);
      expect(mockWithTiming.mock.calls.some(([v]) => v === 34)).toBe(true);

      mockWithDelay.mockClear();
      expect(playEnemySpeciesReaction('Wet Crab', 'pincer', 'attack', makeChannels(), 64, { chain: 0, intensity: 0, massClass: 'standard' })).toBe(true);
      expect(mockWithDelay.mock.calls.some(([ms]) => ms >= OVERLAP.primaryMs)).toBe(true);

      mockWithTiming.mockClear();
      expect(playEnemySpeciesReaction('The Reaper', 'boss', 'attack', makeChannels(), 64, { chain: 0, intensity: 0, massClass: 'boss' })).toBe(true);
      expect(mockWithTiming.mock.calls.some(([v]) => v === -36)).toBe(true);

      for (const sp of ['winged', 'hydra', 'pincer', 'boss'] as const) expect(playEnemySpeciesFidget(sp, 0.2, makeChannels(), 64)).toBe(true);
    });

    it('tunes enemy personality tempos by species (brisk winged flaps, weighty boss breaths)', () => {
      const bee = buildEnemyPersonality({ name: 'Swift Bee', tier: 1, motionClass: 'fast', speciesClass: 'winged' });
      const dragon = buildEnemyPersonality({ name: 'Ancient Dragon', tier: 4, motionClass: 'heavy', speciesClass: 'winged', isBoss: true });
      expect(bee.breathCycleMs).toBeLessThan(dragon.breathCycleMs);
      expect(bee.earSwayDeg).toBeGreaterThanOrEqual(11);
      expect(dragon.breathIntensity).toBeGreaterThanOrEqual(0.04);
    });
  });

  describe('4. All 9 iconic bosses render boss halo, 3/4 left lean & clean #121212 silhouettes', () => {
    const collectNodes = (node: any, out: any[] = []): any[] => {
      if (!node || typeof node !== 'object') return out;
      if (Array.isArray(node)) { node.forEach(c => collectNodes(c, out)); return out; }
      out.push(node);
      if (node.children) node.children.forEach((c: any) => collectNodes(c, out));
      return out;
    };

    it.each(UPGRADED_BOSSES)('%s renders boss halo, 3/4 left lean & clean #121212 silhouette through EnemyAvatar and EnemyCreatureRig', bossName => {
      const normal = render(<EnemyAvatar enemy={{ name: bossName, tier: getEnemyDefaultTier(bossName) }} size={84} mood="menacing" facing="left" animate={false} />);
      expect(normal.getByTestId('boss-atmospheric-halo')).toBeTruthy();
      normal.unmount();

      const rigProps = { enemyName: bossName, expression: 'menacing' as const, blinkStage: 0 as const, healthState: 'pristine' as const, gazeOffset: { x: 0, y: 0 }, facing: 'left' as const, scaleTier: 'boss' as const, headStyle: {}, leftEarStyle: {}, rightEarStyle: {}, tailStyle: {}, pawStyle: {} };
      const svgNormal = render(<RigVisualProvider silhouette={false} facing="left" overheadLighting scaleTier="boss"><EnemyCreatureRig {...rigProps} silhouette={false} /></RigVisualProvider>);
      const nodes = collectNodes(svgNormal.toJSON());
      expect(nodes.filter(n => n.type === 'LinearGradient').length).toBeGreaterThanOrEqual(1);
      expect(nodes.filter(n => typeof n.props?.transform === 'string' && n.props.transform.includes('translate(-')).length).toBeGreaterThanOrEqual(1);
      svgNormal.unmount();

      const svgSil = render(<RigVisualProvider silhouette facing="left" overheadLighting scaleTier="boss"><EnemyCreatureRig {...rigProps} silhouette /></RigVisualProvider>);
      const silNodes = collectNodes(svgSil.toJSON());
      expect(silNodes.filter(n => n.type === 'LinearGradient')).toHaveLength(0);
      expect(silNodes.filter(n => typeof n.props?.fill === 'string' && !['none', '#121212', 'transparent'].includes(n.props.fill.toLowerCase()))).toEqual([]);
      svgSil.unmount();
    });

    it('renders non-boss foes as NB3 papercraft alien standees through EnemyAvatar', () => {
      const foe = render(<EnemyAvatar enemy={{ name: 'Charging Boar', tier: 2 }} size={84} mood="menacing" facing="left" animate={false} />);
      expect(foe.getByTestId('alien-standee-rig')).toBeTruthy();
      expect(foe.getByTestId('alien-standee-image')).toBeTruthy();
      foe.unmount();
    });
  });
});
