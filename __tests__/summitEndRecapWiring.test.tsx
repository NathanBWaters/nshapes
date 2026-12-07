import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { createSpireRun, selectSpireNode, startSpireEncounter } from '@/spire/engine/runState';
import { spireEncounterToLevel, spireRunToVirtualSave } from '@/spire/engine/bridge';
import { createRun } from '@/adventure/engine/run';
import { hydrateSpireRun, loadSpireRun, resetSpireStorage } from '@/spire/save';
import SpireEndScreen from '@/spire/components/SpireEndScreen';
import SpireMode from '@/spire/components/SpireMode';
import type { RunState } from '@/adventure/types';
import type { FightTape } from '@/adventure/engine/replay';
import type { CoopPlayerDamageBreakdown, CoopPlayerInfo } from '@/coop/protocol';
import type { WardrobeLoadout } from '@/rig/types';
import type { CoopDamageComparison, SpireClimbHighlights, SpireRun } from '@/spire/types';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
  G: 'G',
  Path: 'Path',
  Polygon: 'Polygon',
  Polyline: 'Polyline',
  Line: 'Line',
  Rect: 'Rect',
  Text: 'SvgText',
  TSpan: 'TSpan',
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
    FighterAvatar: (props: Record<string, unknown>) => {
      mockFighterAvatar(props);
      return (
        <RNText testID={`mock-fighter-${String(props.character)}`}>
          {String(props.character)}
        </RNText>
      );
    },
  };
});

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

jest.mock('@/hooks/useAppActive', () => ({
  useAppActive: () => true,
}));

jest.mock('@/audio', () => ({
  sfx: jest.fn(),
  music: { play: jest.fn(), stop: jest.fn() },
  setMusicEnabled: jest.fn(),
  setSfxOverride: jest.fn(),
  band: {
    cue: jest.fn(),
    fighterCall: jest.fn(),
    playScreenMusic: jest.fn(),
    releaseScreenMusic: jest.fn(),
    setLoadoutPreview: jest.fn(),
    cushion: jest.fn(),
  },
}));

// Expose a deterministic finish trigger for AdventureRun so we can test SpireMode.handleBattleFinish directly
let capturedAdventureOnFinish: ((fightRun: RunState, tape: FightTape) => void) | null = null;
jest.mock('@/adventure/components/AdventureRun', () => {
  const { TouchableOpacity, Text: RNText } = require('react-native');
  return function MockAdventureRun({
    onFinish,
  }: {
    onFinish: (fightRun: RunState, tape: FightTape) => void;
  }) {
    capturedAdventureOnFinish = onFinish;
    return (
      <TouchableOpacity testID="mock-adventure-run-root" onPress={() => {}}>
        <RNText>Mock AdventureRun</RNText>
      </TouchableOpacity>
    );
  };
});

const MAYA_WARDROBE: WardrobeLoadout = {
  hat: 'royal_crown',
  eyewear: 'starburst_shades',
  neck: 'red_bell_collar',
  outfit: 'explorer_vest',
  cape: 'hero_cape',
  prop: null,
  eyeStyle: 'default',
  swatches: { hat: 'sovereign_gold' },
  favoriteEmoteId: 'victory_boogie',
};

const LEO_WARDROBE: WardrobeLoadout = {
  hat: 'tiny_green_fedora',
  eyewear: 'cyber_visor',
  neck: 'star_bandana',
  outfit: null,
  cape: 'jet_pack',
  prop: null,
  eyeStyle: 'default',
  swatches: { hat: 'agent_moss' },
  favoriteEmoteId: 'happy_zoomies_spin',
};

const KODA_WARDROBE: WardrobeLoadout = {
  hat: 'wizard_hat',
  eyewear: 'scholar_glasses',
  neck: 'striped_fringe_scarf',
  outfit: 'cozy_hoodie',
  cape: null,
  prop: null,
  eyeStyle: 'default',
  swatches: { hat: 'astral_indigo' },
  favoriteEmoteId: 'counter_stance',
};

