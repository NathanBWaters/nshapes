/**
 * Verification & regression suite for the TrioEvo Full-Game Unification V2 Sweep (D1–D10).
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import GameBoard from '@/components/GameBoard';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS, getWeaponEvolution } from '@/adventure/data/evolutions';
import { SYNERGY_ATTR_IDS, SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS, WEAPON_SYNERGY_PROFILES } from '@/adventure/data/synergy';
import { isCardMarked, isCardSticky } from '@/adventure/engine/cardPredicates';
import { buildBalatroBreakdown } from '@/adventure/fx/MultiplierIgnition';
import { BASE_PATIENCE_MS, MIN_PATIENCE_MS, patientWindowMs } from '@/adventure/engine/passives';
import { createRun, runReducer } from '@/adventure/engine/run';
import { canSelectCard, isCardSelectable } from '@/adventure/engine/sets';
import { beltSynergyOverlapWithOrder, effectiveWeaponSynergyAttrs, understudyMirrorTargetId } from '@/adventure/loadout';
import type { AdventureSave, FeatureFlag, FoeDef, LevelRules, RunState, SynergyAttrId } from '@/adventure/types';
import { alertsOf } from '@/audio/fightAudio';
import type { Card, Color, Shape } from '@/types';
import { createTrapWeaver } from '@/utils/enemies/tier1/trapWeaver';
import { createVenomousCobra } from '@/utils/enemies/tier2/venomousCobra';
import { ALL_FEATURES, eventsOf, relic, testLevel, testSave, withWeapons } from './testUtils/adventureFight';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) => ReactActual.createElement(View, { testID: `mock-icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

const mkCard = (id: string, shape: Shape, color: Color, number: 1 | 2 | 3, extra: Partial<Card> = {}): Card =>
  ({ id, shape, color, number, shading: 'solid', selected: false, ...extra });

const cleanBoard = (): Card[] => [
  mkCard('c0', 'oval', 'red', 1), mkCard('c1', 'oval', 'red', 2), mkCard('c2', 'oval', 'red', 3),
  mkCard('c3', 'diamond', 'green', 1), mkCard('c4', 'diamond', 'green', 2), mkCard('c5', 'diamond', 'green', 3),
  mkCard('c6', 'squiggle', 'purple', 1), mkCard('c7', 'squiggle', 'purple', 2), mkCard('c8', 'squiggle', 'purple', 3),
  mkCard('c9', 'oval', 'green', 1), mkCard('c10', 'diamond', 'purple', 2), mkCard('c11', 'squiggle', 'red', 3),
];

const startV2Fight = (
  charms: string[] = [], equippedEvolutions: Record<string, string> = {},
  opts?: { fighter?: AdventureSave['selectedFighter']; foes?: FoeDef[]; rules?: Partial<LevelRules>; features?: FeatureFlag[]; seed?: number; weaponLevel?: number },
): RunState => {
  const level = testLevel({
    id: '4-5', foes: opts?.foes ?? [{ name: 'V2 Dummy', hp: 500_000 }],
    rules: { boardSize: 12, timer: 180, attributes: ['shape', 'color', 'number'], ...(opts?.rules ?? {}) },
  });
  const legacyWeaponTiers = Object.fromEntries(charms.map(w => [w, Math.max(0, (opts?.weaponLevel ?? 3) - 1)]));
  const save = testSave({
    selectedFighter: opts?.fighter ?? 'Axolotl', stars: { '1-10': 3, '2-10': 3 },
    armory: charms, charms, legacyWeaponTiers, unlockedWeaponEvolutions: Object.values(equippedEvolutions), equippedEvolutions,
  });
  return createRun(level, save, { features: new Set(opts?.features ?? ALL_FEATURES), seed: opts?.seed ?? 17 });
};

const matchAndReplace = (s: RunState, cards: Card[], hinted?: boolean): RunState => {
  const next = runReducer(s, { type: 'MATCH', cards, hinted });
  return next.status === 'playing' && next.replacing.length > 0 ? runReducer(next, { type: 'REPLACE', ids: [...next.replacing] }) : next;
};
const triggerEvo = (s: RunState, weaponId: string) => runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId });
const miss038 = (s: RunState) => runReducer(s, { type: 'INVALID', cards: [s.board[0], s.board[3], s.board[8]] });

describe('D1 — Card Power vs. Permanent Board Slot Power', () => {
  it('empowerBoard writes canonical card.bonusPoints (no card.charge), triggers bonusCardMatched, bumps board_power, and fires Corgi Fetch', () => {
    let s = withWeapons(startV2Fight([], {}, { fighter: 'Corgi', seed: 11 }), relic([
      { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'empowerBoard', amount: 3 }], callout: 'Empowered!' },
      { trigger: { on: 'bonusCardMatched' }, effects: [{ do: 'damage', amount: 11 }], callout: 'PowerPaid!' },
    ]));
    s = matchAndReplace({ ...s, board: cleanBoard() }, cleanBoard().slice(0, 3));
    const powered = s.board.filter(c => (c.bonusPoints ?? 0) >= 3);
    expect(powered.length).toBeGreaterThanOrEqual(6);
    for (const c of powered) { expect('charge' in c).toBe(false); expect(c.bonusPoints).toBeGreaterThanOrEqual(3); }
    const set2 = s.board.slice(3, 6);
    expect(set2.every(c => (c.bonusPoints ?? 0) >= 3)).toBe(true);
    const after2 = matchAndReplace(s, set2);
    expect(after2.synergy.board_power).toBeGreaterThan(s.synergy.board_power);
    expect(after2.events.some(e => e.text === 'PowerPaid!')).toBe(true);
    expect(after2.events.some(e => e.type === 'fetch')).toBe(true);
  });

  it('base Mirror Shard stamps +1 permanent Board Slot Power (slotBonus) onto reused slots', () => {
    let s: RunState = { ...startV2Fight(['mirror-shard'], {}, { fighter: 'Axolotl', seed: 23 }), board: cleanBoard(), slotBonus: Array(12).fill(0) };
    s = matchAndReplace(s, s.board.slice(0, 3));
    const reused = [mkCard('re0', 'oval', 'red', 1), mkCard('re1', 'oval', 'red', 2), mkCard('re2', 'oval', 'red', 3)];
    const after = matchAndReplace({ ...s, board: [...reused, ...s.board.slice(3)] }, reused);
    expect([after.slotBonus?.[0], after.slotBonus?.[1], after.slotBonus?.[2]].every(v => (v ?? 0) >= 1)).toBe(true);
    expect(after.board[0].id).not.toBe('re0');
  });
});

describe('D2 — Unified Overshield & Nine Lives', () => {
  it('consumes waveShields before persistent shields, blocks ANY heart loss (mistake, trap, thorns, Hot Potato, unparried strike), emits shieldBlocked & bumps shields', () => {
    let s = withWeapons(startV2Fight([], {}, {
      fighter: 'Axolotl',
      foes: [{ name: 'Parry Foe', hp: 500_000, parry: { attackName: 'Slam', icon: 'lorc/cat', counter: { kind: 'any' }, cooldownMs: 8000, windupMs: 5000, perfectWindowMs: 1500, penalty: 'heart' } }],
    }), relic([{ trigger: { on: 'shieldBlocked' }, effects: [{ do: 'damage', amount: 17 }], callout: 'ShieldBash!' }]));
    s = { ...s, board: cleanBoard(), hearts: 4, maxHearts: 4, waveShields: 1, shields: 4 };

    s = miss038(s);
    expect([s.waveShields, s.shields, s.hearts]).toEqual([0, 4, 4]);
    expect(eventsOf(s, 'shield_blocked').length).toBeGreaterThanOrEqual(1);
    expect(s.events.some(e => e.text === 'ShieldBash!')).toBe(true);
    expect(s.synergy.shields).toBeGreaterThanOrEqual(1);

    const b1 = [...s.board];
    b1[4] = { ...b1[4], hasCountdown: true, countdownTimer: 0.4 };
    s = runReducer({ ...s, board: b1, timeBombIds: [b1[4].id] }, { type: 'TICK', ms: 600 });
    expect([s.shields, s.hearts]).toEqual([3, 4]);

    const b2 = [...s.board];
    b2[5] = { ...b2[5], thornAt: s.elapsedMs + 500 };
    s = runReducer({ ...s, board: b2 }, { type: 'TICK', ms: 600 });
    expect([s.shields, s.hearts]).toEqual([2, 4]);

    s = runReducer({ ...s, parry: { ...s.parry!, phase: 'windup', msLeft: 400, durationMs: 5000, warned: true } }, { type: 'TICK', ms: 500 });
    expect([s.shields, s.hearts]).toEqual([1, 4]);

    s = miss038(s);
    expect([s.shields, s.hearts]).toEqual([0, 4]);
  });

  it('Shield-blocked mistakes cleanly skip onMistakeGear (no Glass Sword shatter, Snowball halve, Greedy Chest reset, or Hot Potato bite)', () => {
    let s = startV2Fight(['glass-sword', 'snowball', 'greedy-chest', 'hot-potato'], {}, { fighter: 'Axolotl' });
    const board = cleanBoard();
    board[7] = { ...board[7], hot: true };
    board[8] = { ...board[8], chest: 12 };
    s = { ...s, board, hearts: 4, maxHearts: 4, shields: 1, waveShields: 0, gear: { ...s.gear, glassBroken: false, snowball: 4, potatoAtMs: s.elapsedMs + 9000 } };
    const after = miss038(s);
    expect([after.shields, after.hearts, after.gear.glassBroken, after.gear.snowball, after.board[8].chest]).toEqual([0, 4, false, 4, 12]);
    expect(after.board.some(c => c.hot)).toBe(true);
    expect(after.events.some(e => e.text?.includes('Hot Potato'))).toBe(false);
  });

  it('forfeitShield spends Shield to execute thenEffects and Nine Lives emits nineLives & bumps vitality', () => {
    let s = withWeapons(startV2Fight([], {}, { fighter: 'Axolotl' }), relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'forfeitShield', amount: 1, thenEffects: [{ do: 'damage', amount: 30 }] }], callout: 'ShieldShatter!' }]));
    s = { ...s, board: cleanBoard(), shields: 2, waveShields: 0 };
    const hpBefore = s.foeHp;
    s = matchAndReplace(s, s.board.slice(0, 3));
    expect(s.shields).toBe(1);
    expect(hpBefore - s.foeHp).toBeGreaterThanOrEqual(36);

    let tabby = withWeapons(startV2Fight([], {}, { fighter: 'Orange Tabby' }), relic([{ trigger: { on: 'nineLives' }, effects: [{ do: 'damage', amount: 22 }], callout: 'CatSaved!' }]));
    tabby = { ...tabby, board: cleanBoard(), hearts: 1, maxHearts: 4, shields: 0, waveShields: 0 };
    const vitBefore = tabby.synergy.vitality;
    tabby = miss038(tabby);
    expect(tabby.hearts).toBeGreaterThanOrEqual(1);
    expect(tabby.events.some(e => e.type === 'nine_lives')).toBe(true);
    expect(tabby.events.some(e => e.text === 'CatSaved!')).toBe(true);
    expect(tabby.synergy.vitality).toBeGreaterThan(vitBefore);
  });
});

describe('D3 — Manual Hint Ownership & Cosmetic Tutorial Glow', () => {
  it('USE_HINT populates manualHintCardIds, stamps isHint, and clears growthMemo.lastHintAtMs immediately on hinted match', () => {
    let s = startV2Fight([], {}, { fighter: 'Axolotl' });
    s = runReducer({ ...s, board: cleanBoard(), stats: { ...s.stats, hints: 2, maxHints: 2 } }, { type: 'USE_HINT' });
    expect(s.manualHintCardIds).toHaveLength(3);
    const hintedCards = s.board.filter(c => s.manualHintCardIds.includes(c.id));
    expect(hintedCards).toHaveLength(3);
    expect(hintedCards.every(c => c.isHint)).toBe(true);
    expect(s.growthMemo.lastHintAtMs).not.toBeNull();
    s = matchAndReplace(s, hintedCards, true);
    expect(s.manualHintCardIds).toEqual([]);
    expect(s.growthMemo.lastHintAtMs).toBeNull();
  });

  it('GameBoard tutorialGlowCardIds marks onMatch hinted=true for helped_sets telemetry without mutating card.isHint', () => {
    jest.useFakeTimers();
    try {
      const board = cleanBoard();
      const onMatch = jest.fn();
      const view = render(React.createElement(GameBoard, {
        cards: board, playerStats: startV2Fight().stats, weapons: [], isPlayerTurn: true,
        activeAttributes: ['shape', 'color', 'number'], onMatch, onInvalidSelection: jest.fn(),
        tutorialGlowCardIds: [board[0].id, board[1].id, board[2].id], manualHintCardIds: [],
      }));
      for (const id of ['card-oval-red-1-solid', 'card-oval-red-2-solid', 'card-oval-red-3-solid']) fireEvent.press(view.getByTestId(id));
      act(() => { jest.advanceTimersByTime(150); });
      expect(onMatch).toHaveBeenCalledTimes(1);
      expect((onMatch.mock.calls[0][0] as Card[]).every(c => !c.isHint)).toBe(true);
      expect(onMatch.mock.calls[0][3]?.hinted).toBe(true);
    } finally { jest.useRealTimers(); }
  });
});

describe('D4 — Canonical Echo Set Contract & Mark/Sticky Loose Ends', () => {
  it('reserves nextSetMultiplier & Fox Hot Streak for manual Sets, folds T.echoSet directly into Echo damage, fires Tightrope on Echo, and keeps Nth/Big Scoop/Zoomies/Jackpot manual-only', () => {
    let fox = withWeapons(startV2Fight(['tightrope'], {}, { fighter: 'Sly Fox', seed: 19 }), relic([
      { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }], callout: 'EchoNow!' },
      { trigger: { on: 'echoSet' }, effects: [{ do: 'damage', amount: 9 }], callout: 'EchoBoost!' },
      { trigger: { on: 'everyNthSet', n: 2 }, effects: [{ do: 'damage', amount: 40 }], callout: 'ManualOnly2!' },
    ]));
    const echoBoard = cleanBoard().map((c, i) => (i >= 6 ? { ...c, isDud: true } : c));
    fox = { ...fox, board: echoBoard, nextSetMultiplier: 2, passive: { ...fox.passive, hotStreak: true } };
    const after1 = matchAndReplace(fox, fox.board.slice(0, 3));
    expect(after1.events.some(e => e.text === 'ManualOnly2!')).toBe(false);
    expect(after1.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
    expect(after1.events.filter(e => e.text === 'Tightrope').length).toBeGreaterThanOrEqual(2);
    const bd = buildBalatroBreakdown(after1.lastSetIgnition!);
    expect(bd.finalBonus).toBeGreaterThanOrEqual(23 * 5);
    expect(bd.finalBonus).toBeLessThan(40 * 5);

    const prime = { ...withWeapons(startV2Fight([], {}, { fighter: 'Sly Fox', seed: 31 }), relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'nextSetMultiplier', times: 2 }, { do: 'autoSet' }], callout: 'PrimeThenEcho!' }])), board: cleanBoard() };
    const afterPrime = matchAndReplace(prime, prime.board.slice(0, 3));
    expect([afterPrime.fightMetrics.echoes, afterPrime.nextSetMultiplier]).toEqual([1, 2]);

    const autoEcho = (fighter: AdventureSave['selectedFighter'], seed: number, extraPassive?: Partial<RunState['passive']>) => {
      let r = withWeapons(startV2Fight([], {}, { fighter, seed }), relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }] }]));
      r = { ...r, board: cleanBoard(), passive: { ...r.passive, ...extraPassive } };
      return matchAndReplace(r, r.board.slice(0, 3));
    };
    const axAfter = autoEcho('Axolotl', 29, { scoopIn: 4 });
    expect([axAfter.fightMetrics.echoes, axAfter.passive.scoopIn]).toEqual([1, 3]);
    const corgiAfter = autoEcho('Corgi', 33, { zoomiesIn: 4 });
    expect([corgiAfter.fightMetrics.echoes, corgiAfter.passive.zoomiesIn]).toEqual([1, 3]);
    const pandaAfter = autoEcho('Panda', 37);
    expect([pandaAfter.manualMatches, pandaAfter.matches]).toEqual([1, 2]);
  });

  it('purgeMarks clears & cashes all 7 unified Mark flavors (including rotating Bounty Poster) and Tar Pit clears non-Piñata health on row change', () => {
    let s = withWeapons(startV2Fight(['bounty-poster'], {}, { fighter: 'Axolotl', seed: 41 }), relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'purgeMarks', damageEach: 5 }], callout: 'PurgeAll!' }]));
    const board = cleanBoard();
    board[3] = { ...board[3], marked: true };
    board[4] = { ...board[4], magnet: true };
    board[5] = { ...board[5], chest: 10 };
    board[6] = { ...board[6], hot: true };
    board[7] = { ...board[7], doubler: true };
    board[8] = { ...board[8], bounty: 12, health: 2 };
    board[9] = mkCard('wanted-red', 'oval', 'red', 1);
    const after = matchAndReplace({ ...s, board, gear: { ...s.gear, bounty: { attribute: 'color', value: 'red', left: 3 } } }, board.slice(0, 3));
    expect([after.board[3].marked, after.board[4].magnet, after.board[6].hot, after.board[7].doubler].every(v => !v)).toBe(true);
    expect([after.board[5].chest, after.board[8].bounty]).toEqual([undefined, undefined]);
    expect(after.gear.bounty?.value).not.toBe('red');
    expect(after.board.slice(3, 9).every(c => !isCardMarked(c, null))).toBe(true);

    let tar = startV2Fight(['tar-pit'], {}, { fighter: 'Axolotl', weaponLevel: 1, foes: [{ name: 'W1', hp: 10 }, { name: 'W2', hp: 500 }] });
    const tb = cleanBoard();
    tb[0] = { ...tb[0], tar: 1, health: 2 };
    tb[1] = { ...tb[1], tar: 1, health: 2 };
    tb[2] = { ...tb[2], tar: 1, health: 2, bounty: 10 };
    const nextWave = runReducer({ ...tar, board: tb, gear: { ...tar.gear, tarRow: 0 }, foeHp: 0, status: 'intermission' }, { type: 'NEXT_WAVE' });
    const newRow = nextWave.gear.tarRow ?? -1;
    nextWave.board.forEach((c, idx) => { if (Math.floor(idx / 3) !== newRow && !(c.bounty && c.bounty > 0)) expect(isCardSticky(c)).toBe(false); });
    expect([nextWave.board[2].bounty, nextWave.board[2].health]).toEqual([10, 2]);
  });
});

describe('D5 — Unified Patience (4s Base) & Real-Time Deep Freeze', () => {
  it('patientWindowMs defaults to 4000ms and realElapsedMs keeps advancing during Deep Freeze', () => {
    const baseRun = startV2Fight([], {}, { fighter: 'Emperor Penguin' });
    expect([BASE_PATIENCE_MS, MIN_PATIENCE_MS, patientWindowMs(baseRun as never)]).toEqual([4000, 2500, 4000]);
    const s = runReducer({ ...baseRun, board: cleanBoard(), frozenMs: 8000, timeLeft: 100, elapsedMs: 1000, realElapsedMs: 1000, lastMatchRealMs: 1000 }, { type: 'TICK', ms: 5500 });
    expect([s.timeLeft, s.realElapsedMs]).toEqual([100, 6500]);
    const afterSet = matchAndReplace(s, s.board.slice(0, 3));
    expect(eventsOf(afterSet, 'patience').length).toBeGreaterThanOrEqual(1);
    expect(afterSet.fightMetrics.patientSets).toBeGreaterThanOrEqual(1);
  });
});

describe('D6 — cleanseBoard Full Board Wipe & Canonical Bomb Timer Seconds', () => {
  it('cleanseBoard destroys every card via wipeBoard, triggering board_wipe and trapDefused on swept bombs/snares', () => {
    const s = withWeapons(startV2Fight([], {}, { fighter: 'Axolotl' }), relic([
      { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'cleanse' }], callout: 'CleanseWipe!' },
      { trigger: { on: 'trapDefused' }, effects: [{ do: 'damage', amount: 13 }], callout: 'DefusedPay!' },
    ]));
    const board = cleanBoard();
    board[5] = { ...board[5], hasBomb: true, bombTimer: 9 };
    board[6] = { ...board[6], snare: 'right' };
    const oldIds = new Set(board.map(c => c.id));
    const after = matchAndReplace({ ...s, board }, board.slice(0, 3));
    expect(eventsOf(after, 'board_wipe').length).toBeGreaterThanOrEqual(1);
    expect(after.synergy.board_wipe).toBeGreaterThanOrEqual(1);
    expect(after.events.some(e => e.text === 'DefusedPay!')).toBe(true);
    expect(after.board.every(c => !oldIds.has(c.id))).toBe(true);
  });

  it('enemy bombTimer uses canonical seconds (never 10000s) across Trap Weaver, Venomous Cobra, and alertsOf', () => {
    const startRes = createTrapWeaver().onRoundStart(cleanBoard());
    expect(startRes.cardModifications[0]?.changes).toMatchObject({ hasBomb: true, bombTimer: 10 });
    const spy = jest.spyOn(Math, 'random').mockReturnValue(0.01);
    const drawn = createVenomousCobra().onCardDraw(mkCard('c-draw', 'oval', 'red', 1));
    spy.mockRestore();
    expect([drawn.hasBomb, drawn.bombTimer]).toEqual([true, 10]);
    const base = startV2Fight();
    const b = cleanBoard();
    b[0] = { ...b[0], hasBomb: true, bombTimer: 4 };
    expect(alertsOf({ ...base, board: b }).bombSoon).toBe(true);
    b[0] = { ...b[0], hasBomb: true, bombTimer: 9 };
    expect(alertsOf({ ...base, board: b }).bombSoon).toBe(true);
    b[0] = { ...b[0], hasBomb: true, bombTimer: 10 };
    expect(alertsOf({ ...base, board: b }).bombSoon).toBe(false);
  });
});

describe('D7 — Chain Gang Real Links', () => {
  it('Chain Gang creates real BoardConnection Links and bumps synergy.links (NOT synergy.marks)', () => {
    const s = startV2Fight(['chain-gang'], {}, { fighter: 'Axolotl', seed: 5 });
    expect(s.connections.length).toBeGreaterThanOrEqual(1);
    expect(s.connections[0].positionA).toBeGreaterThanOrEqual(0);
    expect(s.connections[0].positionB).toBeGreaterThanOrEqual(0);
    expect(s.synergy.links).toBeGreaterThanOrEqual(1);
    expect(s.synergy.marks).toBe(0);
    expect(WEAPON_SYNERGY_PROFILES['chain-gang'].enables).toContain('links');
    expect(WEAPON_SYNERGY_PROFILES['chain-gang'].enables).not.toContain('marks');
  });
});

describe('D8 — 30-Node Synergy Graph, Untimed addTime Fallback & Understudy Mirror', () => {
  it('has 30/30 valid Synergy nodes (including time, shields & evolutions) passing all density invariants', () => {
    expect([SYNERGY_ATTR_IDS.length, Object.keys(SYNERGY_ATTR_META).length, SYNERGY_FILTER_GROUPS.length]).toEqual([30, 30, 24]);
    for (const k of ['time', 'shields', 'evolutions'] as const) expect(SYNERGY_ATTR_IDS).toContain(k);
    const counts = new Map<SynergyAttrId, { bridges: number; weapons: Set<string>; en: number; pa: number; an: number }>(
      SYNERGY_ATTR_IDS.map(id => [id, { bridges: 0, weapons: new Set(), en: 0, pa: 0, an: 0 }]),
    );
    const tally = (wId: string, en: readonly SynergyAttrId[], pa: readonly SynergyAttrId[], an: readonly SynergyAttrId[]) => {
      const [eS, pS, aS] = [new Set(en), new Set(pa), new Set(an)];
      const all = new Set<SynergyAttrId>([...eS, ...pS, ...aS]);
      for (const a of eS) counts.get(a)!.en += 1;
      for (const a of pS) counts.get(a)!.pa += 1;
      for (const a of aS) counts.get(a)!.an += 1;
      if (all.size >= 2) for (const a of all) { counts.get(a)!.bridges += 1; counts.get(a)!.weapons.add(wId); }
    };
    for (const wId of ALL_ARMORY_WEAPON_IDS) { const p = WEAPON_SYNERGY_PROFILES[wId]; tally(wId, p.enables, p.payoffs, p.anti); }
    for (const evo of WEAPON_EVOLUTIONS) tally(evo.weaponId, evo.enables ?? [], evo.payoffs ?? [], evo.anti ?? []);
    for (const id of SYNERGY_ATTR_IDS) {
      const sc = counts.get(id)!;
      expect(sc.bridges).toBeGreaterThanOrEqual(8);
      expect(sc.weapons.size).toBeGreaterThanOrEqual(6);
      expect(sc.en).toBeGreaterThanOrEqual(4);
      expect(sc.pa).toBeGreaterThanOrEqual(4);
      expect(sc.an).toBeGreaterThanOrEqual(2);
    }
  });

  it('addTime on untimed levels (timeLeft === null) converts Time to Time Surge bonus damage without extending permanent evolutions', () => {
    let s = startV2Fight(['blast-powder'], { 'blast-powder': 'blast-powder:supernova-core' }, { rules: { timer: undefined, moves: 20 } });
    expect(s.timeLeft).toBeNull();
    s = runReducer(triggerEvo(s, 'blast-powder'), { type: 'TICK', ms: 4000 });
    const remBefore = s.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!.activeRemainingMs;
    s = { ...withWeapons(s, relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'time', seconds: 4 }], callout: 'UntimedTime!' }])), board: cleanBoard() };
    const after = matchAndReplace(s, s.board.slice(0, 3));
    const evoAfter = after.weaponEvolutions.find(e => e.weaponId === 'blast-powder')!;
    expect(evoAfter.activeRemainingMs).toBe(remBefore);
    expect(evoAfter.ascensionTier ?? 1).toBe(1);
    expect(after.synergy.time).toBeGreaterThanOrEqual(4);
    expect(s.foeHp - after.foeHp).toBeGreaterThanOrEqual(14);
    const timeSurge = after.lastSetIgnition?.math.flatItems?.find(it => it.label === 'Time Surge');
    expect(timeSurge?.amount).toBe(8);
    expect(timeSurge?.sourceRef).toBe('bonus:time_surge');
  });

  it('Understudy dynamically mirrors its immediate left neighbor Synergy attrs (and mirrors nothing in slot 0)', () => {
    expect(understudyMirrorTargetId(['flint-spark', 'understudy'])).toBe('flint-spark');
    expect(understudyMirrorTargetId(['understudy', 'flint-spark'])).toBeNull();
    expect(effectiveWeaponSynergyAttrs('understudy', ['flint-spark', 'understudy'])).toEqual(effectiveWeaponSynergyAttrs('flint-spark', ['flint-spark', 'understudy']));
    expect(effectiveWeaponSynergyAttrs('understudy', ['understudy', 'flint-spark'])).toEqual([]);
    expect(beltSynergyOverlapWithOrder('understudy', ['flint-spark'])).toContain('burn');
  });
});

describe('D9 — Panda Last Stand, Fox Hot Streak & Corgi Zoomies', () => {
  it('Panda Last Stand deals 2× damage while at 1 heart (and 1× above 1 heart)', () => {
    const base: RunState = { ...startV2Fight([], {}, { fighter: 'Panda' }), board: cleanBoard(), hearts: 4, maxHearts: 4, waveShields: 0, shields: 0 };
    const afterFull = matchAndReplace(base, base.board.slice(0, 3));
    const dmgFull = base.foeHp - afterFull.foeHp;

    const atOne: RunState = { ...base, hearts: 1 };
    const afterOne = matchAndReplace(atOne, atOne.board.slice(0, 3));
    const dmgOne = atOne.foeHp - afterOne.foeHp;
    expect(dmgOne).toBe(dmgFull * 2);
  });

  it('Fox Hot Streak is non-infinite, and Corgi Zoomies runs redeal before Fetch & filters selectable cards', () => {
    const fox = { ...startV2Fight([], {}, { fighter: 'Sly Fox' }), board: cleanBoard(), combo: 5, passive: { ...startV2Fight([], {}, { fighter: 'Sly Fox' }).passive, hotStreak: true } };
    expect(matchAndReplace(fox, fox.board.slice(0, 3)).passive.hotStreak).toBe(false);

    let corgi = startV2Fight([], {}, { fighter: 'Corgi', seed: 13 });
    const b = cleanBoard();
    b[0] = { ...b[0], bonusMoney: 5 };
    const afterZoom = matchAndReplace({ ...corgi, board: b, passive: { ...corgi.passive, zoomiesIn: 1 } }, b.slice(0, 3));
    const types = afterZoom.events.map(e => e.type);
    expect(types.indexOf('redeal')).toBeGreaterThanOrEqual(0);
    expect(types.indexOf('fetch')).toBeGreaterThan(types.indexOf('redeal'));
    expect(afterZoom.board.some(c => (c.bonusMoney ?? 0) > 0)).toBe(true);

    const corgiSel = startV2Fight([], {}, { fighter: 'Corgi', seed: 19 });
    const selBoard = cleanBoard().map((c, i) =>
      i === 0 ? { ...c, bonusPoints: 4 }
        : i >= 3 && i < 11 ? (i % 3 === 0 ? { ...c, isDud: true } : i % 3 === 1 ? { ...c, locked: true, cursedUntil: corgiSel.elapsedMs + 9000 } : { ...c, snare: 'right' as const }) : c,
    );
    const afterSel = matchAndReplace({ ...corgiSel, board: selBoard, passive: { ...corgiSel.passive, zoomiesIn: 5 } }, selBoard.slice(0, 3));
    for (const c of afterSel.board) if (c.isDud || c.locked || c.snare) expect(c.bonusPoints ?? 0).toBe(0);
    expect(afterSel.board[11].bonusPoints).toBeGreaterThan(0);
  });
});

describe('D10 — Key P0 Bugfixes', () => {
  it('applyMatch routes base blast/laser/ricochet through destroyCards so dullLasers, pinball-frenzy, butterfly-effect, and blastShieldSpec fire on base weapon procs', () => {
    let sLaser = triggerEvo(startV2Fight(['prismatic-ray'], { 'prismatic-ray': 'prismatic-ray:orbital-lance' }, { seed: 3 }), 'prismatic-ray');
    sLaser = { ...sLaser, board: cleanBoard(), baseChances: { ...sLaser.baseChances, laserChance: 100 }, stats: { ...sLaser.stats, laserChance: 100, effectCaps: { ...sLaser.stats.effectCaps!, laser: 100 } } };
    expect(matchAndReplace(sLaser, sLaser.board.slice(0, 3)).board.filter(c => c.marked && (c.bonusPoints ?? 0) >= 10).length).toBeGreaterThanOrEqual(1);

    let sPin = triggerEvo(startV2Fight(['chaos-shard'], { 'chaos-shard': 'chaos-shard:pinball-frenzy' }, { seed: 9 }), 'chaos-shard');
    const pinBoard = cleanBoard();
    pinBoard[3] = mkCard('circle-hit', 'oval', 'green', 1);
    sPin = { ...sPin, board: pinBoard, baseChances: { ...sPin.baseChances, ricochetChance: 100 }, stats: { ...sPin.stats, ricochetChance: 100 } };
    expect(eventsOf(matchAndReplace(sPin, sPin.board.slice(0, 3)), 'ricochet').length).toBeGreaterThanOrEqual(1);

    let sCage = triggerEvo(startV2Fight(['chaos-shard'], { 'chaos-shard': 'chaos-shard:butterfly-effect' }, { seed: 11 }), 'chaos-shard');
    sCage = { ...sCage, board: cleanBoard(), baseChances: { ...sCage.baseChances, ricochetChance: 100 }, stats: { ...sCage.stats, ricochetChance: 100 } };
    expect(matchAndReplace(sCage, sCage.board.slice(0, 3)).board.length).toBeLessThan(12);

    let sShield = triggerEvo(startV2Fight(['blast-powder', 'echo-chamber'], { 'echo-chamber': 'echo-chamber:acoustic-vault' }, { seed: 15 }), 'echo-chamber');
    sShield = { ...sShield, board: cleanBoard(), connections: [{ id: 'bs-1', positionA: 3, positionB: 4, createdAt: 0 }, { id: 'bs-2', positionA: 5, positionB: 6, createdAt: 0 }], baseChances: { ...sShield.baseChances, explosionChance: 100 }, stats: { ...sShield.stats, explosionChance: 100 } };
    expect(matchAndReplace(sShield, sShield.board.slice(0, 3)).slotBonus?.some(v => v >= 1)).toBe(true);
  });

  it('Anti-Wipe evolutions fire ONCE per intercepted Board Wipe (never 2×–3×)', () => {
    let s = triggerEvo(startV2Fight(['chrono-shard'], { 'chrono-shard': 'chrono-shard:time-sight' }, { seed: 19 }), 'chrono-shard');
    s = { ...withWeapons(s, relic([{ trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'wipeBoard' }], callout: 'TryWipe!' }])), board: cleanBoard() };
    const after = matchAndReplace(s, s.board.slice(0, 3));
    expect([eventsOf(after, 'wipe_cancelled').length, eventsOf(after, 'board_wipe').length]).toEqual([1, 0]);
  });

  it('Wild Card arrives holo: true, adds Card Power on match, and jokers-rainbow counts as Rainbow + Shading ON', () => {
    let s = triggerEvo(startV2Fight(['wild-card'], { 'wild-card': 'wild-card:jokers-rainbow' }, { seed: 21 }), 'wild-card');
    s = withWeapons(s, relic([{ trigger: { on: 'rainbow' }, effects: [{ do: 'damage', amount: 15 }], callout: 'WildRainbow!' }]));
    const b = cleanBoard();
    b[0] = { ...b[0], isWild: true, holo: true };
    const after = matchAndReplace({ ...s, board: b }, b.slice(0, 3));
    expect(after.fightMetrics.rainbows).toBeGreaterThanOrEqual(1);
    expect(after.events.some(e => e.text === 'WildRainbow!')).toBe(true);
    expect(eventsOf(after, 'shading_on').length).toBeGreaterThanOrEqual(1);
    expect(after.board.some(c => (c.bonusPoints ?? 0) >= 2)).toBe(true);
  });

  it('Hot Potato & Long Fuse base weapons ignite fire, hot-potato:volcanic-toss cancels fire in all-Blue Set, and Greedy Chest base weapon drops coins', () => {
    const cBoard = cleanBoard(); cBoard[0] = { ...cBoard[0], chest: 10 };
    expect(matchAndReplace({ ...startV2Fight(['greedy-chest'], {}, { seed: 25 }), board: cBoard, coins: 0 }, cBoard.slice(0, 3)).coins).toBeGreaterThanOrEqual(5);

    const hpBoard = cleanBoard(); hpBoard[0] = { ...hpBoard[0], hot: true };
    const afterHp = matchAndReplace({ ...startV2Fight(['hot-potato'], {}, { seed: 27 }), board: hpBoard }, hpBoard.slice(0, 3));
    expect(afterHp.fightMetrics.cardsBurned + eventsOf(afterHp, 'fire').length).toBeGreaterThanOrEqual(1);

    let hpCool = triggerEvo(startV2Fight(['hot-potato'], { 'hot-potato': 'hot-potato:volcanic-toss' }, { seed: 29 }), 'hot-potato');
    const blueBoard = cleanBoard(); blueBoard[3] = { ...blueBoard[3], hot: true };
    const afterCool = matchAndReplace({ ...hpCool, board: blueBoard, hearts: 2, maxHearts: 4, waveShields: 0 }, blueBoard.slice(3, 6));
    expect([afterCool.hearts, afterCool.waveShields]).toEqual([3, 1]);
    expect(afterCool.events.some(e => e.text === 'Cooled Off!')).toBe(true);

    const fuseRun = startV2Fight(['long-fuse'], {}, { seed: 31 });
    const fBoard = cleanBoard(); fBoard[0] = { ...fBoard[0], fuseAt: fuseRun.elapsedMs + 2000, fuseHot: true };
    const afterFuse = matchAndReplace({ ...fuseRun, board: fBoard }, fBoard.slice(0, 3));
    expect(afterFuse.fightMetrics.cardsBurned + eventsOf(afterFuse, 'fire').length).toBeGreaterThanOrEqual(1);
  });

  it('Blood Curse (canSelectCard/isCardSelectable) & Pink Hex (curseFlipPink) work cleanly', () => {
    const lockedCurse = mkCard('lc', 'oval', 'red', 1, { locked: true, cursedUntil: 15000 });
    expect([isCardSelectable(lockedCurse, false), isCardSelectable(lockedCurse, true)]).toEqual([false, true]);
    let s = startV2Fight(['cursed-idol'], { 'cursed-idol': 'cursed-idol:hex-monolith' }, { seed: 33 });
    expect(canSelectCard(s, lockedCurse)).toBe(false);
    s = triggerEvo(s, 'cursed-idol');
    expect([canSelectCard({ ...s, hearts: 2 }, lockedCurse), canSelectCard({ ...s, hearts: 1 }, lockedCurse)]).toEqual([true, false]);

    let pink = triggerEvo(startV2Fight(['cursed-idol'], { 'cursed-idol': 'cursed-idol:ancient-relic' }, { seed: 35 }), 'cursed-idol');
    const pb = cleanBoard();
    for (const ni of [1, 3, 5, 7]) pb[ni] = { ...pb[ni], doubler: true };
    pb[4] = { ...pb[4], color: 'red', locked: true, cursedUntil: pink.elapsedMs + 500 };
    pink = runReducer({ ...pink, board: pb }, { type: 'TICK', ms: 600 });
    expect([pink.board[4].locked, pink.board[4].doubler, pink.board[4].color]).toEqual([undefined, true, 'purple']);
  });

  it('Tight Stage copies shared right weapon effects on compact board (<12), and reused_slots / linked_slots / _lastMatchedNumber persist across MATCH->REPLACE', () => {
    const ts = triggerEvo({ ...startV2Fight(['blast-powder', 'understudy', 'field-stone'], { understudy: 'understudy:dress-rehearsal' }, { seed: 39 }), board: cleanBoard() }, 'understudy');
    expect(ts.board.length).toBeLessThan(12);
    expect(getWeaponEvolution('understudy:dress-rehearsal')?.source.modifiers?.understudyCopyBothWhenCompact).toBe(true);

    let numRun = withWeapons(startV2Fight([], {}, { seed: 43 }), relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'setRefillBias', bias: { forceNumber: 'same_as_matched' }, scope: 'reused_slots' }] }]));
    const nb = [mkCard('n0', 'oval', 'red', 2), mkCard('n1', 'diamond', 'green', 2), mkCard('n2', 'squiggle', 'purple', 2), ...cleanBoard().slice(3)];
    const afterMatch = runReducer({ ...numRun, board: nb, gear: { ...numRun.gear, lastSetSlots: [0, 1, 2] } }, { type: 'MATCH', cards: nb.slice(0, 3) });
    expect(afterMatch._lastMatchedNumber).toBe(2);
    const afterRep = runReducer(afterMatch, { type: 'REPLACE', ids: [...afterMatch.replacing] });
    expect([afterRep.board[0].number, afterRep.board[1].number, afterRep.board[2].number]).toEqual([2, 2, 2]);
  });

  it('verifies remaining D10 evolutions: whiteout-mirage, hellfire-corona, prism-refraction, mint-completion (+15), red-herring (+25), crown-of-thorns (1/turn), demolition-clock (2 hot fuses), quenchShading on 4-trait, and encore-mask:second-act', () => {
    let fog = triggerEvo(startV2Fight(['fog-lantern'], { 'fog-lantern': 'fog-lantern:whiteout-mirage' }, { seed: 51 }), 'fog-lantern');
    const fb = cleanBoard(); fb[4] = { ...fb[4], isFaceDown: true, fogFlipAt: fog.elapsedMs + 400 };
    fog = runReducer({ ...fog, board: fb, slotBonus: Array(12).fill(0) }, { type: 'TICK', ms: 500 });
    expect([fog.board[4].isFaceDown, fog.board[4].holo]).toEqual([false, true]);
    expect(fog.slotBonus?.[4]).toBeGreaterThanOrEqual(1);
    expect(eventsOf(fog, 'shading_on').length).toBeGreaterThanOrEqual(1);

    let hell = triggerEvo(startV2Fight(['flint-spark'], { 'flint-spark': 'flint-spark:hellfire-corona' }, { seed: 53 }), 'flint-spark');
    const hb = cleanBoard(); hb[4] = { ...hb[4], health: 2, onFire: true };
    expect(runReducer({ ...hell, board: hb }, { type: 'BURN', card: hb[4] }).fightScaling?.burnMult ?? 1).toBeCloseTo(1.3, 3);

    let refr = triggerEvo(startV2Fight(['prismatic-ray'], { 'prismatic-ray': 'prismatic-ray:prism-refraction' }, { seed: 55 }), 'prismatic-ray');
    const rb = cleanBoard().map((c, i) => (i >= 3 ? { ...c, holo: true } : c));
    const afterRefr = matchAndReplace({ ...refr, board: rb, baseChances: { ...refr.baseChances, laserChance: 100 }, stats: { ...refr.stats, laserChance: 100, effectCaps: { ...refr.stats.effectCaps!, laser: 100 } } }, rb.slice(0, 3));
    expect(afterRefr.fightScaling?.blastMult ?? 1).toBeGreaterThanOrEqual(1.35);
    expect(afterRefr.fightMetrics.lasers).toBeGreaterThanOrEqual(2);

    expect(getWeaponEvolution('collectors-album:mint-completion')!.source.modifiers?.setMultPerScale?.[0]).toEqual({ scale: 'banishedColors', perUnit: 0.4, cap: 2 });

    let decoy = triggerEvo(startV2Fight(['decoy'], { decoy: 'decoy:red-herring' }, {
      foes: [{ name: 'Striker', hp: 5000, parry: { attackName: 'Strike', icon: 'lorc/cat', counter: { kind: 'any' }, cooldownMs: 8000, windupMs: 4000, perfectWindowMs: 1200, penalty: 'heart' } }],
      seed: 57,
    }), 'decoy');
    const db = cleanBoard(); db[4] = { ...db[4], decoyOf: db[0].id };
    decoy = { ...decoy, board: db, hearts: 4, maxHearts: 4, shields: 0, waveShields: 0, parry: { ...decoy.parry!, phase: 'windup', msLeft: 400, durationMs: 4000, warned: true } };
    const hpBeforeDecoy = decoy.foeHp;
    decoy = runReducer(decoy, { type: 'TICK', ms: 500 });
    expect(decoy.hearts).toBe(4);
    expect(hpBeforeDecoy - decoy.foeHp).toBeGreaterThanOrEqual(25);

    let crown = triggerEvo(startV2Fight(['thorn-bush'], { 'thorn-bush': 'thorn-bush:crown-of-thorns' }, { seed: 59 }), 'thorn-bush');
    crown = miss038({ ...crown, board: cleanBoard(), hearts: 4, maxHearts: 4, shields: 1, waveShields: 0 });
    expect(crown.fightScaling?.fightMults?.['evo:thorn-bush:crown-of-thorns']?.value).toBeCloseTo(1.4, 3);

    let demo = triggerEvo(startV2Fight(['long-fuse'], { 'long-fuse': 'long-fuse:demolition-clock' }, { seed: 61 }), 'long-fuse');
    const dmoB = cleanBoard();
    dmoB[0] = { ...dmoB[0], fuseAt: demo.elapsedMs + 2000, fuseHot: true };
    dmoB[4] = { ...dmoB[4], fuseAt: demo.elapsedMs + 2000, fuseHot: true };
    const afterDemo = matchAndReplace({ ...demo, board: dmoB }, dmoB.slice(0, 3));
    expect(eventsOf(afterDemo, 'board_wipe').length).toBeGreaterThanOrEqual(1);
    expect(afterDemo.weaponEvolutions.find(e => e.weaponId === 'long-fuse')?.phase).toBe('cooldown');

    const q4 = withWeapons(startV2Fight([], {}, { rules: { attributes: ['shape', 'color', 'number', 'shading'] }, seed: 63 }), relic([{ trigger: { on: 'manualSet' }, effects: [{ do: 'quenchShading', thenEffects: [{ do: 'damage', amount: 35 }] }], callout: 'Quench4T!' }]));
    const q4b = cleanBoard(); q4b[5] = { ...q4b[5], shading: 'striped' };
    const afterQ1Match = runReducer({ ...q4, board: q4b }, { type: 'MATCH', cards: q4b.slice(0, 3) });
    expect(eventsOf(afterQ1Match, 'shading_quenched')).toHaveLength(1);
    expect(afterQ1Match.board.every(c => c.shading === 'solid')).toBe(true);
    const afterQ1 = runReducer(afterQ1Match, { type: 'REPLACE', ids: [...afterQ1Match.replacing] });
    const solidBoard = cleanBoard();
    expect(matchAndReplace({ ...afterQ1, board: solidBoard }, solidBoard.slice(0, 3)).fightMetrics.shadingQuenched).toBe(1);

    const effs = getWeaponEvolution('encore-mask:second-act')!.source.rules?.[0]?.effects ?? [];
    expect([effs[0]?.do, effs[1]?.do]).toEqual(['setRefillBias', 'autoSet']);
    let enc = triggerEvo(triggerEvo(startV2Fight(['blast-powder', 'encore-mask'], { 'blast-powder': 'blast-powder:supernova-core', 'encore-mask': 'encore-mask:second-act' }, { seed: 65 }), 'blast-powder'), 'encore-mask');
    const afterAscend = triggerEvo({ ...enc, board: cleanBoard() }, 'blast-powder');
    expect(afterAscend.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
    expect(afterAscend.board.filter(c => c.color === 'purple').length).toBeGreaterThanOrEqual(2);
  });
});
