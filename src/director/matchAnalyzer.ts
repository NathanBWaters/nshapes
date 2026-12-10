/**
 * TrioEvo Director's Cut — Match Intelligence & Counterfactual "Stockfish" Analyzer.
 *
 * Pure deterministic TypeScript (zero Node / DOM / React Native imports) that runs
 * identically across Jest, Node CLI (`tsx`), Remotion, and Cloudflare Workers/Containers.
 *
 * Responsibilities:
 *  1. Hydrate both Adventure Mode and Starfall Summit replays with exact Lv1–5 weapon
 *     builds, equipped evolutions, and active late-term scaling passives.
 *  2. Run a counterfactual "Stockfish" move evaluator across all legal 3-card Sets on
 *     every player move (`allSets` + `runReducer`), proving tactical brilliance (`!!`, `!`,
 *     `★ CLUTCH`, `K.O. CLINCHER`) mathematically against the board median & optimal play.
 *  3. Generate frame-exact deterministic FX cascade beats mirroring `src/adventure/fx/script.ts`
 *     (`FX_BUDGET`: board settle <= 450 ms, non-cutIn cascade <= 650 ms), trait checks, and
 *     damage equation waterfalls.
 *  4. Synthesize a Mom-readable Build & Synergy Engine Blueprint (`buildArchetypeTitle`,
 *     `buildThesis`, `synergyBridges`), Brotato `DamageStory` curves, and the exact
 *     cumulative damage inflection point.
 */
import type { IconName } from '../components/Icon';
import type { AttributeName, Background, BoardConnection, Card, CharacterName, Color, Shading, Shape, Weapon } from '../types';
import type {
  AdventureSave,
  BiomeId,
  FightLogEntry,
  FightLogLine,
  LevelDef,
  RunAction,
  RunEvent,
  RunEventType,
  RunState,
  ScalingPassiveId,
  SynergyAttrId,
  WeaponEvolutionDef,
} from '../adventure/types';
import { getArmoryWeapon } from '../adventure/data/armory';
import {
  getWeaponEvolution,
  normalizeLegacyEvolutionId,
  resolvedEquippedEvolution,
  WEAPON_EVOLUTIONS,
} from '../adventure/data/evolutions';
import { getFighter } from '../adventure/data/fighters';
import { foeDisplay } from '../adventure/data/foes';
import { describePassive, PASSIVES } from '../adventure/data/passives';
import { resolveRunReliefOptions } from '../adventure/data/relief';
import {
  evolutionSynergyAttrs,
  getWeaponSynergyProfile,
  SYNERGY_ATTR_META,
  weaponSynergyAttrs,
} from '../adventure/data/synergy';
import { ownerOfEvent, weaponGuide } from '../adventure/data/weaponGuide';
import { buildDamageStory } from '../adventure/engine/damageStory';
import { setMatchesCounter } from '../adventure/engine/parry';
import {
  attachEventCards,
  inflateAction,
  parseSocialReplayBundle,
  type FightRecording,
  type SocialReplayBundleInput,
} from '../adventure/engine/replay';
import { createRun, runReducer, type RunOverrides } from '../adventure/engine/run';
import {
  allSets,
  canMatchLockedCurse,
  countDifferentAttributes,
  isRainbowMatch,
} from '../adventure/engine/sets';
import { getScalingPassive, getSkillNode } from '../adventure/engine/sources';
import { createEmptyLoadout, normalizeLoadout } from '../rig/loadout';
import type { WardrobeLoadout } from '../rig/types';
import { buildSpireWeaponBuilds, SPIRE_FIGHT_FEATURES } from '../spire/engine/bridge';
import { formatBigNumber, formatMultiplier } from '../utils/bigNumber';
import { normalizeFighterName } from '../utils/fighterMigration';
import { isValidCombination } from '../utils/gameUtils';
import type { DirectorRecordedMeta, DirectorRenderRequest } from './protocol';
import type {
  AnalyzedMove,
  BuildWeaponSummary,
  DamageCurvePoint,
  DamageSourceChartSeries,
  EquationStep,
  EvaluatedCascadeBeat,
  MatchAnalysisDossier,
  MoveRating,
  SynergyBridgeSummary,
  TraitCheckSummary,
} from './storyboardSchema';

// ─── Pure Display Constants (mirrors src/utils/cardVisuals.ts, zero RN/React imports) ──

const SHAPE_LABELS: Readonly<Record<Shape, string>> = {
  oval: 'Circle',
  diamond: 'Triangle',
  squiggle: 'Bolt',
};

const COLOR_LABELS: Readonly<Record<Color, string>> = {
  red: 'Orange',
  green: 'Blue',
  purple: 'Pink',
};

const SHADING_LABELS: Readonly<Record<Shading, string>> = {
  solid: 'Solid',
  striped: 'Striped',
  open: 'Open',
};

const BACKGROUND_LABELS: Readonly<Record<Background, string>> = {
  white: 'White',
  beige: 'Mist',
  charcoal: 'Charcoal',
};

const TRAIT_HEADERS: Readonly<Record<AttributeName, string>> = {
  shape: 'Shape',
  color: 'Color',
  number: 'Number',
  shading: 'Shading',
  background: 'Background',
};

// ─── Pure Cascade Scheduler Constants (exact parity with src/adventure/fx/script.ts) ──

const FX_BUDGET = {
  maxBoardSettleMs: 450,
  maxCascadeMs: 650,
  ghostBreakMs: { shatter: 160, vaporise: 160, throw: 240 },
  ghostSlackMs: 20,
} as const;

const FX_TIMING = {
  gridMs: 62.5,
  flightMs: 240,
  strikeMs: 80,
  settleMs: 60,
  maxSteps: 14,
} as const;

const CHAIN_LEAD = 2;

const SOUR_CALLS = [
  'Off the rope',
  'Glass Sword shattered',
  'Thorns bite',
  'Fuse burnt out',
  'The curse spreads',
  'Rust',
] as const;

const BEAT_DEFAULT_ICONS: Readonly<Record<EvaluatedCascadeBeat['kind'], IconName>> = {
  hit: 'lorc/crossed-swords',
  blast: 'lorc/bright-explosion',
  laser: 'lorc/lightning-arc',
  ricochet: 'lorc/bouncing-sword',
  link_burst: 'lorc/linked-rings',
  echo: 'lorc/echo-ripples',
  evo: 'lorc/crystal-shine',
  parry: 'lorc/shield-reflect',
  burn: 'lorc/campfire',
};

const FLYING_EVENT_TYPES = new Set<RunEventType>([
  'hit',
  'rainbow',
  'surge_hit',
  'blast',
  'laser',
  'ricochet',
  'link_burst',
  'links_snapped',
  'echo',
  'pinata_break',
  'hot_streak_hit',
  'grudge_release',
  'patience',
  'trap_defused',
  'parry',
  'perfect_parry',
  'board_wipe',
  'rule',
]);

const SILENT_EVENT_TYPES = new Set<RunEventType>([
  'mistake',
  'combo',
  'evo_progress',
  'evolution_start',
  'evolution_end',
  'parry_warn',
  'countdown',
  'regen',
]);

const AMBIENT_EVENT_TYPES = new Set<RunEventType>([
  'countdown',
  'regen',
  'evo_progress',
  'evo_almost',
  'parry_warn',
]);

// ─── Small Pure Helpers ──────────────────────────────────────────────────────

const clampFoeTier = (tier: number | undefined): 1 | 2 | 3 | 4 => {
  if (tier === 2 || tier === 3 || tier === 4) return tier;
  return 1;
};

const round1 = (n: number): number => Math.round(n * 10) / 10;

const round2 = (n: number): number => Math.round(n * 100) / 100;

const isSetHitEvent = (e: RunEvent): boolean =>
  (e.type === 'hit' && !e.text) || e.type === 'surge_hit';

const isLeadEvent = (e: RunEvent): boolean => isSetHitEvent(e) || e.type === 'rainbow';

const isSourEvent = (e: RunEvent): boolean =>
  e.type === 'rule' &&
  ((e.amount ?? 0) < 0 ||
    (e.text !== undefined && SOUR_CALLS.some(prefix => e.text!.startsWith(prefix))));

const isContributionEvent = (e: RunEvent): boolean =>
  e.type !== 'rule' ||
  ((e.amount ?? 0) > 0 && Number.isFinite(e.amount) && !e.slots && !(e.text ?? '').includes('×'));

const flightForGrid = (gridMs: number): number =>
  Math.max(1, Math.round(FX_TIMING.flightMs / gridMs)) * gridMs;

const strideForSteps = (steps: number): number => (steps <= 3 ? 2 : steps <= 7 ? 1.5 : 1);

const weaponIdFromSource = (source?: string): string | null => {
  if (!source) return null;
  const base = source.split('#')[0];
  if (base.startsWith('weapon:')) return base.slice(7);
  const match = /^w\d+:(.*)$/.exec(base);
  if (match) return match[1].split(':')[0];
  if (base.startsWith('evo:')) {
    const evo = getWeaponEvolution(base.slice(4));
    if (evo) return evo.weaponId;
  }
  return null;
};

const evolutionIdFromEvent = (e: RunEvent): string | null => {
  if (e.source) {
    const base = e.source.split('#')[0];
    if (base.startsWith('evo:')) {
      const id = base.slice(4);
      if (getWeaponEvolution(id)) return id;
    }
  }
  if (!e.text) return null;
  const found = WEAPON_EVOLUTIONS.find(def => def.id === e.text || def.name === e.text);
  return found?.id ?? null;
};

const takesChainSlot = (e: RunEvent, held: readonly string[], hasSetHit: boolean): boolean => {
  if (isSetHitEvent(e) || (e.type === 'rainbow' && hasSetHit)) return false;
  if (e.type === 'evolution_start' || e.type === 'evolution_end' || e.type === 'evo_progress') {
    return false;
  }
  if (isSourEvent(e)) return true;
  if (SILENT_EVENT_TYPES.has(e.type)) return false;
  return true || Boolean(weaponIdFromSource(e.source) ?? ownerOfEvent(e.type, e.text, held));
};

const formatTraitValue = (card: Card, trait: AttributeName): string => {
  if (card.isWild) return 'Wild';
  switch (trait) {
    case 'shape':
      return SHAPE_LABELS[card.shape] ?? card.shape;
    case 'color':
      return COLOR_LABELS[card.color] ?? card.color;
    case 'number':
      return String(card.number);
    case 'shading':
      return SHADING_LABELS[card.shading] ?? card.shading;
    case 'background': {
      const bg = card.background ?? 'white';
      return BACKGROUND_LABELS[bg] ?? bg;
    }
  }
};

const rawTraitValue = (card: Card, trait: AttributeName): string | number =>
  trait === 'background' ? (card.background ?? 'white') : card[trait];

const computeTraitChecks = (
  chosenCards: readonly Card[],
  activeAttrs: readonly AttributeName[],
): TraitCheckSummary[] => {
  if (chosenCards.length < 3) return [];
  const trio = chosenCards.slice(0, 3);
  const nonWild = trio.filter(c => !c.isWild);
  return activeAttrs.map(trait => {
    const values: [string, string, string] = [
      formatTraitValue(trio[0], trait),
      formatTraitValue(trio[1], trait),
      formatTraitValue(trio[2], trait),
    ];
    let relation: 'all_same' | 'all_different';
    if (nonWild.length <= 1) {
      relation = 'all_different';
    } else if (nonWild.length === 2) {
      relation =
        rawTraitValue(nonWild[0], trait) === rawTraitValue(nonWild[1], trait)
          ? 'all_same'
          : 'all_different';
    } else {
      const uniq = new Set(nonWild.map(c => rawTraitValue(c, trait))).size;
      relation = uniq === 3 ? 'all_different' : 'all_same';
    }
    return {
      trait,
      label: TRAIT_HEADERS[trait],
      relation,
      values,
    };
  });
};

