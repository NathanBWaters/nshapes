/**
 * Compact live party status strip for Adventure Map & Preview showing room code
 * (1-tap copy), party count (N/8), Host/Guest role, spectating notice, and
 * Party Sheet trigger.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@/components/Icon';
import { PaperSurface } from '@/components/papercraft';
import { copyToClipboard } from '@/utils/clipboard';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { sfx } from '@/audio';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import type { AdventureCoopConnectionState } from '../hooks/useCoopAdventure';

export interface AdventureCoopBannerProps {
  roomCode: string;
  isHost: boolean;
  connectedCount: number;
  connectionState: AdventureCoopConnectionState;
  spectatingFight?: boolean;
  notice?: string | null;
  onOpenModal: () => void;
}

export const AdventureCoopBanner: React.FC<AdventureCoopBannerProps> = ({
  roomCode,
  isHost,
  connectedCount,
  connectionState,
  spectatingFight = false,
  notice = null,
  onOpenModal,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const handleCopyCode = async () => {
    await copyToClipboard(roomCode);
    sfx('click');
    setCopied(true);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setCopied(false), 2200);
  };

  const isReconnecting =
    connectionState === 'reconnecting' || connectionState === 'connecting' || connectionState === 'creating';

  return (
    <View style={st.wrap} testID="adv-coop-banner">
      <PaperSurface
        tone="cream"
        stitched
        elevation="sm"
        radius={12}
        borderWidth={2}
        borderColor={spectatingFight ? PAPER.goldDark : PAPER.teal}
        contentStyle={st.inner}
      >
        <View style={st.leftCluster}>
          <View style={[st.rolePill, isHost ? st.roleHost : st.roleGuest]}>
            <Icon
              name={isHost ? 'lorc/crown' : 'lorc/two-shadows'}
              size={11}
              color={isHost ? '#6D460A' : PAPER.tealDark}
              noShadow
            />
            <Text style={[st.roleText, { color: isHost ? '#6D460A' : PAPER.tealDark }]}>
              {isHost ? 'HOST' : 'PARTY'}
            </Text>
          </View>

          <TouchableOpacity
            testID="adv-coop-banner-copy-code"
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Copy Co-Op room code ${roomCode}`}
            onPress={handleCopyCode}
            style={st.codeChip}
          >
            <Icon name="lorc/linked-rings" size={11} color={PAPER.ink} noShadow />
            <Text style={st.codeText}>{copied ? 'COPIED!' : roomCode}</Text>
          </TouchableOpacity>

          <Text style={st.countText} testID="adv-coop-banner-count" numberOfLines={1}>
            {connectedCount}/{COOP_MAX_PLAYERS}P
            {isReconnecting
              ? ' · Syncing…'
              : spectatingFight
                ? ' · Watching fight'
                : notice
                  ? ` · ${notice}`
                  : ''}
          </Text>
        </View>

        <TouchableOpacity
          testID="adv-coop-banner-open"
          activeOpacity={0.82}
          accessibilityRole="button"
          accessibilityLabel="Open Party Sheet"
          onPress={() => {
            sfx('click');
            onOpenModal();
          }}
          style={st.partyBtn}
        >
          <Icon name="lorc/two-shadows" size={13} color={PAPER.ink} noShadow />
          <Text style={st.partyBtnText}>Party</Text>
        </TouchableOpacity>
      </PaperSurface>
    </View>
  );
};

const st = StyleSheet.create({
  wrap: {
    paddingHorizontal: 10,
    paddingTop: 6,
    zIndex: 25,
  },
  inner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 8,
  },
  leftCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1.25,
  },
  roleHost: {
    backgroundColor: PAPER.goldBanner,
    borderColor: PAPER.goldDark,
  },
  roleGuest: {
    backgroundColor: PAPER.sageHeader,
    borderColor: PAPER.teal,
  },
  roleText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  codeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.creamDeep,
    borderColor: PAPER.kraftRim,
    borderWidth: 1.5,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  codeText: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: PAPER.ink,
  },
  countText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.inkMuted,
    flexShrink: 1,
  },
  partyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.goldBanner,
    borderColor: PAPER.goldDark,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    ...PAPER_SHADOW.sm,
  },
  partyBtnText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
});

export default AdventureCoopBanner;
