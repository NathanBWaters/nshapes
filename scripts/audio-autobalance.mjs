#!/usr/bin/env node
/**
 * Real-Web-Audio K-Weighted LUFS Auto-Balance CLI (`npm run audio:autobalance`).
 * Also exports shared Expo Web `/dev/sound` Playwright harness for `audio-sfx-balance.mjs`.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { chromium } from '@playwright/test';

export const pad = (s, n) => String(s).padEnd(n, ' ');
export const argVal = (args, flag, fallback = null) => {
  const idx = args.indexOf(flag);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
};

const waitForServer = async (url, timeoutMs = 120000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try { if ((await globalThis.fetch(url)).ok) return; } catch { /* retry */ }
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error(`Timed out waiting for Expo Web server at ${url}`);
};

const killServer = (child) => {
  if (!child || child.killed) return;
  try { process.kill(-child.pid, 'SIGTERM'); } catch { try { child.kill('SIGTERM'); } catch { /* ignore */ } }
};

export async function runSoundPageEval({ existingUrl, port, waitFn, evalFn, evalArg, logConsoleErrors = false }) {
  const baseUrl = existingUrl || `http://localhost:${port}`;
  let server = null;
  const cleanup = () => { killServer(server); process.exit(1); };
  process.once('SIGINT', cleanup);
  process.once('SIGTERM', cleanup);

  if (!existingUrl) {
    console.log(`Starting temporary Expo Web server on ${baseUrl}…`);
    server = spawn('npx', ['expo', 'start', '--web', '--port', String(port)], {
      stdio: ['ignore', 'pipe', 'pipe'], detached: true, env: { ...process.env, CI: '1', BROWSER: 'none' },
    });
    if (logConsoleErrors) {
      server.stderr?.on('data', (d) => {
        const s = d.toString();
        if (/error|unable to resolve|failed/i.test(s)) console.error('[expo.stderr]', s.trim());
      });
    }
    await waitForServer(baseUrl);
  }

  const browser = await chromium.launch({ headless: true, args: ['--mute-audio'] });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (err) => console.error('[pageerror]', err.message));
    if (logConsoleErrors) page.on('console', (m) => { if (m.type() === 'error') console.error('[console.error]', m.text()); });
    await page.goto(`${baseUrl}/dev/sound`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(waitFn, null, { timeout: 90000 });
    return await page.evaluate(evalFn, evalArg);
  } finally {
    await browser.close();
    killServer(server);
  }
}

const fmt = (v) => (v >= 0 ? `+${v.toFixed(2)}` : v.toFixed(2));

