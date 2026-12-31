/**
 * What a foe does, in its own words: one short line, said in a bubble that points at the foe (`LabNextFoe`), and again
 * when its badge is tapped in the fight. The only place these words are written.
 *
 * Every number is asked of the engine: the seconds change with the traits, the difficulty and the hero, and a line that
 * was written by hand was wrong on most floors.
 */
import type { AttributeName, CharacterName } from '@/types';
import {
  CHRONO_CYCLE_MS,
  CHRONO_FAST_MS,
  HYDRA_RAINBOW_MULT,
  getActiveEnemyAbilities,
  getBoardShrinkIntervalSeconds,
  getBombFuseSeconds,
  getClockThiefSeconds,
  getSpikeCount,
  getStallStrikeSeconds,
  getThawBonus,
  getThickShellSize,
} from './enemyEngine';
import { GLEAM_WARMUP_COINS } from './gleam';
import type { LabDifficultyId, LabEnemyAbilityId, LabEnemyDef } from './types';

export interface FoeSaysWhen {
  /** The traits that count right now, or that the floor opens with. */
  traits: readonly AttributeName[];
  difficulty?: LabDifficultyId | null;
  fighter?: CharacterName | null;
  /** The foe itself: how thick its shell is and what its ice is worth go up with the floor. */
  foe?: Pick<LabEnemyDef, 'floor' | 'hp'>;
  /** With friends the clock belongs to everybody, so no foe can make it run faster or stop. */
  coop?: boolean;
}

/** Two short lines in the bubble: it is read on the way to the cards. */
export const FOE_MAX_WORDS = 12;
export const FOE_MAX_LETTERS = 50;

/** Keeps huge Endless Thick Shell numbers short and readable (e.g. `45K`, `1.2M`, `32B`) while keeping Floor 1–6 numbers exact. */
const formatShellSize = (n: number): string => {
  if (n >= 1_000_000_000) return `${Math.round(n / 100_000_000) / 10}B`.replace(/\.0B$/, 'B');
  if (n >= 1_000_000) return `${Math.round(n / 100_000) / 10}M`.replace(/\.0M$/, 'M');
  if (n >= 10_000) return `${Math.round(n / 100) / 10}K`.replace(/\.0K$/, 'K');
  return String(n);
};

export function labFoeSays(ability: LabEnemyAbilityId, { traits, difficulty, fighter, foe = { floor: 1, hp: 0 }, coop }: FoeSaysWhen): string {
  const stall = () => getStallStrikeSeconds(traits.length, difficulty, fighter);
  switch (ability) {
    case 'gleam_warmup': return `Match my shiny card for +${GLEAM_WARMUP_COINS} coins!`;
    case 'stall_striker': return `Find a Set in ${stall()} seconds or lose 1 heart!`;
    case 'clock_thief': return `Make a mistake and I steal ${getClockThiefSeconds(difficulty)} seconds!`;
    case 'board_shrinker': return `I take away a card every ${getBoardShrinkIntervalSeconds(traits.length, difficulty)} seconds!`;
    case 'thick_shell': return `Hits under ${formatShellSize(getThickShellSize(foe))} deal half damage. Not Crits!`;
    case 'crystal_locks': return 'I lock 2 cards. Match next to them to hurt me!';
    case 'frost_locker': return `I freeze 2 cards. Later they deal +${getThawBonus(foe.floor)} damage!`;
    case 'coin_pickpocket': return 'I steal your coins. Beat me to get double back!';
    case 'bomb_trapper': return `Match my bomb in ${getBombFuseSeconds(traits.length, difficulty, fighter)} seconds or lose 1 heart!`;
    case 'spike_trapper': return `I put spikes on ${getSpikeCount(difficulty)} cards. They cost 1 heart!`;
    case 'boss_tri_hydra': return `Rainbows deal +${Math.round((HYDRA_RAINBOW_MULT - 1) * 100)}%! Other Sets deal less!`;
    case 'boss_all_brains': return 'Match a Brain every 3 Sets or lose 1 heart!';
    case 'boss_chrono_zero': return coop
      ? `${CHRONO_FAST_MS / 1000} seconds of +40% damage, then ${(CHRONO_CYCLE_MS - CHRONO_FAST_MS) / 1000} without!`
      : 'Fast clock: +40% damage! Then the clock stops!';
    case 'boss_void_maw': return `I eat a card every ${getBoardShrinkIntervalSeconds(traits.length, difficulty)}s. Wait ${stall()}s, lose 2 hearts!`;
    case 'boss_quill_star': return 'Break my 3 crystals! Each blocks 20% damage!';
    case 'boss_draconis': return 'I change the traits every 3 Sets!';
  }
}

/** What a foe does on top on the harder difficulties. Multi-foe Endless squads each speak their own line instead. */
export function labFoeAlso(foe: Pick<LabEnemyDef, 'abilityId' | 'ability' | 'isBoss' | 'isElite' | 'floor' | 'hp' | 'squad'>, difficulty?: LabDifficultyId | null): string | null {
  if (foe.squad && foe.squad.length > 1) return null;
  const extra = getActiveEnemyAbilities(foe, difficulty).find(id => id !== (foe.abilityId ?? foe.ability?.id));
  switch (extra) {
    case 'spike_trapper': return `And spikes on ${getSpikeCount(difficulty)} cards!`;
    case 'bomb_trapper': return 'And a bomb!';
    case 'frost_locker': return 'And I freeze 2 cards!';
    case 'thick_shell': return `Hits under ${formatShellSize(getThickShellSize(foe))} deal half!`;
    default: return null;
  }
}

/** Playful tag-team lead-in when partner foes step forward in the Shop preview (`LabNextFoe`). */
export function labFoePartnerLead(index: number): string | null {
  if (index <= 0) return null;
  if (index === 1) return 'Also:';
  if (index === 2) return 'And also:';
  return 'Plus:';
}

/** Crisp 1–2 word label for compact multi-foe chips on the Shop and Fight HUD. */
export function labAbilityShortName(ability: LabEnemyAbilityId): string {
  switch (ability) {
    case 'gleam_warmup': return 'Shiny';
    case 'stall_striker': return 'Timer';
    case 'clock_thief': return 'Clock';
    case 'board_shrinker': return 'Shrink';
    case 'thick_shell': return 'Shell';
    case 'crystal_locks': return 'Crystals';
    case 'frost_locker': return 'Freeze';
    case 'coin_pickpocket': return 'Coins';
    case 'bomb_trapper': return 'Bomb';
    case 'spike_trapper': return 'Spikes';
    case 'boss_tri_hydra': return 'Rainbows';
    case 'boss_all_brains': return 'Brains';
    case 'boss_chrono_zero': return 'Chrono';
    case 'boss_void_maw': return 'Void';
    case 'boss_quill_star': return 'Quills';
    case 'boss_draconis': return 'Shift';
  }
}
