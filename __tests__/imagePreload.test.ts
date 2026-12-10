import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { Image, Platform } from 'react-native';
import { render } from '@testing-library/react-native';
import {
  clearImagePreloadCacheForTest,
  getDecodedWebImage,
  loadDecodedWebImage,
  prefetchImageSource,
  resolveImageSourceUri,
  scheduleIdlePrefetch,
} from '@/utils/imagePreload';
import {
  ENEMY_POSE0_THUMB_SHEET,
  ENEMY_THUMB_CELL_PX,
  ENEMY_THUMB_SHEET_COLS,
  ENEMY_THUMB_SHEET_ROWS,
  WAVE1_ENEMY_SPRITE_NAMES,
  getEnemyThumbCellSpec,
  prefetchEnemyAtlas,
  prefetchEnemyThumbSheet,
} from '@/components/enemies/enemySpriteRegistry';
import StageBackdrop, {
  BIOME_BACKDROP_ASSETS,
  prefetchBiomeBackdrop,
} from '@/adventure/components/StageBackdrop';
import { compositeLiveCanvases } from '@/social/videoCapture';

const ROOT = path.resolve(__dirname, '..');

describe('imagePreload + enemy Pose0 thumb sheet + WebP backdrops', () => {
  const origOs = Platform.OS;
  const origWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    clearImagePreloadCacheForTest();
    Object.defineProperty(Platform, 'OS', { value: origOs, configurable: true });
    (globalThis as { window?: unknown }).window = origWindow;
    jest.restoreAllMocks();
  });

  it('resolves string, object { uri }, wrapped { default }, and array image sources cleanly', () => {
    expect(resolveImageSourceUri(null)).toBeNull();
    expect(resolveImageSourceUri(undefined)).toBeNull();
    expect(resolveImageSourceUri('/assets/meadow.webp')).toBe('/assets/meadow.webp');
    expect(resolveImageSourceUri({ uri: '/assets/hydra.webp' })).toBe('/assets/hydra.webp');
    expect(
      resolveImageSourceUri({ default: { uri: '/assets/thumbs.webp' } } as unknown as { uri: string })
    ).toBe('/assets/thumbs.webp');
    expect(resolveImageSourceUri([{ uri: '' }, { uri: '/assets/second.webp' }])).toBe(
      '/assets/second.webp'
    );
  });

  it('covers all 21 Wave 1 enemy names (19 unique + 2 aliases) + Dozy Bunny sleepy in the 5x4 Pose0 thumb sheet on disk', () => {
    const thumbPath = path.join(ROOT, 'assets', 'enemies', 'enemy-thumbs-pose0.webp');
    expect(fs.existsSync(thumbPath)).toBe(true);
    const stat = fs.statSync(thumbPath);
    expect(stat.size).toBeGreaterThan(20_000);
    expect(stat.size).toBeLessThan(150_000);

    const seenSlots = new Set<number>();
    for (const name of WAVE1_ENEMY_SPRITE_NAMES) {
      const cell = getEnemyThumbCellSpec(name, 0);
      expect(cell).not.toBeNull();
      expect(cell?.source).toBe(ENEMY_POSE0_THUMB_SHEET);
      expect(cell?.cols).toBe(ENEMY_THUMB_SHEET_COLS);
      expect(cell?.rows).toBe(ENEMY_THUMB_SHEET_ROWS);
      expect(cell?.cellPx).toBe(ENEMY_THUMB_CELL_PX);
      seenSlots.add(cell!.slotIndex);
      // Non-Pose0 attack frame falls back to full 8x8 atlas
      expect(getEnemyThumbCellSpec(name, 36)).toBeNull();
    }
    expect(seenSlots.size).toBe(19);

    // Dozy Bunny sleepy frame (59) lives in slot 19 of the 5x4 sheet
    const sleepyBunny = getEnemyThumbCellSpec('Dozy Bunny', 59);
    expect(sleepyBunny?.slotIndex).toBe(19);
    expect(sleepyBunny?.col).toBe(4);
    expect(sleepyBunny?.row).toBe(3);
  });

  it('ships crisp WebP files for all 5 biome backdrops + story ending plate', () => {
    expect(Object.keys(BIOME_BACKDROP_ASSETS).sort()).toEqual([
      'canyon',
      'meadow',
      'peaks',
      'summit',
      'woods',
    ]);
    for (const slug of ['meadow', 'woods', 'canyon', 'peaks', 'summit', 'story-ending-plate']) {
      const webpPath = path.join(ROOT, 'assets', 'backdrops', `${slug}.webp`);
      expect(fs.existsSync(webpPath)).toBe(true);
      const sz = fs.statSync(webpPath).size;
      expect(sz).toBeGreaterThan(10_000);
      expect(sz).toBeLessThanOrEqual(120_000);
    }
  });

  it('deduplicates Web Image decode, populates sync decoded cache, and warms RNW Image.prefetch', async () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const prefetchSpy = jest
      .spyOn(Image, 'prefetch')
      .mockImplementation(() => Promise.resolve(true));

    let createdCount = 0;
    let decodeCount = 0;
    class MockWebImage {
      decoding = '';
      complete = false;
      naturalWidth = 0;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      private _src = '';
      constructor() {
        createdCount += 1;
      }
      decode() {
        decodeCount += 1;
        return Promise.resolve();
      }
      set src(val: string) {
        this._src = val;
        this.complete = true;
        this.naturalWidth = 640;
        queueMicrotask(() => {
          this.onload?.();
        });
      }
      get src() {
        return this._src;
      }
    }

    (globalThis as { window?: unknown }).window = { Image: MockWebImage };
    const src = { uri: '/assets/enemies/enemy-thumbs-pose0.webp' };

    expect(getDecodedWebImage(src)).toBeNull();
    const [a, b] = await Promise.all([loadDecodedWebImage(src), loadDecodedWebImage(src)]);
    expect(a).not.toBeNull();
    expect(a).toBe(b);
    expect(createdCount).toBe(1);
    expect(decodeCount).toBe(1);
    expect(getDecodedWebImage(src)).toBe(a);
    expect(prefetchSpy).toHaveBeenCalledWith('/assets/enemies/enemy-thumbs-pose0.webp');

    // Subsequent prefetch hits cache without creating another HTMLImageElement
    await prefetchImageSource(src);
    expect(createdCount).toBe(1);
  });

  it('schedules and cancels idle prefetch cleanly and domain helpers resolve without throwing', async () => {
    jest.useFakeTimers();
    const fn = jest.fn();
    const cancel = scheduleIdlePrefetch(fn, 50);
    cancel();
    jest.advanceTimersByTime(200);
    expect(fn).not.toHaveBeenCalled();

    const fn2 = jest.fn();
    scheduleIdlePrefetch(fn2, 50);
    jest.advanceTimersByTime(60);
    expect(fn2).toHaveBeenCalledTimes(1);
    jest.useRealTimers();

    await expect(prefetchEnemyThumbSheet()).resolves.toBeUndefined();
    await expect(prefetchEnemyAtlas('Ancient Dragon')).resolves.toBeUndefined();
    await expect(prefetchBiomeBackdrop('meadow')).resolves.toBeUndefined();
  });

  it('renders StageBackdrop on Web preserving NB3 diorama plate, drifting clouds, and ambient layers', () => {
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    const view = render(
      React.createElement(StageBackdrop, {
        biomeId: 'meadow',
        skyColor: '#EEF7E8',
        groundColor: '#B9D9A3',
      })
    );
    const tree = JSON.stringify(view.toJSON());
    expect(tree).toContain('run-stage-backdrop');
    expect(tree).toContain('stage-backdrop-image-meadow');
    expect(tree).toContain('stage-backdrop-clouds-meadow');
    view.unmount();
  });

  it('skips data-enemy-sprite-canvas canvases in compositeLiveCanvases so sprites stay at exact DOM Z-index', () => {
    const spriteCanvas = {
      width: 128,
      height: 128,
      getAttribute: (name: string) => (name === 'data-enemy-sprite-canvas' ? 'true' : null),
    };
    const fakeRoot = {
      querySelectorAll: () => [spriteCanvas],
    } as unknown as HTMLElement;
    const drawImage = jest.fn();
    const fakeCtx = { drawImage } as unknown as CanvasRenderingContext2D;
    const drawn = compositeLiveCanvases(fakeRoot, fakeCtx, 390, 844, 390, 844);
    expect(drawn).toBe(0);
    expect(drawImage).not.toHaveBeenCalled();
  });
});
