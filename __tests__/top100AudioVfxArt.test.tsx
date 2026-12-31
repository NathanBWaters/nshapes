/**
 * Regression & Verification Suite for Top-100 Audio / VFX / Art / Rig / Wardrobe / Asset Fixes:
 * #5, #17, #18, #28, #29, #30, #37, #86, #87, #89, #90, #91, #92, #93, #98, #100
 */
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { Image,Platform } from 'react-native';
import { fireEvent,render } from '@testing-library/react-native';
import { makeNativeLimiterCurve,SOFT_CLIP_CEILING } from '@/audio/chip';
import {
computeNextSleepDeadlineMs,
nativeShapeProfileFor,
scaleNativeFrameDtMs,
} from '@/fx/dopamineMax/DopamineCanvas';
import { DEFAULT_INSTRUMENT_PATCHES,FACTORY_AUDIO_CONFIG,SONG_CATALOG,SONG_IDS } from '@/audio/defaults';
import { INSTRUMENTS } from '@/audio/instruments';
import { AlienStandeeRig,detectAlienPoseFallback } from '@/components/enemies/AlienStandeeRig';
import { ALIEN_ENEMY_ASSETS } from '@/components/enemies/alienEnemyAssets';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import { SkeletalRigRenderer } from '@/rig';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { FighterAvatar } from '@/components/fighters/FighterAvatar';
import { EnemyAvatar } from '@/components/enemies/EnemyAvatar';
import { StyleStoreModal } from '@/components/wardrobe/StyleStoreModal';
import { dyeOf } from '@/heroes/wardrobe';
import { COSMETICS } from '@/rig/cosmetics';
import { lookHint } from '@/lab/looks';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import {
MAX_NB3_WEB_KEEPALIVE,
clearNb3PreloadCacheForTest,
getNb3WebKeepaliveCount,
preloadNb3Source,
} from '@/components/papercraft/nb3Preload';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { getPerfSnapshot,resetPerfViolations } from '@/utils/perfWatchdog';
import { MusicStorage,SoundStorage,storage } from '@/utils/storage';
import { wrapWardrobe as wrap } from './testUtils/audioFxTestHarness';

const ROOT = path.resolve(__dirname, '..');

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

describe('Top-100 Audio / VFX / Art / Rig / Asset Fixes', () => {
  afterEach(() => {
    __setAppActiveForTests(true);
    jest.useRealTimers();
    jest.restoreAllMocks();
    storage.clearAll();
    resetPerfViolations();
    clearNb3PreloadCacheForTest();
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

    for (const slug of ['chroma-disco', 'admiral-tentacortex'] as const) {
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

    // Peak Boss #6 (arch-psychic-draconis) now ships a complete 6/6 distinct WebP pack!
    expect(detectAlienPoseFallback(ALIEN_ENEMY_ASSETS['arch-psychic-draconis'], 'defeated')).toBe('distinct');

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
  it('[#37] keeps only discord-symbol.svg in assets/icons and nothing in assets/sounds or assets/backdrops', () => {
    const iconEntries = fs.readdirSync(path.join(ROOT, 'assets/icons')).sort();
    expect(iconEntries).toEqual(['discord-symbol.svg']);

    const soundsDir = path.join(ROOT, 'assets/sounds');
    expect(fs.existsSync(soundsDir)).toBe(false);

    expect(fs.existsSync(path.join(ROOT, 'assets/backdrops'))).toBe(false);
  });

  // ── #89: AlienFullEnemyAvatar Single Loop & Ledger Accuracy ──────────────────
  it('[#89] runs a single frame loop for AlienFullEnemyAvatar', () => {
    const view = render(<EnemyAvatar enemy="Gloop Scout" size={96} animate />);
    expect(getPerfSnapshot().activeFrameLoops).toBe(1);
    view.unmount();
    expect(getPerfSnapshot().activeFrameLoops).toBe(0);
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
    expect(item.swatches!.map((s) => dyeOf(item, s.colors))).toEqual(item.swatches!.map((_, i) => i));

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
    fireEvent.press(view.getByTestId('style-store-char-monkey'));
    expect(view.getByText(/Win a climb with Ember Tiger and Monkey joins/)).toBeTruthy();

    fireEvent.press(view.getByTestId('style-store-item-royal_crown'));
    const expectedHint = lookHint('cosmetic:royal_crown');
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

  // ── #92: nb3Preload LRU Cap ──────────────────────
  it('[#92] caps nb3Preload Web keepalive via LRU', () => {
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
});
