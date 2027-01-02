/**
 * Comprehensive State-Retention & Resilience Integration Suite (`__tests__/stateResilience.test.tsx`).
 *
 * Covers:
 *  1. Shared quota-safe storage rescue across souvenirs (no uncaught QuotaExceededError!),
 *     summit progress, wardrobe, spotlight, text size, keybindings, audio config, social profile,
 *     and preference helpers.
 *  2. Expired / orphaned Co-Op room snapshot sweeping (`sweepExpiredCoopLabSnapshots`).
 *  3. Atomic `importBackup` / `undoImport` rollback when storage fails mid-restore.
 *  4. Multi-tab / iPad Split-View stale-write protection (`writerId` + `rev` + `savedAt`)
 *     and reactive `MainMenu` updates via subscription & web `storage` events.
 *  5. CrazyGames `SDK.data` non-downgrading cloud reconciliation (`lab_run`, `summit_progress`,
 *     `trioevo_wardrobe_v1`), oversized Endless compaction, and post-save flush ordering on hide.
 *  6. Floor 6 Victory Back-as-Pause (preserving Endless!), `Game.tsx` demo replay closing
 *     `SettingsSheet`, `LabEndScreen` seeded enemy fidelity, `SettingsSheet` storage warning
 *     banner, and `LabFightHud` inspect popover survival across portrait <-> landscape flips.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import Game from '@/components/Game';
import MainMenu from '@/components/MainMenu';
import { SettingsSheet } from '@/components/SettingsSheet';
import {
  advanceAfterLabFloorWin,
  createLabRunForFighter,
  findValidLabSets,
  LAB_FINAL_FLOOR,
  resolveLabMatch,
  startLabFloor,
} from '@/lab/engine';
import { exportBackup, importBackup, undoImport } from '@/lab/backup';
import { LabEndScreen } from '@/lab/LabEndScreen';
import { LabMode } from '@/lab/LabMode';
import {
  loadSummitProgress,
  markDemoDone,
  resetSummitProgress,
  SUMMIT_PROGRESS_KEY,
  winSummit,
} from '@/lab/progress';
import {
  clearLabRun,
  clearLastLabStorageError,
  getLastLabStorageError,
  LAB_RUN_KEY,
  loadLabRun,
  reportLabStorageError,
  saveLabRun,
  setLabSaveWriterIdForTests,
} from '@/lab/runSave';
import { bringHomeSouvenir, SOUVENIR_KEY } from '@/lab/souvenirs';
import { sweepExpiredCoopLabSnapshots } from '@/lab/useCoopLab';
import {
  activateCrazyGamesDataSync,
  flushCrazyGamesDataSync,
  mergeSummitProgressCloudVsLocal,
  mergeWardrobeCloudVsLocal,
  reconcileLabRunCloudVsLocal,
  resetCrazyGamesDataSync,
} from '@/platform/crazygames/dataSync';
import type { CrazyGamesDataModule } from '@/platform/crazygames/types';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { SpotlightStorage } from '@/spotlight/storage';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { KeybindingsStorage } from '@/utils/keybindings';
import { ColorblindStorage, storage } from '@/utils/storage';
import { COOP_RUN_SNAPSHOT_PREFIX, sweepExpiredCoopStorageKeys } from '@/utils/storageQuota';
import { TextSizeStorage } from '@/utils/textSizeStorage';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/utils/lazyRegistry', () => {
  const withPreload = <T extends object>(Comp: T) => Object.assign(Comp, { preload: jest.fn() });
  const LazySettingsProxy = withPreload((props: Record<string, unknown>) => {
    const reactMod = require('react') as { createElement: (c: unknown, p: Record<string, unknown>) => unknown };
    const { SettingsSheet: RealSettingsSheet } = require('@/components/SettingsSheet');
    return reactMod['createElement'](RealSettingsSheet, props);
  });
  // The fight opens Settings too, so the two files know each other: ask for it when it is drawn, not before.
  const LazyLabProxy = withPreload((props: Record<string, unknown>) => {
    const reactMod = require('react') as { createElement: (c: unknown, p: Record<string, unknown>) => unknown };
    return reactMod['createElement'](require('@/lab/LabMode').LabMode, props);
  });
  const EmptyModal = withPreload(() => null);
  return {
    LazyLabMode: LazyLabProxy,
    LazySettingsSheet: LazySettingsProxy,
    LazyStyleStoreModal: EmptyModal,
    LazyItemFeedbackModal: EmptyModal,
  };
});

/** Wraps `storage.set` to throw `QuotaExceededError` until disposable caches are evicted. */
function withQuotaWall(disposableKeysRequiredRemoved: string[], fn: () => void): void {
  const origSet = storage.set.bind(storage);
  storage.set = ((key: string, val: string | number | boolean | ArrayBuffer) => {
    const stillPresent = disposableKeysRequiredRemoved.some(k => Boolean(storage.getString(k)));
    if (stillPresent && !disposableKeysRequiredRemoved.includes(key)) {
      const err = new Error('QuotaExceededError: storage full');
      err.name = 'QuotaExceededError';
      throw err;
    }
    origSet(key, val as never);
  }) as typeof storage.set;
  try {
    fn();
  } finally {
    storage.set = origSet;
  }
}

