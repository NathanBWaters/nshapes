import { test, expect, type CDPSession, type Page } from '@playwright/test';

const IS_CI = Boolean(process.env.CI);

async function getMetricsMap(cdp: CDPSession): Promise<Record<string, number>> {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map(m => [m.name, m.value]));
}

async function inspectDomBatteryCounters(page: Page) {
  return page.evaluate(() => {
    let willChangeCount = 0;
    let backdropFilterCount = 0;
    let visibleLargeCanvases = 0;
    const nodes = document.querySelectorAll('*');
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i] as HTMLElement;
      const cs = window.getComputedStyle(el);
      if (cs.willChange && cs.willChange !== 'auto') willChangeCount += 1;
      const bf = cs.backdropFilter || (cs as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter || 'none';
      if (bf && bf !== 'none') backdropFilterCount += 1;
      if (el.tagName === 'CANVAS') {
        const c = el as HTMLCanvasElement;
        if (cs.visibility !== 'hidden' && cs.display !== 'none' && c.width > 2 && c.height > 2) {
          visibleLargeCanvases += 1;
        }
      }
    }
    return { willChangeCount, backdropFilterCount, visibleLargeCanvases };
  });
}

const STILL_SCREENS = [
  ['Fight', '/dev/lab?view=fight&floor=4&seed=7', 'lab-board-wrap'],
  ['Shop', '/dev/lab?view=shop&floor=4&seed=7', 'lab-shop-view'],
] as const;