function makeCoopVictoryFixture() {
  const base = createSpireRun('Orange Tabby', 2, 4242);
  const climbHighlights: SpireClimbHighlights = {
    floors: [
      {
        floor: 21,
        act: 3,
        enemyName: 'Ancient Dragon',
        isBoss: true,
        isElite: false,
        won: true,
        damage: 9400,
        biggestHit: 1480,
        biggestHitSource: 'Cluster Charge',
        fastestSetMs: 1420,
        maxCombo: 14,
        maxCleanStreak: 16,
        parries: 6,
        perfectParries: 3,
        heals: 2,
        shields: 4,
        rainbows: 5,
        evolutionsForged: 3,
        overkillDamage: 880,
        sets: 42,
        mistakes: 0,
        elapsedMs: 140_000,
        lowHpClutch: false,
      },
    ],
    biggestHit: 1480,
    biggestHitFloor: 21,
    biggestHitEnemy: 'Ancient Dragon',
    biggestHitSource: 'Cluster Charge',
    fastestSetMs: 1420,
    fastestSetFloor: 21,
    maxCombo: 14,
    maxCleanStreak: 16,
    totalParries: 10,
    totalPerfectParries: 5,
    totalHeals: 4,
    totalShields: 8,
    totalRainbows: 12,
    totalOverkill: 1500,
    totalMistakes: 0,
    clutchWins: 0,
    totalEvolutionsForged: 4,
  };

  const run: SpireRun = {
    ...base,
    phase: 'victory',
    act: 3,
    floor: 21,
    coopPartySize: 3,
    coopRoomCode: 'STAR',
    stats: {
      ...base.stats,
      floorsCleared: 21,
      bossesWon: 3,
      totalDamage: 18_450,
      biggestHit: 1480,
      peakDpm: 3200,
      totalSets: 96,
      parries: 10,
      perfectParries: 5,
      evolutionsForged: 4,
    },
    climbHighlights,
  };

  const coopComparison: CoopDamageComparison = {
    mode: 'climb',
    durationMs: 360_000,
    players: [
      {
        playerId: 'p1',
        name: 'Maya',
        fighter: 'Orange Tabby',
        isLocal: true,
        totalDamage: 18_450,
        sets: 96,
        color: '#F5B800',
      },
      {
        playerId: 'p2',
        name: 'Leo',
        fighter: 'Sly Fox',
        isLocal: false,
        totalDamage: 12_200,
        sets: 82,
        color: '#16AA98',
      },
      {
        playerId: 'p3',
        name: 'Koda',
        fighter: 'Panda',
        isLocal: false,
        totalDamage: 8_700,
        sets: 64,
        color: '#EC4899',
      },
    ],
    points: [
      { tMs: 0, label: 'Start', byPlayer: { p1: 0, p2: 0, p3: 0 } },
      { tMs: 360_000, label: 'Summit', byPlayer: { p1: 18_450, p2: 12_200, p3: 8_700 } },
    ],
  };

  const coopBreakdowns: Record<string, CoopPlayerDamageBreakdown> = {
    p1: {
      totalDamage: 9400,
      durationMs: 140_000,
      xAxisMode: 'time',
      headline: 'Cluster Charge carried the dragon fight',
      sources: [],
      points: [],
      crescendoBeats: [],
      wardrobe: MAYA_WARDROBE,
      highlights: {
        biggestHit: 1480,
        biggestHitSource: 'Cluster Charge',
        fastestSetMs: 1420,
        maxCombo: 14,
        maxCleanStreak: 16,
        parries: 10,
        perfectParries: 5,
        heals: 4,
        shields: 8,
        rainbows: 12,
        overkillDamage: 1500,
        mistakes: 0,
        clutchWins: 0,
        evolutionsForged: 4,
        topWeaponName: 'Cluster Charge',
        elapsedMs: 360_000,
      },
    },
    p2: {
      totalDamage: 6100,
      durationMs: 140_000,
      xAxisMode: 'time',
      headline: 'Lightning Sets',
      sources: [],
      points: [],
      crescendoBeats: [],
      wardrobe: LEO_WARDROBE,
      highlights: {
        biggestHit: 790,
        biggestHitSource: 'Prismatic Ray',
        fastestSetMs: 1120,
        maxCombo: 17,
        maxCleanStreak: 14,
        parries: 4,
        perfectParries: 1,
        heals: 1,
        shields: 2,
        rainbows: 9,
        overkillDamage: 320,
        mistakes: 0,
        clutchWins: 0,
        evolutionsForged: 2,
        topWeaponName: 'Prismatic Ray',
        elapsedMs: 360_000,
      },
    },
    p3: {
      totalDamage: 4300,
      durationMs: 140_000,
      xAxisMode: 'time',
      headline: 'Iron Parries',
      sources: [],
      points: [],
      crescendoBeats: [],
      wardrobe: KODA_WARDROBE,
      highlights: {
        biggestHit: 540,
        biggestHitSource: 'War Drum',
        fastestSetMs: 2240,
        maxCombo: 7,
        maxCleanStreak: 8,
        parries: 18,
        perfectParries: 10,
        heals: 7,
        shields: 15,
        rainbows: 4,
        overkillDamage: 180,
        mistakes: 2,
        clutchWins: 2,
        evolutionsForged: 2,
        topWeaponName: 'Mending Charm',
        elapsedMs: 360_000,
      },
    },
  };

  const now = Date.now();
  const coopPlayers: CoopPlayerInfo[] = [
    {
      playerId: 'p1',
      role: 'host',
      name: 'Maya',
      fighter: 'Orange Tabby',
      ready: true,
      connected: true,
      lastSeenAt: now,
      hearts: 5,
      maxHearts: 6,
      combo: 14,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 0,
      votedNodeId: null,
      phaseReady: true,
      wardrobe: MAYA_WARDROBE,
      highlights: coopBreakdowns.p1.highlights,
    },
    {
      playerId: 'p2',
      role: 'guest',
      name: 'Leo',
      fighter: 'Sly Fox',
      ready: true,
      connected: true,
      lastSeenAt: now,
      hearts: 4,
      maxHearts: 5,
      combo: 17,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 0,
      votedNodeId: null,
      phaseReady: true,
      wardrobe: LEO_WARDROBE,
      highlights: coopBreakdowns.p2.highlights,
    },
    {
      playerId: 'p3',
      role: 'guest',
      name: 'Koda',
      fighter: 'Panda',
      ready: true,
      connected: true,
      lastSeenAt: now,
      hearts: 5,
      maxHearts: 6,
      combo: 7,
      caged: false,
      rescueProgress: 0,
      rescueNeeded: 0,
      votedNodeId: null,
      phaseReady: true,
      wardrobe: KODA_WARDROBE,
      highlights: coopBreakdowns.p3.highlights,
    },
  ];

  return { run, climbHighlights, coopComparison, coopBreakdowns, coopPlayers };
}

