/** Fight events -> timed `Script` obeying `FX_BUDGET` and locked to `fightAudio.ts`. */
import { CHAIN_LEAD, IMPACT_MS, isSetHit, isSour, takesChainSlot, type TimedEvent } from '@/audio/fightAudio';
import { bigHitTier } from '@/utils/bigNumber';
import { BLAST_POP, blastPopDelayMs, FIRE_WAVE, fireWaveDelayMs, STAGGER } from '@/utils/motion';
import { WEAPON_EVOLUTIONS, getWeaponEvolution } from '../data/evolutions';
import { ownerOfEvent } from '../data/weaponGuide';
import type { RunEvent } from '../types';
import { bigHitCalloutPrefix, EVENT_FX } from './catalog';
import type { AnchorName, Beat, BeatSource, HitTier, Script, Segment } from './types';

export const HIT_TIERS = { big: 10, huge: 25, mega: 50 } as const;
export const hitTier = (amount: number): HitTier => (amount >= HIT_TIERS.mega ? 3 : amount >= HIT_TIERS.huge ? 2 : amount >= HIT_TIERS.big ? 1 : 0);
export const CARD_FLIP_MIDPOINT_MS = 110;

export const FX_BUDGET = {
  maxBoardSettleMs: 450, maxCascadeMs: 650,
  ghostBreakMs: { shatter: 160, vaporise: 160, throw: 240, flip: 220 }, ghostSlackMs: 20,
} as const;

export const FX_TIMING = { gridMs: 62.5, flightMs: IMPACT_MS, strikeMs: 80, settleMs: 60, lingerMs: 850, maxSteps: 14 } as const;
export const flightFor = (gridMs: number): number => Math.max(1, Math.round(FX_TIMING.flightMs / gridMs)) * gridMs;
export const strideFor = (steps: number): number => (steps <= 3 ? 2 : steps <= 7 ? 1.5 : 1);

export interface ScriptContext {
  weapons: readonly { id: string; name: string }[]; gridMs?: number; reduced?: boolean; skipCutIn?: boolean;
  bannerOnlyEvolutions?: ReadonlySet<string>; bannerOnlyRecipes?: ReadonlySet<string>;
  forceBanner?: boolean; isFinishingBlow?: boolean; turnDamage?: number;
}

export const evolutionIdOfEvent = (e: RunEvent): string | null => {
  const base = e.source?.split('#')[0];
  if (base?.startsWith('evo:') && getWeaponEvolution(base.slice(4))) return base.slice(4);
  return e.text ? (WEAPON_EVOLUTIONS.find(d => d.id === e.text || d.name === e.text)?.id ?? null) : null;
};
export const recipeIdOfEvent = evolutionIdOfEvent;

export const sourceOfEvent = (e: RunEvent, ctx: ScriptContext): BeatSource | null => {
  const wName = (id: string) => ctx.weapons.find(w => w.id === id)?.name ?? id;
  const base = e.source?.split('#')[0];
  if (base) {
    if (base.startsWith('node:')) { const id = base.slice(5); return { ref: `node:${id}`, name: id, anchor: 'fighter' }; }
    if (base.startsWith('weapon:')) { const id = base.slice(7); return { ref: `weapon:${id}`, name: wName(id), anchor: `weapon:${id}` }; }
    if (base.startsWith('evo:')) { const id = base.slice(4), def = getWeaponEvolution(id); return { ref: `evo:${id}`, name: def?.name ?? id, anchor: def ? `weapon:${def.weaponId}` : 'fighter' }; }
    const held = /^w(\d+):(.*)$/.exec(base);
    if (held) { const w = ctx.weapons[Number(held[1])], id = w?.id ?? held[2]; return { ref: `weapon:${id}`, name: w?.name ?? id, anchor: `weapon:${id}` }; }
  }
  if (e.type === 'evolution_start' || e.type === 'evolution_end') {
    const evoId = evolutionIdOfEvent(e), def = evoId ? getWeaponEvolution(evoId) : undefined;
    if (def) return { ref: `evo:${def.id}`, name: def.name, anchor: `weapon:${def.weaponId}` };
  }
  const owner = ownerOfEvent(e.type, e.text, ctx.weapons.map(w => w.id));
  return owner ? { ref: `weapon:${owner}`, name: wName(owner), anchor: `weapon:${owner}` } : null;
};

