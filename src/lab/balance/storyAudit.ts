/**
 * Plays real Sets with one hero, weapon, union, item or deck card and asks whether the player could have seen it work.
 * Used by `scripts/audit-fight-story.ts` and `__tests__/labStory.test.ts`.
 */
import type { Card, CharacterName } from '@/types';
import { CANONICAL_FIGHTER_LIST } from '@/utils/fighterRoster';
import { LAB_RELICS, LAB_WEAPONS } from '../catalog';
import { sayStep } from '../combo';
import { createLabRunForFighter, findValidLabSets, resolveLabMatch, startLabFloor } from '../engine';
import { tellChain } from '../story';
import type { ChainStep, LabDeckCard, LabFightState, LabRunState } from '../types';

export interface StorySubject { id: string; refs: readonly string[]; give: (run: LabRunState) => LabRunState; take?: (run: LabRunState) => LabRunState; hero?: CharacterName }

/** What the Shop can make of a deck card. */
const DECK_CARDS: readonly [string, Partial<LabDeckCard>][] = [
  ['glass', { material: 'glass' }], ['gold', { material: 'gold' }], ['steel', { material: 'steel' }], ['pays', { bonusMoney: 20 }],
  ['sticky', { stickyCharges: 2 }], ['oil', { stamps: ['oil'] }], ['mine', { stamps: ['powder'] }], ['prism', { stamps: ['prism'] }],
  ['copy', { stamps: ['mirror'] }], ['clock', { stamps: ['time_crystal'] }], ['replay', { retriggerCount: 1 }], ['holo', { holo: true }],
];

/** A build with some of everything, so an item that needs a partner has one. */
const BELT = ['blast-powder', 'flint-spark', 'prismatic-ray', 'chaos-shard', 'echo-stone', 'link-stone'];

const MARK_BELT = ['magnet', 'crossbow-sight', 'overvolt-coil', 'blast-powder', 'echo-stone', 'link-stone'];
const STICKY_BELT = ['pinata', 'blast-powder', 'echo-stone', 'link-stone', 'flint-spark', 'prismatic-ray'];
const COMPACT_BELT = ['trash-compactor', 'aegis-ward', 'blast-powder', 'echo-stone', 'link-stone', 'flint-spark'];
const BOLT_BELT = ['overvolt-coil', 'rally-horn', 'chaos-shard', 'prismatic-ray', 'echo-stone', 'link-stone'];
const CRIT_BELT = ['keen-dagger', 'sniper-lens', 'blast-powder', 'echo-stone', 'link-stone', 'prismatic-ray'];

const giveRelicStorySetup = (relicId: string, from: readonly string[]) => (run: LabRunState): LabRunState => {
  if (
    relicId === 'candy-cannon' ||
    relicId === 'tar-detonator' ||
    relicId === 'confetti-nova' ||
    relicId === 'sticky-shrapnel' ||
    relicId === 'amber-hammer' ||
    relicId === 'double-dip-sap' ||
    relicId === 'union-painted-pinata' ||
    relicId === 'union-confetti-keg'
  ) {
    return {
      ...run,
      weaponSlots: undefined,
      weapons: STICKY_BELT,
      relics: [relicId],
      deck: run.deck?.map((c, i) => (i % 3 === 0 ? { ...c, stickyCharges: 1 } : c)),
    };
  }
  if (
    relicId === 'pressure-cooker' ||
    relicId === 'bulwark-bash' ||
    relicId === 'aegis-nova' ||
    relicId === 'union-bulwark-anvil' ||
    relicId === 'union-crushed-bulwark'
  ) {
    return { ...run, weaponSlots: undefined, weapons: COMPACT_BELT, relics: [relicId] };
  }
  if (
    from.includes('marks') ||
    relicId === 'lightning-rod' ||
    relicId === 'mark-spread' ||
    relicId === 'mark-dominion' ||
    relicId === 'union-bounty-corral' ||
    relicId === 'union-deadeye-scope' ||
    relicId === 'union-storm-magnet'
  ) {
    return { ...run, weaponSlots: undefined, weapons: MARK_BELT, relics: [relicId] };
  }
  if (
    from.includes('bolts') ||
    relicId === 'bolt-surge' ||
    relicId === 'union-arc-pinball' ||
    relicId === 'union-storm-beam' ||
    relicId === 'union-voltaic-tether'
  ) {
    return { ...run, weaponSlots: undefined, weapons: BOLT_BELT, relics: [relicId] };
  }
  if (relicId === 'union-frostbite-shiv') {
    return { ...run, weaponSlots: undefined, weapons: CRIT_BELT, relics: [relicId] };
  }
  return { ...run, weaponSlots: undefined, weapons: BELT, relics: [relicId] };
};

const withWeapon = (id: string, branch?: 'A' | 'B') => (run: LabRunState): LabRunState => ({
  ...run, weaponSlots: undefined, weapons: id === 'understudy' ? ['blast-powder', id] : [id],
  evolvedWeapons: branch ? [id] : [], evolvedBranches: branch ? { [id]: branch } : {},
});

