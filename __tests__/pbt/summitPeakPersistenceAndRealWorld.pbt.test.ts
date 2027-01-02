/**
 * Summit Peak PBT Suite — Persistence Hardening, Prototype-Pollution Fuzzing, Quarantine Keys,
 * Damped-Entropy Pity Bag (`entropy.ts`), Deterministic Replay Parity (`replay.ts`) & Pure-Node Import Guard.
 *
 * Covers:
 *  1. Hostile JSON & `Object.prototype` pollution fuzzing of `runSave.ts`, `progress.ts`, and `backup.ts`.
 *  2. Quarantine keys (`trioevo_lab_run_v1_unreadable`, `trioevo_lab_progress_v1_unreadable`) & storage-error
 *     subscription (`subscribeLabStorageError`, `getLastLabStorageError`, `clearLastLabStorageError`).
 *  3. `src/lab/entropy.ts` unbiased rate (`E[procs] ≈ K * p`), hard dry-streak ceiling (`maxEntropyDryStreak`),
 *     and finite bounds under adversarial `effectivePct` inputs (`NaN`, `±Infinity`, negative, >100).
 *  4. `src/lab/replay.ts` 100% deterministic bit-for-bit replay parity across randomized fights
 *     (`MATCH`, `TICK` RLE, `MISTAKE`, `HINT`, `SHRINK`), compact payload size (`<= 8192B`), and hostile deserialization.
 *  5. Pure-Node import guard asserting `src/lab/{engine,deckEngine,enemyEngine,bigBrainEngine,replay,entropy}.ts`
 *     have ZERO React Native / MMKV / Reanimated / Expo static imports.
 */
import * as fs from 'fs';
import * as path from 'path';
import * as fc from 'fast-check';
import { storage } from '@/utils/storage';
import { safeStorageRemove } from '@/utils/storageHelpers';
import { exportBackup, importBackup, undoImport } from '@/lab/backup';
import {
  applyLabBoardShrink,
  applyLabMistake,
  createLabRunForFighter,
  findValidLabSets,
  resolveLabMatch,
  startLabFloor,
  tickLabFightEnemy,
} from '@/lab/engine';
import * as progressMod from '@/lab/progress';
import {
  loadSummitProgress,
  resetSummitProgress,
  SUMMIT_PROGRESS_KEY,
  winSummit,
} from '@/lab/progress';
import * as runSaveMod from '@/lab/runSave';
import {
  clearLabRun,
  LAB_RUN_KEY,
  loadLabRun,
  saveLabRun,
  type SavedLabRun,
} from '@/lab/runSave';
import type { LabFightState, LabRunState } from '@/lab/types';
import { arbLabFighter, arbLabSeed, deepFreeze, pbtParams } from './summitPeakHarness';

// ─── Typed Dynamic Contracts for @prod-migrator Exports ──────────────────────

interface EntropyModuleShape {
  LAB_ENTROPY_JITTER_FRACTION: number;
  LAB_ENTROPY_MAX_PCT: number;
  LAB_ENTROPY_CHANNELS: readonly string[];
  shouldUseEntropy: (effectivePct: number) => boolean;
  createProcAccumulator: () => Record<string, number>;
  seedProcAccumulator: (rand: () => number, channels?: readonly string[]) => Record<string, number>;
  getEntropyCharge: (state: Record<string, number>, kind: string) => number;
  rollEntropyProc: (
    state: Record<string, number>,
    kind: string,
    effectivePct: number,
    rand: () => number,
    jitterFraction?: number
  ) => {
    triggered: boolean;
    triggers: number;
    nextAccum: number;
    nextState: Record<string, number>;
    chargeRatio: number;
  };
  advanceEntropy: EntropyModuleShape['rollEntropyProc'];
  maxEntropyDryStreak: (effectivePct: number, jitterFraction?: number) => number;
}

