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
import { getArmoryWeapon, getSwappedArmoryWeapon } from '../data/armory';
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
  const first = watchMatches(d, def.watch, weaponId, ev);
  if (first === true) return true;
  const also = def.alsoWatch;
  if (!also || also.length === 0) return first;
  let matchedAnyWatch = first === false;
  for (let i = 0; i < also.length; i++) {
    const res = watchMatches(d, also[i], weaponId, ev);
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
    const next = getSwappedArmoryWeapon(weaponId, d.weaponBuilds, grown, d.weaponSwaps);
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

const WEAPON_HAS_PROC: Record<string, boolean> = {};
for (const [wId, defs] of Object.entries(WEAPON_GROWTH)) {
  if (defs.some(def => Boolean((def as RuntimeGrowthDef).proc))) {
    WEAPON_HAS_PROC[wId] = true;
  }
}

/** Tell every held weapon that something happened. */
export const noteGrowth = (d: Draft, ev: GrowthEvent) => {
  if (d.status !== 'playing' && d.status !== 'intermission') return;

  // Per-weapon in-fight growth tracks (data/weaponGrowth.ts)
  const weapons = d.weapons;
  const wLen = weapons.length;
  let anyProcWeapon = false;
  for (let slot = 0; slot < wLen; slot++) {
    const wId = weapons[slot].id;
    if (wId === UNDERSTUDY_ID) continue;
    let dup = false;
    for (let k = 0; k < slot; k++) {
      if (weapons[k].id === wId) {
        dup = true;
        break;
      }
    }
    if (dup) continue;
    if (WEAPON_HAS_PROC[wId]) anyProcWeapon = true;
    const defs = WEAPON_GROWTH[wId];
    if (!defs || defs.length === 0) continue;
    for (let index = 0; index < defs.length; index++) {
      const def = defs[index] as RuntimeGrowthDef;
      const key = growthKey(wId, index);
      const track = d.growth[key];
      const curStacks = track?.stacks ?? 0;
      if (curStacks >= (def.max ?? Infinity)) continue;
      const ok = counts(d, def, wId, ev);
      if (ok === null) continue;
      if (!ok) {
        if (def.unbroken && track && track.progress > 0) {
          d.growth = { ...d.growth, [key]: { stacks: curStacks, progress: 0 } };
        }
        continue;
      }
      if (def.chance !== undefined && d._rng.next() * 100 >= def.chance) continue;
      const progress = (track?.progress ?? 0) + 1;
      if (progress < (def.every ?? 1)) {
        d.growth = { ...d.growth, [key]: { stacks: curStacks, progress } };
        continue;
      }
      gain(d, wId, slot, index, def);
    }
  }

  // Stacks that make something more likely: each one adds its % that this event brings the effect too
  if (anyProcWeapon && d._growthProcDepth < 2) {
    d._growthProcDepth += 1;
    try {
      const procWeapons = d.weapons;
      const pLen = procWeapons.length;
      for (let slot = 0; slot < pLen; slot++) {
        const wId = procWeapons[slot].id;
        if (wId === UNDERSTUDY_ID || !WEAPON_HAS_PROC[wId]) continue;
        let dup = false;
        for (let k = 0; k < slot; k++) {
          if (procWeapons[k].id === wId) {
            dup = true;
            break;
          }
        }
        if (dup) continue;
        const defs = WEAPON_GROWTH[wId];
        if (!defs) continue;
        for (let index = 0; index < defs.length; index++) {
          const def = defs[index] as RuntimeGrowthDef;
          if (!def.proc) continue;
          const stacks = d.growth[growthKey(wId, index)]?.stacks ?? 0;
          if (stacks <= 0) continue;
          if (watchMatches(d, def.proc.on as WeaponGrowthWatch, wId, ev) !== true) continue;
          if (d._rng.next() * 100 >= def.proc.pct * stacks) continue;
          const prev = d._chain;
          d._chain = [...prev, `w${slot}:${wId}#grow`];
          applyEffect(d, def.proc.effect);
          d._chain = prev;
        }
      }
    } finally {
      d._growthProcDepth -= 1;
    }
  }

  if (ev.on === 'hintUsed') d.growthMemo = { ...d.growthMemo, lastHintAtMs: d.elapsedMs };
  if (ev.on === 'set') {
    let firstColor: Card['color'] | null = null;
    let sameColor = true;
    for (let i = 0; i < ev.cards.length; i++) {
      const c = ev.cards[i];
      if (c.isWild) continue;
      if (firstColor === null) firstColor = c.color;
      else if (c.color !== firstColor) {
        sameColor = false;
        break;
      }
    }
    const color = firstColor === null ? d.growthMemo.lastSetColor : sameColor ? firstColor : null;
    if (color !== d.growthMemo.lastSetColor || (ev.hinted && d.growthMemo.lastHintAtMs !== null)) {
      d.growthMemo = {
        ...d.growthMemo,
        lastSetColor: color,
        // Clear sticky manual-hint timer immediately once a hinted Set is consumed
        ...(ev.hinted ? { lastHintAtMs: null } : {}),
      };
    }
  }
};

/** A Set counts as made on a hint when the board said so, or a manual hint was spent moments ago. */
export const isHintedSet = (d: Draft, flagged: boolean | undefined): boolean =>
  !!flagged || (d.growthMemo.lastHintAtMs !== null && d.elapsedMs - d.growthMemo.lastHintAtMs <= HINTED_SET_MS);

/** Initial fight-start growth seeding (no-op hook retained for future fight-start growth tracks). */
export const seedGrowth = (_d: Draft) => {};

const SIMPLE: Partial<Record<FightEventKind, GrowthEvent['on']>> = {
  healed: 'healed',
  overheal: 'overheal',
  hurt: 'hurt',
  hintUsed: 'hintUsed',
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

const GROWTH_MASK_CORNERS = 1;
const GROWTH_MASK_ONE_TWO_THREE = 2;
const GROWTH_MASK_SAME_COLOR_AGAIN = 4;
const GROWTH_MASK_RAINBOW = 8;
const GROWTH_MASK_ALL_DIFF_COLOR = 16;
const GROWTH_MASK_ALL_CIRCLE = 32;

/** Bitmask of uncapped Set-shape growth watches currently active on `s.weapons` (0 when none apply). */
export const activeSetGrowthMask = (s: RunState): number => {
  let mask = 0;
  const weapons = s.weapons;
  for (let wi = 0; wi < weapons.length; wi++) {
    const wId = weapons[wi].id;
    const defs = WEAPON_GROWTH[wId];
    if (!defs) continue;
    for (let i = 0; i < defs.length; i++) {
      const def = defs[i];
      if (def.watch.on !== 'set' || !def.watch.test) continue;
      if (def.max !== undefined && (s.growth[growthKey(wId, i)]?.stacks ?? 0) >= def.max) continue;
      switch (def.watch.test) {
        case 'corners': mask |= GROWTH_MASK_CORNERS; break;
        case 'oneTwoThree': mask |= GROWTH_MASK_ONE_TWO_THREE; break;
        case 'sameColorAgain': mask |= GROWTH_MASK_SAME_COLOR_AGAIN; break;
        case 'rainbow': mask |= GROWTH_MASK_RAINBOW; break;
        case 'allDiffColor': mask |= GROWTH_MASK_ALL_DIFF_COLOR; break;
        case 'allCircle': mask |= GROWTH_MASK_ALL_CIRCLE; break;
      }
    }
  }
  return mask;
};

/** Zero-allocation check whether `cards` (at precomputed `slots`) triggers any test bit in `mask`. */
export const setMatchesGrowthMask = (
  s: RunState,
  cards: readonly Card[],
  slots: readonly number[] | null,
  attributes: readonly AttributeName[],
  mask: number
): boolean => {
  if (mask === 0) return false;
  const n = cards.length;
  if (mask & GROWTH_MASK_CORNERS) {
    const bLen = s.board.length;
    if (bLen > 0) {
      const topR = bLen - 1 < GRID_COLS - 1 ? bLen - 1 : GRID_COLS - 1;
      const lastRow = Math.floor((bLen - 1) / GRID_COLS) * GRID_COLS;
      const botR = bLen - 1;
      let hits = 0;
      for (let i = 0; i < n; i++) {
        let sl: number;
        if (slots) {
          sl = slots[i];
        } else {
          sl = -1;
          const id = cards[i].id;
          for (let bi = 0; bi < bLen; bi++) {
            if (s.board[bi].id === id) {
              sl = bi;
              break;
            }
          }
        }
        if (sl === 0 || sl === topR || sl === lastRow || sl === botR) {
          hits++;
          if (hits >= 2) return true;
        }
      }
    }
  }
  if (mask & GROWTH_MASK_ONE_TWO_THREE) {
    if (n >= 3 && attributes.includes('number')) {
      let n0 = 0;
      let n1 = 0;
      let ok = true;
      for (let i = 0; i < n; i++) {
        const c = cards[i];
        if (c.isWild) continue;
        if (n0 === 0) n0 = c.number;
        else if (n1 === 0) {
          if (c.number === n0) { ok = false; break; }
          n1 = c.number;
        } else if (c.number === n0 || c.number === n1) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
  }
  if (mask & GROWTH_MASK_SAME_COLOR_AGAIN) {
    let first: Card['color'] | null = null;
    let oneColor = true;
    for (let i = 0; i < n; i++) {
      const c = cards[i];
      if (c.isWild) continue;
      if (first === null) first = c.color;
      else if (c.color !== first) { oneColor = false; break; }
    }
    if (oneColor && (s.growthMemo.lastSetColor === null || !first || s.growthMemo.lastSetColor === first)) {
      return true;
    }
  }
  if (mask & GROWTH_MASK_RAINBOW) {
    if (isRainbowMatch(cards as Card[], attributes)) return true;
  }
  if (mask & GROWTH_MASK_ALL_DIFF_COLOR) {
    if (n >= 3) {
      let c0: Card['color'] | null = null;
      let c1: Card['color'] | null = null;
      let ok = true;
      for (let i = 0; i < n; i++) {
        const c = cards[i];
        if (c.isWild) continue;
        if (c0 === null) c0 = c.color;
        else if (c1 === null) {
          if (c.color === c0) { ok = false; break; }
          c1 = c.color;
        } else if (c.color === c0 || c.color === c1) {
          ok = false;
          break;
        }
      }
      if (ok) return true;
    }
  }
  if (mask & GROWTH_MASK_ALL_CIRCLE) {
    if (n === 3 && (cards[0].isWild || cards[0].shape === 'oval') && (cards[1].isWild || cards[1].shape === 'oval') && (cards[2].isWild || cards[2].shape === 'oval')) {
      return true;
    }
  }
  return false;
};

/**
 * Would matching these cards grow a held weapon through the shape of the Set
 * itself (corners, colors, numbers, a Rainbow)? For the bots, which hunt for it
 * the way a player who read the weapon would.
 */
export const setWouldGrow = (s: RunState, cards: readonly Card[], attributes: readonly AttributeName[]): boolean => {
  const mask = activeSetGrowthMask(s);
  return mask !== 0 && setMatchesGrowthMask(s, cards, null, attributes, mask);
};
