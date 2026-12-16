/**
 * Starfall Summit & Co-Op Playtest Overhaul Regression Suite (Jared & Ash playtest + Phase-B audit).
 */
import React, { useRef, useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { FIGHTERS } from '@/adventure/data/fighters';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import { createNewSave } from '@/adventure/progress';
import { createRun } from '@/adventure/engine/run';
import { createRng } from '@/adventure/engine/rng';
import type { CoopCombatSession, RunAction, RunState } from '@/adventure/types';
import { useCoopFightSync } from '@/adventure/hooks/useCoopFightSync';
import type { CoopFighterName, CoopRoomSnapshot } from '@/coop/protocol';
import { FINAL_SUMMIT_ACT, STARTER_KITS, generateSpireEncounter } from '@/spire/data/encounters';
import { SUMMIT_MAP_ROWS, reachableNodeIds } from '@/spire/engine/mapGen';
import { spireEncounterToLevel } from '@/spire/engine/bridge';
import { generateSpireChallenges } from '@/spire/engine/challenges';
import {
  EVOLUTION_REROLL_COST, buildShopState, cancelSpirePreview, claimTreasure, completeSpireBattle,
  createSpireRun, enterEndlessSpire, finishSpireRewards, grantSpireWeapon, rerollRewardEvolutions,
  selectSpireNode, vaultBaseCoins, vaultBonusCoins,
} from '@/spire/engine/runState';
import {
  reconstructCoopRunFromSnapshot, serializeSpireBuildForCoop, useCoopSummit, type UseCoopSummitResult,
} from '@/spire/hooks/useCoopSummit';
import SpireBeltBar from '@/spire/components/SpireBeltBar';
import SpireBuildModal from '@/spire/components/SpireBuildModal';
import SpireMap from '@/spire/components/SpireMap';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import { CoopDamageComparisonCard } from '@/spire/components/CoopDamageComparisonCard';
import type { CoopDamageComparison, SpireRun } from '@/spire/types';
import { storage } from '@/utils/storage';
import { wrapSafeArea as wrap } from './testUtils/mockPresets';
import {
  collectText, makeCoopBreakdown, makeCoopCombatSession, makeCoopFightSnapshot, makeCoopPlayer,
  makeCoopRoomSnapshot, makeSpireReward, MockCoopClient, noop, spireEndProps, spireRewardProps,
} from './testUtils/coopSpireTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/utils/haptics', () => ({ triggerHealHaptic: jest.fn(() => Promise.resolve()) }));
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());

const makeAshSnapshot = (overrides: Partial<CoopRoomSnapshot> = {}): CoopRoomSnapshot =>
  makeCoopRoomSnapshot({
    code: 'ASH7', phase: 'reward', updatedAt: 2000, seed: 7777, floor: 5, currentNodeId: 'a1-r4-c0', seq: 10,
    players: [
      makeCoopPlayer({ playerId: 'p_jared', role: 'host', name: 'Jared', fighter: 'Orange Tabby', ready: true, lastSeenAt: 2000, hearts: 6, maxHearts: 6 }),
      makeCoopPlayer({ playerId: 'p_ash', role: 'guest', name: 'Ash', fighter: 'Corgi', ready: true, lastSeenAt: 2000, hearts: 5, maxHearts: 6 }),
    ],
    ...overrides,
  });

const makeWinRun = (levelId: string, seed: number, timeLeft: number) => ({
  ...createRun(getLevel(levelId), createNewSave(), { seed }), status: 'won' as const, endReason: 'defeated' as const, foeHp: 0, timeLeft,
});

const makeJaredAshComparison = (
  mode: 'fight' | 'climb', jDmg: number, aDmg: number, jSets: number, aSets: number, durationMs: number,
  points: CoopDamageComparison['points'],
): CoopDamageComparison => ({
  mode, durationMs, points,
  players: [
    { playerId: 'p_jared', name: 'Jared', fighter: 'Orange Tabby', isLocal: true, totalDamage: jDmg, sets: jSets, color: '#F5B800' },
    { playerId: 'p_ash', name: 'Ash', fighter: 'Corgi', isLocal: false, totalDamage: aDmg, sets: aSets, color: '#16AA98' },
  ],
});

