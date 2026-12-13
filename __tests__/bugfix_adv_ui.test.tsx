import React from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import AdventureMode from '@/adventure/AdventureMode';
import AdventureRun from '@/adventure/components/AdventureRun';
import BattleDamageStory from '@/adventure/components/BattleDamageStory';
import BattleHistory from '@/adventure/components/BattleHistory';
import Camp from '@/adventure/components/Camp';
import CoopAllyHud from '@/adventure/components/CoopAllyHud';
import CritterGallery from '@/adventure/components/CritterGallery';
import DefeatFreezeOverlay, { DEFEAT_FREEZE_MS } from '@/adventure/components/DefeatFreezeOverlay';
import FieldGuide from '@/adventure/components/FieldGuide';
import FightReplay from '@/adventure/components/FightReplay';
import FriendRescueModal from '@/adventure/components/FriendRescueModal';
import LevelResults from '@/adventure/components/LevelResults';
import MechanicIntro from '@/adventure/components/MechanicIntro';
import { TurnOver } from '@/adventure/components/ResultsMotion';
import { WeaponEvolutionChip, WeaponEvolutionRow } from '@/adventure/components/SharedCards';
import StoryEndingModal from '@/adventure/components/StoryEndingModal';
import StoryIntro from '@/adventure/components/StoryIntro';
import SynergyGraphStudio from '@/adventure/components/SynergyGraphStudio';
import UnlockReveal from '@/adventure/components/UnlockReveal';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import { describeUnlockable } from '@/adventure/components/rewards';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS, evolutionsForWeapon } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import { MAP_KEYS } from '@/adventure/data/mapKeys';
import { MECHANICS } from '@/adventure/data/mechanics';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergy';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { baseCardReward, createRun, runReducer } from '@/adventure/engine/run';
import { AnchorsProvider, useAnchors } from '@/adventure/fx/anchors';
import { EvolutionCutIn } from '@/adventure/fx/EvolutionCutIn';
import { GearBelt, type EvolutionLiveStateVM } from '@/adventure/fx/GearBelt';
import KillCamOverlay, { SLOWMO_SKIP_GUARD_MS } from '@/adventure/fx/KillCamOverlay';
import MultiplierIgnition from '@/adventure/fx/MultiplierIgnition';
import { Tag } from '@/adventure/fx/visuals';
import { battleRecord, fightReplayOf } from '@/adventure/history';
import { useCoopFightSync } from '@/adventure/hooks/useCoopFightSync';
import { applyLevelResult, createNewSave } from '@/adventure/progress';
import type { AdventureSave, CoopCombatSession, RunAction, RunState, SetIgnition } from '@/adventure/types';
import { FightEffectsStorage } from '@/utils/fxSettingsStorage';
import { findSet, playSet, startFight, testLevel } from './testUtils/adventureFight';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconTestIdText());
jest.mock('@/hooks/useGuardedFrameCallback', () => ({ useGuardedFrameCallback: () => ({ setActive: () => {}, isActive: false, callbackId: -1 }) }));

const mockBandCue = jest.fn(), mockBandFinale = jest.fn(), mockBandSlowMoDefeat = jest.fn();
const mockBandStoryBeat = jest.fn(), mockBandStoryClimax = jest.fn(), mockBandEnterFight = jest.fn();
const mockBandLeaveFight = jest.fn(), mockBandSetMood = jest.fn(), mockSfx = jest.fn();

