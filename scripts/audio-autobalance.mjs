#!/usr/bin/env node
/**
 * Real-Web-Audio K-Weighted LUFS Auto-Balance CLI (`npm run audio:autobalance`).
 *
 * Boots headless Chromium on the app's real Web Audio OfflineAudioContext, runs
 * `window.__nshapesAudio.runAutoBalance(...)` across all 10 worlds, all 10 music stems,
 * all 4 SFX tiers, and all 64 Armory weapons, and prints the exact Before/After LUFS table.
 *
 * Usage:
 *   npm run audio:autobalance
 *   npm run audio:autobalance -- --profile arcade --scope full --out /tmp/balanced.json
 *   npm run audio:autobalance -- --url http://localhost:8081
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const argVal = (flag, fallback = null) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const profile = argVal('--profile', 'cardFocus');
const scope = argVal('--scope', 'full');
const outPath = argVal('--out', null);
const existingUrl = argVal('--url', null);
const port = Number(argVal('--port', '8092'));
const useRawPreBalance = args.includes('--from-unbalanced');

const waitForServer = async (url, timeoutMs = 120000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* retry */
    }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error(`Timed out waiting for Expo Web server at ${url}`);
};

const startExpoServer = () => {
  const child = spawn('npx', ['expo', 'start', '--web', '--port', String(port)], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: '1', BROWSER: 'none' },
  });
  return child;
};

const pad = (s, n) => String(s).padEnd(n, ' ');
const fmt = (v) => (v >= 0 ? `+${v.toFixed(2)}` : v.toFixed(2));

async function main() {
  const baseUrl = existingUrl || `http://localhost:${port}`;
  let server = null;
  if (!existingUrl) {
    console.log(`Starting temporary Expo Web server on ${baseUrl}…`);
    server = startExpoServer();
    await waitForServer(baseUrl);
  }

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (err) => console.error('[pageerror]', err.message));
    await page.goto(`${baseUrl}/dev/sound`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => Boolean(window.__nshapesAudio?.runAutoBalance), null, { timeout: 60000 });

    console.log(`Running K-weighted ITU-R BS.1770 LUFS Auto-Balance (profile=${profile}, scope=${scope})…`);
    const result = await page.evaluate(
      async ({ profileId, runScope, rawBaseline }) => {
        const api = window.__nshapesAudio;
        let baseConfig = api.FACTORY_AUDIO_CONFIG;
        if (rawBaseline) {
          // Simulate pre-calibration legacy settings (flat pocket, open pulse LPF, no lead tame/duck, legacy leadVols)
          baseConfig = JSON.parse(JSON.stringify(api.FACTORY_AUDIO_CONFIG));
          baseConfig.musicBalance = {
            pocketHz: 2900,
            pocketQ: 1.0,
            pocketGainDb: 0,
            chipLeadLpfHz: 18000,
            chipLeadTame: 0,
            leadStackDuck: 0,
          };
          baseConfig.buses.musicBusGain = 0.32;
          baseConfig.buses.sfxBusGain = 0.6;
          baseConfig.buses.sfxTierGains = { S: 1.0, A: 0.89, B: 0.56, C: 0.4 };
          for (const k of Object.keys(baseConfig.musicLayers.layers)) {
            baseConfig.musicLayers.layers[k].gain = 1;
          }
          const legacyLeadVols = {
            title: 0.42, story: 0.4, camp: 0.44, map: 0.45,
            meadow: 0.5, woods: 0.45, canyon: 0.5, peaks: 0.35, summit: 0.5, boss: 0.5,
          };
          for (const [k, v] of Object.entries(legacyLeadVols)) {
            if (baseConfig.arrangements[k]) baseConfig.arrangements[k].leadVol = v;
          }
          for (const w of Object.values(baseConfig.weapons)) w.gain = 1;
        }
        return await api.runAutoBalance({ profile: profileId, scope: runScope, baseConfig });
      },
      { profileId: profile, runScope: scope, rawBaseline: useRawPreBalance }
    );

    if (!result.ok) {
      console.error('Auto-Balance failed:', result.error);
      process.exitCode = 1;
      return;
    }

    console.log('\n' + '='.repeat(80));
    console.log(result.summaryText);
    console.log('='.repeat(80));

    console.log('\n[1] WORLD LEAD CALIBRATION (10 ARRANGEMENTS)');
    console.log(
      `${pad('World', 10)} ${pad('Before LUFS', 12)} ${pad('Eff LUFS', 10)} ${pad('After Est', 10)} ${pad('leadVol', 16)} Delta`
    );
    for (const w of result.worlds) {
      console.log(
        `${pad(w.world, 10)} ${pad(w.beforeLufs.toFixed(2), 12)} ${pad(w.beforeEffectiveLufs.toFixed(2), 10)} ${pad(w.afterEstimatedLufs.toFixed(2), 10)} ${pad(`${w.beforeLeadVol.toFixed(3)} -> ${w.afterLeadVol.toFixed(3)}`, 16)} ${fmt(w.deltaDb)} dB`
      );
    }

    console.log('\n[2] MUSIC STEM CALIBRATION (10 STEMS)');
    console.log(
      `${pad('Stem', 16)} ${pad('Before LUFS', 12)} ${pad('Eff LUFS', 10)} ${pad('Target', 8)} ${pad('Gain', 16)} Delta`
    );
    for (const s of result.stems) {
      console.log(
        `${pad(s.stem, 16)} ${pad(s.beforeLufs.toFixed(2), 12)} ${pad(s.beforeEffectiveLufs.toFixed(2), 10)} ${pad(s.targetLufs.toFixed(1), 8)} ${pad(`${s.beforeGain.toFixed(3)} -> ${s.afterGain.toFixed(3)}`, 16)} ${fmt(s.deltaDb)} dB`
      );
    }

    console.log('\n[3] SFX PRIORITY TIERS');
    for (const t of result.tiers) {
      console.log(
        `Tier ${t.tier}: ${t.beforeLufs.toFixed(2)} LUFS (target ${t.targetLufs.toFixed(1)}) · gain ${t.beforeGain.toFixed(3)} -> ${t.afterGain.toFixed(3)} (${fmt(t.deltaDb)} dB)`
      );
    }

    if (result.weapons.length > 0) {
      const sorted = [...result.weapons].sort((a, b) => a.deltaDb - b.deltaDb);
      console.log(`\n[4] ARMORY WEAPONS (${result.weapons.length} measured)`);
      console.log('  Loudest trimmed down:');
      for (const w of sorted.slice(0, 6)) {
        console.log(`    ${pad(w.weaponId, 20)} eff ${w.beforeEffectiveLufs.toFixed(1)} LUFS · gain ${w.beforeGain.toFixed(2)} -> ${w.afterGain.toFixed(2)} (${fmt(w.deltaDb)} dB)`);
      }
      console.log('  Quietest lifted up:');
      for (const w of sorted.slice(-6).reverse()) {
        console.log(`    ${pad(w.weaponId, 20)} eff ${w.beforeEffectiveLufs.toFixed(1)} LUFS · gain ${w.beforeGain.toFixed(2)} -> ${w.afterGain.toFixed(2)} (${fmt(w.deltaDb)} dB)`);
      }
    }

    if (outPath) {
      fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
      console.log(`\nSaved full calibration result & balanced AudioConfig to ${outPath}`);
    }
  } finally {
    await browser.close();
    if (server) {
      server.kill('SIGTERM');
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