const mountAshSummit = (opts: {
  selectedFighter?: CoopFighterName; initialRun?: SpireRun | null; initialInSetup?: boolean; onRunSet?: (next: SpireRun | null) => void;
} = {}) => {
  const clients: MockCoopClient[] = [];
  let latestCoop!: UseCoopSummitResult;
  const runRef: { current: SpireRun | null } = { current: opts.initialRun ?? null };
  let setRun!: React.Dispatch<React.SetStateAction<SpireRun | null>>;
  const Harness: React.FC = () => {
    const [run, setR] = useState<SpireRun | null>(opts.initialRun ?? null);
    const [inSetup, setInSetup] = useState(opts.initialInSetup ?? true);
    runRef.current = run;
    setRun = setR;
    latestCoop = useCoopSummit({
      selectedFighter: opts.selectedFighter ?? 'Corgi', ascension: 0, seed: 7777, run, inSetup,
      onSetCoopRun: (next, o) => {
        opts.onRunSet?.(next);
        setR(next);
        if (o?.enterRun) setInSetup(false);
        if (o?.exitToSetup) setInSetup(true);
      },
      clientFactory: cOpts => {
        const c = new MockCoopClient({ ...cOpts, playerId: cOpts.playerId ?? 'p_ash', sessionToken: 'tok-ash', defaultCode: 'ASH7', initialStatus: 'connected' });
        clients.push(c);
        return c;
      },
    });
    return null;
  };
  const view = render(<Harness />);
  return { clients, view, coop: () => latestCoop, run: () => runRef.current, setRun: (r: SpireRun | null) => setRun(r) };
};

const mountFightSync = (initialRun: RunState, initialSession: CoopCombatSession, opts: { inParryWindup?: boolean; parryCounterAvailable?: boolean } = {}) => {
  const dispatched: Record<string, unknown>[] = [];
  let setState!: React.Dispatch<React.SetStateAction<{ session: CoopCombatSession; ended: boolean; isVictory: boolean; run: RunState }>>;
  let notifyOutbound!: (action: RunAction, prev: RunState, next: RunState) => void;
  const SyncHarness: React.FC = () => {
    const [st, setSt] = useState(() => ({ session: initialSession, ended: false, isVictory: false, run: initialRun }));
    setState = setSt;
    const runRef = useRef(st.run);
    runRef.current = st.run;
    notifyOutbound = useCoopFightSync({
      coopSession: st.session, run: st.run, runRef, ended: st.ended, isVictory: st.isVictory,
      inParryWindup: opts.inParryWindup ?? false, parryCounterAvailable: opts.parryCounterAvailable ?? false,
      dispatch: a => { dispatched.push(a as unknown as Record<string, unknown>); },
      later: noop, onClearTaunting: noop, conductor: { triggerHeal: noop, triggerPowerup: noop },
    }).notifyCoopOutbound;
    return null;
  };
  const view = render(<SyncHarness />);
  return { view, dispatched, setState: (patch: Partial<{ session: CoopCombatSession; ended: boolean; isVictory: boolean; run: RunState }>) => setState(prev => ({ ...prev, ...patch })), notify: (a: RunAction, b: RunState, n: RunState) => notifyOutbound(a, b, n) };
};

