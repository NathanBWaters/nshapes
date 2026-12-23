/**
 * Summit Peak Comprehensive Balance Analyzer (`src/lab/balance/analyzer.ts`).
 *
 * Pure TypeScript multi-lens balance suite mirroring TrioEvo's Adventure/Summit standards:
 *  1. 15-Fighter Power Rankings (1.00× weakest-anchored composite power, clear rate, avg floor, DPM)
 *  2. 28-Weapon Power Rankings & Evolution Lift Audit (base vs evolved lift, OP/weak triage)
 *  3. 84-Relic Counterfactual Lift & Mechanical Honesty Audit (flags dead/untriggered, traps, runaways)
 *  4. Floor 1–6 + Endless Difficulty Curve Audit
 *  5. Curated Red-Team Combo & Blowout Audit (Crit Overdrive, Overheal Cannon, Inferno Loop, Titan Anvil)
 *  6. 0–100 Summit Peak Health Scorecard & CI Hard-Fail Gates
 */
import type { CharacterName } from '@/types';
import {
  LAB_FIGHTER_PASSIVES,
  LAB_RELICS,
  LAB_WEAPONS,
} from '../catalog';
import { LAB_FINAL_FLOOR } from '../engine';
import type { LabAttrId } from '../types';
import { simulateSummitPeakRun, type SimRunResult } from './simBot';

export type BalanceMode = 'quick' | 'standard' | 'deep';

export interface FighterBalanceRow {
  fighter: CharacterName;
  badge: string;
  clearRate: number;
  avgFloorsCleared: number;
  avgDpm: number;
  avgMatchesFloor6: number;
  compositePower: number;
  powerMult: number;
  status: 'OK' | 'STRONG_OP' | 'WEAK';
}

export interface WeaponBalanceRow {
  id: string;
  name: string;
  rarity: number;
  clearRate: number;
  basePower: number;
  evolvedPower: number;
  evoLift: number;
  triggerRate: number;
  powerMult: number;
  status: 'OK' | 'RUNAWAY_OP' | 'WEAK' | 'DEAD_EVO';
}

export interface RelicBalanceRow {
  id: string;
  name: string;
  rarity: number;
  bridgeLabel: string;
  dmgLift: number;
  clearLift: number;
  triggerCount: number;
  compositeLift: number;
  status: 'OK' | 'RUNAWAY_OP' | 'TRAP' | 'NEVER_TRIGGERED';
}

export interface FloorCurveRow {
  floor: number;
  attempts: number;
  clearRate: number;
  avgMatches: number;
  avgTimeLeftPct: number;
  avgBiggestChain: number;
}

export interface RedTeamComboRow {
  id: string;
  label: string;
  fighter: CharacterName;
  clearRate: number;
  avgBossMatches: number;
  maxChainDamage: number;
  avgFloor8Reached: number;
  violation: string | null;
}

export interface SummitPeakHealthScorecard {
  total: number;
  pillars: {
    fighterParity: number;
    weaponParity: number;
    relicTriggerability: number;
    floorCurve: number;
    redTeamSafety: number;
    evoValue: number;
  };
  hardFailures: string[];
}

export interface SummitPeakBalanceReport {
  mode: BalanceMode;
  generatedAt: string;
  fighters: FighterBalanceRow[];
  weapons: WeaponBalanceRow[];
  relics: RelicBalanceRow[];
  floorCurve: FloorCurveRow[];
  redTeam: RedTeamComboRow[];
  scorecard: SummitPeakHealthScorecard;
}

