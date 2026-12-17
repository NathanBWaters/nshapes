/**
 * Fight effects (src/adventure/fx): event catalog, cascade scripting, FX_BUDGET,
 * engine slot reporting, FxStage / EvolutionCutIn, and Wave 4 VFX/shake/beam/damage callouts.
 */
import React from 'react';
import { act, fireEvent, render, renderHook } from '@testing-library/react-native';
import { EVENT_CUE, soundsFor, takesChainSlot } from '@/audio/fightAudio';
import { PASSIVES } from '@/adventure/data/passives';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { createRun, runReducer } from '@/adventure/engine/run';
import { Anchor, AnchorsProvider, EVENT_FX, EvolutionCutIn, FxStage, FX_BUDGET, FX_TIMING, scriptFor, scriptHoldMs, strideFor, useAnchors, useFightFx } from '@/adventure/fx';
import { shouldSkipAnchorJump } from '@/adventure/fx/anchors';
import { combatShakeKindOf, FX_COLOR, hitKindOf } from '@/adventure/fx/catalog';
import { impactEdgeOf, leadParts, leadStarburstSize } from '@/adventure/fx/FxStage';
import { CARD_FLIP_MIDPOINT_MS, catalogAnchors, flightFor, scriptDamage, sourceOfEvent } from '@/adventure/fx/script';
import { getLevel } from '@/adventure/data/levels';
import { findSet as findBoardSet } from '@/utils/matchResolution';
import { createSaveBefore } from '@/adventure/progress';
import { BEAM_TIMING, Explosion, EXPLOSION_TIMING, explosionSlotBudgets, Ghost, ghostHitstopHoldMs, MAX_EXPLOSION_EMBERS, Ring, Stamp, Starburst, STARBURST_DEFAULT_MS, THROW_PHYSICS, TICK_RAYS } from '@/adventure/fx/visuals';
import { ChiaroscuroFlash, CHIAROSCURO_FLASH_MS, chiaroscuroDistanceScale, EVOLUTION_BANNER_TIMING, EvolutionBanner, MegaFlash } from '@/adventure/components/RunFx';
import type { Beat, Rect, Segment } from '@/adventure/fx/types';
import type { RunEvent, RunEventType } from '@/adventure/types';
import { buildCombatShakePlan, COMBAT_SHAKE_DECAY, COMBAT_SHAKE_SPECS, geometricShakeSequence, useCombatShake, viewportShakeScale } from '@/hooks/useCombatShake';
import type { Card } from '@/types';
import { ScreenFlashStorage, ScreenShakeStorage } from '@/utils/fxSettingsStorage';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import { eventsOf, findSet, plainRewards, relic, startFight, tick, withWeapons } from './testUtils/adventureFight';
import { makeStubAnchors, mkCard } from './testUtils/audioFxTestHarness';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/weapons', () => {
  const { Text: RNText } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <RNText>{weapon.name}</RNText> };
});

const TYPES = Object.keys(EVENT_FX) as RunEventType[];
const WEAPONS = [{ id: 'blast-powder', name: 'Blast Powder' }, { id: 'mending-charm', name: 'Mending Charm' }];
let id = 0;
const ev = (type: RunEventType, more: Partial<RunEvent> = {}): RunEvent => ({ id: ++id, type, ...more });
const runScript = (events: RunEvent[], ctx: Partial<Parameters<typeof scriptFor>[1]> = {}) => scriptFor(events, { weapons: WEAPONS, ...ctx });
const beatsOf = (events: RunEvent[], ctx: Partial<Parameters<typeof scriptFor>[1]> = {}): Beat[] =>
  runScript(events, ctx).segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
const firstBeats = (events: RunEvent[]): Extract<Segment, { kind: 'beats' }> => {
  const seg = runScript(events).segments[0];
  if (seg.kind !== 'beats') throw new Error('expected beats');
  return seg;
};
const stubFx = (over: Partial<ReturnType<typeof useFightFx>> = {}): ReturnType<typeof useFightFx> => ({
  play: jest.fn(), busy: true, pendingDamage: 12, beats: [], ghosts: [], cutIn: null, dismissCutIn: jest.fn(), banner: null, ...over,
});
const gridAnchors = (slots: number[], y0 = 200) => {
  const rects: Record<string, Rect> = { foe: { x: 250, y: 70, w: 72, h: 72 } };
  for (const s of slots) rects[`slot:${s}`] = { x: 10 + (s % 3) * 90, y: y0 + Math.floor(s / 3) * 110, w: 80, h: 100 };
  return makeStubAnchors(rects);
};

describe('the catalog: what every event looks like', () => {
  it('has a row for every event type the band has a cue for, and covers new per-weapon evo & card modifier events without catalyst_spawn', () => {
    expect(TYPES.sort()).toEqual((Object.keys(EVENT_CUE) as RunEventType[]).sort());
    for (const k of ['evo_progress', 'evo_almost', 'evo_charge', 'holo_spawn', 'marked']) expect(TYPES).toContain(k);
    expect(TYPES as string[]).not.toContain('catalyst_spawn');
  });

  it('every row shows something', () => {
    for (const type of TYPES) {
      const row = EVENT_FX[type];
      if (!row) continue;
      expect({ type, shows: !!(row.board || row.sweep || row.orb || row.aura || row.bump?.length || row.label) }).toEqual({ type, shows: true });
      if (row.orb) expect({ type, to: !!row.to }).toEqual({ type, to: true });
    }
  });

  it('only the events listed here are allowed to show nothing', () => {
    expect(TYPES.filter(t => EVENT_FX[t] === null)).toEqual(['evo_counter', 'mistake']);
  });

  it('aims only at places the fight HUD has', () => {
    const fixed = new Set(['foe', 'fighter', 'hearts', 'clock', 'coins', 'hint', 'combo', 'board', 'counterBar']);
    for (const name of catalogAnchors()) expect({ name, ok: fixed.has(name) || (name.startsWith('passive:') && name.slice(8) in PASSIVES) }).toEqual({ name, ok: true });
  });

  it('labels every event without crashing, whatever it carries', () => {
    for (const type of TYPES) {
      for (const e of [ev(type), ev(type, { amount: 3, text: 'x' }), ev(type, { amount: 0.5, text: '2', slots: [0, 1] })]) {
        const label = EVENT_FX[type]?.label?.(e);
        if (label != null) expect({ type, ok: label.length > 0 && !label.includes('undefined') && !label.includes('NaN') }).toEqual({ type, ok: true });
      }
    }
  });

  it('labels folded Set-break pinata_break cleanly as PIÑATA! instead of 0 DMG, and keeps positive standalone damage labels', () => {
    expect([
      EVENT_FX.pinata_break?.label?.(ev('pinata_break')), EVENT_FX.pinata_break?.label?.(ev('pinata_break', { amount: 0 })),
      EVENT_FX.pinata_break?.label?.(ev('pinata_break', { amount: 12 })), beatsOf([ev('pinata_break', { slots: [0] })])[0].label,
    ]).toEqual(['PIÑATA!', 'PIÑATA!', 'PIÑATA 12 DMG', 'PIÑATA!']);
  });
});

