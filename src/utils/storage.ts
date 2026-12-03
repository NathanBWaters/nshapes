import { createMMKV } from 'react-native-mmkv';
import type { PlayerStats, AdventureDifficulty } from '@/types';
import {
  migrateFighterList,
  migrateFighterNumberRecord,
  normalizeFighterName,
} from './fighterMigration';

// Create a single MMKV instance for the app
export const storage = createMMKV({
  id: 'nshapes-storage',
});

// Storage keys
const STORAGE_KEYS = {
  CHARACTER_WINS: 'character_wins',
  ENDLESS_HIGH_SCORES: 'endless_high_scores',
  ADVENTURE_HIGH_ROUNDS: 'adventure_high_rounds',
  SOUND_ENABLED: 'sound_enabled',
  MUSIC_ENABLED: 'music_enabled',
  COLORBLIND_MODE: 'colorblind_mode',
  UNLOCKED_CHARACTERS: 'unlocked_characters',
  SAVED_ADVENTURE_GAME: 'saved_adventure_game',
  // New level-based system
  HIGHEST_UNLOCKED_LEVEL: 'highest_unlocked_level',
  LEVEL_COMPLETIONS: 'level_completions',
} as const;

// Character wins type: maps character name to win count
export type CharacterWins = Record<string, number>;

// Endless high scores type: maps character name to highest round reached
export type EndlessHighScores = Record<string, number>;

// Adventure high rounds type: maps character name to furthest round reached
type AdventureHighRounds = Record<string, number>;

// Character wins storage helpers
export const CharacterWinsStorage = {
  getWins: (): CharacterWins => {
    const data = storage.getString(STORAGE_KEYS.CHARACTER_WINS);
    if (!data) return {};
    try {
      return migrateFighterNumberRecord<CharacterWins>(JSON.parse(data) as CharacterWins, 'sum');
    } catch {
      return {};
    }
  },

  getWinsForCharacter: (characterName: string): number => {
    const wins = CharacterWinsStorage.getWins();
    return wins[normalizeFighterName(characterName)] ?? 0;
  },

  recordWin: (characterName: string): void => {
    const wins = CharacterWinsStorage.getWins();
    const key = normalizeFighterName(characterName);
    wins[key] = (wins[key] ?? 0) + 1;
    storage.set(STORAGE_KEYS.CHARACTER_WINS, JSON.stringify(wins));
  },

  resetWins: (): void => {
    storage.remove(STORAGE_KEYS.CHARACTER_WINS);
  },
};

// Endless high scores storage helpers
export const EndlessHighScoresStorage = {
  getHighScores: (): EndlessHighScores => {
    const data = storage.getString(STORAGE_KEYS.ENDLESS_HIGH_SCORES);
    if (!data) return {};
    try {
      return migrateFighterNumberRecord<EndlessHighScores>(JSON.parse(data) as EndlessHighScores, 'max');
    } catch {
      return {};
    }
  },

  getHighScoreForCharacter: (characterName: string): number => {
    const scores = EndlessHighScoresStorage.getHighScores();
    return scores[normalizeFighterName(characterName)] ?? 0;
  },

  recordHighScore: (characterName: string, round: number): void => {
    const scores = EndlessHighScoresStorage.getHighScores();
    const key = normalizeFighterName(characterName);
    const currentBest = scores[key] ?? 0;
    if (round > currentBest) {
      scores[key] = round;
      storage.set(STORAGE_KEYS.ENDLESS_HIGH_SCORES, JSON.stringify(scores));
    }
  },

  resetHighScores: (): void => {
    storage.remove(STORAGE_KEYS.ENDLESS_HIGH_SCORES);
  },
};

// Adventure high rounds storage helpers
export const AdventureHighRoundStorage = {
  getHighRounds: (): AdventureHighRounds => {
    const data = storage.getString(STORAGE_KEYS.ADVENTURE_HIGH_ROUNDS);
    if (!data) return {};
    try {
      return migrateFighterNumberRecord<AdventureHighRounds>(JSON.parse(data) as AdventureHighRounds, 'max');
    } catch {
      return {};
    }
  },

  getHighRoundForCharacter: (characterName: string): number => {
    const rounds = AdventureHighRoundStorage.getHighRounds();
    return rounds[normalizeFighterName(characterName)] ?? 0;
  },

  recordHighRound: (characterName: string, round: number): void => {
    const rounds = AdventureHighRoundStorage.getHighRounds();
    const key = normalizeFighterName(characterName);
    const currentBest = rounds[key] ?? 0;
    if (round > currentBest) {
      rounds[key] = round;
      storage.set(STORAGE_KEYS.ADVENTURE_HIGH_ROUNDS, JSON.stringify(rounds));
    }
  },

  resetHighRounds: (): void => {
    storage.remove(STORAGE_KEYS.ADVENTURE_HIGH_ROUNDS);
  },
};

