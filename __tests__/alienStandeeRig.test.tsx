import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { act, render, renderHook } from '@testing-library/react-native';
import { FX_BUDGET, scriptFor } from '@/adventure/fx/script';
import type { RunEvent } from '@/adventure/types';
import {
  ALIEN_CODE_MOTION_EFFECTS,
  ALIEN_DAMAGE_THRESHOLDS,
  ALIEN_HIT_HOLD_MS,
  ALIEN_HIT_IMPULSE,
  ALIEN_MANIFEST_LEGACY_ALIASES,
  ALIEN_MANIFEST_PROFILES,
  ALIEN_POSE_KEYS,
  ALL_ALIEN_MANIFEST_SLUGS,
  AlienCodeMotionLayer,
  AlienStandeeRig,
  EnemyAvatar,
  alienHitPoseForTier,
  alienHitTierFromLegacyHitTier,
  clearRuntimeAlienRegistryForTest,
  getAlienHitPose,
  getAlienHitTier,
  getAlienPoseAssets,
  getAlienVisualProfile,
  hasAlienEnemyAssets,
  normalizeAlienCodeMotionEffect,
  normalizeAlienCodeMotionLayers,
  registerAlienAssets,
  registerAlienManifest,
  registerAlienProfiles,
  resolveAlienPoseSource,
  resolvePlaneEffects,
  toAlienSlug,
  type AlienPoseAssets,
  type AlienPoseKey,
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
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    useSharedValue: (init: unknown) => {
      mockUseSharedValue(init);
      return actual.useSharedValue(init);
    },
    useAnimatedStyle: (fn: () => unknown) => {
      mockUseAnimatedStyle(fn);
      return actual.useAnimatedStyle(fn);
    },
    useFrameCallback: (...args: unknown[]) => {
      mockUseFrameCallback(...args);
      if (typeof actual.useFrameCallback === 'function') {
        const handle = actual.useFrameCallback(...args);
        if (handle && typeof handle.setActive === 'function') {
          const origSetActive = handle.setActive;
          return {
            ...handle,
            setActive: (next: boolean) => {
              mockSetActive(next);
              return origSetActive(next);
            },
          };
        }
        return handle;
      }
      return { setActive: mockSetActive, callbackId: 0, isActive: Boolean(args[1] ?? true) };
    },
  };
});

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
    }
  );
});

const MOCK_ALIEN_ASSETS: AlienPoseAssets = {
  idle: { uri: 'mock://aliens/pea-brain-scout/idle.webp' },
  closeup: { uri: 'mock://aliens/pea-brain-scout/closeup.webp' },
  hit_light: { uri: 'mock://aliens/pea-brain-scout/hit_light.webp' },
  hit_medium: { uri: 'mock://aliens/pea-brain-scout/hit_medium.webp' },
  hit_heavy: { uri: 'mock://aliens/pea-brain-scout/hit_heavy.webp' },
  defeated: { uri: 'mock://aliens/pea-brain-scout/defeated.webp' },
};

beforeEach(() => {
  __setAppActiveForTests(true);
  clearRuntimeAlienRegistryForTest();
  mockUseFrameCallback.mockClear();
  mockSetActive.mockClear();
  mockUseSharedValue.mockClear();
  mockUseAnimatedStyle.mockClear();
  resetPerfViolations();
});

