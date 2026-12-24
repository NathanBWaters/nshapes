/**
 * Co-op: your friends on the stage and how they are doing.
 */
import React,{ useEffect,useMemo,useState } from 'react';
import { StyleSheet,Text,View } from 'react-native';
import Animated,{ cancelAnimation,useAnimatedStyle,useSharedValue,withRepeat,withSequence,withTiming } from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { parseCoopLoadout,type CoopWardrobeWirePayload } from '@/rig/wardrobeStore';
import type { CharacterName } from '@/types';
import { COLORS,PAPER,PAPER_SHADOW } from '@/utils/colors';
import { EASE,IDLE_LOOP,MS } from '@/utils/motion';
import { Anchor,useAnchorsContext } from '@/fx/anchors';
import type { CoopAllyStatus,CoopCombatGiftKind } from '@/coop/types';
import type { BiomeId } from '@/utils/biomes';
import { ROW,TABULAR,coopAvatarMood,paperPill } from '@/components/hudShared';
import { Heart,INK,TactilePressable } from '@/components/ui';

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
  allyWardrobe?: CoopWardrobeWirePayload | null;
  allies?: readonly CoopAllyStatus[];
  allyReaction?: FighterAvatarReactionEvent | null;
  allyReactionPlayerId?: string | null;
  heroSize: number;
  biomeId?: BiomeId;
  compact?: boolean;
  effects?: boolean;
  ended?: boolean;
  giftCharge?: number;
  giftChargeMax?: number;
  onSendGift?: (gift: CoopCombatGiftKind, targetPlayerId?: string) => void;
  giftsDisabled?: boolean;
}

const AllyAvatarFrame: React.FC<{
  fighter: CharacterName; size: number; hearts: number; maxHearts: number; caged: boolean;
  combo: number; wardrobe: CoopWardrobeWirePayload | null; reaction: FighterAvatarReactionEvent | null;
  biomeId?: BiomeId;
  animate: boolean; lightweight: boolean; quiet: boolean; ended: boolean;
  avatarTestID: string; cageTestID: string; comboTestID: string; cageIconSize: number;
  containerRef?: React.Ref<View>;
}> = ({
  fighter, size, hearts, maxHearts, caged, combo, wardrobe, reaction, biomeId,
  animate, lightweight, quiet, ended, avatarTestID, cageTestID, comboTestID, cageIconSize, containerRef,
}) => (
  <View ref={containerRef} collapsable={containerRef ? false : undefined} style={st.avatarWrap}>
    <FighterAvatar
      testID={avatarTestID}
      character={fighter}
      size={size}
      health={caged ? 0 : hearts}
      maxHealth={maxHearts}
      mood={coopAvatarMood(ended, caged, combo, hearts)}
      reaction={reaction}
      biomeId={biomeId}
      restingFacing="right"
      cadence="storybook"
      loadoutOverride={parseCoopLoadout(wardrobe)}
      animate={animate}
      lightweight={lightweight}
      quiet={quiet}
    />
    {caged && (
      <View testID={cageTestID} pointerEvents="none" style={st.cageOverlayBadge}>
        <Icon name="delapouite/bird-cage" size={cageIconSize} color="#92400E" />
      </View>
    )}
    {combo > 1 && !caged && (
      <View testID={comboTestID} pointerEvents="none" style={st.comboBadge}>
        <Text style={st.comboBadgeText}>×{combo}</Text>
      </View>
    )}
  </View>
);

