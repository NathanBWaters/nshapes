import { test, expect } from '@playwright/test';

test.describe('Audio Studio & Settings Volume Controls E2E', () => {
  test('Settings volume sliders, full 7-tab Audio Studio, live playback, save persistence, and JSON round-trip', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('menu-options')).toBeVisible({ timeout: 20000 });

    // 1. Open Settings and verify inline volume sliders
    await page.getByTestId('menu-options').click();
    await expect(page.getByTestId('settings-sheet')).toBeVisible();
    await expect(page.getByTestId('options-volume-sliders')).toBeVisible();
    await expect(page.getByTestId('options-vol-master')).toBeVisible();
    await expect(page.getByTestId('options-vol-music')).toBeVisible();
    await expect(page.getByTestId('options-vol-sfx')).toBeVisible();
    await expect(page.getByTestId('options-vol-ambience')).toBeVisible();

    // Decrement Master volume directly in Settings
    await page.getByTestId('options-vol-master-dec').click();
    await expect(page.getByTestId('options-vol-master-value')).toHaveText('95%');

    // 2. Launch the comprehensive Audio Studio & Mixer modal from Settings
    await page.getByTestId('options-audio-studio').click();
    await expect(page.getByTestId('audio-studio-sheet')).toBeVisible();
    await expect(page.getByTestId('audio-studio-root')).toBeVisible();

    // Verify no horizontal overflow
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // 3. Start live playback, test 1-click K-weighted LUFS Auto-Balance, Monitor Mode & A/B Compare
    await page.getByTestId('studio-start').click();
    await page.getByTestId('studio-autobalance-profile-arcade').click();
    await page.getByTestId('studio-autobalance-run').click();
    await expect(page.getByTestId('studio-autobalance-report')).toBeVisible({ timeout: 25000 });
    await expect(page.getByTestId('studio-autobalance-report')).toContainText('AUTO-BALANCE COMPLETE');
    await page.getByTestId('studio-monitor-phone').click();
    await page.getByTestId('studio-monitor-flat').click();
    await page.getByTestId('studio-ab-compare').click();
    await expect(page.getByTestId('studio-ab-compare')).toContainText('FACTORY');
    await page.getByTestId('studio-ab-compare').click();
    await expect(page.getByTestId('studio-ab-compare')).toContainText('CUSTOM');

    // Statuses tab
    await page.getByTestId('studio-tab-stage').click();
    await expect(page.getByTestId('studio-mix')).toBeVisible();
    await page.getByTestId('studio-status-heartbeat').click();

    // Worlds tab — switch world to meadow and adjust tempo live
    await page.getByTestId('studio-world-meadow').click();
    await page.getByTestId('studio-tab-worlds').click();
    await expect(page.getByTestId('studio-arr-meadow-bpm')).toBeVisible();
    await page.getByTestId('studio-arr-meadow-bpm-inc').click();

    // Weapons tab
    await page.getByTestId('studio-tab-weapons').click();
    await expect(page.getByTestId('studio-weapon-blast-powder')).toBeVisible();

    // Cues tab
    await page.getByTestId('studio-tab-cues').click();
    await expect(page.getByTestId('studio-cue-parry')).toBeVisible();
    await page.getByTestId('studio-cue-parry').click();

    // Synth tab
    await page.getByTestId('studio-tab-synth').click();
    await expect(page.getByTestId('studio-key-C4')).toBeVisible();
    await page.getByTestId('studio-key-C4').click();

    // JSON / Save tab: save, copy JSON, and import partial JSON
    await page.getByTestId('studio-tab-json').click();
    await page.getByTestId('studio-save-config').click();
    await expect(page.getByTestId('studio-save-feedback')).toBeVisible();

    await page.getByTestId('studio-copy-json').click();
    await expect(page.getByTestId('studio-json-preview')).toBeVisible();
    const exportedJson = await page.getByTestId('studio-json-preview').inputValue();
    expect(exportedJson).toContain('"schemaVersion": 1');

    await page.getByTestId('studio-import-input').fill(JSON.stringify({ volumes: { ambience: 0.4 } }));
    await page.getByTestId('studio-import-apply-save').click();
    await expect(page.getByTestId('studio-import-status')).toContainText('Imported partial JSON');

    // Stop playback & close studio
    await page.getByTestId('studio-start').click();
    await page.getByTestId('studio-close').click();
    await expect(page.getByTestId('audio-studio-sheet')).toBeHidden();

    // 4. Reload browser and confirm saved config persisted cleanly
    await page.reload();
    await expect(page.getByTestId('menu-options')).toBeVisible({ timeout: 20000 });
    await page.getByTestId('menu-options').click();
    await expect(page.getByTestId('options-vol-ambience-value')).toHaveText('40%');

    expect(errors).toEqual([]);
  });

  test('/dev/sound mounts unified Audio Studio cleanly with zero overflow on mobile viewport', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/dev/sound');
    await expect(page.getByTestId('audio-studio-root')).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId('studio-transport-dock')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth
    );
    expect(overflow).toBeLessThanOrEqual(2);

    // Switch through Weapons and JSON tabs on narrow mobile screen
    await page.getByTestId('studio-tab-weapons').click();
    await expect(page.getByTestId('studio-weapons-search')).toBeVisible();
    await page.getByTestId('studio-tab-json').click();
    await expect(page.getByTestId('studio-copy-json')).toBeVisible();

    expect(errors).toEqual([]);
  });
});