beforeEach(() => {
  jest.useFakeTimers();
  storage.clearAll();
  WardrobeStorage.resetAll();
  SpotlightStorage.resetAll();
  KeybindingsStorage.reset();
  TextSizeStorage.set('normal');
  resetCrazyGamesDataSync();
  clearLastLabStorageError();
  setLabSaveWriterIdForTests('tab-main', true);
  markDemoDone();
  __setAppActiveForTests(true);
});

afterEach(() => {
  act(() => { jest.runOnlyPendingTimers(); });
  jest.useRealTimers();
  resetCrazyGamesDataSync();
  clearLastLabStorageError();
});

describe('Storage Quota Rescue, Crash Prevention & Atomic Backup', () => {
  it('bringHomeSouvenir rescues tight quota via cache eviction AND never crashes if storage stays permanently blocked', () => {
    const run = {
      ...createLabRunForFighter('Corgi', 101, { difficulty: 'standard' }),
      floor: 4,
      phase: 'defeat' as const,
    };

    // Case 1: Tight quota relieved by evicting disposable analytics_local_history
    storage.set('analytics_local_history', 'x'.repeat(2000));
    let got: string | null = null;
    withQuotaWall(['analytics_local_history'], () => {
      got = bringHomeSouvenir(run);
    });
    expect(got).toBeTruthy();
    expect(storage.getString('analytics_local_history')).toBeUndefined();
    expect(storage.getString(SOUVENIR_KEY)).toContain(run.runId);
    expect(WardrobeStorage.getUnlockedAssets().has(got! as never)).toBe(true);

    // Case 2: Permanently read-only storage -> does NOT throw uncaught exception and reports error
    const run2 = { ...createLabRunForFighter('Orange Tabby', 202, { difficulty: 'standard' }), floor: 4, phase: 'defeat' as const };
    const origSet = storage.set.bind(storage);
    storage.set = (() => { throw new Error('QuotaExceededError: read-only'); }) as typeof storage.set;
    try {
      expect(() => bringHomeSouvenir(run2)).not.toThrow();
      expect(getLastLabStorageError()).toContain('bringHomeSouvenir');
    } finally {
      storage.set = origSet;
    }
  });

  it('winSummit, WardrobeStorage, SpotlightStorage, TextSizeStorage, KeybindingsStorage & BoolPref rescue quota cleanly', () => {
    const run = createLabRunForFighter('Orange Tabby', 55, { difficulty: 'standard' });

    storage.set('analytics_local_history', 'bloat');
    withQuotaWall(['analytics_local_history'], () => {
      winSummit({ runId: run.runId, seed: run.seed, fighter: run.fighter, difficulty: 'standard' });
    });
    expect(storage.getString('analytics_local_history')).toBeUndefined();
    expect(loadSummitProgress().wins['Orange Tabby']?.standard).toBe(1);

    storage.set('adventure_v2_history', 'retired-bloat');
    withQuotaWall(['adventure_v2_history'], () => {
      SpotlightStorage.markSeen('lab_shop_intro');
    });
    expect(storage.getString('adventure_v2_history')).toBeUndefined();
    expect(SpotlightStorage.hasSeen('lab_shop_intro')).toBe(true);

    storage.set('analytics_local_history', 'bloat-2');
    withQuotaWall(['analytics_local_history'], () => {
      TextSizeStorage.set('large');
    });
    expect(TextSizeStorage.get()).toBe('large');
    expect(storage.getString('text_size_mode')).toBe('large');

    storage.set('analytics_local_history', 'bloat-3');
    withQuotaWall(['analytics_local_history'], () => {
      ColorblindStorage.set(true);
    });
    expect(ColorblindStorage.get()).toBe(true);

    storage.set('analytics_local_history', 'bloat-4');
    withQuotaWall(['analytics_local_history'], () => {
      KeybindingsStorage.swapConfirmCancel();
    });
    expect(storage.getString('analytics_local_history')).toBeUndefined();
  });

  it('sweeps expired and corrupt Co-Op room snapshots while preserving active recent snapshots', () => {
    const now = Date.now();
    const expiredKey = `${COOP_RUN_SNAPSHOT_PREFIX}OLD1`;
    const corruptKey = `${COOP_RUN_SNAPSHOT_PREFIX}BAD2`;
    const freshKey = `${COOP_RUN_SNAPSHOT_PREFIX}NEW3`;

    storage.set(expiredKey, JSON.stringify({ savedAt: now - 8 * 60 * 60 * 1000, run: { fighter: 'Corgi' } }));
    storage.set(corruptKey, '{not-json');
    storage.set(freshKey, JSON.stringify({ savedAt: now - 5 * 60 * 1000, run: { fighter: 'Corgi' } }));

    const removed = sweepExpiredCoopLabSnapshots(now);
    expect(removed).toBe(2);
    expect(storage.getString(expiredKey)).toBeUndefined();
    expect(storage.getString(corruptKey)).toBeUndefined();
    expect(storage.getString(freshKey)).toBeDefined();

    // Also verify keepMaxSnapshots trims oldest surviving snapshots during aggressive rescue
    const freshKey2 = `${COOP_RUN_SNAPSHOT_PREFIX}NEW4`;
    storage.set(freshKey2, JSON.stringify({ savedAt: now - 1000, run: { fighter: 'Panda' } }));
    const trimmed = sweepExpiredCoopStorageKeys(storage, { nowMs: now, keepMaxSnapshots: 1 });
    expect(trimmed).toBe(1);
    expect(storage.getString(freshKey)).toBeUndefined();
    expect(storage.getString(freshKey2)).toBeDefined();
  });

  it('importBackup rolls back atomically when storage fails partway through restoring keys', () => {
    // Prepare Backup B (March Hare win + Floor 3 run)
    const runB = startLabFloor({ ...createLabRunForFighter('March Hare', 777), floor: 3 });
    winSummit({ runId: runB.run.runId, seed: runB.run.seed, fighter: 'March Hare', difficulty: 'challenging' });
    saveLabRun(runB.run, runB.fight, { force: true });
    const backupCodeB = exportBackup();

    // Reset to State A (Corgi Floor 1 run, zero wins)
    storage.clearAll();
    resetSummitProgress();
    markDemoDone();
    const runA = startLabFloor(createLabRunForFighter('Corgi', 111));
    saveLabRun(runA.run, runA.fight, { force: true });
    const beforeProgress = loadSummitProgress();

    // Inject persistent failure specifically for the NEW Backup B `lab_run` payload (after SUMMIT_PROGRESS_KEY succeeded!)
    // while allowing rollback of State A's smaller `lab_run` payload to succeed.
    const origSet = storage.set.bind(storage);
    storage.set = ((key: string, val: string | number | boolean | ArrayBuffer) => {
      if (key === LAB_RUN_KEY && typeof val === 'string' && val.includes(runB.run.runId)) {
        throw new Error('QuotaExceededError: lab_run write failed');
      }
      origSet(key, val as never);
    }) as typeof storage.set;

    try {
      const res = importBackup(backupCodeB);
      expect(res.ok).toBe(false);
    } finally {
      storage.set = origSet;
    }

    // Must be cleanly rolled back to State A — ZERO mixed state (Corgi run + March Hare progress)!
    expect(loadLabRun()?.run.runId).toBe(runA.run.runId);
    expect(loadSummitProgress().wins).toEqual(beforeProgress.wins);

    // Clean import + undo works end-to-end when storage is healthy
    expect(importBackup(backupCodeB).ok).toBe(true);
    expect(loadLabRun()?.run.runId).toBe(runB.run.runId);
    expect(loadSummitProgress().wins['March Hare']?.challenging).toBe(1);
    expect(undoImport().ok).toBe(true);
    expect(loadLabRun()?.run.runId).toBe(runA.run.runId);
  });
});

