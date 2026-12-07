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
  serializeElementToSvgMarkup,
  startLiveElementVideoRecording,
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

  it('serializeElementToSvgMarkup strips hidden RNW opacity:0 dummy <img> and punches out StageBackdrop for GPU underlay blit', () => {
    const origXML = (globalThis as Record<string, unknown>).XMLSerializer;
    try {
      const removedImgs: string[] = [];
      const dummyImg = {
        style: { opacity: '0' },
        getAttribute: () => 'https://example.com/sprite.webp',
        remove: () => removedImgs.push('dummy'),
        setAttribute: jest.fn(),
        removeAttribute: jest.fn(),
      };
      const visibleImg = {
        style: { opacity: '1' },
        getAttribute: () => 'https://example.com/enemy.webp',
        remove: () => removedImgs.push('visible'),
        setAttribute: jest.fn(),
        removeAttribute: jest.fn(),
      };
      const backdropImg = {
        style: { opacity: '1' },
        getAttribute: () => 'https://example.com/meadow.png',
        remove: () => removedImgs.push('backdrop-img'),
        removeAttribute: jest.fn(),
      };
      const backdropBgNode = {
        style: { backgroundImage: 'url("https://example.com/meadow.png")' },
      };

      const cloneRoot: Record<string, unknown> = {
        style: { backgroundColor: '#F4EFE6' },
      };
      const stageWrapper: Record<string, unknown> = {
        style: { backgroundColor: '#E8F0E6' },
        parentElement: cloneRoot,
      };
      const backdropNode: Record<string, unknown> = {
        style: { backgroundColor: '#E8F0E6' },
        parentElement: stageWrapper,
        querySelectorAll: (sel: string) => {
          if (sel === 'img') return [backdropImg];
          if (sel === '[style*="url("]') return [backdropBgNode];
          return [];
        },
      };
      cloneRoot.querySelector = (sel: string) =>
        sel === '[data-testid="run-stage-backdrop"]' ? backdropNode : null;
      cloneRoot.querySelectorAll = (sel: string) => {
        if (sel === 'img') return [dummyImg, visibleImg];
        if (sel === '[style*="url("]') return [];
        if (sel === 'canvas') return [];
        return [];
      };

      const liveEl = {
        offsetWidth: 360,
        offsetHeight: 640,
        cloneNode: () => cloneRoot,
      } as unknown as HTMLElement;

      (globalThis as Record<string, unknown>).XMLSerializer = class {
        serializeToString() {
          return '<div class="stage-clone" />';
        }
      };

      const cache = new Map<string, string>([
        ['https://example.com/enemy.webp', 'data:image/webp;base64,BBB'],
      ]);
      const result = serializeElementToSvgMarkup(liveEl, '.a{color:red}', cache, {
        punchBackdropHole: true,
      });

      expect(result.width).toBe(360);
      expect(result.height).toBe(640);
      expect(result.hasUncachedAssets).toBe(false);
      // Hidden RNW opacity:0 dummy img & backdrop img were stripped (no double CPU raster decode)
      expect(removedImgs).toEqual(['backdrop-img', 'dummy']);
      // Visible non-backdrop img received its cached WebP data URL
      expect(visibleImg.setAttribute).toHaveBeenCalledWith('src', 'data:image/webp;base64,BBB');
      // StageBackdrop background-image cleared & ancestor chain made transparent for GPU underlay
      expect(backdropBgNode.style.backgroundImage).toBe('none');
      expect((backdropNode.style as Record<string, string>).backgroundColor).toBe('transparent');
      expect((stageWrapper.style as Record<string, string>).backgroundColor).toBe('transparent');
      expect((cloneRoot.style as Record<string, string>).backgroundColor).toBe('transparent');
    } finally {
      (globalThis as Record<string, unknown>).XMLSerializer = origXML;
    }
  });

  it('startLiveElementVideoRecording uses captureStream(0) + videoTrack.requestFrame() and commits pipelined frames in strict order', async () => {
    const origOS = Platform.OS;
    const origDoc = (globalThis as Record<string, unknown>).document;
    const origWin = (globalThis as Record<string, unknown>).window;
    const origImage = (globalThis as Record<string, unknown>).Image;
    const origXML = (globalThis as Record<string, unknown>).XMLSerializer;
    const origMR = (globalThis as Record<string, unknown>).MediaRecorder;
    const origMS = (globalThis as Record<string, unknown>).MediaStream;
    const origTrackCtor = (globalThis as Record<string, unknown>).CanvasCaptureMediaStreamTrack;
    const origRaf = (globalThis as Record<string, unknown>).requestAnimationFrame;
    const origCancelRaf = (globalThis as Record<string, unknown>).cancelAnimationFrame;

    try {
      Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
      const requestFrame = jest.fn();
      const trackStop = jest.fn();
      const captureRates: (number | undefined)[] = [];
      const drawOrder: string[] = [];

      const fakeTrack = { stop: trackStop, requestFrame };
      const fakeCtx = {
        fillStyle: '',
        globalAlpha: 1,
        fillRect: jest.fn(),
        clearRect: jest.fn(),
        save: jest.fn(),
        restore: jest.fn(),
        drawImage: jest.fn((img: { __label?: string }) => {
          if (img?.__label) drawOrder.push(img.__label);
        }),
      };
      const fakeCanvas = {
        width: 0,
        height: 0,
        getContext: () => fakeCtx,
        captureStream: (rate?: number) => {
          captureRates.push(rate);
          return { getTracks: () => [fakeTrack], getVideoTracks: () => [fakeTrack] };
        },
      };

      (globalThis as Record<string, unknown>).window = {};
      (globalThis as Record<string, unknown>).document = {
        createElement: () => fakeCanvas,
        styleSheets: [],
      };
      (globalThis as Record<string, unknown>).CanvasCaptureMediaStreamTrack = {
        prototype: { requestFrame },
      };
      (globalThis as Record<string, unknown>).MediaStream = class {
        constructor(public tracks: unknown[]) {}
      };
      (globalThis as Record<string, unknown>).MediaRecorder = class {
        static isTypeSupported = () => true;
        state = 'inactive';
        onstop: (() => void) | null = null;
        onerror: (() => void) | null = null;
        ondataavailable: ((e: { data: Blob }) => void) | null = null;
        start() {
          this.state = 'recording';
        }
        stop() {
          this.state = 'inactive';
          this.ondataavailable?.({ data: new Blob(['fake-mp4'], { type: 'video/mp4' }) });
          this.onstop?.();
        }
      };

      let seq = 0;
      (globalThis as Record<string, unknown>).XMLSerializer = class {
        serializeToString() {
          seq += 1;
          return `<div data-frame="${seq}" />`;
        }
      };

      // Queue two manual Image decodes so we can complete Frame 2 BEFORE Frame 1 and verify FIFO commit order
      const pendingImgs: { __label: string; onload: (() => void) | null }[] = [];
      (globalThis as Record<string, unknown>).Image = class {
        __label = '';
        decoding = '';
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(v: string) {
          const m = /data-frame="(\d+)"/.exec(v);
          this.__label = `frame-${m?.[1] ?? '?'}`;
          pendingImgs.push(this);
        }
      };

      const rafQueue: FrameRequestCallback[] = [];
      (globalThis as Record<string, unknown>).requestAnimationFrame = (cb: FrameRequestCallback) => {
        rafQueue.push(cb);
        return rafQueue.length;
      };
      (globalThis as Record<string, unknown>).cancelAnimationFrame = jest.fn();

      const liveEl = {
        offsetWidth: 360,
        offsetHeight: 640,
        classList: [],
        cloneNode: () => ({ style: {}, querySelectorAll: () => [], querySelector: () => null }),
        querySelectorAll: () => [],
        querySelector: () => null,
      } as unknown as HTMLElement;

      const handle = startLiveElementVideoRecording({
        element: liveEl,
        fps: 60,
        skipDelivery: true,
      });
      expect(handle).not.toBeNull();
      // First captureStream call is probe inside isOnDeviceVideoCaptureSupported(), second is actual recording with rate 0
      expect(captureRates[captureRates.length - 1]).toBe(0);

      // Flush initialWarm microtask so Frame 1 is submitted and rAF is scheduled
      await Promise.resolve();
      await Promise.resolve();
      expect(pendingImgs.length).toBe(1);

      // Advance rAF by 20ms so Frame 2 is pipelined concurrently while Frame 1 is still decoding
      const tick = rafQueue.shift();
      tick?.(performance.now() + 20);
      expect(pendingImgs.length).toBe(2);

      // Complete Frame 2 FIRST — must wait behind Frame 1 (zero out-of-order commits)
      pendingImgs[1].onload?.();
      expect(drawOrder).toEqual([]);
      expect(requestFrame).toHaveBeenCalledTimes(0);

      // Complete Frame 1 — both Frame 1 and Frame 2 flush immediately in strict FIFO order!
      pendingImgs[0].onload?.();
      expect(drawOrder).toEqual(['frame-1', 'frame-2']);
      expect(requestFrame).toHaveBeenCalledTimes(2);
      expect(handle!.getFrameCount()).toBe(2);

      const exported = await handle!.stopAndExport();
      expect(exported.ok).toBe(true);
      expect(exported.framesCaptured).toBe(2);
      expect(trackStop).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      (globalThis as Record<string, unknown>).document = origDoc;
      (globalThis as Record<string, unknown>).window = origWin;
      (globalThis as Record<string, unknown>).Image = origImage;
      (globalThis as Record<string, unknown>).XMLSerializer = origXML;
      (globalThis as Record<string, unknown>).MediaRecorder = origMR;
      (globalThis as Record<string, unknown>).MediaStream = origMS;
      (globalThis as Record<string, unknown>).CanvasCaptureMediaStreamTrack = origTrackCtor;
      (globalThis as Record<string, unknown>).requestAnimationFrame = origRaf;
      (globalThis as Record<string, unknown>).cancelAnimationFrame = origCancelRaf;
    }
  });
});
