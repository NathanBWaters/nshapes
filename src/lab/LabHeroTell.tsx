/**
 * Live hero rule-breaker status pill / timing tell beside your fighter (`LabHeroTell.tsx` — Master Plan v3 §4.2).
 *
 * Covers all 15 rule-breaking Summit Peak heroes with zero pulsing:
 *  - Monkey (`L↔R Mirror`), Panda (`3/3 ×2`), Crafty Platypus (`0 / ×3`), Orange Tabby (`9♥ Blood`),
 *    Bandit Raccoon (`9-Belt`), Sleepy Sloth (`½ Clock · 4s` + fill ring), Sly Fox (`Fast: ×3` + countdown ring),
 *    Cairn Turtle (`Middle +N`), Emperor Penguin (`Lasers`), Chill Capybara (`All-Bolt`),
 *    Ember Tiger (`All-Orange`), Axolotl (`Echo %`), March Hare (`1·2·★3` beat pip),
 *    Plump Pig (`Coins +N%`), Corgi (`Golden Ball`).
 *
 * Strictly finite GPU-only pop on ready transitions, full reduced-motion support, zero infinite loops.
 */
import React, { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { CraftIcon } from '@/components/papercraft';
import { INK } from '@/components/ui';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabFighterPassive } from './catalog';
import { findValidLabSets, maxLabWeaponsFor, type LabLiveStats } from './engine';
import { foxFastWindowMs, HERO, HERO_CAIRN_SLOT, type HeroTell } from './heroRules';
import type { LabFightState, LabRunState } from './types';

const BOX = 32;
const R = 13;
const AROUND = 2 * Math.PI * R;
const MINI_RING = 18;
const MINI_R = 7;
const MINI_AROUND = 2 * Math.PI * MINI_R;

export interface HeroStatusTell {
  kind: 'pill' | 'ring_pill' | 'beats_pill';
  label: string;
  says: string;
  icon: IconName;
  accent: string;
  good: boolean;
  /** 0..1 progress ring for time-based heroes (Sloth fills up, Fox empties). */
  share?: number;
  /** 1..3 next beat for March Hare (`1·2·★3`). */
  beatNext?: number;
  beatOf?: number;
}

