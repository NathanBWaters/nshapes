/**
 * What a climb is growing: the numbers a build is made of. Read in two places, always in the same words:
 * under the big number, as a Set raises them, and in the Shop, for the whole floor.
 */
import type { IconName } from '@/components/Icon';
import { LAB_ATTR_MAP } from './catalog';
import type { LabLiveStats } from './engine';
import type { LabAttrId, LabFightState, LabGain, LabGrowth, LabGrowthId, LabRunState } from './types';
import { atLv, clampWeaponLevel, WEAPON_UPGRADES } from './weaponUpgrades';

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
  /** You get it and use it up, so it is told under the number and never in the Shop. */
  instant?: true;
}

/**
 * Snowball `:B` (Avalanche) hits for `evoBHitMult` × its grown damage (engine `snowHitMult`), so the told growth matches
 * the hit. Kept local (no engine import) because engine.ts imports this file.
 */
const snowballHitMult = (run: LabRunState): number => {
  if (run.evolvedBranches?.snowball !== 'B') return 1;
  const fromMap = run.weaponLevels?.snowball;
  const slot = run.weaponSlots?.find(s => s.id === 'snowball');
  const lv =
    fromMap !== undefined || slot?.level !== undefined
      ? clampWeaponLevel(Math.max(fromMap ?? 1, slot?.level ?? 1))
      : clampWeaponLevel(Math.max(1, run.weapons.filter(id => id === 'snowball').length));
  return atLv(WEAPON_UPGRADES.snowball.evoBHitMult, lv);
};

