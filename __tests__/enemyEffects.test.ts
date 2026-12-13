import type { Card } from '@/types';
import {
  DudCardEffect, InactivityEffect, ScoreDecayEffect, FaceDownEffect, CardRemovalEffect, TimerSpeedEffect,
  WeaponCounterEffect, TimeStealEffect, DamageMultiplierEffect, PointsMultiplierEffect, HintDisableEffect,
  PositionShuffleEffect, ExtraCardRemovalOnMatchEffect, composeEffects,
} from '@/utils/enemyEffects';

const mkCard = (id = 'test-card', overrides: Partial<Card> = {}): Card =>
  ({ id, shape: 'oval', color: 'red', number: 1, shading: 'solid', background: 'white', selected: false, ...overrides });
const mkBoard = (n: number) => Array.from({ length: n }, (_, i) => mkCard(`card-${i}`));
const mockRandom = (v: number) => { jest.spyOn(Math, 'random').mockReturnValue(v); };

afterEach(() => { jest.restoreAllMocks(); });

describe('DudCardEffect', () => {
  it.each<[string, number, number, boolean | undefined]>([
    ['creates dud when random < chance', 0.09, 10, true],
    ['does not create dud when random >= chance', 0.15, 10, undefined],
    ['works at 0% chance (never dud)', 0.001, 0, undefined],
    ['works at 100% chance (always dud)', 0.99, 100, true],
  ])('%s', (_label, rnd, chance, expected) => {
    mockRandom(rnd);
    expect(DudCardEffect.onCardDraw!(mkCard(), { chance }).isDud).toBe(expected);
  });
});

describe('InactivityEffect', () => {
  const cfg = { maxMs: 10000, penalty: 'damage' as const };
  it('tracks time since match correctly', () => {
    const st: Record<string, unknown> = { timeSinceMatch: 0 };
    InactivityEffect.onTick!(5000, [], st, cfg);
    expect(st.timeSinceMatch).toBe(5000);
  });
  it('triggers damage penalty at threshold', () => {
    const res = InactivityEffect.onTick!(1500, [], { timeSinceMatch: 9000 }, cfg);
    expect(res.healthDelta).toBe(-1);
    expect(res.instantDeath).toBeFalsy();
    expect(res.events).toContainEqual({ type: 'inactivity_penalty', penalty: 'damage' });
  });
  it('triggers instant death at threshold when configured', () => {
    const res = InactivityEffect.onTick!(1500, [], { timeSinceMatch: 9000 }, { maxMs: 10000, penalty: 'death' as const });
    expect([res.healthDelta, res.instantDeath]).toEqual([0, true]);
    expect(res.events).toContainEqual({ type: 'inactivity_penalty', penalty: 'death' });
  });
  it('resets timer after penalty is applied', () => {
    const st: Record<string, unknown> = { timeSinceMatch: 9000 };
    InactivityEffect.onTick!(1500, [], st, cfg);
    expect(st.timeSinceMatch).toBe(0);
  });
  it('emits warning event at 5 seconds remaining', () => {
    expect(InactivityEffect.onTick!(500, [], { timeSinceMatch: 4500 }, cfg).events).toContainEqual({ type: 'inactivity_warning', secondsRemaining: 5 });
  });
  it('returns correct UI modifiers for inactivity bar', () => {
    expect(InactivityEffect.getUIModifiers!({ timeSinceMatch: 3000 }, cfg).showInactivityBar).toEqual({ current: 3000, max: 10000, penalty: 'damage' });
  });
});

describe('ScoreDecayEffect', () => {
  const cfg = { ratePerSecond: 5 };
  it('decays score by correct amount per tick', () => { expect(ScoreDecayEffect.onTick!(1000, [], {}, cfg).scoreDelta).toBe(-5); });
  it('decays proportionally to time elapsed', () => { expect(ScoreDecayEffect.onTick!(500, [], {}, cfg).scoreDelta).toBe(-2.5); });
  it('returns correct UI modifiers for decay indicator', () => { expect(ScoreDecayEffect.getUIModifiers!({}, cfg).showScoreDecay).toEqual({ rate: 5 }); });
});

