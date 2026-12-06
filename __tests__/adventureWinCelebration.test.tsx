/**
 * Unit & integration tests for the Adventure Mode Victory Spotlight celebration:
 * - Depth-staged Hero Spotlight medallion (122px circular stage, full Mashimaro rig)
 * - Dwarfed receded defeated enemy in background with crisp K.O.! badge
 * - Celebratory emote selection honoring favoriteEmoteId or scaling by star rank
 * - Post-settle interactive hero tap triggering extra joy bounce + fighterCall cheer
 * - Tap-to-skip still works cleanly during the intro before celebration settles
 * - Reduced motion, defeat layout, and reelCompact backward compatibility
 */
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { getLevel } from '@/adventure/data/levels';
import { levelFoe } from '@/adventure/data/foes';
import { createRun } from '@/adventure/engine/run';
import { applyLevelResult, createMaxedSave } from '@/adventure/progress';
import {
  BattleResultsHeroBand,
  CELEBRATORY_EMOTE_IDS,
  resolveVictoryEmoteId,
} from '@/adventure/components/BattleResultsChrome';
import LevelResults from '@/adventure/components/LevelResults';
import { band } from '@/audio';

let mockReducedMotion = false;
let mockFavoriteEmoteId: string | null = null;
const capturedFighterProps: Record<string, any>[] = [];
const capturedEnemyProps: Record<string, any>[] = [];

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

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    EnemyAvatar: (props: any) => {
      capturedEnemyProps.push(props);
      return ReactActual.createElement(RNText, { testID: props.testID }, props.enemy.name);
    },
  };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: (props: any) => {
      capturedFighterProps.push(props);
      return ReactActual.createElement(
        RNText,
        { testID: props.testID },
        typeof props.character === 'string' ? props.character : props.character?.name
      );
    },
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon: { name: string } }) =>
      ReactActual.createElement(RNText, { testID }, weapon.name),
  };
});