const isContribution = (e: RunEvent): boolean => e.type !== 'rule' || ((e.amount ?? 0) > 0 && Number.isFinite(e.amount) && !e.slots && !(e.text ?? '').includes('×'));
const isLead = (e: RunEvent): boolean => !e.text && (e.type === 'hit' || e.type === 'rainbow' || e.type === 'surge_hit');
const followUpContributionLabel = (label: string): string => {
  const withPrefix = label.replace(/\s+(\d[\d.,KMB]*)\s+DMG$/i, ' +$1');
  return withPrefix !== label ? withPrefix : label.replace(/^(\d[\d.,KMB]*)\s+DMG$/i, '+$1');
};

const beatsOf = (events: RunEvent[], ctx: ScriptContext, leadTotalDamage?: number, batchHasLead = false): Segment => {
  const held = ctx.weapons.map(w => w.id), setHit = events.some(isSetHit);
  const grid = typeof ctx.gridMs === 'number' && ctx.gridMs >= 30 && ctx.gridMs <= 200 ? ctx.gridMs : FX_TIMING.gridMs;
  const flight = flightFor(grid), lead = events.find(isLead), setSlots = lead?.slots ?? [];
  const dealt = new Set(events.filter(e => e.type === 'hit' && e.text).map(e => `${e.source ?? ''}|${e.text}`));
  const maxSlotCap = (setHit ? CHAIN_LEAD : 0) + FX_TIMING.maxSteps;
  let slot = setHit ? CHAIN_LEAD : 0, taken = 0;

  const planned = events.map(e => {
    const takes = takesChainSlot(e, held, setHit), index = taken, slotIdx = e === lead ? 0 : Math.min(slot, maxSlotCap);
    if (takes) { slot += 1; taken += 1; }
    const row = EVENT_FX[e.type], sour = isSour(e), echoes = e.type === 'rule' && dealt.has(`${e.source ?? ''}|${e.text}`);
    return { e, index, slotIdx, row, sour, echoes, flies: !!row?.orb && !sour && isContribution(e) && !echoes, quiet: !!ctx.reduced || (takes && index >= FX_TIMING.maxSteps) };
  });

  const hasFlipReveal = !ctx.reduced && planned.some(p => !p.quiet && p.row?.board === 'flip' && p.e.cards?.some(Boolean));
  const flipSettleAtCap = Math.max(0, FX_BUDGET.maxBoardSettleMs - FX_BUDGET.ghostBreakMs.flip - FX_BUDGET.ghostSlackMs);
  const flipCascadeAtCap = Math.max(0, FX_BUDGET.maxCascadeMs - FX_TIMING.settleMs - CARD_FLIP_MIDPOINT_MS);
  const flipAtCap = Math.min(flipSettleAtCap, flipCascadeAtCap);
  const burstMaxSpread = hasFlipReveal ? BLAST_POP.flipMaxSpreadMs : BLAST_POP.maxSpreadMs;
  const fireMaxSpread = hasFlipReveal ? FIRE_WAVE.flipMaxSpreadMs : FIRE_WAVE.maxSpreadMs;
  const isFireWaveBeat = (p: (typeof planned)[number]): boolean =>
    p.row?.board === 'flame' || (p.e.type === 'hit' && p.e.text === 'Burn');
  const slotDelaysFor = (p: (typeof planned)[number]): number[] | undefined => {
    if (ctx.reduced || p.quiet) return undefined;
    const count = p.e.slots?.length ?? 0;
    if (count <= 1) return undefined;
    if (p.row?.board === 'burst') {
      return Array.from({ length: count }, (_, i) => blastPopDelayMs(i, count, burstMaxSpread));
    }
    if (isFireWaveBeat(p)) {
      return Array.from({ length: count }, (_, i) => fireWaveDelayMs(i, count, fireMaxSpread));
    }
    return undefined;
  };

  let maxStepMs = ctx.reduced ? grid : strideFor(taken) * grid;
  if (!ctx.reduced) {
    for (const p of planned) {
      if (!p.row || p.slotIdx <= 0) continue;
      const delays = slotDelaysFor(p);
      const spreadMs = delays ? delays[delays.length - 1] : 0;
      const dur = p.row.board === 'flip' ? CARD_FLIP_MIDPOINT_MS : p.flies ? flight : Math.max(FX_TIMING.strikeMs, spreadMs + FX_TIMING.strikeMs);
      if (!p.row.ambient && !p.e.clock) maxStepMs = Math.min(maxStepMs, Math.max(0, (FX_BUDGET.maxCascadeMs - FX_TIMING.settleMs - dur) / p.slotIdx));
      if (!p.quiet && p.e !== lead && p.e.cards?.some(Boolean)) {
        if (p.row.board === 'flip') {
          maxStepMs = Math.min(maxStepMs, flipAtCap / p.slotIdx);
        } else {
          const breakMs = p.row.board === 'beam' ? FX_BUDGET.ghostBreakMs.vaporise : FX_BUDGET.ghostBreakMs.shatter;
          const settleCap = hasFlipReveal ? Math.min(FX_BUDGET.maxBoardSettleMs - FX_BUDGET.ghostSlackMs, flipAtCap) : FX_BUDGET.maxBoardSettleMs - FX_BUDGET.ghostSlackMs;
          maxStepMs = Math.min(maxStepMs, Math.max(0, (settleCap - breakMs - spreadMs) / p.slotIdx));
        }
      }
    }
  }
  const stride = ctx.reduced ? 1 : Math.floor((maxStepMs / grid) * 64) / 64, step = stride * grid;
  const lanes = new Map<string, number>(), namedSources = new Set<string>(), beats: Beat[] = [], timedEvents: TimedEvent[] = [];
  let leadEndMs = 0, lastDestructEndMs = 0;

  for (const p of planned) {
    const { e, index, slotIdx, row, sour, echoes, flies, quiet } = p;
    if (!row) { timedEvents.push(e); continue; }
    const slotAt = ctx.reduced || e === lead ? 0 : slotIdx * step, isFlipReveal = row.board === 'flip';
    const at = isFlipReveal && !ctx.reduced
      ? Math.min(flipAtCap, Math.max(slotAt, lastDestructEndMs > 0 ? lastDestructEndMs + 20 : leadEndMs > 0 ? leadEndMs + 30 : 0))
      : slotAt;
    const slots = e.slots ?? [], slotDelays = slotDelaysFor(p), spreadMs = slotDelays ? slotDelays[slotDelays.length - 1] : 0;
    const damage = row.damage ? Math.max(0, e.amount ?? 0) : 0, isLeadBeat = e === lead;
    const displayDamage = isLeadBeat && leadTotalDamage !== undefined && leadTotalDamage > 0 ? leadTotalDamage : damage;
    const tier = hitTier(displayDamage), bigTier = bigHitTier(displayDamage);
    const rawText = echoes ? null : (row.label?.(isLeadBeat && displayDamage !== damage ? { ...e, amount: displayDamage } : e) ?? null);
    const text = rawText && !isLeadBeat && batchHasLead && row.damage && damage > 0 ? followUpContributionLabel(rawText) : rawText;
    const prefix = text ? bigHitCalloutPrefix(displayDamage) : null, label = text && prefix ? `${prefix} ${text}` : text;
    const laneKey = quiet
      ? (isLeadBeat ? 'quiet-lead' : 'quiet')
      : flies && row.to ? row.to : slots.length ? `slot:${slots[0]}` : row.from ?? 'board';
    const lane = lanes.get(laneKey) ?? 0;
    if (label) lanes.set(laneKey, lane + 1);

    const land = ctx.reduced ? 0 : at + (isFlipReveal ? CARD_FLIP_MIDPOINT_MS : flies ? flight : Math.max(FX_TIMING.strikeMs, spreadMs + FX_TIMING.strikeMs));
    const onBoard = !!row.board && (slots.length > 0 || (!!row.from && row.from !== 'set')) && row.to !== 'board';
    const cue = ctx.reduced ? 0 : isFlipReveal || (flies && (isLeadBeat || !onBoard)) ? land : at;
    if (!ctx.reduced) {
      if (isLeadBeat) leadEndMs = Math.max(leadEndMs, land);
      if (row.board === 'burst' || row.board === 'beam' || row.board === 'zap' || row.board === 'flame' || (e.type === 'hit' && e.text === 'Burn')) {
        lastDestructEndMs = Math.max(lastDestructEndMs, at + spreadMs + (row.board === 'beam' ? FX_BUDGET.ghostBreakMs.vaporise : FX_BUDGET.ghostBreakMs.shatter));
      }
    }
    const source = sourceOfEvent(e, ctx), named = !!source && !namedSources.has(source.ref);
    if (source) namedSources.add(source.ref);
    const heardAfterMs = cue > slotAt ? cue - slotAt : 0;
    const timed: TimedEvent = (heardAfterMs > 0 || slotDelays)
      ? { ...e, ...(heardAfterMs > 0 ? { heardAfterMs } : {}), ...(slotDelays ? { popDelaysMs: slotDelays, popSlots: slots } : {}) }
      : e;
    timedEvents.push(timed);
    const quietExtraLife = quiet && !isLeadBeat && label ? Math.min(240, lane * STAGGER.card) : 0;
    beats.push({
      key: `e${e.id}`, event: timed, row, at, land, cue, life: land - at + spreadMs + FX_TIMING.lingerMs + tier * 250 + quietExtraLife,
      slots, ...(slotDelays ? { slotDelays } : {}), ghosts: e.cards ?? [], launch: slots.length ? slots : row.from === 'set' ? setSlots : [],
      source, named, label, lane, step: isLeadBeat ? 0 : index + 1, lead: isLeadBeat,
      tier, bigTier, damage, displayDamage, flies, sour, quiet,
      ...(ctx.isFinishingBlow && !sour && row.from !== 'foe' && row.fighter !== 'pain' ? { finishingBlow: true } : {}),
    });
  }

  const holding = beats.filter(b => !b.row.ambient && !b.event.clock);
  return { kind: 'beats', events: timedEvents, beats, total: ctx.reduced || holding.length === 0 ? 0 : Math.max(...holding.map(b => b.land)) + FX_TIMING.settleMs, stride };
};

