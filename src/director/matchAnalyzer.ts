/** TrioEvo Director's Cut — Match Intelligence & Counterfactual "Stockfish" Analyzer. */
import type { IconName } from '../components/Icon';
import type { AttributeName, Card, CharacterName, Weapon } from '../types';
import type {
  AdventureSave, BiomeId, FightLogEntry, FightLogLine, LevelDef, RunAction, RunEvent, RunEventType,
  RunState, SynergyAttrId, WeaponEvolutionDef,
} from '../adventure/types';
import { getArmoryWeapon } from '../adventure/data/armory';
import { getWeaponEvolution, normalizeLegacyEvolutionId, resolvedEquippedEvolution, WEAPON_EVOLUTIONS } from '../adventure/data/evolutions';
import { getFighter } from '../adventure/data/fighters';
import { foeDisplay } from '../adventure/data/foes';
import { PARRY_RULES } from '../adventure/data/parry';
import { describePassive, PASSIVES } from '../adventure/data/passives';
import { resolveRunReliefOptions } from '../adventure/data/relief';
import { evolutionSynergyAttrs, getWeaponSynergyProfile, SYNERGY_ATTR_META, weaponSynergyAttrs } from '../adventure/data/synergy';
import { ownerOfEvent, weaponGuide } from '../adventure/data/weaponGuide';
import { buildDamageStory } from '../adventure/engine/damageStory';
import { setMatchesCounter } from '../adventure/engine/parry';
import { attachEventCards, inflateAction, parseSocialReplayBundle, type FightRecording } from '../adventure/engine/replay';
import { createRun, runReducer, type RunOverrides } from '../adventure/engine/run';
import { allSets, canMatchLockedCurse, countDifferentAttributes, isRainbowMatch } from '../adventure/engine/sets';
import { createEmptyLoadout, normalizeLoadout } from '../rig/loadout';
import { buildSpireWeaponBuilds, SPIRE_FIGHT_FEATURES } from '../spire/engine/bridge';
import { formatBigNumber, formatMultiplier } from '../utils/bigNumber';
import { normalizeFighterName } from '../utils/fighterMigration';
import { isValidCombination } from '../utils/gameUtils';
import { safeDisplayNameForViewer } from '../social/username';
import { clamp, round1, round2 } from './directorUtils';
import type { DirectorRecordedMeta, DirectorRenderRequest } from './protocol';
import type {
  AnalyzedMove, BuildWeaponSummary, DamageCurvePoint, DamageSourceChartSeries, EquationStep,
  EvaluatedCascadeBeat, MatchAnalysisDossier, MoveRating, SynergyBridgeSummary, TraitCheckSummary,
} from './storyboardSchema';

// ─── Display & FX Schedule Constants (exact parity with fx/script.ts) ───────

const TRAIT_HEADERS: Record<AttributeName, string> = { shape: 'Shape', color: 'Color', number: 'Number', shading: 'Shading', background: 'Background' };
const TRAIT_LABELS: Partial<Record<AttributeName, Record<string, string>>> = {
  shape: { oval: 'Circle', diamond: 'Triangle', squiggle: 'Bolt' }, color: { red: 'Orange', green: 'Blue', purple: 'Purple' },
  shading: { solid: 'Solid', striped: 'Striped', open: 'Open' }, background: { white: 'White', beige: 'Mist', charcoal: 'Charcoal' },
};
type FxTimingConfig = {
  budget: {
    maxBoardSettleMs: number; maxCascadeMs: number;
    ghostBreakMs: { shatter: number; vaporise: number }; ghostSlackMs: number;
  };
  timing: { gridMs: number; flightMs: number; strikeMs: number; settleMs: number; maxSteps: number };
  chainLead: number;
};

const FALLBACK_FX_CONFIG: FxTimingConfig = {
  budget: { maxBoardSettleMs: 450, maxCascadeMs: 650, ghostBreakMs: { shatter: 160, vaporise: 160 }, ghostSlackMs: 20 },
  timing: { gridMs: 62.5, flightMs: 240, strikeMs: 80, settleMs: 60, maxSteps: 14 },
  chainLead: 2,
};

function loadFxTimingConfig(): FxTimingConfig {
  try {
    // Load canonical FX_BUDGET / FX_TIMING / CHAIN_LEAD from adventure/fx/script when RN modules resolve (Jest/app);
    // gracefully fall back in pure-Node CLI containers where react-native Flow syntax is absent.
    const scriptMod = require('../adventure/fx/script') as { FX_BUDGET?: FxTimingConfig['budget']; FX_TIMING?: FxTimingConfig['timing'] };
    const audioMod = require('../audio/fightAudio') as { CHAIN_LEAD?: number };
    if (scriptMod?.FX_BUDGET && scriptMod?.FX_TIMING) {
      return {
        budget: scriptMod.FX_BUDGET,
        timing: scriptMod.FX_TIMING,
        chainLead: typeof audioMod?.CHAIN_LEAD === 'number' ? audioMod.CHAIN_LEAD : FALLBACK_FX_CONFIG.chainLead,
      };
    }
  } catch { /* pure Node tsx runtime without react-native */ }
  return FALLBACK_FX_CONFIG;
}

const FX_CFG = loadFxTimingConfig();
export const DIRECTOR_FX_BUDGET = FX_CFG.budget;
export const DIRECTOR_FX_TIMING = { ...FX_CFG.timing, chainLead: FX_CFG.chainLead } as const;
const SOUR_CALLS = ['Off the rope', 'Glass Sword shattered', 'Thorns bite', 'Fuse burnt out', 'The curse spreads', 'Rust'] as const;

const BEAT_ICONS: Record<EvaluatedCascadeBeat['kind'], IconName> = {
  hit: 'lorc/crossed-swords', blast: 'lorc/bright-explosion', laser: 'lorc/lightning-arc',
  ricochet: 'lorc/bouncing-sword', link_burst: 'lorc/linked-rings', echo: 'lorc/echo-ripples',
  evo: 'lorc/crystal-shine', parry: 'lorc/shield-reflect', burn: 'lorc/campfire',
};
const EVENT_BEAT_KIND: Partial<Record<RunEventType, EvaluatedCascadeBeat['kind']>> = {
  hit: 'hit', rainbow: 'hit', surge_hit: 'hit', hot_streak_hit: 'hit', grudge_release: 'hit', patience: 'hit', trap_defused: 'hit',
  blast: 'blast', board_wipe: 'blast', pinata_break: 'blast', laser: 'laser', ricochet: 'ricochet',
  link_burst: 'link_burst', links_snapped: 'link_burst', echo: 'echo', scoop: 'echo',
  evolution_start: 'evo', evolution_ascend: 'evo', parry: 'parry', perfect_parry: 'parry', fire: 'burn',
};
const STATIC_BEAT_META: Partial<Record<RunEventType, { sourceLabel: string; sourceIcon: IconName }>> = {
  perfect_parry: { sourceLabel: 'Perfect Parry', sourceIcon: 'lorc/shield-reflect' },
  parry: { sourceLabel: 'Parry Counter', sourceIcon: 'lorc/shield-reflect' },
  scoop: { sourceLabel: PASSIVES.big_scoop.name, sourceIcon: PASSIVES.big_scoop.icon },
  rainbow: { sourceLabel: 'Rainbow Match', sourceIcon: 'lorc/rainbow-star' },
  surge_hit: { sourceLabel: 'Shading Surge', sourceIcon: 'lorc/power-lightning' },
  echo: { sourceLabel: 'Echo Match', sourceIcon: 'lorc/echo-ripples' },
  fire: { sourceLabel: 'Burn Cascade', sourceIcon: 'lorc/campfire' },
};
const FLYING_EVENTS = new Set<RunEventType>([
  'hit', 'rainbow', 'surge_hit', 'blast', 'laser', 'ricochet', 'link_burst', 'links_snapped',
  'echo', 'pinata_break', 'hot_streak_hit', 'grudge_release', 'patience', 'trap_defused', 'parry', 'perfect_parry', 'board_wipe', 'rule',
]);
const SILENT_EVENTS = new Set<RunEventType>(['mistake', 'combo', 'evo_progress', 'evolution_start', 'evolution_end', 'parry_warn', 'countdown', 'regen']);
const AMBIENT_EVENTS = new Set<RunEventType>(['countdown', 'regen', 'evo_progress', 'evo_almost', 'parry_warn']);

