/**
 * Starfall Summit — Persistent 2–8P Co-Op Top Banner.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { sfx } from '@/audio';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperTextureLayer } from '@/components/papercraft';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { AnimatedDisclosure, Heart } from '@/adventure/components/ui';
import type { SpireCoopConnectionState, SpireCoopPlayerView } from '../types';
import { SpireStatPop, SpireTactilePressable } from './SpireMotion';
import { spireUiStyles } from './spireUi';

export interface SpireCoopBannerProps {
  roomCode: string;
  connectionState: SpireCoopConnectionState;
  ally: SpireCoopPlayerView | null;
  allies?: readonly SpireCoopPlayerView[];
  allyPhaseReady?: boolean;
  phaseReadyByPlayer?: Readonly<Record<string, boolean>>;
  notice?: string | null;
  errorMessage?: string | null;
  onReconnect?: () => void;
  canContinueWithoutOffline?: boolean;
  onContinueWithoutOffline?: () => void;
  isHost?: boolean;
  onLeaveRoom?: () => void;
  onKickPlayer?: (playerId: string) => void;
}

const SpireCoopBanner: React.FC<SpireCoopBannerProps> = ({
  roomCode,
  connectionState,
  ally,
  allies,
  allyPhaseReady = false,
  phaseReadyByPlayer,
  notice,
  errorMessage,
  onReconnect,
  canContinueWithoutOffline = false,
  onContinueWithoutOffline,
  isHost = false,
  onLeaveRoom,
  onKickPlayer,
}) => {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);
  useEffect(() => { setConfirmLeave(false); setConfirmKickId(null); }, [roomCode]);
  const alliesList = useMemo(() => (allies ? [...allies] : ally ? [ally] : []), [allies, ally]);
  useEffect(() => {
    if (confirmKickId && !alliesList.some(a => a.playerId === confirmKickId)) setConfirmKickId(null);
  }, [alliesList, confirmKickId]);
  const canKick = Boolean(isHost && onKickPlayer);
  const kickTarget = confirmKickId ? alliesList.find(a => a.playerId === confirmKickId) ?? null : null;
  const lastKickTargetRef = useRef<SpireCoopPlayerView | null>(kickTarget);
  if (kickTarget) lastKickTargetRef.current = kickTarget;
  const displayKickTarget = kickTarget ?? lastKickTargetRef.current;

  const partyCount = Math.max(1, 1 + alliesList.length);
  const primaryAlly = alliesList[0] ?? null;

  const localDisconnected = connectionState === 'reconnecting' || connectionState === 'connecting' || connectionState === 'error';
  const disconnectedAllies = alliesList.filter(a => !a.connected);
  const allyDisconnected = disconnectedAllies.length > 0;
  const showReconnectBar = localDisconnected || allyDisconnected;
  const showOfflineContinue = !localDisconnected && allyDisconnected && canContinueWithoutOffline && Boolean(onContinueWithoutOffline);

  const reconnectCopy = localDisconnected
    ? errorMessage || 'Reconnecting to Co-Op Room…'
    : disconnectedAllies.length > 1
      ? `${disconnectedAllies.length} allies disconnected — waiting…`
      : `${disconnectedAllies[0]?.name ?? 'Ally'} disconnected — waiting…`;
  const lastReconnectCopyRef = useRef(reconnectCopy);
  if (showReconnectBar) lastReconnectCopyRef.current = reconnectCopy;

  const lastErrorRef = useRef<string | null>(errorMessage ?? null);
  if (errorMessage) lastErrorRef.current = errorMessage;

  const lastNoticeRef = useRef<string | null>(notice ?? null);
  if (notice) lastNoticeRef.current = notice;

  const getStatusPill = (member: SpireCoopPlayerView | null) => {
    if (!member) return { label: 'WAITING', short: 'WAIT', bg: PAPER.creamMuted, fg: PAPER.inkMuted, border: PAPER.kraftDark };
    const ready = phaseReadyByPlayer ? Boolean(phaseReadyByPlayer[member.playerId]) : allyPhaseReady;
    if (!member.connected) return { label: 'OFFLINE', short: 'OFF', bg: PAPER.roseBanner, fg: PAPER.crimsonDark, border: PAPER.crimson };
    if (member.caged) return { label: 'KO', short: 'KO', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark };
    if (ready) return { label: 'READY ✓', short: '✓', bg: PAPER.sageHeader, fg: PAPER.tealDark, border: PAPER.teal };
    return { label: 'ONLINE', short: 'ON', bg: PAPER.skyBanner, fg: '#1E4D6B', border: '#5A93B8' };
  };

  const singleStatusPill = getStatusPill(primaryAlly);
  const isSquad = alliesList.length > 1;
  const isLargeSquad = alliesList.length >= 4;
  const readyAlliesCount = alliesList.filter(a => (phaseReadyByPlayer ? Boolean(phaseReadyByPlayer[a.playerId]) : allyPhaseReady)).length;
  const onlineAlliesCount = alliesList.filter(a => a.connected).length;

  const renderAllyChip = (member: SpireCoopPlayerView, idx: number, compact: boolean) => {
    const pill = getStatusPill(member);
    return (
      <View key={member.playerId} style={compact ? st.largeSquadChip : st.squadChip}>
        <FighterAvatar character={member.fighter} size={compact ? 15 : 18} health={member.hearts} maxHealth={member.maxHearts} animate={false} />
        <Text style={compact ? st.largeAllyName : st.allyName} numberOfLines={1}>{member.name.split(' ')[0]}</Text>
        <SpireStatPop value={member.hearts} style={compact ? st.largeHeartsWrap : st.heartsWrap}>
          <Heart size={compact ? 8.5 : 9.5} />
          <Text style={compact ? st.largeHeartsText : st.heartsText}>{member.hearts}/{member.maxHearts}</Text>
        </SpireStatPop>
        <View
          testID={idx === 0 ? 'coop-banner-ally-status' : `coop-banner-ally-status-${idx}`}
          style={[st.statusPillCompact, { backgroundColor: pill.bg, borderColor: pill.border }]}
        >
          <Text style={[st.statusTextCompact, { color: pill.fg }]}>
            {compact ? pill.short : pill.label.replace(' ✓', '✓')}
          </Text>
        </View>
        {canKick && (
          <SpireTactilePressable
            testID={`coop-banner-kick-${member.playerId}`}
            small
            hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel={`Remove ${member.name} from party`}
            onPress={() => {
              sfx('click');
              setConfirmLeave(false);
              setConfirmKickId(cur => (cur === member.playerId ? null : member.playerId));
            }}
            style={st.kickChipBtn}
          >
            <Icon name="lorc/cross-mark" size={compact ? 8 : 9} color={PAPER.crimsonDark} noShadow />
          </SpireTactilePressable>
        )}
      </View>
    );
  };

  const hasReconnectAction = showOfflineContinue || (localDisconnected && Boolean(onReconnect));

  return (
    <View style={st.wrap} testID="coop-banner">
      <PaperTextureLayer tone="walnut" opacity={0.62} />
      <View style={[st.bar, isLargeSquad && st.barLargeSquad]}>
        <View style={st.roomPill} testID="coop-banner-room-code">
          <CraftIcon name="people" size={14} />
          <Text style={st.roomCodeText}>{`${roomCode} · ${partyCount}P`}</Text>
        </View>

        {isLargeSquad ? (
          <View style={st.largeSummaryPill} testID="coop-banner-party-summary">
            <Text style={st.largeSummaryText} numberOfLines={1}>
              {readyAlliesCount > 0 ? `${readyAlliesCount}/${alliesList.length} Allies Ready` : `${onlineAlliesCount}/${alliesList.length} Allies Online`}
            </Text>
          </View>
        ) : isSquad ? (
          <View style={st.squadList}>{alliesList.map((m, idx) => renderAllyChip(m, idx, false))}</View>
        ) : (
          <>
            {primaryAlly ? (
              <View style={st.allyRow}>
                <FighterAvatar character={primaryAlly.fighter} size={22} health={primaryAlly.hearts} maxHealth={primaryAlly.maxHearts} animate={false} />
                <Text style={st.allyName} numberOfLines={1}>{primaryAlly.name}</Text>
                <SpireStatPop value={primaryAlly.hearts} style={st.heartsWrap}>
                  <Heart size={11} />
                  <Text style={st.heartsText}>{primaryAlly.hearts}/{primaryAlly.maxHearts}</Text>
                </SpireStatPop>
              </View>
            ) : (
              <Text style={st.waitingText} numberOfLines={1}>Waiting for ally…</Text>
            )}
            <View testID="coop-banner-ally-status" style={[st.statusPill, { backgroundColor: singleStatusPill.bg, borderColor: singleStatusPill.border }]}>
              <Text style={[st.statusText, { color: singleStatusPill.fg }]}>{singleStatusPill.label}</Text>
            </View>
            {canKick && primaryAlly && (
              <SpireTactilePressable
                testID={`coop-banner-kick-${primaryAlly.playerId}`}
                small
                hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${primaryAlly.name} from party`}
                onPress={() => {
                  sfx('click');
                  setConfirmLeave(false);
                  setConfirmKickId(cur => (cur === primaryAlly.playerId ? null : primaryAlly.playerId));
                }}
                style={st.kickChipBtn}
              >
                <Icon name="lorc/cross-mark" size={9} color={PAPER.crimsonDark} noShadow />
              </SpireTactilePressable>
            )}
          </>
        )}

        {onLeaveRoom && (
          <SpireTactilePressable
            testID="coop-banner-leave-btn"
            small
            accessibilityRole="button"
            accessibilityLabel="Leave Co-Op Party"
            onPress={() => { sfx('click'); setConfirmKickId(null); setConfirmLeave(v => !v); }}
            style={st.leavePill}
          >
            <Text style={st.leavePillText}>Leave</Text>
          </SpireTactilePressable>
        )}
      </View>

      <AnimatedDisclosure visible={Boolean(kickTarget && onKickPlayer)} travelY={-4}>
        {displayKickTarget && onKickPlayer && (
          <View style={st.leaveConfirmBar} testID="coop-banner-kick-confirm-bar">
            <Text style={st.leaveConfirmText} numberOfLines={1}>
              Remove {displayKickTarget.name} from the party?
            </Text>
            <View style={st.leaveConfirmActions}>
              <SpireTactilePressable testID="coop-banner-kick-cancel" small accessibilityRole="button" onPress={() => { sfx('click'); setConfirmKickId(null); }} style={st.leaveStayBtn}>
                <Text style={st.leaveStayText}>Cancel</Text>
              </SpireTactilePressable>
              <SpireTactilePressable
                testID="coop-banner-kick-confirm"
                small
                accessibilityRole="button"
                onPress={() => {
                  sfx('back');
                  const targetId = displayKickTarget.playerId;
                  setConfirmKickId(null);
                  onKickPlayer(targetId);
                }}
                style={st.leaveConfirmBtn}
              >
                <Text style={st.leaveConfirmBtnText}>Remove</Text>
              </SpireTactilePressable>
            </View>
          </View>
        )}
      </AnimatedDisclosure>

      <AnimatedDisclosure visible={Boolean(confirmLeave && onLeaveRoom)} travelY={-4}>
        {onLeaveRoom && (
          <View style={st.leaveConfirmBar} testID="coop-banner-leave-confirm-bar">
            <Text style={st.leaveConfirmText} numberOfLines={1}>
              {isHost && alliesList.length > 0 ? 'Leave party? Host passes to a teammate.' : 'Leave this Co-Op climb?'}
            </Text>
            <View style={st.leaveConfirmActions}>
              <SpireTactilePressable testID="coop-banner-leave-cancel" small accessibilityRole="button" onPress={() => { sfx('click'); setConfirmLeave(false); }} style={st.leaveStayBtn}>
                <Text style={st.leaveStayText}>Stay</Text>
              </SpireTactilePressable>
              <SpireTactilePressable testID="coop-banner-leave-confirm" small accessibilityRole="button" onPress={() => { sfx('back'); setConfirmLeave(false); onLeaveRoom(); }} style={st.leaveConfirmBtn}>
                <Text style={st.leaveConfirmBtnText}>Leave Party</Text>
              </SpireTactilePressable>
            </View>
          </View>
        )}
      </AnimatedDisclosure>

      {isLargeSquad && (
        <View style={st.largeSquadWrap} testID="coop-banner-large-squad">
          {alliesList.map((m, idx) => renderAllyChip(m, idx, true))}
        </View>
      )}

      <AnimatedDisclosure visible={showReconnectBar} travelY={-4}>
        <View style={[st.reconnectBar, hasReconnectAction && st.reconnectBarSpread]} testID="coop-reconnecting-banner">
          <Icon name="lorc/laser-warning" size={12} color={PAPER.crimsonDark} noShadow />
          <Text style={[st.reconnectText, hasReconnectAction && spireUiStyles.flexMinZero]} numberOfLines={1}>
            {showReconnectBar ? reconnectCopy : lastReconnectCopyRef.current}
          </Text>
          {localDisconnected && onReconnect && (
            <SpireTactilePressable testID="coop-reconnect-btn" small onPress={onReconnect} style={st.continueOfflineBtn} accessibilityRole="button" accessibilityLabel="Reconnect to Co-Op room">
              <Text style={st.continueOfflineText}>Reconnect</Text>
            </SpireTactilePressable>
          )}
          {showOfflineContinue && (
            <SpireTactilePressable testID="coop-continue-offline-btn" small onPress={onContinueWithoutOffline} style={st.continueOfflineBtn} accessibilityRole="button" accessibilityLabel="Continue climb without disconnected climber">
              <Text style={st.continueOfflineText}>Continue →</Text>
            </SpireTactilePressable>
          )}
        </View>
      </AnimatedDisclosure>

      <AnimatedDisclosure visible={Boolean(!showReconnectBar && errorMessage)} travelY={-4}>
        {lastErrorRef.current ? (
          <View style={st.reconnectBar} testID="coop-banner-error">
            <Icon name="lorc/laser-warning" size={12} color={PAPER.crimsonDark} noShadow />
            <Text style={st.reconnectText} numberOfLines={2}>{errorMessage || lastErrorRef.current}</Text>
          </View>
        ) : null}
      </AnimatedDisclosure>

      <AnimatedDisclosure visible={Boolean(notice)} travelY={-4}>
        {lastNoticeRef.current ? (
          <View style={st.noticeBar} testID="coop-banner-notice">
            <Icon name="delapouite/present" size={12} color={PAPER.tealDark} noShadow />
            <Text style={st.noticeText} numberOfLines={1}>{notice || lastNoticeRef.current}</Text>
          </View>
        ) : null}
      </AnimatedDisclosure>

      <View pointerEvents="none" style={st.bottomStitch} />
    </View>
  );
};

const st = StyleSheet.create({
  wrap: { position: 'relative', overflow: 'hidden', backgroundColor: PAPER.walnut, borderBottomWidth: 2, borderBottomColor: PAPER.corrugatedDark },
  bottomStitch: { position: 'absolute', left: 6, right: 6, bottom: 1.5, height: 0, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: PAPER.stitchLight },
  bar: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 10, paddingVertical: 6 },
  barLargeSquad: { paddingVertical: 5 },
  largeSummaryPill: { backgroundColor: PAPER.walnutSurface, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.walnutBorder, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  largeSummaryText: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '900', color: PAPER.cream, fontVariant: ['tabular-nums'] },
  largeSquadWrap: { position: 'relative', zIndex: 2, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingBottom: 6 },
  largeSquadChip: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: PAPER.walnutSurface, borderWidth: 1, borderColor: PAPER.walnutBorder, borderRadius: 999, paddingHorizontal: 5, paddingVertical: 1.5, maxWidth: 112 },
  largeAllyName: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 10, fontWeight: '900', color: PAPER.cream, maxWidth: 44 },
  largeHeartsWrap: { flexDirection: 'row', alignItems: 'center', gap: 1.5, backgroundColor: 'rgba(251, 246, 234, 0.14)', borderRadius: 999, paddingHorizontal: 4, paddingVertical: 0.5 },
  largeHeartsText: { fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', color: PAPER.cream, fontVariant: ['tabular-nums'] },
  roomPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.walnutSurface, borderRadius: 7, borderWidth: 1.5, borderStyle: 'dashed', borderColor: PAPER.gold, paddingHorizontal: 7, paddingVertical: 2.5, ...PAPER_SHADOW.sm },
  roomCodeText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.4, color: PAPER.goldLight },
  allyRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  squadList: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  squadChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.walnutSurface, borderWidth: 1, borderColor: PAPER.walnutBorder, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2 },
  statusPillCompact: { borderRadius: 999, borderWidth: 1, borderStyle: 'dashed', paddingHorizontal: 5, paddingVertical: 1 },
  statusTextCompact: { fontFamily: BODY_FONT, fontSize: 8, fontWeight: '900', letterSpacing: 0.3 },
  allyName: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.cream },
  heartsWrap: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: 'rgba(251, 246, 234, 0.14)', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1 },
  heartsText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: PAPER.cream, fontVariant: ['tabular-nums'] },
  waitingText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.kraftLight },
  statusPill: { borderRadius: 999, borderWidth: 1.5, borderStyle: 'dashed', paddingHorizontal: 8, paddingVertical: 2 },
  statusText: { fontFamily: BODY_FONT, fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
  leavePill: { flexShrink: 0, backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2.5 },
  leavePillText: { fontFamily: BODY_FONT, fontSize: 9.5, fontWeight: '900', color: PAPER.crimsonDark },
  kickChipBtn: { flexShrink: 0, backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson, borderWidth: 1.25, borderRadius: 999, padding: 3, alignItems: 'center', justifyContent: 'center' },
  leaveConfirmBar: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: PAPER.roseBanner, borderTopWidth: 1.5, borderStyle: 'dashed', borderTopColor: PAPER.crimson, paddingHorizontal: 10, paddingVertical: 5 },
  leaveConfirmText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.crimsonDark },
  leaveConfirmActions: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 0 },
  leaveStayBtn: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftRim, borderWidth: 1.25, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 2.5 },
  leaveStayText: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '900', color: PAPER.ink },
  leaveConfirmBtn: { backgroundColor: PAPER.crimson, borderColor: PAPER.crimsonDark, borderWidth: 1.25, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 2.5 },
  leaveConfirmBtnText: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '900', color: '#FFFFFF' },
  reconnectBar: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: PAPER.roseBanner, borderTopWidth: 1.5, borderStyle: 'dashed', borderTopColor: PAPER.crimson, paddingHorizontal: 10, paddingVertical: 4 },
  reconnectBarSpread: { justifyContent: 'space-between', gap: 8 },
  reconnectText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.crimsonDark },
  continueOfflineBtn: { flexShrink: 0, backgroundColor: PAPER.gold, borderRadius: 7, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.goldEdge, paddingHorizontal: 8, paddingVertical: 2.5 },
  continueOfflineText: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '900', color: PAPER.ink },
  noticeBar: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: PAPER.sageHeader, borderTopWidth: 1.5, borderStyle: 'dashed', borderTopColor: PAPER.teal, paddingHorizontal: 10, paddingVertical: 4 },
  noticeText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.tealDark },
});

export default SpireCoopBanner;