const avg = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length;

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Choose the best matching archetype host fighter + enabler weapon for testing a relic or weapon! */
const hostShellForRelic = (
  relicId: string,
  from: readonly LabAttrId[],
  to: readonly LabAttrId[]
): { fighter: CharacterName; injectWeaponId?: string } => {
  if (relicId === 'clarity-conduit') return { fighter: 'Corgi', injectWeaponId: 'clarity-lens' };
  if (relicId === 'sticky-shrapnel') return { fighter: 'Bandit Raccoon', injectWeaponId: 'pinata' };
  if (relicId === 'holo-fuse' || relicId === 'holo-mint') return { fighter: 'Monkey', injectWeaponId: 'prism-veil' };
  if (relicId === 'sprawl-loom' || relicId === 'neural-synapse') return { fighter: 'Orange Tabby', injectWeaponId: 'link-stone' };
  if (relicId === 'doppel-sigil' || relicId === 'hall-of-mirrors' || relicId === 'singularity-crown' || relicId === 'carbon-paper' || relicId === 'trait-sculptor') {
    return { fighter: 'Corgi', injectWeaponId: 'clone-mirror' };
  }
  if (relicId === 'bounty-warrant') return { fighter: 'Crafty Platypus', injectWeaponId: 'magnet' };
  if (relicId === 'cryo-capacitor' || relicId === 'cascade-core' || relicId === 'chain-reaction') return { fighter: 'Axolotl', injectWeaponId: 'echo-stone' };
  if (relicId === 'amplifier-coil') return { fighter: 'Ember Tiger', injectWeaponId: 'blast-powder' };
  if (relicId === 'tardigrade-shell') return { fighter: 'Emperor Penguin', injectWeaponId: 'aegis-ward' };
  if (relicId === 'silver-bullet') return { fighter: 'March Hare', injectWeaponId: 'sniper-lens' };
  if (relicId === 'flawless-crystal') return { fighter: 'Sly Fox', injectWeaponId: 'war-drum' };
  const primary = from.length > 0 ? from : to;
  if (primary.includes('clones')) return { fighter: 'Corgi', injectWeaponId: 'clone-mirror' };
  if (primary.includes('links')) return { fighter: 'Orange Tabby', injectWeaponId: 'link-stone' };
  if (primary.includes('echo')) return { fighter: 'Axolotl', injectWeaponId: 'echo-stone' };
  if (primary.includes('laser')) return { fighter: 'Emperor Penguin', injectWeaponId: 'prismatic-ray' };
  if (primary.includes('crit')) return { fighter: 'March Hare', injectWeaponId: 'keen-dagger' };
  if (primary.includes('vitality')) return { fighter: 'Axolotl', injectWeaponId: 'heart-siphon' };
  if (primary.includes('bolts')) return { fighter: 'Chill Capybara', injectWeaponId: 'rally-horn' };
  if (primary.includes('rainbow')) return { fighter: 'Plump Pig', injectWeaponId: 'prismatic-ray' };
  if (primary.includes('prism')) return { fighter: 'Emperor Penguin', injectWeaponId: 'prism-compass' };
  if (primary.includes('fire')) return { fighter: 'Ember Tiger', injectWeaponId: 'flint-spark' };
  if (primary.includes('blast')) return { fighter: 'Orange Tabby', injectWeaponId: 'blast-powder' };
  if (primary.includes('ricochet')) return { fighter: 'Crafty Platypus', injectWeaponId: 'chaos-shard' };
  if (primary.includes('marks')) return { fighter: 'Crafty Platypus', injectWeaponId: 'magnet' };
  if (primary.includes('shields')) return { fighter: 'Emperor Penguin', injectWeaponId: 'aegis-ward' };
  if (primary.includes('streak')) return { fighter: 'Sly Fox', injectWeaponId: 'war-drum' };
  if (primary.includes('luck') || primary.includes('coins')) return { fighter: 'Bandit Raccoon' };
  if (primary.includes('slot_power') || primary.includes('board')) return { fighter: 'Cairn Turtle', injectWeaponId: 'mirror-shard' };
  return { fighter: 'Orange Tabby' };
};

const hostFighterForAttrs = (attrs: readonly LabAttrId[]): CharacterName =>
  hostShellForRelic('', attrs, attrs).fighter;