async function main() {
  const args = process.argv.slice(2);
  const profile = argVal(args, '--profile', 'cardFocus');
  const scope = argVal(args, '--scope', 'full');
  const outPath = argVal(args, '--out', null);
  const existingUrl = argVal(args, '--url', null);
  const port = Number(argVal(args, '--port', '8092'));
  const rawBaseline = args.includes('--from-unbalanced');

  console.log(`Running K-weighted ITU-R BS.1770 LUFS Auto-Balance (profile=${profile}, scope=${scope})…`);
  const result = await runSoundPageEval({
    existingUrl, port,
    waitFn: () => Boolean(window.__trioevoAudio?.runAutoBalance),
    evalArg: { profileId: profile, runScope: scope, rawBaseline },
    evalFn: async ({ profileId, runScope, rawBaseline: useRaw }) => {
      const api = window.__trioevoAudio;
      let baseConfig = api.FACTORY_AUDIO_CONFIG;
      if (useRaw) {
        baseConfig = JSON.parse(JSON.stringify(api.FACTORY_AUDIO_CONFIG));
        baseConfig.musicBalance = { pocketHz: 2900, pocketQ: 1.0, pocketGainDb: 0, chipLeadLpfHz: 18000, chipLeadTame: 0, leadStackDuck: 0 };
        Object.assign(baseConfig.buses, { musicBusGain: 0.32, sfxBusGain: 0.6, sfxTierGains: { S: 1.0, A: 0.89, B: 0.56, C: 0.4 } });
        Object.values(baseConfig.musicLayers.layers).forEach((l) => { l.gain = 1; });
        const legacyLeads = { title: 0.42, story: 0.4, camp: 0.44, map: 0.45, meadow: 0.5, woods: 0.45, canyon: 0.5, peaks: 0.35, summit: 0.5, boss: 0.5 };
        for (const [k, v] of Object.entries(legacyLeads)) if (baseConfig.arrangements[k]) baseConfig.arrangements[k].leadVol = v;
        Object.values(baseConfig.weapons).forEach((w) => { w.gain = 1; });
      }
      return await api.runAutoBalance({ profile: profileId, scope: runScope, baseConfig });
    },
  });

  if (!result.ok) { console.error('Auto-Balance failed:', result.error); process.exitCode = 1; return; }
  console.log(`\n${'='.repeat(80)}\n${result.summaryText}\n${'='.repeat(80)}`);

  console.log(`\n[1] WORLD LEAD CALIBRATION (10 ARRANGEMENTS)\n${pad('World', 10)} ${pad('Before LUFS', 12)} ${pad('Eff LUFS', 10)} ${pad('After Est', 10)} ${pad('leadVol', 16)} Delta`);
  for (const w of result.worlds) console.log(`${pad(w.world, 10)} ${pad(w.beforeLufs.toFixed(2), 12)} ${pad(w.beforeEffectiveLufs.toFixed(2), 10)} ${pad(w.afterEstimatedLufs.toFixed(2), 10)} ${pad(`${w.beforeLeadVol.toFixed(3)} -> ${w.afterLeadVol.toFixed(3)}`, 16)} ${fmt(w.deltaDb)} dB`);

  console.log(`\n[2] MUSIC STEM CALIBRATION (10 STEMS)\n${pad('Stem', 16)} ${pad('Before LUFS', 12)} ${pad('Eff LUFS', 10)} ${pad('Target', 8)} ${pad('Gain', 16)} Delta`);
  for (const s of result.stems) console.log(`${pad(s.stem, 16)} ${pad(s.beforeLufs.toFixed(2), 12)} ${pad(s.beforeEffectiveLufs.toFixed(2), 10)} ${pad(s.targetLufs.toFixed(1), 8)} ${pad(`${s.beforeGain.toFixed(3)} -> ${s.afterGain.toFixed(3)}`, 16)} ${fmt(s.deltaDb)} dB`);

  console.log('\n[3] SFX PRIORITY TIERS');
  for (const t of result.tiers) console.log(`Tier ${t.tier}: ${t.beforeLufs.toFixed(2)} LUFS (target ${t.targetLufs.toFixed(1)}) · gain ${t.beforeGain.toFixed(3)} -> ${t.afterGain.toFixed(3)} (${fmt(t.deltaDb)} dB)`);

  if (result.weapons.length) {
    const sorted = [...result.weapons].sort((a, b) => a.deltaDb - b.deltaDb);
    console.log(`\n[4] ARMORY WEAPONS (${result.weapons.length} measured)`);
    for (const [hdr, list] of [['  Loudest trimmed down:', sorted.slice(0, 6)], ['  Quietest lifted up:', sorted.slice(-6).reverse()]]) {
      console.log(hdr);
      for (const w of list) console.log(`    ${pad(w.weaponId, 20)} eff ${w.beforeEffectiveLufs.toFixed(1)} LUFS · gain ${w.beforeGain.toFixed(2)} -> ${w.afterGain.toFixed(2)} (${fmt(w.deltaDb)} dB)`);
    }
  }
  if (outPath) { fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n', 'utf8'); console.log(`\nSaved full calibration result & balanced AudioConfig to ${outPath}`); }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