// ─── Event Classification, Trait Checks & Cascade Beats ─────────────────────

const fmtCompact = (n: number) => formatBigNumber(n, { compactFrom: 1000 });
const posFinite = (v?: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const clampTier = (t?: number): 1 | 2 | 3 | 4 => (t === 2 || t === 3 || t === 4 ? t : 1);
const isSetHit = (e: RunEvent) => (e.type === 'hit' && !e.text) || e.type === 'surge_hit';
const isLead = (e: RunEvent) => isSetHit(e) || e.type === 'rainbow';
const isSour = (e: RunEvent) => e.type === 'rule' && ((e.amount ?? 0) < 0 || Boolean(e.text && SOUR_CALLS.some((p) => e.text!.startsWith(p))));
const isContrib = (e: RunEvent) => e.type !== 'rule' || (posFinite(e.amount) > 0 && !e.slots && !(e.text ?? '').includes('×'));
const takesSlot = (e: RunEvent, hasHit: boolean) =>
  !(isSetHit(e) || (e.type === 'rainbow' && hasHit) || e.type === 'evolution_start' || e.type === 'evolution_end' || e.type === 'evo_progress') &&
  (isSour(e) || !SILENT_EVENTS.has(e.type));

function weaponIdFromSource(source?: string): string | null {
  if (!source) return null;
  const base = source.split('#')[0];
  if (base.startsWith('weapon:')) return base.slice(7);
  const m = /^w\d+:(.*)$/.exec(base);
  return m ? m[1].split(':')[0] : base.startsWith('evo:') ? getWeaponEvolution(base.slice(4))?.weaponId ?? null : null;
}
const evoIdFromEvent = (e: RunEvent): string | null => {
  const base = e.source?.split('#')[0];
  if (base?.startsWith('evo:') && getWeaponEvolution(base.slice(4))) return base.slice(4);
  return e.text ? WEAPON_EVOLUTIONS.find((d) => d.id === e.text || d.name === e.text)?.id ?? null : null;
};

const rawTrait = (c: Card, t: AttributeName) => (t === 'background' ? c.background ?? 'white' : c[t]);
const fmtTrait = (c: Card, t: AttributeName) => (c.isWild ? 'Wild' : TRAIT_LABELS[t]?.[String(rawTrait(c, t))] ?? String(rawTrait(c, t)));

function computeTraitChecks(cards: readonly Card[], attrs: readonly AttributeName[]): TraitCheckSummary[] {
  if (cards.length < 3) return [];
  const trio = cards.slice(0, 3), nonWild = trio.filter((c) => !c.isWild);
  return attrs.map((trait) => ({
    trait, label: TRAIT_HEADERS[trait],
    relation: nonWild.length <= 1 ? 'all_different'
      : nonWild.length === 2 ? (rawTrait(nonWild[0], trait) === rawTrait(nonWild[1], trait) ? 'all_same' : 'all_different')
      : new Set(nonWild.map((c) => rawTrait(c, trait))).size === 3 ? 'all_different' : 'all_same',
    values: [fmtTrait(trio[0], trait), fmtTrait(trio[1], trait), fmtTrait(trio[2], trait)],
  }));
}

type BeatMeta = { sourceLabel: string; sourceWeaponId?: string; sourceIcon: IconName };

function resolveBeatSourceMeta(e: RunEvent, kind: EvaluatedCascadeBeat['kind'], weapons: readonly Weapon[]): BeatMeta {
  const fromEvo = (id: string | null): BeatMeta | null => {
    const evo = id ? getWeaponEvolution(id) : undefined;
    return evo ? { sourceLabel: evo.name, sourceWeaponId: evo.weaponId, sourceIcon: evo.icon } : null;
  };
  const fromWeapon = (wid: string | null): BeatMeta | null => {
    const w = wid ? weapons.find((it) => it.id === wid) ?? getArmoryWeapon(wid) : undefined;
    return w ? { sourceLabel: w.name, sourceWeaponId: wid!, sourceIcon: (w.icon as IconName | undefined) ?? BEAT_ICONS[kind] } : null;
  };
  if (e.type === 'evolution_start' || e.type === 'evolution_ascend') {
    return fromEvo(evoIdFromEvent(e)) ?? { sourceLabel: e.text ?? 'Evolution', sourceIcon: 'lorc/crystal-shine' };
  }
  if (e.type === 'perfect_parry' || e.type === 'parry' || e.type === 'scoop') return STATIC_BEAT_META[e.type]!;
  if (e.source) {
    const base = e.source.split('#')[0];
    if (base.startsWith('evo:')) { const hit = fromEvo(base.slice(4)); if (hit) return hit; }
    if (base.startsWith('passive:')) { const p = PASSIVES[base.slice(8) as keyof typeof PASSIVES]; if (p) return { sourceLabel: p.name, sourceIcon: p.icon }; }
    const wHit = fromWeapon(weaponIdFromSource(e.source));
    if (wHit) return wHit;
  }
  return fromWeapon(ownerOfEvent(e.type, e.text, weapons.map((w) => w.id)) ?? null) ?? STATIC_BEAT_META[e.type] ?? {
    sourceLabel: e.text ?? (isSetHit(e) ? 'Matched Set' : kind.replace('_', ' ')), sourceIcon: BEAT_ICONS[kind],
  };
}

function buildCascadeBeats(
  events: readonly RunEvent[], setLog: FightLogEntry | undefined, chosenSlots: readonly number[], weapons: readonly Weapon[],
  scaleFactor: number, isFinish: boolean, isParry: boolean, isPerfectParry: boolean,
  triggeredEvos: readonly { id: string; name: string; weaponId: string; icon: IconName }[],
): EvaluatedCascadeBeat[] {
  const scaleAmt = (amt: number) => Math.round(posFinite(amt) * scaleFactor);
  const merged: RunEvent[] = [...events];
  let seq = -1;
  if (!merged.some(isLead) && setLog?.kind === 'set' && setLog.setDamage > 0) {
    const leadType: RunEventType = (setLog.set?.surgeMultiplier ?? 1) > 1 ? 'surge_hit' : setLog.set?.rainbow ? 'rainbow' : 'hit';
    merged.unshift({ id: seq--, type: leadType, amount: setLog.setDamage, slots: [...chosenSlots] });
  }
  if (isParry && !merged.some((e) => e.type === 'parry' || e.type === 'perfect_parry')) {
    const pl = setLog?.lines.find((l) => l.type === 'perfect_parry' || l.type === 'parry');
    merged.unshift({
      id: seq--, type: isPerfectParry ? 'perfect_parry' : 'parry',
      amount: pl?.amount ?? (isPerfectParry ? 1.35 : 1.25), text: pl?.text ?? (isPerfectParry ? 'Perfect Parry' : 'Parry'), slots: [...chosenSlots],
    });
  }
  for (const evo of triggeredEvos) {
    if (!merged.some((e) => (e.type === 'evolution_start' || e.type === 'evolution_ascend') && evoIdFromEvent(e) === evo.id)) {
      merged.push({ id: seq--, type: 'evolution_start', source: `evo:${evo.id}`, text: evo.name });
    }
  }

  const hasHit = merged.some(isSetHit), steps = merged.filter((e) => takesSlot(e, hasHit)).length;
  const grid = DIRECTOR_FX_TIMING.gridMs, flight = Math.max(1, Math.round(DIRECTOR_FX_TIMING.flightMs / grid)) * grid, lead = merged.find(isLead);
  const dealt = new Set(merged.filter((e) => e.type === 'hit' && e.text).map((e) => `${e.source ?? ''}|${e.text}`));
  const echoesHit = (e: RunEvent) => e.type === 'rule' && dealt.has(`${e.source ?? ''}|${e.text}`);
  const maxCap = (hasHit ? DIRECTOR_FX_TIMING.chainLead : 0) + DIRECTOR_FX_TIMING.maxSteps;
  let maxStepMs = (steps <= 3 ? 2 : steps <= 7 ? 1.5 : 1) * grid;

  const planned: { e: RunEvent; slotIdx: number; flies: boolean }[] = [];
  let scanSlot = hasHit ? DIRECTOR_FX_TIMING.chainLead : 0, scanTaken = 0;
  for (const e of merged) {
    const takes = takesSlot(e, hasHit), slotIdx = e === lead ? 0 : Math.min(scanSlot, maxCap), idx = scanTaken;
    if (takes) { scanSlot++; scanTaken++; }
    const flies = FLYING_EVENTS.has(e.type) && !isSour(e) && isContrib(e) && !echoesHit(e);
    if (slotIdx > 0) {
      if (!AMBIENT_EVENTS.has(e.type) && !e.clock) {
        maxStepMs = Math.min(maxStepMs, Math.max(0, (DIRECTOR_FX_BUDGET.maxCascadeMs - DIRECTOR_FX_TIMING.settleMs - (flies ? flight : DIRECTOR_FX_TIMING.strikeMs)) / slotIdx));
      }
      if (!(takes && idx >= DIRECTOR_FX_TIMING.maxSteps) && e !== lead && e.cards?.some(Boolean)) {
        const clearMs = (e.type === 'laser' ? DIRECTOR_FX_BUDGET.ghostBreakMs.vaporise : DIRECTOR_FX_BUDGET.ghostBreakMs.shatter) + DIRECTOR_FX_BUDGET.ghostSlackMs;
        maxStepMs = Math.min(maxStepMs, Math.max(0, (DIRECTOR_FX_BUDGET.maxBoardSettleMs - clearMs) / slotIdx));
      }
    }
    if (!echoesHit(e)) planned.push({ e, slotIdx, flies });
  }

  const stepMs = (Math.floor((maxStepMs / grid) * 64) / 64) * grid;
  const out: EvaluatedCascadeBeat[] = [];
  for (const { e, slotIdx, flies } of planned) {
    const kind = e.type === 'rule' ? (!isSour(e) && ((e.amount ?? 0) > 0 || Boolean(e.slots?.length)) ? 'hit' : null) : EVENT_BEAT_KIND[e.type] ?? null;
    if (!kind) continue;
    const meta = resolveBeatSourceMeta(e, kind, weapons);
    const amount = kind === 'parry' || kind === 'evo' ? 0 : scaleAmt(e.amount ?? 0);
    const slots = e.slots?.length ? [...e.slots] : e === lead ? [...chosenSlots] : undefined;
    out.push({
      atMs: Math.round(slotIdx * stepMs), flightMs: Math.round(flies ? flight : DIRECTOR_FX_TIMING.strikeMs), kind,
      sourceLabel: meta.sourceLabel, ...(meta.sourceWeaponId ? { sourceWeaponId: meta.sourceWeaponId } : {}),
      sourceIcon: meta.sourceIcon, amount, ...(slots?.length ? { slots } : {}),
      ...(isFinish && (e === lead || amount > 0) ? { isFinishingBlow: true } : {}),
    });
    if (out.length >= 24) break;
  }

  if (!out.length && setLog && setLog.damage > 0) {
    out.push({
      atMs: 0, flightMs: Math.round(flight), kind: 'hit', sourceLabel: 'Matched Set', sourceIcon: 'lorc/crossed-swords',
      amount: scaleAmt(setLog.damage), slots: [...chosenSlots], ...(isFinish ? { isFinishingBlow: true } : {}),
    });
  }
  return out;
}

// ─── Equation Waterfall & Stockfish Evaluator ───────────────────────────────

function buildEquationSteps(
  setLog: FightLogEntry | undefined, rawDmg: number, scaledDmg: number, scaleFactor: number,
  isRainbow: boolean, isParry: boolean, isPerfectParry: boolean, echoCount: number, isFinish: boolean,
): EquationStep[] {
  const steps: EquationStep[] = [];
  const add = (label: string, valueText: string, kind: EquationStep['kind'], accent: EquationStep['accent']) => steps.push({ label, valueText, kind, accent });
  const math = setLog?.set;

  if (math) {
    add('Base Match', fmtCompact(Math.max(0, Math.round(math.cards))), 'base', 'ink');
    const hasSlotFlat = (math.flatItems ?? []).some((it) => it.label.toLowerCase().includes('slot'));
    const flat = Math.max(0, Math.round((math.flatBonus ?? 0) + (hasSlotFlat ? 0 : math.slotBonus ?? 0)));
    if (flat > 0) add((math.slotBonus ?? 0) > 0 ? 'Board & Flat Power' : 'Flat Bonuses', `+${fmtCompact(flat)}`, 'bonus', 'teal');

    const mults = (math.multItems ?? []).filter((it) => Number.isFinite(it.amount) && it.amount > 1.001);
    const used = new Set<number>();
    const take = (pred: (it: (typeof mults)[number]) => boolean) => {
      const idx = mults.findIndex((it, i) => !used.has(i) && pred(it));
      return idx < 0 ? null : (used.add(idx), mults[idx]);
    };

    const rb = take((it) => /rainbow|all unique/i.test(it.label));
    if (rb) add('Rainbow Match', formatMultiplier(rb.amount), 'multiplier', 'violet');
    else if (isRainbow) add('Rainbow Match', 'All 3 Colors', 'bonus', 'violet');

    const dim = take((it) => it.sourceRef === 'bonus:dimension' || /^\d+(?:d|\s+traits?)\b/i.test(it.label));
    if (dim && dim.amount > 1.001) add(dim.label.replace(/\s*×[\d.,KMBT]+$/i, ''), formatMultiplier(dim.amount), 'multiplier', 'violet');

    const surge = take((it) => it.sourceRef === 'bonus:surge' || /shading\s*surge/i.test(it.label));
    const surgeVal = surge ? surge.amount : math.surgeMultiplier ?? 1;
    if (surgeVal > 1.001) add('Shading Surge', formatMultiplier(surgeVal), 'multiplier', 'violet');

    let parryProd = 1;
    mults.forEach((it, idx) => { if (!used.has(idx) && /parry|counter|riposte/i.test(it.label)) { used.add(idx); parryProd *= it.amount; } });
    if (parryProd > 1.001 || isPerfectParry || isParry) {
      add(isPerfectParry ? 'Perfect Counter' : 'Parry Counter',
        parryProd > 1.001 ? formatMultiplier(parryProd) : formatMultiplier(isPerfectParry ? PARRY_RULES.perfectParryMult : PARRY_RULES.counterParryMult), 'multiplier', 'gold');
    }

    const rest = mults.filter((_, i) => !used.has(i)).sort((a, b) => b.amount - a.amount);
    if (rest.length) {
      add(rest[0].label.replace(/\s*×[\d.]+$/i, ''), formatMultiplier(rest[0].amount), 'multiplier', 'crimson');
      const restProd = rest.slice(1).reduce((prod, it) => prod * it.amount, 1);
      if (restProd > 1.01) {
        const label = rest.length === 2 ? rest[1].label.replace(/\s*×[\d.]+$/i, '') : `Build Stack (${rest.length - 1}×)`;
        add(label, formatMultiplier(restProd), 'multiplier', 'violet');
      }
    } else if (math.multiplier > 1.01 && steps.every((s) => s.kind !== 'multiplier')) {
      add('Match Multiplier', formatMultiplier(math.multiplier), 'multiplier', 'crimson');
    }
    const cascadeRaw = Math.max(0, rawDmg - Math.max(0, setLog?.setDamage ?? 0));
    if (cascadeRaw > 0.5) add(echoCount > 0 ? `Echo Cascade (${echoCount}×)` : 'Weapon Cascade', `+${fmtCompact(Math.round(cascadeRaw * scaleFactor))}`, 'bonus', 'crimson');
  } else {
    add('Matched Set', fmtCompact(scaledDmg), 'base', 'ink');
  }
  add(isFinish ? 'K.O. Finish' : 'Total Damage', fmtCompact(scaledDmg), 'total', 'gold');
  return steps;
}

const candKey = (cards: readonly Card[]) => cards.slice(0, 3).map((c) => c.id).sort().join('|');

function evaluateMoveCounterfactuals(
  stateBefore: RunState, chosenCards: readonly Card[], chosenSlots: readonly number[],
  actualRawDamage: number, hinted: boolean, maxCandidates: number,
) {
  const legalSets = allSets(stateBefore.board, stateBefore.attributes, canMatchLockedCurse(stateBefore));
  const legalSetCount = legalSets.length;
  if (!legalSetCount) return { legalSetCount: 0, bestLegalDamageRaw: actualRawDamage, medianLegalDamageRaw: actualRawDamage, damageRatioVsMedian: 1, rankAmongLegalSets: 1 };

  const chosenKey = candKey(chosenCards), idToSlot = new Map(stateBefore.board.map((c, i) => [c.id, i]));
  const linked = new Set<number>(stateBefore.connections.flatMap((cn) => [cn.positionA, cn.positionB]));
  const parryReq = stateBefore.parry?.phase === 'windup' ? stateBefore.parry.spec.counter : null;

  const scored = legalSets.map((cards) => {
    const key = candKey(cards), slots = cards.map((c) => idToSlot.get(c.id) ?? -1).filter((i) => i >= 0);
    let h = (key === chosenKey ? 1e9 : 0) + countDifferentAttributes(cards, stateBefore.attributes) * 15
      + (parryReq && setMatchesCounter(cards, stateBefore.attributes, parryReq) ? 220 : 0)
      + (isRainbowMatch(cards, stateBefore.attributes) ? 100 : 0);
    for (const sl of slots) h += (linked.has(sl) ? 45 : 0) + (stateBefore.slotBonus?.[sl] ?? 0) * 6;
    for (const c of cards) {
      h += (c.holo ? 35 : 0) + (c.bonusPoints ?? 0) * 4 + (c.marked || c.magnet || c.bounty || c.doubler || c.chest ? 30 : 0)
        + (c.isWild ? 25 : 0) + (c.hasBomb || c.hasCountdown || c.thornAt !== undefined ? 20 : 0);
    }
    return { cards, key, slots, h };
  }).sort((a, b) => b.h - a.h);

  const cap = clamp(maxCandidates, 1, 16);
  let selected = scored.map((s) => ({ ...s, weight: 1 }));
  if (scored.length > cap) {
    const topN = Math.max(1, Math.ceil(cap * 0.55)), tailN = cap - topN, rest = scored.slice(topN);
    selected = scored.slice(0, topN).map((s) => ({ ...s, weight: 1 }));
    for (let i = 0; i < tailN && rest.length; i++) {
      const idx = Math.min(rest.length - 1, Math.floor(((i + 0.5) * rest.length) / tailN));
      selected.push({ ...rest[idx], weight: rest.length / tailN });
    }
  }

  let chosenIncluded = false;
  const evals = selected.map((cand) => {
    if (cand.key === chosenKey) { chosenIncluded = true; return { slots: [...chosenSlots], damage: actualRawDamage, weight: cand.weight, isChosen: true }; }
    const sim = runReducer(stateBefore, { type: 'MATCH', cards: cand.cards, hinted });
    return { slots: cand.slots, damage: Math.max(0, sim.totalDamage - stateBefore.totalDamage), weight: cand.weight, isChosen: false };
  });
  if (!chosenIncluded) evals.push({ slots: [...chosenSlots], damage: actualRawDamage, weight: 1, isChosen: true });
  evals.sort((a, b) => b.damage - a.damage || (a.isChosen === b.isChosen ? 0 : a.isChosen ? -1 : 1));

  const halfW = evals.reduce((s, e) => s + e.weight, 0) / 2;
  let accW = 0, aboveW = 0, foundChosen = false, medianLegalDamageRaw = evals[evals.length - 1]?.damage ?? actualRawDamage;
  for (const e of evals) {
    if (!foundChosen) { if (e.isChosen) foundChosen = true; else aboveW += e.weight; }
    if (accW < halfW) { accW += e.weight; if (accW >= halfW) medianLegalDamageRaw = e.damage; }
  }
  const bestAlt = evals.find((e) => !e.isChosen);
  return {
    legalSetCount, bestLegalDamageRaw: evals[0]?.damage ?? actualRawDamage, medianLegalDamageRaw,
    damageRatioVsMedian: actualRawDamage <= 0 ? 0 : medianLegalDamageRaw > 0 ? round2(actualRawDamage / medianLegalDamageRaw) : 1,
    rankAmongLegalSets: clamp(1 + Math.round(aboveW), 1, Math.max(legalSetCount, 1)),
    ...(bestAlt && bestAlt.slots.length === 3 ? { bestAlternativeSlots: bestAlt.slots, bestAlternativeDamageRaw: bestAlt.damage } : {}),
  };
}

// ─── Build Blueprint, Inflection & Signature Curation ───────────────────────

function buildSynergyBridges(weapons: readonly BuildWeaponSummary[], evos: Readonly<Record<string, WeaponEvolutionDef | undefined>>, heldIds: readonly string[]): SynergyBridgeSummary[] {
  const profs = weapons.map((w) => {
    const p = getWeaponSynergyProfile(w.id), evo = evos[w.id];
    return {
      w, enables: new Set<SynergyAttrId>([...p.enables, ...(evo?.enables ?? [])]),
      payoffs: new Set<SynergyAttrId>([...p.payoffs, ...(evo?.payoffs ?? [])]),
      all: new Set<SynergyAttrId>([...weaponSynergyAttrs(w.id, heldIds), ...(evo ? evolutionSynergyAttrs(evo) : [])]),
    };
  });
  const bridges: (SynergyBridgeSummary & { score: number })[] = [];
  for (let i = 0; i < profs.length; i++) {
    for (let j = i + 1; j < profs.length; j++) {
      const [a, b] = [profs[i], profs[j]], dmgW = 1 + (a.w.damageSharePct + b.w.damageSharePct) / 25;
      for (const tag of a.all) {
        if (!b.all.has(tag)) continue;
        const label = SYNERGY_ATTR_META[tag].label, aToB = a.enables.has(tag) && b.payoffs.has(tag), bToA = b.enables.has(tag) && a.payoffs.has(tag);
        const [from, to, bonus, plainReason] =
          aToB && bToA ? [a.w, b.w, 3, `${a.w.name} and ${b.w.name} loop ${label} triggers back and forth to multiply every chain.`]
          : aToB ? [a.w, b.w, 2.4, `${a.w.name} feeds ${label} triggers directly into ${b.w.name}'s payoff.`]
          : bToA ? [b.w, a.w, 2.4, `${b.w.name} feeds ${label} triggers directly into ${a.w.name}'s payoff.`]
          : [a.w, b.w, 1, `${a.w.name} and ${b.w.name} both stack ${label} power on the same matches.`];
        bridges.push({ fromWeaponId: from.id, fromName: from.name, toWeaponId: to.id, toName: to.name, sharedTag: label, plainReason, score: bonus * dmgW });
      }
    }
  }
  bridges.sort((x, y) => y.score - x.score);
  const chosen: SynergyBridgeSummary[] = [], seen = new Set<string>(), tagCounts = new Map<string, number>();
  for (const cap of [3, Infinity]) {
    for (const { score: _s, ...b } of bridges) {
      if (chosen.length >= 10) break;
      const key = `${b.fromWeaponId}|${b.toWeaponId}|${b.sharedTag}`, tc = tagCounts.get(b.sharedTag) ?? 0;
      if (!seen.has(key) && tc < cap) { chosen.push(b); seen.add(key); tagCounts.set(b.sharedTag, tc + 1); }
    }
  }
  return chosen;
}

function synthesizeBuildThesis(
  fighter: CharacterName, passiveName: string, weapons: readonly BuildWeaponSummary[], bridges: readonly SynergyBridgeSummary[],
  finalState: RunState, hintActions: number, evosTriggered: number, parries: number, perfectParries: number,
): { buildArchetypeTitle: string; buildThesis: string } {
  const tagCounts = new Map<string, number>();
  weapons.forEach((w) => w.synergyTags.forEach((t) => tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1)));
  const tc = (t: SynergyAttrId) => tagCounts.get(t) ?? 0;
  const [topW, secW] = [...weapons].sort((a, b) => b.totalDamage - a.totalDamage), m = finalState.fightMetrics;
  const pair = (fb: string, join = 'and') => `${topW?.name ?? fb}${secW ? ` ${join} ${secW.name}` : ''}`;
  const hasEcho = tc('echoes') >= 2 || m.echoes >= 8, seeker = weapons.find((w) => w.id === 'seeker-lens');
  const core = [seeker?.evolutionName ?? seeker?.name, topW?.name].filter(Boolean).join(' + ');

  const rules: [boolean, string, string][] = [
    [hasEcho && tc('hints') >= 1 && hintActions >= 4, 'Hint-Bounty Echo Loop',
      `${core} turns every Hint into rapid auto-matched Echo chains, letting ${pair('your belt')} stack ${evosTriggered > 0 ? `${evosTriggered} evolution triggers` : 'compounding multipliers'} into runaway damage.`],
    [hasEcho, 'Infinite Echo Cascade', `${fighter}'s ${passiveName} chains into ${pair('Echo gear')}, turning every manual match into multi-wave auto-matches that multiply damage every turn.`],
    [tc('links') >= 2 || m.linksDestroyed >= 6, 'Linked-Board Detonator', `${pair('Link gear', 'paired with')} wires the board together so a single match tears down whole clusters of linked cards at once.`],
    [tc('burn') >= 2 || m.cardsBurned >= 8, 'Inferno Burn Cascade', `${pair('Fire gear')} ignite spreading burn chains that carry full match multipliers and permanently scorch the board for heavier hits.`],
    [perfectParries >= 2 || (parries >= 2 && tc('parries') >= 1), 'Perfect-Parry Riposte', `${fighter} times ${passiveName} into enemy attack windows to land explosive counter-strikes while ${topW?.name ?? 'your weapons'} cash in massive multiplied hits.`],
    [tc('prism') >= 2 || m.rainbows >= 5, 'Prism Rainbow Reactor', `Hunting all-different-color Rainbow Matches charges ${pair('Prism gear')} to multiply every hit and flood the board with Holo power.`],
    [tc('destruction') >= 2 || m.blasts + m.lasers + m.ricochets >= 8, 'Board-Clearing Demolition', `${pair('Blast gear', 'plus')} turns every TrioEvo match into explosions, lasers, and ricochets that shred extra cards for bonus damage.`],
    [tc('marks') >= 2, 'Marked-Target Bounty Hunter', `Focusing Marked cards lets ${pair('Bounty gear')} amplify base damage before multipliers kick in.`],
    [tc('streaks') >= 2 || m.maxCombo >= 5, 'Speed-Combo Overdrive', `Rapid back-to-back clean matches keep ${fighter}'s ${passiveName} and ${topW?.name ?? 'combo weapons'} roaring at peak multiplier.`],
  ];
  const hit = rules.find(([cond]) => cond);
  if (hit) return { buildArchetypeTitle: hit[1], buildThesis: hit[2] };
  const tag = bridges[0]?.sharedTag;
  return {
    buildArchetypeTitle: tag ? `${fighter} ${tag} Engine` : topW ? `${fighter} ${topW.name} Rush` : `${fighter} Precision Match`,
    buildThesis: topW ? `${fighter} combines ${passiveName} with ${pair(topW.name)} to turn clean matches into escalating bursts.` : `${fighter} uses ${passiveName} to chain crisp TrioEvo matches and knock out the foe cleanly.`,
  };
}

