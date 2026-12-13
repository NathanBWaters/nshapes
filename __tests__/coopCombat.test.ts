/**
 * Starfall Summit 2P Co-Op Combat Engine unit tests (solo parity, boss/synergy sync, gifts, Golden Cage, UI).
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { createRun, runReducer } from '@/adventure/engine/run';
import { allSets } from '@/adventure/engine/sets';
import { getLevel } from '@/adventure/data/levels';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergyIds';
import { parseClientMessage } from '@/coop/protocol';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import CoopAllyHud from '@/adventure/components/CoopAllyHud';
import CoopCageOverlay from '@/adventure/components/CoopCageOverlay';
import { useCoopFightSync } from '@/adventure/hooks/useCoopFightSync';
import type { CoopCombatSession, FeatureFlag, LevelDef, RunState } from '@/adventure/types';
import type { Card } from '@/types';
import { expectTexts, makeCoopCombatSession, noop } from './testUtils/coopSpireTestHarness';

const COOP_TEST_FEATURES = new Set<FeatureFlag>(['hearts', 'gear', 'power', 'rainbow', 'purity', 'coins', 'hints', 'evolutions']);
const el = React.createElement;

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/fighters', () => {
  const mockReact = require('react');
  const { Text: RNText } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => mockReact.createElement(RNText, { testID: 'coop-ally-avatar' }, character) };
});

const makeCombatLevel = (overrides?: Partial<LevelDef>): LevelDef => {
  const base = getLevel('2-6');
  return {
    ...base, id: 'coop-test-1', name: 'Co-Op Test Arena',
    rules: { ...base.rules, hearts: 4, timer: 120, moves: undefined, sandbox: false },
    foes: [{
      enemy: 'Greedy Squirrel', hp: 200,
      parry: { attackName: 'Acorn Slam', icon: 'lorc/sword-clash', counter: { kind: 'any' }, cooldownMs: 8000, windupMs: 8000, perfectWindowMs: 3000, penalty: 'heart', staggerMs: 6000 },
    }],
    ...overrides,
  };
};

const mkCoopRun = (
  seed: number,
  opts: { level?: LevelDef; save?: ReturnType<typeof createNewSave>; features?: Set<FeatureFlag>; overrides?: Record<string, unknown> } = {},
) => createRun(opts.level ?? makeCombatLevel(), opts.save ?? createNewSave(), {
  seed, ...(opts.features ? { features: opts.features } : {}), overrides: { isCoop: true, ...opts.overrides },
});

const pickInvalidThree = (board: Card[], attrs: RunState['attributes']): Card[] => {
  const validKeys = new Set(allSets(board, attrs).map(s => s.map(c => c.id).sort().join('|')));
  for (let i = 0; i < board.length; i++) {
    for (let j = i + 1; j < board.length; j++) {
      for (let k = j + 1; k < board.length; k++) {
        if (!validKeys.has([board[i].id, board[j].id, board[k].id].sort().join('|'))) return [board[i], board[j], board[k]];
      }
    }
  }
  throw new Error('Could not find an invalid 3-card selection');
};

describe('Starfall Summit 2P Co-Op Combat Engine', () => {
  describe('solo parity and inertness', () => {
    it('leaves solo RunState untouched and treats all co-op actions as strict no-ops', () => {
      const solo = createRun(makeCombatLevel(), createNewSave(), { seed: 42 });
      expect([solo.isCoop, solo.caged]).toEqual([undefined, undefined]);
      for (const action of [
        { type: 'COOP_SYNC_BOSS', foeHp: 10 }, { type: 'COOP_SYNC_SYNERGY', counters: { burn: 20 } },
        { type: 'COOP_RECEIVE_GIFT', gift: 'wild_card' }, { type: 'COOP_RECEIVE_GIFT', gift: 'heal' },
        { type: 'COOP_RECEIVE_GIFT', gift: 'cleanse' }, { type: 'COOP_SET_CAGED', caged: true },
        { type: 'COOP_FORCE_DEFEAT', reason: 'both_caged' },
      ] as const) expect(runReducer(solo, action)).toBe(solo);
    });

    it('still ends a solo fight immediately as lost at 0 hearts instead of caging', () => {
      let s = createRun(makeCombatLevel(), { ...createNewSave(), selectedFighter: 'Sly Fox' }, { seed: 77, features: COOP_TEST_FEATURES, overrides: { startingHearts: 1 } });
      expect(s.hearts).toBe(1);
      s = runReducer(s, { type: 'INVALID', cards: pickInvalidThree(s.board, s.attributes) });
      expect(s).toMatchObject({ hearts: 0, status: 'lost', endReason: 'hearts' });
      expect(s.caged).toBeUndefined();
    });
  });

  describe('COOP_SYNC_BOSS', () => {
    it('reconciles foeHp/foeMaxHp and emits an ally hit event with applied damage', () => {
      let s = mkCoopRun(101);
      expect(s).toMatchObject({ isCoop: true, foeHp: 200 });
      s = runReducer(s, { type: 'COOP_SYNC_BOSS', foeHp: 158, foeMaxHp: 200, allyHit: { amount: 42, allyName: 'Fox' } });
      expect(s).toMatchObject({ foeHp: 158, foeMaxHp: 200, status: 'playing', totalDamage: 0 });
      expect(s.events.find(e => e.type === 'hit' && e.text === 'Fox')).toMatchObject({ amount: 42, clock: true });
    });

    it('never triggers premature solo victory when waves remain, and wins cleanly on the final wave', () => {
      const multiWave = makeCombatLevel({ foes: [{ name: 'Wave 1 Guard', icon: 'lorc/crab', hp: 100 }, { name: 'Wave 2 Boss', icon: 'lorc/dragon-head', hp: 150 }] });
      let s = runReducer(mkCoopRun(102, { level: multiWave }), { type: 'COOP_SYNC_BOSS', foeHp: 0 });
      expect(s).toMatchObject({ foeHp: 0, status: 'intermission', endReason: null });
      s = runReducer(s, { type: 'NEXT_WAVE' });
      expect(s).toMatchObject({ wave: 1, status: 'playing' });
      s = runReducer(s, { type: 'COOP_SYNC_BOSS', foeHp: 0 });
      expect(s).toMatchObject({ foeHp: 0, status: 'won', endReason: 'defeated' });
      expect(s.events.some(e => e.type === 'foe_defeated')).toBe(true);
    });

    it('syncs ally Cross-Parry into staggered state, emits real parry/perfect_parry feedback, and boosts local Set damage', () => {
      const baseRun = mkCoopRun(202, { save: { ...createNewSave(), selectedFighter: 'Sly Fox', charms: [] } });
      const chosenSet = allSets(baseRun.board, baseRun.attributes)[0];
      expect(chosenSet).toBeDefined();
      const calmDmg = runReducer(baseRun, { type: 'MATCH', cards: chosenSet, resolveWeapons: true }).totalDamage;

      let staggeredRun = runReducer(baseRun, {
        type: 'COOP_SYNC_BOSS', foeHp: baseRun.foeHp,
        parry: { phase: 'staggered', msLeft: 7000, durationMs: 7000, crossParry: { perfect: true, allyName: 'Penguin' } },
      });
      expect(staggeredRun.parry).toMatchObject({ phase: 'staggered', msLeft: 7000 });
      expect(staggeredRun).toMatchObject({ parriesLanded: 1, perfectParriesLanded: 1 });
      expect(staggeredRun.synergy.parries).toBeGreaterThanOrEqual(2);
      expect(staggeredRun.events.some(e => e.type === 'perfect_parry')).toBe(true);

      const prevCount = staggeredRun.events.filter(e => e.type === 'parry' || e.type === 'perfect_parry').length;
      staggeredRun = runReducer(staggeredRun, { type: 'COOP_SYNC_BOSS', foeHp: staggeredRun.foeHp, parry: { phase: 'staggered', msLeft: 5500, durationMs: 7000 } });
      expect(staggeredRun.parry?.msLeft).toBe(5500);
      expect(staggeredRun.events.filter(e => e.type === 'parry' || e.type === 'perfect_parry')).toHaveLength(prevCount);

      const staggeredAfter = runReducer(staggeredRun, { type: 'MATCH', cards: chosenSet, resolveWeapons: true });
      expect(staggeredAfter.totalDamage).toBeGreaterThan(calmDmg);
      expect(staggeredAfter.lastSetIgnition?.staggered).toBe(true);
    });

    it('emits standard parry event for non-perfect ally Cross-Parry', () => {
      const s0 = mkCoopRun(205);
      const s = runReducer(s0, { type: 'COOP_SYNC_BOSS', foeHp: s0.foeHp, parry: { phase: 'staggered', msLeft: 5000, crossParry: { perfect: false, allyName: 'Corgi' } } });
      expect(s.parry?.phase).toBe('staggered');
      expect(s).toMatchObject({ parriesLanded: 1, perfectParriesLanded: 0 });
      expect(s.events.some(e => e.type === 'parry')).toBe(true);
    });
  });

  describe('COOP_SYNC_SYNERGY', () => {
    it('merges party-wide counters (max) and additive deltas, feeding Synergy-scaled rules naturally', () => {
      const save = { ...createMaxedSave(), selectedFighter: 'Sly Fox' as const, charms: ['flint-spark'], equippedEvolutions: {}, unlockedWeaponEvolutions: [] };
      const baseRun = mkCoopRun(303, { save, features: COOP_TEST_FEATURES });
      const chosenSet = allSets(baseRun.board, baseRun.attributes)[0];
      expect(chosenSet).toBeDefined();

      let boosted = runReducer(baseRun, { type: 'COOP_SYNC_SYNERGY', counters: { burn: 15, marks: 6 } });
      expect(boosted.synergy).toMatchObject({ burn: 15, marks: 6 });
      boosted = runReducer(boosted, { type: 'COOP_SYNC_SYNERGY', counters: { burn: 4 }, deltas: { burn: 5 } });
      expect([boosted.synergy.burn, boosted.synergyPeak.burn, boosted.fightMetrics.synergy.burn]).toEqual([20, 20, 20]);
      expect(runReducer(boosted, { type: 'MATCH', cards: chosenSet, resolveWeapons: true }).lastSetIgnition?.math.hit ?? 0).toBeGreaterThan(0);
    });

    it('accepts and merges all 30 Synergy nodes through the co-op wire protocol (including shields, time, board_wipe & traits)', () => {
      const allDeltas = Object.fromEntries(SYNERGY_ATTR_IDS.map((id, idx) => [id, idx + 1]));
      const parsed = parseClientMessage({ type: 'SYNERGY_DELTA', deltas: allDeltas });
      expect(parsed?.type).toBe('SYNERGY_DELTA');
      if (parsed?.type !== 'SYNERGY_DELTA') return;
      expect(Object.keys(parsed.deltas).sort()).toEqual([...SYNERGY_ATTR_IDS].sort());
      for (const k of ['shields', 'time', 'board_wipe', 'color_orange', 'shading'] as const) expect(parsed.deltas[k]).toBe(allDeltas[k]);

      const synced = runReducer(mkCoopRun(404, { save: createMaxedSave(), features: COOP_TEST_FEATURES }), { type: 'COOP_SYNC_SYNERGY', deltas: parsed.deltas });
      for (const id of SYNERGY_ATTR_IDS) expect(synced.synergy[id]).toBeGreaterThanOrEqual(allDeltas[id]);
    });
  });

  describe('COOP_RECEIVE_GIFT', () => {
    it('wild_card marks a selectable board card isWild: true', () => {
      const s0 = mkCoopRun(404);
      const s1 = runReducer(s0, { type: 'COOP_RECEIVE_GIFT', gift: 'wild_card', fromName: 'Fox' });
      expect(s1.board.filter(c => c.isWild)).toHaveLength(s0.board.filter(c => c.isWild).length + 1);
      expect(s1.events.some(e => e.type === 'rule' && (e.text ?? '').includes('WILD CARD'))).toBe(true);
    });

    it('heal restores +1 heart up to maxHearts and emits heal event', () => {
      let s = mkCoopRun(405, { features: COOP_TEST_FEATURES, overrides: { startingHearts: 2 } });
      expect(s).toMatchObject({ hearts: 2, maxHearts: 4 });
      s = runReducer(s, { type: 'COOP_RECEIVE_GIFT', gift: 'heal', fromName: 'Axolotl' });
      expect(s.hearts).toBe(3);
      expect(s.events.some(e => e.type === 'heal' && e.amount === 1)).toBe(true);
      s = runReducer(s, { type: 'COOP_RECEIVE_GIFT', gift: 'heal', fromName: 'Axolotl' });
      expect(s.hearts).toBe(4);
      expect(runReducer(s, { type: 'COOP_RECEIVE_GIFT', gift: 'heal', fromName: 'Axolotl' }).hearts).toBe(4);
    });

    it('cleanse removes curse, ice, dud, and face-down hazards from a board card', () => {
      const s0 = mkCoopRun(406);
      const dirtyState: RunState = { ...s0, board: s0.board.map((c, idx) => (idx === 0 ? { ...c, isDud: true, locked: true, cursedUntil: 99_000, frozen: 2, isFaceDown: true } : c)) };
      const cleansed = runReducer(dirtyState, { type: 'COOP_RECEIVE_GIFT', gift: 'cleanse', fromName: 'Corgi' });
      expect(cleansed.board[0]).toMatchObject({ isDud: false, locked: false, isFaceDown: false });
      expect([cleansed.board[0].cursedUntil, cleansed.board[0].frozen]).toEqual([undefined, undefined]);
      expect(cleansed.synergy.hazards).toBeGreaterThan(dirtyState.synergy.hazards);
      expect(cleansed.events.some(e => e.type === 'rule' && (e.text ?? '').includes('CLEANSED'))).toBe(true);
    });
  });

  describe('Golden Cage, revive, and COOP_FORCE_DEFEAT', () => {
    it('traps player in the Golden Cage at 0 hearts, locks board actions, and revives with 2 hearts + cleansed hazards', () => {
      let s = mkCoopRun(505, { save: { ...createNewSave(), selectedFighter: 'Sly Fox' }, features: COOP_TEST_FEATURES, overrides: { startingHearts: 1 } });
      expect(s).toMatchObject({ hearts: 1, caged: false });

      const bad = pickInvalidThree(s.board, s.attributes);
      s = runReducer(s, { type: 'INVALID', cards: bad });
      expect(s).toMatchObject({ hearts: 0, caged: true, status: 'playing' });

      const sets = allSets(s.board, s.attributes);
      expect(sets.length).toBeGreaterThan(0);
      expect(runReducer(s, { type: 'MATCH', cards: sets[0], resolveWeapons: true })).toBe(s);
      expect(runReducer(s, { type: 'INVALID', cards: bad })).toBe(s);
      expect(runReducer(s, { type: 'USE_HINT' })).toBe(s);
      expect(runReducer(s, { type: 'COOP_RECEIVE_GIFT', gift: 'heal' })).toMatchObject({ caged: true, hearts: 0 });

      const hazardous: RunState = {
        ...s,
        board: s.board.map((c, idx) => idx === 0 ? { ...c, isDud: true, locked: true, cursedUntil: 80_000 } : idx === 1 ? { ...c, frozen: 3, isFaceDown: true, hasBomb: true } : c),
        timeBombIds: [s.board[1].id],
      };
      const revived = runReducer(hazardous, { type: 'COOP_SET_CAGED', caged: false, rescuedByName: 'Fox' });
      expect(revived).toMatchObject({ caged: false, hearts: 2, status: 'playing', timeBombIds: [] });
      expect(revived.board[0]).toMatchObject({ isDud: false, locked: false });
      expect(revived.board[1]).toMatchObject({ isFaceDown: false, hasBomb: false });
      expect([revived.board[0].cursedUntil, revived.board[1].frozen]).toEqual([undefined, undefined]);
      expect(revived.events.some(e => e.type === 'heal')).toBe(true);

      const revivedSets = allSets(revived.board, revived.attributes);
      expect(revivedSets.length).toBeGreaterThan(0);
      const afterMatch = runReducer(revived, { type: 'MATCH', cards: revivedSets[0], resolveWeapons: true });
      expect(afterMatch.matches).toBe(revived.matches + 1);
      expect(afterMatch.totalDamage).toBeGreaterThan(0);
    });

    it('caps revive hearts by maxHearts when maxHearts < 2', () => {
      const level = makeCombatLevel({ rules: { ...makeCombatLevel().rules, hearts: 1 } });
      let s = mkCoopRun(506, { level, save: { ...createNewSave(), selectedFighter: 'Sly Fox' }, features: COOP_TEST_FEATURES });
      expect(s.maxHearts).toBe(1);
      s = runReducer(s, { type: 'COOP_SET_CAGED', caged: true });
      expect(s).toMatchObject({ caged: true, hearts: 0 });
      expect(runReducer(s, { type: 'COOP_SET_CAGED', caged: false })).toMatchObject({ caged: false, hearts: 1 });
    });

    it('ends the fight as lost on COOP_FORCE_DEFEAT for both_caged and time_up', () => {
      const s0 = mkCoopRun(601, { features: COOP_TEST_FEATURES });
      expect(runReducer(s0, { type: 'COOP_FORCE_DEFEAT', reason: 'both_caged' })).toMatchObject({ status: 'lost', endReason: 'hearts', caged: true, hearts: 0 });
      const timedOut = runReducer(s0, { type: 'COOP_FORCE_DEFEAT', reason: 'time_up' });
      expect(timedOut).toMatchObject({ status: 'lost', endReason: 'hearts', timeLeft: 0 });
      expect(timedOut.events.some(e => e.type === 'time_up')).toBe(true);
    });
  });

  describe('Twin-Critter Co-Op Stage UI components', () => {
    it('renders CoopAllyHud status, combo, quick-gift action, and RESCUE badge when caged', () => {
      const onSendGift = jest.fn();
      const baseProps = { allyFighter: 'Sly Fox' as const, allyName: 'Fox', allyMaxHearts: 4, allyConnected: true, heroSize: 64, giftChargeMax: 4, onSendGift, effects: false };
      const view = render(el(CoopAllyHud, { ...baseProps, allyHearts: 3, allyCaged: false, allyCombo: 4, giftCharge: 4 }));
      expectTexts(view, ['Fox', '3/4', '×4']);
      fireEvent.press(view.getByTestId('coop-send-gift-btn'));
      expect(onSendGift).toHaveBeenCalledWith('wild_card');

      view.rerender(el(CoopAllyHud, { ...baseProps, allyHearts: 0, allyCaged: true, allyRescueProgress: 2, allyRescueNeeded: 3, allyCombo: 0, giftCharge: 0 }));
      expect(view.getByTestId('coop-ally-rescue-badge')).toBeTruthy();
      expect(view.getByText('KO · Win to revive!')).toBeTruthy();
      expect(view.queryByTestId('coop-send-gift-btn')).toBeNull();
    });

    it('renders CoopCageOverlay progress text and dispatches cheer emote on tap', () => {
      const onCheer = jest.fn();
      const view = render(el(CoopCageOverlay, { visible: true, allyName: 'Penguin', rescueProgress: 1, rescueNeeded: 3, effects: false, onCheer }));
      expect(view.getByTestId('coop-cage-overlay')).toBeTruthy();
      expectTexts(view, ['KNOCKED OUT · 0 HEARTS', "If Penguin wins this fight, you'll return with 1 ♥!", 'delapouite/bird-cage']);
      fireEvent.press(view.getByTestId('coop-cage-cheer-btn'));
      expect(onCheer).toHaveBeenCalledWith('cheer');

      view.rerender(el(CoopCageOverlay, { visible: false, allyName: 'Penguin', rescueProgress: 3, rescueNeeded: 3, effects: false, onCheer }));
      expect(view.queryByTestId('coop-cage-overlay')).toBeNull();
    });

    it('reconciles overlapping local unacked damage + ally hit without HP rubber-banding', () => {
      const baseLevel = makeCombatLevel();
      const baseRun = mkCoopRun(707, { level: { ...baseLevel, foes: [{ ...baseLevel.foes[0], hp: 376 }] }, features: COOP_TEST_FEATURES });
      const dispatched: { type: string; foeHp?: number }[] = [];
      let sessionState = makeCoopCombatSession({ sharedBossHp: 376, sharedBossMaxHp: 376 });
      const runRef = { current: baseRun };
      const Probe: React.FC<{ run: RunState; session: CoopCombatSession }> = ({ run, session }) => {
        runRef.current = run;
        useCoopFightSync({
          coopSession: session, run, runRef, ended: false, isVictory: false, inParryWindup: false, parryCounterAvailable: true,
          dispatch: a => { dispatched.push(a as { type: string; foeHp?: number }); },
          later: noop, onClearTaunting: noop, conductor: { triggerHeal: noop, triggerPowerup: noop },
        });
        return null;
      };

      const view = render(el(Probe, { run: baseRun, session: sessionState }));
      const afterLocalHit: RunState = { ...baseRun, totalDamage: baseRun.totalDamage + 30, matches: baseRun.matches + 1, foeHp: 346 };
      act(() => view.rerender(el(Probe, { run: afterLocalHit, session: sessionState })));

      sessionState = { ...sessionState, state: { ...sessionState.state, sharedBossHp: 356, inboundEvents: [{ id: 'hit-ally-1', kind: 'ally_hit', amount: 20, allyName: 'Fox', allyPlayerId: 'p2' }] } };
      act(() => view.rerender(el(Probe, { run: afterLocalHit, session: sessionState })));
      const bossSyncs = dispatched.filter(a => a.type === 'COOP_SYNC_BOSS');
      expect(bossSyncs[bossSyncs.length - 1]?.foeHp).toBe(326);
    });
  });
});
