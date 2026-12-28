/**
 * Everything above the board in a Summit fight, as one scene instead of a stack of strips:
 *
 *   back · where you are on the climb · coins · clock · 3 hints (locked if Lethal Dare armed)
 *   optional Floor-1 calm Peak Boss Medallion
 *   your fighter (+ live 15-hero status tell) — foe's name, health, 1-line Enemy Ability/Boss Phase Badge,
 *   active traits + honest Active Trait Multiplier Pill (×1 / ×2 / ×8!) — the foe
 *   the shelf: your gear (3/6/9-slot weapons with Branch A/B & Unions + relics), hopping when each fires
 *   one line: your numbers, calm Big-Brain Streak Pips, and Skip while a chain plays
 *
 * Its height never changes during a fight, so the board never moves: details open over the board, not above it.
 */
import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperTextureLayer, PassiveArtIcon, WeaponArtIcon, type CraftIconName } from '@/components/papercraft';
import { HpBar } from '@/components/battle/HpBar';
import { StageAtmosphereOverlay } from '@/components/battle/StageAtmosphereOverlay';
import StageBackdrop from '@/components/battle/StageBackdrop';
import { INK, TactilePressable } from '@/components/ui';
import { getBiome } from '@/utils/biomes';
import { Anchor, type useAnchors } from '@/fx/anchors';
import type { BiomeId } from '@/utils/biomes';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { canUseHintWithDare, getBigBrainHudPips, type BigBrainHudPip } from './bigBrainEngine';
import { LAB_ENEMY_ABILITY_MAP, LAB_RELIC_MAP, LAB_WEAPON_MAP, getLabFighterPassive } from './catalog';
import { activeTraitMultiplier } from './difficulty';
import {
  getBoardShrinkIntervalSeconds,
  getChronoArchitectPhase,
  getStallStrikeSeconds,
} from './enemyEngine';
import {
  LAB_VOICE_MAP,
  computeLabLiveStats,
  formatLabStatValue,
  getLabWeaponEvoBranch,
  isLabStatOverflow,
  type LabFightRuntimeState,
  type LabRunRuntimeState,
} from './engine';
import { LAB_WORD_MEANINGS, labBulletsText, labHeroBullets, LAB_RELIC_BULLETS, labWeaponBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import { LabChestCarried } from './LabChestFlight';
import { LabPeakBossMedallion } from './LabClimbTrail';
import { heroTell } from './heroRules';
import { LabHeroTell } from './LabHeroTell';
import type { AttributeName, Color } from '@/types';
import { LabSentence, LabTraitChips, labUnionItemInfo } from './LabItemCard';
import { LabLearnLine, LabMissNote } from './LabLearnLine';
import { LabSign, LabTag, LabTopRow } from './LabPlace';
import { LabRuleTable } from './LabSetCheck';
import { livePick } from './livePick';
import { SET_RULE } from './setCheck';
import { composeAnyWeaponUnion, normalizeWeaponSlots } from './unions';
import type { ChainStep, LabAttrId, LabAttrMeta, LabBullets as Bullets, LabFightState, LabRunState } from './types';

type LabLiveStats = ReturnType<typeof computeLabLiveStats>;

/** What the little card over the board explains. */
export interface LabInspect { key: string; title: string; kind: string; body: string | Bullets; accent: string; icon: IconName; artId?: string; passiveArtId?: string; rule?: true }

export interface LabFightHudProps {
  run: LabRunState;
  fight: LabFightState;
  stats: LabLiveStats;
  attrs: readonly LabAttrMeta[];
  anchors: ReturnType<typeof useAnchors>;
  biomeId: BiomeId;
  displayHp: number;
  hitNonce: number;
  lastHitDmg: number | null;
  /** The step playing right now, or null while the board is quiet. */
  step: ChainStep | null;
  chainIdx: number;
  runningDamage: number;
  fast: boolean;
  onToggleFast: () => void;
  onSkip: () => void;
  onOpenBuild: () => void;
  onOpenDamage: () => void;
  onExit: () => void;
  onHint: () => void;
  shieldNotice: boolean;
  traitNotice: string | null;
  /** A Treasure Chest stands by your hero, to be opened after the fight. */
  chest?: boolean;
  /** It has just arrived. */
  chestNotice?: boolean;
  live: boolean;
  reduced: boolean;
  topInset: number;
  short: boolean;
  wide: boolean;
  /** The column beside the board is as narrow as the smallest phone. */
  slim?: boolean;
  coop?: boolean;
  coopBanner?: React.ReactNode;
  coopAllies?: React.ReactNode;
  /** The demo's coach. While it is here, everything a first fight does not need stays away. */
  demo?: React.ReactNode;
  /** The demo's quiz asks about these, whatever counts in the fight. */
  demoTraits?: readonly AttributeName[];
  /** Still learning the traits: the Set check takes the numbers' place while you pick. */
  learning?: boolean;
  /** What to do now, for somebody who is new. It stands where the numbers are. */
  tip?: string | null;
  onSkipDemo?: () => void;
}

const TEMP_BONUS: Partial<Record<LabAttrId, (s: LabLiveStats) => number>> = {
  blast: s => s.tempBlastBonusPct, fire: s => s.tempFireBonusPct, laser: s => s.tempLaserBonusPct,
  ricochet: s => s.tempRicochetBonusPct, echo: s => s.tempEchoBonusPct, crit: s => s.tempCritBonusPct,
};

/** Already on screen in the scene, so never again in the numbers line. */
const SHOWN_IN_SCENE: ReadonlySet<LabAttrId> = new Set<LabAttrId>(['coins', 'shields', 'board'] as LabAttrId[]);

const COLOR_WORD: Readonly<Record<Color, string>> = {
  red: 'Orange',
  green: 'Blue',
  purple: 'Purple',
};

interface EnemyBadgeInfo {
  label: string;
  title: string;
  detail: string;
  icon: IconName;
  accent: string;
  tone: 'calm' | 'warn' | 'boss';
}

/** Calm 1-line Enemy Ability / Boss Phase summary rendered under the foe's health bar. */
const describeEnemyBadge = (fight: LabFightState, run: LabRunState): EnemyBadgeInfo | null => {
  const rt = (fight as LabFightRuntimeState).enemyRuntime;
  const abilityId = fight.enemyAbilityId ?? fight.enemy.abilityId ?? rt?.activeAbilities[0];
  const ability = fight.enemy.ability ?? (abilityId ? LAB_ENEMY_ABILITY_MAP[abilityId] : undefined);
  if (!ability) return null;

  const tone: EnemyBadgeInfo['tone'] = fight.enemy.isBoss ? 'boss' : ability.isTrap ? 'warn' : 'calm';

  if (rt) {
    // Explicit Color Tax modifier
    if (rt.modifiers.includes('color_tax') && rt.colorTaxedColor && !fight.enemy.isBoss) {
      return {
        label: `Color Tax · ${COLOR_WORD[rt.colorTaxedColor]}`,
        title: 'Color Tax',
        detail: `${COLOR_WORD[rt.colorTaxedColor]} Sets deal less damage. Rainbows hit harder!`,
        icon: ability.icon,
        accent: ability.accent,
        tone,
      };
    }

    switch (ability.id) {
      case 'boss_tri_hydra': {
        const headNum = rt.hydraHeadIndex + 1;
        const suffix = rt.hydraPrismBarrierActive
          ? ' · Prism'
          : rt.colorTaxedColor
            ? ` · ${COLOR_WORD[rt.colorTaxedColor]}`
            : '';
        return {
          label: `Hydra Head ${headNum}/3${suffix}`,
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone: 'boss',
        };
      }
      case 'boss_all_brains':
        return {
          label: `Brain ${Math.min(3, rt.setsSinceBrainMatch)}/3 · Switch Colors`,
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone: 'boss',
        };
      case 'boss_chrono_zero': {
        const phase = getChronoArchitectPhase(fight.elapsedMs);
        const remSec = Math.max(1, Math.ceil(phase.phaseRemainingMs / 1000));
        return {
          label:
            phase.phase === 'fast'
              ? `Fast +40% · ${remSec}s`
              : `Freeze ×${rt.chronoBankedBursts} · ${remSec}s`,
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone: 'boss',
        };
      }
      case 'boss_void_maw': {
        const left = Math.max(0, 3 - rt.voidMawStaggersCrossed.length);
        return {
          label: `Void Shrink · ${left} Staggers`,
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone: 'boss',
        };
      }
      case 'boss_quill_star':
        return {
          label: rt.activeCrystalQuills > 0 ? `Quills ${rt.activeCrystalQuills}/3` : 'Quills Shattered!',
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone: 'boss',
        };
      case 'boss_draconis':
        return {
          label: rt.draconisPhase2Triggered ? 'Psychic 4-Trait Surge' : `Shift ${rt.draconisSetsSinceShift}/3`,
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone: 'boss',
        };
      case 'thick_shell':
        return {
          label: rt.shellCrackedSetsLeft > 0 ? `Shell Cracked (${rt.shellCrackedSetsLeft})` : 'Thick Shell',
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone,
        };
      case 'coin_pickpocket': {
        const pot = fight.stolenCoinsPot ?? 0;
        return {
          label: pot > 0 ? `Pickpocket +${pot * 2}¢` : 'Coin Pickpocket',
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone,
        };
      }
      case 'stall_striker': {
        const intervalSec = getStallStrikeSeconds(fight.activeAttributes.length, run.difficulty, run.fighter);
        const anchorMs = Math.max(fight.lastMatchAtMs, rt.lastStallStrikeAtMs);
        const leftSec = Math.max(1, Math.ceil((intervalSec * 1000 - Math.max(0, fight.elapsedMs - anchorMs)) / 1000));
        return {
          label: `Stall ${leftSec}s`,
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone,
        };
      }
      case 'board_shrinker': {
        if (fight.board.length <= 6) {
          return { label: 'Min 6 Cards', title: ability.name, detail: ability.ruleStamp, icon: ability.icon, accent: ability.accent, tone };
        }
        const intervalSec = getBoardShrinkIntervalSeconds(fight.activeAttributes.length, run.difficulty);
        const leftSec = Math.max(1, Math.ceil((intervalSec * 1000 - Math.max(0, fight.elapsedMs - rt.lastShrinkAtMs)) / 1000));
        return {
          label: `Shrink ${leftSec}s`,
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone,
        };
      }
      case 'clock_thief': {
        const steal = !run.difficulty || run.difficulty === 'standard' ? 9 : 12;
        return { label: `Clock Thief −${steal}s`, title: ability.name, detail: ability.ruleStamp, icon: ability.icon, accent: ability.accent, tone };
      }
      case 'crystal_locks': {
        const locked = fight.board.filter(c => c.isCrystalLocked).length;
        return { label: locked > 0 ? `Crystal Locks · ${locked}` : 'Crystal Shattered', title: ability.name, detail: ability.ruleStamp, icon: ability.icon, accent: ability.accent, tone };
      }
      case 'frost_locker': {
        const iced = fight.board.filter(c => (c.frozen ?? 0) > 0).length;
        return { label: iced > 0 ? `Frost · ${iced} Iced` : 'Frost Locker', title: ability.name, detail: ability.ruleStamp, icon: ability.icon, accent: ability.accent, tone };
      }
      case 'bomb_trapper': {
        const bomb = rt.activeBombs[0];
        const remSec = bomb ? Math.max(1, Math.ceil((bomb.armedAtMs + bomb.fuseMs - fight.elapsedMs) / 1000)) : null;
        return {
          label: remSec !== null ? `Bomb ${remSec}s` : 'Bomb Trapper',
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone: 'warn',
        };
      }
      case 'spike_trapper': {
        const spiked = fight.board.filter(c => c.isTrapSpike).length;
        return {
          label: spiked > 0 ? `Spikes · ${spiked}` : 'Spike Trapper',
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone: 'warn',
        };
      }
      case 'gleam_warmup':
        return {
          label: rt.gleamSlot !== null ? 'Gleam +10¢' : 'Fair Fight',
          title: ability.name,
          detail: ability.ruleStamp,
          icon: ability.icon,
          accent: ability.accent,
          tone: 'calm',
        };
      default:
        break;
    }
  }

  return {
    label: ability.name,
    title: ability.name,
    detail: ability.ruleStamp,
    icon: ability.icon,
    accent: ability.accent,
    tone,
  };
};

// ─── Pieces ──────────────────────────────────────────────────────────────────

const Notice: React.FC<{ text: string; color: string; icon: CraftIconName; testID?: string }> = ({ text, color, icon, testID }) => {
  const textScale = useTextScale();
  const px = scaleText(12, textScale);
  return (
    <View style={[s.notice, { backgroundColor: color }]} testID={testID}>
      <CraftIcon name={icon} size={15} />
      <Text style={[s.noticeText, { fontSize: px, lineHeight: Math.round(px * 1.24) }]}>{text}</Text>
    </View>
  );
};

/** Calm static Big-Brain streak pip chip in the compact HUD line. */
const BigBrainPipChip: React.FC<{ pip: BigBrainHudPip; onPress: () => void }> = memo(function BigBrainPipChip({ pip, onPress }) {
  return (
    <TactilePressable
      testID={`lab-bb-pip-${pip.id}`}
      onPress={onPress}
      translateY={BTN_PRESS.smallTranslateY}
      hitSlop={{ top: 8, bottom: 8 }}
      style={[s.bbChip, pip.status === 'missed_floor' && s.bbChipDim, { borderColor: `${pip.accent}88` }]}
      accessibilityRole="button"
      accessibilityLabel={`${pip.name}: ${pip.progress} of ${pip.target}. Next: ${pip.nextLabel}`}
    >
      <Icon name={pip.icon} size={14} color={pip.accent} noShadow />
      <View style={s.bbDots}>
        {pip.pips.map((state, idx) => (
          <View
            key={idx}
            style={[
              s.bbDot,
              state === 'filled'
                ? { backgroundColor: pip.accent, borderColor: pip.accent }
                : state === 'next'
                  ? { backgroundColor: '#FFFDF7', borderColor: pip.accent }
                  : s.bbDotEmpty,
            ]}
          />
        ))}
      </View>
      {pip.earnsHint && <CraftIcon name="lightbulb" size={13} />}
    </TactilePressable>
  );
});

/** One piece of gear on the shelf. It hops on its beat of the chain; what it did is told around the big number. */
const GearChip: React.FC<{
  testID: string; icon: IconName; artId?: string; passiveArtId?: string; accent: string; label: string; count?: number; evolved?: boolean; isUnion?: boolean;
  /** Its turn in the chain, and which step that is: twice in a row is two hops. */
  now: boolean; nth: number; selected: boolean; reduced: boolean; onPress: () => void;
}> = memo(function GearChip({ testID, icon, artId, passiveArtId, accent, label, count = 1, evolved = false, isUnion = false, now, nth, selected, reduced, onPress }) {
  const textScale = useTextScale();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (!now || reduced) { cancelAnimation(scale); scale.value = 1; return; }
    scale.value = SCALE.windup;
    scale.value = withSequence(withTiming(SCALE.reward, { duration: Math.round(MS.feedback * 0.6), easing: EASE.enter }), withSpring(1, SPRING.snappy));
    return () => cancelAnimation(scale);
  }, [now, nth, reduced, scale]);
  const hop = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - scale.value) * 26 }, { scale: scale.value }] }));
  return (
    <Animated.View style={[s.gearOuter, now ? s.gearOuterLive : null, hop]}>
      <TactilePressable testID={testID} onPress={onPress} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 3, bottom: 3, left: 1, right: 1 }}
        style={[s.gear, evolved && s.gearEvolved, isUnion && s.gearUnion, now ? { borderColor: accent, borderBottomColor: accent } : null, selected && s.gearSelected]}
        accessibilityRole="button" accessibilityState={{ selected }}
        accessibilityLabel={`${label}${isUnion ? ', fused union' : evolved ? ', evolved' : ''}${count > 1 ? `, ${count} of them` : ''}. What it does`}>
        {artId ? <WeaponArtIcon weaponId={artId} fallbackIcon={icon} size={30} color={accent} /> : passiveArtId ? <PassiveArtIcon passiveId={passiveArtId} fallbackIcon={icon} size={30} color={accent} /> : <Icon name={icon} size={24} color={accent} noShadow />}
      </TactilePressable>
      {count > 1 && <View pointerEvents="none" style={s.gearCount}><Text style={[s.gearCountText, { fontSize: scaleText(11, textScale) }]}>{count}</Text></View>}
      {isUnion ? (
        <View pointerEvents="none" style={[s.gearCount, s.gearUnionBadge]}><Text style={[s.gearCountText, { fontSize: scaleText(11, textScale) }]}>⇄</Text></View>
      ) : evolved ? (
        <View pointerEvents="none" style={s.gearStar}><CraftIcon name="sparkles" size={15} /></View>
      ) : null}
    </Animated.View>
  );
});

