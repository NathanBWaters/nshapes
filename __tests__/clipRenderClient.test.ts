import {
  buildClipCacheKey,
  resolveClipViewport,
  VERTICAL_CLIP_CSS_H,
  VERTICAL_CLIP_CSS_W,
  VERTICAL_CLIP_DPR,
  VERTICAL_CLIP_OUT_H,
  VERTICAL_CLIP_OUT_W,
} from '@/social/clipRenderProtocol';
import {
  renderAndDeliverServerClip,
  resolveClipRenderEndpoint,
} from '@/social/clipRenderClient';
import { encodeAudioBufferToWavBytes } from '@/social/clipOfflineAudio';

describe('Cloudflare / Mac 60 FPS Clip Renderer Protocol & Client', () => {
  it('defaults to crisp 9:16 TikTok / Instagram Reels vertical dimensions at 60 FPS', () => {
    const vp = resolveClipViewport({});
    expect(vp).toEqual({
      format: 'vertical',
      cssWidth: VERTICAL_CLIP_CSS_W,
      cssHeight: VERTICAL_CLIP_CSS_H,
      dpr: VERTICAL_CLIP_DPR,
      outputWidth: VERTICAL_CLIP_OUT_W,
      outputHeight: VERTICAL_CLIP_OUT_H,
      fps: 60,
    });
    expect(vp.cssWidth * 16).toBe(vp.cssHeight * 9);
    expect(vp.outputWidth * 16).toBe(vp.outputHeight * 9);
  });

  it('matches user screen dimensions (both desktop landscape and tall phones) with even H.264 output pixels', () => {
    const desktop = resolveClipViewport({
      format: 'match',
      viewportWidth: 1440,
      viewportHeight: 900,
      fps: 60,
    });
    expect(desktop.format).toBe('match');
    expect(desktop.cssWidth).toBe(1280);
    expect(desktop.cssHeight).toBe(800);
    expect(desktop.outputWidth % 2).toBe(0);
    expect(desktop.outputHeight % 2).toBe(0);
    expect(desktop.outputWidth).toBeGreaterThan(desktop.outputHeight);

    const phone = resolveClipViewport({
      format: 'match',
      viewportWidth: 390,
      viewportHeight: 844,
      fps: 60,
    });
    expect(phone.format).toBe('match');
    expect(phone.cssWidth).toBe(390);
    expect(phone.cssHeight).toBe(844);
    expect(phone.outputWidth % 2).toBe(0);
    expect(phone.outputHeight % 2).toBe(0);
    expect(phone.outputHeight).toBeLessThanOrEqual(1280);
    expect(phone.outputHeight).toBeGreaterThanOrEqual(1200);
    // Preserves phone aspect ratio within ±1%
    expect(Math.abs(phone.outputWidth / phone.outputHeight - 390 / 844)).toBeLessThan(0.01);
  });

  it('builds deterministic Edge Cache keys partitioned by replayId, format, dims, and fps', () => {
    const kVert = buildClipCacheKey('rby6n8k', resolveClipViewport({ format: 'vertical' }));
    const kMatch = buildClipCacheKey(
      'rby6n8k',
      resolveClipViewport({ format: 'match', viewportWidth: 1280, viewportHeight: 720 }),
    );
    expect(kVert).toBe('clip-v1-RBY6N8K-vertical-720x1280-60fps.mp4');
    expect(kMatch).toBe('clip-v1-RBY6N8K-match-1280x720-60fps.mp4');
    expect(kVert).not.toBe(kMatch);
  });

  it('resolves endpoint cleanly across explicit Mac URL, serverBaseUrl, and default Cloudflare Worker', () => {
    expect(resolveClipRenderEndpoint({ rendererUrl: 'http://localhost:8788' })).toBe(
      'http://localhost:8788/render',
    );
    expect(resolveClipRenderEndpoint({ rendererUrl: 'http://localhost:8788/render/' })).toBe(
      'http://localhost:8788/render',
    );
    expect(resolveClipRenderEndpoint({ serverBaseUrl: 'https://worker.example/' })).toBe(
      'https://worker.example/social/clips/render',
    );
  });

  it('posts ReplayBundle to server renderer and parses 60fps MP4 response metadata cleanly', async () => {
    const seen: { url: string; body: Record<string, unknown> }[] = [];
    const mockFetch = (async (url: string, init?: RequestInit) => {
      seen.push({ url, body: JSON.parse(String(init?.body ?? '{}')) });
      const mp4 = new Blob([new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])], {
        type: 'video/mp4',
      });
      return new Response(mp4, {
        status: 200,
        headers: {
          'Content-Type': 'video/mp4',
          'X-Clip-Fps': '60',
          'X-Clip-Width': '720',
          'X-Clip-Height': '1280',
          'X-Clip-Duration-Ms': '12500',
          'X-Clip-Render-Ms': '7400',
          'X-Clip-Cache': 'MISS',
        },
      });
    }) as unknown as typeof fetch;

    const result = await renderAndDeliverServerClip(
      {
        replayBundle: { recordingJson: '{}', saveSnapshotJson: '{}' },
        replayId: 'ABC1234',
        format: 'vertical',
      },
      {
        rendererUrl: 'http://localhost:8788',
        skipDelivery: true,
        fetchImpl: mockFetch,
      },
    );

    expect(result.ok).toBe(true);
    expect(result.fps).toBe(60);
    expect(result.width).toBe(720);
    expect(result.height).toBe(1280);
    expect(result.framesCaptured).toBe(750);
    expect(result.cacheStatus).toBe('MISS');
    expect(seen[0].url).toBe('http://localhost:8788/render');
    expect(seen[0].body.format).toBe('vertical');
    expect(seen[0].body.fps).toBe(60);
  });

  it('encodes stereo 48kHz PCM WAV headers and samples cleanly for ffmpeg AAC muxing', () => {
    const fakeBuf = {
      numberOfChannels: 2,
      sampleRate: 48000,
      length: 4,
      getChannelData: (ch: number) =>
        ch === 0 ? new Float32Array([0, 0.5, -0.5, 1]) : new Float32Array([0, -0.5, 0.5, -1]),
    } as unknown as AudioBuffer;

    const wav = encodeAudioBufferToWavBytes(fakeBuf);
    expect(wav.byteLength).toBe(44 + 4 * 4);
    expect(String.fromCharCode(wav[0], wav[1], wav[2], wav[3])).toBe('RIFF');
    expect(String.fromCharCode(wav[8], wav[9], wav[10], wav[11])).toBe('WAVE');
    expect(String.fromCharCode(wav[36], wav[37], wav[38], wav[39])).toBe('data');
  });
});
