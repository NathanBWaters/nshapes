/**
 * Where a fight's rules come from (skill nodes, held weapons, active per-weapon
 * timed evolutions, weapon growth) and how their standing modifiers add up.
 * Pure: shared by the engine and by pre-fight loadout previews.
 */
import type { Weapon } from '@/types';
import type { ScalingPassiveDef, ScalingPassiveId, WeaponBuilds, WeaponEvolutionRuntime } from '../types';
import type { EchoPriorityMode, Modifiers, RefillBiasSpec, Rule, RuleSource } from '../rules/types';
import { getSkillNode, SKILL_NODES } from '../data/skillTrees';
import { getWeaponEvolution } from '../data/evolutions';
import * as passivesData from '../data/passives';
import { getArmoryWeapon, weaponRuleSource } from '../data/armory';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { mergeRefillBias } from './dealer';

/** Safe lookup for selectable late-term Scaling Passives (resolves cleanly before and after `data/passives.ts` exports `getScalingPassive`). */
export const getScalingPassive = (
  id: ScalingPassiveId | string | null | undefined
): ScalingPassiveDef | undefined => {
  if (!id) return undefined;
  const mod = passivesData as {
    getScalingPassive?: (key: ScalingPassiveId) => ScalingPassiveDef | undefined;
    SCALING_PASSIVES?: Readonly<Record<string, ScalingPassiveDef>>;
  };
  if (typeof mod.getScalingPassive === 'function') {
    return mod.getScalingPassive(id as ScalingPassiveId);
  }
  return mod.SCALING_PASSIVES?.[id];
};

/** Canonical deterministic ordering of skill tree nodes (independent of player unlock order). */
const SKILL_NODE_ORDER = new Map<string, number>(SKILL_NODES.map((n, i) => [n.id, i]));

/**
 * Evolved-Weapon timing metadata (zero universal stat-stick chassis).
 */
export const EVOLUTION_CHASSIS = {
  /** Default recharge cooldown (ms) after an evolution expires before charging resumes */
  defaultCooldownMs: 3000,
  /** Extra active duration (ms) per Workshop Evolution Lab tier */
  labDurationMsPerTier: 2000,
} as const;

export { getSkillNode, getWeaponEvolution };

/** Currently active per-weapon timed evolution trackers. */
export const activeWeaponEvolutions = (
  evos: readonly WeaponEvolutionRuntime[]
): WeaponEvolutionRuntime[] => evos.filter(e => e.phase === 'active');

/**
 * Effective weapon ID at belt slot `index`.
 * Understudy copies its immediate left neighbor (when present and not another Understudy).
 */
export const effectiveWeaponIdAt = (weapons: readonly Weapon[], index: number): string => {
  const w = weapons[index];
  if (!w) return '';
  if (w.id === UNDERSTUDY_ID && index > 0) {
    const left = weapons[index - 1];
    if (left && left.id !== UNDERSTUDY_ID) return left.id;
  }
  return w.id;
};

export interface KeyedRule {
  /** Stable for the whole fight: `node:<id>#i`, `w<slot>:<weaponId>#i`, `evo:<evoId>#i` */
  key: string;
  rule: Rule;
}

export interface SourceInputs {
  skillNodes: readonly string[];
  weapons: readonly Weapon[];
  /** Per-weapon evolution trackers (only `phase === 'active'` entries contribute live sources) */
  weaponEvolutions: readonly WeaponEvolutionRuntime[];
  /** Active late-term Scaling Passive ID for this fight (1 active at a time per fighter) */
  scalingPassive?: ScalingPassiveId | null;
  /** Optional inline ScalingPassiveDef override (for unit tests or pre-registry evaluation) */
  scalingPassiveDef?: ScalingPassiveDef | null;
  /** Standing modifiers from weapon growth this fight (data/weaponGrowth.ts) */
  growth?: Modifiers;
  /** Optional current board length (for compact-board Understudy Tight Stage copying both neighbors) */
  boardLength?: number;
  /** Optional Adventure weapon builds (levels & tuning) so Tight Stage matches `understudyOf`/`understudyRightCopies` level resolution */
  weaponBuilds?: WeaponBuilds;
  /** Lab-only override: omit each active Evolution's bespoke rules/modifiers */
  blankEvolutionRules?: boolean;
}