type BoolListener = (enabled: boolean) => void;
const soundListeners = new Set<BoolListener>();
const musicListeners = new Set<BoolListener>();
const colorblindListeners = new Set<BoolListener>();

const notifyListeners = (listeners: Set<BoolListener>, value: boolean) => {
  listeners.forEach(fn => {
    try {
      fn(value);
    } catch {
      // ignore subscriber errors
    }
  });
};

// Settings storage helpers (legacy Sound API kept 100% backwards-compatible)
export const SettingsStorage = {
  getSoundEnabled: (): boolean => {
    // Default on across web & native: synthesized live via src/audio (Web Audio / react-native-audio-api)
    // with lightweight AAC .m4a staged-preload fallback ([AU-01]/[AU-03]).
    return storage.getBoolean(STORAGE_KEYS.SOUND_ENABLED) ?? true;
  },

  setSoundEnabled: (enabled: boolean): void => {
    storage.set(STORAGE_KEYS.SOUND_ENABLED, enabled);
    notifyListeners(soundListeners, enabled);
    // If Music hasn't been configured independently yet, notify music listeners too
    if (storage.getBoolean(STORAGE_KEYS.MUSIC_ENABLED) === undefined) {
      notifyListeners(musicListeners, enabled);
    }
  },

  getMusicEnabled: (): boolean => MusicStorage.get(),
  setMusicEnabled: (enabled: boolean): void => MusicStorage.set(enabled),

  getColorblindMode: (): boolean => ColorblindStorage.get(),
  setColorblindMode: (enabled: boolean): void => ColorblindStorage.set(enabled),
};

// SFX preference helper (wraps legacy SettingsStorage.SOUND_ENABLED)
export const SoundStorage = {
  get: (): boolean => SettingsStorage.getSoundEnabled(),

  set: (enabled: boolean): void => {
    SettingsStorage.setSoundEnabled(enabled);
  },

  subscribe: (listener: BoolListener): (() => void) => {
    soundListeners.add(listener);
    return () => {
      soundListeners.delete(listener);
    };
  },
};

// Music preference helper (independent from SFX; defaults to SoundStorage value if unset)
export const MusicStorage = {
  hasValue: (): boolean => storage.getBoolean(STORAGE_KEYS.MUSIC_ENABLED) !== undefined,

  get: (): boolean => storage.getBoolean(STORAGE_KEYS.MUSIC_ENABLED) ?? SoundStorage.get(),

  set: (enabled: boolean): void => {
    storage.set(STORAGE_KEYS.MUSIC_ENABLED, enabled);
    notifyListeners(musicListeners, enabled);
  },

  subscribe: (listener: BoolListener): (() => void) => {
    musicListeners.add(listener);
    return () => {
      musicListeners.delete(listener);
    };
  },
};

// Colorblind Mode preference helper (universal CVD-safe card palette + O/B/P & W/M/D badges)
export const ColorblindStorage = {
  get: (): boolean => storage.getBoolean(STORAGE_KEYS.COLORBLIND_MODE) ?? false,

  set: (enabled: boolean): void => {
    storage.set(STORAGE_KEYS.COLORBLIND_MODE, enabled);
    notifyListeners(colorblindListeners, enabled);
  },

  subscribe: (listener: BoolListener): (() => void) => {
    colorblindListeners.add(listener);
    return () => {
      colorblindListeners.delete(listener);
    };
  },
};

// Character unlock constants
const DEFAULT_UNLOCKED = ['Orange Tabby', 'Sly Fox', 'Emperor Penguin'];
const LOCKED_ORDER = [
  'Corgi',
  'Axolotl',
  'Panda',
  'Cairn Turtle',
  'Cinder Drake',
  'Prism Frog',
  'Bandit Raccoon',
  'Mimic Octopus',
  'Storm Jellyfish',
  'Snap Viper',
  'March Hare',
];