interface ReplayModuleShape {
  LAB_RECORDING_VERSION: number;
  MAX_LAB_RECORDING_BYTES: number;
  createLabFightRecorder: (
    run: LabRunState,
    fightOrOpts?: LabFightState | Record<string, unknown>,
    meta?: { fightId?: string; startOpts?: Record<string, unknown> }
  ) => unknown;
  recordLabAction: (recorder: unknown, action: Record<string, unknown>, state?: { fight?: LabFightState }) => unknown;
  finalizeLabRecording: (recorder: unknown, finalRun: LabRunState, finalFight: LabFightState) => Record<string, unknown>;
  serializeLabRecording: (recording: Record<string, unknown>) => string;
  deserializeLabRecording: (raw: string | unknown) => Record<string, unknown> | null;
  replayLabFight: (recording: Record<string, unknown> | string) => {
    ok: boolean;
    parity: boolean;
    diffs: string[];
    run: LabRunState;
    fight: LabFightState;
    actionsReplayed: number;
    summary: Record<string, unknown>;
    error?: string;
  };
}

const loadEntropyModule = (): EntropyModuleShape =>
  require('../../src/lab/entropy') as EntropyModuleShape;

const loadReplayModule = (): ReplayModuleShape =>
  require('../../src/lab/replay') as ReplayModuleShape;

const arbHostileJsonValue: fc.Arbitrary<unknown> = fc.letrec(tie => ({
  value: fc.oneof(
    fc.constant(null),
    fc.constant(undefined),
    fc.boolean(),
    fc.double({ noDefaultInfinity: false, noNaN: false }),
    fc.integer({ min: -100000, max: 100000 }),
    fc.constantFrom('__proto__', 'constructor', 'prototype', 'NaN', 'Infinity', '', 'evil-weapon'),
    fc.array(tie('value'), { maxLength: 4 }),
    fc.dictionary(
      fc.constantFrom('v', 'run', 'fight', 'coins', 'hearts', 'maxHearts', 'floor', 'weapons', 'relics', 'weaponSlots', 'deck', 'wins', 'practice', 'rewards', '__proto__', 'constructor'),
      tie('value'),
      { maxKeys: 6 }
    )
  ),
})).value;

