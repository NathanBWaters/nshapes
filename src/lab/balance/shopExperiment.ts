/**
 * What every item is worth, from climbs that buy at random and never stop when they lose.
 *
 * Who got which item was chance, so this is a randomised trial of all of them at once. (Climbs of a good shopper cannot
 * tell: the strong items and the good shoppers go together.) One ridge regression explains the logarithm of power
 * (`power.ts`) by the floor, the hero and everything carried in. Each item gets two numbers: what it adds, and how much
 * more it adds when the rest of the build shares its traits.
 */
import { LAB_BIG_BRAIN_CHALLENGES, LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP } from '../catalog';
import { LAB_CRAFT_BULLETS, labWeaponBullets, LAB_RELIC_BULLETS } from '../itemBullets';
import type { LabBulletIcon, LabBullets } from '../types';
import { overlapOf, type WorthTable } from './itemWorth';
import type { CharacterName } from '@/types';
import { choleskySolver, mean, quantile, stdDev } from './stats';

export interface TrialFight {
  climb: number;
  hero: CharacterName;
  floor: number;
  power: number;
  /** `weapon:x`, `evo:x:A`, `relic:y`, `craft:z`; a second copy is there twice. */
  gear: readonly string[];
}

export type ItemVerdict = 'auto-buy' | 'runaway' | 'dead' | 'hurts' | 'pays elsewhere' | 'asks for a feat' | 'needs a build' | 'fine' | 'unsure';

export interface ItemWorth {
  ref: string;
  name: string;
  rarity: number;
  price: number;
  /** The card has a red line. */
  hasPrice: boolean;
  /** Fights it was carried into. */
  fights: number;
  /** What one copy does to power: 0.1 is +10%. In a build that shares its traits, and in one that does not. */
  fit: number;
  off: number;
  /** One standard error of each. */
  fitErr: number;
  offErr: number;
  /** Shares of the build that count as wrong and right (`overlapOf`). */
  offAt: number;
  fitAt: number;
  verdict: ItemVerdict;
}

const wordsOf = (ref: string): LabBullets | undefined => {
  const [kind, id, branch] = ref.split(':');
  if (kind === 'relic') return LAB_RELIC_BULLETS[id];
  if (kind === 'craft') return LAB_CRAFT_BULLETS[id];
  return labWeaponBullets(id, kind === 'evo', branch === 'B' ? 'B' : 'A');
};

export const WORTH_LIMITS = {
  /**
   * An item is bought without thinking when it does this much more for a build it has nothing to do with than a typical
   * item does for the right one. (Not a fixed number: every purchase helps, and has to, because the foes grow.)
   */
  autoBuyLead: 0.05,
  /** One card that adds this much wins the climb by itself. */
  runaway: 0.6,
  /** Less than this where it fits best is nothing. */
  dead: 0.03,
  /** An evolution is the big moment of a weapon: under this it is a letdown. */
  weakEvolution: 0.08,
} as const;

/** Hearts, coins, Rolls and Luck are worth something that the health of a foe does not show. */
const ELSEWHERE = new Set<LabBulletIcon>(['vitality', 'shields', 'coins', 'roll', 'luck', 'chest', 'lock']);
const paysElsewhere = (ref: string): boolean => wordsOf(ref)?.good.every(g => ELSEWHERE.has(g.icon)) ?? false;

/** Cards that pay for Sets made in a certain order. The simulated player never aims for one, so it cannot judge them. */
const FEATS: ReadonlySet<string> = new Set(LAB_BIG_BRAIN_CHALLENGES.map(c => `relic:${c.relicId}`));

