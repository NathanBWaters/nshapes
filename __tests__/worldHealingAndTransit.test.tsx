/**
 * World-Healing Progression, Inter-World Transit Devices & Catch-Up Journey tests.
 *
 * Covers:
 *  1. 5-world Alien Invasion → Papercraft Takeover trajectory (`biomes.ts` + `WORLD_TRANSIT_SPECS`).
 *  2. Persisted `lastSeenMapLevelId` watermark helpers (`pendingMapHealingLevelIds`,
 *     `markMapProgressSeen`, legacy save hydration without replay shock).
 *  3. Mathematical non-overlap guarantee for all 4 Transit Stations against all 60 map nodes
 *     across widths 240px–560px.
 *  4. Catch-up journey ceremony: starts at `lastSeenMapLevelId`, sweeps healing wave & Paper Mario
 *     prop pops upward stage-by-stage, supports Skip pill, and fires the Boarding UFO Saucer
 *     automatically when crossing World 2 → World 3!
 *  5. Direct tap-to-ride on unlocked Transit Stations (and locked wiggle no-op).
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BIOMES } from '@/adventure/data/biomes';
import {
  createMaxedSave,
  createNewSave,
  createSaveBefore,
  highestClearedMainLevelId,
  markMapProgressSeen,
  pendingMapHealingLevelIds,
} from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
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

describe('5-World Story Trajectory & Watermark Logic', () => {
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

  it('tracks pendingMapHealingLevelIds accurately and preserves legacy saves without replay shock', () => {
    const fresh = createNewSave();
    expect(fresh.lastSeenMapLevelId).toBeNull();
    expect(pendingMapHealingLevelIds(fresh)).toEqual([]);

    // Player beats 1-1, 1-2, 1-3 before ever opening the map
    const after3 = {
      ...fresh,
      stars: { '1-1': 3, '1-2': 2, '1-3': 3 },
    };
    expect(highestClearedMainLevelId(after3)).toBe('1-3');
    expect(pendingMapHealingLevelIds(after3)).toEqual(['1-1', '1-2', '1-3']);

    // Once witnessed on map, watermark advances monotonically
    const witnessed = markMapProgressSeen(after3, '1-3');
    expect(witnessed.lastSeenMapLevelId).toBe('1-3');
    expect(pendingMapHealingLevelIds(witnessed)).toEqual([]);
    // Attempting to move watermark backward is a no-op
    expect(markMapProgressSeen(witnessed, '1-1')).toBe(witnessed);

    // Beating 1-4 and 1-5 queues only the new clears
    const after5 = { ...witnessed, stars: { ...witnessed.stars, '1-4': 2, '1-5': 1 } };
    expect(pendingMapHealingLevelIds(after5)).toEqual(['1-4', '1-5']);

    // Legacy save JSON missing `lastSeenMapLevelId` hydrates to highest cleared main level
    const legacyRaw = {
      version: 1,
      stars: { '1-1': 3, '1-2': 3, '1-3': 3, '1-4': 3 },
      unlockedFighters: ['Orange Tabby'],
    };
    const hydrated = hydrateAdventureSave(legacyRaw);
    expect(hydrated?.lastSeenMapLevelId).toBe('1-4');
    expect(pendingMapHealingLevelIds(hydrated!)).toEqual([]);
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

describe('AdventureMap Catch-Up World Healing Ceremony & Interactive Transit Rides', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('animates multi-stage catch-up healing from lastSeenMapLevelId up to the frontier and calls onMapProgressSeen', () => {
    const save = createSaveBefore('1-5', { lastSeenMapLevelId: '1-1' });
    const onMapProgressSeen = jest.fn();

    const view = render(
      wrap(
        <AdventureMap
          save={save}
          onSelectLevel={() => {}}
          onMapProgressSeen={onMapProgressSeen}
          onOpenCamp={() => {}}
          onOpenGuide={() => {}}
          onExit={() => {}}
        />
      )
    );

    // Initially mounted at lastSeenMapLevelId ('1-1'): 1-1 is healed, 1-4 is still alien-wrecked!
    expect(view.getByTestId('map-alien-gloom-curtain')).toBeTruthy();
    expect(view.getByTestId('map-catchup-skip')).toBeTruthy();
    expect(view.getByTestId('map-prop-1-1-p1-healed')).toBeTruthy();
    expect(view.getByTestId('map-prop-1-4-p1-wrecked')).toBeTruthy();

    // Advance timers through all 3 pending stages (1-2 -> 1-3 -> 1-4) + finale settle
    act(() => {
      jest.advanceTimersByTime(3600);
    });

    expect(onMapProgressSeen).toHaveBeenCalledWith('1-4');
    expect(view.queryByTestId('map-catchup-skip')).toBeNull();
    expect(view.getByTestId('map-prop-1-4-p1-healed')).toBeTruthy();
    expect(view.getByTestId('map-node-1-5').props.accessibilityState?.selected).toBe(true);
  });

  it('lets the player skip a multi-stage catch-up journey immediately via the Skip pill', () => {
    const save = createSaveBefore('1-6', { lastSeenMapLevelId: '1-1' });
    const onMapProgressSeen = jest.fn();

    const view = render(
      wrap(
        <AdventureMap
          save={save}
          onSelectLevel={() => {}}
          onMapProgressSeen={onMapProgressSeen}
          onOpenCamp={() => {}}
          onOpenGuide={() => {}}
          onExit={() => {}}
        />
      )
    );

    fireEvent.press(view.getByTestId('map-catchup-skip'));
    expect(onMapProgressSeen).toHaveBeenCalledWith('1-5');
    expect(view.queryByTestId('map-catchup-skip')).toBeNull();
    expect(view.getByTestId('map-node-1-6').props.accessibilityState?.selected).toBe(true);
  });

  it('automatically boards the UFO Saucer during catch-up when crossing World 2 Boss (2-10) into S.S. Galaxy Noggin (3-1)', () => {
    const save = createSaveBefore('3-2', { lastSeenMapLevelId: '2-9' });
    const onMapProgressSeen = jest.fn();

    const view = render(
      wrap(
        <AdventureMap
          save={save}
          onSelectLevel={() => {}}
          onMapProgressSeen={onMapProgressSeen}
          onOpenCamp={() => {}}
          onOpenGuide={() => {}}
          onExit={() => {}}
        />
      )
    );

    // Advance past 2-10 heal beat into the UFO Saucer boarding ride!
    act(() => {
      jest.advanceTimersByTime(1050);
    });
    expect(view.getByTestId('map-transit-rider')).toBeTruthy();
    expect(view.getByTestId('map-transit-flying-saucer')).toBeTruthy();

    // Advance through saucer arrival + 3-1 heal + settle on 3-2
    act(() => {
      jest.advanceTimersByTime(3200);
    });
    expect(onMapProgressSeen).toHaveBeenCalledWith('3-1');
    expect(view.queryByTestId('map-transit-rider')).toBeNull();
    expect(view.getByTestId('map-node-3-2').props.accessibilityState?.selected).toBe(true);
  });

  it('single-mission win (X = 1-5) heals IN PLACE on 1-5 with unfurling golden road and hops ONCE forward 1-5 -> 1-6 (never X - 1)', () => {
    const save = createSaveBefore('1-6', { lastSeenMapLevelId: '1-4' });
    const onMapProgressSeen = jest.fn();

    const view = render(
      wrap(
        <AdventureMap
          save={save}
          highlightLevelId="1-6"
          onSelectLevel={() => {}}
          onMapProgressSeen={onMapProgressSeen}
          onOpenCamp={() => {}}
          onOpenGuide={() => {}}
          onExit={() => {}}
        />
      )
    );

    // Frame 0: starts RIGHT on Mission X (1-5) — NEVER back on X - 1 (1-4), zero traveler hop yet!
    expect(view.queryByTestId('map-fighter-traveler')).toBeNull();
    expect(view.getByTestId('map-prop-1-4-p1-healed')).toBeTruthy();
    expect(view.getByTestId('map-prop-1-5-p1-wrecked')).toBeTruthy();

    // Beat 1 (~240ms): 1-5 heals in place — shockwave erupts, 4 diorama props pop up, golden road unfurls 1-5 -> 1-6!
    act(() => {
      jest.advanceTimersByTime(260);
    });
    expect(view.queryByTestId('map-fighter-traveler')).toBeNull();
    expect(view.getByTestId('map-heal-shockwave')).toBeTruthy();
    expect(view.getByTestId('map-road-sparkle-tip')).toBeTruthy();
    expect(view.getByTestId('map-prop-1-5-p1-popping')).toBeTruthy();

    // Beat 2 (~980ms): Hero hops ONCE forward 1-5 -> 1-6 along the freshly gilded road!
    act(() => {
      jest.advanceTimersByTime(760);
    });
    expect(view.getByTestId('map-fighter-traveler')).toBeTruthy();

    // Settle (~1450ms): landed cleanly on 1-6, watermark committed to 1-5, props healed statically
    act(() => {
      jest.advanceTimersByTime(500);
    });
    expect(onMapProgressSeen).toHaveBeenCalledWith('1-5');
    expect(view.queryByTestId('map-fighter-traveler')).toBeNull();
    expect(view.queryByTestId('map-road-sparkle-tip')).toBeNull();
    expect(view.getByTestId('map-prop-1-5-p1-healed')).toBeTruthy();
    expect(view.getByTestId('map-node-1-6').props.accessibilityState?.selected).toBe(true);
  });

  it('defers healing while a Golden Key walk is active and plays the full healing wave once rescue completes', () => {
    const save = createSaveBefore('1-5', { leaveKeysReady: true, lastSeenMapLevelId: '1-3' });
    const onMapProgressSeen = jest.fn();

    const view = render(
      wrap(
        <AdventureMap
          save={save}
          walkingKeyId="key-1"
          onSelectLevel={() => {}}
          onMapProgressSeen={onMapProgressSeen}
          onOpenCamp={() => {}}
          onOpenGuide={() => {}}
          onExit={() => {}}
        />
      )
    );

    // While walkingKeyId is active, healing waits (never swallows watermark behind the Rescue modal!)
    act(() => {
      jest.advanceTimersByTime(800);
    });
    expect(onMapProgressSeen).not.toHaveBeenCalled();
    expect(view.getByTestId('map-prop-1-4-p1-wrecked')).toBeTruthy();

    // Once rescue completes (walkingKeyId clears to null), the full healing wave fires cleanly on 1-4!
    view.rerender(
      wrap(
        <AdventureMap
          save={save}
          walkingKeyId={null}
          onSelectLevel={() => {}}
          onMapProgressSeen={onMapProgressSeen}
          onOpenCamp={() => {}}
          onOpenGuide={() => {}}
          onExit={() => {}}
        />
      )
    );
    act(() => {
      jest.advanceTimersByTime(260);
    });
    expect(view.getByTestId('map-heal-shockwave')).toBeTruthy();
    expect(view.getByTestId('map-road-sparkle-tip')).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1400);
    });
    expect(onMapProgressSeen).toHaveBeenCalledWith('1-4');
    expect(view.getByTestId('map-prop-1-4-p1-healed')).toBeTruthy();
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
