/**
 * Adventure Mode — 2–8P Co-Op Party Sheet Modal (`AdventureCoopModal`).
 *
 * Tactile NB3 papercraft sheet to Create Party (up to 8P), copy the 4-char room
 * code & shareable `?mode=adventure&coop=CODE` invite link, Join by 4-char code,
 * inspect all 1–8 animated `FighterAvatar` slots with wardrobes, Host crown,
 * Ready status, spectating badge, and Leave Party cleanly.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MotionModal } from '@/components/MotionModal';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import {
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  StitchedButton,
  TornBanner,
  WashiTape,
} from '@/components/papercraft';
import { copyToClipboard } from '@/utils/clipboard';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  buildAdventureCoopShareUrl,
  DEFAULT_SHARE_BASE_URL,
  normalizeCoopRoomCode,
} from '@/adventure/dailySeed';
import { parseCoopLoadout } from '@/rig/wardrobeStore';
import { sfx } from '@/audio';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import type {
  AdventureCoopConnectionState,
  AdventureCoopPlayerView,
} from '../hooks/useCoopAdventure';

export interface AdventureCoopModalProps {
  visible: boolean;
  roomCode: string | null;
  connectionState: AdventureCoopConnectionState;
  errorMessage?: string | null;
  notice?: string | null;
  isHost: boolean;
  players: readonly AdventureCoopPlayerView[];
  localPlayer: AdventureCoopPlayerView | null;
  selectedLevelId?: string | null;
  spectatingFight?: boolean;
  coopServer?: string;
  isPreviewPhase?: boolean;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onReconnect?: () => void;
  onToggleReady: () => void;
  onClose: () => void;
}

const resolveInviteBaseUrl = (): string => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    const cleanPath = (window.location.pathname || '').replace(/\/+$/, '');
    return `${window.location.origin}${cleanPath}`;
  }
  return DEFAULT_SHARE_BASE_URL;
};

const CONN_BADGE: Record<
  AdventureCoopConnectionState,
  { label: string; bg: string; fg: string; border: string }
> = {
  idle: { label: 'READY', bg: PAPER.creamMuted, fg: PAPER.inkMuted, border: PAPER.kraftDark },
  creating: { label: 'CREATING…', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark },
  connecting: { label: 'CONNECTING…', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark },
  connected: { label: 'CONNECTED', bg: PAPER.sageHeader, fg: PAPER.tealDark, border: PAPER.teal },
  reconnecting: { label: 'RECONNECTING…', bg: PAPER.roseBanner, fg: '#9A3412', border: PAPER.terracotta },
  error: { label: 'OFFLINE', bg: PAPER.roseBanner, fg: PAPER.crimsonDark, border: PAPER.crimson },
};

export const AdventureCoopModal: React.FC<AdventureCoopModalProps> = ({
  visible,
  roomCode,
  connectionState,
  errorMessage,
  notice,
  isHost,
  players,
  localPlayer,
  selectedLevelId,
  spectatingFight = false,
  coopServer,
  isPreviewPhase = false,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onReconnect,
  onToggleReady,
  onClose,
}) => {
  const [joinInput, setJoinInput] = useState('');
  const [copiedMode, setCopiedMode] = useState<'none' | 'code' | 'link'>('none');
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    [],
  );

  useEffect(() => {
    setCopiedMode('none');
  }, [roomCode]);

  const inviteUrl = useMemo(() => {
    if (!roomCode) return '';
    return buildAdventureCoopShareUrl({
      code: roomCode,
      levelId: selectedLevelId ?? undefined,
      baseUrl: resolveInviteBaseUrl(),
      coopServer,
    });
  }, [roomCode, selectedLevelId, coopServer]);

  const flashCopied = (mode: 'code' | 'link') => {
    setCopiedMode(mode);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedMode('none'), 2600);
  };

  const handleCopyCode = async () => {
    if (!roomCode) return;
    await copyToClipboard(roomCode);
    sfx('click');
    flashCopied('code');
  };

  const handleCopyLink = async () => {
    if (!inviteUrl) return;
    await copyToClipboard(inviteUrl);
    sfx('click');
    flashCopied('link');
  };

  const normalizedInput = normalizeCoopRoomCode(joinInput);
  const busyConnecting = connectionState === 'creating' || connectionState === 'connecting';
  const conn = CONN_BADGE[connectionState];
  const localReady = Boolean(
    localPlayer && (isPreviewPhase ? localPlayer.phaseReady : localPlayer.ready),
  );
  const connectedCount = players.filter(p => p.connected).length;
  const openSlotCount = Math.max(0, Math.min(COOP_MAX_PLAYERS - players.length, 4));
  const partyMult = Math.max(1, Math.min(COOP_MAX_PLAYERS, connectedCount || players.length || 1));

  if (!visible) return null;

  return (
    <MotionModal
      visible={visible}
      interactive={visible}
      transparent
      onRequestClose={onClose}
    >
      <View style={st.backdrop} testID="adv-coop-modal">
        <View style={st.sheetWrap}>
          <WashiTape variant="cream" angle={-18} width={44} height={13} style={st.tapeTL} />
          <WashiTape variant="gold" angle={16} width={44} height={13} style={st.tapeTR} />
          <PaperSurface
            tone="cream"
            stitched
            elevation="lg"
            radius={16}
            borderWidth={2.5}
            borderColor={PAPER.kraftRim}
            contentStyle={st.sheetInner}
          >
            {/* Header */}
            <View style={st.headerRow}>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <PaperRibbon
                  tone="gold"
                  size="xs"
                  notches="right"
                  icon="lorc/two-shadows"
                  label={`ADVENTURE 2–${COOP_MAX_PLAYERS}P CO-OP`}
                />
                <Text style={st.title}>
                  {roomCode ? `Party Room · ${roomCode}` : 'Adventure Co-Op Party'}
                </Text>
              </View>
              <View style={st.headerRight}>
                <View
                  testID="adv-coop-connection-badge"
                  style={[st.connBadge, { backgroundColor: conn.bg, borderColor: conn.border }]}
                >
                  <Icon
                    name={connectionState === 'connected' ? 'lorc/linked-rings' : 'lorc/hourglass'}
                    size={11}
                    color={conn.fg}
                    noShadow
                  />
                  <Text style={[st.connText, { color: conn.fg }]}>{conn.label}</Text>
                </View>
                <TouchableOpacity
                  testID="adv-coop-close-btn"
                  accessibilityRole="button"
                  accessibilityLabel="Close Adventure Co-Op Party sheet"
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  onPress={() => {
                    sfx('click');
                    onClose();
                  }}
                  style={st.closeBtn}
                >
                  <Icon name="lorc/cross-mark" size={14} color={PAPER.ink} noShadow />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView
              style={st.scroll}
              contentContainerStyle={st.scrollContent}
              showsVerticalScrollIndicator={false}
            >
              {/* Plain-English Co-Op summary */}
              <View style={st.rulesCard}>
                <View style={st.ruleRow}>
                  <Icon name="lorc/crossed-swords" size={13} color={PAPER.crimsonDark} noShadow />
                  <Text style={st.ruleText}>
                    <Text style={st.ruleBold}>Shared Boss HP ({partyMult >= 2 ? `${partyMult}×` : 'N×'}):</Text>{' '}
                    Every player gets their own board while smashing the same boss together.
                  </Text>
                </View>
                <View style={st.ruleRow}>
                  <Icon name="lorc/crown" size={13} color={PAPER.goldDark} noShadow />
                  <Text style={st.ruleText}>
                    <Text style={st.ruleBold}>Shared Progress:</Text> Both Host &amp; Guests earn stars, coins, and first-time unlocks! Drop in or swap anytime.
                  </Text>
                </View>
              </View>

              {errorMessage ? (
                <TornBanner tone="rose" icon="lorc/laser-warning" testID="adv-coop-error">
                  <Text style={st.errorText}>{errorMessage}</Text>
                </TornBanner>
              ) : null}

              {notice ? (
                <TornBanner tone="gold" icon="lorc/scroll-unfurled" testID="adv-coop-notice">
                  <Text style={st.noticeText}>{notice}</Text>
                </TornBanner>
              ) : null}

              {!roomCode ? (
                /* Entry State: Create or Join */
                <View style={st.entryStack}>
                  <StitchedButton
                    testID="adv-coop-create-btn"
                    variant="gold"
                    size="md"
                    fullWidth
                    staples
                    icon="lorc/two-shadows"
                    disabled={busyConnecting}
                    label={
                      connectionState === 'creating'
                        ? 'Creating Party…'
                        : `Create Party (Up to ${COOP_MAX_PLAYERS}P)`
                    }
                    onPress={() => {
                      sfx('confirm');
                      onCreateRoom();
                    }}
                  />

                  <View style={st.dividerRow}>
                    <View style={st.dividerLine} />
                    <Text style={st.dividerText}>OR JOIN WITH A CODE</Text>
                    <View style={st.dividerLine} />
                  </View>

                  <View style={st.joinRow}>
                    <TextInput
                      testID="adv-coop-join-input"
                      value={joinInput}
                      onChangeText={val =>
                        setJoinInput(val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))
                      }
                      placeholder="FOX7"
                      placeholderTextColor={PAPER.inkSoft}
                      autoCapitalize="characters"
                      autoCorrect={false}
                      maxLength={4}
                      style={st.codeInput}
                      accessibilityLabel="4-character Adventure Co-Op room code"
                    />
                    <StitchedButton
                      testID="adv-coop-join-btn"
                      variant="cream"
                      size="md"
                      fullWidth
                      disabled={!normalizedInput || busyConnecting}
                      label={connectionState === 'connecting' ? 'Joining…' : 'Join Party'}
                      onPress={() => {
                        if (!normalizedInput) return;
                        sfx('confirm');
                        onJoinRoom(normalizedInput);
                      }}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : (
                /* Active Room State */
                <View style={st.roomStack}>
                  {/* Room Code + Share Buttons */}
                  <PaperSurface
                    tone="creamDeep"
                    stitched
                    borderColor={PAPER.goldDark}
                    borderWidth={2}
                    radius={12}
                    elevation="sm"
                    contentStyle={st.codeBoxInner}
                  >
                    <View style={st.codeLeft}>
                      <Text style={st.codeEyebrow}>ROOM CODE</Text>
                      <Text style={st.codeBig} testID="adv-coop-room-code">
                        {roomCode}
                      </Text>
                    </View>
                    <View style={st.copyActions}>
                      <TouchableOpacity
                        testID="adv-coop-copy-code-btn"
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel="Copy room code"
                        onPress={handleCopyCode}
                        style={st.copyChip}
                      >
                        <Text style={st.copyChipText}>
                          {copiedMode === 'code' ? 'Copied Code ✓' : 'Copy Code'}
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        testID="adv-coop-copy-link-btn"
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel="Copy invite link"
                        onPress={handleCopyLink}
                        style={[st.copyChip, st.copyChipPrimary]}
                      >
                        <Icon name="lorc/linked-rings" size={12} color={PAPER.ink} noShadow />
                        <Text style={st.copyChipText}>
                          {copiedMode === 'link' ? 'Link Copied ✓' : 'Copy Invite Link'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </PaperSurface>

                  {spectatingFight ? (
                    <TornBanner tone="gold" icon="lorc/eyeball" testID="adv-coop-modal-spectating">
                      <Text style={st.noticeText}>
                        Your party is mid-fight — you&apos;ll drop right into the next battle automatically!
                      </Text>
                    </TornBanner>
                  ) : null}

                  {/* 1–8P Party Roster Grid */}
                  <View style={st.rosterHeader}>
                    <Text style={st.sectionLabel}>
                      PARTY ({connectedCount}/{COOP_MAX_PLAYERS})
                    </Text>
                    <Text style={st.sectionSub}>
                      {isHost
                        ? 'Pick any level on your map to lead the party!'
                        : 'Host picks levels · You can visit Camp anytime!'}
                    </Text>
                  </View>

                  <View style={st.rosterGrid} testID="adv-coop-modal-roster">
                    {players.map(p => {
                      const isMe = p.playerId === localPlayer?.playerId;
                      const isReady = isPreviewPhase ? p.phaseReady : p.ready;
                      return (
                        <View
                          key={p.playerId}
                          testID={`adv-coop-slot-${p.playerId}`}
                          style={[
                            st.slotCard,
                            p.role === 'host' && st.slotHost,
                            !p.connected && st.slotOffline,
                          ]}
                        >
                          <PaperSticker borderPx={1.5} showShadow={false}>
                            <FighterAvatar
                              character={p.fighter}
                              loadoutOverride={p.wardrobe ? parseCoopLoadout(p.wardrobe) : undefined}
                              size={36}
                              animate={visible}
                            />
                          </PaperSticker>
                          <View style={st.slotMeta}>
                            <View style={st.slotNameRow}>
                              {p.role === 'host' && (
                                <Icon name="lorc/crown" size={11} color={PAPER.goldDark} noShadow />
                              )}
                              <Text style={st.slotName} numberOfLines={1}>
                                {p.name}
                              </Text>
                              {isMe && <Text style={st.youBadge}>YOU</Text>}
                            </View>
                            <Text style={st.slotFighter} numberOfLines={1}>
                              {p.fighter}
                            </Text>
                            <Text style={st.slotStatus} numberOfLines={1}>
                              {p.spectatingFight
                                ? 'Watching fight'
                                : !p.connected
                                  ? 'Reconnecting…'
                                  : p.role === 'host'
                                    ? 'Party Host'
                                    : isReady
                                      ? 'Ready ✓'
                                      : 'In Camp / Map'}
                            </Text>
                          </View>
                        </View>
                      );
                    })}

                    {Array.from({ length: openSlotCount }, (_, idx) => (
                      <View key={`open-${idx}`} style={st.openSlot}>
                        <Icon name="lorc/two-shadows" size={16} color={PAPER.kraftDark} noShadow />
                        <Text style={st.openSlotText}>Open Slot</Text>
                      </View>
                    ))}
                  </View>

                  {/* Footer Party Controls */}
                  <View style={st.footerActions}>
                    {connectionState === 'error' && onReconnect ? (
                      <StitchedButton
                        testID="adv-coop-reconnect-btn"
                        variant="gold"
                        size="sm"
                        icon="lorc/return-arrow"
                        label="Reconnect"
                        onPress={() => {
                          sfx('click');
                          onReconnect();
                        }}
                        style={{ flex: 1 }}
                      />
                    ) : !isHost ? (
                      <StitchedButton
                        testID="adv-coop-modal-ready-btn"
                        variant={localReady ? 'cream' : 'gold'}
                        size="sm"
                        icon={localReady ? 'lorc/checked-shield' : 'lorc/crossed-swords'}
                        label={localReady ? 'Ready ✓' : "I'm Ready!"}
                        onPress={() => {
                          sfx('click');
                          onToggleReady();
                        }}
                        style={{ flex: 1 }}
                      />
                    ) : (
                      <StitchedButton
                        testID="adv-coop-back-to-map-btn"
                        variant="gold"
                        size="sm"
                        label="Pick a Level on Map"
                        onPress={() => {
                          sfx('confirm');
                          onClose();
                        }}
                        style={{ flex: 1 }}
                      />
                    )}
                    <StitchedButton
                      testID="adv-coop-leave-btn"
                      variant="cream"
                      size="sm"
                      label="Leave Party"
                      onPress={() => {
                        sfx('click');
                        onLeaveRoom();
                      }}
                    />
                  </View>
                </View>
              )}
            </ScrollView>
          </PaperSurface>
        </View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(34, 24, 16, 0.56)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 14,
  },
  sheetWrap: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '88%',
    position: 'relative',
  },
  tapeTL: {
    position: 'absolute',
    top: -6,
    left: 14,
    zIndex: 4,
  },
  tapeTR: {
    position: 'absolute',
    top: -6,
    right: 14,
    zIndex: 4,
  },
  sheetInner: {
    padding: 14,
    gap: 10,
    maxHeight: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontSize: 18,
    fontWeight: '900',
    color: PAPER.ink,
  },
  connBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  connText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    gap: 10,
    paddingBottom: 4,
  },
  rulesCard: {
    backgroundColor: PAPER.creamDeep,
    borderColor: PAPER.kraftRim,
    borderWidth: 1.5,
    borderRadius: 11,
    padding: 9,
    gap: 5,
  },
  ruleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  ruleText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: PAPER.ink,
    flex: 1,
    lineHeight: 16,
  },
  ruleBold: {
    fontWeight: '900',
  },
  errorText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: PAPER.crimsonDark,
    flex: 1,
  },
  noticeText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: PAPER.ink,
    flex: 1,
  },
  entryStack: {
    gap: 10,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dividerLine: {
    flex: 1,
    height: 1.5,
    backgroundColor: PAPER.kraftRim,
  },
  dividerText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: PAPER.inkMuted,
  },
  joinRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  codeInput: {
    width: 112,
    height: 44,
    backgroundColor: PAPER.stickerWhite,
    borderColor: PAPER.kraftRim,
    borderWidth: 2,
    borderRadius: 11,
    paddingHorizontal: 10,
    textAlign: 'center',
    fontFamily: MONO_FONT,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 3,
    color: PAPER.ink,
  },
  roomStack: {
    gap: 10,
  },
  codeBoxInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 10,
    gap: 8,
    flexWrap: 'wrap',
  },
  codeLeft: {
    gap: 1,
  },
  codeEyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1,
    color: PAPER.inkMuted,
  },
  codeBig: {
    fontFamily: MONO_FONT,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: 4,
    color: PAPER.ink,
  },
  copyActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  copyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.stickerWhite,
    borderColor: PAPER.kraftRim,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 6,
    ...PAPER_SHADOW.sm,
  },
  copyChipPrimary: {
    backgroundColor: PAPER.goldBanner,
    borderColor: PAPER.goldDark,
  },
  copyChipText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  rosterHeader: {
    gap: 2,
  },
  sectionLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: PAPER.ink,
  },
  sectionSub: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  rosterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  slotCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexBasis: '48%',
    flexGrow: 1,
    minWidth: 150,
    backgroundColor: PAPER.stickerWhite,
    borderColor: PAPER.kraftRim,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderRadius: 11,
    padding: 7,
    ...PAPER_SHADOW.sm,
  },
  slotHost: {
    backgroundColor: '#FEF7DF',
    borderColor: PAPER.goldDark,
  },
  slotOffline: {
    opacity: 0.65,
  },
  slotMeta: {
    flex: 1,
    minWidth: 0,
  },
  slotNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  slotName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
    flexShrink: 1,
  },
  youBadge: {
    fontFamily: BODY_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    color: '#6D460A',
    backgroundColor: PAPER.goldBanner,
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  slotFighter: {
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
  slotStatus: {
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '800',
    color: PAPER.tealDark,
  },
  openSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    flexBasis: '48%',
    flexGrow: 1,
    minWidth: 150,
    minHeight: 50,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftRim,
    backgroundColor: 'rgba(246, 236, 214, 0.5)',
    padding: 7,
  },
  openSlotText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.inkSoft,
  },
  footerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
});

export default AdventureCoopModal;
