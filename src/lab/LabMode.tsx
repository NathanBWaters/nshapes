/**
 * Contraption Lab (`src/lab/LabMode.tsx`) — Isolated Brotato × Balatro Prototype.
 *
 * Accessible right below Starfall Summit on the Main Menu (`testID="menu-lab"`).
 * Showcases:
 *  - Flattened human-scale damage (zero {evo} spikes, zero boilerplate compoundingMult)
 *  - 8 Live Run Attributes with >100% Multi-Proc Overflow
 *  - 12 Board-Changing Weapons (+ Permanent Evolutions) & 24 Brotato Converter Relics (`A -> B`)
 *  - Balatro-Style Paced Causal Chain Theater (tap any card anytime to fast-forward!)
 *  - Full Cross-Floor RunCarryoverState (hardened Slot Power, Starting Links, Run Coins, Relics)
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import GameBoard from '@/components/GameBoard';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { EnemyAvatar } from '@/components/enemies';
import { PaperTextureLayer } from '@/components/papercraft';
import { INK, TactilePressable } from '@/adventure/components/ui';
import { allSets } from '@/adventure/engine/sets';
import { band, sfx } from '@/audio';
import { useAppActive } from '@/hooks/useAppActive';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { triggerHaptic } from '@/utils/haptics';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import type { Card, PlayerStats } from '@/types';
import {
  LAB_ATTRIBUTES,
  LAB_PRESETS,
  LAB_RELIC_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import {
  advanceAfterLabFloorWin,
  buyLabShopOffer,
  computeLabLiveStats,
  continueLabEndless,
  createLabRun,
  evolveLabWeapon,
  forgeLabBoardSlot,
  forgeLabStartingLink,
  healLabRun,
  LAB_FINAL_FLOOR,
  LAB_GRID_COLS,
  rerollLabShop,
  resolveLabMatch,
  startLabFloor,
} from './engine';
import { LabBoardOverlay, LabChainTicker } from './LabChainOverlay';
import { LabShopView } from './LabShopView';
import type { ChainStep, LabFightState, LabPresetId, LabRunState } from './types';

const EMPTY_IDS: readonly string[] = [];
const EMPTY_WEAPONS: never[] = [];

const BASE_BOARD_STATS: PlayerStats = {
  level: 1,
  money: 0,
  luck: 0,
  health: 8,
  maxHealth: 8,
  fieldSize: 12,
  freeRerolls: 0,
  explosion: 0,
  damage: 1,
  bombTimer: 0,
  hints: 3,
  maxHints: 5,
  explosionChance: 0,
  explosionDamage: 0,
  laserDamage: 0,
  ricochetDamage: 0,
  burnDamage: 0,
  boardGrowthChance: 0,
  boardGrowthAmount: 0,
  fireSpreadChance: 0,
  healingChance: 0,
  hintGainChance: 0,
  coinGainChance: 0,
  timeGainChance: 0,
  timeGainAmount: 0,
  timeGainTriggerCap: 5,
  laserChance: 0,
  startingTime: 0,
  ricochetChance: 0,
  ricochetChainChance: 0,
  echoChance: 0,
  chainReactionChance: 0,
  connectionChance: 0,
  startingConnections: 0,
  echoTimeBonusPerLink: 0,
  linkedFireMultiplier: 1,
  bonusConnectionChance: 0,
};

// ─── Bouncing Gear / Relic Chip ──────────────────────────────────────────────

const ContraptionChip: React.FC<{
  testID: string;
  icon: IconName;
  accent: string;
  label: string;
  count?: number;
  evolved?: boolean;
  isRelic?: boolean;
  activeBadge?: string | null;
  selected: boolean;
  reduced: boolean;
  onPress: () => void;
}> = memo(function ContraptionChip({
  testID,
  icon,
  accent,
  label,
  count = 1,
  evolved = false,
  isRelic = false,
  activeBadge,
  selected,
  reduced,
  onPress,
}) {
  const scale = useSharedValue(1);

  useEffect(() => {
    if (!activeBadge || reduced) {
      cancelAnimation(scale);
      scale.value = 1;
      return;
    }
    scale.value = 0.88;
    scale.value = withSequence(
      withTiming(SCALE.reward + 0.08, { duration: Math.round(MS.feedback * 0.6), easing: EASE.enter }),
      withSpring(1, SPRING.snappy)
    );
    return () => cancelAnimation(scale);
  }, [activeBadge, reduced, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View style={[st.chipOuter, animStyle]}>
      {!!activeBadge && (
        <View style={[st.floatingBadge, { backgroundColor: accent }]} pointerEvents="none">
          <Text style={st.floatingBadgeText} numberOfLines={1}>{activeBadge}</Text>
        </View>
      )}
      <TactilePressable
        testID={testID}
        onPress={onPress}
        style={[
          st.gearChip,
          isRelic && st.relicChip,
          { borderColor: activeBadge ? accent : evolved ? '#7C3AED' : selected ? INK : `${accent}77` },
          activeBadge ? { backgroundColor: `${accent}24`, borderWidth: 2 } : null,
          evolved && !activeBadge && { backgroundColor: '#F5F3FF' },
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${label}${evolved ? ' (Evolved)' : ''}`}
      >
        <Icon name={icon} size={16} color={accent} noShadow />
        {count > 1 && (
          <View style={st.countBadge}>
            <Text style={st.countBadgeText}>×{count}</Text>
          </View>
        )}
        {evolved && (
          <View style={st.evoStarBadge}>
            <Icon name="delapouite/sparkles" size={8.5} color="#FFFFFF" noShadow />
          </View>
        )}
      </TactilePressable>
    </Animated.View>
  );
});

// ─── Main Contraption Lab Component ──────────────────────────────────────────

export interface LabModeProps {
  onExit: () => void;
}

const playStepSound = (step: ChainStep, stepIdx: number) => {
  try {
    if (typeof band?.cue === 'function') {
      band.cue('multStep', { slot: 0, amount: Math.min(8, stepIdx + 1) });
    }
    switch (step.sound) {
      case 'coin': sfx('coin'); break;
      case 'blast': sfx('explosion'); break;
      case 'fire': sfx('laser'); break;
      case 'link': sfx('ricochet'); break;
      case 'echo': sfx('rainbow'); break;
      case 'clarity':
      case 'holo': sfx('hint'); break;
      case 'anvil': sfx('confirm'); break;
      default: sfx('match'); break;
    }
  } catch { /* audio optional in headless/test */ }
};