/** Compute smooth, unclipped run performance score (strictly > 0) for composite geometric rankings. */
const scoreRun = (r: SimRunResult): number => {
  const floorScore = (r.floorsCleared + 0.5) / (LAB_FINAL_FLOOR + 0.5);
  const dpmScore = Math.max(0.25, Math.log1p(Math.max(0, r.avgDpm) / 380));
  const clearBonus = r.clearedMainClimb ? 1.18 : 0.88;
  const heartBonus = 0.9 + 0.2 * (r.finalHearts / Math.max(1, r.finalMaxHearts));
  return Math.max(0.05, Math.pow(floorScore, 0.45) * Math.pow(dpmScore, 0.4) * clearBonus * heartBonus);
};

const RED_TEAM_SHELLS: readonly {
  id: string;
  label: string;
  fighter: CharacterName;
  weapon: string;
  relics: readonly string[];
}[] = [
  {
    id: 'crit-overdrive',
    label: 'Crit Overdrive (Executioner + Precision + Crit Echo)',
    fighter: 'March Hare',
    weapon: 'sniper-lens',
    relics: ['precision-pact', 'crit-echo', 'executioners-crown'],
  },
  {
    id: 'overheal-fortress',
    label: 'Immortal Overheal (Heart Siphon + Overheal Cannon + Immortal Bloom)',
    fighter: 'Axolotl',
    weapon: 'heart-siphon',
    relics: ['overheal-cannon', 'vitality-forge', 'immortal-bloom'],
  },
  {
    id: 'inferno-glass',
    label: 'Glass Inferno Loop (Flint + Glass Furnace + Inferno Core)',
    fighter: 'Ember Tiger',
    weapon: 'flint-spark',
    relics: ['glass-furnace', 'pyro-obsession', 'inferno-core'],
  },
  {
    id: 'titan-socket',
    label: 'Titan Socket Sculptor (Cairn Turtle + Mirror + Titan Anvil)',
    fighter: 'Cairn Turtle',
    weapon: 'mirror-shard',
    relics: ['blast-anvil', 'omega-anvil'],
  },
  {
    id: 'links-coins-bombs',
    label: 'Classic Loop (Links → Coins → Powder Purse → Shrapnel Loom)',
    fighter: 'Orange Tabby',
    weapon: 'link-stone',
    relics: ['gilded-tethers', 'powder-purse', 'shrapnel-loom'],
  },
  {
    id: 'luck-jackpot',
    label: 'Jackpot Luck-Crit (Raccoon + Lucky Edge + Rabbit Foot + Jackpot Crown)',
    fighter: 'Bandit Raccoon',
    weapon: 'keen-dagger',
    relics: ['lucky-edge', 'rabbits-foot', 'jackpot-crown'],
  },
  {
    id: 'clone-sculptor',
    label: 'Clone Sculptor (Corgi + Clone Mirror + Carbon Paper + Hall + Singularity)',
    fighter: 'Corgi',
    weapon: 'clone-mirror',
    relics: ['carbon-paper', 'hall-of-mirrors', 'singularity-crown'],
  },
  {
    id: 'understudy-chain',
    label: 'Understudy Echo Chain (Axolotl + Understudy + Chain Reaction + Cascade Core)',
    fighter: 'Axolotl',
    weapon: 'understudy',
    relics: ['cascade-core', 'chain-reaction', 'echo-mint'],
  },
];

