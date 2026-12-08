/**
 * Starfall Summit — Persistent 2P Co-Op Top Banner.
 *
 * Compact bar rendered right beneath SpireHeader during a Duo climb showing:
 *  - Room code pill
 *  - Ally FighterAvatar + Hearts + Ready / Presence status pill
 *  - Reconnecting alert strip if either socket drops
 *  - Optional recent co-op gift/callout notice
 */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { PaperTextureLayer } from '@/components/papercraft';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, MONO_FONT } from '@/utils/fonts';
import { Heart } from '@/adventure/components/ui';
import type { SpireCoopConnectionState, SpireCoopPlayerView } from '../types';
import { SpireStatPop } from './SpireMotion';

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
}) => {
  const alliesList = allies ? [...allies] : ally ? [ally] : [];
  const partyCount = Math.max(1, 1 + alliesList.length);
  const primaryAlly = alliesList[0] ?? null;

  const localDisconnected =
    connectionState === 'reconnecting' ||
    connectionState === 'connecting' ||
    connectionState === 'error';
  const disconnectedAllies = alliesList.filter(a => !a.connected);
  const disconnectedAlly = disconnectedAllies[0] ?? null;
  const allyDisconnected = disconnectedAllies.length > 0;
  const showReconnectBar = localDisconnected || allyDisconnected;
  const showOfflineContinue =
    !localDisconnected && allyDisconnected && canContinueWithoutOffline && Boolean(onContinueWithoutOffline);

  const getStatusPill = (member: SpireCoopPlayerView | null) => {
    if (!member) {
      return { label: 'WAITING', bg: PAPER.creamMuted, fg: PAPER.inkMuted, border: PAPER.kraftDark };
    }
    const ready = phaseReadyByPlayer
      ? Boolean(phaseReadyByPlayer[member.playerId])
      : allyPhaseReady;
    if (!member.connected) {
      return { label: 'OFFLINE', bg: PAPER.roseBanner, fg: PAPER.crimsonDark, border: PAPER.crimson };
    }
    if (member.caged) {
      return { label: 'KO', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark };
    }
    if (ready) {
      return { label: 'READY ✓', bg: PAPER.sageHeader, fg: PAPER.tealDark, border: PAPER.teal };
    }
    return { label: 'ONLINE', bg: PAPER.skyBanner, fg: '#1E4D6B', border: '#5A93B8' };
  };

  const singleStatusPill = getStatusPill(primaryAlly);
  const isSquad = alliesList.length > 1;
  const isLargeSquad = alliesList.length >= 4;
  const readyAlliesCount = alliesList.filter(a =>
    phaseReadyByPlayer ? Boolean(phaseReadyByPlayer[a.playerId]) : allyPhaseReady
  ).length;
  const onlineAlliesCount = alliesList.filter(a => a.connected).length;

  return (
    <View style={st.wrap} testID="coop-banner">
      <PaperTextureLayer tone="walnut" opacity={0.62} />
      <View style={[st.bar, isLargeSquad && st.barLargeSquad]}>
        <View style={st.roomPill} testID="coop-banner-room-code">
          <Icon name="lorc/two-shadows" size={12} color={PAPER.goldLight} noShadow />
          <Text style={st.roomCodeText}>{`${roomCode} · ${partyCount}P`}</Text>
        </View>

        {isLargeSquad ? (
          <View style={st.largeSummaryPill} testID="coop-banner-party-summary">
            <Text style={st.largeSummaryText} numberOfLines={1}>
              {readyAlliesCount > 0
                ? `${readyAlliesCount}/${alliesList.length} Allies Ready`
                : `${onlineAlliesCount}/${alliesList.length} Allies Online`}
            </Text>
          </View>
        ) : isSquad ? (
          <View style={st.squadList}>
            {alliesList.map((member, idx) => {
              const pill = getStatusPill(member);
              return (
                <View key={member.playerId} style={st.squadChip}>
                  <FighterAvatar
                    character={member.fighter}
                    size={18}
                    health={member.hearts}
                    maxHealth={member.maxHearts}
                    animate={false}
                  />
                  <Text style={st.allyName} numberOfLines={1}>
                    {member.name.split(' ')[0]}
                  </Text>
                  <View style={st.heartsWrap}>
                    <Heart size={9.5} />
                    <Text style={st.heartsText}>
                      {member.hearts}/{member.maxHearts}
                    </Text>
                  </View>
                  <View
                    testID={idx === 0 ? 'coop-banner-ally-status' : `coop-banner-ally-status-${idx}`}
                    style={[
                      st.statusPillCompact,
                      { backgroundColor: pill.bg, borderColor: pill.border },
                    ]}
                  >
                    <Text style={[st.statusTextCompact, { color: pill.fg }]}>
                      {pill.label.replace(' ✓', '✓')}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <>
            {primaryAlly ? (
              <View style={st.allyRow}>
                <FighterAvatar
                  character={primaryAlly.fighter}
                  size={22}
                  health={primaryAlly.hearts}
                  maxHealth={primaryAlly.maxHearts}
                  animate={false}
                />
                <Text style={st.allyName} numberOfLines={1}>
                  {primaryAlly.name}
                </Text>
                <SpireStatPop value={primaryAlly.hearts} style={st.heartsWrap}>
                  <Heart size={11} />
                  <Text style={st.heartsText}>
                    {primaryAlly.hearts}/{primaryAlly.maxHearts}
                  </Text>
                </SpireStatPop>
              </View>
            ) : (
              <Text style={st.waitingText} numberOfLines={1}>
                Waiting for ally…
              </Text>
            )}

            <View
              testID="coop-banner-ally-status"
              style={[
                st.statusPill,
                { backgroundColor: singleStatusPill.bg, borderColor: singleStatusPill.border },
              ]}
            >
              <Text style={[st.statusText, { color: singleStatusPill.fg }]}>
                {singleStatusPill.label}
              </Text>
            </View>
          </>
        )}
      </View>

      {isLargeSquad && (
        <View style={st.largeSquadWrap} testID="coop-banner-large-squad">
          {alliesList.map((member, idx) => {
            const pill = getStatusPill(member);
            const compactStatus =
              pill.label === 'READY ✓'
                ? '✓'
                : pill.label === 'OFFLINE'
                  ? 'OFF'
                  : pill.label === 'KO'
                    ? 'KO'
                    : 'ON';
            return (
              <View key={member.playerId} style={st.largeSquadChip}>
                <FighterAvatar
                  character={member.fighter}
                  size={15}
                  health={member.hearts}
                  maxHealth={member.maxHearts}
                  animate={false}
                />
                <Text style={st.largeAllyName} numberOfLines={1}>
                  {member.name.split(' ')[0]}
                </Text>
                <View style={st.largeHeartsWrap}>
                  <Heart size={8.5} />
                  <Text style={st.largeHeartsText}>
                    {member.hearts}/{member.maxHearts}
                  </Text>
                </View>
                <View
                  testID={idx === 0 ? 'coop-banner-ally-status' : `coop-banner-ally-status-${idx}`}
                  style={[
                    st.statusPillCompact,
                    { backgroundColor: pill.bg, borderColor: pill.border },
                  ]}
                >
                  <Text style={[st.statusTextCompact, { color: pill.fg }]}>
                    {compactStatus}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {showReconnectBar && (
        <View
          style={[
            st.reconnectBar,
            (showOfflineContinue || (localDisconnected && Boolean(onReconnect))) &&
              st.reconnectBarSpread,
          ]}
          testID="coop-reconnecting-banner"
        >
          <Icon name="lorc/laser-warning" size={12} color={PAPER.crimsonDark} noShadow />
          <Text
            style={[
              st.reconnectText,
              (showOfflineContinue || (localDisconnected && Boolean(onReconnect))) && {
                flex: 1,
                minWidth: 0,
              },
            ]}
            numberOfLines={1}
          >
            {localDisconnected
              ? errorMessage || 'Reconnecting to Co-Op Room…'
              : disconnectedAllies.length > 1
                ? `${disconnectedAllies.length} allies disconnected — waiting…`
                : `${disconnectedAlly?.name ?? 'Ally'} disconnected — waiting…`}
          </Text>
          {localDisconnected && onReconnect && (
            <TouchableOpacity
              testID="coop-reconnect-btn"
              onPress={onReconnect}
              activeOpacity={0.8}
              style={st.continueOfflineBtn}
              accessibilityRole="button"
              accessibilityLabel="Reconnect to Co-Op room"
            >
              <Text style={st.continueOfflineText}>Reconnect</Text>
            </TouchableOpacity>
          )}
          {showOfflineContinue && (
            <TouchableOpacity
              testID="coop-continue-offline-btn"
              onPress={onContinueWithoutOffline}
              activeOpacity={0.8}
              style={st.continueOfflineBtn}
              accessibilityRole="button"
              accessibilityLabel="Continue climb without disconnected climber"
            >
              <Text style={st.continueOfflineText}>Continue →</Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {!showReconnectBar && errorMessage ? (
        <View style={st.reconnectBar} testID="coop-banner-error">
          <Icon name="lorc/laser-warning" size={12} color={PAPER.crimsonDark} noShadow />
          <Text style={st.reconnectText} numberOfLines={2}>
            {errorMessage}
          </Text>
        </View>
      ) : null}

      {notice ? (
        <View style={st.noticeBar} testID="coop-banner-notice">
          <Icon name="delapouite/present" size={12} color={PAPER.tealDark} noShadow />
          <Text style={st.noticeText} numberOfLines={1}>
            {notice}
          </Text>
        </View>
      ) : null}

      <View pointerEvents="none" style={st.bottomStitch} />
    </View>
  );
};

const st = StyleSheet.create({
  wrap: {
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: PAPER.walnut,
    borderBottomWidth: 2,
    borderBottomColor: PAPER.corrugatedDark,
  },
  bottomStitch: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 1.5,
    height: 0,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchLight,
  },
  bar: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  barLargeSquad: {
    paddingVertical: 5,
  },
  largeSummaryPill: {
    backgroundColor: PAPER.walnutSurface,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.walnutBorder,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  largeSummaryText: {
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: PAPER.cream,
    fontVariant: ['tabular-nums'],
  },
  largeSquadWrap: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingBottom: 6,
  },
  largeSquadChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.walnutSurface,
    borderWidth: 1,
    borderColor: PAPER.walnutBorder,
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    maxWidth: 112,
  },
  largeAllyName: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: PAPER.cream,
    maxWidth: 44,
  },
  largeHeartsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1.5,
    backgroundColor: 'rgba(251, 246, 234, 0.14)',
    borderRadius: 999,
    paddingHorizontal: 4,
    paddingVertical: 0.5,
  },
  largeHeartsText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: PAPER.cream,
    fontVariant: ['tabular-nums'],
  },
  roomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.walnutSurface,
    borderRadius: 7,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.gold,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    ...PAPER_SHADOW.sm,
  },
  roomCodeText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: PAPER.goldLight,
  },
  allyRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  squadList: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5,
  },
  squadChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.walnutSurface,
    borderWidth: 1,
    borderColor: PAPER.walnutBorder,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  statusPillCompact: {
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  statusTextCompact: {
    fontFamily: BODY_FONT,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.3,
  },
  allyName: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.cream,
  },
  heartsWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: 'rgba(251, 246, 234, 0.14)',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  heartsText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.cream,
    fontVariant: ['tabular-nums'],
  },
  waitingText: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.kraftLight,
  },
  statusPill: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  statusText: {
    fontFamily: BODY_FONT,
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  reconnectBar: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: PAPER.roseBanner,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderTopColor: PAPER.crimson,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  reconnectBarSpread: {
    justifyContent: 'space-between',
    gap: 8,
  },
  reconnectText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.crimsonDark,
  },
  continueOfflineBtn: {
    flexShrink: 0,
    backgroundColor: PAPER.gold,
    borderRadius: 7,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  continueOfflineText: {
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: PAPER.ink,
  },
  noticeBar: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: PAPER.sageHeader,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderTopColor: PAPER.teal,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  noticeText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.tealDark,
  },
});

export default SpireCoopBanner;