export const LabMode: React.FC<LabModeProps> = ({ onExit }) => {
  const insets = usePWASafeAreaInsets();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();

  const [run, setRun] = useState<LabRunState | null>(null);
  const [fight, setFight] = useState<LabFightState | null>(null);
  const [fastMode, setFastMode] = useState(false);
  const [chainIdx, setChainIdx] = useState(-1);
  const [chainPlaying, setChainPlaying] = useState(false);
  const [displayHp, setDisplayHp] = useState(0);
  const [runningDamage, setRunningDamage] = useState(0);
  const [runningCoins, setRunningCoins] = useState(0);
  const [manualHintIds, setManualHintIds] = useState<string[]>([]);
  const [inspectItem, setInspectItem] = useState<{ title: string; subtitle: string; body: string; accent: string } | null>(null);
  const [hitNonce, setHitNonce] = useState(0);
  const [lastHitDmg, setLastHitDmg] = useState<number | null>(null);

  const chainTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const settleActionRef = useRef<(() => void) | null>(null);

  const clearChainTimers = useCallback(() => {
    chainTimersRef.current.forEach(clearTimeout);
    chainTimersRef.current = [];
  }, []);

  useEffect(() => () => { clearChainTimers(); }, [clearChainTimers]);

  const startPreset = useCallback((presetId: LabPresetId) => {
    sfx('confirm');
    clearChainTimers();
    settleActionRef.current = null;
    const seed = Math.floor(Date.now() % 100000) || 4242;
    const fresh = createLabRun(presetId, seed);
    const { run: nextRun, fight: nextFight } = startLabFloor(fresh);
    setRun(nextRun);
    setFight(nextFight);
    setDisplayHp(nextFight.foeHp);
    setChainIdx(-1);
    setChainPlaying(false);
    setRunningDamage(0);
    setRunningCoins(0);
    setManualHintIds([]);
    setInspectItem(null);
  }, [clearChainTimers]);

  const settleChainImmediately = useCallback(() => {
    if (settleActionRef.current) {
      const fn = settleActionRef.current;
      settleActionRef.current = null;
      fn();
    }
  }, []);

  // Countdown timer (paused cleanly during chain playback & backgrounding!)
  const isClockRunning = Boolean(
    appActive && run?.phase === 'fight' && fight?.status === 'playing' && !chainPlaying
  );
  useEffect(() => {
    if (!isClockRunning) return;
    const stopTrack = registerInterval('LabMode.clock');
    const iv = setInterval(() => {
      setFight(prev => {
        if (!prev || prev.status !== 'playing') return prev;
        const nextLeft = Math.max(0, prev.timeLeftMs - 250);
        if (nextLeft <= 0) {
          sfx('gameOver');
          setRun(r => (r ? { ...r, phase: 'defeat' } : r));
          return { ...prev, timeLeftMs: 0, elapsedMs: prev.elapsedMs + 250, status: 'lost' };
        }
        return { ...prev, timeLeftMs: nextLeft, elapsedMs: prev.elapsedMs + 250 };
      });
    }, 250);
    return () => { clearInterval(iv); stopTrack(); };
  }, [isClockRunning]);

  const handleMatch = useCallback((affectedCards: Card[]) => {
    if (!run || !fight || fight.status !== 'playing') return;
    settleChainImmediately();
    setManualHintIds([]);
    setInspectItem(null);

    const trio = affectedCards.slice(0, 3);
    const hpBefore = fight.foeHp;
    const res = resolveLabMatch(run, fight, trio);
    if (!res.valid) return;

    setRun(res.run);
    setFight(res.fight);

    const steps = res.steps;
    if (steps.length === 0) {
      setDisplayHp(res.fight.foeHp);
      return;
    }

    const finalizeChain = () => {
      clearChainTimers();
      settleActionRef.current = null;
      setChainIdx(steps.length - 1);
      setChainPlaying(false);
      setDisplayHp(res.fight.foeHp);
      setRunningDamage(res.totalDamage);
      setRunningCoins(res.totalCoins);
      if (res.foeDefeated) {
        sfx('foeDefeated');
        const nextAfterWin = advanceAfterLabFloorWin(res.run, res.fight);
        // Short 480ms curtain-call beat so the final chain & KO land cleanly before Shop!
        const t = setTimeout(() => {
          setRun(nextAfterWin);
          setFight(null);
        }, reducedMotion ? 160 : 480);
        chainTimersRef.current.push(t);
      }
    };

    if (reducedMotion || steps.length === 1) {
      playStepSound(steps[0], 0);
      setHitNonce(n => n + 1);
      setLastHitDmg(res.totalDamage);
      finalizeChain();
      return;
    }

    setChainPlaying(true);
    settleActionRef.current = finalizeChain;
    const stepMs = fastMode ? 120 : 210;
    let cumDmg = 0;
    let cumCoins = 0;

    steps.forEach((step, idx) => {
      const dmgAtStep = (cumDmg += step.damageDelta);
      const coinsAtStep = (cumCoins += step.coinsDelta);
      const t = setTimeout(() => {
        setChainIdx(idx);
        setRunningDamage(dmgAtStep);
        setRunningCoins(coinsAtStep);
        setDisplayHp(Math.max(0, hpBefore - dmgAtStep));
        playStepSound(step, idx);
        if (step.damageDelta > 0) {
          setHitNonce(n => n + 1);
          setLastHitDmg(step.damageDelta);
        }
        if (idx === steps.length - 1) {
          const endTimer = setTimeout(finalizeChain, fastMode ? 110 : 180);
          chainTimersRef.current.push(endTimer);
        }
      }, idx * stepMs);
      chainTimersRef.current.push(t);
    });
  }, [run, fight, fastMode, reducedMotion, clearChainTimers, settleChainImmediately]);

  const handleInvalidSelection = useCallback(() => {
    if (!run || !fight || fight.status !== 'playing') return;
    sfx('hurt');
    triggerHaptic('error');
    setRun(prev => {
      if (!prev) return prev;
      const nextHearts = Math.max(0, prev.hearts - 1);
      if (nextHearts <= 0) {
        setFight(f => (f ? { ...f, status: 'lost' } : f));
        return { ...prev, hearts: 0, phase: 'defeat' };
      }
      return { ...prev, hearts: nextHearts };
    });
  }, [run, fight]);

  const handleUseHint = useCallback(() => {
    if (!run || !fight || run.hints <= 0 || fight.status !== 'playing') return;
    const sets = allSets(fight.board, fight.activeAttributes);
    if (sets.length === 0) return;
    sfx('hint');
    setManualHintIds(sets[0].map(c => c.id));
    setRun(prev => (prev ? { ...prev, hints: Math.max(0, prev.hints - 1) } : prev));
  }, [run, fight]);

  // Shop callbacks
  const handleStartNextFloor = useCallback(() => {
    if (!run) return;
    sfx('confirm');
    clearChainTimers();
    const { run: nextRun, fight: nextFight } = startLabFloor(run);
    setRun(nextRun);
    setFight(nextFight);
    setDisplayHp(nextFight.foeHp);
    setChainIdx(-1);
    setChainPlaying(false);
    setRunningDamage(0);
    setRunningCoins(0);
    setManualHintIds([]);
    setInspectItem(null);
  }, [run, clearChainTimers]);

  const liveStats = useMemo(() => (run ? computeLabLiveStats(run, fight) : null), [run, fight]);
  const activeStep: ChainStep | null = useMemo(() => {
    if (!fight || chainIdx < 0 || chainIdx >= fight.lastChain.length) return null;
    return fight.lastChain[chainIdx];
  }, [fight, chainIdx]);

  // Group duplicate relics cleanly for the Relic Rail
  const groupedRelics = useMemo(() => {
    if (!run) return [];
    const map = new Map<string, number>();
    for (const rid of run.relics) map.set(rid, (map.get(rid) ?? 0) + 1);
    return [...map.entries()].map(([id, count]) => ({ id, count, def: LAB_RELIC_MAP.get(id)! })).filter(x => Boolean(x.def));
  }, [run]);

  const containerStyle = [
    st.root,
    { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right },
  ];

  // ── 1. Setup / Preset Selection Screen ────────────────────────────────────
  if (!run || run.phase === 'setup') {
    return (
      <View style={containerStyle} testID="lab-setup-screen">
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <ScrollView contentContainerStyle={st.setupContent} showsVerticalScrollIndicator={false}>
          <View style={st.setupHeaderRow}>
            <TactilePressable onPress={onExit} style={st.backBtn} testID="lab-back-menu">
              <Icon name="lorc/return-arrow" size={14} color={INK} noShadow />
              <Text style={st.backBtnText}>Main Menu</Text>
            </TactilePressable>
            <View style={st.protoBadge}>
              <Icon name="lorc/fizzing-flask" size={13} color="#FFFDF7" noShadow />
              <Text style={st.protoBadgeText}>PROTOTYPE</Text>
            </View>
          </View>

          <View style={st.setupTitleBlock}>
            <Text style={st.setupTitle}>CONTRAPTION LAB</Text>
            <Text style={st.setupSub}>
              No {'{evo}'} cliffs. Flat human numbers. Enmeshed Brotato Converter Relics, &gt;100% Double-Blast overflow, Balatro chain choreography, and full cross-floor Board Blueprint persistence!
            </Text>
          </View>

          <View style={st.presetStack}>
            {LAB_PRESETS.map(preset => (
              <TactilePressable
                key={preset.id}
                testID={`lab-preset-${preset.id}`}
                onPress={() => startPreset(preset.id)}
                style={[st.presetCard, PAPER_SHADOW.md]}
              >
                <View style={st.presetTop}>
                  <Text style={st.presetName}>{preset.name}</Text>
                  <View style={st.presetBadge}>
                    <Text style={st.presetBadgeText}>{preset.badge}</Text>
                  </View>
                </View>
                <Text style={st.presetTagline}>{preset.tagline}</Text>
                <View style={st.presetChips}>
                  {preset.weapons.map(wid => {
                    const w = LAB_WEAPON_MAP.get(wid);
                    if (!w) return null;
                    return (
                      <View key={wid} style={[st.presetMiniChip, { borderColor: `${w.accent}77` }]}>
                        <Icon name={w.icon} size={15} color={w.accent} noShadow />
                        <Text style={st.presetMiniText}>{w.name}</Text>
                      </View>
                    );
                  })}
                  {preset.relics.map(rid => {
                    const r = LAB_RELIC_MAP.get(rid);
                    if (!r) return null;
                    return (
                      <View key={rid} style={[st.presetMiniChipRelic, { borderColor: `${r.accent}77` }]}>
                        <Icon name={r.icon} size={15} color={r.accent} noShadow />
                        <Text style={st.presetMiniText}>{r.bridgeLabel}</Text>
                      </View>
                    );
                  })}
                </View>
              </TactilePressable>
            ))}
          </View>
        </ScrollView>
      </View>
    );
  }

  // ── 2. Brotato Shop & Persistent Board Blueprint ──────────────────────────
  if (run.phase === 'shop') {
    return (
      <View style={containerStyle}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <LabShopView
          run={run}
          onBuyOffer={idx => { sfx('coin'); setRun(prev => (prev ? buyLabShopOffer(prev, idx) : prev)); }}
          onReroll={() => { sfx('click'); setRun(prev => (prev ? rerollLabShop(prev) : prev)); }}
          onForgeSlot={slot => { sfx('confirm'); setRun(prev => (prev ? forgeLabBoardSlot(prev, slot) : prev)); }}
          onForgeLink={() => { sfx('confirm'); setRun(prev => (prev ? forgeLabStartingLink(prev) : prev)); }}
          onEvolveWeapon={wid => { sfx('levelup'); setRun(prev => (prev ? evolveLabWeapon(prev, wid) : prev)); }}
          onHeal={() => { sfx('heart'); setRun(prev => (prev ? healLabRun(prev) : prev)); }}
          onNextFloor={handleStartNextFloor}
          onExit={onExit}
        />
      </View>
    );
  }

  // ── 3. Victory / Defeat Recap ─────────────────────────────────────────────
  if (run.phase === 'victory' || run.phase === 'defeat') {
    const won = run.phase === 'victory';
    return (
      <View style={containerStyle} testID={`lab-${run.phase}-screen`}>
        <PaperTextureLayer tone="cream" opacity={0.42} />
        <ScrollView contentContainerStyle={st.endContent}>
          <View style={[st.endCard, PAPER_SHADOW.md]}>
            <Icon name={won ? 'lorc/trophy' : 'lorc/skull-crack'} size={44} color={won ? '#B45309' : '#B91C1C'} noShadow />
            <Text style={st.endTitle}>{won ? 'CONTRAPTION VICTORY!' : 'RUN ENDED'}</Text>
            <Text style={st.endSub}>
              {won
                ? `Cleared all ${LAB_FINAL_FLOOR} floors with your enmeshed build — zero cheap spikes!`
                : `Reached Floor ${run.floor} · ${run.stats.floorsCleared} floors cleared.`}
            </Text>
            <View style={st.endStatsGrid}>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalDamage}</Text><Text style={st.endStatLbl}>Total DMG</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.biggestChainDamage}</Text><Text style={st.endStatLbl}>Best Chain</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.longestChainSteps}</Text><Text style={st.endStatLbl}>Max Steps</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalBlasts}</Text><Text style={st.endStatLbl}>Blasts</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.stats.totalLinksSnapped}</Text><Text style={st.endStatLbl}>Links Pop</Text></View>
              <View style={st.endStatBox}><Text style={st.endStatNum}>{run.relics.length}</Text><Text style={st.endStatLbl}>Relics</Text></View>
            </View>
            <View style={st.endButtons}>
              {won && (
                <TactilePressable
                  testID="lab-continue-endless"
                  onPress={() => {
                    sfx('confirm');
                    setRun(prev => (prev ? continueLabEndless(prev) : prev));
                  }}
                  style={[st.primaryBtn, { backgroundColor: '#7C3AED', borderColor: '#4C1D95' }]}
                >
                  <Text style={st.primaryBtnText}>CONTINUE TO ENDLESS (FLOOR 7+)</Text>
                </TactilePressable>
              )}
              <TactilePressable
                testID="lab-play-again"
                onPress={() => { setRun(null); setFight(null); }}
                style={st.primaryBtn}
              >
                <Text style={st.primaryBtnText}>TRY ANOTHER PRESET</Text>
              </TactilePressable>
              <TactilePressable testID="lab-end-menu" onPress={onExit} style={st.secondaryBtn}>
                <Text style={st.secondaryBtnText}>Back to Main Menu</Text>
              </TactilePressable>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ── 4. Live Battle Screen ─────────────────────────────────────────────────
  if (!fight || !liveStats) return null;

  const hpPct = Math.max(0, Math.min(100, (displayHp / Math.max(1, fight.foeMaxHp)) * 100));
  const secsLeft = Math.ceil(fight.timeLeftMs / 1000);
  const clockColor = secsLeft <= 15 ? '#DC2626' : INK;

  return (
    <View style={containerStyle} testID="lab-fight-screen">
      <PaperTextureLayer tone="cream" opacity={0.42} />

      <ScrollView
        style={st.fightScroll}
        contentContainerStyle={st.fightContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Top HUD Bar */}
        <View style={st.topHud}>
          <TactilePressable onPress={() => { clearChainTimers(); onExit(); }} style={st.hudBackBtn} testID="lab-fight-exit">
            <Icon name="lorc/return-arrow" size={13} color={INK} noShadow />
          </TactilePressable>
          <View style={st.floorTag}>
            <Text style={st.floorTagText} numberOfLines={1}>{fight.enemy.title}</Text>
          </View>
          <View style={st.hudPills}>
            <View style={st.hudHeartPill}>
              <Icon name="lorc/shining-heart" size={12} color="#DC2626" noShadow />
              <Text style={st.hudHeartText}>{run.hearts}</Text>
            </View>
            <View style={st.hudCoinPill} testID="lab-hud-coins">
              <Icon name="lorc/crown-coin" size={12} color="#A16207" noShadow />
              <Text style={st.hudCoinText}>{run.coins}¢</Text>
            </View>
            <View style={st.hudTimePill}>
              <Text style={[st.hudTimeText, { color: clockColor }]}>{secsLeft}s</Text>
            </View>
            <TactilePressable
              testID="lab-hint-btn"
              onPress={handleUseHint}
              disabled={run.hints <= 0}
              style={[st.hudHintBtn, run.hints <= 0 && { opacity: 0.4 }]}
            >
              <Icon name="lorc/sheikah-eye" size={12} color="#0284C7" noShadow />
              <Text style={st.hudHintText}>{run.hints}</Text>
            </TactilePressable>
          </View>
        </View>

        {/* Compact Battle Stage (Fighter vs Enemy + HP Bar) */}
        <View style={[st.stageBar, PAPER_SHADOW.sm]}>
          <View style={st.avatarWrap}>
            <FighterAvatar
              character={run.fighter}
              size={58}
              mood={chainPlaying ? 'victory' : 'idle'}
              lightweight
              paperCutout
              showStandeeBase
            />
          </View>

          <View style={st.hpColumn}>
            <View style={st.hpTitleRow}>
              <Text style={st.enemyNameText} numberOfLines={1}>{fight.enemy.name}</Text>
              <Text style={st.hpNumbersText} testID="lab-enemy-hp">
                {displayHp} / {fight.foeMaxHp}
              </Text>
            </View>
            <View style={st.hpTrack}>
              <View style={[st.hpFill, { width: `${hpPct}%` }]} />
            </View>
            {fight.simplifiedTrait && (
              <View style={st.clarityBanner}>
                <Icon name="lorc/sheikah-eye" size={11} color="#0369A1" noShadow />
                <Text style={st.clarityBannerText}>
                  CLARITY: {fight.simplifiedTrait.toUpperCase()} UNIFIED ({fight.clarityMatchesLeft} left)
                </Text>
              </View>
            )}
          </View>

          <View style={st.avatarWrap}>
            <EnemyAvatar
              enemy={fight.enemy.enemy}
              size={60}
              hp={displayHp}
              maxHp={fight.foeMaxHp}
              hitReactionNonce={hitNonce}
              lastHitDamage={lastHitDmg}
              lightweight
              paperCutout
              showStandeeBase
            />
          </View>
        </View>

        {/* Live 8-Attribute Strip (Always Visible Brotato Stat Sheet — all 8 visible at a glance!) */}
        <View style={st.liveStatsRow} testID="lab-live-stats">
          {LAB_ATTRIBUTES.map(attr => {
            const isLit = activeStep?.highlightAttr === attr.id;
            const valueStr =
              attr.id === 'slot_power' ? `+${liveStats.slotPowerTotal}`
                : attr.id === 'links' ? `${liveStats.activeLinks}`
                  : attr.id === 'blast' ? `${liveStats.blastPct}%${liveStats.blastPct >= 100 ? ' ×2!' : ''}`
                    : attr.id === 'coins' ? `${liveStats.coinsHeld}¢`
                      : attr.id === 'fire' ? `${liveStats.firePct}%${liveStats.firePct >= 100 ? ' ×2!' : ''}`
                        : attr.id === 'echo' ? `${liveStats.echoPct}%`
                          : attr.id === 'holo' ? `${liveStats.holoPct}%`
                            : `${liveStats.boardSize}`;
            const isOverflow =
              (attr.id === 'blast' && liveStats.blastPct >= 100) ||
              (attr.id === 'fire' && liveStats.firePct >= 100) ||
              (attr.id === 'echo' && liveStats.echoPct >= 100);
            return (
              <View
                key={attr.id}
                testID={`lab-stat-${attr.id}`}
                style={[
                  st.liveAttrChip,
                  { backgroundColor: isLit ? attr.color : attr.bg, borderColor: isOverflow ? '#EA580C' : `${attr.color}66` },
                  isOverflow && st.liveAttrOverflow,
                ]}
              >
                <Icon name={attr.icon} size={13} color={isLit ? '#FFFFFF' : attr.color} noShadow />
                <Text style={[st.liveAttrShort, { color: isLit ? '#FFFFFF' : attr.color }]} numberOfLines={1}>{attr.short}</Text>
                <Text style={[st.liveAttrVal, { color: isLit ? '#FFFFFF' : INK }]} numberOfLines={1}>{valueStr}</Text>
              </View>
            );
          })}
        </View>

        {/* Weapon Belt + Brotato Converter Relic Rail (Each bounces & pops its badge when firing!) */}
        <View style={st.gearRailRow} testID="lab-gear-rail">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.gearRailScroll}>
            {run.weapons.map(wid => {
              const w = LAB_WEAPON_MAP.get(wid);
              if (!w) return null;
              const evolved = run.evolvedWeapons.includes(wid);
              const isFiring = activeStep?.sourceRef === `weapon:${wid}`;
              return (
                <ContraptionChip
                  key={wid}
                  testID={`lab-belt-weapon-${wid}`}
                  icon={w.icon}
                  accent={w.accent}
                  label={evolved ? w.evoName : w.name}
                  evolved={evolved}
                  activeBadge={isFiring ? activeStep.badge : null}
                  selected={inspectItem?.title === (evolved ? w.evoName : w.name)}
                  reduced={reducedMotion}
                  onPress={() => {
                    sfx('click');
                    setInspectItem(prev =>
                      prev?.title === (evolved ? w.evoName : w.name)
                        ? null
                        : {
                            title: evolved ? `${w.evoName} (Evolved)` : w.name,
                            subtitle: 'BOARD WEAPON',
                            body: evolved ? w.evoSummary : w.summary,
                            accent: w.accent,
                          }
                    );
                  }}
                />
              );
            })}
            {groupedRelics.length > 0 && <View style={st.railDivider} />}
            {groupedRelics.map(({ id, count, def }) => {
              const isFiring = activeStep?.sourceRef === `relic:${id}`;
              return (
                <ContraptionChip
                  key={id}
                  testID={`lab-belt-relic-${id}`}
                  icon={def.icon}
                  accent={def.accent}
                  label={def.name}
                  count={count}
                  isRelic
                  activeBadge={isFiring ? activeStep.badge : null}
                  selected={inspectItem?.title === def.name}
                  reduced={reducedMotion}
                  onPress={() => {
                    sfx('click');
                    setInspectItem(prev =>
                      prev?.title === def.name
                        ? null
                        : {
                            title: def.name,
                            subtitle: `CONVERTER · ${def.bridgeLabel}`,
                            body: def.summary,
                            accent: def.accent,
                          }
                    );
                  }}
                />
              );
            })}
          </ScrollView>
        </View>

        {/* Tap-to-Inspect 1-Sentence Tooltip */}
        {inspectItem && (
          <TactilePressable
            onPress={() => setInspectItem(null)}
            style={[st.inspectBanner, { borderColor: inspectItem.accent }]}
            testID="lab-inspect-banner"
          >
            <Text style={[st.inspectSub, { color: inspectItem.accent }]}>{inspectItem.subtitle}</Text>
            <Text style={st.inspectTitle}>{inspectItem.title}</Text>
            <Text style={st.inspectBody}>{inspectItem.body}</Text>
          </TactilePressable>
        )}

        {/* Balatro-Style Step-by-Step Causal Chain Ticker */}
        <LabChainTicker
          steps={fight.lastChain}
          visibleIndex={chainIdx}
          isPlaying={chainPlaying}
          runningDamage={runningDamage}
          runningCoins={runningCoins}
          fastMode={fastMode}
          onToggleFast={() => { sfx('click'); setFastMode(f => !f); }}
          onSkip={settleChainImmediately}
        />

        {/* Real GameBoard + BoardLinkTethers + Tiered Socket Power & Beat Flash Overlay */}
        <View style={st.boardFrame} onTouchStart={chainPlaying ? settleChainImmediately : undefined}>
          <GameBoard
            cards={fight.board}
            onMatch={handleMatch}
            onInvalidSelection={handleInvalidSelection}
            onMatchStart={settleChainImmediately}
            playerStats={BASE_BOARD_STATS}
            weapons={EMPTY_WEAPONS}
            isPlayerTurn={fight.status === 'playing'}
            activeAttributes={fight.activeAttributes}
            connections={fight.connections}
            manualHintCardIds={manualHintIds}
            replacingCardIds={EMPTY_IDS}
            quietRewards
            disableManualHint
            disableSleepyIdle
            columns={LAB_GRID_COLS}
          />
          <LabBoardOverlay
            boardLength={fight.board.length}
            slotPower={fight.slotPower}
            columns={LAB_GRID_COLS}
            activeStep={activeStep}
          />
        </View>
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F7EFD8', position: 'relative' },
  setupContent: { padding: 16, paddingBottom: 36, gap: 14, maxWidth: 500, width: '100%', alignSelf: 'center' },
  setupHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  backBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
    paddingHorizontal: 11, paddingVertical: 6,
  },
  backBtnText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '800', color: INK },
  protoBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: '#0F766E', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4,
  },
  protoBadgeText: { fontFamily: MONO_FONT, fontSize: 10.5, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.7 },
  setupTitleBlock: { gap: 5 },
  setupTitle: { fontFamily: DISPLAY_FONT, fontSize: 26, fontWeight: '900', color: INK, letterSpacing: 0.8 },
  setupSub: { fontFamily: BODY_FONT, fontSize: 13, lineHeight: 18, fontWeight: '600', color: '#4E341B' },
  presetStack: { gap: 11 },
  presetCard: {
    backgroundColor: '#FFFDF7', borderRadius: 16, borderWidth: 1.5, borderBottomWidth: 4, borderColor: PAPER.kraftRim,
    padding: 13, gap: 7,
  },
  presetTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  presetName: { fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: INK, flexShrink: 1 },
  presetBadge: { backgroundColor: '#FEF08A', borderRadius: 7, borderWidth: 1.2, borderColor: '#CA8A04', paddingHorizontal: 7, paddingVertical: 2.5 },
  presetBadgeText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: '#713F12' },
  presetTagline: { fontFamily: BODY_FONT, fontSize: 12.5, lineHeight: 17, fontWeight: '600', color: '#3F3022' },
  presetChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 2 },
  presetMiniChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#F8FAFC', borderRadius: 7, borderWidth: 1.2, paddingHorizontal: 7, paddingVertical: 3,
  },
  presetMiniChipRelic: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#FFFBEB', borderRadius: 7, borderWidth: 1.2, paddingHorizontal: 7, paddingVertical: 3,
  },
  presetMiniText: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '800', color: INK },
  fightScroll: { flex: 1 },
  fightContent: { paddingHorizontal: 10, paddingTop: 6, paddingBottom: 18, gap: 6, maxWidth: 480, width: '100%', alignSelf: 'center' },
  topHud: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hudBackBtn: {
    width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center',
    backgroundColor: PAPER.cream, borderWidth: 1.5, borderColor: PAPER.kraftRim,
  },
  floorTag: { flex: 1, minWidth: 0 },
  floorTagText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: INK },
  hudPills: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  hudHeartPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#FEE2E2', borderRadius: 8, borderWidth: 1.2, borderColor: '#DC2626', paddingHorizontal: 6, paddingVertical: 3,
  },
  hudHeartText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#991B1B' },
  hudCoinPill: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#FEF9C3', borderRadius: 8, borderWidth: 1.2, borderColor: '#CA8A04', paddingHorizontal: 6, paddingVertical: 3,
  },
  hudCoinText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#713F12' },
  hudTimePill: {
    backgroundColor: '#FFFDF7', borderRadius: 8, borderWidth: 1.2, borderColor: PAPER.kraftRim, paddingHorizontal: 6, paddingVertical: 3,
  },
  hudTimeText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', fontVariant: ['tabular-nums'] },
  hudHintBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 3,
    backgroundColor: '#E0F2FE', borderRadius: 8, borderWidth: 1.2, borderColor: '#0284C7', paddingHorizontal: 6, paddingVertical: 3,
  },
  hudHintText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#0369A1' },
  stageBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: '#FFFDF7', borderRadius: 13, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
    paddingHorizontal: 8, paddingVertical: 4,
  },
  avatarWrap: { width: 58, height: 58, alignItems: 'center', justifyContent: 'center' },
  hpColumn: { flex: 1, gap: 4 },
  hpTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  enemyNameText: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: INK, flexShrink: 1 },
  hpNumbersText: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: '#B91C1C', fontVariant: ['tabular-nums'] },
  hpTrack: {
    height: 12, borderRadius: 6, backgroundColor: '#E2E8F0', borderWidth: 1.2, borderColor: '#94A3B8', overflow: 'hidden',
  },
  hpFill: { height: '100%', backgroundColor: '#DC2626', borderRadius: 5 },
  clarityBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: '#E0F2FE', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, alignSelf: 'flex-start',
  },
  clarityBannerText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: '#0369A1' },
  liveStatsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4.5, paddingVertical: 1 },
  liveAttrChip: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3,
    width: '23.8%',
    borderRadius: 8, borderWidth: 1.2, paddingHorizontal: 4, paddingVertical: 3.5,
  },
  liveAttrOverflow: { borderWidth: 2 },
  liveAttrShort: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', flexShrink: 1 },
  liveAttrVal: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', fontVariant: ['tabular-nums'], flexShrink: 1 },
  gearRailRow: { minHeight: 46, justifyContent: 'flex-end' },
  gearRailScroll: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, paddingTop: 14, paddingHorizontal: 2 },
  chipOuter: { position: 'relative', alignItems: 'center' },
  floatingBadge: {
    position: 'absolute', top: -15, zIndex: 20,
    paddingHorizontal: 5, paddingVertical: 1.5, borderRadius: 6,
  },
  floatingBadgeText: { fontFamily: MONO_FONT, fontSize: 9, fontWeight: '900', color: '#FFFFFF' },
  gearChip: {
    width: 34, height: 34, borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5,
    backgroundColor: '#FFFDF7', alignItems: 'center', justifyContent: 'center', position: 'relative',
  },
  relicChip: { borderRadius: 17, backgroundColor: '#FFFBEB' },
  countBadge: {
    position: 'absolute', bottom: -4, right: -4,
    backgroundColor: INK, borderRadius: 999, paddingHorizontal: 4, paddingVertical: 0.5,
  },
  countBadgeText: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', color: '#FFFDF7' },
  evoStarBadge: {
    position: 'absolute', top: -4, right: -4,
    width: 14, height: 14, borderRadius: 7, backgroundColor: '#7C3AED',
    alignItems: 'center', justifyContent: 'center',
  },
  railDivider: { width: 2, height: 24, backgroundColor: PAPER.kraftRim, borderRadius: 1, marginHorizontal: 2, marginBottom: 4 },
  inspectBanner: {
    backgroundColor: '#FFFDF7', borderRadius: 10, borderWidth: 1.8, paddingHorizontal: 10, paddingVertical: 7, gap: 1,
  },
  inspectSub: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.4 },
  inspectTitle: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: INK },
  inspectBody: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600', color: '#3F3022' },
  boardFrame: { position: 'relative', width: '100%' },
  endContent: { flexGrow: 1, justifyContent: 'center', padding: 18, maxWidth: 460, width: '100%', alignSelf: 'center' },
  endCard: {
    backgroundColor: '#FFFDF7', borderRadius: 18, borderWidth: 2, borderBottomWidth: 4, borderColor: PAPER.kraftRim,
    padding: 20, alignItems: 'center', gap: 10,
  },
  endTitle: { fontFamily: DISPLAY_FONT, fontSize: 22, fontWeight: '900', color: INK },
  endSub: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '600', color: '#4E341B', textAlign: 'center' },
  endStatsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginVertical: 4 },
  endStatBox: {
    width: 96, backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.2, borderColor: PAPER.kraftRim,
    paddingVertical: 8, alignItems: 'center',
  },
  endStatNum: { fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: INK },
  endStatLbl: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '800', color: PAPER.inkMuted },
  endButtons: { width: '100%', gap: 8, marginTop: 6 },
  primaryBtn: {
    backgroundColor: '#0F766E', borderRadius: 12, borderWidth: 2, borderBottomWidth: 4, borderColor: '#134E4A',
    paddingVertical: 12, alignItems: 'center',
  },
  primaryBtnText: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.5 },
  secondaryBtn: {
    backgroundColor: PAPER.cream, borderRadius: 12, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.kraftRim,
    paddingVertical: 10, alignItems: 'center',
  },
  secondaryBtnText: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '800', color: INK },
});

export default LabMode;
