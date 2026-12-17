/**
 * Brotato-style cumulative damage attribution & over-time Battle Story engine.
 *
 * Pure, deterministic data transforms that attribute every point of damage in
 * `RunState.log` across individual Weapons (including their Synergy Graph hooks),
 * Fighter Passives, Skill Tree Nodes, Per-Weapon Timed Evolutions, Modifiers
 * (Rainbow / Parry / Surge / Holo), and Matched Sets.
 */
import type { IconName } from '@/components/Icon';
import { formatBigNumber } from '@/utils/bigNumber';
import { getArmoryWeapon } from '../data/armory';
import { WEAPON_EVOLUTIONS } from '../data/evolutions';
import { PASSIVES } from '../data/passives';
import { SYNERGY_ATTR_META } from '../data/synergy';
import { UPGRADES, getUpgrade } from '../data/upgrades';
import { ownerOfEvent } from '../data/weaponGuide';
import { getWeaponEvolution } from './sources';
import type {
  FightLogEntry,
  FightLogLine,
  PassiveId,
  RunEventType,
  RunState,
  RunStatus,
  SynergyAttrId,
  UpgradeDef,
  WeaponEvolutionDef,
} from '../types';
import type { FightReplayData } from '../history';

export type DamageSourceKind = 'weapon' | 'passive' | 'skill' | 'evolution' | 'set' | 'bonus';

export interface DamageSourceMeta {
  id: string;
  name: string;
  kind: DamageSourceKind;
  weaponId?: string;
  icon: IconName;
}

export interface DamageSourceSummary extends DamageSourceMeta {
  color: string;
  totalDamage: number;
  share: number;
  hits: number;
  biggestHit: number;
  /** Cumulative damage at each timeline point (length === story.points.length) */
  cumulative: number[];
}

export interface DamageTimelinePoint {
  /** Fight clock ms (or 1-based floor index when xAxisMode === 'floors') */
  tMs: number;
  label: string;
  totalCumulative: number;
  stepDamage: number;
  peakSourceId: string | null;
  callout?: string;
}

export interface CrescendoBeat {
  /** Normalized position 0.08..0.95 along the 3-second crescendo sweep */
  progress: number;
  pointIndex: number;
  sourceId: string;
  weaponId?: string;
  color: string;
  damage: number;
  label: string;
}

export interface DamageStory {
  totalDamage: number;
  durationMs: number;
  xAxisMode: 'time' | 'floors';
  sources: DamageSourceSummary[];
  /** Top up-to-5 curves plotted on the over-time graph */
  chartSources: DamageSourceSummary[];
  points: DamageTimelinePoint[];
  headline: string;
  crescendoBeats: CrescendoBeat[];
}

/** Persistent per-source ledger stored on `SpireRunStats` across all floors of a Starfall Summit climb. */
export interface SpireSourceDamageEntry {
  id: string;
  name: string;
  kind: DamageSourceKind;
  weaponId?: string;
  icon: IconName;
  damage: number;
  hits: number;
  biggestHit: number;
}

export interface SpireFloorDamageSnapshot {
  floor: number;
  foeName: string;
  totalDamage: number;
  bySource: Record<string, number>;
}

/** High-contrast Core Stack chart palette: distinct on dark-onyx telemetry backdrop & paper badges */
export const STORY_PALETTE = [
  '#F5B800', // Action Gold (MVP / lead curve)
  '#16AA98', // Logic Teal
  '#F0483E', // Impact Crimson
  '#38BDF8', // Sky Cobalt
  '#FB923C', // Ember Orange
  '#C084FC', // Prism Violet
  '#4ADE80', // Emerald
] as const;

const DAMAGE_LINE_TYPES = new Set<RunEventType>([
  'hit', 'rainbow', 'surge_hit', 'blast', 'laser', 'ricochet',
  'hot_streak_hit', 'grudge_release', 'patience', 'pinata_break', 'trap_defused',
  'board_wipe', 'links_snapped', 'cairn_shatter',
]);

const COLLATERAL_EVENT: Record<string, RunEventType> = {
  explosion: 'blast',
  laser: 'laser',
  ricochet: 'ricochet',
  fire: 'fire',
  connected: 'link_burst',
};

const COLLATERAL_FALLBACK_NAME: Record<string, { id: string; name: string; icon: IconName }> = {
  explosion: { id: 'fx:blast', name: 'Explosions', icon: 'lorc/bright-explosion' },
  laser: { id: 'fx:laser', name: 'Laser Beams', icon: 'lorc/lightning-arc' },
  ricochet: { id: 'fx:ricochet', name: 'Ricochets', icon: 'lorc/bouncing-sword' },
  fire: { id: 'fx:burn', name: 'Burn Damage', icon: 'lorc/candle-flame' },
  connected: { id: 'fx:link', name: 'Linked Cards', icon: 'lorc/lightning-branches' },
};

const PASSIVE_BY_NAME: Record<string, PassiveId> = {};
for (const [id, def] of Object.entries(PASSIVES) as [PassiveId, (typeof PASSIVES)[PassiveId]][]) {
  PASSIVE_BY_NAME[def.name.toLowerCase()] = id;
}

const EVOLUTION_BY_NAME: Record<string, WeaponEvolutionDef> = {};
for (const evo of WEAPON_EVOLUTIONS) {
  EVOLUTION_BY_NAME[evo.name.toLowerCase()] = evo;
}

const UPGRADE_BY_ID: Record<string, UpgradeDef> = {};
const UPGRADE_BY_NAME: Record<string, UpgradeDef> = {};
for (const u of UPGRADES) {
  UPGRADE_BY_ID[u.id] = u;
  UPGRADE_BY_NAME[u.name.toLowerCase()] = u;
}

const fmtClockShort = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const round1 = (n: number): number => Math.round(n * 10) / 10;

const isMultRuleLine = (l: FightLogLine): boolean =>
  l.type === 'rule' && Boolean(l.text?.includes('×'));

/** True when a `multItems` entry represents the global active-trait board multiplier (never credited as its own breakdown source). */
export const isBoardTraitMultItem = (item: { sourceRef?: string; label?: string }): boolean =>
  item.sourceRef === 'bonus:dimension' ||
  (typeof item.label === 'string' && /^\d+(?:d|\s*traits?)\b/i.test(item.label.trim()));