describe('FaceDownEffect', () => {
  const cfg = { chance: 20, flipChance: 70 };
  it('creates face-down card when random < chance', () => {
    mockRandom(0.15);
    expect(FaceDownEffect.onCardDraw!(mkCard(), cfg).isFaceDown).toBe(true);
  });
  it('any match triggers flip roll for ALL face-down cards', () => {
    mockRandom(0.5);
    const res = FaceDownEffect.onValidMatch!([], [mkCard('card-1', { isFaceDown: true }), mkCard('card-2', { isFaceDown: true }), mkCard('card-3')], {}, cfg);
    expect(res.cardsToFlip).toEqual(['card-1', 'card-2']);
  });
  it('flips card when random < flipChance', () => {
    mockRandom(0.5);
    expect(FaceDownEffect.onValidMatch!([], [mkCard('card-1', { isFaceDown: true })], {}, cfg).cardsToFlip).toContain('card-1');
  });
  it('does not flip when random >= flipChance', () => {
    mockRandom(0.75);
    expect(FaceDownEffect.onValidMatch!([], [mkCard('card-1', { isFaceDown: true })], {}, cfg).cardsToFlip).toHaveLength(0);
  });
  it('multiple face-down cards each get independent roll', () => {
    let calls = 0;
    jest.spyOn(Math, 'random').mockImplementation(() => (++calls === 1 ? 0.5 : 0.8));
    const res = FaceDownEffect.onValidMatch!([], [mkCard('card-1', { isFaceDown: true }), mkCard('card-2', { isFaceDown: true })], {}, cfg);
    expect(res.cardsToFlip).toContain('card-1');
    expect(res.cardsToFlip).not.toContain('card-2');
  });
});

describe('CardRemovalEffect', () => {
  const cfg = { intervalMs: 5000, minBoardSize: 6 };
  it('removes card at interval', () => {
    mockRandom(0.5);
    const res = CardRemovalEffect.onTick!(1500, mkBoard(12), { timeSinceRemoval: 4000 }, cfg);
    expect(res.cardsToRemove).toHaveLength(1);
    expect(res.events).toContainEqual(expect.objectContaining({ type: 'card_removed', reason: 'enemy_effect' }));
  });
  it('does not remove when board at minimum size (6)', () => {
    expect(CardRemovalEffect.onTick!(1500, mkBoard(6), { timeSinceRemoval: 4000 }, cfg).cardsToRemove?.length ?? 0).toBe(0);
  });
  it('resets removal timer after removal', () => {
    mockRandom(0.5);
    const st: Record<string, unknown> = { timeSinceRemoval: 4000 };
    CardRemovalEffect.onTick!(1500, mkBoard(12), st, cfg);
    expect(st.timeSinceRemoval).toBe(0);
  });
  it('emits card_removed event', () => {
    mockRandom(0.5);
    expect(CardRemovalEffect.onTick!(100, mkBoard(12), { timeSinceRemoval: 5000 }, cfg).events?.[0]?.type).toBe('card_removed');
  });
});

describe('TimerSpeedEffect', () => {
  it('returns correct timerSpeedMultiplier in UI modifiers', () => { expect(TimerSpeedEffect.getUIModifiers!({}, { multiplier: 1.2 }).timerSpeedMultiplier).toBe(1.2); });
  it('handles different multiplier values', () => {
    expect([TimerSpeedEffect.getUIModifiers!({}, { multiplier: 1.5 }).timerSpeedMultiplier, TimerSpeedEffect.getUIModifiers!({}, { multiplier: 2.0 }).timerSpeedMultiplier]).toEqual([1.5, 2.0]);
  });
});

