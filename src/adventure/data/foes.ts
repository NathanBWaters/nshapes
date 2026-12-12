/** Turns a level's foe definition into the enemy to fight and how it is shown. */
import { createEnemy, isEnemyRegistered, resolveEnemyRegistryName } from '@/utils/enemyFactory';
import { createDummyEnemy } from '@/utils/enemyEffects';
import { resolveAlienSlug } from '@/utils/alienRoster';
import { createHydraHead, type HydraHeadPhase } from '@/utils/enemies/tier4/theHydra';
import type { EnemyInstance } from '@/types/enemy';
import type { IconName } from '@/components/Icon';
import type { FoeDef, LevelDef } from '../types';

export interface Foe {
  foe: EnemyInstance;
  name: string;
  icon: IconName;
  /** Canonical kebab-case alien manifest slug matching `docs/alien-roster-manifest.json` */
  alienSlug?: string;
  /** A sparring foe has no enemy behind it: it just soaks up damage */
  sparring: boolean;
}

const HYDRA_PHASE_KEY: Record<string, HydraHeadPhase> = {
  'The Hydra#1': 1,
  'The Hydra#2': 2,
  'The Hydra#3': 3,
  'Nebula Tri-Hydra#1': 1,
  'Nebula Tri-Hydra#2': 2,
  'Nebula Tri-Hydra#3': 3,
};

const isHydraEnemyKey = (key?: string): boolean =>
  !key ||
  key === 'The Hydra' ||
  key === 'Nebula Tri-Hydra' ||
  key === 'nebula-tri-hydra' ||
  key in HYDRA_PHASE_KEY;

/** A fresh foe instance (enemies carry their own timers, so never share one between fights). */
export const createFoe = (def: FoeDef, rng?: () => number): Foe => {
  const hydraPhase = def.hydraPhase ?? (def.enemy ? HYDRA_PHASE_KEY[def.enemy] : undefined);
  if (hydraPhase !== undefined && isHydraEnemyKey(def.enemy)) {
    const foe = createHydraHead(hydraPhase);
    const name = def.name ?? foe.name;
    const alienSlug = def.alienSlug ?? foe.alienSlug ?? 'nebula-tri-hydra';
    return { foe, name, icon: def.icon ?? foe.icon, alienSlug, sparring: false };
  }
  if (def.enemy && isEnemyRegistered(def.enemy)) {
    const foe = createEnemy(def.enemy, rng);
    const name = def.name ?? foe.name;
    const alienSlug = def.alienSlug ?? foe.alienSlug ?? resolveAlienSlug(name) ?? resolveAlienSlug(def.enemy);
    return { foe, name, icon: def.icon ?? foe.icon, alienSlug, sparring: false };
  }
  const name = def.name ?? 'Sparring Foe';
  const alienSlug = def.alienSlug ?? resolveAlienSlug(name) ?? resolveAlienSlug(def.enemy);
  const dummy = createDummyEnemy();
  const foe: EnemyInstance = alienSlug ? { ...dummy, alienSlug } : dummy;
  return { foe, name, icon: def.icon ?? 'lorc/crossed-swords', alienSlug, sparring: true };
};

export interface FoeDisplay {
  name: string;
  icon: IconName;
  /** Canonical kebab-case alien manifest slug matching `docs/alien-roster-manifest.json` */
  alienSlug?: string;
  /** What the foe does (empty for sparring foes) */
  ability: string | null;
  tier: number;
}

const cache = new Map<string, FoeDisplay>();
const METADATA_RNG = (): number => 0;

export const foeDisplay = (def: FoeDef): FoeDisplay => {
  const canonicalEnemy = def.enemy ? resolveEnemyRegistryName(def.enemy) : '';
  const key = `${canonicalEnemy}|${def.hydraPhase ?? ''}|${def.name ?? ''}|${def.alienSlug ?? ''}|${def.icon ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { foe, name, icon, alienSlug, sparring } = createFoe(def, METADATA_RNG);
  const out: FoeDisplay = {
    name,
    icon,
    ...(alienSlug ? { alienSlug } : {}),
    ability: sparring ? null : foe.description,
    tier: sparring ? 1 : foe.tier,
  };
  cache.set(key, out);
  return out;
};

/** The foe shown on the map node (the last / boss foe). */
export const levelFoe = (level: LevelDef): FoeDisplay => foeDisplay(level.foes[level.foes.length - 1]);

/** What the last real enemy of a level asks of the player, if the level has one. */
export const levelDefeatCondition = (level: LevelDef): string | null => {
  const def = [...level.foes].reverse().find(f => !createFoe(f, METADATA_RNG).sparring);
  return def ? createFoe(def, METADATA_RNG).foe.defeatConditionText : null;
};