const resolveBeatKind = (e: RunEvent): EvaluatedCascadeBeat['kind'] | null => {
  switch (e.type) {
    case 'hit':
    case 'rainbow':
    case 'surge_hit':
    case 'hot_streak_hit':
    case 'grudge_release':
    case 'patience':
    case 'trap_defused':
      return 'hit';
    case 'rule':
      return !isSourEvent(e) && ((e.amount ?? 0) > 0 || Boolean(e.slots?.length)) ? 'hit' : null;
    case 'blast':
    case 'board_wipe':
    case 'pinata_break':
      return 'blast';
    case 'laser':
      return 'laser';
    case 'ricochet':
      return 'ricochet';
    case 'link_burst':
    case 'links_snapped':
      return 'link_burst';
    case 'echo':
    case 'scoop':
      return 'echo';
    case 'evolution_start':
    case 'evolution_ascend':
      return 'evo';
    case 'parry':
    case 'perfect_parry':
      return 'parry';
    case 'fire':
      return 'burn';
    default:
      return null;
  }
};

const resolveBeatSourceMeta = (
  e: RunEvent,
  kind: EvaluatedCascadeBeat['kind'],
  weapons: readonly Weapon[],
): { sourceLabel: string; sourceWeaponId?: string; sourceIcon: IconName } => {
  const heldIds = weapons.map(w => w.id);

  if (e.type === 'evolution_start' || e.type === 'evolution_ascend') {
    const evoId = evolutionIdFromEvent(e);
    const evo = evoId ? getWeaponEvolution(evoId) : undefined;
    if (evo) {
      return {
        sourceLabel: evo.name,
        sourceWeaponId: evo.weaponId,
        sourceIcon: evo.icon,
      };
    }
    return {
      sourceLabel: e.text ?? 'Evolution',
      sourceIcon: 'lorc/crystal-shine',
    };
  }

  if (e.type === 'perfect_parry' || e.type === 'parry') {
    return {
      sourceLabel: e.type === 'perfect_parry' ? 'Perfect Parry' : 'Parry Counter',
      sourceIcon: 'lorc/shield-reflect',
    };
  }

  if (e.type === 'scoop') {
    return {
      sourceLabel: PASSIVES.big_scoop.name,
      sourceIcon: PASSIVES.big_scoop.icon,
    };
  }

  if (e.source) {
    const base = e.source.split('#')[0];
    if (base.startsWith('evo:')) {
      const evo = getWeaponEvolution(base.slice(4));
      if (evo) {
        return {
          sourceLabel: evo.name,
          sourceWeaponId: evo.weaponId,
          sourceIcon: evo.icon,
        };
      }
    }
    if (base.startsWith('node:')) {
      const node = getSkillNode(base.slice(5));
      if (node) {
        return {
          sourceLabel: node.name,
          sourceIcon: (node.icon as IconName | undefined) ?? 'lorc/spark-spirit',
        };
      }
    }
    if (base.startsWith('scaling_passive:')) {
      const sp = getScalingPassive(base.slice(16));
      if (sp) {
        return {
          sourceLabel: sp.name,
          sourceIcon: (sp.icon as IconName | undefined) ?? 'lorc/spark-spirit',
        };
      }
    }
    if (base.startsWith('passive:')) {
      const pid = base.slice(8) as keyof typeof PASSIVES;
      const p = PASSIVES[pid];
      if (p) {
        return { sourceLabel: p.name, sourceIcon: p.icon };
      }
    }
    const wid = weaponIdFromSource(e.source);
    if (wid) {
      const w = weapons.find(item => item.id === wid) ?? getArmoryWeapon(wid);
      if (w) {
        return {
          sourceLabel: w.name,
          sourceWeaponId: wid,
          sourceIcon: (w.icon as IconName | undefined) ?? BEAT_DEFAULT_ICONS[kind],
        };
      }
    }
  }

  const owner = ownerOfEvent(e.type, e.text, heldIds);
  if (owner) {
    const w = weapons.find(item => item.id === owner) ?? getArmoryWeapon(owner);
    if (w) {
      return {
        sourceLabel: w.name,
        sourceWeaponId: owner,
        sourceIcon: (w.icon as IconName | undefined) ?? BEAT_DEFAULT_ICONS[kind],
      };
    }
  }

  if (e.type === 'rainbow') {
    return { sourceLabel: 'Rainbow Match', sourceIcon: 'lorc/rainbow-star' };
  }
  if (e.type === 'surge_hit') {
    return { sourceLabel: 'Shading Surge', sourceIcon: 'lorc/power-lightning' };
  }
  if (e.type === 'echo') {
    return { sourceLabel: 'Echo Match', sourceIcon: 'lorc/echo-ripples' };
  }
  if (e.type === 'fire') {
    return { sourceLabel: 'Burn Cascade', sourceIcon: 'lorc/campfire' };
  }

  return {
    sourceLabel: e.text ?? (isSetHitEvent(e) ? 'Matched Set' : kind.replace('_', ' ')),
    sourceIcon: BEAT_DEFAULT_ICONS[kind],
  };
};

/**
 * Pure deterministic cascade beat builder mirroring `src/adventure/fx/script.ts`
 * (`FX_BUDGET` <= 450 ms board settle, <= 650 ms total cascade, 1/64-quantized stride).
 * Also recovers lead hit / parry / evolution beats from `setLog.lines` when a huge
 * 60+ event Summit cascade overflows `RunState.events`'s 60-event ring buffer.
 */
const buildCascadeBeats = (params: {
  events: readonly RunEvent[];
  setLog: FightLogEntry | undefined;
  chosenSlots: readonly number[];
  weapons: readonly Weapon[];
  scaleFactor: number;
  isFinishingBlow: boolean;
  isParry: boolean;
  isPerfectParry: boolean;
  triggeredEvolutions: readonly { id: string; name: string; weaponId: string; icon: IconName }[];
}): EvaluatedCascadeBeat[] => {
  const {
    events,
    setLog,
    chosenSlots,
    weapons,
    scaleFactor,
    isFinishingBlow,
    isParry,
    isPerfectParry,
    triggeredEvolutions,
  } = params;

  const scaleAmount = (amt: number): number =>
    amt > 0 && Number.isFinite(amt) ? Math.round(amt * scaleFactor) : 0;

  // Recover lead / parry / evolution events if RunState.events hit its 60-event ring cap
  const merged: RunEvent[] = [...events];
  const hasLead = merged.some(isLeadEvent);
  let syntheticSeq = -1;

  if (!hasLead && setLog && setLog.kind === 'set' && setLog.setDamage > 0) {
    const leadType: RunEventType =
      (setLog.set?.surgeMultiplier ?? 1) > 1
        ? 'surge_hit'
        : setLog.set?.rainbow
          ? 'rainbow'
          : 'hit';
    merged.unshift({
      id: syntheticSeq--,
      type: leadType,
      amount: setLog.setDamage,
      slots: [...chosenSlots],
    });
  }

  if (isParry && !merged.some(e => e.type === 'parry' || e.type === 'perfect_parry')) {
    const parryLine = setLog?.lines.find(l => l.type === 'perfect_parry' || l.type === 'parry');
    merged.unshift({
      id: syntheticSeq--,
      type: isPerfectParry ? 'perfect_parry' : 'parry',
      amount: parryLine?.amount ?? (isPerfectParry ? 1.35 : 1.25),
      text: parryLine?.text ?? (isPerfectParry ? 'Perfect Parry' : 'Parry'),
      slots: [...chosenSlots],
    });
  }

  for (const evo of triggeredEvolutions) {
    const present = merged.some(
      e =>
        (e.type === 'evolution_start' || e.type === 'evolution_ascend') &&
        evolutionIdFromEvent(e) === evo.id,
    );
    if (!present) {
      merged.push({
        id: syntheticSeq--,
        type: 'evolution_start',
        source: `evo:${evo.id}`,
        text: evo.name,
      });
    }
  }

  const heldIds = weapons.map(w => w.id);
  const hasSetHit = merged.some(isSetHitEvent);
  const steps = merged.filter(e => takesChainSlot(e, heldIds, hasSetHit)).length;
  const grid = FX_TIMING.gridMs;
  const flight = flightForGrid(grid);
  const lead = merged.find(isLeadEvent);

  const dealt = new Set(
    merged.filter(e => e.type === 'hit' && e.text).map(e => `${e.source ?? ''}|${e.text}`),
  );
  const echoesHit = (e: RunEvent) => e.type === 'rule' && dealt.has(`${e.source ?? ''}|${e.text}`);

  const maxSlotCap = (hasSetHit ? CHAIN_LEAD : 0) + FX_TIMING.maxSteps;
  let maxStepMs = strideForSteps(steps) * grid;

  {
    let scanSlot = hasSetHit ? CHAIN_LEAD : 0;
    let scanTaken = 0;
    for (const e of merged) {
      const takes = takesChainSlot(e, heldIds, hasSetHit);
      const index = scanTaken;
      const slotIdx = e === lead ? 0 : Math.min(scanSlot, maxSlotCap);
      if (takes) {
        scanSlot += 1;
        scanTaken += 1;
      }
      if (slotIdx <= 0) continue;
      const sour = isSourEvent(e);
      const flies =
        FLYING_EVENT_TYPES.has(e.type) && !sour && isContributionEvent(e) && !echoesHit(e);
      const dur = flies ? flight : FX_TIMING.strikeMs;
      if (!AMBIENT_EVENT_TYPES.has(e.type) && !e.clock) {
        const capCascade = (FX_BUDGET.maxCascadeMs - FX_TIMING.settleMs - dur) / slotIdx;
        if (capCascade < maxStepMs) maxStepMs = Math.max(0, capCascade);
      }
      const quiet = takes && index >= FX_TIMING.maxSteps;
      if (!quiet && e !== lead && e.cards?.some(Boolean)) {
        const breakClearMs =
          (e.type === 'laser'
            ? FX_BUDGET.ghostBreakMs.vaporise
            : FX_BUDGET.ghostBreakMs.shatter) + FX_BUDGET.ghostSlackMs;
        const capBoard = (FX_BUDGET.maxBoardSettleMs - breakClearMs) / slotIdx;
        if (capBoard < maxStepMs) maxStepMs = Math.max(0, capBoard);
      }
    }
  }

  const stride = Math.floor((maxStepMs / grid) * 64) / 64;
  const stepMs = stride * grid;

  const out: EvaluatedCascadeBeat[] = [];
  let slot = hasSetHit ? CHAIN_LEAD : 0;

  for (const e of merged) {
    const takes = takesChainSlot(e, heldIds, hasSetHit);
    const at = e === lead ? 0 : Math.min(slot, maxSlotCap) * stepMs;
    if (takes) {
      slot += 1;
    }
    if (echoesHit(e)) continue;
    const kind = resolveBeatKind(e);
    if (!kind) continue;

    const sour = isSourEvent(e);
    const flies = FLYING_EVENT_TYPES.has(e.type) && !sour && isContributionEvent(e);
    const flightMs = Math.round(flies ? flight : FX_TIMING.strikeMs);
    const meta = resolveBeatSourceMeta(e, kind, weapons);
    const amount =
      kind === 'parry' || kind === 'evo' ? 0 : scaleAmount(e.amount ?? 0);
    const slots = e.slots && e.slots.length > 0 ? [...e.slots] : e === lead ? [...chosenSlots] : undefined;

    out.push({
      atMs: Math.round(at),
      flightMs,
      kind,
      sourceLabel: meta.sourceLabel,
      ...(meta.sourceWeaponId ? { sourceWeaponId: meta.sourceWeaponId } : {}),
      sourceIcon: meta.sourceIcon,
      amount,
      ...(slots && slots.length > 0 ? { slots } : {}),
      ...(isFinishingBlow && (e === lead || amount > 0) ? { isFinishingBlow: true } : {}),
    });

    if (out.length >= 24) break;
  }

  // Ensure at least one beat exists for any damaging move
  if (out.length === 0 && setLog && setLog.damage > 0) {
    out.push({
      atMs: 0,
      flightMs: Math.round(flight),
      kind: 'hit',
      sourceLabel: 'Matched Set',
      sourceIcon: 'lorc/crossed-swords',
      amount: scaleAmount(setLog.damage),
      slots: [...chosenSlots],
      ...(isFinishingBlow ? { isFinishingBlow: true } : {}),
    });
  }

  return out;
};

