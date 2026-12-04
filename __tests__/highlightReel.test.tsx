import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { getLevel } from '@/adventure/data/levels';
import { createMaxedSave } from '@/adventure/progress';
import { createRun, runReducer } from '@/adventure/engine/run';
import { FightRecorder } from '@/adventure/engine/replay';
import { allSets } from '@/adventure/engine/sets';
import type { FightLogEntry } from '@/adventure/types';
import { buildAdventureSubmitRequest } from '@/social/pace';
import {
  buildHighlightReelFromFight,
  selectHighlightMoments,
} from '@/social/highlightReel';
import HighlightReelModal from '@/social/components/HighlightReelModal';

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

jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ character }: { character: string }) => <RNText>{character}</RNText>,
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
});
