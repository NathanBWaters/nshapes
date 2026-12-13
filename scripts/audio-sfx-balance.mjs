#!/usr/bin/env node
/**
 * Real-Web-Audio K-Weighted ITU-R BS.1770-4 SFX Loudness Calibration CLI.
 * Usage: node scripts/audio-sfx-balance.mjs --mode audit|solve [--out file.json] [--print-ts] [--url URL]
 */
import fs from 'node:fs';
import { argVal, pad, runSoundPageEval } from './audio-autobalance.mjs';

const args = process.argv.slice(2);
const argNum = (flag) => { const r = argVal(args, flag, null); const n = r === null ? NaN : Number(r); return Number.isFinite(n) ? n : undefined; };

const mode = argVal(args, '--mode', 'audit') === 'solve' ? 'solve' : 'audit';
const includeRiffs = !args.includes('--no-riffs');
const printTs = args.includes('--print-ts');
const outPath = argVal(args, '--out', null);
const existingUrl = argVal(args, '--url', null);
const port = Number(argVal(args, '--port', '8093'));

const targetOverrides = {};
const weaponTarget = argNum('--weapon-target');
if (weaponTarget !== undefined) targetOverrides.weaponClassicLufs = weaponTarget;
const tierOverrides = Object.fromEntries(
  [['S', '--tier-s'], ['A', '--tier-a'], ['B', '--tier-b'], ['C', '--tier-c']]
    .map(([k, f]) => [k, argNum(f)])
    .filter(([, v]) => v !== undefined)
);
if (Object.keys(tierOverrides).length) targetOverrides.cueTierLufs = tierOverrides;

const fmt1 = (v) => (v >= 0 ? `+${v.toFixed(1)}` : v.toFixed(1));