export const scriptFor = (events: readonly RunEvent[], ctx: ScriptContext): Script => {
  const hasLead = events.some(isLead);
  const batchDmg = events.reduce((s, e) => s + (EVENT_FX[e.type]?.damage ? Math.max(0, e.amount ?? 0) : 0), 0);
  const leadTotalDamage = hasLead ? Math.round(typeof ctx.turnDamage === 'number' && Number.isFinite(ctx.turnDamage) && ctx.turnDamage > 0 ? ctx.turnDamage : batchDmg) : undefined;
  const segments: Segment[] = [];
  let chunk: RunEvent[] = [], pendingBanners: string[] = [];
  const flush = () => {
    if (pendingBanners.length) { segments.push({ kind: 'banner', recipes: pendingBanners }); pendingBanners = []; }
    if (chunk.length) { segments.push(beatsOf(chunk, ctx, leadTotalDamage, hasLead)); chunk = []; }
  };
  for (const e of events) {
    if (e.type !== 'evolution_start' || ctx.skipCutIn) { chunk.push(e); continue; }
    const id = evolutionIdOfEvent(e);
    if (ctx.forceBanner || (id !== null && (ctx.bannerOnlyEvolutions?.has(id) || ctx.bannerOnlyRecipes?.has(id)))) {
      chunk.push({ ...e, clock: true });
      if (id && !pendingBanners.includes(id)) pendingBanners.push(id);
      continue;
    }
    chunk.push(e);
    const prev = segments[segments.length - 1];
    if (chunk.length === 1 && prev?.kind === 'cutIn') { if (id && !prev.recipes.includes(id)) prev.recipes.push(id); chunk = []; continue; }
    flush();
    if (id) segments.push({ kind: 'cutIn', recipes: [id] });
  }
  flush();
  return { segments };
};

export const scriptHoldMs = (script: Script): number => script.segments.reduce((s, seg) => s + (seg.kind === 'beats' ? seg.total : 0), 0);
export const scriptDamage = (script: Script): number => script.segments.reduce((s, seg) => s + (seg.kind === 'beats' ? seg.beats.reduce((d, b) => d + b.damage, 0) : 0), 0);
export const catalogAnchors = (): AnchorName[] => {
  const out = new Set<AnchorName>();
  for (const row of Object.values(EVENT_FX)) {
    if (!row) continue;
    if (row.to) out.add(row.to);
    if (row.from && row.from !== 'set') out.add(row.from);
    row.bump?.forEach(a => out.add(a));
  }
  return [...out];
};