describe('1 & 2. Critical Bugs — Ash Stuck Ready Button & Rejoin Wipe to Lv 1 Orange', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined' && window.sessionStorage) window.sessionStorage.clear();
    storage.remove('spire_coop_resumable_v1_ASH7');
  });

  it('clears stale phaseReady on FIGHT_ENDED, queues & auto-retries Ready across disconnects, and flushes lethal fight->reward races', () => {
    const h = mountAshSummit();
    try {
      act(() => h.coop().joinRoom('ASH7'));
      const client = h.clients[0];
      const staleSnap = makeAshSnapshot({
        phase: 'fight', phaseReady: { p_ash: true, p_jared: true },
        fight: makeCoopFightSnapshot({
          nodeId: 'a1-r4-c0', foeName: 'Direwolf', bossHp: 0, bossMaxHp: 1200, timerSec: 165,
          parryMsLeft: 8000, parryDurationMs: 8000, damageByPlayer: { p_ash: 700, p_jared: 500 },
          setsByPlayer: { p_ash: 9, p_jared: 8 }, totalParries: 2, outcome: 'victory',
        }),
      });
      act(() => client.emitSnapshot(staleSnap));
      expect(h.coop().phaseReadyByPlayer.p_ash).toBe(true);

      act(() => client.emitMessage({ type: 'FIGHT_ENDED', outcome: 'victory', reason: 'boss_ko', fight: staleSnap.fight!, nextPhase: 'reward', seq: 11 }));
      expect(h.coop().phaseReadyByPlayer.p_ash).toBeFalsy();

      act(() => h.setRun({
        ...createSpireRun('Corgi', 0, 7777), phase: 'reward', coopRoomCode: 'ASH7', coopPartySize: 2,
        reward: makeSpireReward({ foeName: 'Direwolf', coinsEarned: 55, dpm: 500, biggestHit: 90, parries: 1, weaponClaimed: true }),
      }));

      client.socketOpen = false;
      client.phaseReadyCalls = [];
      act(() => h.coop().markPhaseReady('map'));
      expect(client.reconnectCalls).toBe(1);

      client.socketOpen = true;
      act(() => client.emitSnapshot(makeAshSnapshot({ phase: 'reward', phaseReady: {} })));
      expect(client.phaseReadyCalls.length).toBeGreaterThanOrEqual(2);
      expect(client.phaseReadyCalls[client.phaseReadyCalls.length - 1]).toEqual({ ready: true, opts: { nextPhase: 'map' } });

      client.dealDamageCalls = [];
      act(() => client.emitSnapshot(makeAshSnapshot({ phase: 'fight', fight: { ...staleSnap.fight!, bossHp: 25, outcome: 'active' } })));
      act(() => h.coop().markPhaseReady('map'));
      expect(client.dealDamageCalls).toEqual([{ amount: 25, combo: 0, waveIndex: 0 }]);
    } finally { h.view.unmount(); }
  });

  it('preserves Ash Corgi identity & full build across mid-climb leaveRoom + sessionStorage wipe + rejoin, and hydrates from DO build snapshot on cold devices', () => {
    let ashCorgi = grantSpireWeapon(grantSpireWeapon(grantSpireWeapon(createSpireRun('Corgi', 0, 7777), 'war-drum', 3), 'snowball', 2), 'understudy', 2);
    const corgiEvo = evolutionsForWeapon(ashCorgi.weapons[0])[0].id;
    ashCorgi = {
      ...ashCorgi, coopRoomCode: 'ASH7', coopPartySize: 2, floor: 6, coins: 285, hearts: 5, maxHearts: 7,
      unlockedEvolutions: [corgiEvo], equippedEvolutions: { [ashCorgi.weapons[0]]: corgiEvo },
      upgrades: { ...ashCorgi.upgrades, 'power-core': 2 },
    };

    const baseAsh = makeAshSnapshot();
    const snapWithBuild = makeAshSnapshot({
      phase: 'map', floor: 6,
      players: [baseAsh.players[0], { ...baseAsh.players[1], fighter: 'Corgi', hearts: 5, maxHearts: 7, build: serializeSpireBuildForCoop(ashCorgi) }],
    });
    const hydratedCold = reconstructCoopRunFromSnapshot(snapWithBuild, snapWithBuild.players[1]);
    expect(hydratedCold).toMatchObject({
      fighter: 'Corgi', weapons: ashCorgi.weapons, weaponLevels: ashCorgi.weaponLevels, coins: 285,
      hearts: 5, maxHearts: 7, unlockedEvolutions: [corgiEvo], equippedEvolutions: { [ashCorgi.weapons[0]]: corgiEvo },
    });
    expect(hydratedCold.upgrades['power-core']).toBe(2);

    const h = mountAshSummit({ selectedFighter: 'Orange Tabby' });
    try {
      act(() => h.coop().joinRoom('ASH7'));
      act(() => { h.clients[0].emitSnapshot(snapWithBuild); h.setRun(ashCorgi); });
      act(() => h.coop().leaveRoom());
      if (typeof window !== 'undefined' && window.sessionStorage) window.sessionStorage.clear();

      act(() => h.coop().joinRoom('ASH7'));
      const rejoinClient = h.clients[h.clients.length - 1];
      expect(rejoinClient.connectCalls[0].opts).toMatchObject({ playerId: 'p_ash', fighter: 'Corgi', sessionToken: 'tok-ash' });
      act(() => rejoinClient.emitSnapshot(snapWithBuild));
      expect(h.run()).toMatchObject({ fighter: 'Corgi', weapons: ashCorgi.weapons, coins: 285, unlockedEvolutions: [corgiEvo] });
    } finally { h.view.unmount(); }
  });
});

