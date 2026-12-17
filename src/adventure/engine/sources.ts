/**
 * Where a fight's rules come from (skill nodes, held weapons, active per-weapon
 * timed evolutions, weapon growth) and how their standing modifiers add up.
 * Pure: shared by the engine and by pre-fight loadout previews.
 */
import type { Weapon } from '@/types';
import type { AppliedWeaponSwap, WeaponBuilds, WeaponEvolutionRuntime } from '../types';
import type { EchoPriorityMode, Modifiers, RefillBiasSpec, Rule, RuleSource } from '../rules/types';
import { getWeaponEvolution, resolveWeaponEvolution } from '../data/evolutions';
import { getArmoryWeapon, weaponRuleSource } from '../data/armory';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { isSwappedRule } from '../swaps/resolve';
import { mergeRefillBias } from './dealer';

/**
 * Evolved-Weapon timing metadata (zero universal stat-stick chassis).
 */
export const EVOLUTION_CHASSIS = {
  /** Default recharge cooldown (ms) after an evolution expires before charging resumes */
  defaultCooldownMs: 3000,
  /** Extra active duration (ms) per Workshop Evolution Lab tier */
  labDurationMsPerTier: 2000,
} as const;

export { getWeaponEvolution };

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
  weapons: readonly Weapon[];
  /** Per-weapon evolution trackers (only `phase === 'active'` entries contribute live sources) */
  weaponEvolutions: readonly WeaponEvolutionRuntime[];
  /** Standing modifiers from weapon growth this fight (data/weaponGrowth.ts) */
  growth?: Modifiers;
  /** Optional current board length (for compact-board Understudy Tight Stage copying both neighbors) */
  boardLength?: number;
  /** Optional Adventure weapon builds (levels & tuning) so Tight Stage matches `understudyOf`/`understudyRightCopies` level resolution */
  weaponBuilds?: WeaponBuilds;
  /** Lab-only override: omit each active Evolution's bespoke rules/modifiers */
  blankEvolutionRules?: boolean;
  /** Active Weapon Swaps applied to held weapons & evolutions */
  weaponSwaps?: readonly AppliedWeaponSwap[];
}

export interface LiveRulesBundle {
  rules: KeyedRule[];
  byEvent: ReadonlyMap<string, KeyedRule[]>;
  idleRules: KeyedRule[];
}

interface SourceCacheEntry {
  weaponsLen: number;
  activeEvoSig: string;
  compact: boolean;
  growth: Modifiers | undefined;
  weaponBuilds: WeaponBuilds | undefined;
  weaponSwaps: readonly AppliedWeaponSwap[] | undefined;
  blank: boolean;
  sources: { key: string; source: RuleSource }[];
  modifiers: Modifiers | null;
  rulesBundle: LiveRulesBundle | null;
}

const sourceCache = new WeakMap<readonly Weapon[], SourceCacheEntry>();

const hasAnyOwnKey = (obj: object | undefined): boolean => {
  if (!obj) return false;
  for (const _ in obj) return true;
  return false;
};

const computeActiveEvoSig = (s: SourceInputs): string => {
  if (s.blankEvolutionRules) return '';
  const evos = s.weaponEvolutions;
  let sig = '';
  for (let i = 0; i < evos.length; i++) {
    const e = evos[i];
    if (e.phase === 'active') {
      sig = sig.length === 0 ? e.evoId : `${sig}|${e.evoId}`;
    }
  }
  return sig;
};