const AllyGiftControls: React.FC<{
  giftReady: boolean; primaryGift: CoopCombatGiftKind; allyNeedsHeal: boolean;
  compact: boolean; ended: boolean; isSquad: boolean; targetLabel: string;
  targetPlayerId?: string; safeGiftCharge: number; safeGiftMax: number;
  onSendGift?: (gift: CoopCombatGiftKind, targetPlayerId?: string) => void;
}> = ({
  giftReady, primaryGift, allyNeedsHeal, compact, ended, isSquad, targetLabel,
  targetPlayerId, safeGiftCharge, safeGiftMax, onSendGift,
}) => {
  if (giftReady) {
    const showSecondaryHeal = allyNeedsHeal && primaryGift !== 'heal' && (isSquad || !compact);
    const hitSlop = isSquad ? { top: 6, bottom: 4, left: 4, right: 4 } : { top: 8, bottom: 4, left: 6, right: 6 };
    const fireGift = (g: CoopCombatGiftKind) => (targetPlayerId !== undefined ? onSendGift?.(g, targetPlayerId) : onSendGift?.(g));
    return (
      <View style={st.giftRow}>
        <TactilePressable
          testID="coop-send-gift-btn" style={st.giftBtn} pressScale={0.96} translateY={1} hitSlop={hitSlop}
          onPress={() => fireGift(primaryGift)}
          accessibilityRole="button"
          accessibilityLabel={primaryGift === 'heal' ? `Send Heal gift to ${targetLabel}` : `Send Wild Card gift to ${targetLabel}`}
        >
          <Icon name={primaryGift === 'heal' ? 'lorc/shining-heart' : 'delapouite/card-joker'} size={isSquad ? 10 : 11} color={primaryGift === 'heal' ? '#BE123C' : '#4C1D95'} noShadow />
          <Text style={st.giftBtnText} numberOfLines={1}>
            {isSquad ? (primaryGift === 'heal' ? `♥→${targetLabel}` : `Wild→${targetLabel}`) : (primaryGift === 'heal' ? 'Send ♥' : 'Send Wild')}
          </Text>
        </TactilePressable>
        {showSecondaryHeal && (
          <TactilePressable
            testID="coop-send-heal-btn" style={[st.giftBtn, st.giftHealBtn]} pressScale={0.96} translateY={1}
            hitSlop={isSquad ? hitSlop : { top: 8, bottom: 4, left: 4, right: 4 }}
            onPress={() => fireGift('heal')}
            accessibilityRole="button"
            accessibilityLabel={`Send Heal gift to ${targetLabel}`}
          >
            {!isSquad && <Icon name="lorc/shining-heart" size={11} color="#BE123C" noShadow />}
            <Text style={st.giftBtnText}>+1♥</Text>
          </TactilePressable>
        )}
      </View>
    );
  }
  if (!compact && onSendGift && !ended) {
    return (
      <View
        testID="coop-gift-charge" style={st.chargePill}
        accessibilityLabel={isSquad ? undefined : `Partner gift charge ${safeGiftCharge} of ${safeGiftMax} Matches. Make ${safeGiftMax} Matches to send ${targetLabel} a Wild Card or +1 Heart.`}
      >
        <Icon name="delapouite/present" size={isSquad ? 9 : 10} color="#6D28D9" noShadow />
        <Text style={st.chargeText}>Gift {safeGiftCharge}/{safeGiftMax}</Text>
      </View>
    );
  }
  return null;
};

