/**
 * Where a fight's rules come from (skill nodes, held weapons + their Synergy
 * Graph cross-edges, active per-weapon timed evolutions, weapon growth) and
 * how their standing modifiers add up. Pure: shared by the engine and by
 * pre-fight loadout previews.
 */
import type { Weapon } from '@/types';
import type { SynergyCounters, WeaponEvolutionRuntime } from '../types';
import type { EchoPriorityMode, Modifiers, RefillBiasSpec, Rule, RuleSource, WeaponTriggerKind } from '../rules/types';
import type { WeaponBuilds } from '../data/weaponStats';
import { getSkillNode } from '../data/skillTrees';
import { getWeaponEvolution } from '../data/evolutions';
import { weaponRuleSource } from '../data/armory';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import {
  evaluateWeaponSynergyModifiers,
  weaponSynergyRules,
  type SynergyEvalContext,
} from '../data/synergy';
import { mergeRefillBias } from './dealer';

/**
 * Evolved-Weapon timing metadata (28-Node Redesign: ZERO universal stat-stick chassis).
 * An evolution's bespoke twist is its reward — no global +18 burst / +8 base / +0.2× padding.
 */
export const EVOLUTION_CHASSIS = {
  /** Zero flat base damage padding per active evolved weapon */
  setFlatDamage: 0,
  /** Zero additive Set multiplier padding per active evolved weapon */
  setAdditiveMult: 0,
  /** Zero global ignition burst damage */
  ignitionBurstDamage: 0,
  /** Alias kept at 0 for callers checking activeFlatDamage / activeMultBonus */
  activeFlatDamage: 0,
  activeMultBonus: 0,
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
 * Effective weapon ID for scaling/Synergy lookups at belt slot `index`.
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

/** Effective weapon level for Synergy hook scaling at belt slot `index`. */
export const effectiveWeaponLevelAt = (
  weapons: readonly Weapon[],
  index: number,
  builds?: WeaponBuilds
): number => {
  const w = weapons[index];
  if (!w) return 1;
  const ownLv = builds?.[w.id]?.level ?? w.level ?? 1;
  if (w.id === UNDERSTUDY_ID && index > 0) {
    const left = weapons[index - 1];
    if (left && left.id !== UNDERSTUDY_ID) {
      const leftLv = builds?.[left.id]?.level ?? left.level ?? 1;
      return Math.max(ownLv, leftLv);
    }
  }
  return ownLv;
};

export interface KeyedRule {
  /** Stable for the whole fight: `node:<id>#i`, `w<slot>:<weaponId>#i`, `evo:<evoId>#i` */
  key: string;
  rule: Rule;
}

export interface SourceInputs {
  skillNodes: readonly string[];
  weapons: readonly Weapon[];
  /** Per-weapon timed evolution trackers (only `phase === 'active'` entries contribute live sources) */
  weaponEvolutions: readonly WeaponEvolutionRuntime[];
  /** Optional weapon build levels for Synergy `modPerStep` scaling */
  weaponBuilds?: WeaponBuilds;
  /** Optional live 28-node Synergy Graph counters for `modPerStep` modifiers */
  synergy?: SynergyCounters;
  /** Optional live hearts/clock/links context for special Synergy hooks */
  synergyCtx?: SynergyEvalContext;
  /** Standing modifiers from weapon growth this fight (data/weaponGrowth.ts) */
  growth?: Modifiers;
  /** Optional current board length (for compact-board Understudy Tight Stage copying both neighbors) */
  boardLength?: number;
  /** Lab-only override: omit each active Evolution's bespoke rules/modifiers */
  blankEvolutionRules?: boolean;
}

/** Every live rule source with a stable key prefix. */
export const liveSources = (s: SourceInputs): { key: string; source: RuleSource }[] => {
  const out: { key: string; source: RuleSource }[] = [];
  for (const id of s.skillNodes) {
    const n = getSkillNode(id);
    if (n) out.push({ key: `node:${id}`, source: n });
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
    const effId = effectiveWeaponIdAt(s.weapons, i);
    const effLv = effectiveWeaponLevelAt(s.weapons, i, s.weaponBuilds);
    const synRules: Rule[] =
      w.id === UNDERSTUDY_ID && effId !== UNDERSTUDY_ID
        ? [...weaponSynergyRules(UNDERSTUDY_ID), ...weaponSynergyRules(effId)]
        : weaponSynergyRules(w.id);
    const synMods = s.synergy
      ? evaluateWeaponSynergyModifiers(effId, effLv, s.synergy, s.synergyCtx)
      : undefined;
    const hasSynMods = synMods && Object.keys(synMods).length > 0;
    const rules = synRules.length > 0 ? [...(baseSrc.rules ?? []), ...synRules] : baseSrc.rules;
    const modifiers = hasSynMods ? combineModifiers([baseSrc.modifiers, synMods]) : baseSrc.modifiers;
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
    if (compactCopyBoth && w.id === UNDERSTUDY_ID && i + 1 < s.weapons.length) {
      const right = s.weapons[i + 1];
      if (right && right.id !== UNDERSTUDY_ID) {
        const rightSrc = weaponRuleSource(right);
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
      } else if (k === 'rallyEveryN') {
        const val = v as number;
        out.rallyEveryN = out.rallyEveryN !== undefined ? Math.min(out.rallyEveryN, val) : val;
      } else if (k === 'shadingAutoHintIntervalMs') {
        const val = v as number;
        out.shadingAutoHintIntervalMs =
          out.shadingAutoHintIntervalMs !== undefined ? Math.min(out.shadingAutoHintIntervalMs, val) : val;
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
      } else if (k === 'weaponChanceScale') {
        const scale = { ...(out.weaponChanceScale ?? {}) };
        for (const [kind, f] of Object.entries(v as Record<WeaponTriggerKind, number>)) {
          scale[kind as WeaponTriggerKind] = (scale[kind as WeaponTriggerKind] ?? 1) * f;
        }
        out.weaponChanceScale = scale;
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
