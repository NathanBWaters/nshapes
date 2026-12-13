import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { act, render, renderHook } from '@testing-library/react-native';
import { FX_BUDGET, scriptFor } from '@/adventure/fx/script';
import type { RunEvent } from '@/adventure/types';
import {
  ALIEN_CODE_MOTION_EFFECTS, ALIEN_DAMAGE_THRESHOLDS, ALIEN_HIT_HOLD_MS, ALIEN_HIT_IMPULSE,
  ALIEN_MANIFEST_LEGACY_ALIASES, ALIEN_MANIFEST_PROFILES, ALIEN_POSE_KEYS, ALL_ALIEN_MANIFEST_SLUGS,
  AlienCodeMotionLayer, AlienStandeeRig, EnemyAvatar, alienHitPoseForTier, alienHitTierFromLegacyHitTier,
  clearRuntimeAlienRegistryForTest, getAlienHitPose, getAlienHitTier, getAlienPoseAssets, getAlienVisualProfile,
  hasAlienEnemyAssets, normalizeAlienCodeMotionEffect, normalizeAlienCodeMotionLayers, registerAlienAssets,
  registerAlienManifest, registerAlienProfiles, resolveAlienPoseSource, resolvePlaneEffects, toAlienSlug,
  type AlienPoseAssets, type AlienPoseKey,
} from '@/components/enemies';
import { useEnemyConductor } from '@/hooks/useEnemyConductor';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { getPerfSnapshot, resetPerfViolations } from '@/utils/perfWatchdog';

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

const MOCK_ALIEN_ASSETS: AlienPoseAssets = {
  idle: { uri: 'mock://aliens/pea-brain-scout/idle.webp' },
  closeup: { uri: 'mock://aliens/pea-brain-scout/closeup.webp' },
  hit_light: { uri: 'mock://aliens/pea-brain-scout/hit_light.webp' },
  hit_medium: { uri: 'mock://aliens/pea-brain-scout/hit_medium.webp' },
  hit_heavy: { uri: 'mock://aliens/pea-brain-scout/hit_heavy.webp' },
  defeated: { uri: 'mock://aliens/pea-brain-scout/defeated.webp' },
};

const standeeEl = (over: Partial<React.ComponentProps<typeof AlienStandeeRig>> = {}) => (
  <AlienStandeeRig slug="pea-brain-scout" enemyName="Pea-Brain Scout" size={96} assets={MOCK_ALIEN_ASSETS} hp={500} maxHp={500} {...over} />
);