const verdictOf = (w: Omit<ItemWorth, 'verdict'>, typical: number): ItemVerdict => {
  if (w.fights < 60) return 'unsure';
  if (w.fit - 1.64 * w.fitErr > WORTH_LIMITS.runaway) return 'runaway';
  if (paysElsewhere(w.ref) && w.fit < typical) return 'pays elsewhere';
  if (FEATS.has(w.ref) && w.fit < typical) return 'asks for a feat';
  if (w.fit + 1.64 * w.fitErr < 0) return 'hurts';
  if (w.fit + 1.64 * w.fitErr < WORTH_LIMITS.dead + 0.02) return 'dead';
  if (w.off - 1.64 * w.offErr > typical + WORTH_LIMITS.autoBuyLead) return 'auto-buy';
  if (w.off < WORTH_LIMITS.dead && w.fit - w.off > 0.08) return 'needs a build';
  return 'fine';
};

const nameOf = (ref: string): string => {
  const [kind, id, branch] = ref.split(':');
  if (kind === 'relic') return LAB_RELIC_MAP.get(id)?.name ?? id;
  if (kind === 'craft') return `${LAB_SHOP_CRAFT_MAP.get(id)?.name ?? id} (upgrade)`;
  const weapon = LAB_WEAPON_MAP.get(id);
  if (kind === 'evo') return `${(branch === 'B' ? weapon?.evolutionB : weapon?.evolutionA)?.name ?? id} (${weapon?.name ?? id} ${branch})`;
  return weapon?.name ?? id;
};

export const measureItems = (fights: readonly TrialFight[], ridge = 4): ItemWorth[] => {
  const counts = new Map<string, number>();
  for (const f of fights) for (const ref of new Set(f.gear)) counts.set(ref, (counts.get(ref) ?? 0) + 1);
  const refs = [...counts.keys()].filter(ref => (counts.get(ref) ?? 0) >= 20).sort();
  const refAt = new Map(refs.map((ref, i) => [ref, i]));
  const cells = new Map<string, number>();
  for (const f of fights) {
    const key = `${f.hero}|${f.floor}`;
    if (!cells.has(key)) cells.set(key, cells.size);
  }

  const overlaps: number[][] = refs.map(() => []);
  const seen = fights.map(f => {
    const has = new Map<number, { copies: number; overlap: number }>();
    for (const ref of f.gear) {
      const i = refAt.get(ref);
      if (i === undefined) continue;
      const known = has.get(i);
      if (known) known.copies += 1;
      else {
        const o = overlapOf(ref, f.gear, f.hero);
        has.set(i, { copies: 1, overlap: o });
        overlaps[i].push(o);
      }
    }
    return has;
  });
  const typical = overlaps.map(o => ({ off: quantile(o, 0.15), mid: quantile(o, 0.5), fit: quantile(o, 0.85) }));

  // Columns: one per hero and floor, then for each item what it adds and how much more it adds where it fits.
  const base = cells.size;
  const width = base + refs.length * 2;
  const gram = Array.from({ length: width }, () => new Float64Array(width));
  const target = new Float64Array(width);
  const rows = fights.map((f, r) => {
    const row: [number, number][] = [[cells.get(`${f.hero}|${f.floor}`)!, 1]];
    for (const [i, { copies, overlap: o }] of seen[r]) {
      row.push([base + i * 2, copies], [base + i * 2 + 1, copies * (o - typical[i].mid)]);
    }
    const y = Math.log(f.power);
    for (const [i, x] of row) {
      target[i] += x * y;
      for (const [j, z] of row) gram[i][j] += x * z;
    }
    return { row, y, climb: f.climb };
  });
  for (let i = 0; i < width; i++) gram[i][i] += i < base ? 1e-6 : (i - base) % 2 === 0 ? ridge : ridge / 4;
  const solve = choleskySolver(gram);
  const beta = solve(target);

  // Floors of one climb are not independent: errors are added up per climb before they are squared.
  const byClimb = new Map<number, Map<number, number>>();
  for (const { row, y, climb } of rows) {
    const error = y - row.reduce((sum, [i, x]) => sum + x * beta[i], 0);
    let score = byClimb.get(climb);
    if (!score) byClimb.set(climb, (score = new Map()));
    for (const [i, x] of row) score.set(i, (score.get(i) ?? 0) + x * error);
  }
  const errorOf = (parts: readonly [number, number][]): number => {
    const v = new Float64Array(width);
    for (const [i, x] of parts) v[i] = x;
    const lens = solve(v);
    let sum = 0;
    for (const score of byClimb.values()) {
      let dot = 0;
      for (const [i, s] of score) dot += lens[i] * s;
      sum += dot * dot;
    }
    return Math.sqrt(sum);
  };

  const measured = refs.map((ref, i) => {
    const add = base + i * 2;
    const at = (o: number) => {
      const parts: [number, number][] = [[add, 1], [add + 1, o - typical[i].mid]];
      const log = parts.reduce((sum, [k, x]) => sum + x * beta[k], 0);
      return { worth: Math.exp(log) - 1, err: Math.exp(log) * errorOf(parts) };
    };
    const fit = at(typical[i].fit);
    const off = at(typical[i].off);
    const [kind, id] = ref.split(':');
    const def = kind === 'relic' ? LAB_RELIC_MAP.get(id) : kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(id) : LAB_WEAPON_MAP.get(id);
    return {
      ref,
      name: nameOf(ref),
      rarity: def?.rarity ?? 1,
      price: kind === 'evo' ? 0 : def?.price ?? 0,
      hasPrice: Boolean(wordsOf(ref)?.bad),
      fights: counts.get(ref) ?? 0,
      fit: fit.worth,
      off: off.worth,
      fitErr: fit.err,
      offErr: off.err,
      offAt: typical[i].off,
      fitAt: typical[i].fit,
    };
  });
  const usual = typicalFit(measured);
  return measured.map(w => ({ ...w, verdict: verdictOf(w, usual) }));
};

