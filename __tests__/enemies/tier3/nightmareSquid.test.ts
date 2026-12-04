import { createNightmareSquid } from '@/utils/enemies/tier3/nightmareSquid';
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
  gracesUsed: 0,
  hintsUsed: 0,
  hintsRemaining: 3,
  gracesRemaining: 2,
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

describe('Nightmare Squid', () => {
  describe('score decay', () => {
    it('decays at 0.2 points per second (1 per 5s)', () => {
      const enemy = createNightmareSquid();
      const board = createTestBoard();

      const result = enemy.onTick(1000, board);
      expect(result.scoreDelta).toBe(-0.2);
    });
  });

  describe('position shuffle', () => {
    it('shuffles every 30s', () => {
      const enemy = createNightmareSquid();
      const board = createTestBoard();

      const before = enemy.onTick(29999, board);
      expect(before.events).not.toContainEqual({ type: 'positions_shuffled' });

      const result = enemy.onTick(1, board);
      expect(result.events).toContainEqual({ type: 'positions_shuffled' });
    });
  });

  describe('defeat condition', () => {
    it('returns false with no matches or any invalid match', () => {
      const enemy = createNightmareSquid();
      const stats = createEmptyStats();
      stats.totalMatches = 0;
      stats.invalidMatches = 0;
      expect(enemy.checkDefeatCondition(stats)).toBe(false);

      stats.totalMatches = 4;
      stats.invalidMatches = 1;
      expect(enemy.checkDefeatCondition(stats)).toBe(false);
    });

    it('returns true with matches and zero invalid matches', () => {
      const enemy = createNightmareSquid();
      const stats = createEmptyStats();
      stats.totalMatches = 4;
      stats.invalidMatches = 0;
      expect(enemy.checkDefeatCondition(stats)).toBe(true);
    });
  });
});