/** Resolve any ref/label/event line into canonical metadata (name, kind, weaponId, icon). */
export const resolveDamageSourceMeta = (
  opts: { sourceRef?: string; label?: string; line?: FightLogLine; held?: readonly string[] }
): DamageSourceMeta => {
  const held = opts.held ?? [];
  const rawRef = opts.sourceRef ?? opts.line?.sourceRef;

  if (rawRef?.startsWith('weapon:')) {
    const wid = rawRef.slice(7);
    const w = getArmoryWeapon(wid);
    return {
      id: `weapon:${wid}`,
      name: w?.name ?? opts.label ?? wid,
      kind: 'weapon',
      weaponId: wid,
      icon: (w?.icon as IconName | undefined) ?? 'lorc/crossed-swords',
    };
  }

  if (rawRef?.startsWith('evo:')) {
    const eid = rawRef.slice(4);
    const evo = getWeaponEvolution(eid);
    return {
      id: `evo:${eid}`,
      name: evo?.name ?? opts.label ?? eid,
      kind: 'evolution',
      ...(evo?.weaponId ? { weaponId: evo.weaponId } : {}),
      icon: (evo?.icon as IconName | undefined) ?? 'lorc/crystal-shine',
    };
  }

  if (rawRef?.startsWith('node:')) {
    const nid = rawRef.slice(5);
    return {
      id: `node:${nid}`,
      name: opts.label ?? nid,
      kind: 'skill',
      icon: 'lorc/spark-spirit',
    };
  }

  if (rawRef?.startsWith('scaling_passive:')) {
    const spId = rawRef.slice(16);
    return {
      id: `scaling_passive:${spId}`,
      name: opts.label ?? spId,
      kind: 'passive',
      icon: 'lorc/spark-spirit',
    };
  }

  if (rawRef?.startsWith('passive:')) {
    const pid = rawRef.slice(8) as PassiveId;
    const p = PASSIVES[pid];
    return {
      id: `passive:${pid}`,
      name: p?.name ?? opts.label ?? pid,
      kind: 'passive',
      icon: (p?.icon as IconName | undefined) ?? 'lorc/spark-spirit',
    };
  }

  if (rawRef?.startsWith('summit:')) {
    const sid = rawRef.slice(7);
    const name =
      sid === 'slot_mastery'
        ? 'Summit Slot Mastery'
        : sid === 'resonance'
          ? 'Summit Resonance'
          : opts.label ?? 'Starfall Summit';
    return {
      id: `summit:${sid}`,
      name,
      kind: 'bonus',
      icon: 'lorc/crystal-shine',
    };
  }

  if (rawRef?.startsWith('upgrade:')) {
    const uid = rawRef.slice(8);
    const u = UPGRADE_BY_ID[uid];
    return {
      id: `upgrade:${uid}`,
      name: u?.name ?? opts.label ?? uid,
      kind: 'passive',
      icon: (u?.icon as IconName | undefined) ?? 'lorc/gear-hammer',
    };
  }

  if (rawRef?.startsWith('set:')) {
    if (rawRef === 'set:cards') {
      return { id: 'set:cards', name: 'Matches', kind: 'set', icon: 'lorc/crossed-swords' };
    }
    if (rawRef === 'set:card_bonus') {
      return { id: 'set:card_bonus', name: 'Card Bonuses', kind: 'bonus', icon: 'lorc/flat-star' };
    }
    if (rawRef === 'set:holo') {
      return { id: 'bonus:holo', name: 'Holo Shine', kind: 'bonus', icon: 'delapouite/sparkles' };
    }
    return {
      id: rawRef,
      name: opts.label ?? 'Matches',
      kind: 'set',
      icon: 'lorc/crossed-swords',
    };
  }

  if (rawRef?.startsWith('synergy:')) {
    const attr = rawRef.slice(8) as SynergyAttrId;
    const meta = SYNERGY_ATTR_META[attr];
    return {
      id: rawRef,
      name: meta ? `${meta.label} Synergy` : (opts.label ?? 'Synergy Hooks'),
      kind: 'bonus',
      icon: meta?.icon ?? 'delapouite/sparkles',
    };
  }

  if (rawRef?.startsWith('bonus:')) {
    const CANONICAL_BONUS_META: Record<string, { name: string; icon: IconName }> = {
      'bonus:dimension': { name: 'Active Traits Bonus', icon: 'lorc/cubes' },
      'bonus:holo': { name: 'Holo Shine', icon: 'delapouite/sparkles' },
      'bonus:marks': { name: 'Mark Amplification', icon: 'lorc/archery-target' },
      'bonus:all_unique': { name: 'All Unique Match', icon: 'lorc/rainbow-star' },
      'bonus:rainbow': { name: 'Rainbow Match', icon: 'lorc/rainbow-star' },
      'bonus:parry': { name: 'Parry Counter', icon: 'lorc/sword-clash' },
      'bonus:surge': { name: 'Shading Surge', icon: 'lorc/power-lightning' },
      'bonus:purity': { name: 'Purity Chain', icon: 'lorc/crystal-shine' },
      'bonus:traps': { name: 'Trap Defusal', icon: 'lorc/checked-shield' },
      'bonus:board_power': { name: 'Board-Slot Power', icon: 'lorc/anvil-impact' },
      'bonus:card_power': { name: 'Card Power', icon: 'lorc/flat-star' },
      'bonus:battle_scaling': { name: 'Battle Scaling', icon: 'lorc/anvil-impact' },
      'bonus:time_surge': { name: 'Time Surge', icon: 'lorc/stopwatch' },
      'bonus:clock_slow': { name: 'Clock Slow', icon: 'lorc/stopwatch' },
      'bonus:number_lock': { name: 'Number Lock', icon: 'lorc/crystal-shine' },
      'bonus:synergy': { name: 'Synergy Hooks', icon: 'delapouite/sparkles' },
      'bonus:next_set_boost': { name: 'Next-Match Boost', icon: 'lorc/power-lightning' },
      'bonus:pinata': { name: 'Piñata', icon: 'delapouite/pinata' },
      'bonus:slow_start': { name: 'Slow Start', icon: 'lorc/stopwatch' },
      'bonus:echo': { name: 'Echo Match', icon: 'lorc/crystal-shine' },
      'bonus:flat': { name: 'Match Bonuses', icon: 'lorc/spark-spirit' },
      'bonus:mult': { name: 'Match Multipliers', icon: 'lorc/power-lightning' },
    };
    const known = CANONICAL_BONUS_META[rawRef];
    if (known) {
      return { id: rawRef, name: known.name, kind: 'bonus', icon: known.icon };
    }
    return {
      id: rawRef,
      name: opts.label ?? rawRef.slice(6),
      kind: 'bonus',
      icon: rawRef.endsWith('_weakness') ? 'lorc/sword-clash' : 'lorc/spark-spirit',
    };
  }

  if (rawRef?.startsWith('fx:')) {
    const CANONICAL_FX_META: Record<string, { name: string; icon: IconName }> = {
      'fx:blast': { name: 'Explosions', icon: 'lorc/bright-explosion' },
      'fx:laser': { name: 'Laser Beams', icon: 'lorc/lightning-arc' },
      'fx:ricochet': { name: 'Ricochets', icon: 'lorc/bouncing-sword' },
      'fx:burn': { name: 'Burn Damage', icon: 'lorc/candle-flame' },
      'fx:link': { name: 'Linked Cards', icon: 'lorc/lightning-branches' },
      'fx:board_wipe': { name: 'Board Wipe', icon: 'lorc/bright-explosion' },
      'fx:triggered': { name: 'Triggered Effects', icon: 'lorc/bright-explosion' },
    };
    const known = CANONICAL_FX_META[rawRef];
    return {
      id: rawRef,
      name: known?.name ?? opts.label ?? rawRef.slice(3),
      kind: 'bonus',
      icon: known?.icon ?? 'lorc/bright-explosion',
    };
  }

  if (opts.line) {
    const owner = ownerOfEvent(opts.line.type, opts.line.text, held);
    if (owner) {
      const w = getArmoryWeapon(owner);
      return {
        id: `weapon:${owner}`,
        name: w?.name ?? owner,
        kind: 'weapon',
        weaponId: owner,
        icon: (w?.icon as IconName | undefined) ?? 'lorc/crossed-swords',
      };
    }
    if (opts.line.type === 'hot_streak_hit') {
      const p = PASSIVES.hot_streak;
      return { id: 'passive:hot_streak', name: p.name, kind: 'passive', icon: p.icon };
    }
    if (opts.line.type === 'grudge_release') {
      return { id: 'passive:grudge', name: 'Grudge', kind: 'passive', icon: 'lorc/fist' };
    }
    if (opts.line.type === 'last_stand') {
      const p = PASSIVES.last_stand;
      return { id: 'passive:last_stand', name: p.name, kind: 'passive', icon: p.icon };
    }
    if (opts.line.type === 'patience') {
      const p = PASSIVES.patience;
      return { id: 'passive:patience', name: p.name, kind: 'passive', icon: p.icon };
    }
    if (opts.line.type === 'fire' || opts.line.text?.toLowerCase().includes('burn')) {
      return { id: 'fx:burn', name: 'Burn Damage', kind: 'bonus', icon: 'lorc/candle-flame' };
    }
    if (opts.line.type === 'blast') {
      return { id: 'fx:blast', name: 'Explosions', kind: 'bonus', icon: 'lorc/bright-explosion' };
    }
    if (opts.line.type === 'laser') {
      return { id: 'fx:laser', name: 'Laser Beams', kind: 'bonus', icon: 'lorc/lightning-arc' };
    }
    if (opts.line.type === 'ricochet') {
      return { id: 'fx:ricochet', name: 'Ricochets', kind: 'bonus', icon: 'lorc/bouncing-sword' };
    }
    if (opts.line.type === 'pinata_break') {
      return { id: 'bonus:pinata', name: 'Piñata', kind: 'bonus', icon: 'delapouite/pinata' };
    }
    if (opts.line.type === 'trap_defused') {
      return { id: 'bonus:traps', name: 'Trap Defusal', kind: 'bonus', icon: 'lorc/checked-shield' };
    }
    if (opts.line.type === 'board_wipe') {
      return { id: 'fx:board_wipe', name: 'Board Wipe', kind: 'bonus', icon: 'lorc/bright-explosion' };
    }
    if (opts.line.type === 'links_snapped') {
      return { id: 'fx:link', name: 'Linked Cards', kind: 'bonus', icon: 'lorc/lightning-branches' };
    }
  }

  const cleanLabel = (opts.label ?? opts.line?.source ?? opts.line?.text ?? '').replace(/!$/, '').trim();
  const low = cleanLabel.toLowerCase();

  if (PASSIVE_BY_NAME[low]) {
    const pid = PASSIVE_BY_NAME[low];
    const p = PASSIVES[pid];
    return { id: `passive:${pid}`, name: p.name, kind: 'passive', icon: p.icon };
  }
  if (EVOLUTION_BY_NAME[low]) {
    const evo = EVOLUTION_BY_NAME[low];
    return { id: `evo:${evo.id}`, name: evo.name, kind: 'evolution', weaponId: evo.weaponId, icon: evo.icon };
  }
  if (UPGRADE_BY_NAME[low]) {
    const u = UPGRADE_BY_NAME[low];
    return { id: `upgrade:${u.id}`, name: u.name, kind: 'passive', icon: u.icon };
  }
  if (low.includes('hot streak')) return { id: 'passive:hot_streak', name: PASSIVES.hot_streak.name, kind: 'passive', icon: PASSIVES.hot_streak.icon };
  if (low.includes('scrappy')) return { id: 'passive:scrappy', name: PASSIVES.scrappy.name, kind: 'passive', icon: PASSIVES.scrappy.icon };
  if (low.includes('last stand')) return { id: 'passive:last_stand', name: PASSIVES.last_stand.name, kind: 'passive', icon: PASSIVES.last_stand.icon };
  if (low.includes('grudge')) return { id: 'passive:grudge', name: 'Grudge', kind: 'passive', icon: 'lorc/fist' };
  if (low.includes('patience')) return { id: 'passive:patience', name: PASSIVES.patience.name, kind: 'passive', icon: PASSIVES.patience.icon };
  if (low.includes('combo')) return { id: 'passive:combo', name: PASSIVES.combo.name, kind: 'passive', icon: PASSIVES.combo.icon };
  if (low.includes('big scoop')) return { id: 'passive:big_scoop', name: PASSIVES.big_scoop.name, kind: 'passive', icon: PASSIVES.big_scoop.icon };
  if (low.includes('tidal counter')) return { id: 'passive:tidal_counter', name: PASSIVES.tidal_counter.name, kind: 'passive', icon: PASSIVES.tidal_counter.icon };
  if (
    low.includes('turtle spot') ||
    low.includes('turtle shatter') ||
    low === 'off-spot' ||
    low.includes('monolith crash') ||
    low.includes('cairn shatter') ||
    low === 'unanchored'
  ) {
    return { id: 'passive:living_monument', name: PASSIVES.living_monument.name, kind: 'passive', icon: PASSIVES.living_monument.icon };
  }
  if (low.includes('white-hot ember') || low.includes('ember devour') || low.includes('ember burn') || low.includes('crucible blaze') || low === 'cold-bite') {
    return { id: 'passive:crucible_blaze', name: PASSIVES.crucible_blaze.name, kind: 'passive', icon: PASSIVES.crucible_blaze.icon };
  }
  if (low.includes('chromatic') || low.includes('prism apex') || low.includes('quadra apex') || low === 'repeat note' || low === 'grand symphony') {
    return { id: 'passive:chromatic_ladder', name: PASSIVES.chromatic_ladder.name, kind: 'passive', icon: PASSIVES.chromatic_ladder.icon };
  }
  if (low.includes('contraband') || low.includes('counterfeit stamp') || low === 'honest tax') {
    return { id: 'passive:counterfeit_stamp', name: PASSIVES.counterfeit_stamp.name, kind: 'passive', icon: PASSIVES.counterfeit_stamp.icon };
  }
  if (
    low.includes('shell game') ||
    low.includes('multi-shell sweep') ||
    low.includes('3rd-tap finale') ||
    low.includes('blind 3rd finale') ||
    low === 'blind shell' ||
    low.includes('three-shell finale') ||
    low === 'plain tell'
  ) {
    return { id: 'passive:three_shell_finale', name: PASSIVES.three_shell_finale.name, kind: 'passive', icon: PASSIVES.three_shell_finale.icon };
  }
  if (low.includes('third-card crown') || low.includes('1st & 2nd card')) {
    return { id: 'passive:third_card_crown', name: PASSIVES.third_card_crown.name, kind: 'passive', icon: PASSIVES.third_card_crown.icon };
  }
  if (low.includes('voltaic') || low.includes('supercell') || low === 'calm damper') {
    return { id: 'passive:voltaic_storm', name: PASSIVES.voltaic_storm.name, kind: 'passive', icon: PASSIVES.voltaic_storm.icon };
  }
  if (
    low.includes('coiled ambush') || low.includes('twin fang') || low.includes('triple deathstrike') || low.includes('apex 4th fang') ||
    low.includes('slow stretch') || low.includes('double stretch') || low.includes('triple stretch') || low.includes('quad stretch')
  ) {
    return { id: 'passive:coiled_ambush', name: PASSIVES.coiled_ambush.name, kind: 'passive', icon: PASSIVES.coiled_ambush.icon };
  }
  if (low.includes('double-time beat') || low.includes('on-beat harmony') || low.includes('4/4 pocket') || low.includes('peak coda') || low === 'rushed' || low === 'dragged') {
    return { id: 'passive:four_four_pocket', name: PASSIVES.four_four_pocket.name, kind: 'passive', icon: PASSIVES.four_four_pocket.icon };
  }
  if (low.includes('piñata') || low.includes('pinata')) {
    return { id: 'bonus:pinata', name: 'Piñata', kind: 'bonus', icon: 'delapouite/pinata' };
  }
  if (low === 'slow start') {
    return { id: 'bonus:slow_start', name: 'Slow Start', kind: 'bonus', icon: 'lorc/stopwatch' };
  }
  if (low.includes('echo amplification') || low === 'echo match') {
    return { id: 'bonus:echo', name: 'Echo Match', kind: 'bonus', icon: 'lorc/crystal-shine' };
  }
  if (low === 'weapon scaling') {
    return { id: 'bonus:battle_scaling', name: 'Battle Scaling', kind: 'bonus', icon: 'lorc/anvil-impact' };
  }
  if (low === 'bonus') {
    return { id: 'bonus:flat', name: 'Match Bonuses', kind: 'bonus', icon: 'lorc/spark-spirit' };
  }
  if (low.includes('purity')) return { id: 'bonus:purity', name: 'Purity Chain', kind: 'bonus', icon: 'lorc/crystal-shine' };
  if (low.includes('trap') || low.includes('bomb throw') || low.includes('defus')) {
    return { id: 'bonus:traps', name: 'Trap Defusal', kind: 'bonus', icon: 'lorc/checked-shield' };
  }
  if (low.includes('next-match boost') || low.includes('next-set boost')) {
    return { id: 'bonus:next_set_boost', name: 'Next-Match Boost', kind: 'bonus', icon: 'lorc/power-lightning' };
  }
  if (low.includes('minimum damage floor')) {
    return { id: 'bonus:flat', name: 'Match Bonuses', kind: 'bonus', icon: 'lorc/spark-spirit' };
  }
  if (low.includes('mark amplification')) {
    return { id: 'bonus:marks', name: 'Mark Amplification', kind: 'bonus', icon: 'lorc/archery-target' };
  }
  if (low.includes('time surge')) {
    return { id: 'bonus:time_surge', name: 'Time Surge', kind: 'bonus', icon: 'lorc/stopwatch' };
  }
  if (low.includes('clock slow')) {
    return { id: 'bonus:clock_slow', name: 'Clock Slow', kind: 'bonus', icon: 'lorc/stopwatch' };
  }
  if (low.includes('number lock')) {
    return { id: 'bonus:number_lock', name: 'Number Lock', kind: 'bonus', icon: 'lorc/crystal-shine' };
  }
  if (low.includes('battle scaling')) {
    return { id: 'bonus:battle_scaling', name: 'Battle Scaling', kind: 'bonus', icon: 'lorc/anvil-impact' };
  }
  if (low.includes('heavy hitter')) {
    const u = getUpgrade('heavy_hitter');
    return { id: 'upgrade:heavy_hitter', name: u.name, kind: 'passive', icon: u.icon };
  }
  if (low === 'rainbow' || low === 'rainbow strike' || low === 'rainbow match') {
    return { id: 'bonus:rainbow', name: 'Rainbow Match', kind: 'bonus', icon: 'lorc/rainbow-star' };
  }
  if (low === 'all unique' || low === 'all unique match') {
    return { id: 'bonus:all_unique', name: 'All Unique Match', kind: 'bonus', icon: 'lorc/rainbow-star' };
  }
  if (low.includes('parry') || low.includes('counter')) return { id: 'bonus:parry', name: 'Parry Counter', kind: 'bonus', icon: 'lorc/sword-clash' };
  if (low.includes('surge')) return { id: 'bonus:surge', name: 'Shading Surge', kind: 'bonus', icon: 'lorc/power-lightning' };
  if (low.includes('holo')) return { id: 'bonus:holo', name: 'Holo Shine', kind: 'bonus', icon: 'delapouite/sparkles' };
  if (low.includes('board-slot power') || low.includes('slot power') || low.includes('board power')) {
    return { id: 'bonus:board_power', name: 'Board-Slot Power', kind: 'bonus', icon: 'lorc/anvil-impact' };
  }

  for (const wid of held) {
    const w = getArmoryWeapon(wid);
    if (w && low && (w.name.toLowerCase() === low || low.startsWith(w.name.toLowerCase()))) {
      return { id: `weapon:${wid}`, name: w.name, kind: 'weapon', weaponId: wid, icon: (w.icon as IconName) ?? 'lorc/crossed-swords' };
    }
  }

  if (cleanLabel) {
    if (/^\d+$/.test(cleanLabel)) {
      return { id: 'fx:triggered', name: 'Triggered Effects', kind: 'bonus', icon: 'lorc/bright-explosion' };
    }
    const CALLOUT_WEAPON: Record<string, string> = {
      twin: 'twin-blade',
      encore: 'encore-mask',
      'hex unlocked': 'hex-lock',
      'hot toss': 'hot-potato',
      'gilded liquidation': 'gilded-ledger',
      'dead-eye bounty': 'wanted-poster',
    };
    if (CALLOUT_WEAPON[low]) {
      const wid = CALLOUT_WEAPON[low];
      const w = getArmoryWeapon(wid);
      return { id: `weapon:${wid}`, name: w?.name ?? cleanLabel, kind: 'weapon', weaponId: wid, icon: (w?.icon as IconName | undefined) ?? 'lorc/crossed-swords' };
    }
    const TRIGGERED_CALLOUTS = new Set([
      'sacrifice', 'slot drain', 'unstuck', 'purge marks', 'holo drain',
      'combo cash-in', 'avalanche', 'soul burst', 'steam quench', 'compact', 'pruned',
      'anchor time', 'wipe treasure',
    ]);
    if (TRIGGERED_CALLOUTS.has(low)) {
      return { id: 'fx:triggered', name: 'Triggered Effects', kind: 'bonus', icon: 'lorc/bright-explosion' };
    }
    return { id: `bonus:${low.replace(/[^a-z0-9]+/g, '_')}`, name: cleanLabel, kind: 'bonus', icon: 'lorc/spark-spirit' };
  }
  return { id: 'set:cards', name: 'Matches', kind: 'set', icon: 'lorc/crossed-swords' };
};