describe('3 & 4. Locked Before Battle & Understudy-Only Weapon Ordering UI', () => {
  it('hides Back to Map in Co-Op SpireEncounterPreview, locks cancelPreview(), and never rerolls node bonus challenges', () => {
    const run = createSpireRun('Sly Fox', 0, 5151);
    const firstNodeId = reachableNodeIds(run.map, null)[0];
    const inPreview = selectSpireNode(run, firstNodeId);
    const firstChallenges = inPreview.activeEncounter!.challenges!;
    expect(firstChallenges.length).toBeGreaterThan(0);
    expect(selectSpireNode(cancelSpirePreview(inPreview), firstNodeId).activeEncounter!.challenges).toEqual(firstChallenges);

    const preview = render(wrap(
      <SpireEncounterPreview
        run={{ ...inPreview, coopPartySize: 2, coopRoomCode: 'ASH7' }} encounter={inPreview.activeEncounter!}
        coopReady={{ allyName: 'Jared', localReady: false, allyReady: false, allyConnected: true }}
        onFight={noop} onBack={jest.fn()} onInspectBuild={noop}
      />,
    ));
    expect(preview.queryByTestId('spire-preview-back')).toBeNull();
    expect(collectText(preview.toJSON())).not.toContain('Back to Map');
  });

  it('hides ALL weapon ordering UI when the player does NOT hold Understudy, and shows it when holding Understudy', () => {
    const withoutUnderstudy = grantSpireWeapon(createSpireRun('Orange Tabby', 0, 2026), 'war-drum', 2);
    const withUnderstudy = grantSpireWeapon(withoutUnderstudy, 'understudy', 2);
    const onReorder = jest.fn();

    const beltNo = render(wrap(<SpireBeltBar run={withoutUnderstudy} onReorder={onReorder} testIDPrefix="belt-no" />));
    expect([beltNo.queryByTestId('belt-no-right-0'), beltNo.queryByTestId('belt-no-left-1')]).toEqual([null, null]);
    expect(collectText(beltNo.toJSON())).not.toContain('Order matters for Understudy');

    const beltYes = render(wrap(<SpireBeltBar run={withUnderstudy} onReorder={onReorder} testIDPrefix="belt-yes" />));
    expect(beltYes.getByTestId('belt-yes-right-0')).toBeTruthy();
    expect(collectText(beltYes.toJSON())).toContain('Order matters for Understudy');
    fireEvent.press(beltYes.getByTestId('belt-yes-right-0'));
    expect(onReorder).toHaveBeenCalledWith(0, 1);

    const modalNoText = collectText(render(wrap(<SpireBuildModal visible run={withoutUnderstudy} onReorderWeapon={onReorder} onClose={noop} />)).toJSON());
    for (const s of ['◀ Left', 'Right ▶', 'Order matters for Understudy']) expect(modalNoText).not.toContain(s);
    const modalYesText = collectText(render(wrap(<SpireBuildModal visible run={withUnderstudy} onReorderWeapon={onReorder} onClose={noop} />)).toJSON());
    expect(modalYesText).toContain('◀ Left');
    expect(modalYesText).toContain('Right ▶');

    expect(collectText(render(wrap(<SpireMap run={withoutUnderstudy} onSelectNode={noop} onReorderWeapon={onReorder} />)).toJSON())).not.toContain('BELT ORDER');
    expect(collectText(render(wrap(<SpireMap run={withUnderstudy} onSelectNode={noop} onReorderWeapon={onReorder} />)).toJSON())).toContain('BELT ORDER');
  });
});

describe('5. Co-Op Combat Rules — Player-Specific Counters, Shared Timer & Challenge Variety', () => {
  it('never clears local player enemy counter on ally cross_parry, and syncs shared battle timer bidirectionally', () => {
    const onTimeDelta = jest.fn();
    const runWithTimer: RunState = { ...createRun(getLevel('1-7'), createNewSave(), { seed: 42 }), timeLeft: 165, timeCap: 165 };
    const mkSess = (over: Record<string, unknown> = {}) =>
      makeCoopCombatSession({ allyFighter: 'Corgi', allyName: 'Ash', allyMaxHearts: 6, sharedBossHp: 900, sharedBossMaxHp: 900, ...over }, { onTimeDelta });

    const h = mountFightSync(runWithTimer, mkSess(), { inParryWindup: true, parryCounterAvailable: true });
    try {
      h.dispatched.length = 0;
      act(() => h.setState({ session: mkSess({ inboundEvents: [{ id: 'parry-1', kind: 'cross_parry', perfect: true, allyPlayerId: 'p_ash', allyName: 'Ash' }] }) }));
      expect(h.dispatched.filter(a => a.type === 'COOP_SYNC_BOSS' && a.parry)).toEqual([]);

      act(() => h.setState({ session: mkSess({ sharedTimeRemainingMs: 142_000, sharedTimeReceivedAtMs: Date.now(), sharedTimeSyncSeq: 7 }) }));
      const timeDispatches = h.dispatched.filter(a => a.type === 'COOP_SYNC_TIME');
      expect(timeDispatches.length).toBeGreaterThanOrEqual(1);
      expect(Number(timeDispatches[0].timeLeft)).toBeCloseTo(142, 0);

      act(() => h.notify({ type: 'MATCH', cards: [], hinted: false }, { ...runWithTimer, timeLeft: 142 }, { ...runWithTimer, timeLeft: 148 }));
      expect(onTimeDelta).toHaveBeenCalledWith(6);
    } finally { h.view.unmount(); }
  });

  it('never rolls the same bonus challenge kind back-to-back across consecutive battles', () => {
    let run = createSpireRun('Emperor Penguin', 0, 9999);
    let prevKinds: string[] = [];
    for (let i = 0; i < 25; i++) {
      const enc = generateSpireEncounter({ act: 1, row: i % 6, kind: i % 3 === 2 ? 'elite' : 'skirmish', ascension: 0, rng: createRng(1000 + i * 313), id: `b-${i}` });
      const rolled = generateSpireChallenges(run, enc, createRng(2000 + i * 997));
      expect(rolled).toHaveLength(2);
      const kinds = rolled.map(c => c.challenge.kind);
      expect(new Set(kinds).size).toBe(2);
      for (const k of kinds) expect(prevKinds).not.toContain(k);
      prevKinds = kinds;
      run = { ...run, lastChallengeKinds: kinds };
    }
  });
});