// ─── Equation Waterfall Builder ──────────────────────────────────────────────

const buildEquationSteps = (params: {
  actionType: 'MATCH' | 'GRACE_SAVE';
  setLog: FightLogEntry | undefined;
  rawDamage: number;
  scaledDamage: number;
  scaleFactor: number;
  isRainbow: boolean;
  isParry: boolean;
  isPerfectParry: boolean;
  echoCount: number;
  isFinishingBlow: boolean;
}): EquationStep[] => {
  const {
    actionType,
    setLog,
    rawDamage,
    scaledDamage,
    scaleFactor,
    isRainbow,
    isParry,
    isPerfectParry,
    echoCount,
    isFinishingBlow,
  } = params;

  if (actionType === 'GRACE_SAVE' && rawDamage <= 0) {
    return [
      { label: 'Grace Save', valueText: 'Near-Miss Forgiven', kind: 'bonus', accent: 'teal' },
      { label: 'Total Damage', valueText: '0', kind: 'total', accent: 'gold' },
    ];
  }

  const steps: EquationStep[] = [];
  const math = setLog?.set;

  if (math) {
    const baseCards = Math.max(0, Math.round(math.cards));
    steps.push({
      label: 'Base Match',
      valueText: formatBigNumber(baseCards, { compactFrom: 1000 }),
      kind: 'base',
      accent: 'ink',
    });

    const hasSlotInFlat = (math.flatItems ?? []).some(it =>
      it.label.toLowerCase().includes('slot'),
    );
    const combinedFlat = Math.max(
      0,
      Math.round((math.flatBonus ?? 0) + (hasSlotInFlat ? 0 : (math.slotBonus ?? 0))),
    );
    if (combinedFlat > 0) {
      steps.push({
        label: (math.slotBonus ?? 0) > 0 ? 'Board & Flat Power' : 'Flat Bonuses',
        valueText: `+${formatBigNumber(combinedFlat, { compactFrom: 1000 })}`,
        kind: 'bonus',
        accent: 'teal',
      });
    }

    const multItems = (math.multItems ?? []).filter(
      it => Number.isFinite(it.amount) && it.amount > 1.001,
    );
    const consumed = new Set<number>();

    // Rainbow step
    const rainbowIdx = multItems.findIndex(it =>
      /rainbow|all unique/i.test(it.label),
    );
    if (rainbowIdx >= 0) {
      consumed.add(rainbowIdx);
      steps.push({
        label: 'Rainbow Match',
        valueText: formatMultiplier(multItems[rainbowIdx].amount),
        kind: 'multiplier',
        accent: 'violet',
      });
    } else if (isRainbow) {
      steps.push({
        label: 'Rainbow Match',
        valueText: 'All 3 Colors',
        kind: 'bonus',
        accent: 'violet',
      });
    }

    // Board Dimension step (`3D Board ×100`, `4D Surge ×1K`, `5D Storm ×10K`)
    const dimIdx = multItems.findIndex(
      it => it.sourceRef === 'bonus:dimension' || /^\d+d\b/i.test(it.label),
    );
    if (dimIdx >= 0) {
      consumed.add(dimIdx);
      const dimItem = multItems[dimIdx];
      if (dimItem.amount > 1.001) {
        steps.push({
          label: dimItem.label.replace(/\s*×[\d.,KMBT]+$/i, ''),
          valueText: formatMultiplier(dimItem.amount),
          kind: 'multiplier',
          accent: 'violet',
        });
      }
    }

    // Shading Surge step (never match "Oracle Surge" or "Time Surge"!)
    const surgeIdx = multItems.findIndex(
      it => it.sourceRef === 'bonus:surge' || /shading\s*surge/i.test(it.label),
    );
    const surgeVal =
      surgeIdx >= 0 ? multItems[surgeIdx].amount : (math.surgeMultiplier ?? 1);
    if (surgeIdx >= 0) consumed.add(surgeIdx);
    if (surgeVal > 1.001) {
      steps.push({
        label: 'Shading Surge',
        valueText: formatMultiplier(surgeVal),
        kind: 'multiplier',
        accent: 'violet',
      });
    }

    // Parry / Perfect Parry / Riposte / Stagger step
    let parryProduct = 1;
    multItems.forEach((it, idx) => {
      if (consumed.has(idx)) return;
      if (/parry|stagger|riposte/i.test(it.label)) {
        consumed.add(idx);
        parryProduct *= it.amount;
      }
    });
    if (parryProduct > 1.001 || isPerfectParry || isParry) {
      steps.push({
        label: isPerfectParry
          ? 'Perfect Parry'
          : isParry
            ? 'Parry Counter'
            : 'Stagger & Riposte',
        valueText:
          parryProduct > 1.001
            ? formatMultiplier(parryProduct)
            : isPerfectParry
              ? '×1.35'
              : '×1.25',
        kind: 'multiplier',
        accent: 'gold',
      });
    }

    // Remaining Evo / Scaling multipliers
    const remaining = multItems.filter((_, idx) => !consumed.has(idx));
    if (remaining.length > 0) {
      const sorted = [...remaining].sort((a, b) => b.amount - a.amount);
      const leadMult = sorted[0];
      const restProduct = sorted.slice(1).reduce((p, it) => p * it.amount, 1);
      steps.push({
        label: leadMult.label.replace(/\s*×[\d.]+$/i, ''),
        valueText: formatMultiplier(leadMult.amount),
        kind: 'multiplier',
        accent: 'crimson',
      });
      if (restProduct > 1.01) {
        steps.push({
          label:
            sorted.length === 2
              ? sorted[1].label.replace(/\s*×[\d.]+$/i, '')
              : `Build Stack (${sorted.length - 1}×)`,
          valueText: formatMultiplier(restProduct),
          kind: 'multiplier',
          accent: 'violet',
        });
      }
    } else if (math.multiplier > 1.01 && steps.every(st => st.kind !== 'multiplier')) {
      steps.push({
        label: 'Match Multiplier',
        valueText: formatMultiplier(math.multiplier),
        kind: 'multiplier',
        accent: 'crimson',
      });
    }

    // Cascade / Echo follow-up damage beyond primary Set hit
    const setHitRaw = Math.max(0, setLog?.setDamage ?? 0);
    const cascadeRaw = Math.max(0, rawDamage - setHitRaw);
    if (cascadeRaw > 0.5) {
      const cascadeScaled = Math.round(cascadeRaw * scaleFactor);
      steps.push({
        label: echoCount > 0 ? `Echo Cascade (${echoCount}×)` : 'Weapon Cascade',
        valueText: `+${formatBigNumber(cascadeScaled, { compactFrom: 1000 })}`,
        kind: 'bonus',
        accent: 'crimson',
      });
    }
  } else {
    steps.push({
      label: 'Matched Set',
      valueText: formatBigNumber(scaledDamage, { compactFrom: 1000 }),
      kind: 'base',
      accent: 'ink',
    });
  }

  steps.push({
    label: isFinishingBlow ? 'K.O. Finish' : 'Total Damage',
    valueText: formatBigNumber(scaledDamage, { compactFrom: 1000 }),
    kind: 'total',
    accent: 'gold',
  });

  return steps;
};

// ─── Counterfactual "Stockfish" Move Evaluator ───────────────────────────────

interface CandidateEval {
  key: string;
  slots: number[];
  damage: number;
  weight: number;
  isChosen: boolean;
}

interface StockfishResult {
  legalSetCount: number;
  bestLegalDamageRaw: number;
  medianLegalDamageRaw: number;
  damageRatioVsMedian: number;
  rankAmongLegalSets: number;
  bestAlternativeSlots?: number[];
  bestAlternativeDamageRaw?: number;
}

const candidateKeyOf = (cards: readonly Card[]): string =>
  cards
    .slice(0, 3)
    .map(c => c.id)
    .sort()
    .join('|');