/** What a typical weapon or item does for the build it suits. */
const typicalFit = (items: readonly Omit<ItemWorth, 'verdict'>[]): number =>
  quantile(items.filter(i => /^(weapon|relic):/.test(i.ref) && i.fights >= 60).map(i => i.fit), 0.5) || 0;

/** One climb with the weapon as it is, and the same climb with each of its evolutions: the logarithm of power. */
export interface EvoTrial {
  weapon: string;
  base: number;
  A: number;
  B: number;
}

/**
 * Evolutions, measured the sharp way: the same mountain and nothing bought, evolved and not. The trial above is too
 * noisy for them: it called evolutions harmful that add 20% here.
 */
export const withEvolutions = (items: readonly ItemWorth[], trials: readonly EvoTrial[]): ItemWorth[] => {
  if (trials.length === 0) return [...items];
  const byWeapon = new Map<string, EvoTrial[]>();
  for (const t of trials) byWeapon.set(t.weapon, [...(byWeapon.get(t.weapon) ?? []), t]);
  return items.map(item => {
    const [kind, weapon, branch] = item.ref.split(':');
    const mine = kind === 'evo' ? byWeapon.get(weapon) : undefined;
    if (!mine || mine.length < 10) return item;
    const gains = mine.map(t => t[branch as 'A' | 'B'] - t.base);
    const worth = Math.exp(mean(gains)) - 1;
    const err = ((1 + worth) * stdDev(gains)) / Math.sqrt(gains.length);
    const verdict: ItemVerdict =
      worth + 1.64 * err < 0 ? 'hurts' : worth + 1.64 * err < WORTH_LIMITS.weakEvolution ? 'dead' : worth - 1.64 * err > WORTH_LIMITS.runaway ? 'runaway' : 'fine';
    return { ...item, off: worth, fit: worth, offErr: err, fitErr: err, fights: mine.length, verdict };
  });
};

/** What a shopper who has seen this table knows. */
export const worthTable = (items: readonly ItemWorth[]): WorthTable =>
  Object.fromEntries(
    items.map(i => [i.ref, { off: Math.log(Math.max(0.05, 1 + i.off)), fit: Math.log(Math.max(0.05, 1 + i.fit)), offAt: i.offAt, fitAt: i.fitAt }])
  );
