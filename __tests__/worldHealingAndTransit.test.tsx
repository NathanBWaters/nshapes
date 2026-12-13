/**
 * 5-World Story Trajectory, Clean Sunlit Map & Inter-World Transit Station tests.
 *
 * Covers:
 *  1. 5-world Earth → Spaceship → Motherworld → Boss Castle arc (`biomes.ts` + `WORLD_TRANSIT_SPECS`).
 *  2. Mathematical non-overlap guarantee for all 4 Transit Stations against all 60 map nodes
 *     across widths 240px–560px.
 *  3. Clean AdventureMap rendering with zero dark gloom curtain, zero crater/butterfly/bloom diorama
 *     props, zero road sparkle tip, zero healing shockwave, and zero catch-up skip pill.
 *  4. Direct tap-to-ride on unlocked Transit Stations (UFO Saucer ride into World 3).
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BIOMES } from '@/adventure/data/biomes';
import { createMaxedSave, createSaveBefore } from '@/adventure/progress';
import AdventureMap, {
  computeMapLayout,
  getMapNodeHitRect,
  getMapNodeVisualRect,
  rectSeparationGap,
} from '@/adventure/components/AdventureMap';
import { MAP_TRANSIT_HEIGHT, MAP_TRANSIT_WIDTH } from '@/adventure/components/mapLayoutGeometry';
import { WORLD_TRANSIT_SPECS } from '@/adventure/components/WorldTransitDevice';

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  music: { play: jest.fn(), stop: jest.fn() },
  band: { cue: jest.fn(), play: jest.fn(), stop: jest.fn(), halt: jest.fn() },
}));

jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) => (
      <RNText testID={testID}>{character}</RNText>
    ),
  };
});

jest.mock('@/components/enemies', () => {
  const { Text: RNText } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy: { name: string } }) => (
      <RNText testID={testID}>{enemy.name}</RNText>
    ),
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: any) => ReactActual.createElement(View, props, props?.children);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, any>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, bottom: 34, left: 0, right: 0 },
};
const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>
);

describe('5-World Story Trajectory & Transit Geometry', () => {
  it('defines the Earth → Spaceship → Motherworld → Boss Castle arc with 4 inter-world transit machines', () => {
    expect(BIOMES.map(b => b.id)).toEqual(['meadow', 'woods', 'canyon', 'peaks', 'summit']);
    expect(BIOMES[0].name).toBe('Sunny Meadow');
    expect(BIOMES[1].name).toBe('Crash-Site Woods');
    expect(BIOMES[2].name).toBe('S.S. Galaxy Noggin');
    expect(BIOMES[3].name).toBe('Planet Noggin-9');
    expect(BIOMES[4].name).toBe('Overlord’s Citadel');
    expect(WORLD_TRANSIT_SPECS.map(t => t.id)).toEqual([
      'meadow-to-woods',
      'woods-to-canyon',
      'canyon-to-peaks',
      'peaks-to-summit',
    ]);
  });

  it.each([240, 320, 390, 560])(
    'places all 4 Inter-World Transit Stations completely clear of all 60 stage hit boxes & visual envelopes at width=%dpx',
    width => {
      const lay = computeMapLayout(width, () => true);
      expect(lay.transits).toHaveLength(4);
      const allNodes = [...lay.nodes, ...lay.branches];

      for (const tr of lay.transits) {
        const trRect = {
          left: tr.x - MAP_TRANSIT_WIDTH / 2,
          right: tr.x + MAP_TRANSIT_WIDTH / 2,
          top: tr.y - MAP_TRANSIT_HEIGHT / 2,
          bottom: tr.y + MAP_TRANSIT_HEIGHT / 2,
        };
        expect(trRect.left).toBeGreaterThanOrEqual(0);
        expect(trRect.right).toBeLessThanOrEqual(width);

        for (const node of allNodes) {
          for (const isHero of [false, true]) {
            const hitGap = rectSeparationGap(trRect, getMapNodeHitRect(node, width, isHero));
            const visGap = rectSeparationGap(trRect, getMapNodeVisualRect(node, width, isHero));
            expect(hitGap).toBeGreaterThanOrEqual(8);
            expect(visGap).toBeGreaterThanOrEqual(4);
          }
        }
      }
    }
  );
});

describe('AdventureMap Clean Diorama & Interactive Transit Rides', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('renders cleanly without dark gloom curtain, crater/butterfly diorama props, or catch-up skip UI', () => {
    const save = createSaveBefore('1-5');
    const view = render(
      wrap(
        <AdventureMap
          save={save}
          onSelectLevel={() => {}}
          onOpenCamp={() => {}}
          onOpenGuide={() => {}}
          onExit={() => {}}
        />
      )
    );

    expect(view.queryByTestId('map-alien-gloom-curtain')).toBeNull();
    expect(view.queryByTestId('map-world-props-layer')).toBeNull();
    expect(view.queryByTestId('map-catchup-skip')).toBeNull();
    expect(view.queryByTestId('map-heal-shockwave')).toBeNull();
    expect(view.queryByTestId('map-road-sparkle-tip')).toBeNull();
    expect(view.getByTestId('map-node-1-5').props.accessibilityState?.selected).toBe(true);
  });

  it('replays an unlocked Transit Station ride when tapped directly on the map', () => {
    const save = createMaxedSave();
    const view = render(
      wrap(
        <AdventureMap
          save={save}
          highlightLevelId="2-10"
          onSelectLevel={() => {}}
          onOpenCamp={() => {}}
          onOpenGuide={() => {}}
          onExit={() => {}}
        />
      )
    );

    const saucerBtn = view.getByTestId('map-transit-woods-to-canyon');
    expect(saucerBtn.props.accessibilityState?.disabled).toBe(false);

    fireEvent.press(saucerBtn);
    expect(view.getByTestId('map-transit-rider')).toBeTruthy();
    expect(view.getByTestId('map-transit-flying-saucer')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1400);
    });
    expect(view.queryByTestId('map-transit-rider')).toBeNull();
    expect(view.getByTestId('map-node-3-1').props.accessibilityState?.selected).toBe(true);
  });
});
