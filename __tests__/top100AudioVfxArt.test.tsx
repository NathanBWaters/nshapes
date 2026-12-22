/**
 * Regression & Verification Suite for Top-100 Audio / VFX / Art / Rig / Wardrobe / Asset Fixes:
 * #5, #17, #18, #28, #29, #30, #37, #86, #87, #89, #90, #91, #92, #93, #98, #100
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { Image, Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { FINISHER_DEFAULT_BANNER_DELAY_MS, FinisherBannerDelayMsStorage, resetFinisherTuningDefaults } from '@/utils/fxSettingsStorage';
import KillCamOverlay, { SLOWMO_BANNER_DELAY_MS } from '@/adventure/fx/KillCamOverlay';
import { makeNativeLimiterCurve, SOFT_CLIP_CEILING } from '@/audio/chip';
import {
  computeNextSleepDeadlineMs,
  nativeShapeProfileFor,
  scaleNativeFrameDtMs,
} from '@/adventure/fx/dopamineMax/DopamineCanvas';
import { DEFAULT_INSTRUMENT_PATCHES, FACTORY_AUDIO_CONFIG, SONG_CATALOG, SONG_IDS } from '@/audio/defaults';
import { INSTRUMENTS } from '@/audio/instruments';
import { AlienStandeeRig, detectAlienPoseFallback } from '@/components/enemies/AlienStandeeRig';
import { ALIEN_ENEMY_ASSETS } from '@/components/enemies/alienEnemyAssets';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import { SkeletalRigRenderer } from '@/rig';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { EnemyAvatar } from '@/components/enemies/EnemyAvatar';
import Icon, { getIconRegistryEntry, resolveIconColorTreatment } from '@/components/Icon';
import * as SpriteAtlas from '@/adventure/fx/dopamineMax/spriteAtlas';
import { computePrimedEquation, evalPrimedConditions, evalPrimedScaleCount, fmtIgnition } from '@/adventure/fx/ignitionEquation';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { PASSIVE_TUNING } from '@/adventure/data/passives';
import { getLevel } from '@/adventure/data/levels';
import { createRun } from '@/adventure/engine/run';
import { createMaxedSave } from '@/adventure/progress';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { resolveThumbColors } from '@/components/wardrobe/CosmeticThumb';
import { COSMETICS } from '@/rig/cosmetics';
import { formatWardrobeUnlockHint, getWardrobeUnlockSource } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import {
  MAX_NB3_WEB_KEEPALIVE,
  clearNb3PreloadCacheForTest,
  getNb3WebKeepaliveCount,
  preloadNb3Source,
} from '@/components/papercraft/nb3Preload';
import { GearBelt } from '@/adventure/fx/GearBelt';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import {
  getPerfSnapshot,
  installPerfWatchdog,
  registerInfiniteAnimation,
  resetPerfViolations,
} from '@/utils/perfWatchdog';
import { MusicStorage, SoundStorage, storage } from '@/utils/storage';
import { makeIgnition, makeStubAnchors, wrapWardrobe as wrap } from './testUtils/audioFxTestHarness';

const ROOT = path.resolve(__dirname, '..');

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

describe('Top-100 Audio / VFX / Art / Rig / Asset Fixes', () => {
  afterEach(() => {
    __setAppActiveForTests(true);
    jest.useRealTimers();
    jest.restoreAllMocks();
    storage.clearAll();
    resetFinisherTuningDefaults();
    resetPerfViolations();
    clearNb3PreloadCacheForTest();
  });

  // ── #5: Default KillCam Banner Timing ────────────────────────────────────────
  it('[#5] mounts KillCam victory banner on default non-boss wins even when legacy 1800ms delay was stored', () => {
    jest.useFakeTimers();
    expect(FINISHER_DEFAULT_BANNER_DELAY_MS).toBe(800);
    expect(SLOWMO_BANNER_DELAY_MS).toBe(800);

    // Even if a player had old default 1800ms persisted on a 1800ms non-boss hold, clamp ensures banner mounts!
    FinisherBannerDelayMsStorage.set(1800);
    const view = render(
      <KillCamOverlay
        ignition={makeIgnition({ id: 9001, foeName: 'Gloop Scout', turnDamage: 240 })}
        victory
        stars={1}
        endReason="defeated"
        damageReceived={1}
        mistakes={1}
        isBoss={false}
        cinemaMode="full"
        triggerNow
        anchors={makeStubAnchors({ foe: { x: 260, y: 120, w: 80, h: 80 }, board: { x: 20, y: 220, w: 340, h: 360 } })}
        stageSize={{ w: 390, h: 844 }}
        enabled
        holdMs={1800}
      />
    );
    act(() => { jest.advanceTimersByTime(1400); });
    expect(view.getByTestId('kill-cam-headline')).toHaveTextContent('NICE JOB!');
    view.unmount();
  });

  // ── #17: Native Audio Master Limiter Curve ───────────────────────────────────
  it('[#17] generates a 4096-sample odd-symmetric monotonic native limiter curve bounded by SOFT_CLIP_CEILING', () => {
    const curve = makeNativeLimiterCurve();
    expect(curve).toBeInstanceOf(Float32Array);
    expect(curve.length).toBe(4096);
    expect(Math.abs(curve[Math.floor(curve.length / 2)])).toBeLessThan(0.01);
    for (let i = 1; i < curve.length; i++) {
      expect(curve[i]).toBeGreaterThanOrEqual(curve[i - 1] - 1e-6);
      expect(Math.abs(curve[i])).toBeLessThanOrEqual(SOFT_CLIP_CEILING + 1e-4);
    }
    expect(curve[0] + curve[curve.length - 1]).toBeCloseTo(0, 4);
    expect(curve[512] + curve[curve.length - 1 - 512]).toBeCloseTo(0, 4);
  });

  // ── #18: Native VFX Freeze Bug & Parity ──────────────────────────────────────
  it('[#18] keeps sleep deadline monotonic, scales native dt by bullet-time slow, and distinguishes native shapes', () => {
    const firstDeadline = computeNextSleepDeadlineMs(0, 1000, 2000);
    expect(firstDeadline).toBe(3140);
    const afterShortBurst = computeNextSleepDeadlineMs(firstDeadline, 1100, 400);
    expect(afterShortBurst).toBe(firstDeadline);
    const afterLongerBurst = computeNextSleepDeadlineMs(afterShortBurst, 1500, 2500);
    expect(afterLongerBurst).toBe(4140);

    expect(scaleNativeFrameDtMs(16, 1)).toBeCloseTo(16, 4);
    expect(scaleNativeFrameDtMs(16, 10)).toBeCloseTo(1.6, 4);
    expect(scaleNativeFrameDtMs(250, 1)).toBeCloseTo(33, 4);

    const profiles = new Set([
      nativeShapeProfileFor('coin').kind,
      nativeShapeProfileFor('shard').kind,
      nativeShapeProfileFor('spark').kind,
      nativeShapeProfileFor('confetti').kind,
      nativeShapeProfileFor('petal').kind,
      nativeShapeProfileFor(undefined).kind,
    ]);
    expect(profiles.size).toBe(6);
  });

  // ── #28: Copyright Strings Scrubbed & Default Soundtrack ─────────────────────
  it('[#28] removes commercial artist/track references from defaults.ts and defaults activeSong to cloudline-drift (no classic)', () => {
    expect(FACTORY_AUDIO_CONFIG.soundtrack.activeSong).toBe('cloudline-drift');
    expect(SONG_IDS[0]).toBe('cloudline-drift');
    expect('classic' in SONG_CATALOG).toBe(false);

    const defaultsSrc = fs.readFileSync(path.join(ROOT, 'src/audio/defaults.ts'), 'utf8');
    expect(defaultsSrc).not.toMatch(/70%\s+.+\+\s+30%\s+Playlist/i);
    for (const meta of Object.values(SONG_CATALOG)) {
      expect(meta.inspiredBy).not.toMatch(/Kavinsky|Midnight|Carpenter|Timecop|Gunship|Daft Punk/i);
    }
  });

  // ── #29 & #98: Native Alien Silhouettes & Incomplete Alien Pose Packs ────────
  it('[#29 & #98] passes native silhouette tinting and applies distinct fallback hit/KO FX for partial alien packs', () => {
    const firstValidSlug = Object.keys(ALIEN_ENEMY_ASSETS)[0]!;
    const origOs = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'ios', configurable: true });
    try {
      const silView = render(
        <AlienStandeeRig slug={firstValidSlug} enemyName="Alien Scout" size={96} animate={false} silhouette />
      );
      const img = silView.UNSAFE_getByType(Image);
      const flatStyle = Array.isArray(img.props.style)
        ? Object.assign({}, ...img.props.style.filter(Boolean))
        : img.props.style;
      expect(flatStyle.tintColor).toBe(SILHOUETTE_INK);
      silView.unmount();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOs, configurable: true });
    }

    for (const slug of ['chroma-disco', 'admiral-tentacortex', 'arch-psychic-draconis'] as const) {
      const assets = ALIEN_ENEMY_ASSETS[slug];
      expect(assets).toBeDefined();
      const koFallback = detectAlienPoseFallback(assets, 'defeated');
      expect(koFallback).not.toBe('distinct');

      const koView = render(
        <AlienStandeeRig
          slug={slug}
          enemyName={slug}
          size={96}
          animate={false}
          healthState="knocked_out"
        />
      );
      expect(koView.getByTestId('alien-pose-fallback-ko')).toBeTruthy();
      koView.unmount();
    }

    // tunnel-bore has distinct defeated.webp, but hit_light/hit_medium reuse hit_heavy.webp (tier_duplicate)
    const tunnelAssets = ALIEN_ENEMY_ASSETS['tunnel-bore'];
    expect(detectAlienPoseFallback(tunnelAssets, 'hit_light')).toBe('tier_duplicate');
    expect(detectAlienPoseFallback(tunnelAssets, 'hit_medium')).toBe('tier_duplicate');
    const tunnelHitView = render(
      <AlienStandeeRig
        slug="tunnel-bore"
        enemyName="Tunnel Bore"
        size={96}
        animate={false}
        activeReaction="pain"
        reactionKey={1}
        lastHitDamage={25}
        hitReactionNonce={1}
      />
    );
    expect(tunnelHitView.getByTestId('alien-pose-fallback-hit_light')).toBeTruthy();
    tunnelHitView.unmount();
  });

  // ── #30: SkeletalRigRenderer Tier Downgrade & FighterAvatar Decoupling ───────
  it('[#30] downgrades SkeletalRigRenderer cleanly when animate switches true -> false and decouples skeletal FighterAvatar', () => {
    const view = render(
      <SkeletalRigRenderer character={CHARACTERS_BY_ID.orange_tabby} size={96} animate />
    );
    expect(getPerfSnapshot().activeFrameLoops).toBeGreaterThanOrEqual(1);

    view.rerender(<SkeletalRigRenderer character={CHARACTERS_BY_ID.orange_tabby} size={96} animate={false} />);
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);
    view.unmount();

    const heroView = render(<FighterAvatar character="Orange Tabby" size={96} animate />);
    expect(getPerfSnapshot().activeFrameLoops).toBe(1);
    heroView.rerender(<FighterAvatar character="Orange Tabby" size={96} animate={false} />);
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);
    heroView.unmount();
  });

  // ── #37: Dead Asset Purge ────────────────────────────────────────────────────
  it('[#37] keeps only discord-symbol.svg in assets/icons, 0 files in assets/sounds, and 4 active plates in assets/backdrops', () => {
    const iconEntries = fs.readdirSync(path.join(ROOT, 'assets/icons')).sort();
    expect(iconEntries).toEqual(['discord-symbol.svg']);

    const soundsDir = path.join(ROOT, 'assets/sounds');
    expect(fs.existsSync(soundsDir)).toBe(false);

    const backdropEntries = fs.readdirSync(path.join(ROOT, 'assets/backdrops')).sort();
    expect(backdropEntries).toEqual([
      'intro-abduction.webp',
      'intro-hero.webp',
      'intro-keys.webp',
      'story-ending-plate.webp',
    ]);
  });

  // ── #86: Icon.tsx Semantic Collisions & Color/Tint Support ───────────────────
  it('[#86] resolves semantic sticker collisions and honors explicit tintColor and semantic colors', () => {
    const aquatic = getIconRegistryEntry('lorc/jellyfish');
    const stonePile = getIconRegistryEntry('delapouite/stone-pile');
    const swordClash = getIconRegistryEntry('lorc/sword-clash');

    expect(getIconRegistryEntry('lorc/bee')).not.toBe(aquatic);
    expect(getIconRegistryEntry('lorc/scorpion')).not.toBe(aquatic);
    expect(getIconRegistryEntry('carl-olsen/spider-face')).not.toBe(aquatic);
    expect(getIconRegistryEntry('delapouite/ant')).not.toBe(aquatic);

    expect(getIconRegistryEntry('lorc/quicksand')).not.toBe(stonePile);
    expect(getIconRegistryEntry('delapouite/swamp')).not.toBe(stonePile);

    expect(getIconRegistryEntry('lorc/guillotine')).not.toBe(swordClash);
    expect(getIconRegistryEntry('lorc/scythe')).not.toBe(swordClash);
    expect(getIconRegistryEntry('delapouite/pitchfork')).not.toBe(swordClash);
    expect(getIconRegistryEntry('delapouite/flail')).not.toBe(swordClash);

    expect(resolveIconColorTreatment('#383838')).toEqual({ mode: 'natural' });
    expect(resolveIconColorTreatment('#2B1D14')).toEqual({ mode: 'natural' });
    expect(resolveIconColorTreatment('#6B7280')).toEqual({ mode: 'muted', opacity: 0.54 });
    expect(resolveIconColorTreatment('#FFFFFF')).toEqual({ mode: 'light-contrast', color: '#FFFFFF' });
    expect(resolveIconColorTreatment('#DC2626').mode).toBe('accent');
    expect(resolveIconColorTreatment('#383838', '#111827')).toEqual({ mode: 'tint', color: '#111827' });

    const tinted = render(<Icon name="lorc/crown" size={20} tintColor="#111827" testID="tinted-icon" />);
    expect(tinted.getByTestId('tinted-icon')).toBeTruthy();
    tinted.unmount();
  });

  // ── #87: WebGL2 Recovery, Dead shadowAtlas Removal & Engine-Delegated Ignition
  it('[#87] removes unread shadowAtlas, adds webglcontextrestored, and delegates ignition math cleanly (incl. Cairn Turtle Off-Spot)', () => {
    expect('getShadowAtlasCanvas' in SpriteAtlas).toBe(false);

    const webCanvasSrc = fs.readFileSync(
      path.join(ROOT, 'src/adventure/fx/dopamineMax/DopamineCanvas.web.tsx'),
      'utf8'
    );
    expect(webCanvasSrc).toContain('webglcontextrestored');
    expect(webCanvasSrc).toContain("registerFrameLoop('dopamine-web-canvas')");

    // Shattered 5-attribute Mist ('beige') & Dark ('charcoal') cards use canonical cardstock & background-aware ink
    for (const file of [
      'src/adventure/fx/dopamineMax/DopamineCardDestruction.tsx',
      'src/adventure/fx/dopamineMax/DopamineCardDestruction.web.tsx',
    ]) {
      const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
      expect(src).toContain('getCardStockBackground(card.background)');
      expect(src).toContain('cardColorHex(card.color, card.background');
      expect(src).not.toContain('CARD_BG_SURFACE');
    }

    // Ignition equation helpers delegate to canonical rules/engine.ts and handle Cairn Turtle Off-Spot
    const lvl = getLevel('1-1');
    const save = createMaxedSave();
    const baseRun = createRun(lvl, save, { seed: 101 });
    const turtleRun = {
      ...baseRun,
      passives: ['living_monument'] as typeof baseRun.passives,
      passive: { ...baseRun.passive, turtleSlot: 0 },
      board: baseRun.board.map((slot, idx) =>
        idx >= 1 && idx <= 3 ? { ...slot, selected: true } : { ...slot, selected: false }
      ),
    };
    const rawUnanchored = PASSIVE_TUNING.living_monument['cairn.unanchoredMult'];
    const expectedOffMult = Math.min(1, Math.max(0.5, (typeof rawUnanchored === 'number' ? rawUnanchored : 0.85) || 0.85));
    const eq = computePrimedEquation(turtleRun);
    const offSpot = eq.items.find(item => item.sourceRef === 'passive:living_monument' && item.label.includes('Off-Spot'));
    expect(offSpot).toBeDefined();
    expect(offSpot?.value).toBe(`×${fmtIgnition(expectedOffMult)}`);
    expect(offSpot?.explain).toContain(`${Math.round((1 - expectedOffMult) * 100)}% less damage`);

    // Verify once Cairn Turtle spot is shattered (turtleSlot === null), Off-Spot penalty does NOT apply!
    const shatteredRun = { ...turtleRun, passive: { ...turtleRun.passive, turtleSlot: null } };
    const shatteredEq = computePrimedEquation(shatteredRun);
    expect(shatteredEq.items.find(item => item.sourceRef === 'passive:living_monument' && item.label.includes('Off-Spot'))).toBeUndefined();

    // Verify canonical rules/engine.ts delegation via evalPrimed*
    const fakeDraft = {
      ...baseRun,
      fightMetrics: { ...baseRun.fightMetrics, blasts: 2, lasers: 1, ricochets: 1 },
      _queue: [],
    } as unknown as Parameters<typeof evalPrimedConditions>[0];
    expect(evalPrimedConditions(fakeDraft, [])).toBe(true);
    expect(evalPrimedScaleCount(fakeDraft, 'totalBlasts')).toBe(4);
  });

  // ── #89: AlienFullEnemyAvatar Single Loop & Ledger Accuracy ──────────────────
  it('[#89] runs a single frame loop for AlienFullEnemyAvatar and keeps docs/motion/ledger.md current', () => {
    const view = render(<EnemyAvatar enemy="Gloop Scout" size={96} animate />);
    expect(getPerfSnapshot().activeFrameLoops).toBe(1);
    view.unmount();
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);

    const ledger = fs.readFileSync(path.join(ROOT, 'docs/motion/ledger.md'), 'utf8');
    expect(ledger).toContain('v0.1.409');
    expect(ledger).not.toMatch(/4\.28\s*s\s*hold/i);
  });

  // ── #90: Audio Barrel Lazy autoBalance, Patch Parity & Clean Mute Sync ───────
  it('[#90] excludes autoBalance from root audio barrel (directly and transitively), reconciles INSTRUMENTS to defaults, and syncs mute cleanly', () => {
    const audioDir = path.join(ROOT, 'src/audio');
    const seen = new Set<string>();
    const queue = [path.join(audioDir, 'index.ts')];
    while (queue.length > 0) {
      const file = queue.pop()!;
      if (seen.has(file) || !fs.existsSync(file)) continue;
      seen.add(file);
      const src = fs.readFileSync(file, 'utf8');
      for (const m of src.matchAll(/(?:from|import)\s+['"](\.[^'"]+)['"]/g)) {
        const base = path.resolve(path.dirname(file), m[1]);
        const target = fs.existsSync(`${base}.ts`) ? `${base}.ts` : fs.existsSync(`${base}.tsx`) ? `${base}.tsx` : base;
        queue.push(target);
      }
    }
    expect(seen.has(path.join(audioDir, 'autoBalance.ts'))).toBe(false);

    const indexSrc = fs.readFileSync(path.join(audioDir, 'index.ts'), 'utf8');
    expect(indexSrc).toContain("setAudioSessionType('ambient')");
    expect(indexSrc).not.toContain("'playback'");

    expect(INSTRUMENTS).toEqual(DEFAULT_INSTRUMENT_PATCHES);

    SoundStorage.set(true);
    MusicStorage.set(true);
    const listener = jest.fn();
    const unsub = MusicStorage.subscribe(listener);
    MusicStorage.set(false);
    expect(MusicStorage.get()).toBe(false);
    expect(listener).toHaveBeenCalledWith(false);
    unsub();
  });

  // ── #91: Wardrobe Unlock Hints, Live Try-On, Unrescued Lock, Cache & Colors ──
  it('[#91] shows real unlock hints with transient try-on, blocks unrescued fighters, caches reads, and preserves true thumb colors', () => {
    const item = COSMETICS[0];
    const stageColors = { primary: '#5A3E2B', secondary: '#8C6239', accent: '#E07A5F', ink: '#1E1A18' };
    expect(resolveThumbColors(item, stageColors)).toMatchObject(stageColors);

    const view = render(
      wrap(
        <StyleStoreModal
          visible
          onClose={jest.fn()}
          initialCharacter="orange_tabby"
          unlockedFighters={['Orange Tabby']}
        />
      )
    );
    fireEvent.press(view.getByTestId('style-store-char-panda'));
    expect(view.getByText(/Rescue this friend in Adventure Mode/)).toBeTruthy();

    fireEvent.press(view.getByTestId('style-store-item-royal_crown'));
    const expectedHint = formatWardrobeUnlockHint(getWardrobeUnlockSource('cosmetic:royal_crown'));
    expect(view.getByText(new RegExp(expectedHint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))).toBeTruthy();
    expect(view.getByTestId('style-store-preview-banner')).toBeTruthy();
    expect(WardrobeStorage.get('orange_tabby').hat).toBeNull();
    view.unmount();

    WardrobeStorage.equip('orange_tabby', 'hat', 'propeller_beanie');
    const a = WardrobeStorage.get('orange_tabby');
    const b = WardrobeStorage.get('orange_tabby');
    expect(a.hat).toBe('propeller_beanie');
    expect(b.hat).toBe('propeller_beanie');
  });

  // ── #92: deferredBundle Exclusions & nb3Preload LRU Cap ──────────────────────
  it('[#92] omits dev/feedback screens from deferredBundle idle preload and caps nb3Preload Web keepalive via LRU', () => {
    const deferredSrc = fs
      .readFileSync(path.join(ROOT, 'src/utils/deferredBundle.ts'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*/g, '');
    expect(deferredSrc).not.toMatch(/RewardsSummitStudioView|FeedbackDeckScreen|FxFeedbackDeckScreen|ItemFeedbackModal/);

    const origOs = Platform.OS;
    const origWindow = (globalThis as { window?: unknown }).window;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    class StubWebImage {
      decoding = '';
      src = '';
    }
    (globalThis as { window?: unknown }).window = { Image: StubWebImage };
    try {
      for (let i = 0; i < MAX_NB3_WEB_KEEPALIVE + 16; i++) {
        preloadNb3Source({ uri: `/assets/papercraft/test-${i}.webp` });
      }
      expect(getNb3WebKeepaliveCount()).toBeLessThanOrEqual(MAX_NB3_WEB_KEEPALIVE);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOs, configurable: true });
      (globalThis as { window?: unknown }).window = origWindow;
    }
  });

  // ── #93: GearBelt __DEV__ Feedback Gate ──────────────────────────────────────
  it('[#93] gates GearBelt 2000ms long-press QA feedback hook behind __DEV__', () => {
    jest.useFakeTimers();
    const origDev = (globalThis as { __DEV__?: boolean }).__DEV__;
    (globalThis as { __DEV__?: boolean }).__DEV__ = false;
    try {
      const blastPowder = getArmoryWeapon('blast-powder');
      expect(blastPowder).toBeDefined();
      const onFeedback = jest.fn();
      const view = render(
        <GearBelt
          weapons={[blastPowder!]}
          width={360}
          onInspect={jest.fn()}
          onFeedback={onFeedback}
        />
      );
      const pill = view.getByTestId('belt-blast-powder');
      fireEvent(pill, 'pressIn');
      act(() => { jest.advanceTimersByTime(2500); });
      fireEvent(pill, 'pressOut');
      expect(onFeedback).not.toHaveBeenCalled();
      expect(view.queryByTestId('belt-feedback-hold-blast-powder')).toBeNull();
      view.unmount();
    } finally {
      (globalThis as { __DEV__?: boolean }).__DEV__ = origDev;
    }
  });

  // ── #100: perfWatchdog Infinite Animation & WebGL rAF Tracking ───────────────
  it('[#100] tracks infinite animations in perfWatchdog and flags them during background audits', () => {
    jest.useFakeTimers();
    const uninstall = installPerfWatchdog();
    const stop = registerInfiniteAnimation('test-cutin-shimmer');
    try {
      expect(getPerfSnapshot().activeInfiniteAnimations).toBe(1);
      __setAppActiveForTests(false);
      act(() => { jest.advanceTimersByTime(200); });
      const violations = getPerfSnapshot().violations;
      expect(violations.some(v => v.kind === 'background-animation')).toBe(true);
    } finally {
      stop();
      uninstall();
    }
    expect(getPerfSnapshot().activeInfiniteAnimations).toBe(0);

    const cutInSrc = fs.readFileSync(path.join(ROOT, 'src/adventure/fx/EvolutionCutIn.tsx'), 'utf8');
    expect(cutInSrc).toContain('registerInfiniteAnimation');
  });
});
