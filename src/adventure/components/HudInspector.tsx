/**
 * In-fight HUD inspector modal — tap any foe bar, passive chip, ★★★ goal,
 * Evolution chip/ring, or live buff to read what it does while paused.
 */
import React, { memo, useContext, useRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { EvoHudPill } from '@/components/EvoBadge';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { CorrugatedFrame, PaperTextureLayer, PassiveArtIcon, StitchedButton, WeaponArtIcon } from '@/components/papercraft';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, RADIUS, concentricRadius } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { formatChallengeText, useColorblind } from '@/utils/cardColors';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { WEB_TEXT_PRETTY } from '@/utils/webStyle';
import type { AdventureSave, PassiveId, RunState } from '../types';
import { formatBattleTitle } from '../battleLabels';
import { getFighter } from '../data/fighters';
import { foeDisplay } from '../data/foes';
import { describeMainObjective, levelChallengesOf } from '../data/levelChallenges';
import { describePassive, getPassive } from '../data/passives';
import { evaluateChallenge, evaluateLevelChallenges, starGoals, type ChallengeProgress } from '../engine/challenges';
import { passiveTuningOf } from '../engine/run';
import { EVOLUTION_CHASSIS } from '../engine/sources';
import { computePrimedEquation } from '../fx/MultiplierIgnition';
import { isLevelCleared } from '../progress';
import { buildAllLiveEvolutions, type EvolutionLiveStateVM } from '../ui/evolutionViewModel';
import { CENTER, FILL_LEFT, FLEX_MIN, ROW, TABULAR, RotatingCaret, resolveLiveEvoDisplay, scaledLine } from './armoryHudShared';
import { useEvoCounterExplainer } from './EvoCounterExplainer';
import { EvoRichText } from './EvoRichText';
import MatchBreakdownReceipt, {
  MatchBreakdownRowList, MatchEquationBar, type BreakdownRowItem, type MatchBreakdownContext,
} from './MatchBreakdownReceipt';
import ParryPreviewCard from './ParryPreviewCard';
import { FoeAbilityCard, HazardNotices } from './SharedCards';
import { AnimatedDisclosure, Eyebrow, INK, TONE, TactilePressable } from './ui';

export type HudInspectTarget =
  | { kind: 'foe' }
  | { kind: 'passive'; id: PassiveId }
  | { kind: 'challenge' }
  | { kind: 'evolutions' }
  | { kind: 'score' }
  | { kind: 'buff'; which: 'purity' | 'double' | 'charged' | 'simplified' | 'shields' };

interface Props {
  target: HudInspectTarget | null;
  run: RunState;
  shownHp: number;
  challenge: ChallengeProgress;
  secondaryChallenge?: ChallengeProgress;
  save?: AdventureSave;
  knownEvolutions?: ReadonlySet<string>;
  showGuardTip?: boolean;
  onClose: () => void;
}

const PANEL_RADIUS = RADIUS.sheet;
const PANEL_PADDING = 14;
const INNER_CARD_RADIUS = concentricRadius(PANEL_RADIUS, 8);
const INNER_CHIP_RADIUS = concentricRadius(INNER_CARD_RADIUS, 4);
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