afterEach(() => {
  __setAppActiveForTests(true);
  clearRuntimeAlienRegistryForTest();
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('Alien Enemy Types, Thresholds, and Registry Contracts', () => {
  it('classifies damage thresholds cleanly across 1–50 (light), 51–199 (medium), and 200+ (heavy)', () => {
    expect(ALIEN_DAMAGE_THRESHOLDS).toEqual({ lightMax: 50, heavyMin: 200 });

    // Light tier: <= 50 (including safe fallbacks for <= 0 / NaN)
    for (const dmg of [-10, 0, Number.NaN, 1, 15, 49, 50]) {
      expect(getAlienHitTier(dmg)).toBe('light');
      expect(getAlienHitPose(dmg)).toBe('hit_light');
    }

    // Medium tier: 51..199
    for (const dmg of [50.1, 51, 80, 150, 199, 199.9]) {
      expect(getAlienHitTier(dmg)).toBe('medium');
      expect(getAlienHitPose(dmg)).toBe('hit_medium');
    }

    // Heavy tier: 200+
    for (const dmg of [200, 201, 350, 1200, 99999]) {
      expect(getAlienHitTier(dmg)).toBe('heavy');
      expect(getAlienHitPose(dmg)).toBe('hit_heavy');
    }

    expect(alienHitPoseForTier('light')).toBe('hit_light');
    expect(alienHitPoseForTier('medium')).toBe('hit_medium');
    expect(alienHitPoseForTier('heavy')).toBe('hit_heavy');
  });

  it('keeps hit pose hold durations inside FX_BUDGET.maxCascadeMs and monotonically escalating', () => {
    expect(ALIEN_HIT_HOLD_MS.light).toBeLessThan(ALIEN_HIT_HOLD_MS.medium);
    expect(ALIEN_HIT_HOLD_MS.medium).toBeLessThan(ALIEN_HIT_HOLD_MS.heavy);
    expect(ALIEN_HIT_HOLD_MS.heavy).toBeLessThanOrEqual(FX_BUDGET.maxCascadeMs);

    // Physical impulse also escalates monotonically across light -> medium -> heavy
    expect(ALIEN_HIT_IMPULSE.light.recoilXRatio).toBeLessThan(ALIEN_HIT_IMPULSE.medium.recoilXRatio);
    expect(ALIEN_HIT_IMPULSE.medium.recoilXRatio).toBeLessThan(ALIEN_HIT_IMPULSE.heavy.recoilXRatio);
    expect(ALIEN_HIT_IMPULSE.light.tiltDeg).toBeLessThan(ALIEN_HIT_IMPULSE.medium.tiltDeg);
    expect(ALIEN_HIT_IMPULSE.medium.tiltDeg).toBeLessThan(ALIEN_HIT_IMPULSE.heavy.tiltDeg);
    expect(ALIEN_HIT_IMPULSE.light.squashY).toBeGreaterThan(ALIEN_HIT_IMPULSE.medium.squashY);
    expect(ALIEN_HIT_IMPULSE.medium.squashY).toBeGreaterThan(ALIEN_HIT_IMPULSE.heavy.squashY);
  });

  it('maps legacy HitTier (0..3) and crit fallback cleanly when numeric damage is omitted', () => {
    expect(alienHitTierFromLegacyHitTier(0, false)).toBe('light');
    expect(alienHitTierFromLegacyHitTier(0, true)).toBe('medium');
    expect(alienHitTierFromLegacyHitTier(1, false)).toBe('medium');
    expect(alienHitTierFromLegacyHitTier(2, false)).toBe('medium');
    expect(alienHitTierFromLegacyHitTier(3, false)).toBe('heavy');
    expect(alienHitTierFromLegacyHitTier(undefined, false)).toBe('light');
    expect(alienHitTierFromLegacyHitTier(undefined, true)).toBe('medium');
  });

  it('normalizes canonical and aliased codeMotionLayers and resolves manifest profiles by legacy or alien name', () => {
    for (const fx of ALIEN_CODE_MOTION_EFFECTS) {
      expect(normalizeAlienCodeMotionEffect(fx)).toBe(fx);
    }
    expect(normalizeAlienCodeMotionEffect('ufo_beam')).toBe('ufo_hover_beam');
    expect(normalizeAlienCodeMotionEffect('brain-waves')).toBe('brain_pulse');
    expect(normalizeAlienCodeMotionEffect('cosmic_halo')).toBe('lightning_halo');
    expect(normalizeAlienCodeMotionEffect('unknown_xyz')).toBeNull();

    expect(
      normalizeAlienCodeMotionLayers(['ufo_beam', 'ufo_hover_beam', 'orbiting_cards', 'invalid'])
    ).toEqual(['ufo_hover_beam', 'orbiting_cards']);

    registerAlienProfiles([
      {
        slug: 'mind-throne-oracle',
        legacyKey: 'Ancient Dragon',
        legacyName: 'Ancient Dragon',
        alienName: 'Zorblax the Card-Juggler',
        brainTier: 4,
        codeMotionLayers: ['orbiting_cards', 'brain_waves', 'ufo_beam'],
      },
    ]);

    expect(toAlienSlug('Ancient Dragon')).toBe('mind-throne-oracle');
    expect(toAlienSlug('Zorblax the Card-Juggler')).toBe('mind-throne-oracle');
    const profile = getAlienVisualProfile('Ancient Dragon');
    expect(profile.slug).toBe('mind-throne-oracle');
    expect(profile.brainTier).toBe(4);
    expect(profile.hover).toBe(true);
    expect(profile.codeMotionLayers).toEqual(['orbiting_cards', 'brain_pulse', 'ufo_hover_beam']);

    expect(hasAlienEnemyAssets('Ancient Dragon')).toBe(false);
    registerAlienAssets('mind-throne-oracle', MOCK_ALIEN_ASSETS);
    expect(hasAlienEnemyAssets('Ancient Dragon')).toBe(true);
    expect(getAlienPoseAssets('Ancient Dragon')).toBe(MOCK_ALIEN_ASSETS);

    // Manifest loader supports both enemies[] and legacyAliases (matching docs/alien-roster-manifest.json)
    registerAlienManifest({
      enemies: [
        {
          slug: 'scout-bloop',
          legacyKey: 'Dozy Bunny',
          legacyName: 'Dozy Bunny',
          alienName: 'Scout Bloop',
          brainTier: 1,
          accentColor: '#9EE0C5',
          secondaryColor: '#3B261D',
          hover: false,
          codeMotionLayers: ['standee_pedestal', 'rotating_eye', 'dizzy_stars'],
        },
      ],
      legacyAliases: { Rabbit: 'scout-bloop' },
    });
    expect(toAlienSlug('Rabbit')).toBe('scout-bloop');
    expect(getAlienVisualProfile('Rabbit').slug).toBe('scout-bloop');
  });

  it('splits back/front code motion effects properly, gates dizzy_stars strictly on defeat, and keeps closeup clean', () => {
    const effects = [
      'ufo_hover_beam',
      'orbiting_cards',
      'rotating_eye',
      'lightning_halo',
      'dizzy_stars',
    ] as const;
    expect(resolvePlaneEffects(effects, 'back', false, false)).toEqual([
      'ufo_hover_beam',
      'orbiting_cards',
      'lightning_halo',
    ]);
    // Alive enemies do NOT show dizzy_stars even when listed in manifest codeMotionLayers
    expect(resolvePlaneEffects(effects, 'front', false, false)).toEqual([
      'orbiting_cards',
      'rotating_eye',
      'lightning_halo',
    ]);
    // Defeat automatically shows dizzy_stars on front plane (whether listed or not)
    expect(resolvePlaneEffects(['brain_pulse'], 'front', true, false)).toEqual(['dizzy_stars']);
    expect(resolvePlaneEffects(['standee_pedestal', 'dizzy_stars'], 'front', true, false)).toEqual([
      'dizzy_stars',
    ]);
    // Closeup suppresses full-body arena overlays while alive
    expect(resolvePlaneEffects(effects, 'back', false, true)).toEqual([]);
    expect(resolvePlaneEffects(effects, 'front', false, true)).toEqual([]);
  });

  it('resolves pose asset fallbacks gracefully for full, partial, and ungenerated packs', () => {
    expect(ALIEN_POSE_KEYS).toHaveLength(6);
    expect(resolveAlienPoseSource(MOCK_ALIEN_ASSETS, 'hit_heavy')).toEqual({
      source: MOCK_ALIEN_ASSETS.hit_heavy,
      usedFallbackIdle: false,
    });
    expect(resolveAlienPoseSource({ idle: MOCK_ALIEN_ASSETS.idle }, 'closeup')).toEqual({
      source: MOCK_ALIEN_ASSETS.idle,
      usedFallbackIdle: true,
    });
    expect(resolveAlienPoseSource(null, 'idle')).toEqual({
      source: null,
      usedFallbackIdle: false,
    });
  });

  it('auto-populates all 78 aliens + legacyAliases with 1:1 parity against docs/alien-roster-manifest.json', () => {
    const manifestPath = path.resolve(__dirname, '../docs/alien-roster-manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      enemies: {
        slug: string;
        legacyKey?: string;
        legacyName?: string;
        alienName?: string;
        brainTier: number;
        accentColor?: string;
        secondaryColor?: string;
        hover?: boolean;
        codeMotionLayers: string[];
      }[];
      legacyAliases: Record<string, string>;
    };

    expect(ALL_ALIEN_MANIFEST_SLUGS).toHaveLength(manifest.enemies.length);
    expect(ALIEN_MANIFEST_PROFILES).toHaveLength(78);
    expect(ALIEN_MANIFEST_LEGACY_ALIASES).toEqual(manifest.legacyAliases);

    // Every single manifest enemy resolves by slug, legacyKey, legacyName, AND alienName with matching visual profile
    for (const entry of manifest.enemies) {
      expect(toAlienSlug(entry.slug)).toBe(entry.slug);
      if (entry.alienName) expect(toAlienSlug(entry.alienName)).toBe(entry.slug);
      if (entry.legacyKey) expect(toAlienSlug(entry.legacyKey)).toBe(entry.slug);
      if (entry.legacyName) expect(toAlienSlug(entry.legacyName)).toBe(entry.slug);

      const profile = getAlienVisualProfile(entry.slug);
      expect(profile.slug).toBe(entry.slug);
      expect(profile.brainTier).toBe(entry.brainTier);
      expect(profile.accentColor).toBe(entry.accentColor);
      expect(profile.secondaryColor).toBe(entry.secondaryColor);
      expect(profile.hover).toBe(Boolean(entry.hover));
      expect(profile.codeMotionLayers).toEqual(entry.codeMotionLayers);
    }

    // Every legacyAlias resolves to its canonical alien slug
    for (const [alias, expectedSlug] of Object.entries(manifest.legacyAliases)) {
      expect(toAlienSlug(alias)).toBe(expectedSlug);
      expect(getAlienVisualProfile(alias).slug).toBe(expectedSlug);
    }

    // Spot-check all 3 Slay-the-Spire Finale Overlords
    expect(getAlienVisualProfile('all-the-brains').brainTier).toBe(5);
    expect(getAlienVisualProfile('The Hydra').slug).toBe('nebula-tri-hydra');
    expect(getAlienVisualProfile('nebula-tri-hydra').brainTier).toBe(5);
    expect(getAlienVisualProfile('chrono-architect-zero').brainTier).toBe(5);
  });
});

describe('AlienStandeeRig 3-Tier Hit-Reaction State Machine & Closeup Rendering', () => {
  it('flashes hit_light (1–50), hit_medium (51–199), and hit_heavy (200+) then settles back to idle', () => {
    jest.useFakeTimers();
    const poseHistory: AlienPoseKey[] = [];

    const view = render(
      <AlienStandeeRig
        slug="pea-brain-scout"
        enemyName="Pea-Brain Scout"
        size={96}
        assets={MOCK_ALIEN_ASSETS}
        hp={500}
        maxHp={500}
        onPoseChange={(p) => poseHistory.push(p)}
      />
    );

    expect(view.getByTestId('alien-pose-idle')).toBeTruthy();
    expect(view.getByTestId('alien-standee-image').props.source).toEqual(MOCK_ALIEN_ASSETS.idle);

    // 1. Light hit (50 damage -> hit_light)
    view.rerender(
      <AlienStandeeRig
        slug="pea-brain-scout"
        enemyName="Pea-Brain Scout"
        size={96}
        assets={MOCK_ALIEN_ASSETS}
        hp={450}
        maxHp={500}
        lastHitDamage={50}
        hitReactionNonce={1}
        onPoseChange={(p) => poseHistory.push(p)}
      />
    );
    expect(view.getByTestId('alien-pose-hit_light')).toBeTruthy();
    expect(view.getByTestId('alien-standee-image').props.source).toEqual(MOCK_ALIEN_ASSETS.hit_light);

    act(() => {
      jest.advanceTimersByTime(ALIEN_HIT_HOLD_MS.light + 10);
    });
    expect(view.getByTestId('alien-pose-idle')).toBeTruthy();

    // 2. Medium hit (51 damage -> hit_medium)
    view.rerender(
      <AlienStandeeRig
        slug="pea-brain-scout"
        enemyName="Pea-Brain Scout"
        size={96}
        assets={MOCK_ALIEN_ASSETS}
        hp={399}
        maxHp={500}
        lastHitDamage={51}
        hitReactionNonce={2}
        onPoseChange={(p) => poseHistory.push(p)}
      />
    );
    expect(view.getByTestId('alien-pose-hit_medium')).toBeTruthy();
    expect(view.getByTestId('alien-standee-image').props.source).toEqual(MOCK_ALIEN_ASSETS.hit_medium);

    act(() => {
      jest.advanceTimersByTime(ALIEN_HIT_HOLD_MS.medium + 10);
    });
    expect(view.getByTestId('alien-pose-idle')).toBeTruthy();

    // 3. Heavy hit (200 damage -> hit_heavy)
    view.rerender(
      <AlienStandeeRig
        slug="pea-brain-scout"
        enemyName="Pea-Brain Scout"
        size={96}
        assets={MOCK_ALIEN_ASSETS}
        hp={199}
        maxHp={500}
        lastHitDamage={200}
        hitReactionNonce={3}
        onPoseChange={(p) => poseHistory.push(p)}
      />
    );
    expect(view.getByTestId('alien-pose-hit_heavy')).toBeTruthy();
    expect(view.getByTestId('alien-standee-image').props.source).toEqual(MOCK_ALIEN_ASSETS.hit_heavy);

    // 4. Tiny cascade follow-up beat (12 dmg) does NOT downgrade active hit_heavy
    view.rerender(
      <AlienStandeeRig
        slug="pea-brain-scout"
        enemyName="Pea-Brain Scout"
        size={96}
        assets={MOCK_ALIEN_ASSETS}
        hp={187}
        maxHp={500}
        lastHitDamage={12}
        hitReactionNonce={4}
        isFollowUpHit={true}
        onPoseChange={(p) => poseHistory.push(p)}
      />
    );
    expect(view.getByTestId('alien-pose-hit_heavy')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(ALIEN_HIT_HOLD_MS.heavy + 10);
    });
    expect(view.getByTestId('alien-pose-idle')).toBeTruthy();
    expect(poseHistory).toEqual([
      'idle',
      'hit_light',
      'idle',
      'hit_medium',
      'idle',
      'hit_heavy',
      'idle',
    ]);
  });

  it('transitions straight to defeated with orbiting dizzy_stars on lethal hit and never reverts to idle', () => {
    jest.useFakeTimers();

    const view = render(
      <AlienStandeeRig
        slug="pea-brain-scout"
        enemyName="Pea-Brain Scout"
        size={96}
        assets={MOCK_ALIEN_ASSETS}
        codeMotionLayers={['brain_pulse']}
        hp={100}
        maxHp={500}
      />
    );
    expect(view.getByTestId('alien-pose-idle')).toBeTruthy();
    expect(view.queryByTestId('alien-motion-dizzy-stars')).toBeNull();

    // Lethal 250-damage blow drops HP to 0 -> goes straight to defeated!
    view.rerender(
      <AlienStandeeRig
        slug="pea-brain-scout"
        enemyName="Pea-Brain Scout"
        size={96}
        assets={MOCK_ALIEN_ASSETS}
        codeMotionLayers={['brain_pulse']}
        hp={0}
        maxHp={500}
        lastHitDamage={250}
        hitReactionNonce={1}
      />
    );

    expect(view.getByTestId('alien-pose-defeated')).toBeTruthy();
    expect(view.getByTestId('alien-standee-image').props.source).toEqual(MOCK_ALIEN_ASSETS.defeated);
    expect(view.getByTestId('alien-motion-dizzy-stars')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1000);
    });
    expect(view.getByTestId('alien-pose-defeated')).toBeTruthy();
  });

  it('renders closeup portrait variant cleanly and suppresses arena back/front layers', () => {
    const view = render(
      <AlienStandeeRig
        slug="pea-brain-scout"
        enemyName="Pea-Brain Scout"
        size={88}
        variant="closeup"
        assets={MOCK_ALIEN_ASSETS}
        codeMotionLayers={['ufo_hover_beam', 'orbiting_cards', 'rotating_eye']}
      />
    );

    expect(view.getByTestId('alien-pose-closeup')).toBeTruthy();
    expect(view.getByTestId('alien-standee-image').props.source).toEqual(MOCK_ALIEN_ASSETS.closeup);
    expect(view.queryByTestId('alien-motion-ufo-beam')).toBeNull();
    expect(view.queryByTestId('alien-motion-orbiting-cards')).toBeNull();
    expect(view.queryByTestId('alien-motion-rotating-eye')).toBeNull();
  });

  it('renders graceful papercraft SVG fallback when an alien slug has no generated WebP assets yet', () => {
    const view = render(
      <AlienStandeeRig
        slug="unbuilt-cosmic-alien"
        enemyName="Unbuilt Cosmic Alien"
        size={80}
        hp={100}
        maxHp={100}
        codeMotionLayers={['orbiting_cards', 'brain_pulse']}
      />
    );

    expect(view.getByTestId('alien-pose-idle')).toBeTruthy();
    expect(view.getByTestId('alien-standee-fallback')).toBeTruthy();
    expect(view.queryByTestId('alien-standee-image')).toBeNull();

    // Still flashes hit_heavy gracefully on fallback!
    view.rerender(
      <AlienStandeeRig
        slug="unbuilt-cosmic-alien"
        enemyName="Unbuilt Cosmic Alien"
        size={80}
        hp={10}
        maxHp={100}
        lastHitDamage={320}
        hitReactionNonce={1}
        quiet
      />
    );
    expect(view.getByTestId('alien-pose-hit_heavy')).toBeTruthy();
    expect(view.getByTestId('alien-standee-fallback')).toBeTruthy();
  });

  it('renders all 10 AlienCodeMotionLayer effects cleanly across back/front planes and hides them in silhouette mode', () => {
    const backView = render(
      <AlienCodeMotionLayer
        layer="back"
        effects={ALIEN_CODE_MOTION_EFFECTS}
        size={96}
        seedKey="finale-boss"
      />
    );
    expect(backView.getByTestId('alien-motion-standee-pedestal')).toBeTruthy();
    expect(backView.getByTestId('alien-motion-ufo-beam')).toBeTruthy();
    expect(backView.getByTestId('alien-motion-brain-pulse')).toBeTruthy();
    expect(backView.getByTestId('alien-motion-lightning-halo-back')).toBeTruthy();
    expect(backView.getByTestId('alien-motion-orbiting-cards-back')).toBeTruthy();
    expect(backView.getByTestId('alien-motion-orbiting-shapes-back')).toBeTruthy();
    backView.unmount();

    const frontView = render(
      <AlienCodeMotionLayer
        layer="front"
        effects={ALIEN_CODE_MOTION_EFFECTS}
        size={96}
        seedKey="finale-boss"
        defeated
      />
    );
    expect(frontView.getByTestId('alien-motion-orbiting-cards')).toBeTruthy();
    expect(frontView.getByTestId('alien-motion-orbiting-shapes')).toBeTruthy();
    expect(frontView.getByTestId('alien-motion-rotating-eye')).toBeTruthy();
    expect(frontView.getByTestId('alien-motion-lightning-halo-front')).toBeTruthy();
    expect(frontView.getByTestId('alien-motion-musical-notes')).toBeTruthy();
    expect(frontView.getByTestId('alien-motion-spark-burst')).toBeTruthy();
    expect(frontView.getByTestId('alien-motion-dizzy-stars')).toBeTruthy();
    frontView.unmount();

    const silView = render(
      <AlienCodeMotionLayer
        layer="front"
        effects={ALIEN_CODE_MOTION_EFFECTS}
        size={96}
        silhouette
      />
    );
    expect(silView.toJSON()).toBeNull();
  });
});