function findInflectionPoint(moves: readonly AnalyzedMove[], totalDamage: number): MatchAnalysisDossier['inflectionPoint'] {
  if (!moves.length || totalDamage <= 0) return null;
  if (moves.length === 1) {
    const o = moves[0];
    return { tMs: o.atMs, moveIndex: o.moveIndex, label: `Move ${o.setNumber}`, reason: `Opened and closed the fight with a ${fmtCompact(o.chosenDamage)} hit.`, cumulativeAtPoint: o.chosenDamage };
  }
  let cum = 0, bestIdx = -1, bestScore = -1, bestCum = 0, bestAccel = 1;
  moves.forEach((m, i) => {
    const priorAvg = i > 0 ? cum / i : m.chosenDamage;
    cum += m.chosenDamage;
    if ((moves.length >= 4 && (i === 0 || i === moves.length - 1)) || m.chosenDamage <= 0) return;
    const cumShare = cum / Math.max(1, totalDamage), stepShare = m.chosenDamage / Math.max(1, totalDamage);
    const accel = priorAvg > 0 ? m.chosenDamage / priorAvg : 1;
    const score = Math.log2(1 + Math.max(0.5, accel)) * Math.pow(Math.max(0.01, stepShare), 0.35) * (cumShare >= 0.015 || stepShare >= 0.04 ? 1 : 0.25)
      * (m.isPerfectParry ? 1.45 : 1) * (m.triggeredEvolutions.length ? 1.25 : 1) * (m.cascadeDepth >= 3 ? 1.15 : 1);
    if (score > bestScore) { bestScore = score; bestIdx = i; bestCum = cum; bestAccel = accel; }
  });
  if (bestIdx < 0) { bestIdx = moves.length - 1; bestCum = totalDamage; }
  const p = moves[bestIdx];
  const catalyst =
    p.isPerfectParry ? 'A Perfect Counter exploded on impact'
    : p.triggeredEvolutions.length ? `${p.triggeredEvolutions[0].name} awakened`
    : p.cascadeDepth >= 3 ? `A ${p.cascadeDepth}-beat cascade erupted`
    : 'Multipliers surged';
  return {
    tMs: p.atMs, moveIndex: p.moveIndex, label: `Move ${p.setNumber}`,
    reason: `${catalyst}, launching damage ${bestAccel >= 2 ? `${round1(bestAccel)}× past the running average` : 'into full overdrive'} (${fmtCompact(p.chosenDamage)} on one turn).`,
    cumulativeAtPoint: Math.round(bestCum),
  };
}