const evaluateMoveCounterfactuals = (params: {
  stateBefore: RunState;
  chosenCards: readonly Card[];
  chosenSlots: readonly number[];
  actualRawDamage: number;
  actionType: 'MATCH' | 'GRACE_SAVE';
  hinted: boolean;
  maxCandidates: number;
}): StockfishResult => {
  const {
    stateBefore,
    chosenCards,
    chosenSlots,
    actualRawDamage,
    actionType,
    hinted,
    maxCandidates,
  } = params;

  const allowLockedCurse = canMatchLockedCurse(stateBefore);
  const legalSets = allSets(stateBefore.board, stateBefore.attributes, allowLockedCurse);
  const legalSetCount = legalSets.length;
  const chosenKey = candidateKeyOf(chosenCards);

  if (legalSetCount === 0) {
    return {
      legalSetCount: 0,
      bestLegalDamageRaw: actualRawDamage,
      medianLegalDamageRaw: actualRawDamage,
      damageRatioVsMedian: 1,
      rankAmongLegalSets: 1,
    };
  }

  const idToSlot = new Map<string, number>();
  stateBefore.board.forEach((c, i) => idToSlot.set(c.id, i));

  const linkedSlots = new Set<number>();
  for (const conn of stateBefore.connections) {
    linkedSlots.add(conn.positionA);
    linkedSlots.add(conn.positionB);
  }

  const activeParryReq =
    stateBefore.parry?.phase === 'windup' ? stateBefore.parry.spec.counter : null;

  const scored = legalSets.map(cards => {
    const key = candidateKeyOf(cards);
    const slots = cards.map(c => idToSlot.get(c.id) ?? -1).filter(i => i >= 0);
    let heuristic = 0;
    if (key === chosenKey) heuristic += 1e9;
    if (activeParryReq && setMatchesCounter(cards, stateBefore.attributes, activeParryReq)) {
      heuristic += 220;
    }
    if (isRainbowMatch(cards, stateBefore.attributes)) heuristic += 100;
    heuristic += countDifferentAttributes(cards, stateBefore.attributes) * 15;
    for (const sl of slots) {
      if (linkedSlots.has(sl)) heuristic += 45;
      heuristic += (stateBefore.slotBonus?.[sl] ?? 0) * 6;
    }
    for (const c of cards) {
      if (c.holo) heuristic += 35;
      if (c.bonusPoints) heuristic += c.bonusPoints * 4;
      if (c.marked || c.magnet || c.bounty || c.doubler || c.chest) heuristic += 30;
      if (c.isWild) heuristic += 25;
      if (c.hasBomb || c.hasCountdown || c.thornAt !== undefined) heuristic += 20;
    }
    return { cards, key, slots, heuristic };
  });

  scored.sort((a, b) => b.heuristic - a.heuristic);

  // Stratified selection with exact population weights: preserve chosen + top high-value
  // lines (weight 1 each -> exact best) AND evenly sampled remaining lines (weight = rest/tail
  // -> statistically unbiased weighted median across ALL legalSetCount Sets on the board!).
  const effectiveCap =
    actionType === 'GRACE_SAVE' && actualRawDamage <= 0
      ? Math.min(4, maxCandidates)
      : maxCandidates;
  const cap = Math.max(1, Math.min(16, effectiveCap));
  const selected: { cards: Card[]; key: string; slots: number[]; weight: number }[] = [];
  if (scored.length <= cap) {
    for (const s of scored) selected.push({ cards: s.cards, key: s.key, slots: s.slots, weight: 1 });
  } else {
    const topCount = Math.max(1, Math.ceil(cap * 0.55));
    const tailCount = cap - topCount;
    const top = scored.slice(0, topCount);
    const rest = scored.slice(topCount);
    for (const s of top) selected.push({ cards: s.cards, key: s.key, slots: s.slots, weight: 1 });
    if (tailCount > 0 && rest.length > 0) {
      const tailWeight = rest.length / tailCount;
      for (let i = 0; i < tailCount; i++) {
        const idx = Math.min(
          rest.length - 1,
          Math.floor(((i + 0.5) * rest.length) / tailCount),
        );
        const s = rest[idx];
        selected.push({ cards: s.cards, key: s.key, slots: s.slots, weight: tailWeight });
      }
    }
  }

  const evaluations: CandidateEval[] = [];
  let chosenIncluded = false;

  for (const cand of selected) {
    if (cand.key === chosenKey && actionType === 'MATCH') {
      evaluations.push({
        key: cand.key,
        slots: [...chosenSlots],
        damage: actualRawDamage,
        weight: cand.weight,
        isChosen: true,
      });
      chosenIncluded = true;
      continue;
    }
    const simAfter = runReducer(stateBefore, {
      type: 'MATCH',
      cards: cand.cards,
      hinted,
    });
    const simDmg = Math.max(0, simAfter.totalDamage - stateBefore.totalDamage);
    evaluations.push({
      key: cand.key,
      slots: cand.slots,
      damage: simDmg,
      weight: cand.weight,
      isChosen: false,
    });
  }

  // Always include the actual chosen move (covers GRACE_SAVE & historical-era RNG drift)
  if (!chosenIncluded) {
    evaluations.push({
      key: chosenKey,
      slots: [...chosenSlots],
      damage: actualRawDamage,
      weight: 1,
      isChosen: true,
    });
  }

  evaluations.sort((a, b) => {
    if (b.damage !== a.damage) return b.damage - a.damage;
    return a.isChosen === b.isChosen ? 0 : a.isChosen ? -1 : 1;
  });

  // Weighted median across full legal board distribution
  const totalWeight = evaluations.reduce((sum, e) => sum + e.weight, 0);
  const halfWeight = totalWeight / 2;
  let accWeight = 0;
  let medianLegalDamageRaw = evaluations[evaluations.length - 1]?.damage ?? actualRawDamage;
  for (let i = 0; i < evaluations.length; i++) {
    accWeight += evaluations[i].weight;
    if (accWeight >= halfWeight) {
      medianLegalDamageRaw = evaluations[i].damage;
      break;
    }
  }

  const bestLegalDamageRaw = evaluations[0]?.damage ?? actualRawDamage;
  let weightAboveChosen = 0;
  for (const e of evaluations) {
    if (e.isChosen) break;
    weightAboveChosen += e.weight;
  }
  const rankAmongLegalSets = Math.max(
    1,
    Math.min(Math.max(legalSetCount, 1), 1 + Math.round(weightAboveChosen)),
  );
  const damageRatioVsMedian =
    actualRawDamage <= 0
      ? 0
      : medianLegalDamageRaw > 0
        ? round2(actualRawDamage / medianLegalDamageRaw)
        : 1;

  const bestAlt = evaluations.find(e => !e.isChosen);
  return {
    legalSetCount,
    bestLegalDamageRaw,
    medianLegalDamageRaw,
    damageRatioVsMedian,
    rankAmongLegalSets,
    ...(bestAlt && bestAlt.slots.length === 3
      ? { bestAlternativeSlots: bestAlt.slots, bestAlternativeDamageRaw: bestAlt.damage }
      : {}),
  };
};

// ─── Build & Synergy Blueprint Synthesis ─────────────────────────────────────

const buildSynergyBridges = (
  weapons: readonly BuildWeaponSummary[],
  equippedEvos: Readonly<Record<string, WeaponEvolutionDef | undefined>>,
  heldWeaponIds: readonly string[],
): SynergyBridgeSummary[] => {
  interface ScoredBridge extends SynergyBridgeSummary {
    score: number;
  }

  const bridges: ScoredBridge[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < weapons.length; i++) {
    for (let j = i + 1; j < weapons.length; j++) {
      const a = weapons[i];
      const b = weapons[j];
      const profA = getWeaponSynergyProfile(a.id);
      const profB = getWeaponSynergyProfile(b.id);
      const evoA = equippedEvos[a.id];
      const evoB = equippedEvos[b.id];

      const enablesA = new Set<SynergyAttrId>([
        ...profA.enables,
        ...(evoA?.enables ?? []),
      ]);
      const payoffsA = new Set<SynergyAttrId>([
        ...profA.payoffs,
        ...(evoA?.payoffs ?? []),
      ]);
      const enablesB = new Set<SynergyAttrId>([
        ...profB.enables,
        ...(evoB?.enables ?? []),
      ]);
      const payoffsB = new Set<SynergyAttrId>([
        ...profB.payoffs,
        ...(evoB?.payoffs ?? []),
      ]);

      const allA = new Set<SynergyAttrId>([
        ...weaponSynergyAttrs(a.id, heldWeaponIds),
        ...(evoA ? evolutionSynergyAttrs(evoA) : []),
      ]);
      const allB = new Set<SynergyAttrId>([
        ...weaponSynergyAttrs(b.id, heldWeaponIds),
        ...(evoB ? evolutionSynergyAttrs(evoB) : []),
      ]);

      for (const tag of allA) {
        if (!allB.has(tag)) continue;
        const pairKey = `${a.id}|${b.id}|${tag}`;
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);

        const meta = SYNERGY_ATTR_META[tag];
        const aToB = enablesA.has(tag) && payoffsB.has(tag);
        const bToA = enablesB.has(tag) && payoffsA.has(tag);

        let from = a;
        let to = b;
        let plainReason: string;
        let directionalBonus = 1;

        if (aToB && bToA) {
          plainReason = `${a.name} and ${b.name} loop ${meta.label} triggers back and forth to multiply every chain.`;
          directionalBonus = 3;
        } else if (aToB) {
          plainReason = `${a.name} feeds ${meta.label} triggers directly into ${b.name}'s payoff.`;
          directionalBonus = 2.4;
        } else if (bToA) {
          from = b;
          to = a;
          plainReason = `${b.name} feeds ${meta.label} triggers directly into ${a.name}'s payoff.`;
          directionalBonus = 2.4;
        } else {
          plainReason = `${a.name} and ${b.name} both stack ${meta.label} power on the same matches.`;
        }

        const dmgWeight = 1 + (a.damageSharePct + b.damageSharePct) / 25;
        bridges.push({
          fromWeaponId: from.id,
          fromName: from.name,
          toWeaponId: to.id,
          toName: to.name,
          sharedTag: meta.label,
          plainReason,
          score: directionalBonus * dmgWeight,
        });
      }
    }
  }

  bridges.sort((x, y) => y.score - x.score);
  // Diversify so secondary synergy axes (Time, Burn, Marks, Hints) surface beside the primary tag
  const chosenBridges: ScoredBridge[] = [];
  const chosenKeys = new Set<string>();
  const tagCounts = new Map<string, number>();

  for (const b of bridges) {
    if (chosenBridges.length >= 10) break;
    const tc = tagCounts.get(b.sharedTag) ?? 0;
    if (tc >= 3) continue;
    const key = `${b.fromWeaponId}|${b.toWeaponId}|${b.sharedTag}`;
    chosenBridges.push(b);
    chosenKeys.add(key);
    tagCounts.set(b.sharedTag, tc + 1);
  }
  for (const b of bridges) {
    if (chosenBridges.length >= 10) break;
    const key = `${b.fromWeaponId}|${b.toWeaponId}|${b.sharedTag}`;
    if (chosenKeys.has(key)) continue;
    chosenBridges.push(b);
    chosenKeys.add(key);
  }

  return chosenBridges.map(({ score: _score, ...rest }) => rest);
};

const synthesizeBuildThesis = (params: {
  fighter: CharacterName;
  fighterPassiveName: string;
  scalingPassiveName?: string;
  weapons: readonly BuildWeaponSummary[];
  synergyBridges: readonly SynergyBridgeSummary[];
  finalState: RunState;
  hintActions: number;
  evolutionsTriggered: number;
  parries: number;
  perfectParries: number;
}): { buildArchetypeTitle: string; buildThesis: string } => {
  const {
    fighter,
    fighterPassiveName,
    scalingPassiveName,
    weapons,
    synergyBridges,
    finalState,
    hintActions,
    evolutionsTriggered,
    parries,
    perfectParries,
  } = params;

  const tagCounts = new Map<string, number>();
  for (const w of weapons) {
    for (const t of w.synergyTags) {
      tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    }
  }
  const count = (t: SynergyAttrId) => tagCounts.get(t) ?? 0;

  const sortedWeapons = [...weapons].sort((a, b) => b.totalDamage - a.totalDamage);
  const topW = sortedWeapons[0];
  const secondW = sortedWeapons[1];
  const m = finalState.fightMetrics;

  const hasEchoEngine = count('echoes') >= 2 || m.echoes >= 8;
  const hasHintEngine = count('hints') >= 1 && (hintActions >= 4 || scalingPassiveName === 'Oracle Surge');
  const hasLinkEngine = count('links') >= 2 || m.linksDestroyed >= 6;
  const hasBurnEngine = count('burn') >= 2 || m.cardsBurned >= 8;
  const hasPrismEngine = count('prism') >= 2 || m.rainbows >= 5;
  const hasBlastEngine = count('destruction') >= 2 || m.blasts + m.lasers + m.ricochets >= 8;
  const hasParryEngine = perfectParries >= 2 || (parries >= 2 && count('parries') >= 1);
  const hasStreakEngine = count('streaks') >= 2 || m.maxCombo >= 5;
  const hasMarkEngine = count('marks') >= 2;

  if (hasEchoEngine && hasHintEngine) {
    const engineCore = [
      scalingPassiveName,
      weapons.find(w => w.id === 'seeker-lens')?.evolutionName ?? weapons.find(w => w.id === 'seeker-lens')?.name,
      topW?.name,
    ]
      .filter(Boolean)
      .join(' + ');
    return {
      buildArchetypeTitle: 'Hint-Bounty Echo Loop',
      buildThesis: `${engineCore} turns every Hint into rapid auto-matched Echo chains, letting ${topW?.name ?? 'your belt'}${secondW ? ` and ${secondW.name}` : ''} stack ${evolutionsTriggered > 0 ? `${evolutionsTriggered} evolution triggers` : 'compounding multipliers'} into runaway damage.`,
    };
  }

  if (hasEchoEngine) {
    return {
      buildArchetypeTitle: 'Infinite Echo Cascade',
      buildThesis: `${fighter}'s ${fighterPassiveName} chains into ${topW?.name ?? 'Echo gear'}${secondW ? ` and ${secondW.name}` : ''}, turning every manual match into multi-wave auto-matches that multiply damage every turn.`,
    };
  }

  if (hasLinkEngine) {
    return {
      buildArchetypeTitle: 'Linked-Board Detonator',
      buildThesis: `${topW?.name ?? 'Link gear'}${secondW ? ` paired with ${secondW.name}` : ''} wires the board together so a single match tears down whole clusters of linked cards at once.`,
    };
  }

  if (hasBurnEngine) {
    return {
      buildArchetypeTitle: 'Inferno Burn Cascade',
      buildThesis: `${topW?.name ?? 'Fire gear'}${secondW ? ` and ${secondW.name}` : ''} ignite spreading burn chains that carry full match multipliers and permanently scorch the board for heavier hits.`,
    };
  }

  if (hasParryEngine) {
    return {
      buildArchetypeTitle: 'Perfect-Parry Riposte',
      buildThesis: `${fighter} times ${fighterPassiveName} into enemy attack windows to land Staggered counter-strikes while ${topW?.name ?? 'your weapons'} cash in massive multiplied hits.`,
    };
  }

  if (hasPrismEngine) {
    return {
      buildArchetypeTitle: 'Prism Rainbow Reactor',
      buildThesis: `Hunting all-different-color Rainbow Matches charges ${topW?.name ?? 'Prism gear'}${secondW ? ` and ${secondW.name}` : ''} to multiply every hit and flood the board with Holo power.`,
    };
  }

  if (hasBlastEngine) {
    return {
      buildArchetypeTitle: 'Board-Clearing Demolition',
      buildThesis: `${topW?.name ?? 'Blast gear'}${secondW ? ` plus ${secondW.name}` : ''} turns every TrioEvo match into explosions, lasers, and ricochets that shred extra cards for bonus damage.`,
    };
  }

  if (hasMarkEngine) {
    return {
      buildArchetypeTitle: 'Marked-Target Bounty Hunter',
      buildThesis: `Focusing Marked cards lets ${topW?.name ?? 'Bounty gear'}${secondW ? ` and ${secondW.name}` : ''} amplify base damage before multipliers kick in.`,
    };
  }

  if (hasStreakEngine) {
    return {
      buildArchetypeTitle: 'Speed-Combo Overdrive',
      buildThesis: `Rapid back-to-back clean matches keep ${fighter}'s ${fighterPassiveName} and ${topW?.name ?? 'combo weapons'} roaring at peak multiplier.`,
    };
  }

  const bridgeTag = synergyBridges[0]?.sharedTag;
  const fallbackTitle = bridgeTag
    ? `${fighter} ${bridgeTag} Engine`
    : topW
      ? `${fighter} ${topW.name} Rush`
      : `${fighter} Precision Match`;

  const fallbackThesis = topW
    ? `${fighter} combines ${fighterPassiveName}${scalingPassiveName ? ` and ${scalingPassiveName}` : ''} with ${topW.name}${secondW ? ` and ${secondW.name}` : ''} to turn clean matches into escalating bursts.`
    : `${fighter} uses ${fighterPassiveName} to chain crisp TrioEvo matches and knock out the foe cleanly.`;

  return {
    buildArchetypeTitle: fallbackTitle,
    buildThesis: fallbackThesis,
  };
};