/** Pure helper returning live status pill metadata for all 15 rule-breaking Summit Peak heroes. */
export const getHeroStatusTell = (
  run: Pick<
    LabRunState,
    | 'fighter'
    | 'weapons'
    | 'maxWeapons'
    | 'maxHearts'
    | 'coins'
    | 'cairnSlot'
    | 'penguinLaserBonus'
    | 'penguinRainbows'
    | 'axolotlEchoBonus'
    | 'attrs'
  >,
  fight: Pick<
    LabFightState,
    'matches' | 'elapsedMs' | 'lastMatchAtMs' | 'activeAttributes' | 'slotPower' | 'cairnSlot' | 'board' | 'oiledSlots' | 'goldenBallSlot'
  > & { baseAttributes?: LabFightState['baseAttributes'] },
  stats?: Pick<LabLiveStats, 'echoPct'> | null
): HeroStatusTell => {
  const passive = getLabFighterPassive(run.fighter);
  const waitedMs = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);

  switch (run.fighter) {
    case 'Monkey':
      return {
        kind: 'pill',
        label: 'Left = Right',
        says: 'Match a left or right card and the one across pops too',
        icon: 'lorc/mirror-mirror',
        accent: passive.accent,
        good: true,
      };
    case 'Panda': {
      const cap = maxLabWeaponsFor(run);
      return {
        kind: 'pill',
        label: `${run.weapons.length}/${cap} · ×${HERO.pandaAllDmgMult}`,
        says: `${run.weapons.length} of ${cap} weapons. Everything deals ×${HERO.pandaAllDmgMult} damage`,
        icon: passive.icon,
        accent: passive.accent,
        good: true,
      };
    }
    case 'Crafty Platypus':
      return {
        kind: 'pill',
        label: 'Weapons ×3',
        says: 'Weapons and items deal ×3 damage. Your Sets alone deal 0',
        icon: passive.icon,
        accent: passive.accent,
        good: true,
      };
    case 'Orange Tabby':
      return {
        kind: 'pill',
        label: `Pay with ♥`,
        says: `You can trade a heart for any Shop item. You have ${run.maxHearts}`,
        icon: passive.icon,
        accent: passive.accent,
        good: run.maxHearts > HERO.tabbyMinMaxHearts,
      };
    case 'Bandit Raccoon': {
      const cap = maxLabWeaponsFor(run);
      return {
        kind: 'pill',
        label: `${run.weapons.length}/${cap} weapons`,
        says: `${run.weapons.length} of ${cap} weapons, +${Math.round(HERO.raccoonPerWeapon * 100)}% damage for each`,
        icon: passive.icon,
        accent: passive.accent,
        good: run.weapons.length >= 4,
      };
    }
    case 'Sleepy Sloth': {
      const share = Math.min(1, waitedMs / HERO.slothWaitMs);
      const ready = share >= 1;
      const waitSec = Math.max(1, Math.ceil((HERO.slothWaitMs - waitedMs) / 1000));
      return {
        kind: 'ring_pill',
        label: ready ? `Now ×${HERO.slothWaited}` : `Wait ${waitSec}s`,
        says: ready ? `Now: ×${HERO.slothWaited} damage` : `Wait ${waitSec} seconds for ×${HERO.slothWaited} damage`,
        icon: 'lorc/stopwatch',
        accent: passive.accent,
        good: ready,
        share,
      };
    }
    case 'Sly Fox': {
      const windowMs = foxFastWindowMs(fight.baseAttributes?.length ?? fight.activeAttributes.length);
      const windowSec = Math.round((windowMs / 1000) * 10) / 10;
      const share = fight.matches === 0 ? 1 : Math.max(0, 1 - waitedMs / windowMs);
      const fast = share > 0;
      return {
        kind: 'ring_pill',
        label: fast ? `Fast: ×${HERO.foxWeaponRepeats}` : 'Too slow',
        says: fast ? `Under ${windowSec} seconds: weapons fire ${HERO.foxWeaponRepeats} times` : `Over ${windowSec} seconds: no bonus`,
        icon: passive.icon,
        accent: passive.accent,
        good: fast,
        share,
      };
    }
    case 'Cairn Turtle': {
      const slot = fight.cairnSlot ?? run.cairnSlot ?? HERO_CAIRN_SLOT;
      const power = Math.round(fight.slotPower[slot] ?? HERO.turtleStart);
      const middleCard = slot >= 0 && slot < fight.board.length ? fight.board[slot] : undefined;
      const hasMiddleSet = Boolean(
        middleCard &&
          findValidLabSets(fight.board, fight.activeAttributes).some(trio =>
            trio.some(c => c.id === middleCard.id)
          )
      );
      if (!hasMiddleSet) {
        return {
          kind: 'pill',
          label: 'Clear any Set',
          says: 'No middle Set — clear any Set',
          icon: 'lorc/anvil',
          accent: '#9A6B2F',
          good: false,
        };
      }
      return {
        kind: 'pill',
        label: `Middle +${power}`,
        says: `The middle spot deals +${power} damage`,
        icon: 'lorc/anvil',
        accent: passive.accent,
        good: power >= 30,
      };
    }
    case 'Emperor Penguin': {
      const freeLasers = 1 + (run.penguinLaserBonus ?? 0);
      const step = (run.penguinRainbows ?? 0) % HERO.penguinRainbowsPerLaser;
      return {
        kind: 'pill',
        label: freeLasers > 1 ? `Lasers ×${freeLasers}` : `Lasers ${step}/${HERO.penguinRainbowsPerLaser}`,
        says: `Rainbow Sets fire ${freeLasers} free ${freeLasers === 1 ? 'Laser' : 'Lasers'} . ${step} of ${HERO.penguinRainbowsPerLaser} Rainbows to the next one`,
        icon: 'lorc/laser-blast',
        accent: passive.accent,
        good: freeLasers >= 2,
      };
    }
    case 'Chill Capybara': {
      const boltsOnBoard = fight.board.filter(c => c.shape === 'squiggle').length;
      return {
        kind: 'pill',
        label: 'Match 3 bolts',
        says: `Match 3 bolts to zap the others. ${boltsOnBoard} on the board`,
        icon: passive.icon,
        accent: passive.accent,
        good: boltsOnBoard >= 3,
      };
    }
    case 'Ember Tiger': {
      const oiledCount = fight.oiledSlots?.length ?? 0;
      return {
        kind: 'pill',
        label: 'Match 3 orange',
        says: 'Match 3 orange cards to start a free Fire',
        icon: 'lorc/fire-ring',
        accent: passive.accent,
        good: oiledCount > 0,
      };
    }
    case 'Axolotl': {
      const echoPct = Math.round(
        stats?.echoPct ?? (HERO.axolotlEcho + (run.axolotlEchoBonus ?? 0) + (run.attrs.bonusEchoPct ?? 0))
      );
      return {
        kind: 'pill',
        label: `Echo ${echoPct}%`,
        says: `${echoPct}% Echo chance. Every Echo heals 1 heart`,
        icon: 'lorc/echo-ripples',
        accent: passive.accent,
        good: echoPct >= 50,
      };
    }
    case 'March Hare': {
      const next = (fight.matches % HERO.hareBeat) + 1;
      const ready = next === HERO.hareBeat;
      return {
        kind: 'beats_pill',
        label: '1·2·★3',
        says: ready
          ? 'This Set Crits and fires 3 times'
          : `Set ${next} of ${HERO.hareBeat}. The 3rd is the big one`,
        icon: passive.icon,
        accent: passive.accent,
        good: ready,
        beatNext: next,
        beatOf: HERO.hareBeat,
      };
    }
    case 'Plump Pig': {
      const bonusPct = Math.floor(run.coins / HERO.pigCoinsPerPct);
      return {
        kind: 'pill',
        label: `Coins +${bonusPct}%`,
        says: `Your ${run.coins} coins give +${bonusPct}% damage`,
        icon: 'lorc/swap-bag',
        accent: passive.accent,
        good: bonusPct >= 25,
      };
    }
    case 'Corgi': {
      const onBoard = typeof fight.goldenBallSlot === 'number' && fight.goldenBallSlot >= 0;
      return {
        kind: 'pill',
        label: 'Golden ball',
        says: onBoard ? 'Match the golden ball on the board' : 'The golden ball comes back soon',
        icon: passive.icon,
        accent: passive.accent,
        good: onBoard,
      };
    }
    default:
      return {
        kind: 'pill',
        label: passive.badge,
        says: passive.summary,
        icon: passive.icon,
        accent: passive.accent,
        good: false,
      };
  }
};

