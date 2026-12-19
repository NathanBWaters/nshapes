/**
 * Adventure Mode — 2–8P Co-Op Party Sheet Modal (`AdventureCoopModal`).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperRibbon, PaperSticker, PaperSurface, StitchedButton, TornBanner, WashiTape } from '@/components/papercraft';
import { sfx } from '@/audio';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { parseCoopLoadout } from '@/rig/wardrobeStore';
import { copyToClipboard } from '@/utils/clipboard';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { buildAdventureCoopShareUrl, DEFAULT_SHARE_BASE_URL, normalizeCoopRoomCode } from '@/adventure/dailySeed';
import type { AdventureCoopConnectionState, AdventureCoopPlayerView } from '../hooks/useCoopAdventure';
import { CENTER, FLEX_MIN, ROW, ROW_BETWEEN, paperBox, paperPill, paperShadowBox, useClipboardFlash } from './armoryHudShared';
import { AnimatedDisclosure, TactilePressable } from './ui';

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
  inActiveFight?: boolean;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onKickPlayer?: (playerId: string) => void;
  onReconnect?: () => void;
  onToggleReady: () => void;
  onClose: () => void;
}

const resolveInviteBaseUrl = (): string => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${(window.location.pathname || '').replace(/\/+$/, '')}`;
  }
  return DEFAULT_SHARE_BASE_URL;
};

const CONN_BADGE: Record<AdventureCoopConnectionState, { label: string; bg: string; fg: string; border: string }> = {
  idle: { label: 'READY', bg: PAPER.creamMuted, fg: PAPER.inkMuted, border: PAPER.kraftDark },
  creating: { label: 'CREATING…', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark },
  connecting: { label: 'CONNECTING…', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark },
  connected: { label: 'CONNECTED', bg: PAPER.sageHeader, fg: PAPER.tealDark, border: PAPER.teal },
  reconnecting: { label: 'RECONNECTING…', bg: PAPER.roseBanner, fg: '#9A3412', border: PAPER.terracotta },
  error: { label: 'OFFLINE', bg: PAPER.roseBanner, fg: PAPER.crimsonDark, border: PAPER.crimson },
};

const CLOSE_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

export const AdventureCoopModal: React.FC<AdventureCoopModalProps> = ({
  visible, roomCode, connectionState, errorMessage, notice, isHost, players, localPlayer,
  selectedLevelId, spectatingFight = false, coopServer, isPreviewPhase = false, inActiveFight = false,
  onCreateRoom, onJoinRoom, onLeaveRoom, onKickPlayer, onReconnect, onToggleReady, onClose,
}) => {
  const [joinInput, setJoinInput] = useState('');
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const { status: copiedMode, setStatus: setCopiedMode, flash } = useClipboardFlash<'none' | 'code' | 'link'>('none', 2600);

  useEffect(() => { setCopiedMode('none'); setConfirmKickId(null); setConfirmLeave(false); }, [roomCode, visible, setCopiedMode]);
  useEffect(() => {
    if (confirmKickId && !players.some(p => p.playerId === confirmKickId)) setConfirmKickId(null);
  }, [confirmKickId, players]);

  const inviteUrl = useMemo(
    () => (roomCode ? buildAdventureCoopShareUrl({ code: roomCode, levelId: selectedLevelId ?? undefined, baseUrl: resolveInviteBaseUrl(), coopServer }) : ''),
    [roomCode, selectedLevelId, coopServer]
  );

  const copyText = async (text: string, mode: 'code' | 'link') => {
    if (!text) return;
    await copyToClipboard(text);
    sfx('click');
    flash(mode);
  };

  const modal = useModalMotion(visible, { travelY: 22 });
  const normalizedInput = normalizeCoopRoomCode(joinInput);
  const hasAmbiguousCodeChar = /[01IO]/i.test(joinInput);
  const busyConnecting = connectionState === 'creating' || connectionState === 'connecting';
  const conn = CONN_BADGE[connectionState];
  const localReady = Boolean(localPlayer && (isPreviewPhase ? localPlayer.phaseReady : localPlayer.ready));
  const connectedCount = players.filter(p => p.connected).length;
  const openSlotCount = Math.max(0, Math.min(COOP_MAX_PLAYERS - players.length, 4));
  const partyMult = Math.max(1, Math.min(COOP_MAX_PLAYERS, connectedCount || players.length || 1));

  if (!modal.rendered) return null;
  const live = visible && !modal.closing;

  return (
    <MotionModal visible={modal.rendered} interactive={live} transparent onRequestClose={onClose}>
      <View style={st.backdrop} testID="adv-coop-modal" pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrim, modal.backdropStyle]} />
        <Animated.View style={[st.sheetWrap, modal.panelStyle]}>
          <WashiTape variant="cream" angle={-18} width={44} height={13} style={st.tapeTL} />
          <WashiTape variant="gold" angle={16} width={44} height={13} style={st.tapeTR} />
          <PaperSurface tone="cream" stitched elevation="lg" radius={16} borderWidth={2.5} borderColor={PAPER.kraftRim} contentStyle={st.sheetInner}>
            <Animated.View style={[st.sheetContentWrap, modal.contentStyle]}>
            <View style={st.headerRow}>
              <View style={[FLEX_MIN, { gap: 4 }]}>
                <PaperRibbon tone="gold" size="xs" notches="right" craftIcon="people" label={`ADVENTURE 2–${COOP_MAX_PLAYERS}P CO-OP`} />
                <Text style={st.title}>{roomCode ? `Party Room · ${roomCode}` : 'Adventure Co-Op Party'}</Text>
              </View>
              <View style={st.headerRight}>
                <View testID="adv-coop-connection-badge" style={[st.connBadge, { backgroundColor: conn.bg, borderColor: conn.border }]}>
                  <Icon name={connectionState === 'connected' ? 'lorc/linked-rings' : 'lorc/hourglass'} size={11} color={conn.fg} noShadow />
                  <Text style={[st.connText, { color: conn.fg }]}>{conn.label}</Text>
                </View>
                <TactilePressable testID="adv-coop-close-btn" accessibilityRole="button" accessibilityLabel="Close Adventure Co-Op Party sheet" hitSlop={CLOSE_HIT_SLOP} translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); onClose(); }} style={st.closeBtn}>
                  <Icon name="lorc/cross-mark" size={14} color={PAPER.ink} noShadow />
                </TactilePressable>
              </View>
            </View>

            <ScrollView style={st.scroll} contentContainerStyle={st.scrollContent} showsVerticalScrollIndicator={false}>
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

              <AnimatedDisclosure visible={Boolean(errorMessage)}>
                {errorMessage ? <TornBanner tone="rose" icon="lorc/laser-warning" testID="adv-coop-error"><Text style={st.errorText}>{errorMessage}</Text></TornBanner> : null}
              </AnimatedDisclosure>
              <AnimatedDisclosure visible={Boolean(notice)}>
                {notice ? <TornBanner tone="gold" icon="lorc/scroll-unfurled" testID="adv-coop-notice"><Text style={st.noticeText}>{notice}</Text></TornBanner> : null}
              </AnimatedDisclosure>

              {!roomCode ? (
                <View style={st.stack}>
                  <StitchedButton
                    testID="adv-coop-create-btn" variant="gold" size="md" fullWidth staples craftIcon="people" disabled={busyConnecting}
                    label={connectionState === 'creating' ? 'Creating Party…' : `Create Party (Up to ${COOP_MAX_PLAYERS}P)`}
                    onPress={() => { sfx('confirm'); onCreateRoom(); }}
                  />
                  <View style={st.dividerRow}>
                    <View style={st.dividerLine} />
                    <Text style={st.dividerText}>OR JOIN WITH A CODE</Text>
                    <View style={st.dividerLine} />
                  </View>
                  <View style={st.joinRow}>
                    <TextInput
                      testID="adv-coop-join-input" value={joinInput}
                      onChangeText={val => setJoinInput(val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                      placeholder="K7NP" placeholderTextColor={PAPER.inkSoft} autoCapitalize="characters" autoCorrect={false}
                      style={st.codeInput} accessibilityLabel="4-character Adventure Co-Op room code"
                    />
                    <StitchedButton
                      testID="adv-coop-join-btn" variant="cream" size="md" fullWidth disabled={!normalizedInput || busyConnecting}
                      label={connectionState === 'connecting' ? 'Joining…' : 'Join Party'}
                      onPress={() => { if (!normalizedInput) return; sfx('confirm'); onJoinRoom(normalizedInput); }}
                      style={{ flex: 1 }}
                    />
                  </View>
                  <AnimatedDisclosure visible={hasAmbiguousCodeChar} travelY={4}>
                    <Text testID="adv-coop-code-hint" style={st.codeHint}>Room codes never use 0, 1, I, or O.</Text>
                  </AnimatedDisclosure>
                </View>
              ) : (
                <View style={st.stack}>
                  <PaperSurface tone="creamDeep" stitched borderColor={PAPER.goldDark} borderWidth={2} radius={12} elevation="sm" contentStyle={st.codeBoxInner}>
                    <View style={st.codeLeft}>
                      <Text style={st.codeEyebrow}>ROOM CODE</Text>
                      <Text style={st.codeBig} testID="adv-coop-room-code">{roomCode}</Text>
                    </View>
                    <View style={st.copyActions}>
                      <TactilePressable testID="adv-coop-copy-code-btn" translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityLabel="Copy room code" onPress={() => copyText(roomCode, 'code')} style={st.copyChip}>
                        <Text style={st.copyChipText}>{copiedMode === 'code' ? 'Copied Code ✓' : 'Copy Code'}</Text>
                      </TactilePressable>
                      <TactilePressable testID="adv-coop-copy-link-btn" translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityLabel="Copy invite link" onPress={() => copyText(inviteUrl, 'link')} style={[st.copyChip, st.copyChipPrimary]}>
                        <Icon name="lorc/linked-rings" size={12} color={PAPER.ink} noShadow />
                        <Text style={st.copyChipText}>{copiedMode === 'link' ? 'Link Copied ✓' : 'Copy Invite Link'}</Text>
                      </TactilePressable>
                    </View>
                  </PaperSurface>

                  {spectatingFight ? (
                    <TornBanner tone="gold" icon="lorc/eyeball" testID="adv-coop-modal-spectating">
                      <Text style={st.noticeText}>Your party is mid-fight — you&apos;ll drop right into the next battle automatically!</Text>
                    </TornBanner>
                  ) : null}

                  <View style={st.rosterHeader}>
                    <Text style={st.sectionLabel}>PARTY ({connectedCount}/{COOP_MAX_PLAYERS})</Text>
                    <Text style={st.sectionSub}>{isHost ? 'Pick any level on your map to lead the party!' : 'Host picks levels · You can visit Camp anytime!'}</Text>
                  </View>

                  <View style={st.rosterGrid} testID="adv-coop-modal-roster">
                    {players.map(p => {
                      const isMe = p.playerId === localPlayer?.playerId;
                      const isReady = isPreviewPhase ? p.phaseReady : p.ready;
                      const canKick = Boolean(isHost && !isMe && onKickPlayer);
                      const confirmingKick = canKick && confirmKickId === p.playerId;
                      return (
                        <View key={p.playerId} testID={`adv-coop-slot-${p.playerId}`} style={[st.slotCard, p.role === 'host' && st.slotHost, !p.connected && st.slotOffline]}>
                          <View style={st.slotMainRow}>
                            <PaperSticker borderPx={1.5} showShadow={false}>
                              <FighterAvatar character={p.fighter} loadoutOverride={p.wardrobe ? parseCoopLoadout(p.wardrobe) : undefined} size={36} animate={live} />
                            </PaperSticker>
                            <View style={FLEX_MIN}>
                              <View style={st.slotNameRow}>
                                {p.role === 'host' && <Icon name="lorc/crown" size={11} color={PAPER.goldDark} noShadow />}
                                <Text style={st.slotName} numberOfLines={1}>{p.name}</Text>
                                {isMe && <Text style={st.youBadge}>YOU</Text>}
                              </View>
                              <Text style={st.slotFighter} numberOfLines={1}>{p.fighter}</Text>
                              <Text style={st.slotStatus} numberOfLines={1}>
                                {p.spectatingFight ? 'Watching fight' : !p.connected ? 'Reconnecting…' : p.role === 'host' ? 'Party Host' : isReady ? 'Ready ✓' : 'In Camp / Map'}
                              </Text>
                            </View>
                            {canKick && !confirmingKick && (
                              <TactilePressable
                                testID={`adv-coop-kick-${p.playerId}`}
                                translateY={BTN_PRESS.smallTranslateY}
                                accessibilityRole="button"
                                accessibilityLabel={`Remove ${p.name} from party`}
                                onPress={() => { sfx('click'); setConfirmKickId(p.playerId); }}
                                style={st.kickIconBtn}
                              >
                                <Icon name="lorc/cross-mark" size={10} color={PAPER.crimsonDark} noShadow />
                                <Text style={st.kickIconText}>Remove</Text>
                              </TactilePressable>
                            )}
                          </View>
                          <AnimatedDisclosure visible={confirmingKick} travelY={4}>
                            <View style={st.kickConfirmRow} testID={`adv-coop-kick-confirm-row-${p.playerId}`}>
                              <Text style={st.kickConfirmLabel} numberOfLines={1}>Remove {p.name}?</Text>
                              <View style={st.kickConfirmBtns}>
                                <TactilePressable
                                  testID={`adv-coop-kick-cancel-${p.playerId}`}
                                  translateY={BTN_PRESS.smallTranslateY}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Cancel removing ${p.name}`}
                                  onPress={() => { sfx('click'); setConfirmKickId(null); }}
                                  style={st.kickCancelBtn}
                                >
                                  <Text style={st.kickCancelText}>Cancel</Text>
                                </TactilePressable>
                                <TactilePressable
                                  testID={`adv-coop-kick-confirm-${p.playerId}`}
                                  translateY={BTN_PRESS.smallTranslateY}
                                  accessibilityRole="button"
                                  accessibilityLabel={`Confirm remove ${p.name}`}
                                  onPress={() => { sfx('back'); setConfirmKickId(null); onKickPlayer?.(p.playerId); }}
                                  style={st.kickConfirmBtn}
                                >
                                  <Text style={st.kickConfirmText}>Remove</Text>
                                </TactilePressable>
                              </View>
                            </View>
                          </AnimatedDisclosure>
                        </View>
                      );
                    })}
                    {Array.from({ length: openSlotCount }, (_, idx) => (
                      <View key={`open-${idx}`} style={st.openSlot}>
                        <CraftIcon name="people" size={16} />
                        <Text style={st.openSlotText}>Open Slot</Text>
                      </View>
                    ))}
                  </View>

                  <AnimatedDisclosure visible={confirmLeave} travelY={6}>
                    <View style={st.leaveConfirmCard} testID="adv-coop-leave-confirm-row">
                      <Text style={st.leaveConfirmText}>
                        {inActiveFight ? 'Leave the party mid-fight? Your teammates can keep fighting.' : 'Leave this party room?'}
                      </Text>
                      <View style={st.footerActions}>
                        <StitchedButton testID="adv-coop-leave-cancel" variant="cream" size="sm" label="Stay" onPress={() => { sfx('click'); setConfirmLeave(false); }} style={{ flex: 1 }} />
                        <StitchedButton testID="adv-coop-leave-confirm" variant="crimson" size="sm" label="Yes, Leave Party" onPress={() => { sfx('back'); setConfirmLeave(false); onLeaveRoom(); }} style={{ flex: 1 }} />
                      </View>
                    </View>
                  </AnimatedDisclosure>
                  {!confirmLeave && (
                    <View style={st.footerActions}>
                      {connectionState === 'error' && onReconnect ? (
                        <StitchedButton testID="adv-coop-reconnect-btn" variant="gold" size="sm" icon="lorc/return-arrow" label="Reconnect" onPress={() => { sfx('click'); onReconnect(); }} style={{ flex: 1 }} />
                      ) : !isHost ? (
                        <StitchedButton testID="adv-coop-modal-ready-btn" variant={localReady ? 'cream' : 'gold'} size="sm" icon={localReady ? 'lorc/checked-shield' : 'lorc/crossed-swords'} label={localReady ? 'Ready ✓' : "I'm Ready!"} onPress={() => { sfx('click'); onToggleReady(); }} style={{ flex: 1 }} />
                      ) : (
                        <StitchedButton testID="adv-coop-back-to-map-btn" variant="gold" size="sm" label="Pick a Level on Map" onPress={() => { sfx('confirm'); onClose(); }} style={{ flex: 1 }} />
                      )}
                      <StitchedButton
                        testID="adv-coop-leave-btn"
                        variant="crimson"
                        size="sm"
                        label="Leave Party"
                        onPress={() => {
                          sfx('click');
                          if (inActiveFight) setConfirmLeave(true);
                          else onLeaveRoom();
                        }}
                      />
                    </View>
                  )}
                  {isHost && connectedCount >= 2 && (
                    <Text style={st.leaveHelperText}>Leaving passes Host to your next teammate automatically.</Text>
                  )}
                </View>
              )}
            </ScrollView>
            </Animated.View>
          </PaperSurface>
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const st = StyleSheet.create({
  backdrop: { ...CENTER, flex: 1, padding: 14 },
  backdropScrim: { backgroundColor: 'rgba(34, 24, 16, 0.56)' },
  sheetWrap: { width: '100%', maxWidth: 460, maxHeight: '88%', position: 'relative' },
  tapeTL: { position: 'absolute', top: -6, left: 14, zIndex: 4 },
  tapeTR: { position: 'absolute', top: -6, right: 14, zIndex: 4 },
  sheetInner: { padding: 14, maxHeight: '100%' },
  sheetContentWrap: { gap: 10, maxHeight: '100%' },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  headerRight: { ...ROW, gap: 6 },
  title: { fontFamily: DISPLAY_FONT, fontSize: 18, fontWeight: '900', color: PAPER.ink },
  connBadge: paperPill('transparent', 'transparent', { gap: 4, paddingHorizontal: 7, paddingVertical: 3 }),
  connText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5 },
  closeBtn: { ...CENTER, width: 30, height: 30, borderRadius: 15, backgroundColor: PAPER.creamDeep, borderWidth: 1.5, borderColor: PAPER.kraftRim },
  scroll: { flexGrow: 0 },
  scrollContent: { gap: 10, paddingBottom: 4 },
  rulesCard: paperBox(PAPER.creamDeep, PAPER.kraftRim, 11, { padding: 9, gap: 5 }),
  ruleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  ruleText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.ink, flex: 1, lineHeight: 16 },
  ruleBold: { fontWeight: '900' },
  errorText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.crimsonDark, flex: 1 },
  noticeText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, flex: 1 },
  stack: { gap: 10 },
  dividerRow: { ...ROW, gap: 8 },
  dividerLine: { flex: 1, height: 1.5, backgroundColor: PAPER.kraftRim },
  dividerText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.9, color: PAPER.inkMuted },
  joinRow: { ...ROW, gap: 8 },
  codeHint: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.crimsonDark, textAlign: 'center' },
  codeInput: { width: 112, height: 44, backgroundColor: PAPER.stickerWhite, borderColor: PAPER.kraftRim, borderWidth: 2, borderRadius: 11, paddingHorizontal: 10, textAlign: 'center', fontFamily: MONO_FONT, fontSize: 18, fontWeight: '900', letterSpacing: 3, color: PAPER.ink },
  codeBoxInner: { ...ROW_BETWEEN, padding: 10, gap: 8, flexWrap: 'wrap' },
  codeLeft: { gap: 1 },
  codeEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 1, color: PAPER.inkMuted },
  codeBig: { fontFamily: MONO_FONT, fontSize: 24, fontWeight: '900', letterSpacing: 4, color: PAPER.ink },
  copyActions: { ...ROW, gap: 6, flexWrap: 'wrap' },
  copyChip: paperShadowBox(PAPER.stickerWhite, PAPER.kraftRim, 9, { ...ROW, gap: 4, paddingHorizontal: 9, paddingVertical: 6 }),
  copyChipPrimary: { backgroundColor: PAPER.goldBanner, borderColor: PAPER.goldDark },
  copyChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  rosterHeader: { gap: 2 },
  sectionLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.9, color: PAPER.ink },
  sectionSub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  rosterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  slotCard: paperShadowBox(PAPER.stickerWhite, PAPER.kraftRim, 11, { flexBasis: '48%', flexGrow: 1, minWidth: 165, padding: 7, gap: 6 }),
  slotMainRow: { ...ROW, gap: 7 },
  slotHost: { backgroundColor: '#FEF7DF', borderColor: PAPER.goldDark },
  slotOffline: { opacity: 0.65 },
  slotNameRow: { ...ROW, gap: 3 },
  slotName: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, flexShrink: 1 },
  youBadge: { fontFamily: BODY_FONT, fontSize: 8.5, fontWeight: '900', color: '#6D460A', backgroundColor: PAPER.goldBanner, borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1 },
  slotFighter: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '700', color: PAPER.inkMuted },
  slotStatus: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '800', color: PAPER.tealDark },
  kickIconBtn: paperPill(PAPER.roseBanner, PAPER.crimson, { gap: 3, paddingHorizontal: 6, paddingVertical: 3 }),
  kickIconText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: PAPER.crimsonDark },
  kickConfirmRow: { ...ROW_BETWEEN, gap: 6, backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson, borderWidth: 1.25, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4 },
  kickConfirmLabel: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.crimsonDark, flexShrink: 1 },
  kickConfirmBtns: { ...ROW, gap: 4 },
  kickCancelBtn: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftRim, borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  kickCancelText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: PAPER.ink },
  kickConfirmBtn: { backgroundColor: PAPER.crimson, borderColor: PAPER.crimsonDark, borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  kickConfirmText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: '#FFFFFF' },
  openSlot: { ...ROW, justifyContent: 'center', gap: 6, flexBasis: '48%', flexGrow: 1, minWidth: 150, minHeight: 50, borderRadius: 11, borderWidth: 1.5, borderStyle: 'dashed', borderColor: PAPER.kraftRim, backgroundColor: 'rgba(246, 236, 214, 0.5)', padding: 7 },
  openSlotText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkSoft },
  leaveConfirmCard: paperBox(PAPER.roseBanner, PAPER.crimson, 10, { padding: 9, gap: 7 }),
  leaveConfirmText: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.crimsonDark, textAlign: 'center' },
  leaveHelperText: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '700', color: PAPER.inkMuted, textAlign: 'center' },
  footerActions: { ...ROW, gap: 8, marginTop: 2 },
});

export default AdventureCoopModal;