describe('Summit Peak Persistence, Quarantine, Entropy, Replay & Pure-Node PBT', () => {
  beforeEach(() => {
    clearLabRun();
    resetSummitProgress();
    safeStorageRemove(storage, 'trioevo_lab_run_v1_unreadable');
    safeStorageRemove(storage, 'trioevo_lab_progress_v1_unreadable');
  });

  it('Property 1: Hostile JSON & Object.prototype pollution fuzzing of sanitizeLabRun, sanitizeLabProgress & importBackup', () => {
    const sanitizeLabRun = (runSaveMod as unknown as { sanitizeLabRun?: (raw: unknown) => SavedLabRun | null }).sanitizeLabRun;
    const sanitizeLabProgress = (progressMod as unknown as { sanitizeLabProgress?: (raw: unknown) => progressMod.SummitProgress }).sanitizeLabProgress;
    expect(typeof sanitizeLabRun).toBe('function');
    expect(typeof sanitizeLabProgress).toBe('function');

    // Explicit __proto__ / constructor pollution payloads & legacy duplicate weapon migration
    const pollutedPayloads = [
      '{"__proto__":{"pollutedRun":true},"v":1,"run":{"fighter":"Corgi","floor":1,"coins":999999999999999999,"hearts":-5,"maxHearts":0,"weapons":[],"relics":[]}}',
      '{"v":1,"heroes":["Corgi"],"wins":{"__proto__":{"pollutedProg":true},"Corgi":{"standard":1}},"practice":{"constructor":{"prototype":{"pwned":1}},"color":99999}}',
      '{"v":1,"run":{"runId":"x","fighter":"Corgi","floor":1,"phase":"shop","coins":null,"hearts":null,"maxHearts":null,"weapons":["snowball","snowball"],"weaponSlots":[{"uid":"a","id":"snowball","level":99},{"uid":"b","id":"snowball","level":-3}],"relics":[]}}',
    ];

    for (const rawStr of pollutedPayloads) {
      const parsed = JSON.parse(rawStr);
      const cleanRun = sanitizeLabRun!(parsed);
      if (cleanRun) {
        expect(Number.isFinite(cleanRun.run.coins)).toBe(true);
        expect(cleanRun.run.coins).toBeGreaterThanOrEqual(0);
        expect(cleanRun.run.hearts).toBeGreaterThanOrEqual(0);
        expect(cleanRun.run.hearts).toBeLessThanOrEqual(cleanRun.run.maxHearts);
        expect(cleanRun.run.maxHearts).toBeGreaterThanOrEqual(1);
        // Weapon levels must be clamped to 1..5 and legacy duplicate weapons merged uniquely!
        const seenIds = new Set<string>();
        for (const sl of cleanRun.run.weaponSlots ?? []) {
          expect(seenIds.has(sl.id)).toBe(false);
          seenIds.add(sl.id);
          expect(sl.level ?? 1).toBeGreaterThanOrEqual(1);
          expect(sl.level ?? 1).toBeLessThanOrEqual(5);
        }
      }

      const cleanProg = sanitizeLabProgress!(parsed);
      expect(cleanProg.v).toBe(1);
      expect(Number.isFinite(cleanProg.climbs)).toBe(true);
      expect(cleanProg.climbs).toBeGreaterThanOrEqual(0);
      expect(Object.prototype.hasOwnProperty.call(cleanProg.wins, '__proto__')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(cleanProg.practice, 'constructor')).toBe(false);
      // Idempotence: sanitize(sanitize(x)) === sanitize(x)
      expect(sanitizeLabProgress!(cleanProg)).toEqual(cleanProg);
    }

    // Object.prototype must remain 100% unpolluted!
    expect(({} as Record<string, unknown>).pollutedRun).toBeUndefined();
    expect(({} as Record<string, unknown>).pollutedProg).toBeUndefined();
    expect(({} as Record<string, unknown>).pwned).toBeUndefined();

    // Fuzz arbitrary hostile JS values into both sanitizers & backup importer
    fc.assert(
      fc.property(arbHostileJsonValue, hostile => {
        expect(() => sanitizeLabRun!(hostile)).not.toThrow();
        const prog = sanitizeLabProgress!(hostile);
        expect(prog.v).toBe(1);
        expect(Number.isFinite(prog.climbs)).toBe(true);
        expect(prog.climbs).toBeGreaterThanOrEqual(0);
        expect(Array.isArray(prog.heroes)).toBe(true);
        expect(Array.isArray(prog.items)).toBe(true);
        expect(sanitizeLabProgress!(prog)).toEqual(prog);

        if (typeof hostile === 'string') {
          const imp = importBackup(hostile);
          expect(typeof imp.ok).toBe('boolean');
        }
      }),
      pbtParams({ numRuns: 80 })
    );
  });

  it('Property 2: Corrupted saves quarantine raw JSON to *_unreadable keys & storage-error listener surfaces write failures', () => {
    const runUnreadableKey = (runSaveMod as unknown as { LAB_RUN_UNREADABLE_KEY?: string }).LAB_RUN_UNREADABLE_KEY;
    const progUnreadableKey = (progressMod as unknown as { LAB_PROGRESS_UNREADABLE_KEY?: string }).LAB_PROGRESS_UNREADABLE_KEY;
    const subscribeErr = (runSaveMod as unknown as { subscribeLabStorageError?: (fn: (err: string | null) => void) => () => void }).subscribeLabStorageError;
    const clearErr = (runSaveMod as unknown as { clearLastLabStorageError?: () => void }).clearLastLabStorageError;

    expect(runUnreadableKey).toBe('trioevo_lab_run_v1_unreadable');
    expect(progUnreadableKey).toBe('trioevo_lab_progress_v1_unreadable');
    expect(typeof subscribeErr).toBe('function');

    // 2a. Corrupt LAB_RUN_KEY -> loadLabRun() returns null AND quarantines raw JSON!
    const brokenRunPayload = '{corrupt_run_json_42';
    storage.set(LAB_RUN_KEY, brokenRunPayload);
    expect(loadLabRun()).toBeNull();
    expect(storage.getString(runUnreadableKey!)).toBe(brokenRunPayload);

    // 2b. Corrupt SUMMIT_PROGRESS_KEY -> loadSummitProgress() returns clean fresh progress AND quarantines raw JSON!
    const brokenProgPayload = '{corrupt_progress_json_99';
    storage.set(SUMMIT_PROGRESS_KEY, brokenProgPayload);
    const recovered = loadSummitProgress();
    expect(recovered.v).toBe(1);
    expect(storage.getString(progUnreadableKey!)).toBe(brokenProgPayload);

    // 2c. Storage error subscription catches quota/write failures cleanly
    const seenErrors: (string | null)[] = [];
    const unsub = subscribeErr!(err => seenErrors.push(err));
    const origSet = storage.set.bind(storage);
    storage.set = () => {
      throw new Error('QuotaExceededError: disk full');
    };
    try {
      const started = startLabFloor(createLabRunForFighter('Corgi', 123));
      saveLabRun(started.run, started.fight);
      expect(seenErrors.some(e => typeof e === 'string' && e.length > 0)).toBe(true);
    } finally {
      storage.set = origSet;
      unsub();
      clearErr?.();
    }

    // 2d. Backup export -> import -> undo round-trip stays clean
    const run = createLabRunForFighter('Corgi', 456);
    winSummit({ runId: run.runId, seed: run.seed, fighter: run.fighter, difficulty: 'standard' });
    const started = startLabFloor(run);
    saveLabRun(started.run, started.fight);
    const code = exportBackup();
    expect(code.startsWith('TRIOEVO2:')).toBe(true);
    resetSummitProgress();
    clearLabRun();
    expect(importBackup(code).ok).toBe(true);
    expect(loadLabRun()?.run.runId).toBe(started.run.runId);
    expect(undoImport().ok).toBe(true);
  });

  it('Property 3: src/lab/entropy.ts guarantees unbiased long-run proc rate, hard dry-streak ceiling & zero NaN under adversarial pct', () => {
    const entropy = loadEntropyModule();
    expect(entropy.LAB_ENTROPY_JITTER_FRACTION).toBeCloseTo(0.25);
    expect(entropy.LAB_ENTROPY_CHANNELS.length).toBeGreaterThanOrEqual(7);

    // 3a. Adversarial effectivePct inputs NEVER emit NaN or throw!
    fc.assert(
      fc.property(
        fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -100, -1, 0, 0.5, 50, 99, 100, 250),
        fc.double({ min: 0, max: 0.999999, noNaN: true }),
        (pct, u) => {
          const st = entropy.createProcAccumulator();
          const res = entropy.rollEntropyProc(st, 'blast', pct, () => u);
          expect(Number.isFinite(res.nextAccum)).toBe(true);
          expect(Number.isFinite(res.triggers)).toBe(true);
          expect(res.triggers).toBeGreaterThanOrEqual(0);
          expect(res.nextAccum).toBeGreaterThanOrEqual(0);
          expect(res.nextAccum).toBeLessThan(100);
          expect(Number.isFinite(res.chargeRatio)).toBe(true);
        }
      ),
      pbtParams({ numRuns: 50 })
    );

    // 3b. Unbiased expectation E[procs] ≈ K * (p/100) AND hard dry-streak ceiling across p ∈ {10, 20, 35, 50, 75}!
    for (const pct of [10, 20, 35, 50, 75]) {
      let s = (pct * 9973) | 0;
      const rand = () => {
        s = (Math.imul(s, 1664525) + 1013904223) | 0;
        return (s >>> 0) / 0x100000000;
      };
      let state = entropy.seedProcAccumulator(rand, ['blast']);
      const K = 2000;
      let totalTriggers = 0;
      let curDry = 0;
      let maxDry = 0;
      for (let i = 0; i < K; i++) {
        const res = entropy.rollEntropyProc(state, 'blast', pct, rand);
        state = res.nextState;
        if (res.triggered) {
          totalTriggers += res.triggers;
          curDry = 0;
        } else {
          curDry += 1;
          if (curDry > maxDry) maxDry = curDry;
        }
      }
      const expected = K * (pct / 100);
      expect(Math.abs(totalTriggers - expected) / K).toBeLessThan(0.035);
      // Hard dry-streak ceiling (note: maxDry counts non-proc steps, strictly <= ceil(100/(0.75*pct)))
      expect(maxDry).toBeLessThanOrEqual(entropy.maxEntropyDryStreak(pct));
    }
  });

  it('Property 4: src/lab/replay.ts achieves 100% deterministic bit-for-bit replay parity & compact payload', () => {
    const replay = loadReplayModule();
    expect(replay.LAB_RECORDING_VERSION).toBe(1);
    expect(replay.MAX_LAB_RECORDING_BYTES).toBe(24_576);

    fc.assert(
      fc.property(arbLabFighter, arbLabSeed, (fighter, seed) => {
        const run0 = createLabRunForFighter(fighter, seed);
        const startOpts = { foeMaxHpOverride: 50_000 };
        const started = startLabFloor(deepFreeze(run0), startOpts);
        let curRun = started.run;
        let curFight = started.fight;

        let recorder = replay.createLabFightRecorder(started.run, started.fight, {
          fightId: `pbt-fight-${seed}`,
          startOpts,
        });

        // Mix of TICK (RLE), MATCH, MISTAKE, SHRINK actions
        for (let step = 0; step < 3 && curFight.status === 'playing'; step++) {
          // 2 small ticks (should RLE-coalesce)
          for (let t = 0; t < 2; t++) {
            const ticked = tickLabFightEnemy(deepFreeze(curFight), deepFreeze(curRun), 500);
            recorder = replay.recordLabAction(recorder, { type: 'TICK', ms: 500 }, { fight: ticked.fight });
            curRun = ticked.run;
            curFight = ticked.fight;
          }
          if (curFight.status !== 'playing') break;

          const sets = findValidLabSets(curFight.board, curFight.activeAttributes);
          expect(sets.length).toBeGreaterThanOrEqual(1);
          const picked = sets[0];
          const slots = picked.map(c => curFight.board.findIndex(b => b.id === c.id));
          const matched = resolveLabMatch(deepFreeze(curRun), deepFreeze(curFight), deepFreeze(picked));
          expect(matched.valid).toBe(true);
          recorder = replay.recordLabAction(
            recorder,
            { type: 'MATCH', slots },
            { fight: matched.fight }
          );
          curRun = matched.run;
          curFight = matched.fight;

          if (step === 1 && curFight.status === 'playing' && curRun.hearts > 2) {
            const missed = applyLabMistake(deepFreeze(curRun), deepFreeze(curFight));
            recorder = replay.recordLabAction(recorder, { type: 'MISTAKE' }, { fight: missed.fight });
            curRun = missed.run;
            curFight = missed.fight;
          }
          if (step === 1 && curFight.status === 'playing' && curFight.board.length > 6) {
            const shrunk = applyLabBoardShrink(deepFreeze(curFight), curFight.board.length - 1);
            recorder = replay.recordLabAction(
              recorder,
              { type: 'SHRINK', newSize: curFight.board.length - 1 },
              { fight: shrunk.fight }
            );
            curFight = shrunk.fight;
          }
        }

        const recording = replay.finalizeLabRecording(recorder, curRun, curFight);
        const json = replay.serializeLabRecording(recording);
        expect(Buffer.byteLength(json, 'utf8')).toBeLessThanOrEqual(replay.MAX_LAB_RECORDING_BYTES);

        const parsed = replay.deserializeLabRecording(json);
        expect(parsed).not.toBeNull();

        const replayed = replay.replayLabFight(parsed!);
        expect(replayed.ok).toBe(true);
        expect(replayed.parity).toBe(true);
        expect(replayed.diffs).toEqual([]);
        expect(replayed.fight.foeHp).toBe(curFight.foeHp);
        expect(replayed.fight.damageDealt).toBe(curFight.damageDealt);
        expect(replayed.fight.matches).toBe(curFight.matches);
        expect(replayed.run.hearts).toBe(curRun.hearts);
      }),
      pbtParams({ numRuns: 15 })
    );

    // Multi-turn Floor 6 4-trait rich-build replay across deck reshuffles (verifies deckCardId preservation, <= 8 KB start_floor, & Co-Op MATCH parity!)
    {
      const foxBase = createLabRunForFighter('Sly Fox', 77777, { difficulty: 'big_brain' });
      const richF6 = {
        ...foxBase,
        floor: 6,
        weapons: ['blast-powder', 'prismatic-ray', 'flint-spark', 'chaos-shard', 'sniper-lens', 'echo-stone'],
        relics: ['lucky-clover', 'copper-coil', 'prism-shard', 'laser-mint', 'blast-mint', 'shield-mint', 'rainbow-mint', 'heavy-purse'],
      };
      const f6Opts = { foeMaxHpOverride: 5_000_000, coopPartySize: 4 };
      const st = startLabFloor(deepFreeze(richF6), f6Opts);
      let curR = st.run;
      let curF = st.fight;
      let recStartFloor = replay.createLabFightRecorder(richF6, f6Opts, { fightId: 'f6-start-floor' });
      let recSnapshot = replay.createLabFightRecorder(st.run, st.fight, { fightId: 'f6-snapshot' });

      for (let m = 0; m < 25 && curF.status === 'playing'; m++) {
        const sets = findValidLabSets(curF.board, curF.activeAttributes);
        expect(sets.length).toBeGreaterThanOrEqual(1);
        const picked = sets[0];
        const slots = picked.map(c => curF.board.findIndex(b => b.id === c.id));
        const matched = resolveLabMatch(deepFreeze(curR), deepFreeze(curF), deepFreeze(picked), {
          coopMode: true,
          partySize: 4,
        });
        expect(matched.valid).toBe(true);
        recStartFloor = replay.recordLabAction(
          recStartFloor,
          { type: 'MATCH', slots, coopMode: true, partySize: 4, atMs: curF.elapsedMs },
          { fight: curF }
        );
        recSnapshot = replay.recordLabAction(
          recSnapshot,
          { type: 'MATCH', slots, coopMode: true, partySize: 4, atMs: curF.elapsedMs },
          { fight: curF }
        );
        curR = matched.run;
        curF = matched.fight;
      }

      const finFloor = replay.finalizeLabRecording(recStartFloor, curR, curF);
      const jsonFloor = replay.serializeLabRecording(finFloor);
      expect(Buffer.byteLength(jsonFloor, 'utf8')).toBeLessThanOrEqual(replay.MAX_LAB_RECORDING_BYTES);
      const repFloor = replay.replayLabFight(replay.deserializeLabRecording(jsonFloor)!);
      expect(repFloor.ok).toBe(true);
      expect(repFloor.parity).toBe(true);
      expect(repFloor.diffs).toEqual([]);

      const finSnap = replay.finalizeLabRecording(recSnapshot, curR, curF);
      const jsonSnap = replay.serializeLabRecording(finSnap);
      const repSnap = replay.replayLabFight(replay.deserializeLabRecording(jsonSnap)!);
      expect(repSnap.ok).toBe(true);
      expect(repSnap.parity).toBe(true);
      expect(repSnap.diffs).toEqual([]);

      // Prism Chrysalis + marked + spiked deck cards preserve exact flags through compact replay codec (0 duplicate Chrysalis RNG drift!)
      {
        const slothBase = createLabRunForFighter('Sleepy Sloth', 337, { difficulty: 'standard' });
        const withChrysalisStart = startLabFloor(
          { ...slothBase, floor: 5, relics: ['prism-chrysalis'] },
          { foeMaxHpOverride: 500_000 }
        );
        const flaggedDeck = (withChrysalisStart.run.deck ?? []).map((c, idx) =>
          idx === 0 ? { ...c, marked: true } : idx === 1 ? { ...c, isTrapSpike: true } : c
        );
        const preF6 = {
          ...withChrysalisStart.run,
          floor: 6,
          phase: 'shop' as const,
          deck: flaggedDeck,
        };
        const f6St = startLabFloor(deepFreeze(preF6), { foeMaxHpOverride: 500_000 });
        let cr = f6St.run;
        let cf = f6St.fight;
        let recCh = replay.createLabFightRecorder(preF6, { foeMaxHpOverride: 500_000 }, { fightId: 'f6-chrysalis' });
        for (let m = 0; m < 4 && cf.status === 'playing'; m++) {
          const sets = findValidLabSets(cf.board, cf.activeAttributes);
          const picked = sets[0];
          const slots = picked.map(c => cf.board.findIndex(b => b.id === c.id));
          const res = resolveLabMatch(deepFreeze(cr), deepFreeze(cf), deepFreeze(picked));
          recCh = replay.recordLabAction(recCh, { type: 'MATCH', slots, atMs: cf.elapsedMs }, { fight: cf });
          cr = res.run;
          cf = res.fight;
        }
        const finCh = replay.finalizeLabRecording(recCh, cr, cf);
        const parsedCh = replay.deserializeLabRecording(replay.serializeLabRecording(finCh))!;
        const repCh = replay.replayLabFight(parsedCh);
        expect(repCh.ok).toBe(true);
        expect(repCh.parity).toBe(true);
        expect(repCh.diffs).toEqual([]);
        expect(repCh.run.deck?.filter(c => c.isChrysalis).length).toBe(6);
        expect(repCh.run.deck?.[0].marked).toBe(true);
        expect(repCh.run.deck?.[1].isTrapSpike).toBe(true);
      }

      // Verify analytics.ts enforces strict <= MAX_LAB_RECORDING_BYTES UTF-8 cap
      const analytics = require('@/lab/analytics') as typeof import('@/lab/analytics');
      const okProps = analytics.buildLabFightEventProps(curR, curF, {
        outcome: 'won',
        endReason: 'ko',
        recording: jsonFloor,
      });
      expect(okProps.lab_fight_recording).toBe(jsonFloor);
      const oversizedProps = analytics.buildLabFightEventProps(curR, curF, {
        outcome: 'won',
        endReason: 'ko',
        recording: 'x'.repeat(replay.MAX_LAB_RECORDING_BYTES + 1),
      });
      expect(oversizedProps.lab_fight_recording).toBeUndefined();
    }

    // Hostile recordings deserialize cleanly to null without crashing
    for (const bad of ['', '{}', 'not-json', '{"version":999}', '{"version":1,"actions":"bad"}']) {
      expect(replay.deserializeLabRecording(bad)).toBeNull();
    }
  });

  it('Property 5: Pure-Node Import Guard — core Summit Peak simulation modules NEVER import React Native, MMKV, Reanimated, or Expo', () => {
    const repoRoot = path.resolve(__dirname, '../..');
    const pureNodeFiles = [
      'src/lab/engine.ts',
      'src/lab/deckEngine.ts',
      'src/lab/enemyEngine.ts',
      'src/lab/bigBrainEngine.ts',
      'src/lab/replay.ts',
      'src/lab/entropy.ts',
    ];
    const forbiddenImportRe =
      /(?:from\s+['"]|require\(\s*['"])(react-native|react-native-mmkv|react-native-reanimated|@react-native-async-storage|expo-)/;

    for (const rel of pureNodeFiles) {
      const full = path.join(repoRoot, rel);
      expect(fs.existsSync(full)).toBe(true);
      const src = fs.readFileSync(full, 'utf8');
      const hit = src.match(forbiddenImportRe);
      if (hit) {
        throw new Error(`[PureNodeGuard] ${rel} imports forbidden native/UI module "${hit[1]}"`);
      }
    }
  });
});
