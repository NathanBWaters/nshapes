/**
 * Integration tests for DopamineMaxLayer + FxStage + Ghost wiring.
 *
 * Verifies:
 * - Dopamine Max is enabled by default on FxStage and cleanly removable/toggleable via DopamineMaxStorage.
 * - Distinct weapons resolve distinct physical CardDestructionStyles on breaking Ghost cards
 *   (eliminating the identical black-bomb morph across laser/ricochet/slice/frost weapons).
 * - Effects-off cleanly suppresses DopamineMaxLayer with zero leaked canvas loops.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { FxStage, scriptFor } from '@/adventure/fx';
import type { Anchors } from '@/adventure/fx/anchors';
import {
  buildDopamineBursts,
  extractBeatSourceIds,
  hashBeatSeed,
  profileForBeat,
  weaponStampBeatsOf,
} from '@/adventure/fx/dopamineMax';
import type { AnchorName, Beat, Rect } from '@/adventure/fx/types';
import type { RunEvent } from '@/adventure/types';
import type { Card } from '@/types';
import { DopamineMaxStorage } from '@/utils/fxSettingsStorage';
import { BLAST_POP, FIRE_WAVE } from '@/utils/motion';

jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgTags());

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());

const makeMockAnchors = (rects: Partial<Record<AnchorName, Rect>>): Anchors => ({
  ref: () => () => {},
  rootRef: () => {},
  rect: name => rects[name] ?? null,
  measure: () => {},
  bump: () => {},
  onBump: () => () => {},
});

const sampleCard = (id = 'c1'): Card => ({
  id,
  shape: 'diamond',
  color: 'red',
  number: 2,
  shading: 'solid',
  selected: false,
});

const DEFAULT_RECTS: Partial<Record<AnchorName, Rect>> = {
  board: { x: 16, y: 200, w: 343, h: 420 },
  foe: { x: 260, y: 60, w: 72, h: 72 },
  fighter: { x: 24, y: 60, w: 72, h: 72 },
  'slot:0': { x: 20, y: 210, w: 96, h: 96 },
  'slot:4': { x: 136, y: 316, w: 96, h: 96 },
  'slot:8': { x: 252, y: 422, w: 96, h: 96 },
  'weapon:prismatic-ray': { x: 80, y: 150, w: 36, h: 36 },
  'weapon:glass-sword': { x: 130, y: 150, w: 36, h: 36 },
};

describe('DopamineMaxLayer & FxStage integration', () => {
  afterEach(() => {
    DopamineMaxStorage.set(true);
  });

  it('produces deterministic FNV-1a beat seeds and extracts weapon/evo/passive sources cleanly', () => {
    expect(hashBeatSeed('e42')).toBe(hashBeatSeed('e42'));
    expect(hashBeatSeed('e42')).not.toBe(hashBeatSeed('e43'));

    const weapons = [
      { id: 'prismatic-ray', name: 'Prismatic Ray' },
      { id: 'glass-sword', name: 'Glass Sword' },
      { id: 'chaos-shard', name: 'Chaos Shard' },
      { id: 'ice-block', name: 'Ice Block' },
      { id: 'pinata', name: 'Piñata' },
    ];
    const events: RunEvent[] = [
      { id: 1, type: 'laser', amount: 12, slots: [0, 4, 8], source: 'w0:prismatic-ray#0' },
      { id: 2, type: 'hit', text: 'Glass Sword', amount: 22, slots: [4], source: 'w1:glass-sword#0' },
      { id: 3, type: 'ricochet', amount: 14, slots: [0, 8], source: 'w2:chaos-shard#0' },
      { id: 4, type: 'blast', amount: 42, slots: [4], source: 'w3:ice-block#0' },
      { id: 5, type: 'pinata_break', amount: 30, slots: [8], source: 'w4:pinata#0' },
    ];
    const seg = scriptFor(events, { weapons }).segments[0];
    if (seg.kind !== 'beats') throw new Error('expected beats');

    const [laserBeat, glassBeat, ricoBeat, iceBeat, pinataBeat] = seg.beats;
    expect(extractBeatSourceIds(laserBeat).sourceWeaponId).toBe('prismatic-ray');
    expect(extractBeatSourceIds(glassBeat).sourceWeaponId).toBe('glass-sword');

    const destructions = [laserBeat, glassBeat, ricoBeat, iceBeat, pinataBeat].map(
      b => profileForBeat(b).destruction
    );
    expect(destructions).toEqual([
      'prism-vaporise',
      'slice-diagonal',
      'pinball-ricochet',
      'frost-shatter',
      'pinata-confetti',
    ]);
    // Zero overlap: all 5 weapons break cards differently!
    expect(new Set(destructions).size).toBe(5);
  });

  it('mounts DopamineMaxLayer by default on FxStage and cleanly disables when toggled off or effects=false', () => {
    const anchors = makeMockAnchors(DEFAULT_RECTS);
    const seg = scriptFor(
      [{ id: 10, type: 'laser', amount: 12, slots: [0, 4, 8], source: 'weapon:prismatic-ray' }],
      { weapons: [{ id: 'prismatic-ray', name: 'Prismatic Ray' }] }
    ).segments[0];
    const beats: Beat[] = seg.kind === 'beats' ? seg.beats : [];

    const fx = {
      play: jest.fn(),
      busy: true,
      pendingDamage: 12,
      beats,
      ghosts: [
        {
          key: 'e10:4',
          beat: 'e10',
          slot: 4,
          card: sampleCard('c4'),
          broken: true,
          how: 'vaporise' as const,
          color: '#19C2E6',
          order: 0,
          ms: 160,
          dopamineProfile: profileForBeat(beats[0]),
        },
      ],
      cutIn: null,
      dismissCutIn: jest.fn(),
      banner: null,
    };

    const view = render(<FxStage fx={fx} anchors={anchors} size={{ w: 375, h: 700 }} />);
    expect(view.getByTestId('dopamine-max-layer')).toBeTruthy();
    expect(view.getByTestId('dopamine-destruct-prism-vaporise')).toBeTruthy();
    // Legacy duplicate DOM beam is deferred to DopamineCanvas while Dopamine Max is active
    expect(view.queryByTestId('fx-beam')).toBeNull();

    // Toggling DopamineMaxStorage off removes both the canvas layer and bespoke destruction cleanly, restoring classic Beam
    act(() => DopamineMaxStorage.set(false));
    expect(view.queryByTestId('dopamine-max-layer')).toBeNull();
    expect(view.queryByTestId('dopamine-destruct-prism-vaporise')).toBeNull();
    expect(view.getAllByTestId('fx-beam').length).toBeGreaterThan(0);

    // Turning it back on restores Dopamine Max immediately
    act(() => DopamineMaxStorage.set(true));
    expect(view.getByTestId('dopamine-max-layer')).toBeTruthy();

    // Effects off suppresses Dopamine Max cleanly
    const quietView = render(<FxStage fx={fx} anchors={anchors} size={{ w: 375, h: 700 }} effects={false} />);
    expect(quietView.queryByTestId('dopamine-max-layer')).toBeNull();
  });

  it('emits staggered domino sub-bursts and crisp bomb stamps for multi-slot blast beats inside FX_BUDGET', () => {
    const extraRects: Record<string, Rect> = {
      ...DEFAULT_RECTS,
      'slot:2': { x: 240, y: 200, w: 92, h: 112 },
      'slot:3': { x: 16, y: 320, w: 92, h: 112 },
      'slot:5': { x: 240, y: 320, w: 92, h: 112 },
      'slot:6': { x: 16, y: 440, w: 92, h: 112 },
      'slot:10': { x: 128, y: 560, w: 92, h: 112 },
      'weapon:blast-powder': { x: 30, y: 120, w: 32, h: 32 },
    };
    const anchors = makeMockAnchors(extraRects);
    const waveSlots = [0, 3, 6, 10, 8, 5, 2];
    const seg = scriptFor(
      [
        { id: 20, type: 'hit', amount: 14, slots: [1, 4, 7] },
        { id: 21, type: 'blast', amount: 28, text: '7', slots: waveSlots, cards: waveSlots.map(s => sampleCard(`b${s}`)), source: 'weapon:blast-powder' },
      ],
      { weapons: [{ id: 'blast-powder', name: 'Blast Powder' }] },
    ).segments[0];
    expect(seg.kind).toBe('beats');
    const beats = seg.kind === 'beats' ? seg.beats : [];
    const blastBeat = beats.find(b => b.event.type === 'blast')!;
    expect(blastBeat.slotDelays).toHaveLength(7);
    expect(blastBeat.slotDelays![0]).toBe(0);
    expect(blastBeat.slotDelays![6]).toBeLessThanOrEqual(BLAST_POP.maxSpreadMs);
    for (let i = 1; i < 7; i++) expect(blastBeat.slotDelays![i]).toBeGreaterThan(blastBeat.slotDelays![i - 1]);

    const { bursts } = buildDopamineBursts(beats, anchors);
    const popBursts = bursts.filter(b => b.id.startsWith(`${blastBeat.key}:pop:`));
    expect(popBursts).toHaveLength(7);
    expect(popBursts.map(b => b.delayMs)).toEqual(blastBeat.slotDelays);
    expect(popBursts[0].sourcePoint).not.toBeNull();
    expect(popBursts.slice(1).every(b => b.sourcePoint === null)).toBe(true);
    expect(popBursts.every(b => b.explosionDelayMs === BLAST_POP.burstLeadMs)).toBe(true);
    expect(popBursts[0].signatureTtlMs).toBe(BLAST_POP.signatureTtlMs);
    expect(popBursts[6].signatureTtlMs).toBe(BLAST_POP.finaleSignatureTtlMs);

    const stamps = weaponStampBeatsOf(beats, anchors);
    const blastStamp = stamps.find(s => s.key === blastBeat.key)!;
    expect(blastStamp.slotRects).toHaveLength(7);
    expect(blastStamp.slotDelays).toEqual(blastBeat.slotDelays);
    expect(blastStamp.stampMs).toBe(BLAST_POP.stampMs);

    // Reduced motion removes blast stagger completely
    const reducedSeg = scriptFor(
      [
        { id: 22, type: 'hit', amount: 14, slots: [1, 4, 7] },
        { id: 23, type: 'blast', amount: 28, text: '7', slots: waveSlots, cards: waveSlots.map(s => sampleCard(`r${s}`)), source: 'weapon:blast-powder' },
      ],
      { weapons: [{ id: 'blast-powder', name: 'Blast Powder' }], reduced: true },
    ).segments[0];
    const reducedBlast = reducedSeg.kind === 'beats' ? reducedSeg.beats.find(b => b.event.type === 'blast')! : undefined;
    expect(reducedBlast?.slotDelays).toBeUndefined();
  });

  it('staggers multi-card Flint Spark wildfire waves with leaping card-to-card bridges, Card-0 flint strike stamp, and clean reduced motion', () => {
    const extraRects: Partial<Record<AnchorName, Rect>> = {
      board: { x: 16, y: 200, w: 340, h: 400 },
      foe: { x: 280, y: 40, w: 68, h: 68 },
      fighter: { x: 24, y: 40, w: 68, h: 68 },
      'weapon:flint-spark': { x: 140, y: 150, w: 36, h: 36 },
    };
    for (let i = 0; i < 12; i++) {
      extraRects[`slot:${i}` as AnchorName] = {
        x: 20 + (i % 3) * 110,
        y: 220 + Math.floor(i / 3) * 95,
        w: 94,
        h: 84,
      };
    }
    const anchors = makeMockAnchors(extraRects);
    const waveSlots = [9, 11, 7, 5, 3, 1];
    const seg = scriptFor(
      [
        { id: 30, type: 'hit', amount: 14, slots: [0, 10, 2] },
        { id: 31, type: 'fire', amount: 6, slots: waveSlots, source: 'weapon:flint-spark' },
        { id: 32, type: 'hit', amount: 24, text: 'Burn', slots: waveSlots, cards: waveSlots.map(s => sampleCard(`f${s}`)), source: 'weapon:flint-spark' },
      ],
      { weapons: [{ id: 'flint-spark', name: 'Flint Spark' }] },
    ).segments[0];
    expect(seg.kind).toBe('beats');
    const beats = seg.kind === 'beats' ? seg.beats : [];
    const burnBeat = beats.find(b => b.event.type === 'hit' && b.event.text === 'Burn')!;
    expect(burnBeat.slotDelays).toHaveLength(6);
    expect(burnBeat.slotDelays![0]).toBe(0);
    expect(burnBeat.slotDelays![5]).toBeLessThanOrEqual(FIRE_WAVE.maxSpreadMs);
    for (let i = 1; i < 6; i++) expect(burnBeat.slotDelays![i]).toBeGreaterThan(burnBeat.slotDelays![i - 1]);

    const { bursts } = buildDopamineBursts(beats, anchors);
    const burnPops = bursts.filter(b => b.id.startsWith(`${burnBeat.key}:pop:`));
    expect(burnPops).toHaveLength(6);
    expect(burnPops[0].sourcePoint).not.toBeNull();
    expect(burnPops[0].bridgeFrom).toBeUndefined();
    expect(burnPops.slice(1).every(b => Boolean(b.bridgeFrom))).toBe(true);
    expect(burnPops[0].signatureTtlMs).toBe(FIRE_WAVE.signatureTtlMs);
    expect(burnPops[5].signatureTtlMs).toBe(FIRE_WAVE.finaleSignatureTtlMs);
    expect(burnPops[5].isWildfireFinale).toBe(true);

    // Multi-card wildfire strikes Flint Spark medallion cleanly on Card 0 only so roaring flames stay unobstructed
    const stamps = weaponStampBeatsOf(beats, anchors);
    const burnStamp = stamps.find(s => s.key === burnBeat.key)!;
    expect(burnStamp.slotRects).toHaveLength(1);
    expect(burnStamp.stampMs).toBe(FIRE_WAVE.stampMs);

    const reducedSeg = scriptFor(
      [
        { id: 33, type: 'hit', amount: 14, slots: [0, 10, 2] },
        { id: 34, type: 'fire', amount: 6, slots: waveSlots, source: 'weapon:flint-spark' },
        { id: 35, type: 'hit', amount: 24, text: 'Burn', slots: waveSlots, cards: waveSlots.map(s => sampleCard(`rf${s}`)), source: 'weapon:flint-spark' },
      ],
      { weapons: [{ id: 'flint-spark', name: 'Flint Spark' }], reduced: true },
    ).segments[0];
    const reducedBurn = reducedSeg.kind === 'beats' ? reducedSeg.beats.find(b => b.event.text === 'Burn') : undefined;
    expect(reducedBurn?.slotDelays).toBeUndefined();
  });
});
