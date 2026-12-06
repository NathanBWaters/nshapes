#!/usr/bin/env node
/**
 * Real-Web-Audio K-Weighted ITU-R BS.1770-4 SFX Loudness Calibration CLI.
 *
 * Boots headless Chromium against Expo Web's real Web Audio OfflineAudioContext,
 * executes `window.__nshapesSfxBalance.runSfxLoudnessBalance(...)` across:
 *   - All 6 soundtracks' active battle beds (Classic + 5 Synthwave songs)
 *   - All 82 combat event cues (`DEFAULT_CUES`, grouped by Tier S / A / B / C)
 *   - All 60 Armory weapon stings on Classic + all 5 Synthwave songs (+ optional riffs)
 *   - Multi-tier variants (`star@1..3`, `multSlam@1..3`, `payout@T0..T3`)
 *   - 8-weapon Hyper-Cascade crescendo peak-clipping check (< -0.8 dBFS @ 44.1 kHz stereo)
 *
 * Usage:
 *   node scripts/audio-sfx-balance.mjs --mode audit
 *   node scripts/audio-sfx-balance.mjs --mode solve --out /tmp/sfx-balance.json --print-ts
 *   node scripts/audio-sfx-balance.mjs --url http://localhost:8093 --mode audit
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from '@playwright/test';

const args = process.argv.slice(2);
const argVal = (flag, fallback = null) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};
const argNum = (flag) => {
  const raw = argVal(flag, null);
  if (raw === null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
};

const mode = argVal('--mode', 'audit') === 'solve' ? 'solve' : 'audit';
const includeRiffs = !args.includes('--no-riffs');
const printTs = args.includes('--print-ts');
const outPath = argVal('--out', null);
const existingUrl = argVal('--url', null);
const port = Number(argVal('--port', '8093'));

const targetOverrides = {};
const weaponTarget = argNum('--weapon-target');
if (weaponTarget !== undefined) targetOverrides.weaponClassicLufs = weaponTarget;
const tierOverrides = {};
if (argNum('--tier-s') !== undefined) tierOverrides.S = argNum('--tier-s');
if (argNum('--tier-a') !== undefined) tierOverrides.A = argNum('--tier-a');
if (argNum('--tier-b') !== undefined) tierOverrides.B = argNum('--tier-b');
if (argNum('--tier-c') !== undefined) tierOverrides.C = argNum('--tier-c');
if (Object.keys(tierOverrides).length > 0) targetOverrides.cueTierLufs = tierOverrides;

const waitForServer = async (url, timeoutMs = 120000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await globalThis.fetch(url);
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
    detached: true,
    env: { ...process.env, CI: '1', BROWSER: 'none' },
  });
  return child;
};

const killServer = (child) => {
  if (!child || child.killed) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      /* ignore */
    }
  }
};

const pad = (s, n) => String(s).padEnd(n, ' ');
const fmt1 = (v) => (v >= 0 ? `+${v.toFixed(1)}` : v.toFixed(1));

