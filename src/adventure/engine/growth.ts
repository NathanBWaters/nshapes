/**
 * Weapon growth in a fight: counts what each held weapon is watching for,
 * turns it into stacks, and makes the stacks real (data/weaponGrowth.ts says
 * what each weapon watches and what a stack gives).
 *
 * A stack that raises one of the weapon's own numbers rebuilds the weapon from
 * its numbers (the same `buildWeapon` that levels and tuning use), so rules,
 * chances and wording all follow. A stack that adds a standing modifier is
 * read through `mods(d)` like any other source.
 */
import type { AttributeName, Card, PlayerStats, Weapon } from '@/types';
import { getArmoryWeapon } from '../data/armory';
import { HINTED_SET_MS, WEAPON_GROWTH, growthKey, growthStatBonus, type GrowthDef } from '../data/weaponGrowth';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import type { TrickKind, WeaponTriggerKind } from '../rules/types';
import { applyEffect } from '../rules/engine';
import type { RunState, WeaponGrowthDef, WeaponGrowthSetTest, WeaponGrowthWatch } from '../types';
import {
  applyFightMult,
  GRID_COLS,
  emit,
  refreshSources,
  type Draft,
  type FightEventKind,
  type GrowthSignal,
} from './fight';
import { isRainbowMatch } from './sets';

type RuntimeGrowthDef = Omit<GrowthDef, 'watch' | 'proc'> & Partial<WeaponGrowthDef> & { watch: WeaponGrowthWatch };

/** Something a weapon may be watching for. */
export type GrowthEvent =
  | { on: 'set'; cards: readonly Card[]; slots: readonly number[]; rainbow: boolean; hinted: boolean; sinceLastMs?: number }
  | { on: 'mistake'; cards: readonly Card[] }
  | { on: 'weapon'; kind: WeaponTriggerKind }
  | { on: 'trick'; kind: TrickKind }
  | { on: 'own'; weaponId: string }
  | { on: 'feat'; name: string }
  | {
      on:
        | 'doubled'
        | 'healed'
        | 'overheal'
        | 'hurt'
        | 'hintUsed'
        | 'graceUsed'
        | 'cardBurned'
        | 'linkDestroyed'
        | 'cardBroken'
        | 'evolutionStart'
        | 'evolutionAscend'
        | 'evolutionEnd'
        | 'trapDefused'
        | 'parry'
        | 'perfectParry'
        | 'boardWipe'
        | 'shieldBlocked'
        | 'markedMatched'
        | 'echoSet';
    };

/** Apply optional `softCap` diminishing slope to raw stack count for uncapped growth tracks. */
export const effectiveGrowthStacks = (
  stacks: number,
  softCap?: { at: number; slope: number }
): number => {
  if (!softCap || stacks <= softCap.at) return stacks;
  return softCap.at + (stacks - softCap.at) * softCap.slope;
};

const valueOf = (c: Card, a: AttributeName) => (a === 'background' ? c.background ?? 'white' : c[a]);

/** The four corner cards of the 3-column board (the last row may be short). */
export const cornerSlots = (boardLength: number): number[] => {
  if (boardLength <= 0) return [];
  const lastRow = Math.floor((boardLength - 1) / GRID_COLS) * GRID_COLS;
  return [...new Set([0, Math.min(GRID_COLS - 1, boardLength - 1), lastRow, boardLength - 1])];
};

