/**
 * The rule interpreter: resolves queued fight events against every live rule
 * (skill nodes, held weapons, active per-weapon timed evolutions), checks
 * conditions, enforces deterministic cadence/caps (`everyNth`, `maxPerFight`,
 * `maxPerWave`, `maxPerEvo`, `maxPerTurn`), and runs all 30-Node Rule DSL effects.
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
  Scale,
  TraitPredicate,
  Trigger,
  WeaponTriggerKind,
} from './types';
import { cleanseBoard } from '../engine/hazards';
import {
  cleanseHazardCard,
  isCardHazard,
  isCardMarked,
  isCardSticky,
  isCardWanted,
} from '../engine/cardPredicates';
import { canMatchLockedCurse, hasAnySet, isSelectable } from '../engine/sets';
import { BASE_RULES } from '../data/rules';
import { evalEvoFormula } from '../data/evoScaling';
import {
  addCardPower, addCoins, addConnection, addHints, addRandomConnections, addShields, addTime,
  applyFightMult, areaIndices, bumpEvoCounter, bumpSynergy, clearCardLocks, consumeEvoCounter, currentEvoInChain, currentProvenanceSource,
  dealDamage, destroyCards, effectiveBanishedColors, effectiveLinkDamageMult, effectiveScalingRate, emit, empowerBoard,
  empowerSlots, empowerSlotsByIndices, enqueue, ensureBoardHasSet, foeMultiplier, foldSetRuleDamage,
  forfeitShields, GRID_COLS, growBoard, heal, hurt, igniteCards, isCardEmber, isShadingActiveNow,
  kindleEmberSlots, lastStandMultiplier, liftFogSlots, liveRulesBundleOf, liveRulesOf, markCards, MAX_BURNS_PER_ACTION, multiplyCardPower,
  newLinkSlots, notifyEvoEvent, powerCardBonusFor, recordDestroyedLink, recordFmOwnTrigger,
  recordRuleFiring, recordRuleZeroOp, redeal, reflashVeiledShells, scaleSlotPower, shrinkBoard, simplify, stampCardHolo,
  stampCardMarked, syncLiveSynergy, totalCompoundingFightMult, totalShields, touchable as touchableIdx,
  updateCards, wipeBoard, mods, signalGrowth,
  type Draft, type FightEvent, type FoldedRuleItem,
} from '../engine/fight';
import {
  advanceTricks, claimWantedCards, defuseFuses, detonateFuses, duplicateBoardCards,
  goldenBlastAdjacent, passHotPotato, resetAlbum, rollBounty, shatterGlassIntentional,
  shatterRustedCards, spawnChests, sproutThorns, tarRows, unlockAllCurses,
} from '../engine/gear';
import { applyParryWindowBonus } from '../engine/parry';
import { quenchShading, triggerShading } from '../engine/surge';
import {
  addComboSteps, addHareHarmony, advanceBigScoop, chiselAllCairns, extendActiveStorm,
  extendActiveViperChain, freezeAllEmbers, isCardSpecialForMimic, isCardWhiteHotEmber,
  patientWindowMs, revealAllShells,
} from '../engine/passives';
import { effectiveWeaponIdAt, type KeyedRule } from '../engine/sources';
import { resolveWeaponEvolution } from '../data/evolutions';
import { isSwappedRule } from '../swaps/resolve';
import { arePositionsConnected } from '@/utils/connectionUtils';
import { getAdjacentIndices } from '@/utils/weaponEffects';

export const MAX_FIRINGS_PER_ACTION = 32;
/** Max times a single rule key may fire within one synchronous chain (allows 1 bounce for Pinball / Powder Keg). */
export const MAX_CHAIN_OCCURRENCES = 2;
/** Max times a single evolution rule may fire on high-frequency collateral triggers within one action. */
export const MAX_COLLATERAL_EVO_FIRINGS_PER_ACTION = 2;
/** Max free autoSets (`autoSet`) triggered by evolution rules within a single player action. */
export const MAX_EVO_ECHOES_PER_ACTION = 3;

/**
 * Triggers that fire per-card or per-proc (and can enqueue 5–20 sibling events inside
 * one Set or burn wave). Evolution rules on these triggers are capped per action.
 */
const HIGH_FREQ_TRIGGERS = new Set<Trigger['on']>([
  'linkDestroyed',
  'linkCreated',
  'cardBurned',
  'weapon',
  'healed',
  'hurt',
  'stickyBroken',
  'stickyBurned',
  'comboStep',
]);

/**
 * Triggers that belong directly to a scored Set (manual OR Echo, as opposed to chained
 * weapon/heal/burn/idle follow-ups). Their `{ do: 'damage' }` effects fold straight into
 * that Set's own `BASE` bucket before multiplication.
 */
const DIRECT_SET_TRIGGERS = new Set<Trigger['on']>([
  'set',
  'manualSet',
  'echoSet',
  'firstSetOfWave',
  'everyNthSet',
  'setsWithin',
  'rainbow',
  'bonusCardMatched',
  'markedMatched',
  'parry',
  'trapDefused',
  'trick',
  'rally',
  'offRopeSet',
  'singleChainedMatched',
  'chestUnopenedSet',
  'cairnChiseled',
  'cairnShattered',
  'emberDevoured',
  'ladderClimb',
  'contrabandSet',
  'blindShellMatched',
  'stormChanged',
  'viperStrike',
  'onBeat',
]);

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
  if (base.startsWith('evo:')) return resolveWeaponEvolution(base.slice(4), d.weaponSwaps)?.weaponId;
  const rightSlot = /^w(\d+):([^:]+):right$/.exec(base);
  if (rightSlot) return rightSlot[2];
  const slot = /^w(\d+):([^:]+)/.exec(base);
  if (slot) {
    const idx = Number(slot[1]);
    return effectiveWeaponIdAt(d.weapons, idx) || d.weapons[idx]?.id || slot[2];
  }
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
  if (base.startsWith('evo:')) {
    const id = base.slice(4);
    label = resolveWeaponEvolution(id, d.weaponSwaps)?.name ?? label;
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
        ? `every ${ordinal(trigger.n)} match`
        : trigger.on === 'setsWithin'
          ? `${trigger.count} fast matches`
          : trigger.on === 'echoSet'
            ? 'Echo Match bonus'
            : trigger.on === 'rainbow'
              ? 'Rainbow Match bonus'
              : trigger.on === 'bonusCardMatched'
                ? 'bonus card matched'
                : trigger.on === 'markedMatched'
                  ? 'marked card matched'
                  : trigger.on === 'parry'
                    ? 'Parry counter'
                    : trigger.on === 'trapDefused'
                      ? 'trap defused'
                      : trigger.on === 'trick'
                        ? cleanCallout || 'trick payout'
                        : trigger.on === 'cairnChiseled'
                              ? 'Cairn chiseled'
                              : trigger.on === 'cairnShattered'
                                ? 'Cairn shattered'
                                : trigger.on === 'emberDevoured'
                                  ? 'Ember devoured'
                                  : trigger.on === 'ladderClimb'
                                    ? 'Chromatic climb'
                                    : trigger.on === 'contrabandSet'
                                      ? 'Contraband heist'
                                      : trigger.on === 'blindShellMatched'
                                        ? 'Blind Shell match'
                                        : trigger.on === 'stormChanged'
                                          ? 'Voltaic Storm'
                                          : trigger.on === 'viperStrike'
                                            ? 'Fang Chain strike'
                                            : trigger.on === 'onBeat'
                                              ? 'On-Beat Harmony'
                                              : cleanCallout || 'Match trigger';
  const causedByEvoId = base.startsWith('evo:') ? base.slice(4) : currentEvoInChain(d);
  return {
    label,
    note,
    ...(sourceRef ? { sourceRef } : {}),
    ...(causedByEvoId ? { causedByEvoId } : {}),
  };
};

// ─── Conditions ─────────────────────────────────────────────────────────────

const sinceLastSet = (d: Draft) => (d._setCtx ? d._setCtx.sinceLastMs : d.elapsedMs - d.lastMatchAtMs);
const sinceLastRealSet = (d: Draft) => (d._setCtx ? d._setCtx.sinceLastRealMs : d.realElapsedMs - d.lastMatchRealMs);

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
  if ('fourFeatureRainbow' in pred) {
    return Boolean(ctx.allUnique && d.attributes.length >= 4);
  }
  return false;
};

const cardInSetCount = (d: Draft, tag: CardInSetTag): number => {
  const ctx = d._setCtx;
  if (!ctx || !ctx.matchedCards?.length) return 0;
  const matched = ctx.matchedCards;
  const slots = ctx.slots ?? [];
  switch (tag) {
    case 'marked':
      return matched.filter(c => isCardMarked(c, ctx.bounty ?? d.gear.bounty)).length;
    case 'pinata':
      return ctx.pinatasInSet ?? 0;
    case 'wanted':
      return ctx.wantedInSet ? matched.filter(c => isCardWanted(c, ctx.bounty ?? d.gear.bounty)).length || 1 : 0;
    case 'tar_orange': {
      const tRows = ctx.tarRowIndices ?? tarRows(d);
      return matched.filter((c, idx) => {
        const sl = slots[idx];
        return (
          sl !== undefined &&
          tRows.includes(Math.floor(sl / GRID_COLS)) &&
          (c.isWild || c.color === 'red')
        );
      }).length;
    }
    case 'link_triangle': {
      const linked = ctx.linkedSlotSet ?? new Set<number>(d.connections.flatMap(x => [x.positionA, x.positionB]));
      return matched.filter((c, idx) => {
        const sl = slots[idx];
        return sl !== undefined && linked.has(sl) && (c.isWild || c.shape === 'diamond');
      }).length;
    }
    case 'hot_fuse_final_2s':
      return matched.filter(c => c.fuseAt !== undefined && c.fuseAt - d.elapsedMs <= 2000 && c.fuseAt >= d.elapsedMs).length;
    case 'thorn_final_3s':
      return matched.filter(c => c.thornAt !== undefined && c.thornAt - d.elapsedMs <= 3000 && c.thornAt >= d.elapsedMs).length;
    case 'fog_within_4s':
      return ctx.fogWithin4s ? 1 : 0;
    case 'wild':
      return matched.filter(c => Boolean(c.isWild)).length;
    case 'holo':
      return matched.filter(c => Boolean(c.holo)).length;
    case 'linked': {
      const linked = ctx.linkedSlotSet ?? new Set<number>(d.connections.flatMap(x => [x.positionA, x.positionB]));
      return matched.filter((_, idx) => {
        const sl = slots[idx];
        return sl !== undefined && linked.has(sl);
      }).length;
    }
  }
};