// Character unlock storage helpers
export const CharacterUnlockStorage = {
  getUnlockedCharacters: (): string[] => {
    const data = storage.getString(STORAGE_KEYS.UNLOCKED_CHARACTERS);
    if (!data) return [...DEFAULT_UNLOCKED];
    try {
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? migrateFighterList(parsed) : [...DEFAULT_UNLOCKED];
    } catch {
      return [...DEFAULT_UNLOCKED];
    }
  },

  unlockCharacter: (characterName: string): void => {
    const unlocked = CharacterUnlockStorage.getUnlockedCharacters();
    const canonical = normalizeFighterName(characterName);
    if (!unlocked.includes(canonical)) {
      unlocked.push(canonical);
      storage.set(STORAGE_KEYS.UNLOCKED_CHARACTERS, JSON.stringify(unlocked));
    }
  },

  isCharacterUnlocked: (characterName: string): boolean => {
    return CharacterUnlockStorage.getUnlockedCharacters().includes(normalizeFighterName(characterName));
  },

  getNextLockedCharacter: (): string | null => {
    const unlocked = CharacterUnlockStorage.getUnlockedCharacters();
    return LOCKED_ORDER.find(c => !unlocked.includes(c)) || null;
  },

  resetUnlocks: (): void => {
    storage.remove(STORAGE_KEYS.UNLOCKED_CHARACTERS);
  },
};

// Saved adventure game state - for resuming interrupted games
// Version allows for future migrations if the save format changes
const SAVED_GAME_VERSION = 1;

interface SavedGameState {
  version: number;
  savedAt: number; // Timestamp

  // Character
  characterName: string;

  // Player stats (money, level, health, graces, hints, etc.)
  playerStats: PlayerStats;

  // Weapons by ID (not full objects - enables resilience to weapon changes)
  weaponIds: string[];

  // Game progress
  round: number;
  adventureDifficulty: AdventureDifficulty;
  defeatedEnemies: string[];
  awardedStretchGoalWeapons: string[];

  // Screen to resume to
  gamePhase: string;
}

// Saved adventure game storage helpers
export const SavedGameStorage = {
  hasSavedGame: (): boolean => {
    return storage.getString(STORAGE_KEYS.SAVED_ADVENTURE_GAME) !== undefined;
  },

  save: (state: Omit<SavedGameState, 'version' | 'savedAt'>): void => {
    const saveData: SavedGameState = {
      ...state,
      version: SAVED_GAME_VERSION,
      savedAt: Date.now(),
    };
    storage.set(STORAGE_KEYS.SAVED_ADVENTURE_GAME, JSON.stringify(saveData));
  },

  load: (): SavedGameState | null => {
    const data = storage.getString(STORAGE_KEYS.SAVED_ADVENTURE_GAME);
    if (!data) return null;
    try {
      const parsed = JSON.parse(data) as SavedGameState;
      // Version check - if format changes in future, handle migration here
      if (parsed.version !== SAVED_GAME_VERSION) {
        console.warn('Saved game version mismatch, clearing saved game');
        SavedGameStorage.clear();
        return null;
      }
      return {
        ...parsed,
        characterName: normalizeFighterName(parsed.characterName),
      };
    } catch {
      console.warn('Failed to parse saved game, clearing');
      SavedGameStorage.clear();
      return null;
    }
  },

  clear: (): void => {
    storage.remove(STORAGE_KEYS.SAVED_ADVENTURE_GAME);
  },
};

// Level completion record: tracks which characters beat which levels
interface LevelCompletionRecord {
  levelNumber: number;
  characterName: string;
  completedAt: number;
}