describe('Starfall Summit End Screen Recap Wiring & SpireMode Highlight Accumulation', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    capturedAdventureOnFinish = null;
    resetSpireStorage();
  });

  it('renders 3P Co-Op equal-stature crew crest, CREW HONORS card with compliments & ZERO MVP, and switches Highlight Reel <-> Group Photo', () => {
    const fixture = makeCoopVictoryFixture();

    const screen = render(
      <SpireEndScreen
        run={fixture.run}
        victory
        lastFight={null}
        climbHighlights={fixture.climbHighlights}
        coopClimbComparison={fixture.coopComparison}
        coopBreakdowns={fixture.coopBreakdowns}
        coopPlayers={fixture.coopPlayers}
        coopLocalPlayerId="p1"
        localPlayerName="Maya"
        localWardrobe={MAYA_WARDROBE}
        onNewRun={jest.fn()}
        onExitToMenu={jest.fn()}
      />,
    );

    // 1. Celebratory 3-fighter Co-Op hero crest + CREW HONORS card (zero MVP!) + existing sections preserved
    expect(screen.getByTestId('spire-victory')).toBeTruthy();
    expect(screen.getByTestId('spire-end-crew-crest')).toBeTruthy();
    expect(screen.getByTestId('spire-end-crest')).toBeTruthy();
    expect(screen.getByTestId('spire-end-awards-card')).toBeTruthy();
    expect(screen.getByTestId('spire-end-crew-tagline')).toBeTruthy();
    expect(screen.getByText('CREW HONORS')).toBeTruthy();
    expect(screen.queryByTestId('spire-end-mvp-card')).toBeNull();
    expect(screen.queryByText(/\bMVP\b/i)).toBeNull();
    expect(screen.getByText(/Your 3-hero crew shattered the Starfall Summit!/i)).toBeTruthy();
    expect(screen.getByTestId('spire-end-award-p1')).toBeTruthy();
    expect(screen.getByTestId('spire-end-award-p2')).toBeTruthy();
    expect(screen.getByTestId('spire-end-award-p3')).toBeTruthy();
    expect(screen.getByTestId('spire-end-rating')).toBeTruthy();
    expect(screen.getByTestId('spire-end-share-card')).toBeTruthy();
    expect(screen.getByTestId('spire-hero-share-btn')).toBeTruthy();
    expect(screen.getByTestId('spire-hero-video-btn')).toBeTruthy();

    // Crew crest renders all 3 fighters at EQUAL size with their equipped outfits passed through loadoutOverride
    const crestCalls = mockFighterAvatar.mock.calls.map(c => c[0] as Record<string, unknown>);
    const mayaCall = crestCalls.find(p => p.character === 'Orange Tabby' && p.loadoutOverride === MAYA_WARDROBE);
    const leoCall = crestCalls.find(p => p.character === 'Sly Fox' && p.loadoutOverride === LEO_WARDROBE);
    const kodaCall = crestCalls.find(p => p.character === 'Panda' && p.loadoutOverride === KODA_WARDROBE);
    expect(mayaCall).toBeDefined();
    expect(leoCall).toBeDefined();
    expect(kodaCall).toBeDefined();
    expect(mayaCall?.size).toBe(leoCall?.size);
    expect(leoCall?.size).toBe(kodaCall?.size);

    // Neither recap modal is mounted initially
    expect(screen.queryByTestId('summit-highlight-reel-modal')).toBeNull();
    expect(screen.queryByTestId('summit-group-photo-modal')).toBeNull();

    // 2. Tap "Highlight Reel" CTA -> opens SummitHighlightReelModal
    fireEvent.press(screen.getByTestId('spire-open-highlight-reel'));
    expect(screen.getByTestId('summit-highlight-reel-modal')).toBeTruthy();
    expect(screen.queryByTestId('summit-group-photo-modal')).toBeNull();

    // 3. Tap "Take Crew Photo" inside Highlight Reel -> seamless handoff to SummitGroupPhotoModal
    fireEvent.press(screen.getByTestId('summit-reel-open-photo'));
    expect(screen.getByTestId('summit-group-photo-modal')).toBeTruthy();
    expect(screen.queryByTestId('summit-highlight-reel-modal')).toBeNull();
    // Never renders double '##' on seed stamp
    expect(screen.queryByText(/SEED ##/)).toBeNull();
    expect(screen.getByText(/^SEED #4242 ·/)).toBeTruthy();

    // 4. Tap "Highlight Reel" pill inside Group Photo -> navigates back via onBackToReel
    fireEvent.press(screen.getByTestId('summit-photo-back-to-reel'));
    expect(screen.getByTestId('summit-highlight-reel-modal')).toBeTruthy();
    expect(screen.queryByTestId('summit-group-photo-modal')).toBeNull();

    // 5. Close Highlight Reel and open Group Photo directly from SpireEndScreen CTA
    fireEvent.press(screen.getByTestId('summit-reel-close'));
    expect(screen.queryByTestId('summit-highlight-reel-modal')).toBeNull();

    fireEvent.press(screen.getByTestId('spire-open-group-photo'));
    expect(screen.getByTestId('summit-group-photo-modal')).toBeTruthy();
  });

  it('upgrades solo SpireEndScreen hero crest with celebrating FighterAvatar & equipped outfit', () => {
    const soloRun: SpireRun = {
      ...createSpireRun('Sly Fox', 1, 777),
      phase: 'victory',
      act: 3,
      floor: 21,
      stats: {
        ...createSpireRun('Sly Fox', 1, 777).stats,
        floorsCleared: 21,
        totalDamage: 14_200,
        biggestHit: 920,
        peakDpm: 2600,
        totalSets: 88,
        parries: 9,
        perfectParries: 4,
        evolutionsForged: 3,
      },
    };

    const screen = render(
      <SpireEndScreen
        run={soloRun}
        victory
        lastFight={null}
        localPlayerName="Nova"
        localWardrobe={LEO_WARDROBE}
        onNewRun={jest.fn()}
        onExitToMenu={jest.fn()}
      />,
    );

    expect(screen.getByTestId('spire-end-solo-crest')).toBeTruthy();
    expect(screen.getByTestId('spire-end-awards-card')).toBeTruthy();
    expect(screen.getByText('CLIMB HONORS')).toBeTruthy();
    expect(screen.queryByText(/\bMVP\b/i)).toBeNull();
    const avatarCall = mockFighterAvatar.mock.calls.find(
      c => (c[0] as Record<string, unknown>).character === 'Sly Fox',
    )?.[0] as Record<string, unknown> | undefined;
    expect(avatarCall).toBeDefined();
    expect(avatarCall?.size).toBeGreaterThanOrEqual(100);
    expect(avatarCall?.loadoutOverride).toEqual(LEO_WARDROBE);
    expect(avatarCall?.emotion).toBe('victory_proud');
    expect((avatarCall?.emote as { id?: string } | undefined)?.id).toBe('victory_boogie');
  });

  it('accumulates and persists floor highlights onto SpireRun.climbHighlights inside SpireMode.handleBattleFinish', () => {
    let run = createSpireRun('Orange Tabby', 0, 5150);
    const firstBattleNode = run.map.nodes.find(
      n => n.row === 0 && (n.kind === 'skirmish' || n.kind === 'elite' || n.kind === 'boss'),
    );
    expect(firstBattleNode).toBeDefined();
    run = selectSpireNode(run, firstBattleNode!.id);
    run = startSpireEncounter(run);
    expect(run.phase).toBe('fight');

    render(<SpireMode initialRun={run} onExit={jest.fn()} />);
    expect(capturedAdventureOnFinish).not.toBeNull();

    const level = spireEncounterToLevel(run, run.activeEncounter!);
    const virtualSave = spireRunToVirtualSave(run);
    const baseFightRun = createRun(level, virtualSave, { seed: 5150 });
    const syntheticFightRun: RunState = {
      ...baseFightRun,
      status: 'won',
      endReason: 'defeated',
      foeHp: 0,
      hearts: 4,
      totalDamage: 640,
      biggestHit: 285,
      matches: 14,
      mistakes: 0,
      maxCombo: 7,
      maxCleanStreak: 14,
      parriesLanded: 3,
      perfectParriesLanded: 2,
      shields: 2,
      waveShields: 1,
      overkillDamage: 120,
      evolutionsTriggered: 1,
      forgedEvolutions: ['blast-powder:cluster-charge'],
      elapsedMs: 42_000,
      realElapsedMs: 42_000,
      timeLeft: 48,
      log: [
        {
          id: 1,
          kind: 'set',
          t: 42_000,
          damage: 285,
          label: 'Blast Powder',
          set: { sinceLastMs: 1380 } as NonNullable<RunState['log'][number]['set']>,
          lines: [{ type: 'weapon', source: 'Blast Powder', text: 'Blast Powder', amount: 285 }],
        } as unknown as RunState['log'][number],
      ],
      fightMetrics: {
        ...baseFightRun.fightMetrics,
        sets: 14,
        rainbows: 3,
        heals: 1,
        parries: 3,
        perfectParries: 2,
        maxCombo: 7,
        maxCleanStreak: 14,
        maxSingleHit: 285,
        maxOverkill: 120,
        mistakes: 0,
        evolutionsTriggered: 1,
      },
    };

    const syntheticTape = {
      recording: {
        version: 1,
        seed: 5150,
        levelId: level.id,
        fighter: 'Orange Tabby',
        actions: [],
      },
      save: virtualSave,
    } as unknown as FightTape;

    act(() => {
      capturedAdventureOnFinish?.(syntheticFightRun, syntheticTape);
    });

    // Persisted SpireRun in MMKV must include the merged floor climbHighlights without touching runState.ts
    const saved = loadSpireRun();
    expect(saved).not.toBeNull();
    expect(saved?.climbHighlights).toBeDefined();
    expect(saved?.climbHighlights?.floors).toHaveLength(1);
    expect(saved?.climbHighlights?.biggestHit).toBe(285);
    expect(saved?.climbHighlights?.fastestSetMs).toBe(1380);
    expect(saved?.climbHighlights?.maxCombo).toBe(7);
    expect(saved?.climbHighlights?.totalParries).toBe(3);
    expect(saved?.climbHighlights?.totalPerfectParries).toBe(2);
    expect(saved?.climbHighlights?.totalRainbows).toBe(3);
  });

  it('honors initialModal="reel" and initialModal="photo" dev preview shortcuts cleanly', () => {
    const fixture = makeCoopVictoryFixture();

    const reelView = render(
      <SpireEndScreen
        run={fixture.run}
        victory
        lastFight={null}
        climbHighlights={fixture.climbHighlights}
        coopClimbComparison={fixture.coopComparison}
        coopBreakdowns={fixture.coopBreakdowns}
        coopPlayers={fixture.coopPlayers}
        coopLocalPlayerId="p1"
        localPlayerName="Maya"
        localWardrobe={MAYA_WARDROBE}
        initialModal="reel"
        onNewRun={jest.fn()}
        onExitToMenu={jest.fn()}
      />,
    );
    expect(reelView.getByTestId('summit-highlight-reel-modal')).toBeTruthy();
    expect(reelView.queryByTestId('summit-group-photo-modal')).toBeNull();

    const photoView = render(
      <SpireEndScreen
        run={fixture.run}
        victory
        lastFight={null}
        climbHighlights={fixture.climbHighlights}
        coopClimbComparison={fixture.coopComparison}
        coopBreakdowns={fixture.coopBreakdowns}
        coopPlayers={fixture.coopPlayers}
        coopLocalPlayerId="p1"
        localPlayerName="Maya"
        localWardrobe={MAYA_WARDROBE}
        initialModal="photo"
        onNewRun={jest.fn()}
        onExitToMenu={jest.fn()}
      />,
    );
    expect(photoView.getByTestId('summit-group-photo-modal')).toBeTruthy();
    expect(photoView.queryByTestId('summit-highlight-reel-modal')).toBeNull();
  });

  it('defensively hydrates legacy saved SpireRuns missing stats.forgedRecipeIds without throwing', () => {
    const legacy = createSpireRun('Orange Tabby', 0, 1337);
    const { forgedRecipeIds: _dropped, ...legacyStatsWithoutRecipes } = legacy.stats;
    void _dropped;
    const hydrated = hydrateSpireRun({ ...legacy, stats: legacyStatsWithoutRecipes });
    expect(hydrated).not.toBeNull();
    expect(Array.isArray(hydrated?.stats.forgedRecipeIds)).toBe(true);
    expect(hydrated?.stats.forgedRecipeIds).toEqual([]);
  });
});
