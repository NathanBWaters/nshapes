/**
 * Starfall Summit 2P Co-Op — Twin-Critter Ally Stage Companion & Status HUD.
 *
 * Stands beside the local hero on the battle stage with a secondary animated
 * `FighterAvatar`, live hearts, combo badge, connection indicator, quick-gift
 * action when charged, and a pulsing "RESCUE! X/3" banner when the partner is
 * trapped in the Golden Cage.
 *
 * Guardrails:
 * - Only registered `IconName` keys from `src/components/Icon.tsx`.
 * - Infinite Reanimated pulse gated strictly on `useAppActive() && !reducedMotion && effects`
 *   with `cancelAnimation(...)` cleanup, animating GPU-only `transform`/`opacity`.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CharacterName } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { EASE, MS } from '@/utils/motion';
import { parseCoopLoadout, type CoopWardrobeWirePayload } from '@/rig/wardrobeStore';
import { Anchor, useAnchorsContext } from '../fx/anchors';
import type { CoopAllyStatus, CoopCombatGiftKind } from '../types';
import { Heart, INK } from './ui';

export interface CoopAllyHudProps {
  allyFighter: CharacterName;
  allyName: string;
  allyHearts: number;
  allyMaxHearts: number;
  allyCaged: boolean;
  allyMovesExhausted?: boolean;
  allyRescueProgress?: number;
  allyRescueNeeded?: number;
  allyConnected: boolean;
  allyCombo: number;
  /** Optional synced cosmetic IDs worn by the remote co-op ally */
  allyWardrobe?: CoopWardrobeWirePayload | null;
  /** Full list of 1–7 remote co-op allies for 2P–8P Co-Op fights */
  allies?: readonly CoopAllyStatus[];
  /** Live reaction pulse triggered on ally hit / cross-parry / rescue / emote */
  allyReaction?: FighterAvatarReactionEvent | null;
  /** Optional playerId of the ally who triggered `allyReaction` in 3P–8P squads */
  allyReactionPlayerId?: string | null;
  /** Size (px) of the local hero's avatar so the ally scales proportionally beside them */
  heroSize: number;
  /** Compact mobile portrait stage */
  compact?: boolean;
  /** Adventure Effects switch */
  effects?: boolean;
  /** True when the fight is won or lost */
  ended?: boolean;
  /** Quick-gift charge progress (0..giftChargeMax) */
  giftCharge?: number;
  giftChargeMax?: number;
  /** Emit quick-gift action (`wild_card` | `heal` | `cleanse`) */
  onSendGift?: (gift: CoopCombatGiftKind, targetPlayerId?: string) => void;
  /** Disable gift buttons when local player is caged, paused, or fight ended */
  giftsDisabled?: boolean;
}

