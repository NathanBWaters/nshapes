/**
 * The rule interpreter: resolves queued fight events against every live rule
 * (skill nodes, held weapons + Synergy cross-edges, active per-weapon timed
 * evolutions), checks conditions and runs effects. Effects that fire weapon
 * behaviour queue a `weapon` trigger of their kind, so any source can chain
 * into any other.
 *
 * Loop safety: a rule never reacts to events its own effects caused (directly
 * or through other rules), and one action resolves at most 32 rule firings.
 */
import type { Condition, Effect, Scale, SynergyAttrId, Trigger, WeaponTriggerKind } from './types';
import { cleanseBoard } from '../engine/hazards';
import { isSelectable } from '../engine/sets';
import { BASE_RULES } from '../data/rules';
import {
  addCoins, addGraces, addHints, addRandomConnections, addTime, addXp, areaIndices, armorCard,
  bumpSynergy, dealDamage, destroyCards, emit, empowerBoard, enqueue, foeMultiplier, foldSetRuleDamage,
  growBoard, heal, igniteCards, liveRulesOf, markCards, MAX_BURNS_PER_ACTION, newLinkSlots, notifyEvoEvent,
  powerCardBonusFor, recordRuleFiring, recordRuleZeroOp, redeal, simplify, touchable as touchableIdx,
  LUCK_CAP_PCT, mods, signalGrowth,
  type Draft, type FightEvent, type FoldedRuleItem,
} from '../engine/fight';
import { addMagnet, advanceTricks, feedChest, repairGlass, stampAlbum } from '../engine/gear';
import { chargeWeaponEvolutions, extendEvolutions } from '../engine/evolutions';
import { addComboSteps, patienceMs } from '../engine/passives';
import { activeWeaponEvolutions, getSkillNode, getWeaponEvolution, type KeyedRule } from '../engine/sources';

export const MAX_FIRINGS_PER_ACTION = 32;
/** Max times a single rule key may fire within one synchronous chain (allows 1 bounce for Pinball / Powder Keg). */
export const MAX_CHAIN_OCCURRENCES = 2;
/** Max times a single evolution rule may fire on high-frequency collateral triggers within one action. */
export const MAX_COLLATERAL_EVO_FIRINGS_PER_ACTION = 2;
/** Max free autoSets (`echo` / `autoSet`) triggered by evolution rules within a single player action. */
export const MAX_EVO_ECHOES_PER_ACTION = 1;

/**
 * Triggers that fire per-card or per-proc (and can enqueue 5–20 sibling events inside
 * one Set or burn wave). Synergy-scaled damage on these triggers uses tighter step & damage
 * caps so linked/burning webs scale explosively without quadratic 20×–55× blowouts.
 */
const HIGH_FREQ_TRIGGERS = new Set<Trigger['on']>([
  'linkDestroyed',
  'cardBurned',
  'weapon',
  'healed',
  'hurt',
  'cardBroken',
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
  'grudgeRelease',
]);