beforeEach(() => {
  __setAppActiveForTests(true); clearRuntimeAlienRegistryForTest(); resetPerfViolations();
  for (const fn of [mockUseFrameCallback, mockSetActive, mockUseSharedValue, mockUseAnimatedStyle]) fn.mockClear();
});
afterEach(() => { __setAppActiveForTests(true); clearRuntimeAlienRegistryForTest(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('Alien Enemy Types, Thresholds, and Registry Contracts', () => {
  it('classifies damage thresholds cleanly across 1–50 (light), 51–199 (medium), and 200+ (heavy)', () => {
    expect(ALIEN_DAMAGE_THRESHOLDS).toEqual({ lightMax: 50, heavyMin: 200 });
    const bands: [number[], 'light' | 'medium' | 'heavy', AlienPoseKey][] = [
      [[-10, 0, Number.NaN, 1, 15, 49, 50], 'light', 'hit_light'],
      [[50.1, 51, 80, 150, 199, 199.9], 'medium', 'hit_medium'],
      [[200, 201, 350, 1200, 99999], 'heavy', 'hit_heavy'],
    ];
    for (const [dmgs, tier, pose] of bands) {
      expect(alienHitPoseForTier(tier)).toBe(pose);
      for (const d of dmgs) expect([getAlienHitTier(d), getAlienHitPose(d)]).toEqual([tier, pose]);
    }
  });

  it('keeps hit pose hold durations inside FX_BUDGET.maxCascadeMs and monotonically escalating', () => {
    const [l, m, h] = [ALIEN_HIT_IMPULSE.light, ALIEN_HIT_IMPULSE.medium, ALIEN_HIT_IMPULSE.heavy];
    expect([
      ALIEN_HIT_HOLD_MS.light < ALIEN_HIT_HOLD_MS.medium && ALIEN_HIT_HOLD_MS.medium < ALIEN_HIT_HOLD_MS.heavy && ALIEN_HIT_HOLD_MS.heavy <= FX_BUDGET.maxCascadeMs,
      l.recoilXRatio < m.recoilXRatio && m.recoilXRatio < h.recoilXRatio,
      l.tiltDeg < m.tiltDeg && m.tiltDeg < h.tiltDeg,
      l.squashY > m.squashY && m.squashY > h.squashY,
    ]).toEqual([true, true, true, true]);
  });

  it('maps legacy HitTier (0..3) and crit fallback cleanly when numeric damage is omitted', () => {
    const cases: [Parameters<typeof alienHitTierFromLegacyHitTier>[0], boolean, string][] = [
      [0, false, 'light'], [0, true, 'medium'], [1, false, 'medium'], [2, false, 'medium'], [3, false, 'heavy'], [undefined, false, 'light'], [undefined, true, 'medium'],
    ];
    for (const [tier, crit, expected] of cases) expect(alienHitTierFromLegacyHitTier(tier, crit)).toBe(expected);
  });

  it('normalizes canonical and aliased codeMotionLayers and resolves manifest profiles by legacy or alien name', () => {
    for (const fx of ALIEN_CODE_MOTION_EFFECTS) expect(normalizeAlienCodeMotionEffect(fx)).toBe(fx);
    expect(['ufo_beam', 'brain-waves', 'cosmic_halo', 'unknown_xyz'].map(normalizeAlienCodeMotionEffect)).toEqual(['ufo_hover_beam', 'brain_pulse', 'lightning_halo', null]);
    expect(normalizeAlienCodeMotionLayers(['ufo_beam', 'ufo_hover_beam', 'orbiting_cards', 'invalid'])).toEqual(['ufo_hover_beam', 'orbiting_cards']);

    registerAlienProfiles([{ slug: 'mind-throne-oracle', legacyKey: 'Ancient Dragon', legacyName: 'Ancient Dragon', alienName: 'Zorblax the Card-Juggler', brainTier: 4, codeMotionLayers: ['orbiting_cards', 'brain_waves', 'ufo_beam'] }]);
    expect([toAlienSlug('Ancient Dragon'), toAlienSlug('Zorblax the Card-Juggler'), hasAlienEnemyAssets('Ancient Dragon')]).toEqual(['mind-throne-oracle', 'mind-throne-oracle', false]);
    expect(getAlienVisualProfile('Ancient Dragon')).toMatchObject({ slug: 'mind-throne-oracle', brainTier: 4, hover: true, codeMotionLayers: ['orbiting_cards', 'brain_pulse', 'ufo_hover_beam'] });

    registerAlienAssets('mind-throne-oracle', MOCK_ALIEN_ASSETS);
    expect([hasAlienEnemyAssets('Ancient Dragon'), getAlienPoseAssets('Ancient Dragon')]).toEqual([true, MOCK_ALIEN_ASSETS]);

    registerAlienManifest({
      enemies: [{ slug: 'scout-bloop', legacyKey: 'Dozy Bunny', legacyName: 'Dozy Bunny', alienName: 'Scout Bloop', brainTier: 1, accentColor: '#9EE0C5', secondaryColor: '#3B261D', hover: false, codeMotionLayers: ['standee_pedestal', 'rotating_eye', 'dizzy_stars'] }],
      legacyAliases: { Rabbit: 'scout-bloop' },
    });
    expect([toAlienSlug('Rabbit'), getAlienVisualProfile('Rabbit').slug]).toEqual(['scout-bloop', 'scout-bloop']);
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

  it('resolves pose asset fallbacks gracefully for full, partial, and ungenerated packs', () => {
    expect([
      ALIEN_POSE_KEYS.length, resolveAlienPoseSource(MOCK_ALIEN_ASSETS, 'hit_heavy'),
      resolveAlienPoseSource({ idle: MOCK_ALIEN_ASSETS.idle }, 'closeup'), resolveAlienPoseSource(null, 'idle'),
    ]).toEqual([
      6, { source: MOCK_ALIEN_ASSETS.hit_heavy, usedFallbackIdle: false },
      { source: MOCK_ALIEN_ASSETS.idle, usedFallbackIdle: true }, { source: null, usedFallbackIdle: false },
    ]);
  });

  it('auto-populates all 78 aliens + legacyAliases with 1:1 parity against docs/alien-roster-manifest.json', () => {
    const manifest = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../docs/alien-roster-manifest.json'), 'utf8')) as {
      enemies: { slug: string; legacyKey?: string; legacyName?: string; alienName?: string; brainTier: number; accentColor?: string; secondaryColor?: string; hover?: boolean; codeMotionLayers: string[] }[];
      legacyAliases: Record<string, string>;
    };
    expect([ALL_ALIEN_MANIFEST_SLUGS.length, ALIEN_MANIFEST_PROFILES.length, ALIEN_MANIFEST_LEGACY_ALIASES]).toEqual([manifest.enemies.length, 78, manifest.legacyAliases]);
    for (const e of manifest.enemies) {
      for (const k of [e.slug, e.alienName, e.legacyKey, e.legacyName]) if (k) expect(toAlienSlug(k)).toBe(e.slug);
      expect(getAlienVisualProfile(e.slug)).toMatchObject({ slug: e.slug, brainTier: e.brainTier, accentColor: e.accentColor, secondaryColor: e.secondaryColor, hover: Boolean(e.hover), codeMotionLayers: e.codeMotionLayers });
    }
    for (const [alias, slug] of Object.entries(manifest.legacyAliases)) expect([toAlienSlug(alias), getAlienVisualProfile(alias).slug]).toEqual([slug, slug]);
    expect([getAlienVisualProfile('all-the-brains').brainTier, getAlienVisualProfile('The Hydra').slug, getAlienVisualProfile('nebula-tri-hydra').brainTier, getAlienVisualProfile('chrono-architect-zero').brainTier]).toEqual([5, 'nebula-tri-hydra', 5, 5]);
  });
});

describe('AlienStandeeRig 3-Tier Hit-Reaction State Machine & Closeup Rendering', () => {
  it('flashes hit_light (1–50), hit_medium (51–199), and hit_heavy (200+) then settles back to idle', () => {
    jest.useFakeTimers();
    const poseHistory: AlienPoseKey[] = [];
    const onPoseChange = (p: AlienPoseKey) => poseHistory.push(p);
    const view = render(standeeEl({ onPoseChange }));
    expect([Boolean(view.getByTestId('alien-pose-idle')), view.getByTestId('alien-standee-image').props.source]).toEqual([true, MOCK_ALIEN_ASSETS.idle]);

    for (const [hp, dmg, nonce, pose, holdMs] of [[450, 50, 1, 'hit_light', ALIEN_HIT_HOLD_MS.light], [399, 51, 2, 'hit_medium', ALIEN_HIT_HOLD_MS.medium], [199, 200, 3, 'hit_heavy', ALIEN_HIT_HOLD_MS.heavy]] as [number, number, number, AlienPoseKey, number][]) {
      view.rerender(standeeEl({ hp, lastHitDamage: dmg, hitReactionNonce: nonce, onPoseChange }));
      expect([Boolean(view.getByTestId(`alien-pose-${pose}`)), view.getByTestId('alien-standee-image').props.source]).toEqual([true, MOCK_ALIEN_ASSETS[pose]]);
      if (pose === 'hit_heavy') {
        view.rerender(standeeEl({ hp: 187, lastHitDamage: 12, hitReactionNonce: 4, isFollowUpHit: true, onPoseChange }));
        expect(view.getByTestId('alien-pose-hit_heavy')).toBeTruthy();
      }
      act(() => { jest.advanceTimersByTime(holdMs + 10); });
      expect(view.getByTestId('alien-pose-idle')).toBeTruthy();
    }
    expect(poseHistory).toEqual(['idle', 'hit_light', 'idle', 'hit_medium', 'idle', 'hit_heavy', 'idle']);
  });

  it('transitions straight to defeated with orbiting dizzy_stars on lethal hit and never reverts to idle', () => {
    jest.useFakeTimers();
    const view = render(standeeEl({ codeMotionLayers: ['brain_pulse'], hp: 100 }));
    expect([Boolean(view.getByTestId('alien-pose-idle')), view.queryByTestId('alien-motion-dizzy-stars')]).toEqual([true, null]);
    view.rerender(standeeEl({ codeMotionLayers: ['brain_pulse'], hp: 0, lastHitDamage: 250, hitReactionNonce: 1 }));
    expect([Boolean(view.getByTestId('alien-pose-defeated')), Boolean(view.getByTestId('alien-motion-dizzy-stars')), view.getByTestId('alien-standee-image').props.source]).toEqual([true, true, MOCK_ALIEN_ASSETS.defeated]);
    act(() => { jest.advanceTimersByTime(1000); });
    expect(view.getByTestId('alien-pose-defeated')).toBeTruthy();
  });

  it('renders closeup portrait variant cleanly and suppresses arena back/front layers', () => {
    const view = render(standeeEl({ size: 88, variant: 'closeup', codeMotionLayers: ['ufo_hover_beam', 'orbiting_cards', 'rotating_eye'] }));
    expect([Boolean(view.getByTestId('alien-pose-closeup')), view.getByTestId('alien-standee-image').props.source]).toEqual([true, MOCK_ALIEN_ASSETS.closeup]);
    for (const id of ['alien-motion-ufo-beam', 'alien-motion-orbiting-cards', 'alien-motion-rotating-eye']) expect(view.queryByTestId(id)).toBeNull();
  });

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

describe('EnemyAvatar Integration, Battle Damage Plumb-Through, and Battery Guardrails', () => {
  it('routes EnemyAvatar to AlienStandeeRig for closeup vs full battle standee and plumbs battle hit damage', () => {
    registerAlienAssets('pea-brain-scout', MOCK_ALIEN_ASSETS);
    registerAlienProfiles([{ slug: 'pea-brain-scout', alienName: 'Pea-Brain Scout', brainTier: 1, codeMotionLayers: ['orbiting_cards', 'ufo_hover_beam'] }]);

    const closeupView = render(<EnemyAvatar enemy="Pea-Brain Scout" size={88} variant="closeup" lightweight animate={false} testID="briefing-alien" />);
    expect([Boolean(closeupView.getByTestId('briefing-alien')), Boolean(closeupView.getByTestId('alien-pose-closeup')), closeupView.queryByTestId('paper-standee-base'), closeupView.queryByTestId('alien-motion-ufo-beam')]).toEqual([true, true, null, null]);
    closeupView.unmount();

    const arenaView = render(<EnemyAvatar enemy="Pea-Brain Scout" size={96} hp={500} maxHp={500} variant="full" testID="arena-alien" />);
    expect([Boolean(arenaView.getByTestId('alien-pose-idle')), Boolean(arenaView.getByTestId('alien-motion-ufo-beam')), Boolean(arenaView.getByTestId('alien-motion-orbiting-cards'))]).toEqual([true, true, true]);
    arenaView.rerender(<EnemyAvatar enemy="Pea-Brain Scout" size={96} hp={375} maxHp={500} variant="full" reaction={{ type: 'pain', id: 1, damage: 125, isLeadBeat: true }} lastHitDamage={125} hitReactionNonce={1} testID="arena-alien" />);
    expect(arenaView.getByTestId('alien-pose-hit_medium')).toBeTruthy();
    arenaView.rerender(<EnemyAvatar enemy="Pea-Brain Scout" size={96} hp={95} maxHp={500} variant="full" reaction={{ type: 'crit_pain', id: 2, damage: 280, isLeadBeat: true }} lastHitDamage={280} hitReactionNonce={2} testID="arena-alien" />);
    expect(arenaView.getByTestId('alien-pose-hit_heavy')).toBeTruthy();

    registerAlienAssets('all-the-brains', MOCK_ALIEN_ASSETS);
    const bossViaProp = render(<EnemyAvatar enemy={{ name: 'Mystery Overlord', icon: 'lorc/brain', tier: 4, alienSlug: 'all-the-brains' }} size={96} variant="closeup" lightweight animate={false} testID="finale-boss-closeup" />);
    expect([Boolean(bossViaProp.getByTestId('finale-boss-closeup')), Boolean(bossViaProp.getByTestId('alien-pose-closeup')), bossViaProp.getByTestId('alien-standee-image').props.source]).toEqual([true, true, MOCK_ALIEN_ASSETS.closeup]);
    bossViaProp.unmount();
  });

  it('plumbs beat.displayDamage through scriptFor and useEnemyConductor into lastHitDamage / hitReactionNonce', () => {
    const events: RunEvent[] = [{ id: 1, type: 'hit', amount: 180, slots: [0, 1, 2] }, { id: 2, type: 'blast', amount: 65, slots: [3], source: 'weapon:blast_powder' }];
    const beatSeg = scriptFor(events, { weapons: [{ id: 'blast_powder', name: 'Blast Powder' }], turnDamage: 245 }).segments.find(s => s.kind === 'beats');
    expect(beatSeg?.kind).toBe('beats');
    if (beatSeg?.kind === 'beats') {
      const [lead, followUp] = [beatSeg.beats.find(b => b.lead), beatSeg.beats.find(b => !b.lead)];
      expect([lead?.damage, lead?.displayDamage, getAlienHitTier(lead?.displayDamage ?? 0), followUp?.damage, followUp?.displayDamage]).toEqual([180, 245, 'heavy', 65, 65]);
    }

    const { result } = renderHook(() => useEnemyConductor({ enemyName: 'Pea-Brain Scout', hp: 300, maxHp: 500 }));
    expect([result.current.lastHitDamage, result.current.hitReactionNonce]).toEqual([null, 0]);
    for (const [args, expected] of [
      [['pain', { damage: 35, isLeadBeat: true }], [35, 1, 35]],
      [['crit_pain', { damage: 245, isLeadBeat: true }], [245, 2, 245]],
      [['taunt'], [245, 2, undefined]],
      [['pain', { hitTier: 0 }], [null, 3, undefined]],
    ] as const) {
      act(() => { (result.current.triggerReaction as (...a: unknown[]) => void)(...args); });
      expect([result.current.lastHitDamage, result.current.hitReactionNonce, result.current.reaction?.damage]).toEqual(expected);
    }
  });

  it('enforces single-loop perfWatchdog & useAppActive background gating (0 loops static or backgrounded)', () => {
    registerAlienAssets('pea-brain-scout', MOCK_ALIEN_ASSETS);
    for (const fn of [mockUseSharedValue, mockUseAnimatedStyle, mockUseFrameCallback]) fn.mockClear();

    const staticView = render(<EnemyAvatar enemy="Pea-Brain Scout" size={48} variant="closeup" lightweight animate={false} />);
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);
    for (const fn of [mockUseFrameCallback, mockUseSharedValue, mockUseAnimatedStyle]) expect(fn).not.toHaveBeenCalled();
    staticView.unmount();

    const liveRig = render(standeeEl({ codeMotionLayers: ['orbiting_cards', 'brain_pulse', 'lightning_halo'], animate: true }));
    expect([getPerfSnapshot().activeFrameLoops, getPerfSnapshot().violations]).toEqual([1, []]);
    for (const active of [false, true]) {
      act(() => { __setAppActiveForTests(active); });
      expect(getPerfSnapshot().activeFrameLoops).toBe(active ? 1 : 0);
      expect(mockSetActive).toHaveBeenLastCalledWith(active);
    }
    liveRig.unmount();
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);

    const liveAvatar = render(<EnemyAvatar enemy="Pea-Brain Scout" size={96} variant="full" animate />);
    expect(getPerfSnapshot().activeFrameLoops).toBe(1);
    liveAvatar.unmount();
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);
  });
});
