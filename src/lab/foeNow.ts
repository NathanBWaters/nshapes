/**
 * What the foe is up to this second. Nothing of it is on screen all the time: `foeWarning` is the one line that comes up
 * when it is about to cost you a heart, and `foeNowLabel` is what a tap on the foe says.
 */
import {
  BOARD_SHRINKER_MIN_SIZE,
  BRAIN_EVERY_SETS,
  DRACONIS_EVERY_SETS,
  FROST_EVERY_MS,
  getBoardShrinkIntervalSeconds,
  getChronoArchitectPhase,
  getStallStrikeSeconds,
} from './enemyEngine';
import type { LabFightRuntimeState } from './engine';
import type { LabEnemyAbilityId, LabFightState, LabRunState } from './types';

/** From this many seconds before it strikes, the foe says so. */
export const FOE_WARNS_SECS = 5;

const secondsLeft = (fight: LabFightState, fromMs: number, everySec: number): number =>
  Math.max(1, Math.ceil(everySec - Math.max(0, fight.elapsedMs - fromMs) / 1000));

const strikesIn = (fight: LabFightState, run: LabRunState): number => {
  const rt = (fight as LabFightRuntimeState).enemyRuntime;
  return rt ? secondsLeft(fight, Math.max(fight.lastMatchAtMs, rt.lastStallStrikeAtMs), getStallStrikeSeconds(fight.activeAttributes.length, run.difficulty, run.fighter)) : Infinity;
};

/** The one thing worth a red line over the fight: do this now, or it costs a heart. */
export const foeWarning = (fight: LabFightState, run: LabRunState): { key: string; text: string } | null => {
  const rt = (fight as LabFightRuntimeState).enemyRuntime;
  if (!rt || fight.status !== 'playing' || fight.caged) return null;
  const now = rt.activeAbilities?.length ? rt.activeAbilities : [fight.enemyAbilityId ?? fight.enemy.abilityId];
  for (const id of now) {
    if (id === 'stall_striker' || id === 'boss_void_maw') {
      const left = strikesIn(fight, run);
      if (left <= FOE_WARNS_SECS) return { key: 'strike', text: `Find a Match! ${id === 'boss_void_maw' ? '−2♥' : '−1♥'} in ${left}` };
    }
    if (id === 'boss_all_brains' && BRAIN_EVERY_SETS - rt.setsSinceBrainMatch <= 1) return { key: 'brain', text: 'Match a Brain now!' };
  }
  return null;
};

/**
 * In two or three words, for the card that opens when you tap the foe. Only what changes during the fight: everything
 * else the foe has said itself, one line higher (`foeSays.ts`).
 */
export const foeNowLabel = (id: LabEnemyAbilityId, fight: LabFightState, run: LabRunState, coop: boolean): string | null => {
  const rt = (fight as LabFightRuntimeState).enemyRuntime;
  if (!rt) return null;
  const traits = fight.activeAttributes.length;
  const inMatches = (n: number) => `${n} Match${n === 1 ? '' : 'es'}`;
  const shrinksIn = () => secondsLeft(fight, rt.lastShrinkAtMs, getBoardShrinkIntervalSeconds(traits, run.difficulty));
  switch (id) {
    case 'stall_striker': return `−1♥ in ${strikesIn(fight, run)}s`;
    case 'board_shrinker': return fight.board.length <= BOARD_SHRINKER_MIN_SIZE ? `${fight.board.length} cards left` : `−1 card in ${shrinksIn()}s`;
    case 'crystal_locks':
    case 'boss_quill_star': {
      const left = fight.board.filter(c => c.isCrystalLocked).length;
      return left > 0 ? `Crystals ${left}/${id === 'boss_quill_star' ? 3 : 2}` : 'Crystals broken!';
    }
    case 'frost_locker': {
      const iced = fight.board.filter(c => (c.frozen ?? 0) > 0).length;
      return iced > 0 ? `Frozen: ${iced}` : `Ice in ${secondsLeft(fight, rt.lastFrostAtMs, FROST_EVERY_MS / 1000)}s`;
    }
    case 'coin_pickpocket': return fight.stolenCoinsPot ? `you win back ${fight.stolenCoinsPot * 2}¢` : null;
    case 'bomb_trapper': {
      const bomb = rt.activeBombs[0];
      return bomb ? `Bomb ${secondsLeft(fight, bomb.armedAtMs, bomb.fuseMs / 1000)}s` : 'No bomb';
    }
    case 'spike_trapper': return `Spikes: ${fight.board.filter(c => c.isTrapSpike).length}`;
    case 'boss_all_brains': {
      const left = BRAIN_EVERY_SETS - rt.setsSinceBrainMatch;
      return left <= 1 ? 'Brain now!' : `Brain in ${inMatches(left)}`;
    }
    case 'boss_chrono_zero': {
      const { phase, phaseRemainingMs } = getChronoArchitectPhase(coop ? Date.now() : fight.elapsedMs);
      const sec = Math.max(1, Math.ceil(phaseRemainingMs / 1000));
      return phase === 'fast' ? `+40% · ${sec}s` : `${coop ? 'No bonus' : 'Clock stopped'} · ${sec}s`;
    }
    case 'boss_void_maw': return `${fight.board.length <= BOARD_SHRINKER_MIN_SIZE ? `${fight.board.length} cards` : `−1 card ${shrinksIn()}s`} · −2♥ ${strikesIn(fight, run)}s`;
    case 'boss_draconis': return `New traits in ${inMatches(DRACONIS_EVERY_SETS - rt.draconisSetsSinceShift)}`;
    default: return null;
  }
};