describe('the script: one move as a cascade', () => {
  it("the Set's own hit leads; what it set off follows in order, one step each", () => {
    const seg = firstBeats([ev('hit', { amount: 7, slots: [0, 4, 8] }), ev('blast', { amount: 4, text: '2', slots: [3, 7] }), ev('coins', { amount: 5 }), ev('heal', { amount: 1 })]);
    const step = seg.stride * FX_TIMING.gridMs;
    expect([seg.beats.map(b => b.event.type), seg.beats.map(b => b.at / step), seg.beats.map(b => b.step)])
      .toEqual([['hit', 'blast', 'coins', 'heal'], [0, 2, 3, 4], [0, 1, 2, 3]]);
    expect(seg.beats.every(b => b.land > b.at)).toBe(true);
    expect(seg.total).toBe(Math.max(...seg.beats.map(b => b.land)) + FX_TIMING.settleMs);
  });

  it('each sound is heard when its picture lands: the Set at the foe, a coin at the counter, a blast where it goes off', () => {
    const seg = firstBeats([ev('hit', { amount: 7, slots: [0, 4, 8] }), ev('blast', { amount: 4, text: '2', slots: [3, 7] }), ev('coins', { amount: 5 })]);
    const [hit, blast, coins] = seg.beats;
    const flight = flightFor(FX_TIMING.gridMs);
    expect([hit.cue === hit.land, hit.land - hit.at === flight, coins.flies && coins.cue === coins.land, blast.cue === blast.at]).toEqual([true, true, true, true]);
    const sounds = soundsFor(seg.events, { weapons: WEAPONS.map(w => w.id), combo: 1 });
    expect([sounds.find(s => s.kind === 'payout')?.after, sounds.find(s => s.kind === 'cue' && s.name === 'coins')?.after, sounds.find(s => s.kind === 'cue' && s.name === 'blast')?.after])
      .toEqual([flight, flight, undefined]);
  });

  it("a flight is a whole number of the band's 32nd notes, so what lands with it stays on the beat", () => {
    for (const grid of [40, 53.6, 62.5, 75, 120]) {
      const steps = flightFor(grid) / grid;
      expect(Math.abs(steps - Math.round(steps)) < 1e-9 && steps >= 1 && Math.abs(flightFor(grid) - FX_TIMING.flightMs) <= grid / 2).toBe(true);
    }
  });

  it('a short chain plays slower than a long one', () => {
    expect(strideFor(2) > strideFor(7) && strideFor(7) > strideFor(12)).toBe(true);
  });

  it('Fast Consequence Resolution guardrail: every cascade finishes <= 650 ms and settles board cards <= 450 ms across all chain lengths and tempos', () => {
    const g = mkCard('g1');
    for (const gridMs of [40, 53.6, 62.5, 75, 100, 120, 160, 200]) {
      for (const n of [1, 3, 5, 9, 10, 14, 30, 60]) {
        const events: RunEvent[] = [
          ev('hit', { amount: 5, slots: [0, 1, 2], cards: [g, g, g] }),
          ...Array.from({ length: n }, (_, i) => i % 3 === 0 ? ev('fire', { amount: 2, slots: [4, 5] }) : i % 3 === 1 ? ev('hit', { amount: 4, text: 'Burn', slots: [4, 5], cards: [g, g] }) : ev('blast', { amount: 2, text: '1', slots: [6], cards: [g] })),
        ];
        const script = runScript(events, { gridMs });
        const hold = scriptHoldMs(script);
        expect({ gridMs, n, ok: hold > 0 && hold <= FX_BUDGET.maxCascadeMs }).toEqual({ gridMs, n, ok: true });
        for (const b of (script.segments[0] as Extract<Segment, { kind: 'beats' }>).beats) {
          if (b.quiet || !b.ghosts.some(Boolean)) continue;
          const clearMs = b.lead ? b.land - b.at - 16 + FX_BUDGET.ghostSlackMs : (b.row.board === 'beam' ? FX_BUDGET.ghostBreakMs.vaporise : FX_BUDGET.ghostBreakMs.shatter) + FX_BUDGET.ghostSlackMs;
          expect(b.at + clearMs).toBeLessThanOrEqual(FX_BUDGET.maxBoardSettleMs);
        }
      }
    }
    const evo = WEAPON_EVOLUTIONS[0];
    const bannerCascade = runScript([
      ev('hit', { amount: 12, slots: [0, 1, 2], cards: [g] }), ev('fire', { amount: 2, slots: [3, 4] }), ev('hit', { amount: 8, text: 'Burn', slots: [3, 4], cards: [g] }),
      ev('evolution_start', { text: evo.name, source: `evo:${evo.id}`, slots: [5] }), ev('hit', { amount: 18, text: evo.name }),
      ev('fire', { amount: 4, slots: [6, 7, 8, 9] }), ev('hit', { amount: 16, text: 'Burn', slots: [6, 7, 8, 9], cards: [g] }),
    ], { forceBanner: true });
    expect([bannerCascade.segments.some(s => s.kind === 'banner'), scriptHoldMs(bannerCascade) <= FX_BUDGET.maxCascadeMs]).toEqual([true, true]);
  });

  it('draws only the first steps of a huge chain in full: the rest is text', () => {
    const events = [ev('hit', { amount: 5, slots: [0, 1, 2] }), ...Array.from({ length: 30 }, () => ev('blast', { amount: 1, text: '1', slots: [4] }))];
    expect([beatsOf(events).filter(b => !b.quiet).length, scriptDamage(runScript(events))]).toEqual([1 + FX_TIMING.maxSteps, 35]);
  });

  it('steps with the band: every event takes a step on screen exactly when it takes one in the sound', () => {
    const held = WEAPONS.map(w => w.id);
    for (const type of TYPES) {
      const events = [ev('hit', { amount: 5, slots: [0, 1, 2] }), ev(type, { amount: 2, text: 'x' }), ev('coins', { amount: 1 })];
      const seg = firstBeats(events);
      const coins = seg.beats.find(b => b.event.type === 'coins' && b.event.id !== events[1].id)!;
      const cue = soundsFor(events, { weapons: held, combo: 1 }).filter(s => s.kind === 'cue' && s.name === 'coins').pop();
      if (cue?.kind === 'cue' && type !== 'evolution_start') expect({ type, at: coins.at / (seg.stride * FX_TIMING.gridMs) }).toEqual({ type, at: cue.slot });
      expect(typeof takesChainSlot(events[1], held, true)).toBe('boolean');
    }
  });

  it('counts as damage only what was dealt right then (bonuses folded into the Set are not counted twice)', () => {
    expect(scriptDamage(runScript([
      ev('grudge_release', { amount: 6 }), ev('patience', { amount: 3 }), ev('rule', { amount: 4, text: 'Mirror!' }),
      ev('hit', { amount: 20, slots: [0, 1, 2] }), ev('blast', { text: '2', slots: [3, 4] }), ev('blast', { amount: 5, text: '1', slots: [5] }),
      ev('trap_defused', { amount: 4, text: 'snare' }), ev('hot_streak_hit', { amount: 2 }),
    ]))).toBe(25);
  });

  it('says who did it: the rule behind the event, or the held weapon that owns that kind of event (retargeting evo anchors to weapon:<id>)', () => {
    const ctx = { weapons: WEAPONS };
    const evo = WEAPON_EVOLUTIONS[0];
    const expectedEvo = { ref: `evo:${evo.id}`, name: evo.name, anchor: `weapon:${evo.weaponId}` };
    expect([
      sourceOfEvent(ev('heal', { source: 'w1:mending-charm#0' }), ctx), sourceOfEvent(ev('evo_progress', { source: 'weapon:blast-powder', text: '1/3' }), ctx),
      sourceOfEvent(ev('blast'), ctx)?.anchor, sourceOfEvent(ev('laser', { source: `evo:${evo.id}#1` }), ctx),
      sourceOfEvent(ev('evolution_start', { text: evo.name }), ctx), sourceOfEvent(ev('evolution_end', { text: evo.name }), ctx),
      sourceOfEvent(ev('hit', { source: 'node:some-node#0' }), ctx)?.anchor, sourceOfEvent(ev('laser'), ctx),
    ]).toEqual([
      { ref: 'weapon:mending-charm', name: 'Mending Charm', anchor: 'weapon:mending-charm' },
      { ref: 'weapon:blast-powder', name: 'Blast Powder', anchor: 'weapon:blast-powder' },
      'weapon:blast-powder', expectedEvo, expectedEvo, expectedEvo, 'fighter', null,
    ]);
  });

  it("a rule's callout and the hit it dealt are named once, on the hit", () => {
    const source = 'w0:blast-powder#0';
    const beats = beatsOf([ev('hit', { amount: 5, slots: [0, 1, 2] }), ev('rule', { text: 'Overheal!', source }), ev('hit', { amount: 7, text: 'Overheal!', source })]);
    expect([beats.map(b => b.label), beats[1].flies, beatsOf([ev('rule', { text: 'Mirror!', amount: 4 })])[0].label]).toEqual([['12 DMG', null, 'Overheal! +7'], false, 'Mirror! +4']);
  });

  it('remembers the cards an event removed, so they can be shown breaking', () => {
    const card = mkCard('c');
    const [, blast] = beatsOf([ev('hit', { amount: 3, slots: [0, 1, 2] }), ev('blast', { amount: 2, text: '1', slots: [5], cards: [card] })]);
    expect([blast.slots, blast.ghosts]).toEqual([[5], [card]]);
  });

  it('what a Set pays flies from the cards of that Set', () => {
    const beats = beatsOf([ev('hit', { amount: 3, slots: [2, 5, 7] }), ev('coins', { amount: 4 })]);
    expect([beats[1].launch, beats[1].flies]).toEqual([[2, 5, 7], true]);
  });

  it('bad news from your own gear shakes and never flies at the foe', () => {
    const [beat] = beatsOf([ev('rule', { amount: 0.5, text: 'Off the rope' })]);
    expect([beat.sour, beat.flies]).toEqual([true, false]);
  });

  it('things that repeat on the clock or tick evolution progress play ambiently and never hold the clock', () => {
    const ambient = TYPES.filter(t => EVENT_FX[t]?.ambient);
    for (const type of ambient) expect({ type, hold: scriptHoldMs(runScript([ev(type, { amount: 1, slots: [0] })])) }).toEqual({ type, hold: 0 });
    expect(ambient.sort()).toEqual(['countdown', 'evo_almost', 'evo_progress', 'parry_warn', 'regen']);
  });

  it("only the player's own moves hold the clock: what the clock causes plays while it runs", () => {
    const foeMove = [ev('shuffle', { clock: true }), ev('card_removed', { clock: true, slots: [3] })];
    expect([scriptHoldMs(runScript(foeMove)), beatsOf(foeMove).every(b => !b.quiet), scriptHoldMs(runScript([ev('shuffle')])) > 0]).toEqual([0, true, true]);
  });

  it('an evolution splits the script: what led to it, the cut-in, then the rest', () => {
    const evo = WEAPON_EVOLUTIONS[0];
    const script = runScript([ev('hit', { amount: 5, slots: [0, 1, 2] }), ev('evolution_start', { text: evo.name, source: `evo:${evo.id}`, slots: [1] }), ev('hit', { amount: 10, text: evo.name })]);
    expect([script.segments.map(s => s.kind), script.segments[1], (script.segments[0] as Extract<Segment, { kind: 'beats' }>).beats.map(b => b.event.type)])
      .toEqual([['beats', 'cutIn', 'beats'], { kind: 'cutIn', recipes: [evo.id] }, ['hit', 'evolution_start']]);
  });

  it('two evolutions at once share one cut-in', () => {
    const [a, b] = WEAPON_EVOLUTIONS;
    expect(runScript([ev('evolution_start', { text: a.name }), ev('evolution_start', { text: b.name })]).segments.filter(s => s.kind === 'cutIn')).toEqual([{ kind: 'cutIn', recipes: [a.id, b.id] }]);
  });

  it('skipCutIn omits the blocking Evolution cut-in when the fight already ended while keeping lethal beats intact', () => {
    const evo = WEAPON_EVOLUTIONS[0];
    const script = runScript([ev('hit', { amount: 5, slots: [0, 1, 2] }), ev('evolution_start', { text: evo.name, slots: [1] }), ev('hit', { amount: 10, text: evo.name }), ev('foe_defeated')], { skipCutIn: true });
    expect(script.segments.map(s => s.kind)).toEqual(['beats']);
    expect((script.segments[0] as Extract<Segment, { kind: 'beats' }>).beats.map(b => b.event.type)).toEqual(expect.arrayContaining(['hit', 'foe_defeated']));
  });

  it('with effects off everything is text, at once, and nothing holds the clock', () => {
    const script = runScript([ev('hit', { amount: 5, slots: [0, 1, 2] }), ev('blast', { amount: 2, text: '1', slots: [3] })], { reduced: true });
    const beats = script.segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
    expect([scriptHoldMs(script), beats.every(b => b.quiet && b.at === 0 && b.land === 0), beats.map(b => b.label)]).toEqual([0, true, ['7 DMG', 'BLAST +2']]);
  });

  it('a nonsense tempo falls back to the default step', () => {
    const at = (gridMs: number) => beatsOf([ev('hit', { amount: 1, slots: [0, 1, 2] }), ev('coins', { amount: 1 })], { gridMs })[1].at;
    expect([at(Number.NaN), at(0), at(80) > at(FX_TIMING.gridMs)]).toEqual([at(FX_TIMING.gridMs), at(FX_TIMING.gridMs), true]);
  });
});