/** Every live rule source with a stable key prefix. */
export const liveSources = (s: SourceInputs): { key: string; source: RuleSource }[] => {
  const out: { key: string; source: RuleSource }[] = [];
  const orderedNodes = [...s.skillNodes].sort(
    (a, b) => (SKILL_NODE_ORDER.get(a) ?? Number.MAX_SAFE_INTEGER) - (SKILL_NODE_ORDER.get(b) ?? Number.MAX_SAFE_INTEGER)
  );
  for (const id of orderedNodes) {
    const n = getSkillNode(id);
    if (n) out.push({ key: `node:${id}`, source: n });
  }

  const spDef = s.scalingPassiveDef ?? getScalingPassive(s.scalingPassive);
  if (spDef && (spDef.rules?.length || (spDef.modifiers && Object.keys(spDef.modifiers).length > 0))) {
    out.push({ key: `scaling_passive:${spDef.id}`, source: spDef });
  }

  const activeEvoDefs = !s.blankEvolutionRules
    ? s.weaponEvolutions
        .filter(e => e.phase === 'active')
        .map(e => ({ evoId: e.evoId, def: getWeaponEvolution(e.evoId) }))
        .filter((x): x is { evoId: string; def: NonNullable<ReturnType<typeof getWeaponEvolution>> } => Boolean(x.def))
    : [];

  const compactCopyBoth =
    (s.boardLength ?? 12) < 12 &&
    activeEvoDefs.some(x => Boolean(x.def.source.modifiers?.understudyCopyBothWhenCompact));

  s.weapons.forEach((w, i) => {
    const baseSrc = weaponRuleSource(w);
    const rules = baseSrc.rules;
    const modifiers = baseSrc.modifiers;
    if (rules?.length || (modifiers && Object.keys(modifiers).length > 0)) {
      out.push({
        key: `w${i}:${w.id}`,
        source: {
          ...(rules?.length ? { rules } : {}),
          ...(modifiers && Object.keys(modifiers).length > 0 ? { modifiers } : {}),
        },
      });
    }

    // Understudy Tight Stage: while board < 12, also copy the immediate right neighbor weapon
    // at max(understudy.level, right.level) untuned (matching `understudyOf` & `understudyRightCopies`).
    if (compactCopyBoth && w.id === UNDERSTUDY_ID && i + 1 < s.weapons.length) {
      const right = s.weapons[i + 1];
      if (right && right.id !== UNDERSTUDY_ID) {
        let rightCopy = right;
        if (s.weaponBuilds) {
          const understudyLevel = s.weaponBuilds[UNDERSTUDY_ID]?.level ?? w.level ?? 1;
          const rightLevel = s.weaponBuilds[right.id]?.level ?? right.level ?? 1;
          const level = Math.max(understudyLevel, rightLevel);
          rightCopy = getArmoryWeapon(right.id, { [right.id]: { level, tuning: {} } }) ?? right;
        }
        const rightSrc = weaponRuleSource(rightCopy);
        const rightRules = rightSrc.rules;
        const rightMods = rightSrc.modifiers;
        if (rightRules?.length || (rightMods && Object.keys(rightMods).length > 0)) {
          out.push({
            key: `w${i}:${right.id}:right`,
            source: {
              ...(rightRules?.length ? { rules: rightRules } : {}),
              ...(rightMods && Object.keys(rightMods).length > 0 ? { modifiers: rightMods } : {}),
            },
          });
        }
      }
    }
  });

  for (const { evoId, def } of activeEvoDefs) {
    out.push({ key: `evo:${evoId}`, source: def.source });
  }
  if (s.growth && Object.keys(s.growth).length > 0) out.push({ key: 'growth', source: { modifiers: s.growth } });
  return out;
};

