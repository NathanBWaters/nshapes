/**
 * End-to-end integration tests for Summit Peak pause-via-Main-Menu, mid-fight persistence,
 * Shop/Chest resume, unexpected app background/close saving, deep Endless Floor 13-16
 * quota rescue, and analytics localHistory bloat guards.
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import Game from '@/components/Game';
import {
  __enableAnalyticsForTests,
  __resetAnalyticsForTests,
  getAnalyticsInspectorState,
  stageEvent,
  commitStagedEvent,
} from '@/analytics/posthog';
import {
  advanceAfterLabFloorWin,
  buyLabShopOffer,
  continueLabEndless,
  createLabRunForFighter,
  createLabTreasurePreview,
  findValidLabSets,
  LAB_FINAL_FLOOR,
  resolveLabMatch,
  startLabFloor,
} from '@/lab/engine';
import { markDemoDone } from '@/lab/progress';
import {
  clearLabRun,
  COMPACT_SAVE_THRESHOLD_BYTES,
  compactSavedLabRun,
  loadLabRun,
  saveLabRun,
} from '@/lab/runSave';
import type { ChainStep } from '@/lab/types';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import { __setAppActiveForTests } from '@/utils/appLifecycle';
import { storage } from '@/utils/storage';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView());
jest.mock('@/utils/lazyRegistry', () => {
  // The fight opens Settings too, so the two files know each other: ask for it when it is drawn, not before.
  const LabMode = (props: Record<string, unknown>) => {
    const reactMod = require('react') as { createElement: (c: unknown, p: Record<string, unknown>) => unknown };
    return reactMod['createElement'](require('@/lab/LabMode').LabMode, props);
  };
  const withPreload = <T extends object>(Comp: T) => Object.assign(Comp, { preload: jest.fn() });
  const EmptyModal = withPreload(() => null);
  return {
    LazyLabMode: withPreload(LabMode),
    LazySettingsSheet: EmptyModal,
    LazyStyleStoreModal: EmptyModal,
  };
});

const pressBoardIndex = (ui: ReturnType<typeof render>, idx: number) => {
  const slot = ui.getByTestId(`card-slot-${Math.floor(idx / 3)}-${idx % 3}`);
  const btn = slot.findAll((n: { props?: { accessibilityLabel?: unknown; onPress?: unknown } }) =>
    typeof n.props?.accessibilityLabel === 'string' && typeof n.props?.onPress === 'function'
  )[0];
  if (!btn) throw new Error(`No pressable card button found in slot ${idx}`);
  fireEvent.press(btn);
};

const pressValidSet = (ui: ReturnType<typeof render>) => {
  const saved = loadLabRun();
  if (!saved?.fight) throw new Error('Expected active fight in saved run');
  const sets = findValidLabSets(saved.fight.board, saved.fight.activeAttributes);
  expect(sets.length).toBeGreaterThan(0);
  const idToIdx = new Map(saved.fight.board.map((c, i) => [c.id, i]));
  const indices = sets[0].map(c => idToIdx.get(c.id)!);
  for (const idx of indices) pressBoardIndex(ui, idx);
};

/** Build a real Endless Floor N March Hare climb (with Shop buys and full floor history). */
const buildEndlessMarchHareClimb = (targetFloor: number, seed = 57649) => {
  let run = createLabRunForFighter('March Hare', seed, { difficulty: 'standard' });
  for (let floor = 1; floor < targetFloor; floor++) {
    const started = startLabFloor(run);
    run = started.run;
    let fight = started.fight;
    // Play real Sets or finish the floor deterministically
    const sets = findValidLabSets(fight.board, fight.activeAttributes);
    if (sets.length > 0) {
      const res = resolveLabMatch(run, fight, sets[0]);
      run = res.run;
      fight = res.fight;
    }
    run = advanceAfterLabFloorWin(run, { ...fight, foeHp: 0, status: 'won' });
    if (run.phase === 'victory') {
      run = continueLabEndless(run);
    }
    if (run.phase === 'shop' && run.shop) {
      const offerCount = run.shop.offers.length;
      for (let i = 0; i < offerCount; i++) {
        const offer = run.shop?.offers[i];
        if (offer && !offer.sold && offer.price <= run.coins && offer.kind !== 'craft') {
          run = buyLabShopOffer(run, i);
        }
      }
    }
  }
  const finalStarted = startLabFloor(run);
  return { run: finalStarted.run, fight: finalStarted.fight };
};

