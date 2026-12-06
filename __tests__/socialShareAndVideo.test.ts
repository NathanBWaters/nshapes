import { Platform } from 'react-native';
import { formatRunShareText, renderShareCardPngBlob } from '@/social/share';
import {
  compositeLiveCanvases,
  detectSupportedVideoMimeType,
  getVideoCaptureCapability,
  isOnDeviceVideoCaptureSupported,
  measureUnscaledElementSize,
  probeForeignObjectClean,
  resetVideoCaptureCapabilityCacheForTest,
} from '@/social/videoCapture';
import { chip } from '@/audio/chip';

describe('Social Sharing & On-Device Highlight Video Capture', () => {
  afterEach(() => {
    resetVideoCaptureCapabilityCacheForTest();
    jest.restoreAllMocks();
  });

  it('formats crisp Adventure and Summit share text with replay link and weapon build', () => {
    const advText = formatRunShareText({
      displayName: 'Alex',
      mode: 'adventure',
      replayId: 'K7M2P9X',
      fallbackUrl: 'https://nathanbwaters.github.io/nshapes/?mode=adventure&level=1-4',
      stats: {
        dpm: 940,
        clearMs: 31200,
        biggestHit: 128,
        totalDamage: 488,
        matches: 7,
        mistakes: 0,
        stars: 3,
        victory: true,
      },
      build: {
        fighter: 'Sly Fox',
        weapons: [{ id: 'blast-powder', level: 2 }],
        skillNodes: [],
        levelId: '1-4',
        levelName: 'Boom Practice',
        stars: 3,
      },
      serverBaseUrl: 'https://worker.example',
    });

    expect(advText).toContain('Alex');
    expect(advText).toContain('★★★');
    expect(advText).toContain('940 DPM');
    expect(advText).toContain('0:31.2');
    expect(advText).toContain('Best Hit 128');
    expect(advText).toContain('Blast Powder');
    expect(advText).toContain('https://worker.example/r/K7M2P9X');
  });

  it('cleanly detects unsupported video capture in headless Jest without throwing', async () => {
    expect(detectSupportedVideoMimeType()).toBeNull();
    expect(isOnDeviceVideoCaptureSupported()).toBe(false);
    expect(chip.tapAudioStream()).toBeNull();

    const cap = await getVideoCaptureCapability();
    expect(cap.canRecordVideo).toBe(false);
    expect(cap.canCaptureDomPng).toBe(false);
    expect(cap.reason).toBeTruthy();
  });

  it('measureUnscaledElementSize uses offsetWidth/offsetHeight so phone preview scaling never clips 360x640 stage', () => {
    const mockEl = {
      offsetWidth: 360,
      offsetHeight: 640,
      clientWidth: 360,
      clientHeight: 640,
      getBoundingClientRect: () => ({ width: 270, height: 480, left: 0, top: 0 }),
    } as unknown as HTMLElement;

    expect(measureUnscaledElementSize(mockEl)).toEqual({ width: 360, height: 640 });
  });

  it('compositeLiveCanvases blits live DopamineMax <canvas> layers into target video coords cancelling preview scale', () => {
    // Simulate a 360x640 stage scaled down by 0.75x (270x480 on screen) containing a live DopamineMax canvas
    const liveCanvas = {
      width: 688,
      height: 840,
      offsetWidth: 344,
      offsetHeight: 420,
      getBoundingClientRect: () => ({
        left: 100 + 8 * 0.75,
        top: 50 + 80 * 0.75,
        width: 344 * 0.75,
        height: 420 * 0.75,
      }),
    } as unknown as HTMLCanvasElement;

    const hiddenCanvas = {
      width: 0,
      height: 0,
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }),
    } as unknown as HTMLCanvasElement;

    const rootEl = {
      offsetWidth: 360,
      offsetHeight: 640,
      getBoundingClientRect: () => ({ left: 100, top: 50, width: 270, height: 480 }),
      querySelectorAll: (sel: string) => (sel === 'canvas' ? [liveCanvas, hiddenCanvas] : []),
    } as unknown as HTMLElement;

    const drawImage = jest.fn();
    const save = jest.fn();
    const restore = jest.fn();
    const ctx = { drawImage, save, restore, globalAlpha: 1 } as unknown as CanvasRenderingContext2D;

    const count = compositeLiveCanvases(rootEl, ctx, 360, 640, 720, 1280);
    expect(count).toBe(1);
    expect(drawImage).toHaveBeenCalledTimes(1);
    const [src, dx, dy, dw, dh] = drawImage.mock.calls[0];
    expect(src).toBe(liveCanvas);
    expect(dx).toBeCloseTo(16, 1);
    expect(dy).toBeCloseTo(160, 1);
    expect(dw).toBeCloseTo(688, 1);
    expect(dh).toBeCloseTo(840, 1);
  });

  it('probeForeignObjectClean detects Safari/WebKit SecurityError tainting and honestly disables video recording', async () => {
    const origOS = Platform.OS;
    const origDoc = (globalThis as Record<string, unknown>).document;
    const origImage = (globalThis as Record<string, unknown>).Image;
    const origXML = (globalThis as Record<string, unknown>).XMLSerializer;
    const origMR = (globalThis as Record<string, unknown>).MediaRecorder;

    try {
      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
      (globalThis as Record<string, unknown>).XMLSerializer = class {};
      (globalThis as Record<string, unknown>).MediaRecorder = { isTypeSupported: () => true };
      (globalThis as Record<string, unknown>).document = {
        createElement: () => ({
          width: 16,
          height: 16,
          captureStream: () => ({}),
          getContext: () => ({
            clearRect: jest.fn(),
            drawImage: jest.fn(),
            getImageData: () => {
              throw new Error('SecurityError: The operation is insecure.');
            },
          }),
        }),
      };
      (globalThis as Record<string, unknown>).Image = class {
        onload: (() => void) | null = null;
        set src(_v: string) {
          this.onload?.();
        }
      };

      const clean = await probeForeignObjectClean();
      expect(clean).toBe(false);
      expect(isOnDeviceVideoCaptureSupported()).toBe(false);

      const cap = await getVideoCaptureCapability();
      expect(cap.canRecordVideo).toBe(false);
      expect(cap.canCaptureDomPng).toBe(false);
      expect(cap.reason).toMatch(/foreignObject/i);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      (globalThis as Record<string, unknown>).document = origDoc;
      (globalThis as Record<string, unknown>).Image = origImage;
      (globalThis as Record<string, unknown>).XMLSerializer = origXML;
      (globalThis as Record<string, unknown>).MediaRecorder = origMR;
    }
  });

  it('renderShareCardPngBlob returns null cleanly off-web without crashing', async () => {
    const blob = await renderShareCardPngBlob({
      displayName: 'Alex',
      mode: 'adventure',
      fallbackUrl: 'https://example.com',
      stats: {
        dpm: 500,
        clearMs: 25000,
        biggestHit: 90,
        totalDamage: 300,
        matches: 5,
        mistakes: 0,
        stars: 3,
        victory: true,
      },
      build: {
        fighter: 'Orange Tabby',
        weapons: [],
        skillNodes: [],
      },
    });
    expect(blob).toBeNull();
  });
});