export const liveRules = (s: SourceInputs): KeyedRule[] =>
  liveSources(s).flatMap(({ key, source }) => (source.rules ?? []).map((rule, i) => ({ key: `${key}#${i}`, rule })));

/** All currently active `blastShieldSpec` entries across live sources (supports multiple simultaneous shields). */
export const activeBlastShields = (s: SourceInputs): NonNullable<Modifiers['blastShieldSpec']>[] =>
  liveSources(s)
    .map(x => x.source.modifiers?.blastShieldSpec)
    .filter((b): b is NonNullable<Modifiers['blastShieldSpec']> => Boolean(b));

/** All currently active `interceptBoardWipe` entries across live sources (with their owning source key). */
export const activeWipeInterceptors = (
  s: SourceInputs
): { key: string; spec: NonNullable<Modifiers['interceptBoardWipe']> }[] =>
  liveSources(s)
    .filter(x => Boolean(x.source.modifiers?.interceptBoardWipe))
    .map(x => ({ key: x.key, spec: x.source.modifiers!.interceptBoardWipe! }));

/** Values add up, `*Scale` values multiply, lists concatenate, flags OR, structured specs merge cleanly. */
export const combineModifiers = (list: (Modifiers | undefined)[]): Modifiers => {
  const out: Modifiers = {};
  const num = out as Record<string, unknown>;
  for (const m of list) {
    if (!m) continue;
    for (const [k, v] of Object.entries(m)) {
      if (v === undefined) continue;
      if (k === 'otherEvoDurationScale') {
        out.otherEvoDurationScale = (out.otherEvoDurationScale ?? 1) * (v as number);
      } else if (k === 'compoundingMult') {
        out.compoundingMult = (out.compoundingMult ?? 1) * (v as number);
      } else if (k === 'blastMult') {
        out.blastMult = (out.blastMult ?? 1) * (v as number);
      } else if (k === 'burnMult') {
        out.burnMult = (out.burnMult ?? 1) * (v as number);
      } else if (k === 'echoDamageMult') {
        out.echoDamageMult = (out.echoDamageMult ?? 1) * (v as number);
      } else if (k === 'setMultPerScale') {
        out.setMultPerScale = [
          ...(out.setMultPerScale ?? []),
          ...(v as NonNullable<Modifiers['setMultPerScale']>),
        ];
      } else if (k === 'evoDamage') {
        out.evoDamage = [
          ...(out.evoDamage ?? []),
          ...(v as NonNullable<Modifiers['evoDamage']>),
        ];
      } else if (k === 'evoMultiplier') {
        out.evoMultiplier = [
          ...(out.evoMultiplier ?? []),
          ...(v as NonNullable<Modifiers['evoMultiplier']>),
        ];
      } else if (k === 'earlySetMultPenalty') {
        const cur = out.earlySetMultPenalty;
        const inc = v as NonNullable<Modifiers['earlySetMultPenalty']>;
        out.earlySetMultPenalty = cur
          ? { untilSet: Math.max(cur.untilSet, inc.untilSet), mult: cur.mult * inc.mult }
          : { ...inc };
      } else if (k === 'rallyEveryN') {
        const val = v as number;
        out.rallyEveryN = out.rallyEveryN !== undefined ? Math.min(out.rallyEveryN, val) : val;
      } else if (k === 'glassWindowMs') {
        const val = v as number;
        out.glassWindowMs = out.glassWindowMs !== undefined ? Math.max(out.glassWindowMs, val) : val;
      } else if (k === 'snowballMax') {
        const val = v as number;
        out.snowballMax = out.snowballMax !== undefined ? Math.max(out.snowballMax, val) : val;
      } else if (typeof v === 'number') {
        num[k] = ((num[k] as number | undefined) ?? 0) + v;
      } else if (typeof v === 'boolean') {
        num[k] = Boolean(num[k]) || v;
      } else if (k === 'conditionalDamage') {
        out.conditionalDamage = [...(out.conditionalDamage ?? []), ...(v as NonNullable<Modifiers['conditionalDamage']>)];
      } else if (k === 'conditionalMultiplier') {
        out.conditionalMultiplier = [
          ...(out.conditionalMultiplier ?? []),
          ...(v as NonNullable<Modifiers['conditionalMultiplier']>),
        ];
      } else if (k === 'setDamagePerScale') {
        out.setDamagePerScale = [
          ...(out.setDamagePerScale ?? []),
          ...(v as NonNullable<Modifiers['setDamagePerScale']>),
        ];
      } else if (k === 'passiveTuning') {
        const t = { ...(out.passiveTuning ?? {}) };
        for (const [key, d] of Object.entries(v as Record<string, number>)) t[key] = (t[key] ?? 0) + d;
        out.passiveTuning = t;
      } else if (k === 'refillBias') {
        out.refillBias = mergeRefillBias(out.refillBias, v as RefillBiasSpec) ?? undefined;
      } else if (k === 'echoRefillBias') {
        out.echoRefillBias = mergeRefillBias(out.echoRefillBias, v as RefillBiasSpec) ?? undefined;
      } else if (k === 'echoPriority') {
        out.echoPriority = v as EchoPriorityMode;
      } else if (k === 'dullLasers') {
        const cur = out.dullLasers;
        const inc = v as NonNullable<Modifiers['dullLasers']>;
        out.dullLasers = cur
          ? { markCards: cur.markCards || inc.markCards, cardPowerBonus: cur.cardPowerBonus + inc.cardPowerBonus }
          : { ...inc };
      } else if (k === 'blastShieldSpec') {
        out.blastShieldSpec = { ...(v as NonNullable<Modifiers['blastShieldSpec']>) };
      } else if (k === 'interceptBoardWipe') {
        out.interceptBoardWipe = { ...(v as NonNullable<Modifiers['interceptBoardWipe']>) };
      } else if (k === 'ricochetCircleBonus') {
        const cur = out.ricochetCircleBonus;
        const inc = v as NonNullable<Modifiers['ricochetCircleBonus']>;
        out.ricochetCircleBonus = cur
          ? {
              pct: cur.pct + inc.pct,
              maxPct: Math.max(cur.maxPct, inc.maxPct),
              refillCircle: cur.refillCircle || inc.refillCircle,
            }
          : { ...inc };
      } else if (k === 'ricochetCompactRebounce') {
        const cur = out.ricochetCompactRebounce;
        const inc = v as NonNullable<Modifiers['ricochetCompactRebounce']>;
        out.ricochetCompactRebounce = cur
          ? {
              pctPerMissingSlot: cur.pctPerMissingSlot + inc.pctPerMissingSlot,
              maxPct: Math.max(cur.maxPct, inc.maxPct),
              shrinkPerHit: cur.shrinkPerHit + inc.shrinkPerHit,
            }
          : { ...inc };
      } else if (k === 'suppressEchoesWhileFrozen') {
        const cur = out.suppressEchoesWhileFrozen;
        const inc = v as NonNullable<Modifiers['suppressEchoesWhileFrozen']>;
        out.suppressEchoesWhileFrozen = cur ? { maxBank: Math.max(cur.maxBank, inc.maxBank) } : { ...inc };
      } else if (k === 'cancelEchoIgnitions') {
        const cur = out.cancelEchoIgnitions;
        const inc = v as NonNullable<Modifiers['cancelEchoIgnitions']>;
        out.cancelEchoIgnitions = cur
          ? {
              count: cur.count + inc.count,
              bonusEchoDamage: cur.bonusEchoDamage + inc.bonusEchoDamage,
              healAmount: cur.healAmount + inc.healAmount,
            }
          : { ...inc };
      } else if (k === 'mirrorSymmetricAxis') {
        const cur = out.mirrorSymmetricAxis;
        const inc = v as NonNullable<Modifiers['mirrorSymmetricAxis']>;
        out.mirrorSymmetricAxis = cur ? { holoChancePct: cur.holoChancePct + inc.holoChancePct } : { ...inc };
      } else if (k === 'matchLockedCursesWithHeart') {
        const cur = out.matchLockedCursesWithHeart;
        const inc = v as NonNullable<Modifiers['matchLockedCursesWithHeart']>;
        out.matchLockedCursesWithHeart = cur
          ? { damageMult: Math.max(cur.damageMult, inc.damageMult), graceOnce: cur.graceOnce || inc.graceOnce }
          : { ...inc };
      } else if (k === 'chainSameNumberLock') {
        const cur = out.chainSameNumberLock;
        const inc = v as NonNullable<Modifiers['chainSameNumberLock']>;
        out.chainSameNumberLock = cur
          ? { sameNumberBonus: cur.sameNumberBonus + inc.sameNumberBonus }
          : { ...inc };
      } else if (k === 'clarityLockSameNumber') {
        const cur = out.clarityLockSameNumber;
        const inc = v as NonNullable<Modifiers['clarityLockSameNumber']>;
        out.clarityLockSameNumber = cur
          ? { sameNumberMult: Math.max(cur.sameNumberMult, inc.sameNumberMult) }
          : { ...inc };
      } else if (k === 'wildsArriveSticky') {
        const cur = out.wildsArriveSticky;
        const inc = v as NonNullable<Modifiers['wildsArriveSticky']>;
        out.wildsArriveSticky = cur ? { crackCoins: cur.crackCoins + inc.crackCoins } : { ...inc };
      } else if (k === 'chestCompactMode') {
        const cur = out.chestCompactMode;
        const inc = v as NonNullable<Modifiers['chestCompactMode']>;
        out.chestCompactMode = cur
          ? {
              growthPerSet: cur.growthPerSet + inc.growthPerSet,
              biteThreshold: Math.max(cur.biteThreshold, inc.biteThreshold),
              biteHearts: Math.max(cur.biteHearts, inc.biteHearts),
            }
          : { ...inc };
      } else if (k === 'twinAutoLink') {
        const cur = out.twinAutoLink;
        const inc = v as NonNullable<Modifiers['twinAutoLink']>;
        out.twinAutoLink = cur ? { damagePerLink: cur.damagePerLink + inc.damagePerLink } : { ...inc };
      } else if (k === 'linkedRefillStickyMarked') {
        const cur = out.linkedRefillStickyMarked;
        const inc = v as NonNullable<Modifiers['linkedRefillStickyMarked']>;
        out.linkedRefillStickyMarked = cur ? { bounty: cur.bounty + inc.bounty } : { ...inc };
      } else if (k === 'linkedRefillSameNumber') {
        const cur = out.linkedRefillSameNumber;
        const inc = v as NonNullable<Modifiers['linkedRefillSameNumber']>;
        out.linkedRefillSameNumber = cur ? { slotBonus: cur.slotBonus + inc.slotBonus } : { ...inc };
      } else if (k === 'banishStampedAlbumColors') {
        const cur = out.banishStampedAlbumColors;
        const inc = v as NonNullable<Modifiers['banishStampedAlbumColors']>;
        out.banishStampedAlbumColors = cur
          ? {
              maxBanished: Math.max(cur.maxBanished, inc.maxBanished),
              damagePerBanished: cur.damagePerBanished + inc.damagePerBanished,
            }
          : { ...inc };
      } else if (k === 'evoLocalEchoChancePerStack') {
        const cur = out.evoLocalEchoChancePerStack;
        const inc = v as NonNullable<Modifiers['evoLocalEchoChancePerStack']>;
        out.evoLocalEchoChancePerStack = cur
          ? {
              pctPerEcho: cur.pctPerEcho + inc.pctPerEcho,
              maxPct: Math.max(cur.maxPct, inc.maxPct),
              damagePerEcho: cur.damagePerEcho + inc.damagePerEcho,
            }
          : { ...inc };
      }
    }
  }
  return out;
};

export const modifiersOf = (s: SourceInputs): Modifiers => combineModifiers(liveSources(s).map(x => x.source.modifiers));