describe('EnemyAvatar Integration, Battle Damage Plumb-Through, and Battery Guardrails', () => {
  it('routes EnemyAvatar to AlienStandeeRig for closeup vs full battle standee and plumbs battle hit damage', () => {
    registerAlienAssets('pea-brain-scout', MOCK_ALIEN_ASSETS);
    registerAlienProfiles([
      {
        slug: 'pea-brain-scout',
        alienName: 'Pea-Brain Scout',
        brainTier: 1,
        codeMotionLayers: ['orbiting_cards', 'ufo_hover_beam'],
      },
    ]);

    // Briefing / menu closeup: shows closeup pose, skips standee base tab & arena overlays
    const closeupView = render(
      <EnemyAvatar
        enemy="Pea-Brain Scout"
        size={88}
        variant="closeup"
        lightweight
        animate={false}
        testID="briefing-alien"
      />
    );
    expect(closeupView.getByTestId('briefing-alien')).toBeTruthy();
    expect(closeupView.getByTestId('alien-pose-closeup')).toBeTruthy();
    expect(closeupView.queryByTestId('paper-standee-base')).toBeNull();
    expect(closeupView.queryByTestId('alien-motion-ufo-beam')).toBeNull();
    closeupView.unmount();

    // Live battle standee: renders full pose + code motion layers + 3-tier hit damage reactions
    const arenaView = render(
      <EnemyAvatar
        enemy="Pea-Brain Scout"
        size={96}
        hp={500}
        maxHp={500}
        variant="full"
        testID="arena-alien"
      />
    );
    expect(arenaView.getByTestId('alien-pose-idle')).toBeTruthy();
    expect(arenaView.getByTestId('alien-motion-ufo-beam')).toBeTruthy();
    expect(arenaView.getByTestId('alien-motion-orbiting-cards')).toBeTruthy();

    // Plumb a 125-damage hit via reaction + lastHitDamage -> hit_medium
    arenaView.rerender(
      <EnemyAvatar
        enemy="Pea-Brain Scout"
        size={96}
        hp={375}
        maxHp={500}
        variant="full"
        reaction={{ type: 'pain', id: 1, damage: 125, isLeadBeat: true }}
        lastHitDamage={125}
        hitReactionNonce={1}
        testID="arena-alien"
      />
    );
    expect(arenaView.getByTestId('alien-pose-hit_medium')).toBeTruthy();

    // Plumb a 280-damage crit -> hit_heavy
    arenaView.rerender(
      <EnemyAvatar
        enemy="Pea-Brain Scout"
        size={96}
        hp={95}
        maxHp={500}
        variant="full"
        reaction={{ type: 'crit_pain', id: 2, damage: 280, isLeadBeat: true }}
        lastHitDamage={280}
        hitReactionNonce={2}
        testID="arena-alien"
      />
    );
    expect(arenaView.getByTestId('alien-pose-hit_heavy')).toBeTruthy();
    // EnemyAvatar also respects `enemy.alienSlug` directly even when display name differs (for EnemyInstance / FoeDef integration)
    registerAlienAssets('all-the-brains', MOCK_ALIEN_ASSETS);
    const bossViaProp = render(
      <EnemyAvatar
        enemy={{ name: 'Mystery Overlord', icon: 'lorc/brain', tier: 4, alienSlug: 'all-the-brains' }}
        size={96}
        variant="closeup"
        lightweight
        animate={false}
        testID="finale-boss-closeup"
      />
    );
    expect(bossViaProp.getByTestId('finale-boss-closeup')).toBeTruthy();
    expect(bossViaProp.getByTestId('alien-pose-closeup')).toBeTruthy();
    expect(bossViaProp.getByTestId('alien-standee-image').props.source).toEqual(MOCK_ALIEN_ASSETS.closeup);
    bossViaProp.unmount();
  });

  it('plumbs beat.displayDamage through scriptFor and useEnemyConductor into lastHitDamage / hitReactionNonce', () => {
    const events: RunEvent[] = [
      { id: 1, type: 'hit', amount: 180, slots: [0, 1, 2] },
      { id: 2, type: 'blast', amount: 65, slots: [3], source: 'weapon:blast_powder' },
    ];
    const script = scriptFor(events, {
      weapons: [{ id: 'blast_powder', name: 'Blast Powder' }],
      turnDamage: 245,
    });
    const beatSeg = script.segments.find((s) => s.kind === 'beats');
    expect(beatSeg && beatSeg.kind === 'beats').toBe(true);
    if (beatSeg && beatSeg.kind === 'beats') {
      const lead = beatSeg.beats.find((b) => b.lead);
      const followUp = beatSeg.beats.find((b) => !b.lead);
      expect(lead?.damage).toBe(180);
      expect(lead?.displayDamage).toBe(245);
      expect(getAlienHitTier(lead?.displayDamage ?? 0)).toBe('heavy');
      expect(followUp?.damage).toBe(65);
      expect(followUp?.displayDamage).toBe(65);
    }

    const { result } = renderHook(() =>
      useEnemyConductor({ enemyName: 'Pea-Brain Scout', hp: 300, maxHp: 500 })
    );
    expect(result.current.lastHitDamage).toBeNull();
    expect(result.current.hitReactionNonce).toBe(0);

    act(() => {
      result.current.triggerReaction('pain', { damage: 35, isLeadBeat: true });
    });
    expect(result.current.lastHitDamage).toBe(35);
    expect(result.current.hitReactionNonce).toBe(1);
    expect(result.current.reaction?.damage).toBe(35);

    act(() => {
      result.current.triggerReaction('crit_pain', { damage: 245, isLeadBeat: true });
    });
    expect(result.current.lastHitDamage).toBe(245);
    expect(result.current.hitReactionNonce).toBe(2);
    expect(result.current.reaction?.damage).toBe(245);

    // Non-hit reactions (taunt/attack) do NOT overwrite lastHitDamage or bump hitReactionNonce
    act(() => {
      result.current.triggerReaction('taunt');
    });
    expect(result.current.lastHitDamage).toBe(245);
    expect(result.current.hitReactionNonce).toBe(2);

    // Subsequent hit without numeric damage clears stale lastHitDamage so legacy hitTier fallback runs cleanly
    act(() => {
      result.current.triggerReaction('pain', { hitTier: 0 });
    });
    expect(result.current.lastHitDamage).toBeNull();
    expect(result.current.hitReactionNonce).toBe(3);
  });

  it('enforces single-loop perfWatchdog & useAppActive background gating (0 loops static or backgrounded)', () => {
    registerAlienAssets('pea-brain-scout', MOCK_ALIEN_ASSETS);

    // 1. Static lightweight alien avatar allocates ZERO Reanimated shared values, animated styles, or frame loops
    mockUseSharedValue.mockClear();
    mockUseAnimatedStyle.mockClear();
    mockUseFrameCallback.mockClear();
    const staticView = render(
      <EnemyAvatar
        enemy="Pea-Brain Scout"
        size={48}
        variant="closeup"
        lightweight
        animate={false}
      />
    );
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);
    expect(mockUseFrameCallback).not.toHaveBeenCalled();
    expect(mockUseSharedValue).not.toHaveBeenCalled();
    expect(mockUseAnimatedStyle).not.toHaveBeenCalled();
    staticView.unmount();

    // 2. Live standalone AlienStandeeRig with back + front code layers uses strictly 1 guarded loop
    const liveRig = render(
      <AlienStandeeRig
        slug="pea-brain-scout"
        size={96}
        assets={MOCK_ALIEN_ASSETS}
        codeMotionLayers={['orbiting_cards', 'brain_pulse', 'lightning_halo']}
        animate
      />
    );
    expect(getPerfSnapshot().activeFrameLoops).toBe(1);
    expect(getPerfSnapshot().violations).toEqual([]);

    // 3. Backgrounding drops active frame loops immediately to 0 and halts frameCallback
    act(() => {
      __setAppActiveForTests(false);
    });
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);
    expect(mockSetActive).toHaveBeenLastCalledWith(false);

    // 4. Returning to foreground cleanly resumes the single loop
    act(() => {
      __setAppActiveForTests(true);
    });
    expect(getPerfSnapshot().activeFrameLoops).toBe(1);
    expect(mockSetActive).toHaveBeenLastCalledWith(true);
    liveRig.unmount();
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);

    // 5. Live EnemyAvatar hosting AlienStandeeRig shares useCreatureMotion's single loop (1 total, not 2!)
    const liveAvatar = render(
      <EnemyAvatar
        enemy="Pea-Brain Scout"
        size={96}
        variant="full"
        animate
      />
    );
    expect(getPerfSnapshot().activeFrameLoops).toBe(1);
    liveAvatar.unmount();
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);
  });
});