async function main() {
  console.log(`Running ITU-R BS.1770-4 SFX Loudness Pass (mode=${mode}, riffs=${includeRiffs})…`);
  const result = await runSoundPageEval({
    existingUrl, port, logConsoleErrors: true,
    waitFn: () => Boolean(window.__nshapesSfxBalance?.runSfxLoudnessBalance),
    evalArg: { runMode: mode, runRiffs: includeRiffs, targets: targetOverrides },
    evalFn: async ({ runMode, runRiffs, targets }) =>
      await window.__nshapesSfxBalance.runSfxLoudnessBalance({ mode: runMode, includeRiffs: runRiffs, targets }),
  });

  if (!result.ok) { console.error('SFX Loudness Balance failed:', result.error); process.exitCode = 1; return; }
  console.log(`\n${'='.repeat(92)}\nSFX LOUDNESS PASS — MODE: ${result.mode.toUpperCase()} (ITU-R BS.1770-4 Stereo)\n${'='.repeat(92)}`);

  console.log(`\n[1] SONG BATTLE BEDS (6 SOUNDTRACKS)\n${pad('Song', 22)} ${pad('Bed LUFS', 10)} ${pad('Bed Eff', 10)} ${pad('Battle+Wpn', 12)} ${pad('Harsh', 8)} Peak`);
  for (const s of result.songBeds) {
    console.log(`${pad(s.songId, 22)} ${pad(s.bedOnly.lufs.toFixed(2), 10)} ${pad(s.bedOnly.effectiveLufs.toFixed(2), 10)} ${pad(s.battleWithWeapons.lufs.toFixed(2), 12)} ${pad(s.battleWithWeapons.harshnessDb.toFixed(1), 8)} ${s.battleWithWeapons.peakDb.toFixed(2)} dBFS`);
  }

  const tag = result.mode === 'audit' ? 'CURRENT' : 'BEFORE';
  const printTiers = (label, stats) => {
    console.log(`  ${label}:\n  ${pad('Tier', 6)} ${pad('Cnt', 5)} ${pad('Target', 8)} ${pad('Min', 9)} ${pad('Mean', 9)} ${pad('Max', 9)} ${pad('Spread', 9)} ${pad('MaxHarsh', 9)} MaxPeak`);
    for (const t of stats) console.log(`  ${pad(t.tier, 6)} ${pad(t.count, 5)} ${pad(t.targetLufs.toFixed(1), 8)} ${pad(t.minEffLufs.toFixed(2), 9)} ${pad(t.meanEffLufs.toFixed(2), 9)} ${pad(t.maxEffLufs.toFixed(2), 9)} ${pad(t.spreadDb.toFixed(2) + ' dB', 9)} ${pad(t.maxHarshnessDb.toFixed(1) + ' dB', 9)} ${t.maxPeakDb.toFixed(2)} dBFS`);
  };
  console.log('\n[2] COMBAT EVENT CUES BY TIER (82 CUES)');
  printTiers(`${tag} — Classic`, result.beforeCueTierStatsClassic);
  printTiers(`${tag} — Synthwave (Cloudline Drift)`, result.beforeCueTierStatsSynthwave);
  if (result.afterCueTierStatsClassic) printTiers('AFTER   — Classic', result.afterCueTierStatsClassic);
  if (result.afterCueTierStatsSynthwave) printTiers('AFTER   — Synthwave (Cloudline Drift)', result.afterCueTierStatsSynthwave);

  const printWeapons = (label, stats) => {
    console.log(`  ${label}:\n  ${pad('Song', 22)} ${pad('Lv', 4)} ${pad('Min', 9)} ${pad('Mean', 9)} ${pad('Max', 9)} ${pad('Spread', 9)} ${pad('MaxHarsh', 9)} MaxPeak`);
    for (const w of stats) console.log(`  ${pad(w.songId, 22)} ${pad(w.level, 4)} ${pad(w.minEffLufs.toFixed(2), 9)} ${pad(w.meanEffLufs.toFixed(2), 9)} ${pad(w.maxEffLufs.toFixed(2), 9)} ${pad(w.spreadDb.toFixed(2) + ' dB', 9)} ${pad(w.maxHarshnessDb.toFixed(1) + ' dB', 9)} ${w.maxPeakDb.toFixed(2)} dBFS`);
  };
  console.log('\n[3] ARMORY WEAPON STINGS ACROSS ALL 6 SONGS (60 WEAPONS)');
  printWeapons(tag, result.beforeWeaponSongStats);
  if (result.afterWeaponSongStats) printWeapons('AFTER', result.afterWeaponSongStats);
  const railClamped = result.weapons.filter((w) => w.beforeGain <= 0.301 || w.beforeGain >= 1.949).length;
  console.log(`  Weapon gains hitting [0.30, 1.95] rails: ${railClamped}/${result.weapons.length}`);

  console.log('\n[4] MULTI-VARIANT CUE & PAYOUT AUDITS');
  for (const v of result.variantAudits) console.log(`  ${pad(v.label, 18)} Classic eff ${v.classic.effectiveLufs.toFixed(2)} (pk ${v.classic.peakDb.toFixed(2)}) | Synth eff ${v.synthwave.effectiveLufs.toFixed(2)} (pk ${v.synthwave.peakDb.toFixed(2)})`);

  console.log('\n[5] 8-WEAPON HYPER-CASCADE CRESCENDO (44.1 kHz STEREO, TARGET PEAK < -0.8 dBFS)');
  const printHyper = (label, list) => {
    console.log(`  ${label}:`);
    for (const h of list) console.log(`  ${pad(h.songId, 22)} LUFS ${h.metrics.lufs.toFixed(2)} · Eff ${h.metrics.effectiveLufs.toFixed(2)} · Harsh ${h.metrics.harshnessDb.toFixed(1)} dB · Peak ${h.metrics.peakDb.toFixed(2)} dBFS · Crest ${h.metrics.crestDb.toFixed(1)} dB [${h.clipped ? 'CLIP!' : 'OK'}]`);
  };
  printHyper(tag, result.hyperCascadeBefore);
  if (result.hyperCascadeAfter) printHyper('AFTER', result.hyperCascadeAfter);

  if (mode === 'solve') {
    const sorted = [...result.cues].sort((a, b) => a.deltaDb - b.deltaDb);
    for (const [hdr, list] of [['\n  Top Cue Trims (Loudest Cut):', sorted.slice(0, 8)], ['  Top Cue Lifts (Quietest Boost):', sorted.slice(-8).reverse()]]) {
      console.log(hdr);
      for (const c of list) console.log(`    ${pad(c.cue, 18)} [T${c.tier}] eff ${c.combinedEffectiveLufs.toFixed(1)} -> tgt ${c.targetLufs.toFixed(1)} · gain ${c.beforeGain.toFixed(2)} -> ${c.afterGain.toFixed(2)} (${fmt1(c.deltaDb)} dB)`);
    }
  }
  if (printTs) {
    console.log('\n// ─── Paste-ready CUE_CALIBRATED_GAINS ───\n' + JSON.stringify(result.calibratedCueGains, null, 2));
    console.log('\n// ─── Paste-ready WEAPON_CALIBRATED_GAINS ───\n' + JSON.stringify(result.calibratedWeaponGains, null, 2));
  }
  if (outPath) { fs.writeFileSync(outPath, JSON.stringify(result, null, 2) + '\n', 'utf8'); console.log(`\nSaved full SFX loudness balance JSON to ${outPath}`); }
}

main().catch((err) => { console.error(err); process.exit(1); });
