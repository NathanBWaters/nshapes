/**
 * The rule interpreter: resolves queued fight events against every live rule
 * (skill nodes, held weapons + Synergy cross-edges, active per-weapon timed
 * evolutions), checks conditions, enforces deterministic cadence/caps
 * (`everyNth`, `maxPerFight`, `maxPerWave`, `maxPerEvo`, `maxPerTurn`), and runs
 * all 28-Node Rule DSL effects.
 *
 * Loop safety: a rule never reacts to events its own effects caused beyond
 * `MAX_CHAIN_OCCURRENCES`, and one action resolves at most `MAX_FIRINGS_PER_ACTION`
 * rule firings while keeping all Fire burn waves 100% synchronous (`drain`).
 */
import type { Card } from '@/types';
import type {
  CardInSetTag,
  Condition,
  Effect,
  FightCounterKey,
  Scale,
  SynergyAttrId,
  TraitPredicate,
  Trigger,
  WeaponTriggerKind,
} from './types';
import { cleanseBoard } from '../engine/hazards';
import { hasAnySet, isSelectable } from '../engine/sets';
import { BASE_RULES } from '../data/rules';
import { SYNERGY_ATTR_IDS } from '../data/synergy';
import {
  addCoins, addConnection, addGraces, addHints, addRandomConnections, addTime, addXp, areaIndices, armorCard,
  bumpSynergy, clearCardLocks, dealDamage, destroyCards, effectiveBanishedColors, emit, empowerBoard,
  empowerSlots, empowerSlotsByIndices, enqueue, ensureBoardHasSet, foeMultiplier, foldSetRuleDamage,
  GRID_COLS, growBoard, heal, hurt, igniteCards, isShadingActiveNow, liveRulesOf, markCards,
  MAX_BURNS_PER_ACTION, newLinkSlots, notifyEvoEvent, powerCardBonusFor, recordDestroyedLink, recordRuleFiring,
  recordRuleZeroOp, redeal, shrinkBoard, simplify, syncLiveSynergy, touchable as touchableIdx,
  updateCards, wipeBoard, LUCK_CAP_PCT, mods, signalGrowth,
  type Draft, type FightEvent, type FoldedRuleItem,
} from '../engine/fight';
import {
  addMagnet, advanceTricks, claimWantedCards, defuseFuses, detonateFuses, duplicateBoardCards,
  feedChest, goldenBlastAdjacent, passHotPotato, repairGlass, resetAlbum, shatterGlassIntentional,
  shatterRustedCards, spawnChests, sproutThorns, stampAlbum, tarRows, unlockAllCurses,
} from '../engine/gear';
import { endEvolution, extendEvolutions } from '../engine/evolutions';
import { quenchShading, triggerShading } from '../engine/surge';
import { addComboSteps, patienceMs } from '../engine/passives';
import { activeWeaponEvolutions, getSkillNode, getWeaponEvolution, type KeyedRule } from '../engine/sources';
import { arePositionsConnected } from '@/utils/connectionUtils';

export const MAX_FIRINGS_PER_ACTION = 32;
/** Max times a single rule key may fire within one synchronous chain (allows 1 bounce for Pinball / Powder Keg). */
export const MAX_CHAIN_OCCURRENCES = 2;
/** Max times a single evolution rule may fire on high-frequency collateral triggers within one action. */
export const MAX_COLLATERAL_EVO_FIRINGS_PER_ACTION = 2;
/** Max free autoSets (`echo` / `autoSet`) triggered by evolution rules within a single player action. */
export const MAX_EVO_ECHOES_PER_ACTION = 3;

/**
 * Triggers that fire per-card or per-proc (and can enqueue 5–20 sibling events inside
 * one Set or burn wave). Synergy-scaled damage on these triggers uses tighter step & damage
 * caps so linked/burning webs scale explosively without quadratic 20×–55× blowouts.
 */
const HIGH_FREQ_TRIGGERS = new Set<Trigger['on']>([
  'linkDestroyed',
  'linkCreated',
  'cardBurned',
  'weapon',
  'healed',
  'hurt',
  'cardBroken',
  'stickyBroken',
  'stickyBurned',
  'comboStep',
]);

/**
 * Step normalizers for high-velocity cumulative Synergy counters inside `{ per: <SynergyAttrId> }`
 * rule effects (`Math.ceil(raw / div)` for `raw > 0` so early progress always pays >= 1 step).
 */
export const SYNERGY_RULE_DIVISOR: Partial<Record<SynergyAttrId, number>> = {
  coins: 5,
  destruction: 3,
  links: 2,
  burn: 2,
};

/** Max effective Synergy steps per rule firing (direct Set triggers vs high-frequency collateral triggers). */
export const SET_SYNERGY_STEP_CAP = 14;
export const COLLATERAL_SYNERGY_STEP_CAP = 7;
/** Max single-firing Synergy-scaled damage (before Set multipliers) to prevent quadratic scaling blowouts. */
export const SET_SYNERGY_DAMAGE_CAP = 20;
export const COLLATERAL_SYNERGY_DAMAGE_CAP = 10;

/**
 * Triggers that belong directly to the player's matched Set (as opposed to chained
 * weapon/heal/foeBelow/burn/idle follow-ups). Their `{ do: 'damage' }` and `{ do: 'cashIn' }`
 * effects fold straight into the Set's `BASE` bucket before multiplication.
 */
const DIRECT_SET_TRIGGERS = new Set<Trigger['on']>([
  'set',
  'manualSet',
  'rowSet',
  'firstSetOfWave',
  'everyNthSet',
  'setsWithin',
  'rainbow',
  'bonusCardMatched',
  'holoMatched',
  'markedMatched',
  'parry',
  'graceUsed',
  'trapDefused',
  'trick',
  'rally',
  'offRopeSet',
  'singleChainedMatched',
  'chestUnopenedSet',
  'grudgeRelease',
]);

/** All 28 granular Synergy Graph node keys. */
const SYNERGY_KEYS = new Set<string>(SYNERGY_ATTR_IDS);

const ordinal = (n: number): string => {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
};

const ownerWeaponIdOfKey = (d: Draft, key: string): string | undefined => {
  const base = key.split('#')[0];
  if (base.startsWith('evo:')) return getWeaponEvolution(base.slice(4))?.weaponId;
  const slot = /^w(\d+):([^:]+)/.exec(base);
  if (slot) return d.weapons[Number(slot[1])]?.id ?? slot[2];
  return undefined;
};

const describeRuleSource = (
  d: Draft,
  key: string,
  trigger: Trigger,
  callout?: string
): FoldedRuleItem => {
  const base = key.split('#')[0];
  let label = callout?.replace(/!$/, '') ?? 'Bonus';
  let sourceRef: string | undefined;
  if (base.startsWith('node:')) {
    const id = base.slice(5);
    label = getSkillNode(id)?.name ?? label;
    sourceRef = base;
  } else if (base.startsWith('evo:')) {
    const id = base.slice(4);
    label = getWeaponEvolution(id)?.name ?? label;
    sourceRef = base;
  } else {
    const slot = /^w(\d+):([^:]+)/.exec(base);
    if (slot) {
      const w = d.weapons[Number(slot[1])];
      label = w?.name ?? slot[2];
      sourceRef = `weapon:${w?.id ?? slot[2]}`;
    }
  }
  const cleanCallout = callout?.replace(/!$/, '');
  const note =
    trigger.on === 'firstSetOfWave'
      ? 'wave opener'
      : trigger.on === 'everyNthSet'
        ? `every ${ordinal(trigger.n)} Set`
        : trigger.on === 'setsWithin'
          ? `${trigger.count} fast Sets`
          : trigger.on === 'rainbow'
            ? 'Rainbow Set bonus'
            : trigger.on === 'bonusCardMatched'
              ? 'bonus card matched'
              : trigger.on === 'holoMatched'
                ? 'Holo card matched'
                : trigger.on === 'markedMatched'
                  ? 'marked card matched'
                  : trigger.on === 'parry'
                    ? 'Set-Parry counter'
                    : trigger.on === 'trapDefused'
                      ? 'trap defused'
                      : trigger.on === 'graceUsed'
                        ? 'Grace Set bonus'
                        : trigger.on === 'trick'
                          ? cleanCallout || 'trick payout'
                          : trigger.on === 'grudgeRelease'
                            ? 'Grudge release'
                            : cleanCallout || 'Set trigger';
  return { label, note, ...(sourceRef ? { sourceRef } : {}) };
};

// ─── Conditions ─────────────────────────────────────────────────────────────

const sinceLastSet = (d: Draft) => (d._setCtx ? d._setCtx.sinceLastMs : d.elapsedMs - d.lastMatchAtMs);

const isCardLiveHazard = (c: Card): boolean =>
  Boolean(
    c.isDud ||
      c.isFaceDown ||
      c.locked ||
      c.hasBomb ||
      c.hasCountdown ||
      c.snare ||
      c.thornAt !== undefined ||
      c.fuseAt !== undefined ||
      c.cursedUntil !== undefined ||
      (c.frozen ?? 0) > 0
  );

const traitPredicateHolds = (d: Draft, pred: TraitPredicate): boolean => {
  const ctx = d._setCtx;
  if (!ctx) return false;
  const matched = ctx.matchedCards ?? [];
  const concrete = matched.filter(c => !c.isWild);

  if ('color' in pred) {
    return Boolean(ctx.sameColor && (ctx.setColor === pred.color || concrete.length === 0));
  }
  if ('noColor' in pred) {
    return matched.length > 0 && matched.every(c => c.isWild || c.color !== pred.noColor);
  }
  if ('shape' in pred) {
    return Boolean(ctx.sameShape && (ctx.setShape === pred.shape || concrete.length === 0));
  }
  if ('noShape' in pred) {
    return matched.length > 0 && matched.every(c => c.isWild || c.shape !== pred.noShape);
  }
  if ('allDiffShape' in pred) {
    return Boolean(ctx.allDiffShape);
  }
  if ('number' in pred) {
    if (!d.attributes.includes('number')) return false;
    return ctx.numberMode === pred.number;
  }
  if ('sameColor' in pred) {
    return Boolean(ctx.sameColor);
  }
  if ('shaded' in pred) {
    return Boolean(ctx.shadingActive || isShadingActiveNow(d));
  }
  if ('allDiffShading' in pred) {
    return Boolean(ctx.allDiffShading);
  }
  if ('fourFeatureRainbow' in pred) {
    return Boolean(ctx.rainbow && d.attributes.length >= 4);
  }
  return false;
};

