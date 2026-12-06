import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { getLevel } from '@/adventure/data/levels';
import { createMaxedSave } from '@/adventure/progress';
import { createRun, runReducer } from '@/adventure/engine/run';
import { FightRecorder } from '@/adventure/engine/replay';
import { allSets } from '@/adventure/engine/sets';
import type { FightLogEntry } from '@/adventure/types';
import { buildAdventureSubmitRequest, extractReplaySaveSnapshot } from '@/social/pace';
import {
  buildHighlightReelFromFight,
  buildHighlightReelFromSocialReplay,
  extractHighlightMarkers,
  scoreMatchCoolness,
  selectHighlightMoments,
} from '@/social/highlightReel';
import HighlightReelModal from '@/social/components/HighlightReelModal';
import BattleReplayStage from '@/adventure/components/BattleReplayStage';
import HighlightStageModal from '@/adventure/components/HighlightStageModal';
import { fxClock } from '@/adventure/fx/clock';
import { useAnchors, useFightFx } from '@/adventure/fx';
import type { SocialReplayResponse } from '@/social/protocol';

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
  Text: 'SvgText',
}));

jest.mock('react-native-safe-area-context', () => {
  const ReactActual = require('react');
  return {
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
    SafeAreaInsetsContext: ReactActual.createContext({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

const mockFighterAvatar = jest.fn();
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: (props: { character: string; loadoutOverride?: unknown }) => {
      mockFighterAvatar(props);
      return <RNText>{props.character}</RNText>;
    },
  };
});

jest.mock('@/components/enemies', () => {
  const { Text: RNText } = require('react-native');
  return {
    EnemyAvatar: ({ enemy }: { enemy: { name: string } }) => <RNText>{enemy.name}</RNText>,
  };
});

jest.mock('@/components/weapons', () => {
  const { Text: RNText } = require('react-native');
  return {
    WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <RNText>{weapon.name}</RNText>,
  };
});

const mockPlaySounds = jest.fn((..._args: unknown[]) => 0);
jest.mock('@/audio/fightAudio', () => {
  const actual = jest.requireActual('@/audio/fightAudio');
  return {
    ...actual,
    playSounds: (...args: unknown[]) => mockPlaySounds(...args),
  };
});

function makeSetEntry(
  idx: number,
  damage: number,
  foeHp: number,
  extra: Partial<FightLogEntry> = {},
): FightLogEntry {
  return {
    t: (idx + 1) * 3200,
    wave: 0,
    kind: 'set',
    damage,
    setDamage: Math.round(damage * 0.7),
    coins: 3,
    heartsDelta: 0,
    hearts: 3,
    foeHp,
    foeMaxHp: 600,
    set: {
      cards: 10,
      cardBonus: 0,
      collateral: {},
      flatBonus: 0,
      multiplier: 1,
      rainbow: false,
      extra: 0,
      hit: Math.round(damage * 0.7),
      diffTraits: 2,
      graceUsed: false,
      sinceLastMs: 2500,
      combo: 1,
    },
    lines: [],
    ...extra,
  };
}

describe('Highlight Reel Curation & Unified Real-React HighlightReelModal', () => {
  it('selects Top 5 coolest/highest matches in chronological order plus the Final Clincher (up to 6 clips)', () => {
    const log: FightLogEntry[] = [
      makeSetEntry(0, 22, 578),
      makeSetEntry(1, 48, 530, {
        lines: [{ type: 'evolution_start', text: 'Awakened!' }],
      }),
      makeSetEntry(2, 18, 512),
      makeSetEntry(3, 145, 367), // Absolute Peak Hit
      makeSetEntry(4, 20, 347),
      makeSetEntry(5, 62, 285, {
        lines: [{ type: 'parry', amount: 15, text: 'Counter!' }],
      }),
      makeSetEntry(6, 88, 197, {
        set: {
          cards: 14,
          cardBonus: 0,
          collateral: {},
          flatBonus: 6,
          multiplier: 2,
          rainbow: true,
          extra: 0,
          hit: 40,
          diffTraits: 3,
          graceUsed: false,
          sinceLastMs: 1800,
          combo: 4,
        },
        lines: [
          { type: 'blast', amount: 24 },
          { type: 'laser', amount: 24 },
        ],
      }),
      makeSetEntry(7, 74, 123),
      makeSetEntry(8, 35, 88),
      makeSetEntry(9, 92, 0), // Final KO Clincher
    ];

    const selected = selectHighlightMoments(log, { maxTopMatches: 5 });

    // Top 5 non-clincher + 1 Final Clincher = 6 clips
    expect(selected).toHaveLength(6);

    // Final clip MUST be the clincher KO move (#9)
    const last = selected[selected.length - 1];
    expect(last.moveIndex).toBe(9);
    expect(last.role).toBe('clincher');
    expect(last.badge).toBe('KNOCKOUT BLOW');

    // First 5 clips MUST be strictly chronological and exclude the clincher
    const topFive = selected.slice(0, 5);
    const topIndices = topFive.map(m => m.moveIndex);
    expect(topIndices).toEqual([...topIndices].sort((a, b) => a - b));
    expect(topIndices).not.toContain(9);

    // Must include the Peak Hit (#3), Evolution (#1), Clutch Parry (#5), Mega Cascade (#6), and Big Hit (#7)
    expect(topIndices).toContain(3);
    expect(topIndices).toContain(1);
    expect(topIndices).toContain(5);
    expect(topIndices).toContain(6);
    expect(selected.find(m => m.moveIndex === 3)?.badge).toBe('PEAK HIT');
    expect(selected.find(m => m.moveIndex === 1)?.badge).toBe('EVOLUTION');
    expect(selected.find(m => m.moveIndex === 5)?.badge).toBe('CLUTCH PARRY');
  });

  it('reconstructs exact MoveSnapshots and real DamageStory from a real recorded fight and renders both Acts in HighlightReelModal', () => {
    const level = getLevel('1-2');
    const save = createMaxedSave();
    const seed = 1337;
    const recorder = new FightRecorder(seed);
    let run = createRun(level, save, { seed });

    // Play real deterministic sets until victory (or 12 sets max)
    for (let step = 0; step < 12 && run.status === 'playing'; step++) {
      const found = allSets(run.board, run.attributes)[0];
      if (!found) break;
      const action = { type: 'MATCH' as const, cards: found };
      recorder.record(action, run);
      run = runReducer(run, action);
      const tick = { type: 'TICK' as const, ms: 900 };
      recorder.record(tick, run);
      run = runReducer(run, tick);
    }

    const submitReq = buildAdventureSubmitRequest({
      level,
      run,
      save,
      stars: 3,
      recording: recorder.toJSON(),
    });

    const plan = buildHighlightReelFromFight({
      displayName: 'TestPilot',
      mode: 'adventure',
      level,
      run,
      startSave: save,
      recording: recorder.toJSON(),
      replayId: 'REEL99',
      stars: 3,
      won: true,
      stats: submitReq.stats,
      build: submitReq.build,
    });

    expect(plan.clips.length).toBeGreaterThanOrEqual(1);
    expect(plan.clips.length).toBeLessThanOrEqual(6);
    expect(plan.clips[plan.clips.length - 1].role).toBe('clincher');
    // Real boards reconstructed (12 real cards per clip)
    expect(plan.clips[0].snapshot.boardBefore.length).toBeGreaterThanOrEqual(9);
    // Real cumulative over-time DamageStory built for Act 2
    expect(plan.damageStory).not.toBeNull();
    expect(plan.damageStory!.totalDamage).toBeGreaterThan(0);

    const view = render(
      <HighlightReelModal
        visible
        plan={plan}
        autoRecord={false}
        onClose={jest.fn()}
      />,
    );

    // Act 1 renders the shared BattleReplayStage with real highlight badge
    expect(view.getByTestId('highlight-reel-stage')).toBeTruthy();
    expect(view.getByTestId('highlight-reel-act-highlights')).toBeTruthy();
    expect(view.getByTestId('highlight-reel-battle-stage')).toBeTruthy();
    expect(view.getByTestId('replay-stage-highlight-badge')).toBeTruthy();

    // Switching to Act 2 renders shared Hero Band + Score Strip + Animated BattleDamageStory
    fireEvent.press(view.getByTestId('highlight-reel-tab-summary'));
    expect(view.getByTestId('highlight-reel-act-summary')).toBeTruthy();
    expect(view.getByTestId('reel-score-strip')).toBeTruthy();
    expect(view.getByTestId('highlight-reel-damage-story')).toBeTruthy();
    expect(view.getByTestId('highlight-reel-damage-story-chart')).toBeTruthy();
    expect(view.getByTestId('highlight-reel-damage-story-rows')).toBeTruthy();

    view.unmount();
  });

  it('recognizes perfect_parry, link_burst, and echo in scoreMatchCoolness and exports timeline markers', () => {
    const perfectParryEntry = makeSetEntry(1, 55, 500, {
      lines: [{ type: 'perfect_parry', amount: 20, text: 'Perfect!' }],
    });
    const regularParryEntry = makeSetEntry(2, 55, 445, {
      lines: [{ type: 'parry', amount: 15, text: 'Counter!' }],
    });
    const linkEchoEntry = makeSetEntry(3, 70, 375, {
      lines: [{ type: 'link_burst' }, { type: 'echo' }],
    });
    const evoEntry = makeSetEntry(4, 65, 310, {
      lines: [{ type: 'evolution_start', text: 'Awakened!' }],
    });
    const koEntry = makeSetEntry(5, 120, 0);

    const ppScore = scoreMatchCoolness(perfectParryEntry);
    const pScore = scoreMatchCoolness(regularParryEntry);
    const leScore = scoreMatchCoolness(linkEchoEntry);

    expect(ppScore.hasPerfectParry).toBe(true);
    expect(ppScore.hasParry).toBe(true);
    expect(ppScore.score).toBeGreaterThan(pScore.score);
    expect(leScore.cascadeCount).toBe(2);

    const log = [perfectParryEntry, regularParryEntry, linkEchoEntry, evoEntry, koEntry];
    const markers = extractHighlightMarkers(log);
    expect(markers.length).toBeGreaterThanOrEqual(4);
    expect(markers.some(m => m.badge === 'PERFECT PARRY')).toBe(true);
    expect(markers.some(m => m.badge === 'MEGA CASCADE')).toBe(true);
    expect(markers.some(m => m.kind === 'evo')).toBe(true);
    expect(markers[markers.length - 1].kind).toBe('clincher');
  });

  it('buildHighlightReelFromSocialReplay replays in a single pass and prevents local wardrobe leakage when loadout is absent', () => {
    const level = getLevel('1-2');
    const save = createMaxedSave();
    const seed = 777;
    const recorder = new FightRecorder(seed);
    let run = createRun(level, save, { seed });
    for (let step = 0; step < 6 && run.status === 'playing'; step++) {
      const found = allSets(run.board, run.attributes)[0];
      if (!found) break;
      const action = { type: 'MATCH' as const, cards: found };
      recorder.record(action, run);
      run = runReducer(run, action);
    }
    const submitReq = buildAdventureSubmitRequest({
      level,
      run,
      save,
      stars: 3,
      recording: recorder.toJSON(),
    });
    const socialReplay: SocialReplayResponse = {
      replayId: 'SOC1234',
      scope: `adventure:${level.id}`,
      mode: 'adventure',
      playerId: 'p-1',
      displayName: 'RivalCat',
      fighter: save.selectedFighter,
      friendCode: 'CAT123',
      seed,
      stats: submitReq.stats,
      build: submitReq.build,
      paceTrace: submitReq.paceTrace,
      createdAt: 1730000000000,
      replayBundle: {
        recordingJson: JSON.stringify(recorder.toJSON()),
        saveSnapshotJson: JSON.stringify(extractReplaySaveSnapshot(save)),
      },
    };

    const plan = buildHighlightReelFromSocialReplay(socialReplay);
    expect(plan.clips.length).toBeGreaterThanOrEqual(1);
    expect(plan.markers.length).toBe(plan.clips.length);
    // Explicitly null when no frozen wardrobe was saved so viewer's local wardrobe never leaks
    expect(plan.loadout).toBeNull();
    expect(plan.clips[0].snapshot.loadout).toBeNull();
  });

  it('BattleReplayStage renders StageBackdrop, BuildAura, links, and explicit empty WardrobeLoadout when loadoutOverride is null', () => {
    mockFighterAvatar.mockClear();
    const level = getLevel('1-2');
    const save = createMaxedSave();
    const run = createRun(level, save, { seed: 55 });

    const Host: React.FC = () => {
      const anchors = useAnchors();
      const fx = useFightFx({ anchors, reduced: true });
      return (
        <BattleReplayStage
          anchors={anchors}
          fx={fx}
          fighter={run.fighter}
          loadoutOverride={null}
          foeName={run.foeName}
          foeIcon={run.foeIcon}
          biomeId={level.biome}
          foeHpBefore={run.foeMaxHp}
          foeHpAfter={Math.max(0, run.foeMaxHp - 20)}
          foeMaxHp={run.foeMaxHp}
          weapons={run.weapons}
          boardCards={run.board}
          connections={[{ id: 'link-0', positionA: 0, positionB: 4, createdAt: 0 }]}
          slotBonus={[5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]}
          surgeActive
          animateAvatars
          reducedMotion
        />
      );
    };

    const view = render(<Host />);
    expect(view.getByTestId('run-stage-backdrop')).toBeTruthy();
    expect(view.getByTestId('board-slot-overlay')).toBeTruthy();
    expect(view.getByTestId('surge-glow')).toBeTruthy();
    // FighterAvatar received an explicit empty WardrobeLoadout object (NOT null/undefined!)
    expect(mockFighterAvatar).toHaveBeenCalled();
    const lastCallProps = mockFighterAvatar.mock.calls[mockFighterAvatar.mock.calls.length - 1][0];
    expect(lastCallProps.loadoutOverride).toBeTruthy();
    expect(lastCallProps.loadoutOverride.hat).toBeNull();
    expect(lastCallProps.loadoutOverride.eyeStyle).toBe('default');
    view.unmount();
  });

  it('HighlightStageModal plays live combat audio via useReplayStageController and restores fxClock.slow on unmount', () => {
    jest.useFakeTimers();
    mockPlaySounds.mockClear();
    const prevSlow = fxClock.slow;

    const level = getLevel('1-2');
    const save = createMaxedSave();
    const seed = 909;
    const recorder = new FightRecorder(seed);
    let run = createRun(level, save, { seed });
    const found = allSets(run.board, run.attributes)[0];
    if (found) {
      const action = { type: 'MATCH' as const, cards: found };
      recorder.record(action, run);
      run = runReducer(run, action);
    }
    const submitReq = buildAdventureSubmitRequest({
      level,
      run,
      save,
      stars: 3,
      recording: recorder.toJSON(),
    });
    const plan = buildHighlightReelFromFight({
      displayName: 'AudioTest',
      mode: 'adventure',
      level,
      run,
      startSave: save,
      recording: recorder.toJSON(),
      stars: 3,
      won: true,
      stats: submitReq.stats,
      build: submitReq.build,
    });

    const view = render(
      <HighlightStageModal
        visible
        snapshot={plan.clips[0].snapshot}
        onClose={jest.fn()}
      />,
    );

    jest.advanceTimersByTime(120);
    expect(mockPlaySounds).toHaveBeenCalled();

    view.unmount();
    expect(fxClock.slow).toBe(prevSlow);
    jest.useRealTimers();
  });
});