function selectSignatureMoves(moves: readonly AnalyzedMove[], validSet: ReadonlySet<number>, peakIdx: number, clincherIdx: number, inflIdx: number | null): AnalyzedMove[] {
  if (moves.length <= 8) return [...moves];
  const chosen = new Set<number>(), byIdx = new Map(moves.map((m) => [m.moveIndex, m]));
  const add = (idx?: number | null) => { if (idx !== null && idx !== undefined && byIdx.has(idx) && chosen.size < 8) chosen.add(idx); };
  const top = (list: readonly AnalyzedMove[], cmp: (a: AnalyzedMove, b: AnalyzedMove) => number) => [...list].sort(cmp)[0]?.moveIndex;

  add(clincherIdx);
  add(peakIdx);
  const brill = moves.filter((m) => m.rating === 'brilliant');
  add(top(brill.length ? brill : moves, (a, b) => b.damageRatioVsMedian - a.damageRatioVsMedian || b.directorScore - a.directorScore));
  add(top(moves.filter((m) => m.isPerfectParry || m.isParry), (a, b) => Number(b.isPerfectParry) - Number(a.isPerfectParry) || b.directorScore - a.directorScore));
  add(top(moves.filter((m) => m.triggeredEvolutions.length && !chosen.has(m.moveIndex)), (a, b) => b.triggeredEvolutions.length - a.triggeredEvolutions.length || b.directorScore - a.directorScore));
  add(inflIdx);
  add(moves.find((m) => validSet.has(m.moveIndex) && m.chosenDamage > 0)?.moveIndex);

  const rem = moves.filter((m) => !chosen.has(m.moveIndex)).sort((a, b) => b.directorScore - a.directorScore);
  const standouts = rem.filter((m) => m.rating !== 'solid');
  for (const [pool, spaced] of [[standouts, true], [standouts, false], [rem, true], [rem, false]] as const) {
    for (const c of pool) {
      if (chosen.size >= 8) break;
      if (!spaced || ![...chosen].some((idx) => Math.abs(idx - c.moveIndex) < 2)) chosen.add(c.moveIndex);
    }
  }
  return [...chosen].sort((a, b) => a - b).map((idx) => byIdx.get(idx)!).filter(Boolean);
}