describe('6. Summit Progression, Economy & 1-Act Pacing Overhaul', () => {
  it('starts every fighter with 1 unique damaging static starter weapon at Lv 2', () => {
    const starterSet = new Set<string>();
    for (const f of FIGHTERS) {
      const kit = STARTER_KITS[f.name];
      expect(kit).toBeDefined();
      const run = createSpireRun(f.name, 0, 4242);
      expect(run.weapons).toEqual([kit.starterWeapon]);
      expect(run.weaponLevels[kit.starterWeapon]).toBe(2);
      starterSet.add(kit.starterWeapon);
    }
    expect(starterSet.size).toBe(FIGHTERS.length);
    expect(FIGHTERS).toHaveLength(15);
  });

  it('grants Evolutions ONLY from Elites (never Skirmishes, Bosses, or Shops) and supports $150 Evolution Reroll', () => {
    const base = grantSpireWeapon(grantSpireWeapon(createSpireRun('Ember Tiger', 0, 1111), 'war-drum', 2), 'snowball', 2);
    const dummyWin = makeWinRun('1-7', 5, 40);

    const skirmishEnc = generateSpireEncounter({ act: 1, row: 0, kind: 'skirmish', ascension: 0, rng: createRng(1), id: 'sk-1' });
    expect(completeSpireBattle({ ...base, phase: 'fight', activeEncounter: skirmishEnc }, dummyWin).reward?.evolutionOptions ?? []).toEqual([]);
    expect('evoTome' in buildShopState({ ...base, act: 2, coins: 500 }, createRng(2))).toBe(false);

    const eliteEnc = generateSpireEncounter({ act: 1, row: 2, kind: 'elite', ascension: 0, rng: createRng(3), id: 'el-1' });
    const afterElite = completeSpireBattle({ ...base, coins: 300, phase: 'fight', activeEncounter: eliteEnc }, dummyWin);
    const initialEvos = afterElite.reward?.evolutionOptions ?? [];
    expect(initialEvos.length).toBeGreaterThanOrEqual(2);
    expect(EVOLUTION_REROLL_COST).toBe(150);

    const poor = { ...afterElite, coins: 149 };
    expect(rerollRewardEvolutions(poor)).toBe(poor);
    const rerolled = rerollRewardEvolutions(afterElite);
    expect(rerolled.coins).toBe(afterElite.coins - 150);
    expect(rerolled.reward?.evolutionRerolls).toBe(1);
    expect(rerolled.reward?.evolutionOptions).not.toEqual(initialEvos);

    const onRerollEvos = jest.fn();
    const rewardView = render(wrap(<SpireRewardScreen {...spireRewardProps(afterElite, { ...afterElite.reward!, weaponClaimed: true }, { onRerollEvolutions: onRerollEvos })} />));
    fireEvent.press(rewardView.getByTestId('spire-reward-next-stage'));
    const evoRerollBtn = rewardView.getByTestId('spire-evo-reroll');
    expect(collectText(evoRerollBtn)).toContain('150');
    expect(collectText(evoRerollBtn)).not.toContain('¢');
    fireEvent.press(evoRerollBtn);
    expect(onRerollEvos).toHaveBeenCalledTimes(1);
  });

  it('doubles Vault gold rewards and streamlines standard Summit runs to 1 Act (9 rows -> Final Boss -> Victory)', () => {
    expect([vaultBaseCoins(1), vaultBonusCoins(1), FINAL_SUMMIT_ACT, SUMMIT_MAP_ROWS]).toEqual([160, 160, 1, 9]);
    const run = createSpireRun('Panda', 0, 3030);
    expect(run.map.rows).toBe(9);
    expect(claimTreasure({ ...run, coins: 50, phase: 'treasure', treasure: { coins: vaultBaseCoins(1), weaponOffer: { weaponId: 'war-drum', level: 2 }, claimed: false } }, 'coins').coins).toBe(370);

    const bossNode = run.map.nodes.find(n => n.kind === 'boss')!;
    expect(bossNode.row).toBe(8);
    const victorious = finishSpireRewards(completeSpireBattle({ ...run, phase: 'fight', currentNodeId: bossNode.id, activeEncounter: bossNode.encounter! }, makeWinRun('1-10', 7, 25)));
    expect(victorious.phase).toBe('victory');
    expect(enterEndlessSpire(victorious)).toMatchObject({ endless: true, act: 2 });
  });
});

