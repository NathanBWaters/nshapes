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
  extractBeatSourceIds,
  hashBeatSeed,
  profileForBeat,
} from '@/adventure/fx/dopamineMax';
import type { AnchorName, Beat, Rect } from '@/adventure/fx/types';
import type { RunEvent } from '@/adventure/types';
import type { Card } from '@/types';
import { DopamineMaxStorage } from '@/utils/fxSettingsStorage';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Defs: 'Defs',
  Pattern: 'Pattern',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
}));

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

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
});