// ─── Inflection Point & Signature Move Curation ──────────────────────────────

const findInflectionPoint = (
  moves: readonly AnalyzedMove[],
  totalDamage: number,
): MatchAnalysisDossier['inflectionPoint'] => {
  if (moves.length === 0 || totalDamage <= 0) return null;
  if (moves.length === 1) {
    const only = moves[0];
    return {
      tMs: only.atMs,
      moveIndex: only.moveIndex,
      label: `Move ${only.setNumber}`,
      reason: `Opened and closed the fight with a ${formatBigNumber(only.chosenDamage, { compactFrom: 1000 })} hit.`,
      cumulativeAtPoint: only.chosenDamage,
    };
  }

  let runningCum = 0;
  let bestIdx = -1;
  let bestScore = -1;
  let bestCumAtPoint = 0;
  let bestAccel = 1;

  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const priorAvg = i > 0 ? runningCum / i : m.chosenDamage;
    runningCum += m.chosenDamage;
    const cumShare = runningCum / Math.max(1, totalDamage);
    const stepShare = m.chosenDamage / Math.max(1, totalDamage);

    // Prefer an interior acceleration knee when the fight has 4+ moves
    if (moves.length >= 4 && (i === 0 || i === moves.length - 1)) continue;
    if (m.chosenDamage <= 0) continue;

    const accel = priorAvg > 0 ? m.chosenDamage / priorAvg : 1;
    // Require meaningful share of total damage so early tiny-number noise isn't mislabeled
    const shareGate = cumShare >= 0.015 || stepShare >= 0.04 ? 1 : 0.25;
    const catalystBoost =
      (m.isPerfectParry ? 1.45 : 1) *
      (m.triggeredEvolutions.length > 0 ? 1.25 : 1) *
      (m.cascadeDepth >= 3 ? 1.15 : 1);

    const score =
      Math.log2(1 + Math.max(0.5, accel)) *
      Math.pow(Math.max(0.01, stepShare), 0.35) *
      shareGate *
      catalystBoost;

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
      bestCumAtPoint = runningCum;
      bestAccel = accel;
    }
  }

  if (bestIdx < 0) {
    bestIdx = Math.max(0, moves.length - 1);
    bestCumAtPoint = totalDamage;
  }

  const picked = moves[bestIdx];
  const accelText =
    bestAccel >= 2 ? `${round1(bestAccel)}× past the running average` : 'into full overdrive';
  const catalyst = picked.isPerfectParry
    ? 'A Perfect Parry triggered Stagger'
    : picked.triggeredEvolutions.length > 0
      ? `${picked.triggeredEvolutions[0].name} awakened`
      : picked.cascadeDepth >= 3
        ? `A ${picked.cascadeDepth}-beat cascade erupted`
        : `Multipliers surged`;

  return {
    tMs: picked.atMs,
    moveIndex: picked.moveIndex,
    label: `Move ${picked.setNumber}`,
    reason: `${catalyst}, launching damage ${accelText} (${formatBigNumber(picked.chosenDamage, { compactFrom: 1000 })} on one turn).`,
    cumulativeAtPoint: Math.round(bestCumAtPoint),
  };
};

const selectSignatureMoves = (params: {
  moves: readonly AnalyzedMove[];
  validMoveSet: ReadonlySet<number>;
  peakMoveIndex: number;
  clincherMoveIndex: number;
  inflectionMoveIndex: number | null;
}): AnalyzedMove[] => {
  const { moves, validMoveSet, peakMoveIndex, clincherMoveIndex, inflectionMoveIndex } = params;
  if (moves.length <= 8) return [...moves];

  const targetCount = 8;
  const chosen = new Set<number>();
  const byIdx = new Map(moves.map(m => [m.moveIndex, m]));

  const addIfPresent = (idx: number | null | undefined) => {
    if (idx !== null && idx !== undefined && byIdx.has(idx) && chosen.size < targetCount) {
      chosen.add(idx);
    }
  };

  // 1. Mandatory narrative anchors
  addIfPresent(clincherMoveIndex);
  addIfPresent(peakMoveIndex);

  // Best !! brilliant move
  const brilliantMoves = moves
    .filter(m => m.rating === 'brilliant')
    .sort((a, b) => b.damageRatioVsMedian - a.damageRatioVsMedian || b.directorScore - a.directorScore);
  if (brilliantMoves[0]) {
    addIfPresent(brilliantMoves[0].moveIndex);
  } else {
    const bestRatio = [...moves].sort((a, b) => b.damageRatioVsMedian - a.damageRatioVsMedian)[0];
    if (bestRatio) addIfPresent(bestRatio.moveIndex);
  }

  // Best Perfect Parry move
  const bestParry = moves
    .filter(m => m.isPerfectParry || m.isParry)
    .sort(
      (a, b) =>
        Number(b.isPerfectParry) - Number(a.isPerfectParry) || b.directorScore - a.directorScore,
    )[0];
  if (bestParry) addIfPresent(bestParry.moveIndex);

  // Strongest Evolution awakening move
  const bestEvo = moves
    .filter(m => m.triggeredEvolutions.length > 0 && !chosen.has(m.moveIndex))
    .sort(
      (a, b) =>
        b.triggeredEvolutions.length - a.triggeredEvolutions.length ||
        b.directorScore - a.directorScore,
    )[0];
  if (bestEvo) addIfPresent(bestEvo.moveIndex);

  // Inflection point move
  addIfPresent(inflectionMoveIndex);

  // Opening valid TrioEvo Set (ideal for newcomer rules micro-onboarding)
  const openingValid = moves.find(m => validMoveSet.has(m.moveIndex) && m.chosenDamage > 0);
  if (openingValid) addIfPresent(openingValid.moveIndex);

  // Fill remaining slots up to targetCount: prefer brilliant/clutch/great highlights first,
  // with spacing >= 2 when available, then fill any leftover slots by directorScore.
  const remaining = moves
    .filter(m => !chosen.has(m.moveIndex))
    .sort((a, b) => b.directorScore - a.directorScore);

  const standouts = remaining.filter(m => m.rating !== 'solid');
  for (const cand of standouts) {
    if (chosen.size >= targetCount) break;
    const tooClose = [...chosen].some(idx => Math.abs(idx - cand.moveIndex) < 2);
    if (!tooClose) chosen.add(cand.moveIndex);
  }
  for (const cand of standouts) {
    if (chosen.size >= targetCount) break;
    chosen.add(cand.moveIndex);
  }
  for (const cand of remaining) {
    if (chosen.size >= targetCount) break;
    const tooClose = [...chosen].some(idx => Math.abs(idx - cand.moveIndex) < 2);
    if (!tooClose) chosen.add(cand.moveIndex);
  }
  for (const cand of remaining) {
    if (chosen.size >= targetCount) break;
    chosen.add(cand.moveIndex);
  }

  return [...chosen]
    .sort((a, b) => a - b)
    .map(idx => byIdx.get(idx)!)
    .filter(Boolean);
};

// ─── Raw Replay Step Capture ─────────────────────────────────────────────────

interface RawCapturedMove {
  moveIndex: number;
  setNumber: number;
  atMs: number;
  actionType: 'MATCH' | 'GRACE_SAVE';
  hinted: boolean;
  stateBefore: RunState;
  stateAfter: RunState;
  boardBefore: Card[];
  boardAfter: Card[];
  chosenSlots: number[];
  chosenCards: Card[];
  connections: BoardConnection[];
  slotBonus: number[];
  pickOffsetsMs: number[];
  spotTimeMs: number;
  events: RunEvent[];
  setLog: FightLogEntry | undefined;
  rawDamage: number;
  isValidSet: boolean;
  isParry: boolean;
  isPerfectParry: boolean;
  triggeredEvolutions: { id: string; name: string; weaponId: string; icon: IconName }[];
}

