/**
 * Permanent Camp Workshop upgrades — Mechanic Upgrades (stats) and loadout-size
 * items (Charm Belt, Evolution Lab: they change nothing in
 * PlayerStats; the engine reads `save.upgrades[id]`). Weapon tuning lives in
 * data/weaponStats.ts. Which of them a player may buy is decided in progress.ts.
 */
import type { WeaponRarity } from '@/types';
import type { UpgradeDef } from '../types';

export const UPGRADES: UpgradeDef[] = [
  {
    id: 'heavy_hitter',
    name: 'Heavy Hitter',
    icon: 'lorc/fist',
    description: t => `+${t * 2} base damage on every match`,
    costs: [400, 1200, 3200],
    apply: s => s,
    bonusDamage: t => t * 2,
    mechanic: 'set_rule',
  },
  {
    id: 'tough_hide',
    name: 'Tough Hide',
    icon: 'lorc/shining-heart',
    description: t => `+${t} max heart${t === 1 ? '' : 's'} in every fight`,
    costs: [300, 900, 2600],
    apply: (s, t) => ({ ...s, maxHealth: s.maxHealth + t, health: s.health + t }),
    mechanic: 'hearts',
  },
  {
    id: 'lucky_purse',
    name: 'Lucky Purse',
    icon: 'lorc/crown-coin',
    description: t => `+${t * 10}% coins from fights, stage clears, challenges & bounties`,
    costs: [200, 500, 1100, 2200, 3600],
    apply: s => s,
    coinBonusPercent: t => t * 10,
    mechanic: 'coins',
  },
  {
    id: 'hourglass',
    name: 'Hourglass',
    icon: 'lorc/hourglass',
    description: t => `+${t * 8}s on timed levels`,
    costs: [600, 1600, 3800],
    apply: (s, t, ctx) => (ctx.timed ? { ...s, startingTime: s.startingTime + t * 8 } : s),
    mechanic: 'timer',
  },
  {
    id: 'sharp_eyes',
    name: 'Sharp Eyes',
    icon: 'lorc/light-bulb',
    description: t => `+${t} starting hint${t === 1 ? '' : 's'}`,
    costs: [600, 1600, 3600],
    apply: (s, t) => ({ ...s, hints: s.hints + t, maxHints: s.maxHints + t }),
    mechanic: 'hints',
  },

  // ── Loadout size: nothing to stats; the engine and Camp read save.upgrades[id] ──
  {
    id: 'charm_belt',
    name: 'Weapon Belt',
    icon: 'lorc/belt-buckles',
    description: () => '+1 extra weapon slot (up to 6 total)',
    costs: [4800],
    apply: s => s,
    mechanic: 'charm_slots',
  },
  {
    id: 'evolution_lab',
    name: 'Evolution Lab',
    icon: 'lorc/fizzing-flask',
    description: t =>
      t <= 1
        ? 'Power-ups need 1 fewer step (min 2); One-Shots recharge 20% faster & 1 step sooner'
        : t === 2
          ? 'Power-ups need 2 fewer steps (min 1); One-Shots recharge 35% faster & 2 steps sooner'
          : 'Power-ups need 3 fewer steps (min 1); One-Shots recharge 50% faster & 2 steps sooner',
    costs: [1500, 3500, 7000],
    apply: s => s,
    mechanic: 'evolutions',
  },
];

export const getUpgrade = (id: string): UpgradeDef => {
  const u = UPGRADES.find(x => x.id === id);
  if (!u) throw new Error(`Unknown upgrade ${id}`);
  return u;
};

// ─── Old Workshop weapon levels ─────────────────────────────────────────────

/**
 * What the Workshop used to charge per weapon level, by the weapon's old
 * rarity. Levels are now found in the world only (data/weaponStats.ts); these
 * prices refund what an older save spent (progress.ts migrateWeaponIds).
 */
export const LEGACY_WEAPON_LEVEL_COSTS: Record<WeaponRarity, readonly [number, number, number]> = {
  common: [80, 180, 340],
  rare: [120, 260, 480],
  epic: [180, 380, 680],
  legendary: [250, 520, 900],
};