// Level progress storage helpers
export const LevelProgressStorage = {
  /**
   * Get the highest unlocked level (1-10).
   * Level 1 is always unlocked by default.
   */
  getHighestUnlockedLevel: (): number => {
    const level = storage.getNumber(STORAGE_KEYS.HIGHEST_UNLOCKED_LEVEL);
    return level ?? 1; // Default to level 1
  },

  /**
   * Check if a specific level is unlocked.
   * Levels are unlocked linearly: beat N to unlock N+1.
   */
  isLevelUnlocked: (levelNumber: number): boolean => {
    return levelNumber <= LevelProgressStorage.getHighestUnlockedLevel();
  },

  /**
   * Unlock the next level after completing the current one.
   * Only unlocks if the next level isn't already unlocked.
   */
  unlockNextLevel: (completedLevel: number): void => {
    const currentHighest = LevelProgressStorage.getHighestUnlockedLevel();
    const nextLevel = completedLevel + 1;
    if (nextLevel > currentHighest && nextLevel <= 10) {
      storage.set(STORAGE_KEYS.HIGHEST_UNLOCKED_LEVEL, nextLevel);
    }
  },

  /**
   * Get all level completions (which characters beat which levels).
   */
  getAllCompletions: (): LevelCompletionRecord[] => {
    const data = storage.getString(STORAGE_KEYS.LEVEL_COMPLETIONS);
    if (!data) return [];
    try {
      const parsed = JSON.parse(data) as LevelCompletionRecord[];
      if (!Array.isArray(parsed)) return [];
      return parsed.map(c => ({
        ...c,
        characterName: normalizeFighterName(c.characterName),
      }));
    } catch {
      return [];
    }
  },

  /**
   * Get completions for a specific level.
   * Returns array of character names that have beaten this level.
   */
  getCompletionsForLevel: (levelNumber: number): string[] => {
    const completions = LevelProgressStorage.getAllCompletions();
    return [...new Set(
      completions
        .filter(c => c.levelNumber === levelNumber)
        .map(c => c.characterName)
    )];
  },

  /**
   * Check if a character has beaten a specific level.
   */
  hasCharacterBeatenLevel: (levelNumber: number, characterName: string): boolean => {
    const canonical = normalizeFighterName(characterName);
    const completions = LevelProgressStorage.getAllCompletions();
    return completions.some(
      c => c.levelNumber === levelNumber && c.characterName === canonical
    );
  },

  /**
   * Record a level completion for a character.
   * Also unlocks the next level.
   */
  recordCompletion: (levelNumber: number, characterName: string): void => {
    const canonical = normalizeFighterName(characterName);
    // Check if already recorded
    if (LevelProgressStorage.hasCharacterBeatenLevel(levelNumber, canonical)) {
      // Still unlock next level in case it wasn't unlocked
      LevelProgressStorage.unlockNextLevel(levelNumber);
      return;
    }

    // Add completion record
    const completions = LevelProgressStorage.getAllCompletions();
    completions.push({
      levelNumber,
      characterName: canonical,
      completedAt: Date.now(),
    });
    storage.set(STORAGE_KEYS.LEVEL_COMPLETIONS, JSON.stringify(completions));

    // Unlock next level
    LevelProgressStorage.unlockNextLevel(levelNumber);
  },

  /**
   * Get all levels a character has beaten.
   */
  getLevelsBeatenByCharacter: (characterName: string): number[] => {
    const canonical = normalizeFighterName(characterName);
    const completions = LevelProgressStorage.getAllCompletions();
    return completions
      .filter(c => c.characterName === canonical)
      .map(c => c.levelNumber)
      .sort((a, b) => a - b);
  },

  /**
   * Reset all level progress (for testing).
   */
  resetProgress: (): void => {
    storage.remove(STORAGE_KEYS.HIGHEST_UNLOCKED_LEVEL);
    storage.remove(STORAGE_KEYS.LEVEL_COMPLETIONS);
  },

  /**
   * Migrate old save data from pre-level system.
   * Characters with wins are given credit for completing level 1.
   * This should be called once on app startup.
   */
  migrateFromOldSaveFormat: (): void => {
    // Check if migration has already happened
    const migrationKey = 'level_migration_v1_complete';
    if (storage.getBoolean(migrationKey)) {
      return; // Already migrated
    }

    // Get old character wins
    const winsData = storage.getString(STORAGE_KEYS.CHARACTER_WINS);
    if (winsData) {
      try {
        const wins = JSON.parse(winsData) as Record<string, number>;
        // For each character with at least 1 win, mark level 1 as complete
        Object.entries(wins).forEach(([characterName, winCount]) => {
          if (winCount > 0) {
            // Only record if not already recorded
            if (!LevelProgressStorage.hasCharacterBeatenLevel(1, characterName)) {
              LevelProgressStorage.recordCompletion(1, characterName);
            }
          }
        });
      } catch {
        // Ignore parse errors
      }
    }

    // Mark migration as complete
    storage.set(migrationKey, true);
  },
};

/** Wipe all saved game runs, wins, high scores, character unlocks & level progress (preserves sound, music & colorblind settings). */
export const resetAllClassicStorage = (): void => {
  const keysToClear = [
    STORAGE_KEYS.CHARACTER_WINS,
    STORAGE_KEYS.ENDLESS_HIGH_SCORES,
    STORAGE_KEYS.ADVENTURE_HIGH_ROUNDS,
    STORAGE_KEYS.UNLOCKED_CHARACTERS,
    STORAGE_KEYS.SAVED_ADVENTURE_GAME,
    STORAGE_KEYS.HIGHEST_UNLOCKED_LEVEL,
    STORAGE_KEYS.LEVEL_COMPLETIONS,
    'level_migration_v1_complete',
  ];
  const s = storage as { remove?: (k: string) => unknown; delete?: (k: string) => unknown };
  for (const key of keysToClear) {
    try {
      if (typeof s.remove === 'function') s.remove(key);
      else if (typeof s.delete === 'function') s.delete(key);
    } catch {
      // ignore storage errors
    }
  }
};