const CoopAllyHud: React.FC<CoopAllyHudProps> = ({
  allyFighter,
  allyName,
  allyHearts,
  allyMaxHearts,
  allyCaged,
  allyMovesExhausted = false,
  allyConnected,
  allyCombo,
  allyWardrobe = null,
  allies,
  allyReaction = null,
  allyReactionPlayerId = null,
  heroSize,
  compact = false,
  effects = true,
  ended = false,
  giftCharge = 0,
  giftChargeMax = 3,
  onSendGift,
  giftsDisabled = false,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const anchors = useAnchorsContext();

  const isSquad = Boolean(allies && allies.length > 1);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);

  const eligibleSquadAllies = useMemo(() => {
    if (!allies || allies.length === 0) return [];
    return allies.filter(a => !a.caged && a.connected);
  }, [allies]);

  const defaultTarget = useMemo(() => {
    if (eligibleSquadAllies.length === 0) return null;
    return [...eligibleSquadAllies].sort(
      (a, b) => a.hearts / Math.max(1, a.maxHearts) - b.hearts / Math.max(1, b.maxHearts)
    )[0];
  }, [eligibleSquadAllies]);

  const selectedAlly = useMemo(() => {
    if (eligibleSquadAllies.length === 0) return null;
    return eligibleSquadAllies.find(a => a.playerId === selectedTargetId) ?? defaultTarget;
  }, [eligibleSquadAllies, selectedTargetId, defaultTarget]);

  const anyCaged = isSquad ? Boolean(allies?.some(a => a.caged)) : allyCaged;
  const squadGiftTargetId = selectedAlly?.playerId;
  const isFourPlayer = Boolean(allies && allies.length >= 3);
  const isLargeSquad = Boolean(allies && allies.length >= 4);

  const allySize = Math.max(24, Math.round(heroSize * (compact ? 0.72 : 0.8)));
  const squadAvatarSize = isLargeSquad
    ? Math.max(15, Math.round(heroSize * (compact ? 0.34 : 0.42)))
    : Math.max(
        18,
        Math.round(heroSize * (isFourPlayer ? (compact ? 0.44 : 0.54) : compact ? 0.52 : 0.6))
      );
  const safeMaxHearts = Math.max(1, allyMaxHearts);
  const safeHearts = Math.max(0, Math.min(safeMaxHearts, allyHearts));
  const safeGiftMax = Math.max(1, giftChargeMax);
  const safeGiftCharge = Math.max(0, Math.min(safeGiftMax, giftCharge));
  const activeTargetConnected = isSquad
    ? Boolean(selectedAlly)
    : allyConnected && !allyCaged;
  const anyAllyConnected = isSquad ? Boolean(allies?.some(a => a.connected)) : allyConnected;
  const giftReady =
    Boolean(onSendGift) &&
    !giftsDisabled &&
    !ended &&
    activeTargetConnected &&
    safeGiftCharge >= safeGiftMax;
  const targetHearts = isSquad ? (selectedAlly?.hearts ?? safeHearts) : safeHearts;
  const targetMaxHearts = isSquad ? (selectedAlly?.maxHearts ?? safeMaxHearts) : safeMaxHearts;
  const targetCaged = isSquad ? Boolean(selectedAlly?.caged) : allyCaged;
  const allyNeedsHeal = !targetCaged && targetHearts < targetMaxHearts;
  const primaryGift: CoopCombatGiftKind = allyNeedsHeal && targetHearts <= 1 ? 'heal' : 'wild_card';

  const rescuePulse = useSharedValue(1);
  const shouldPulseRescue = anyCaged && !ended && appActive && effects && !reducedMotion;

  useEffect(() => {
    cancelAnimation(rescuePulse);
    if (!shouldPulseRescue) {
      rescuePulse.value = 1;
      return;
    }
    rescuePulse.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: MS.move, easing: EASE.drift }),
        withTiming(0.98, { duration: MS.move, easing: EASE.drift })
      ),
      -1,
      true
    );
    return () => cancelAnimation(rescuePulse);
  }, [shouldPulseRescue, rescuePulse]);

  const rescueAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: rescuePulse.value }],
  }));

  const allyMood = ended
    ? 'idle'
    : allyCaged
      ? 'defeat'
      : allyCombo >= 3
        ? 'streak'
        : safeHearts <= 1
          ? 'urgent'
          : 'idle';

  if (isSquad && allies) {
    const shortTarget = (selectedAlly?.name ?? allyName).split(' ')[0];
    const visibleAllies = allies.slice(0, COOP_MAX_PLAYERS - 1);
    const splitAt = isLargeSquad ? Math.ceil(visibleAllies.length / 2) : visibleAllies.length;
    const allyRows = isLargeSquad
      ? [
          visibleAllies.slice(0, splitAt).map((a, i) => ({ a, idx: i })),
          visibleAllies.slice(splitAt).map((a, i) => ({ a, idx: splitAt + i })),
        ]
      : [visibleAllies.map((a, i) => ({ a, idx: i }))];

    return (
      <View
        testID="coop-ally-hud"
        style={[st.squadWrap, !anyAllyConnected && st.wrapOffline]}
        accessibilityLabel={`${allies.length} party allies`}
      >
        <View style={isLargeSquad ? st.squadGrid : undefined}>
          {allyRows.map((row, rowIdx) => (
            <View
              key={`squad-row-${rowIdx}`}
              style={[st.squadRow, (isFourPlayer || isLargeSquad) && st.squadRowTight]}
            >
              {row.map(({ a, idx }) => {
                const aMax = Math.max(1, a.maxHearts);
                const aHearts = Math.max(0, Math.min(aMax, a.hearts));
                const aMood = ended
                  ? 'idle'
                  : a.caged
                    ? 'defeat'
                    : a.combo >= 3
                      ? 'streak'
                      : aHearts <= 1
                        ? 'urgent'
                        : 'idle';
                const isSelected = squadGiftTargetId === a.playerId;
                const memberReaction =
                  allyReaction && (allyReactionPlayerId ? allyReactionPlayerId === a.playerId : idx === 0)
                    ? allyReaction
                    : null;
                const isEligibleTarget = a.connected && !a.caged;
                return (
                  <TouchableOpacity
                    key={a.playerId}
                    testID={`coop-ally-card-${a.playerId}`}
                    activeOpacity={isEligibleTarget ? 0.8 : 1}
                    disabled={!isEligibleTarget}
                    onPress={() => isEligibleTarget && setSelectedTargetId(a.playerId)}
                    style={[
                      st.squadMember,
                      isSelected && giftReady && st.squadMemberSelected,
                      !a.connected && st.wrapOffline,
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !isEligibleTarget, selected: isSelected }}
                    accessibilityLabel={`${a.name}, ${a.caged ? 'knocked out, win fight to revive at 1 heart' : `${aHearts} of ${aMax} hearts`}`}
                  >
                    <Anchor name={`ally:${a.playerId}`} quiet>
                    <View
                      ref={idx === 0 ? anchors?.ref('ally') : undefined}
                      collapsable={false}
                      style={st.avatarWrap}
                    >
                      <FighterAvatar
                        testID={idx === 0 ? 'coop-ally-avatar' : `coop-ally-avatar-${idx}`}
                        character={a.fighter}
                        size={squadAvatarSize}
                        health={a.caged ? 0 : aHearts}
                        maxHealth={aMax}
                        mood={aMood}
                        reaction={memberReaction}
                        loadoutOverride={parseCoopLoadout(a.wardrobe ?? null)}
                        animate={appActive && !ended}
                        lightweight
                        quiet={!effects}
                      />
                      {a.caged && (
                        <View
                          testID={idx === 0 ? 'coop-ally-cage-icon' : `coop-ally-cage-icon-${idx}`}
                          pointerEvents="none"
                          style={st.cageOverlayBadge}
                        >
                          <Icon
                            name="delapouite/bird-cage"
                            size={Math.max(10, Math.round(squadAvatarSize * 0.42))}
                            color="#92400E"
                          />
                        </View>
                      )}
                      {a.combo > 1 && !a.caged && (
                        <View
                          testID={idx === 0 ? 'coop-ally-combo' : `coop-ally-combo-${idx}`}
                          pointerEvents="none"
                          style={st.comboBadge}
                        >
                          <Text style={st.comboBadgeText}>×{a.combo}</Text>
                        </View>
                      )}
                    </View>
                    </Anchor>
                    {a.caged ? (
                      <Animated.View
                        testID={idx === 0 ? 'coop-ally-rescue-badge' : `coop-ally-rescue-badge-${idx}`}
                        style={[st.rescuePill, st.squadRescuePill, rescueAnimStyle]}
                      >
                        <Text style={[st.rescueText, isLargeSquad && st.squadRescueTextTight]} numberOfLines={1}>
                          {isLargeSquad ? 'KO' : 'KO · 0♥'}
                        </Text>
                      </Animated.View>
                    ) : a.movesExhausted ? (
                      <View
                        testID={idx === 0 ? 'coop-ally-moves-done-badge' : `coop-ally-moves-done-badge-${idx}`}
                        style={[st.movesDonePill, st.squadRescuePill]}
                      >
                        <Text style={[st.movesDoneText, isLargeSquad && st.squadRescueTextTight]} numberOfLines={1}>
                          {isLargeSquad ? '0M' : '0 moves'}
                        </Text>
                      </View>
                    ) : (
                      <View
                        testID={idx === 0 ? 'coop-ally-hearts' : `coop-ally-hearts-${idx}`}
                        style={[
                          st.chipRow,
                          st.chipRowCompact,
                          (isFourPlayer || isLargeSquad) && st.chipRowFourP,
                          isLargeSquad && st.chipRowLargeSquad,
                        ]}
                      >
                        <View
                          testID={idx === 0 ? 'coop-ally-connection' : `coop-ally-connection-${idx}`}
                          style={[
                            st.connDot,
                            isLargeSquad && st.connDotSmall,
                            a.connected ? st.connOnline : st.connOffline,
                          ]}
                        />
                        <Heart size={isLargeSquad ? 6.5 : isFourPlayer ? 7.5 : 8.5} filled={aHearts > 0} />
                        <Text
                          style={[
                            st.squadHeartText,
                            isFourPlayer && st.squadHeartTextTight,
                            isLargeSquad && st.squadHeartTextLargeSquad,
                          ]}
                        >
                          {aHearts}/{aMax}
                        </Text>
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}
        </View>

        {giftReady ? (
          <View style={st.giftRow}>
            <TouchableOpacity
              testID="coop-send-gift-btn"
              style={st.giftBtn}
              onPress={() => onSendGift?.(primaryGift, squadGiftTargetId)}
              activeOpacity={0.78}
              hitSlop={{ top: 6, bottom: 4, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={
                primaryGift === 'heal'
                  ? `Send Heal gift to ${shortTarget}`
                  : `Send Wild Card gift to ${shortTarget}`
              }
            >
              <Icon
                name={primaryGift === 'heal' ? 'lorc/shining-heart' : 'delapouite/card-joker'}
                size={10}
                color={primaryGift === 'heal' ? '#BE123C' : '#4C1D95'}
                noShadow
              />
              <Text style={st.giftBtnText} numberOfLines={1}>
                {primaryGift === 'heal' ? `♥→${shortTarget}` : `Wild→${shortTarget}`}
              </Text>
            </TouchableOpacity>
            {allyNeedsHeal && primaryGift !== 'heal' && (
              <TouchableOpacity
                testID="coop-send-heal-btn"
                style={[st.giftBtn, st.giftHealBtn]}
                onPress={() => onSendGift?.('heal', squadGiftTargetId)}
                activeOpacity={0.78}
                hitSlop={{ top: 6, bottom: 4, left: 4, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel={`Send Heal gift to ${shortTarget}`}
              >
                <Text style={st.giftBtnText}>+1♥</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : !compact && onSendGift && !ended ? (
          <View testID="coop-gift-charge" style={st.chargePill}>
            <Icon name="delapouite/present" size={9} color="#6D28D9" noShadow />
            <Text style={st.chargeText}>
              Gift {safeGiftCharge}/{safeGiftMax}
            </Text>
          </View>
        ) : null}
      </View>
    );
  }

  const singleAllyPlayerId = allies?.[0]?.playerId;
  const singleAvatarContent = (
    <View style={st.avatarWrap}>
      <FighterAvatar
        testID="coop-ally-avatar"
        character={allyFighter}
        size={allySize}
        health={allyCaged ? 0 : safeHearts}
        maxHealth={safeMaxHearts}
        mood={allyMood}
        reaction={allyReaction}
        loadoutOverride={parseCoopLoadout(allyWardrobe)}
        animate={appActive && !ended}
        lightweight={compact}
        quiet={!effects}
      />
      {allyCaged && (
        <View testID="coop-ally-cage-icon" pointerEvents="none" style={st.cageOverlayBadge}>
          <Icon name="delapouite/bird-cage" size={Math.max(14, Math.round(allySize * 0.44))} color="#92400E" />
        </View>
      )}
      {allyCombo > 1 && !allyCaged && (
        <View testID="coop-ally-combo" pointerEvents="none" style={st.comboBadge}>
          <Text style={st.comboBadgeText}>×{allyCombo}</Text>
        </View>
      )}
    </View>
  );

  return (
    <View
      testID="coop-ally-hud"
      style={[st.wrap, compact && st.wrapCompact, !allyConnected && st.wrapOffline]}
      accessibilityLabel={`Partner ${allyName}, ${allyCaged ? 'knocked out, win fight to revive at 1 heart' : `${safeHearts} of ${safeMaxHearts} hearts`}`}
    >
      <Anchor name="ally" quiet>
        {singleAllyPlayerId ? (
          <Anchor name={`ally:${singleAllyPlayerId}`} quiet>
            {singleAvatarContent}
          </Anchor>
        ) : (
          singleAvatarContent
        )}
      </Anchor>

      <View style={[st.infoCol, compact && st.infoColCompact]}>
        {!(compact && (allyCaged || giftReady)) && (
          <View style={[st.chipRow, compact && st.chipRowCompact]}>
            <View
              testID="coop-ally-connection"
              style={[st.connDot, allyConnected ? st.connOnline : st.connOffline]}
            />
            {!compact && (
              <Text style={st.nameText} numberOfLines={1}>
                {allyName}
              </Text>
            )}
            <View testID="coop-ally-hearts" style={st.heartPill}>
              <Heart size={compact ? 9 : 10} filled={safeHearts > 0 && !allyCaged} />
              <Text style={st.heartText}>
                {safeHearts}/{safeMaxHearts}
              </Text>
            </View>
          </View>
        )}

        {allyCaged ? (
          <Animated.View testID="coop-ally-rescue-badge" style={[st.rescuePill, rescueAnimStyle]}>
            <Icon name="delapouite/bird-cage" size={11} color="#78350F" noShadow />
            <Text style={st.rescueText} numberOfLines={1}>
              {compact ? 'KO · 0♥' : 'KO · Win to revive!'}
            </Text>
          </Animated.View>
        ) : allyMovesExhausted ? (
          <View testID="coop-ally-moves-done-badge" style={st.movesDonePill}>
            <Icon name="delapouite/party-popper" size={10} color={PAPER.tealDark} noShadow />
            <Text style={st.movesDoneText} numberOfLines={1}>
              {compact ? '0 moves' : '0 moves · Cheering!'}
            </Text>
          </View>
        ) : giftReady ? (
          <View style={st.giftRow}>
            <TouchableOpacity
              testID="coop-send-gift-btn"
              style={st.giftBtn}
              onPress={() => onSendGift?.(primaryGift)}
              activeOpacity={0.78}
              hitSlop={{ top: 8, bottom: 4, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={primaryGift === 'heal' ? `Send Heal gift to ${allyName}` : `Send Wild Card gift to ${allyName}`}
            >
              <Icon
                name={primaryGift === 'heal' ? 'lorc/shining-heart' : 'delapouite/card-joker'}
                size={11}
                color={primaryGift === 'heal' ? '#BE123C' : '#4C1D95'}
                noShadow
              />
              <Text style={st.giftBtnText} numberOfLines={1}>
                {primaryGift === 'heal' ? 'Send ♥' : 'Send Wild'}
              </Text>
            </TouchableOpacity>
            {!compact && allyNeedsHeal && primaryGift !== 'heal' && (
              <TouchableOpacity
                testID="coop-send-heal-btn"
                style={[st.giftBtn, st.giftHealBtn]}
                onPress={() => onSendGift?.('heal')}
                activeOpacity={0.78}
                hitSlop={{ top: 8, bottom: 4, left: 4, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel={`Send Heal gift to ${allyName}`}
              >
                <Icon name="lorc/shining-heart" size={11} color="#BE123C" noShadow />
                <Text style={st.giftBtnText}>+1♥</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : !compact && onSendGift && !ended ? (
          <View
            testID="coop-gift-charge"
            style={st.chargePill}
            accessibilityLabel={`Partner gift charge ${safeGiftCharge} of ${safeGiftMax} Matches. Make ${safeGiftMax} Matches to send ${allyName} a Wild Card or +1 Heart.`}
          >
            <Icon name="delapouite/present" size={10} color="#6D28D9" noShadow />
            <Text style={st.chargeText}>
              Gift {safeGiftCharge}/{safeGiftMax}
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    paddingLeft: 2,
    flexShrink: 1,
    minWidth: 0,
  },
  wrapCompact: {
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 1,
    paddingLeft: 2,
  },
  wrapOffline: {
    opacity: 0.65,
  },
  squadWrap: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
    paddingLeft: 2,
    flexShrink: 1,
    minWidth: 0,
  },
  squadGrid: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 2,
  },
  squadRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  squadRowTight: {
    gap: 2,
  },
  squadMember: {
    alignItems: 'center',
    gap: 1,
    borderRadius: 6,
    paddingHorizontal: 1,
  },
  squadMemberSelected: {
    backgroundColor: 'rgba(245, 184, 0, 0.24)',
  },
  squadHeartText: {
    fontSize: 8.5,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  squadHeartTextTight: {
    fontSize: 8,
  },
  squadHeartTextLargeSquad: {
    fontSize: 7.5,
  },
  squadRescuePill: {
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  squadRescueTextTight: {
    fontSize: 7.5,
  },
  avatarWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  cageOverlayBadge: {
    position: 'absolute',
    bottom: -1,
    right: -3,
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D97706',
    padding: 2,
  },
  comboBadge: {
    position: 'absolute',
    top: -3,
    right: -5,
    backgroundColor: COLORS.orangeSurface,
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: INK,
    paddingHorizontal: 4,
    paddingVertical: 0.5,
  },
  comboBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    fontVariant: ['tabular-nums'],
  },
  infoCol: {
    gap: 2,
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
    maxWidth: 132,
    minWidth: 0,
  },
  infoColCompact: {
    alignItems: 'center',
    maxWidth: 74,
    marginBottom: 0,
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.stickerWhite,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2,
    borderColor: '#D4C2A6',
    paddingHorizontal: 5.5,
    paddingVertical: 1,
    maxWidth: '100%',
    ...PAPER_SHADOW.sm,
  },
  chipRowCompact: {
    gap: 2.5,
    paddingHorizontal: 4,
    paddingVertical: 0.5,
  },
  chipRowFourP: {
    gap: 2,
    paddingHorizontal: 3,
  },
  chipRowLargeSquad: {
    gap: 1.5,
    paddingHorizontal: 2.5,
    paddingVertical: 0,
  },
  connDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    flexShrink: 0,
  },
  connDotSmall: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  connOnline: {
    backgroundColor: '#16A34A',
  },
  connOffline: {
    backgroundColor: '#D97706',
  },
  nameText: {
    fontSize: 10,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  heartPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    flexShrink: 0,
  },
  heartText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  movesDonePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#CCFBF1',
    borderRadius: 999,
    borderWidth: 1.4,
    borderColor: PAPER.teal,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  movesDoneText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: PAPER.tealDark,
    flexShrink: 1,
  },
  rescuePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.goldLight,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    ...PAPER_SHADOW.sm,
  },
  rescueText: {
    flexShrink: 1,
    fontSize: 9.5,
    fontWeight: '900',
    color: '#6C450B',
    letterSpacing: 0.2,
    fontVariant: ['tabular-nums'],
  },
  giftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  giftBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.gold,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6.5,
    paddingVertical: 2,
    ...PAPER_SHADOW.sm,
  },
  giftHealBtn: {
    backgroundColor: PAPER.roseBanner,
    borderColor: PAPER.crimson,
  },
  giftBtnText: {
    flexShrink: 1,
    fontSize: 9.5,
    fontWeight: '900',
    color: INK,
  },
  chargePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.lavenderBanner,
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: '#AE9ACC',
    paddingHorizontal: 5.5,
    paddingVertical: 1,
  },
  chargeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#5B21B6',
    fontVariant: ['tabular-nums'],
  },
});

export default CoopAllyHud;
