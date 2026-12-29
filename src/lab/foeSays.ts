/**
 * What a foe does, in its own words: one short line, said in a bubble that points at the foe (`LabNextFoe`), and again
 * when its badge is tapped in the fight. The only place these words are written.
 *
 * Every number is asked of the engine: the seconds change with the traits, the difficulty and the hero, and a line that
 * was written by hand was wrong on most floors.
 */
import type { AttributeName, CharacterName } from '@/types';
import {
  FROST_THAW_POWER_BONUS,
  GLEAM_WARMUP_COINS,
  THICK_SHELL_SMALL_HIT_THRESHOLD,
  getBoardShrinkIntervalSeconds,
  getBombFuseSeconds,
  getClockThiefSeconds,
  getSpikeCount,
  getStallStrikeSeconds,
} from './enemyEngine';
import type { LabDifficultyId, LabEnemyAbilityId } from './types';

export interface FoeSaysWhen {
  /** The traits that count right now, or that the floor opens with. */
  traits: readonly AttributeName[];
  difficulty?: LabDifficultyId | null;
  fighter?: CharacterName | null;
}

/** Two short lines in the bubble: it is read on the way to the cards. */
export const FOE_MAX_WORDS = 12;
export const FOE_MAX_LETTERS = 50;

export function labFoeSays(ability: LabEnemyAbilityId, { traits, difficulty, fighter }: FoeSaysWhen): string {
  const stall = () => getStallStrikeSeconds(traits.length, difficulty, fighter);
  switch (ability) {
    case 'gleam_warmup': return `Match my glowing card for +${GLEAM_WARMUP_COINS} coins!`;
    case 'stall_striker': return `Find a Set in ${stall()} seconds or lose 1 heart!`;
    case 'clock_thief': return `Make a mistake and I steal ${getClockThiefSeconds(difficulty)} seconds!`;
    case 'board_shrinker': return `I take away a card every ${getBoardShrinkIntervalSeconds(traits.length, difficulty)} seconds!`;
    case 'thick_shell': return `Hits under ${THICK_SHELL_SMALL_HIT_THRESHOLD} deal half damage. Not Crits!`;
    case 'crystal_locks': return 'I lock 2 cards. Match next to them to hurt me!';
    case 'frost_locker': return `I freeze 2 cards. Later they deal +${FROST_THAW_POWER_BONUS} damage!`;
    case 'coin_pickpocket': return 'I steal your coins. Beat me to get double back!';
    case 'bomb_trapper': return `Find a Set in ${getBombFuseSeconds(traits.length, difficulty, fighter)} seconds or my bomb goes off!`;
    case 'spike_trapper': return `I put spikes on ${getSpikeCount(difficulty)} cards. They cost 1 heart!`;
    case 'boss_tri_hydra': return 'I take cards away. Small hits deal half damage!';
    case 'boss_all_brains': return 'Match a Brain every 3 Sets or lose 1 heart!';
    case 'boss_chrono_zero': return 'The clock runs fast, but you deal +40% damage!';
    case 'boss_void_maw': return `I eat cards. Wait ${stall()} seconds and lose 2 hearts!`;
    case 'boss_quill_star': return 'Break my 3 crystals! Each blocks 20% damage!';
    case 'boss_draconis': return 'I change the traits every 3 Sets!';
  }
}