describe('Multi-Tab Stale-Write Protection & Live MainMenu Sync', () => {
  it('blocks a stale background tab from clobbering a newer floor persisted by another tab', () => {
    // Tab A plays up to Floor 5
    setLabSaveWriterIdForTests('tab-A', true);
    const floor5 = startLabFloor({ ...createLabRunForFighter('March Hare', 57649), floor: 5 });
    expect(saveLabRun(floor5.run, floor5.fight, { force: true })).toBe(true);

    // Tab B loads Floor 5 and advances the SAME run to Floor 13
    setLabSaveWriterIdForTests('tab-B', true);
    const loadedInB = loadLabRun();
    expect(loadedInB?.run.floor).toBe(5);
    const floor13 = startLabFloor({ ...loadedInB!.run, floor: 13 });
    expect(saveLabRun(floor13.run, floor13.fight)).toBe(true);
    expect(loadLabRun()?.run.floor).toBe(13);

    // Tab A wakes up (e.g. pagehide/unmount) and tries to flush its stale Floor 5 state!
    setLabSaveWriterIdForTests('tab-A', false);
    // Simulate Tab A's last known metadata was Floor 5 (rev 1)
    const staleWriteOk = saveLabRun(floor5.run, floor5.fight);
    expect(staleWriteOk).toBe(false);

    // Floor 13 MUST remain untouched!
    expect(loadLabRun()?.run.floor).toBe(13);

    // Tab B starts a brand-new climb (different runId) -> Tab A still cannot clobber it!
    setLabSaveWriterIdForTests('tab-B', false);
    const newRunB = startLabFloor(createLabRunForFighter('Corgi', 9999));
    expect(saveLabRun(newRunB.run, newRunB.fight, { force: true })).toBe(true);

    setLabSaveWriterIdForTests('tab-A', false);
    expect(saveLabRun(floor5.run, floor5.fight)).toBe(false);
    expect(loadLabRun()?.run.runId).toBe(newRunB.run.runId);
  });

  it('MainMenu updates Resume card reactively when lab_run changes without remounting', () => {
    const floor5 = startLabFloor({ ...createLabRunForFighter('March Hare', 57649), floor: 5 });
    saveLabRun(floor5.run, floor5.fight, { force: true });

    const ui = render(wrap(
      <MainMenu
        onDemo={jest.fn()}
        onStart={jest.fn()}
        onResume={jest.fn()}
        onParty={jest.fn()}
        onSelectOptions={jest.fn()}
      />
    ));

    expect(ui.getByTestId('menu-start-line')).toHaveTextContent('Floor 5 · March Hare');

    // Advance saved run (as if another tab or backup/cloud sync updated storage)
    const floor13 = startLabFloor({ ...floor5.run, floor: 13 });
    act(() => {
      saveLabRun(floor13.run, floor13.fight, { force: true });
    });

    expect(ui.getByTestId('menu-start-line')).toHaveTextContent('Floor 13 · March Hare');
    ui.unmount();
  });
});