const passes = (d: Draft, test: WeaponGrowthSetTest | undefined, ev: Extract<GrowthEvent, { on: 'set' }>): boolean => {
  switch (test) {
    case undefined: return true;
    case 'fullHearts': return d.hearts !== null && d.maxHearts !== null && d.hearts >= d.maxHearts;
    case 'lowHearts': return d.hearts !== null && d.hearts <= Math.max(2, Math.floor((d.maxHearts ?? 4) / 2));
    case 'unhintedHoard': return !ev.hinted && d.stats.hints >= 3;
    case 'rainbow': return ev.rainbow;
    case 'hinted': return ev.hinted;
    case 'oneTwoThree': {
      if (!d.attributes.includes('number') || ev.cards.length < 3) return false;
      const concrete = ev.cards.filter(c => !c.isWild);
      return new Set(concrete.map(c => c.number)).size === concrete.length;
    }
    case 'corners': {
      const corners = cornerSlots(d.board.length);
      return ev.slots.filter(i => corners.includes(i)).length >= 2;
    }
    case 'sameColorAgain': {
      const concrete = ev.cards.filter(c => !c.isWild);
      if (concrete.length === 0) return d.growthMemo.lastSetColor !== null;
      const color = concrete[0].color;
      return concrete.every(c => c.color === color) && d.growthMemo.lastSetColor === color;
    }
    case 'allDiffColor': {
      if (ev.cards.length < 3) return false;
      const concrete = ev.cards.filter(c => !c.isWild);
      return new Set(concrete.map(c => c.color)).size === concrete.length;
    }
    case 'allCircle':
      return ev.cards.length === 3 && ev.cards.every(c => c.isWild || c.shape === 'oval');
  }
};

/** Does one watch match this event? `null`: the event is not what it watches. */
const watchMatches = (d: Draft, w: WeaponGrowthWatch, weaponId: string, ev: GrowthEvent): boolean | null => {
  if (w.on === 'evolutionEnd' && ev.on === 'evolutionAscend') return true;
  if (w.on !== ev.on) return null;
  switch (ev.on) {
    case 'set': return passes(d, (w as { test?: WeaponGrowthSetTest }).test, ev);
    case 'mistake': return !(w as { allRed?: boolean }).allRed || ev.cards.every(c => valueOf(c, 'color') === 'red');
    case 'weapon': return (w as { kind: WeaponTriggerKind }).kind === ev.kind ? true : null;
    case 'trick': return (w as { kind: TrickKind }).kind === ev.kind ? true : null;
    case 'own': return ev.weaponId === weaponId ? true : null;
    case 'feat': return (w as { name: string }).name === ev.name ? true : null;
    default: return true;
  }
};

/** Does this event count for this track (checking primary `watch` + optional `alsoWatch`)? */
const counts = (d: Draft, def: RuntimeGrowthDef, weaponId: string, ev: GrowthEvent): boolean | null => {
  const watches: readonly WeaponGrowthWatch[] = def.alsoWatch?.length ? [def.watch, ...def.alsoWatch] : [def.watch];
  let matchedAnyWatch = false;
  for (const w of watches) {
    const res = watchMatches(d, w, weaponId, ev);
    if (res === true) return true;
    if (res === false) matchedAnyWatch = true;
  }
  return matchedAnyWatch ? false : null;
};

/** Put the grown numbers into the held weapons, the baked stats and the weapon chances, recording pure grown stat deltas. */
const rebuild = (d: Draft, weaponId: string) => {
  const grown = growthStatBonus(d.growth, weaponId);
  d.growthStatDeltas = { ...(d.growthStatDeltas ?? {}), [weaponId]: { ...grown } };
  const stats = { ...d.stats } as unknown as Record<string, number>;
  const chances = { ...d.baseChances };
  d.weapons = d.weapons.map(old => {
    if (old.id !== weaponId) return old;
    const next = getArmoryWeapon(weaponId, d.weaponBuilds, grown);
    if (!next) return old;
    for (const [k, v] of Object.entries(next.effects)) {
      const before = (old.effects as Record<string, unknown>)[k];
      if (typeof v !== 'number' || typeof before !== 'number' || v === before) continue;
      if (k in chances) chances[k] += v - before;
      else if (typeof stats[k] === 'number') stats[k] += v - before;
    }
    return next as Weapon;
  });
  d.stats = stats as unknown as PlayerStats;
  d.baseChances = chances;
  refreshSources(d);
};

