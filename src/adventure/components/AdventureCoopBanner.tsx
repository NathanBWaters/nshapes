/**
 * Compact live party status strip for Adventure Map & Preview.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { CraftIcon, PaperSurface } from '@/components/papercraft';
import { sfx } from '@/audio';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { copyToClipboard } from '@/utils/clipboard';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import type { AdventureCoopConnectionState } from '../hooks/useCoopAdventure';
import { FLEX_MIN, ROW, ROW_BETWEEN, paperBox, paperPill, useClipboardFlash } from './armoryHudShared';
import { AnimatedDisclosure, TactilePressable } from './ui';

export interface AdventureCoopBannerProps {
  roomCode: string;
  isHost: boolean;
  connectedCount: number;
  connectionState: AdventureCoopConnectionState;
  spectatingFight?: boolean;
  notice?: string | null;
  onOpenModal: () => void;
  onLeaveRoom?: () => void;
}

export const AdventureCoopBanner: React.FC<AdventureCoopBannerProps> = ({
  roomCode, isHost, connectedCount, connectionState, spectatingFight = false, notice = null, onOpenModal, onLeaveRoom,
}) => {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const { status: copyStatus, flash } = useClipboardFlash<'idle' | 'copied'>('idle', 2200);
  useEffect(() => { setConfirmLeave(false); }, [roomCode]);
  const handleCopyCode = async () => {
    await copyToClipboard(roomCode);
    sfx('click');
    flash('copied');
  };
  const isReconnecting = connectionState === 'reconnecting' || connectionState === 'connecting' || connectionState === 'creating';

  return (
    <View style={st.wrap} testID="adv-coop-banner">
      <PaperSurface tone="cream" stitched elevation="sm" radius={12} borderWidth={2} borderColor={spectatingFight ? PAPER.goldDark : PAPER.teal} contentStyle={st.surfaceInner}>
        <View style={st.inner}>
          <View style={st.leftCluster}>
            <View style={[st.rolePill, isHost ? st.roleHost : st.roleGuest]}>
              {isHost ? <Icon name="lorc/crown" size={11} color="#6D460A" noShadow /> : <CraftIcon name="people" size={11} />}
              <Text style={[st.roleText, { color: isHost ? '#6D460A' : PAPER.tealDark }]}>{isHost ? 'HOST' : 'PARTY'}</Text>
            </View>
            <TactilePressable testID="adv-coop-banner-copy-code" pressScale={0.96} translateY={1} hitSlop={0} accessibilityRole="button" accessibilityLabel={`Copy Co-Op room code ${roomCode}`} onPress={handleCopyCode} style={st.codeChip}>
              <Icon name="lorc/linked-rings" size={11} color={PAPER.ink} noShadow />
              <Text style={st.codeText}>{copyStatus === 'copied' ? 'COPIED!' : roomCode}</Text>
            </TactilePressable>
            <Text style={st.countText} testID="adv-coop-banner-count" numberOfLines={1}>
              {connectedCount}/{COOP_MAX_PLAYERS}P
              {isReconnecting ? ' · Syncing…' : spectatingFight ? ' · Watching fight' : notice ? ` · ${notice}` : ''}
            </Text>
          </View>
          <View style={st.actionsCluster}>
            <TactilePressable testID="adv-coop-banner-open" pressScale={0.95} translateY={1} hitSlop={0} accessibilityRole="button" accessibilityLabel="Open Party Sheet" onPress={() => { sfx('click'); setConfirmLeave(false); onOpenModal(); }} style={st.partyBtn}>
              <CraftIcon name="people" size={13} />
              <Text style={st.partyBtnText}>Party</Text>
            </TactilePressable>
            {onLeaveRoom && (
              <TactilePressable
                testID="adv-coop-banner-leave"
                pressScale={0.95}
                translateY={1}
                hitSlop={0}
                accessibilityRole="button"
                accessibilityLabel="Leave Party"
                onPress={() => { sfx('click'); setConfirmLeave(v => !v); }}
                style={st.leaveBtn}
              >
                <Text style={st.leaveBtnText}>Leave</Text>
              </TactilePressable>
            )}
          </View>
        </View>
        <AnimatedDisclosure visible={Boolean(confirmLeave && onLeaveRoom)} travelY={-4} testID="adv-coop-banner-leave-confirm-row">
          <View style={st.confirmRow}>
            <Text style={st.confirmText} numberOfLines={1}>
              {isHost && connectedCount >= 2 ? `Leave ${roomCode}? Host passes to a teammate.` : `Leave party ${roomCode}?`}
            </Text>
            <View style={st.confirmBtns}>
              <TactilePressable testID="adv-coop-banner-leave-cancel" pressScale={0.95} translateY={1} hitSlop={0} accessibilityRole="button" onPress={() => { sfx('click'); setConfirmLeave(false); }} style={st.stayBtn}>
                <Text style={st.stayBtnText}>Stay</Text>
              </TactilePressable>
              <TactilePressable testID="adv-coop-banner-leave-confirm" pressScale={0.95} translateY={1} hitSlop={0} accessibilityRole="button" onPress={() => { sfx('back'); setConfirmLeave(false); onLeaveRoom?.(); }} style={st.confirmLeaveBtn}>
                <Text style={st.confirmLeaveText}>Leave Party</Text>
              </TactilePressable>
            </View>
          </View>
        </AnimatedDisclosure>
      </PaperSurface>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: { paddingHorizontal: 10, paddingTop: 6, zIndex: 25 },
  surfaceInner: { paddingHorizontal: 10, paddingVertical: 6, gap: 6 },
  inner: { ...ROW_BETWEEN, gap: 8 },
  leftCluster: { ...ROW, ...FLEX_MIN, gap: 6 },
  actionsCluster: { ...ROW, gap: 5 },
  rolePill: paperPill('transparent', 'transparent', { gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1.25 }),
  roleHost: { backgroundColor: PAPER.goldBanner, borderColor: PAPER.goldDark },
  roleGuest: { backgroundColor: PAPER.sageHeader, borderColor: PAPER.teal },
  roleText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  codeChip: paperBox(PAPER.creamDeep, PAPER.kraftRim, 8, { ...ROW, gap: 4, paddingHorizontal: 7, paddingVertical: 2 }),
  codeText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', letterSpacing: 1.2, color: PAPER.ink },
  countText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkMuted, flexShrink: 1 },
  partyBtn: paperPill(PAPER.goldBanner, PAPER.goldDark, { gap: 4, borderBottomWidth: 2.5, paddingHorizontal: 10, paddingVertical: 4, ...PAPER_SHADOW.sm }),
  partyBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  leaveBtn: paperPill(PAPER.roseBanner, PAPER.crimson, { borderBottomWidth: 2.5, paddingHorizontal: 9, paddingVertical: 4, ...PAPER_SHADOW.sm }),
  leaveBtnText: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.crimsonDark },
  confirmRow: { ...ROW_BETWEEN, gap: 8, backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson, borderWidth: 1.25, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
  confirmText: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '800', color: PAPER.crimsonDark, flexShrink: 1 },
  confirmBtns: { ...ROW, gap: 5 },
  stayBtn: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftRim, borderWidth: 1.25, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3 },
  stayBtnText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', color: PAPER.ink },
  confirmLeaveBtn: { backgroundColor: PAPER.crimson, borderColor: PAPER.crimsonDark, borderWidth: 1.25, borderRadius: 7, paddingHorizontal: 9, paddingVertical: 3 },
  confirmLeaveText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', color: '#FFFFFF' },
});

export default AdventureCoopBanner;