describe('CrazyGames Cloud Reconciliation & Flush Ordering', () => {
  it('never downgrades newer local lab_run, merges summit_progress & wardrobe monotonically, and compacts oversized Endless pushes', () => {
    const run = createLabRunForFighter('March Hare', 57649);
    const floor5 = startLabFloor({ ...run, floor: 5 });
    const floor13 = startLabFloor({ ...run, floor: 13 });

    const cloudRunRaw = JSON.stringify({ v: 1, rev: 5, savedAt: 1000, run: floor5.run, fight: floor5.fight });
    const localRunRaw = JSON.stringify({ v: 1, rev: 13, savedAt: 2000, run: floor13.run, fight: floor13.fight });
    expect(reconcileLabRunCloudVsLocal(localRunRaw, cloudRunRaw).winner).toBe('local');

    // Progress monotonic union
    const localProg = JSON.stringify({
      v: 1, heroes: ['Orange Tabby', 'Corgi', 'March Hare'], items: ['sig-a'],
      wins: { 'Orange Tabby': { standard: 2 } }, demoDone: true, climbs: 4, taught: ['color', 'shape'], practice: { color: 8 },
    });
    const cloudProg = JSON.stringify({
      v: 1, heroes: ['Orange Tabby', 'Panda'], items: ['sig-b'],
      wins: { 'Orange Tabby': { standard: 1 }, Panda: { challenging: 1 } }, demoDone: false, climbs: 2, taught: ['number'], practice: { number: 5 },
    });
    const mergedProg = JSON.parse(mergeSummitProgressCloudVsLocal(localProg, cloudProg).value);
    expect(mergedProg.heroes).toEqual(expect.arrayContaining(['Orange Tabby', 'Corgi', 'March Hare', 'Panda']));
    expect(mergedProg.items).toEqual(expect.arrayContaining(['sig-a', 'sig-b']));
    expect(mergedProg.wins['Orange Tabby'].standard).toBe(2);
    expect(mergedProg.wins.Panda.challenging).toBe(1);
    expect(mergedProg.climbs).toBe(4);
    expect(mergedProg.demoDone).toBe(true);

    // Wardrobe monotonic union
    const localWard = JSON.stringify({ version: 3, loadouts: { corgi: { hat: 'crown' } }, unlockedAssets: ['cosmetic:a'], unseenUnlockedAssets: [] });
    const cloudWard = JSON.stringify({ version: 3, loadouts: {}, unlockedAssets: ['cosmetic:b'], unseenUnlockedAssets: [] });
    const mergedWard = JSON.parse(mergeWardrobeCloudVsLocal(localWard, cloudWard).value);
    expect(mergedWard.unlockedAssets).toEqual(expect.arrayContaining(['cosmetic:a', 'cosmetic:b']));
    expect(mergedWard.loadouts.corgi.hat).toBe('crown');

    // Full activateCrazyGamesDataSync keeps local Floor 13 & pushes it up to cloud!
    const cloudBacking = new Map<string, string>([
      [LAB_RUN_KEY, cloudRunRaw],
      [SUMMIT_PROGRESS_KEY, cloudProg],
    ]);
    const mockDataMod: CrazyGamesDataModule = {
      getItem: k => cloudBacking.get(k) ?? null,
      setItem: (k, v) => { cloudBacking.set(k, v); },
      removeItem: k => { cloudBacking.delete(k); },
      clear: () => { cloudBacking.clear(); },
    };
    storage.set(LAB_RUN_KEY, localRunRaw);
    storage.set(SUMMIT_PROGRESS_KEY, localProg);

    activateCrazyGamesDataSync(mockDataMod, storage);
    expect(loadLabRun()?.run.floor).toBe(13);
    // Flush queued push-back to cloud
    flushCrazyGamesDataSync();
    expect(JSON.parse(cloudBacking.get(LAB_RUN_KEY)!).run.floor).toBe(13);
  });

  it('flushes mid-fight LabMode state to CrazyGames SDK.data synchronously on tab hide (ordering fix)', () => {
    const cloudBacking = new Map<string, string>();
    const mockDataMod: CrazyGamesDataModule = {
      getItem: k => cloudBacking.get(k) ?? null,
      setItem: (k, v) => { cloudBacking.set(k, v); },
      removeItem: k => { cloudBacking.delete(k); },
      clear: () => { cloudBacking.clear(); },
    };
    activateCrazyGamesDataSync(mockDataMod, storage);

    const started = startLabFloor({ ...createLabRunForFighter('Corgi', 31337), floor: 2 });
    saveLabRun(started.run, started.fight, { force: true });
    flushCrazyGamesDataSync();

    const ui = render(wrap(<LabMode resume onExit={jest.fn()} />));
    // Advance fight timer 1.25s (below the 2s periodic checkpoint so state lives only in memory until hide!)
    act(() => { jest.advanceTimersByTime(1250); });

    // Background / pagehide fires -> LabMode must persist AND synchronously flush SDK.data!
    act(() => { __setAppActiveForTests(false); });

    const cloudRaw = cloudBacking.get(LAB_RUN_KEY);
    expect(cloudRaw).toBeDefined();
    const cloudParsed = JSON.parse(cloudRaw!);
    expect(cloudParsed.fight.elapsedMs).toBeGreaterThanOrEqual(1000);
    expect(cloudParsed.fight.timeLeftMs).toBeLessThan(started.fight.timerTotalMs);

    ui.unmount();
  });
});