const gain = (d: Draft, weaponId: string, slot: number, index: number, def: RuntimeGrowthDef) => {
  const key = growthKey(weaponId, index);
  const track = d.growth[key] ?? { stacks: 0, progress: 0 };
  const cap = def.max ?? Infinity;
  if (track.stacks >= cap) return;
  const stacks = Math.min(cap, track.stacks + 1);
  d.growth = { ...d.growth, [key]: { stacks, progress: 0 } };
  if (def.stat) rebuild(d, weaponId);
  else refreshSources(d);
  // Named after the weapon, so its place on the belt jumps and the fight log credits it
  const prev = d._chain;
  d._chain = [...prev, `w${slot}:${weaponId}#grow`];
  if (def.compoundingMult && def.compoundingMult > 1) {
    const wName = d.weapons[slot]?.name ?? getArmoryWeapon(weaponId)?.name ?? weaponId;
    const effDelta = def.softCap && stacks > def.softCap.at ? 1 + (def.compoundingMult - 1) * def.softCap.slope : def.compoundingMult;
    applyFightMult(d, {
      key: `growth:${weaponId}:${index}`,
      label: wName,
      sourceRef: `weapon:${weaponId}`,
      mode: 'multiply',
      amount: effDelta,
      weaponId,
    });
  }
  emit(d, 'power_up', stacks, def.gives);
  if (def.now) applyEffect(d, def.now);
  d._chain = prev;
};

/** Tell every held weapon that something happened. */
export const noteGrowth = (d: Draft, ev: GrowthEvent) => {
  if (d.status !== 'playing' && d.status !== 'intermission') return;

  // Per-weapon in-fight growth tracks (data/weaponGrowth.ts)
  const seen = new Set<string>();
  d.weapons.forEach((w, slot) => {
    if (w.id === UNDERSTUDY_ID || seen.has(w.id)) return;
    seen.add(w.id);
    (WEAPON_GROWTH[w.id] ?? []).forEach((rawDef, index) => {
      const def = rawDef as RuntimeGrowthDef;
      const key = growthKey(w.id, index);
      const track = d.growth[key] ?? { stacks: 0, progress: 0 };
      if (track.stacks >= (def.max ?? Infinity)) return;
      const ok = counts(d, def, w.id, ev);
      if (ok === null) return;
      if (!ok) {
        if (def.unbroken && track.progress > 0) d.growth = { ...d.growth, [key]: { ...track, progress: 0 } };
        return;
      }
      if (def.chance !== undefined && d._rng.next() * 100 >= def.chance) return;
      const progress = track.progress + 1;
      if (progress < (def.every ?? 1)) {
        d.growth = { ...d.growth, [key]: { ...track, progress } };
        return;
      }
      gain(d, w.id, slot, index, def);
    });
  });

  // Stacks that make something more likely: each one adds its % that this event brings the effect too
  if (d._growthProcDepth < 2) {
    d._growthProcDepth += 1;
    try {
      const rolled = new Set<string>();
      d.weapons.forEach((w, slot) => {
        if (w.id === UNDERSTUDY_ID || rolled.has(w.id)) return;
        rolled.add(w.id);
        (WEAPON_GROWTH[w.id] ?? []).forEach((rawDef, index) => {
          const def = rawDef as RuntimeGrowthDef;
          const stacks = d.growth[growthKey(w.id, index)]?.stacks ?? 0;
          if (!def.proc || stacks <= 0) return;
          if (watchMatches(d, def.proc.on as WeaponGrowthWatch, w.id, ev) !== true) return;
          if (d._rng.next() * 100 >= def.proc.pct * stacks) return;
          const prev = d._chain;
          d._chain = [...prev, `w${slot}:${w.id}#grow`];
          applyEffect(d, def.proc.effect);
          d._chain = prev;
        });
      });
    } finally {
      d._growthProcDepth -= 1;
    }
  }

  if (ev.on === 'hintUsed') d.growthMemo = { ...d.growthMemo, lastHintAtMs: d.elapsedMs };
  if (ev.on === 'set') {
    const concrete = ev.cards.filter(c => !c.isWild);
    const color =
      concrete.length === 0
        ? d.growthMemo.lastSetColor
        : concrete.every(c => c.color === concrete[0].color)
          ? concrete[0].color
          : null;
    d.growthMemo = {
      ...d.growthMemo,
      lastSetColor: color,
      // Clear sticky manual-hint timer immediately once a hinted Set is consumed
      ...(ev.hinted ? { lastHintAtMs: null } : {}),
    };
  }
};