export const storySubjects = (): StorySubject[] => [
  ...CANONICAL_FIGHTER_LIST.map((h): StorySubject => ({ id: `fighter:${h}`, refs: [`fighter:${h}`], hero: h, give: r => ({ ...r, weaponSlots: undefined, weapons: BELT.slice(0, 3) }) })),
  ...LAB_WEAPONS.flatMap(w => ([undefined, 'A', 'B'] as const).map((b): StorySubject => ({
    id: `weapon:${w.id}${b ? `:${b}` : ''}`, refs: [`weapon:${w.id}`], give: withWeapon(w.id, b),
    take: r => ({ ...r, weaponSlots: undefined, weapons: r.weapons.filter(x => x !== w.id), evolvedWeapons: [], evolvedBranches: {} }),
  }))),
  ...LAB_RELICS.map((x): StorySubject => ({
    id: `relic:${x.id}`, refs: [`relic:${x.id}`], give: giveRelicStorySetup(x.id, x.from),
    take: r => ({ ...r, relics: r.relics.filter(id => id !== x.id) }),
  })),
  ...DECK_CARDS.map(([id, patch]): StorySubject => ({
    id: `card:${id}`, refs: [`card:${id}`], give: r => ({ ...r, deck: r.deck?.map((c, i) => (i % 5 === 0 ? { ...c, ...patch } : c)) }),
    take: undefined,
  })),
];

const seeded = (from: number) => { let s = from; return () => { s = (Math.imul(s, 1103515245) + 12345) >>> 0; return (s >>> 8) / 0x1000000; }; };

export interface StoryRow { id: string; seat: number; hidden: number; said: string[]; mute: string[]; sounds: string[]; examples: string[];
  /** Sets whose parts do not multiply up to the hit: a reason is missing. */ off: number;
  /** The most seats one Set needed. */ seats: number }

/** Where the player can read a step: its word at the seat, damage and coins, and the tags under the number. */
const tells = (s: ChainStep): boolean => s.damageDelta > 0 || s.coinsDelta > 0 || (s.gains?.length ?? 0) > 0 || sayStep(s) !== '';

export const auditStory = (subject: StorySubject, sets = 240): StoryRow => {
  const rng = seeded(subject.id.length * 7919 + 11);
  let seen = 0, hidden = 0, n = 0, off = 0, seats = 0;
  const said = new Map<string, number>(), mute = new Map<string, number>(), sounds = new Set<string>(), examples: string[] = [];
  let run: LabRunState | null = null, fight: LabFightState | null = null;
  while (n < sets) {
    if (!run || !fight || n % 30 === 0) {
      const base = createLabRunForFighter(subject.hero ?? 'Corgi', 1000 + n, { difficulty: 'standard' });
      const given = subject.give({ ...base, floor: 4, relics: [], coins: 120 });
      const open = startLabFloor(given);
      run = open.run;
      fight = { ...open.fight, foeHp: 9e8, foeMaxHp: 9e8, timeLeftMs: 60_000, hiddenChestSlot: null };
    }
    const pool: Card[][] = findValidLabSets(fight.board, fight.activeAttributes, { limit: 64 });
    if (!pool.length) { run = null; n += 30 - (n % 30); continue; }
    const pick = pool[Math.floor(rng() * pool.length)];
    // Quick and slow Sets in runs, a few lost hearts: the moments items wait for.
    const wait = n % 20 < 10 ? 2500 : 6500;
    const now: LabFightState = { ...fight, elapsedMs: fight.elapsedMs + wait, timeLeftMs: 60_000, foeHp: 9e8 };
    const live: LabRunState = { ...run, hearts: n % 12 < 6 ? run.maxHearts : Math.max(2, run.maxHearts - 2) };
    const res = resolveLabMatch(live, now, pick);
    if (!res.valid) { run = null; n += 30 - (n % 30); continue; }
    const mine = res.steps.filter(s => subject.refs.includes(s.sourceRef) || s.story?.boosts.some(b => subject.refs.includes(b.ref)));
    if (mine.length) seen += 1;
    const core = res.steps[0];
    if (core?.story && core.kind !== 'boost' && core.sourceRef === 'board' && run.fighter !== 'Crafty Platypus' && core.story.from !== 12) { off += 1; if (examples.length < 3) examples.push(`base ${core.story.from}: ${core.story.boosts.map(b => `${b.ref} ${b.say}`).join(', ')} = ${core.damageDelta}`); }
    seats = Math.max(seats, new Set(tellChain(res.steps).map(s => s.sourceRef)).size);
    for (const s of mine.filter(x => subject.refs.includes(x.sourceRef))) {
      sounds.add(s.sound);
      const w = tells(s) ? [sayStep(s), ...(s.gains ?? []).map(g => `[${g.id} +${g.amount}]`)].filter(Boolean).join(' ') || `+${s.coinsDelta} coins` : '';
      const key = w.replace(/\d[\d,]*/g, 'N');
      if (w) said.set(key, (said.get(key) ?? 0) + 1); else mute.set(s.badge.replace(/\d+/g, 'N'), (mute.get(s.badge) ?? 0) + 1);
    }
    for (const b of res.steps.flatMap(s => s.story?.boosts ?? []).filter(x => subject.refs.includes(x.ref))) { const k = b.say.replace(/\d[\d,.]*/g, 'N'); said.set(k, (said.get(k) ?? 0) + 1); }
    if (subject.take && !mine.length) {
      const without = resolveLabMatch(subject.take(live), now, pick);
      if (without.valid && without.steps[0]?.damageDelta !== res.steps[0]?.damageDelta && !res.steps[0]?.isCrit && !without.steps[0]?.isCrit) {
        hidden += 1;
        if (examples.length < 3) examples.push(`${without.steps[0]?.damageDelta} → ${res.steps[0]?.damageDelta}`);
      }
    }
    run = res.run;
    fight = res.fight;
    n += 1;
    if (fight.status !== 'playing') run = null;
  }
  const top = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k]) => k);
  return { id: subject.id, seat: seen / n, hidden: hidden / n, said: top(said), mute: top(mute), sounds: [...sounds], examples, off: off / n, seats };
};