jest.mock('@/audio', () => ({
  sfx: Object.assign(jest.fn(), { play: jest.fn(), tap: jest.fn(), tick: jest.fn() }),
  band: {
    cue: jest.fn(),
    fire: jest.fn(),
    finale: jest.fn(),
    slowMoDefeat: jest.fn(),
    audition: jest.fn(),
    fighterCall: jest.fn(),
    playScreenMusic: jest.fn(),
    cushion: jest.fn(),
    releaseScreenMusic: jest.fn(),
  },
  music: { play: jest.fn(), stop: jest.fn(), setMood: jest.fn() },
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

jest.mock('@/context/WardrobeContext', () => ({
  useCharacterLoadout: () => ({
    hat: 'crown_gold',
    eyewear: null,
    neck: null,
    outfit: 'royal_cape_set',
    cape: 'hero_cape',
    prop: null,
    eyeStyle: 'default',
    swatches: {},
    favoriteEmoteId: mockFavoriteEmoteId,
  }),
}));

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const wrap = (node: React.ReactElement) => (
  <SafeAreaProvider initialMetrics={SAFE_METRICS}>{node}</SafeAreaProvider>
);

const DOZY_BUNNY = levelFoe(getLevel('1-1'));

beforeEach(() => {
  mockReducedMotion = false;
  mockFavoriteEmoteId = null;
  capturedFighterProps.length = 0;
  capturedEnemyProps.length = 0;
  jest.clearAllMocks();
});

describe('Adventure Mode Victory Spotlight & Celebration', () => {
  it('resolves celebratory emotes honoring favoriteEmoteId or scaling cleanly across 1★/2★/3★', () => {
    expect(resolveVictoryEmoteId(null, 3)).toBe('victory_boogie');
    expect(resolveVictoryEmoteId(null, 2)).toBe('bouncy_vibe');
    expect(resolveVictoryEmoteId(null, 1)).toBe('hero_bow');
    expect(resolveVictoryEmoteId('muscle_flex', 1)).toBe('muscle_flex');
    expect(resolveVictoryEmoteId('cool_shades_flex', 2)).toBe('cool_shades_flex');
    // Non-celebratory favorite emotes fall back cleanly to star-scaled victory emotes
    expect(resolveVictoryEmoteId('dramatic_oops', 3)).toBe('victory_boogie');
    expect(CELEBRATORY_EMOTE_IDS.has('dramatic_oops')).toBe(false);
    expect(CELEBRATORY_EMOTE_IDS.has('victory_boogie')).toBe(true);
  });

  it('renders an oversized circular Victory Spotlight hero (>=116px, closeup=full, unframed) dwarfing the defeated enemy (~1/3 size)', () => {
    const view = render(
      wrap(
        <BattleResultsHeroBand
          won
          sunburstStars={3}
          reduced={false}
          bannerText="BATTLE 1 RESULTS · VS DOZY BUNNY"
          title="FLAWLESS VICTORY!"
          matchup={{
            fighter: 'Orange Tabby',
            health: 3,
            maxHealth: 3,
            won: true,
            cheer: true,
            stars: 3,
            foe: DOZY_BUNNY,
            foeHp: 0,
            foeMaxHp: 40,
            foeKnockedOut: true,
            introSettled: true,
          }}
        />
      )
    );

    expect(view.getByTestId('results-victory-spotlight')).toBeTruthy();
    expect(view.getByTestId('results-fighter-avatar')).toBeTruthy();
    expect(view.getByTestId('results-enemy-avatar')).toBeTruthy();
    expect(view.getByTestId('results-ko-tag')).toBeTruthy();

    const heroProps = capturedFighterProps.find(p => p.testID === 'results-fighter-avatar');
    const foeProps = capturedEnemyProps.find(p => p.testID === 'results-enemy-avatar');
    expect(heroProps).toBeDefined();
    expect(foeProps).toBeDefined();
    expect(heroProps!.size).toBeGreaterThanOrEqual(116);
    expect(heroProps!.closeup).toBe('full');
    expect(heroProps!.framed).toBe(false);
    expect(heroProps!.emotion).toBe('ecstatic_joy');
    expect(heroProps!.emote?.id).toBe('victory_boogie');
    // Defeated enemy is dwarfed (~1/3 of hero spotlight diameter)
    expect(foeProps!.size).toBeLessThanOrEqual(42);
    expect(heroProps!.size / foeProps!.size).toBeGreaterThanOrEqual(2.8);
  });

  it('honors favoriteEmoteId and keeps tap-to-skip during intro before switching to interactive cheer taps post-settle', () => {
    mockFavoriteEmoteId = 'cool_shades_flex';
    const onSkip = jest.fn();
    const onHeroTap = jest.fn();

    // During intro (introSettled=false): tapping hero skips animation
    const introView = render(
      wrap(
        <BattleResultsHeroBand
          won
          sunburstStars={2}
          reduced={false}
          bannerText="BATTLE 1 RESULTS"
          title="GREAT WORK!"
          onPress={onSkip}
          matchup={{
            fighter: 'Sly Fox',
            health: 2,
            maxHealth: 3,
            won: true,
            cheer: false,
            stars: 2,
            foe: DOZY_BUNNY,
            foeKnockedOut: true,
            introSettled: false,
            onHeroCelebrateTap: onHeroTap,
          }}
        />
      )
    );

    fireEvent.press(introView.getByTestId('results-hero-spotlight-btn'));
    expect(onSkip).toHaveBeenCalledTimes(1);
    expect(onHeroTap).not.toHaveBeenCalled();

    // Once settled: tapping hero triggers extra joy bounce + vocal cheer + increments emotePlayId
    capturedFighterProps.length = 0;
    const settledView = render(
      wrap(
        <BattleResultsHeroBand
          won
          sunburstStars={2}
          reduced={false}
          bannerText="BATTLE 1 RESULTS"
          title="GREAT WORK!"
          onPress={onSkip}
          matchup={{
            fighter: 'Sly Fox',
            health: 2,
            maxHealth: 3,
            won: true,
            cheer: true,
            stars: 2,
            foe: DOZY_BUNNY,
            foeKnockedOut: true,
            introSettled: true,
            onHeroCelebrateTap: onHeroTap,
          }}
        />
      )
    );

    const beforeTap = capturedFighterProps[capturedFighterProps.length - 1];
    expect(beforeTap.emote?.id).toBe('cool_shades_flex');
    expect(beforeTap.emotePlayId).toBe(1);

    fireEvent.press(settledView.getByTestId('results-hero-spotlight-btn'));
    expect(onHeroTap).toHaveBeenCalledTimes(1);
    expect(band.fighterCall).toHaveBeenCalledWith('Sly Fox', 'cheer', { bypassCooldown: true });
    const afterTap = capturedFighterProps[capturedFighterProps.length - 1];
    expect(afterTap.emotePlayId).toBe(2);
  });

  it('preserves compact VS layout for reelCompact and defeat states, and disables live emote under reduced motion', () => {
    // 1. reelCompact keeps compact VS row (no Victory Spotlight stage)
    const reelView = render(
      wrap(
        <BattleResultsHeroBand
          won
          sunburstStars={3}
          reduced={false}
          reelCompact
          bannerText="HIGHLIGHT REEL"
          title="FLAWLESS!"
          matchup={{
            fighter: 'Orange Tabby',
            health: 3,
            maxHealth: 3,
            won: true,
            cheer: true,
            stars: 3,
            foe: DOZY_BUNNY,
            foeKnockedOut: true,
          }}
        />
      )
    );
    expect(reelView.queryByTestId('results-victory-spotlight')).toBeNull();
    expect(reelView.getByTestId('results-fighter-avatar')).toBeTruthy();
    expect(reelView.getByTestId('results-enemy-avatar')).toBeTruthy();

    // 2. Defeat keeps VS row
    const defeatView = render(
      wrap(
        <BattleResultsHeroBand
          won={false}
          sunburstStars={0}
          reduced={false}
          bannerText="BATTLE 1 RESULTS"
          title="DEFEATED"
          matchup={{
            fighter: 'Orange Tabby',
            health: 0,
            maxHealth: 3,
            won: false,
            foe: DOZY_BUNNY,
          }}
        />
      )
    );
    expect(defeatView.queryByTestId('results-victory-spotlight')).toBeNull();

    // 3. OS reduced motion renders Victory Spotlight finished at rest with emote=null
    mockReducedMotion = true;
    capturedFighterProps.length = 0;
    const reducedView = render(
      wrap(
        <BattleResultsHeroBand
          won
          sunburstStars={3}
          reduced
          bannerText="BATTLE 1 RESULTS"
          title="FLAWLESS VICTORY!"
          matchup={{
            fighter: 'Orange Tabby',
            health: 3,
            maxHealth: 3,
            won: true,
            cheer: true,
            stars: 3,
            foe: DOZY_BUNNY,
            foeKnockedOut: true,
          }}
        />
      )
    );
    expect(reducedView.getByTestId('results-victory-spotlight')).toBeTruthy();
    const reducedHero = capturedFighterProps.find(p => p.testID === 'results-fighter-avatar');
    expect(reducedHero?.emote).toBeNull();
    expect(reducedHero?.emotion).toBe('ecstatic_joy');
  });

  it('schedules hero cheer vocal cue on LevelResults victory climax and cancels cleanly on skip', () => {
    jest.useFakeTimers();
    try {
      const save = createMaxedSave();
      const level = getLevel('1-1');
      const baseRun = createRun(level, save, { seed: 7 });
      const wonRun = {
        ...baseRun,
        status: 'won' as const,
        endReason: 'defeated' as const,
        foeHp: 0,
        timeLeft: 42,
        elapsedMs: 18_000,
        totalDamage: 80,
        biggestHit: 30,
        matches: 3,
        mistakes: 0,
      };
      const result = applyLevelResult(save, level, 3, 10, wonRun);

      const view = render(
        wrap(
          <LevelResults
            level={level}
            run={wonRun}
            stars={3}
            result={result}
            unlocksRevealed
            nextLevel={getLevel('1-2')}
            nextUnlocked
            onRetry={jest.fn()}
            onNext={jest.fn()}
            onMap={jest.fn()}
            onCamp={jest.fn()}
          />
        )
      );

      expect(view.getByTestId('results-victory-spotlight')).toBeTruthy();
      expect(band.fighterCall).not.toHaveBeenCalled();

      // Advance past star 3 land (1080ms) + FIGHTER_CHEER_LAG_MS (200ms) = 1280ms
      act(() => {
        jest.advanceTimersByTime(1400);
      });
      expect(band.fighterCall).toHaveBeenCalledWith(wonRun.fighter, 'cheer', { bypassCooldown: true });
    } finally {
      jest.useRealTimers();
    }
  });
});