jest.mock('@/audio', () => {
  const band = new Proxy(
    {
      inFight: true,
      cue: (...a: unknown[]) => mockBandCue(...a), finale: (...a: unknown[]) => mockBandFinale(...a),
      slowMoDefeat: (...a: unknown[]) => mockBandSlowMoDefeat(...a), storyBeat: (...a: unknown[]) => mockBandStoryBeat(...a),
      storyClimax: (...a: unknown[]) => mockBandStoryClimax(...a), enterFight: (...a: unknown[]) => mockBandEnterFight(...a),
      leaveFight: (...a: unknown[]) => mockBandLeaveFight(...a), setMood: (...a: unknown[]) => mockBandSetMood(...a),
    },
    { get: (t, k) => (k in t ? (t as Record<string | symbol, unknown>)[k] : () => undefined) },
  );
  return { sfx: (...a: unknown[]) => mockSfx(...a), music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

const mockCopyToClipboard = jest.fn<Promise<boolean>, [string]>(() => Promise.resolve(true));
jest.mock('@/utils/clipboard', () => ({ copyToClipboard: (text: string) => mockCopyToClipboard(text) }));
const mockShareRunResult = jest.fn<Promise<{ message: string; shared: boolean }>, [unknown]>(() => Promise.resolve({ message: 'Shared!', shared: true }));
jest.mock('@/social/share', () => ({ ...jest.requireActual('@/social/share'), shareRunResult: (arg: unknown) => mockShareRunResult(arg) }));

const SAFE_AREA_METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const wrapSafe = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>{node}</SafeAreaProvider>;
const mockAnchors = { ref: () => () => {}, rootRef: () => {}, rect: () => ({ x: 100, y: 100, w: 60, h: 60 }), measure: () => {}, bump: () => {}, onBump: () => () => {} };
const withFakeTimers = (fn: () => void) => { jest.useFakeTimers(); try { fn(); } finally { jest.useRealTimers(); } };
const adv = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
const mkRealIgnition = (overrides: Partial<SetIgnition> = {}): SetIgnition => ({ ...playSet(startFight({ level: getLevel('1-2'), seed: 21 })).lastSetIgnition!, ...overrides });

const pickNonSet = (run: RunState) => {
  const board = run.board.filter(c => !c.isDud);
  for (let i = 0; i < board.length; i++)
    for (let j = i + 1; j < board.length; j++)
      for (let k = j + 1; k < board.length; k++) {
        const tri = [board[i], board[j], board[k]];
        if (!findSet({ ...run, board: tri })) return tri;
      }
  throw new Error('Could not find non-Set on board');
};

const pressBoardIndex = (ui: ReturnType<typeof render>, idx: number) => {
  const slot = ui.getByTestId(`card-slot-${Math.floor(idx / 3)}-${idx % 3}`);
  const btn = slot.findAll((n: { props?: { accessibilityLabel?: unknown; onPress?: unknown } }) =>
    typeof n.props?.accessibilityLabel === 'string' && typeof n.props?.onPress === 'function')[0];
  if (!btn) throw new Error(`No card button found in slot ${idx}`);
  fireEvent.press(btn);
};
const pressCards = (ui: ReturnType<typeof render>, run: RunState, cards: RunState['board']) => {
  for (const c of cards) pressBoardIndex(ui, run.board.findIndex(b => b.id === c.id));
};

const runProps = (over: Partial<React.ComponentProps<typeof AdventureRun>>) => ({
  onFinish: jest.fn(), onQuit: jest.fn(), onRestart: jest.fn(), onCoachMarkSeen: jest.fn(), effects: false, ...over,
} as React.ComponentProps<typeof AdventureRun>);

const mkAlly = (playerId: string, name: string, fighter: 'Sly Fox' | 'Panda', over: Partial<NonNullable<CoopCombatSession['state']['allies']>[number]> = {}) => ({
  playerId, name, fighter, hearts: 3, maxHearts: 3, caged: false, rescueProgress: 0, rescueNeeded: 2, connected: true, combo: 0, ...over,
});

beforeEach(() => jest.clearAllMocks());

describe('Adventure UI & FX Bug Fixes (BUG-AUI-01 .. BUG-AUI-23)', () => {
  it('BUG-AUI-01 & BUG-AUI-02: first-mismatch modal renders real ✓/✗ trait checks (never undefined) and does not open on fatal defeat', () => withFakeTimers(() => {
    const save: AdventureSave = { ...createNewSave(), seenCoachMarks: [] };
    const lvl = getLevel('1-2');
    const onCoach = jest.fn();
    const ui = render(wrapSafe(<AdventureRun {...runProps({ level: lvl, save, seed: 42, onCoachMarkSeen: onCoach })} />));
    const run0 = createRun(lvl, save, { seed: 42 });
    pressCards(ui, run0, pickNonSet(run0));
    adv(120);
    expect(ui.queryByTestId('first-mismatch-modal')).toBeTruthy();
    expect(ui.queryAllByText(/✗/).length).toBeGreaterThan(0);
    expect(onCoach).toHaveBeenCalledWith('match:first_mismatch_pause');
    fireEvent.press(ui.getByTestId('first-mismatch-dismiss'));
    adv(100);
    expect(ui.queryByTestId('first-mismatch-modal')).toBeNull();
    ui.unmount();

    const onCoachFatal = jest.fn();
    const foxSave: AdventureSave = { ...save, selectedFighter: 'Sly Fox' };
    const oneHeartLvl = testLevel({ id: '1-2', foes: [{ name: 'Dummy', hp: 100 }], rules: { hearts: 1, timer: undefined } });
    const uiFatal = render(wrapSafe(<AdventureRun {...runProps({ level: oneHeartLvl, save: foxSave, seed: 42, featuresOverride: new Set(['hearts']), onCoachMarkSeen: onCoachFatal })} />));
    const runFatal = createRun(oneHeartLvl, foxSave, { seed: 42, features: new Set(['hearts']) });
    pressCards(uiFatal, runFatal, pickNonSet(runFatal));
    adv(120);
    expect(uiFatal.queryByTestId('first-mismatch-modal')).toBeNull();
    expect(onCoachFatal).not.toHaveBeenCalledWith('match:first_mismatch_pause');
    uiFatal.unmount();
  }));

  it('BUG-AUI-01 & BUG-AUI-03: instant retry resets fight state/overlays cleanly and hint button is disabled while paused', () => withFakeTimers(() => {
    const save: AdventureSave = { ...createNewSave(), selectedFighter: 'Sly Fox', seenCoachMarks: ['match:first_mismatch_pause'], coinsUnlocked: true };
    const oneHeartLvl = testLevel({ id: '1-2', foes: [{ name: 'Dummy', hp: 100 }], rules: { hearts: 1, timer: undefined } });
    const onDefeatRecorded = jest.fn((run: RunState) => ({ result: applyLevelResult(save, oneHeartLvl, 0, run.coins, run), bestDpm: null, fightId: 'f-1', recordAt: Date.now() }));
    const ui = render(wrapSafe(<AdventureRun {...runProps({
      level: oneHeartLvl, save, seed: 77, featuresOverride: new Set(['hearts', 'hints']),
      onDefeatRecorded, onDefeatRetryStart: () => ({ save, relief: {} }),
    })} />));

    fireEvent.press(ui.getByTestId('run-pause'));
    const hintBtnPaused = ui.getByTestId('run-hint');
    expect(hintBtnPaused.props.accessibilityState?.disabled).toBe(true);
    fireEvent.press(hintBtnPaused);
    expect(mockBandCue).not.toHaveBeenCalledWith('hint');

    fireEvent.press(ui.getByTestId('pause-resume'));
    const run0 = createRun(oneHeartLvl, save, { seed: 77, features: new Set(['hearts', 'hints']) });
    pressCards(ui, run0, pickNonSet(run0));
    adv(120); adv(500);
    expect(onDefeatRecorded).toHaveBeenCalledTimes(1);
    fireEvent.press(ui.getByTestId('defeat-retry'));
    expect(ui.queryByTestId('defeat-retry')).toBeNull();
    expect(ui.queryByTestId('first-mismatch-modal')).toBeNull();
    ui.unmount();
  }));

  it('BUG-AUI-04: ChallengeStrip plays 3-star chime only once when met flips false->true, not on subsequent text updates', () => withFakeTimers(() => {
    const save: AdventureSave = { ...createNewSave(), seenCoachMarks: ['match:first_mismatch_pause'] };
    const lvl = testLevel({ id: '1-5', foes: [{ name: 'Dummy', hp: 500 }], rules: { hearts: 5, boardSize: 9 }, challenge: { kind: 'streak', n: 1 } });
    const ui = render(wrapSafe(<AdventureRun {...runProps({ level: lvl, save, seed: 101 })} />));
    mockBandCue.mockClear();

    let sim = createRun(lvl, save, { seed: 101 });
    const set1 = findSet(sim)!;
    pressCards(ui, sim, set1);
    adv(120); adv(500);
    expect(mockBandCue.mock.calls.filter(c => c[0] === 'star').length).toBe(1);

    sim = runReducer(runReducer(sim, { type: 'MATCH', cards: set1, rewards: set1.map(baseCardReward) }), { type: 'REPLACE', ids: set1.map(c => c.id) });
    pressCards(ui, sim, findSet(sim)!);
    adv(120); adv(500);
    expect(mockBandCue.mock.calls.filter(c => c[0] === 'star').length).toBe(1);
    ui.unmount();
  }));

  it('BUG-AUI-05: AdventureMode preserves recording/startSave through DefeatOverlay -> LevelResults -> FightReplay', () => withFakeTimers(() => {
    const save: AdventureSave = {
      ...createNewSave(), selectedFighter: 'Sly Fox', seenCoachMarks: ['match:first_mismatch_pause'],
      stars: { '1-1': 1, '1-2': 1, '1-3': 1 }, effectsOn: false,
    };
    const lvl = getLevel('1-4');
    const hearts = lvl.rules.hearts ?? 3;
    const ui = render(wrapSafe(<AdventureMode initialSave={save} devLevelId="1-4" devSeed={42} coldOpen={false} onExit={jest.fn()} />));
    let sim = createRun(lvl, save, { seed: 42 });
    for (let m = 0; m < hearts; m++) {
      const bad = pickNonSet(sim);
      pressCards(ui, sim, bad);
      adv(120); adv(450);
      sim = runReducer(runReducer(sim, { type: 'INVALID', cards: bad }), { type: 'REPLACE', ids: bad.map(c => c.id) });
    }
    adv(500);
    fireEvent.press(ui.getByTestId('defeat-breakdown'));
    adv(300);
    fireEvent.press(ui.getByTestId('results-replay'));
    expect(ui.queryByTestId('replay-chart')).toBeTruthy();
    expect(ui.queryByTestId('replay-bar-0')).toBeTruthy();
    ui.unmount();
  }));

  it('BUG-AUI-06: useCoopFightSync reconciles batched multi-ally ally_hit without rubber-banding HP and blocks uncharged/double-tap/caged gifts', () => {
    const run0 = createRun(testLevel({ foes: [{ name: 'Boss', hp: 200 }], rules: { hearts: 3 } }), createNewSave(), { seed: 12, overrides: { isCoop: true } });
    const runRef = { current: run0 };
    const dispatched: RunAction[] = [];
    const onSendGift = jest.fn(), onDealDamage = jest.fn();
    const mkSession = (overrides: Partial<CoopCombatSession['state']> = {}): CoopCombatSession => ({
      state: {
        allyName: 'Ally1', allyFighter: 'Sly Fox', allyHearts: 3, allyMaxHearts: 3, allyCaged: false, allyConnected: true, allyCombo: 0,
        localCaged: false, rescueProgress: 0, rescueNeeded: 2,
        allies: [mkAlly('p2', 'Ally1', 'Sly Fox'), mkAlly('p3', 'Ally2', 'Panda')],
        sharedBossHp: 200, sharedBossMaxHp: 200, sharedSynergy: {}, sharedOutcome: 'playing', inboundEvents: [], ...overrides,
      },
      callbacks: { onDealDamage, onParryLanded: jest.fn(), onSynergyDelta: jest.fn(), onHeartStateChange: jest.fn(), onBoardCounterStatus: jest.fn(), onSendGift },
    });

    const conductor = { triggerHeal: jest.fn(), triggerPowerup: jest.fn() };
    const { result, rerender } = renderHook(
      ({ session, run }: { session: CoopCombatSession; run: RunState }) => {
        runRef.current = run;
        return useCoopFightSync({
          coopSession: session, run, runRef, ended: false, isVictory: false, inParryWindup: false, parryCounterAvailable: false,
          dispatch: a => dispatched.push(a), later: () => {}, onClearTaunting: () => {}, conductor,
        });
      },
      { initialProps: { session: mkSession(), run: run0 } },
    );

    const runAfterLocal = { ...run0, totalDamage: 40, matches: 1 };
    rerender({ session: mkSession({ sharedBossHp: 200 }), run: runAfterLocal });
    expect(onDealDamage).toHaveBeenCalledWith(expect.objectContaining({ amount: 40 }));

    act(() => result.current.handleSendCoopGift('wild_card', 'p2'));
    expect(onSendGift).not.toHaveBeenCalled();

    dispatched.length = 0;
    rerender({
      session: mkSession({
        sharedBossHp: 160,
        inboundEvents: [
          { id: 'e1', kind: 'ally_hit', amount: 20, allyName: 'Ally1', allyPlayerId: 'p2' },
          { id: 'e2', kind: 'ally_hit', amount: 20, allyName: 'Ally2', allyPlayerId: 'p3' },
        ],
      }),
      run: runAfterLocal,
    });
    const bossSyncs = dispatched.filter(a => a.type === 'COOP_SYNC_BOSS');
    expect(bossSyncs).toHaveLength(2);
    for (const a of bossSyncs) if (a.type === 'COOP_SYNC_BOSS') expect(a.foeHp).toBe(120);

    const runCharged = { ...runAfterLocal, matches: 3 };
    rerender({ session: mkSession({ sharedBossHp: 160 }), run: runCharged });
    act(() => { result.current.handleSendCoopGift('wild_card', 'p2'); result.current.handleSendCoopGift('wild_card', 'p2'); });
    expect(onSendGift).toHaveBeenCalledTimes(1);

    rerender({ session: mkSession({ giftCharge: 3, giftChargeMax: 3, allies: [mkAlly('p2', 'Ally1', 'Sly Fox', { hearts: 0, caged: true })] }), run: runCharged });
    act(() => result.current.handleSendCoopGift('wild_card', 'p2'));
    expect(onSendGift).toHaveBeenCalledTimes(1);
  });

  it('BUG-AUI-07: CoopAllyHud squad mode refuses to target caged/offline allies and hides gift button when none are eligible', () => {
    const onSendGift = jest.fn();
    const base = { allyFighter: 'Sly Fox' as const, allyName: 'Fox', allyMaxHearts: 3, allyConnected: true, allyCombo: 0, heroSize: 50, giftCharge: 3, giftChargeMax: 3, onSendGift };
    const ui = render(<CoopAllyHud {...base} allyHearts={3} allyCaged={false} allies={[mkAlly('alive', 'LiveFox', 'Sly Fox', { hearts: 2 }), mkAlly('ko', 'DeadPanda', 'Panda', { hearts: 0, caged: true })]} />);
    fireEvent.press(ui.getByTestId('coop-ally-card-ko'));
    fireEvent.press(ui.getByTestId('coop-send-gift-btn'));
    expect(onSendGift).toHaveBeenCalledWith('wild_card', 'alive');

    ui.rerender(<CoopAllyHud {...base} allyHearts={0} allyCaged allies={[mkAlly('a1', 'Fox', 'Sly Fox', { hearts: 0, caged: true }), mkAlly('a2', 'Panda', 'Panda', { hearts: 0, caged: true })]} />);
    expect(ui.queryByTestId('coop-send-gift-btn')).toBeNull();
  });

  it('BUG-AUI-08: DefeatFreezeOverlay does not reset its 300ms timer when parent passes a fresh fatal object with identical fields', () => withFakeTimers(() => {
    const onComplete = jest.fn();
    const mkEl = () => <DefeatFreezeOverlay active fatal={{ anchor: 'hearts', tag: 'OUT OF HEARTS', icon: 'lorc/shining-heart' }} anchors={mockAnchors} stageSize={{ w: 390, h: 720 }} enabled onComplete={onComplete} />;
    const ui = render(mkEl());
    adv(200);
    expect(onComplete).not.toHaveBeenCalled();
    ui.rerender(mkEl());
    adv(DEFEAT_FREEZE_MS - 180);
    expect(onComplete).toHaveBeenCalledTimes(1);
  }));

  it('BUG-AUI-09: GearBelt clears stale trigger badge when next ignition omits that weapon before hold timer expires', () => withFakeTimers(() => {
    const w = getArmoryWeapon('blast-powder')!;
    const Wrap: React.FC<{ ignition: SetIgnition }> = ({ ignition }) => {
      const anchors = useAnchors();
      return <AnchorsProvider value={anchors}><GearBelt weapons={[w]} evolutions={[]} ignition={ignition} active effects width={360} onInspect={jest.fn()} /></AnchorsProvider>;
    };
    const ui = render(<Wrap ignition={mkRealIgnition({ id: 1, beltBadges: { [w.id]: { text: '+12', kind: 'flat' } } })} />);
    expect(ui.queryByText('+12')).toBeTruthy();
    adv(100);
    ui.rerender(<Wrap ignition={mkRealIgnition({ id: 2, beltBadges: {} })} />);
    expect(ui.queryByText('+12')).toBeNull();
  }));

  it('BUG-AUI-10: KillCamOverlay keeps skip-guard & completion timers alive when triggerNow flips after fallback start()', () => withFakeTimers(() => {
    const onSkip = jest.fn(), onImpact = jest.fn();
    const lethalIg = mkRealIgnition({ id: 9, lethal: true, turnDamage: 40 });
    const base = { ignition: lethalIg, victory: true, stars: 3 as const, endReason: 'defeated' as const, isBoss: true, cinemaMode: 'full' as const, impactDelayMs: 100, anchors: mockAnchors, stageSize: { w: 390, h: 720 }, enabled: true, onImpact, onSkip };
    const ui = render(<KillCamOverlay {...base} triggerNow={false} />);
    adv(260);
    expect(onImpact).toHaveBeenCalledTimes(1);
    ui.rerender(<KillCamOverlay {...base} triggerNow />);
    adv(SLOWMO_SKIP_GUARD_MS + 20);
    fireEvent.press(ui.getByTestId('kill-cam-overlay'));
    expect(onSkip).toHaveBeenCalledTimes(1);
  }));

  it('BUG-AUI-11: MultiplierIgnition does not restart tally or replay multStep/multSlam audio when impactMs updates for same ignition', () => withFakeTimers(() => {
    const ig = mkRealIgnition({ id: 5 });
    const ui = render(<MultiplierIgnition ignition={ig} enabled impactMs={260} landSeq={0} />);
    adv(600);
    expect(mockBandCue.mock.calls.filter(c => c[0] === 'multSlam').length).toBe(1);
    ui.rerender(<MultiplierIgnition ignition={ig} enabled impactMs={310} landSeq={0} />);
    adv(600);
    expect(mockBandCue.mock.calls.filter(c => c[0] === 'multSlam').length).toBe(1);
  }));

  it('BUG-AUI-12: Web anchors.windowRect ignores 0x0 / disconnected DOM nodes instead of overwriting valid cached rects', () => {
    jest.useFakeTimers();
    const origOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const { result } = renderHook(() => useAnchors());
      let box = { left: 20, top: 40, width: 100, height: 80 }, connected = true;
      const rootNode = { isConnected: true, getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 800 }) };
      const targetNode = { get isConnected() { return connected; }, getBoundingClientRect: () => box };
      act(() => { result.current.rootRef(rootNode as unknown as View); result.current.ref('foe')(targetNode as unknown as View); jest.advanceTimersByTime(30); });
      expect(result.current.rect('foe')).toEqual({ x: 20, y: 40, w: 100, h: 80 });

      box = { left: 0, top: 0, width: 0, height: 0 };
      act(() => { result.current.measure(); jest.advanceTimersByTime(30); });
      expect(result.current.rect('foe')).toEqual({ x: 20, y: 40, w: 100, h: 80 });

      connected = false; box = { left: 999, top: 999, width: 50, height: 50 };
      act(() => { result.current.measure(); jest.advanceTimersByTime(30); });
      expect(result.current.rect('foe')).toEqual({ x: 20, y: 40, w: 100, h: 80 });
    } finally {
      Object.defineProperty(Platform, 'OS', { value: origOS, configurable: true });
      jest.useRealTimers();
    }
  });

  it('BUG-AUI-13: EvolutionCutIn and fx Tag never compute negative widths when stage size is 0x0', () => {
    const evo = WEAPON_EVOLUTIONS[0];
    const cutUi = render(<EvolutionCutIn evolutions={[{ evolution: evo, weapon: getArmoryWeapon(evo.weaponId)! }]} size={{ w: 0, h: 0 }} onDone={jest.fn()} />);
    expect(JSON.stringify(cutUi.toJSON())).not.toContain('"width":-28');

    const tagUi = render(<Tag at={{ x: 0, y: 0 }} text="Blast Powder" maxX={0} />);
    const flat = StyleSheet.flatten(tagUi.getByTestId('fx-source-tag').props.style);
    expect(flat.width).toBeGreaterThanOrEqual(0);
    expect(flat.left).toBeGreaterThanOrEqual(4);
  });

  it('BUG-AUI-14: Camp Auto-Equip Undo restores only belt/evos without wiping subsequent coin/upgrade edits, and SettingsSheet syncs FightEffectsStorage', () => {
    let latestSave: AdventureSave = {
      ...createNewSave(), coins: 500, coinsUnlocked: true, workshopUnlocked: true,
      armory: ['blast-powder', 'flint-spark', 'mending-charm', 'rainbow-charm'], charms: ['blast-powder', 'flint-spark'], effectsOn: true,
    };
    const onChange = jest.fn((next: AdventureSave) => { latestSave = next; });
    const ui = render(wrapSafe(<Camp save={latestSave} initialTab="armory" onChange={onChange} onClose={jest.fn()} />));
    fireEvent.press(ui.getByTestId('camp-auto-equip'));
    expect(ui.queryByTestId('camp-auto-equip-undo')).toBeTruthy();

    latestSave = { ...latestSave, coins: 260, upgrades: { ...latestSave.upgrades, charm_slot: 1 } };
    ui.rerender(wrapSafe(<Camp save={latestSave} initialTab="armory" onChange={onChange} onClose={jest.fn()} />));
    fireEvent.press(ui.getByTestId('camp-auto-equip-undo'));
    expect(latestSave.charms).toEqual(['blast-powder', 'flint-spark']);
    expect(latestSave.coins).toBe(260);
    expect(latestSave.upgrades.charm_slot).toBe(1);

    fireEvent.press(ui.getByLabelText('Back to camp'));
    FightEffectsStorage.set(true);
    fireEvent.press(ui.getByTestId('camp-open-settings'));
    fireEvent.press(ui.getByTestId('options-effects-toggle'));
    expect(latestSave.effectsOn).toBe(false);
    expect(FightEffectsStorage.get()).toBe(false);
  });

  it('BUG-AUI-15: WeaponExplainer LiveEvolutionCard guards against 0 activeDurationMs/target so scaleX is never NaN', () => {
    const w = getArmoryWeapon('blast-powder')!;
    const evoDef = evolutionsForWeapon(w.id)[0];
    const zeroTimedLive: EvolutionLiveStateVM = {
      weaponId: w.id, evolutionId: evoDef.id, evolutionName: evoDef.name, icon: evoDef.icon, accent: evoDef.accent,
      phase: 'active', conditionShort: 'Test', conditionFull: 'Test condition', effectText: evoDef.tagline,
      lifecycle: 'timed', permanent: false, oneShot: false, progress: 0, target: 0, almostReady: false,
      activeRemainingMs: 0, activeDurationMs: 0, cooldownRemainingMs: 0, triggersThisFight: 1,
    };
    const ui = render(<WeaponExplainer weapon={w} evolutionMode="live" liveEvolution={zeroTimedLive} />);
    expect(JSON.stringify(ui.toJSON())).not.toContain('NaN');
  });

  it('BUG-AUI-16: Permanent & One-Shot Weapon Evolutions never show stale "0s active" / "0s timed" / "· 0s" badges across UnlockReveal, SharedCards, rewards, and FightReplay', () => withFakeTimers(() => {
    const permEvo = WEAPON_EVOLUTIONS.find(e => (e.lifecycle ?? (e.oneShot ? 'one_shot' : 'permanent')) === 'permanent')!;
    const oneShotEvo = WEAPON_EVOLUTIONS.find(e => (e.lifecycle ?? (e.oneShot ? 'one_shot' : 'permanent')) === 'one_shot')!;

    const descPerm = describeUnlockable({ kind: 'evolution', id: permEvo.id });
    expect(descPerm.tease).not.toMatch(/\b0s\b|timed evolution/i);
    expect(descPerm.tease).toMatch(/permanent/i);

    const descOneShot = describeUnlockable({ kind: 'evolution', id: oneShotEvo.id });
    expect(descOneShot.tease).not.toMatch(/\b0s\b|timed evolution/i);
    expect(descOneShot.tease).toMatch(/one-shot/i);

    const chipUi = render(<WeaponEvolutionChip evolution={permEvo} labTier={2} />);
    expect(chipUi.queryByText(/Permanent/)).toBeTruthy();
    expect(chipUi.queryByText(/\b0s\b|\b4s\b/)).toBeNull();

    const rowUi = render(<WeaponEvolutionRow evolution={permEvo} labTier={2} />);
    expect(rowUi.queryByText(/Permanent/)).toBeTruthy();
    expect(rowUi.queryByText(/\b0s\b|\b4s\b/)).toBeNull();

    const osChipUi = render(<WeaponEvolutionChip evolution={oneShotEvo} labTier={1} />);
    expect(osChipUi.queryByText(/One-Shot/)).toBeTruthy();
    expect(osChipUi.queryByText(/\b0s\b|\b2s\b/)).toBeNull();

    const save = createNewSave();
    const revealUi = render(<UnlockReveal unlocks={[{ kind: 'evolution', id: permEvo.id, weaponId: permEvo.weaponId, star: 1, firstEvolution: false }]} save={save} onUseFighter={jest.fn()} onEquipCharm={jest.fn()} onDone={jest.fn()} />);
    fireEvent.press(revealUi.getByTestId('unlock-reveal'));
    adv(600);
    expect(revealUi.queryByText(/0s active/i)).toBeNull();
    expect(revealUi.queryByText(/Permanent/)).toBeTruthy();

    const baseRun = playSet(startFight({ level: getLevel('1-2'), save, seed: 19 }));
    const baseReplay = fightReplayOf(baseRun);
    const evoReplay = {
      ...baseReplay,
      log: [...baseReplay.log, {
        t: 2500, wave: 0, kind: 'set' as const, damage: 25, setDamage: 25, foeHp: Math.max(0, baseRun.foeHp - 25),
        foeMaxHp: baseRun.foeMaxHp, hearts: baseRun.hearts, heartsDelta: 0, coins: 0, coinsDelta: 0,
        lines: [{ type: 'evolution_start' as const, amount: 25, text: permEvo.name, sourceRef: `evo:${permEvo.id}` }],
      }],
    };
    const frUi = render(wrapSafe(<FightReplay replay={evoReplay} save={save} visible onClose={jest.fn()} />));
    const frTree = JSON.stringify(frUi.toJSON());
    expect(frTree).not.toContain('0s active');
    expect(frTree).toContain('Permanent');
    frUi.unmount();
  }));

  it('BUG-AUI-17: UnlockReveal navigation CTAs guard against double-tap duplicate onDone/onOpenArmory calls', () => withFakeTimers(() => {
    const onDone = jest.fn(), onOpenArmory = jest.fn();
    const ui = render(<UnlockReveal unlocks={[{ kind: 'weapon_slot', slotNumber: 4, levelId: '2-5', star: 1 }]} save={createNewSave()} onUseFighter={jest.fn()} onEquipCharm={jest.fn()} onOpenArmory={onOpenArmory} onDone={onDone} />);
    fireEvent.press(ui.getByTestId('unlock-reveal'));
    adv(600);
    const primary = ui.getByTestId('unlock-primary');
    fireEvent.press(primary); fireEvent.press(primary);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onOpenArmory).toHaveBeenCalledTimes(1);
  }));

  it('BUG-AUI-18: LevelResults tap-to-skip cancels pending star/coinRoll audio timers and TurnOver snaps cleanly when reduced flips true mid-turn', () => withFakeTimers(() => {
    const face = (s: boolean) => <Text>{s ? 'REVEALED' : 'SECRET'}</Text>;
    const turnUi = render(<TurnOver shown={false} delay={500} reduced={false} testID="turnover-test" face={face} />);
    expect(turnUi.queryByText('SECRET')).toBeTruthy();
    turnUi.rerender(<TurnOver shown delay={500} reduced={false} testID="turnover-test" face={face} />);
    turnUi.rerender(<TurnOver shown delay={500} reduced testID="turnover-test" face={face} />);
    expect(turnUi.queryByText('REVEALED')).toBeTruthy();

    const save: AdventureSave = { ...createNewSave(), coinsUnlocked: true };
    const lvl = getLevel('1-2');
    const run: RunState = { ...playSet(startFight({ level: lvl, save, seed: 7 })), status: 'won', foeHp: 0, coins: 25 };
    mockBandCue.mockClear();
    const lr = render(wrapSafe(<LevelResults level={lvl} run={run} stars={3} result={applyLevelResult(save, lvl, 3, 25, run)} bestDpm={null} unlocksRevealed nextLevel={null} nextUnlocked={false} onNext={jest.fn()} onRetry={jest.fn()} onMap={jest.fn()} onCamp={jest.fn()} />));
    fireEvent.press(lr.getByTestId('results-title'));
    adv(4000);
    expect(mockBandCue).not.toHaveBeenCalledWith('starSwoosh', expect.anything());
    expect(mockBandCue).not.toHaveBeenCalledWith('coinRoll', expect.anything());
    lr.unmount();
  }));

  it('BUG-AUI-19: BattleDamageStory stops crescendo timers on collapse, notifies onInteract on row tap, syncs liveTotal on story swap, and uses unique sanitized SVG gradient IDs', () => withFakeTimers(() => {
    const save = createNewSave(), lvl = getLevel('1-2');
    const story1 = buildDamageStory(playSet(startFight({ level: lvl, save, seed: 9 })));
    const story2 = buildDamageStory(playSet(playSet(startFight({ level: lvl, save, seed: 10 }))));
    const onInteract = jest.fn();

    const ui = render(<BattleDamageStory story={story1} defaultExpanded startDelayMs={0} active onInteract={onInteract} />);
    expect(JSON.stringify(ui.toJSON())).not.toContain('"id":"grad-set:');
    fireEvent.press(ui.getByTestId('battle-damage-story-row-0'));
    expect(onInteract).toHaveBeenCalledTimes(1);

    mockBandStoryBeat.mockClear(); mockBandStoryClimax.mockClear();
    fireEvent.press(ui.getByTestId('battle-damage-story-toggle'));
    adv(4000);
    expect(mockBandStoryBeat).not.toHaveBeenCalled();
    expect(mockBandStoryClimax).not.toHaveBeenCalled();

    ui.rerender(<BattleDamageStory story={story2} defaultExpanded={false} startDelayMs={0} active reduced onInteract={onInteract} />);
    fireEvent.press(ui.getByTestId('battle-damage-story-toggle'));
    expect(ui.getByTestId('battle-damage-story-total').props.children).toEqual([Math.round(story2.totalDamage).toLocaleString(), ' Damage']);
    ui.unmount();
  }));

  it('BUG-AUI-20: FieldGuide evolution counts match filtered list predicates and FightReplay copyJson guards unmounted/closed resolution', async () => {
    const evoA = WEAPON_EVOLUTIONS[0].id, evoB = WEAPON_EVOLUTIONS[1].id;
    const save: AdventureSave = { ...createNewSave(), unlockedWeaponEvolutions: [evoA], discoveredEvolutions: [evoA, evoB, 'retired-evo-id'] };
    const fg = render(wrapSafe(<FieldGuide save={save} onClose={jest.fn()} />));
    fireEvent.press(fg.getByTestId('guide-tab-evolutions'));
    expect(fg.queryByText('Triggered (1)')).toBeTruthy();
    expect(fg.queryByText('Triggered (3)')).toBeNull();
    fg.unmount();

    let resolveCopy!: (ok: boolean) => void;
    mockCopyToClipboard.mockImplementationOnce(() => new Promise<boolean>(res => { resolveCopy = res; }));
    const run = playSet(startFight({ level: getLevel('1-2'), save, seed: 11 }));
    const fr = render(wrapSafe(<FightReplay run={run} replay={fightReplayOf(run)} save={save} visible onClose={jest.fn()} />));
    fireEvent.press(fr.getByTestId('replay-copy-json'));
    fr.unmount();
    await act(async () => { resolveCopy(true); await Promise.resolve(); });
    expect(mockCopyToClipboard).toHaveBeenCalledTimes(1);
  });

  it('BUG-AUI-21: StoryIntro, MechanicIntro, FriendRescueModal, and StoryEndingModal block double-fire', () => withFakeTimers(() => {
    const save = createNewSave();
    const cases: { el: React.ReactElement; id: string; fn: jest.Mock; tickMs?: number }[] = [
      { el: <StoryIntro fighter="Orange Tabby" onDone={jest.fn()} />, id: 'story-skip', fn: jest.fn(), tickMs: 500 },
      { el: <MechanicIntro mechanic={MECHANICS.set_parry} quiz={false} onClose={jest.fn()} />, id: 'mechanic-intro-ok', fn: jest.fn() },
      { el: <FriendRescueModal keyDef={MAP_KEYS[0]} save={save} onRescue={jest.fn()} onUseFighter={jest.fn()} onClose={jest.fn()} />, id: 'rescue-confirm-btn', fn: jest.fn() },
      { el: <StoryEndingModal visible save={save} onDone={jest.fn()} onOpenSummit={jest.fn()} />, id: 'ending-skip', fn: jest.fn() },
    ];
    const [onStoryDone, onLessonDone, onRescue, onEndingDone] = cases.map(c => c.fn);
    cases[0].el = <StoryIntro fighter="Orange Tabby" onDone={onStoryDone} />;
    cases[1].el = <MechanicIntro mechanic={MECHANICS.set_parry} quiz={false} onClose={onLessonDone} />;
    cases[2].el = <FriendRescueModal keyDef={MAP_KEYS[0]} save={save} onRescue={onRescue} onUseFighter={jest.fn()} onClose={jest.fn()} />;
    cases[3].el = <StoryEndingModal visible save={save} onDone={onEndingDone} onOpenSummit={jest.fn()} />;
    for (const c of cases) {
      const ui = render(wrapSafe(c.el));
      const btn = ui.getByTestId(c.id);
      fireEvent.press(btn); fireEvent.press(btn);
      if (c.tickMs) adv(c.tickMs);
      expect(c.fn).toHaveBeenCalledTimes(1);
      ui.unmount();
    }
  }));

  it('BUG-AUI-22 (RT-04): SynergyGraphStudio, FightReplay, and BattleHistory use Pressable hit overlays with ZERO onPress on SVG primitives', () => {
    const synUi = render(wrapSafe(<SynergyGraphStudio onBack={jest.fn()} />));
    const synCircles = synUi.UNSAFE_root.findAllByType('Circle' as unknown as React.ComponentType);
    expect(synCircles.length).toBeGreaterThan(0);
    for (const c of synCircles) expect(c.props.onPress).toBeUndefined();
    const beforeSynJson = JSON.stringify(synUi.toJSON());
    fireEvent.press(synUi.getByTestId(`synergy-node-${SYNERGY_ATTR_IDS[1]}`));
    expect(JSON.stringify(synUi.toJSON())).not.toBe(beforeSynJson);
    synUi.unmount();

    const save = createNewSave();
    const run = playSet(playSet(startFight({ level: getLevel('1-2'), save, seed: 33 })));
    const frUi = render(wrapSafe(<FightReplay run={run} replay={fightReplayOf(run)} save={save} visible onClose={jest.fn()} />));
    for (const r of frUi.UNSAFE_root.findAllByType('Rect' as unknown as React.ComponentType)) expect(r.props.onPress).toBeUndefined();
    fireEvent.press(frUi.getByTestId('replay-bar-0'));
    frUi.unmount();

    const rec = battleRecord(getLevel('1-2'), run, { at: Date.now(), stars: 2, coins: 10, fightId: 'bh-1' });
    const bhUi = render(wrapSafe(<BattleHistory history={[rec]} save={save} />));
    for (const r of bhUi.UNSAFE_root.findAllByType('Rect' as unknown as React.ComponentType)) expect(r.props.onPress).toBeUndefined();
    const beforeBhJson = JSON.stringify(bhUi.toJSON());
    fireEvent.press(bhUi.getByTestId('history-chart-bar-0'));
    expect(JSON.stringify(bhUi.toJSON())).not.toBe(beforeBhJson);
    bhUi.unmount();
  });

  it('BUG-AUI-23 (RT-05): CritterGallery studio header uses wrapping responsive layout instead of fixed 48px non-wrapping row', () => {
    const ui = render(wrapSafe(<CritterGallery mode="studio" />));
    const rightStyle = StyleSheet.flatten(ui.getByTestId('studio-eyebrow-right').props.style);
    const barStyle = StyleSheet.flatten(ui.getByTestId('studio-eyebrow').props.style);
    expect(rightStyle?.flexWrap).toBe('wrap');
    expect(barStyle?.flexWrap).toBe('wrap');
    expect(barStyle?.height).toBeUndefined();
    expect(barStyle?.minHeight).toBe(48);
    ui.unmount();
  });
});