// ─── The HUD ─────────────────────────────────────────────────────────────────

export const LabFightHud: React.FC<LabFightHudProps> = memo(function LabFightHud({
  run, fight, stats, attrs, anchors, biomeId, displayHp, hitNonce, lastHitDmg, step, chainIdx, runningDamage,
  fast, onToggleFast, onSkip, onOpenBuild, onOpenDamage, onExit, onHint, shieldNotice, traitNotice, chest = false, chestNotice = false,
  live, reduced, topInset, short, wide, slim = false, coop = false, coopBanner, coopAllies, demo, demoTraits, onSkipDemo, learning = false, tip = null,
}) {
  const textScale = useTextScale();
  const { width: winW } = useWindowDimensions();
  const [inspect, setInspect] = useState<LabInspect | null>(null);
  const show = useCallback((next: LabInspect) => setInspect(prev => (prev?.key === next.key ? null : next)), []);
  // A new Set (or a new fight) puts the card away.
  useEffect(() => { setInspect(null); }, [fight.matchHistory.length, run.floor]);

  const biome = getBiome(biomeId);
  const passive = getLabFighterPassive(run.fighter);
  const fighterFiring = step?.sourceRef === `fighter:${run.fighter}`;
  const secs = Math.ceil(fight.timeLeftMs / 1000);
  const playing = step !== null;
  const relics = [...new Set(run.relics)];
  const weaponSlots = useMemo(() => normalizeWeaponSlots(run), [run]);
  const numbers = attrs.filter(a => !SHOWN_IN_SCENE.has(a.id));
  const heroSize = short ? 62 : wide ? 84 : 76;
  const foeSize = short ? 68 : wide ? 96 : 88;
  const narrowLine = slim || winW < 360;
  const tell = demo ? null : heroTell(run.fighter, fight);

  // Honest manual Active Trait Multiplier (×1 / ×2 / ×8, crediting baseAttributes so Clarity Lens never nerfs!)
  const traitTierCount = Math.max(fight.activeAttributes.length, fight.baseAttributes?.length ?? 0);
  const traitMult = activeTraitMultiplier(traitTierCount);
  const enemyBadge = useMemo(() => (demo ? null : describeEnemyBadge(fight, run)), [demo, fight, run]);
  const bigBrainPips = useMemo(() => (demo ? [] : getBigBrainHudPips(run, fight)), [demo, run, fight]);

  // Strict 3-Hint scarcity + Lethal Dare Trap lock (`canUseHintWithDare`) + calm >=12s / <25s gold highlight
  const dareRt = (fight as LabFightRuntimeState).dareRuntime ?? (run as LabRunRuntimeState).dareRuntime;
  const hintAllowedByDare = canUseHintWithDare(dareRt);
  const hintDisabled = run.hints <= 0 || Boolean(fight.caged) || !hintAllowedByDare;
  const waitedMs = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
  const hintNudge = !hintDisabled && (waitedMs >= 12000 || secs <= 25);

  const passiveInfo: LabInspect = { key: 'fighter', title: passive.title, kind: run.fighter, body: labHeroBullets(run.fighter), accent: passive.accent, icon: passive.icon };
  const seenGearWeaponIds = new Set<string>();

  return (
    <View style={[s.root, wide && s.rootWide]}>
      <View style={[s.scene, wide && s.sceneWide, { paddingTop: topInset + 6 }]}>
        <View style={s.sceneArt}>
          <StageBackdrop biomeId={biome.id} skyColor={biome.colors.sky} groundColor={biome.colors.ground} inkColor={biome.colors.ink} compact hideBottomLip isLive={live} />
          <View pointerEvents="none" style={s.sceneShade} />
        </View>

        <LabTopRow onBack={onExit} backLabel={demo ? 'Main menu' : 'Leave the climb'} backTestID="lab-fight-exit" floor={demo ? undefined : run.floor} slim={slim}>
          {demo ? (
            <TactilePressable testID="lab-demo-skip" onPress={onSkipDemo} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }} style={s.skipDemo} accessibilityRole="button" accessibilityLabel="Skip the demo">
              <Text style={[s.skipDemoText, { fontSize: scaleText(14, textScale) }]}>Skip</Text>
            </TactilePressable>
          ) : (
            <>
            <View ref={anchors.ref('coins')} collapsable={false}><LabTag icon="coin" value={run.coins} label={`${run.coins} coins`} testID="lab-hud-coins" /></View>
            <View ref={anchors.ref('clock')} collapsable={false}><LabTag icon="stopwatch" value={secs} label={`${secs} seconds left`} hot={secs <= 15} /></View>
            <TactilePressable
              testID="lab-hint-btn"
              onPress={onHint}
              disabled={hintDisabled}
              translateY={BTN_PRESS.smallTranslateY}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 4 }}
              accessibilityRole="button"
              accessibilityState={{ disabled: hintDisabled }}
              accessibilityLabel={!hintAllowedByDare ? 'Hints locked while lethal trap is armed' : `Hint, ${run.hints} left`}
              style={[s.hint, hintNudge && s.hintNudge, hintDisabled && s.off, !hintAllowedByDare && s.hintLocked]}
            >
              <CraftIcon name={hintAllowedByDare ? 'lightbulb' : 'lock'} size={18} />
              <Text style={[s.hintText, { fontSize: scaleText(14, textScale) }]}>{run.hints}</Text>
            </TactilePressable>
            </>
          )}
        </LabTopRow>

        {!demo && run.floor === 1 && !fight.enemy.isBoss && (
          <View style={s.peakRow}>
            <LabPeakBossMedallion bossSlug={run.selectedBossSlug} seed={run.seed} compact testID="lab-hud-peak-boss" />
          </View>
        )}

        {coopBanner}

        <View style={[s.stage, { minHeight: foeSize + 8 }]}>
          <View style={s.heroSide}>
            <View ref={anchors.ref('fighter')} collapsable={false} style={s.heroWrap}>
              <TactilePressable testID="lab-fighter-stage-btn" onPress={() => show(passiveInfo)} accessibilityRole="button" accessibilityLabel={`${run.fighter}. What they do`}>
                <FighterAvatar character={run.fighter} size={heroSize} mood={fighterFiring || playing ? 'victory' : 'idle'} lightweight paperCutout showStandeeBase />
              </TactilePressable>
              {!demo && (
                <View pointerEvents="none" style={s.tell}>
                  <LabHeroTell run={run} fight={fight} stats={stats} tell={tell} reduced={reduced} />
                </View>
              )}
              <View pointerEvents="none" ref={anchors.ref('chest')} collapsable={false} style={[s.chest, { width: heroSize * 0.5, height: heroSize * 0.5, left: heroSize * 0.62 }]}>
                {chest && <LabChestCarried size={heroSize * 0.5} reduced={reduced} />}
              </View>
            </View>
            {coopAllies}
          </View>

          <View style={s.middle}>
            <LabSign text={fight.enemy.name} size={short ? 15 : 17} />
            <View testID="lab-enemy-hp" style={s.hp}><HpBar hp={displayHp} max={fight.foeMaxHp} isBoss={fight.enemy.isBoss} reduced={reduced} /></View>
            {enemyBadge && (
              <TactilePressable
                testID="lab-enemy-ability-badge"
                onPress={() => show({
                  key: `foe-ability:${fight.floor}`,
                  title: enemyBadge.title,
                  kind: fight.enemy.isBoss ? 'Peak Boss' : 'Foe ability',
                  body: enemyBadge.detail,
                  accent: enemyBadge.accent,
                  icon: enemyBadge.icon,
                })}
                translateY={0}
                hitSlop={{ top: 4, bottom: 4, left: 6, right: 6 }}
                style={[
                  s.abilityPill,
                  enemyBadge.tone === 'boss' && s.abilityBoss,
                  enemyBadge.tone === 'warn' && s.abilityWarn,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${enemyBadge.title}: ${enemyBadge.detail}`}
              >
                <Icon name={enemyBadge.icon} size={12} color={enemyBadge.tone === 'calm' ? enemyBadge.accent : '#FFFDF7'} noShadow />
                <Text
                  style={[
                    s.abilityText,
                    enemyBadge.tone !== 'calm' && s.abilityTextLight,
                    { fontSize: scaleText(11, textScale) },
                  ]}
                  numberOfLines={1}
                >
                  {enemyBadge.label}
                </Text>
              </TactilePressable>
            )}
            <View style={s.word} testID="lab-active-traits">
              {shieldNotice || traitNotice || chestNotice ? null
                : demo ? <LabTraitChips traits={demoTraits ?? fight.activeAttributes} />
                : (
                  <TactilePressable testID="lab-rule-btn" translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 6, bottom: 6, left: 8, right: 8 }} style={s.ruleBtn}
                    onPress={() => { livePick.forget(); show({ key: 'rule', title: SET_RULE, kind: '', body: '', accent: '#A16207', icon: 'lorc/light-bulb', rule: true }); }}
                    accessibilityRole="button" accessibilityState={{ selected: inspect?.rule === true }} accessibilityLabel={`What is a Set? Manual sets deal ×${traitMult} damage`}>
                    <LabTraitChips traits={fight.activeAttributes} />
                    <View
                      testID="lab-trait-mult-pill"
                      style={[
                        s.multPill,
                        traitMult >= 8 ? s.multPill4t : traitMult >= 2 ? s.multPill3t : s.multPill2t,
                      ]}
                    >
                      <Text
                        style={[
                          s.multText,
                          traitMult >= 8 ? s.multText4t : traitMult >= 2 ? s.multText3t : s.multText2t,
                          { fontSize: scaleText(11.5, textScale) },
                        ]}
                      >
                        ×{traitMult}
                      </Text>
                    </View>
                    <View style={s.ruleMark}><Text style={[s.ruleMarkText, { fontSize: scaleText(11.5, textScale) }]}>?</Text></View>
                  </TactilePressable>
                )}
            </View>
          </View>

          <View ref={anchors.ref('foe')} collapsable={false} style={s.foe}>
            <EnemyAvatar enemy={fight.enemy.enemy} size={foeSize} hp={displayHp} maxHp={fight.foeMaxHp} hitReactionNonce={hitNonce} lastHitDamage={lastHitDmg ?? undefined} lightweight paperCutout showStandeeBase />
          </View>
        </View>
        {(shieldNotice || traitNotice || chestNotice) && (
          <View pointerEvents="none" style={s.noticeOverlay}>
            {shieldNotice ? (
              <Notice text="Shield blocked it!" color="#166534" icon="shield" />
            ) : traitNotice ? (
              <Notice text={traitNotice} color="#5B21B6" icon="warning-tri" testID="lab-trait-shift-banner" />
            ) : (
              <Notice text="Open it when you win!" color="#92400E" icon="chest" testID="lab-chest-notice" />
            )}
          </View>
        )}
        <StageAtmosphereOverlay biomeId={biome.id} compact isLive={live} />
      </View>

      <View style={s.under}>
      {(!demo || run.weapons.length > 0) && <View style={[s.shelf, wide && s.shelfWide]} testID="lab-gear-rail">
        <View pointerEvents="none" style={s.shelfTexture}><PaperTextureLayer tone="kraft" opacity={0.3} /></View>
        {!demo && <View style={s.life}>
          <View ref={anchors.ref('hearts')} collapsable={false}><LabTag icon="heart" value={run.hearts} label={`${run.hearts} hearts`} size={fight.shields > 0 ? 'slim' : 'big'} hot={run.hearts <= 1} /></View>
          {fight.shields > 0 && <LabTag icon="shield" value={fight.shields} label={`${fight.shields} shields`} testID="lab-hud-shields" size="slim" />}
        </View>}
        <View style={s.gearScrollWrap}>
        <ScrollView horizontal={!wide} showsHorizontalScrollIndicator={false} contentContainerStyle={[s.gearRow, wide && s.lineWrap]} style={s.gearScroll} onScrollEndDrag={() => anchors.measure()} onMomentumScrollEnd={() => anchors.measure()}>
          {weaponSlots.map((slot, idx) => {
            const w = LAB_WEAPON_MAP.get(slot.id);
            if (!w) return null;
            const isUnion = Boolean(slot.unionId || slot.unionPartnerId);
            const branch = slot.evolvedBranch ?? getLabWeaponEvoBranch(run, slot.id) ?? undefined;
            const evolved = Boolean(isUnion || branch || run.evolvedWeapons.includes(slot.id));
            const artId = isUnion ? undefined : (LAB_VOICE_MAP[slot.id] ?? slot.id);
            const union = isUnion ? composeAnyWeaponUnion(slot.id, slot.unionPartnerId ?? slot.id) : null;
            const unionInfo = union ? labUnionItemInfo(union) : null;
            const title = isUnion
              ? (slot.unionName ?? unionInfo?.name ?? w.name)
              : evolved
                ? (branch === 'B' ? w.evolutionB.name : w.evolutionA.name)
                : w.name;
            const icon = isUnion ? (unionInfo?.icon ?? w.icon) : (evolved && branch === 'B' && w.evolutionB.icon ? w.evolutionB.icon : w.icon);
            const accent = isUnion ? (unionInfo?.accent ?? w.accent) : w.accent;
            const body: string | Bullets = isUnion
              ? (unionInfo?.bullets ?? union?.desc ?? w.summary)
              : (labWeaponBullets(slot.id, evolved, branch ?? 'A') ?? w.summary);
            const firstOfId = !seenGearWeaponIds.has(slot.id);
            seenGearWeaponIds.add(slot.id);
            const tid = firstOfId ? `lab-belt-weapon-${slot.id}` : `lab-belt-weapon-${slot.id}-${idx}`;
            return (
              <View key={slot.uid} ref={firstOfId ? anchors.ref(`weapon:${slot.id}`) : undefined} collapsable={false}>
                <GearChip
                  testID={tid}
                  icon={icon}
                  artId={artId}
                  accent={accent}
                  label={title}
                  evolved={evolved}
                  isUnion={isUnion}
                  now={step?.sourceRef === `weapon:${slot.id}`}
                  nth={chainIdx}
                  selected={inspect?.key === slot.uid}
                  reduced={reduced}
                  onPress={() => show({
                    key: slot.uid,
                    title,
                    kind: isUnion ? 'Fused Union' : evolved ? `Evolved (Branch ${branch ?? 'A'})` : 'Weapon',
                    body,
                    accent,
                    icon,
                    artId,
                  })}
                />
              </View>
            );
          })}
          {relics.map(id => {
            const r = LAB_RELIC_MAP.get(id);
            if (!r) return null;
            return (
              <View key={id} ref={anchors.ref(`passive:${id}`)} collapsable={false}>
                <GearChip testID={`lab-belt-relic-${id}`} icon={r.icon} passiveArtId={r.artId} accent={r.accent} label={r.name} count={run.relics.filter(x => x === id).length}
                  now={step?.sourceRef === `relic:${id}`} nth={chainIdx} selected={inspect?.key === id} reduced={reduced}
                  onPress={() => show({ key: id, title: r.name, kind: 'Item', body: LAB_RELIC_BULLETS[id] ?? r.summary, accent: r.accent, icon: r.icon, passiveArtId: r.artId })} />
              </View>
            );
          })}
        </ScrollView>
        {!wide && <View pointerEvents="none" style={s.gearFadeRight} />}
        </View>
        {!demo && <TactilePressable testID="lab-open-build" onPress={onOpenBuild} style={s.build} accessibilityRole="button" accessibilityLabel={`My build: ${run.weapons.length} weapons, ${run.relics.length} items`}>
          <CraftIcon name="briefcase" size={21} />
          <Text style={[s.buildText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>Build</Text>
        </TactilePressable>}
      </View>}

      {demo ?? <View style={[s.line, wide && s.lineWide]} testID="lab-chain-ticker">
        <LabLearnLine traits={fight.activeAttributes} on={learning} reduced={reduced} narrow={narrowLine}>
        {!playing && !tip && runningDamage > 0 && (
          <Anchor name="lastSet">
          <TactilePressable testID="lab-open-breakdown" onPress={onOpenDamage} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }} style={s.last}
            accessibilityRole="button" accessibilityLabel={`Last Set: ${runningDamage} damage. See where it came from`}>
            <CraftIcon name="fist" size={16} />
            <Text style={[s.lastText, { fontSize: scaleText(13, textScale) }]}>{runningDamage.toLocaleString('en-US')}</Text>
            <Text style={[s.lastArrow, { fontSize: scaleText(13, textScale) }]}>›</Text>
          </TactilePressable>
          </Anchor>
        )}
        <View style={s.lineScrollWrap}>
        <ScrollView horizontal={!wide} showsHorizontalScrollIndicator={false} style={s.lineScroll} contentContainerStyle={[s.lineRow, wide && s.lineWrap]} testID="lab-live-stats">
          {!playing && tip && <Text testID="lab-tip" style={[s.tip, { fontSize: scaleText(14.5, textScale) }]} numberOfLines={1}>{tip}</Text>}
          {(playing || !tip) && bigBrainPips.map(pip => (
            <BigBrainPipChip
              key={pip.id}
              pip={pip}
              onPress={() => show({
                key: `bb:${pip.id}`,
                title: `${pip.name} (${pip.progress}/${pip.target})`,
                kind: pip.earnsHint ? 'Big-Brain Challenge · +1 Hint' : 'Big-Brain Challenge',
                body: `Next: ${pip.nextLabel}.${pip.breatherLabel ? ` ${pip.breatherLabel}.` : ''}`,
                accent: pip.accent,
                icon: pip.icon,
              })}
            />
          ))}
          {(playing || !tip) && numbers.map(a => {
              const value = formatLabStatValue(a.id, stats, fight, true);
              const extra = TEMP_BONUS[a.id]?.(stats) ?? 0;
              return (
                <TactilePressable key={a.id} testID={`lab-stat-${a.id}`} translateY={BTN_PRESS.smallTranslateY} hitSlop={{ top: 8, bottom: 8 }}
                  onPress={() => show({ key: a.id, title: `${a.label.replace(/ %$/, '')} ${value}`, kind: extra > 0 ? `${extra}% of it is for this floor only` : a.persistence === 'wave' ? 'This floor only' : 'Kept all climb', body: LAB_WORD_MEANINGS[a.id], accent: a.color, icon: a.icon })}
                  accessibilityRole="button" accessibilityLabel={`${a.label} ${value}`} style={[s.stat, isLabStatOverflow(a.id, stats) && s.statOver]}>
                  <Icon name={a.icon} size={15} color={a.color} noShadow />
                  <Text style={[s.statValue, { fontSize: scaleText(12.5, textScale) }]}>{value}</Text>
                </TactilePressable>
              );
            })}
          {!playing && fight.simplifiedTrait && (
            <View style={[s.stat, s.statClear]}><Text style={[s.statValue, { fontSize: scaleText(12.5, textScale) }]}>No {fight.simplifiedTrait}: {fight.clarityMatchesLeft} left</Text></View>
          )}
          {!playing && !tip && numbers.length === 0 && bigBrainPips.length === 0 && !runningDamage && (
            <Text style={[s.quiet, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>Find a Set. Your gear does the rest.</Text>
          )}
        </ScrollView>
        {!wide && <View pointerEvents="none" style={s.lineFadeRight} />}
        </View>
        </LabLearnLine>
        {playing && (
          <TactilePressable testID="lab-chain-skip" onPress={onSkip} hitSlop={{ top: 8, bottom: 8 }} style={s.speed} accessibilityRole="button" accessibilityLabel="Skip to the end of the chain">
            <Text style={[s.speedText, { fontSize: scaleText(12.5, textScale) }]}>Skip</Text>
          </TactilePressable>
        )}
        <TactilePressable testID="lab-speed-toggle" onPress={onToggleFast} hitSlop={{ top: 8, bottom: 8, right: 6 }} style={[s.speed, fast && s.speedOn]} accessibilityRole="button" accessibilityState={{ selected: fast }}
          accessibilityLabel={fast ? 'Chains play at double speed. Tap for normal' : 'Chains play at normal speed. Tap for double'}>
          <Text style={[s.speedText, { fontSize: scaleText(12.5, textScale) }, fast && s.onColor]}>{fast ? '2×' : '1×'}</Text>
        </TactilePressable>
      </View>}
      {!demo && <LabMissNote traits={fight.activeAttributes} reduced={reduced} narrow={narrowLine} />}
      </View>

      {inspect && (
        <View style={[s.inspectWrap, wide && s.inspectWrapWide]} pointerEvents="box-none">
          <TactilePressable onPress={() => setInspect(null)} testID="lab-inspect-banner" style={[s.inspect, PAPER_SHADOW.lg, { borderColor: inspect.accent }]} accessibilityRole="button" accessibilityLabel={`${inspect.title}. ${typeof inspect.body === 'string' ? `${inspect.body}.` : labBulletsText(inspect.body)} Tap to close`}>
            {inspect.rule ? (
              <View style={s.inspectCol} testID="lab-rule-card">
                <Text style={[s.inspectTitle, s.ruleTitle, { fontSize: scaleText(17, textScale) }]}>{inspect.title}</Text>
                <LabRuleTable traits={fight.activeAttributes} narrow={narrowLine} />
              </View>
            ) : <>
            <View style={[s.inspectArt, { borderColor: `${inspect.accent}66` }]}>
              {inspect.artId ? <WeaponArtIcon weaponId={inspect.artId} fallbackIcon={inspect.icon} size={44} color={inspect.accent} /> : inspect.passiveArtId ? <PassiveArtIcon passiveId={inspect.passiveArtId} fallbackIcon={inspect.icon} size={38} color={inspect.accent} /> : <Icon name={inspect.icon} size={34} color={inspect.accent} noShadow />}
            </View>
            <View style={s.inspectCol}>
              <Text style={[s.inspectTitle, { fontSize: scaleText(17, textScale) }]}>{inspect.title}</Text>
              {typeof inspect.body === 'string' ? <LabSentence text={inspect.body} size={14.5} /> : <LabBullets bullets={inspect.body} size={15} testID="lab-inspect-bullets" />}
              <Text style={[s.inspectKind, { fontSize: scaleText(12, textScale) }]}>{inspect.kind}{coop && inspect.key === 'fighter' ? ' (you)' : ''}</Text>
            </View>
            </>}
          </TactilePressable>
        </View>
      )}
    </View>
  );
});

const s = StyleSheet.create({
  root: { position: 'relative', zIndex: 20, width: '100%' },
  rootWide: { gap: 10 },
  scene: { position: 'relative', paddingHorizontal: 8, gap: 2 },
  sceneWide: { borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: PAPER.kraftDark, paddingBottom: 6 },
  sceneArt: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  sceneShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 64, backgroundColor: 'rgba(255, 246, 224, 0.2)' },
  peakRow: { alignItems: 'center', marginTop: 1, zIndex: 3 },
  hint: { height: 42, minWidth: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: 8, borderRadius: 13, backgroundColor: PAPER.goldLight, borderWidth: 2, borderBottomWidth: 4, borderColor: '#8A5A0B' },
  hintNudge: { backgroundColor: '#FDE047', borderColor: '#B45309' },
  hintLocked: { backgroundColor: '#E7DDD0', borderColor: '#8C7355' },
  skipDemo: { height: 38, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 13, backgroundColor: 'rgba(255, 250, 238, 0.86)', borderWidth: 1.75, borderColor: '#B98B58' },
  skipDemoText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  hintText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  off: { opacity: 0.45 },
  stage: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, zIndex: 2 },
  heroWrap: { alignItems: 'center' },
  chest: { position: 'absolute', bottom: 0, zIndex: 3 },
  tell: { marginTop: -6, zIndex: 4 },
  heroSide: { flexDirection: 'row', alignItems: 'flex-end' },
  middle: { flex: 1, minWidth: 0, alignSelf: 'center', alignItems: 'center', gap: 3 },
  hp: { alignSelf: 'stretch' },
  abilityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 20,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 250, 238, 0.94)',
    borderWidth: 1.25,
    borderColor: '#CBB89A',
    maxWidth: '100%',
  },
  abilityBoss: { backgroundColor: '#5B21B6', borderColor: '#3B0764' },
  abilityWarn: { backgroundColor: '#991B1B', borderColor: '#7F1D1D' },
  abilityText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1, fontVariant: ['tabular-nums'] },
  abilityTextLight: { color: '#FFFDF7' },
  word: { height: 32, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  foe: { marginRight: -2 },
  ruleBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  multPill: { height: 22, paddingHorizontal: 7, borderRadius: 11, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  multPill2t: { backgroundColor: '#FFF8E7', borderColor: '#CBB89A' },
  multPill3t: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  multPill4t: { backgroundColor: '#5B21B6', borderColor: '#3B0764' },
  multText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontVariant: ['tabular-nums'] },
  multText2t: { color: '#5B4632' },
  multText3t: { color: '#92400E' },
  multText4t: { color: '#FEF08A' },
  ruleMark: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.goldLight, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#8A5A0B' },
  ruleMarkText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  ruleTitle: { textAlign: 'center' },
  under: { position: 'relative', zIndex: 4 },
  tip: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B4A1E' },
  // Centered full-width status toast overlay so banners wrap cleanly and never clip at 320/375px.
  noticeOverlay: { position: 'absolute', left: 0, right: 0, bottom: 4, alignItems: 'center', justifyContent: 'center', zIndex: 14 },
  notice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 28, paddingLeft: 9, paddingRight: 11, paddingVertical: 4, borderRadius: 14, maxWidth: '92%', alignSelf: 'center', borderWidth: 1.25, borderColor: 'rgba(255, 253, 247, 0.35)' },
  noticeText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', flexShrink: 1, textAlign: 'center' },
  shelf: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 56, paddingHorizontal: 8, backgroundColor: '#8A6239', borderTopWidth: 3, borderTopColor: '#B98B58', borderBottomWidth: 4, borderBottomColor: '#5B3E20', zIndex: 4 },
  shelfWide: { borderRadius: 14, height: 'auto', minHeight: 56, paddingVertical: 6 },
  shelfTexture: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  life: { gap: 2, minWidth: 46 },
  gearScrollWrap: { flex: 1, minWidth: 0, position: 'relative' },
  gearScroll: { flex: 1 },
  gearRow: { alignItems: 'center', gap: 5, paddingLeft: 2, paddingRight: 14, paddingVertical: 5 },
  gearFadeRight: { position: 'absolute', top: 2, bottom: 2, right: 0, width: 10, backgroundColor: 'rgba(138, 98, 57, 0.55)', borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  gearOuter: { position: 'relative' },
  gearOuterLive: { zIndex: 10 },
  gear: { width: 42, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFAEE', borderWidth: 1.5, borderBottomWidth: 3.5, borderColor: '#CBB28B' },
  gearEvolved: { backgroundColor: '#F1E8FF', borderColor: '#7C3AED' },
  gearUnion: { backgroundColor: '#FEF3C7', borderColor: '#B45309' },
  gearSelected: { backgroundColor: PAPER.goldLight, borderColor: INK },
  gearCount: { position: 'absolute', right: -4, bottom: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', backgroundColor: INK },
  gearUnionBadge: { backgroundColor: '#92400E', top: -4, bottom: undefined },
  gearCountText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  gearStar: { position: 'absolute', right: -4, top: -4 },
  build: { width: 50, height: 46, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.goldLight, borderWidth: 2, borderBottomWidth: 4, borderColor: '#5B3E20' },
  buildText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 38, paddingHorizontal: 9 },
  lineWide: { height: 'auto', minHeight: 38, paddingHorizontal: 0 },
  lineScrollWrap: { flex: 1, minWidth: 0, position: 'relative' },
  lineScroll: { flex: 1 },
  lineRow: { alignItems: 'center', gap: 5, paddingLeft: 2, paddingRight: 14 },
  lineFadeRight: { position: 'absolute', top: 2, bottom: 2, right: 0, width: 10, backgroundColor: 'rgba(247, 239, 216, 0.72)' },
  lineWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  bbChip: {
    height: 28,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    borderRadius: 14,
    backgroundColor: '#F5F0FF',
    borderWidth: 1.5,
  },
  bbChipDim: { opacity: 0.5 },
  bbDots: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  bbDot: { width: 7, height: 7, borderRadius: 3.5, borderWidth: 1.5 },
  bbDotEmpty: { backgroundColor: 'transparent', borderColor: '#C4B5A0' },
  stat: { height: 28, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderColor: '#D9C7A6' },
  statOver: { backgroundColor: '#FFEDD5', borderColor: '#C2410C' },
  statClear: { backgroundColor: '#E0F2FE', borderColor: '#0369A1' },
  statValue: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  onColor: { color: '#FFFDF7' },
  quiet: { flexShrink: 1, fontFamily: BODY_FONT, fontWeight: '700', color: '#5C4A3A' },
  last: { height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 6, paddingRight: 8, borderRadius: 10, backgroundColor: '#7F1D1D', borderBottomWidth: 3, borderBottomColor: '#450A0A' },
  lastText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', fontVariant: ['tabular-nums'] },
  lastArrow: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FECACA' },
  speed: { height: 30, minWidth: 36, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#B79A6E' },
  speedOn: { backgroundColor: '#0F766E', borderColor: '#134E4A' },
  speedText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  inspectWrap: { position: 'absolute', left: 8, right: 8, top: '100%', zIndex: 40 },
  inspectWrapWide: { position: 'relative', left: 0, right: 0, top: 0 },
  inspect: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: '#FFFAEE', borderWidth: 2.5, borderBottomWidth: 5 },
  inspectArt: { width: 62, height: 62, borderRadius: 14, borderWidth: 1.5, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  inspectCol: { flex: 1, minWidth: 0, gap: 5 },
  inspectTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  inspectKind: { fontFamily: BODY_FONT, fontWeight: '800', color: '#6B5744' },
});
