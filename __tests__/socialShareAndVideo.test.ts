import { Platform } from 'react-native';
import { formatRunShareText, renderShareCardPngBlob } from '@/social/share';
import { compositeLiveCanvases, deliverVideoBlob, detectSupportedVideoMimeType, getVideoCaptureCapability, isOnDeviceVideoCaptureSupported, measureUnscaledElementSize, probeForeignObjectClean, resetVideoCaptureCapabilityCacheForTest, serializeElementToSvgMarkup, startLiveElementVideoRecording } from '@/social/videoCapture';
import { chip } from '@/audio/chip';

const withWebGlobals = async (overrides: Record<string, unknown>, fn: () => Promise<void> | void) => {
  const g = globalThis as Record<string, unknown>;
  const origOS = Platform.OS;
  const saved: Record<string, unknown> = {};
  for (const k of Object.keys(overrides)) { saved[k] = g[k]; g[k] = overrides[k]; }
  Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
  try { await fn(); } finally {
    Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
    for (const k of Object.keys(overrides)) g[k] = saved[k];
  }
};

describe('Social Sharing & On-Device Highlight Video Capture', () => {
  afterEach(() => { resetVideoCaptureCapabilityCacheForTest(); jest.restoreAllMocks(); });

  it('formats crisp Adventure and Summit share text with replay link and weapon build', () => {
    const advText = formatRunShareText({
      displayName: 'Alex', mode: 'adventure', replayId: 'K7M2P9X',
      fallbackUrl: 'https://trioevo.com/?mode=adventure&level=1-4',
      stats: { dpm: 940, clearMs: 31200, biggestHit: 128, totalDamage: 488, matches: 7, mistakes: 0, stars: 3, victory: true },
      build: { fighter: 'Sly Fox', weapons: [{ id: 'blast-powder', level: 2 }], levelId: '1-4', levelName: 'Boom Practice', stars: 3 },
      serverBaseUrl: 'https://worker.example',
    });
    for (const s of ['Alex', '★★★', '940 DPM', '0:31.2', 'Best Hit 128', 'Blast Powder', 'https://worker.example/r/K7M2P9X']) expect(advText).toContain(s);
  });

  it('cleanly detects unsupported video capture in headless Jest without throwing', async () => {
    expect([detectSupportedVideoMimeType(), isOnDeviceVideoCaptureSupported(), chip.tapAudioStream()]).toEqual([null, false, null]);
    const cap = await getVideoCaptureCapability();
    expect([cap.canRecordVideo, cap.canCaptureDomPng]).toEqual([false, false]);
    expect(cap.reason).toBeTruthy();
  });

  it('measureUnscaledElementSize uses offsetWidth/offsetHeight so phone preview scaling never clips 360x640 stage', () => {
    const mockEl = { offsetWidth: 360, offsetHeight: 640, clientWidth: 360, clientHeight: 640, getBoundingClientRect: () => ({ width: 270, height: 480, left: 0, top: 0 }) } as unknown as HTMLElement;
    expect(measureUnscaledElementSize(mockEl)).toEqual({ width: 360, height: 640 });
  });

  it('compositeLiveCanvases blits live DopamineMax <canvas> layers into target video coords cancelling preview scale', () => {
    const liveCanvas = { width: 688, height: 840, offsetWidth: 344, offsetHeight: 420, getBoundingClientRect: () => ({ left: 106, top: 110, width: 258, height: 315 }) } as unknown as HTMLCanvasElement;
    const hiddenCanvas = { width: 0, height: 0, getBoundingClientRect: () => ({ left: 0, top: 0, width: 0, height: 0 }) } as unknown as HTMLCanvasElement;
    const rootEl = { offsetWidth: 360, offsetHeight: 640, getBoundingClientRect: () => ({ left: 100, top: 50, width: 270, height: 480 }), querySelectorAll: (sel: string) => (sel === 'canvas' ? [liveCanvas, hiddenCanvas] : []) } as unknown as HTMLElement;
    const drawImage = jest.fn();
    const ctx = { drawImage, save: jest.fn(), restore: jest.fn(), globalAlpha: 1 } as unknown as CanvasRenderingContext2D;

    expect(compositeLiveCanvases(rootEl, ctx, 360, 640, 720, 1280)).toBe(1);
    expect(drawImage).toHaveBeenCalledTimes(1);
    const [src, dx, dy, dw, dh] = drawImage.mock.calls[0];
    expect(src).toBe(liveCanvas);
    expect(dx).toBeCloseTo(16, 1); expect(dy).toBeCloseTo(160, 1); expect(dw).toBeCloseTo(688, 1); expect(dh).toBeCloseTo(840, 1);
  });

  it('probeForeignObjectClean detects Safari/WebKit SecurityError tainting and honestly disables video recording', async () => {
    await withWebGlobals({
      XMLSerializer: class {},
      MediaRecorder: { isTypeSupported: () => true },
      document: { createElement: () => ({ width: 16, height: 16, captureStream: () => ({}), getContext: () => ({ clearRect: jest.fn(), drawImage: jest.fn(), getImageData: () => { throw new Error('SecurityError: The operation is insecure.'); } }) }) },
      Image: class { onload: (() => void) | null = null; set src(_v: string) { this.onload?.(); } },
    }, async () => {
      expect([await probeForeignObjectClean(), isOnDeviceVideoCaptureSupported()]).toEqual([false, false]);
      const cap = await getVideoCaptureCapability();
      expect([cap.canRecordVideo, cap.canCaptureDomPng]).toEqual([false, false]);
      expect(cap.reason).toMatch(/foreignObject/i);
    });
  });

  it('renderShareCardPngBlob returns null cleanly off-web without crashing', async () => {
    expect(await renderShareCardPngBlob({
      displayName: 'Alex', mode: 'adventure', fallbackUrl: 'https://example.com',
      stats: { dpm: 500, clearMs: 25000, biggestHit: 90, totalDamage: 300, matches: 5, mistakes: 0, stars: 3, victory: true },
      build: { fighter: 'Orange Tabby', weapons: [] },
    })).toBeNull();

    // #70: deliverVideoBlob fails gracefully on native without touching DOM document.createElement('a')
    const nativeRes = await deliverVideoBlob(new Blob(['mp4'], { type: 'video/mp4' }), 'video/mp4', 'clip', 60);
    expect(nativeRes).toMatchObject({ ok: false, channel: 'unsupported' });
  });

  it('serializeElementToSvgMarkup strips hidden RNW opacity:0 dummy <img> and punches out StageBackdrop for GPU underlay blit', () => {
    const origXML = (globalThis as Record<string, unknown>).XMLSerializer;
    try {
      const removedImgs: string[] = [];
      const mkImg = (opacity: string, url: string, tag: string) => ({ style: { opacity }, getAttribute: () => url, remove: () => removedImgs.push(tag), setAttribute: jest.fn(), removeAttribute: jest.fn() });
      const dummyImg = mkImg('0', 'https://example.com/sprite.webp', 'dummy');
      const visibleImg = mkImg('1', 'https://example.com/enemy.webp', 'visible');
      const backdropImg = mkImg('1', 'https://example.com/meadow.png', 'backdrop-img');
      const backdropBgNode = { style: { backgroundImage: 'url("https://example.com/meadow.png")' } };
      const cloneRoot: Record<string, unknown> = { style: { backgroundColor: '#F4EFE6' } };
      const stageWrapper: Record<string, unknown> = { style: { backgroundColor: '#E8F0E6' }, parentElement: cloneRoot };
      const backdropNode: Record<string, unknown> = {
        style: { backgroundColor: '#E8F0E6' }, parentElement: stageWrapper,
        querySelectorAll: (sel: string) => (sel === 'img' ? [backdropImg] : sel === '[style*="url("]' ? [backdropBgNode] : []),
      };
      cloneRoot.querySelector = (sel: string) => (sel === '[data-testid="run-stage-backdrop"]' ? backdropNode : null);
      cloneRoot.querySelectorAll = (sel: string) => (sel === 'img' ? [dummyImg, visibleImg] : []);
      (globalThis as Record<string, unknown>).XMLSerializer = class { serializeToString() { return '<div class="stage-clone" />'; } };

      const res = serializeElementToSvgMarkup({ offsetWidth: 360, offsetHeight: 640, cloneNode: () => cloneRoot } as unknown as HTMLElement, '.a{color:red}', new Map([['https://example.com/enemy.webp', 'data:image/webp;base64,BBB']]), { punchBackdropHole: true });
      expect([res.width, res.height, res.hasUncachedAssets, removedImgs]).toEqual([360, 640, false, ['backdrop-img', 'dummy']]);
      expect(visibleImg.setAttribute).toHaveBeenCalledWith('src', 'data:image/webp;base64,BBB');
      expect([backdropBgNode.style.backgroundImage, (backdropNode.style as Record<string, string>).backgroundColor, (stageWrapper.style as Record<string, string>).backgroundColor, (cloneRoot.style as Record<string, string>).backgroundColor]).toEqual(['none', 'transparent', 'transparent', 'transparent']);
    } finally { (globalThis as Record<string, unknown>).XMLSerializer = origXML; }
  });

  it('startLiveElementVideoRecording uses captureStream(0) + videoTrack.requestFrame() and commits pipelined frames in strict order', async () => {
    const requestFrame = jest.fn(), trackStop = jest.fn(), captureRates: (number | undefined)[] = [], drawOrder: string[] = [];
    const pendingImgs: { __label: string; onload: (() => void) | null }[] = [], rafQueue: FrameRequestCallback[] = [];
    const fakeTrack = { stop: trackStop, requestFrame };
    const fakeCtx = { fillStyle: '', globalAlpha: 1, fillRect: jest.fn(), clearRect: jest.fn(), save: jest.fn(), restore: jest.fn(), drawImage: jest.fn((img: { __label?: string }) => { if (img?.__label) drawOrder.push(img.__label); }) };
    const fakeCanvas = { width: 0, height: 0, getContext: () => fakeCtx, captureStream: (rate?: number) => { captureRates.push(rate); return { getTracks: () => [fakeTrack], getVideoTracks: () => [fakeTrack] }; } };
    let seq = 0;

    await withWebGlobals({
      window: {},
      document: { createElement: () => fakeCanvas, styleSheets: [] },
      CanvasCaptureMediaStreamTrack: { prototype: { requestFrame } },
      MediaStream: class { constructor(public tracks: unknown[]) {} },
      MediaRecorder: class {
        static isTypeSupported = () => true;
        state = 'inactive'; onstop: (() => void) | null = null; onerror: (() => void) | null = null; ondataavailable: ((e: { data: Blob }) => void) | null = null;
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['fake-mp4'], { type: 'video/mp4' }) }); this.onstop?.(); }
      },
      XMLSerializer: class { serializeToString() { return `<div data-frame="${++seq}" />`; } },
      Image: class {
        __label = ''; decoding = ''; onload: (() => void) | null = null; onerror: (() => void) | null = null;
        set src(v: string) { this.__label = `frame-${/data-frame="(\d+)"/.exec(v)?.[1] ?? '?'}`; pendingImgs.push(this); }
      },
      requestAnimationFrame: (cb: FrameRequestCallback) => { rafQueue.push(cb); return rafQueue.length; },
      cancelAnimationFrame: jest.fn(),
    }, async () => {
      const liveEl = { offsetWidth: 360, offsetHeight: 640, classList: [], cloneNode: () => ({ style: {}, querySelectorAll: () => [], querySelector: () => null }), querySelectorAll: () => [], querySelector: () => null } as unknown as HTMLElement;
      const handle = startLiveElementVideoRecording({ element: liveEl, fps: 60, skipDelivery: true });
      expect(handle).not.toBeNull();
      expect(captureRates[captureRates.length - 1]).toBe(0);
      await Promise.resolve(); await Promise.resolve();
      expect(pendingImgs).toHaveLength(1);
      rafQueue.shift()?.(performance.now() + 20);
      expect(pendingImgs).toHaveLength(2);
      pendingImgs[1].onload?.();
      expect([drawOrder, requestFrame.mock.calls.length]).toEqual([[], 0]);
      pendingImgs[0].onload?.();
      expect([drawOrder, requestFrame.mock.calls.length, handle!.getFrameCount()]).toEqual([['frame-1', 'frame-2'], 2, 2]);
      const exported = await handle!.stopAndExport();
      expect([exported.ok, exported.framesCaptured, trackStop.mock.calls.length]).toEqual([true, 2, 1]);
    });
  });
});
