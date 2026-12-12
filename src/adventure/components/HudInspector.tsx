/**
 * In-fight HUD inspector modal — tap any foe bar, passive chip, ★★★ goal,
 * Evolution chip/ring, or live buff to read what it does while the
 * fight clock pauses. (Weapons use WeaponExplainer directly.)
 */
import React, { memo, useContext } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { EvoHudPill } from '@/components/EvoBadge';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, PaperTextureLayer, PassiveArtIcon, StitchedButton } from '@/components/papercraft';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar } from '@/components/weapons';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, RADIUS, concentricRadius } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { formatChallengeText, useColorblind } from '@/utils/cardColors';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { WEB_TEXT_PRETTY } from '@/utils/webStyle';
import type { AdventureSave, PassiveId, RunState } from '../types';
import { getFighter } from '../data/fighters';
import { foeDisplay } from '../data/foes';
import { describePassive, getPassive } from '../data/passives';
import { describeMainObjective, levelChallengesOf } from '../data/levelChallenges';
import {
  evaluateChallenge,
  evaluateLevelChallenges,
  starGoals,
  type ChallengeProgress,
} from '../engine/challenges';
import { isLevelCleared } from '../progress';
import { passiveTuningOf } from '../engine/run';
import { EVOLUTION_CHASSIS } from '../engine/sources';
import { buildAllLiveEvolutions, isLiveEvoPermanent, type EvolutionLiveStateVM } from '../ui/evolutionViewModel';
import MatchBreakdownReceipt, {
  MatchBreakdownRowList,
  MatchEquationBar,
  type BreakdownRowItem,
  type MatchBreakdownContext,
} from './MatchBreakdownReceipt';
import ParryPreviewCard from './ParryPreviewCard';
import { FoeAbilityCard, HazardNotices } from './SharedCards';
import { computePrimedEquation } from '../fx/MultiplierIgnition';
import { EvoRichText } from './EvoRichText';
import { useEvoCounterExplainer } from './EvoCounterExplainer';
import { Eyebrow, INK, PopIn, type PopInOrigin, TONE } from './ui';

export type HudInspectTarget =
  | { kind: 'foe' }
  | { kind: 'passive'; id: PassiveId }
  | { kind: 'challenge' }
  | { kind: 'evolutions' }
  | { kind: 'score' }
  | { kind: 'buff'; which: 'purity' | 'double' | 'charged' | 'simplified' | 'graces' | 'shields' };

interface Props {
  target: HudInspectTarget | null;
  run: RunState;
  shownHp: number;
  challenge: ChallengeProgress;
  /** Optional ★★ goal progress for dual-goal levels (e.g. 1-2) */
  secondaryChallenge?: ChallengeProgress;
  /** Optional campaign save for gating spoiler-free inspector descriptions */
  save?: AdventureSave;
  knownEvolutions?: ReadonlySet<string>;
  /** Show a 1-time subtle tip teaching hold-to-inspect mid-Match */
  showGuardTip?: boolean;
  onClose: () => void;
}

const inspectorOriginForTarget = (target: HudInspectTarget): PopInOrigin => {
  switch (target.kind) {
    case 'foe':
      return 'top-right';
    case 'passive':
    case 'buff':
      return 'top-left';
    case 'challenge':
    case 'evolutions':
    case 'score':
    default:
      return 'top';
  }
};

const PANEL_RADIUS = RADIUS.sheet;
const PANEL_PADDING = 14;
const INNER_CARD_RADIUS = concentricRadius(PANEL_RADIUS, 8);
const INNER_CHIP_RADIUS = concentricRadius(INNER_CARD_RADIUS, 4);

const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };

/** Active inspector body — ONLY mounted when `target` is non-null (0 hooks during live combat!). */
const HudInspectorBody: React.FC<Props & { target: HudInspectTarget }> = ({
  target,
  run,
  shownHp,
  challenge,
  secondaryChallenge,
  save,
  knownEvolutions,
  showGuardTip = false,
  onClose,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const colorblind = useColorblind();
  const textScale = useTextScale();
  const { openEvoExplainer } = useEvoCounterExplainer();
  const { height: windowH } = useWindowDimensions();
  const modalMaxH = Math.max(220, Math.round((windowH - insets.top - insets.bottom) * 0.92) - 16);
  const allowPortraitMotion = appActive && !reducedMotion;
  const popOrigin = inspectorOriginForTarget(target);

  const titleStyle = [st.title, { fontSize: scaleText(19, textScale) }];
  const bodyStyle = [st.body, WEB_TEXT_PRETTY, { fontSize: scaleText(14, textScale), lineHeight: Math.round(scaleText(14, textScale) * 1.42) }];
  const cardTextStyle = [st.cardText, WEB_TEXT_PRETTY, { fontSize: scaleText(13, textScale), lineHeight: Math.round(scaleText(13, textScale) * 1.38) }];
  const metaStyle = [st.meta, { fontSize: scaleText(12, textScale) }];
  const noteStyle = [st.note, WEB_TEXT_PRETTY, { fontSize: scaleText(12, textScale) }];

  const practice = !!run.level.rules.sandbox;
  const isSpire = run.level.id.startsWith('spire-');
  const foeInfo = foeDisplay(run.level.foes[run.wave] ?? run.level.foes[0]);
  const hazards = run.level.rules.hazards;
  const hasEvoUnlocked =
    isSpire ||
    (run.unlockedWeaponEvolutions?.length ?? 0) > 0 ||
    run.weaponEvolutions.length > 0 ||
    (save?.unlockedWeaponEvolutions?.length ?? 0) > 0;
  const hasBonusCardsUnlocked =
    isSpire ||
    run.features.has('power') ||
    Boolean(save && (save.seenMechanics.includes('power') || isLevelCleared(save, '2-4')));
  const hasParryUnlocked =
    isSpire ||
    Boolean(run.parry) ||
    Boolean(save && (save.seenMechanics.includes('parry') || isLevelCleared(save, '1-5')));
  const hasHazardsUnlocked =
    isSpire ||
    Boolean(hazards) ||
    Boolean(save && (save.seenMechanics.includes('hazards') || save.seenMechanics.includes('time_bomb') || isLevelCleared(save, '2-2')));
  const hasGracesUnlocked =
    isSpire ||
    run.features.has('graces') ||
    (run.stats.graces ?? 0) > 0 ||
    Boolean(save && (save.seenMechanics.includes('graces') || isLevelCleared(save, '2-7')));

  const renderBody = () => {
    switch (target.kind) {
      case 'foe': {
        return (
          <>
            <View style={st.headerRow}>
              <EnemyAvatar enemy={foeInfo} size={52} hp={shownHp} maxHp={run.foeMaxHp} mood="menacing" variant="closeup" lightweight animate={allowPortraitMotion} framed />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Eyebrow text={run.level.isBoss ? 'Boss Foe' : 'Current Foe'} />
                <Text style={titleStyle}>{run.foeName}</Text>
                <Text style={metaStyle}>
                  {practice ? 'Endless HP (Practice)' : `${shownHp} / ${run.foeMaxHp} HP`}
                  {run.level.foes.length > 1 ? ` · Wave ${run.wave + 1}/${run.level.foes.length}` : ''}
                </Text>
              </View>
            </View>
            {foeInfo.ability ? (
              <FoeAbilityCard foe={foeInfo} showAvatar={false} />
            ) : (
              <Text style={bodyStyle}>Standard foe — make Matches of 3 cards to deal damage and knock out {run.foeName}.</Text>
            )}
            {run.parry && <ParryPreviewCard key={colorblind ? 'parry-cb' : 'parry-std'} spec={run.parry.spec} compact testID="inspector-parry-card" />}
            {hazards && <HazardNotices hazards={hazards} testID="inspector-hazards" />}
          </>
        );
      }

      case 'passive': {
        const fighter = getFighter(run.fighter);
        const focusedId = target.id;
        const ordered = [focusedId, ...fighter.passives.filter(p => p !== focusedId)];
        const singlePassive = ordered.length === 1;
        return (
          <>
            <View style={st.headerRow}>
              <FighterAvatar character={run.fighter} size={44} mood="idle" animate={allowPortraitMotion} quiet={reducedMotion} framed />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Eyebrow text={!singlePassive ? 'Fighter Passives' : 'Fighter Passive'} />
                <Text style={titleStyle}>{run.fighter}</Text>
              </View>
            </View>
            {ordered.map(pid => {
              const p = getPassive(pid);
              const focused = focusedId === pid;
              const liveTuning = Object.fromEntries(
                Object.keys(p.tuning).map(k => [k, passiveTuningOf(run, k)])
              );
              const liveText = describePassive(pid, liveTuning);
              return (
                <View key={pid} style={[st.passiveCard, focused && st.passiveFocus]}>
                  <View style={st.rowCenter}>
                    <PassiveArtIcon passiveId={pid} fallbackIcon={p.icon} size={24} color={INK} />
                    <Text style={[st.cardTitle, { fontSize: scaleText(14, textScale) }]}>{p.name}</Text>
                    <Text style={st.tag}>ALWAYS ON</Text>
                  </View>
                  <Text style={cardTextStyle}>{liveText}</Text>
                </View>
              );
            })}
            <Text style={noteStyle}>
              {`${run.fighter}'s ${singlePassive ? 'ability is' : 'abilities are'} active automatically throughout every battle!`}
            </Text>
          </>
        );
      }

      case 'challenge': {
        const levelChallenges = levelChallengesOf(run.level);
        if (levelChallenges.length > 0) {
          const evaluated = evaluateLevelChallenges(run);
          return (
            <>
              <Eyebrow text="Main Objective & Challenges" />
              <Text style={titleStyle}>{run.level.id} · {run.level.name}</Text>
              <View style={st.goalRow} testID="inspector-main-objective">
                <View style={st.goalObjPill}>
                  <Text style={st.goalObjPillText}>GOAL</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={cardTextStyle}>{describeMainObjective(run.level, run.foeName)}</Text>
                  <Text style={metaStyle}>Required to clear the stage &amp; advance.</Text>
                </View>
              </View>
              {evaluated.map((ev, idx) => {
                const { challenge: ch, active, met, failed, progressText } = ev;
                const isToggle = ch.mode === 'toggle';
                const inactiveToggle = isToggle && !active;
                return (
                  <View
                    key={ch.id}
                    testID={`inspector-challenge-${idx}`}
                    style={[
                      st.goalRow,
                      !inactiveToggle && met && st.goalMet,
                      !inactiveToggle && failed && st.goalMissed,
                      inactiveToggle && { opacity: 0.58 },
                    ]}
                  >
                    <Text style={st.goalStars}>+{ch.stars}★</Text>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={cardTextStyle}>
                        <Text style={st.bold}>{ch.title}: </Text>
                        {formatChallengeText(progressText, colorblind)}
                      </Text>
                      <Text
                        style={[
                          metaStyle,
                          !inactiveToggle && met && { color: TONE.upside },
                          !inactiveToggle && failed && { color: '#B91C1C' },
                        ]}
                      >
                        {inactiveToggle
                          ? 'Turn ON in Briefing before fighting to earn these Stars.'
                          : isToggle
                            ? `Active modifier — defeat the foe to earn +${ch.stars}★!`
                            : met
                              ? `✓ Met! Defeat the foe to earn +${ch.stars}★.`
                              : failed
                                ? 'Missed this run — Main Objective is still clearable!'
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
        const starRule = run.level.starRule;
        if (starRule?.kind === 'goals') {
          const star2Prog = secondaryChallenge ?? evaluateChallenge(run, starRule.star2);
          const star3Prog = evaluateChallenge(run, starRule.star3);
          return (
            <>
              <Eyebrow text="Star Goals" />
              <Text style={titleStyle}>{run.level.id} · {run.level.name}</Text>
              <View style={st.goalRow}>
                <Text style={st.goalStars}>★</Text>
                <Text style={cardTextStyle}>{goals[0]}</Text>
              </View>
              <View
                testID="inspector-goal-star2"
                style={[st.goalRow, star2Prog.met && st.goalMet, star2Prog.failed && st.goalMissed]}
              >
                <Text style={st.goalStars}>★★</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={cardTextStyle}>{formatChallengeText(star2Prog.text, colorblind)}</Text>
                  <Text style={[metaStyle, star2Prog.met && { color: TONE.upside }, star2Prog.failed && { color: '#B91C1C' }]}>
                    {star2Prog.met ? '✓ Goal met! Defeat the foe to lock in ★★.' : star2Prog.failed ? 'Missed this run — still clearable for ★.' : 'In progress (+ defeat foe to win).'}
                  </Text>
                </View>
              </View>
              <View
                testID="inspector-goal-star3"
                style={[st.goalRow, star3Prog.met && st.goalMet, star3Prog.failed && st.goalMissed]}
              >
                <Text style={st.goalStars}>★★★</Text>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={cardTextStyle}>{formatChallengeText(star3Prog.text, colorblind)}</Text>
                  <Text style={[metaStyle, star3Prog.met && { color: TONE.upside }, star3Prog.failed && { color: '#B91C1C' }]}>
                    {star3Prog.met
                      ? (star2Prog.met ? '✓ Both goals met! Defeat the foe for ★★★.' : '✓ Goal met! Complete ★★ and defeat the foe for ★★★.')
                      : star3Prog.failed
                        ? 'Missed this run — still clearable for ★ / ★★.'
                        : 'In progress (+ defeat foe to win).'}
                  </Text>
                </View>
              </View>
            </>
          );
        }
        return (
          <>
            <Eyebrow text="Star Goals" />
            <Text style={titleStyle}>{run.level.id} · {run.level.name}</Text>
            <View style={st.goalRow}>
              <Text style={st.goalStars}>★</Text>
              <Text style={cardTextStyle}>{goals[0]}</Text>
            </View>
            <View style={st.goalRow}>
              <Text style={st.goalStars}>★★</Text>
              <Text style={cardTextStyle}>{goals[1]}</Text>
            </View>
            <View style={[st.goalRow, challenge.met && st.goalMet, challenge.failed && st.goalMissed]}>
              <Text style={st.goalStars}>★★★</Text>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={cardTextStyle}>{formatChallengeText(challenge.text, colorblind)}</Text>
                <Text style={[metaStyle, challenge.met && { color: TONE.upside }, challenge.failed && { color: '#B91C1C' }]}>
                  {challenge.met ? '✓ Goal met! Defeat the foe to lock in ★★★.' : challenge.failed ? 'Missed this run — still clearable for ★ / ★★.' : 'In progress (+ defeat foe to win).'}
                </Text>
              </View>
            </View>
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
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Eyebrow text="Equipped Evolutions" color="#EDE9FE" />
                <Text style={titleStyle}>Weapon Evolutions</Text>
                <Text style={metaStyle}>
                  {activeCount} active · {liveEvos.length} equipped · {run.evolutionsTriggered} awakened this fight
                </Text>
              </View>
              <EvoHudPill
                count={run.evoCounter ?? 0}
                onPress={() => openEvoExplainer({ fighter: run.fighter, evoCounter: run.evoCounter ?? 0 })}
                compact
              />
            </View>
            {liveEvos.length === 0 ? (
              <Text style={bodyStyle}>Equip Armory weapons to track their Evolutions during combat.</Text>
            ) : (
              <View style={{ gap: 8 }}>
                {liveEvos.map(evo => {
                  const weapon = weaponById.get(evo.weaponId);
                  const isActive = evo.phase === 'active';
                  const isCooldown = evo.phase === 'cooldown';
                  const isPermanent = isLiveEvoPermanent(evo);
                  const isOneShot = Boolean(evo.oneShot) && !isPermanent;
                  const isAlmost = evo.phase === 'charging' && evo.almostReady;
                  const tier = isActive && isPermanent
                    ? Math.max(1, evo.ascensionTier ?? (evo.triggersThisFight > 0 ? evo.triggersThisFight : 1))
                    : 0;
                  const ocProg = isActive && isPermanent ? Math.max(0, evo.overchargeProgress ?? 0) : 0;
                  const ocTarget = isActive && isPermanent ? Math.max(1, evo.overchargeTarget ?? evo.target) : 1;
                  const secs = Math.max(0, Math.ceil(evo.activeRemainingMs / 1000));
                  const cdLeft = Math.max(1, Math.ceil(evo.cooldownRemainingMs / 1000));
                  const pct = isActive
                    ? isPermanent
                      ? Math.round((ocProg / ocTarget) * 100)
                      : isOneShot
                        ? 100
                        : Math.round((evo.activeRemainingMs / Math.max(1, evo.activeDurationMs)) * 100)
                    : isCooldown
                      ? Math.round((evo.cooldownRemainingMs / Math.max(1, EVOLUTION_CHASSIS.defaultCooldownMs)) * 100)
                      : Math.round((evo.progress / Math.max(1, evo.target)) * 100);
                  const statusLabel = isActive
                    ? isPermanent
                      ? `ACTIVE · Tier ${tier}`
                      : isOneShot
                        ? 'ONE-SHOT ARMED'
                        : `ACTIVE · ${secs}s`
                    : isCooldown
                      ? `COOLDOWN · ${cdLeft}s`
                      : isAlmost
                        ? `ALMOST · ${evo.progress}/${evo.target}`
                        : `${evo.progress}/${evo.target}`;
                  return (
                    <View
                      key={evo.evolutionId}
                      testID={`inspector-evo-${evo.weaponId}`}
                      style={[st.passiveCard, isActive && st.passiveFocus, isAlmost && st.evoAlmostCard]}
                    >
                      <View style={st.rowCenter}>
                        {weapon && <WeaponAvatar weapon={weapon} size={22} interactive={false} />}
                        <Icon name={evo.icon} size={16} color={isActive ? TONE.evoReady : TONE.combo} />
                        <Text style={[st.cardTitle, { fontSize: scaleText(14, textScale) }]} numberOfLines={1}>
                          {evo.evolutionName}
                        </Text>
                        <Text
                          style={[
                            st.evoStatusTag,
                            isActive && st.evoStatusActive,
                            isAlmost && st.evoStatusAlmost,
                            isCooldown && st.evoStatusCooldown,
                          ]}
                        >
                          {statusLabel}
                        </Text>
                      </View>
                      <Text style={metaStyle}>
                        {weapon ? `${weapon.name} · ` : ''}
                        {isActive && isPermanent
                          ? `Next boost (Tier ${tier + 1}): ${evo.conditionFull} (${ocProg}/${ocTarget})`
                          : evo.conditionFull}
                      </Text>
                      <View style={st.evoTrack}>
                        <View
                          style={[
                            st.evoTrackFill,
                            {
                              width: `${Math.max(0, Math.min(100, pct))}%`,
                              backgroundColor: isActive
                                ? isPermanent && evo.almostReady
                                  ? '#D97706'
                                  : isPermanent
                                    ? '#7C3AED'
                                    : TONE.evoReady
                                : isCooldown
                                  ? '#6B7280'
                                  : isAlmost
                                    ? '#D97706'
                                    : '#7C3AED',
                            },
                          ]}
                        />
                      </View>
                      <EvoRichText
                        text={evo.effectText}
                        evoCounter={run.evoCounter ?? 0}
                        evoScaling={evo.evoScaling}
                        fighter={run.fighter}
                        style={cardTextStyle}
                      />
                      {isActive && isPermanent ? (
                        <Text style={metaStyle}>
                          Permanent · Stays active all fight{tier > 1 ? ` · Boosted ${tier - 1}×` : ''}
                        </Text>
                      ) : evo.triggersThisFight > 0 ? (
                        <Text style={metaStyle}>Awakened {evo.triggersThisFight}× this fight</Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            )}
            <Text style={noteStyle}>
              {`Permanent Evolutions stay active all fight and power up again each time you re-trigger them. One-Shot finishers unleash once and recharge after a ${cdSec}s cooldown.`}
            </Text>
          </>
        );
      }

      case 'score': {
        const primed = computePrimedEquation(run);
        const lastSetCards = (() => {
          if (!run.lastSetIgnition) return undefined;
          for (let i = run.log.length - 1; i >= 0; i--) {
            const entry = run.log[i];
            if (entry.kind === 'set' && entry.cards && entry.cards.length > 0) {
              return entry.cards;
            }
          }
          return undefined;
        })();
        const liveEvolutionsByWeapon = new Map<string, EvolutionLiveStateVM>();
        for (const evo of buildAllLiveEvolutions(run.weaponEvolutions ?? [], { colorblind })) {
          liveEvolutionsByWeapon.set(evo.weaponId, evo);
        }
        const breakdownContext: MatchBreakdownContext = {
          heldWeapons: run.weapons,
          weaponBuilds: run.weaponBuilds,
          growth: run.growth,
          liveEvolutionsByWeapon,
          equippedEvolutions: run.equippedEvolutions,
          unlockedEvolutionIds: run.unlockedWeaponEvolutions,
          allEvolutionsUnlocked: false,
          evolutionUnlockContext: isSpire ? 'summit' : 'adventure',
          mode: 'live',
          scopeKey: run.lastSetIgnition?.id ?? run.matches,
        };
        const primedRows: BreakdownRowItem[] = primed.items.map((item, i) => ({
          key: `primed-${i}-${item.sourceRef ?? item.label}`,
          label: item.label,
          rawLabel: item.rawLabel,
          value: item.value,
          kind: item.kind,
          note: item.note,
          sourceRef: item.sourceRef,
          explain: item.explain,
        }));
        return (
          <>
            <View style={st.headerRow}>
              <View style={[st.iconBadge, { backgroundColor: COLORS.actionYellow }]}>
                <Icon name="lorc/power-lightning" size={24} color={INK} />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Eyebrow text="Damage Math" color={COLORS.actionYellow} />
                <Text style={titleStyle}>Damage Breakdown</Text>
                <Text style={metaStyle}>Base × Multiplier (+ Bonus hits) = Damage</Text>
              </View>
            </View>

            {run.lastSetIgnition && (
              <MatchBreakdownReceipt
                testID="hud-score-last-receipt"
                title="LAST MATCH RECEIPT"
                ignition={run.lastSetIgnition}
                cards={lastSetCards}
                compactCards
                context={breakdownContext}
                cardTestIdPrefix="hud-score-card"
                rowTestIdPrefix="hud-score-last"
              />
            )}

            <View style={{ gap: 6 }} testID="hud-score-primed-section">
              <View style={st.primedHeadRow}>
                <Text style={st.section} numberOfLines={1}>NEXT MATCH PRIMED</Text>
                <Text style={st.primedHint} numberOfLines={1}>tap any item for details</Text>
              </View>
              <MatchEquationBar
                base={primed.base}
                mult={primed.mult}
                total={primed.total}
                testID="hud-score-primed-equation"
              />
              <MatchBreakdownRowList
                items={primedRows}
                context={breakdownContext}
                scopeLabel="NEXT MATCH"
                rowTestIdPrefix="hud-score-primed"
              />
            </View>

            <Text style={noteStyle} testID="hud-score-footer-note">
              {hasBonusCardsUnlocked && hasEvoUnlocked
                ? 'Match Holo cards (+4 base, ×1.2), stack Card & Board Slot Power, and awaken Weapon Evolutions to multiply every Match!'
                : hasEvoUnlocked
                  ? 'Equip weapons, chain bonuses, and awaken Weapon Evolutions to multiply every Match!'
                  : 'Base damage × Multiplier = Hit! Equip weapons and chain bonuses to grow both on every Match.'}
            </Text>
          </>
        );
      }

      case 'buff': {
        if (target.which === 'purity') {
          return (
            <>
              <Eyebrow text="Escalating Purity" color="#CCFBF1" />
              <Text style={titleStyle}>Purity Chain (×{Math.max(1, run.purityChain)})</Text>
              <Text style={bodyStyle}>Make consecutive Matches with rising numbers of different traits (1 → 2 → 3+ different) for bonus damage and coins. A mistake or lower variety resets the chain.</Text>
            </>
          );
        }
        if (target.which === 'graces') {
          return (
            <>
              <View style={st.headerRow}>
                <View style={st.iconBadge}><Icon name="lorc/clover" size={26} color={COLORS.tealSurface} /></View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Eyebrow text="Near-Miss Protection" color="#CCFBF1" />
                  <Text style={titleStyle}>Graces ({run.stats.graces} left)</Text>
                </View>
              </View>
              <Text style={bodyStyle}>Off by 1 trait (shape, color, or number)? A Grace forgives a 1-trait near-miss, spares your heart, and refreshes those 3 cards (no Match damage unless a Grace weapon strikes back).</Text>
              <Text style={noteStyle}>Distinct from Overshield, which blocks ANY 1 heart loss (wrong match mistakes, traps, bombs, thorns, or foe strikes).</Text>
            </>
          );
        }
        if (target.which === 'shields') {
          const totalShields = (run.shields ?? 0) + (run.waveShields ?? 0);
          const breakdown: string[] = [];
          if ((run.waveShields ?? 0) > 0) breakdown.push(`${run.waveShields} this wave`);
          if ((run.shields ?? 0) > 0) breakdown.push(`${run.shields} persistent`);
          const blockedSources: string[] = ['wrong matches'];
          if (hasHazardsUnlocked) blockedSources.push('traps, bombs, or thorns');
          if (hasParryUnlocked) blockedSources.push('unparried foe strikes');
          const shieldDesc =
            blockedSources.length === 1
              ? 'Each Overshield blocks 1 heart loss from a wrong match without triggering mistake penalties.'
              : `Each Overshield blocks ANY 1 heart loss — ${blockedSources.join(', ')} — without triggering mistake penalties.`;
          return (
            <>
              <View style={st.headerRow}>
                <View style={[st.iconBadge, { backgroundColor: '#DBEAFE' }]}>
                  <Icon name="lorc/checked-shield" size={26} color="#1D4ED8" />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Eyebrow text="Heart Protection" color="#DBEAFE" />
                  <Text style={titleStyle}>Overshield ({totalShields})</Text>
                  {breakdown.length > 0 && <Text style={metaStyle}>{breakdown.join(' · ')}</Text>}
                </View>
              </View>
              <Text style={bodyStyle} testID="hud-shields-desc">
                {shieldDesc}
              </Text>
              {hasGracesUnlocked && (
                <Text style={noteStyle}>
                  Distinct from Graces, which forgive a 1-trait near-miss and cycle those 3 cards.
                </Text>
              )}
            </>
          );
        }
        if (target.which === 'double') {
          return (
            <>
              <Eyebrow text="Amplified" />
              <Text style={titleStyle}>Next Trigger ×2</Text>
              <Text style={bodyStyle}>Your next weapon trigger (blast, laser, heal, Echo Match, coin, time...) fires twice in a row!</Text>
            </>
          );
        }
        if (target.which === 'charged') {
          return (
            <>
              <Eyebrow text="Match Multiplier" color="#FFE8CC" />
              <Text style={titleStyle}>Next Match ×{run.nextSetMultiplier}</Text>
              <Text style={bodyStyle}>Your next Match deals ×{run.nextSetMultiplier} damage! Stacks with Rainbow Matches and Shading Surges.</Text>
            </>
          );
        }
        return (
          <>
            <Eyebrow text="Clarity" color="#CCFBF1" />
            <Text style={titleStyle}>Simplified Board</Text>
            <Text style={bodyStyle}>Every new card arrives sharing the same trait value while active, making Matches effortless to spot.</Text>
          </>
        );
      }
    }
  };

  return (
    <MotionModal visible={Boolean(target)} interactive={Boolean(target)} transparent onRequestClose={onClose}>
      <View
        style={[
          st.overlay,
          {
            paddingTop: Math.max(12, insets.top + 8),
            paddingBottom: Math.max(12, insets.bottom + 8),
            paddingLeft: Math.max(12, insets.left + 8),
            paddingRight: Math.max(12, insets.right + 8),
          },
        ]}
        testID="hud-inspector-modal"
      >
        <TouchableOpacity
          testID="hud-inspector-backdrop"
          style={StyleSheet.absoluteFill}
          activeOpacity={1}
          onPress={onClose}
          accessibilityLabel="Close details"
        />
        <PopIn origin={popOrigin} style={[st.panelWrap, { maxHeight: modalMaxH }]}>
          <CorrugatedFrame
            innerTone="cream"
            stitched
            showStackedPages={false}
            framePadding={7}
            corrugatedDepth={6}
            style={st.frameOuter}
            innerStyle={[st.panel, { maxHeight: modalMaxH - 16 }]}
          >
            <PaperTextureLayer tone="cream" opacity={0.4} />
            <ScrollView style={st.scroll} contentContainerStyle={st.scrollContent} bounces={false} showsVerticalScrollIndicator={false}>
              {renderBody()}
            </ScrollView>
            {showGuardTip && (
              <View style={st.guardTip} testID="hud-inspect-guard-tip">
                <Icon name="lorc/light-bulb" size={14} color="#92400E" />
                <Text style={st.guardTipText}>Tip: Hold any chip or tap ? on the Score bar to inspect mid-Match.</Text>
              </View>
            )}
            <StitchedButton
              testID="hud-inspector-close"
              variant="gold"
              size="md"
              fullWidth
              label="Back to the fight"
              onPress={onClose}
            />
          </CorrugatedFrame>
        </PopIn>
      </View>
    </MotionModal>
  );
};

const HudInspector: React.FC<Props> = memo(
  function HudInspector(props) {
    if (!props.target) return null;
    return <HudInspectorBody {...props} target={props.target} />;
  },
  (prev, next) => {
    if (!prev.target && !next.target) return true;
    return (
      prev.target === next.target &&
      prev.run === next.run &&
      prev.shownHp === next.shownHp &&
      prev.challenge === next.challenge &&
      prev.secondaryChallenge === next.secondaryChallenge &&
      prev.save === next.save &&
      prev.knownEvolutions === next.knownEvolutions &&
      prev.showGuardTip === next.showGuardTip &&
      prev.onClose === next.onClose
    );
  }
);

const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(34, 24, 16, 0.62)', alignItems: 'center', justifyContent: 'center', padding: 12 },
  panelWrap: { width: '100%', maxWidth: 424, flexShrink: 1 },
  frameOuter: { width: '100%' },
  panel: { width: '100%', padding: PANEL_PADDING, gap: 12 },
  scroll: { flexShrink: 1, minHeight: 0, zIndex: 2 },
  scrollContent: { gap: 10 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowCenter: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBadge: { width: 46, height: 46, borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, backgroundColor: PAPER.creamDeep, alignItems: 'center', justifyContent: 'center' },
  title: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: INK },
  meta: { flexShrink: 1, fontSize: 12, fontWeight: '700', color: INK, opacity: 0.75 },
  section: { flexShrink: 1, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, color: INK, opacity: 0.7 },
  body: { fontSize: 14, lineHeight: 20, color: INK },
  bold: { fontWeight: '900' },
  note: { fontSize: 12, lineHeight: 17, color: INK, opacity: 0.75, fontStyle: 'italic', paddingRight: 6 },
  cardWarn: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFE9E7', borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderColor: INK, padding: 10 },
  cardHazard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFF3E0', borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderColor: TONE.tradeoff, padding: 10 },
  cardTitle: { flex: 1, flexShrink: 1, fontSize: 14, fontWeight: '900', color: INK },
  cardText: { flex: 1, flexShrink: 1, fontSize: 13, lineHeight: 18, color: INK },
  tag: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: INK, opacity: 0.65 },
  passiveCard: { gap: 4, backgroundColor: COLORS.paperBeige, borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderColor: TONE.spentEdge, padding: 10 },
  passiveFocus: { gap: 4, backgroundColor: '#FFFBEB', borderRadius: INNER_CARD_RADIUS, borderWidth: 2, borderColor: INK, padding: 10 },
  evoAlmostCard: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  evoStatusTag: {
    fontSize: 11,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: INNER_CHIP_RADIUS,
    backgroundColor: '#EDE9FE',
    color: '#4C1D95',
    overflow: 'hidden',
  },
  evoStatusActive: { backgroundColor: COLORS.actionYellow, color: INK },
  evoStatusAlmost: { backgroundColor: '#D97706', color: '#FFFFFF' },
  evoStatusCooldown: { backgroundColor: '#E5E7EB', color: '#4B5563' },
  evoTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(18, 18, 18, 0.12)',
    overflow: 'hidden',
  },
  evoTrackFill: {
    height: '100%',
    borderRadius: 3,
  },
  goalRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: COLORS.paperBeige, borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderColor: TONE.spentEdge, padding: 8 },
  goalMet: { backgroundColor: '#D4F4EE', borderColor: COLORS.tealSurface },
  goalMissed: { backgroundColor: '#FFF1F0', borderColor: COLORS.redSurface },
  goalStars: { width: 38, fontSize: 12, fontWeight: '900', color: '#B45309', fontVariant: ['tabular-nums'] },
  goalObjPill: {
    width: 38,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: '#D6EFE7',
    borderWidth: 1,
    borderColor: PAPER.teal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalObjPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9,
    fontWeight: '900',
    color: PAPER.tealDark,
    letterSpacing: 0.4,
  },
  primedHeadRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 6, minWidth: 0 },
  primedHint: { flexShrink: 1, fontSize: 10.5, fontWeight: '700', color: INK, opacity: 0.62 },
  guardTip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF3C7', borderRadius: INNER_CARD_RADIUS, borderWidth: 1.5, borderColor: '#D97706', paddingHorizontal: 10, paddingVertical: 6 },
  guardTipText: { flex: 1, flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#92400E' },
});

export default HudInspector;