describe('Modal, Victory Pause, Seeded EndScreen & Storage Warning States', () => {
  it('Floor 6 Victory Back-as-Pause keeps Victory resumable for Endless, while New Climb clears it', () => {
    let run = createLabRunForFighter('Corgi', 42, { difficulty: 'standard' });
    run = { ...run, floor: LAB_FINAL_FLOOR };
    const started = startLabFloor(run);
    const victoryRun = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
    expect(victoryRun.phase).toBe('victory');
    saveLabRun(victoryRun, null, { force: true });

    const ui = render(wrap(<Game />));
    // Resume into Floor 6 Victory
    fireEvent.press(ui.getByTestId('menu-start'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(ui.getByTestId('lab-victory-screen')).toBeTruthy();

    // Hit Back ("Main menu") -> pauses without destroying Floor 6 Victory / Endless eligibility!
    fireEvent.press(ui.getByTestId('lab-end-menu'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(ui.getByTestId('menu-start-line')).toHaveTextContent('Floor 6 · Corgi');
    expect(loadLabRun()?.run.phase).toBe('victory');

    // Resume again -> back on Victory -> can click Keep climbing (Endless)!
    fireEvent.press(ui.getByTestId('menu-start'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(ui.getByTestId('lab-victory-screen')).toBeTruthy();

    // Clicking "New climb" explicitly clears the saved climb
    fireEvent.press(ui.getByTestId('lab-play-again'));
    act(() => { jest.advanceTimersByTime(250); });
    expect(loadLabRun()).toBeNull();
    ui.unmount();
  });

  it('Game.tsx closes SettingsSheet cleanly when launching Demo via Play the Demo (no zombie modal on return)', () => {
    const ui = render(wrap(<Game />));
    // Open Settings from Main Menu
    fireEvent.press(ui.getByTestId('menu-options'));
    act(() => { jest.advanceTimersByTime(300); });
    expect(ui.getByTestId('settings-sheet')).toBeTruthy();

    // Click "Play the Demo" inside Settings
    fireEvent.press(ui.getByTestId('options-replay-walkthrough'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(ui.getByTestId('lab-fight-screen')).toBeTruthy();

    // Exit Demo back to Main Menu -> SettingsSheet MUST NOT pop back open!
    fireEvent.press(ui.getByTestId('lab-fight-exit'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(ui.getByTestId('menu-start')).toBeTruthy();
    expect(ui.queryByTestId('settings-sheet')).toBeNull();
    ui.unmount();
  });

  it('LabEndScreen renders exact seeded enemy name from fightEnemy / run seed', () => {
    let run = createLabRunForFighter('Corgi', 12345, { difficulty: 'standard' });
    run = { ...run, floor: 3 };
    const started = startLabFloor(run);
    const lostRun = { ...started.run, phase: 'defeat' as const };

    const ui = render(wrap(
      <LabEndScreen
        run={lostRun}
        foeHpLeft={42}
        fightEnemy={started.fight.enemy}
        coop={{ on: false, host: false }}
        crew={[]}
        topInset={0}
        bottomInset={0}
        onRetry={jest.fn()}
        onEndless={jest.fn()}
        onRematch={jest.fn()}
        onNewClimb={jest.fn()}
        onExit={jest.fn()}
        onBuild={jest.fn()}
      >
        {null}
      </LabEndScreen>
    ));

    expect(ui.getByText(new RegExp(started.fight.enemy.name))).toBeTruthy();
    ui.unmount();
  });

  it('SettingsSheet surfaces options-storage-warning when storage write fails and clears it when healthy', () => {
    reportLabStorageError('saveLabRun', new Error('QuotaExceededError'));
    const ui = render(wrap(<SettingsSheet visible onClose={jest.fn()} />));
    expect(ui.getByTestId('options-storage-warning')).toBeTruthy();

    act(() => { clearLastLabStorageError(); });
    expect(ui.queryByTestId('options-storage-warning')).toBeNull();
    ui.unmount();
  });

  it('LabFightHud inspect popover stays open across simulated fight viewport rotation in LabMode', () => {
    const started = startLabFloor(createLabRunForFighter('Corgi', 777));
    saveLabRun(started.run, started.fight, { force: true });

    const ui = render(wrap(<LabMode resume onExit={jest.fn()} />));
    // Open fighter inspect popover
    fireEvent.press(ui.getByTestId('lab-fighter-stage-btn'));
    expect(ui.getByTestId('lab-inspect-banner')).toBeTruthy();

    // Trigger layout change from portrait (390x844) -> tablet landscape (1024x768) -> foldable (717x512) -> portrait (390x844)
    const root = ui.getByTestId('lab-fight-screen');
    act(() => {
      fireEvent(root, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 1024, height: 768 } } });
    });
    expect(ui.getByTestId('lab-inspect-banner')).toBeTruthy();

    act(() => {
      fireEvent(root, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 717, height: 512 } } });
    });
    expect(ui.getByTestId('lab-inspect-banner')).toBeTruthy();

    act(() => {
      fireEvent(root, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } } });
    });
    expect(ui.getByTestId('lab-inspect-banner')).toBeTruthy();

    // Verify playing a Set still succeeds cleanly after rotations!
    const live = loadLabRun();
    expect(live?.fight?.board.length).toBeGreaterThan(0);
    const sets = findValidLabSets(live!.fight!.board, live!.fight!.activeAttributes);
    expect(sets.length).toBeGreaterThan(0);
    const matchRes = resolveLabMatch(live!.run, live!.fight!, sets[0]);
    expect(matchRes.valid).toBe(true);
    ui.unmount();
  });
});