describe('7. Teammate Damage Breakdown Selection', () => {
  it('lets players tap a teammate in Co-Op Reward & End screens to inspect their full Damage Breakdown', () => {
    const run = createSpireRun('Orange Tabby', 0, 4444);
    const comparison = makeJaredAshComparison('fight', 1200, 1850, 15, 19, 95_000, [
      { tMs: 0, label: '0:00', byPlayer: { p_jared: 0, p_ash: 0 } },
      { tMs: 95_000, label: '1:35', byPlayer: { p_jared: 1200, p_ash: 1850 } },
    ]);
    const breakdowns = {
      p_jared: makeCoopBreakdown('Blast Powder', 1200, 'Blast Powder led Jared'),
      p_ash: makeCoopBreakdown('Twin Seed', 1850, 'Twin Seed carried Ash'),
    };
    const coopRun = { ...run, coopPartySize: 2 as const, coopRoomCode: 'ASH7' };

    const rewardView = render(wrap(
      <SpireRewardScreen {...spireRewardProps(
        coopRun,
        makeSpireReward({ foeName: 'Direwolf', coinsEarned: 60, dpm: 800, biggestHit: 140, parries: 2, perfectParries: 1, weaponClaimed: true }),
        { coopComparison: comparison, coopBreakdowns: breakdowns, coopLocalPlayerId: 'p_jared' },
      )} />,
    ));
    expect(collectText(rewardView.toJSON())).toContain('1,200 Damage');
    fireEvent.press(rewardView.getByTestId('coop-damage-player-ally'));
    const ashRewardText = collectText(rewardView.toJSON());
    expect(ashRewardText).toContain("ASH'S DAMAGE BREAKDOWN");
    expect(ashRewardText).toContain('Twin Seed carried Ash');

    const endView = render(wrap(
      <SpireEndScreen {...spireEndProps({ ...coopRun, phase: 'victory' }, true, { coopClimbComparison: comparison, coopBreakdowns: breakdowns, coopLocalPlayerId: 'p_jared' })} />,
    ));
    expect(collectText(endView.toJSON())).toContain('1,200 Damage');
    fireEvent.press(endView.getByTestId('coop-damage-player-ally'));
    const ashEndText = collectText(endView.toJSON());
    expect(ashEndText).toContain("ASH'S FINAL FIGHT DAMAGE");
    expect(ashEndText).toContain('Twin Seed carried Ash');
  });
});

