/**
 * Summit Peak 5-Pillar Balance & Simulation Analyzer (`src/lab/balance/analyzer.ts` — Master Plan v3 §9).
 *
 * Pure TypeScript multi-lens Adventure-grade balance suite:
 *  Pillar 1 — PostHog Human-Frequency Calibration Drift Check (`botCalibrator.ts`, >25% drift alert)
 *  Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations: Hero 20–35%, Weapons 30–45%,
 *             Relics+Deck 25–40%, Single Non-Hero Relic Dominance <= 45%)
 *  Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet (`standard`, `challenging`, `big_brain`;
 *             `Pure1Bot`, `Dual2Bot`, `LooperBot`, `ZeroRerollHumanBot`, `BlindSoupBot`; Path Spread <= 12pt;
 *             15-Hero Power Ratio <= 1.45×; BlindSoup < 25% Std ceiling)
 *  Pillar 4 — Counterfactual Lift, 72-Evo Branch Audit, Phase-1 Union Lift, Dead-Item Sweep &
 *             Evolutionary Combo Hunter (`searchRunawayBelt`) + Curated Red-Team Shells
 *  Regression Probe — Nathan's exact `seed=66294` Big Brain Emperor Penguin replay
 *  Output — 0–100 Health Scorecard + Crisp Markdown & JSON report
 */
import type { CharacterName } from '@/types';
import {
  LAB_FIGHTER_PASSIVES,
  LAB_RELICS,
  LAB_WEAPONS,
  LAB_WEAPON_UNIONS,
} from '../catalog';
import { LAB_DIFFICULTIES } from '../difficulty';
import { LAB_FINAL_FLOOR, nextLabRand } from '../engine';
import type { LabAttrId, LabDifficultyId } from '../types';
import {
  evaluateCalibrationDrift,
  type CalibrationDriftReport,
} from './botCalibrator';
import {
  ALL_SIM_PERSONAS,
  simulateNathanSeed66294Probe,
  simulateSummitPeakRun,
  type SimBotPersona,
  type SimRunResult,
} from './simBot';

export type BalanceMode = 'quick' | 'standard' | 'deep';

export interface FighterBalanceRow {
  fighter: CharacterName;
  badge: string;
  clearRate: number;
  challengingClearRate: number;
  bigBrainClearRate: number;
  avgFloorsCleared: number;
  avgDpm: number;
  avgMatchesFloor6: number;
  avgF6DmgPerSet: number;
  avgFightDurationSec: number;
  compositePower: number;
  powerMult: number;
  status: 'OK' | 'STRONG_OP' | 'WEAK';
}

export interface PersonaDifficultyRow {
  persona: SimBotPersona;
  difficulty: LabDifficultyId;
  runs: number;
  clearRate: number;
  avgFloorsCleared: number;
  avgF6DmgPerSet: number;
  avgFightDurationSec: number;
  avgUnspentCoinPct: number;
  avgHintsUsed: number;
  avgMistakes: number;
  avgCraftActions: number;
  avgUnionsFused: number;
  targetMinClear: number;
  targetMaxClear: number;
  withinTarget: boolean;
}

export interface MultiPathParitySummary {
  standardClearByPath: Record<'Pure1Bot' | 'Dual2Bot' | 'LooperBot', number>;
  standardSpreadPts: number;
  challengingSpreadPts: number;
  bigBrainSpreadPts: number;
  maxAllowedSpreadPts: number;
  parityPassed: boolean;
  blindSoupStandardClear: number;
  blindSoupF6AvgDmg: number;
  blindSoupPassed: boolean;
  zeroRerollStandardClear: number;
  zeroRerollUnspentCoinPct: number;
}

export interface TriContributionAxisRow {
  heroSharePct: number;
  weaponsSharePct: number;
  relicsDeckSharePct: number;
  directAttributionPct: {
    baseBoard: number;
    hero: number;
    weapons: number;
    relicsAndDeck: number;
  };
  maxSingleRelicId: string | null;
  maxSingleRelicSharePct: number;
  ablationPairsEvaluated: number;
  perHeroShares: {
    fighter: CharacterName;
    heroPct: number;
    weaponsPct: number;
    relicsDeckPct: number;
  }[];
  passedBands: {
    heroInBand: boolean;
    weaponsInBand: boolean;
    relicsDeckInBand: boolean;
    dominanceCapOk: boolean;
  };
}

export interface WeaponBalanceRow {
  id: string;
  name: string;
  rarity: number;
  clearRate: number;
  basePower: number;
  evolvedPower: number;
  evolvedPowerA: number;
  evolvedPowerB: number;
  evoLift: number;
  evoLiftA: number;
  evoLiftB: number;
  branchSkewRatio: number;
  triggerRate: number;
  powerMult: number;
  status: 'OK' | 'RUNAWAY_OP' | 'WEAK' | 'DEAD_EVO' | 'DEAD_EVO_BRANCH';
}

export interface UnionBalanceRow {
  id: string;
  name: string;
  parentA: string;
  parentB: string;
  basePower: number;
  unionPower: number;
  unionLift: number;
  status: 'OK' | 'WEAK_UNION' | 'RUNAWAY_OP';
}

export interface RelicBalanceRow {
  id: string;
  name: string;
  rarity: number;
  bridgeLabel: string;
  dmgLift: number;
  neutralDmgLift: number;
  clearLift: number;
  triggerCount: number;
  compositeLift: number;
  neutralCompositeLift: number;
  status:
    | 'OK'
    | 'RUNAWAY_OP'
    | 'UNIVERSAL_SOUP_OP'
    | 'DEAD_ITEM'
    | 'TRAP'
    | 'NEVER_TRIGGERED';
}