const CoopAllyHud: React.FC<CoopAllyHudProps> = ({
  allyFighter, allyName, allyHearts, allyMaxHearts, allyCaged, allyMovesExhausted = false,
  allyConnected, allyCombo, allyWardrobe = null, allies, allyReaction = null, allyReactionPlayerId = null,
  heroSize, biomeId, compact = false, effects = true, ended = false, giftCharge = 0, giftChargeMax = 3,
  onSendGift, giftsDisabled = false,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const anchors = useAnchorsContext();
  const isSquad = Boolean(allies && allies.length > 1);
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);

  const eligibleSquadAllies = useMemo(() => (allies ? allies.filter(a => !a.caged && a.connected) : []), [allies]);
  const defaultTarget = useMemo(
    () => (eligibleSquadAllies.length > 0 ? [...eligibleSquadAllies].sort((a, b) => a.hearts / Math.max(1, a.maxHearts) - b.hearts / Math.max(1, b.maxHearts))[0] : null),
    [eligibleSquadAllies]
  );
  const selectedAlly = useMemo(
    () => (eligibleSquadAllies.length > 0 ? (eligibleSquadAllies.find(a => a.playerId === selectedTargetId) ?? defaultTarget) : null),
    [eligibleSquadAllies, selectedTargetId, defaultTarget]
  );

  const anyCaged = isSquad ? Boolean(allies?.some(a => a.caged)) : allyCaged;
  const squadGiftTargetId = selectedAlly?.playerId;
  const isFourPlayer = Boolean(allies && allies.length >= 3);
  const isLargeSquad = Boolean(allies && allies.length >= 4);
  const allySize = Math.max(24, Math.round(heroSize * (compact ? 0.72 : 0.8)));
  const squadAvatarSize = isLargeSquad
    ? Math.max(22, Math.round(heroSize * (compact ? 0.42 : 0.48)))
    : Math.max(22, Math.round(heroSize * (isFourPlayer ? (compact ? 0.48 : 0.56) : compact ? 0.54 : 0.6)));
  const safeMaxHearts = Math.max(1, allyMaxHearts);
  const safeHearts = Math.max(0, Math.min(safeMaxHearts, allyHearts));
  const safeGiftMax = Math.max(1, giftChargeMax);
  const safeGiftCharge = Math.max(0, Math.min(safeGiftMax, giftCharge));
  const activeTargetConnected = isSquad ? Boolean(selectedAlly) : allyConnected && !allyCaged;
  const anyAllyConnected = isSquad ? Boolean(allies?.some(a => a.connected)) : allyConnected;
  const giftReady = Boolean(onSendGift) && !giftsDisabled && !ended && activeTargetConnected && safeGiftCharge >= safeGiftMax;
  const targetHearts = isSquad ? (selectedAlly?.hearts ?? safeHearts) : safeHearts;
  const targetMaxHearts = isSquad ? (selectedAlly?.maxHearts ?? safeMaxHearts) : safeMaxHearts;
  const targetCaged = isSquad ? Boolean(selectedAlly?.caged) : allyCaged;
  const allyNeedsHeal = !targetCaged && targetHearts < targetMaxHearts;
  const primaryGift: CoopCombatGiftKind = allyNeedsHeal && targetHearts <= 1 ? 'heal' : 'wild_card';

  const rescueRim = useSharedValue(0);
  const shouldPulseRescue = anyCaged && !ended && appActive && effects && !reducedMotion;
  useEffect(() => {
    cancelAnimation(rescueRim);
    if (!shouldPulseRescue) { rescueRim.value = 0; return; }
    rescueRim.value = 0.25;
    rescueRim.value = withSequence(
      withRepeat(withTiming(1, { duration: MS.move, easing: EASE.drift }), 6, true),
      withTiming(0.45, { duration: MS.quick, easing: EASE.drift }),
    );
    return () => cancelAnimation(rescueRim);
  }, [shouldPulseRescue, rescueRim]);
  const rescueRimStyle = useAnimatedStyle(() => ({
    opacity: rescueRim.value,
    transform: [{ scale: 1 + rescueRim.value * IDLE_LOOP.uiAmbientScaleMax }],
  }));

  if (isSquad && allies) {
    const shortTarget = (selectedAlly?.name ?? allyName).split(' ')[0];
    const visibleAllies = allies.slice(0, COOP_MAX_PLAYERS - 1);
    const splitAt = isLargeSquad ? Math.ceil(visibleAllies.length / 2) : visibleAllies.length;
    const allyRows = isLargeSquad
      ? [visibleAllies.slice(0, splitAt).map((a, i) => ({ a, idx: i })), visibleAllies.slice(splitAt).map((a, i) => ({ a, idx: splitAt + i }))]
      : [visibleAllies.map((a, i) => ({ a, idx: i }))];

    return (
      <View testID="coop-ally-hud" style={[st.squadWrap, !anyAllyConnected && st.wrapOffline]} accessibilityLabel={`${allies.length} party allies`}>
        <View style={isLargeSquad ? st.squadGrid : undefined}>
          {allyRows.map((row, rowIdx) => (
            <View key={`squad-row-${rowIdx}`} style={[st.squadRow, (isFourPlayer || isLargeSquad) && st.squadRowTight]}>
              {row.map(({ a, idx }) => {
                const aMax = Math.max(1, a.maxHearts);
                const aHearts = Math.max(0, Math.min(aMax, a.hearts));
                const isSelected = squadGiftTargetId === a.playerId;
                const memberReaction = allyReaction && (allyReactionPlayerId ? allyReactionPlayerId === a.playerId : idx === 0) ? allyReaction : null;
                const isEligibleTarget = a.connected && !a.caged;
                const suffix = idx === 0 ? '' : `-${idx}`;
                return (
                  <TactilePressable
                    key={a.playerId} testID={`coop-ally-card-${a.playerId}`} pressScale={0.96} translateY={1}
                    disabled={!isEligibleTarget} onPress={() => isEligibleTarget && setSelectedTargetId(a.playerId)}
                    hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    style={[st.squadMember, isSelected && giftReady && st.squadMemberSelected, !a.connected && st.wrapOffline]}
                    accessibilityRole="button" accessibilityState={{ disabled: !isEligibleTarget, selected: isSelected }}
                    accessibilityLabel={`${a.name}, ${a.caged ? 'knocked out, win fight to revive at 1 heart' : `${aHearts} of ${aMax} hearts`}`}
                  >
                    <Anchor name={`ally:${a.playerId}`} quiet>
                      <AllyAvatarFrame
                        containerRef={idx === 0 ? anchors?.ref('ally') : undefined}
                        fighter={a.fighter} size={squadAvatarSize} hearts={aHearts} maxHearts={aMax} caged={a.caged}
                        combo={a.combo} wardrobe={a.wardrobe ?? null} reaction={memberReaction} biomeId={biomeId}
                        animate={appActive && !ended && !reducedMotion} lightweight quiet={!effects} ended={ended}
                        avatarTestID={`coop-ally-avatar${suffix}`} cageTestID={`coop-ally-cage-icon${suffix}`} comboTestID={`coop-ally-combo${suffix}`}
                        cageIconSize={Math.max(10, Math.round(squadAvatarSize * 0.42))}
                      />
                    </Anchor>
                    {a.caged ? (
                      <View testID={`coop-ally-rescue-badge${suffix}`} style={[st.rescuePill, st.squadRescuePill]}>
                        <Animated.View pointerEvents="none" style={[st.rescueRimOverlay, rescueRimStyle]} />
                        <Text style={[st.rescueText, isLargeSquad && st.squadRescueTextTight]} numberOfLines={1}>{isLargeSquad ? 'KO' : 'KO · 0♥'}</Text>
                      </View>
                    ) : a.movesExhausted ? (
                      <View testID={`coop-ally-moves-done-badge${suffix}`} style={[st.movesDonePill, st.squadRescuePill]}>
                        <Text style={[st.movesDoneText, isLargeSquad && st.squadRescueTextTight]} numberOfLines={1}>{isLargeSquad ? '0M' : '0 moves'}</Text>
                      </View>
                    ) : (
                      <View testID={`coop-ally-hearts${suffix}`} style={[st.chipRow, st.chipRowCompact, (isFourPlayer || isLargeSquad) && st.chipRowFourP, isLargeSquad && st.chipRowLargeSquad]}>
                        <View testID={`coop-ally-connection${suffix}`} style={[st.connDot, isLargeSquad && st.connDotSmall, a.connected ? st.connOnline : st.connOffline]} />
                        <Heart size={isLargeSquad ? 9 : isFourPlayer ? 9.5 : 10} filled={aHearts > 0} />
                        <Text style={[st.squadHeartText, isFourPlayer && st.squadHeartTextTight, isLargeSquad && st.squadHeartTextLargeSquad]}>{aHearts}/{aMax}</Text>
                      </View>
                    )}
                  </TactilePressable>
                );
              })}
            </View>
          ))}
        </View>
        <AllyGiftControls
          giftReady={giftReady} primaryGift={primaryGift} allyNeedsHeal={allyNeedsHeal} compact={compact} ended={ended}
          isSquad targetLabel={shortTarget} targetPlayerId={squadGiftTargetId}
          safeGiftCharge={safeGiftCharge} safeGiftMax={safeGiftMax} onSendGift={onSendGift}
        />
      </View>
    );
  }

  const singleAllyPlayerId = allies?.[0]?.playerId;
  const singleAvatarContent = (
    <AllyAvatarFrame
      fighter={allyFighter} size={allySize} hearts={safeHearts} maxHearts={safeMaxHearts} caged={allyCaged}
      combo={allyCombo} wardrobe={allyWardrobe} reaction={allyReaction} biomeId={biomeId}
      animate={appActive && !ended && !reducedMotion} lightweight={compact} quiet={!effects} ended={ended}
      avatarTestID="coop-ally-avatar" cageTestID="coop-ally-cage-icon" comboTestID="coop-ally-combo"
      cageIconSize={Math.max(14, Math.round(allySize * 0.44))}
    />
  );

  return (
    <View testID="coop-ally-hud" style={[st.wrap, compact && st.wrapCompact, !allyConnected && st.wrapOffline]} accessibilityLabel={`Partner ${allyName}, ${allyCaged ? 'knocked out, win fight to revive at 1 heart' : `${safeHearts} of ${safeMaxHearts} hearts`}`}>
      <Anchor name="ally" quiet>
        {singleAllyPlayerId ? <Anchor name={`ally:${singleAllyPlayerId}`} quiet>{singleAvatarContent}</Anchor> : singleAvatarContent}
      </Anchor>
      <View style={[st.infoCol, compact && st.infoColCompact]}>
        {!(compact && (allyCaged || giftReady)) && (
          <View style={[st.chipRow, compact && st.chipRowCompact]}>
            <View testID="coop-ally-connection" style={[st.connDot, allyConnected ? st.connOnline : st.connOffline]} />
            {!compact && <Text style={st.nameText} numberOfLines={1}>{allyName}</Text>}
            <View testID="coop-ally-hearts" style={st.heartPill}>
              <Heart size={compact ? 9 : 10} filled={safeHearts > 0 && !allyCaged} />
              <Text style={st.heartText}>{safeHearts}/{safeMaxHearts}</Text>
            </View>
          </View>
        )}
        {allyCaged ? (
          <View testID="coop-ally-rescue-badge" style={st.rescuePill}>
            <Animated.View pointerEvents="none" style={[st.rescueRimOverlay, rescueRimStyle]} />
            <Icon name="delapouite/bird-cage" size={11} color="#78350F" noShadow />
            <Text style={st.rescueText} numberOfLines={1}>{compact ? 'KO · 0♥' : 'KO · Win to revive!'}</Text>
          </View>
        ) : allyMovesExhausted ? (
          <View testID="coop-ally-moves-done-badge" style={st.movesDonePill}>
            <Icon name="delapouite/party-popper" size={10} color={PAPER.tealDark} noShadow />
            <Text style={st.movesDoneText} numberOfLines={1}>{compact ? '0 moves' : '0 moves · Cheering!'}</Text>
          </View>
        ) : (
          <AllyGiftControls
            giftReady={giftReady} primaryGift={primaryGift} allyNeedsHeal={allyNeedsHeal} compact={compact} ended={ended}
            isSquad={false} targetLabel={allyName} safeGiftCharge={safeGiftCharge} safeGiftMax={safeGiftMax} onSendGift={onSendGift}
          />
        )}
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, paddingLeft: 2, flexShrink: 1, minWidth: 0 },
  wrapCompact: { flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', gap: 1, paddingLeft: 2 },
  wrapOffline: { opacity: 0.65 },
  squadWrap: { flexDirection: 'column', alignItems: 'flex-start', gap: 2, paddingLeft: 2, flexShrink: 1, minWidth: 0 },
  squadGrid: { flexDirection: 'column', alignItems: 'flex-start', gap: 2 },
  squadRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
  squadRowTight: { gap: 2 },
  squadMember: { alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 7, paddingHorizontal: 3, paddingVertical: 2, minWidth: 38, minHeight: 38 },
  squadMemberSelected: { backgroundColor: 'rgba(245, 184, 0, 0.24)' },
  squadHeartText: { ...TABULAR, fontSize: 10.5, fontWeight: '900', color: INK },
  squadHeartTextTight: { fontSize: 10 },
  squadHeartTextLargeSquad: { fontSize: 10 },
  squadRescuePill: { paddingHorizontal: 5, paddingVertical: 1.5 },
  squadRescueTextTight: { fontSize: 10 },
  avatarWrap: { position: 'relative', alignItems: 'center', justifyContent: 'flex-end' },
  cageOverlayBadge: { position: 'absolute', bottom: -1, right: -3, backgroundColor: '#FEF3C7', borderRadius: 999, borderWidth: 1.5, borderColor: '#D97706', padding: 2 },
  comboBadge: { position: 'absolute', top: -3, right: -5, backgroundColor: COLORS.orangeSurface, borderRadius: 999, borderWidth: 1.25, borderColor: INK, paddingHorizontal: 4, paddingVertical: 0.5 },
  comboBadgeText: { ...TABULAR, fontSize: 9, fontWeight: '900', color: COLORS.canvasWhite },
  infoCol: { gap: 2, alignItems: 'flex-start', justifyContent: 'flex-end', maxWidth: 132, minWidth: 0 },
  infoColCompact: { alignItems: 'center', maxWidth: 74, marginBottom: 0 },
  chipRow: paperPill(PAPER.stickerWhite, '#D4C2A6', { gap: 3, borderBottomWidth: 2, paddingHorizontal: 5.5, paddingVertical: 1, maxWidth: '100%', ...PAPER_SHADOW.sm }),
  chipRowCompact: { gap: 2.5, paddingHorizontal: 4, paddingVertical: 0.5 },
  chipRowFourP: { gap: 2, paddingHorizontal: 3 },
  chipRowLargeSquad: { gap: 1.5, paddingHorizontal: 2.5, paddingVertical: 0 },
  connDot: { width: 6, height: 6, borderRadius: 3, flexShrink: 0 },
  connDotSmall: { width: 5, height: 5, borderRadius: 2.5 },
  connOnline: { backgroundColor: '#16A34A' },
  connOffline: { backgroundColor: '#D97706' },
  nameText: { fontSize: 10, fontWeight: '900', color: INK, flexShrink: 1 },
  heartPill: { ...ROW, gap: 1, flexShrink: 0 },
  heartText: { ...TABULAR, fontSize: 9.5, fontWeight: '900', color: INK },
  movesDonePill: paperPill('#CCFBF1', PAPER.teal, { gap: 3, borderWidth: 1.4, paddingHorizontal: 6, paddingVertical: 1.5 }),
  movesDoneText: { fontSize: 9.5, fontWeight: '900', color: PAPER.tealDark, flexShrink: 1 },
  rescuePill: paperPill(PAPER.goldLight, PAPER.goldEdge, { position: 'relative', gap: 3, borderBottomWidth: 2, paddingHorizontal: 6, paddingVertical: 1.5, ...PAPER_SHADOW.sm }),
  rescueRimOverlay: { ...StyleSheet.absoluteFillObject, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.stickerWhite },
  rescueText: { ...TABULAR, flexShrink: 1, fontSize: 9.5, fontWeight: '900', color: '#6C450B', letterSpacing: 0.2 },
  giftRow: { ...ROW, gap: 3 },
  giftBtn: paperPill(PAPER.gold, PAPER.goldEdge, { gap: 3, borderBottomWidth: 2.5, paddingHorizontal: 6.5, paddingVertical: 2, ...PAPER_SHADOW.sm }),
  giftHealBtn: { backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson },
  giftBtnText: { flexShrink: 1, fontSize: 9.5, fontWeight: '900', color: INK },
  chargePill: paperPill(PAPER.lavenderBanner, '#AE9ACC', { gap: 3, borderWidth: 1.2, paddingHorizontal: 5.5, paddingVertical: 1 }),
  chargeText: { ...TABULAR, fontSize: 9, fontWeight: '800', color: '#5B21B6' },
});

export default CoopAllyHud;
