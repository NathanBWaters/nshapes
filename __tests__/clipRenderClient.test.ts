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
import {
  CLIP_CONFIRM_HOLD_MS,
  CLIP_MAX_PICK_SPAN_MS,
  CLIP_PRE_ROLL_MS,
  resolveClipPickSchedule,
} from '@/social/highlightReel';
import { buildReplayTimeline, FightRecorder, type MoveSnapshot } from '@/adventure/engine/replay';
import { createRun, runReducer, baseCardReward, type RunAction } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import { getLevel } from '@/adventure/data/levels';
import { createMaxedSave } from '@/adventure/progress';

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

  it('resolves endpoint cleanly across explicit Mac URL, serverBaseUrl, and blocks untrusted query origins (#9)', () => {
    expect(resolveClipRenderEndpoint({ rendererUrl: 'http://localhost:8788' })).toBe(
      'http://localhost:8788/render',
    );
    expect(resolveClipRenderEndpoint({ rendererUrl: 'http://localhost:8788/render/' })).toBe(
      'http://localhost:8788/render',
    );
    expect(resolveClipRenderEndpoint({ serverBaseUrl: 'https://worker.example/' })).toBe(
      'https://worker.example/social/clips/render',
    );
    const prevWin = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = { location: { search: '?clipRenderer=https://evil.attacker.tld' } };
    try {
      expect(resolveClipRenderEndpoint({ serverBaseUrl: 'https://api.trioevo.com' })).toBe(
        'https://api.trioevo.com/social/clips/render',
      );
    } finally {
      (globalThis as { window?: unknown }).window = prevWin;
    }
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

  it('replaces raw Cloudflare error code 1042 / HTTP 404 / HTML 502 responses with friendly copy', async () => {
    const cf1042 = await renderAndDeliverServerClip(
      { replayBundle: { recordingJson: '{}', saveSnapshotJson: '{}' }, format: 'vertical' },
      {
        serverBaseUrl: 'https://api.trioevo.com',
        skipDelivery: true,
        fetchImpl: (async () => new Response('error code: 1042', { status: 404, headers: { 'Content-Type': 'text/plain' } })) as unknown as typeof fetch,
      },
    );
    expect(cf1042.ok).toBe(false);
    expect(cf1042.message).not.toMatch(/1042|error code/i);
    expect(cf1042.message).toMatch(/Share Link/i);

    const html502 = await renderAndDeliverServerClip(
      { replayBundle: { recordingJson: '{}', saveSnapshotJson: '{}' }, format: 'vertical' },
      {
        serverBaseUrl: 'https://api.trioevo.com',
        skipDelivery: true,
        fetchImpl: (async () => new Response('<!DOCTYPE html><html><body>502 Bad Gateway</body></html>', { status: 502 })) as unknown as typeof fetch,
      },
    );
    expect(html502.ok).toBe(false);
    expect(html502.message).not.toMatch(/<!DOCTYPE|502|Gateway/i);
    expect(html502.message).toMatch(/Share Link/i);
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

  it('schedules 500 ms pre-roll + exact recorded 1-2-3 card pick cadence and caps extreme pauses', () => {
    const snap = { pickOffsetsMs: [0, 145, 320] } as unknown as MoveSnapshot;
    const fast = resolveClipPickSchedule({ role: 'top_cool', holdMs: 1400, snapshot: snap }, 3);
    expect(fast.preRollMs).toBe(CLIP_PRE_ROLL_MS);
    expect(fast.isRecordedTiming).toBe(true);
    expect(fast.tapTimesMs).toEqual([500, 645, 820]);
    expect(fast.commitAtMs).toBe(820 + CLIP_CONFIRM_HOLD_MS);
    expect(fast.totalHoldMs).toBeGreaterThanOrEqual(fast.commitAtMs + 1250);

    // Extreme AFK pause compresses proportionally inside CLIP_MAX_PICK_SPAN_MS while keeping 500ms pre-roll
    const slowSnap = { pickOffsetsMs: [0, 4000, 9000] } as unknown as MoveSnapshot;
    const slow = resolveClipPickSchedule({ role: 'clincher', holdMs: 1800, snapshot: slowSnap }, 3);
    expect(slow.tapTimesMs[0]).toBe(CLIP_PRE_ROLL_MS);
    expect(slow.tapTimesMs[2] - slow.tapTimesMs[0]).toBeLessThanOrEqual(CLIP_MAX_PICK_SPAN_MS);
    expect(slow.commitAtMs).toBe(slow.tapTimesMs[2] + CLIP_CONFIRM_HOLD_MS);

    // Legacy recording without pickOffsetsMs derives natural pace from moveGapMs
    const legacySnap = { moveGapMs: 1100 } as unknown as MoveSnapshot;
    const legacy = resolveClipPickSchedule({ role: 'peak_hit', holdMs: 1400, snapshot: legacySnap }, 3);
    expect(legacy.isRecordedTiming).toBe(false);
    expect(legacy.tapTimesMs[0]).toBe(CLIP_PRE_ROLL_MS);
    expect(legacy.tapTimesMs).toHaveLength(3);
  });

  it('persists recorded per-card pickOffsetsMs through FightRecorder and buildReplayTimeline', () => {
    const level = getLevel('2-4');
    const save = createMaxedSave();
    const recorder = new FightRecorder(4242);
    let state = createRun(level, save, { seed: 4242 });
    const sets = allSets(state.board, state.attributes);
    expect(sets.length).toBeGreaterThan(0);
    const cards = sets[0];
    const matchAction: RunAction = {
      type: 'MATCH',
      cards,
      rewards: cards.map(baseCardReward),
    };
    recorder.record(matchAction, state, { pickOffsetsMs: [0, 165, 390] });
    state = runReducer(state, matchAction);

    const rec = recorder.toJSON();
    expect(rec.actions[0]).toMatchObject({ picks: [0, 165, 390] });
    const timeline = buildReplayTimeline(level, save, rec);
    const matchSnap = Array.from(timeline.snapshotsByMoveIndex.values()).find(
      s => s.action?.type === 'MATCH',
    );
    expect(matchSnap).toBeDefined();
    expect(matchSnap?.pickOffsetsMs).toEqual([0, 165, 390]);
  });
});