describe('the engine says where things happened', () => {
  const base = () => startFight({ save: { selectedFighter: 'Axolotl' }, features: ['hearts', 'gear'] });
  const noFx = (over: Partial<WeaponEffectResult>): WeaponEffectResult => ({
    explosiveCards: [], laserCards: [], laserCount: 0, fireCards: [], ricochetCards: [], ricochetCount: 0, autoMatchedSets: [],
    bonusPoints: 0, bonusMoney: 0, bonusTime: 0, bonusHealing: 0, bonusHints: 0, bonusCoins: 0, boardGrowth: 0, notifications: [], timeGainTriggered: false, ...over,
  });

  it("a Set's hit names the slots of its three cards", () => {
    const s = base();
    const set = findSet(s)!;
    expect(eventsOf(runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) }), 'hit')[0].slots).toEqual(set.map(c => s.board.findIndex(b => b.id === c.id)));
  });

  it('a blast the board rolled routes through canonical destroyCards with its cards and exact collateral damage (nothing dealt twice)', () => {
    const s = base();
    const set = findSet(s)!;
    const collateral = s.board.filter(c => !set.includes(c)).slice(0, 2);
    const cards = [...set, ...collateral];
    const next = runReducer(s, { type: 'MATCH', cards, rewards: cards.map(c => ({ cardId: c.id, points: 1 })), effects: noFx({ explosiveCards: collateral }) });
    const [blast] = eventsOf(next, 'blast');
    expect([blast.amount, blast.slots, blast.cards, s.foeHp - next.foeHp]).toEqual([20, collateral.map(c => s.board.findIndex(b => b.id === c.id)), collateral, (eventsOf(next, 'hit')[0].amount ?? 0) + (blast.amount ?? 0)]);
  });

  it('a blast from a rule names the cards it destroyed and the damage it dealt', () => {
    const s = withWeapons(base(), relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'random', count: 2 } }] }]));
    const set = findSet(s)!;
    const next = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
    const [blast] = eventsOf(next, 'blast');
    expect([(blast.amount ?? 0) > 0, blast.slots?.length, blast.cards!.map(c => c!.id)]).toEqual([true, 2, blast.slots!.map(i => s.board[i].id)]);
    for (const i of blast.slots!) expect(next.board[i].id).not.toBe(s.board[i].id);
  });

  it('marks what happens on the fight clock, and nothing else', () => {
    const idle = withWeapons(base(), relic([{ trigger: { on: 'idle', ms: 1000 }, effects: [{ do: 'damage', amount: 2 }], callout: 'Tick!' }]));
    const onClock = tick(idle, 1500).events.filter(e => e.id > idle.eventSeq);
    const set = findSet(idle)!;
    expect([onClock.length > 0 && onClock.every(e => e.clock === true), runReducer(idle, { type: 'MATCH', cards: set, rewards: plainRewards(set) }).events.filter(e => e.id > idle.eventSeq).some(e => e.clock)]).toEqual([true, false]);
  });

  it('fire, growth, armor and links say which cards', () => {
    const s = withWeapons(base(), relic([{
      trigger: { on: 'set' as const },
      effects: [{ do: 'ignite' as const, count: 1 }, { do: 'growBoard' as const, count: 1 }, { do: 'makeSticky' as const, target: 'random' as const, count: 1, extraHealth: 1, bounty: 3, asPinata: true }, { do: 'link' as const, count: 1 }],
    }]));
    const set = findSet(s)!;
    const next = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
    expect([eventsOf(next, 'fire')[0].slots?.length, eventsOf(next, 'grow')[0].slots, eventsOf(next, 'pinata')[0].slots?.length, eventsOf(next, 'link')[0].slots?.length]).toEqual([1, [s.board.length], 1, 2]);
  });
});

