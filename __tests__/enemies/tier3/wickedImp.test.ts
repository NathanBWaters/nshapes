import { createWickedImp } from '@/utils/enemies/tier3/wickedImp';
import type { RoundStats } from '@/types/enemy';
import type { Card } from '@/types';

const createEmptyStats = (): RoundStats => ({
  totalMatches: 0,
  currentStreak: 0,
  maxStreak: 0,
  invalidMatches: 0,
  matchTimes: [],
  timeRemaining: 60000,
  cardsRemaining: 12,
  tripleCardsCleared: 0,
  faceDownCardsMatched: 0,
  bombsDefused: 0,
  countdownCardsMatched: 0,
  shapesMatched: new Set(),
  colorsMatched: new Set(),
  colorMatchCounts: new Map(),
  allDifferentMatches: 0,
  allSameColorMatches: 0,
  squiggleMatches: 0,
  hintsUsed: 0,
  hintsRemaining: 3,
  damageReceived: 0,
  weaponEffectsTriggered: new Set(),
  currentScore: 0,
  targetScore: 100,
  // Time gain trigger tracking
  timeGainTriggersThisRound: 0,
  timeGainTriggerCapBonus: 0,
  consecutiveInvalidMatches: 0,
  prismaticPerfectionTriggered: false,
  tabulaRasaTriggered: false,
});

const createTestBoard = (): Card[] =>
  Array(12)
    .fill(null)
    .map((_, i) => ({
      id: `card-${i}`,
      shape: 'oval' as const,
      color: 'red' as const,
      number: 1 as const,
      shading: 'solid' as const,
      selected: false,
    }));

describe('Wicked Imp', () => {
  describe('multiplier effects', () => {
    it('has 2x damage multiplier', () => {
      const enemy = createWickedImp();
      const statMods = enemy.getStatModifiers();
      expect(statMods.damageMultiplier).toBe(2.0);
    });

    it('has 2x points multiplier', () => {
      const enemy = createWickedImp();
      const board = createTestBoard();
      const result = enemy.onValidMatch([board[0], board[1], board[2]], board);
      expect(result.pointsMultiplier).toBe(2.0);
    });
  });

  describe('weapon counters', () => {
    it('reduces time by 55%', () => {
      const enemy = createWickedImp();
      const statMods = enemy.getStatModifiers();
      expect(statMods.timeGainChanceReduction).toBe(55);
    });
  });

  describe('defeat condition', () => {
    it('returns false with no matches', () => {
      const enemy = createWickedImp();
      const stats = createEmptyStats();
      stats.totalMatches = 0;
      stats.damageReceived = 0;
      expect(enemy.checkDefeatCondition(stats)).toBe(false);
    });

    it('returns false when damage was received', () => {
      const enemy = createWickedImp();
      const stats = createEmptyStats();
      stats.totalMatches = 3;
      stats.damageReceived = 1;
      expect(enemy.checkDefeatCondition(stats)).toBe(false);
    });

    it('returns true with matches and 0 damage received', () => {
      const enemy = createWickedImp();
      const stats = createEmptyStats();
      stats.totalMatches = 3;
      stats.damageReceived = 0;
      expect(enemy.checkDefeatCondition(stats)).toBe(true);
    });
  });
});