// ─── Replay Capture, Hydration & ID Canonicalization ────────────────────────

function extractTriggeredEvolutions(before: RunState, after: RunState, events: readonly RunEvent[], logs: readonly FightLogEntry[]) {
  const found = new Map<string, { id: string; name: string; weaponId: string; icon: IconName }>();
  const reg = (rawId?: string | null) => {
    const def = rawId ? getWeaponEvolution(normalizeLegacyEvolutionId(rawId)) : undefined;
    if (def && !found.has(def.id)) found.set(def.id, { id: def.id, name: def.name, weaponId: def.weaponId, icon: def.icon });
  };
  const prevMap = new Map(before.weaponEvolutions.map((e) => [e.evoId, e]));
  after.weaponEvolutions.forEach((curr) => {
    const prev = prevMap.get(curr.evoId);
    if ((prev && curr.triggersCount > prev.triggersCount) || (curr.phase === 'active' && prev?.phase !== 'active')) reg(curr.evoId);
  });
  events.forEach((ev) => { if (ev.type === 'evolution_start' || ev.type === 'evolution_ascend') reg(evoIdFromEvent(ev)); });
  logs.forEach((e) => e.lines.forEach((ln) => {
    if (ln.type !== 'evolution_start' && ln.type !== 'evolution_ascend') return;
    reg(ln.sourceRef?.startsWith('evo:') ? ln.sourceRef.slice(4) : ln.text ? WEAPON_EVOLUTIONS.find((d) => d.name === ln.text || d.id === ln.text)?.id : null);
  }));
  return [...found.values()];
}