const holds = (d: Draft, c: Condition, ownerWeaponId?: string): boolean => {
  switch (c.kind) {
    case 'chance': {
      let pct = c.pct;
      if (c.bonusPerStack) {
        const stacks = d.evoCounters?.[c.bonusPerStack.counter] ?? 0;
        pct = Math.min(c.bonusPerStack.maxPct ?? 100, pct + stacks * c.bonusPerStack.pctPerStack);
      }
      return d._rng.next() * 100 < pct;
    }
    case 'heartsAtMost': return d.hearts !== null && d.hearts <= c.n;
    case 'heartsAtLeast': return d.hearts !== null && d.hearts >= c.n;
    case 'heartsAbove': return d.hearts !== null && d.hearts > c.n;
    case 'missingHeartsAtLeast':
      return d.hearts !== null && d.maxHearts !== null && Math.max(0, d.maxHearts - d.hearts) >= c.n;
    case 'heartsFull': return d.hearts !== null && d.maxHearts !== null && d.hearts >= d.maxHearts;
    case 'hasShield': return totalShields(d) > 0;
    case 'fullHpAndShield':
      return d.hearts !== null && d.maxHearts !== null && d.hearts >= d.maxHearts && totalShields(d) > 0;
    case 'comboAtLeast': return d.combo >= c.n;
    case 'diffCount': return d._setCtx?.diffCount === c.n;
    case 'rainbowSet': return !!d._setCtx?.rainbow;
    case 'traitMatch': return traitPredicateHolds(d, c.match);
    case 'hintedSet': return !!d._setCtx?.hinted;
    case 'evolutionActive': return d.weaponEvolutions.some(e => e.phase === 'active');
    case 'timeSinceLastSetAtLeast': {
      const targetMs = c.usePatientWindow || c.ms === 5000 ? patientWindowMs(d) : c.ms;
      return sinceLastRealSet(d) >= targetMs;
    }
    case 'patient': return sinceLastRealSet(d) >= patientWindowMs(d);
    case 'timeSinceLastSetAtMost': return sinceLastSet(d) <= c.ms;
    case 'boardAtLeast': return d.board.length >= c.n;
    case 'boardAtMost': return d.board.length <= c.n;
    case 'holdingZero':
      return d.stats.hints <= 0;
    case 'holdingAtLeast':
      return c.resource === 'hints' ? d.stats.hints >= c.n : d.coins >= c.n;
    case 'setInSingleRow': return Boolean(d._setCtx?.inSingleRow);
    case 'setInTarRow': return Boolean(d._setCtx?.allInTarRow);
    case 'cardInSet': {
      const count = cardInSetCount(d, c.tag);
      return c.exclude ? count === 0 : count >= (c.min ?? 1);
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
    case 'snowballAtLeast': return d.gear.snowball >= c.n;
    case 'tightropeStreakAtLeast': return (d.tightropeStreak ?? 0) >= c.n;
    case 'hotFusesOnBoardAtLeast':
      // Count across the live board including the just-matched hot Fuse still awaiting REPLACE
      return d.board.filter(x => !!x.fuseHot).length >= c.n;
    case 'frozenIceOnBoard':
      return d.board.some((x, i) => touchableIdx(d, i) && (x.frozen ?? 0) > 0);
    case 'weaponTriggeredThisSet':
      return d._turnWeaponsTriggered.has(c.weaponId);
    case 'bankedEchoesAtLeast': return (d.bankedEchoes ?? 0) >= c.n;
    case 'firstMistakeSinceSet': return !d.mistakeRewardUsedThisSet;
    case 'frozen': return d.frozenMs > 0;
    case 'wasParry': return c.perfect ? d._setCtx?.parryKind === 'perfect' : (d._setCtx?.parryKind === 'parry' || d._setCtx?.parryKind === 'perfect');
    case 'cairnInSet': {
      if (c.shatteredOnly) return Boolean(d._setCtx?.cairnShatteredInSet);
      const count = d._setCtx?.cairnsInSet ?? (d._setCtx?.matchedCards ?? []).filter(x => (x.cairnTier ?? 0) > 0).length;
      return c.exclude ? count === 0 : count >= (c.min ?? 1);
    }
    case 'emberInSet': {
      const matched = d._setCtx?.matchedCards ?? [];
      const count = c.whiteHotOnly
        ? (d._setCtx?.whiteHotEmbersInSet ?? matched.filter(x => isCardWhiteHotEmber(x, d)).length)
        : (d._setCtx?.embersInSet ?? matched.filter(isCardEmber).length);
      return count >= (c.min ?? 1);
    }
    case 'ladderRungAtLeast':
      if (d._setCtx?.isEcho) return false;
      return (d._setCtx?.ladderRung ?? d.passive.prismRung) >= c.n;
    case 'contrabandSet':
      return Boolean(d._setCtx?.contraband);
    case 'focalCardTagged': {
      if (d._setCtx?.isEcho) return false;
      const focals = d._setCtx?.focalCards ?? (d._setCtx?.matchedCards?.[2] ? [d._setCtx.matchedCards[2]] : []);
      if (focals.length === 0) return false;
      const bounty = d._setCtx?.bounty ?? d.gear.bounty;
      switch (c.tag) {
        case 'any_special': return focals.some(fc => isCardSpecialForMimic(fc, bounty));
        case 'holo': return focals.some(fc => Boolean(fc.holo));
        case 'marked': return focals.some(fc => isCardMarked(fc, bounty));
        case 'sticky': return focals.some(fc => isCardSticky(fc));
        case 'hazard': return focals.some(fc => isCardHazard(fc));
        case 'veiled': return focals.some(fc => Boolean(fc.veiled));
      }
    }
    case 'blindChainAtLeast':
      if (d._setCtx?.isEcho) return false;
      return (d.passive.platypusBlindChain ?? 0) >= c.n;
    case 'veiledInSetAtLeast':
      if (d._setCtx?.isEcho) return false;
      return (d._setCtx?.veiledInSet ?? 0) >= c.min;
    case 'stormTierAtLeast':
      return Math.max(d.passive.stormTier, d._lastEndedStormTier) >= c.n;
    case 'viperCoilAtLeast':
      if (d._setCtx?.isEcho) return false;
      return Math.max(d.passive.viperCoilMult, d._setCtx?.viperCoilUsed ?? 1) >= c.mult;
    case 'viperStep':
      return d._setCtx?.viperStep === c.step;
    case 'harmonyAtLeast':
      if (d._setCtx?.isEcho) return false;
      return (d._setCtx?.harmonyAfter ?? d.passive.hareHarmony) >= c.n;
    case 'pureColorOrShapeSet':
      return Boolean((d._setCtx?.sameColor || d._setCtx?.sameShape) && (!c.onRepeatOnly || d._setCtx?.ladderRepeat));
    case 'setsPlayedAtLeast':
      return d.matches >= c.n;
    case 'evoAscensionAtLeast': {
      if (c.ownOnly && ownerWeaponId) {
        const own = d.weaponEvolutions.find(e => e.weaponId === ownerWeaponId && e.phase === 'active');
        return own ? (own.ascensionTier ?? 1) >= c.tier : false;
      }
      return d.weaponEvolutions.some(e => e.phase === 'active' && (e.ascensionTier ?? 1) >= c.tier);
    }
    case 'fightMultAtLeast':
      return totalCompoundingFightMult(d) >= c.mult;
    case 'synergyAtLeast':
      return (d.synergy[c.attr] ?? 0) >= c.n;
    case 'cleanStreakAtLeast':
      return d.cleanStreak >= c.n;
    case 'activeEvosAtLeast':
      return d.weaponEvolutions.filter(e => e.phase === 'active').length >= c.n;
    case 'evoCounterAtLeast':
      return (d.evoCounter ?? 0) >= c.n;
    case 'evoCounterAtMost':
      return (d.evoCounter ?? 0) <= c.n;
  }
};

/** Every condition holds. Chance rolls go last so a failed check never spends a roll. */
export const conditionsHold = (d: Draft, when: Condition[] | undefined, ownerWeaponId?: string): boolean => {
  if (!when?.length) return true;
  return (
    when.filter(c => c.kind !== 'chance').every(c => holds(d, c, ownerWeaponId)) &&
    when.filter(c => c.kind === 'chance').every(c => holds(d, c, ownerWeaponId))
  );
};

// ─── Triggers ───────────────────────────────────────────────────────────────

const triggerMatches = (d: Draft, key: string, t: Trigger, ev: FightEvent): boolean => {
  switch (t.on) {
    case 'set': return ev.on === 'set';
    case 'manualSet': return ev.on === 'manualSet';
    case 'echoSet': return ev.on === 'echoSet';
    case 'firstSetOfWave': return ev.on === 'set' && !!d._setCtx?.firstOfWave;
    case 'everyNthSet': {
      // Every Nth Set counts manual Sets only so Echo Sets never cause unintended loops
      if (ev.on !== 'set' || d._setCtx?.isEcho) return false;
      // Rally Horn Vanguard Blast overrides Rally cadence (e.g. every 2nd Set instead of every 4th)
      const n =
        mods(d).rallyEveryN !== undefined && ownerWeaponIdOfKey(d, key) === 'rally-horn'
          ? mods(d).rallyEveryN!
          : t.n;
      const count = d._setCtx?.manualMatchNo ?? d.manualMatches;
      return n > 0 && count > 0 && count % n === 0;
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
      if (ev.noRiftRetrigger && ownerWeaponIdOfKey(d, key) === 'temporal-rift') return false;
      return true;
    }
    case 'trick': return ev.on === 'trick' && ev.trick === t.kind;
    case 'parry': return ev.on === 'parry' && (!t.perfect || !!ev.perfect);
    case 'stickyBroken': return ev.on === 'stickyBroken' && (!t.bountyOnly || !!ev.bountyOnly);
    case 'evolutionStart': {
      if (ev.on !== 'evolutionStart') return false;
      if (!t.otherOnly) return true;
      const owner = ownerWeaponIdOfKey(d, key);
      return !owner || ev.weaponId !== owner;
    }
    case 'evolutionAscend': {
      if (ev.on !== 'evolutionAscend') return false;
      if (!t.otherOnly) return true;
      const owner = ownerWeaponIdOfKey(d, key);
      return !owner || ev.weaponId !== owner;
    }
    case 'evolutionEnd': {
      if (ev.on !== 'evolutionEnd' && ev.on !== 'evolutionAscend') return false;
      if (!t.otherOnly) return true;
      const owner = ownerWeaponIdOfKey(d, key);
      return !owner || ev.weaponId !== owner;
    }
    case 'coinsEarnedMilestone': {
      if (ev.on !== 'coinsEarnedMilestone' || t.every <= 0) return false;
      const prev = ev.prevCoins ?? 0;
      const next = ev.nextCoins ?? 0;
      return Math.floor(next / t.every) > Math.floor(prev / t.every);
    }
    case 'emberDevoured':
      return ev.on === 'emberDevoured' && (!t.whiteHotOnly || !!ev.whiteHot);
    case 'ladderClimb':
      return ev.on === 'ladderClimb' && (ev.rung ?? 0) >= (t.minRung ?? 2);
    case 'blindShellMatched':
      return (
        ev.on === 'blindShellMatched' &&
        (!t.focalOnly || !!ev.focal) &&
        (ev.veiledCount ?? 1) >= (t.minVeiled ?? 1)
      );
    case 'stormChanged':
      return ev.on === 'stormChanged' && ev.stormPhase === t.phase;
    case 'viperStrike':
      return ev.on === 'viperStrike' && ev.viperStep === t.step;
    case 'onBeat':
      return ev.on === 'onBeat' && (ev.harmony ?? 0) >= (t.minHarmony ?? 1);
    case 'idle':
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

  const ownerWeaponId = ownerWeaponIdOfKey(d, kr.key);
  if (!conditionsHold(d, kr.rule.when, ownerWeaponId)) return;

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
  const activeFold = d._setCtx?.fold ?? (d._setFold && !d._setFold.inAutoSet && d._setCtx === d._setFold.setCtx ? d._setFold : null);
  const canFold = Boolean(activeFold && DIRECT_SET_TRIGGERS.has(kr.rule.trigger.on));
  const foldMeta = canFold ? describeRuleSource(d, kr.key, kr.rule.trigger, kr.rule.callout) : undefined;
  let foldedBaseSum = 0;
  let didWork = false;
  for (const e of kr.rule.effects) {
    if (isEvoRule && e.do === 'autoSet' && budget) {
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
  const own = /^w(\d+):([^#:]+)(?::right)?#\d+(?:#swap)?$/.exec(kr.key);
  if (own) {
    const rawWid = own[2];
    const wid = kr.key.includes(':right#') ? rawWid : (effectiveWeaponIdAt(d.weapons, Number(own[1])) || rawWid);
    d._turnWeaponsTriggered.add(wid);
    recordFmOwnTrigger(d, wid);
    signalGrowth(d, { on: 'own', weaponId: wid });
    notifyEvoEvent(d, { on: 'own', weaponId: wid });
    if (
      wid === 'rally-horn' &&
      (kr.rule.callout === 'Rally!' || kr.rule.trigger.on === 'firstSetOfWave' || kr.rule.trigger.on === 'everyNthSet')
    ) {
      enqueue(d, 'rally');
    }
  }
};

const boardHasAnyFire = (board: readonly Card[]): boolean => {
  for (let i = 0; i < board.length; i++) if (board[i].onFire) return true;
  return false;
};

/**
 * Resolve every queued fight event (and whatever those cause) against the live rules,
 * including synchronous Fire burn waves so zero cards ever linger `onFire` after an action.
 */
export const drain = (d: Draft) => {
  // Ultra-fast path for quiet TICKs: no queued events and no burning cards
  if (d._queue.length === 0 && !boardHasAnyFire(d.board)) {
    d._lastEndedStormTier = 0;
    return;
  }

  const outerCtx = d._setCtx;
  const budget: DrainBudget = d._drainBudget;
  const hasPendingFire = () => {
    if (d.status !== 'playing' || d._burnsThisAction >= MAX_BURNS_PER_ACTION) return false;
    const b = d.board;
    for (let i = 0; i < b.length; i++) {
      if (b[i].onFire && touchableIdx(d, i)) return true;
    }
    return false;
  };

  do {
    let qIdx = 0;
    while (qIdx < d._queue.length) {
      const item = d._queue[qIdx++];
      d._setCtx = item.setCtx;
      const candidates = liveRulesBundleOf(d).byEvent.get(item.ev.on);
      if (!candidates) continue;
      for (let ri = 0; ri < candidates.length; ri++) {
        const kr = candidates[ri];
        let seen = 0;
        const ch = item.chain;
        for (let ci = 0; ci < ch.length; ci++) if (ch[ci] === kr.key) seen += 1;
        if (seen >= MAX_CHAIN_OCCURRENCES) continue;
        if (triggerMatches(d, kr.key, kr.rule.trigger, item.ev)) fireRule(d, kr, ch, budget);
      }
    }
    if (d._queue.length > 0) d._queue.length = 0;
    d._setCtx = outerCtx;
    if (d._queue.length === 0 && hasPendingFire()) {
      d._hooks.burnPending(d);
    }
  } while (d._queue.length > 0 || hasPendingFire());

  // Hard invariant: zero cards ever remain burning once an action finishes draining
  // (e.g., if MAX_BURNS_PER_ACTION was reached or a non-touchable card somehow carried onFire).
  if (boardHasAnyFire(d.board)) {
    d.board = d.board.map(c => (c.onFire ? { ...c, onFire: false, fireStartTime: undefined } : c));
    if (d.burnMults && Object.keys(d.burnMults).length > 0) {
      d.burnMults = {};
    }
    if (d.burnIgnitedBy && Object.keys(d.burnIgnitedBy).length > 0) {
      d.burnIgnitedBy = {};
    }
  }
  d._lastEndedStormTier = 0;
};

/** Encore Mask: an evolution's opening effects (excluding `endEvolution`) & `evolutionStart` rules fire once more as it ends. */
export const fireOpening = (d: Draft, evoId: string) => {
  if (d.blankEvolutionRules) return;
  const def = resolveWeaponEvolution(evoId, d.weaponSwaps);
  if (!def) return;
  if (def.openingEffects?.length) {
    const prev = d._chain;
    d._chain = [...prev, `evo:${evoId}`];
    for (const eff of def.openingEffects) {
      if (eff.do === 'endEvolution') continue;
      applyEffect(d, eff, def.name, def.weaponId);
    }
    d._chain = prev;
  }
  def.source.rules?.forEach((rule, i) => {
    if (rule.trigger.on === 'evolutionStart') {
      fireRule(d, { key: `evo:${evoId}#${i}${isSwappedRule(rule) ? '#swap' : ''}`, rule }, []);
    }
  });
};

/** Idle rules fire once per stretch without a Set. */
export const checkIdle = (d: Draft) => {
  const idleRules = liveRulesBundleOf(d).idleRules;
  if (idleRules.length === 0) return;
  const since = d.elapsedMs - d.lastMatchAtMs;
  for (let i = 0; i < idleRules.length; i++) {
    const kr = idleRules[i];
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

/** Reset per-wave firing caps (`Rule.maxPerWave`) when advancing to the next wave. */
export const resetWaveRuleCaps = (d: Draft) => {
  for (const key of Object.keys(d.ruleState)) {
    if (d.ruleState[key]?.waveFirings) {
      d.ruleState[key] = { ...d.ruleState[key], waveFirings: 0 };
    }
  }
};

// ─── Effects ────────────────────────────────────────────────────────────────

/** What a scaling effect counts right now. */
export const scaleCount = (d: Draft, per: Scale, ownerWeaponId?: string): number => {
  switch (per) {
    case 'cardsAbove12': return Math.max(0, d.board.length - 12);
    case 'slotsBelow12': return Math.max(0, 12 - d.board.length);
    case 'missingHeart': return d.hearts !== null && d.maxHearts !== null ? Math.max(0, d.maxHearts - d.hearts) : 0;
    case 'shields': return totalShields(d);
    case 'maxHearts': return d.maxHearts ?? 0;
    case 'coinsDiv5': return Math.floor(d.coins / 5);
    case 'coinsDiv10': return Math.floor(d.coins / 10);
    case 'orangeOnBoard': return d.board.filter((c, i) => touchableIdx(d, i) && c.color === 'red').length;
    case 'banishedColors': return effectiveBanishedColors(d).length;
    case 'tightropeStreak': return d.tightropeStreak ?? 0;
    case 'cairnTier': {
      const inSet = d._setCtx?.cairnMaxTierInSet ?? 0;
      if (inSet > 0) return inSet;
      if (d.passive.turtleSlot !== null && d.passive.turtleSpotDamage > 0) {
        return Math.max(1, Math.floor(d.passive.turtleSpotDamage / 10));
      }
      return d.board.reduce((mx, c, i) => (touchableIdx(d, i) ? Math.max(mx, c.cairnTier ?? 0) : mx), 0);
    }
    case 'harmony':
      if (d._setCtx?.isEcho) return 0;
      return d._setCtx?.harmonyAfter ?? d.passive.hareHarmony;
    case 'heldHints':
      return d.stats.hints;
    case 'setsPlayed':
      return d.matches;
    case 'manualSets':
      return d.manualMatches;
    case 'cleanStreak':
      return d.cleanStreak;
    case 'activeEvos':
      return d.weaponEvolutions.filter(e => e.phase === 'active').length;
    case 'totalEvoTiers':
      return d.weaponEvolutions.reduce((sum, e) => sum + (e.phase === 'active' ? (e.ascensionTier ?? 1) : 0), 0);
    case 'totalSlotPower':
      return Math.round((d.slotBonus ?? []).reduce((s, v) => s + Math.max(0, v), 0));
    case 'totalGrowthStacks':
      return Object.values(d.growth ?? {}).reduce((s, t) => s + (t.stacks ?? 0), 0);
    case 'holoOnBoard':
      return d.board.filter((c, i) => touchableIdx(d, i) && !!c.holo).length;
    case 'activeLinks':
      return d.connections.length;
    case 'markedOnBoard':
      return d.board.filter((c, i) => touchableIdx(d, i) && isCardMarked(c, d.gear.bounty)).length;
    case 'stickyOnBoard':
      return d.board.filter((c, i) => touchableIdx(d, i) && isCardSticky(c)).length;
    case 'hazardsOnBoard':
      return d.board.filter((c, i) => touchableIdx(d, i) && isCardHazard(c)).length;
    case 'parriesLanded':
      return d.parriesLanded;
    case 'boardWipes':
      return d.fightMetrics.boardWipes;
    case 'cardsBurned':
      return d.fightMetrics.cardsBurned;
    case 'echoesFired':
      return d.fightMetrics.echoes;
    case 'trapsDefused':
      return d.trapsDefused;
    case 'totalBlasts':
      return d.fightMetrics.blasts + d.fightMetrics.lasers + d.fightMetrics.ricochets;
    case 'overheals':
      return d.fightMetrics.overheals;
    case 'coinsEarned':
      return Math.floor((d.coinsEarnedThisFight ?? 0) / 10);
    case 'ownEvoTier': {
      if (!ownerWeaponId) return 0;
      const own = d.weaponEvolutions.find(e => e.weaponId === ownerWeaponId && e.phase === 'active');
      return own?.ascensionTier ?? 0;
    }
    case 'evoCounter':
      return d.evoCounter ?? 0;
    case 'evoCounterSq': {
      const e = d.evoCounter ?? 0;
      return e * e;
    }
    case 'evoCounterCube': {
      const e = d.evoCounter ?? 0;
      return e * e * e;
    }
    case 'evoCounterPow2': {
      const e = d.evoCounter ?? 0;
      return e > 0 ? Math.min(1_000_000_000, Math.pow(2, Math.min(e, 30))) : 0;
    }
    case 'evoCounterPow3': {
      const e = d.evoCounter ?? 0;
      return e > 0 ? Math.min(1_000_000_000, Math.pow(3, Math.min(e, 20))) : 0;
    }
    default: return 0;
  }
};

/** Turn random (or `area` / `'cairn'`) plain cards into Power, Gold, or Holo cards. */
const convertCards = (
  d: Draft,
  to: 'power' | 'gold' | 'holo',
  count: number,
  area?: Extract<Effect, { do: 'convert' }>['area'],
  target?: 'cairn'
) => {
  const normalPool = () =>
    d.board
      .map((c, i) => {
        if (!touchableIdx(d, i) || !isSelectable(c) || c.snare) return -1;
        if (to === 'holo') return c.holo ? -1 : i;
        return !c.bonusPoints && !c.bonusMoney ? i : -1;
      })
      .filter(i => i >= 0);

  let chosen: number[];
  if (target === 'cairn') {
    const cairnSlots: number[] = [];
    if (d.passive.turtleSlot !== null && touchableIdx(d, d.passive.turtleSlot)) {
      const tc = d.board[d.passive.turtleSlot];
      if (tc && !(to === 'holo' && tc.holo)) cairnSlots.push(d.passive.turtleSlot);
    }
    if (cairnSlots.length === 0) {
      for (let i = 0; i < d.board.length; i++) {
        const c = d.board[i];
        if (!touchableIdx(d, i) || !(c.cairnTier ?? 0)) continue;
        if (to === 'holo' && c.holo) continue;
        cairnSlots.push(i);
      }
    }
    chosen = d._rng.shuffle(cairnSlots).slice(0, count);
    if (chosen.length < count) {
      const taken = new Set(chosen);
      const rest = normalPool().filter(i => !taken.has(i));
      chosen.push(...d._rng.shuffle(rest).slice(0, count - chosen.length));
    }
  } else if (area) {
    const pool = areaIndices(d, area).filter(i => touchableIdx(d, i) && isSelectable(d.board[i]) && !d.board[i].snare);
    chosen = d._rng.shuffle(pool).slice(0, Math.min(count, pool.length));
  } else {
    chosen = d._rng.shuffle(normalPool()).slice(0, count);
  }
  if (!chosen.length) return;
  const set = new Set(chosen);
  const powerBonus = powerCardBonusFor(d);
  const convSource = currentProvenanceSource(d, 'natural');
  d.board = d.board.map((c, i) => {
    if (!set.has(i)) return c;
    if (to === 'holo') return stampCardHolo(c, convSource);
    if (to === 'power') return addCardPower(c, powerBonus, convSource);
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
  autoSet: 'echo',
  heal: 'heal',
  coins: 'coin',
  time: 'time',
  hint: 'hint',
  growBoard: 'growth',
};

/**
 * Run a weapon effect's behaviour once, without queuing its trigger.
 * Returns `false` when `growBoard` added 0 cards (already at `MAX_BOARD = 21` overflow)
 * or when `autoSet` found no Set, so callers do not fire fake cascades.
 */
export const runWeaponEffect = (d: Draft, e: Effect, ruleKey?: string): boolean => {
  switch (e.do) {
    case 'explode': destroyCards(d, areaIndices(d, e.area), 'explosion'); return true;
    case 'laser': {
      const axis =
        e.area.shape === 'column' || e.area.shape === 'matched_column'
          ? 'col'
          : e.area.shape === 'row' || e.area.shape === 'matched_row' || e.area.shape === 'magnet_row'
            ? 'row'
            : undefined;
      destroyCards(d, areaIndices(d, e.area), 'laser', { bonusDamage: e.bonusDamage, laserAxis: axis });
      return true;
    }
    case 'ricochet': destroyCards(d, areaIndices(d, { shape: 'random', count: e.count }), 'ricochet'); return true;
    case 'ignite': return igniteCards(d, e.count, d._setCtx?.nonFoeMult ?? d._setMultiplier, e.target ?? 'random') > 0;
    case 'autoSet':
      return Boolean(d._hooks.autoSet(d, { source: ruleKey, priority: e.priority, noRiftRetrigger: e.noRiftRetrigger }));
    case 'heal': {
      let healCapKey: string | null = null;
      let used = 0;
      if (e.maxPerEvo !== undefined) {
        const evoMatch = /^evo:([^#]+)/.exec(ruleKey ?? '');
        healCapKey = evoMatch ? `__evoHeal:${evoMatch[1]}` : `__evoHeal:${ruleKey ?? 'heal'}`;
        used = d.ruleState[healCapKey]?.evoFirings ?? 0;
        if (used >= e.maxPerEvo) return false;
      }
      const healed = heal(d, e.amount);
      if (healed && healCapKey !== null) {
        d.ruleState[healCapKey] = { ...d.ruleState[healCapKey], evoFirings: used + 1 };
      }
      return healed;
    }
    case 'coins': {
      const times = e.per ? scaleCount(d, e.per) : 1;
      if (times <= 0 || e.amount <= 0) return false;
      let total = e.amount * times;
      if (e.cap !== undefined) total = Math.min(e.cap, total);
      if (total <= 0) return false;
      addCoins(d, Math.round(total));
      return true;
    }
    case 'time': return addTime(d, e.seconds, { noRiftRetrigger: e.noRiftRetrigger }) > 0;
    case 'hint': {
      const before = d.stats.hints;
      addHints(d, e.amount);
      return d.stats.hints > before;
    }
    case 'growBoard': return growBoard(d, e.count) > 0;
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
const applyFightScaling = (
  d: Draft,
  e: Extract<Effect, { do: 'addFightScaling' }>,
  ruleKey?: string,
  label?: string,
  ownerWeaponId?: string
): boolean => {
  const fs = (d.fightScaling = {
    ...(d.fightScaling ?? {}),
    onceGuards: { ...(d.fightScaling?.onceGuards ?? {}) },
  });
  const guardKey = `${ruleKey ?? 'scaling'}:${e.stat}`;
  if (e.oncePerFight && fs.onceGuards![guardKey]) return false;

  const cap = e.cap ?? Infinity;
  const sourceRef = currentProvenanceSource(d, ownerWeaponId ? `weapon:${ownerWeaponId}` : 'bonus:battle_scaling');
  const isEvo = sourceRef.startsWith('evo:') || Boolean(currentEvoInChain(d));
  const rate =
    e.stat === 'scalingGainMult'
      ? 1
      : effectiveScalingRate(d, { weaponId: ownerWeaponId, isEvo });

  const applyDelta = (cur: number, defaultBase = 0, scaleAmount = true, statCap = Infinity): number => {
    const effCap = Math.min(cap, statCap);
    let next = cur;
    if (e.multiply !== undefined) {
      const effMult = scaleAmount && e.multiply > 1 ? 1 + (e.multiply - 1) * rate : e.multiply;
      next = (cur || defaultBase) * effMult;
    }
    if (e.amount !== undefined) {
      const effAmt = scaleAmount && e.amount > 0 ? e.amount * rate : e.amount;
      next = next + effAmt;
    }
    return Math.min(effCap, Math.round(next * 1000) / 1000);
  };

  switch (e.stat) {
    case 'rallyDamage':
      if (e.multiply !== undefined) {
        fs.rallyDamageMult = Math.min(
          cap,
          BASE_RULES.maxSubSystemMult,
          (fs.rallyDamageMult ?? 1) * (e.multiply > 1 ? 1 + (e.multiply - 1) * rate : e.multiply)
        );
      }
      if (e.amount !== undefined) fs.rallyDamageBonus = Math.min(cap, (fs.rallyDamageBonus ?? 0) + (e.amount > 0 ? e.amount * rate : e.amount));
      break;
    case 'echoChance': fs.echoChanceBonus = applyDelta(fs.echoChanceBonus ?? 0, 0, false); break;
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
    case 'wildChance': fs.wildChanceBonus = applyDelta(fs.wildChanceBonus ?? 0, 0, false); break;
    case 'linkDamageMult': fs.linkDamageMult = applyDelta(fs.linkDamageMult ?? 1, 1, true, BASE_RULES.maxSubSystemMult); break;
    case 'maxHints': {
      const before = fs.maxHintsBonus ?? 0;
      const next = applyDelta(before, 0, false);
      const diff = Math.max(0, Math.round(next - before));
      fs.maxHintsBonus = next;
      if (diff > 0) d.stats = { ...d.stats, maxHints: d.stats.maxHints + diff };
      break;
    }
    case 'hintBridgeChance': fs.hintBridgeChanceBonus = applyDelta(fs.hintBridgeChanceBonus ?? 0, 0, false); break;
    case 'cascadeEchoDamage': fs.cascadeEchoDamageBonus = applyDelta(fs.cascadeEchoDamageBonus ?? 0); break;
    case 'baseDamage': {
      const prevMap = { ...(fs.baseDamageBySource ?? {}) };
      const prevEntry = prevMap[sourceRef];
      const nextAmt = applyDelta(prevEntry?.amount ?? 0);
      const evoId = currentEvoInChain(d);
      prevMap[sourceRef] = {
        amount: nextAmt,
        label: label?.replace(/!$/, '') ?? prevEntry?.label ?? 'Battle Scaling',
        ...(evoId ? { causedByEvoId: evoId } : {}),
      };
      fs.baseDamageBySource = prevMap;
      break;
    }
    case 'holoMultBonus': fs.holoMultBonus = applyDelta(fs.holoMultBonus ?? 0, 0, true, BASE_RULES.maxHoloMultBonus); break;
    case 'slotPowerGainBonus': fs.slotPowerGainBonus = applyDelta(fs.slotPowerGainBonus ?? 0); break;
    case 'slotPaintScale': fs.slotPaintScale = applyDelta(fs.slotPaintScale ?? 1, 1, true, BASE_RULES.maxSlotPaintScale); break;
    case 'slotPowerMult': fs.slotPowerMult = applyDelta(fs.slotPowerMult ?? 1, 1, true, BASE_RULES.maxSlotPowerMult); break;
    case 'cardPowerBonus': fs.cardPowerBonus = applyDelta(fs.cardPowerBonus ?? 0); break;
    case 'refillCardPowerBonus':
      fs.refillCardPowerBonus = applyDelta(fs.refillCardPowerBonus ?? 0);
      fs.refillCardPowerSource = sourceRef;
      break;
    case 'cardPowerMult': fs.cardPowerMult = applyDelta(fs.cardPowerMult ?? 1, 1, true, BASE_RULES.maxCardPowerMult); break;
    case 'burnMult': fs.burnMult = applyDelta(fs.burnMult ?? 1, 1, true, BASE_RULES.maxSubSystemMult); break;
    case 'blastMult': fs.blastMult = applyDelta(fs.blastMult ?? 1, 1, true, BASE_RULES.maxSubSystemMult); break;
    case 'echoDamageMult': fs.echoDamageMult = applyDelta(fs.echoDamageMult ?? 1, 1, true, BASE_RULES.maxSubSystemMult); break;
    case 'markMult': fs.markMult = applyDelta(fs.markMult ?? 1, 1, true, BASE_RULES.maxSubSystemMult); break;
    case 'comboStepDamage': fs.comboStepDamageBonus = applyDelta(fs.comboStepDamageBonus ?? 0); break;
    case 'snowballStepBonus': fs.snowballStepBonus = applyDelta(fs.snowballStepBonus ?? 0); break;
    case 'ricochetDamage': fs.ricochetDamageBonus = applyDelta(fs.ricochetDamageBonus ?? 0); break;
    case 'scalingGainMult':
      fs.scalingGainMult = Math.min(BASE_RULES.maxScalingGainMult, applyDelta(fs.scalingGainMult ?? 1, 1, false));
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
  const kind = WEAPON_KIND[e.do];
  if (kind) {
    const times = takeDouble(d) ? 2 : 1;
    let ran = false;
    const noRift = e.do === 'time' ? Boolean(e.noRiftRetrigger) : false;
    const standaloneMult = !d._setCtx && kind !== 'echo' ? lastStandMultiplier(d) : 1;
    const prevSetMult = d._setMultiplier;
    if (standaloneMult > 1) d._setMultiplier = prevSetMult * standaloneMult;
    try {
      for (let i = 0; i < times; i++) {
        const didTrigger = runWeaponEffect(d, e, ruleKey);
        // Canonical `autoSet` (via `applyMatch`) already enqueues `weapon('echo')` + Echo metrics only when a Set fires.
        if (kind === 'echo') {
          if (didTrigger) ran = true;
        } else {
          if (
            (kind !== 'growth' &&
              kind !== 'heal' &&
              kind !== 'coin' &&
              kind !== 'fire' &&
              kind !== 'time' &&
              kind !== 'hint') ||
            didTrigger
          ) {
            enqueue(d, 'weapon', kind, undefined, noRift ? { noRiftRetrigger: true } : undefined);
          }
          if (didTrigger) ran = true;
        }
      }
    } finally {
      if (standaloneMult > 1) d._setMultiplier = prevSetMult;
    }
    return { didWork: ran, foldedBase: 0 };
  }

  const standaloneMult = !d._setCtx ? lastStandMultiplier(d) : 1;
  const setMult = (d._setCtx?.nonFoeMult ?? d._setMultiplier) * standaloneMult;
  const activeFold = d._setCtx?.fold ?? (d._setFold && !d._setFold.inAutoSet && d._setCtx === d._setFold.setCtx ? d._setFold : null);

  switch (e.do) {
    case 'damage': {
      const times = e.evoCounterKey
        ? (d.evoCounters?.[e.evoCounterKey] ?? 0)
        : e.per
          ? scaleCount(d, e.per, ownerWeaponId)
          : 1;
      if (times <= 0 || e.amount <= 0) return { didWork: false, foldedBase: 0 };
      let baseAmt = e.amount;
      let rallyScalingExtra = 0;
      let linkScalingExtra = 0;
      // Apply permanent fight-long weapon scaling for Rally Horn and Link damage weapons (and Understudy copies)
      if (ownerWeaponId === 'rally-horn' && ruleKey && !ruleKey.startsWith('evo:')) {
        const scaled = (baseAmt + (d.fightScaling?.rallyDamageBonus ?? 0)) * (d.fightScaling?.rallyDamageMult ?? 1);
        rallyScalingExtra = Math.max(0, scaled - baseAmt);
        baseAmt = scaled;
      } else if (
        (ownerWeaponId === 'neural-network' || ownerWeaponId === 'web-weaver' || ownerWeaponId === 'revenge-linker') &&
        ruleKey &&
        !ruleKey.startsWith('evo:')
      ) {
        const linkMult = effectiveLinkDamageMult(d);
        if (linkMult > 1) {
          const scaled = baseAmt * linkMult;
          linkScalingExtra = Math.max(0, scaled - baseAmt);
          baseAmt = scaled;
        }
      }
      let rawBase = baseAmt * times;
      if (e.cap !== undefined) rawBase = Math.min(e.cap, rawBase);
      const isScalingRule = Boolean(
        rallyScalingExtra > 0 ||
          linkScalingExtra > 0 ||
          ruleKey?.startsWith('scaling_passive:') ||
          (e.per &&
            (e.per === 'setsPlayed' ||
              e.per === 'manualSets' ||
              e.per === 'totalEvoTiers' ||
              e.per === 'totalSlotPower' ||
              e.per === 'totalGrowthStacks' ||
              e.per === 'parriesLanded' ||
              e.per === 'boardWipes' ||
              e.per === 'cardsBurned' ||
              e.per === 'echoesFired' ||
              e.per === 'trapsDefused' ||
              e.per === 'totalBlasts' ||
              e.per === 'overheals' ||
              e.per === 'coinsEarned' ||
              e.per === 'ownEvoTier' ||
              e.per === 'evoCounter' ||
              e.per === 'evoCounterSq' ||
              e.per === 'evoCounterCube' ||
              e.per === 'evoCounterPow2' ||
              e.per === 'evoCounterPow3'))
      );
      if (foldMeta && activeFold) {
        if ((rallyScalingExtra > 0 || linkScalingExtra > 0) && rawBase > e.amount * times) {
          const basePart = Math.min(rawBase, e.amount * times);
          const scalePart = rawBase - basePart;
          if (basePart > 0) foldSetRuleDamage(d, basePart, { ...foldMeta, scalingTier: 'base' }, activeFold);
          if (scalePart > 0) {
            foldSetRuleDamage(
              d,
              scalePart,
              { ...foldMeta, note: rallyScalingExtra > 0 ? 'permanent Rally scaling' : 'Link damage multiplier', scalingTier: 'scaling' },
              activeFold
            );
          }
        } else {
          foldSetRuleDamage(d, rawBase, { ...foldMeta, scalingTier: isScalingRule ? 'scaling' : 'base' }, activeFold);
        }
        return { didWork: true, foldedBase: rawBase };
      }
      const dealt = dealDamage(d, rawBase * setMult * foeMultiplier(d));
      if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Bonus');
      return { didWork: dealt > 0, foldedBase: 0 };
    }
    case 'convert': convertCards(d, e.to, e.count, e.area, e.target); return { didWork: true, foldedBase: 0 };
    case 'markCard': return { didWork: markCards(d, e.count) > 0, foldedBase: 0 };
    case 'shield': {
      const amt = e.amount ?? e.count ?? 1;
      return { didWork: addShields(d, amt, e.scope ?? 'fight') > 0, foldedBase: 0 };
    }
    case 'forfeitShield': {
      const want = e.amount ?? 1;
      if (totalShields(d) < want) return { didWork: false, foldedBase: 0 };
      const spent = forfeitShields(d, want);
      if (spent <= 0) return { didWork: false, foldedBase: 0 };
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
    }
    case 'spendTime': {
      if (e.seconds <= 0) return { didWork: false, foldedBase: 0 };
      if (d.timeLeft !== null) {
        if (d.timeLeft < e.seconds + 1) return { didWork: false, foldedBase: 0 };
        d.timeLeft = Math.max(1, d.timeLeft - e.seconds);
        emit(d, 'time_stolen', e.seconds);
      } else if (d.movesLeft !== null) {
        if (d.movesLeft <= 1) return { didWork: false, foldedBase: 0 };
        d.movesLeft = Math.max(1, d.movesLeft - 1);
      }
      bumpSynergy(d, 'time', Math.max(1, Math.round(e.seconds)));
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
    }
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
      d.slotBonusBySource = bonus.map(() => ({}));
      emit(d, 'slot_drain', total, undefined, { slots: nonZeroSlots });
      if (e.fightMultPerTen && e.fightMultPerTen > 0) {
        const tens = Math.floor(total / 10);
        if (tens > 0) {
          applyFightMult(d, {
            mode: 'add',
            amount: e.fightMultPerTen,
            times: tens,
            label: label?.replace(/!$/, '') ?? 'Slot Drain',
            weaponId: ownerWeaponId,
          });
        }
      }
      if (e.mode === 'next_set_mult_damage') {
        const rawBase = total * (e.damageMult ?? 2.5);
        if (foldMeta && activeFold) {
          foldSetRuleDamage(d, rawBase, foldMeta, activeFold);
          return { didWork: true, foldedBase: rawBase };
        }
        const dealt = dealDamage(d, rawBase * setMult * foeMultiplier(d));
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
      const stickySource = currentProvenanceSource(d, ownerWeaponId ? `weapon:${ownerWeaponId}` : 'natural');
      updateCards(d, slots, c => {
        let next: Card = {
          ...c,
          health: (c.health ?? 1) + addHp,
          wasSticky: undefined,
          ...(e.bounty ? { bounty: (c.bounty ?? 0) + e.bounty } : {}),
        };
        if (e.alsoMark && !e.bounty) {
          next = stampCardMarked(next, stickySource, 1, d.gear.bounty);
        }
        return next;
      });
      bumpSynergy(d, 'sticky', slots.length);
      if (e.alsoMark || e.bounty) bumpSynergy(d, 'marks', slots.length);
      emit(d, e.asPinata ? 'pinata' : 'sticky_applied', slots.length, undefined, { slots });
      return { didWork: true, foldedBase: 0 };
    }
    case 'stripSticky': {
      let slots: number[] = [];
      if (e.target === 'tar_row') {
        const rows = tarRows(d);
        slots = d.board
          .map((c, i) => (touchableIdx(d, i) && rows.includes(Math.floor(i / GRID_COLS)) && (isCardSticky(c) || c.tar !== undefined) ? i : -1))
          .filter(i => i >= 0);
      } else if (e.target === 'linked') {
        const linked = d._lastDestroyedLinkSlots.length > 0
          ? d._lastDestroyedLinkSlots
          : [...new Set(d.connections.flatMap(c => [c.positionA, c.positionB]))];
        slots = linked.filter(i => i >= 0 && i < d.board.length && touchableIdx(d, i) && (isCardSticky(d.board[i]) || d.board[i].tar !== undefined));
        // Fallback: if linked slots were already replaced/untouchable, strip any live Sticky card on board
        if (slots.length === 0) {
          const fallback = d.board
            .map((c, i) => (touchableIdx(d, i) && (isCardSticky(c) || c.tar !== undefined) ? i : -1))
            .filter(i => i >= 0);
          if (fallback.length > 0) slots = [d._rng.pick(fallback)];
        }
      } else if (e.target === 'burned') {
        slots = d._lastBurnedSlots.filter(i => i >= 0 && i < d.board.length && touchableIdx(d, i) && (isCardSticky(d.board[i]) || d.board[i].tar !== undefined));
        // When burnPendingCards already recycled the burned Sticky card, still fire igniteRow on its row!
        if (slots.length === 0 && e.igniteRow && d._lastBurnedSlots.length > 0) {
          d._lastTriggerSlot = d._lastBurnedSlots[0];
          igniteCards(d, GRID_COLS, setMult, 'row');
          return { didWork: true, foldedBase: 0 };
        }
      } else {
        slots = d.board
          .map((c, i) => (touchableIdx(d, i) && (isCardSticky(c) || c.tar !== undefined) ? i : -1))
          .filter(i => i >= 0);
      }
      if (slots.length === 0) return { didWork: false, foldedBase: 0 };
      updateCards(d, slots, c => {
        const { tar: _t, health: _h, ...rest } = c;
        return { ...rest, health: undefined, tar: undefined, wasSticky: false };
      });
      bumpSynergy(d, 'sticky', slots.length);
      emit(d, 'sticky_stripped', slots.length, undefined, { slots });
      if (e.damageEach && e.damageEach > 0) {
        const dealt = dealDamage(d, slots.length * e.damageEach * setMult * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Unstuck!', { slots });
      }
      if (e.igniteRow && slots.length > 0) {
        d._lastTriggerSlot = slots[0];
        igniteCards(d, GRID_COLS, setMult, 'row');
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'purgeMarks': {
      if (e.claimWanted) {
        return { didWork: claimWantedCards(d) > 0, foldedBase: 0 };
      }
      const markedSlots = d.board
        .map((c, i) => (touchableIdx(d, i) && isCardMarked(c, d.gear.bounty) ? i : -1))
        .filter(i => i >= 0);
      if (markedSlots.length === 0) return { didWork: false, foldedBase: 0 };
      let cashout = 0;
      let purgedWanted = false;
      for (const idx of markedSlots) {
        const c = d.board[idx];
        if ((c.bounty ?? 0) > 0) cashout += c.bounty!;
        if ((c.chest ?? 0) > 0) cashout += c.chest!;
        if (isCardWanted(c, d.gear.bounty)) purgedWanted = true;
      }
      updateCards(d, markedSlots, c => {
        const { bounty: _b, chest: _ch, marks: _mk, ...rest } = c;
        return {
          ...rest,
          marked: false,
          marks: undefined,
          magnet: false,
          hot: false,
          doubler: false,
          bounty: undefined,
          chest: undefined,
        };
      });
      if (purgedWanted && d.gear.bounty) rollBounty(d);
      const totalRaw = cashout + markedSlots.length * (e.damageEach ?? 0);
      if (totalRaw > 0) {
        const dealt = dealDamage(d, totalRaw * setMult * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Purge Marks!', { slots: markedSlots });
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'quenchFires': {
      const burning = d.board.map((c, i) => (c.onFire ? i : -1)).filter(i => i >= 0);
      if (burning.length > 0) {
        const quenchedIds = new Set(burning.map(i => d.board[i].id));
        updateCards(d, burning, c => ({ ...c, onFire: false, fireStartTime: undefined }));
        if (d.burnMults && Object.keys(d.burnMults).length > 0) {
          const nextMults: Record<string, number> = {};
          for (const [k, v] of Object.entries(d.burnMults)) {
            if (!quenchedIds.has(k)) nextMults[k] = v;
          }
          d.burnMults = nextMults;
        }
        if (d.burnIgnitedBy && Object.keys(d.burnIgnitedBy).length > 0) {
          const nextIgn: Record<string, string> = {};
          for (const [k, v] of Object.entries(d.burnIgnitedBy)) {
            if (!quenchedIds.has(k)) nextIgn[k] = v;
          }
          d.burnIgnitedBy = nextIgn;
        }
        let folded = 0;
        for (const inner of e.thenEffects ?? []) {
          folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
        }
        return { didWork: true, foldedBase: folded };
      }
      // Arm quench for the next Fire ignition (e.g. Time Drop Patient Dew)
      d.ruleState.__quenchNextFire = { fired: true };
      d.pendingQuenchEffects = e.thenEffects ? [...e.thenEffects] : [];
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
      const linkMult = effectiveLinkDamageMult(d);
      const dealt = dealDamage(d, snapped * e.damagePerLink * linkMult * setMult * foeMultiplier(d));
      emit(d, 'links_snapped', dealt, String(snapped), { slots: linkSlots });
      if (e.fightMultPerLink && e.fightMultPerLink > 0) {
        applyFightMult(d, {
          mode: 'add',
          amount: e.fightMultPerLink,
          times: snapped,
          label: label?.replace(/!$/, '') ?? 'Link Snap',
          weaponId: ownerWeaponId,
        });
      }
      if (e.wipeAtCount && snapped >= e.wipeAtCount) {
        wipeBoard(d);
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'drainHolo': {
      // Laser-hit Holo slots (`_laserHitHoloSlots`) were already recycled by `destroyCards` on normal lasers,
      // or remain Holo under `dullLasers`/armored hits — consume them first when refracting a laser!
      const laserHoloSlots = e.firePerpLaser
        ? d._laserHitHoloSlots.filter(s => s >= 0 && s < d.board.length)
        : [];
      const liveHoloSlots = d.board
        .map((c, i) => (touchableIdx(d, i) && c.holo ? i : -1))
        .filter(i => i >= 0);
      let chosen: number[];
      if (e.count === 'all') {
        chosen = liveHoloSlots;
      } else if (laserHoloSlots.length > 0) {
        chosen = laserHoloSlots.slice(0, e.count);
        d._laserHitHoloSlots = laserHoloSlots.slice(e.count);
      } else {
        chosen = d._rng.shuffle(liveHoloSlots).slice(0, e.count);
      }
      if (chosen.length === 0) return { didWork: false, foldedBase: 0 };
      const stillHolo = chosen.filter(s => Boolean(d.board[s]?.holo));
      if (stillHolo.length > 0) {
        updateCards(d, stillHolo, c => ({ ...c, holo: false }));
      }
      d._lastDrainedHoloSlots = chosen;
      d._lastEventSlots = chosen;
      d._lastTriggerSlot = chosen[0];
      syncLiveSynergy(d);
      emit(d, 'holo_drained', chosen.length, undefined, { slots: chosen });
      if (e.damageEach && e.damageEach > 0) {
        const dealt = dealDamage(d, chosen.length * e.damageEach * setMult * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Holo Drain!', { slots: chosen });
      }
      if (e.slotBonusEach && e.slotBonusEach > 0) {
        empowerSlotsByIndices(d, chosen, e.slotBonusEach);
      }
      if (e.fightMultEach && e.fightMultEach > 0) {
        applyFightMult(d, {
          mode: 'add',
          amount: e.fightMultEach,
          times: chosen.length,
          label: label?.replace(/!$/, '') ?? 'Holo Drain',
          weaponId: ownerWeaponId,
        });
      }
      if (e.firePerpLaser) {
        const slot = chosen[0];
        const perpAxis = d._lastLaserAxis === 'col' ? 'row' : 'col';
        const perpSlots =
          perpAxis === 'row'
            ? d.board.map((_, i) => i).filter(i => Math.floor(i / GRID_COLS) === Math.floor(slot / GRID_COLS))
            : d.board.map((_, i) => i).filter(i => i % GRID_COLS === slot % GRID_COLS);
        destroyCards(d, perpSlots, 'laser', { laserAxis: perpAxis });
        enqueue(d, 'weapon', 'laser');
      }
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
    }
    case 'spendCoins': {
      if (e.amount <= 0) return { didWork: false, foldedBase: 0 };
      if (e.requireHeld && d.coins < e.amount) return { didWork: false, foldedBase: 0 };
      const spent = Math.min(d.coins, e.amount);
      if (spent <= 0) return { didWork: false, foldedBase: 0 };
      d.coins -= spent;
      d.fightMetrics.coinsSpent += spent;
      emit(d, 'coins_spent', spent);
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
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
          d._hooks.autoSet(d, { source: ruleKey });
        }
      }
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
    }
    case 'cutMaxHearts': {
      const minRem = e.minRemaining ?? 1;
      if (d.maxHearts === null || d.maxHearts < minRem + e.amount) return { didWork: false, foldedBase: 0 };
      d.maxHearts = Math.max(minRem, d.maxHearts - e.amount);
      if (d.hearts !== null) d.hearts = Math.min(d.hearts, d.maxHearts);
      bumpSynergy(d, 'max_hearts', 1);
      if (e.damagePerRemaining && e.damagePerRemaining > 0) {
        const dealt = dealDamage(d, d.maxHearts * e.damagePerRemaining * setMult * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Sacrifice!');
      }
      if (e.healToFull) heal(d, 'full');
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
    }
    case 'sacrificeHeart': {
      const minRem = e.minRemaining ?? 1;
      if (d.hearts === null || d.hearts < minRem + e.amount) return { didWork: false, foldedBase: 0 };
      hurt(d, e.amount, { bypassShield: true, source: 'passive' });
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
    }
    case 'triggerShading': return { didWork: triggerShading(d, e.ms), foldedBase: 0 };
    case 'quenchShading': {
      const didQuench = quenchShading(d);
      if (!didQuench) return { didWork: false, foldedBase: 0 };
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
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
      } else if (e.target === 'last_event_slots') {
        slots = d._lastEventSlots.filter(i => i >= 0 && i < d.board.length && touchableIdx(d, i));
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
          : d.board.map((c, i) => (touchableIdx(d, i) && isCardMarked(c, d.gear.bounty) ? i : -1)).filter(i => i >= 0).slice(0, 1);
      } else {
        const pool = d.board.map((c, i) => (touchableIdx(d, i) && isSelectable(c) ? i : -1)).filter(i => i >= 0);
        slots = d._rng.shuffle(pool).slice(0, e.count ?? 1);
      }
      if (slots.length === 0) return { didWork: false, foldedBase: 0 };
      if (e.target === 'flipped_fog') {
        liftFogSlots(d, slots, { silent: true });
      }
      const txSource = currentProvenanceSource(d, ownerWeaponId ? `weapon:${ownerWeaponId}` : 'natural');
      updateCards(d, slots, c => {
        let next = c;
        if (e.toShape) next = { ...next, shape: e.toShape };
        if (e.toColor) next = { ...next, color: e.toColor };
        if (e.makeHolo) next = stampCardHolo(next, txSource);
        if (e.makeWild) next = { ...clearCardLocks(next), isWild: true };
        if (e.makeMarked) next = stampCardMarked(next, txSource, 1, d.gear.bounty);
        return next;
      });
      const allowLocked = canMatchLockedCurse(d);
      const liveAfterTx = d.replacing.length === 0 ? d.board : d.board.filter(c => !d.replacing.includes(c.id));
      if (!hasAnySet(liveAfterTx, d.attributes, allowLocked)) {
        const fixed = [...d.board];
        ensureBoardHasSet(d, fixed, slots, { skipFoeDrawEffects: true });
        d.board = fixed;
      }
      if (e.toShape || e.toColor) reflashVeiledShells(d, 1500);
      if (e.makeHolo) syncLiveSynergy(d);
      if (e.makeMarked) bumpSynergy(d, 'marks', slots.length);
      if (e.bonusSeconds && e.bonusSeconds > 0) addTime(d, e.bonusSeconds);
      if (e.echoPerDischarged && e.echoPerDischarged.divisor > 0) {
        const echoes = Math.min(e.echoPerDischarged.maxEchoes, Math.floor(slots.length / e.echoPerDischarged.divisor));
        for (let k = 0; k < echoes; k++) {
          d._hooks.autoSet(d, { source: ruleKey });
        }
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'endEvolution':
      return { didWork: Boolean(d._hooks.endEvolution?.(d, e.weaponId ?? ownerWeaponId)), foldedBase: 0 };
    case 'upgradeParryToPerfect':
      d.ruleState.__upgradeNextParryPerfect = { fired: true };
      return { didWork: true, foldedBase: 0 };
    case 'widenParryWindow':
      applyParryWindowBonus(d, e.pct);
      return { didWork: true, foldedBase: 0 };
    case 'advanceScoop':
      return { didWork: advanceBigScoop(d, e.amount), foldedBase: 0 };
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
          d._hooks.autoSet(d, { bypassBank: true, source: ruleKey });
        }
      }
      return { didWork: true, foldedBase: 0 };
    }
    case 'addFightScaling':
      return { didWork: applyFightScaling(d, e, ruleKey, label, ownerWeaponId), foldedBase: 0 };
    case 'addFightMult': {
      const counterTimes = e.evoCounterKey ? (d.evoCounters?.[e.evoCounterKey] ?? 0) : 1;
      const scaleTimes = e.per ? scaleCount(d, e.per, ownerWeaponId) : 1;
      const times = e.evoCounterKey ? counterTimes : scaleTimes;
      if (times <= 0 && e.mode !== 'set') return { didWork: false, foldedBase: 0 };
      const multKey = e.key ?? currentProvenanceSource(d, 'bonus:battle_scaling');
      if (e.oncePerFight && d.fightScaling?.onceGuards?.[`fightMult:${multKey}`]) {
        return { didWork: false, foldedBase: 0 };
      }
      const resolvedLabel = e.label ?? label?.replace(/!$/, '') ?? undefined;
      const nextVal = applyFightMult(d, {
        key: e.key,
        label: resolvedLabel,
        mode: e.mode,
        amount: e.amount,
        times: Math.max(1, times),
        cap: e.cap,
        oncePerFight: e.oncePerFight,
        weaponId: ownerWeaponId,
      });
      emit(d, 'power_up', Math.round(nextVal * 100) / 100, resolvedLabel ? `${resolvedLabel} ×${Math.round(nextVal * 100) / 100}` : `×${Math.round(nextVal * 100) / 100}`);
      return { didWork: true, foldedBase: 0 };
    }
    case 'scaleSlotPower':
      return {
        didWork: scaleSlotPower(d, e.factor, e.target ?? 'all', { minAdd: e.minAdd, capPerSlot: e.capPerSlot }) > 0,
        foldedBase: 0,
      };
    case 'multiplyCardPower':
      return {
        didWork: multiplyCardPower(d, e.factor, e.target ?? 'all', e.minAdd ?? 0) > 0,
        foldedBase: 0,
      };
    case 'ascendEvolution': {
      // Base weapons (e.g. Catalyst Prism) only boost already-active evolutions and never externally charge un-ignited ones.
      const isEvoSource = currentProvenanceSource(d, '').startsWith('evo:');
      return {
        didWork: Boolean(d._hooks.ascendEvolutions?.(d, e.target ?? 'self', e.amount ?? 1, ownerWeaponId, !isEvoSource)),
        foldedBase: 0,
      };
    }
    case 'damageEvo': {
      const rawBase = evalEvoFormula(e.formula, d.evoCounter ?? 0, 'damage', e.cap);
      if (rawBase <= 0) return { didWork: false, foldedBase: 0 };
      if (foldMeta && activeFold) {
        foldSetRuleDamage(d, rawBase, { ...foldMeta, scalingTier: 'scaling' }, activeFold);
        return { didWork: true, foldedBase: rawBase };
      }
      const dealt = dealDamage(d, rawBase * setMult * foeMultiplier(d));
      if (dealt > 0) emit(d, 'hit', dealt, label ?? 'EVO Surge');
      return { didWork: dealt > 0, foldedBase: 0 };
    }
    case 'bumpEvoCounter': {
      const before = d.evoCounter ?? 0;
      const after = bumpEvoCounter(d, e.amount);
      return { didWork: after > before, foldedBase: 0 };
    }
    case 'spendEvoCounter': {
      const spent = consumeEvoCounter(d, e.amount, e.minRequired ?? 1);
      if (spent <= 0) return { didWork: false, foldedBase: 0 };
      let folded = 0;
      if (e.perSpent) {
        if (e.perSpent.slotPowerEach && e.perSpent.slotPowerEach > 0) {
          empowerSlots(d, Math.round(e.perSpent.slotPowerEach * spent), e.perSpent.slotPowerTarget ?? 'all');
        }
        if (e.perSpent.damageEach && e.perSpent.damageEach > 0) {
          const rawBase = e.perSpent.damageEach * spent;
          if (foldMeta && activeFold) {
            foldSetRuleDamage(d, rawBase, { ...foldMeta, note: `Cashed in ${spent} EVO`, scalingTier: 'scaling' }, activeFold);
            folded += rawBase;
          } else {
            const dealt = dealDamage(d, rawBase * setMult * foeMultiplier(d));
            if (dealt > 0) emit(d, 'hit', dealt, label ?? 'EVO Cash-In!');
          }
        }
        if (e.perSpent.coinsEach && e.perSpent.coinsEach > 0) {
          addCoins(d, Math.round(e.perSpent.coinsEach * spent));
        }
        if (e.perSpent.holoEach && e.perSpent.holoEach > 0) {
          convertCards(d, 'holo', Math.min(d.board.length, Math.round(e.perSpent.holoEach * spent)));
        }
        if (e.perSpent.shieldEvery && e.perSpent.shieldEvery > 0) {
          const shields = Math.floor(spent / e.perSpent.shieldEvery);
          if (shields > 0) addShields(d, shields, 'fight');
        }
        if (e.perSpent.healEvery && e.perSpent.healEvery > 0) {
          const hearts = Math.floor(spent / e.perSpent.healEvery);
          if (hearts > 0) heal(d, hearts);
        }
      }
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
    }
    case 'suppressEvolution': {
      const ok = Boolean(d._hooks.suppressEvolution?.(d, e.target ?? 'other', ownerWeaponId));
      if (!ok) return { didWork: false, foldedBase: 0 };
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
    }
    case 'resetCombo': {
      if (d.combo <= 0 && (d.bonusCombo ?? 0) <= 0) return { didWork: false, foldedBase: 0 };
      const stepsLost = Math.max(Math.max(0, d.combo - 1), d.bonusCombo ?? 0);
      d.combo = 0;
      d.bonusCombo = 0;
      d.passive.hotStreak = false;
      syncLiveSynergy(d);
      if (e.damagePerStep && e.damagePerStep > 0 && stepsLost > 0) {
        const dealt = dealDamage(d, stepsLost * e.damagePerStep * setMult * foeMultiplier(d));
        if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Combo Cash-In!');
      }
      if (e.fightMultPerStep && e.fightMultPerStep > 0 && stepsLost > 0) {
        applyFightMult(d, {
          mode: 'add',
          amount: e.fightMultPerStep,
          times: stepsLost,
          label: label?.replace(/!$/, '') ?? 'Combo Surge',
          weaponId: ownerWeaponId,
        });
      }
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
    }
    case 'resetSnowball': {
      const stacks = d.gear.snowball;
      if (stacks <= 0) return { didWork: false, foldedBase: 0 };
      d.gear.snowball = 0;
      const dealt = dealDamage(d, stacks * e.damagePerStack * setMult * foeMultiplier(d));
      if (dealt > 0) emit(d, 'hit', dealt, label ?? 'Avalanche!');
      if (e.fightMultPerStack && e.fightMultPerStack > 0) {
        applyFightMult(d, {
          mode: 'add',
          amount: e.fightMultPerStack,
          times: stacks,
          label: label?.replace(/!$/, '') ?? 'Avalanche',
          weaponId: ownerWeaponId,
        });
      }
      if (e.triggerWipe) wipeBoard(d);
      return { didWork: true, foldedBase: 0 };
    }
    case 'addSnowball': {
      if (e.amount <= 0) return { didWork: false, foldedBase: 0 };
      const before = d.gear.snowball;
      d.gear.snowball += e.amount;
      const crossed = Math.floor(d.gear.snowball / 5) - Math.floor(before / 5);
      for (let k = 0; k < crossed; k++) signalGrowth(d, { on: 'feat', name: 'snowballRoll5' });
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
        .map((c, i) => (touchableIdx(d, i) && isCardHazard(c) ? i : -1))
        .filter(i => i >= 0);
      if (hazards.length > 0) {
        const slot = d._rng.pick(hazards);
        const target = d.board[slot];
        const targetId = target.id;
        const wasBombOrSnare = Boolean(
          target.hasBomb || target.hasCountdown || target.snare || d.timeBombIds.includes(targetId)
        );
        updateCards(d, [slot], cleanseHazardCard);
        if (d.timeBombIds.includes(targetId)) d.timeBombIds = d.timeBombIds.filter(id => id !== targetId);
        bumpSynergy(d, 'hazards', 1);
        emit(d, 'trap_defused', undefined, 'hazard', { slots: [slot] });
        if (wasBombOrSnare) {
          d.trapsDefused += 1;
          d.fightMetrics.trapsDefused += 1;
          enqueue(d, 'trapDefused');
        }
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
    case 'sacrificeDecoy': {
      const decoyIdx = d.board.findIndex((c, i) => touchableIdx(d, i) && c.decoyOf !== undefined);
      if (decoyIdx < 0) return { didWork: false, foldedBase: 0 };
      const row = Math.floor(decoyIdx / GRID_COLS);
      const rowSlots = d.board.map((_, i) => i).filter(i => Math.floor(i / GRID_COLS) === row);
      destroyCards(d, rowSlots, 'explosion', { bonusDamage: e.blastRowDamage });
      let folded = 0;
      for (const inner of e.thenEffects ?? []) {
        folded += runEffect(d, inner, label, foldMeta, ownerWeaponId, isHighFreq, ruleKey).foldedBase;
      }
      return { didWork: true, foldedBase: folded };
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
        const lockedOneHp = (mods(d).passiveTuning?.['glass.lockOneHp'] ?? 0) > 0;
        if (d.maxHearts !== null && !lockedOneHp && (!e.maxHeartOnce || !fs.onceGuards![guardKey])) {
          d.maxHearts += 1;
          bumpSynergy(d, 'max_hearts', 1);
          if (e.maxHeartOnce) fs.onceGuards![guardKey] = true;
        }
        if (e.burstDamage && e.burstDamage > 0) {
          const dealt = dealDamage(d, e.burstDamage * setMult * foeMultiplier(d));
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
    case 'simplify': simplify(d, e.ms); return { didWork: true, foldedBase: 0 };
    case 'doubleNext':
      d.doubleNext += 1;
      emit(d, 'double_ready', d.doubleNext);
      return { didWork: true, foldedBase: 0 };
    case 'freeze':
      d.frozenMs = Math.max(d.frozenMs, e.ms);
      d.fightMetrics.freezes += 1;
      bumpSynergy(d, 'time', Math.max(1, Math.round(e.ms / 1000)));
      emit(d, 'freeze', e.ms);
      return { didWork: true, foldedBase: 0 };
    case 'redeal': redeal(d); return { didWork: true, foldedBase: 0 };
    case 'comboStep': {
      addComboSteps(d, e.amount);
      const steps = Math.min(4, Math.max(0, Math.round(e.amount)));
      for (let k = 0; k < steps; k++) enqueue(d, 'comboStep');
      return { didWork: steps > 0, foldedBase: 0 };
    }
    case 'extendEvolutions':
      return { didWork: Boolean(d._hooks.extendEvolutions?.(d, e.ms, e.target ?? 'all', ownerWeaponId)), foldedBase: 0 };
    case 'nextSetMultiplier':
      d.nextSetMultiplier = Math.min(BASE_RULES.maxNextSetMultiplier, d.nextSetMultiplier + (e.times - 1));
      emit(d, 'charged', d.nextSetMultiplier);
      return { didWork: true, foldedBase: 0 };
    case 'emptyHeart': {
      if (d.maxHearts === null || (mods(d).passiveTuning?.['glass.lockOneHp'] ?? 0) > 0) {
        return { didWork: false, foldedBase: 0 };
      }
      const capKey = `${ruleKey ?? 'emptyHeart'}:maxHearts`;
      const prevGains = d.ruleState[capKey]?.fightFirings ?? 0;
      if (e.maxPerFight !== undefined && prevGains >= e.maxPerFight) return { didWork: false, foldedBase: 0 };
      const grant =
        e.maxPerFight !== undefined
          ? Math.min(e.amount, e.maxPerFight - prevGains)
          : e.amount;
      if (grant <= 0) return { didWork: false, foldedBase: 0 };
      d.maxHearts += grant;
      d.ruleState[capKey] = { ...d.ruleState[capKey], fightFirings: prevGains + grant };
      bumpSynergy(d, 'max_hearts', grant);
      if (e.fill) heal(d, grant);
      return { didWork: true, foldedBase: 0 };
    }
    case 'link': {
      const before = d.connections.length;
      const added = addRandomConnections(d, e.count);
      if (added > 0) {
        emit(d, 'link', added, undefined, { slots: newLinkSlots(d, before) });
        return { didWork: true, foldedBase: 0 };
      }
      return { didWork: false, foldedBase: 0 };
    }
    case 'advanceTricks': advanceTricks(d, e.ms); return { didWork: true, foldedBase: 0 };
    case 'chiselCairns':
      return { didWork: chiselAllCairns(d, e.amount, e.resetErosion), foldedBase: 0 };
    case 'igniteEmbers': {
      let pool: number[] = [];
      if (e.target === 'row') {
        pool = areaIndices(d, { shape: 'matched_row' }).filter(i => touchableIdx(d, i) && isSelectable(d.board[i]));
      } else if (e.target === 'neighbors') {
        const baseSlots = d._setCtx?.slots ?? (d._lastTriggerSlot !== null ? [d._lastTriggerSlot] : []);
        pool = [...new Set(baseSlots.flatMap(s => getAdjacentIndices(s, d.board.length)))].filter(
          i => touchableIdx(d, i) && isSelectable(d.board[i]) && !isCardEmber(d.board[i])
        );
      }
      if (pool.length === 0) {
        pool = d.board
          .map((c, i) => (touchableIdx(d, i) && isSelectable(c) && !isCardEmber(c) ? i : -1))
          .filter(i => i >= 0);
      }
      const chosen = d._rng.shuffle(pool).slice(0, Math.max(0, e.count));
      const hit = kindleEmberSlots(d, chosen, { whiteHot: e.whiteHot, ignoreCap: true });
      if (hit > 0) enqueue(d, 'weapon', 'fire');
      return { didWork: hit > 0, foldedBase: 0 };
    }
    case 'freezeEmbers':
      return { didWork: freezeAllEmbers(d, e.ms), foldedBase: 0 };
    case 'chargeEvolutions': {
      if (e.amount <= 0) return { didWork: false, foldedBase: 0 };
      d._hooks.chargeEvolutions?.(d, e.amount);
      return { didWork: true, foldedBase: 0 };
    }
    case 'revealShells':
      return { didWork: revealAllShells(d, e.ms, e.bonusPower), foldedBase: 0 };
    case 'extendStorm':
      return { didWork: extendActiveStorm(d, e.ms, e.satisfy), foldedBase: 0 };
    case 'extendViperChain':
      return { didWork: extendActiveViperChain(d, e.ms), foldedBase: 0 };
    case 'addHarmony':
      return { didWork: addHareHarmony(d, e.amount), foldedBase: 0 };
    case 'rechargeStamp': {
      if (d.passive.stampReady) return { didWork: false, foldedBase: 0 };
      d.passive.stampReady = true;
      d.passive.stampProgress = 0;
      emit(d, 'stamp_ready', undefined, 'Stamp Ready!');
      return { didWork: true, foldedBase: 0 };
    }
    default: return { didWork: false, foldedBase: 0 };
  }
};

/** Returns true when the effect actually performed non-zero work (used by lab dead-rule telemetry). */
export const applyEffect = (
  d: Draft,
  e: Effect,
  label?: string,
  ownerWeaponId?: string,
  ruleKey?: string
): boolean => {
  const resolvedKey =
    ruleKey ??
    d._chain[d._chain.length - 1] ??
    (ownerWeaponId ? `weapon:${ownerWeaponId}` : undefined);
  return runEffect(d, e, label, undefined, ownerWeaponId, false, resolvedKey).didWork;
};