const cardInSetMatches = (d: Draft, tag: CardInSetTag): boolean => {
  const ctx = d._setCtx;
  if (!ctx || !ctx.matchedCards?.length) return false;
  const matched = ctx.matchedCards;
  const slots = ctx.slots ?? [];
  const ids = new Set(matched.map(c => c.id));
  switch (tag) {
    case 'marked':
      return matched.some(c => c.marked || c.magnet || c.doubler || c.hot || c.chest !== undefined);
    case 'pinata':
      return (ctx.pinatasInSet ?? 0) > 0;
    case 'wanted':
      return Boolean(ctx.wantedInSet);
    case 'sticky':
      return matched.some(c => (c.health !== undefined && c.health >= 1) || c.tar !== undefined || (c.bounty ?? 0) > 0);
    case 'tar_orange': {
      const tRows = ctx.tarRowIndices ?? tarRows(d);
      return matched.some((c, idx) => {
        const sl = slots[idx];
        return (
          sl !== undefined &&
          tRows.includes(Math.floor(sl / GRID_COLS)) &&
          (c.isWild || c.color === 'red')
        );
      });
    }
    case 'wild':
      return matched.some(c => !!c.isWild);
    case 'link_triangle': {
      const linked = ctx.linkedSlotSet ?? new Set<number>(d.connections.flatMap(x => [x.positionA, x.positionB]));
      return matched.some((c, idx) => {
        const sl = slots[idx];
        return sl !== undefined && linked.has(sl) && (c.isWild || c.shape === 'diamond');
      });
    }
    case 'hot_fuse_final_2s':
      return matched.some(c => c.fuseAt !== undefined && c.fuseAt - d.elapsedMs <= 2000 && c.fuseAt >= d.elapsedMs);
    case 'thorn_final_3s':
      return matched.some(c => c.thornAt !== undefined && c.thornAt - d.elapsedMs <= 3000 && c.thornAt >= d.elapsedMs);
    case 'hot_potato':
      return matched.some(c => !!c.hot);
    case 'locked_curse':
      return Boolean(ctx.lockedCurseMatched);
    case 'fog_within_4s':
      return Boolean(ctx.fogWithin4s);
    case 'unlocked_curse':
      return matched.some(c => !!c.doubler);
    case 'decoy_pair':
      return matched.some(c => Boolean(c.decoyOf && ids.has(c.decoyOf)));
    case 'thawed_ice':
      return matched.some(c => !!c.thawed);
  }
};

const holds = (d: Draft, c: Condition): boolean => {
  switch (c.kind) {
    case 'chance': {
      let pct = c.pct;
      if (c.bonusPerStack) {
        const stacks = d.evoCounters?.[c.bonusPerStack.counter] ?? 0;
        pct = Math.min(c.bonusPerStack.maxPct ?? 100, pct + stacks * c.bonusPerStack.pctPerStack);
      }
      return d._rng.next() * 100 < pct * (1 + Math.min(LUCK_CAP_PCT, mods(d).luckPct ?? 0) / 100);
    }
    case 'heartsAtMost': return d.hearts !== null && d.hearts <= c.n;
    case 'heartsAtLeast': return d.hearts !== null && d.hearts >= c.n;
    case 'heartsFull': return d.hearts !== null && d.maxHearts !== null && d.hearts >= d.maxHearts;
    case 'maxHeartsAtLeast': return d.maxHearts !== null && d.maxHearts >= c.n;
    case 'comboAtLeast': return d.combo >= c.n;
    case 'diffCount': return d._setCtx?.diffCount === c.n;
    case 'diffCountAtMost': return d._setCtx !== null && d._setCtx.diffCount <= c.n;
    case 'diffCountAtLeast': return d._setCtx !== null && d._setCtx.diffCount >= c.n;
    case 'rainbowSet': return !!d._setCtx?.rainbow;
    case 'traitMatch': return traitPredicateHolds(d, c.match);
    case 'hintedSet': return !!d._setCtx?.hinted;
    case 'noMistakesThisFight': return d.mistakes === 0;
    case 'evolutionActive': return d.weaponEvolutions.some(e => e.phase === 'active');
    case 'timeSinceLastSetAtLeast': return sinceLastSet(d) >= c.ms;
    case 'patient': return sinceLastSet(d) >= patienceMs(d);
    case 'timeSinceLastSetAtMost': return sinceLastSet(d) <= c.ms;
    case 'boardAtLeast': return d.board.length >= c.n;
    case 'boardAtMost': return d.board.length <= c.n;
    case 'holdingZero':
      return c.resource === 'graces' ? d.stats.graces <= 0 : d.stats.hints <= 0;
    case 'holdingAtLeast':
      return c.resource === 'graces'
        ? d.stats.graces >= c.n
        : c.resource === 'hints'
          ? d.stats.hints >= c.n
          : d.coins >= c.n;
    case 'twoPinatasInSet': return (d._setCtx?.pinatasInSet ?? 0) >= 2;
    case 'setInSingleRow': return Boolean(d._setCtx?.inSingleRow);
    case 'setInTarRow': return Boolean(d._setCtx?.allInTarRow);
    case 'cardInSet': {
      const found = cardInSetMatches(d, c.tag);
      return c.exclude ? !found : found;
    }
    case 'onRallyTrigger': return Boolean(d._setCtx?.onRallyTrigger);
    case 'shadingActive': return isShadingActiveNow(d);
    case 'manualSetOnly': return d._setCtx ? !d._setCtx.isEcho : true;
    case 'linksAtLeast': return d.connections.length >= c.n;
    case 'slotPowerAtLeast':
      return (d.slotBonus ?? []).reduce((s, v) => s + Math.max(0, v), 0) >= c.n;
    case 'holoOnBoardAtLeast':
      return d.board.filter((x, i) => touchableIdx(d, i) && !!x.holo).length >= c.n;
    case 'traitOnBoardAtLeast':
      return (
        d.board.filter(
          (x, i) =>
            touchableIdx(d, i) &&
            (!c.shape || x.shape === c.shape) &&
            (!c.color || x.color === c.color)
        ).length >= c.n
      );
    case 'stickyOnBoard':
      return d.board.some((x, i) => touchableIdx(d, i) && ((x.health ?? 1) > 1 || x.tar !== undefined));
    case 'hazardsOnBoard': {
      const count = d.board.filter((x, i) => touchableIdx(d, i) && isCardLiveHazard(x)).length;
      return c.none ? count === 0 : count >= (c.min ?? 1);
    }
    case 'snowballAtLeast': return d.gear.snowball >= c.n;
    case 'tightropeStreakAtLeast': return (d.tightropeStreak ?? 0) >= c.n;
    case 'hotFusesOnBoardAtLeast':
      return d.board.filter((x, i) => touchableIdx(d, i) && !!x.fuseHot).length >= c.n;
    case 'frozenIceOnBoard':
      return d.board.some((x, i) => touchableIdx(d, i) && (x.frozen ?? 0) > 0);
    case 'chestOnBoard':
      return d.board.some((x, i) => touchableIdx(d, i) && x.chest !== undefined);
    case 'weaponTriggeredThisSet':
      return d._turnWeaponsTriggered.has(c.weaponId);
    case 'bankedEchoesAtLeast': return (d.bankedEchoes ?? 0) >= c.n;
    case 'soulsAtLeast': return (d.bankedSouls ?? 0) >= c.n;
    case 'foeHpBelow': return d.foeMaxHp > 0 && d.foeHp > 0 && d.foeHp / d.foeMaxHp < c.fraction;
    case 'grudgeAtLeast': return (d._setCtx?.grudgeReleased ?? 0) >= c.n;
    case 'firstMistakeSinceSet': return !d.mistakeRewardUsedThisSet;
    case 'frozen': return d.frozenMs > 0;
    case 'synergyAtLeast': return (d.synergy[c.attr] ?? 0) >= c.n;
    case 'holoInSet': return (d._setCtx?.holoInSet ?? 0) >= (c.min ?? 1);
    case 'activeEvosAtLeast': return activeWeaponEvolutions(d.weaponEvolutions).length >= c.n;
    case 'weaponEvolved': return d.weaponEvolutions.some(e => e.phase === 'active' && (!c.weaponId || e.weaponId === c.weaponId));
  }
};

/** Every condition holds. Chance rolls go last so a failed check never spends a roll. */
export const conditionsHold = (d: Draft, when: Condition[] | undefined): boolean => {
  if (!when?.length) return true;
  return when.filter(c => c.kind !== 'chance').every(c => holds(d, c)) && when.filter(c => c.kind === 'chance').every(c => holds(d, c));
};

// ─── Triggers ───────────────────────────────────────────────────────────────

const triggerMatches = (d: Draft, key: string, t: Trigger, ev: FightEvent): boolean => {
  const owner = ownerWeaponIdOfKey(d, key);
  switch (t.on) {
    case 'set': return ev.on === 'set';
    case 'manualSet': return ev.on === 'manualSet';
    case 'echoSet': return ev.on === 'echoSet';
    case 'rowSet': return ev.on === 'rowSet';
    case 'firstSetOfWave': return ev.on === 'set' && !!d._setCtx?.firstOfWave;
    case 'everyNthSet': {
      if (ev.on !== 'set') return false;
      // Rally Horn Vanguard Blast overrides Rally cadence (e.g. every 2nd Set instead of every 4th)
      const n = owner === 'rally-horn' && mods(d).rallyEveryN !== undefined ? mods(d).rallyEveryN! : t.n;
      return n > 0 && (d._setCtx?.matchNo ?? d.matches) % n === 0;
    }
    case 'setsWithin': {
      if (ev.on !== 'set') return false;
      const st = d.ruleState[key] ?? {};
      const times = [...(st.times ?? []), d.elapsedMs].filter(x => d.elapsedMs - x <= t.withinMs);
      const full = times.length >= t.count;
      d.ruleState[key] = { ...st, times: full ? [] : times };
      return full;
    }
    case 'weapon': {
      if (ev.on !== 'weapon' || ev.kind !== t.kind) return false;
      if (ev.noRiftRetrigger && owner === 'temporal-rift') return false;
      return true;
    }
    case 'weaponProc': {
      if (ev.on !== 'weaponProc') return false;
      const want = t.weaponId ?? owner;
      return !want || ev.weaponId === want;
    }
    case 'trick': return ev.on === 'trick' && ev.trick === t.kind;
    case 'parry': return ev.on === 'parry' && (!t.perfect || !!ev.perfect);
    case 'evolutionStart':
      return ev.on === 'evolutionStart' && (!t.otherOnly || !owner || ev.weaponId !== owner);
    case 'evolutionEnd':
      return ev.on === 'evolutionEnd' && (!t.otherOnly || !owner || ev.weaponId !== owner);
    case 'evolutionEndedEarly':
      return (
        ev.on === 'evolutionEndedEarly' &&
        (!t.weaponId || ev.weaponId === t.weaponId) &&
        (!t.otherOnly || !owner || ev.weaponId !== owner)
      );
    case 'weaponEvolutionStart':
      return ev.on === 'weaponEvolutionStart' && (!t.weaponId || ev.weaponId === t.weaponId);
    case 'weaponEvolutionEnd':
      return ev.on === 'weaponEvolutionEnd' && (!t.weaponId || ev.weaponId === t.weaponId);
    case 'coinsEarnedMilestone': {
      if (ev.on !== 'coinsEarnedMilestone' || t.every <= 0) return false;
      const prev = ev.prevCoins ?? 0;
      const next = ev.nextCoins ?? 0;
      return Math.floor(next / t.every) > Math.floor(prev / t.every);
    }
    case 'idle':
    case 'foeBelow':
    case 'finale':
      return false;
    default: return ev.on === t.on;
  }
};