/** Attribute a single `FightLogEntry`'s damage across contributing sources (conserving exact `entry.damage`). */
const attributeEntry = (
  e: FightLogEntry,
  held: readonly string[],
  metaMap: Map<string, DamageSourceMeta>
): Record<string, number> => {
  const out: Record<string, number> = {};
  const entryDamage = Number.isFinite(e.damage) ? e.damage : 0;
  if (entryDamage <= 0) return out;
  const setDamage = Number.isFinite(e.setDamage) ? Math.max(0, e.setDamage) : 0;

  const credit = (meta: DamageSourceMeta, amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    if (!metaMap.has(meta.id)) metaMap.set(meta.id, meta);
    out[meta.id] = (out[meta.id] ?? 0) + amount;
  };

  const setCardsMeta: DamageSourceMeta = { id: 'set:cards', name: 'Matches', kind: 'set', icon: 'lorc/crossed-swords' };
  const cardBonusMeta: DamageSourceMeta = { id: 'set:card_bonus', name: 'Card Bonuses', kind: 'bonus', icon: 'lorc/flat-star' };

  // ── 1. Set hit damage (`setDamage`) ────────────────────────────────────────
  if (e.kind === 'set' && e.set && setDamage > 0) {
    const m = e.set;
    const setPart: Record<string, number> = {};
    const addSet = (meta: DamageSourceMeta, amt: number) => {
      if (!Number.isFinite(amt) || amt <= 0) return;
      if (!metaMap.has(meta.id)) metaMap.set(meta.id, meta);
      setPart[meta.id] = (setPart[meta.id] ?? 0) + amt;
    };

    const cardsPts = Number.isFinite(m.cards) ? m.cards : 0;
    const baseCards = Number.isFinite(m.baseCards) ? m.baseCards! : Math.min(cardsPts, (m.cardCount ?? 3) * 2);
    const cardBonus = Number.isFinite(m.cardBonus) ? m.cardBonus! : Math.max(0, cardsPts - baseCards);
    addSet(setCardsMeta, baseCards);
    if (m.cardPowerItems && m.cardPowerItems.length > 0) {
      let cpSum = 0;
      for (const item of m.cardPowerItems) {
        if (!Number.isFinite(item.amount) || item.amount <= 0) continue;
        cpSum += item.amount;
        addSet(resolveDamageSourceMeta({ sourceRef: item.sourceRef, label: item.label, held }), item.amount);
      }
      if (cardBonus - cpSum > 0.05) addSet(cardBonusMeta, cardBonus - cpSum);
    } else if (cardBonus > 0) {
      addSet(cardBonusMeta, cardBonus);
    }

    const collateral = m.collateral ?? {};
    let collateralSum = 0;
    if (m.collateralItems && m.collateralItems.length > 0) {
      for (const item of m.collateralItems) {
        if (!Number.isFinite(item.amount) || item.amount <= 0) continue;
        collateralSum += item.amount;
        addSet(resolveDamageSourceMeta({ sourceRef: item.sourceRef, label: item.label, held }), item.amount);
      }
      const rawCollTotal = Object.values(collateral).reduce((s, v) => s + (Number.isFinite(v) ? (v ?? 0) : 0), 0);
      if (rawCollTotal - collateralSum > 0.05) {
        addSet({ id: 'fx:triggered', name: 'Collateral Cards', kind: 'bonus', icon: 'lorc/bright-explosion' }, rawCollTotal - collateralSum);
        collateralSum = rawCollTotal;
      }
    } else {
      for (const [kind, pts] of Object.entries(collateral)) {
        if (!pts || !Number.isFinite(pts) || pts <= 0) continue;
        collateralSum += pts;
        const evType = COLLATERAL_EVENT[kind];
        const owner = evType ? ownerOfEvent(evType, undefined, held) : null;
        if (owner) {
          const w = getArmoryWeapon(owner);
          addSet({ id: `weapon:${owner}`, name: w?.name ?? owner, kind: 'weapon', weaponId: owner, icon: (w?.icon as IconName) ?? 'lorc/bright-explosion' }, pts);
        } else {
          const fb = COLLATERAL_FALLBACK_NAME[kind] ?? { id: `fx:${kind}`, name: kind, icon: 'lorc/bright-explosion' as IconName };
          addSet({ ...fb, kind: 'bonus' }, pts);
        }
      }
    }

    const surgeInMult = (m.multItems ?? []).some(it => it.label.toLowerCase().includes('surge'));
    const surgeMult = Number.isFinite(m.surgeMultiplier) ? (m.surgeMultiplier ?? 1) : 1;
    const preSurge = !surgeInMult && surgeMult > 1 ? surgeMult : 1;
    if (preSurge > 1) {
      const surgeLift = (cardsPts + collateralSum) * (preSurge - 1);
      addSet({ id: 'bonus:surge', name: 'Shading Surge', kind: 'bonus', icon: 'lorc/power-lightning' }, surgeLift);
    }

    let flatSum = 0;
    let hasBoardPowerItem = Boolean(m.slotBonusItems && m.slotBonusItems.length > 0);
    if (m.flatItems && m.flatItems.length > 0) {
      for (const item of m.flatItems) {
        if (!Number.isFinite(item.amount) || item.amount <= 0) continue;
        if (item.label.toLowerCase().includes('board-slot power')) hasBoardPowerItem = true;
        flatSum += item.amount;
        addSet(resolveDamageSourceMeta({ sourceRef: item.sourceRef, label: item.label, held }), item.amount);
      }
    }
    if ((m.slotBonus ?? 0) > 0 && !hasBoardPowerItem) {
      const sb = Number.isFinite(m.slotBonus) ? (m.slotBonus ?? 0) : 0;
      flatSum += sb;
      addSet({ id: 'bonus:board_power', name: 'Board-Slot Power', kind: 'bonus', icon: 'lorc/anvil-impact' }, sb);
    }
    const flatBonus = Number.isFinite(m.flatBonus) ? m.flatBonus : 0;
    const flatRem = flatBonus - flatSum;
    if (flatRem > 0.05) {
      addSet({ id: 'bonus:flat', name: 'Match Bonuses', kind: 'bonus', icon: 'lorc/spark-spirit' }, flatRem);
    }

    const preMult = Math.max(0, (cardsPts + collateralSum) * preSurge + Math.max(0, flatBonus));

    // Distribute the global active-trait multiplier (`1 / 2 / 6 / 24 / 120`) across the match's real
    // damage contributors instead of crediting a standalone board-trait row on results screens.
    const allMultItems = (m.multItems ?? []).filter(it => Number.isFinite(it.amount) && it.amount > 0);
    const traitMultFromItems = allMultItems
      .filter(it => isBoardTraitMultItem(it) && it.amount > 1)
      .reduce((prod, it) => prod * it.amount, 1);
    const traitMult = Math.max(
      1,
      Number.isFinite(m.dimensionMultiplier) && (m.dimensionMultiplier ?? 1) > 1
        ? m.dimensionMultiplier!
        : traitMultFromItems
    );
    const nonTraitMultItems = allMultItems.filter(it => !isBoardTraitMultItem(it));
    const nonTraitPosMults = nonTraitMultItems.filter(it => it.amount > 1);
    const negMultProd = nonTraitMultItems
      .filter(it => it.amount < 1)
      .reduce((prod, it) => prod * it.amount, 1);

    const baseScale = traitMult * negMultProd;
    if (baseScale !== 1) {
      for (const id of Object.keys(setPart)) {
        setPart[id] *= baseScale;
      }
    }

    const rawMult = Number.isFinite(m.multiplier) && m.multiplier > 0 ? m.multiplier : 1;
    const impliedPosMult = (rawMult / traitMult) / Math.max(0.01, negMultProd);
    const scaledBase = preMult * baseScale;
    const multLift = impliedPosMult > 1.005 ? scaledBase * (impliedPosMult - 1) : 0;
    if (multLift > 0.05) {
      if (nonTraitPosMults.length > 0) {
        const weightSum = nonTraitPosMults.reduce((s, it) => s + Math.log(it.amount), 0) || nonTraitPosMults.length;
        for (const it of nonTraitPosMults) {
          const share = weightSum > 0 ? Math.log(it.amount) / weightSum : 1 / nonTraitPosMults.length;
          addSet(resolveDamageSourceMeta({ sourceRef: it.sourceRef, label: it.label, held }), multLift * share);
        }
      } else if (impliedPosMult > 1.01) {
        addSet(
          m.rainbow
            ? { id: 'bonus:rainbow', name: 'Rainbow Match', kind: 'bonus', icon: 'lorc/rainbow-star' }
            : { id: 'bonus:mult', name: 'Match Multipliers', kind: 'bonus', icon: 'lorc/power-lightning' },
          multLift
        );
      }
    }

    let extraSum = 0;
    if (m.extraItems && m.extraItems.length > 0) {
      for (const it of m.extraItems) {
        if (!Number.isFinite(it.amount) || it.amount <= 0) continue;
        extraSum += it.amount;
        addSet(resolveDamageSourceMeta({ sourceRef: it.sourceRef, label: it.label, held }), it.amount);
      }
    }
    const extra = Number.isFinite(m.extra) ? m.extra : 0;
    if (extra - extraSum > 0.05) {
      addSet({ id: 'bonus:purity', name: 'Purity & Traps', kind: 'bonus', icon: 'lorc/crystal-shine' }, extra - extraSum);
    }

    const rawSetSum = Object.values(setPart).reduce((s, v) => s + v, 0);
    if (rawSetSum > 0) {
      const scale = setDamage / rawSetSum;
      for (const [id, v] of Object.entries(setPart)) {
        const meta = metaMap.get(id) ?? setCardsMeta;
        credit(meta, v * scale);
      }
    } else {
      credit(setCardsMeta, setDamage);
    }
  } else if (setDamage > 0) {
    credit(setCardsMeta, setDamage);
  }

  // ── 2. Triggered / Follow-up / Burn damage (`entryDamage - setDamage`) ────
  const triggered = Math.max(0, entryDamage - setDamage);
  if (triggered > 0.05) {
    const trigPart: Record<string, number> = {};
    const hasSetMath = e.kind === 'set' && Boolean(e.set);
    let skippedPrimary = false;
    for (const l of e.lines ?? []) {
      const amt = l.amount ?? 0;
      if (amt <= 0 || !Number.isFinite(amt)) continue;
      const isPrimaryHit = !l.text && (l.type === 'hit' || l.type === 'rainbow' || l.type === 'surge_hit');
      if (isPrimaryHit && (!skippedPrimary || hasSetMath)) {
        skippedPrimary = true;
        continue;
      }
      if (hasSetMath && (l.type === 'rule' || l.type === 'hot_streak_hit' || l.type === 'grudge_release' || l.type === 'patience' || l.type === 'trap_defused')) {
        continue;
      }
      const isDmg = DAMAGE_LINE_TYPES.has(l.type) || (l.type === 'rule' && !isMultRuleLine(l));
      if (!isDmg) continue;
      const meta = resolveDamageSourceMeta({ sourceRef: l.sourceRef, label: l.source ?? l.text, line: l, held });
      if (!metaMap.has(meta.id)) metaMap.set(meta.id, meta);
      trigPart[meta.id] = (trigPart[meta.id] ?? 0) + amt;
    }
    const rawTrigSum = Object.values(trigPart).reduce((s, v) => s + v, 0);
    if (rawTrigSum > 0) {
      const scale = triggered / rawTrigSum;
      for (const [id, v] of Object.entries(trigPart)) {
        const meta = metaMap.get(id)!;
        credit(meta, v * scale);
      }
    } else {
      const fb: DamageSourceMeta =
        e.kind === 'burn'
          ? { id: 'fx:burn', name: 'Burn Damage', kind: 'bonus', icon: 'lorc/candle-flame' }
          : { id: 'fx:triggered', name: 'Triggered Effects', kind: 'bonus', icon: 'lorc/bright-explosion' };
      credit(fb, triggered);
    }
  }

  return out;
};

