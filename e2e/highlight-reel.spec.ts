import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';

const SHOT_DIR = process.env.REEL_SHOT_DIR || '';

function saveDataUrlPng(dataUrl: string, fileName: string): number {
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  const buf = Buffer.from(base64, 'base64');
  if (SHOT_DIR) {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    fs.writeFileSync(path.join(SHOT_DIR, fileName), buf);
  }
  return buf.byteLength;
}

test.describe('Real-React Highlight Reel & Live DOM-to-Video Capture E2E', () => {
  test('Plays Top 5 + Clincher on shared BattleReplayStage, animates BattleDamageStory graphs, and rasterizes crisp 720x1280 frames', async ({ page }) => {
    test.setTimeout(90_000);
    const pageErrors: string[] = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });

    // Intercept server clip render endpoint BEFORE navigation (handling CORS preflight cleanly)
    const clipRequests: { format?: string; viewportWidth?: number; viewportHeight?: number; fps?: number; hasBundle: boolean }[] = [];
    await page.route('**/social/clips/render', async (route) => {
      const corsHeaders = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Access-Control-Expose-Headers': 'X-Clip-Fps, X-Clip-Width, X-Clip-Height, X-Clip-Format',
      };
      if (route.request().method() === 'OPTIONS') {
        await route.fulfill({ status: 204, headers: corsHeaders });
        return;
      }
      const body = JSON.parse(route.request().postData() || '{}');
      clipRequests.push({
        format: body.format,
        viewportWidth: body.viewportWidth,
        viewportHeight: body.viewportHeight,
        fps: body.fps,
        hasBundle: Boolean(body.replayBundle?.recordingJson && body.replayBundle?.saveSnapshotJson),
      });
      await route.fulfill({
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'video/mp4',
          'X-Clip-Fps': '60',
          'X-Clip-Width': body.format === 'match' ? '586' : '720',
          'X-Clip-Height': body.format === 'match' ? '1266' : '1280',
          'X-Clip-Format': body.format || 'vertical',
        },
        body: Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70]),
      });
    });

    // Maxed save on 2-4 with autoplay so the real engine plays a multi-set fight with weapons & reaches LevelResults
    await page.goto('/dev/adventure?save=maxed&level=2-4&seed=4242&autoplay=true');

    // Wait for real battle to finish and land on LevelResults (dismissing any unlock modal if shown)
    await expect(page.getByTestId('results-save-video-btn')).toBeVisible({ timeout: 55_000 });

    // Open the unified Replay Theater directly in Highlights mode from Save Clip
    await page.getByTestId('results-save-video-btn').click();
    await expect(page.getByTestId('highlight-reel-modal')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('highlight-reel-stage')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('highlight-reel-act-highlights')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('highlight-reel-battle-stage')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('replay-stage-highlight-badge')).toBeVisible({ timeout: 10_000 });
    // Real-game AdventureRun UI parity: live countdown timer + painted diorama stage + backdrop + sky-framed board
    const reelStage = page.getByTestId('highlight-reel-battle-stage');
    await expect(reelStage.getByTestId('run-clock')).toBeVisible({ timeout: 10_000 });
    await expect(reelStage.getByTestId('run-stage')).toBeVisible({ timeout: 10_000 });
    await expect(reelStage.getByTestId('run-stage-backdrop')).toBeVisible({ timeout: 10_000 });
    await expect(reelStage.getByTestId('run-board-wrap')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('replay-theater-share-link')).toBeVisible({ timeout: 10_000 });

    // Universal server-side 60 FPS Save Video + format picker (9:16 Reels/TikTok default + Match Screen)
    await expect(page.getByTestId('highlight-reel-save-video')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('clip-format-vertical')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('clip-format-match')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('replay-theater-capability-note')).toHaveCount(0);

    // Click Save 60fps Video with default 9:16 Reels/TikTok format (if autoRecord didn't already trigger it)
    if (clipRequests.length === 0) {
      await page.getByTestId('highlight-reel-save-video').click();
    }
    await expect.poll(() => clipRequests.length, { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
    expect(clipRequests[0]).toMatchObject({ format: 'vertical', fps: 60, hasBundle: true });

    // Switch to Match Screen format and verify user viewport dimensions are forwarded
    await page.getByTestId('clip-format-match').click();
    await expect(page.getByTestId('highlight-reel-save-video')).toBeEnabled({ timeout: 10_000 });
    const countBeforeMatch = clipRequests.length;
    await page.getByTestId('highlight-reel-save-video').click();
    await expect.poll(() => clipRequests.length, { timeout: 10_000 }).toBeGreaterThan(countBeforeMatch);
    expect(clipRequests[clipRequests.length - 1]).toMatchObject({
      format: 'match',
      viewportWidth: 390,
      viewportHeight: 844,
      fps: 60,
      hasBundle: true,
    });

    // Wait briefly so FX cascade & enemy sprites are live on Act 1
    await page.waitForTimeout(550);
    if (SHOT_DIR) {
      fs.mkdirSync(SHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(SHOT_DIR, 'act1-live-dom.png') });
    }

    // Exercise the ACTUAL videoCapture DOM-to-Canvas rasterizer on Act 1 (real BattleReplayStage)
    const act1Frame = await page.evaluate(async () => {
      const fn = (window as unknown as { __nshapesCaptureReelFrameDataUrl?: () => Promise<string | null> })
        .__nshapesCaptureReelFrameDataUrl;
      return fn ? await fn() : null;
    });
    expect(act1Frame).toBeTruthy();
    const act1Bytes = saveDataUrlPng(act1Frame!, 'act1-captured-video-frame.png');
    // Real rendered React 720x1280 frame (cards + avatars + HUD + FX) is far larger than a blank/broken frame
    expect(act1Bytes).toBeGreaterThan(25_000);

    // Switch to Act 2 (Animated Graphs & Build Stats) and verify shared Hero Band + Score Strip + BattleDamageStory
    await page.getByTestId('highlight-reel-tab-summary').click();
    await expect(page.getByTestId('highlight-reel-act-summary')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('reel-score-strip')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('highlight-reel-damage-story')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('highlight-reel-damage-story-chart')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('highlight-reel-damage-story-rows')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('highlight-reel-damage-story-item-0')).toBeVisible({ timeout: 10_000 });

    // Confirm the top weapon breakdown rows fit cleanly inside the 9:16 stage (not clipped off bottom!)
    const stageBox = await page.getByTestId('highlight-reel-stage').boundingBox();
    const row0Box = await page.getByTestId('highlight-reel-damage-story-item-0').boundingBox();
    expect(stageBox).not.toBeNull();
    expect(row0Box).not.toBeNull();
    expect(row0Box!.y + row0Box!.height).toBeLessThanOrEqual(stageBox!.y + stageBox!.height - 20);

    // Capture mid-crescendo (~1.2s) AND settled (~3.2s) frames of Act 2's animated graph!
    await page.waitForTimeout(1150);
    const act2MidFrame = await page.evaluate(async () => {
      const fn = (window as unknown as { __nshapesCaptureReelFrameDataUrl?: () => Promise<string | null> })
        .__nshapesCaptureReelFrameDataUrl;
      return fn ? await fn() : null;
    });
    expect(act2MidFrame).toBeTruthy();
    saveDataUrlPng(act2MidFrame!, 'act2-mid-crescendo-video-frame.png');

    await page.waitForTimeout(2100);
    if (SHOT_DIR) {
      await page.screenshot({ path: path.join(SHOT_DIR, 'act2-live-dom.png') });
    }
    const act2FinalFrame = await page.evaluate(async () => {
      const fn = (window as unknown as { __nshapesCaptureReelFrameDataUrl?: () => Promise<string | null> })
        .__nshapesCaptureReelFrameDataUrl;
      return fn ? await fn() : null;
    });
    expect(act2FinalFrame).toBeTruthy();
    const act2Bytes = saveDataUrlPng(act2FinalFrame!, 'act2-final-video-frame.png');
    expect(act2Bytes).toBeGreaterThan(25_000);
    // Mid-animation graph frame vs completed graph frame must genuinely differ (animated graph!)
    expect(act2MidFrame).not.toBe(act2FinalFrame);

    await page.getByTestId('highlight-reel-close').click();
    await expect(page.getByTestId('highlight-reel-modal')).toHaveCount(0);
    expect(pageErrors).toEqual([]);
  });
});