describe('the stage', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const Harness: React.FC<{ onFx: (fx: ReturnType<typeof useFightFx>) => void; reduced?: boolean; onSegment?: () => number }> = ({ onFx, reduced, onSegment }) => {
    const anchors = useAnchors();
    const fx = useFightFx({ anchors, reduced, onSegment });
    onFx(fx);
    return <FxStage fx={fx} anchors={anchors} size={{ w: 375, h: 700 }} />;
  };

  it('holds the clock while a cascade plays, takes the damage off the bar as it lands, then lets go', () => {
    let fx!: ReturnType<typeof useFightFx>;
    const view = render(<Harness onFx={f => (fx = f)} />);
    const script = runScript([ev('hit', { amount: 12, slots: [0, 1, 2] }), ev('blast', { amount: 3, text: '1', slots: [4] })]);
    act(() => fx.play(script));
    expect([fx.busy, fx.pendingDamage, view.queryAllByTestId('floater-tier-1').length]).toEqual([true, 15, 0]);
    act(() => { jest.advanceTimersByTime(flightFor(FX_TIMING.gridMs) + 5); });
    expect([fx.pendingDamage, view.queryAllByTestId('floater-tier-1').length]).toEqual([3, 1]);
    act(() => { jest.advanceTimersByTime(scriptHoldMs(script)); });
    expect([fx.busy, fx.pendingDamage]).toEqual([false, 0]);
    act(() => { jest.advanceTimersByTime(3000); });
    expect(fx.beats).toHaveLength(0);
  });

  it('waits for the band: when its note is late, every landing is as late, and the cards still leave at once', () => {
    let fx!: ReturnType<typeof useFightFx>;
    render(<Harness onFx={f => (fx = f)} onSegment={() => 40} />);
    act(() => fx.play(runScript([ev('hit', { amount: 12, slots: [0, 1, 2], cards: [{ id: 'c1' } as unknown as Card, null, null] })])));
    const flight = flightFor(FX_TIMING.gridMs);
    act(() => { jest.advanceTimersByTime(1); });
    expect(fx.ghosts[0]).toMatchObject({ broken: true, how: 'throw', ms: flight + 40 - 16 });
    act(() => { jest.advanceTimersByTime(flight + 5); });
    expect(fx.pendingDamage).toBe(12);
    act(() => { jest.advanceTimersByTime(40); });
    expect([fx.pendingDamage, fx.beats[0].landed]).toEqual([0, true]);
  });

  it('with effects off nothing waits and the numbers still show', () => {
    let fx!: ReturnType<typeof useFightFx>;
    const view = render(<Harness onFx={f => (fx = f)} reduced />);
    act(() => fx.play(runScript([ev('hit', { amount: 4, slots: [0, 1, 2] })], { reduced: true })));
    expect(fx.busy).toBe(false);
    act(() => { jest.advanceTimersByTime(20); });
    expect([view.getAllByTestId('floater-tier-0').length, fx.pendingDamage]).toEqual([1, 0]);
  });

  it('an evolution holds the clock until its cut-in is dismissed', () => {
    const evo = WEAPON_EVOLUTIONS[0];
    const { result } = renderHook(() => useFightFx({ anchors: useAnchors() }));
    act(() => result.current.play(runScript([ev('evolution_start', { text: evo.name })])));
    act(() => { jest.advanceTimersByTime(5000); });
    expect([result.current.cutIn?.recipes, result.current.busy]).toEqual([[evo.id], true]);
    act(() => result.current.dismissCutIn());
    act(() => { jest.advanceTimersByTime(50); });
    expect([result.current.cutIn, result.current.busy]).toEqual([null, false]);
  });

  it('the cut-in names the single-weapon evolution, what it does and closes on a tap after the 220ms guard', () => {
    const [evo, onDone] = [WEAPON_EVOLUTIONS[0], jest.fn()];
    const view = render(<EvolutionCutIn evolutions={[{ evolution: evo, durationSec: 20 }]} weapons={[]} size={{ w: 375, h: 700 }} onDone={onDone} />);
    expect([Boolean(view.getByText(evo.name)), Boolean(view.getByText(evo.summary)), Boolean(view.getByText('PERMANENT')), view.queryByText('20s ACTIVE')]).toEqual([true, true, true, null]);
    fireEvent.press(view.getByTestId('evolution-cutin'));
    act(() => { jest.advanceTimersByTime(200); });
    expect(onDone).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(100); });
    fireEvent.press(view.getByTestId('evolution-cutin'));
    act(() => { jest.advanceTimersByTime(400); });
    expect(onDone).toHaveBeenCalledTimes(1);
  });
});