const HudInspectorBody: React.FC<Props & { target: HudInspectTarget; modal: ReturnType<typeof useModalMotion> }> = ({
  target, modal, run, shownHp, challenge, secondaryChallenge, save, showGuardTip = false, onClose,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const { openEvoExplainer } = useEvoCounterExplainer();
  const [expandedEvos, setExpandedEvos] = React.useState<Partial<Record<string, boolean>>>({});
  const { height: windowH } = useWindowDimensions();
  const modalMaxH = Math.max(220, Math.round((windowH - insets.top - insets.bottom) * 0.92) - 16);
  const allowPortraitMotion = appActive && !reducedMotion && !modal.closing;

  const titleStyle = [st.title, { fontSize: scaleText(19, textScale) }];
  const bodyStyle = [st.body, WEB_TEXT_PRETTY, scaledLine(14, textScale, 1.42)];
  const cardTextStyle = [st.cardText, WEB_TEXT_PRETTY, scaledLine(13, textScale, 1.38)];
  const metaStyle = [st.meta, { fontSize: scaleText(12, textScale) }];
  const noteStyle = [st.note, WEB_TEXT_PRETTY, { fontSize: scaleText(12, textScale) }];
  const scaled11 = scaleText(11, textScale);
  const scaled12 = scaleText(12, textScale);
  const battleHeading = `${formatBattleTitle(run.level.id)} · ${run.level.name}`;

  const practice = !!run.level.rules.sandbox;
  const isSpire = run.level.id.startsWith('spire-');
  const foeInfo = foeDisplay(run.level.foes[run.wave] ?? run.level.foes[0]);
  const hazards = run.level.rules.hazards;
  const hasEvoUnlocked = isSpire || (run.unlockedWeaponEvolutions?.length ?? 0) > 0 || run.weaponEvolutions.length > 0 || (save?.unlockedWeaponEvolutions?.length ?? 0) > 0;
  const hasBonusCardsUnlocked = isSpire || run.features.has('power') || Boolean(save && (save.seenMechanics.includes('power') || isLevelCleared(save, '2-6')));
  const hasParryUnlocked = isSpire || Boolean(run.parry) || Boolean(save && (save.seenMechanics.includes('parry') || save.seenMechanics.includes('set_parry') || isLevelCleared(save, '1-8')));
  const hasHazardsUnlocked = isSpire || Boolean(hazards) || Boolean(save && (save.seenMechanics.includes('hazards') || save.seenMechanics.includes('time_bombs') || isLevelCleared(save, '2-4')));

  const renderProgressGoalRow = (starsLabel: string, prog: ChallengeProgress, statusMsg: string, testID?: string) => (
    <View testID={testID} style={[st.goalRow, prog.met && st.goalMet, prog.failed && st.goalMissed]}>
      <Text style={[st.goalStars, { fontSize: scaled12 }]}>{starsLabel}</Text>
      <View style={FLEX_MIN}>
        <Text style={cardTextStyle}>{formatChallengeText(prog.text, colorblind)}</Text>
        <Text style={[metaStyle, prog.met && { color: TONE.upside }, prog.failed && { color: '#B91C1C' }]}>{statusMsg}</Text>
      </View>
    </View>
  );

  const renderBody = () => {
    switch (target.kind) {
      case 'foe':
        return (
          <>
            <View style={st.headerRow}>
              <EnemyAvatar enemy={foeInfo} size={52} hp={shownHp} maxHp={run.foeMaxHp} mood="menacing" variant="closeup" lightweight animate={allowPortraitMotion} framed />
              <View style={[FLEX_MIN, { gap: 2 }]}>
                <Eyebrow text={run.level.isBoss ? 'Boss Foe' : 'Current Foe'} />
                <Text style={titleStyle}>{run.foeName}</Text>
                <Text style={metaStyle}>
                  {practice ? 'Endless HP (Practice)' : `${shownHp} / ${run.foeMaxHp} HP`}
                  {run.level.foes.length > 1 ? ` · Wave ${run.wave + 1}/${run.level.foes.length}` : ''}
                </Text>
              </View>
            </View>
            {foeInfo.ability ? <FoeAbilityCard foe={foeInfo} showAvatar={false} /> : (
              <Text style={bodyStyle}>Standard foe — make Matches of 3 cards to deal damage and defeat {run.foeName}.</Text>
            )}
            {run.parry && <ParryPreviewCard key={colorblind ? 'parry-cb' : 'parry-std'} spec={run.parry.spec} compact testID="inspector-parry-card" />}
            {hazards && <HazardNotices hazards={hazards} testID="inspector-hazards" />}
          </>
        );

      case 'passive': {
        const fighter = getFighter(run.fighter);
        const ordered = [target.id, ...fighter.passives.filter(p => p !== target.id)];
        const single = ordered.length === 1;
        return (
          <>
            <View style={st.headerRow}>
              <FighterAvatar character={run.fighter} size={44} mood="idle" animate={allowPortraitMotion} quiet={reducedMotion} framed />
              <View style={[FLEX_MIN, { gap: 2 }]}>
                <Eyebrow text={!single ? 'Fighter Passives' : 'Fighter Passive'} />
                <Text style={titleStyle}>{run.fighter}</Text>
              </View>
            </View>
            {ordered.map(pid => {
              const p = getPassive(pid);
              const liveTuning = Object.fromEntries(Object.keys(p.tuning).map(k => [k, passiveTuningOf(run, k)]));
              return (
                <View key={pid} style={[st.passiveCard, target.id === pid && st.passiveFocus]}>
                  <View style={st.rowCenter}>
                    <PassiveArtIcon passiveId={pid} fallbackIcon={p.icon} size={24} color={INK} />
                    <Text style={[st.cardTitle, { fontSize: scaleText(14, textScale) }]}>{p.name}</Text>
                    <Text style={[st.tag, { fontSize: scaled11 }]}>ALWAYS ON</Text>
                  </View>
                  <Text style={cardTextStyle}>{describePassive(pid, liveTuning)}</Text>
                  {pid === 'crucible_blaze' && (
                    <Text style={metaStyle}>
                      {(() => {
                        const streak = Math.max(0, run.passive.emberStreak ?? 0);
                        const startDmg = Math.max(0, Math.round(liveTuning['ember.startDamage'] ?? 15));
                        const stepDmg = Math.max(0, Math.round(liveTuning['ember.stepDamage'] ?? 15));
                        const nextBonus = startDmg + streak * stepDmg;
                        const streakLine = streak > 0 ? ` Burn streak: ${streak} (next Ember: +${nextBonus} damage).` : '';
                        return `Tip: Every Ember card lit by Ember Tiger is guaranteed to be part of a valid match.${streakLine}`;
                      })()}
                    </Text>
                  )}
                </View>
              );
            })}
            <Text style={noteStyle}>{`${run.fighter}'s ${single ? 'ability is' : 'abilities are'} active automatically throughout every battle!`}</Text>
          </>
        );
      }

      case 'challenge': {
        const levelChallenges = levelChallengesOf(run.level);
        if (levelChallenges.length > 0) {
          return (
            <>
              <Eyebrow text="Main Objective & Challenges" />
              <Text style={titleStyle}>{battleHeading}</Text>
              <View style={st.goalRow} testID="inspector-main-objective">
                <View style={st.goalObjPill}><Text style={[st.goalObjPillText, { fontSize: scaled11 }]}>GOAL</Text></View>
                <View style={FLEX_MIN}>
                  <Text style={cardTextStyle}>{describeMainObjective(run.level, run.foeName)}</Text>
                  <Text style={metaStyle}>Required to clear the stage &amp; advance.</Text>
                </View>
              </View>
              {evaluateLevelChallenges(run).map(({ challenge: ch, active, met, failed, progressText }, idx) => {
                const isToggle = ch.mode === 'toggle';
                const inactiveToggle = isToggle && !active;
                return (
                  <View key={ch.id} testID={`inspector-challenge-${idx}`} style={[st.goalRow, !inactiveToggle && met && st.goalMet, !inactiveToggle && failed && st.goalMissed, inactiveToggle && { opacity: 0.58 }]}>
                    <Text style={[st.goalStars, { fontSize: scaled12 }]}>+{ch.stars}★</Text>
                    <View style={FLEX_MIN}>
                      <Text style={cardTextStyle}><Text style={st.bold}>{ch.title}: </Text>{formatChallengeText(progressText, colorblind)}</Text>
                      <Text style={[metaStyle, !inactiveToggle && met && { color: TONE.upside }, !inactiveToggle && failed && { color: '#B91C1C' }]}>
                        {inactiveToggle ? 'Turn ON in Briefing before fighting to earn these Stars.'
                          : isToggle ? `Active modifier — defeat the foe to earn +${ch.stars}★!`
                          : met ? `✓ Met! Defeat the foe to earn +${ch.stars}★.`
                          : failed ? 'Missed this run — Main Objective is still clearable!'
                          : `In progress (+${ch.stars}★ on clear).`}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </>
          );
        }
        const goals = starGoals(run.level, run.foeName);
        if (run.level.starRule?.kind === 'goals') {
          const star2Prog = secondaryChallenge ?? evaluateChallenge(run, run.level.starRule.star2);
          const star3Prog = evaluateChallenge(run, run.level.starRule.star3);
          return (
            <>
              <Eyebrow text="Star Goals" />
              <Text style={titleStyle}>{battleHeading}</Text>
              <View style={st.goalRow}><Text style={[st.goalStars, { fontSize: scaled12 }]}>★</Text><Text style={cardTextStyle}>{goals[0]}</Text></View>
              {renderProgressGoalRow('★★', star2Prog, star2Prog.met ? '✓ Goal met! Defeat the foe to lock in ★★.' : star2Prog.failed ? 'Missed this run — still clearable for ★.' : 'In progress (+ defeat foe to win).', 'inspector-goal-star2')}
              {renderProgressGoalRow('★★★', star3Prog, star3Prog.met ? (star2Prog.met ? '✓ Both goals met! Defeat the foe for ★★★.' : '✓ Goal met! Complete ★★ and defeat the foe for ★★★.') : star3Prog.failed ? 'Missed this run — still clearable for ★ / ★★.' : 'In progress (+ defeat foe to win).', 'inspector-goal-star3')}
            </>
          );
        }
        return (
          <>
            <Eyebrow text="Star Goals" />
            <Text style={titleStyle}>{battleHeading}</Text>
            <View style={st.goalRow}><Text style={[st.goalStars, { fontSize: scaled12 }]}>★</Text><Text style={cardTextStyle}>{goals[0]}</Text></View>
            <View style={st.goalRow}><Text style={[st.goalStars, { fontSize: scaled12 }]}>★★</Text><Text style={cardTextStyle}>{goals[1]}</Text></View>
            {renderProgressGoalRow('★★★', challenge, challenge.met ? '✓ Goal met! Defeat the foe to lock in ★★★.' : challenge.failed ? 'Missed this run — still clearable for ★ / ★★.' : 'In progress (+ defeat foe to win).')}
          </>
        );
      }

      case 'evolutions': {
        const liveEvos = buildAllLiveEvolutions(run.weaponEvolutions ?? [], { colorblind });
        const activeCount = liveEvos.filter(e => e.phase === 'active').length;
        const weaponById = new Map(run.weapons.map(w => [w.id, w]));
        const cdSec = Math.round(EVOLUTION_CHASSIS.defaultCooldownMs / 1000);
        return (
          <>
            <View style={st.headerRow}>
              <View style={st.iconBadge}><Icon name="lorc/crystal-shine" size={26} color={TONE.combo} /></View>
              <View style={[FLEX_MIN, { gap: 2 }]}>
                <Eyebrow text="Equipped Evolutions" color="#EDE9FE" />
                <Text style={titleStyle}>Weapon Evolutions</Text>
                <Text style={metaStyle}>{activeCount} active · {liveEvos.length} equipped · {run.evolutionsTriggered} awakened this fight</Text>
              </View>
              <EvoHudPill count={run.evoCounter ?? 0} onPress={() => openEvoExplainer({ fighter: run.fighter, evoCounter: run.evoCounter ?? 0 })} compact />
            </View>
            {liveEvos.length === 0 ? (
              <Text style={bodyStyle}>Equip Armory weapons to track their Evolutions during combat.</Text>
            ) : (
              <View style={{ gap: 8 }}>
                {liveEvos.map(evo => {
                  const weapon = weaponById.get(evo.weaponId);
                  const d = resolveLiveEvoDisplay(evo, 'inspector');
                  const evoDetailsOpen = Boolean(expandedEvos[evo.evolutionId]);
                  return (
                    <View key={evo.evolutionId} testID={`inspector-evo-${evo.weaponId}`} style={[st.passiveCard, d.isActive && st.passiveFocus, d.isAlmost && st.evoAlmostCard]}>
                      <View style={st.rowCenter}>
                        {weapon && <WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={22} />}
                        <Icon name={evo.icon} size={16} color={d.isActive ? TONE.evoReady : TONE.combo} />
                        <Text style={[st.cardTitle, { fontSize: scaleText(14, textScale) }]} numberOfLines={1}>{evo.evolutionName}</Text>
                        <Text style={[st.evoStatusTag, { fontSize: scaled11 }, d.isActive && st.evoStatusActive, d.isAlmost && st.evoStatusAlmost, d.isCooldown && st.evoStatusCooldown]}>{d.badgeText}</Text>
                      </View>
                      <Text style={metaStyle}>{weapon ? `${weapon.name} · ` : ''}{d.progressLine}</Text>
                      <View style={st.evoTrack}><View style={[st.evoTrackFill, { backgroundColor: d.barColor, transform: [{ scaleX: Math.max(0.02, d.ratio) }] }]} /></View>
                      <Text style={cardTextStyle}>{evo.summary ?? evo.effectText}</Text>
                      <View style={st.evoFooterRow}>
                        <View style={FLEX_MIN}>
                          {d.isActive && d.isPermanent ? (
                            <Text style={metaStyle}>Permanent · Stays active all fight{d.tier > 1 ? ` · Boosted ${d.tier - 1}×` : ''}</Text>
                          ) : evo.triggersThisFight > 0 ? (
                            <Text style={metaStyle}>Awakened {evo.triggersThisFight}× this fight</Text>
                          ) : null}
                        </View>
                        <TactilePressable
                          testID={`inspector-evo-details-toggle-${evo.weaponId}`}
                          onPress={() => setExpandedEvos(prev => ({ ...prev, [evo.evolutionId]: !prev[evo.evolutionId] }))}
                          translateY={BTN_PRESS.smallTranslateY}
                          accessibilityRole="button"
                          accessibilityState={{ expanded: evoDetailsOpen }}
                          accessibilityLabel={`${evoDetailsOpen ? 'Hide' : 'Show'} details for ${evo.evolutionName}`}
                          style={st.evoDetailsBtn}
                        >
                          <Text style={[st.evoDetailsBtnText, { fontSize: scaled11 }]}>{evoDetailsOpen ? 'Hide details' : 'Details'}</Text>
                          <RotatingCaret open={evoDetailsOpen} color={PAPER.teal} size={scaled11} />
                        </TactilePressable>
                      </View>
                      <AnimatedDisclosure visible={evoDetailsOpen} travelY={5}>
                        <View style={st.evoDetailsBox} testID={`inspector-evo-details-${evo.weaponId}`}>
                          <EvoRichText text={evo.effectText} evoCounter={run.evoCounter ?? 0} evoScaling={evo.evoScaling} fighter={run.fighter} style={cardTextStyle} />
                        </View>
                      </AnimatedDisclosure>
                    </View>
                  );
                })}
              </View>
            )}
            <Text style={noteStyle}>{`Permanent Evolutions stay active all fight and power up again each time you re-trigger them. One-Shot finishers unleash once and recharge after a ${cdSec}s cooldown.`}</Text>
          </>
        );
      }

      case 'score': {
        const primed = computePrimedEquation(run);
        const lastSetCards = run.lastSetIgnition ? [...run.log].reverse().find(e => e.kind === 'set' && e.cards && e.cards.length > 0)?.cards : undefined;
        const liveEvolutionsByWeapon = new Map<string, EvolutionLiveStateVM>(
          buildAllLiveEvolutions(run.weaponEvolutions ?? [], { colorblind }).map(e => [e.weaponId, e])
        );
        const breakdownContext: MatchBreakdownContext = {
          heldWeapons: run.weapons, weaponBuilds: run.weaponBuilds, growth: run.growth, liveEvolutionsByWeapon,
          equippedEvolutions: run.equippedEvolutions, unlockedEvolutionIds: run.unlockedWeaponEvolutions,
          allEvolutionsUnlocked: false, evolutionUnlockContext: isSpire ? 'summit' : 'adventure',
          mode: 'live', scopeKey: run.lastSetIgnition?.id ?? run.matches,
        };
        const primedRows: BreakdownRowItem[] = primed.items.map((item, i) => ({
          key: `primed-${i}-${item.sourceRef ?? item.label}`, ...item,
        }));
        return (
          <>
            <View style={st.headerRow}>
              <View style={[st.iconBadge, { backgroundColor: COLORS.actionYellow }]}><Icon name="lorc/power-lightning" size={24} color={INK} /></View>
              <View style={[FLEX_MIN, { gap: 2 }]}>
                <Eyebrow text="Damage Math" color={COLORS.actionYellow} />
                <Text style={titleStyle}>Damage Breakdown</Text>
                <Text style={metaStyle}>Match Power × Multiplier (+ Bonus hits) = Damage</Text>
              </View>
            </View>
            {run.lastSetIgnition && (
              <MatchBreakdownReceipt testID="hud-score-last-receipt" title="LAST MATCH RECEIPT" ignition={run.lastSetIgnition} cards={lastSetCards} compactCards context={breakdownContext} cardTestIdPrefix="hud-score-card" rowTestIdPrefix="hud-score-last" />
            )}
            <View style={{ gap: 6 }} testID="hud-score-primed-section">
              <View style={st.primedHeadRow}>
                <Text style={[st.section, { fontSize: scaled11 }]} numberOfLines={1}>NEXT MATCH PRIMED</Text>
                <Text style={[st.primedHint, { fontSize: scaled11 }]} numberOfLines={1}>tap any item for details</Text>
              </View>
              <MatchEquationBar base={primed.base} mult={primed.mult} total={primed.total} testID="hud-score-primed-equation" />
              <MatchBreakdownRowList items={primedRows} context={breakdownContext} scopeLabel="NEXT MATCH" rowTestIdPrefix="hud-score-primed" />
            </View>
            <Text style={noteStyle} testID="hud-score-footer-note">
              {hasBonusCardsUnlocked && hasEvoUnlocked
                ? 'Match Holo cards (+4 power, ×1.2), stack Card & Board Spot Power, and awaken Weapon Evolutions to multiply every Match!'
                : hasEvoUnlocked
                  ? 'Equip weapons, chain bonuses, and awaken Weapon Evolutions to multiply every Match!'
                  : 'Match power × Multiplier = Hit! Equip weapons and chain bonuses to grow both on every Match.'}
            </Text>
          </>
        );
      }

      case 'buff': {
        if (target.which === 'shields') {
          const totalShields = (run.shields ?? 0) + (run.waveShields ?? 0);
          const breakdown = [...((run.waveShields ?? 0) > 0 ? [`${run.waveShields} this wave`] : []), ...((run.shields ?? 0) > 0 ? [`${run.shields} persistent`] : [])];
          const blocked = ['wrong matches', ...(hasHazardsUnlocked ? ['traps, bombs, or thorns'] : []), ...(hasParryUnlocked ? ['unparried foe strikes'] : [])];
          return (
            <>
              <View style={st.headerRow}>
                <View style={[st.iconBadge, { backgroundColor: '#DBEAFE' }]}><Icon name="lorc/checked-shield" size={26} color="#1D4ED8" /></View>
                <View style={[FLEX_MIN, { gap: 2 }]}>
                  <Eyebrow text="Heart Protection" color="#DBEAFE" />
                  <Text style={titleStyle}>Overshield ({totalShields})</Text>
                  {breakdown.length > 0 && <Text style={metaStyle}>{breakdown.join(' · ')}</Text>}
                </View>
              </View>
              <Text style={bodyStyle} testID="hud-shields-desc">
                {blocked.length === 1
                  ? 'Each Overshield blocks 1 heart loss from a wrong match without triggering mistake penalties.'
                  : `Each Overshield blocks ANY 1 heart loss — ${blocked.join(', ')} — without triggering mistake penalties.`}
              </Text>
            </>
          );
        }
        const simple = target.which === 'purity'
          ? { eyebrow: 'Escalating Purity', color: '#CCFBF1', title: `Purity Chain (×${Math.max(1, run.purityChain)})`, body: 'Make consecutive Matches with rising numbers of different traits (1 → 2 → 3+ different) for bonus damage and coins. A mistake or lower variety resets the chain.' }
          : target.which === 'double'
            ? { eyebrow: 'Amplified', color: undefined, title: 'Next Trigger ×2', body: 'Your next weapon trigger (blast, laser, heal, Echo Match, coin, time...) fires twice in a row!' }
            : target.which === 'charged'
              ? { eyebrow: 'Match Multiplier', color: '#FFE8CC', title: `Next Match ×${run.nextSetMultiplier}`, body: `Your next Match deals ×${run.nextSetMultiplier} damage! Stacks with Rainbow Matches and Shading Surges.` }
              : { eyebrow: 'Clarity', color: '#CCFBF1', title: 'Simplified Board', body: 'Every new card arrives sharing the same trait value while active, making Matches effortless to spot.' };
        return (
          <>
            <Eyebrow text={simple.eyebrow} color={simple.color} />
            <Text style={titleStyle}>{simple.title}</Text>
            <Text style={bodyStyle}>{simple.body}</Text>
          </>
        );
      }
    }
  };

  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} transparent onRequestClose={onClose}>
      <View
        style={[st.overlay, { paddingTop: Math.max(12, insets.top + 8), paddingBottom: Math.max(12, insets.bottom + 8), paddingLeft: Math.max(12, insets.left + 8), paddingRight: Math.max(12, insets.right + 8) }]}
        testID="hud-inspector-modal"
        pointerEvents={modal.closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.overlayBackdrop, modal.backdropStyle]} />
        <Pressable testID="hud-inspector-backdrop" style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close details" />
        <Animated.View style={[st.panelWrap, { maxHeight: modalMaxH }, modal.panelStyle]}>
          <CorrugatedFrame innerTone="cream" stitched showStackedPages={false} framePadding={7} corrugatedDepth={6} style={st.frameOuter} innerStyle={[st.panel, { maxHeight: modalMaxH - 16 }]}>
            <PaperTextureLayer tone="cream" opacity={0.4} />
            <Animated.View style={[st.contentWrap, modal.contentStyle]}>
              <ScrollView style={st.scroll} contentContainerStyle={st.scrollContent} bounces={false} showsVerticalScrollIndicator={false}>
                {renderBody()}
              </ScrollView>
              {showGuardTip && (
                <View style={st.guardTip} testID="hud-inspect-guard-tip">
                  <Icon name="lorc/light-bulb" size={14} color="#92400E" />
                  <Text style={[st.guardTipText, { fontSize: scaleText(11.5, textScale) }]}>Tip: Hold any chip or tap ? on the Damage bar to inspect mid-Match.</Text>
                </View>
              )}
              <StitchedButton testID="hud-inspector-close" variant="gold" size="md" fullWidth label="Back to the fight" onPress={onClose} />
            </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const HudInspector: React.FC<Props> = memo(
  function HudInspector(props) {
    const lastTargetRef = useRef<HudInspectTarget | null>(props.target);
    if (props.target) lastTargetRef.current = props.target;
    const modal = useModalMotion(Boolean(props.target), { travelY: 18 });
    const activeTarget = props.target ?? lastTargetRef.current;
    return modal.rendered && activeTarget ? <HudInspectorBody {...props} target={activeTarget} modal={modal} /> : null;
  },
  (prev, next) => (!prev.target && !next.target) || (
    prev.target === next.target && prev.run === next.run && prev.shownHp === next.shownHp &&
    prev.challenge === next.challenge && prev.secondaryChallenge === next.secondaryChallenge &&
    prev.save === next.save && prev.knownEvolutions === next.knownEvolutions &&
    prev.showGuardTip === next.showGuardTip && prev.onClose === next.onClose
  )
);

const st = StyleSheet.create({
  overlay: { ...CENTER, flex: 1, padding: 12 },
  overlayBackdrop: { backgroundColor: 'rgba(34, 24, 16, 0.62)' },
  panelWrap: { width: '100%', maxWidth: 424, flexShrink: 1 },
  frameOuter: { width: '100%' },
  panel: { width: '100%', padding: PANEL_PADDING },
  contentWrap: { gap: 12, flexShrink: 1, minHeight: 0, zIndex: 2 },
  scroll: { flexShrink: 1, minHeight: 0, zIndex: 2 },
  scrollContent: { gap: 10 },
  headerRow: { ...ROW, gap: 10 },
  rowCenter: { ...ROW, gap: 6 },
  iconBadge: { ...CENTER, width: 46, height: 46, borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, backgroundColor: PAPER.creamDeep },
  title: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: INK },
  meta: { flexShrink: 1, fontSize: 12, fontWeight: '700', color: INK, opacity: 0.75 },
  section: { flexShrink: 1, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, color: INK, opacity: 0.7 },
  body: { fontSize: 14, lineHeight: 20, color: INK },
  bold: { fontWeight: '900' },
  note: { fontSize: 12, lineHeight: 17, color: INK, opacity: 0.75, fontStyle: 'italic', paddingRight: 6 },
  cardTitle: { flex: 1, flexShrink: 1, fontSize: 14, fontWeight: '900', color: INK },
  cardText: { flex: 1, flexShrink: 1, fontSize: 13, lineHeight: 18, color: INK },
  tag: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: INK, opacity: 0.65 },
  passiveCard: { gap: 4, backgroundColor: COLORS.paperBeige, borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderColor: TONE.spentEdge, padding: 10 },
  passiveFocus: { gap: 4, backgroundColor: '#FFFBEB', borderRadius: INNER_CARD_RADIUS, borderWidth: 2, borderColor: INK, padding: 10 },
  evoAlmostCard: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  evoStatusTag: { ...TABULAR, fontSize: 11, fontWeight: '900', paddingHorizontal: 6, paddingVertical: 2, borderRadius: INNER_CHIP_RADIUS, backgroundColor: '#EDE9FE', color: '#4C1D95', overflow: 'hidden' },
  evoStatusActive: { backgroundColor: COLORS.actionYellow, color: INK },
  evoStatusAlmost: { backgroundColor: '#D97706', color: '#FFFFFF' },
  evoStatusCooldown: { backgroundColor: '#E5E7EB', color: '#4B5563' },
  evoTrack: { position: 'relative', height: 5, borderRadius: 3, backgroundColor: 'rgba(18, 18, 18, 0.12)', overflow: 'hidden' },
  evoTrackFill: { ...FILL_LEFT, borderRadius: 3 },
  evoFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  evoDetailsBtn: { ...ROW, gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: PAPER.cream, borderWidth: 1, borderColor: '#CBB89A', flexShrink: 0 },
  evoDetailsBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.teal },
  evoDetailsBox: { backgroundColor: PAPER.cream, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: '#CBB89A', padding: 8, marginTop: 2 },
  goalRow: { ...ROW, gap: 8, backgroundColor: COLORS.paperBeige, borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderColor: TONE.spentEdge, padding: 8 },
  goalMet: { backgroundColor: '#D4F4EE', borderColor: COLORS.tealSurface },
  goalMissed: { backgroundColor: '#FFF1F0', borderColor: COLORS.redSurface },
  goalStars: { ...TABULAR, width: 38, fontSize: 12, fontWeight: '900', color: '#B45309' },
  goalObjPill: { ...CENTER, minWidth: 42, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 5, backgroundColor: '#D6EFE7', borderWidth: 1, borderColor: PAPER.teal },
  goalObjPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.tealDark, letterSpacing: 0.3 },
  primedHeadRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 6, minWidth: 0 },
  primedHint: { flexShrink: 1, fontSize: 11, fontWeight: '700', color: INK, opacity: 0.62 },
  guardTip: { ...ROW, gap: 6, backgroundColor: '#FEF3C7', borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 10, paddingVertical: 6 },
  guardTipText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#92400E' },
});

export default HudInspector;