/** Choose up to 7 well-spaced musical/particle crescendo peaks across the 3-second replay sweep. */
const pickCrescendoBeats = (
  points: readonly DamageTimelinePoint[],
  sourcesById: Map<string, DamageSourceSummary>,
  stepDeltas: readonly Record<string, number>[]
): CrescendoBeat[] => {
  if (points.length <= 1) return [];
  const totalSpan = Math.max(1, points.length - 1);
  const candidates: { idx: number; damage: number; sourceId: string; callout?: string }[] = [];
  for (let i = 1; i < points.length; i++) {
    const pt = points[i];
    if (pt.stepDamage <= 0) continue;
    const deltas = stepDeltas[i] ?? {};
    let bestId = pt.peakSourceId ?? '';
    let bestScore = -1;
    for (const [id, amt] of Object.entries(deltas)) {
      const s = sourcesById.get(id);
      const boost = s?.kind === 'weapon' ? 1.35 : s?.kind === 'evolution' ? 1.3 : s?.kind === 'passive' || s?.kind === 'skill' ? 1.2 : 1;
      if (amt * boost > bestScore) {
        bestScore = amt * boost;
        bestId = id;
      }
    }
    if (bestId) candidates.push({ idx: i, damage: pt.stepDamage, sourceId: bestId, callout: pt.callout });
  }
  if (candidates.length === 0) return [];

  const maxBeats = Math.min(7, candidates.length);
  const chosen: typeof candidates = [];
  const used = new Set<number>();

  const last = candidates[candidates.length - 1];
  chosen.push(last);
  used.add(last.idx);

  const remaining = candidates
    .slice(0, -1)
    .sort((a, b) => (b.damage + (b.callout ? 8 : 0)) - (a.damage + (a.callout ? 8 : 0)));

  const seenSources = new Set<string>([last.sourceId]);
  const minGap = Math.max(0.11, 0.72 / Math.max(2, maxBeats));

  const tryPick = (requireNewSource: boolean) => {
    for (const c of remaining) {
      if (chosen.length >= maxBeats) break;
      if (used.has(c.idx)) continue;
      if (requireNewSource && seenSources.has(c.sourceId)) continue;
      const p = c.idx / totalSpan;
      if (chosen.some(o => Math.abs(o.idx / totalSpan - p) < minGap)) continue;
      chosen.push(c);
      used.add(c.idx);
      seenSources.add(c.sourceId);
    }
  };
  tryPick(true);
  tryPick(false);

  chosen.sort((a, b) => a.idx - b.idx);
  return chosen.map(c => {
    const src = sourcesById.get(c.sourceId);
    const rawProgress = c.idx / totalSpan;
    const progress = chosen.length === 1 ? 0.88 : Math.max(0.06, Math.min(0.985, rawProgress));
    const label = c.callout ?? (src ? `${src.name} +${Math.round(c.damage)}` : `+${Math.round(c.damage)}`);
    return {
      progress,
      pointIndex: c.idx,
      sourceId: c.sourceId,
      weaponId: src?.weaponId,
      color: src?.color ?? STORY_PALETTE[0],
      damage: round1(c.damage),
      label,
    };
  });
};

