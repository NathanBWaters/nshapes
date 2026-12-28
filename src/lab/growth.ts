/**
 * What a climb is growing: the numbers a build is made of. Read in two places, always in the same words:
 * under the big number, as a Set raises them, and in the Shop, for the whole floor.
 */
import type { IconName } from '@/components/Icon';
import { LAB_ATTR_MAP } from './catalog';
import type { LabLiveStats } from './engine';
import type { LabAttrId, LabFightState, LabGain, LabGrowth, LabGrowthId, LabRunState } from './types';

interface Grows {
  id: LabGrowthId;
  /** The words of the item bullets (`itemBullets.ts`). */
  label: string;
  /** Its picture and colour. */
  look: LabAttrId;
  icon?: IconName;
  unit: '%' | '';
  /** What items have added to it for good. Read on every step of a chain, so it stays cheap. */
  kept: (run: LabRunState) => number;
  /** And what they have added for this floor only. */
  floor?: (fight: LabFightState) => number;
  /** What it stands at, everything you own included. */
  live: (stats: LabLiveStats, run: LabRunState) => number;
  /** A count of Sets: only worth telling when something you own feeds on it. */
  onlyIfUsed?: true;
}

export const LAB_GROWS: readonly Grows[] = [
  { id: 'crit', label: 'Crit', look: 'crit', unit: '%', kept: r => r.attrs.bonusCritPct ?? 0, floor: f => f.tempCritBonusPct, live: s => s.critPct },
  { id: 'crit_damage', label: 'Crit damage', look: 'crit', unit: '%', kept: r => r.attrs.bonusCritMultPct ?? 0, live: s => s.critMult * 100 },
  { id: 'holo', label: 'Holo', look: 'holo', unit: '%', kept: r => r.attrs.bonusHoloPct, live: s => s.holoPct },
  { id: 'blast', label: 'Blast', look: 'blast', unit: '%', kept: r => r.attrs.bonusBlastPct, floor: f => f.tempBlastBonusPct, live: s => s.blastPct },
  { id: 'fire', label: 'Fire', look: 'fire', unit: '%', kept: r => r.attrs.bonusFirePct, floor: f => f.tempFireBonusPct, live: s => s.firePct },
  { id: 'laser', label: 'Laser', look: 'laser', unit: '%', kept: r => r.attrs.bonusLaserPct, floor: f => f.tempLaserBonusPct, live: s => s.laserPct },
  { id: 'ricochet', label: 'Bounce', look: 'ricochet', unit: '%', kept: r => r.attrs.bonusRicochetPct, floor: f => f.tempRicochetBonusPct, live: s => s.ricochetPct },
  { id: 'echo', label: 'Echo', look: 'echo', unit: '%', kept: r => r.attrs.bonusEchoPct + (r.attrs.smeltersEchoPct ?? 0) + (r.axolotlEchoBonus ?? 0), floor: f => f.tempEchoBonusPct, live: s => s.echoPct },
  { id: 'damage', label: 'Damage', look: 'slot_power', icon: 'lorc/fist', unit: '', kept: r => (r.attrs.bonusBaseDmg ?? 0) + (r.attrs.snowballDmg ?? 0), live: s => s.bonusBaseDmg + s.snowballDmg },
  { id: 'effects', label: 'Bonus damage', look: 'blast', unit: '%', kept: r => (r.attrs.bonusChainPct ?? 0) + (r.attrs.bonusMatchDmgPct ?? 0), live: (_, r) => (r.attrs.bonusChainPct ?? 0) + (r.attrs.bonusMatchDmgPct ?? 0) },
  { id: 'luck', label: 'Luck', look: 'luck', unit: '', kept: r => r.attrs.luck, live: s => s.luck },
  { id: 'coins_a_set', label: 'Coins a Set', look: 'coins', unit: '', kept: r => r.attrs.bonusCoinPerMatch ?? 0, live: (_, r) => r.attrs.bonusCoinPerMatch ?? 0 },
  { id: 'bolts', label: 'Bolt damage', look: 'bolts', unit: '', kept: r => r.attrs.boltCharge, live: s => s.boltCharge },
  { id: 'hearts', label: 'Max hearts', look: 'vitality', unit: '', kept: r => r.maxHearts, live: s => s.maxHearts },
  // Told for a whole floor only: on a single Set they would be there every time.
  { id: 'spots', label: 'Spot damage', look: 'slot_power', unit: '', kept: () => 0, live: s => s.slotPowerTotal },
  { id: 'rainbows', label: 'Rainbow Sets', look: 'rainbow', unit: '', kept: () => 0, live: s => s.rainbowCount, onlyIfUsed: true },
  { id: 'uniques', label: 'Nothing the same', look: 'prism', unit: '', kept: () => 0, live: s => s.uniqueCount, onlyIfUsed: true },
  { id: 'clones', label: 'Identical Sets', look: 'clones', unit: '', kept: () => 0, live: s => s.cloneCount, onlyIfUsed: true },
];

const GROWS = Object.fromEntries(LAB_GROWS.map(g => [g.id, g])) as Record<LabGrowthId, Grows>;

export const growthLook = (id: LabGrowthId) => {
  const { label, look, unit, icon } = GROWS[id];
  const attr = LAB_ATTR_MAP[look];
  return { label, unit, icon: icon ?? attr.icon, color: attr.color, bg: attr.bg };
};

export const raisedNow = (run: LabRunState, fight: LabFightState): number[] => LAB_GROWS.map(g => g.kept(run) + (g.floor?.(fight) ?? 0));

/** What went up between two readings. A price paid on the way (one heart less) is not growth. */
export const gainsBetween = (before: readonly number[], after: readonly number[]): LabGain[] =>
  LAB_GROWS.flatMap((g, i) => { const amount = Math.round(after[i] - before[i]); return amount > 0 ? [{ id: g.id, amount }] : []; });

export const addGains = (to: readonly LabGain[] | undefined, more: readonly LabGain[]): LabGain[] => {
  const sum = (to ?? []).map(g => ({ ...g }));
  for (const m of more) { const had = sum.find(g => g.id === m.id); if (had) had.amount += m.amount; else sum.push({ ...m }); }
  return sum;
};

/** Two readings of the whole build, floor start and floor end, the biggest step forward first. */
export const growthBetween = (before: LabLiveStats, runBefore: LabRunState, after: LabLiveStats, runAfter: LabRunState, uses: (attr: LabAttrId) => boolean): LabGrowth[] =>
  LAB_GROWS
    .filter(g => !g.onlyIfUsed || uses(g.look))
    .map(g => ({ id: g.id, from: Math.round(g.live(before, runBefore)), to: Math.round(g.live(after, runAfter)) }))
    .filter(g => g.to > g.from)
    .sort((a, b) => (b.to - b.from) / Math.max(10, b.from) - (a.to - a.from) / Math.max(10, a.from));