describe('WeaponCounterEffect', () => {
  it.each<[string, 'fire' | 'explosion' | 'laser' | 'hint' | 'time' | 'healing', number, string]>([
    ['fire', 'fire', 15, 'fireSpreadChanceReduction'],
    ['explosion', 'explosion', 35, 'explosionChanceReduction'],
    ['laser', 'laser', 20, 'laserChanceReduction'],
    ['hints', 'hint', 15, 'hintGainChanceReduction'],
    ['time', 'time', 20, 'timeGainChanceReduction'],
    ['healing', 'healing', 10, 'healingChanceReduction'],
  ])('returns correct stat reduction for %s', (_label, type, reduction, statKey) => {
    expect((WeaponCounterEffect.getStatModifiers!({ type, reduction }) as Record<string, number>)[statKey]).toBe(reduction);
  });
  it('returns correct UI modifier with counter badge info', () => {
    expect(WeaponCounterEffect.getUIModifiers!({}, { type: 'fire', reduction: 15 }).weaponCounters).toContainEqual({ type: 'fire', reduction: 15 });
  });
});

describe('TimeStealEffect', () => {
  it('returns negative timeDelta on match', () => { expect(TimeStealEffect.onValidMatch!([], [], {}, { amount: 5 }).timeDelta).toBe(-5); });
  it('emits time_stolen event', () => { expect(TimeStealEffect.onValidMatch!([], [], {}, { amount: 5 }).events).toContainEqual({ type: 'time_stolen', amount: 5 }); });
});

describe('DamageMultiplierEffect', () => {
  it('returns correct damage multiplier in stat modifiers', () => { expect(DamageMultiplierEffect.getStatModifiers!({ multiplier: 2.0 }).damageMultiplier).toBe(2.0); });
});

describe('PointsMultiplierEffect', () => {
  it('returns correct points multiplier on match', () => { expect(PointsMultiplierEffect.onValidMatch!([], [], {}, { multiplier: 2.0 }).pointsMultiplier).toBe(2.0); });
  it('returns correct points multiplier in stat modifiers', () => { expect(PointsMultiplierEffect.getStatModifiers!({ multiplier: 2.0 }).pointsMultiplier).toBe(2.0); });
});

describe('HintDisableEffect', () => {
  it('returns disableAutoHint in UI modifiers', () => { expect(HintDisableEffect.getUIModifiers!({}, { disableAuto: true }).disableAutoHint).toBe(true); });
  it('returns disableManualHint in UI modifiers', () => { expect(HintDisableEffect.getUIModifiers!({}, { disableManual: true }).disableManualHint).toBe(true); });
  it('can disable both hint types', () => {
    const m = HintDisableEffect.getUIModifiers!({}, { disableAuto: true, disableManual: true });
    expect([m.disableAutoHint, m.disableManualHint]).toEqual([true, true]);
  });
});

describe('PositionShuffleEffect', () => {
  const cfg = { intervalMs: 8000 };
  it('shuffles positions at interval', () => { expect(PositionShuffleEffect.onTick!(600, [], { timeSinceShuffle: 7500 }, cfg).events).toContainEqual({ type: 'positions_shuffled' }); });
  it('emits positions_shuffled event', () => { expect(PositionShuffleEffect.onTick!(100, [], { timeSinceShuffle: 8000 }, cfg).events?.[0]?.type).toBe('positions_shuffled'); });
  it('resets timer after shuffle', () => {
    const st: Record<string, unknown> = { timeSinceShuffle: 8000 };
    PositionShuffleEffect.onTick!(100, [], st, cfg);
    expect(st.timeSinceShuffle).toBe(0);
  });
  it('does not shuffle before interval', () => { expect(PositionShuffleEffect.onTick!(1000, [], { timeSinceShuffle: 5000 }, cfg).events?.length ?? 0).toBe(0); });
});

