/** Unit tests for Enemy Factory: dummy enemy, createEnemy fallback, getRandomEnemies, and enemy registry. */
import { Card, Shape, Color } from '@/types';
import type { RoundStats } from '@/types/enemy';
import { createDummyEnemy } from '@/utils/enemyEffects';
import { createEnemy, getEnemyNames, getEnemiesByTier, getRandomEnemies, isEnemyRegistered } from '@/utils/enemyFactory';

const createTestCard = (id = 'test-card'): Card => ({
  id, shape: 'oval', color: 'red', number: 1, shading: 'solid', background: 'white', selected: false,
});
const createEmptyRoundStats = (): RoundStats => ({
  totalMatches: 0, currentStreak: 0, maxStreak: 0, invalidMatches: 0, matchTimes: [], timeRemaining: 60, cardsRemaining: 12,
  tripleCardsCleared: 0, faceDownCardsMatched: 0, bombsDefused: 0, countdownCardsMatched: 0, shapesMatched: new Set<Shape>(),
  colorsMatched: new Set<Color>(), colorMatchCounts: new Map<Color, number>(), allDifferentMatches: 0, allSameColorMatches: 0,
  squiggleMatches: 0, hintsUsed: 0, hintsRemaining: 3, damageReceived: 0, weaponEffectsTriggered: new Set<string>(),
  currentScore: 0, targetScore: 100, timeGainTriggersThisRound: 0, timeGainTriggerCapBonus: 0,
  consecutiveInvalidMatches: 0, prismaticPerfectionTriggered: false, tabulaRasaTriggered: false,
});

describe('createDummyEnemy', () => {
  it('should return a valid EnemyInstance', () => {
    expect(createDummyEnemy()).toMatchObject({
      name: 'Dummy', icon: 'lorc/uncertainty', tier: 1, description: 'No effect', defeatConditionText: 'Always defeated',
    });
  });

  it('onRoundStart should return empty result', () => {
    expect(createDummyEnemy().onRoundStart([createTestCard()])).toMatchObject({ cardModifications: [], events: [] });
  });

  it('onTick should return zero deltas', () => {
    expect(createDummyEnemy().onTick(1000, [createTestCard()])).toMatchObject({
      scoreDelta: 0, healthDelta: 0, timeDelta: 0, cardsToRemove: [], cardModifications: [], cardsToFlip: [], events: [], instantDeath: false,
    });
  });

  it('onValidMatch should return zero deltas and neutral multiplier', () => {
    const cards = [createTestCard('1'), createTestCard('2'), createTestCard('3')];
    expect(createDummyEnemy().onValidMatch(cards, cards)).toMatchObject({
      timeDelta: 0, pointsMultiplier: 1, cardsToRemove: [], cardsToFlip: [], events: [],
    });
  });

  it('onInvalidMatch should return zero deltas and neutral multiplier', () => {
    const cards = [createTestCard('1'), createTestCard('2'), createTestCard('3')];
    expect(createDummyEnemy().onInvalidMatch(cards, cards)).toMatchObject({
      timeDelta: 0, pointsMultiplier: 1, cardsToRemove: [], cardsToFlip: [], events: [],
    });
  });

  it('onCardDraw should return unmodified card', () => {
    const card = createTestCard('test-id');
    const result = createDummyEnemy().onCardDraw(card);
    expect(result).toBe(card);
    expect(result.id).toBe('test-id');
    expect(result.isDud).toBeUndefined();
    expect(result.isFaceDown).toBeUndefined();
  });

  it('checkDefeatCondition should return true (always defeated)', () => {
    expect(createDummyEnemy().checkDefeatCondition(createEmptyRoundStats())).toBe(true);
  });

  it('onRoundEnd should not throw', () => {
    expect(() => createDummyEnemy().onRoundEnd()).not.toThrow();
  });

  it('getUIModifiers should return empty object', () => {
    const m = createDummyEnemy().getUIModifiers();
    expect(m).toEqual({});
    expect(m.showInactivityBar).toBeUndefined();
    expect(m.timerSpeedMultiplier).toBeUndefined();
  });

  it('getStatModifiers should return empty object', () => {
    const m = createDummyEnemy().getStatModifiers();
    expect(m).toEqual({});
    expect(m.fireSpreadChanceReduction).toBeUndefined();
    expect(m.damageMultiplier).toBeUndefined();
  });
});

describe('createEnemy', () => {
  const originalWarn = console.warn;
  beforeEach(() => { console.warn = jest.fn(); });
  afterEach(() => { console.warn = originalWarn; });

  it('should return dummy enemy for unknown name with warning', () => {
    expect(createEnemy('Unknown Enemy That Does Not Exist').name).toBe('Dummy');
    expect(console.warn).toHaveBeenCalledWith('Unknown enemy: Unknown Enemy That Does Not Exist, using dummy');
  });

  it('should return dummy enemy for empty string', () => {
    expect(createEnemy('').name).toBe('Dummy');
    expect(console.warn).toHaveBeenCalled();
  });
});

describe('getRandomEnemies', () => {
  it('returns the requested number of distinct enemies from the tier', () => {
    const enemies = getRandomEnemies(1, 3);
    expect(enemies).toHaveLength(3);
    expect(new Set(enemies.map(e => e.name)).size).toBe(3);
    enemies.forEach(e => expect(e.tier).toBe(1));
  });

  it('defaults to 3 enemies when count is not specified', () => expect(getRandomEnemies(1)).toHaveLength(3));

  it('never returns more enemies than the tier has', () => {
    const tier4 = getEnemiesByTier(4);
    expect(getRandomEnemies(4, tier4.length + 5)).toHaveLength(tier4.length);
  });

  describe('exclude parameter', () => {
    const tier4 = getEnemiesByTier(4);

    it('excludes the specified enemies from selection', () => {
      const excluded = tier4.slice(0, 2);
      for (let i = 0; i < 10; i++) {
        const names = getRandomEnemies(4, 3, excluded).map(e => e.name);
        excluded.forEach(name => expect(names).not.toContain(name));
      }
    });

    it('returns dummy enemies when every enemy in the tier is excluded', () => {
      const enemies = getRandomEnemies(4, 3, tier4);
      expect(enemies).toHaveLength(3);
      enemies.forEach(e => expect(e.name).toBe('Dummy'));
      expect(enemies[0]).not.toBe(enemies[1]);
    });

    it('ignores excluded names that are not enemies', () => {
      expect(getRandomEnemies(1, 3, ['Non-existent Enemy'])).toHaveLength(3);
    });
  });
});

describe('enemy registry', () => {
  it('lists every enemy exactly once under the name its instance reports', () => {
    const names = getEnemyNames();
    expect(names.length).toBeGreaterThan(0);
    expect(new Set(names).size).toBe(names.length);
    names.forEach(name => expect(createEnemy(name).name).toBe(name));
  });

  it('groups enemies by the tier their instance reports', () => {
    const byTier = ([1, 2, 3, 4] as const).map(tier => getEnemiesByTier(tier));
    byTier.forEach((names, i) => {
      expect(names.length).toBeGreaterThan(0);
      names.forEach(name => expect(createEnemy(name).tier).toBe(i + 1));
    });
    expect(byTier.flat().sort()).toEqual(getEnemyNames().sort());
  });

  it('knows which names are registered', () => {
    expect(isEnemyRegistered(getEnemyNames()[0])).toBe(true);
    expect(isEnemyRegistered('Nonexistent Enemy')).toBe(false);
    expect(isEnemyRegistered('')).toBe(false);
  });
});