export const runSummitPeakBalanceAudit = (mode: BalanceMode = 'standard'): SummitPeakBalanceReport => {
  const fighterSeeds = mode === 'quick' ? 4 : mode === 'deep' ? 16 : 8;
  const weaponSeeds = mode === 'quick' ? 3 : mode === 'deep' ? 10 : 5;
  const relicSeeds = mode === 'quick' ? 2 : mode === 'deep' ? 8 : 4;
  const redTeamSeeds = mode === 'quick' ? 3 : mode === 'deep' ? 10 : 5;

  // ── 1. 15-Fighter Power Rankings & Floor Curve ──────────────────────────
  const floorBuckets = new Map<number, { wins: number; attempts: number; matches: number[]; timeShares: number[]; bigChains: number[] }>();
  const rawFighters = LAB_FIGHTER_PASSIVES.map((fp, fIdx) => {
    const runs: SimRunResult[] = [];
    for (let s = 0; s < fighterSeeds; s++) {
      const r = simulateSummitPeakRun(fp.fighter, 1000 + fIdx * 97 + s * 31, { maxFloor: LAB_FINAL_FLOOR });
      runs.push(r);
      for (const fl of r.floors) {
        const b = floorBuckets.get(fl.floor) ?? { wins: 0, attempts: 0, matches: [], timeShares: [], bigChains: [] };
        b.attempts += 1;
        if (fl.won) b.wins += 1;
        b.matches.push(fl.matches);
        b.timeShares.push(fl.timeLeftShare);
        b.bigChains.push(fl.biggestChainDamage);
        floorBuckets.set(fl.floor, b);
      }
    }
    const f6Matches = runs.flatMap(r => r.floors.filter(f => f.floor === LAB_FINAL_FLOOR && f.won).map(f => f.matches));
    const compositePower = avg(runs.map(scoreRun));
    return {
      fighter: fp.fighter,
      badge: fp.badge,
      clearRate: round2(avg(runs.map(r => (r.clearedMainClimb ? 1 : 0)))),
      avgFloorsCleared: round2(avg(runs.map(r => r.floorsCleared))),
      avgDpm: Math.round(avg(runs.map(r => r.avgDpm))),
      avgMatchesFloor6: round2(avg(f6Matches)),
      compositePower,
    };
  });

  const minFighterPower = Math.max(0.05, Math.min(...rawFighters.map(f => f.compositePower)));
  const fighters: FighterBalanceRow[] = rawFighters
    .map(f => {
      const powerMult = round2(f.compositePower / minFighterPower);
      const status: FighterBalanceRow['status'] =
        powerMult > 1.75 ? 'STRONG_OP' : f.clearRate < 0.25 ? 'WEAK' : 'OK';
      return { ...f, compositePower: round2(f.compositePower), powerMult, status };
    })
    .sort((a, b) => b.powerMult - a.powerMult);

  const floorCurve: FloorCurveRow[] = [...floorBuckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([floor, b]) => ({
      floor,
      attempts: b.attempts,
      clearRate: round2(b.attempts > 0 ? b.wins / b.attempts : 0),
      avgMatches: round2(avg(b.matches)),
      avgTimeLeftPct: Math.round(avg(b.timeShares) * 100),
      avgBiggestChain: Math.round(avg(b.bigChains)),
    }));

  // ── 2. 28-Weapon Power Rankings & Evolution Lift (Standardized Neutral + Synergy Blend!) ──
  const rawWeapons = LAB_WEAPONS.map((w, wIdx) => {
    const synHost = hostFighterForAttrs(w.produces);
    const neutralHost: CharacterName = 'Orange Tabby';
    const baseRuns: SimRunResult[] = [];
    const evoRuns: SimRunResult[] = [];
    for (let s = 0; s < weaponSeeds; s++) {
      const host = s % 2 === 0 ? neutralHost : synHost;
      const seed = 5000 + wIdx * 53 + s * 19;
      baseRuns.push(simulateSummitPeakRun(host, seed, { maxFloor: 4, injectWeaponId: w.id, disableShopBuys: true }));
      evoRuns.push(simulateSummitPeakRun(host, seed, { maxFloor: 4, injectWeaponId: w.id, injectWeaponEvolved: true, disableShopBuys: true }));
    }
    const basePower = avg(baseRuns.map(scoreRun));
    const evolvedPower = avg(evoRuns.map(scoreRun));
    const evoLift = basePower > 0 ? evolvedPower / basePower : 1;
    const triggerKey = `weapon:${w.id}`;
    const triggeredRuns = baseRuns.filter(r => (r.sourceTriggers[triggerKey] ?? 0) > 0).length;
    return {
      id: w.id,
      name: w.name,
      rarity: w.rarity,
      clearRate: round2(avg(baseRuns.map(r => (r.floorsCleared >= 4 ? 1 : 0)))),
      basePower,
      evolvedPower,
      evoLift: round2(evoLift),
      triggerRate: round2(triggeredRuns / Math.max(1, weaponSeeds)),
    };
  });

  const minWeaponPower = Math.max(0.05, Math.min(...rawWeapons.map(w => w.basePower)));
  const weapons: WeaponBalanceRow[] = rawWeapons
    .map(w => {
      const powerMult = round2(w.basePower / minWeaponPower);
      const status: WeaponBalanceRow['status'] =
        powerMult > 2.2 ? 'RUNAWAY_OP'
          : w.evoLift < 0.94 ? 'DEAD_EVO'
            : powerMult < 0.55 ? 'WEAK'
              : 'OK';
      return {
        ...w,
        basePower: round2(w.basePower),
        evolvedPower: round2(w.evolvedPower),
        powerMult,
        status,
      };
    })
    .sort((a, b) => b.powerMult - a.powerMult);

  // ── 3. 84-Relic Counterfactual Lift & Triggerability Audit ──────────────
  const relics: RelicBalanceRow[] = LAB_RELICS.map((r, rIdx) => {
    const shell = hostShellForRelic(r.id, r.from, r.to);
    const baseRuns: SimRunResult[] = [];
    const withRuns: SimRunResult[] = [];
    for (let s = 0; s < relicSeeds; s++) {
      const seed = 9000 + rIdx * 41 + s * 17;
      baseRuns.push(simulateSummitPeakRun(shell.fighter, seed, { maxFloor: 4, injectWeaponId: shell.injectWeaponId, disableShopBuys: true }));
      withRuns.push(simulateSummitPeakRun(shell.fighter, seed, { maxFloor: 4, injectWeaponId: shell.injectWeaponId, injectRelicId: r.id, disableShopBuys: true }));
    }
    const baseDpm = Math.max(1, avg(baseRuns.map(x => x.avgDpm)));
    const withDpm = Math.max(1, avg(withRuns.map(x => x.avgDpm)));
    const baseScore = Math.max(0.05, avg(baseRuns.map(scoreRun)));
    const withScore = Math.max(0.05, avg(withRuns.map(scoreRun)));
    const dmgLift = round2(withDpm / baseDpm);
    const clearLift = round2(avg(withRuns.map(x => x.floorsCleared)) - avg(baseRuns.map(x => x.floorsCleared)));
    const compositeLift = round2(withScore / baseScore);
    const trigKey = `relic:${r.id}`;
    const triggerCount = withRuns.reduce((sum, x) => sum + (x.sourceTriggers[trigKey] ?? 0), 0);

    // Passive stat/board/economy/survival relics alter live stats, shop economy, board size, or mistake survival without emitting a step!
    const isPassiveOrSurvival =
      Math.abs(compositeLift - 1) >= 0.01 ||
      Math.abs(dmgLift - 1) >= 0.01 ||
      r.id === 'phoenix-feather' ||
      r.id === 'tardigrade-shell' ||
      r.id === 'reckless-bell' ||
      r.id === 'piggy-bank' ||
      r.id === 'coupon-clip' ||
      r.id === 'lucky-bunny' ||
      r.id === 'bone-dice' ||
      r.id === 'duplicator-mirror' ||
      r.id === 'cursed-hook' ||
      r.id === 'dread-banner' ||
      r.id === 'crimson-pact' ||
      r.id === 'treasure-map' ||
      r.id === 'abyssal-pearl' ||
      r.id === 'master-anvil' ||
      r.id === 'sprawl-loom' ||
      r.id === 'cramped-dynamite' ||
      r.from.some(f => r.to.includes(f));
    const status: RelicBalanceRow['status'] =
      triggerCount === 0 && !isPassiveOrSurvival
        ? 'NEVER_TRIGGERED'
        : compositeLift > 2.35
          ? 'RUNAWAY_OP'
          : compositeLift < 0.72
            ? 'TRAP'
            : 'OK';

    return {
      id: r.id,
      name: r.name,
      rarity: r.rarity,
      bridgeLabel: r.bridgeLabel,
      dmgLift,
      clearLift,
      triggerCount,
      compositeLift,
      status,
    };
  }).sort((a, b) => b.compositeLift - a.compositeLift);

  // ── 4. Red-Team Combo & Endless Scaling Audit ───────────────────────────
  const redTeam: RedTeamComboRow[] = RED_TEAM_SHELLS.map((shell, idx) => {
    const runs: SimRunResult[] = [];
    for (let s = 0; s < redTeamSeeds; s++) {
      runs.push(
        simulateSummitPeakRun(shell.fighter, 15000 + idx * 71 + s * 29, {
          maxFloor: 8,
          injectWeaponId: shell.weapon,
          extraRelicIds: shell.relics,
        })
      );
    }
    const bossMatches = runs.flatMap(r => r.floors.filter(f => f.floor === LAB_FINAL_FLOOR && f.won).map(f => f.matches));
    const avgBossMatches = bossMatches.length > 0 ? round2(avg(bossMatches)) : 0;
    const maxChainDamage = Math.max(0, ...runs.map(r => r.biggestChainDamage));
    const avgFloor8Reached = round2(avg(runs.map(r => r.floorsCleared)));
    const violation =
      bossMatches.length > 0 && avgBossMatches < 1.5
        ? `Boss 1-shot blowout (${avgBossMatches} avg matches on Floor 6)`
        : !Number.isFinite(maxChainDamage)
          ? 'Non-finite damage overflow!'
          : null;
    return {
      id: shell.id,
      label: shell.label,
      fighter: shell.fighter,
      clearRate: round2(avg(runs.map(r => (r.clearedMainClimb ? 1 : 0)))),
      avgBossMatches,
      maxChainDamage,
      avgFloor8Reached,
      violation,
    };
  });

  // ── 5. 0–100 Health Scorecard ───────────────────────────────────────────
  const maxFighterMult = fighters[0]?.powerMult ?? 1;
  const fighterParity = Math.max(0, Math.min(20, Math.round(20 - Math.max(0, maxFighterMult - 1.35) * 18)));

  const maxWeaponMult = weapons[0]?.powerMult ?? 1;
  const weaponParity = Math.max(0, Math.min(20, Math.round(20 - Math.max(0, maxWeaponMult - 1.5) * 14)));

  const deadEvos = weapons.filter(w => w.status === 'DEAD_EVO').length;
  const evoValue = Math.max(0, 10 - deadEvos * 3);

  const trapRelics = relics.filter(r => r.status === 'TRAP' || r.status === 'NEVER_TRIGGERED').length;
  const relicTriggerability = Math.max(0, Math.min(20, 20 - trapRelics * 2));

  const f1Clear = floorCurve.find(f => f.floor === 1)?.clearRate ?? 1;
  const f6Row = floorCurve.find(f => f.floor === LAB_FINAL_FLOOR);
  const f6Matches = f6Row?.avgMatches ?? 8;
  const floorCurvePts = Math.max(
    0,
    Math.min(
      15,
      15 - (f1Clear < 0.85 ? 5 : 0) - (f6Matches < 4 || f6Matches > 16 ? 4 : 0)
    )
  );

  const redTeamViolations = redTeam.filter(rt => rt.violation !== null);
  const redTeamSafety = Math.max(0, 15 - redTeamViolations.length * 5);

  const hardFailures: string[] = [];
  for (const rt of redTeamViolations) {
    hardFailures.push(`Red-Team violation [${rt.id}]: ${rt.violation}`);
  }
  const neverTriggered = relics.filter(r => r.status === 'NEVER_TRIGGERED');
  if (neverTriggered.length > 0) {
    hardFailures.push(`Untriggered relics (${neverTriggered.length}): ${neverTriggered.map(r => r.id).join(', ')}`);
  }

  const total = fighterParity + weaponParity + evoValue + relicTriggerability + floorCurvePts + redTeamSafety;

  return {
    mode,
    generatedAt: new Date().toISOString(),
    fighters,
    weapons,
    relics,
    floorCurve,
    redTeam,
    scorecard: {
      total,
      pillars: {
        fighterParity,
        weaponParity,
        relicTriggerability,
        floorCurve: floorCurvePts,
        redTeamSafety,
        evoValue,
      },
      hardFailures,
    },
  };
};