const extractTriggeredEvolutions = (
  before: RunState,
  after: RunState,
  events: readonly RunEvent[],
  newLogs: readonly FightLogEntry[],
): { id: string; name: string; weaponId: string; icon: IconName }[] => {
  const found = new Map<string, { id: string; name: string; weaponId: string; icon: IconName }>();

  const registerEvo = (rawId: string | null | undefined) => {
    if (!rawId) return;
    const norm = normalizeLegacyEvolutionId(rawId);
    if (found.has(norm)) return;
    const def = getWeaponEvolution(norm);
    if (!def) return;
    found.set(def.id, {
      id: def.id,
      name: def.name,
      weaponId: def.weaponId,
      icon: def.icon,
    });
  };

  // 1. State diff (immune to 60-event ring buffer overflow)
  const prevByEvo = new Map(before.weaponEvolutions.map(e => [e.evoId, e]));
  for (const curr of after.weaponEvolutions) {
    const prev = prevByEvo.get(curr.evoId);
    if (
      (prev && curr.triggersCount > prev.triggersCount) ||
      (curr.phase === 'active' && prev?.phase !== 'active')
    ) {
      registerEvo(curr.evoId);
    }
  }

  // 2. Direct events
  for (const ev of events) {
    if (ev.type === 'evolution_start' || ev.type === 'evolution_ascend') {
      registerEvo(evolutionIdFromEvent(ev));
    }
  }

  // 3. Log lines
  for (const entry of newLogs) {
    for (const line of entry.lines) {
      if (line.type === 'evolution_start' || line.type === 'evolution_ascend') {
        if (line.sourceRef?.startsWith('evo:')) {
          registerEvo(line.sourceRef.slice(4));
        } else if (line.text) {
          const byName = WEAPON_EVOLUTIONS.find(
            def => def.name === line.text || def.id === line.text,
          );
          if (byName) registerEvo(byName.id);
        }
      }
    }
  }

  return [...found.values()];
};

const extractTriggeredWeapons = (
  events: readonly RunEvent[],
  setLog: FightLogEntry | undefined,
  weapons: readonly Weapon[],
): string[] => {
  const held = weapons.map(w => w.id);
  const ids = new Set<string>();

  for (const ev of events) {
    const wid = weaponIdFromSource(ev.source) ?? ownerOfEvent(ev.type, ev.text, held);
    if (wid) ids.add(wid);
  }
  if (setLog) {
    for (const line of setLog.lines) {
      if (line.sourceRef?.startsWith('weapon:')) ids.add(line.sourceRef.slice(7));
      else if (line.sourceRef?.startsWith('evo:')) {
        const evo = getWeaponEvolution(line.sourceRef.slice(4));
        if (evo) ids.add(evo.weaponId);
      } else {
        const owner = ownerOfEvent(line.type, line.text, held);
        if (owner) ids.add(owner);
      }
    }
    const math = setLog.set;
    if (math) {
      for (const item of [
        ...(math.flatItems ?? []),
        ...(math.multItems ?? []),
        ...(math.extraItems ?? []),
        ...(math.collateralItems ?? []),
      ]) {
        if (item.sourceRef?.startsWith('weapon:')) ids.add(item.sourceRef.slice(7));
        else if (item.sourceRef?.startsWith('evo:')) {
          const evo = getWeaponEvolution(item.sourceRef.slice(4));
          if (evo) ids.add(evo.weaponId);
        }
      }
    }
  }

  return [...ids];
};

const resolveScalingPassiveId = (
  request: DirectorRenderRequest,
  save: AdventureSave,
  rawSaveSnapshot: Record<string, unknown> | null,
  fighter: CharacterName,
): ScalingPassiveId | null => {
  const candidates: (string | null | undefined)[] = [
    request.recordedMeta?.scalingPassive,
    save.activeScalingPassives?.[fighter],
  ];
  const rawActiveMap = rawSaveSnapshot?.activeScalingPassives;
  if (rawActiveMap && typeof rawActiveMap === 'object' && !Array.isArray(rawActiveMap)) {
    const val = (rawActiveMap as Record<string, unknown>)[fighter];
    if (typeof val === 'string') candidates.push(val);
  }
  for (const cand of candidates) {
    if (!cand) continue;
    const def = getScalingPassive(cand);
    if (def) return def.id;
  }
  return null;
};

const hydrateSaveAndOverrides = (params: {
  request: DirectorRenderRequest;
  level: LevelDef;
  baseSave: AdventureSave;
  rawSaveSnapshot: Record<string, unknown> | null;
}): {
  save: AdventureSave;
  mode: 'adventure' | 'summit';
  weaponLevels: Record<string, number>;
  scalingPassive: ScalingPassiveId | null;
  features?: RunState['features'];
  overrides?: RunOverrides;
} => {
  const { request, level, baseSave, rawSaveSnapshot } = params;

  const rawFighter = request.build?.fighter ?? baseSave.selectedFighter ?? 'Orange Tabby';
  const fighter = normalizeFighterName(rawFighter) as CharacterName;

  // Hydrate charms, armory, equippedEvolutions, and skillNodes if build snapshot provides extras
  const buildWeapons = request.build?.weapons ?? [];
  const mergedCharms =
    baseSave.charms && baseSave.charms.length > 0
      ? [...baseSave.charms]
      : buildWeapons.map(w => w.id);
  const armorySet = new Set<string>([...(baseSave.armory ?? []), ...mergedCharms]);

  const equippedEvolutions: Record<string, string> = { ...(baseSave.equippedEvolutions ?? {}) };
  const unlockedEvosSet = new Set<string>(baseSave.unlockedWeaponEvolutions ?? []);
  for (const bw of buildWeapons) {
    if (bw.evolutionId) {
      const normEvo = normalizeLegacyEvolutionId(bw.evolutionId);
      if (!equippedEvolutions[bw.id]) equippedEvolutions[bw.id] = normEvo;
      unlockedEvosSet.add(normEvo);
    }
  }

  const skillNodes: Record<string, string[]> = { ...(baseSave.skillNodes ?? {}) };
  if (
    (!skillNodes[fighter] || skillNodes[fighter].length === 0) &&
    request.build?.skillNodes?.length
  ) {
    skillNodes[fighter] = [...request.build.skillNodes];
  }

  const save: AdventureSave = {
    ...baseSave,
    selectedFighter: fighter,
    armory: [...armorySet],
    charms: mergedCharms,
    equippedEvolutions,
    unlockedWeaponEvolutions: [...unlockedEvosSet],
    skillNodes,
    ...(request.build?.upgrades && Object.keys(baseSave.upgrades ?? {}).length === 0
      ? { upgrades: { ...baseSave.upgrades, ...request.build.upgrades } }
      : {}),
  };

  const isSummit =
    request.mode === 'summit' ||
    level.id.startsWith('spire-') ||
    Boolean(request.recordedMeta?.spireWeaponLevels) ||
    Boolean(request.recordedMeta?.floor);

  const weaponLevels: Record<string, number> = {};
  for (const bw of buildWeapons) {
    if (bw.id && Number.isFinite(bw.level)) {
      weaponLevels[bw.id] = Math.max(1, Math.min(5, Math.round(bw.level)));
    }
  }
  if (request.recordedMeta?.spireWeaponLevels) {
    for (const [wid, lvl] of Object.entries(request.recordedMeta.spireWeaponLevels)) {
      if (Number.isFinite(lvl)) {
        weaponLevels[wid] = Math.max(1, Math.min(5, Math.round(lvl)));
      }
    }
  }
  for (const cid of save.charms) {
    if (weaponLevels[cid] === undefined) weaponLevels[cid] = 1;
  }

  const scalingPassive = resolveScalingPassiveId(request, save, rawSaveSnapshot, fighter);

  if (isSummit) {
    return {
      save,
      mode: 'summit',
      weaponLevels,
      scalingPassive,
      features: new Set(SPIRE_FIGHT_FEATURES),
      overrides: {
        uncappedCharms: true,
        weaponBuilds: buildSpireWeaponBuilds({ weaponLevels }),
        ...(scalingPassive ? { scalingPassive } : {}),
      },
    };
  }

  return {
    save,
    mode: 'adventure',
    weaponLevels,
    scalingPassive,
    ...(scalingPassive ? { overrides: { scalingPassive } } : {}),
  };
};

// ─── Main Export: analyzeMatchForDirector ────────────────────────────────────

/**
 * Deterministically replay a TrioEvo fight (Adventure or Starfall Summit), run
 * counterfactual "Stockfish" analysis across all legal Sets on every player move,
 * and produce the complete `MatchAnalysisDossier` for Gemini scripting and Remotion.
 */