describe('8. Phase-B Co-Op Audit Regressions (Bugs #1-#6, #12)', () => {
  afterEach(() => {
    storage.remove('spire_coop_resumable_v1_ASH7');
    if (typeof window !== 'undefined' && window.sessionStorage) window.sessionStorage.clear();
  });

  it('Bug #1 & #12: reconstructs from server SNAPSHOT on rejoin phase/node mismatch and deterministically regenerates reward options + coins', () => {
    const baseRun = createSpireRun('Corgi', 0, 7777);
    const firstNode = reachableNodeIds(baseRun.map, null)[0];
    const stalePreviewRun: SpireRun = { ...selectSpireNode(baseRun, firstNode), coopRoomCode: 'ASH7', coopPartySize: 2 };
    expect(stalePreviewRun.phase).toBe('preview');

    storage.set('spire_coop_resumable_v1_ASH7', JSON.stringify({
      roomCode: 'ASH7', playerId: 'p_ash', sessionToken: 'tok-ash', fighter: 'Corgi', run: stalePreviewRun, savedAt: Date.now(),
    }));

    const h = mountAshSummit({ selectedFighter: 'Orange Tabby' });
    try {
      act(() => h.coop().joinRoom('ASH7'));
      const baseAsh = makeAshSnapshot();
      const serverSnap = makeAshSnapshot({
        phase: 'reward', currentNodeId: firstNode, floor: 1,
        players: [baseAsh.players[0], { ...baseAsh.players[1], fighter: 'Corgi', build: { ...serializeSpireBuildForCoop(stalePreviewRun), phaseState: null } }],
      });
      act(() => h.clients[0].emitSnapshot(serverSnap));

      expect(h.run()?.phase).toBe('reward');
      expect(h.run()?.reward).toBeTruthy();
      expect(h.run()?.reward?.weaponOptions.length).toBeGreaterThan(0);
      expect(h.run()?.reward?.weaponClaimed).toBe(false);
      expect(h.run()?.reward?.coinsEarned).toBeGreaterThan(0);
      expect(h.run()!.coins).toBeGreaterThan(stalePreviewRun.coins);
      expect(reconstructCoopRunFromSnapshot(serverSnap, serverSnap.players[1]).reward?.weaponOptions).toEqual(h.run()?.reward?.weaponOptions);
    } finally { h.view.unmount(); }
  });

  it('Bug #2 & #3: stale localStorage exitedAt Floor-1 run never overwrites fresher Floor-5 server build, and active climb persists identity across sessionStorage wipes', () => {
    storage.set('spire_coop_resumable_v1_ASH7', JSON.stringify({
      roomCode: 'ASH7', playerId: 'p_ash', sessionToken: 'tok-ash', fighter: 'Corgi',
      run: { ...createSpireRun('Corgi', 0, 7777), coopRoomCode: 'ASH7', coopPartySize: 2, floor: 1, coins: 50 },
      exitedAt: Date.now() - 60_000,
    }));

    const serverFloor5Base = grantSpireWeapon(createSpireRun('Corgi', 0, 7777), 'war-drum', 3);
    const serverFloor5: SpireRun = {
      ...serverFloor5Base, coopRoomCode: 'ASH7', coopPartySize: 2, floor: 5, coins: 320,
      stats: { ...serverFloor5Base.stats, skirmishesWon: 3, elitesWon: 1 },
    };

    const h = mountAshSummit({ selectedFighter: 'Orange Tabby' });
    try {
      act(() => h.coop().joinRoom('ASH7'));
      const baseAsh = makeAshSnapshot();
      act(() => h.clients[0].emitSnapshot(makeAshSnapshot({
        phase: 'map', floor: 5, currentNodeId: null,
        players: [baseAsh.players[0], { ...baseAsh.players[1], fighter: 'Corgi', build: serializeSpireBuildForCoop(serverFloor5) }],
      })));

      expect(h.run()).toMatchObject({ floor: 5, coins: 320 });
      expect(h.run()?.weapons).toContain('war-drum');

      const persisted = JSON.parse(storage.getString('spire_coop_resumable_v1_ASH7')!);
      expect(persisted).toMatchObject({ playerId: 'p_ash', sessionToken: 'tok-ash' });
      expect(persisted.exitedAt).toBeUndefined();
      expect(persisted.run.floor).toBe(5);
    } finally { h.view.unmount(); }
  });

  it('Bug #4: back-to-back PHASE_ADVANCED (reward -> victory) + SNAPSHOT (victory) fires victory transition only ONCE', () => {
    let victoryCalls = 0;
    const rewardRun: SpireRun = {
      ...createSpireRun('Corgi', 0, 7777), phase: 'reward', coopRoomCode: 'ASH7', coopPartySize: 2,
      reward: makeSpireReward({ nodeKind: 'boss', foeName: 'Starfall Sovereign', coinsEarned: 150, dpm: 900, biggestHit: 180, parries: 3, perfectParries: 1, weaponClaimed: true, isActBoss: true }),
    };
    const h = mountAshSummit({ initialRun: rewardRun, initialInSetup: false, onRunSet: n => { if (n?.phase === 'victory') victoryCalls += 1; } });
    try {
      act(() => h.coop().joinRoom('ASH7'));
      act(() => {
        h.clients[0].emitMessage({ type: 'PHASE_ADVANCED', fromPhase: 'reward', toPhase: 'victory', act: 1, floor: 9, seq: 42 });
        h.clients[0].emitSnapshot(makeAshSnapshot({ phase: 'victory', floor: 9 }));
      });
      expect(victoryCalls).toBe(1);
    } finally { h.view.unmount(); }
  });

  it('Bug #5 & #6: START_FIGHT includes Shop Hourglass bonus, TICK propagates time-penalty/Deep Freeze/clockSlowPct deltas, and sharedOutcome won overrides simultaneous local timeout', () => {
    const baseRun = createSpireRun('Corgi', 0, 7777);
    const previewNoHourglass: SpireRun = { ...selectSpireNode(baseRun, reachableNodeIds(baseRun.map, null)[0]), coopRoomCode: 'ASH7', coopPartySize: 2 };
    const baseTimerSec = spireEncounterToLevel(previewNoHourglass, previewNoHourglass.activeEncounter!, { coopPartySize: 2 }).rules.timer ?? previewNoHourglass.activeEncounter!.timer;

    const h = mountAshSummit({ initialRun: { ...previewNoHourglass, upgrades: { ...baseRun.upgrades, hourglass: 2 } }, initialInSetup: false });
    try {
      act(() => h.coop().joinRoom('ASH7'));
      act(() => h.clients[0].emitMessage({ type: 'PHASE_ADVANCED', fromPhase: 'preview', toPhase: 'fight', act: 1, floor: 1, seq: 12 }));
      expect(h.clients[0].startFight).toHaveBeenCalled();
      expect((h.clients[0].startFight.mock.calls[0] as unknown as [{ timerSec?: number }])[0].timerSec).toBe(baseTimerSec + 16);
    } finally { h.view.unmount(); }

    const runWithTimer: RunState = { ...createRun(getLevel('1-7'), createNewSave(), { seed: 99, overrides: { isCoop: true } }), timeLeft: 100 };
    const onTimeDelta = jest.fn();
    const mkSess = (over: Record<string, unknown> = {}) =>
      makeCoopCombatSession({ allyFighter: 'Corgi', allyName: 'Ash', allyMaxHearts: 6, ...over }, { onTimeDelta });

    const sync = mountFightSync(runWithTimer, mkSess());
    try {
      for (const [prevT, nextT, expectedDelta] of [[100, 95, -4], [95, 95, 1], [95, 94.5, 0.5]]) {
        onTimeDelta.mockClear();
        act(() => sync.notify({ type: 'TICK', ms: 1000 }, { ...runWithTimer, timeLeft: prevT }, { ...runWithTimer, timeLeft: nextT }));
        expect(onTimeDelta).toHaveBeenCalledWith(expectedDelta);
      }
      sync.dispatched.length = 0;
      act(() => sync.setState({
        session: mkSess({ sharedBossHp: 0, sharedOutcome: 'won' }),
        ended: true, isVictory: false,
        run: { ...runWithTimer, status: 'lost', endReason: null, timeLeft: 0, foeHp: 12 },
      }));
      expect(sync.dispatched.some(a => a.type === 'COOP_SYNC_BOSS' && a.foeHp === 0)).toBe(true);
    } finally { sync.view.unmount(); }
  });

  it('Bug #12: CoopDamageComparisonCard never gives 0-damage teammate 1% rounding share, and SpireEndScreen shows explicit fallback when ally breakdown is unavailable', () => {
    const fourPlayerCmp: CoopDamageComparison = {
      mode: 'fight', durationMs: 10_000,
      players: [
        { playerId: 'p1', name: 'P1', fighter: 'Orange Tabby', isLocal: true, totalDamage: 2, sets: 1, color: '#F5B800' },
        { playerId: 'p2', name: 'P2', fighter: 'Sly Fox', isLocal: false, totalDamage: 2, sets: 1, color: '#16AA98' },
        { playerId: 'p3', name: 'P3', fighter: 'Corgi', isLocal: false, totalDamage: 2, sets: 1, color: '#F472B6' },
        { playerId: 'p4', name: 'P4', fighter: 'Panda', isLocal: false, totalDamage: 0, sets: 0, color: '#A78BFA' },
      ],
      points: [{ tMs: 0, label: '0s', byPlayer: { p1: 0, p2: 0, p3: 0, p4: 0 } }, { tMs: 10_000, label: '10s', byPlayer: { p1: 2, p2: 2, p3: 2, p4: 0 } }],
    };
    const cardText = collectText(render(wrap(<CoopDamageComparisonCard comparison={fourPlayerCmp} />)).toJSON());
    for (const s of ['34 % share', '33 % share', '0 % share']) expect(cardText).toContain(s);
    expect(cardText).not.toContain('1 % share');

    const run = createSpireRun('Orange Tabby', 0, 7777);
    const localBreakdown = makeCoopBreakdown('Blast Powder', 900, 'Local Weapon Carried', { weaponLevels: run.weaponLevels, equippedEvolutions: {} });
    const endCmp = makeJaredAshComparison('climb', 900, 1100, 10, 12, 60_000, [{ tMs: 0, label: 'Fl 1', byPlayer: { p_jared: 900, p_ash: 1100 } }]);
    const endView = render(wrap(
      <SpireEndScreen {...spireEndProps(
        { ...run, phase: 'victory', coopPartySize: 2, coopRoomCode: 'ASH7' }, true,
        { coopClimbComparison: endCmp, coopBreakdowns: { p_jared: localBreakdown }, coopLocalPlayerId: 'p_jared' },
      )} />,
    ));
    fireEvent.press(endView.getByTestId('coop-damage-player-ally'));
    expect(endView.getByTestId('spire-end-ally-breakdown-unavailable')).toBeTruthy();
    const unavailableText = collectText(endView.toJSON());
    expect(unavailableText).toContain("Ash's Final Fight Breakdown Unavailable");
    expect(unavailableText).not.toContain('Local Weapon Carried');
  });
});