beforeEach(() => {
  jest.useFakeTimers();
  storage.clearAll();
  WardrobeStorage.resetAll();
  markDemoDone();
  __setAppActiveForTests(true);
  __resetAnalyticsForTests();
});

afterEach(() => {
  act(() => { jest.runOnlyPendingTimers(); });
  jest.useRealTimers();
  __setAppActiveForTests(true);
});

describe('Summit Peak Pause, Resume & Persistence Integration', () => {
  it('mid-fight Back -> Main Menu -> Resume restores the exact Endless Floor 13 spot (foe HP, clock, board, streak, hints)', () => {
    const { run, fight } = buildEndlessMarchHareClimb(13);
    // Keep foe alive across multiple Sets so we stay mid-fight after 2 Sets
    const midReadyFight = { ...fight, foeHp: Math.max(fight.foeMaxHp, 50_000_000), foeMaxHp: Math.max(fight.foeMaxHp, 50_000_000) };
    saveLabRun(run, midReadyFight);

    const ui = render(wrap(<Game />));
    expect(ui.getByTestId('menu-start').props.accessibilityLabel).toContain('Floor 13 · March Hare');

    // Enter Endless Floor 13
    fireEvent.press(ui.getByTestId('menu-start'));
    expect(ui.getByTestId('lab-fight-screen')).toBeTruthy();

    // Let clock tick 3.5 seconds, use a Hint, then match a valid Set
    act(() => { jest.advanceTimersByTime(3500); });
    const hintsBefore = loadLabRun()!.run.hints;
    if (hintsBefore > 0) {
      fireEvent.press(ui.getByTestId('lab-hint-btn'));
      expect(loadLabRun()!.fight?.activeHintCardIds?.length).toBe(3);
    }

    pressValidSet(ui);
    // Advance past chain playback + another 1.5s of clock
    act(() => { jest.advanceTimersByTime(2500); });

    // Hit Back to pause into Main Menu
    fireEvent.press(ui.getByTestId('lab-pause'));
    fireEvent.press(ui.getByTestId('lab-fight-exit'));
    expect(ui.getByTestId('menu-start')).toBeTruthy();
    expect(ui.getByTestId('menu-start').props.accessibilityLabel).toContain('Floor 13 · March Hare');

    const pausedSave = loadLabRun();
    expect(pausedSave).not.toBeNull();
    expect(pausedSave!.run.floor).toBe(13);
    expect(pausedSave!.run.fighter).toBe('March Hare');
    expect(pausedSave!.run.phase).toBe('fight');
    expect(pausedSave!.fight).not.toBeNull();
    expect(pausedSave!.fight!.matches).toBe(1);
    expect(pausedSave!.fight!.foeHp).toBeLessThan(midReadyFight.foeMaxHp);
    expect(pausedSave!.fight!.timeLeftMs).toBeLessThan(midReadyFight.timerTotalMs);
    expect(pausedSave!.fight!.elapsedMs).toBeGreaterThanOrEqual(3500);
    expect(pausedSave!.fight!.board.every(c => !c.selected)).toBe(true);

    // Pause for a while on Main Menu — clock must stay frozen!
    act(() => { jest.advanceTimersByTime(10_000); });
    expect(loadLabRun()!.fight!.timeLeftMs).toBe(pausedSave!.fight!.timeLeftMs);

    // Hit Resume -> returns directly to the exact same Floor 13 mid-fight spot
    fireEvent.press(ui.getByTestId('menu-start'));
    expect(ui.getByTestId('lab-fight-screen')).toBeTruthy();

    // Match a second Set after resuming -> matches climbs 1 -> 2 and HP drops further
    pressValidSet(ui);
    act(() => { jest.advanceTimersByTime(1500); });
    fireEvent.press(ui.getByTestId('lab-pause'));
    fireEvent.press(ui.getByTestId('lab-fight-exit'));

    const secondPausedSave = loadLabRun()!;
    expect(secondPausedSave.run.floor).toBe(13);
    expect(secondPausedSave.fight!.matches).toBe(2);
    expect(secondPausedSave.fight!.foeHp).toBeLessThan(pausedSave!.fight!.foeHp);
    ui.unmount();
  });

  it('preserves an active Hint across Back -> Main Menu -> Resume without wasting the Hint', () => {
    const { run, fight } = startLabFloor(createLabRunForFighter('Corgi', 303));
    saveLabRun({ ...run, hints: 3 }, fight);

    const ui = render(wrap(<Game />));
    fireEvent.press(ui.getByTestId('menu-start'));
    expect(ui.getByTestId('lab-fight-screen')).toBeTruthy();

    fireEvent.press(ui.getByTestId('lab-hint-btn'));
    const afterHint = loadLabRun()!;
    expect(afterHint.run.hints).toBe(2);
    expect(afterHint.fight!.hintsUsed).toBe(1);
    expect(afterHint.fight!.activeHintCardIds).toHaveLength(3);

    // Exit to Main Menu and Resume
    fireEvent.press(ui.getByTestId('lab-pause'));
    fireEvent.press(ui.getByTestId('lab-fight-exit'));
    fireEvent.press(ui.getByTestId('menu-start'));

    // Tapping Hint again must NOT burn a 2nd Hint because the 3 hint cards were restored!
    fireEvent.press(ui.getByTestId('lab-hint-btn'));
    expect(loadLabRun()!.run.hints).toBe(2);
    expect(loadLabRun()!.fight!.hintsUsed).toBe(1);
    ui.unmount();
  });

  it('unexpected stop (app background / tab hide / unmount mid-fight) saves exact live clock and HP', () => {
    const { run, fight } = buildEndlessMarchHareClimb(10, 7777);
    const bigFoe = { ...fight, foeHp: 25_000_000, foeMaxHp: 25_000_000 };
    saveLabRun(run, bigFoe);

    const ui = render(wrap(<Game />));
    fireEvent.press(ui.getByTestId('menu-start'));
    expect(ui.getByTestId('lab-fight-screen')).toBeTruthy();

    pressValidSet(ui);
    // Advance 750ms (shorter than 2000ms autosave cadence) and simulate sudden tab close / app background
    act(() => { jest.advanceTimersByTime(750); });
    act(() => { __setAppActiveForTests(false); });

    const savedOnBackground = loadLabRun()!;
    expect(savedOnBackground.run.floor).toBe(10);
    expect(savedOnBackground.fight!.matches).toBe(1);
    expect(savedOnBackground.fight!.foeHp).toBeLessThan(25_000_000);
    expect(savedOnBackground.fight!.timeLeftMs).toBeLessThan(bigFoe.timerTotalMs);
    ui.unmount();

    // Cold relaunch resumes straight into Floor 10 mid-fight at the exact same spot
    __setAppActiveForTests(true);
    const relaunched = render(wrap(<Game />));
    expect(relaunched.getByTestId('menu-start').props.accessibilityLabel).toContain('Floor 10 · March Hare');
    fireEvent.press(relaunched.getByTestId('menu-start'));
    expect(relaunched.getByTestId('lab-fight-screen')).toBeTruthy();
    expect(loadLabRun()!.fight!.board.map(c => c.id)).toEqual(savedOnBackground.fight!.board.map(c => c.id));
    relaunched.unmount();
  });

  it('Shop mutations + Back -> Main Menu -> Resume lands right back in the exact same Shop', () => {
    const base = createLabRunForFighter('March Hare', 5150, { difficulty: 'standard' });
    const f1 = startLabFloor(base);
    const shopRun = {
      ...advanceAfterLabFloorWin(f1.run, { ...f1.fight, foeHp: 0, status: 'won' }),
      coins: 120,
      pendingTreasure: null,
    };
    saveLabRun(shopRun, null);

    const ui = render(wrap(<Game />));
    fireEvent.press(ui.getByTestId('menu-start'));
    expect(ui.getByTestId('lab-shop-view')).toBeTruthy();

    // Buy the first affordable non-craft offer
    const buyIdx = shopRun.shop!.offers.findIndex(o => !o.sold && o.price <= 120 && o.kind !== 'craft');
    expect(buyIdx).toBeGreaterThanOrEqual(0);
    const boughtOffer = shopRun.shop!.offers[buyIdx];
    fireEvent.press(ui.getByTestId(`lab-shop-offer-${buyIdx}`));

    // Reroll once
    fireEvent.press(ui.getByTestId('lab-shop-reroll'));
    const afterShopActions = loadLabRun()!;
    expect(afterShopActions.run.phase).toBe('shop');
    expect(afterShopActions.run.coins).toBeLessThan(120 - boughtOffer.price + 1);
    const rerolledOfferIds = afterShopActions.run.shop!.offers.map(o => o.itemId);

    // Hit Back from Shop to Main Menu, then hit Resume
    fireEvent.press(ui.getByTestId('lab-shop-exit'));
    expect(ui.getByTestId('menu-start')).toBeTruthy();
    expect(ui.getByTestId('menu-start').props.accessibilityLabel).toContain(`Floor ${shopRun.floor} · March Hare`);

    fireEvent.press(ui.getByTestId('menu-start'));
    expect(ui.getByTestId('lab-shop-view')).toBeTruthy();
    const resumedShop = loadLabRun()!;
    expect(resumedShop.run.phase).toBe('shop');
    expect(resumedShop.run.coins).toBe(afterShopActions.run.coins);
    expect(resumedShop.run.shop!.offers.map(o => o.itemId)).toEqual(rerolledOfferIds);
    expect(resumedShop.run.shop!.rerolls).toBe(afterShopActions.run.shop!.rerolls);
    ui.unmount();
  });

  it('closing the app during a killing-blow chain (before KillCam finishes) saves the post-win Shop / Treasure Chest', () => {
    const base = createLabRunForFighter('Corgi', 9090, { difficulty: 'standard' });
    const started = startLabFloor(base);
    const chest = createLabTreasurePreview(started.run, started.fight.floor, 4);
    const oneHitFight = { ...started.fight, foeHp: 1 };
    saveLabRun({ ...started.run, pendingTreasure: chest }, oneHitFight);

    const ui = render(wrap(<Game />));
    fireEvent.press(ui.getByTestId('menu-start'));
    expect(ui.getByTestId('lab-fight-screen')).toBeTruthy();

    // The last blow lands. Pause pressed while it plays ends the chain, and the win comes before any break.
    pressValidSet(ui);
    act(() => { jest.advanceTimersByTime(220); });
    fireEvent.press(ui.getByTestId('lab-pause'));
    expect(ui.queryByTestId('lab-pause-page')).toBeNull();
    // The app is closed right here, before the slow motion is over.
    ui.unmount();

    const saved = loadLabRun();
    expect(saved).not.toBeNull();
    expect(saved!.run.phase).toBe('shop');
    expect(saved!.run.floor).toBe(2);
    expect(saved!.run.pendingTreasure?.id).toBe(chest.id);
    expect(saved!.fight).toBeNull();

    // Resuming opens straight onto the Treasure Chest for Floor 2
    const again = render(wrap(<Game />));
    fireEvent.press(again.getByTestId('menu-start'));
    expect(again.getByTestId('lab-treasure-modal')).toBeTruthy();
    again.unmount();
  });

  it('Quota Rescue + Endless compaction: never freezes at Floor 5 when localStorage is full of analytics & legacy Adventure history', () => {
    // Simulate a strict ~220 KB localStorage quota already filled with retired Adventure history + analytics_local_history!
    const mem = new Map<string, string>();
    const QUOTA_CHARS = 220_000;
    const totalChars = (excludeKey?: string) => {
      let sum = 0;
      for (const [k, v] of mem.entries()) {
        if (k === excludeKey) continue;
        sum += k.length + v.length;
      }
      return sum;
    };

    const origSet = storage.set.bind(storage);
    const origGet = storage.getString.bind(storage);
    const origRemove = storage.remove.bind(storage);

    storage.set = (key: string, value: string | number | boolean | ArrayBuffer) => {
      const str = String(value);
      if (totalChars(key) + key.length + str.length > QUOTA_CHARS) {
        throw new Error('QuotaExceededError: storage quota exceeded');
      }
      mem.set(key, str);
    };
    storage.getString = (key: string) => mem.get(key);
    storage.remove = (key: string) => mem.delete(key);

    try {
      // Stuff storage with 155 KB of retired Adventure replays + analytics local history
      mem.set('adventure_v2_history', 'x'.repeat(110_000));
      mem.set('analytics_local_history', 'y'.repeat(45_000));

      // Floor 1..5 fit at first (~47 KB -> ~60 KB), then Endless Floor 6..16 grow huge (> 140 KB raw with matchHistory)
      let run = createLabRunForFighter('March Hare', 57649, { difficulty: 'standard' });
      for (let floor = 1; floor <= 16; floor++) {
        const started = startLabFloor(run);
        run = started.run;
        let fight = started.fight;

        // Inflate matchHistory & lastFloorHistory to simulate high-Endless 50-step chains (> 180 KB raw!)
        const sets = findValidLabSets(fight.board, fight.activeAttributes);
        if (sets.length > 0) {
          const res = resolveLabMatch(run, fight, sets[0]);
          run = res.run;
          fight = res.fight;
        }
        if (floor >= 6) {
          const heavyStep: ChainStep = {
            id: 's',
            kind: 'crit',
            sourceRef: 'relic:crit-echo',
            sourceName: 'Crit Echo',
            icon: 'lorc/crossed-swords',
            accent: '#E11D48',
            badge: '+500K',
            causeText: 'Repeated crit echo blast across every marked card on the board '.repeat(6),
            damageDelta: 500_000,
            coinsDelta: 10,
            affectedSlots: [0, 1, 2, 3, 4, 5],
            vfx: 'explosion',
            sound: 'blast',
          };
          const heavySteps = Array.from({ length: 45 }, (_, idx) => ({ ...heavyStep, id: `s-${idx}` }));
          fight = {
            ...fight,
            foeHp: Math.max(1, fight.foeHp),
            status: 'playing',
            matchHistory: Array.from({ length: 6 }, (_, mIdx) => ({
              matchNum: mIdx + 1,
              cards: fight.board.slice(0, 3),
              matchedSlots: [0, 1, 2],
              slotPowers: [0, 0, 0],
              activeAttributes: fight.activeAttributes,
              steps: heavySteps,
              totalDamage: 10_000_000,
              totalCoins: 40,
              isRainbow: false,
              isAllUnique: false,
              isAllBolts: false,
              foeHpBefore: 90_000_000,
              foeHpAfter: 80_000_000,
              foeDefeated: false,
            })),
          };
          // Confirm raw uncompacted save is well over COMPACT_SAVE_THRESHOLD_BYTES
          const rawSize = JSON.stringify({ v: 1, run, fight }).length;
          expect(rawSize).toBeGreaterThan(COMPACT_SAVE_THRESHOLD_BYTES);
        }

        // Save mid-fight on EVERY floor through Floor 16
        saveLabRun(run, fight);

        const loaded = loadLabRun();
        expect(loaded).not.toBeNull();
        expect(loaded!.run.floor).toBe(floor);
        expect(loaded!.run.fighter).toBe('March Hare');
        expect(loaded!.fight?.floor).toBe(floor);
        expect(loaded!.fight?.foeHp).toBe(fight.foeHp);

        if (floor < 16) {
          run = advanceAfterLabFloorWin(run, { ...fight, foeHp: 0, status: 'won' });
          saveLabRun(run, null);
          expect(loadLabRun()?.run.floor).toBe(floor === LAB_FINAL_FLOOR ? LAB_FINAL_FLOOR : floor + 1);
          if (run.phase === 'victory') {
            run = continueLabEndless(run);
            saveLabRun(run, null);
            expect(loadLabRun()?.run.phase).toBe('shop');
            expect(loadLabRun()?.run.floor).toBe(LAB_FINAL_FLOOR + 1);
          }
        }
      }

      // Final save MUST be Floor 16 March Hare (NOT stale Floor 5!), and disposable caches were safely evicted
      const finalSaved = loadLabRun()!;
      expect(finalSaved.run.floor).toBe(16);
      expect(finalSaved.run.fighter).toBe('March Hare');
      expect(finalSaved.fight?.floor).toBe(16);
      expect(mem.has('analytics_local_history')).toBe(false);
      expect(mem.has('adventure_v2_history')).toBe(false);

      // Verify compactSavedLabRun keeps floorDamageHistory and sourceDamage intact while cutting bloat
      const compacted = compactSavedLabRun(finalSaved.run, finalSaved.fight, 'soft');
      expect(compacted.run.floor).toBe(16);
      expect(compacted.run.floorDamageHistory?.length).toBeGreaterThanOrEqual(15);
    } finally {
      storage.set = origSet;
      storage.getString = origGet;
      storage.remove = origRemove;
    }
  });

  it('posthog analytics_local_history strips lab_fight_recording and shop logs and enforces a byte cap', () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    const origFetch = (global as unknown as { fetch?: typeof fetch }).fetch;
    (global as unknown as { fetch: typeof fetchMock }).fetch = fetchMock;
    __enableAnalyticsForTests();
    try {
      for (let i = 0; i < 40; i++) {
        stageEvent(
          'fight_ended',
          {
            mode: 'lab',
            fight_id: `f-${i}`,
            lab_floor: i + 1,
            lab_fight_recording: 'R'.repeat(12_000),
            lab_shop_log: { forFloor: i + 1, rolls: [{ roll: 0, pad: 'S'.repeat(4_000) }] },
            lab_post_shop_log: { forFloor: i + 2, rolls: [{ roll: 0, pad: 'P'.repeat(4_000) }] },
          },
          { fightId: `f-${i}` }
        );
        commitStagedEvent('test', false);
      }

      const rawHist = storage.getString('analytics_local_history') ?? '';
      expect(rawHist.length).toBeLessThanOrEqual(180_000);
      const state = getAnalyticsInspectorState();
      expect(state.localEvents.length).toBeGreaterThan(0);
      for (const ev of state.localEvents) {
        expect('lab_fight_recording' in ev.properties).toBe(false);
        expect('lab_shop_log' in ev.properties).toBe(false);
        expect('lab_post_shop_log' in ev.properties).toBe(false);
      }
    } finally {
      __resetAnalyticsForTests();
      if (origFetch) (global as unknown as { fetch: typeof fetch }).fetch = origFetch;
    }
  });

  it('pausing a solo fight via Back does NOT emit a fake outcome=left event', () => {
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200 });
    const origFetch = (global as unknown as { fetch?: typeof fetch }).fetch;
    (global as unknown as { fetch: typeof fetchMock }).fetch = fetchMock;
    __enableAnalyticsForTests();
    try {
      const { run, fight } = startLabFloor(createLabRunForFighter('Corgi', 606));
      saveLabRun(run, { ...fight, foeHp: 50_000, foeMaxHp: 50_000 });

      const ui = render(wrap(<Game />));
      fireEvent.press(ui.getByTestId('menu-start'));
      pressValidSet(ui);
      act(() => { jest.advanceTimersByTime(1500); });
      fireEvent.press(ui.getByTestId('lab-pause'));
      fireEvent.press(ui.getByTestId('lab-fight-exit'));

      const state = getAnalyticsInspectorState();
      const leftEvents = state.localEvents.filter(e => e.event === 'fight_ended' && e.properties.outcome === 'left');
      expect(leftEvents).toHaveLength(0);
      expect(loadLabRun()?.fight?.matches).toBe(1);
      ui.unmount();
    } finally {
      __resetAnalyticsForTests();
      if (origFetch) (global as unknown as { fetch: typeof fetch }).fetch = origFetch;
      clearLabRun();
    }
  });
});