/** A Set counts as made on a hint when the board said so, or a manual hint was spent moments ago. */
export const isHintedSet = (d: Draft, flagged: boolean | undefined): boolean =>
  !!flagged || (d.growthMemo.lastHintAtMs !== null && d.elapsedMs - d.growthMemo.lastHintAtMs <= HINTED_SET_MS);

/** Graces a fight starts with count toward what watches graces being gained (Fortune Token). */
export const seedGrowth = (d: Draft) => {
  d.weapons.forEach(w => {
    (WEAPON_GROWTH[w.id] ?? []).forEach((def, index) => {
      if (def.watch.on !== 'weapon' || def.watch.kind !== 'grace' || !def.every) return;
      const start = Math.min(def.every - 1, d.stats.graces);
      if (start > 0) d.growth = { ...d.growth, [growthKey(w.id, index)]: { stacks: 0, progress: start } };
    });
  });
};

const SIMPLE: Partial<Record<FightEventKind, GrowthEvent['on']>> = {
  healed: 'healed',
  overheal: 'overheal',
  hurt: 'hurt',
  hintUsed: 'hintUsed',
  graceUsed: 'graceUsed',
  cardBurned: 'cardBurned',
  linkDestroyed: 'linkDestroyed',
  stickyBroken: 'cardBroken',
  evolutionStart: 'evolutionStart',
  evolutionAscend: 'evolutionAscend',
  evolutionEnd: 'evolutionEnd',
  trapDefused: 'trapDefused',
  boardWipe: 'boardWipe',
  shieldBlocked: 'shieldBlocked',
  markedMatched: 'markedMatched',
  echoSet: 'echoSet',
};

/** Route queued fight growth signals into `noteGrowth` (wired via `FightHooks.onGrowth`). */
export const handleGrowthSignal = (d: Draft, ev: GrowthSignal) => {
  if (ev.on === 'own' || ev.on === 'feat') noteGrowth(d, ev);
  else if (ev.on === 'doubled') noteGrowth(d, { on: 'doubled' });
  else if (ev.on === 'weapon' && ev.kind) noteGrowth(d, { on: 'weapon', kind: ev.kind });
  else if (ev.on === 'trick' && ev.trick) noteGrowth(d, { on: 'trick', kind: ev.trick });
  else if (ev.on === 'parry') {
    noteGrowth(d, { on: 'parry' });
    if (ev.perfect) noteGrowth(d, { on: 'perfectParry' });
  } else if (SIMPLE[ev.on]) noteGrowth(d, { on: SIMPLE[ev.on] } as GrowthEvent);
};

/**
 * Would matching these cards grow a held weapon through the shape of the Set
 * itself (corners, colors, numbers, a Rainbow)? For the bots, which hunt for it
 * the way a player who read the weapon would.
 */
export const setWouldGrow = (s: RunState, cards: readonly Card[], attributes: readonly AttributeName[]): boolean => {
  const slots = cards.map(c => s.board.findIndex(b => b.id === c.id));
  const corners = cornerSlots(s.board.length);
  const concrete = cards.filter(c => !c.isWild);
  const color = concrete[0]?.color;
  const oneColor = concrete.length === 0 || concrete.every(c => c.color === color);
  return s.weapons.some(w =>
    (WEAPON_GROWTH[w.id] ?? []).some((def, i) => {
      if (def.watch.on !== 'set' || !def.watch.test) return false;
      const track = s.growth[growthKey(w.id, i)];
      if (def.max !== undefined && (track?.stacks ?? 0) >= def.max) return false;
      switch (def.watch.test) {
        case 'corners': return slots.filter(x => corners.includes(x)).length >= 2;
        case 'oneTwoThree':
          return (
            attributes.includes('number') &&
            cards.length >= 3 &&
            new Set(concrete.map(c => c.number)).size === concrete.length
          );
        case 'sameColorAgain':
          return oneColor && (s.growthMemo.lastSetColor === null || !color || s.growthMemo.lastSetColor === color);
        case 'rainbow': return isRainbowMatch(cards as Card[], attributes);
        case 'allDiffColor':
          return cards.length >= 3 && new Set(concrete.map(c => c.color)).size === concrete.length;
        case 'allCircle':
          return cards.length === 3 && cards.every(c => c.isWild || c.shape === 'oval');
        default: return false;
      }
    })
  );
};