interface DamageStoryLogInput {
  log: readonly FightLogEntry[];
  heldWeaponIds: readonly string[];
  totalDamage: number;
  elapsedMs: number;
  matches: number;
  biggestHit: number;
  status: RunStatus;
}

/** Shared pure core used by both live `RunState` (`LevelResults`) and persisted `FightReplayData` (`BattleHistory`). */
const buildDamageStoryFromLog = (input: DamageStoryLogInput): DamageStory => {
  const held = input.heldWeaponIds;
  const metaMap = new Map<string, DamageSourceMeta>();
  const totals = new Map<string, { damage: number; hits: number; biggestHit: number }>();

  const points: DamageTimelinePoint[] = [
    { tMs: 0, label: '0:00', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
  ];
  const stepDeltas: Record<string, number>[] = [{}];
  const runningBySource = new Map<string, number>();
  const snapshots: Map<string, number>[] = [new Map()];

  let cumulativeTotal = 0;
  let setCount = 0;

  for (const e of input.log) {
    if (e.kind === 'set') setCount += 1;
    const entryDamage = Number.isFinite(e.damage) ? e.damage : 0;
    if (entryDamage <= 0) continue;

    const deltas = attributeEntry(e, held, metaMap);
    let peakId: string | null = null;
    let peakAmt = -1;
    for (const [id, amt] of Object.entries(deltas)) {
      if (!Number.isFinite(amt) || amt <= 0) continue;
      const prev = totals.get(id) ?? { damage: 0, hits: 0, biggestHit: 0 };
      prev.damage += amt;
      prev.hits += 1;
      if (amt > prev.biggestHit) prev.biggestHit = amt;
      totals.set(id, prev);
      runningBySource.set(id, (runningBySource.get(id) ?? 0) + amt);
      if (amt > peakAmt) {
        peakAmt = amt;
        peakId = id;
      }
    }

    cumulativeTotal += entryDamage;
    const lines = e.lines ?? [];
    let callout: string | undefined;
    if (lines.some(l => l.type === 'foe_defeated')) callout = 'Knocked Out!';
    else if (lines.some(l => l.type === 'perfect_parry')) callout = 'Perfect Block!';
    else if (lines.some(l => l.type === 'evolution_ascend')) callout = 'Ascended!';
    else if (lines.some(l => l.type === 'evolution_start')) callout = 'Evolution!';
    else if (e.set?.rainbow) callout = `Rainbow +${formatBigNumber(Math.round(entryDamage), { compactFrom: 10000 })}`;

    const entryT = Number.isFinite(e.t) ? e.t : 0;
    points.push({
      tMs: entryT,
      label: e.kind === 'set' ? `M${setCount}` : fmtClockShort(entryT),
      totalCumulative: round1(cumulativeTotal),
      stepDamage: round1(entryDamage),
      peakSourceId: peakId,
      callout,
    });
    stepDeltas.push(deltas);
    snapshots.push(new Map(runningBySource));
  }

  const fallbackTotalDamage = Number.isFinite(input.totalDamage) ? input.totalDamage : 0;
  const safeElapsedMs = Number.isFinite(input.elapsedMs) ? input.elapsedMs : 0;
  const safeBiggestHit = Number.isFinite(input.biggestHit) ? input.biggestHit : 0;

  if (points.length === 1 && fallbackTotalDamage > 0) {
    const fallbackMeta: DamageSourceMeta = { id: 'set:cards', name: 'Matches', kind: 'set', icon: 'lorc/crossed-swords' };
    metaMap.set(fallbackMeta.id, fallbackMeta);
    totals.set(fallbackMeta.id, {
      damage: fallbackTotalDamage,
      hits: Math.max(1, input.matches),
      biggestHit: safeBiggestHit || fallbackTotalDamage,
    });
    const snap = new Map<string, number>([[fallbackMeta.id, fallbackTotalDamage]]);
    points.push({
      tMs: Math.max(1000, safeElapsedMs),
      label: fmtClockShort(safeElapsedMs),
      totalCumulative: round1(fallbackTotalDamage),
      stepDamage: round1(fallbackTotalDamage),
      peakSourceId: fallbackMeta.id,
      callout: input.status === 'won' ? 'Knocked Out!' : undefined,
    });
    stepDeltas.push({ [fallbackMeta.id]: fallbackTotalDamage });
    snapshots.push(snap);
    cumulativeTotal = fallbackTotalDamage;
  }

  const grandTotal = round1(cumulativeTotal);
  const sortedIds = [...totals.entries()]
    .filter(([, s]) => s.damage >= 0.05)
    .sort((a, b) => b[1].damage - a[1].damage)
    .map(([id]) => id);

  const sources: DamageSourceSummary[] = sortedIds.map((id, idx) => {
    const meta = metaMap.get(id)!;
    const stat = totals.get(id)!;
    const cumulative = snapshots.map(snap => round1(snap.get(id) ?? 0));
    return {
      ...meta,
      color: STORY_PALETTE[idx % STORY_PALETTE.length],
      totalDamage: round1(stat.damage),
      share: grandTotal > 0 ? stat.damage / grandTotal : 0,
      hits: stat.hits,
      biggestHit: round1(stat.biggestHit),
      cumulative,
    };
  });

  const sourcesById = new Map(sources.map(s => [s.id, s]));
  const chartSources = sources.slice(0, 5);
  const crescendoBeats = pickCrescendoBeats(points, sourcesById, stepDeltas);

  const mvp = sources[0];
  let peakPt: DamageTimelinePoint | null = null;
  for (let i = 1; i < points.length; i++) {
    if (!peakPt || points[i].stepDamage > peakPt.stepDamage) peakPt = points[i];
  }
  let headline = 'No damage dealt this battle.';
  if (mvp && grandTotal > 0) {
    const pct = Math.max(1, Math.round(mvp.share * 100));
    const peakPart =
      peakPt && peakPt.stepDamage > 0
        ? ` · Biggest hit: ${formatBigNumber(Math.round(peakPt.stepDamage), { compactFrom: 10000 })} damage`
        : '';
    headline = `${mvp.name} led with ${formatBigNumber(Math.round(mvp.totalDamage), { compactFrom: 10000 })} damage (${pct}%)${peakPart}`;
  }

  return {
    totalDamage: grandTotal,
    durationMs: Math.max(1000, safeElapsedMs, points[points.length - 1]?.tMs ?? 0),
    xAxisMode: 'time',
    sources,
    chartSources,
    points,
    headline,
    crescendoBeats,
  };
};

/** Build a complete Brotato-style Damage Story from a finished (or in-progress) `RunState`. */
export const buildDamageStory = (run: RunState): DamageStory =>
  buildDamageStoryFromLog({
    log: run.log,
    heldWeaponIds: run.weapons.map(w => w.id),
    totalDamage: run.totalDamage,
    elapsedMs: run.elapsedMs,
    matches: run.matches,
    biggestHit: run.biggestHit,
    status: run.status,
  });

/** Build the exact same animated Damage Breakdown Story from persisted `FightReplayData` (Camp -> History). */
export const buildDamageStoryFromReplay = (replay: FightReplayData): DamageStory =>
  buildDamageStoryFromLog({
    log: replay.log,
    heldWeaponIds: replay.weapons,
    totalDamage: replay.totalDamage,
    elapsedMs: replay.elapsedMs,
    matches: replay.matches,
    biggestHit: replay.biggestHit ?? 0,
    status: replay.status,
  });

/**
 * Merge one finished Starfall Summit battle's damage breakdown into the cumulative run-wide ledger
 * stored on `SpireRunStats`.
 */
export const mergeSpireDamageLedger = (
  prevSources: Record<string, SpireSourceDamageEntry> | undefined,
  prevFloors: SpireFloorDamageSnapshot[] | undefined,
  floor: number,
  fight: RunState
): { sourceDamage: Record<string, SpireSourceDamageEntry>; floorLedger: SpireFloorDamageSnapshot[] } => {
  const story = buildDamageStory(fight);
  const nextSources: Record<string, SpireSourceDamageEntry> = { ...(prevSources ?? {}) };
  const bySource: Record<string, number> = {};

  for (const s of story.sources) {
    bySource[s.id] = s.totalDamage;
    const existing = nextSources[s.id];
    nextSources[s.id] = existing
      ? {
          ...existing,
          damage: round1(existing.damage + s.totalDamage),
          hits: existing.hits + s.hits,
          biggestHit: Math.max(existing.biggestHit, s.biggestHit),
        }
      : {
          id: s.id,
          name: s.name,
          kind: s.kind,
          weaponId: s.weaponId,
          icon: s.icon,
          damage: s.totalDamage,
          hits: s.hits,
          biggestHit: s.biggestHit,
        };
  }

  const nextFloors: SpireFloorDamageSnapshot[] = [
    ...(prevFloors ?? []),
    { floor, foeName: fight.foeName, totalDamage: story.totalDamage, bySource },
  ];

  return { sourceDamage: nextSources, floorLedger: nextFloors };
};

/** Build a cumulative full-climb Brotato Damage Story across every floor of a Starfall Summit run. */
export const buildSpireRunDamageStory = (
  sourceDamage: Record<string, SpireSourceDamageEntry> | undefined,
  floorLedger: readonly SpireFloorDamageSnapshot[] | undefined
): DamageStory | null => {
  const rawEntries = Object.values(sourceDamage ?? {}).filter(e => e.damage >= 0.05);
  const rawFloors = floorLedger ?? [];
  if (rawEntries.length === 0 || rawFloors.length === 0) return null;

  // Migrate any legacy in-flight Summit ledger that recorded `bonus:dimension` by redistributing
  // its share proportionally across each floor's real damage sources (exact total conserved).
  const hasLegacyTraitSource =
    rawEntries.some(e => e.id === 'bonus:dimension') ||
    rawFloors.some(fl => (fl.bySource['bonus:dimension'] ?? 0) > 0);
  let entries = rawEntries;
  let floors = rawFloors;
  if (hasLegacyTraitSource) {
    const redistributedFloors: SpireFloorDamageSnapshot[] = [];
    const mergedById = new Map<string, SpireSourceDamageEntry>();
    for (const e of rawEntries) {
      if (e.id === 'bonus:dimension') continue;
      mergedById.set(e.id, { ...e, damage: 0 });
    }
    for (const fl of rawFloors) {
      const nextBySource: Record<string, number> = {};
      const dimAmt = Number.isFinite(fl.bySource['bonus:dimension']) ? Math.max(0, fl.bySource['bonus:dimension']) : 0;
      let otherSum = 0;
      for (const [id, amt] of Object.entries(fl.bySource)) {
        if (id === 'bonus:dimension' || !Number.isFinite(amt) || amt <= 0) continue;
        nextBySource[id] = amt;
        otherSum += amt;
      }
      if (dimAmt > 0) {
        if (otherSum > 0) {
          const factor = (otherSum + dimAmt) / otherSum;
          for (const id of Object.keys(nextBySource)) {
            nextBySource[id] = round1(nextBySource[id] * factor);
          }
        } else {
          nextBySource['set:cards'] = round1((nextBySource['set:cards'] ?? 0) + dimAmt);
          if (!mergedById.has('set:cards')) {
            mergedById.set('set:cards', {
              id: 'set:cards',
              name: 'Matches',
              kind: 'set',
              icon: 'lorc/crossed-swords',
              damage: 0,
              hits: 1,
              biggestHit: dimAmt,
            });
          }
        }
      }
      for (const [id, amt] of Object.entries(nextBySource)) {
        const cur = mergedById.get(id);
        if (cur) {
          cur.damage = round1(cur.damage + amt);
          cur.biggestHit = Math.max(cur.biggestHit, amt);
        }
      }
      redistributedFloors.push({ ...fl, bySource: nextBySource });
    }
    floors = redistributedFloors;
    entries = [...mergedById.values()].filter(e => e.damage >= 0.05);
    if (entries.length === 0) return null;
  }

  const sorted = [...entries].sort((a, b) => b.damage - a.damage);
  const points: DamageTimelinePoint[] = [
    { tMs: 0, label: 'Start', totalCumulative: 0, stepDamage: 0, peakSourceId: null },
  ];
  const running = new Map<string, number>();
  const snapshots: Map<string, number>[] = [new Map()];
  const stepDeltas: Record<string, number>[] = [{}];
  let grandTotal = 0;

  for (const fl of floors) {
    grandTotal += fl.totalDamage;
    let peakId: string | null = null;
    let peakAmt = -1;
    for (const [id, amt] of Object.entries(fl.bySource)) {
      running.set(id, (running.get(id) ?? 0) + amt);
      if (amt > peakAmt) {
        peakAmt = amt;
        peakId = id;
      }
    }
    points.push({
      tMs: fl.floor,
      label: `Floor ${fl.floor}`,
      totalCumulative: round1(grandTotal),
      stepDamage: round1(fl.totalDamage),
      peakSourceId: peakId,
      callout: `Floor ${fl.floor} · ${fl.foeName}`,
    });
    stepDeltas.push(fl.bySource);
    snapshots.push(new Map(running));
  }

  const finalTotal = round1(grandTotal);
  const sources: DamageSourceSummary[] = sorted.map((e, idx) => ({
    id: e.id,
    name: e.name,
    kind: e.kind,
    weaponId: e.weaponId,
    icon: e.icon,
    color: STORY_PALETTE[idx % STORY_PALETTE.length],
    totalDamage: round1(e.damage),
    share: finalTotal > 0 ? e.damage / finalTotal : 0,
    hits: e.hits,
    biggestHit: round1(e.biggestHit),
    cumulative: snapshots.map(snap => round1(snap.get(e.id) ?? 0)),
  }));

  const sourcesById = new Map(sources.map(s => [s.id, s]));
  const chartSources = sources.slice(0, 5);
  const crescendoBeats = pickCrescendoBeats(points, sourcesById, stepDeltas);
  const mvp = sources[0];
  const pct = mvp && finalTotal > 0 ? Math.max(1, Math.round(mvp.share * 100)) : 0;
  const headline = mvp
    ? `${mvp.name} carried the climb with ${formatBigNumber(Math.round(mvp.totalDamage), { compactFrom: 10000 })} damage (${pct}%) across ${floors.length} floors`
    : 'Climb complete.';

  return {
    totalDamage: finalTotal,
    durationMs: floors.length,
    xAxisMode: 'floors',
    sources,
    chartSources,
    points,
    headline,
    crescendoBeats,
  };
};