async function main() {
  const baseUrl = existingUrl || `http://localhost:${port}`;
  let server = null;

  const cleanupSignal = () => {
    killServer(server);
    process.exit(1);
  };
  process.once('SIGINT', cleanupSignal);
  process.once('SIGTERM', cleanupSignal);

  if (!existingUrl) {
    console.log(`Starting temporary Expo Web server on ${baseUrl}…`);
    server = startExpoServer();
    await waitForServer(baseUrl);
  }

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (err) => console.error('[pageerror]', err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('[console.error]', msg.text());
    });
    if (server) {
      server.stderr?.on('data', (d) => {
        const s = d.toString();
        if (/error|unable to resolve|failed/i.test(s)) console.error('[expo.stderr]', s.trim());
      });
    }
    await page.goto(`${baseUrl}/dev/sound`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(
      () => Boolean(window.__nshapesSfxBalance?.runSfxLoudnessBalance),
      null,
      { timeout: 90000 }
    );

    console.log(`Running ITU-R BS.1770-4 SFX Loudness Pass (mode=${mode}, riffs=${includeRiffs})…`);
    const result = await page.evaluate(
      async ({ runMode, runRiffs, targets }) => {
        const api = window.__nshapesSfxBalance;
        return await api.runSfxLoudnessBalance({
          mode: runMode,
          includeRiffs: runRiffs,
          targets,
        });
      },
      { runMode: mode, runRiffs: includeRiffs, targets: targetOverrides }
    );

    if (!result.ok) {
      console.error('SFX Loudness Balance failed:', result.error);
      process.exitCode = 1;
      return;
    }

    console.log('\n' + '='.repeat(92));
    console.log(`SFX LOUDNESS PASS — MODE: ${result.mode.toUpperCase()} (ITU-R BS.1770-4 Stereo)`);
    console.log('='.repeat(92));

    console.log('\n[1] SONG BATTLE BEDS (6 SOUNDTRACKS)');
    console.log(
      `${pad('Song', 22)} ${pad('Bed LUFS', 10)} ${pad('Bed Eff', 10)} ${pad('Battle+Wpn', 12)} ${pad('Harsh', 8)} Peak`
    );
    for (const s of result.songBeds) {
      console.log(
        `${pad(s.songId, 22)} ${pad(s.bedOnly.lufs.toFixed(2), 10)} ${pad(s.bedOnly.effectiveLufs.toFixed(2), 10)} ${pad(s.battleWithWeapons.lufs.toFixed(2), 12)} ${pad(s.battleWithWeapons.harshnessDb.toFixed(1), 8)} ${s.battleWithWeapons.peakDb.toFixed(2)} dBFS`
      );
    }

    console.log('\n[2] COMBAT EVENT CUES BY TIER (82 CUES)');
    const printTierTable = (label, stats) => {
      console.log(`  ${label}:`);
      console.log(
        `  ${pad('Tier', 6)} ${pad('Cnt', 5)} ${pad('Target', 8)} ${pad('Min', 9)} ${pad('Mean', 9)} ${pad('Max', 9)} ${pad('Spread', 9)} ${pad('MaxHarsh', 9)} MaxPeak`
      );
      for (const t of stats) {
        console.log(
          `  ${pad(t.tier, 6)} ${pad(t.count, 5)} ${pad(t.targetLufs.toFixed(1), 8)} ${pad(t.minEffLufs.toFixed(2), 9)} ${pad(t.meanEffLufs.toFixed(2), 9)} ${pad(t.maxEffLufs.toFixed(2), 9)} ${pad(t.spreadDb.toFixed(2) + ' dB', 9)} ${pad(t.maxHarshnessDb.toFixed(1) + ' dB', 9)} ${t.maxPeakDb.toFixed(2)} dBFS`
        );
      }
    };
    const tag = result.mode === 'audit' ? 'CURRENT' : 'BEFORE';
    printTierTable(`${tag} — Classic`, result.beforeCueTierStatsClassic);
    printTierTable(`${tag} — Synthwave (Cloudline Drift)`, result.beforeCueTierStatsSynthwave);
    if (result.afterCueTierStatsClassic) {
      printTierTable('AFTER   — Classic', result.afterCueTierStatsClassic);
    }
    if (result.afterCueTierStatsSynthwave) {
      printTierTable('AFTER   — Synthwave (Cloudline Drift)', result.afterCueTierStatsSynthwave);
    }

    console.log('\n[3] ARMORY WEAPON STINGS ACROSS ALL 6 SONGS (60 WEAPONS)');
    const printWeaponStats = (label, stats) => {
      console.log(`  ${label}:`);
      console.log(
        `  ${pad('Song', 22)} ${pad('Lv', 4)} ${pad('Min', 9)} ${pad('Mean', 9)} ${pad('Max', 9)} ${pad('Spread', 9)} ${pad('MaxHarsh', 9)} MaxPeak`
      );
      for (const w of stats) {
        console.log(
          `  ${pad(w.songId, 22)} ${pad(w.level, 4)} ${pad(w.minEffLufs.toFixed(2), 9)} ${pad(w.meanEffLufs.toFixed(2), 9)} ${pad(w.maxEffLufs.toFixed(2), 9)} ${pad(w.spreadDb.toFixed(2) + ' dB', 9)} ${pad(w.maxHarshnessDb.toFixed(1) + ' dB', 9)} ${w.maxPeakDb.toFixed(2)} dBFS`
        );
      }
    };
    printWeaponStats(tag, result.beforeWeaponSongStats);
    if (result.afterWeaponSongStats) {
      printWeaponStats('AFTER', result.afterWeaponSongStats);
    }

    const railClamped = result.weapons.filter(
      (w) => w.beforeGain <= 0.301 || w.beforeGain >= 1.949
    ).length;
    console.log(`  Weapon gains hitting [0.30, 1.95] rails: ${railClamped}/${result.weapons.length}`);

    console.log('\n[4] MULTI-VARIANT CUE & PAYOUT AUDITS');
    for (const v of result.variantAudits) {
      console.log(
        `  ${pad(v.label, 18)} Classic eff ${v.classic.effectiveLufs.toFixed(2)} (pk ${v.classic.peakDb.toFixed(2)}) | Synth eff ${v.synthwave.effectiveLufs.toFixed(2)} (pk ${v.synthwave.peakDb.toFixed(2)})`
      );
    }

    console.log('\n[5] 8-WEAPON HYPER-CASCADE CRESCENDO (44.1 kHz STEREO, TARGET PEAK < -0.8 dBFS)');
    const printHyper = (label, list) => {
      console.log(`  ${label}:`);
      for (const h of list) {
        const status = h.clipped ? 'CLIP!' : 'OK';
        console.log(
          `  ${pad(h.songId, 22)} LUFS ${h.metrics.lufs.toFixed(2)} · Eff ${h.metrics.effectiveLufs.toFixed(2)} · Harsh ${h.metrics.harshnessDb.toFixed(1)} dB · Peak ${h.metrics.peakDb.toFixed(2)} dBFS · Crest ${h.metrics.crestDb.toFixed(1)} dB [${status}]`
        );
      }
    };
    printHyper(tag, result.hyperCascadeBefore);
    if (result.hyperCascadeAfter) {
      printHyper('AFTER', result.hyperCascadeAfter);
    }

    if (mode === 'solve') {
      const sortedCues = [...result.cues].sort((a, b) => a.deltaDb - b.deltaDb);
      console.log('\n  Top Cue Trims (Loudest Cut):');
      for (const c of sortedCues.slice(0, 8)) {
        console.log(
          `    ${pad(c.cue, 18)} [T${c.tier}] eff ${c.combinedEffectiveLufs.toFixed(1)} -> tgt ${c.targetLufs.toFixed(1)} · gain ${c.beforeGain.toFixed(2)} -> ${c.afterGain.toFixed(2)} (${fmt1(c.deltaDb)} dB)`
        );
      }
      console.log('  Top Cue Lifts (Quietest Boost):');
      for (const c of sortedCues.slice(-8).reverse()) {
        console.log(
          `    ${pad(c.cue, 18)} [T${c.tier}] eff ${c.combinedEffectiveLufs.toFixed(1)} -> tgt ${c.targetLufs.toFixed(1)} · gain ${c.beforeGain.toFixed(2)} -> ${c.afterGain.toFixed(2)} (${fmt1(c.deltaDb)} dB)`
        );
      }
    }

    if (printTs) {
      console.log('\n// ─── Paste-ready CUE_CALIBRATED_GAINS ───');
      console.log(JSON.stringify(result.calibratedCueGains, null, 2));
      console.log('\n// ─── Paste-ready WEAPON_CALIBRATED_GAINS ───');
      console.log(JSON.stringify(result.calibratedWeaponGains, null, 2));
    }

    if (outPath) {
      fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n', 'utf8');
      console.log(`\nSaved full SFX loudness balance JSON to ${outPath}`);
    }
  } finally {
    await browser.close();
    killServer(server);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