const SYNERGY_KEYS = new Set<string>([
  'field_size', 'destruction', 'marks', 'coins', 'burn', 'links', 'holo',
  'graces', 'hints', 'vitality', 'streaks', 'hazards', 'parries', 'prism', 'echoes',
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
  if (base.startsWith('evo:')) return getWeaponEvolution(base.slice(4))?.weaponId;
  const slot = /^w(\d+):(.*)$/.exec(base);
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
    const slot = /^w(\d+):(.*)$/.exec(base);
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

const holds = (d: Draft, c: Condition): boolean => {
  switch (c.kind) {
    case 'chance': return d._rng.next() * 100 < c.pct * (1 + Math.min(LUCK_CAP_PCT, mods(d).luckPct ?? 0) / 100);
    case 'heartsAtMost': return d.hearts !== null && d.hearts <= c.n;
    case 'heartsFull': return d.hearts !== null && d.maxHearts !== null && d.hearts >= d.maxHearts;
    case 'comboAtLeast': return d.combo >= c.n;
    case 'diffCount': return d._setCtx?.diffCount === c.n;
    case 'diffCountAtMost': return d._setCtx !== null && d._setCtx.diffCount <= c.n;
    case 'diffCountAtLeast': return d._setCtx !== null && d._setCtx.diffCount >= c.n;
    case 'rainbowSet': return !!d._setCtx?.rainbow;
    case 'hintedSet': return !!d._setCtx?.hinted;
    case 'noMistakesThisFight': return d.mistakes === 0;
    case 'evolutionActive': return d.weaponEvolutions.some(e => e.phase === 'active');
    case 'timeSinceLastSetAtLeast': return sinceLastSet(d) >= c.ms;
    case 'patient': return sinceLastSet(d) >= patienceMs(d);
    case 'timeSinceLastSetAtMost': return sinceLastSet(d) <= c.ms;
    case 'boardAtLeast': return d.board.length >= c.n;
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
  switch (t.on) {
    case 'set': return ev.on === 'set';
    case 'firstSetOfWave': return ev.on === 'set' && !!d._setCtx?.firstOfWave;
    case 'everyNthSet': return ev.on === 'set' && t.n > 0 && (d._setCtx?.matchNo ?? d.matches) % t.n === 0;
    case 'setsWithin': {
      if (ev.on !== 'set') return false;
      const st = d.ruleState[key] ?? {};
      const times = [...(st.times ?? []), d.elapsedMs].filter(x => d.elapsedMs - x <= t.withinMs);
      const full = times.length >= t.count;
      d.ruleState[key] = { ...st, times: full ? [] : times };
      return full;
    }
    case 'weapon': return ev.on === 'weapon' && ev.kind === t.kind;
    case 'trick': return ev.on === 'trick' && ev.trick === t.kind;
    case 'parry': return ev.on === 'parry' && (!t.perfect || !!ev.perfect);
    case 'weaponEvolutionStart':
      return ev.on === 'weaponEvolutionStart' && (!t.weaponId || ev.weaponId === t.weaponId);
    case 'weaponEvolutionEnd':
      return ev.on === 'weaponEvolutionEnd' && (!t.weaponId || ev.weaponId === t.weaponId);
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
  if (!conditionsHold(d, kr.rule.when)) return;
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
    const res = runEffect(d, e, kr.rule.callout, foldMeta, ownerWeaponId, isHighFreq);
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
  // A weapon's own rule fired: feeds weapon growth, FightMetrics.ownTriggers, and `weapon_proc('own')` evolutions
  const own = /^w\d+:(.+)#\d+$/.exec(kr.key);
  if (own) {
    const wid = own[1];
    d.fightMetrics.ownTriggers[wid] = (d.fightMetrics.ownTriggers[wid] ?? 0) + 1;
    signalGrowth(d, { on: 'own', weaponId: wid });
    notifyEvoEvent(d, { on: 'own', weaponId: wid });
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

// ─── Effects ────────────────────────────────────────────────────────────────

/**
 * What a scaling effect counts right now (supports all 15 Synergy Graph nodes + legacy scales).
 * Cumulative Synergy Graph counters are normalized by `SYNERGY_RULE_DIVISOR` and bounded by
 * `SET_SYNERGY_STEP_CAP` (or `COLLATERAL_SYNERGY_STEP_CAP` on high-frequency collateral triggers).
 */
export const scaleCount = (d: Draft, per: Scale, highFreq = false): number => {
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
    case 'missingHeart': return d.hearts !== null && d.maxHearts !== null ? Math.max(0, d.maxHearts - d.hearts) : 0;
    case 'heart': return d.hearts ?? 0;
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

/** Turn random plain cards into Power, Gold, or Holo cards. */
const convertCards = (d: Draft, to: 'power' | 'gold' | 'holo', count: number) => {
  const plain = d.board
    .map((c, i) => {
      if (!touchableIdx(d, i) || !isSelectable(c) || c.snare) return -1;
      if (to === 'holo') return c.holo ? -1 : i;
      return !c.bonusPoints && !c.bonusMoney ? i : -1;
    })
    .filter(i => i >= 0);
  const chosen = d._rng.shuffle(plain).slice(0, count);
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
    bumpSynergy(d, 'holo', chosen.length);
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

/** Run a weapon effect's behaviour once, without queuing its trigger. */
export const runWeaponEffect = (d: Draft, e: Effect) => {
  switch (e.do) {
    case 'explode': destroyCards(d, areaIndices(d, e.area), 'explosion'); break;
    case 'laser': destroyCards(d, areaIndices(d, e.area), 'laser'); break;
    case 'ricochet': destroyCards(d, areaIndices(d, { shape: 'random', count: e.count }), 'ricochet'); break;
    case 'ignite': igniteCards(d, e.count); break;
    case 'heal': heal(d, e.amount); break;
    case 'coins': addCoins(d, e.amount); break;
    case 'time': addTime(d, e.seconds); break;
    case 'hint': addHints(d, e.amount); break;
    case 'grace': addGraces(d, e.amount); break;
    case 'xp': {
      const times = e.per ? scaleCount(d, e.per) : 1;
      addXp(d, e.amount * times);
      break;
    }
    case 'growBoard': growBoard(d, e.count); break;
    case 'trigger': {
      const inner = triggerEffect(d, e.kind);
      if (inner === 'autoSet') {
        d.fightMetrics.echoes += 1;
        bumpSynergy(d, 'echoes', 1);
        d._hooks.autoSet(d);
      } else {
        runWeaponEffect(d, inner);
      }
      break;
    }
    default: break;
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
    runWeaponEffect(d, replay);
    enqueue(d, 'weapon', kind);
  }
};

const runEffect = (
  d: Draft,
  e: Effect,
  label?: string,
  foldMeta?: FoldedRuleItem,
  ownerWeaponId?: string,
  isHighFreq = false
): { didWork: boolean; foldedBase: number } => {
  const kind = e.do === 'trigger' ? e.kind : WEAPON_KIND[e.do];
  if (kind) {
    const times = takeDouble(d) ? 2 : 1;
    let ran = false;
    for (let i = 0; i < times; i++) {
      if (e.do === 'xp' && e.per && e.amount * scaleCount(d, e.per, isHighFreq) <= 0) continue;
      runWeaponEffect(d, e);
      enqueue(d, 'weapon', kind);
      ran = true;
    }
    return { didWork: ran, foldedBase: 0 };
  }
  switch (e.do) {
    case 'damage': {
      const isSynergyScaled = Boolean(e.per && SYNERGY_KEYS.has(e.per));
      const times = e.per ? scaleCount(d, e.per, isHighFreq) : 1;
      if (times <= 0 || e.amount <= 0) return { didWork: false, foldedBase: 0 };
      let rawBase = e.amount * times;
      if (isSynergyScaled) {
        const dmgCap = isHighFreq ? COLLATERAL_SYNERGY_DAMAGE_CAP : SET_SYNERGY_DAMAGE_CAP;
        rawBase = Math.min(dmgCap, rawBase);
      }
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
    case 'convert': convertCards(d, e.to, e.count); return { didWork: true, foldedBase: 0 };
    case 'markCard': return { didWork: markCards(d, e.count) > 0, foldedBase: 0 };
    case 'shield':
      d.freeMistakesLeft += e.count;
      bumpSynergy(d, 'vitality', e.count);
      emit(d, 'free_mistake', d.freeMistakesLeft);
      return { didWork: true, foldedBase: 0 };
    case 'cleanse': cleanseBoard(d); return { didWork: true, foldedBase: 0 };
    case 'empowerBoard': empowerBoard(d, e.amount); return { didWork: true, foldedBase: 0 };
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
      d._hooks.autoSet(d);
      return { didWork: true, foldedBase: 0 };
    case 'comboStep': addComboSteps(d, e.amount); return { didWork: true, foldedBase: 0 };
    case 'chargeEvolution':
      return { didWork: chargeWeaponEvolutions(d, e.target, e.amount, ownerWeaponId), foldedBase: 0 };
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
    case 'emptyHeart':
      if (d.maxHearts !== null) {
        d.maxHearts += e.amount;
        return { didWork: true, foldedBase: 0 };
      }
      return { didWork: false, foldedBase: 0 };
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