export function analyzeMatchForDirector(request: DirectorRenderRequest): MatchAnalysisDossier {
  const bundleInput: SocialReplayBundleInput = {
    mode: request.mode,
    build: request.build ?? null,
    wardrobe: request.wardrobe ?? null,
    replayBundle: request.replayBundle,
  };
  const parsed = parseSocialReplayBundle(bundleInput);
  if (!parsed) {
    throw new Error('Invalid DirectorRenderRequest: missing or unparseable replayBundle');
  }

  const { recording, level, save: baseSave, rawSaveSnapshot, frozenWardrobe } = parsed;
  const hydrated = hydrateSaveAndOverrides({ request, level, baseSave, rawSaveSnapshot });
  const { save, mode, weaponLevels, scalingPassive, features, overrides } = hydrated;

  const wardrobe: WardrobeLoadout = request.wardrobe
    ? normalizeLoadout(request.wardrobe)
    : (frozenWardrobe ?? createEmptyLoadout());

  const relief = mode === 'adventure' ? resolveRunReliefOptions(level, save) : undefined;
  let state = createRun(level, save, {
    seed: recording.seed,
    ...(features ? { features } : {}),
    ...(overrides ? { overrides } : {}),
    ...(relief ? { relief } : {}),
  });

  // ── 1. Replay every recorded action and capture raw player moves ───────────
  const rawMoves: RawCapturedMove[] = [];
  let manualMatchActions = 0;
  let hintActions = 0;
  let pendingReplaceMove: RawCapturedMove | null = null;
  let lastMoveAtMs = 0;

  for (const entry of (recording as FightRecording).actions) {
    if (!entry || typeof entry !== 'object') continue;

    if ('type' in entry && entry.type === 'TICK') {
      const ticks = Math.max(0, Math.min(2000, Math.round(Number(entry.n) || 0)));
      const tickMs = Math.max(0, Math.min(60_000, Number(entry.ms) || 0));
      for (let i = 0; i < ticks; i++) {
        state = runReducer(state, { type: 'TICK', ms: tickMs });
      }
      continue;
    }

    if (!('a' in entry)) continue;

    const stateBefore = state;
    const prevLogLen = stateBefore.log.length;
    const prevEventSeq = stateBefore.eventSeq;
    const inflated = inflateAction(entry.a, stateBefore) as RunAction;

    if (inflated.type === 'USE_HINT') hintActions += 1;

    const stateAfter = runReducer(stateBefore, inflated);
    state = stateAfter;

    if (inflated.type === 'REPLACE' && pendingReplaceMove) {
      pendingReplaceMove.boardAfter = [...stateAfter.board];
      if (stateAfter.replacing.length === 0) pendingReplaceMove = null;
    }

    if (inflated.type === 'MATCH' || inflated.type === 'GRACE_SAVE') {
      manualMatchActions += 1;
      const moveIndex = rawMoves.length;
      const setNumber = moveIndex + 1;
      const atMs = Math.max(Number(entry.at) || 0, stateBefore.elapsedMs);
      const rawCards = inflated.cards.slice(0, 3);

      const chosenSlots: number[] = [];
      const chosenCards: Card[] = [];
      for (let k = 0; k < rawCards.length; k++) {
        const c = rawCards[k];
        if (!c) continue;
        const idx = stateBefore.board.findIndex(b => b.id === c.id);
        if (idx >= 0) {
          chosenSlots.push(idx);
          chosenCards.push(stateBefore.board[idx]);
        } else {
          chosenSlots.push(Math.min(k, Math.max(0, stateBefore.board.length - 1)));
          chosenCards.push(c);
        }
      }

      const moveGapMs = Math.max(250, atMs - lastMoveAtMs);
      lastMoveAtMs = atMs;

      let pickOffsetsMs: number[];
      let spotTimeMs: number;
      if (Array.isArray(entry.picks) && entry.picks.length >= 2) {
        pickOffsetsMs = entry.picks.map(v => Math.max(0, Math.round(Number(v) || 0)));
        spotTimeMs = Math.max(
          100,
          pickOffsetsMs[pickOffsetsMs.length - 1] - pickOffsetsMs[0],
        );
      } else {
        const step = Math.max(120, Math.min(360, Math.round(moveGapMs * 0.2)));
        pickOffsetsMs = [0, step, step * 2];
        spotTimeMs = moveGapMs;
      }

      const events = attachEventCards(
        stateAfter.events.filter(ev => ev.id > prevEventSeq),
        stateBefore.board,
      );
      const newLogs = stateAfter.log.slice(prevLogLen);
      const setLog = newLogs.find(l => l.kind === 'set') ?? newLogs[0];
      const rawDamage = Math.max(0, stateAfter.totalDamage - stateBefore.totalDamage);
      const isValidSet =
        chosenCards.length === 3 &&
        isValidCombination(chosenCards, stateBefore.attributes).isValid;

      const isPerfectParry =
        stateAfter.perfectParriesLanded > stateBefore.perfectParriesLanded ||
        events.some(ev => ev.type === 'perfect_parry') ||
        newLogs.some(l => l.lines.some((ln: FightLogLine) => ln.type === 'perfect_parry'));
      const isParry =
        isPerfectParry ||
        stateAfter.parriesLanded > stateBefore.parriesLanded ||
        events.some(ev => ev.type === 'parry') ||
        newLogs.some(l => l.lines.some((ln: FightLogLine) => ln.type === 'parry'));

      const triggeredEvolutions = extractTriggeredEvolutions(
        stateBefore,
        stateAfter,
        events,
        newLogs,
      );

      const captured: RawCapturedMove = {
        moveIndex,
        setNumber,
        atMs,
        actionType: inflated.type,
        hinted: inflated.type === 'MATCH' ? Boolean(inflated.hinted) : false,
        stateBefore,
        stateAfter,
        boardBefore: [...stateBefore.board],
        boardAfter: [...stateAfter.board],
        chosenSlots,
        chosenCards,
        connections: [...stateBefore.connections],
        slotBonus: stateBefore.slotBonus
          ? [...stateBefore.slotBonus]
          : Array(stateBefore.board.length).fill(0),
        pickOffsetsMs,
        spotTimeMs,
        events,
        setLog,
        rawDamage,
        isValidSet,
        isParry,
        isPerfectParry,
        triggeredEvolutions,
      };

      rawMoves.push(captured);
      pendingReplaceMove = stateAfter.replacing.length > 0 ? captured : null;
    }
  }

  const finalState = state;
  const recordedMeta: DirectorRecordedMeta | null = request.recordedMeta ?? null;

  // ── 2. Headline Scale Factor & Authentic Official Stats ────────────────────
  const replayedTotalDamage = Math.max(0, finalState.totalDamage);
  const recordedTotalDamage =
    request.stats?.totalDamage && Number.isFinite(request.stats.totalDamage)
      ? Math.max(0, request.stats.totalDamage)
      : 0;

  let headlineScaleFactor = 1;
  if (recordedTotalDamage > 0 && replayedTotalDamage > 0) {
    const ratio = recordedTotalDamage / replayedTotalDamage;
    if (ratio >= 1.05) {
      headlineScaleFactor = ratio;
    }
  }

  const scaleDmg = (n: number): number =>
    headlineScaleFactor === 1 ? Math.round(n) : Math.round(n * headlineScaleFactor);

  const won =
    request.won ??
    request.stats?.victory ??
    (finalState.status === 'won');
  const stars =
    request.stars ??
    request.stats?.stars ??
    (won ? 3 : 0);
  const clearMs = Math.max(
    1000,
    Math.round(request.stats?.clearMs ?? finalState.elapsedMs),
  );
  const totalDamage =
    headlineScaleFactor > 1
      ? Math.round(recordedTotalDamage)
      : Math.round(Math.max(replayedTotalDamage, recordedTotalDamage));
  const totalSets = Math.max(
    finalState.matches,
    Math.round(request.stats?.matches ?? 0),
  );
  const mistakes =
    request.stats?.mistakes !== undefined
      ? Math.max(0, Math.round(request.stats.mistakes))
      : finalState.mistakes;
  const parries = Math.max(finalState.parriesLanded, recordedMeta?.parries ?? 0);
  const perfectParries = Math.max(
    finalState.perfectParriesLanded,
    recordedMeta?.perfectParries ?? 0,
  );
  const evolutionsTriggered = Math.max(
    finalState.evolutionsTriggered,
    recordedMeta?.evolutionsTriggered ?? 0,
  );

  // ── 3. Counterfactual "Stockfish" Move Analysis ────────────────────────────
  const maxCandidatesPerMove =
    rawMoves.length <= 20 ? 16 : rawMoves.length <= 40 ? 10 : 6;

  const isSingleWave = level.foes.length <= 1;
  let runningScaledWaveDmg = 0;
  let lastWave = rawMoves[0]?.stateBefore.wave ?? 0;

  const analyzedMoves: AnalyzedMove[] = [];
  const validMoveSet = new Set<number>();

  let peakMoveIndex = rawMoves.length > 0 ? 0 : -1;
  let peakMoveDamage = -1;
  const clincherMoveIndex = rawMoves.length > 0 ? rawMoves.length - 1 : -1;

  for (let i = 0; i < rawMoves.length; i++) {
    const rm = rawMoves[i];
    if (rm.isValidSet) validMoveSet.add(rm.moveIndex);

    const isLastMove = i === rawMoves.length - 1;
    const isClincher = isLastMove && (won || rm.stateAfter.foeHp <= 0);

    const sf = evaluateMoveCounterfactuals({
      stateBefore: rm.stateBefore,
      chosenCards: rm.chosenCards,
      chosenSlots: rm.chosenSlots,
      actualRawDamage: rm.rawDamage,
      actionType: rm.actionType,
      hinted: rm.hinted,
      maxCandidates: maxCandidatesPerMove,
    });

    const chosenDamage = scaleDmg(rm.rawDamage);
    const bestLegalDamage = Math.max(chosenDamage, scaleDmg(sf.bestLegalDamageRaw));
    const medianLegalDamage = scaleDmg(sf.medianLegalDamageRaw);
    const bestAlternativeDamage =
      sf.bestAlternativeDamageRaw !== undefined
        ? scaleDmg(sf.bestAlternativeDamageRaw)
        : undefined;

    if (chosenDamage > peakMoveDamage) {
      peakMoveDamage = chosenDamage;
      peakMoveIndex = rm.moveIndex;
    }

    const simplifiedAttrs: AttributeName[] = [];
    if (rm.stateBefore.simplified) {
      simplifiedAttrs.push(rm.stateBefore.simplified.attribute);
      if (rm.stateBefore.simplified.also) {
        simplifiedAttrs.push(rm.stateBefore.simplified.also.attribute);
      }
    }

    const traitChecks = computeTraitChecks(rm.chosenCards, rm.stateBefore.attributes);
    const differentTraitCount = countDifferentAttributes(
      rm.chosenCards,
      rm.stateBefore.attributes,
    );
    const isRainbow =
      Boolean(rm.setLog?.set?.rainbow) ||
      isRainbowMatch(rm.chosenCards, rm.stateBefore.attributes, simplifiedAttrs);
    const surgeMultiplier = round2(rm.setLog?.set?.surgeMultiplier ?? 1);
    const comboCount = rm.setLog?.set?.combo ?? rm.stateAfter.combo;
    const triggeredWeapons = extractTriggeredWeapons(
      rm.events,
      rm.setLog,
      rm.stateAfter.weapons,
    );
    const echoCount = rm.events.filter(ev => ev.type === 'echo' || ev.type === 'scoop').length;

    const cascadeBeats = buildCascadeBeats({
      events: rm.events,
      setLog: rm.setLog,
      chosenSlots: rm.chosenSlots,
      weapons: rm.stateAfter.weapons,
      scaleFactor: headlineScaleFactor,
      isFinishingBlow: isClincher && won,
      isParry: rm.isParry,
      isPerfectParry: rm.isPerfectParry,
      triggeredEvolutions: rm.triggeredEvolutions,
    });
    const cascadeDepth = Math.max(1, cascadeBeats.length);

    const equationSteps = buildEquationSteps({
      actionType: rm.actionType,
      setLog: rm.setLog,
      rawDamage: rm.rawDamage,
      scaledDamage: chosenDamage,
      scaleFactor: headlineScaleFactor,
      isRainbow,
      isParry: rm.isParry,
      isPerfectParry: rm.isPerfectParry,
      echoCount,
      isFinishingBlow: isClincher && won,
    });

    // Authentic foe HP progression (respecting headlineScaleFactor for historical replays)
    const foeMaxHp = Math.max(1, Math.round(rm.stateBefore.foeMaxHp));
    let foeHpBefore: number;
    let foeHpAfter: number;
    if (headlineScaleFactor === 1) {
      foeHpBefore = Math.max(0, Math.round(rm.stateBefore.foeHp));
      foeHpAfter = Math.max(0, Math.round(rm.stateAfter.foeHp));
    } else {
      if (rm.stateBefore.wave !== lastWave) {
        runningScaledWaveDmg = 0;
        lastWave = rm.stateBefore.wave;
      }
      foeHpBefore = Math.max(0, Math.round(foeMaxHp - runningScaledWaveDmg));
      runningScaledWaveDmg += chosenDamage;
      foeHpAfter =
        isLastMove && won && isSingleWave
          ? 0
          : Math.max(0, Math.round(foeMaxHp - runningScaledWaveDmg));
    }

    const heartsBefore = rm.stateBefore.hearts ?? rm.stateBefore.maxHearts ?? 3;
    const maxHearts = rm.stateBefore.maxHearts ?? Math.max(heartsBefore, 1);

    // Move classification
    const isLowHeartClutch =
      heartsBefore <= 1 &&
      (rm.isParry ||
        rm.actionType === 'GRACE_SAVE' ||
        rm.events.some(
          ev =>
            ev.type === 'heal' ||
            ev.type === 'nine_lives' ||
            ev.type === 'shield_blocked',
        ));
    const isRainbowCascadeBrilliant =
      isRainbow &&
      (rm.triggeredEvolutions.length > 0 || rm.isParry) &&
      sf.damageRatioVsMedian >= 1.25;

    let rating: MoveRating;
    let ratingTag: string;
    if (isClincher) {
      rating = 'clincher';
      ratingTag = 'K.O. CLINCHER';
    } else if (
      (sf.rankAmongLegalSets === 1 && sf.damageRatioVsMedian >= 1.6) ||
      isRainbowCascadeBrilliant
    ) {
      rating = 'brilliant';
      ratingTag = rm.isPerfectParry ? '!! BRILLIANT PARRY' : '!! BRILLIANT';
    } else if (rm.isPerfectParry || isLowHeartClutch) {
      rating = 'clutch';
      ratingTag = rm.isPerfectParry ? '★ PERFECT PARRY' : '★ CLUTCH';
    } else if (
      (sf.rankAmongLegalSets <= 2 && sf.damageRatioVsMedian >= 1.2) ||
      (rm.triggeredEvolutions.length > 0 && sf.damageRatioVsMedian >= 1.05) ||
      (isRainbow && sf.damageRatioVsMedian >= 1.15) ||
      (surgeMultiplier > 1 && sf.damageRatioVsMedian >= 1.1)
    ) {
      rating = 'great';
      ratingTag = '! GREAT';
    } else {
      rating = 'solid';
      ratingTag = 'SOLID';
    }

    const dmgShare = totalDamage > 0 ? chosenDamage / totalDamage : 0;
    const directorScore = round2(
      Math.log10(1 + chosenDamage) * 4 +
        dmgShare * 60 +
        Math.min(6, sf.damageRatioVsMedian) * 18 +
        (sf.rankAmongLegalSets === 1 ? 20 : sf.rankAmongLegalSets === 2 ? 8 : 0) +
        (rm.isPerfectParry ? 60 : rm.isParry ? 32 : 0) +
        Math.min(3, rm.triggeredEvolutions.length) * 18 +
        (isRainbow ? 14 : 0) +
        (surgeMultiplier > 1 ? 14 : 0) +
        Math.min(6, cascadeDepth) * 3.5 +
        (rm.isValidSet ? 15 : 0) +
        (isLowHeartClutch ? 15 : 0) +
        (isClincher ? 80 : 0),
    );

    analyzedMoves.push({
      moveIndex: rm.moveIndex,
      setNumber: rm.setNumber,
      atMs: rm.atMs,
      boardBefore: rm.boardBefore,
      boardAfter: rm.boardAfter,
      chosenSlots: rm.chosenSlots,
      chosenCards: rm.chosenCards,
      connections: rm.connections,
      slotBonus: rm.slotBonus,
      pickOffsetsMs: rm.pickOffsetsMs,
      spotTimeMs: rm.spotTimeMs,
      legalSetCount: sf.legalSetCount,
      chosenDamage,
      bestLegalDamage,
      medianLegalDamage,
      damageRatioVsMedian: sf.damageRatioVsMedian,
      rankAmongLegalSets: sf.rankAmongLegalSets,
      ...(sf.bestAlternativeSlots ? { bestAlternativeSlots: sf.bestAlternativeSlots } : {}),
      ...(bestAlternativeDamage !== undefined ? { bestAlternativeDamage } : {}),
      rating,
      ratingTag,
      traitChecks,
      differentTraitCount,
      isRainbow,
      isParry: rm.isParry,
      isPerfectParry: rm.isPerfectParry,
      surgeMultiplier,
      comboCount,
      triggeredEvolutions: rm.triggeredEvolutions,
      triggeredWeapons,
      cascadeDepth,
      cascadeBeats,
      equationSteps,
      foeHpBefore,
      foeHpAfter,
      foeMaxHp,
      heartsBefore,
      maxHearts,
      directorScore,
    });
  }

  // Deterministic run-local ID canonicalizer: removes process-wide counter suffixes (`-a64`)
  // so repeat analyses produce bit-identical JSON while preserving cross-move card identity.
  const stableCardIds = new Map<string, string>();
  let nextStableCardIdx = 0;
  const stableCardId = (rawId: string): string => {
    let mapped = stableCardIds.get(rawId);
    if (!mapped) {
      mapped = `c${nextStableCardIdx++}`;
      stableCardIds.set(rawId, mapped);
    }
    return mapped;
  };
  const normalizeCard = (c: Card): Card => ({
    ...c,
    id: stableCardId(c.id),
    ...(c.twinOf ? { twinOf: stableCardId(c.twinOf) } : {}),
    ...(c.shackle ? { shackle: stableCardId(c.shackle) } : {}),
    ...(c.decoyOf ? { decoyOf: stableCardId(c.decoyOf) } : {}),
  });
  const stableConnIds = new Map<string, string>();
  let nextStableConnIdx = 0;
  const normalizeConnection = (conn: BoardConnection): BoardConnection => {
    let mapped = stableConnIds.get(conn.id);
    if (!mapped) {
      mapped = `link-${nextStableConnIdx++}`;
      stableConnIds.set(conn.id, mapped);
    }
    return { ...conn, id: mapped };
  };

  // Boost peak move score slightly so it always anchors signature highlights
  if (peakMoveIndex >= 0 && analyzedMoves[peakMoveIndex]) {
    analyzedMoves[peakMoveIndex].directorScore = round2(
      analyzedMoves[peakMoveIndex].directorScore + 70,
    );
  }

  for (const move of analyzedMoves) {
    move.boardBefore = move.boardBefore.map(normalizeCard);
    move.boardAfter = move.boardAfter.map(normalizeCard);
    move.chosenCards = move.chosenCards.map(normalizeCard);
    move.connections = move.connections.map(normalizeConnection);
  }

  // ── 4. DamageStory Curves & Inflection Point ───────────────────────────────
  const damageStory = buildDamageStory(finalState);
  const damageSeries: DamageSourceChartSeries[] = damageStory.sources.map(src => ({
    id: src.id,
    name: src.name,
    kind: src.kind,
    ...(src.weaponId ? { weaponId: src.weaponId } : {}),
    icon: src.icon,
    color: src.color,
    totalDamage: scaleDmg(src.totalDamage),
    sharePct: round1(src.share * 100),
    hits: src.hits,
    biggestHit: scaleDmg(src.biggestHit),
  }));

  const damageCurve: DamageCurvePoint[] = damageStory.points.map((pt, idx) => {
    const bySource: Record<string, number> = {};
    for (const src of damageStory.chartSources) {
      const val = src.cumulative[idx] ?? 0;
      if (val > 0) bySource[src.id] = scaleDmg(val);
    }
    return {
      tMs: pt.tMs,
      label: pt.label,
      totalCumulative: scaleDmg(pt.totalCumulative),
      stepDamage: scaleDmg(pt.stepDamage),
      bySource,
    };
  });

  const inflectionPoint = findInflectionPoint(analyzedMoves, totalDamage);
  const signatureMoves = selectSignatureMoves({
    moves: analyzedMoves,
    validMoveSet,
    peakMoveIndex,
    clincherMoveIndex,
    inflectionMoveIndex: inflectionPoint?.moveIndex ?? null,
  });

  // ── 5. Build & Synergy Engine Blueprint ────────────────────────────────────
  const fighter = finalState.fighter;
  const fighterDef = getFighter(fighter);
  const fighterPassiveName = fighterDef.passives
    .map(pid => PASSIVES[pid].name)
    .join(' & ');
  const fighterPassivePlain = fighterDef.passives
    .map(pid => describePassive(pid))
    .join(' ');

  const spDef = getScalingPassive(scalingPassive ?? finalState.scalingPassive);
  const heldWeaponIds = finalState.weapons.map(w => w.id);
  const equippedEvoDefs: Record<string, WeaponEvolutionDef | undefined> = {};

  const weapons: BuildWeaponSummary[] = finalState.weapons.map(w => {
    const levelVal =
      finalState.weaponBuilds[w.id]?.level ??
      weaponLevels[w.id] ??
      w.level ??
      1;
    const rawEvoId =
      finalState.equippedEvolutions[w.id] ??
      request.build?.weapons.find(bw => bw.id === w.id)?.evolutionId;
    const evoDef = rawEvoId
      ? getWeaponEvolution(normalizeLegacyEvolutionId(rawEvoId))
      : resolvedEquippedEvolution(
          w.id,
          finalState.equippedEvolutions,
          finalState.unlockedWeaponEvolutions,
        );
    equippedEvoDefs[w.id] = evoDef;

    // Aggregate weapon + weapon's own evolution damage from DamageStory
    let rawWeaponDmg = 0;
    let weaponHits = 0;
    for (const src of damageStory.sources) {
      if (src.weaponId === w.id) {
        rawWeaponDmg += src.totalDamage;
        weaponHits += src.hits;
      }
    }

    const guide = weaponGuide(w.id);
    const plainSummary =
      guide.tip || w.shortDescription || w.description || `${w.name} powers up your matches.`;
    const synergyTags = [
      ...new Set<string>([
        ...weaponSynergyAttrs(w.id, heldWeaponIds),
        ...(evoDef ? evolutionSynergyAttrs(evoDef) : []),
      ]),
    ];

    return {
      id: w.id,
      name: w.name,
      icon: (w.icon as IconName | undefined) ?? 'lorc/crossed-swords',
      level: levelVal,
      plainSummary,
      ...(evoDef
        ? {
            evolutionId: evoDef.id,
            evolutionName: evoDef.name,
            evolutionSummary: evoDef.tagline,
          }
        : {}),
      totalDamage: scaleDmg(rawWeaponDmg),
      damageSharePct:
        damageStory.totalDamage > 0
          ? round1((rawWeaponDmg / damageStory.totalDamage) * 100)
          : 0,
      hits: weaponHits,
      synergyTags,
    };
  });

  const synergyBridges = buildSynergyBridges(weapons, equippedEvoDefs, heldWeaponIds);
  const { buildArchetypeTitle, buildThesis } = synthesizeBuildThesis({
    fighter,
    fighterPassiveName,
    scalingPassiveName: spDef?.name,
    weapons,
    synergyBridges,
    finalState,
    hintActions,
    evolutionsTriggered,
    parries,
    perfectParries,
  });

  // ── 6. Assemble Final Dossier ──────────────────────────────────────────────
  const lastFoeDef = level.foes[level.foes.length - 1];
  const lastFoeDisplay = lastFoeDef ? foeDisplay(lastFoeDef) : null;
  const foeName =
    request.build?.foeName ?? finalState.foeName ?? lastFoeDisplay?.name ?? 'Foe';
  const foeIcon =
    (request.build?.foeIcon as IconName | undefined) ??
    finalState.foeIcon ??
    lastFoeDisplay?.icon ??
    'lorc/crossed-swords';
  const foeTier = clampFoeTier(finalState.foe?.tier ?? lastFoeDisplay?.tier);
  const foeMaxHp = Math.max(
    1,
    Math.round(finalState.foeMaxHp || lastFoeDef?.hp || totalDamage || 1),
  );

  const biggestHit =
    headlineScaleFactor > 1 &&
    request.stats?.biggestHit &&
    Number.isFinite(request.stats.biggestHit) &&
    request.stats.biggestHit > 0
      ? Math.round(request.stats.biggestHit)
      : Math.max(
          Math.round(finalState.biggestHit),
          Math.round(request.stats?.biggestHit ?? 0),
          peakMoveDamage > 0 ? peakMoveDamage : 0,
        );

  const dpm =
    request.stats?.dpm && Number.isFinite(request.stats.dpm) && request.stats.dpm > 0
      ? Math.round(request.stats.dpm)
      : Math.round(totalDamage / Math.max(0.01, clearMs / 60_000));

  const maxHearts = finalState.maxHearts ?? finalState.hearts ?? 3;
  const endingHearts = finalState.hearts ?? maxHearts;

  return {
    replayId: request.replayId?.trim() || 'LOCAL',
    displayName: request.displayName?.trim() || 'Trail Critter',
    mode,
    levelId: request.build?.levelId || level.id,
    levelName: request.build?.levelName || level.name,
    biomeId: (level.biome || 'meadow') as BiomeId,
    fighter,
    fighterPassiveName,
    fighterPassivePlain,
    ...(spDef
      ? {
          scalingPassiveName: spDef.name,
          scalingPassivePlain: spDef.tagline,
        }
      : {}),
    wardrobe,
    foeName,
    foeIcon,
    foeTier,
    foeMaxHp,
    won,
    stars,
    clearMs,
    totalDamage,
    biggestHit,
    dpm,
    totalSets,
    manualMatchActions,
    hintActions,
    mistakes,
    parries,
    perfectParries,
    evolutionsTriggered,
    maxHearts,
    endingHearts,
    headlineScaleFactor: headlineScaleFactor === 1 ? 1 : round2(headlineScaleFactor),
    recordedMeta,
    weapons,
    synergyBridges,
    buildArchetypeTitle,
    buildThesis,
    signatureMoves,
    peakMoveIndex,
    clincherMoveIndex,
    inflectionPoint,
    damageSeries,
    damageCurve,
  };
}