describe('Wave 4 Lane B VFX, Explosions, Flashes, Shakes & Beams ([FX-03,11,15,16,17,18,19])', () => {
  afterEach(() => { ScreenShakeStorage.set(true); ScreenFlashStorage.set(true); jest.useRealTimers(); });

  describe('[FX-03] foe_strike catalog fix & hitKind tagging', () => {
    it('removes shake and foe bump from foe_strike so the attacking foe never self-flinches', () => {
      const r = EVENT_FX.foe_strike!;
      expect([r.shake, r.bump, r.enemy, r.fighter]).toEqual([undefined, ['hearts'], 'attack', 'pain']);
    });

    it('tags attack events with throw/blast/zap hitKind and maps combat shake patterns cleanly', () => {
      expect(['hit', 'rainbow', 'parry', 'blast', 'pinata_break', 'trap_sprung', 'laser', 'ricochet', 'link_burst'].map(t => hitKindOf(t as RunEventType)))
        .toEqual(['throw', 'throw', 'throw', 'blast', 'blast', 'blast', 'zap', 'zap', 'zap']);
      expect([combatShakeKindOf('foe_strike', 0), combatShakeKindOf('blast', 0), combatShakeKindOf('hit', 3), combatShakeKindOf('perfect_parry', 0), combatShakeKindOf('hit', 0)])
        .toEqual(['small', 'medium', 'large', 'large', null]);
    });

    it('skips Anchor.jump on foe by default ([FX-01]) and honors quiet/reducedMotion ([FX-14])', () => {
      expect([shouldSkipAnchorJump('foe'), shouldSkipAnchorJump('foe', { skipFoeJump: false }), shouldSkipAnchorJump('coins'), shouldSkipAnchorJump('coins', { quiet: true }), shouldSkipAnchorJump('coins', { reducedMotion: true })])
        .toEqual([true, false, false, true, true]);
      const view = render(<AnchorsProvider value={makeStubAnchors()} quiet={false}><Anchor name="foe" testID="anchor-foe" /><Anchor name="coins" testID="anchor-coins" /></AnchorsProvider>);
      expect([Boolean(view.getByTestId('anchor-foe')), Boolean(view.getByTestId('anchor-coins'))]).toEqual([true, true]);
    });
  });

  describe('[FX-11] thrown Ghost physics, pointerEvents & curved SwishRibbon', () => {
    it('exports exaggerated pullback, ±42° bank, 1.18/0.86 velocity stretch & tier hitstop hold', () => {
      expect([THROW_PHYSICS.drawBack, THROW_PHYSICS.bankDeg, THROW_PHYSICS.stretchPeakY, THROW_PHYSICS.squashPeakX, ghostHitstopHoldMs(0, 'hit'), ghostHitstopHoldMs(3, 'hit'), ghostHitstopHoldMs(3, 'perfect_parry')]).toEqual([16, 42, 1.18, 0.86, 48, 136, 145]);
    });

    it('sets pointerEvents="none" on thrown and breaking ghosts while preserving unbroken cover protection', () => {
      const [rect, card] = [{ x: 20, y: 300, w: 84, h: 112 }, mkCard('g1')];
      expect([
        render(<Ghost rect={rect} card={card} broken={false} how="throw" color="#F0483E" to={{ x: 260, y: 90 }} order={0} />).getByTestId('fx-ghost').props.pointerEvents,
        render(<Ghost rect={rect} card={card} broken={false} how="shatter" color="#FF7A1A" />).getByTestId('fx-ghost').props.pointerEvents,
        render(<Ghost rect={rect} card={card} broken how="shatter" color="#FF7A1A" />).getByTestId('fx-ghost').props.pointerEvents,
      ]).toEqual(['none', 'auto', 'none']);
    });

    it('renders curved color-matched SwishRibbon behind flying thrown ghosts on FxStage', () => {
      const fx = stubFx({ ghosts: [{ key: 'e1:0', beat: 'e1', slot: 0, card: mkCard('thrown-1'), broken: true, how: 'throw' as const, color: '#9333EA', order: 0, ms: 240 }] });
      const view = render(<FxStage fx={fx} anchors={gridAnchors([0], 360)} size={{ w: 375, h: 700 }} />);
      expect([view.getAllByTestId('fx-swish-ribbon').length, view.getByTestId('fx-ghost').props.pointerEvents]).toEqual([1, 'none']);
    });
  });

  describe('[FX-15] edge-spawned contracting Starburst, hollow Ring & asymmetric Ticks', () => {
    it('computes left contact edge spawn and clamps proportional starburst size to [34..128]', () => {
      expect(impactEdgeOf({ x: 200, y: 100, w: 80, h: 60 })).toEqual({ x: 200 + 80 * 0.16, y: 100 + 60 * 0.46 });
      expect([STARBURST_DEFAULT_MS, leadStarburstSize({ x: 0, y: 0, w: 36, h: 36 }, 0), leadStarburstSize({ x: 0, y: 0, w: 80, h: 80 }, 1), leadStarburstSize({ x: 0, y: 0, w: 220, h: 220 }, 3)]).toEqual([220, 34, 69, 128]);
    });

    it('uses deterministic asymmetric ray counts per tier and hollow ink-outlined Ring', () => {
      expect([TICK_RAYS[0].length, TICK_RAYS[1].length, TICK_RAYS[2].length, TICK_RAYS[3].length]).toEqual([5, 6, 6, 7]);
      expect(new Set(TICK_RAYS[1].slice(1).map((r, i) => r.deg - TICK_RAYS[1][i].deg)).size).toBeGreaterThan(1);
      const ringView = render(<Ring at={{ x: 100, y: 100 }} size={64} color="#F0483E" width={4} />);
      expect(ringView.getByTestId('fx-ring')).toBeTruthy();
      const circles = ringView.UNSAFE_getAllByType('Circle' as never);
      expect([circles.length, circles[0].props.fill, circles[0].props.stroke, circles[1].props.stroke]).toEqual([2, 'none', '#161412', '#F0483E']);
    });
  });

  describe('[FX-16] 4-stage Explosion primitive capped <= 24 particles', () => {
    it('enforces global particle ceiling <= 24 across any number of blasted slots', () => {
      expect([MAX_EXPLOSION_EMBERS, EXPLOSION_TIMING.flashMs, EXPLOSION_TIMING.totalMs]).toEqual([24, 32, 380]);
      for (const slots of [1, 2, 3, 4, 5, 6, 9, 12, 18, 30]) {
        const total = Array.from({ length: slots }, (_, i) => explosionSlotBudgets(slots, i)).reduce((n, b) => n + b.cloudBudget + b.emberBudget, 0);
        expect(total > 0 && total <= 24).toBe(true);
      }
    });

    it('renders all 4 stages (Flash, Fireball, Black Smoke, Embers) and caps 6-card blasts <= 24', () => {
      const single = render(<Explosion rect={{ x: 40, y: 200, w: 84, h: 108 }} color="#FF7A1A" />);
      expect([Boolean(single.getByTestId('fx-explosion')), Boolean(single.getByTestId('fx-explosion-flash')), Boolean(single.getByTestId('fx-explosion-fireball')), single.getAllByTestId('fx-explosion-smoke').length, single.getAllByTestId('fx-explosion-ember').length]).toEqual([true, true, true, 4, 6]);
      const [blastBeat] = beatsOf([ev('blast', { amount: 18, text: '6', slots: [0, 1, 2, 3, 4, 5] })]);
      const stageView = render(<FxStage fx={stubFx({ pendingDamage: 18, beats: [blastBeat] })} anchors={gridAnchors([0, 1, 2, 3, 4, 5])} size={{ w: 375, h: 700 }} dopamineMax={false} />);
      expect(stageView.getAllByTestId('fx-explosion')).toHaveLength(6);
      expect(stageView.getAllByTestId('fx-explosion-smoke').length + stageView.getAllByTestId('fx-explosion-ember').length).toBeLessThanOrEqual(24);
    });
  });

  describe('[FX-17] ChiaroscuroFlash, ScreenFlashStorage & EvolutionBanner exit speed', () => {
    it('persists ScreenFlashStorage in MMKV and gates MegaFlash & EvolutionCutIn flashes', () => {
      expect([CHIAROSCURO_FLASH_MS.totalMs, chiaroscuroDistanceScale(375), chiaroscuroDistanceScale(480), ScreenFlashStorage.get()]).toEqual([112, 0.78, 1.0, true]);
      const seen: boolean[] = [];
      const unsub = ScreenFlashStorage.subscribe(v => seen.push(v));
      const onView = render(<MegaFlash trigger={1} stageW={375} />);
      expect([Boolean(onView.getByTestId('mega-flash')), Boolean(onView.getByTestId('mega-flash-dark')), Boolean(onView.getByTestId('mega-flash-bright'))]).toEqual([true, true, true]);
      act(() => ScreenFlashStorage.set(false));
      expect([ScreenFlashStorage.get(), seen, onView.queryByTestId('mega-flash'), render(<ChiaroscuroFlash trigger={1} enabled={false} />).queryByTestId('chiaroscuro-flash')]).toEqual([false, [false], null, null]);
      const cutOff = render(<EvolutionCutIn evolutions={[{ evolution: WEAPON_EVOLUTIONS[0], durationSec: 18 }]} weapons={[]} size={{ w: 375, h: 700 }} onDone={jest.fn()} />);
      expect(cutOff.queryByTestId('evolution-cutin-flash')).toBeNull();
      act(() => ScreenFlashStorage.set(true));
      expect(cutOff.getByTestId('evolution-cutin-flash')).toBeTruthy();
      unsub();
    });

    it('makes EvolutionBanner exit faster than enter with zero horizontal slide ([FX-14])', () => {
      expect(EVOLUTION_BANNER_TIMING.exitMs).toBeLessThan(EVOLUTION_BANNER_TIMING.enterMs);
      expect(render(<EvolutionBanner name="Solar Flare" icon="lorc/crystal-shine" text="Blasts burn." seconds={30} seq={1} />).getByTestId('evolution-banner')).toBeTruthy();
    });
  });

  describe('[FX-18] useCombatShake deterministic pattern-varied shake & ScreenShakeStorage', () => {
    it('differentiates small (vertical-only), medium (X+Y), and large (X+Y+roll) with monotonic ×0.7 decay', () => {
      expect([COMBAT_SHAKE_DECAY, viewportShakeScale(200), viewportShakeScale(375), viewportShakeScale(900)]).toEqual([0.7, 0.75, 1, 1.5]);
      expect(COMBAT_SHAKE_SPECS).toEqual({
        small: { ampX: 0, ampY: 3, rollDeg: 0, legs: 4, totalMs: 110 },
        medium: { ampX: 6, ampY: 4, rollDeg: 0, legs: 5, totalMs: 180 },
        large: { ampX: 10, ampY: 6, rollDeg: 0.7, legs: 6, totalMs: 260 },
      });
      const seq = geometricShakeSequence(10, 5, 0.7, -1);
      expect([seq, geometricShakeSequence(10, 5, 0.7, -1)]).toEqual([[-10, 7, -4.9, 3.43, -2.401, 0], seq]);
      for (let i = 1; i < seq.length; i++) expect(Math.abs(seq[i])).toBeLessThan(Math.abs(seq[i - 1]));

      const [smallPlan, largePlan] = [buildCombatShakePlan('small', 375, 1), buildCombatShakePlan('large', 375, 1)];
      expect([smallPlan.xs.every(v => v === 0), smallPlan.rolls.every(v => v === 0), Math.abs(smallPlan.ys[0]), smallPlan.durations.reduce((a, b) => a + b, 0)]).toEqual([true, true, 3, 110]);
      expect([Math.abs(largePlan.xs[0]), Math.abs(largePlan.ys[0]), Math.abs(largePlan.rolls[0]), largePlan.durations.reduce((a, b) => a + b, 0)]).toEqual([10, 6, 0.7, 260]);
    });

    it('persists ScreenShakeStorage and short-circuits useCombatShake when disabled', () => {
      const seen: boolean[] = [];
      const unsub = ScreenShakeStorage.subscribe(v => seen.push(v));
      const { result } = renderHook(() => useCombatShake({ stageW: 375 }));
      let fired = false;
      act(() => { fired = result.current.triggerCombatShake('medium', 375); });
      expect(fired).toBe(true);
      act(() => ScreenShakeStorage.set(false));
      expect([ScreenShakeStorage.get(), seen]).toEqual([false, [false]]);
      act(() => { fired = result.current.triggerCombatShake('large', 375); });
      expect(fired).toBe(false);
      ScreenShakeStorage.set(true);
      const { result: reducedHook } = renderHook(() => useCombatShake({ reduced: true }));
      act(() => { fired = reducedHook.current.triggerCombatShake('small', 375); });
      expect(fired).toBe(false);
      unsub();
    });
  });

  describe('[FX-19] 2-frame snap Beam, 30 Hz flicker & endpoint sparks', () => {
    it('snaps Beam in 24–32 ms with 30 Hz flicker and mounts endpoint Ticks sparks on FxStage', () => {
      expect(BEAM_TIMING.growMs >= 24 && BEAM_TIMING.growMs <= 32 && BEAM_TIMING.zapGrowMs > BEAM_TIMING.growMs && BEAM_TIMING.flickerHz === 30).toBe(true);
      const view = render(<FxStage fx={stubFx({ beats: beatsOf([ev('laser', { amount: 12, text: '3', slots: [3, 4, 5] })]) })} anchors={gridAnchors([3, 4, 5], 150)} size={{ w: 375, h: 700 }} dopamineMax={false} />);
      expect([view.getAllByTestId('fx-beam').length, view.getAllByTestId('fx-beam-spark').length]).toEqual([1, 1]);
    });
  });

  describe('[FX-20] Positive enemy damage callouts (zero red, zero minus sign)', () => {
    const RED_HEXES = new Set(['#F0483E', '#C93B36', '#B91C1C', '#9F1239', '#C83B35']);

    it('emits positive DMG labels with zero minus signs and non-red colors on every enemy-damage event', () => {
      expect([RED_HEXES.has(FX_COLOR.hit.toUpperCase()), RED_HEXES.has(FX_COLOR.fire.toUpperCase())]).toEqual([false, false]);
      for (const type of ['hit', 'rainbow', 'blast', 'laser', 'ricochet', 'pinata_break', 'surge_hit', 'board_wipe', 'links_snapped'] as RunEventType[]) {
        const row = EVENT_FX[type]!;
        const label = row.label?.(ev(type, { amount: 14 })) ?? '';
        expect(!RED_HEXES.has(row.color.toUpperCase()) && (!row.labelColor || !RED_HEXES.has(row.labelColor.toUpperCase())) && label.includes('14 DMG') && !/[-−]/.test(label)).toBe(true);
      }
      expect([EVENT_FX.hurt?.label?.(ev('hurt', { amount: 1 })), EVENT_FX.hurt?.labelColor, EVENT_FX.storm_backlash?.label?.(ev('storm_backlash')), EVENT_FX.viper_overextend?.label?.(ev('viper_overextend'))])
        .toEqual(['−1♥', FX_COLOR.sour, 'BACKLASH −1♥', 'OVEREXTENDED −1♥']);
    });

    it('splits positive lead damage labels cleanly into celebratory numbers and DMG tags without minus signs', () => {
      for (const [input, expected] of [
        ['14 DMG', { word: null, number: '14', unit: 'DMG' }], ['MEGA 60 DMG', { word: 'MEGA', number: '60', unit: 'DMG' }],
        ['RAINBOW 18 DMG', { word: 'RAINBOW', number: '18', unit: 'DMG' }], ['MEGA RAINBOW 254 DMG', { word: 'MEGA RAINBOW', number: '254', unit: 'DMG' }],
        ['STARFALL 5.2K DMG', { word: 'STARFALL', number: '5.2K', unit: 'DMG' }], ['Overheal! 7 DMG', { word: 'Overheal!', number: '7', unit: 'DMG' }],
      ] as [string, ReturnType<typeof leadParts>][]) expect(leadParts(input)).toEqual(expected);
    });

    it('renders lead Stamp and Starburst with positive emerald/gold colors and zero crimson fills', () => {
      const stampView = render(<Stamp at={{ x: 240, y: 80 }} text="14" unit="DMG" color={FX_COLOR.hit} tier={1} bigTier={1} lead maxX={375} />);
      const textNode = stampView.getByText('14');
      expect(stampView.getByText('DMG')).toBeTruthy();
      const flat = Array.isArray(textNode.props.style) ? Object.assign({}, ...textNode.props.style.filter(Boolean)) : textNode.props.style;
      expect([RED_HEXES.has(String(flat.color).toUpperCase()), String(flat.color).toUpperCase()]).toEqual([false, '#148A52']);
      for (const poly of [...stampView.UNSAFE_getAllByType('Polygon' as never), ...render(<Starburst at={{ x: 240, y: 80 }} size={72} color={FX_COLOR.hit} bigTier={1} />).UNSAFE_getAllByType('Polygon' as never)]) {
        expect(RED_HEXES.has(String(poly.props.fill ?? '').toUpperCase())).toBe(false);
      }
    });

    it('matches the lead enemy damage stamp to the full Damage Bar turnDamage (including after-effects) without double-counting HP drain', () => {
      const cascade = runScript([ev('hit', { amount: 14, slots: [0, 1, 2] }), ev('blast', { amount: 18, text: '2', slots: [3, 4] }), ev('laser', { amount: 12, text: '3', slots: [5, 6, 7] }), ev('ricochet', { amount: 9, text: '2', slots: [8] })]);
      const beats = cascade.segments.flatMap(s => (s.kind === 'beats' ? s.beats : []));
      expect([beats.map(b => b.label), beats.map(b => b.damage), scriptDamage(cascade)]).toEqual([['MEGA 53 DMG', 'BLAST +18', 'LASER +12', 'RICOCHET +9'], [14, 18, 12, 9], 53]);
      const tdBeats = beatsOf([ev('hit', { amount: 6.4, slots: [0, 1, 2] }), ev('blast', { amount: 12.4, text: '2', slots: [3, 4] })], { turnDamage: 19 });
      expect([tdBeats[0].label, tdBeats[1].label, beatsOf([ev('blast', { amount: 12, text: '2', slots: [3, 4] })])[0].label]).toEqual(['19 DMG', 'BLAST +12.4', 'BLAST 12 DMG']);
    });

    it('sequences card_revealed strictly after Blast Powder explosions, locks cardReveal audio to reveal midpoint, and obeys FX_BUDGET', () => {
      const fd = mkCard('fd-1', 'oval', 'red', 2, { isFaceDown: true });
      for (const gridMs of [40, 53.6, 62.5, 75, 100, 120]) {
        const script = runScript([ev('hit', { amount: 10, slots: [0, 1, 2], cards: [fd, fd, fd] }), ev('blast', { amount: 8, text: '2', slots: [3, 4], cards: [fd, fd] }), ev('card_revealed', { amount: 1, slots: [2], cards: [fd] })], { gridMs });
        expect(scriptHoldMs(script)).toBeLessThanOrEqual(FX_BUDGET.maxCascadeMs);
        const seg = script.segments[0] as Extract<Segment, { kind: 'beats' }>;
        const [blast, reveal] = [seg.beats.find(b => b.event.type === 'blast')!, seg.beats.find(b => b.event.type === 'card_revealed')!];
        expect([reveal.label, reveal.at >= blast.at + FX_BUDGET.ghostBreakMs.shatter, reveal.land === reveal.at + CARD_FLIP_MIDPOINT_MS, reveal.cue === reveal.land]).toEqual(['FLIPPED!', true, true, true]);
        const revealSound = soundsFor(seg.events, { weapons: WEAPONS.map(w => w.id), combo: 1 }).find(s => s.kind === 'cue' && s.name === 'cardReveal');
        expect(revealSound?.kind).toBe('cue');
        if (revealSound?.kind === 'cue') expect(revealSound.slot * seg.stride * gridMs + (revealSound.after ?? 0)).toBeCloseTo(reveal.cue, 5);
      }
    });

    it('emits card_revealed after explosions on Sunny Gecko 1-4 when a valid match flips a surviving face-down card', () => {
      const baseSave = createSaveBefore('1-5');
      let run = createRun(getLevel('1-4')!, { ...baseSave, armory: [...new Set([...baseSave.armory, 'blast-powder'])], charms: ['blast-powder'] }, { seed: 4242 });
      let revealedEvent: RunEvent | undefined;
      let [hitIdx, blastIdx, revealIdx] = [-1, -1, -1];
      for (let step = 0; step < 8 && run.status === 'playing'; step++) {
        run = runReducer(run, { type: 'TICK', ms: 100 });
        const hadFaceDown = run.board.some(c => c.isFaceDown);
        const set = findBoardSet(run.board.filter(c => !c.isFaceDown && !c.isDud && !run.replacing.includes(c.id)), run.attributes);
        if (!set) break;
        const prevCount = run.events.length;
        run = runReducer(run, { type: 'MATCH', cards: set });
        if (hadFaceDown) {
          const fresh = run.events.slice(prevCount);
          revealedEvent = fresh.find(e => e.type === 'card_revealed');
          hitIdx = fresh.findIndex(e => e.type === 'hit' || e.type === 'rainbow' || e.type === 'surge_hit');
          blastIdx = fresh.findIndex(e => e.type === 'blast');
          revealIdx = fresh.findIndex(e => e.type === 'card_revealed');
          if (revealedEvent) break;
        }
        if (run.replacing.length > 0) {
          run = runReducer(run, { type: 'REPLACE', ids: [...run.replacing] });
        }
      }
      expect(revealedEvent).toBeDefined();
      expect(revealIdx > hitIdx && (blastIdx < 0 || revealIdx > blastIdx)).toBe(true);
      expect([(revealedEvent!.slots?.length ?? 0) >= 1, revealedEvent!.cards?.[0]?.isFaceDown, run.board[revealedEvent!.slots![0]]?.isFaceDown]).toEqual([true, true, false]);
    });

    it('staggers multi-slot blast ghosts one by one inside FX_BUDGET and forwards popDelaysMs/popSlots to fightAudio', () => {
      jest.useFakeTimers();
      try {
        const waveSlots = [0, 3, 6, 10, 8, 5, 2];
        const cards = waveSlots.map(s => mkCard(`b-${s}`, 'oval', 'red', 1));
        const script = runScript([
          ev('hit', { amount: 14, slots: [1, 4, 7], cards: [mkCard('h1', 'oval', 'red', 1), mkCard('h4', 'oval', 'green', 2), mkCard('h7', 'oval', 'purple', 3)] }),
          ev('blast', { amount: 28, text: '7', slots: waveSlots, cards, source: 'w0:blast-powder#0' }),
        ]);
        expect(scriptHoldMs(script)).toBeLessThanOrEqual(FX_BUDGET.maxCascadeMs);
        const seg = script.segments[0] as Extract<Segment, { kind: 'beats' }>;
        const blast = seg.beats.find(b => b.event.type === 'blast')!;
        expect(blast.slotDelays).toHaveLength(7);
        const lastDelay = blast.slotDelays![6];
        expect(blast.at + lastDelay + FX_BUDGET.ghostBreakMs.shatter + FX_BUDGET.ghostSlackMs).toBeLessThanOrEqual(FX_BUDGET.maxBoardSettleMs);

        const blastSound = soundsFor(seg.events, { weapons: ['blast-powder'], combo: 2 }).find(s => s.kind === 'cue' && s.name === 'blast');
        expect(blastSound?.kind).toBe('cue');
        if (blastSound?.kind === 'cue') {
          expect(blastSound.popDelaysMs).toEqual(blast.slotDelays);
          expect(blastSound.popSlots).toEqual(waveSlots);
        }

        const { result } = renderHook(() => useFightFx({ anchors: makeStubAnchors() }));
        act(() => { result.current.play(script); });

        // At blast.at, only the first domino card (slot 0) has started breaking; slot 2 is still intact
        act(() => { jest.advanceTimersByTime(Math.ceil(blast.at) + 1); });
        const snapStart = result.current.getStageSnapshot!();
        expect(snapStart.ghosts.find(g => g.beat === blast.key && g.slot === 0)?.broken).toBe(true);
        expect(snapStart.ghosts.find(g => g.beat === blast.key && g.slot === 2)?.broken).toBe(false);

        // Halfway through the wave, early slots are broken while the final slot is still waiting
        act(() => { jest.advanceTimersByTime(Math.floor(lastDelay / 2)); });
        const snapMid = result.current.getStageSnapshot!();
        expect(snapMid.ghosts.find(g => g.beat === blast.key && g.slot === 3)?.broken).toBe(true);
        expect(snapMid.ghosts.find(g => g.beat === blast.key && g.slot === 2)?.broken).toBe(false);

        // By FX_BUDGET.maxBoardSettleMs, every single blast ghost has finished and cleared
        act(() => { jest.advanceTimersByTime(FX_BUDGET.maxBoardSettleMs); });
        expect(result.current.getStageSnapshot!().ghosts.filter(g => g.beat === blast.key)).toHaveLength(0);
      } finally {
        jest.useRealTimers();
      }
    });

    it('staggers multi-slot wildfire Burn ghosts one by one inside FX_BUDGET and forwards popDelaysMs/popSlots to fire audio', () => {
      jest.useFakeTimers();
      try {
        const waveSlots = [9, 11, 7, 5, 3, 1];
        const cards = waveSlots.map(s => mkCard(`f-${s}`, 'diamond', 'red', 1));
        const script = runScript([
          ev('hit', { amount: 14, slots: [0, 10, 2], cards: [mkCard('h0', 'diamond', 'red', 1), mkCard('h10', 'oval', 'red', 2), mkCard('h2', 'squiggle', 'red', 3)] }),
          ev('fire', { amount: 6, slots: waveSlots, source: 'w3:flint-spark#0' }),
          ev('hit', { amount: 24, text: 'Burn', slots: waveSlots, cards, source: 'w3:flint-spark#0' }),
        ]);
        expect(scriptHoldMs(script)).toBeLessThanOrEqual(FX_BUDGET.maxCascadeMs);
        const seg = script.segments[0] as Extract<Segment, { kind: 'beats' }>;
        const fireBeat = seg.beats.find(b => b.event.type === 'fire')!;
        const burnBeat = seg.beats.find(b => b.event.type === 'hit' && b.event.text === 'Burn')!;
        expect(fireBeat.slotDelays).toHaveLength(6);
        expect(burnBeat.slotDelays).toHaveLength(6);
        const lastDelay = burnBeat.slotDelays![5];
        expect(burnBeat.at + lastDelay + FX_BUDGET.ghostBreakMs.shatter + FX_BUDGET.ghostSlackMs).toBeLessThanOrEqual(FX_BUDGET.maxBoardSettleMs);

        const fireSound = soundsFor(seg.events, { weapons: ['flint-spark'], combo: 2 }).find(s => s.kind === 'cue' && s.name === 'fire');
        expect(fireSound?.kind).toBe('cue');
        if (fireSound?.kind === 'cue') {
          expect(fireSound.popDelaysMs).toEqual(fireBeat.slotDelays);
          expect(fireSound.popSlots).toEqual(waveSlots);
        }

        const { result } = renderHook(() => useFightFx({ anchors: makeStubAnchors() }));
        act(() => { result.current.play(script); });

        act(() => { jest.advanceTimersByTime(Math.ceil(burnBeat.at) + 1); });
        const snapStart = result.current.getStageSnapshot!();
        expect(snapStart.ghosts.find(g => g.beat === burnBeat.key && g.slot === 9)?.broken).toBe(true);
        expect(snapStart.ghosts.find(g => g.beat === burnBeat.key && g.slot === 1)?.broken).toBe(false);

        act(() => { jest.advanceTimersByTime(FX_BUDGET.maxBoardSettleMs); });
        expect(result.current.getStageSnapshot!().ghosts.filter(g => g.beat === burnBeat.key)).toHaveLength(0);
      } finally {
        jest.useRealTimers();
      }
    });
  });
});