function extractTriggeredWeapons(events: readonly RunEvent[], setLog: FightLogEntry | undefined, weapons: readonly Weapon[]): string[] {
  const held = weapons.map((w) => w.id), ids = new Set<string>();
  const add = (wid?: string | null) => { if (wid) ids.add(wid); };
  events.forEach((ev) => add(weaponIdFromSource(ev.source) ?? ownerOfEvent(ev.type, ev.text, held)));
  setLog?.lines.forEach((ln) => add(weaponIdFromSource(ln.sourceRef) ?? ownerOfEvent(ln.type, ln.text, held)));
  const math = setLog?.set;
  if (math) [...(math.flatItems ?? []), ...(math.multItems ?? []), ...(math.extraItems ?? []), ...(math.collateralItems ?? [])].forEach((it) => add(weaponIdFromSource(it.sourceRef)));
  return [...ids];
}

function hydrateSaveAndOverrides(request: DirectorRenderRequest, level: LevelDef, baseSave: AdventureSave) {
  const fighter = normalizeFighterName(request.build?.fighter ?? baseSave.selectedFighter ?? 'Orange Tabby') as CharacterName;
  const buildWeapons = request.build?.weapons ?? [];
  const mergedCharms = baseSave.charms?.length ? [...baseSave.charms] : buildWeapons.map((w) => w.id);
  const equippedEvolutions: Record<string, string> = { ...(baseSave.equippedEvolutions ?? {}) };
  const unlockedEvos = new Set<string>(baseSave.unlockedWeaponEvolutions ?? []);
  buildWeapons.forEach((bw) => {
    if (!bw.evolutionId) return;
    const norm = normalizeLegacyEvolutionId(bw.evolutionId);
    equippedEvolutions[bw.id] ??= norm;
    unlockedEvos.add(norm);
  });
  const save: AdventureSave = {
    ...baseSave, selectedFighter: fighter, armory: [...new Set([...(baseSave.armory ?? []), ...mergedCharms])],
    charms: mergedCharms, equippedEvolutions, unlockedWeaponEvolutions: [...unlockedEvos],
    ...(request.build?.upgrades && !Object.keys(baseSave.upgrades ?? {}).length ? { upgrades: { ...baseSave.upgrades, ...request.build.upgrades } } : {}),
  };
  const weaponLevels: Record<string, number> = {};
  buildWeapons.forEach((bw) => { if (bw.id && Number.isFinite(bw.level)) weaponLevels[bw.id] = clamp(Math.round(bw.level), 1, 5); });
  Object.entries(request.recordedMeta?.spireWeaponLevels ?? {}).forEach(([w, l]) => { if (Number.isFinite(l)) weaponLevels[w] = clamp(Math.round(l), 1, 5); });
  save.charms.forEach((cid) => { weaponLevels[cid] ??= 1; });

  const isSummit = request.mode === 'summit' || level.id.startsWith('spire-') || Boolean(request.recordedMeta?.spireWeaponLevels || request.recordedMeta?.floor);
  return isSummit
    ? { save, mode: 'summit' as const, weaponLevels, features: new Set(SPIRE_FIGHT_FEATURES), overrides: { uncappedCharms: true, weaponBuilds: buildSpireWeaponBuilds({ weaponLevels }) } as RunOverrides }
    : { save, mode: 'adventure' as const, weaponLevels, features: undefined, overrides: undefined };
}

function makeRawMove(
  moveIndex: number, atMs: number, stateBefore: RunState, stateAfter: RunState, cards: Card[],
  picks: readonly number[] | undefined, gap: number, hinted: boolean,
) {
  const chosenSlots: number[] = [], chosenCards: Card[] = [];
  cards.slice(0, 3).forEach((c, k) => {
    if (!c) return;
    const idx = stateBefore.board.findIndex((b) => b.id === c.id);
    chosenSlots.push(idx >= 0 ? idx : Math.min(k, Math.max(0, stateBefore.board.length - 1)));
    chosenCards.push(idx >= 0 ? stateBefore.board[idx] : c);
  });
  const hasPicks = Array.isArray(picks) && picks.length >= 2, step = clamp(Math.round(gap * 0.2), 120, 360);
  const pickOffsetsMs = hasPicks ? picks.map((v) => Math.max(0, Math.round(Number(v) || 0))) : [0, step, step * 2];
  const spotTimeMs = hasPicks ? Math.max(100, pickOffsetsMs[pickOffsetsMs.length - 1] - pickOffsetsMs[0]) : gap;
  const events = attachEventCards(stateAfter.events.filter((ev) => ev.id > stateBefore.eventSeq), stateBefore.board);
  const newLogs = stateAfter.log.slice(stateBefore.log.length);
  const hasLog = (t: RunEventType) => newLogs.some((l) => l.lines.some((ln: FightLogLine) => ln.type === t));
  const isPerfectParry = stateAfter.perfectParriesLanded > stateBefore.perfectParriesLanded || events.some((ev) => ev.type === 'perfect_parry') || hasLog('perfect_parry');
  const isParry = isPerfectParry || stateAfter.parriesLanded > stateBefore.parriesLanded || events.some((ev) => ev.type === 'parry') || hasLog('parry');
  return {
    base: {
      moveIndex, setNumber: moveIndex + 1, atMs, boardBefore: [...stateBefore.board], boardAfter: [...stateAfter.board],
      chosenSlots, chosenCards, connections: [...stateBefore.connections],
      slotBonus: stateBefore.slotBonus ? [...stateBefore.slotBonus] : Array(stateBefore.board.length).fill(0), pickOffsetsMs, spotTimeMs,
    },
    hinted, stateBefore, stateAfter, events, setLog: newLogs.find((l) => l.kind === 'set') ?? newLogs[0],
    rawDamage: Math.max(0, stateAfter.totalDamage - stateBefore.totalDamage),
    isValidSet: chosenCards.length === 3 && isValidCombination(chosenCards, stateBefore.attributes).isValid,
    isParry, isPerfectParry, triggeredEvolutions: extractTriggeredEvolutions(stateBefore, stateAfter, events, newLogs),
  };
}

function replayAndCaptureMoves(recording: FightRecording, initialState: RunState) {
  let state = initialState, manualMatchActions = 0, hintActions = 0, lastMoveAtMs = 0;
  const rawMoves: ReturnType<typeof makeRawMove>[] = [];
  let pendingReplace: ReturnType<typeof makeRawMove> | null = null;

  for (const entry of recording.actions) {
    if (!entry || typeof entry !== 'object') continue;
    if ('type' in entry && entry.type === 'TICK') {
      const ticks = clamp(Math.round(Number(entry.n) || 0), 0, 2000), tickMs = clamp(Number(entry.ms) || 0, 0, 60_000);
      for (let i = 0; i < ticks; i++) state = runReducer(state, { type: 'TICK', ms: tickMs });
      continue;
    }
    if (!('a' in entry)) continue;

    const stateBefore = state, inflated = inflateAction(entry.a, stateBefore) as RunAction;
    if (inflated.type === 'USE_HINT') hintActions++;
    const stateAfter = runReducer(stateBefore, inflated);
    state = stateAfter;
    if (inflated.type === 'REPLACE' && pendingReplace) {
      pendingReplace.base.boardAfter = [...stateAfter.board];
      if (!stateAfter.replacing.length) pendingReplace = null;
    }
    if (inflated.type !== 'MATCH') continue;
    manualMatchActions++;
    const atMs = Math.max(Number(entry.at) || 0, stateBefore.elapsedMs);
    const captured = makeRawMove(rawMoves.length, atMs, stateBefore, stateAfter, inflated.cards, entry.picks, Math.max(250, atMs - lastMoveAtMs), Boolean(inflated.hinted));
    lastMoveAtMs = atMs;
    rawMoves.push(captured);
    pendingReplace = stateAfter.replacing.length ? captured : null;
  }
  return { finalState: state, rawMoves, manualMatchActions, hintActions };
}