test.describe('Performance & Battery Budgets', () => {
  test.describe.configure({ mode: 'serial' });

  for (const [name, url, ready] of STILL_SCREENS) {
    test(`${name}: a still screen costs almost nothing`, async ({ page }) => {
      // Allow cold-start Metro web bundle compilation on the first CI test without loosening any budget below.
      test.setTimeout(150_000);
      await page.addInitScript(() => localStorage.setItem('trioevo-storage\\spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: [], disabledAll: true })));
      await page.goto(url, { timeout: 90_000, waitUntil: 'domcontentloaded' });
      await expect(page.getByTestId(ready)).toBeVisible({ timeout: 90_000 });
      // Entrances finish before the calm is measured.
      await page.waitForTimeout(2600);
      await page.evaluate(() => { (window as any).__TRIOEVO_PERF__?.resetViolations(); });

      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Performance.enable');
      const m0 = await getMetricsMap(cdp);
      await page.waitForTimeout(3000);
      const m1 = await getMetricsMap(cdp);
      const snap = await page.evaluate(() => (window as any).__TRIOEVO_PERF__.getSnapshot());
      const dom = await inspectDomBatteryCounters(page);

      expect(snap.violations).toEqual([]);
      expect(snap.activeFrameLoops).toBeLessThanOrEqual(6);
      expect(dom).toEqual({ willChangeCount: 0, backdropFilterCount: 0, visibleLargeCanvases: 0 });
      expect(m1.LayoutCount - m0.LayoutCount).toBeLessThan(10);
      expect((m1.ScriptDuration - m0.ScriptDuration) / 3).toBeLessThan(IS_CI ? 0.14 : 0.10);
      if (snap.audio.schedulerIntervalMs > 0) expect(snap.audio.schedulerIntervalMs).toBeGreaterThanOrEqual(100);
    });
  }

  test('Home Music-OFF auto-suspends CoreAudio after silence and keeps idle Layout at 0', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('menu-options')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(400);

    // Open Settings (user gesture unlocks AudioContext), disable Music, and return to Home
    await page.getByTestId('menu-options').click();
    await expect(page.getByTestId('options-music-toggle')).toBeVisible({ timeout: 10_000 });
    await page.getByTestId('options-music-toggle').click();
    await page.getByTestId('options-close').click();
    await expect(page.getByTestId('settings-sheet')).toBeHidden({ timeout: 10_000 });

    // Wait past IDLE_AUDIO_SUSPEND_MS (2.5s) + 350ms room tail so CoreAudio auto-suspends
    await page.waitForTimeout(3400);

    await page.evaluate(() => {
      (window as any).__TRIOEVO_PERF__?.resetViolations();
    });

    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');

    // One-second windows: the hero mostly rests, and now and then gets up to something.
    const windows: { layouts: number; styles: number }[] = [];
    let last = await getMetricsMap(cdp);
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(1000);
      const now = await getMetricsMap(cdp);
      windows.push({ layouts: now.LayoutCount - last.LayoutCount, styles: now.RecalcStyleCount - last.RecalcStyleCount });
      last = now;
    }

    const snap = await page.evaluate(() => (window as any).__TRIOEVO_PERF__.getSnapshot());
    const dom = await inspectDomBatteryCounters(page);

    expect(snap.violations).toEqual([]);
    expect(snap.audio.state).toBe('suspended');
    expect(snap.audio.idleSuspended).toBe(true);
    expect(snap.audio.musicDspActive).toBe(false);
    expect(dom.willChangeCount).toBe(0);
    expect(dom.backdropFilterCount).toBe(0);
    // At rest the hero never causes a layout and moves at 20 fps.
    const resting = windows.filter(w => w.layouts === 0 && w.styles <= 23);
    expect(resting.length, JSON.stringify(windows)).toBeGreaterThanOrEqual(2);
    // An act runs at 60 fps, and only a change of expression may cause a layout: never one per frame.
    for (const w of windows) {
      expect(w.layouts, JSON.stringify(windows)).toBeLessThanOrEqual(5);
      expect(w.styles, JSON.stringify(windows)).toBeLessThanOrEqual(66);
    }
  });

  test('Backgrounded fight suspends Web Audio, silences 3s note leaks, pauses clock, and drops CPU near zero', async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto('/dev/lab?view=fight&floor=4&seed=7', { waitUntil: 'domcontentloaded' });
    await expect(page.getByTestId('lab-board-wrap')).toBeVisible({ timeout: 20_000 });
    // A tap lets the browser play sound.
    await page.getByTestId('card-slot-0-0').click();
    await page.waitForTimeout(1600);

    const fgSnap = await page.evaluate(() => (window as any).__TRIOEVO_PERF__.getSnapshot());
    expect(fgSnap.audio.state).toBe('running');
    expect(fgSnap.audio.voiceCount).toBeGreaterThan(0);
    expect(fgSnap.audio.schedulerIntervalMs).toBeGreaterThanOrEqual(100);
    if (process.env.TRIOEVO_TEST_AUDIO !== '1') {
      expect(fgSnap.audio.speakerMuted).toBe(true);
    }

    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Performance.enable');
    await page.evaluate(() => {
      (window as any).__TRIOEVO_PERF__?.resetViolations();
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pagehide'));
    });

    await page.waitForTimeout(400);
    const beforeBg = await page.evaluate(() => (window as any).__TRIOEVO_PERF__.getSnapshot());
    expect(beforeBg.audio.state).toBe('suspended');
    expect(beforeBg.activeFrameLoops).toBe(0);
    expect(beforeBg.activeIntervals).toBe(0);
    expect(beforeBg.violations).toEqual([]);

    const m0 = await getMetricsMap(cdp);
    await page.waitForTimeout(3200);
    const m1 = await getMetricsMap(cdp);

    const afterBg = await page.evaluate(() => (window as any).__TRIOEVO_PERF__.getSnapshot());
    expect(afterBg.audio.state).toBe('suspended');
    expect(afterBg.audio.voiceCount).toBe(beforeBg.audio.voiceCount);
    expect(afterBg.activeFrameLoops).toBe(0);
    expect(afterBg.activeIntervals).toBe(0);
    expect(afterBg.violations).toEqual([]);
    expect((m1.ScriptDuration - m0.ScriptDuration) / 3.2).toBeLessThan(0.05);

    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('pageshow'));
    });

    await page.waitForTimeout(300);
    const resumedSnap = await page.evaluate(() => (window as any).__TRIOEVO_PERF__.getSnapshot());
    expect(resumedSnap.audio.state).toBe('running');
    expect(resumedSnap.violations).toEqual([]);
  });
});