export const formatSummitPeakBalanceMarkdown = (report: SummitPeakBalanceReport): string => {
  const lines: string[] = [
    `# Summit Peak Balance Report (${report.mode})`,
    '',
    `Generated: ${report.generatedAt}`,
    '',
    `## Executive Health Scorecard: **${report.scorecard.total} / 100**`,
    '',
    `| Pillar | Score |`,
    `|---|---:|`,
    `| Fighter Parity (15 Heroes) | ${report.scorecard.pillars.fighterParity} / 20 |`,
    `| Weapon Parity (${report.weapons.length} Weapons) | ${report.scorecard.pillars.weaponParity} / 20 |`,
    `| Relic Honesty & Non-Traps (${report.relics.length} Relics) | ${report.scorecard.pillars.relicTriggerability} / 20 |`,
    `| Floor 1–6 Pacing Curve | ${report.scorecard.pillars.floorCurve} / 15 |`,
    `| Red-Team Combo Safety | ${report.scorecard.pillars.redTeamSafety} / 15 |`,
    `| Evolution Value | ${report.scorecard.pillars.evoValue} / 10 |`,
    '',
  ];
  if (report.scorecard.hardFailures.length > 0) {
    lines.push('### Hard Failures', ...report.scorecard.hardFailures.map(f => `- ${f}`), '');
  }

  lines.push(
    '## 15-Fighter Power Rankings (1.00× Weakest-Anchored)',
    '',
    '| Rank | Fighter | Archetype | Power | Clear % | Avg Floor | Avg DPM | Status |',
    '|---:|---|---|---:|---:|---:|---:|---|',
    ...report.fighters.map((f, i) =>
      `| ${i + 1} | ${f.fighter} | ${f.badge} | **${f.powerMult.toFixed(2)}×** | ${Math.round(f.clearRate * 100)}% | ${f.avgFloorsCleared.toFixed(1)} | ${f.avgDpm} | ${f.status} |`
    ),
    '',
    '## Floor 1–6 Difficulty Curve',
    '',
    '| Floor | Clear % | Avg Matches | Avg Clock Left | Avg Big Chain |',
    '|---:|---:|---:|---:|---:|',
    ...report.floorCurve.map(fl =>
      `| F${fl.floor} | ${Math.round(fl.clearRate * 100)}% | ${fl.avgMatches.toFixed(1)} | ${fl.avgTimeLeftPct}% | ${fl.avgBiggestChain} |`
    ),
    '',
    `## Top & Bottom Weapons (${report.weapons.length} Total)`,
    '',
    '| Weapon | Tier | Power | Evo Lift | Clear % | Status |',
    '|---|---:|---:|---:|---:|---|',
    ...report.weapons.map(w =>
      `| ${w.name} | T${w.rarity} | ${w.powerMult.toFixed(2)}× | ${w.evoLift.toFixed(2)}× | ${Math.round(w.clearRate * 100)}% | ${w.status} |`
    ),
    '',
    '## Red-Team Combo Checks (Floor 1–8)',
    '',
    '| Combo | Clear % | Boss Matches | Max Chain DMG | Avg Floor | Verdict |',
    '|---|---:|---:|---:|---:|---|',
    ...report.redTeam.map(rt =>
      `| ${rt.label} | ${Math.round(rt.clearRate * 100)}% | ${rt.avgBossMatches.toFixed(1)} | ${rt.maxChainDamage} | ${rt.avgFloor8Reached.toFixed(1)} | ${rt.violation ?? 'OK'} |`
    ),
    ''
  );
  return lines.join('\n');
};