export interface LabHeroTellProps {
  /** Legacy timing/beat tell from `heroTell(fighter, fight)` (backward-compatible). */
  tell?: HeroTell | null;
  /** Live run & fight for all 15 rule-breaking Summit Peak hero status pills. */
  run?: LabRunState;
  fight?: LabFightState;
  stats?: LabLiveStats | null;
  reduced: boolean;
}

export const LabHeroTell: React.FC<LabHeroTellProps> = memo(function LabHeroTell({ tell, run, fight, stats, reduced }) {
  const textScale = useTextScale();
  const status = run && fight ? getHeroStatusTell(run, fight, stats) : null;
  const good = status ? status.good : Boolean(tell?.good);

  const scale = useSharedValue(1);
  useEffect(() => {
    if (!good || reduced) {
      cancelAnimation(scale);
      scale.value = 1;
      return;
    }
    scale.value = withSequence(
      withTiming(SCALE.reward, { duration: Math.round(MS.feedback * 0.6), easing: EASE.enter }),
      withSpring(1, SPRING.snappy)
    );
    return () => cancelAnimation(scale);
  }, [good, reduced, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  // Modern 15-hero status pill mode
  if (status) {
    const fontSize = scaleText(11, textScale);
    if (status.kind === 'beats_pill') {
      const next = status.beatNext ?? 1;
      return (
        <Animated.View
          testID="lab-hero-tell"
          accessible
          accessibilityLabel={status.says}
          style={[s.pill, status.good ? s.pillGold : s.pillCalm, { borderColor: status.good ? '#8A5A0B' : status.accent }, pop]}
        >
          <View style={s.beatsRow}>
            {[1, 2, 3].map(n => {
              const isCurrent = n === next;
              const isDone = n < next;
              return (
                <React.Fragment key={n}>
                  {n > 1 && <Text style={[s.beatDot, { fontSize }]}>·</Text>}
                  <Text
                    style={[
                      s.beatText,
                      { fontSize },
                      isCurrent && (n === 3 ? s.beatStarActive : s.beatCurrent),
                      isDone && s.beatDone,
                    ]}
                  >
                    {n === 3 ? '★3' : String(n)}
                  </Text>
                </React.Fragment>
              );
            })}
          </View>
        </Animated.View>
      );
    }

    if (status.kind === 'ring_pill') {
      const share = status.share ?? 0;
      return (
        <Animated.View
          testID="lab-hero-tell"
          accessible
          accessibilityLabel={status.says}
          style={[s.pill, status.good ? s.pillGold : s.pillCalm, { borderColor: status.good ? '#8A5A0B' : status.accent }, pop]}
        >
          <View style={s.miniRingWrap}>
            <Svg width={MINI_RING} height={MINI_RING} viewBox={`0 0 ${MINI_RING} ${MINI_RING}`}>
              <Circle cx={MINI_RING / 2} cy={MINI_RING / 2} r={MINI_R} fill="none" stroke="rgba(54, 36, 18, 0.2)" strokeWidth={2.5} />
              <Circle
                cx={MINI_RING / 2}
                cy={MINI_RING / 2}
                r={MINI_R}
                fill="none"
                stroke={status.good ? '#92400E' : status.accent}
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeDasharray={`${MINI_AROUND * share} ${MINI_AROUND}`}
                transform={`rotate(-90 ${MINI_RING / 2} ${MINI_RING / 2})`}
                opacity={share > 0.01 ? 1 : 0}
              />
            </Svg>
          </View>
          <Text style={[s.pillText, { fontSize, color: status.good ? '#4A3208' : INK }]} numberOfLines={1}>
            {status.label}
          </Text>
        </Animated.View>
      );
    }

    return (
      <Animated.View
        testID="lab-hero-tell"
        accessible
        accessibilityLabel={status.says}
        style={[s.pill, status.good ? s.pillGold : s.pillCalm, { borderColor: status.good ? '#8A5A0B' : status.accent }, pop]}
      >
        <Icon name={status.icon} size={13} color={status.good ? '#78350F' : status.accent} noShadow />
        <Text style={[s.pillText, { fontSize, color: status.good ? '#4A3208' : INK }]} numberOfLines={1}>
          {status.label}
        </Text>
      </Animated.View>
    );
  }

  // Legacy 3-hero ring/beat circle fallback when rendered with only `tell`
  if (!tell) return null;
  const share = tell.kind === 'ring' ? tell.share : tell.next / tell.of;
  return (
    <Animated.View testID="lab-hero-tell" accessible accessibilityLabel={tell.says} style={[s.box, pop]}>
      <Svg width={BOX} height={BOX} viewBox={`0 0 ${BOX} ${BOX}`} style={StyleSheet.absoluteFill}>
        <Circle cx={BOX / 2} cy={BOX / 2} r={BOX / 2 - 0.5} fill={INK} />
        <Circle cx={BOX / 2} cy={BOX / 2} r={R - 2} fill={good ? PAPER.gold : '#FFFDF7'} />
        <Circle
          cx={BOX / 2}
          cy={BOX / 2}
          r={R}
          fill="none"
          stroke={good ? '#FFE08A' : '#8FD3E8'}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={`${AROUND * share} ${AROUND}`}
          transform={`rotate(-90 ${BOX / 2} ${BOX / 2})`}
          opacity={share > 0.01 ? 1 : 0}
        />
      </Svg>
      {tell.kind === 'beats' ? (
        <Text style={s.count}>{tell.next}</Text>
      ) : (
        <View style={!good && s.dim}>
          <CraftIcon name={good ? 'fist' : 'stopwatch'} size={15} />
        </View>
      )}
    </Animated.View>
  );
});

const s = StyleSheet.create({
  box: { width: BOX, height: BOX, alignItems: 'center', justifyContent: 'center' },
  dim: { opacity: 0.75 },
  count: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 15, lineHeight: 18, color: INK },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3.5,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    borderWidth: 1.5,
    maxWidth: 108,
  },
  pillCalm: { backgroundColor: 'rgba(255, 250, 238, 0.96)' },
  pillGold: { backgroundColor: PAPER.goldLight },
  pillText: { fontFamily: DISPLAY_FONT, fontWeight: '900', lineHeight: 14, flexShrink: 1, fontVariant: ['tabular-nums'] },
  miniRingWrap: { width: MINI_RING, height: MINI_RING, alignItems: 'center', justifyContent: 'center' },
  beatsRow: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  beatDot: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#8C7355' },
  beatText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#7A6855', fontVariant: ['tabular-nums'] },
  beatCurrent: { color: INK },
  beatDone: { color: '#A38B6D' },
  beatStarActive: { color: '#7C2D12' },
});
