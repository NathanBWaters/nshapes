/**
 * Real fights (PostHog `fight_ended`, mode `lab`) next to simulated ones.
 *
 * People play older versions, and foes change. So a real fight is kept as damage per second and asked again: against
 * today's foe and today's clock, how strong would that have been? Hero and item changes since then are not undone, so a
 * gap is either the simulator's fault or the work of a patch: look at the version first.
 */
import { LAB_ENEMIES } from '../catalog';
import { labEnemyFor } from '../difficulty';
import type { LabDifficultyId } from '../types';
import { fightPower } from './power';

export interface RealFight {
  version: number;
  player: string;
  climb: string;
  hero: string;
  floor: number;
  difficulty: string;
  won: boolean;
  /** First try at this floor in this climb. */
  first: boolean;
  /** Against the foe it was. Known exactly since `lab_clock_left_share`, estimated from the time before that. */
  power: number;
  /** Against today's foe. */
  powerToday: number;
  sets: number;
  seconds: number;
  slips: number;
  weapons: string[];
  relics: string[];
}

type Props = Record<string, unknown>;
const num = (x: unknown): number => (typeof x === 'number' && Number.isFinite(x) ? x : Number(x) || 0);
const list = (x: unknown): string[] => (Array.isArray(x) ? x.map(String) : []);

export const versionNumber = (version: unknown): number => Number(String(version ?? '').split('.').pop()) || 0;

export const toRealFights = (events: readonly { timestamp?: unknown; properties?: unknown }[]): RealFight[] => {
  const seen = new Set<string>();
  const out: RealFight[] = [];
  const sorted = [...events].sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
  for (const event of sorted) {
    const p = (event.properties ?? {}) as Props;
    const floor = num(p.lab_floor);
    if (p.mode !== 'lab' || p.env !== 'prod' || floor < 1 || floor > LAB_ENEMIES.length) continue;
    if (p.lab_is_coop === true || num(p.lab_coop_party_size) > 1) continue;
    if (p.outcome !== 'won' && p.outcome !== 'lost') continue;
    const seconds = num(p.duration_ms) / 1000;
    const foeHealth = num(p.foe_max_hp);
    if (seconds <= 0 || foeHealth <= 0) continue;
    const won = p.outcome === 'won';
    const difficulty = String(p.lab_difficulty || 'standard');
    const foe = labEnemyFor(floor, difficulty as LabDifficultyId);
    const today = { health: foe.hp, seconds: foe.timerSec };
    const taken = won ? foeHealth : Math.min(foeHealth, num(p.damage));
    const known = p.lab_clock_left_share;
    const clockLeft = typeof known === 'number' ? known : 1 - seconds / today.seconds;
    const key = `${p.player_code}|${p.lab_run_id}|${floor}`;
    out.push({
      version: versionNumber(p.app_version),
      player: String(p.player_code ?? ''),
      climb: String(p.lab_run_id ?? ''),
      hero: String(p.fighter ?? ''),
      floor,
      difficulty,
      won,
      first: !seen.has(key),
      power: fightPower({ won, foeHealthTaken: taken / foeHealth, clockLeft }),
      powerToday: Math.min(50, Math.max(0.02, won ? (taken / today.health) * (today.seconds / seconds) : taken / today.health)),
      sets: num(p.sets),
      seconds,
      slips: num(p.mistakes),
      weapons: list(p.weapons),
      relics: list(p.lab_relics),
    });
    seen.add(key);
  }
  return out;
};
