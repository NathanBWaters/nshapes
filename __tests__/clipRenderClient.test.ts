import {
buildClipCacheKey,
resolveClipViewport,
VERTICAL_CLIP_CSS_H,
VERTICAL_CLIP_CSS_W,
VERTICAL_CLIP_DPR,
VERTICAL_CLIP_OUT_H,
VERTICAL_CLIP_OUT_W,
} from '@/social/clipRenderProtocol';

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

  it('builds deterministic Edge Cache keys partitioned by replayId, contentHash, format, dims, and fps (#8)', () => {
    const vpVert = resolveClipViewport({ format: 'vertical' });
    const kVert = buildClipCacheKey('rby6n8k', vpVert);
    const kMatch = buildClipCacheKey(
      'rby6n8k',
      resolveClipViewport({ format: 'match', viewportWidth: 1280, viewportHeight: 720 }),
    );
    expect(kVert).toBe('clip-v2-RBY6N8K-vertical-720x1280-60fps.mp4');
    expect(kMatch).toBe('clip-v2-RBY6N8K-match-1280x720-60fps.mp4');
    expect(kVert).not.toBe(kMatch);
    // #8: Same replayId with different payload hashes MUST NOT collide in Edge/R2 cache
    const kHashA = buildClipCacheKey('rby6n8k', vpVert, 'aaaa1111bbbb2222cccc3333');
    const kHashB = buildClipCacheKey('rby6n8k', vpVert, '999988887777666655554444');
    expect(kHashA).toBe('clip-v2-RBY6N8K-aaaa1111bbbb2222cccc3333-vertical-720x1280-60fps.mp4');
    expect(kHashA).not.toBe(kHashB);
  });
});