function canonicalizeMoveIds(moves: AnalyzedMove[]): void {
  const mk = (prefix: string) => {
    const map = new Map<string, string>();
    return (raw: string) => map.get(raw) ?? (map.set(raw, `${prefix}${map.size}`), map.get(raw)!);
  };
  const cardId = mk('c'), connId = mk('link-');
  const normCard = (c: Card): Card => ({
    ...c, id: cardId(c.id),
    ...(c.twinOf ? { twinOf: cardId(c.twinOf) } : {}), ...(c.shackle ? { shackle: cardId(c.shackle) } : {}), ...(c.decoyOf ? { decoyOf: cardId(c.decoyOf) } : {}),
  });
  for (const m of moves) {
    m.boardBefore = m.boardBefore.map(normCard);
    m.boardAfter = m.boardAfter.map(normCard);
    m.chosenCards = m.chosenCards.map(normCard);
    m.connections = m.connections.map((cn) => ({ ...cn, id: connId(cn.id) }));
  }
}

// ─── Main Export: analyzeMatchForDirector ───────────────────────────────────

export function analyzeMatchForDirector(request: DirectorRenderRequest): MatchAnalysisDossier {
  const parsed = parseSocialReplayBundle({ mode: request.mode, build: request.build ?? null, wardrobe: request.wardrobe ?? null, replayBundle: request.replayBundle });
  if (!parsed) throw new Error('Invalid DirectorRenderRequest: missing or unparseable replayBundle');

  const { recording, level, save: baseSave, frozenWardrobe } = parsed;
  const { save, mode, weaponLevels, features, overrides } = hydrateSaveAndOverrides(request, level, baseSave);
  const wardrobe = request.wardrobe ? normalizeLoadout(request.wardrobe) : frozenWardrobe ?? createEmptyLoadout();
  const relief = mode === 'adventure' ? resolveRunReliefOptions(level, save) : undefined;
  const initialState = createRun(level, save, { seed: recording.seed, ...(features ? { features } : {}), ...(overrides ? { overrides } : {}), ...(relief ? { relief } : {}) });

  const { finalState, rawMoves, manualMatchActions, hintActions } = replayAndCaptureMoves(recording as FightRecording, initialState);
  const recordedMeta: DirectorRecordedMeta | null = request.recordedMeta ?? null;

  // Report honest deterministic replay numbers — NEVER inflate every hit by untrusted client stats.totalDamage.
  const replayedTotal = Math.max(0, finalState.totalDamage);
  const headlineScaleFactor = 1;
  const scaleDmg = (n: number) => Math.round(n);

  const won = finalState.status === 'won';
  const stars = won ? Math.max(1, Math.min(25, Math.round(request.stars ?? request.stats?.stars ?? 3))) : 0;
  const clearMs = Math.max(1000, Math.round(finalState.elapsedMs > 0 ? finalState.elapsedMs : (request.stats?.clearMs ?? 1000)));
  const totalDamage = Math.round(replayedTotal);
  const totalSets = finalState.matches;
  const mistakes = finalState.mistakes;
  const parries = finalState.parriesLanded;
  const perfectParries = finalState.perfectParriesLanded;
  const evolutionsTriggered = finalState.evolutionsTriggered;

  const maxCandidates = rawMoves.length <= 20 ? 16 : rawMoves.length <= 40 ? 10 : 6;
  let peakMoveIndex = rawMoves.length ? 0 : -1, peakMoveDamage = -1, clincherMoveIndex = rawMoves.length - 1;
  for (let i = rawMoves.length - 1; i >= 0; i--) { if (rawMoves[i].rawDamage > 0 || rawMoves[i].events.length) { clincherMoveIndex = i; break; } }

  const validMoveSet = new Set<number>();
  const analyzedMoves: AnalyzedMove[] = rawMoves.map((rm, i) => {
    if (rm.isValidSet) validMoveSet.add(rm.base.moveIndex);
    const isClincher = i === clincherMoveIndex && (won || rm.stateAfter.foeHp <= 0);
    const sf = evaluateMoveCounterfactuals(rm.stateBefore, rm.base.chosenCards, rm.base.chosenSlots, rm.rawDamage, rm.hinted, maxCandidates);
    const chosenDamage = scaleDmg(rm.rawDamage);
    if (chosenDamage > peakMoveDamage) { peakMoveDamage = chosenDamage; peakMoveIndex = rm.base.moveIndex; }

    const simp = rm.stateBefore.simplified;
    const simpAttrs: AttributeName[] = simp ? (simp.also ? [simp.attribute, simp.also.attribute] : [simp.attribute]) : [];
    const isRainbow = Boolean(rm.setLog?.set?.rainbow) || isRainbowMatch(rm.base.chosenCards, rm.stateBefore.attributes, simpAttrs);
    const surgeMultiplier = round2(rm.setLog?.set?.surgeMultiplier ?? 1);
    const echoCount = rm.events.filter((ev) => ev.type === 'echo' || ev.type === 'scoop').length;
    const cascadeBeats = buildCascadeBeats(
      rm.events, rm.setLog, rm.base.chosenSlots, rm.stateAfter.weapons, headlineScaleFactor,
      isClincher && won, rm.isParry, rm.isPerfectParry, rm.triggeredEvolutions,
    );
    const cascadeDepth = Math.max(1, cascadeBeats.length);
    const equationSteps = buildEquationSteps(
      rm.setLog, rm.rawDamage, chosenDamage, headlineScaleFactor, isRainbow, rm.isParry, rm.isPerfectParry, echoCount, isClincher && won,
    );

    const foeMaxHp = Math.max(1, Math.round(rm.stateBefore.foeMaxHp));
    const foeHpBefore = Math.max(0, Math.round(rm.stateBefore.foeHp));
    const foeHpAfter = Math.max(0, Math.round(rm.stateAfter.foeHp));

    const heartsBefore = rm.stateBefore.hearts ?? rm.stateBefore.maxHearts ?? 3, maxHearts = rm.stateBefore.maxHearts ?? Math.max(heartsBefore, 1);
    const isLowHeartClutch = heartsBefore <= 1 && (rm.isParry || rm.events.some((ev) => ev.type === 'heal' || ev.type === 'nine_lives' || ev.type === 'shield_blocked'));
    const isBrilliant =
      (sf.rankAmongLegalSets === 1 && sf.damageRatioVsMedian >= 1.6) ||
      (isRainbow && (rm.triggeredEvolutions.length > 0 || rm.isParry) && sf.damageRatioVsMedian >= 1.25);
    const isGreat =
      (sf.rankAmongLegalSets <= 2 && sf.damageRatioVsMedian >= 1.2) ||
      (rm.triggeredEvolutions.length > 0 && sf.damageRatioVsMedian >= 1.05) ||
      (isRainbow && sf.damageRatioVsMedian >= 1.15) ||
      (surgeMultiplier > 1 && sf.damageRatioVsMedian >= 1.1);
    const [rating, ratingTag]: [MoveRating, string] = isClincher ? ['clincher', 'K.O. CLINCHER']
      : isBrilliant ? ['brilliant', rm.isPerfectParry ? '!! BRILLIANT PARRY' : '!! BRILLIANT']
      : rm.isPerfectParry || isLowHeartClutch ? ['clutch', rm.isPerfectParry ? '★ PERFECT PARRY' : '★ CLUTCH']
      : isGreat ? ['great', '! GREAT'] : ['solid', 'SOLID'];

    const directorScore = round2(
      Math.log10(1 + chosenDamage) * 4 + (totalDamage > 0 ? (chosenDamage / totalDamage) * 60 : 0) + Math.min(6, sf.damageRatioVsMedian) * 18
      + (sf.rankAmongLegalSets === 1 ? 20 : sf.rankAmongLegalSets === 2 ? 8 : 0) + (rm.isPerfectParry ? 60 : rm.isParry ? 32 : 0)
      + Math.min(3, rm.triggeredEvolutions.length) * 18 + (isRainbow ? 14 : 0) + (surgeMultiplier > 1 ? 14 : 0)
      + Math.min(6, cascadeDepth) * 3.5 + (rm.isValidSet ? 15 : 0) + (isLowHeartClutch ? 15 : 0) + (isClincher ? 80 : 0),
    );

    return {
      ...rm.base, legalSetCount: sf.legalSetCount, chosenDamage,
      bestLegalDamage: Math.max(chosenDamage, scaleDmg(sf.bestLegalDamageRaw)), medianLegalDamage: scaleDmg(sf.medianLegalDamageRaw),
      damageRatioVsMedian: sf.damageRatioVsMedian, rankAmongLegalSets: sf.rankAmongLegalSets,
      ...(sf.bestAlternativeSlots ? { bestAlternativeSlots: sf.bestAlternativeSlots } : {}),
      ...(sf.bestAlternativeDamageRaw !== undefined ? { bestAlternativeDamage: scaleDmg(sf.bestAlternativeDamageRaw) } : {}),
      rating, ratingTag, traitChecks: computeTraitChecks(rm.base.chosenCards, rm.stateBefore.attributes),
      differentTraitCount: countDifferentAttributes(rm.base.chosenCards, rm.stateBefore.attributes),
      isRainbow, isParry: rm.isParry, isPerfectParry: rm.isPerfectParry, surgeMultiplier,
      comboCount: rm.setLog?.set?.combo ?? rm.stateAfter.combo, triggeredEvolutions: rm.triggeredEvolutions,
      triggeredWeapons: extractTriggeredWeapons(rm.events, rm.setLog, rm.stateAfter.weapons),
      cascadeDepth, cascadeBeats, equationSteps, foeHpBefore, foeHpAfter, foeMaxHp, heartsBefore, maxHearts, directorScore,
    };
  });

  if (peakMoveIndex >= 0 && analyzedMoves[peakMoveIndex]) analyzedMoves[peakMoveIndex].directorScore = round2(analyzedMoves[peakMoveIndex].directorScore + 70);
  canonicalizeMoveIds(analyzedMoves);

  const damageStory = buildDamageStory(finalState);
  const damageSeries: DamageSourceChartSeries[] = damageStory.sources.map((src) => ({
    id: src.id, name: src.name, kind: src.kind, ...(src.weaponId ? { weaponId: src.weaponId } : {}),
    icon: src.icon, color: src.color, totalDamage: scaleDmg(src.totalDamage), sharePct: round1(src.share * 100), hits: src.hits, biggestHit: scaleDmg(src.biggestHit),
  }));
  const damageCurve: DamageCurvePoint[] = damageStory.points.map((pt, idx) => {
    const bySource: Record<string, number> = {};
    damageStory.chartSources.forEach((src) => { const v = src.cumulative[idx] ?? 0; if (v > 0) bySource[src.id] = scaleDmg(v); });
    return { tMs: pt.tMs, label: pt.label, totalCumulative: scaleDmg(pt.totalCumulative), stepDamage: scaleDmg(pt.stepDamage), bySource };
  });

  const inflectionPoint = findInflectionPoint(analyzedMoves, totalDamage);
  const signatureMoves = selectSignatureMoves(analyzedMoves, validMoveSet, peakMoveIndex, clincherMoveIndex, inflectionPoint?.moveIndex ?? null);
  const fighter = finalState.fighter, fighterDef = getFighter(fighter);
  const fighterPassiveName = fighterDef.passives.map((pid) => PASSIVES[pid].name).join(' & ');
  const fighterPassivePlain = fighterDef.passives.map((pid) => describePassive(pid)).join(' ');
  const heldWeaponIds = finalState.weapons.map((w) => w.id);
  const equippedEvoDefs: Record<string, WeaponEvolutionDef | undefined> = {};

  const weapons: BuildWeaponSummary[] = finalState.weapons.map((w) => {
    const rawEvoId = finalState.equippedEvolutions[w.id] ?? request.build?.weapons.find((bw) => bw.id === w.id)?.evolutionId;
    const evoDef = rawEvoId
      ? getWeaponEvolution(normalizeLegacyEvolutionId(rawEvoId))
      : resolvedEquippedEvolution(w.id, finalState.equippedEvolutions, finalState.unlockedWeaponEvolutions);
    equippedEvoDefs[w.id] = evoDef;
    let rawDmg = 0, hits = 0;
    damageStory.sources.forEach((s) => { if (s.weaponId === w.id) { rawDmg += s.totalDamage; hits += s.hits; } });
    return {
      id: w.id, name: w.name, icon: (w.icon as IconName | undefined) ?? 'lorc/crossed-swords',
      level: finalState.weaponBuilds[w.id]?.level ?? weaponLevels[w.id] ?? w.level ?? 1,
      plainSummary: weaponGuide(w.id).tip || w.shortDescription || w.description || `${w.name} powers up your matches.`,
      ...(evoDef ? { evolutionId: evoDef.id, evolutionName: evoDef.name, evolutionSummary: evoDef.tagline } : {}),
      totalDamage: scaleDmg(rawDmg), damageSharePct: damageStory.totalDamage > 0 ? round1((rawDmg / damageStory.totalDamage) * 100) : 0,
      hits, synergyTags: [...new Set<string>([...weaponSynergyAttrs(w.id, heldWeaponIds), ...(evoDef ? evolutionSynergyAttrs(evoDef) : [])])],
    };
  });

  const synergyBridges = buildSynergyBridges(weapons, equippedEvoDefs, heldWeaponIds);
  const { buildArchetypeTitle, buildThesis } = synthesizeBuildThesis(
    fighter, fighterPassiveName, weapons, synergyBridges, finalState, hintActions, evolutionsTriggered, parries, perfectParries,
  );
  const lastFoeDef = level.foes[level.foes.length - 1], lastFoe = lastFoeDef ? foeDisplay(lastFoeDef) : null;
  const biggestHit = Math.max(Math.round(finalState.biggestHit), Math.max(0, peakMoveDamage));
  const dpm = Math.round(totalDamage / Math.max(0.01, clearMs / 60_000));
  const maxHearts = finalState.maxHearts ?? finalState.hearts ?? 3;

  return {
    replayId: request.replayId?.trim() || 'LOCAL', displayName: safeDisplayNameForViewer(request.displayName), mode,
    levelId: request.build?.levelId || level.id, levelName: request.build?.levelName || level.name, biomeId: (level.biome || 'meadow') as BiomeId,
    fighter, fighterPassiveName, fighterPassivePlain, wardrobe,
    foeName: request.build?.foeName ?? finalState.foeName ?? lastFoe?.name ?? 'Foe',
    foeIcon: (request.build?.foeIcon as IconName | undefined) ?? finalState.foeIcon ?? lastFoe?.icon ?? 'lorc/crossed-swords',
    foeTier: clampTier(finalState.foe?.tier ?? lastFoe?.tier),
    foeMaxHp: Math.max(1, Math.round(finalState.foeMaxHp || lastFoeDef?.hp || totalDamage || 1)),
    won, stars, clearMs, totalDamage, biggestHit, dpm, totalSets, manualMatchActions, hintActions, mistakes, parries, perfectParries, evolutionsTriggered,
    maxHearts, endingHearts: finalState.hearts ?? maxHearts, headlineScaleFactor: headlineScaleFactor === 1 ? 1 : round2(headlineScaleFactor),
    recordedMeta, weapons, synergyBridges, buildArchetypeTitle, buildThesis, signatureMoves, peakMoveIndex, clincherMoveIndex,
    inflectionPoint, damageSeries, damageCurve,
  };
}