interface DrainBudget {
  collateralCounts: Map<string, number>;
  evoEchoes: number;
}

const fireRule = (
  d: Draft,
  kr: KeyedRule,
  chain: readonly string[],
  budget?: DrainBudget
) => {
  if (d._firings >= MAX_FIRINGS_PER_ACTION) return;
  const isHighFreq = HIGH_FREQ_TRIGGERS.has(kr.rule.trigger.on);
  const isEvoRule = kr.key.startsWith('evo:');
  if (isHighFreq && budget && isEvoRule) {
    const prevCount = budget.collateralCounts.get(kr.key) ?? 0;
    if (prevCount >= MAX_COLLATERAL_EVO_FIRINGS_PER_ACTION) return;
  }

  // Deterministic per-fight / per-wave / per-evo / per-turn firing caps (checked BEFORE spending chance rolls)
  const rs = d.ruleState[kr.key];
  if (kr.rule.maxPerFight !== undefined && (rs?.fightFirings ?? 0) >= kr.rule.maxPerFight) return;
  if (kr.rule.maxPerWave !== undefined && (rs?.waveFirings ?? 0) >= kr.rule.maxPerWave) return;
  if (kr.rule.maxPerEvo !== undefined && (rs?.evoFirings ?? 0) >= kr.rule.maxPerEvo) return;
  if (kr.rule.maxPerTurn !== undefined && (d._turnRuleFirings.get(kr.key) ?? 0) >= kr.rule.maxPerTurn) return;

  if (!conditionsHold(d, kr.rule.when)) return;

  // Deterministic `everyNth` cadence counter
  if (kr.rule.everyNth !== undefined && kr.rule.everyNth > 1) {
    const nextMatch = (d.ruleState[kr.key]?.matchCount ?? 0) + 1;
    d.ruleState[kr.key] = { ...d.ruleState[kr.key], matchCount: nextMatch };
    if (nextMatch % kr.rule.everyNth !== 0) return;
  }

  // Commit cap counters
  const curRs = d.ruleState[kr.key] ?? {};
  if (
    kr.rule.maxPerFight !== undefined ||
    kr.rule.maxPerWave !== undefined ||
    kr.rule.maxPerEvo !== undefined
  ) {
    d.ruleState[kr.key] = {
      ...curRs,
      fightFirings: (curRs.fightFirings ?? 0) + 1,
      waveFirings: (curRs.waveFirings ?? 0) + 1,
      evoFirings: (curRs.evoFirings ?? 0) + 1,
    };
  }
  if (kr.rule.maxPerTurn !== undefined) {
    d._turnRuleFirings.set(kr.key, (d._turnRuleFirings.get(kr.key) ?? 0) + 1);
  }

  if (isHighFreq && budget && isEvoRule) {
    budget.collateralCounts.set(kr.key, (budget.collateralCounts.get(kr.key) ?? 0) + 1);
  }
  d._firings += 1;
  recordRuleFiring(d, kr.key);
  const prev = d._chain;
  d._chain = [...chain, kr.key];
  let calloutEventId: number | null = null;
  let calloutLineIdx = -1;
  if (kr.rule.callout) {
    emit(d, 'rule', undefined, kr.rule.callout);
    calloutEventId = d.eventSeq;
    calloutLineIdx = d._lines.length - 1;
  }
  const canFold = Boolean(
    d._setFold &&
    !d._setFold.inAutoSet &&
    d._setCtx === d._setFold.setCtx &&
    DIRECT_SET_TRIGGERS.has(kr.rule.trigger.on)
  );
  const foldMeta = canFold ? describeRuleSource(d, kr.key, kr.rule.trigger, kr.rule.callout) : undefined;
  const ownerWeaponId = ownerWeaponIdOfKey(d, kr.key);
  let foldedBaseSum = 0;
  let didWork = false;
  for (const e of kr.rule.effects) {
    const isAutoSetEff = e.do === 'autoSet' || (e.do === 'trigger' && e.kind === 'echo');
    if (isEvoRule && isAutoSetEff && budget) {
      if (budget.evoEchoes >= MAX_EVO_ECHOES_PER_ACTION) continue;
      budget.evoEchoes += 1;
    }
    const res = runEffect(d, e, kr.rule.callout, foldMeta, ownerWeaponId, isHighFreq, kr.key);
    if (res.didWork) didWork = true;
    foldedBaseSum += res.foldedBase;
  }
  if (foldedBaseSum > 0 && calloutEventId !== null) {
    const rounded = Math.round(foldedBaseSum * 10) / 10;
    const ev = d.events.find(e => e.id === calloutEventId);
    if (ev) ev.amount = rounded;
    const line = d._lines[calloutLineIdx];
    if (line) line.amount = rounded;
  }
  if (kr.rule.effects.length > 0 && !didWork) {
    recordRuleZeroOp(d, kr.key);
  }
  d._chain = prev;
  // A weapon's own rule fired: feeds weapon growth, FightMetrics.ownTriggers, `weapon_proc('own')`, `weaponTriggeredThisSet`, and `rally`
  const own = /^w\d+:([^#:]+)(?::right)?#\d+$/.exec(kr.key);
  if (own) {
    const wid = own[1];
    d._turnWeaponsTriggered.add(wid);
    d.fightMetrics.ownTriggers[wid] = (d.fightMetrics.ownTriggers[wid] ?? 0) + 1;
    signalGrowth(d, { on: 'own', weaponId: wid });
    notifyEvoEvent(d, { on: 'own', weaponId: wid });
    enqueue(d, 'weaponProc', undefined, undefined, { weaponId: wid });
    if (
      wid === 'rally-horn' &&
      (kr.rule.callout === 'Rally!' || kr.rule.trigger.on === 'firstSetOfWave' || kr.rule.trigger.on === 'everyNthSet')
    ) {
      enqueue(d, 'rally');
    }
  }
};

const checkFoeBelow = (d: Draft) => {
  if (d.foeHp <= 0 || d.foeMaxHp <= 0) return;
  for (const kr of liveRulesOf(d)) {
    const t = kr.rule.trigger;
    if (t.on !== 'foeBelow' || d.ruleState[kr.key]?.fired) continue;
    if (d.foeHp / d.foeMaxHp >= t.fraction) continue;
    d.ruleState[kr.key] = { ...d.ruleState[kr.key], fired: true };
    fireRule(d, kr, []);
  }
};

/**
 * Resolve every queued fight event (and whatever those cause) against the live rules,
 * including synchronous Fire burn waves so zero cards ever linger `onFire` after an action.
 */
export const drain = (d: Draft) => {
  const outerCtx = d._setCtx;
  const budget: DrainBudget = { collateralCounts: new Map<string, number>(), evoEchoes: 0 };
  const hasPendingFire = () =>
    d.status === 'playing' &&
    d._burnsThisAction < MAX_BURNS_PER_ACTION &&
    d.board.some((c, i) => c.onFire && touchableIdx(d, i));

  do {
    while (d._queue.length) {
      const item = d._queue.shift()!;
      d._setCtx = item.setCtx;
      for (const kr of liveRulesOf(d)) {
        let seen = 0;
        for (const k of item.chain) if (k === kr.key) seen += 1;
        if (seen >= MAX_CHAIN_OCCURRENCES) continue;
        if (triggerMatches(d, kr.key, kr.rule.trigger, item.ev)) fireRule(d, kr, item.chain, budget);
      }
    }
    d._setCtx = outerCtx;
    checkFoeBelow(d);
    if (d._queue.length === 0 && hasPendingFire()) {
      d._hooks.burnPending(d);
      checkFoeBelow(d);
    }
  } while (d._queue.length > 0 || hasPendingFire());

  // Hard invariant: zero cards ever remain burning once an action finishes draining
  // (e.g., if MAX_BURNS_PER_ACTION was reached or a non-touchable card somehow carried onFire).
  if (d.board.some(c => c.onFire)) {
    d.board = d.board.map(c => (c.onFire ? { ...c, onFire: false, fireStartTime: undefined } : c));
    if (d.burnMults && Object.keys(d.burnMults).length > 0) {
      d.burnMults = {};
    }
  }
};

/** An evolution ran out: its `finaleEffects` and `finale` rules fire. */
export const fireFinale = (d: Draft, evoId: string) => {
  if (d.blankEvolutionRules) return;
  const def = getWeaponEvolution(evoId);
  if (!def) return;
  if (def.finaleEffects?.length) {
    const prev = d._chain;
    d._chain = [...prev, `evo:${evoId}`];
    for (const eff of def.finaleEffects) applyEffect(d, eff, def.name, def.weaponId);
    d._chain = prev;
  }
  def.source.rules?.forEach((rule, i) => {
    if (rule.trigger.on === 'finale') fireRule(d, { key: `evo:${evoId}#${i}`, rule }, []);
  });
};

/** Encore Mask: an evolution's opening effects & `evolutionStart` rules fire once more as it ends. */
export const fireOpening = (d: Draft, evoId: string) => {
  if (d.blankEvolutionRules) return;
  const def = getWeaponEvolution(evoId);
  if (!def) return;
  if (def.openingEffects?.length) {
    const prev = d._chain;
    d._chain = [...prev, `evo:${evoId}`];
    for (const eff of def.openingEffects) applyEffect(d, eff, def.name, def.weaponId);
    d._chain = prev;
  }
  def.source.rules?.forEach((rule, i) => {
    if (rule.trigger.on === 'evolutionStart') fireRule(d, { key: `evo:${evoId}#${i}`, rule }, []);
  });
};

/** Idle rules fire once per stretch without a Set. */
export const checkIdle = (d: Draft) => {
  const since = d.elapsedMs - d.lastMatchAtMs;
  for (const kr of liveRulesOf(d)) {
    const t = kr.rule.trigger;
    if (t.on !== 'idle' || d.ruleState[kr.key]?.fired || since < t.ms) continue;
    d.ruleState[kr.key] = { ...d.ruleState[kr.key], fired: true };
    fireRule(d, kr, []);
  }
};

const resetFired = (d: Draft, on: Trigger['on']) => {
  for (const kr of liveRulesOf(d)) {
    if (kr.rule.trigger.on === on && d.ruleState[kr.key]?.fired) d.ruleState[kr.key] = { ...d.ruleState[kr.key], fired: false };
  }
};

export const resetIdleRules = (d: Draft) => resetFired(d, 'idle');
export const resetFoeBelowRules = (d: Draft) => resetFired(d, 'foeBelow');

/** Reset per-wave firing caps (`Rule.maxPerWave`) when advancing to the next wave. */
export const resetWaveRuleCaps = (d: Draft) => {
  for (const key of Object.keys(d.ruleState)) {
    if (d.ruleState[key]?.waveFirings) {
      d.ruleState[key] = { ...d.ruleState[key], waveFirings: 0 };
    }
  }
};

// ─── Effects ────────────────────────────────────────────────────────────────

/**
 * What a scaling effect counts right now (supports all 28 Synergy Graph nodes + live board/combat scales).
 * Cumulative Synergy Graph counters are normalized by `SYNERGY_RULE_DIVISOR` and bounded by
 * `SET_SYNERGY_STEP_CAP` (or `COLLATERAL_SYNERGY_STEP_CAP` on high-frequency collateral triggers).
 */
export const scaleCount = (
  d: Draft,
  per: Scale,
  highFreq = false,
  evoCounterKey?: FightCounterKey
): number => {
  if (SYNERGY_KEYS.has(per)) {
    const attr = per as SynergyAttrId;
    const raw = Math.max(0, d.synergy[attr] ?? 0);
    if (raw <= 0) return 0;
    const div = SYNERGY_RULE_DIVISOR[attr] ?? 1;
    const normalized = div > 1 ? Math.ceil(raw / div) : raw;
    const cap = highFreq ? COLLATERAL_SYNERGY_STEP_CAP : SET_SYNERGY_STEP_CAP;
    return Math.min(cap, normalized);
  }
  switch (per) {
    case 'boardCard': return d.board.length;
    case 'cardsAbove12': return Math.max(0, d.board.length - 12);
    case 'slotsBelow12': return Math.max(0, 12 - d.board.length);
    case 'missingHeart': return d.hearts !== null && d.maxHearts !== null ? Math.max(0, d.maxHearts - d.hearts) : 0;
    case 'heart': return d.hearts ?? 0;
    case 'maxHearts': return d.maxHearts ?? 0;
    case 'coinsDiv5': return Math.floor(d.coins / 5);
    case 'orangeOnBoard': return d.board.filter((c, i) => touchableIdx(d, i) && c.color === 'red').length;
    case 'banishedColors': return effectiveBanishedColors(d).length;
    case 'slotPowerTotal': return (d.slotBonus ?? []).reduce((s, v) => s + Math.max(0, v), 0);
    case 'holosOnBoard': return d.board.filter((c, i) => touchableIdx(d, i) && !!c.holo).length;
    case 'boltsOnBoard': return d.board.filter((c, i) => touchableIdx(d, i) && c.shape === 'squiggle').length;
    case 'tightropeStreak': return d.tightropeStreak ?? 0;
    case 'snowballStacks': return d.gear.snowball;
    case 'evoCounter': return evoCounterKey ? (d.evoCounters?.[evoCounterKey] ?? 0) : 0;
    case 'hint': return d.stats.hints;
    case 'grace': return d.stats.graces;
    case 'link': return d.connections.length;
    case 'combo': return d.combo;
    case 'bonusCard': return d.board.filter(c => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || !!c.holo).length;
    case 'burning': return d.board.filter(c => c.onFire).length;
    case 'evolution':
    case 'activeEvos':
      return activeWeaponEvolutions(d.weaponEvolutions).length;
    case 'grudgeReleased': return d._setCtx?.grudgeReleased ?? 0;
    default: return 0;
  }
};

/** Turn random (or `area`) plain cards into Power, Gold, or Holo cards. */
const convertCards = (d: Draft, to: 'power' | 'gold' | 'holo', count: number, area?: Extract<Effect, { do: 'convert' }>['area']) => {
  const pool = area
    ? areaIndices(d, area).filter(i => touchableIdx(d, i) && isSelectable(d.board[i]) && !d.board[i].snare)
    : d.board
        .map((c, i) => {
          if (!touchableIdx(d, i) || !isSelectable(c) || c.snare) return -1;
          if (to === 'holo') return c.holo ? -1 : i;
          return !c.bonusPoints && !c.bonusMoney ? i : -1;
        })
        .filter(i => i >= 0);
  const chosen = area ? pool.slice(0, Math.max(count, pool.length)) : d._rng.shuffle(pool).slice(0, count);
  if (!chosen.length) return;
  const set = new Set(chosen);
  const powerBonus = powerCardBonusFor(d);
  d.board = d.board.map((c, i) => {
    if (!set.has(i)) return c;
    if (to === 'holo') return { ...c, holo: true };
    if (to === 'power') return { ...c, bonusPoints: (c.bonusPoints ?? 0) + powerBonus };
    return { ...c, bonusMoney: BASE_RULES.coinCardValue };
  });
  if (to === 'holo') {
    syncLiveSynergy(d);
    emit(d, 'holo_spawn', chosen.length, 'holo', { slots: chosen });
  } else {
    emit(d, 'fetch', chosen.length, to, { slots: chosen });
  }
};

const WEAPON_KIND: Partial<Record<Effect['do'], WeaponTriggerKind>> = {
  explode: 'explosion',
  laser: 'laser',
  ricochet: 'ricochet',
  ignite: 'fire',
  heal: 'heal',
  coins: 'coin',
  time: 'time',
  hint: 'hint',
  grace: 'grace',
  xp: 'xp',
  growBoard: 'growth',
};

/** What a bare weapon trigger does when a rule fires one (`{ do: 'trigger' }`). */
const triggerEffect = (d: Draft, kind: WeaponTriggerKind): Effect | 'autoSet' => {
  switch (kind) {
    case 'explosion': return { do: 'explode', area: { shape: 'block', cols: 2, rows: 1 } };
    case 'laser': return { do: 'laser', area: { shape: 'row' } };
    case 'fire': return { do: 'ignite', count: 1 };
    case 'ricochet': return { do: 'ricochet', count: 2 };
    case 'echo': return 'autoSet';
    case 'heal': return { do: 'heal', amount: 1 };
    case 'coin': return { do: 'coins', amount: 1 };
    case 'time': return { do: 'time', seconds: d.stats.timeGainAmount || 3 };
    case 'hint': return { do: 'hint', amount: 1 };
    case 'grace': return { do: 'grace', amount: 1 };
    case 'xp': return { do: 'xp', amount: 1 };
    case 'growth': return { do: 'growBoard', count: 1 };
  }
};

/**
 * Run a weapon effect's behaviour once, without queuing its trigger.
 * Returns `false` when `growBoard` added 0 cards (already at `MAX_BOARD = 21` overflow)
 * so callers do not fire fake `weapon('growth')` cascades on a capped board.
 */
export const runWeaponEffect = (d: Draft, e: Effect): boolean => {
  switch (e.do) {
    case 'explode': destroyCards(d, areaIndices(d, e.area), 'explosion'); return true;
    case 'laser': destroyCards(d, areaIndices(d, e.area), 'laser', { bonusDamage: e.bonusDamage }); return true;
    case 'ricochet': destroyCards(d, areaIndices(d, { shape: 'random', count: e.count }), 'ricochet'); return true;
    case 'ignite': igniteCards(d, e.count, d._setMultiplier, e.target ?? 'random'); return true;
    case 'heal': heal(d, e.amount); return true;
    case 'coins': addCoins(d, e.amount); return true;
    case 'time': addTime(d, e.seconds); return true;
    case 'hint': addHints(d, e.amount); return true;
    case 'grace': addGraces(d, e.amount); return true;
    case 'xp': {
      const times = e.per ? scaleCount(d, e.per) : 1;
      addXp(d, e.amount * times);
      return true;
    }
    case 'growBoard': return growBoard(d, e.count) > 0;
    case 'trigger': {
      const inner = triggerEffect(d, e.kind);
      if (inner === 'autoSet') {
        d.fightMetrics.echoes += 1;
        bumpSynergy(d, 'echoes', 1);
        d._hooks.autoSet(d, { priority: e.priority });
        return true;
      }
      return runWeaponEffect(d, inner);
    }
    default: return true;
  }
};

/** Spend one queued double, if any. */
export const takeDouble = (d: Draft): boolean => {
  if (d.doubleNext <= 0) return false;
  d.doubleNext -= 1;
  d.fightMetrics.doubledTriggers += 1;
  bumpSynergy(d, 'echoes', 1);
  emit(d, 'doubled', d.doubleNext, '×2');
  signalGrowth(d, { on: 'doubled' });
  notifyEvoEvent(d, { on: 'resource', action: 'double_triggered' });
  return true;
};

/**
 * A weapon effect happened outside the rules (GameBoard rolled it on a Set).
 * Queue its trigger; if a double is waiting, `replay` runs once more.
 */
export const weaponFired = (d: Draft, kind: WeaponTriggerKind, replay?: Effect) => {
  enqueue(d, 'weapon', kind);
  if (replay && takeDouble(d)) {
    const replayed = runWeaponEffect(d, replay);
    if (kind !== 'growth' || replayed) enqueue(d, 'weapon', kind);
  }
};

/** Mutate permanent fight-long weapon/rule scaling (`addFightScaling`). */
const applyFightScaling = (d: Draft, e: Extract<Effect, { do: 'addFightScaling' }>, ruleKey?: string): boolean => {
  const fs = (d.fightScaling = {
    ...(d.fightScaling ?? {}),
    onceGuards: { ...(d.fightScaling?.onceGuards ?? {}) },
  });
  const guardKey = `${ruleKey ?? 'scaling'}:${e.stat}`;
  if (e.oncePerFight && fs.onceGuards![guardKey]) return false;

  const cap = e.cap ?? Infinity;
  const applyDelta = (cur: number, defaultBase = 0): number => {
    let next = cur;
    if (e.multiply !== undefined) next = (cur || defaultBase) * e.multiply;
    if (e.amount !== undefined) next = next + e.amount;
    return Math.min(cap, next);
  };

  switch (e.stat) {
    case 'rallyDamage':
      if (e.multiply !== undefined) fs.rallyDamageMult = Math.min(cap, (fs.rallyDamageMult ?? 1) * e.multiply);
      if (e.amount !== undefined) fs.rallyDamageBonus = Math.min(cap, (fs.rallyDamageBonus ?? 0) + e.amount);
      break;
    case 'echoChance': fs.echoChanceBonus = applyDelta(fs.echoChanceBonus ?? 0); break;
    case 'burnDamage': fs.burnDamageBonus = applyDelta(fs.burnDamageBonus ?? 0); break;
    case 'laserDamage': fs.laserDamageBonus = applyDelta(fs.laserDamageBonus ?? 0); break;
    case 'blastDamage': fs.blastDamageBonus = applyDelta(fs.blastDamageBonus ?? 0); break;
    case 'magnetDamage': fs.magnetDamageBonus = applyDelta(fs.magnetDamageBonus ?? 0); break;
    case 'sameNumberDamage': fs.sameNumberDamageBonus = applyDelta(fs.sameNumberDamageBonus ?? 0); break;
    case 'glassDamage': fs.glassDamageBonus = applyDelta(fs.glassDamageBonus ?? 0); break;
    case 'bargainDamage': fs.bargainDamageBonus = applyDelta(fs.bargainDamageBonus ?? 0); break;
    case 'thornDamage': fs.thornDamageBonus = applyDelta(fs.thornDamageBonus ?? 0); break;
    case 'decoyDamage': fs.decoyDamageBonus = applyDelta(fs.decoyDamageBonus ?? 0); break;
    case 'fuseDamage': fs.fuseDamageBonus = applyDelta(fs.fuseDamageBonus ?? 0); break;
    case 'iceDamage': fs.iceDamageBonus = applyDelta(fs.iceDamageBonus ?? 0); break;
    case 'wildChance': fs.wildChanceBonus = applyDelta(fs.wildChanceBonus ?? 0); break;
    case 'linkDamageMult': fs.linkDamageMult = applyDelta(fs.linkDamageMult ?? 1, 1); break;
    case 'maxHints': {
      const before = fs.maxHintsBonus ?? 0;
      const next = applyDelta(before);
      const diff = Math.max(0, Math.round(next - before));
      fs.maxHintsBonus = next;
      if (diff > 0) d.stats = { ...d.stats, maxHints: d.stats.maxHints + diff };
      break;
    }
    case 'hintBridgeChance': fs.hintBridgeChanceBonus = applyDelta(fs.hintBridgeChanceBonus ?? 0); break;
    case 'tomeDamage': fs.tomeDamageBonus = applyDelta(fs.tomeDamageBonus ?? 0); break;
    case 'cascadeEchoDamage': fs.cascadeEchoDamageBonus = applyDelta(fs.cascadeEchoDamageBonus ?? 0); break;
    case 'setBaseDamage':
      if (e.amount) d.fightBaseDamageBonus += e.amount;
      break;
  }

  if (e.oncePerFight) fs.onceGuards![guardKey] = true;
  emit(d, 'power_up', e.amount ?? e.multiply ?? 1, e.stat);
  return true;
};

const runEffect = (
  d: Draft,
  e: Effect,
  label?: string,
  foldMeta?: FoldedRuleItem,
  ownerWeaponId?: string,
  isHighFreq = false,
  ruleKey?: string
): { didWork: boolean; foldedBase: number } => {
  const kind = e.do === 'trigger' ? e.kind : WEAPON_KIND[e.do];
  if (kind) {
    const times = takeDouble(d) ? 2 : 1;
    let ran = false;
    const noRift = e.do === 'time' ? Boolean(e.noRiftRetrigger) : false;
    for (let i = 0; i < times; i++) {
      if (e.do === 'xp' && e.per && e.amount * scaleCount(d, e.per, isHighFreq) <= 0) continue;
      const didTrigger = runWeaponEffect(d, e);
      if (kind !== 'growth' || didTrigger) {
        enqueue(d, 'weapon', kind, undefined, noRift ? { noRiftRetrigger: true } : undefined);
      }
      ran = true;
    }
    return { didWork: ran, foldedBase: 0 };
  }

  switch (e.do) {
    case 'damage': {
      const isSynergyScaled = Boolean(e.per && SYNERGY_KEYS.has(e.per));
      const times = e.per ? scaleCount(d, e.per, isHighFreq, e.evoCounterKey) : 1;
      if (times <= 0 || e.amount <= 0) return { didWork: false, foldedBase: 0 };
      let baseAmt = e.amount;
      // Apply permanent fight-long weapon scaling for Rally Horn & Scholar's Tome
      if (ownerWeaponId === 'rally-horn' && ruleKey && !ruleKey.startsWith('evo:')) {
        baseAmt = (baseAmt + (d.fightScaling?.rallyDamageBonus ?? 0)) * (d.fightScaling?.rallyDamageMult ?? 1);
      } else if (ownerWeaponId === 'scholars-tome' && ruleKey && !ruleKey.startsWith('evo:')) {
        baseAmt += d.fightScaling?.tomeDamageBonus ?? 0;
      }
      let rawBase = baseAmt * times;
      if (isSynergyScaled) {
        const dmgCap = isHighFreq ? COLLATERAL_SYNERGY_DAMAGE_CAP : SET_SYNERGY_DAMAGE_CAP;
        rawBase = Math.min(dmgCap, rawBase);
      }
      if (e.cap !== undefined) rawBase = Math.min(e.cap, rawBase);
      if (foldMeta && d._setFold && !d._setFold.inAutoSet) {
        foldSetRuleDamage(d, rawBase, foldMeta);
        return { didWork: true, foldedBase: rawBase };
      }
      const dealt = dealDamage(d, rawBase * d._setMultiplier * foeMultiplier(d));
      if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Bonus');
      return { didWork: dealt > 0, foldedBase: 0 };
    }
    case 'cashIn': {
      const held = e.resource === 'hints' ? d.stats.hints : d.stats.graces;
      if (held <= 0) return { didWork: false, foldedBase: 0 };
      d.stats = { ...d.stats, [e.resource]: 0 };
      const rawBase = held * e.damageEach;
      if (foldMeta && d._setFold && !d._setFold.inAutoSet) {
        foldSetRuleDamage(d, rawBase, foldMeta);
        return { didWork: true, foldedBase: rawBase };
      }
      const dealt = dealDamage(d, rawBase * d._setMultiplier * foeMultiplier(d));
      emit(d, 'hit', dealt, label ?? 'Cash in');
      return { didWork: dealt > 0, foldedBase: 0 };
    }
    case 'convert': convertCards(d, e.to, e.count, e.area); return { didWork: true, foldedBase: 0 };
    case 'markCard': return { didWork: markCards(d, e.count) > 0, foldedBase: 0 };
    case 'shield':
      d.freeMistakesLeft += e.count;
      bumpSynergy(d, 'vitality', e.count);
      emit(d, 'free_mistake', d.freeMistakesLeft);
      return { didWork: true, foldedBase: 0 };
    case 'cleanse': cleanseBoard(d); return { didWork: true, foldedBase: 0 };
    case 'empowerBoard': empowerBoard(d, e.amount); return { didWork: true, foldedBase: 0 };
    case 'empowerSlots': return { didWork: empowerSlots(d, e.amount, e.target) > 0, foldedBase: 0 };
    case 'drainSlotPower': {
      const bonus = d.slotBonus ?? [];
      const nonZeroSlots: number[] = [];
      let total = 0;
      bonus.forEach((v, idx) => {
        if (v > 0) {
          total += v;
          nonZeroSlots.push(idx);
        }
      });
      if (total <= 0) return { didWork: false, foldedBase: 0 };
      d.slotBonus = bonus.map(() => 0);
      emit(d, 'slot_drain', total, undefined, { slots: nonZeroSlots });
      if (e.mode === 'next_set_mult_damage') {
        const rawBase = total * (e.damageMult ?? 2.5);
        if (foldMeta && d._setFold && !d._setFold.inAutoSet) {
          foldSetRuleDamage(d, rawBase, foldMeta);
          return { didWork: true, foldedBase: rawBase };
        }
        const dealt = dealDamage(d, rawBase * d._setMultiplier * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Slot Drain!');
      } else {
        const coins = Math.round(total * (e.coinMult ?? 2));
        if (coins > 0) addCoins(d, coins);
        const baseAdd = Math.floor(total / 10) * (e.baseDamagePerTen ?? 2);
        if (baseAdd > 0) d.fightBaseDamageBonus += baseAdd;
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'shrinkBoard': return { didWork: shrinkBoard(d, e.count, e.damagePerPruned ?? 0) > 0, foldedBase: 0 };
    case 'wipeBoard': return { didWork: wipeBoard(d, { noCoinRefund: e.noCoinRefund }), foldedBase: 0 };
    case 'cancelNextWipe':
      d.pendingWipeCancels = (d.pendingWipeCancels ?? 0) + 1;
      return { didWork: true, foldedBase: 0 };
    case 'makeSticky': {
      const n = d.board.length;
      const all = d.board.map((_, i) => i).filter(i => touchableIdx(d, i) && isSelectable(d.board[i]));
      let slots: number[] = [];
      if (e.target === 'all') {
        slots = all;
      } else if (e.target === 'random') {
        slots = d._rng.shuffle(all).slice(0, e.count ?? 1);
      } else if (e.target === 'row') {
        slots = areaIndices(d, { shape: 'row' }).filter(i => touchableIdx(d, i));
      } else if (e.target === 'right_col') {
        slots = all.filter(i => i % GRID_COLS === GRID_COLS - 1);
      } else if (e.target === 'hinted') {
        const hinted = d.board.map((c, i) => (c.isHint && touchableIdx(d, i) ? i : -1)).filter(i => i >= 0);
        slots = hinted.length > 0 ? hinted : d._rng.shuffle(all).slice(0, e.count ?? 3);
      } else if (e.target === 'wilds') {
        slots = all.filter(i => !!d.board[i].isWild);
      } else if (e.target === 'chained_partner') {
        slots = d._lastEventSlots.filter(i => i >= 0 && i < n && touchableIdx(d, i));
      }
      if (slots.length === 0) return { didWork: false, foldedBase: 0 };
      const addHp = e.extraHealth ?? 1;
      const bonusCoins = mods(d).markedCardBonusCoins ?? 0;
      updateCards(d, slots, c => ({
        ...c,
        health: (c.health ?? 1) + addHp,
        ...(e.bounty ? { bounty: (c.bounty ?? 0) + e.bounty } : {}),
        ...(e.alsoMark ? { marked: true, ...(bonusCoins > 0 ? { bonusMoney: (c.bonusMoney ?? 0) + bonusCoins } : {}) } : {}),
      }));
      bumpSynergy(d, 'sticky', slots.length);
      if (e.alsoMark) bumpSynergy(d, 'marks', slots.length);
      emit(d, e.asPinata ? 'pinata' : 'sticky_applied', slots.length, undefined, { slots });
      return { didWork: true, foldedBase: 0 };
    }
    case 'stripSticky': {
      let slots: number[] = [];
      if (e.target === 'tar_row') {
        const rows = tarRows(d);
        slots = d.board
          .map((c, i) => (touchableIdx(d, i) && rows.includes(Math.floor(i / GRID_COLS)) && ((c.health ?? 1) > 1 || c.tar !== undefined) ? i : -1))
          .filter(i => i >= 0);
      } else if (e.target === 'linked') {
        const linked = d._lastDestroyedLinkSlots.length > 0
          ? d._lastDestroyedLinkSlots
          : [...new Set(d.connections.flatMap(c => [c.positionA, c.positionB]))];
        slots = linked.filter(i => i >= 0 && i < d.board.length && touchableIdx(d, i) && ((d.board[i].health ?? 1) > 1 || d.board[i].tar !== undefined));
      } else if (e.target === 'burned') {
        slots = d._lastBurnedSlots.filter(i => i >= 0 && i < d.board.length && touchableIdx(d, i) && ((d.board[i].health ?? 1) > 1 || d.board[i].tar !== undefined));
      } else {
        slots = d.board
          .map((c, i) => (touchableIdx(d, i) && ((c.health ?? 1) > 1 || c.tar !== undefined) ? i : -1))
          .filter(i => i >= 0);
      }
      if (slots.length === 0) return { didWork: false, foldedBase: 0 };
      updateCards(d, slots, c => {
        const { tar: _t, ...rest } = c;
        return { ...rest, health: 1 };
      });
      bumpSynergy(d, 'sticky', slots.length);
      emit(d, 'sticky_stripped', slots.length, undefined, { slots });
      if (e.damageEach && e.damageEach > 0) {
        const dealt = dealDamage(d, slots.length * e.damageEach * d._setMultiplier * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Unstuck!', { slots });
      }
      if (e.igniteRow && slots.length > 0) {
        d._lastTriggerSlot = slots[0];
        igniteCards(d, GRID_COLS, d._setMultiplier, 'row');
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'purgeMarks': {
      if (e.claimWanted) {
        return { didWork: claimWantedCards(d) > 0, foldedBase: 0 };
      }
      const markedSlots = d.board
        .map((c, i) => (touchableIdx(d, i) && (c.marked || c.magnet) ? i : -1))
        .filter(i => i >= 0);
      if (markedSlots.length === 0) return { didWork: false, foldedBase: 0 };
      updateCards(d, markedSlots, c => ({ ...c, marked: false }));
      if (e.damageEach && e.damageEach > 0) {
        const dealt = dealDamage(d, markedSlots.length * e.damageEach * d._setMultiplier * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Purge Marks!', { slots: markedSlots });
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'quenchFires': {
      const burning = d.board.map((c, i) => (c.onFire ? i : -1)).filter(i => i >= 0);
      if (burning.length > 0) {
        updateCards(d, burning, c => ({ ...c, onFire: false, fireStartTime: undefined }));
        if (e.bonusDamage && e.bonusDamage > 0) {
          const dealt = dealDamage(d, e.bonusDamage * d._setMultiplier * foeMultiplier(d));
          if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Fire Quenched!', { slots: burning });
        }
        if (e.healAmount && e.healAmount > 0) heal(d, e.healAmount);
        if (e.hintAmount && e.hintAmount > 0) addHints(d, e.hintAmount);
        if (e.graceAmount && e.graceAmount > 0) addGraces(d, e.graceAmount);
        return { didWork: true, foldedBase: 0 };
      }
      // Arm quench for the next Fire cascade (e.g. Time Drop Patient Dew)
      d.ruleState.__quenchNextFire = { fired: true, matchCount: e.bonusDamage ?? 0 };
      return { didWork: true, foldedBase: 0 };
    }
    case 'snapAllLinks': {
      const snapped = d.connections.length;
      if (snapped === 0) return { didWork: false, foldedBase: 0 };
      const linkSlots = [...new Set(d.connections.flatMap(c => [c.positionA, c.positionB]))];
      for (const conn of d.connections) recordDestroyedLink(d, conn);
      d.connections = [];
      d._lastDestroyedLinkSlots = linkSlots;
      d.fightMetrics.linksDestroyed += snapped;
      bumpSynergy(d, 'links', snapped);
      const dealt = dealDamage(d, snapped * e.damagePerLink * d._setMultiplier * foeMultiplier(d));
      emit(d, 'links_snapped', dealt, String(snapped), { slots: linkSlots });
      if (e.wipeAtCount && snapped >= e.wipeAtCount) {
        wipeBoard(d);
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'drainHolo': {
      const holoSlots = d.board
        .map((c, i) => (touchableIdx(d, i) && c.holo ? i : -1))
        .filter(i => i >= 0);
      if (holoSlots.length === 0) return { didWork: false, foldedBase: 0 };
      const chosen =
        e.count === 'all'
          ? holoSlots
          : d._lastDrainedHoloSlots.some(s => holoSlots.includes(s))
            ? d._lastDrainedHoloSlots.filter(s => holoSlots.includes(s)).slice(0, e.count)
            : d._rng.shuffle(holoSlots).slice(0, e.count);
      if (chosen.length === 0) return { didWork: false, foldedBase: 0 };
      updateCards(d, chosen, c => ({ ...c, holo: false }));
      d._lastDrainedHoloSlots = chosen;
      syncLiveSynergy(d);
      emit(d, 'holo_drained', chosen.length, undefined, { slots: chosen });
      if (e.damageEach && e.damageEach > 0) {
        const dealt = dealDamage(d, chosen.length * e.damageEach * d._setMultiplier * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Holo Drain!', { slots: chosen });
      }
      if (e.slotBonusEach && e.slotBonusEach > 0) {
        empowerSlotsByIndices(d, chosen, e.slotBonusEach);
      }
      if (e.permanentLaserBonus && e.permanentLaserBonus > 0) {
        applyFightScaling(d, { do: 'addFightScaling', stat: 'laserDamage', amount: e.permanentLaserBonus }, ruleKey);
      }
      if (e.firePerpLaser) {
        const slot = chosen[0];
        const col = slot % GRID_COLS;
        const colSlots = d.board.map((_, i) => i).filter(i => i % GRID_COLS === col);
        destroyCards(d, colSlots, 'laser');
        enqueue(d, 'weapon', 'laser');
      }
      if (e.refireLeftCount && e.refireLeftCount > 0 && d._hooks.refireLeftWeapon) {
        d._hooks.refireLeftWeapon(d, e.refireLeftCount);
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'spendCoins': {
      if (e.amount <= 0) return { didWork: false, foldedBase: 0 };
      if (e.requireHeld && d.coins < e.amount) return { didWork: false, foldedBase: 0 };
      const spent = Math.min(d.coins, e.amount);
      if (spent <= 0) return { didWork: false, foldedBase: 0 };
      d.coins -= spent;
      d.coinsSpentThisFight = (d.coinsSpentThisFight ?? 0) + spent;
      d.fightMetrics.coinsSpent += spent;
      emit(d, 'coins_spent', spent);
      enqueue(d, 'coinSpent');
      for (const inner of e.thenEffects ?? []) runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey);
      return { didWork: true, foldedBase: 0 };
    }
    case 'forfeitGrace': {
      const held = d.stats.graces;
      const needed = e.minRequired ?? (e.count === 'all' ? 1 : e.count);
      if (held < needed) return { didWork: false, foldedBase: 0 };
      const spent = e.count === 'all' ? held : Math.min(held, e.count);
      if (spent <= 0) return { didWork: false, foldedBase: 0 };
      d.stats = { ...d.stats, graces: held - spent };
      enqueue(d, 'graceForfeited');
      for (const inner of e.thenEffects ?? []) runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey);
      return { didWork: true, foldedBase: 0 };
    }
    case 'forfeitHints': {
      const held = d.stats.hints;
      const needed = e.minRequired ?? (e.count === 'all' ? 1 : e.count);
      if (held < needed) return { didWork: false, foldedBase: 0 };
      const rawSpent = e.count === 'all' ? held : Math.min(held, e.count);
      const spent = e.maxSpent !== undefined ? Math.min(rawSpent, e.maxSpent) : rawSpent;
      if (spent <= 0) return { didWork: false, foldedBase: 0 };
      d.stats = { ...d.stats, hints: held - spent };
      if (e.echoPerSpent) {
        for (let k = 0; k < spent; k++) {
          d.fightMetrics.echoes += 1;
          bumpSynergy(d, 'echoes', 1);
          d._hooks.autoSet(d);
        }
      }
      for (const inner of e.thenEffects ?? []) runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey);
      return { didWork: true, foldedBase: 0 };
    }
    case 'cutMaxHearts': {
      const minRem = e.minRemaining ?? 1;
      if (d.maxHearts === null || d.maxHearts < minRem + e.amount) return { didWork: false, foldedBase: 0 };
      d.maxHearts = Math.max(minRem, d.maxHearts - e.amount);
      if (d.hearts !== null) d.hearts = Math.min(d.hearts, d.maxHearts);
      bumpSynergy(d, 'max_hearts', 1);
      if (e.damagePerRemaining && e.damagePerRemaining > 0) {
        const dealt = dealDamage(d, d.maxHearts * e.damagePerRemaining * d._setMultiplier * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Sacrifice!');
      }
      if (e.healToFull) heal(d, 'full');
      return { didWork: true, foldedBase: 0 };
    }
    case 'sacrificeHeart': {
      const minRem = e.minRemaining ?? 1;
      if (d.hearts === null || d.hearts < minRem + e.amount) return { didWork: false, foldedBase: 0 };
      hurt(d, e.amount, { bypassWaveShield: true });
      for (const inner of e.thenEffects ?? []) runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey);
      return { didWork: true, foldedBase: 0 };
    }
    case 'triggerShading': return { didWork: triggerShading(d, e.ms), foldedBase: 0 };
    case 'quenchShading': {
      const didQuench = quenchShading(d);
      if (!didQuench) return { didWork: false, foldedBase: 0 };
      if (e.bonusDamage && e.bonusDamage > 0) {
        const dealt = dealDamage(d, e.bonusDamage * d._setMultiplier * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Flat World!');
      }
      if (e.hintAmount && e.hintAmount > 0) addHints(d, e.hintAmount);
      if (e.healAmount && e.healAmount > 0) heal(d, e.healAmount);
      if (e.triggerLaser) {
        destroyCards(d, areaIndices(d, { shape: 'row' }), 'laser');
        enqueue(d, 'weapon', 'laser');
      }
      if (e.triggerEcho) {
        d.fightMetrics.echoes += 1;
        bumpSynergy(d, 'echoes', 1);
        d._hooks.autoSet(d);
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'setRefillBias': {
      d.refillBias = {
        bias: { ...e.bias },
        scope: e.scope ?? 'next_refill',
      };
      return { didWork: true, foldedBase: 0 };
    }
    case 'transformBoardCards': {
      let slots: number[] = [];
      if (e.target === 'random_row') {
        slots = areaIndices(d, { shape: 'row' }).filter(i => touchableIdx(d, i));
      } else if (e.target === 'matched_row') {
        slots = areaIndices(d, { shape: 'matched_row' }).filter(i => touchableIdx(d, i));
      } else if (e.target === 'all_of_shape' && e.fromShape) {
        slots = d.board
          .map((c, i) => (touchableIdx(d, i) && c.shape === e.fromShape ? i : -1))
          .filter(i => i >= 0);
      } else if (e.target === 'flipped_fog') {
        slots = d.board
          .map((c, i) => (touchableIdx(d, i) && c.isFaceDown && c.fogFlipAt !== undefined ? i : -1))
          .filter(i => i >= 0);
      } else if (e.target === 'decoy_pairs') {
        const decoyIds = new Set<string>();
        for (const c of d.board) {
          if (c.decoyOf) {
            decoyIds.add(c.id);
            decoyIds.add(c.decoyOf);
          }
        }
        slots = d.board.map((c, i) => (touchableIdx(d, i) && decoyIds.has(c.id) ? i : -1)).filter(i => i >= 0);
      } else if (e.target === 'new_magnet') {
        slots = d._newMagnetSlot !== null && touchableIdx(d, d._newMagnetSlot)
          ? [d._newMagnetSlot]
          : d.board.map((c, i) => (touchableIdx(d, i) && c.magnet ? i : -1)).filter(i => i >= 0);
      } else {
        const pool = d.board.map((c, i) => (touchableIdx(d, i) && isSelectable(c) ? i : -1)).filter(i => i >= 0);
        slots = d._rng.shuffle(pool).slice(0, e.count ?? 1);
      }
      if (slots.length === 0) return { didWork: false, foldedBase: 0 };
      const bonusCoins = mods(d).markedCardBonusCoins ?? 0;
      updateCards(d, slots, c => {
        let next = c;
        if (e.target === 'flipped_fog') {
          const { fogFlipAt: _f, fogBonus, ...rest } = next;
          next = {
            ...rest,
            isFaceDown: false,
            bonusPoints: (rest.bonusPoints ?? 0) + Math.round(fogBonus ?? 0),
          };
        }
        if (e.toShape) next = { ...next, shape: e.toShape };
        if (e.toColor) next = { ...next, color: e.toColor };
        if (e.makeHolo) next = { ...next, holo: true };
        if (e.makeWild) next = { ...clearCardLocks(next), isWild: true };
        if (e.makeMarked) {
          next = {
            ...next,
            marked: true,
            ...(bonusCoins > 0 ? { bonusMoney: (next.bonusMoney ?? 0) + bonusCoins } : {}),
          };
        }
        return next;
      });
      if (!hasAnySet(d.board, d.attributes)) {
        const fixed = [...d.board];
        ensureBoardHasSet(d, fixed, slots, { skipFoeDrawEffects: true });
        d.board = fixed;
      }
      if (e.makeHolo) syncLiveSynergy(d);
      if (e.makeMarked) bumpSynergy(d, 'marks', slots.length);
      if (e.bonusSeconds && e.bonusSeconds > 0) addTime(d, e.bonusSeconds);
      if (e.echoPerDischarged && e.echoPerDischarged.divisor > 0) {
        const echoes = Math.min(e.echoPerDischarged.maxEchoes, Math.floor(slots.length / e.echoPerDischarged.divisor));
        for (let k = 0; k < echoes; k++) {
          d.fightMetrics.echoes += 1;
          bumpSynergy(d, 'echoes', 1);
          d._hooks.autoSet(d);
        }
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'endEvolution':
      return { didWork: endEvolution(d, e.weaponId ?? ownerWeaponId), foldedBase: 0 };
    case 'upgradeParryToPerfect':
      d.ruleState.__upgradeNextParryPerfect = { fired: true };
      return { didWork: true, foldedBase: 0 };
    case 'widenParryWindow':
      d.nextParryWindowBonusPct = (d.nextParryWindowBonusPct ?? 0) + e.pct;
      return { didWork: true, foldedBase: 0 };
    case 'suppressNextEcho': {
      const cur = d.ruleState.__suppressNextEcho?.matchCount ?? 0;
      const cap = e.bankMax ?? 3;
      d.ruleState.__suppressNextEcho = { fired: true, matchCount: Math.min(cap, cur + 1) };
      return { didWork: true, foldedBase: 0 };
    }
    case 'releaseBankedEchoes': {
      const banked = d.bankedEchoes ?? 0;
      if (banked <= 0) return { didWork: false, foldedBase: 0 };
      const count = Math.min(banked, e.max ?? banked);
      d.bankedEchoes = Math.max(0, banked - count);
      d.evoCounters = { ...(d.evoCounters ?? {}), bankedEchoes: d.bankedEchoes };
      if (e.wipeAtCount && count >= e.wipeAtCount) {
        wipeBoard(d);
      } else {
        for (let k = 0; k < count; k++) {
          d.fightMetrics.echoes += 1;
          bumpSynergy(d, 'echoes', 1);
          d._hooks.autoSet(d, { bypassBank: true });
        }
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'addFightScaling':
      return { didWork: applyFightScaling(d, e, ruleKey), foldedBase: 0 };
    case 'resetCombo': {
      const stepsLost = d.combo > 1 ? d.combo : (d.bonusCombo ?? 0);
      d.combo = 0;
      d.bonusCombo = 0;
      d.passive.hotStreak = false;
      syncLiveSynergy(d);
      if (e.damagePerStep && e.damagePerStep > 0 && stepsLost > 0) {
        const dealt = dealDamage(d, stepsLost * e.damagePerStep * d._setMultiplier * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Combo Cash-In!');
      }
      if (e.empowerAllSlots && e.empowerAllSlots > 0) {
        empowerSlots(d, e.empowerAllSlots, 'all');
      }
      if (e.laserRow) {
        const rowSlots = areaIndices(d, { shape: 'row' });
        destroyCards(d, rowSlots, 'laser');
        enqueue(d, 'weapon', 'laser');
      }
      if (e.addHint && e.addHint > 0) addHints(d, e.addHint);
      if (e.addSeconds && e.addSeconds > 0) addTime(d, e.addSeconds);
      if (e.healAmount && e.healAmount > 0) {
        const healCapKey = `${ruleKey ?? 'resetCombo'}:heals`;
        const usedHeals = d.ruleState[healCapKey]?.evoFirings ?? 0;
        if (e.maxHealPerEvo === undefined || usedHeals < e.maxHealPerEvo) {
          d.ruleState[healCapKey] = { ...d.ruleState[healCapKey], evoFirings: usedHeals + 1 };
          heal(d, e.healAmount);
        }
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'resetSnowball': {
      const stacks = d.gear.snowball;
      if (stacks <= 0) return { didWork: false, foldedBase: 0 };
      d.gear.snowball = 0;
      const dealt = dealDamage(d, stacks * e.damagePerStack * d._setMultiplier * foeMultiplier(d));
      if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Avalanche!');
      if (e.triggerWipe) wipeBoard(d);
      return { didWork: true, foldedBase: 0 };
    }
    case 'addSnowball': {
      if (e.amount <= 0) return { didWork: false, foldedBase: 0 };
      const cap = Math.max(12, Math.round(mods(d).snowballMax ?? 12));
      d.gear.snowball = Math.min(cap, d.gear.snowball + e.amount);
      return { didWork: true, foldedBase: 0 };
    }
    case 'shatterGlass':
      return { didWork: shatterGlassIntentional(d, { nextSetMult: e.nextSetMult, blastArea: e.blastArea }), foldedBase: 0 };
    case 'shatterColor': {
      const targetColor = d._setCtx?.setColor;
      if (!targetColor) return { didWork: false, foldedBase: 0 };
      const matching = d.board
        .map((c, i) => (touchableIdx(d, i) && c.color === targetColor ? i : -1))
        .filter(i => i >= 0);
      if (matching.length === 0) return { didWork: false, foldedBase: 0 };
      if (e.wipeThreshold && matching.length >= e.wipeThreshold) {
        wipeBoard(d);
      } else {
        destroyCards(d, matching, 'explosion');
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'shatterRusted':
      return { didWork: shatterRustedCards(d, { triggerWipe: e.triggerWipe, noCoinRefund: e.noCoinRefund }) > 0, foldedBase: 0 };
    case 'detonateFuses':
      return { didWork: detonateFuses(d, e.triggerWipe) > 0, foldedBase: 0 };
    case 'defuseFuses':
      return { didWork: defuseFuses(d, { healIfAny: e.healIfAny, hintIfAny: e.hintIfAny }) > 0, foldedBase: 0 };
    case 'unlockAllCurses':
      return { didWork: unlockAllCurses(d, e.damageEach) > 0, foldedBase: 0 };
    case 'sproutThorns':
      return { didWork: sproutThorns(d, e.count, e.bonusDamage) > 0, foldedBase: 0 };
    case 'duplicateCards':
      return { didWork: duplicateBoardCards(d, e.count, { makeSticky: e.makeSticky, bounty: e.bounty }) > 0, foldedBase: 0 };
    case 'spawnChests':
      return { didWork: spawnChests(d, e.count) > 0, foldedBase: 0 };
    case 'passHotPotato':
      return { didWork: passHotPotato(d, e.damage, e.empowerSlot), foldedBase: 0 };
    case 'cleanseOneHazard': {
      const hazards = d.board
        .map((c, i) => (touchableIdx(d, i) && isCardLiveHazard(c) ? i : -1))
        .filter(i => i >= 0);
      if (hazards.length > 0) {
        const slot = d._rng.pick(hazards);
        const targetId = d.board[slot].id;
        updateCards(d, [slot], c => ({
          ...clearCardLocks(c),
          frozen: undefined,
          hasBomb: false,
          bombTimer: undefined,
          hasCountdown: false,
          countdownTimer: undefined,
          snare: undefined,
          thornAt: undefined,
          fuseAt: undefined,
          fuseHot: false,
          fuseDud: false,
        }));
        if (d.timeBombIds.includes(targetId)) d.timeBombIds = d.timeBombIds.filter(id => id !== targetId);
        bumpSynergy(d, 'hazards', 1);
        emit(d, 'trap_defused', undefined, 'hazard', { slots: [slot] });
        if (e.empowerLinkedSlot && e.empowerLinkedSlot > 0) {
          empowerSlots(d, e.empowerLinkedSlot, 'single_linked');
        }
        return { didWork: true, foldedBase: 0 };
      }
      if (e.fallbackLinks && e.fallbackLinks > 0) {
        const before = d.connections.length;
        const added = addRandomConnections(d, e.fallbackLinks);
        if (added > 0) emit(d, 'link', added, undefined, { slots: newLinkSlots(d, before) });
        return { didWork: added > 0, foldedBase: 0 };
      }
      return { didWork: false, foldedBase: 0 };
    }
    case 'rewindLink': {
      let restored = 0;
      const hist = d.destroyedLinksHistory ? [...d.destroyedLinksHistory] : [];
      const before = d.connections.length;
      while (restored < e.count && hist.length > 0) {
        const conn = hist.pop()!;
        if (
          conn.positionA < d.board.length &&
          conn.positionB < d.board.length &&
          conn.positionA !== conn.positionB &&
          !arePositionsConnected(d.connections, conn.positionA, conn.positionB)
        ) {
          addConnection(d, conn.positionA, conn.positionB);
          restored += 1;
        }
      }
      d.destroyedLinksHistory = hist;
      if (restored < e.count && e.fallbackCreate) {
        restored += addRandomConnections(d, e.count - restored);
      }
      if (restored > 0) emit(d, 'link', restored, undefined, { slots: newLinkSlots(d, before) });
      return { didWork: restored > 0, foldedBase: 0 };
    }
    case 'dodgeFoeStrike': {
      if (e.sacrificeDecoy) {
        const decoyIdx = d.board.findIndex((c, i) => touchableIdx(d, i) && c.decoyOf !== undefined);
        if (decoyIdx < 0) return { didWork: false, foldedBase: 0 };
        d._pendingStrikeDodged = true;
        const row = Math.floor(decoyIdx / GRID_COLS);
        const rowSlots = d.board.map((_, i) => i).filter(i => Math.floor(i / GRID_COLS) === row);
        destroyCards(d, rowSlots, 'explosion', { bonusDamage: e.blastDecoyRowDamage });
        if (e.blastDecoyRowDamage && e.blastDecoyRowDamage > 0) {
          const dealt = dealDamage(d, e.blastDecoyRowDamage * d._setMultiplier * foeMultiplier(d));
          if (dealt > 0) emit(d, 'hit', dealt, 'Decoy Trap!', { slots: rowSlots });
        }
        return { didWork: true, foldedBase: 0 };
      }
      d._pendingStrikeDodged = true;
      emit(d, 'free_mistake', undefined, 'Strike Dodged!');
      return { didWork: true, foldedBase: 0 };
    }
    case 'goldenBlastAdjacent':
      return { didWork: goldenBlastAdjacent(d) > 0, foldedBase: 0 };
    case 'bankSoul': {
      const nextSouls = (d.bankedSouls ?? 0) + 1;
      d.bankedSouls = nextSouls;
      d.evoCounters = { ...(d.evoCounters ?? {}), bankedSouls: nextSouls };
      if (nextSouls >= e.triggerAt) {
        d.bankedSouls = nextSouls - e.triggerAt;
        d.evoCounters = { ...(d.evoCounters ?? {}), bankedSouls: d.bankedSouls };
        const guardKey = `${ruleKey ?? 'soul'}:maxHeart`;
        const fs = (d.fightScaling = {
          ...(d.fightScaling ?? {}),
          onceGuards: { ...(d.fightScaling?.onceGuards ?? {}) },
        });
        if (d.maxHearts !== null && (!e.maxHeartOnce || !fs.onceGuards![guardKey])) {
          d.maxHearts += 1;
          bumpSynergy(d, 'max_hearts', 1);
          if (e.maxHeartOnce) fs.onceGuards![guardKey] = true;
        }
        if (e.burstDamage && e.burstDamage > 0) {
          const dealt = dealDamage(d, e.burstDamage * d._setMultiplier * foeMultiplier(d));
          if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Soul Burst!');
        }
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'addEvoCounter': {
      const cur = d.evoCounters?.[e.key] ?? 0;
      d.evoCounters = { ...(d.evoCounters ?? {}), [e.key]: Math.max(0, cur + e.amount) };
      return { didWork: true, foldedBase: 0 };
    }
    case 'linkMatchedSlots': {
      const before = d.connections.length;
      if (e.oldToNewMagnet) {
        if (
          d._oldMagnetSlot !== null &&
          d._newMagnetSlot !== null &&
          d._oldMagnetSlot !== d._newMagnetSlot &&
          d._oldMagnetSlot < d.board.length &&
          d._newMagnetSlot < d.board.length &&
          !arePositionsConnected(d.connections, d._oldMagnetSlot, d._newMagnetSlot)
        ) {
          addConnection(d, d._oldMagnetSlot, d._newMagnetSlot);
          emit(d, 'link', 1, undefined, { slots: newLinkSlots(d, before) });
          return { didWork: true, foldedBase: 0 };
        }
        return { didWork: false, foldedBase: 0 };
      }
      const matched = [...(d._setCtx?.slots ?? [])].filter(i => i >= 0 && i < d.board.length);
      let linked = 0;
      const want = e.count ?? 1;
      for (let i = 0; i < matched.length && linked < want; i++) {
        for (let j = i + 1; j < matched.length && linked < want; j++) {
          if (!arePositionsConnected(d.connections, matched[i], matched[j])) {
            addConnection(d, matched[i], matched[j]);
            linked += 1;
          }
        }
      }
      if (linked > 0) emit(d, 'link', linked, undefined, { slots: newLinkSlots(d, before) });
      return { didWork: linked > 0, foldedBase: 0 };
    }
    case 'refireLeftWeapon':
      return { didWork: Boolean(d._hooks.refireLeftWeapon?.(d, e.times)), foldedBase: 0 };
    case 'resetAlbum':
      resetAlbum(d);
      return { didWork: true, foldedBase: 0 };
    case 'armorCard': armorCard(d, e.extraHealth, e.bounty); return { didWork: true, foldedBase: 0 };
    case 'simplify': simplify(d, e.ms); return { didWork: true, foldedBase: 0 };
    case 'doubleNext':
      d.doubleNext += 1;
      emit(d, 'double_ready', d.doubleNext);
      return { didWork: true, foldedBase: 0 };
    case 'freeze':
      d.frozenMs = Math.max(d.frozenMs, e.ms);
      d.fightMetrics.freezes += 1;
      emit(d, 'freeze', e.ms);
      return { didWork: true, foldedBase: 0 };
    case 'redeal': redeal(d); return { didWork: true, foldedBase: 0 };
    case 'autoSet':
      d.fightMetrics.echoes += 1;
      bumpSynergy(d, 'echoes', 1);
      d._hooks.autoSet(d, { priority: e.priority, noRiftRetrigger: e.noRiftRetrigger });
      return { didWork: true, foldedBase: 0 };
    case 'comboStep': {
      addComboSteps(d, e.amount);
      const steps = Math.min(4, Math.max(0, Math.round(e.amount)));
      for (let k = 0; k < steps; k++) enqueue(d, 'comboStep');
      return { didWork: steps > 0, foldedBase: 0 };
    }
    case 'chargeEvolution':
      return { didWork: false, foldedBase: 0 };
    case 'extendEvolutions':
      return { didWork: extendEvolutions(d, e.ms, e.target ?? 'all', ownerWeaponId), foldedBase: 0 };
    case 'addFightBaseDamage':
      if (e.amount === 0) return { didWork: false, foldedBase: 0 };
      d.fightBaseDamageBonus += e.amount;
      return { didWork: true, foldedBase: 0 };
    case 'nextSetMultiplier':
      d.nextSetMultiplier = Math.min(BASE_RULES.maxNextSetMultiplier, d.nextSetMultiplier + (e.times - 1));
      emit(d, 'charged', d.nextSetMultiplier);
      return { didWork: true, foldedBase: 0 };
    case 'emptyHeart': {
      if (d.maxHearts === null) return { didWork: false, foldedBase: 0 };
      const capKey = `${ruleKey ?? 'emptyHeart'}:maxHearts`;
      const prevGains = d.ruleState[capKey]?.fightFirings ?? 0;
      if (e.maxPerFight !== undefined && prevGains >= e.maxPerFight) return { didWork: false, foldedBase: 0 };
      d.maxHearts += e.amount;
      d.ruleState[capKey] = { ...d.ruleState[capKey], fightFirings: prevGains + e.amount };
      bumpSynergy(d, 'max_hearts', e.amount);
      if (e.fill) heal(d, e.amount);
      return { didWork: true, foldedBase: 0 };
    }
    case 'link': {
      const before = d.connections.length;
      if (addRandomConnections(d, e.count) > 0) {
        emit(d, 'link', e.count, undefined, { slots: newLinkSlots(d, before) });
        return { didWork: true, foldedBase: 0 };
      }
      return { didWork: false, foldedBase: 0 };
    }
    case 'repairGlass': repairGlass(d, label); return { didWork: true, foldedBase: 0 };
    case 'feedChest': feedChest(d, e.amount, label); return { didWork: true, foldedBase: 0 };
    case 'advanceTricks': advanceTricks(d, e.ms); return { didWork: true, foldedBase: 0 };
    case 'stampAlbum': stampAlbum(d); return { didWork: true, foldedBase: 0 };
    case 'addMagnet': addMagnet(d, e.count); return { didWork: true, foldedBase: 0 };
    default: return { didWork: false, foldedBase: 0 };
  }
};

/** Returns true when the effect actually performed non-zero work (used by lab dead-rule telemetry). */
export const applyEffect = (d: Draft, e: Effect, label?: string, ownerWeaponId?: string): boolean =>
  runEffect(d, e, label, undefined, ownerWeaponId).didWork;