describe('ExtraCardRemovalOnMatchEffect', () => {
  const cfg = { count: 2, minBoardSize: 6 };
  it.each<[string, number, number]>([
    ['removes extra cards on valid match', 12, 2],
    ['respects minimum board size', 7, 1],
    ['does not remove if at minimum', 6, 0],
  ])('%s', (_label, size, expected) => {
    mockRandom(0.5);
    expect(ExtraCardRemovalOnMatchEffect.onValidMatch!([], mkBoard(size), {}, cfg).cardsToRemove?.length ?? 0).toBe(expected);
  });
});

describe('composeEffects', () => {
  const meta = { name: 'Test', tier: 1 as const, description: 'Test', defeatConditionText: 'Test' };
  it('composes multiple effects into a single enemy', () => {
    const e = composeEffects({ ...meta, name: 'Test Enemy' }, [{ behavior: ScoreDecayEffect, config: { ratePerSecond: 5 } }, { behavior: TimerSpeedEffect, config: { multiplier: 1.2 } }]);
    expect([e.name, e.tier]).toEqual(['Test Enemy', 1]);
  });
  it('merges onTick results from multiple effects', () => {
    const e = composeEffects(meta, [{ behavior: ScoreDecayEffect, config: { ratePerSecond: 5 } }, { behavior: ScoreDecayEffect, config: { ratePerSecond: 3 } }]);
    expect(e.onTick(1000, []).scoreDelta).toBe(-8);
  });
  it('merges UI modifiers from multiple effects', () => {
    const m = composeEffects(meta, [{ behavior: TimerSpeedEffect, config: { multiplier: 1.2 } }, { behavior: WeaponCounterEffect, config: { type: 'fire', reduction: 15 } }]).getUIModifiers();
    expect(m.timerSpeedMultiplier).toBe(1.2);
    expect(m.weaponCounters).toContainEqual({ type: 'fire', reduction: 15 });
  });
  it('merges stat modifiers from multiple effects', () => {
    const m = composeEffects(meta, [{ behavior: WeaponCounterEffect, config: { type: 'fire', reduction: 15 } }, { behavior: DamageMultiplierEffect, config: { multiplier: 2.0 } }]).getStatModifiers();
    expect([m.fireSpreadChanceReduction, m.damageMultiplier]).toEqual([15, 2.0]);
  });
  it('chains onCardDraw through multiple effects', () => {
    mockRandom(0.05);
    const c = composeEffects(meta, [{ behavior: DudCardEffect, config: { chance: 10 } }, { behavior: FaceDownEffect, config: { chance: 20, flipChance: 70 } }]).onCardDraw(mkCard());
    expect([c.isDud, c.isFaceDown]).toEqual([true, true]);
  });
  it('resets inactivity timer on valid match', () => {
    const e = composeEffects(meta, [{ behavior: InactivityEffect, config: { maxMs: 10000, penalty: 'damage' } }]);
    e.onTick(5000, []);
    expect(e.getUIModifiers().showInactivityBar?.current).toBe(5000);
    e.onValidMatch([], []);
    expect(e.getUIModifiers().showInactivityBar?.current).toBe(0);
  });
  it('uses custom defeat condition when provided', () => {
    const e = composeEffects(meta, [], s => s.totalMatches >= 5);
    expect([e.checkDefeatCondition({ totalMatches: 3 } as any), e.checkDefeatCondition({ totalMatches: 5 } as any)]).toEqual([false, true]);
  });
  it('resets internal state on onRoundStart', () => {
    const e = composeEffects(meta, [{ behavior: InactivityEffect, config: { maxMs: 10000, penalty: 'damage' } }]);
    e.onTick(5000, []);
    expect(e.getUIModifiers().showInactivityBar?.current).toBe(5000);
    e.onRoundStart([]);
    expect(e.getUIModifiers().showInactivityBar?.current).toBe(0);
  });
});