const getOrBuildSourceEntry = (s: SourceInputs): SourceCacheEntry => {
  const activeEvoSig = computeActiveEvoSig(s);
  const compact = (s.boardLength ?? 12) < 12;
  const blank = Boolean(s.blankEvolutionRules);
  const weapons = s.weapons;
  const growth = s.growth;
  const weaponBuilds = compact ? s.weaponBuilds : undefined;
  const weaponSwaps = s.weaponSwaps;

  const hit = sourceCache.get(weapons);
  if (
    hit &&
    hit.weaponsLen === weapons.length &&
    hit.activeEvoSig === activeEvoSig &&
    hit.compact === compact &&
    hit.growth === growth &&
    hit.weaponBuilds === weaponBuilds &&
    hit.weaponSwaps === weaponSwaps &&
    hit.blank === blank
  ) {
    return hit;
  }

  const out: { key: string; source: RuleSource }[] = [];
  const activeEvoDefs: { evoId: string; def: NonNullable<ReturnType<typeof getWeaponEvolution>> }[] = [];
  let hasUnderstudyCompact = false;

  if (!blank && activeEvoSig.length > 0) {
    const evos = s.weaponEvolutions;
    for (let i = 0; i < evos.length; i++) {
      const e = evos[i];
      if (e.phase !== 'active') continue;
      const def = resolveWeaponEvolution(e.evoId, weaponSwaps);
      if (!def) continue;
      activeEvoDefs.push({ evoId: e.evoId, def });
      if (compact && def.source.modifiers?.understudyCopyBothWhenCompact) {
        hasUnderstudyCompact = true;
      }
    }
  }

  for (let i = 0; i < weapons.length; i++) {
    const w = weapons[i];
    const baseSrc = weaponRuleSource(w);
    const rules = baseSrc.rules;
    const modifiers = baseSrc.modifiers;
    const hasRules = Boolean(rules && rules.length > 0);
    const hasMods = hasAnyOwnKey(modifiers);
    if (hasRules || hasMods) {
      out.push({
        key: `w${i}:${w.id}`,
        source: {
          ...(hasRules ? { rules } : {}),
          ...(hasMods ? { modifiers } : {}),
        },
      });
    }

    // Understudy Tight Stage: while board < 12, also copy the immediate right neighbor weapon
    // at max(understudy.level, right.level) untuned (matching `understudyOf` & `understudyRightCopies`).
    if (hasUnderstudyCompact && w.id === UNDERSTUDY_ID && i + 1 < weapons.length) {
      const right = weapons[i + 1];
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
        const hasRightRules = Boolean(rightRules && rightRules.length > 0);
        const hasRightMods = hasAnyOwnKey(rightMods);
        if (hasRightRules || hasRightMods) {
          out.push({
            key: `w${i}:${right.id}:right`,
            source: {
              ...(hasRightRules ? { rules: rightRules } : {}),
              ...(hasRightMods ? { modifiers: rightMods } : {}),
            },
          });
        }
      }
    }
  }

  for (let i = 0; i < activeEvoDefs.length; i++) {
    const { evoId, def } = activeEvoDefs[i];
    out.push({ key: `evo:${evoId}`, source: def.source });
  }
  if (hasAnyOwnKey(growth)) out.push({ key: 'growth', source: { modifiers: growth } });

  const entry: SourceCacheEntry = {
    weaponsLen: weapons.length,
    activeEvoSig,
    compact,
    growth,
    weaponBuilds,
    weaponSwaps,
    blank,
    sources: out,
    modifiers: null,
    rulesBundle: null,
  };
  sourceCache.set(weapons, entry);
  return entry;
};

const buildRulesBundle = (sources: readonly { key: string; source: RuleSource }[]): LiveRulesBundle => {
  const rules: KeyedRule[] = [];
  const byEvent = new Map<string, KeyedRule[]>();
  const idleRules: KeyedRule[] = [];

  const pushEv = (evOn: string, kr: KeyedRule) => {
    let bucket = byEvent.get(evOn);
    if (!bucket) {
      bucket = [];
      byEvent.set(evOn, bucket);
    }
    bucket.push(kr);
  };

  for (let i = 0; i < sources.length; i++) {
    const { key, source } = sources[i];
    const rList = source.rules;
    if (!rList || rList.length === 0) continue;
    for (let j = 0; j < rList.length; j++) {
      const rule = rList[j];
      const kr: KeyedRule = { key: `${key}#${j}${isSwappedRule(rule) ? '#swap' : ''}`, rule };
      rules.push(kr);
      const tOn = rule.trigger.on;
      if (tOn === 'idle') {
        idleRules.push(kr);
      } else if (tOn === 'firstSetOfWave' || tOn === 'everyNthSet' || tOn === 'setsWithin') {
        pushEv('set', kr);
      } else if (tOn === 'evolutionEnd') {
        pushEv('evolutionEnd', kr);
        pushEv('evolutionAscend', kr);
      } else {
        pushEv(tOn, kr);
      }
    }
  }

  return { rules, byEvent, idleRules };
};

/** Every live rule source with a stable key prefix. */
export const liveSources = (s: SourceInputs): { key: string; source: RuleSource }[] =>
  getOrBuildSourceEntry(s).sources;

/** Pre-indexed live rules bundle (all rules, per-event buckets, and idle rules). */
export const liveRulesBundle = (s: SourceInputs): LiveRulesBundle => {
  const entry = getOrBuildSourceEntry(s);
  if (!entry.rulesBundle) entry.rulesBundle = buildRulesBundle(entry.sources);
  return entry.rulesBundle;
};

export const liveRules = (s: SourceInputs): KeyedRule[] => liveRulesBundle(s).rules;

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
      } else if (k === 'giantCardMult') {
        const val = v as number;
        out.giantCardMult =
          out.giantCardMult !== undefined ? Math.round((out.giantCardMult + Math.max(0, val - 1)) * 100) / 100 : val;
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
          ? { damageMult: Math.max(cur.damageMult, inc.damageMult), shieldOnce: cur.shieldOnce || inc.shieldOnce }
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

export const modifiersOf = (s: SourceInputs): Modifiers => {
  const entry = getOrBuildSourceEntry(s);
  if (!entry.modifiers) {
    const srcs = entry.sources;
    const modList: (Modifiers | undefined)[] = new Array(srcs.length);
    for (let i = 0; i < srcs.length; i++) modList[i] = srcs[i].source.modifiers;
    entry.modifiers = combineModifiers(modList);
  }
  return entry.modifiers;
};