export interface FloorCurveRow {
  difficulty: LabDifficultyId;
  floor: number;
  attempts: number;
  clearRate: number;
  avgMatches: number;
  avgDurationSec: number;
  avgDmgPerSet: number;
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

export interface RunawayBeltFinding {
  trial: number;
  fighter: CharacterName;
  weaponId: string;
  relicIds: string[];
  bossMatches: number;
  maxChainDamage: number;
  floorsCleared: number;
  reason: string;
}

export interface NathanSeed66294ProbeReport {
  seed: number;
  fighter: CharacterName;
  difficulty: LabDifficultyId;
  clearedMainClimb: boolean;
  floorsCleared: number;
  totalDurationSec: number;
  totalMatches: number;
  biggestChainDamage: number;
  finalWeapons: string[];
  finalRelics: string[];
  floors: {
    floor: number;
    won: boolean;
    matches: number;
    durationSec: number;
    avgDmgPerSet: number;
    foeMaxHp: number;
    biggestChain: number;
  }[];
  verdict: 'PASS' | 'REGRESSION';
}

export interface SummitPeakHealthScorecard {
  total: number;
  pillars: {
    calibrationAccuracy: number;
    triContributionBalance: number;
    multiPathAndHeroParity: number;
    weaponAndEvoCraft: number;
    relicHonestyAndLift: number;
    floorCurveAndRedTeam: number;
    // Legacy aliases preserved for backward compatibility
    fighterParity: number;
    weaponParity: number;
    relicTriggerability: number;
    floorCurve: number;
    redTeamSafety: number;
    evoValue: number;
  };
  hardFailures: string[];
  advisoryOutliers: string[];
}

export interface SummitPeakBalanceReport {
  mode: BalanceMode;
  generatedAt: string;
  totalSimulatedClimbs: number;
  calibration: CalibrationDriftReport;
  triShare: TriContributionAxisRow;
  personaMatrix: PersonaDifficultyRow[];
  multiPathParity: MultiPathParitySummary;
  fighters: FighterBalanceRow[];
  weapons: WeaponBalanceRow[];
  unions: UnionBalanceRow[];
  relics: RelicBalanceRow[];
  floorCurve: FloorCurveRow[];
  redTeam: RedTeamComboRow[];
  runawaySearch: {
    trialsRun: number;
    violations: RunawayBeltFinding[];
  };
  nathanProbe: NathanSeed66294ProbeReport;
  scorecard: SummitPeakHealthScorecard;
}

const avg = (xs: readonly number[]): number =>
  xs.length === 0 ? 0 : xs.reduce((s, x) => s + x, 0) / xs.length;

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Choose the best matching archetype host fighter + enabler weapon for testing a relic or weapon! */
const hostShellForRelic = (
  relicId: string,
  from: readonly LabAttrId[],
  to: readonly LabAttrId[]
): { fighter: CharacterName; injectWeaponId?: string } => {
  if (relicId === 'northern-lights') return { fighter: 'Emperor Penguin', injectWeaponId: 'prismatic-ray' };
  if (relicId === 'living-mountain') return { fighter: 'Cairn Turtle', injectWeaponId: 'mirror-shard' };
  if (relicId === 'high-tide') return { fighter: 'Axolotl', injectWeaponId: 'echo-stone' };
  if (relicId === 'top-banana') return { fighter: 'Monkey', injectWeaponId: 'clone-mirror' };
  if (relicId === 'iron-bamboo') return { fighter: 'Panda', injectWeaponId: 'blast-powder' };
  if (relicId === 'super-ball') return { fighter: 'Crafty Platypus', injectWeaponId: 'chaos-shard' };
  if (relicId === 'fourth-beat') return { fighter: 'March Hare', injectWeaponId: 'sniper-lens' };
  if (relicId === 'power-nap') return { fighter: 'Sleepy Sloth', injectWeaponId: 'sniper-lens' };
  if (relicId === 'money-cannon') return { fighter: 'Plump Pig', injectWeaponId: 'greedy-chest' };
  if (relicId === 'black-market') return { fighter: 'Bandit Raccoon', injectWeaponId: 'card-lasso' };
  if (relicId === 'nine-lives') return { fighter: 'Orange Tabby', injectWeaponId: 'link-stone' };
  if (relicId === 'lightning-tail') return { fighter: 'Sly Fox', injectWeaponId: 'war-drum' };
  if (relicId === 'golden-bone') return { fighter: 'Corgi', injectWeaponId: 'pinata' };
  if (relicId === 'eternal-flame') return { fighter: 'Ember Tiger', injectWeaponId: 'flint-spark' };
  if (relicId === 'thunderhead') return { fighter: 'Chill Capybara', injectWeaponId: 'overvolt-coil' };
  if (relicId === 'sticky-shrapnel' || relicId === 'amber-hammer' || relicId === 'double-dip-sap') {
    return { fighter: 'Corgi', injectWeaponId: 'pinata' };
  }
  if (relicId === 'holo-fuse' || relicId === 'holo-mint') {
    return { fighter: 'Plump Pig', injectWeaponId: 'golden-goose' };
  }
  if (relicId === 'tardigrade-shell') return { fighter: 'Corgi', injectWeaponId: 'aegis-ward' };
  if (relicId === 'silver-bullet') return { fighter: 'March Hare', injectWeaponId: 'sniper-lens' };
  if (relicId === 'flawless-crystal') return { fighter: 'Sly Fox', injectWeaponId: 'war-drum' };
  if (relicId === 'miracle-fertilizer' || relicId === 'harvest-scythe') {
    return { fighter: 'Plump Pig', injectWeaponId: 'bonsai-sapling' };
  }
  if (relicId === 'optic-focus' || relicId === 'pure-optics-rig') {
    return { fighter: 'Emperor Penguin', injectWeaponId: 'prismatic-ray' };
  }
  if (relicId === 'smelt-hammer' || relicId === 'kintsugi-gold' || relicId === 'slim-deck-blade') {
    return { fighter: 'Panda', injectWeaponId: 'trash-compactor' };
  }

  const primary = from.length > 0 ? from : to;
  if (primary.includes('clones')) return { fighter: 'Monkey', injectWeaponId: 'clone-mirror' };
  if (primary.includes('links')) return { fighter: 'Orange Tabby', injectWeaponId: 'link-stone' };
  if (primary.includes('echo')) return { fighter: 'Axolotl', injectWeaponId: 'echo-stone' };
  if (primary.includes('laser')) return { fighter: 'Emperor Penguin', injectWeaponId: 'prismatic-ray' };
  if (primary.includes('crit')) return { fighter: 'March Hare', injectWeaponId: 'keen-dagger' };
  if (primary.includes('vitality')) return { fighter: 'Axolotl', injectWeaponId: 'aegis-ward' };
  if (primary.includes('bolts')) return { fighter: 'Chill Capybara', injectWeaponId: 'rally-horn' };
  if (primary.includes('rainbow')) return { fighter: 'Emperor Penguin', injectWeaponId: 'prismatic-ray' };
  if (primary.includes('prism')) return { fighter: 'Emperor Penguin', injectWeaponId: 'prism-compass' };
  if (primary.includes('fire')) return { fighter: 'Ember Tiger', injectWeaponId: 'flint-spark' };
  if (primary.includes('blast')) return { fighter: 'Panda', injectWeaponId: 'blast-powder' };
  if (primary.includes('ricochet')) return { fighter: 'Crafty Platypus', injectWeaponId: 'chaos-shard' };
  if (primary.includes('marks')) return { fighter: 'Monkey', injectWeaponId: 'magnet' };
  if (primary.includes('shields')) return { fighter: 'Corgi', injectWeaponId: 'aegis-ward' };
  if (primary.includes('streak')) return { fighter: 'Sly Fox', injectWeaponId: 'war-drum' };
  if (primary.includes('luck') || primary.includes('coins')) return { fighter: 'Plump Pig', injectWeaponId: 'greedy-chest' };
  if (primary.includes('slot_power') || primary.includes('board')) return { fighter: 'Cairn Turtle', injectWeaponId: 'mirror-shard' };
  return { fighter: 'Panda' };
};

const hostFighterForAttrs = (attrs: readonly LabAttrId[]): CharacterName =>
  hostShellForRelic('', attrs, attrs).fighter;

/** Smooth, unclipped run performance score (strictly > 0) for composite geometric rankings. */
const scoreRun = (r: SimRunResult): number => {
  const floorScore = (r.floorsCleared + 0.5) / (LAB_FINAL_FLOOR + 0.5);
  const dpmScore = Math.max(0.25, Math.log1p(Math.max(0, r.avgDpm) / 450));
  const clearBonus = r.clearedMainClimb ? 1.2 : 0.86;
  const heartBonus = 0.9 + 0.2 * (r.finalHearts / Math.max(1, r.finalMaxHearts));
  return Math.max(0.05, Math.pow(floorScore, 0.45) * Math.pow(dpmScore, 0.4) * clearBonus * heartBonus);
};

/** Curated v3 Red-Team Shells (100% verified against the 36-weapon & 101-relic v3 catalog!). */
const RED_TEAM_SHELLS: readonly {
  id: string;
  label: string;
  fighter: CharacterName;
  weapon: string;
  relics: readonly string[];
}[] = [
  {
    id: 'crit-overdrive',
    label: 'Crit Overdrive (Hare + Sniper + Glass Lance + Crit Echo + Executioner)',
    fighter: 'March Hare',
    weapon: 'sniper-lens',
    relics: ['glass-lance', 'crit-echo', 'executioners-crown'],
  },
  {
    id: 'overheal-fortress',
    label: 'Immortal Overheal (Axolotl + Echo + Heart Siphon + Overheal + High Tide)',
    fighter: 'Axolotl',
    weapon: 'echo-stone',
    relics: ['heart-siphon', 'overheal-cannon', 'immortal-bloom', 'high-tide'],
  },
  {
    id: 'inferno-glass',
    label: 'Oil Wildfire Inferno (Tiger + Oil Canister + Glass Furnace + Inferno + Eternal)',
    fighter: 'Ember Tiger',
    weapon: 'oil-canister',
    relics: ['glass-furnace', 'inferno-core', 'eternal-flame'],
  },
  {
    id: 'pure-laser-penguin',
    label: 'Pure Laser Penguin (Penguin + Ray + Northern Lights + Optic Focus + Pure Optics)',
    fighter: 'Emperor Penguin',
    weapon: 'prismatic-ray',
    relics: ['northern-lights', 'optic-focus', 'pure-optics-rig'],
  },
  {
    id: 'titan-socket',
    label: 'Living Cairn Anvil (Turtle + Mirror + Living Mountain + Omega Anvil)',
    fighter: 'Cairn Turtle',
    weapon: 'mirror-shard',
    relics: ['living-mountain', 'omega-anvil'],
  },
  {
    id: 'links-coins-bombs',
    label: 'Classic Loop (Tabby + Link Stone + Gilded Tethers + Powder Purse + Shrapnel Loom)',
    fighter: 'Orange Tabby',
    weapon: 'link-stone',
    relics: ['gilded-tethers', 'powder-purse', 'shrapnel-loom'],
  },
  {
    id: 'pig-coin-looper',
    label: 'Rube Goldberg Coin Looper (Pig + Goose + Money Cannon + Coin Beam + Laser Mint)',
    fighter: 'Plump Pig',
    weapon: 'golden-goose',
    relics: ['money-cannon', 'coin-beam', 'laser-mint'],
  },
  {
    id: 'bolt-storm-capy',
    label: 'Bolt Storm (Capybara + Overvolt + Thunderhead + Bolt Surge + Volt Purist)',
    fighter: 'Chill Capybara',
    weapon: 'overvolt-coil',
    relics: ['thunderhead', 'bolt-surge', 'volt-purist'],
  },
];

const PERSONA_CLEAR_BANDS: Readonly<
  Record<SimBotPersona, Readonly<Record<LabDifficultyId, readonly [number, number]>>>
> = {
  Pure1Bot: { standard: [0.58, 0.82], challenging: [0.38, 0.62], big_brain: [0.35, 0.58] },
  Dual2Bot: { standard: [0.58, 0.82], challenging: [0.38, 0.62], big_brain: [0.35, 0.58] },
  LooperBot: { standard: [0.55, 0.80], challenging: [0.35, 0.60], big_brain: [0.35, 0.58] },
  ZeroRerollHumanBot: { standard: [0.50, 0.75], challenging: [0.22, 0.45], big_brain: [0.18, 0.40] },
  BlindSoupBot: { standard: [0.0, 0.25], challenging: [0.0, 0.10], big_brain: [0.0, 0.05] },
};

/** Passive stat/multiplier/refill/survival/economy relics that modify live stats without emitting dedicated steps. */
const PASSIVE_OR_ECONOMY_RELIC_IDS = new Set([
  'phoenix-feather',
  'tardigrade-shell',
  'nine-lives',
  'piggy-bank',
  'coupon-clip',
  'lucky-bunny',
  'bone-dice',
  'duplicator-mirror',
  'cursed-hook',
  'dread-banner',
  'treasure-map',
  'master-anvil',
  'black-market',
  'clarity-lens',
  'clean-floor',
  'miracle-fertilizer',
  'harvest-scythe',
  'double-dip-sap',
  'kintsugi-gold',
  'slim-deck-blade',
  'smelt-hammer',
  'piggy-nest',
  'prism-chrysalis',
  'ascending-ladder',
  'color-waltz',
  'count-cadence',
  'shape-carousel',
  'five-star-genius',
  'chameleon-crown',
  'shading-sage',
  // Passive stat/multiplier/refill modifiers evaluated inside computeLabLiveStats / match step / refill
  'lucky-clover',
  'copper-coil',
  'prism-shard',
  'bouncer-pin',
  'sharp-whetstone',
  'polar-opposites',
  'trait-sculptor',
  'rainbow-focus',
  'volt-purist',
  'unique-purist',
  'heavy-purse',
  'cramped-dynamite',
  'devils-bargain',
  'flawless-crystal',
  'optic-focus',
  'midas-debt',
  'razor-links',
  'titans-heart',
  'silver-bullet',
  'prism-veil',
  'pure-optics-rig',
  'glass-furnace',
  'bolt-surge',
  'jackpot-crown',
  'omega-anvil',
  'executioners-crown',
  'immortal-bloom',
  'chain-reaction',
  'iron-bamboo',
  'super-ball',
  'top-banana',
  'living-mountain',
]);

export const runSummitPeakBalanceAudit = (mode: BalanceMode = 'standard'): SummitPeakBalanceReport => {
  // Careful mode sizing: quick <= 15s, standard ~30–60s, deep = 1,000+ climbs across 15 heroes × 3 diffs × 5 personas!
  const gauntletSeedsByDiff: Record<LabDifficultyId, number> =
    mode === 'quick'
      ? { standard: 1, challenging: 1, big_brain: 1 } // 15×5×3 = 225 climbs!
      : mode === 'deep'
        ? { standard: 6, challenging: 5, big_brain: 5 } // 15×5×16 = 1,200 climbs!
        : { standard: 3, challenging: 2, big_brain: 2 }; // 15×5×7 = 525 climbs!

  const ablationSeedsPerHero = mode === 'quick' ? 1 : mode === 'deep' ? 8 : 3;
  const weaponSeeds = mode === 'quick' ? 2 : mode === 'deep' ? 6 : 3;
  const relicSeeds = mode === 'quick' ? 2 : mode === 'deep' ? 6 : 3;
  const unionLimit = mode === 'quick' ? 8 : LAB_WEAPON_UNIONS.length;
  const unionSeeds = mode === 'quick' ? 1 : mode === 'deep' ? 4 : 2;
  const redTeamSeeds = mode === 'quick' ? 2 : mode === 'deep' ? 8 : 4;
  const runawayTrials = mode === 'quick' ? 24 : mode === 'deep' ? 400 : 80;

  let totalSimulatedClimbs = 0;

  // ── PILLAR 3 + PILLAR 1: 15 Heroes × 3 Difficulties × 5 Personas Gauntlet ─
  const allGauntletRuns: SimRunResult[] = [];
  const floorBuckets = new Map<
    string,
    {
      difficulty: LabDifficultyId;
      floor: number;
      wins: number;
      attempts: number;
      matches: number[];
      durations: number[];
      dmgPerSet: number[];
      timeShares: number[];
      bigChains: number[];
    }
  >();

  // Calibration samples gathered from `ZeroRerollHumanBot` (our PostHog-median human profile!)
  const calibFinds: Record<2 | 3 | 4, number[]> = { 2: [], 3: [], 4: [] };
  let calibSets = 0;
  let calibMistakes = 0;
  let calibHinted = 0;

  // Direct source damage tracker across focused runs (for Single-Relic Dominance check)
  const focusedSourceDamage: Record<string, number> = {};
  let focusedTotalSourceDamage = 0;

  for (const diffDef of LAB_DIFFICULTIES) {
    const diff = diffDef.id;
    const seedsCount = gauntletSeedsByDiff[diff];
    for (const persona of ALL_SIM_PERSONAS) {
      for (let fIdx = 0; fIdx < LAB_FIGHTER_PASSIVES.length; fIdx++) {
        const fp = LAB_FIGHTER_PASSIVES[fIdx];
        for (let s = 0; s < seedsCount; s++) {
          const seed = 1000 + fIdx * 97 + s * 31 + (diff === 'challenging' ? 4001 : diff === 'big_brain' ? 8009 : 0);
          const r = simulateSummitPeakRun(fp.fighter, seed, {
            maxFloor: LAB_FINAL_FLOOR,
            persona,
            difficulty: diff,
          });
          totalSimulatedClimbs += 1;
          allGauntletRuns.push(r);

          if (persona === 'ZeroRerollHumanBot') {
            calibFinds[2].push(...r.findTimesByTraits[2]);
            calibFinds[3].push(...r.findTimesByTraits[3]);
            calibFinds[4].push(...r.findTimesByTraits[4]);
            calibSets += r.totalMatches;
            calibMistakes += r.totalMistakes;
            calibHinted += r.totalHintedMatches;
          }

          if (persona === 'Pure1Bot' || persona === 'Dual2Bot' || persona === 'LooperBot') {
            for (const [k, dmg] of Object.entries(r.sourceDamage)) {
              if (!Number.isFinite(dmg) || dmg <= 0) continue;
              focusedSourceDamage[k] = (focusedSourceDamage[k] ?? 0) + dmg;
              focusedTotalSourceDamage += dmg;
            }
            for (const fl of r.floors) {
              const key = `${diff}:${fl.floor}`;
              const b = floorBuckets.get(key) ?? {
                difficulty: diff,
                floor: fl.floor,
                wins: 0,
                attempts: 0,
                matches: [],
                durations: [],
                dmgPerSet: [],
                timeShares: [],
                bigChains: [],
              };
              b.attempts += 1;
              if (fl.won) b.wins += 1;
              b.matches.push(fl.matches);
              b.durations.push(fl.durationMs / 1000);
              b.dmgPerSet.push(fl.avgDamagePerSet);
              b.timeShares.push(fl.timeLeftShare);
              b.bigChains.push(fl.biggestChainDamage);
              floorBuckets.set(key, b);
            }
          }
        }
      }
    }
  }

  // Pillar 1 Calibration Drift Report
  const calibration = evaluateCalibrationDrift(
    {
      findTimesByTraits: calibFinds,
      totalSets: calibSets,
      totalMistakes: calibMistakes,
      totalHintedMatches: calibHinted,
    },
    25
  );

  // Build 5-Persona × 3-Difficulty Matrix
  const personaMatrix: PersonaDifficultyRow[] = [];
  for (const diffDef of LAB_DIFFICULTIES) {
    const diff = diffDef.id;
    for (const persona of ALL_SIM_PERSONAS) {
      const subset = allGauntletRuns.filter(r => r.difficulty === diff && r.persona === persona);
      const clearRate = round2(avg(subset.map(r => (r.clearedMainClimb ? 1 : 0))));
      const f6Floors = subset.flatMap(r => r.floors.filter(fl => fl.floor === LAB_FINAL_FLOOR));
      const allFloors = subset.flatMap(r => r.floors);
      const [minC, maxC] = PERSONA_CLEAR_BANDS[persona][diff];
      personaMatrix.push({
        persona,
        difficulty: diff,
        runs: subset.length,
        clearRate,
        avgFloorsCleared: round2(avg(subset.map(r => r.floorsCleared))),
        avgF6DmgPerSet: Math.round(avg(f6Floors.map(fl => fl.avgDamagePerSet))),
        avgFightDurationSec: round1(avg(allFloors.map(fl => fl.durationMs / 1000))),
        avgUnspentCoinPct: round1(avg(subset.map(r => r.unspentCoinShare * 100))),
        avgHintsUsed: round2(avg(subset.map(r => r.totalHintsUsed))),
        avgMistakes: round2(avg(subset.map(r => r.totalMistakes))),
        avgCraftActions: round2(avg(subset.map(r => r.craftActionsUsed))),
        avgUnionsFused: round2(avg(subset.map(r => r.unionsFused))),
        targetMinClear: minC,
        targetMaxClear: maxC,
        withinTarget: clearRate >= minC && clearRate <= maxC,
      });
    }
  }

  const getRow = (p: SimBotPersona, d: LabDifficultyId) =>
    personaMatrix.find(r => r.persona === p && r.difficulty === d)!;

  const spreadOf = (d: LabDifficultyId): number => {
    const vals = (['Pure1Bot', 'Dual2Bot', 'LooperBot'] as const).map(p => getRow(p, d).clearRate * 100);
    return round1(Math.max(...vals) - Math.min(...vals));
  };

  const standardSpreadPts = spreadOf('standard');
  const challengingSpreadPts = spreadOf('challenging');
  const bigBrainSpreadPts = spreadOf('big_brain');
  const blindStd = getRow('BlindSoupBot', 'standard');
  const zeroStd = getRow('ZeroRerollHumanBot', 'standard');

  const multiPathParity: MultiPathParitySummary = {
    standardClearByPath: {
      Pure1Bot: getRow('Pure1Bot', 'standard').clearRate,
      Dual2Bot: getRow('Dual2Bot', 'standard').clearRate,
      LooperBot: getRow('LooperBot', 'standard').clearRate,
    },
    standardSpreadPts,
    challengingSpreadPts,
    bigBrainSpreadPts,
    maxAllowedSpreadPts: 12,
    parityPassed: standardSpreadPts <= 12,
    blindSoupStandardClear: blindStd.clearRate,
    blindSoupF6AvgDmg: blindStd.avgF6DmgPerSet,
    blindSoupPassed: blindStd.clearRate < 0.25,
    zeroRerollStandardClear: zeroStd.clearRate,
    zeroRerollUnspentCoinPct: zeroStd.avgUnspentCoinPct,
  };

  // 15-Fighter Power Rankings (aggregated across the 3 focused paths A/B/C on Standard + Chal/BB clear rates!)
  const rawFighters = LAB_FIGHTER_PASSIVES.map(fp => {
    const stdFocused = allGauntletRuns.filter(
      r =>
        r.fighter === fp.fighter &&
        r.difficulty === 'standard' &&
        (r.persona === 'Pure1Bot' || r.persona === 'Dual2Bot' || r.persona === 'LooperBot')
    );
    const chalFocused = allGauntletRuns.filter(
      r =>
        r.fighter === fp.fighter &&
        r.difficulty === 'challenging' &&
        (r.persona === 'Pure1Bot' || r.persona === 'Dual2Bot' || r.persona === 'LooperBot')
    );
    const bbFocused = allGauntletRuns.filter(
      r =>
        r.fighter === fp.fighter &&
        r.difficulty === 'big_brain' &&
        (r.persona === 'Pure1Bot' || r.persona === 'Dual2Bot' || r.persona === 'LooperBot')
    );
    const f6Floors = stdFocused.flatMap(r => r.floors.filter(f => f.floor === LAB_FINAL_FLOOR));
    const f6WonMatches = f6Floors.filter(f => f.won).map(f => f.matches);
    const allFloors = stdFocused.flatMap(r => r.floors);
    const compositePower = avg(stdFocused.map(scoreRun));
    return {
      fighter: fp.fighter,
      badge: fp.badge,
      clearRate: round2(avg(stdFocused.map(r => (r.clearedMainClimb ? 1 : 0)))),
      challengingClearRate: round2(avg(chalFocused.map(r => (r.clearedMainClimb ? 1 : 0)))),
      bigBrainClearRate: round2(avg(bbFocused.map(r => (r.clearedMainClimb ? 1 : 0)))),
      avgFloorsCleared: round2(avg(stdFocused.map(r => r.floorsCleared))),
      avgDpm: Math.round(avg(stdFocused.map(r => r.avgDpm))),
      avgMatchesFloor6: round2(avg(f6WonMatches)),
      avgF6DmgPerSet: Math.round(avg(f6Floors.map(f => f.avgDamagePerSet))),
      avgFightDurationSec: round1(avg(allFloors.map(f => f.durationMs / 1000))),
      compositePower,
    };
  });

  const minFighterPower = Math.max(0.05, Math.min(...rawFighters.map(f => f.compositePower)));
  const fighters: FighterBalanceRow[] = rawFighters
    .map(f => {
      const powerMult = round2(f.compositePower / minFighterPower);
      const status: FighterBalanceRow['status'] =
        powerMult > 1.45 ? 'STRONG_OP' : f.clearRate < 0.45 ? 'WEAK' : 'OK';
      return { ...f, compositePower: round2(f.compositePower), powerMult, status };
    })
    .sort((a, b) => b.powerMult - a.powerMult);

  const floorCurve: FloorCurveRow[] = [...floorBuckets.values()]
    .sort((a, b) =>
      a.difficulty === b.difficulty
        ? a.floor - b.floor
        : LAB_DIFFICULTIES.findIndex(d => d.id === a.difficulty) -
          LAB_DIFFICULTIES.findIndex(d => d.id === b.difficulty)
    )
    .map(b => ({
      difficulty: b.difficulty,
      floor: b.floor,
      attempts: b.attempts,
      clearRate: round2(b.attempts > 0 ? b.wins / b.attempts : 0),
      avgMatches: round2(avg(b.matches)),
      avgDurationSec: round1(avg(b.durations)),
      avgDmgPerSet: Math.round(avg(b.dmgPerSet)),
      avgTimeLeftPct: Math.round(avg(b.timeShares) * 100),
      avgBiggestChain: Math.round(avg(b.bigChains)),
    }));

  // ── PILLAR 2: Tri-Contribution Share Audit (Paired Same-Seed Ablations!) ──
  const perHeroShares: TriContributionAxisRow['perHeroShares'] = [];
  let sumHeroDelta = 0;
  let sumWeaponsDelta = 0;
  let sumRelicsDelta = 0;
  let ablationPairsEvaluated = 0;

  for (let fIdx = 0; fIdx < LAB_FIGHTER_PASSIVES.length; fIdx++) {
    const fp = LAB_FIGHTER_PASSIVES[fIdx];
    let hAcc = 0;
    let wAcc = 0;
    let rAcc = 0;

    for (let s = 0; s < ablationSeedsPerHero; s++) {
      const seed = 31000 + fIdx * 67 + s * 23;
      const full = simulateSummitPeakRun(fp.fighter, seed, {
        maxFloor: LAB_FINAL_FLOOR,
        persona: 'Pure1Bot',
        difficulty: 'standard',
        disableMistakes: true,
      });
      const noHero = simulateSummitPeakRun(fp.fighter, seed, {
        maxFloor: LAB_FINAL_FLOOR,
        persona: 'Pure1Bot',
        difficulty: 'standard',
        disableMistakes: true,
        ablateHero: true,
      });
      const noWeapons = simulateSummitPeakRun(fp.fighter, seed, {
        maxFloor: LAB_FINAL_FLOOR,
        persona: 'Pure1Bot',
        difficulty: 'standard',
        disableMistakes: true,
        ablateWeapons: true,
      });
      const noRelics = simulateSummitPeakRun(fp.fighter, seed, {
        maxFloor: LAB_FINAL_FLOOR,
        persona: 'Pure1Bot',
        difficulty: 'standard',
        disableMistakes: true,
        ablateRelicsAndDeck: true,
      });
      totalSimulatedClimbs += 4;
      ablationPairsEvaluated += 1;

      const delta = (base: SimRunResult, ablated: SimRunResult): number => {
        const dpmLog = Math.log(Math.max(100, base.avgDpm) / Math.max(100, ablated.avgDpm));
        const floorDelta = (base.floorsCleared - ablated.floorsCleared) * 0.25;
        return Math.max(0.02, Math.abs(dpmLog) * (dpmLog >= 0 ? 1 : 0.35) + Math.max(0, floorDelta));
      };

      const dH = delta(full, noHero);
      const dW = delta(full, noWeapons);
      const dR = delta(full, noRelics);
      hAcc += dH;
      wAcc += dW;
      rAcc += dR;
      sumHeroDelta += dH;
      sumWeaponsDelta += dW;
      sumRelicsDelta += dR;
    }

    const totHero = Math.max(0.01, hAcc + wAcc + rAcc);
    perHeroShares.push({
      fighter: fp.fighter,
      heroPct: round1((hAcc / totHero) * 100),
      weaponsPct: round1((wAcc / totHero) * 100),
      relicsDeckPct: round1((rAcc / totHero) * 100),
    });
  }

  const grandDelta = Math.max(0.01, sumHeroDelta + sumWeaponsDelta + sumRelicsDelta);
  const heroSharePct = round1((sumHeroDelta / grandDelta) * 100);
  const weaponsSharePct = round1((sumWeaponsDelta / grandDelta) * 100);
  const relicsDeckSharePct = round1(100 - heroSharePct - weaponsSharePct);

  // Direct source-damage attribution & Single Non-Hero Relic Dominance Cap (<= 45%)
  const directTot = Math.max(1, focusedTotalSourceDamage);
  let directBase = 0;
  let directHero = 0;
  let directWeapons = 0;
  let directRelics = 0;
  let maxSingleRelicId: string | null = null;
  let maxSingleRelicDmg = 0;

  for (const [k, dmg] of Object.entries(focusedSourceDamage)) {
    if (k.startsWith('fighter:')) directHero += dmg;
    else if (k.startsWith('weapon:')) directWeapons += dmg;
    else if (k.startsWith('relic:')) {
      directRelics += dmg;
      if (dmg > maxSingleRelicDmg) {
        maxSingleRelicDmg = dmg;
        maxSingleRelicId = k.slice('relic:'.length);
      }
    } else if (k.startsWith('deck:') || k.startsWith('stamp:')) {
      directRelics += dmg;
    } else {
      directBase += dmg;
    }
  }
  const maxSingleRelicSharePct = round1((maxSingleRelicDmg / directTot) * 100);

  const triShare: TriContributionAxisRow = {
    heroSharePct,
    weaponsSharePct,
    relicsDeckSharePct,
    directAttributionPct: {
      baseBoard: round1((directBase / directTot) * 100),
      hero: round1((directHero / directTot) * 100),
      weapons: round1((directWeapons / directTot) * 100),
      relicsAndDeck: round1((directRelics / directTot) * 100),
    },
    maxSingleRelicId,
    maxSingleRelicSharePct,
    ablationPairsEvaluated,
    perHeroShares,
    passedBands: {
      heroInBand: heroSharePct >= 20 && heroSharePct <= 35,
      weaponsInBand: weaponsSharePct >= 30 && weaponsSharePct <= 45,
      relicsDeckInBand: relicsDeckSharePct >= 25 && relicsDeckSharePct <= 40,
      dominanceCapOk: maxSingleRelicSharePct <= 45,
    },
  };

  // ── PILLAR 4A: 36 Weapons × Base vs Branch A vs Branch B (72 Evo Branches!) ─
  const rawWeapons = LAB_WEAPONS.map((w, wIdx) => {
    const synHost = hostFighterForAttrs(w.produces);
    const neutralHost: CharacterName = 'Orange Tabby';
    const baseRuns: SimRunResult[] = [];
    const evoARuns: SimRunResult[] = [];
    const evoBRuns: SimRunResult[] = [];

    for (let s = 0; s < weaponSeeds; s++) {
      const host = s % 2 === 0 ? synHost : neutralHost;
      const seed = 5000 + wIdx * 53 + s * 19;
      baseRuns.push(
        simulateSummitPeakRun(host, seed, {
          maxFloor: 4,
          injectWeaponId: w.id,
          disableShopBuys: true,
          disableMistakes: true,
        })
      );
      evoARuns.push(
        simulateSummitPeakRun(host, seed, {
          maxFloor: 4,
          injectWeaponId: w.id,
          injectWeaponEvolved: true,
          injectEvoBranch: 'A',
          disableShopBuys: true,
          disableMistakes: true,
        })
      );
      evoBRuns.push(
        simulateSummitPeakRun(host, seed, {
          maxFloor: 4,
          injectWeaponId: w.id,
          injectWeaponEvolved: true,
          injectEvoBranch: 'B',
          disableShopBuys: true,
          disableMistakes: true,
        })
      );
      totalSimulatedClimbs += 3;
    }

    const basePower = avg(baseRuns.map(scoreRun));
    const evolvedPowerA = avg(evoARuns.map(scoreRun));
    const evolvedPowerB = avg(evoBRuns.map(scoreRun));
    const evoLiftA = basePower > 0 ? evolvedPowerA / basePower : 1;
    const evoLiftB = basePower > 0 ? evolvedPowerB / basePower : 1;
    const evolvedPower = Math.max(evolvedPowerA, evolvedPowerB);
    const evoLift = Math.max(evoLiftA, evoLiftB);
    const branchSkewRatio =
      Math.min(evolvedPowerA, evolvedPowerB) > 0
        ? Math.max(evolvedPowerA, evolvedPowerB) / Math.min(evolvedPowerA, evolvedPowerB)
        : 1;
    const triggerKey = `weapon:${w.id}`;
    const triggeredRuns = baseRuns.filter(r => (r.sourceTriggers[triggerKey] ?? 0) > 0).length;

    return {
      id: w.id,
      name: w.name,
      rarity: w.rarity,
      clearRate: round2(avg(baseRuns.map(r => (r.floorsCleared >= 4 ? 1 : 0)))),
      basePower,
      evolvedPower,
      evolvedPowerA,
      evolvedPowerB,
      evoLift: round2(evoLift),
      evoLiftA: round2(evoLiftA),
      evoLiftB: round2(evoLiftB),
      branchSkewRatio: round2(branchSkewRatio),
      triggerRate: round2(triggeredRuns / Math.max(1, weaponSeeds)),
    };
  });

  const minWeaponPower = Math.max(0.05, Math.min(...rawWeapons.map(w => w.basePower)));
  const weapons: WeaponBalanceRow[] = rawWeapons
    .map(w => {
      const powerMult = round2(w.basePower / minWeaponPower);
      const status: WeaponBalanceRow['status'] =
        powerMult > 2.35
          ? 'RUNAWAY_OP'
          : w.evoLift < 0.96
            ? 'DEAD_EVO'
            : w.branchSkewRatio > 1.35 || (w.evoLiftA < 1.02 && w.evoLiftB < 1.02)
              ? 'DEAD_EVO_BRANCH'
              : powerMult < 0.55
                ? 'WEAK'
                : 'OK';
      return {
        ...w,
        basePower: round2(w.basePower),
        evolvedPower: round2(w.evolvedPower),
        evolvedPowerA: round2(w.evolvedPowerA),
        evolvedPowerB: round2(w.evolvedPowerB),
        powerMult,
        status,
      };
    })
    .sort((a, b) => b.powerMult - a.powerMult);

  // ── PILLAR 4B: Phase-1 Iconic Cross-Unions Counterfactual Lift ────────────
  const unions: UnionBalanceRow[] = LAB_WEAPON_UNIONS.slice(0, unionLimit).map((u, uIdx) => {
    const baseRuns: SimRunResult[] = [];
    const unionRuns: SimRunResult[] = [];
    for (let s = 0; s < unionSeeds; s++) {
      const seed = 7700 + uIdx * 43 + s * 17;
      baseRuns.push(
        simulateSummitPeakRun('Panda', seed, {
          maxFloor: 4,
          injectWeaponId: u.parentA,
          disableShopBuys: true,
          disableMistakes: true,
        })
      );
      unionRuns.push(
        simulateSummitPeakRun('Panda', seed, {
          maxFloor: 4,
          injectUnionPair: [u.parentA, u.parentB],
          disableShopBuys: true,
          disableMistakes: true,
        })
      );
      totalSimulatedClimbs += 2;
    }
    const basePower = Math.max(0.05, avg(baseRuns.map(scoreRun)));
    const unionPower = avg(unionRuns.map(scoreRun));
    const unionLift = round2(unionPower / basePower);
    const status: UnionBalanceRow['status'] =
      unionLift > 2.4 ? 'RUNAWAY_OP' : unionLift < 0.98 ? 'WEAK_UNION' : 'OK';
    return {
      id: u.id,
      name: u.name,
      parentA: u.parentA,
      parentB: u.parentB,
      basePower: round2(basePower),
      unionPower: round2(unionPower),
      unionLift,
      status,
    };
  });

  // ── PILLAR 4C: Counterfactual Lift & Dead-Item Sweep (~101 Relics) ────────
  const relics: RelicBalanceRow[] = LAB_RELICS.map((r, rIdx) => {
    const shell = hostShellForRelic(r.id, r.from, r.to);
    const neutralHost: CharacterName = shell.fighter === 'Orange Tabby' ? 'Bandit Raccoon' : 'Orange Tabby';
    const baseRuns: SimRunResult[] = [];
    const withRuns: SimRunResult[] = [];
    const neutralBaseRuns: SimRunResult[] = [];
    const neutralWithRuns: SimRunResult[] = [];

    for (let s = 0; s < relicSeeds; s++) {
      const seed = 9000 + rIdx * 41 + s * 17;
      baseRuns.push(
        simulateSummitPeakRun(shell.fighter, seed, {
          maxFloor: 4,
          injectWeaponId: shell.injectWeaponId,
          disableShopBuys: true,
          disableMistakes: true,
        })
      );
      withRuns.push(
        simulateSummitPeakRun(shell.fighter, seed, {
          maxFloor: 4,
          injectWeaponId: shell.injectWeaponId,
          injectRelicId: r.id,
          disableShopBuys: true,
          disableMistakes: true,
        })
      );
      totalSimulatedClimbs += 2;

      // Neutral host check (1–2 seeds) catches UNIVERSAL_SOUP_OP (> 1.55x neutral!)
      if (s < Math.min(2, relicSeeds)) {
        neutralBaseRuns.push(
          simulateSummitPeakRun(neutralHost, seed + 101, {
            maxFloor: 4,
            disableShopBuys: true,
            disableMistakes: true,
          })
        );
        neutralWithRuns.push(
          simulateSummitPeakRun(neutralHost, seed + 101, {
            maxFloor: 4,
            injectRelicId: r.id,
            disableShopBuys: true,
            disableMistakes: true,
          })
        );
        totalSimulatedClimbs += 2;
      }
    }

    const baseDpm = Math.max(1, avg(baseRuns.map(x => x.avgDpm)));
    const withDpm = Math.max(1, avg(withRuns.map(x => x.avgDpm)));
    const baseScore = Math.max(0.05, avg(baseRuns.map(scoreRun)));
    const withScore = Math.max(0.05, avg(withRuns.map(scoreRun)));
    const nBaseDpm = Math.max(1, avg(neutralBaseRuns.map(x => x.avgDpm)));
    const nWithDpm = Math.max(1, avg(neutralWithRuns.map(x => x.avgDpm)));
    const nBaseScore = Math.max(0.05, avg(neutralBaseRuns.map(scoreRun)));
    const nWithScore = Math.max(0.05, avg(neutralWithRuns.map(scoreRun)));

    const dmgLift = round2(withDpm / baseDpm);
    const neutralDmgLift = round2(nWithDpm / nBaseDpm);
    const clearLift = round2(avg(withRuns.map(x => x.floorsCleared)) - avg(baseRuns.map(x => x.floorsCleared)));
    const compositeLift = round2(withScore / baseScore);
    const neutralCompositeLift = round2(nWithScore / nBaseScore);
    const trigKey = `relic:${r.id}`;
    const triggerCount = withRuns.reduce((sum, x) => sum + (x.sourceTriggers[trigKey] ?? 0), 0);

    const isPassiveOrEco = PASSIVE_OR_ECONOMY_RELIC_IDS.has(r.id);
    const hasMeasurableDelta = Math.abs(compositeLift - 1) >= 0.02 || Math.abs(dmgLift - 1) >= 0.02;

    const status: RelicBalanceRow['status'] =
      triggerCount === 0 && !isPassiveOrEco && !hasMeasurableDelta
        ? 'NEVER_TRIGGERED'
        : compositeLift > 2.35
          ? 'RUNAWAY_OP'
          : neutralCompositeLift > 1.55 && !r.signatureOf
            ? 'UNIVERSAL_SOUP_OP'
            : compositeLift < 0.78
              ? 'TRAP'
              : !isPassiveOrEco && dmgLift < 1.04 && compositeLift < 1.04 && triggerCount === 0
                ? 'DEAD_ITEM'
                : 'OK';

    return {
      id: r.id,
      name: r.name,
      rarity: r.rarity,
      bridgeLabel: r.bridgeLabel,
      dmgLift,
      neutralDmgLift,
      clearLift,
      triggerCount,
      compositeLift,
      neutralCompositeLift,
      status,
    };
  }).sort((a, b) => b.compositeLift - a.compositeLift);

  // ── PILLAR 4D: Curated Red-Team Shells (Floor 1–8) & Evolutionary Combo Hunter ─
  const redTeam: RedTeamComboRow[] = RED_TEAM_SHELLS.map((shell, idx) => {
    const runs: SimRunResult[] = [];
    for (let s = 0; s < redTeamSeeds; s++) {
      runs.push(
        simulateSummitPeakRun(shell.fighter, 15000 + idx * 71 + s * 29, {
          maxFloor: 8,
          injectWeaponId: shell.weapon,
          extraRelicIds: shell.relics,
          persona: 'Pure1Bot',
        })
      );
      totalSimulatedClimbs += 1;
    }
    const bossMatches = runs.flatMap(r =>
      r.floors.filter(f => f.floor === LAB_FINAL_FLOOR && f.won).map(f => f.matches)
    );
    const avgBossMatches = bossMatches.length > 0 ? round2(avg(bossMatches)) : 0;
    const maxChainDamage = Math.max(0, ...runs.map(r => r.biggestChainDamage));
    const avgFloor8Reached = round2(avg(runs.map(r => r.floorsCleared)));
    const violation =
      bossMatches.length > 0 && avgBossMatches < 2.0
        ? `Boss <2-Set blowout (${avgBossMatches} avg matches on Floor 6)`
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

  // Evolutionary `searchRunawayBelt`: explores high-rarity hero + weapon + 3-relic shells for <2-Set F6 blowouts!
  const searchRng = { rngState: 0x13572468 };
  const highTierRelics = LAB_RELICS.filter(r => r.rarity >= 3);
  const runawayViolations: RunawayBeltFinding[] = [];
  let eliteCandidate = {
    fighter: LAB_FIGHTER_PASSIVES[0].fighter,
    weaponId: LAB_WEAPONS[0].id,
    relicIds: highTierRelics.slice(0, 3).map(r => r.id),
    score: 0,
  };

  for (let t = 0; t < runawayTrials; t++) {
    const mutateElite = t > 0 && nextLabRand(searchRng) < 0.55;
    const fighter = mutateElite
      ? eliteCandidate.fighter
      : LAB_FIGHTER_PASSIVES[Math.floor(nextLabRand(searchRng) * LAB_FIGHTER_PASSIVES.length)].fighter;
    const weaponId = mutateElite && nextLabRand(searchRng) < 0.5
      ? eliteCandidate.weaponId
      : LAB_WEAPONS[Math.floor(nextLabRand(searchRng) * LAB_WEAPONS.length)].id;

    const relicSet = new Set<string>(mutateElite ? eliteCandidate.relicIds.slice(0, 2) : []);
    while (relicSet.size < 3 && highTierRelics.length >= 3) {
      const pick = highTierRelics[Math.floor(nextLabRand(searchRng) * highTierRelics.length)].id;
      relicSet.add(pick);
    }
    const relicIds = [...relicSet];
    const sim = simulateSummitPeakRun(fighter, 44000 + t * 37, {
      maxFloor: LAB_FINAL_FLOOR,
      injectWeaponId: weaponId,
      injectWeaponEvolved: true,
      extraRelicIds: relicIds,
      persona: 'Pure1Bot',
      disableMistakes: true,
    });
    totalSimulatedClimbs += 1;

    const f6 = sim.floors.find(fl => fl.floor === LAB_FINAL_FLOOR && fl.won);
    const fitness = sim.avgDpm + (f6 ? 100_000 / Math.max(1, f6.matches) : 0);
    if (fitness > eliteCandidate.score) {
      eliteCandidate = { fighter, weaponId, relicIds, score: fitness };
    }

    if (!Number.isFinite(sim.biggestChainDamage) || !Number.isFinite(sim.totalDamage)) {
      runawayViolations.push({
        trial: t,
        fighter,
        weaponId,
        relicIds,
        bossMatches: f6?.matches ?? 0,
        maxChainDamage: sim.biggestChainDamage,
        floorsCleared: sim.floorsCleared,
        reason: 'Non-finite damage explosion!',
      });
    } else if (f6 && f6.matches < 2) {
      runawayViolations.push({
        trial: t,
        fighter,
        weaponId,
        relicIds,
        bossMatches: f6.matches,
        maxChainDamage: sim.biggestChainDamage,
        floorsCleared: sim.floorsCleared,
        reason: `Floor-6 Boss 1-shot blowout (${f6.matches} match!)`,
      });
    }
  }

  // ── REGRESSION PROBE: Nathan's exact `seed=66294` Big Brain Emperor Penguin ─
  const nathanSim = simulateNathanSeed66294Probe();
  totalSimulatedClimbs += 1;
  const nathanTotalSec = Math.round(nathanSim.totalDurationMs / 1000);
  const nathanProbe: NathanSeed66294ProbeReport = {
    seed: 66294,
    fighter: 'Emperor Penguin',
    difficulty: 'big_brain',
    clearedMainClimb: nathanSim.clearedMainClimb,
    floorsCleared: nathanSim.floorsCleared,
    totalDurationSec: nathanTotalSec,
    totalMatches: nathanSim.totalMatches,
    biggestChainDamage: nathanSim.biggestChainDamage,
    finalWeapons: nathanSim.finalWeapons,
    finalRelics: nathanSim.finalRelics,
    floors: nathanSim.floors.map(fl => ({
      floor: fl.floor,
      won: fl.won,
      matches: fl.matches,
      durationSec: round1(fl.durationMs / 1000),
      avgDmgPerSet: fl.avgDamagePerSet,
      foeMaxHp: fl.foeMaxHp,
      biggestChain: fl.biggestChainDamage,
    })),
    verdict: nathanSim.clearedMainClimb && nathanTotalSec <= 600 ? 'PASS' : 'REGRESSION',
  };

  // ── 0–100 HEALTH SCORECARD & TRIAGE ──────────────────────────────────────
  const calibrationAccuracy = calibration.passed
    ? 15
    : Math.max(0, Math.round(15 - Math.max(0, calibration.maxObservedDriftPct - 25) * 0.4));

  const triBandHits =
    (triShare.passedBands.heroInBand ? 1 : 0) +
    (triShare.passedBands.weaponsInBand ? 1 : 0) +
    (triShare.passedBands.relicsDeckInBand ? 1 : 0) +
    (triShare.passedBands.dominanceCapOk ? 1 : 0);
  const triContributionBalance = Math.round((triBandHits / 4) * 20);

  const maxFighterMult = fighters[0]?.powerMult ?? 1;
  const weakHeroes = fighters.filter(f => f.clearRate < 0.45).length;
  const multiPathAndHeroParity = Math.max(
    0,
    Math.min(
      20,
      20 -
        Math.max(0, Math.round((maxFighterMult - 1.45) * 16)) -
        Math.max(0, Math.round((standardSpreadPts - 12) * 0.5)) -
        (multiPathParity.blindSoupPassed ? 0 : 5) -
        weakHeroes * 2
    )
  );

  const maxWeaponMult = weapons[0]?.powerMult ?? 1;
  const deadEvos = weapons.filter(w => w.status === 'DEAD_EVO' || w.status === 'DEAD_EVO_BRANCH').length;
  const weaponAndEvoCraft = Math.max(
    0,
    Math.min(15, 15 - Math.max(0, Math.round((maxWeaponMult - 1.75) * 10)) - Math.min(8, deadEvos))
  );

  const neverTriggered = relics.filter(r => r.status === 'NEVER_TRIGGERED');
  const trapRelics = relics.filter(r => r.status === 'TRAP');
  const deadItems = relics.filter(r => r.status === 'DEAD_ITEM');
  const relicHonestyAndLift = Math.max(
    0,
    Math.min(15, 15 - neverTriggered.length * 3 - trapRelics.length * 2 - Math.floor(deadItems.length / 2))
  );

  const redTeamViolations = redTeam.filter(rt => rt.violation !== null);
  const floorCurveAndRedTeam = Math.max(
    0,
    Math.min(
      15,
      15 -
        redTeamViolations.length * 4 -
        Math.min(6, runawayViolations.length * 2) -
        (nathanProbe.verdict === 'PASS' ? 0 : 4)
    )
  );

  const hardFailures: string[] = [];
  const advisoryOutliers: string[] = [];

  for (const rt of redTeamViolations) {
    hardFailures.push(`Red-Team violation [${rt.id}]: ${rt.violation}`);
  }
  for (const rv of runawayViolations.slice(0, 5)) {
    if (rv.reason.includes('Non-finite')) {
      hardFailures.push(`Runaway non-finite explosion [${rv.fighter} + ${rv.weaponId}]: ${rv.reason}`);
    } else {
      advisoryOutliers.push(`Combo Hunter blowout [${rv.fighter} + ${rv.weaponId} + ${rv.relicIds.join('/')}]: ${rv.reason}`);
    }
  }
  if (neverTriggered.length > 0) {
    hardFailures.push(`Untriggered relics (${neverTriggered.length}): ${neverTriggered.map(r => r.id).join(', ')}`);
  }

  // Advisory balance tuning signals (help us tune knobs cleanly without falsely breaking structural CI!)
  if (!calibration.passed) {
    advisoryOutliers.push(`Pillar 1 calibration drift ${calibration.maxObservedDriftPct}% (>25% target).`);
  }
  if (!triShare.passedBands.heroInBand) {
    advisoryOutliers.push(`Pillar 2 Hero share ${triShare.heroSharePct}% outside 20–35% target band.`);
  }
  if (!triShare.passedBands.weaponsInBand) {
    advisoryOutliers.push(`Pillar 2 Weapons share ${triShare.weaponsSharePct}% outside 30–45% target band.`);
  }
  if (!triShare.passedBands.relicsDeckInBand) {
    advisoryOutliers.push(`Pillar 2 Relics+Deck share ${triShare.relicsDeckSharePct}% outside 25–40% target band.`);
  }
  if (!triShare.passedBands.dominanceCapOk) {
    advisoryOutliers.push(`Pillar 2 Single relic dominance: ${triShare.maxSingleRelicId} at ${triShare.maxSingleRelicSharePct}% (>45% cap).`);
  }
  if (!multiPathParity.parityPassed) {
    advisoryOutliers.push(`Pillar 3 Multi-Path spread ${standardSpreadPts}pt (>12pt target).`);
  }
  if (!multiPathParity.blindSoupPassed) {
    advisoryOutliers.push(`Pillar 3 BlindSoupBot Standard clear ${Math.round(blindStd.clearRate * 100)}% (>=25% ceiling).`);
  }
  if (maxFighterMult > 1.45) {
    advisoryOutliers.push(`Pillar 3 Hero power spread ${maxFighterMult.toFixed(2)}× (>1.45× target; top=${fighters[0]?.fighter}, bottom=${fighters[fighters.length - 1]?.fighter}).`);
  }
  if (nathanProbe.verdict !== 'PASS') {
    advisoryOutliers.push(`Nathan seed=66294 Big Brain Penguin did not clear F6 within 10m (cleared F${nathanProbe.floorsCleared} in ${nathanProbe.totalDurationSec}s).`);
  }

  const total =
    calibrationAccuracy +
    triContributionBalance +
    multiPathAndHeroParity +
    weaponAndEvoCraft +
    relicHonestyAndLift +
    floorCurveAndRedTeam;

  return {
    mode,
    generatedAt: new Date().toISOString(),
    totalSimulatedClimbs,
    calibration,
    triShare,
    personaMatrix,
    multiPathParity,
    fighters,
    weapons,
    unions,
    relics,
    floorCurve,
    redTeam,
    runawaySearch: {
      trialsRun: runawayTrials,
      violations: runawayViolations,
    },
    nathanProbe,
    scorecard: {
      total,
      pillars: {
        calibrationAccuracy,
        triContributionBalance,
        multiPathAndHeroParity,
        weaponAndEvoCraft,
        relicHonestyAndLift,
        floorCurveAndRedTeam,
        // Backward-compatible legacy keys
        fighterParity: multiPathAndHeroParity,
        weaponParity: weaponAndEvoCraft,
        relicTriggerability: relicHonestyAndLift,
        floorCurve: floorCurveAndRedTeam,
        redTeamSafety: Math.max(0, 15 - redTeamViolations.length * 5),
        evoValue: Math.max(0, 10 - deadEvos),
      },
      hardFailures,
      advisoryOutliers,
    },
  };
};

export const formatSummitPeakBalanceMarkdown = (report: SummitPeakBalanceReport): string => {
  const lines: string[] = [
    `# Summit Peak 5-Pillar Balance Report (${report.mode})`,
    '',
    `Generated: ${report.generatedAt} · Total Simulated Climbs: **${report.totalSimulatedClimbs}**`,
    '',
    `## Executive Health Scorecard: **${report.scorecard.total} / 100**`,
    '',
    '| Pillar | Score |',
    '|---|---:|',
    `| 1. PostHog Human Calibration Accuracy | ${report.scorecard.pillars.calibrationAccuracy} / 15 |`,
    `| 2. Tri-Contribution Share (Hero / Weapons / Relics+Deck) | ${report.scorecard.pillars.triContributionBalance} / 20 |`,
    `| 3. 5-Persona × 3-Difficulty Multi-Path & 15-Hero Parity | ${report.scorecard.pillars.multiPathAndHeroParity} / 20 |`,
    `| 4. 36-Weapon & 72-Evo Branch Craft | ${report.scorecard.pillars.weaponAndEvoCraft} / 15 |`,
    `| 5. Relic Honesty & Counterfactual Lift (${report.relics.length} Relics) | ${report.scorecard.pillars.relicHonestyAndLift} / 15 |`,
    `| 6. Floor Curve, Red-Team & Nathan Probe | ${report.scorecard.pillars.floorCurveAndRedTeam} / 15 |`,
    '',
  ];

  if (report.scorecard.hardFailures.length > 0) {
    lines.push('### Hard Failures', ...report.scorecard.hardFailures.map(f => `- **FAIL:** ${f}`), '');
  }
  if (report.scorecard.advisoryOutliers.length > 0) {
    lines.push('### Tuning Outliers to Address Next', ...report.scorecard.advisoryOutliers.map(f => `- ${f}`), '');
  }

  lines.push(
    '## Pillar 1 — PostHog Human Calibration Drift Check',
    '',
    `Status: **${report.calibration.passed ? 'PASS' : 'DRIFT'}** (Max Drift: ${report.calibration.maxObservedDriftPct}% / ${report.calibration.maxAllowedDriftPct}% cap · Observed Mistake Rate: ${(report.calibration.observedMistakeRate * 100).toFixed(1)}% · Hint Rate: ${(report.calibration.observedHintRate * 100).toFixed(1)}%)`,
    '',
    '| Traits | Samples | PostHog Truth (ms) | Sim Median (ms) | Drift % | Verdict |',
    '|---|---:|---:|---:|---:|---|',
    ...report.calibration.traitChecks.map(
      c =>
        `| ${c.traits}T | ${c.sampleCount} | ${c.targetMedianMs}ms | ${c.observedMedianMs}ms | ${c.driftPct}% | ${c.withinBudget ? 'PASS' : 'DRIFT'} |`
    ),
    '',
    '## Pillar 2 — Tri-Contribution Share Audit (Paired Same-Seed Ablations)',
    '',
    `Ablation Pairs: **${report.triShare.ablationPairsEvaluated}** · Single Relic Dominance: **${report.triShare.maxSingleRelicId ?? 'none'} (${report.triShare.maxSingleRelicSharePct}%)** (Cap <= 45%)`,
    '',
    '| Build Axis | Ablation Share | Target Band | Direct Source % | Verdict |',
    '|---|---:|---|---:|---|',
    `| Hero Passive & Rule-Breaker | **${report.triShare.heroSharePct}%** | 20% – 35% | ${report.triShare.directAttributionPct.hero}% | ${report.triShare.passedBands.heroInBand ? 'PASS' : 'OUTSIDE'} |`,
    `| Weapons, Evos, Unions & Procs | **${report.triShare.weaponsSharePct}%** | 30% – 45% | ${report.triShare.directAttributionPct.weapons}% | ${report.triShare.passedBands.weaponsInBand ? 'PASS' : 'OUTSIDE'} |`,
    `| Relics, Deck & Board Forge | **${report.triShare.relicsDeckSharePct}%** | 25% – 40% | ${report.triShare.directAttributionPct.relicsAndDeck}% (Base ${report.triShare.directAttributionPct.baseBoard}%) | ${report.triShare.passedBands.relicsDeckInBand ? 'PASS' : 'OUTSIDE'} |`,
    '',
    '## Pillar 3 — 5-Persona × 3-Difficulty Multi-Path Viability Gauntlet',
    '',
    `Multi-Path Spread (A/B/C): **Std ${report.multiPathParity.standardSpreadPts}pt** (Cap <= 12pt) · Chal ${report.multiPathParity.challengingSpreadPts}pt · BB ${report.multiPathParity.bigBrainSpreadPts}pt · BlindSoup Std: **${Math.round(report.multiPathParity.blindSoupStandardClear * 100)}%** (<25% cap) · ZeroReroll Unspent Coins: **${report.multiPathParity.zeroRerollUnspentCoinPct}%** (<25% target)`,
    '',
    '| Difficulty | Persona | Runs | Clear % | Target % | Avg Floor | F6 Dmg/Set | Avg Fight | Unspent ¢ | Hints | Craft | Unions | Verdict |',
    '|---|---|---:|---:|---|---:|---:|---:|---:|---:|---:|---:|---|',
    ...report.personaMatrix.map(
      r =>
        `| ${r.difficulty} | ${r.persona} | ${r.runs} | **${Math.round(r.clearRate * 100)}%** | ${Math.round(r.targetMinClear * 100)}–${Math.round(r.targetMaxClear * 100)}% | ${r.avgFloorsCleared.toFixed(1)} | ${r.avgF6DmgPerSet} | ${r.avgFightDurationSec}s | ${r.avgUnspentCoinPct}% | ${r.avgHintsUsed.toFixed(1)} | ${r.avgCraftActions.toFixed(1)} | ${r.avgUnionsFused.toFixed(1)} | ${r.withinTarget ? 'PASS' : 'TUNE'} |`
    ),
    '',
    '## 15-Hero Power Rankings (1.00× Weakest-Anchored, Focused Paths A/B/C)',
    '',
    '| Rank | Hero | Archetype | Power | Std % | Chal % | BB % | Avg Floor | F6 Dmg/Set | Avg Fight | Status |',
    '|---:|---|---|---:|---:|---:|---:|---:|---:|---:|---|',
    ...report.fighters.map(
      (f, i) =>
        `| ${i + 1} | ${f.fighter} | ${f.badge} | **${f.powerMult.toFixed(2)}×** | ${Math.round(f.clearRate * 100)}% | ${Math.round(f.challengingClearRate * 100)}% | ${Math.round(f.bigBrainClearRate * 100)}% | ${f.avgFloorsCleared.toFixed(1)} | ${f.avgF6DmgPerSet} | ${f.avgFightDurationSec}s | ${f.status} |`
    ),
    '',
    '## Floor 1–6 Pacing Curve Across All 3 Difficulties',
    '',
    '| Difficulty | Floor | Clear % | Avg Sets | Avg Dur | Avg Dmg/Set | Clock Left | Avg Big Chain |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
    ...report.floorCurve.map(
      fl =>
        `| ${fl.difficulty} | F${fl.floor} | ${Math.round(fl.clearRate * 100)}% | ${fl.avgMatches.toFixed(1)} | ${fl.avgDurationSec}s | ${fl.avgDmgPerSet} | ${fl.avgTimeLeftPct}% | ${fl.avgBiggestChain} |`
    ),
    '',
    '## Nathan `seed=66294` Big Brain Emperor Penguin Regression Probe',
    '',
    `Verdict: **${report.nathanProbe.verdict}** · Cleared Main Climb: **${report.nathanProbe.clearedMainClimb ? 'YES' : 'NO'}** (F${report.nathanProbe.floorsCleared}/6) · Total Combat: **${report.nathanProbe.totalDurationSec}s** (${(report.nathanProbe.totalDurationSec / 60).toFixed(1)}m vs. v0.1.480 18.2m F5 loss!) · Sets: ${report.nathanProbe.totalMatches} · Peak Chain: **${report.nathanProbe.biggestChainDamage}**`,
    '',
    '| Floor | Won | Sets | Dur (s) | Avg Dmg/Set | Foe Health | Peak Chain |',
    '|---:|:---:|---:|---:|---:|---:|---:|',
    ...report.nathanProbe.floors.map(
      fl =>
        `| F${fl.floor} | ${fl.won ? 'YES' : 'NO'} | ${fl.matches} | ${fl.durationSec}s | ${fl.avgDmgPerSet} | ${fl.foeMaxHp} | ${fl.biggestChain} |`
    ),
    '',
    `## Pillar 4 — 36 Weapons & 72 Evolution Branches`,
    '',
    '| Weapon | Tier | Power | Evo A Lift | Evo B Lift | A/B Skew | Clear % | Status |',
    '|---|---:|---:|---:|---:|---:|---:|---|',
    ...report.weapons.map(
      w =>
        `| ${w.name} | T${w.rarity} | ${w.powerMult.toFixed(2)}× | ${w.evoLiftA.toFixed(2)}× | ${w.evoLiftB.toFixed(2)}× | ${w.branchSkewRatio.toFixed(2)}× | ${Math.round(w.clearRate * 100)}% | ${w.status} |`
    ),
    '',
    `## Phase-1 Iconic Cross-Unions (${report.unions.length} Evaluated)`,
    '',
    '| Union | Pair | Lift vs Base | Status |',
    '|---|---|---:|---|',
    ...report.unions.map(u => `| ${u.name} | ${u.parentA} + ${u.parentB} | ${u.unionLift.toFixed(2)}× | ${u.status} |`),
    '',
    `## Flagged Relics (${report.relics.filter(r => r.status !== 'OK').length} / ${report.relics.length})`,
    '',
    '| Relic | Tier | Syn Lift | Neutral Lift | Dmg Lift | Triggers | Status |',
    '|---|---:|---:|---:|---:|---:|---|',
    ...report.relics
      .filter(r => r.status !== 'OK')
      .map(
        r =>
          `| ${r.name} (\`${r.id}\`) | T${r.rarity} | ${r.compositeLift.toFixed(2)}× | ${r.neutralCompositeLift.toFixed(2)}× | ${r.dmgLift.toFixed(2)}× | ${r.triggerCount} | ${r.status} |`
      ),
    '',
    `## Red-Team Combo Checks & Evolutionary Combo Hunter (${report.runawaySearch.trialsRun} trials · ${report.runawaySearch.violations.length} findings)`,
    '',
    '| Combo | Clear % | Boss Matches | Max Chain DMG | Avg Floor | Verdict |',
    '|---|---:|---:|---:|---:|---|',
    ...report.redTeam.map(
      rt =>
        `| ${rt.label} | ${Math.round(rt.clearRate * 100)}% | ${rt.avgBossMatches.toFixed(1)} | ${rt.maxChainDamage} | ${rt.avgFloor8Reached.toFixed(1)} | ${rt.violation ?? 'OK'} |`
    ),
    ''
  );

  return lines.join('\n');
};