export const LAB_GROWS: readonly Grows[] = [
  { id: 'crit', label: 'Crit', look: 'crit', unit: '%', kept: r => r.attrs.bonusCritPct ?? 0, floor: f => f.tempCritBonusPct, live: s => s.critPct },
  { id: 'crit_damage', label: 'Crit damage', look: 'crit', unit: '%', kept: r => r.attrs.bonusCritMultPct ?? 0, live: s => s.critMult * 100 },
  { id: 'holo', label: 'Holo', look: 'holo', unit: '%', kept: r => r.attrs.bonusHoloPct, live: s => s.holoPct },
  { id: 'blast', label: 'Blast', look: 'blast', unit: '%', kept: r => r.attrs.bonusBlastPct, floor: f => f.tempBlastBonusPct, live: s => s.blastPct },
  { id: 'blast_damage', label: 'Blast damage', look: 'blast', unit: '%', kept: r => r.attrs.bonusBlastDmgPct ?? 0, live: s => s.blastDamageMult * 100 },
  { id: 'fire', label: 'Fire', look: 'fire', unit: '%', kept: r => r.attrs.bonusFirePct, floor: f => f.tempFireBonusPct, live: s => s.firePct },
  { id: 'laser', label: 'Laser', look: 'laser', unit: '%', kept: r => r.attrs.bonusLaserPct, floor: f => f.tempLaserBonusPct, live: s => s.laserPct },
  { id: 'ricochet', label: 'Bounce', look: 'ricochet', unit: '%', kept: r => r.attrs.bonusRicochetPct, floor: f => f.tempRicochetBonusPct, live: s => s.ricochetPct },
  { id: 'bounce_damage', label: 'Bounce damage', look: 'ricochet', unit: '%', kept: r => r.attrs.bonusRicochetDmgPct ?? 0, live: s => s.bounceDamageMult * 100 },
  { id: 'echo', label: 'Echo', look: 'echo', unit: '%', kept: r => r.attrs.bonusEchoPct + (r.attrs.smeltersEchoPct ?? 0) + (r.attrs.chainReactionEchoPct ?? 0) + (r.axolotlEchoBonus ?? 0), floor: f => f.tempEchoBonusPct, live: s => s.echoPct },
  { id: 'damage', label: 'Damage', look: 'slot_power', icon: 'lorc/fist', unit: '', kept: r => (r.attrs.bonusBaseDmg ?? 0) + Math.round((r.attrs.snowballDmg ?? 0) * snowballHitMult(r)) + (r.attrs.frostbiteShivDmg ?? 0), live: (s, r) => s.bonusBaseDmg + Math.round(s.snowballDmg * snowballHitMult(r)) + s.frostbiteShivDmg },
  { id: 'effects', label: 'Bonus damage', look: 'blast', unit: '%', kept: r => (r.attrs.bonusChainPct ?? 0) + (r.attrs.bonusMatchDmgPct ?? 0), live: (_, r) => (r.attrs.bonusChainPct ?? 0) + (r.attrs.bonusMatchDmgPct ?? 0) },
  { id: 'luck', label: 'Luck', look: 'luck', unit: '', kept: r => r.attrs.luck, live: s => s.luck },
  { id: 'coins_a_set', label: 'Coins a Match', look: 'coins', unit: '', kept: r => r.attrs.bonusCoinPerMatch ?? 0, live: (_, r) => r.attrs.bonusCoinPerMatch ?? 0 },
  { id: 'bolts', label: 'Bolt damage', look: 'bolts', unit: '', kept: r => r.attrs.boltCharge, live: s => s.boltCharge },
  { id: 'hearts', label: 'Max hearts', look: 'vitality', unit: '', kept: r => r.maxHearts, live: s => s.maxHearts },
  { id: 'heal', label: 'Hearts', look: 'vitality', icon: 'lorc/heart-inside', unit: '', kept: r => r.hearts, live: () => 0, instant: true },
  { id: 'shield', label: 'Shields', look: 'shields', unit: '', kept: () => 0, floor: f => f.shields, live: () => 0, instant: true },
  { id: 'seconds', label: 'Seconds', look: 'coins', icon: 'lorc/hourglass', unit: '', kept: () => 0, floor: f => f.timeLeftMs / 1000, live: () => 0, instant: true },
  { id: 'hint', label: 'Hints', look: 'luck', icon: 'lorc/light-bulb', unit: '', kept: r => r.hints, live: () => 0, instant: true },
  // Told for a whole floor only: on a single Set they would be there every time.
  { id: 'spots', label: 'Spot damage', look: 'slot_power', unit: '', kept: () => 0, live: s => s.slotPowerTotal },
  { id: 'rainbows', label: 'Rainbow Matches', look: 'rainbow', unit: '', kept: () => 0, live: s => s.rainbowCount, onlyIfUsed: true },
  { id: 'uniques', label: 'Nothing the same', look: 'prism', unit: '', kept: () => 0, live: s => s.uniqueCount, onlyIfUsed: true },
  { id: 'clones', label: 'Identical Matches', look: 'clones', unit: '', kept: () => 0, live: s => s.cloneCount, onlyIfUsed: true },
];

const GROWS = Object.fromEntries(LAB_GROWS.map(g => [g.id, g])) as Record<LabGrowthId, Grows>;

export const growthLook = (id: LabGrowthId) => {
  const { label, look, unit, icon } = GROWS[id];
  const attr = LAB_ATTR_MAP[look];
  return { label, unit, icon: icon ?? attr.icon, color: attr.color, bg: attr.bg };
};

/** A raise in words: "+30% Echo", "+1 Heart". */
export const gainWords = ({ id, amount }: LabGain): string => {
  const { label, unit } = GROWS[id];
  return `+${amount.toLocaleString('en-US')}${unit} ${amount === 1 && /(hearts|shields|seconds|hints)$/i.test(label) ? label.slice(0, -1) : label}`;
};
/** The same without the word, for the small tag of a seat. */
export const gainShort = ({ id, amount }: LabGain): string => `+${amount.toLocaleString('en-US')}${GROWS[id].unit}${{ heal: '♥', hearts: '♥', seconds: 's' }[id as string] ?? ''}`;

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
    .filter(g => !g.instant && (!g.onlyIfUsed || uses(g.look)))
    .map(g => ({ id: g.id, from: Math.round(g.live(before, runBefore)), to: Math.round(g.live(after, runAfter)) }))
    .filter(g => g.to > g.from)
    .sort((a, b) => (b.to - b.from) / Math.max(10, b.from) - (a.to - a.from) / Math.max(10, a.from));
