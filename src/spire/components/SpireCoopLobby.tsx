/**
 * Starfall Summit — 2–8P Co-Op Party Lobby Card.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { copyToClipboard } from '@/utils/clipboard';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, PaperRibbon, PaperSticker, PaperSurface, StitchedButton, TornBanner, WashiTape } from '@/components/papercraft';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import type { CharacterName } from '@/types';
import { buildLabCoopShareUrl, buildSummitCoopShareUrl, DEFAULT_SHARE_BASE_URL, normalizeCoopRoomCode } from '@/adventure/dailySeed';
import { AnimatedDisclosure } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { formatAscensionDescription } from '../data/displayCopy';
import { scaleFoeHpForParty } from '../engine/bridge';
import type { SpireCoopConnectionState, SpireCoopPartySize, SpireCoopPlayerView } from '../types';
import { SpireFighterPicker } from './SpireFighterPicker';
import { SpireCrossfadeSwap, SpireLightweightBreath, SpireStatPop, SpireTactilePressable } from './SpireMotion';
import { spireUiStyles } from './spireUi';

export interface SpireCoopLobbyProps {
  roomCode: string | null;
  connectionState: SpireCoopConnectionState;
  errorMessage?: string | null;
  isHost: boolean;
  localPlayer: SpireCoopPlayerView | null;
  allyPlayer: SpireCoopPlayerView | null;
  allyPlayers?: readonly SpireCoopPlayerView[];
  selectedFighter: CharacterName;
  fighterWins?: Readonly<Record<string, number>>;
  ascension?: number;
  maxSelectableAsc?: number;
  initialCoopCode?: string;
  coopServer?: string;
  canStartClimb: boolean;
  startingClimb?: boolean;
  mode?: 'summit' | 'lab';
  hideAscension?: boolean;
  /** What the party is about to play, under the seats (Summit Peak's difficulty). */
  partySettings?: React.ReactNode;
  title?: string;
  subtitle?: string;
  rulesSummary?: readonly { icon: IconName; color: string; text: string }[];
  renderFighterPicker?: () => React.ReactNode;
  startButtonLabel?: string;
  onSelectFighter: (fighter: CharacterName) => void;
  onChangeAscension?: (next: number) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onKickPlayer?: (playerId: string) => void;
  onClearError?: () => void;
  onToggleReady: () => void;
  onStartClimb: () => void;
}

const resolveInviteBaseUrl = (): string => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}${(window.location.pathname || '').replace(/\/+$/, '')}`;
  }
  return DEFAULT_SHARE_BASE_URL;
};

const CONNECTION_BADGE: Record<SpireCoopConnectionState, { label: string; bg: string; fg: string; border: string }> = {
  idle: { label: 'OFFLINE', bg: PAPER.creamMuted, fg: PAPER.inkMuted, border: PAPER.kraftDark },
  creating: { label: 'CREATING…', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark },
  connecting: { label: 'CONNECTING…', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark },
  connected: { label: 'CONNECTED', bg: PAPER.sageHeader, fg: PAPER.tealDark, border: PAPER.teal },
  reconnecting: { label: 'RECONNECTING…', bg: PAPER.roseBanner, fg: '#9A3412', border: PAPER.terracotta },
  error: { label: 'OFFLINE', bg: PAPER.roseBanner, fg: PAPER.crimsonDark, border: PAPER.crimson },
};

const PartySlotCard: React.FC<{
  testID?: string;
  roleLabel: string;
  fighter?: CharacterName;
  ready: boolean;
  isLocal?: boolean;
  statusText: string;
  statusTestID?: string;
  compact: boolean;
  playerId?: string;
  playerName?: string;
  canKick?: boolean;
  confirmingKick?: boolean;
  onRequestKick?: () => void;
  onCancelKick?: () => void;
  onConfirmKick?: () => void;
}> = ({
  testID, roleLabel, fighter, ready, isLocal = false, statusText, statusTestID, compact,
  playerId, playerName, canKick, confirmingKick, onRequestKick, onCancelKick, onConfirmKick,
}) => (
  <View testID={testID} style={[st.playerSlot, compact && st.playerSlotCompact, ready && st.playerSlotReady, !fighter && st.playerSlotEmpty]}>
    <View style={st.roleRow}>
      <Text style={st.roleTag}>{roleLabel}</Text>
      <View style={st.roleRight}>
        {ready && <View style={st.readyMiniBadge}><Text style={st.readyMiniText}>READY</Text></View>}
        {canKick && !confirmingKick && playerId && onRequestKick && (
          <SpireTactilePressable
            testID={`coop-kick-${playerId}`}
            small
            accessibilityRole="button"
            accessibilityLabel={`Remove ${playerName ?? 'teammate'} from party`}
            onPress={() => { sfx('click'); onRequestKick(); }}
            style={st.kickChipBtn}
          >
            <Icon name="lorc/cross-mark" size={9} color={PAPER.crimsonDark} noShadow />
            <Text style={st.kickChipText}>Remove</Text>
          </SpireTactilePressable>
        )}
      </View>
    </View>
    {fighter ? (
      <>
        <SpireLightweightBreath keySeed={`lobby-${roleLabel}-${fighter}`} size={compact ? 40 : 48} active={isLocal} subtle>
          <PaperSticker borderPx={2}>
            <FighterAvatar character={fighter} size={compact ? 40 : 48} mood={ready ? 'victory' : 'anticipation'} lightweight animate={false} framed />
          </PaperSticker>
        </SpireLightweightBreath>
        <Text style={st.slotName} numberOfLines={1}>{fighter}</Text>
      </>
    ) : (
      <View style={[st.emptyAvatar, compact && st.emptyAvatarCompact]}>
        <CraftIcon name="people" size={compact ? 22 : 26} />
      </View>
    )}
    <Text testID={statusTestID} style={st.slotStatus} numberOfLines={2}>{statusText}</Text>
    <AnimatedDisclosure visible={Boolean(confirmingKick && playerId && onCancelKick && onConfirmKick)}>
      {playerId && onCancelKick && onConfirmKick && (
        <View style={st.kickConfirmBox} testID={`coop-kick-confirm-row-${playerId}`}>
          <Text style={st.kickConfirmTitle} numberOfLines={1}>Remove {playerName ?? 'teammate'}?</Text>
          <View style={st.kickConfirmActions}>
            <SpireTactilePressable
              testID={`coop-kick-cancel-${playerId}`}
              small
              accessibilityRole="button"
              onPress={() => { sfx('click'); onCancelKick(); }}
              style={st.kickCancelBtn}
            >
              <Text style={st.kickCancelText}>Cancel</Text>
            </SpireTactilePressable>
            <SpireTactilePressable
              testID={`coop-kick-confirm-${playerId}`}
              small
              accessibilityRole="button"
              onPress={() => { sfx('back'); onConfirmKick(); }}
              style={st.kickConfirmBtn}
            >
              <Text style={st.kickConfirmText}>Remove</Text>
            </SpireTactilePressable>
          </View>
        </View>
      )}
    </AnimatedDisclosure>
  </View>
);

const SpireCoopLobby: React.FC<SpireCoopLobbyProps> = ({
  roomCode,
  connectionState,
  errorMessage,
  isHost,
  localPlayer,
  allyPlayer,
  allyPlayers,
  selectedFighter,
  fighterWins,
  ascension = 0,
  maxSelectableAsc = 0,
  initialCoopCode,
  coopServer,
  canStartClimb,
  startingClimb = false,
  mode = 'summit',
  hideAscension = false,
  title,
  subtitle,
  rulesSummary,
  renderFighterPicker,
  partySettings,
  startButtonLabel,
  onSelectFighter,
  onChangeAscension,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onKickPlayer,
  onToggleReady,
  onStartClimb,
}) => {
  const [joinInput, setJoinInput] = useState<string>(() => normalizeCoopRoomCode(initialCoopCode) ?? '');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [confirmKickId, setConfirmKickId] = useState<string | null>(null);
  const didAutoJoinRef = useRef<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const normalized = normalizeCoopRoomCode(initialCoopCode);
    if (!normalized) return;
    setJoinInput(normalized);
    if (!roomCode && connectionState === 'idle' && didAutoJoinRef.current !== normalized) {
      didAutoJoinRef.current = normalized;
      onJoinRoom(normalized);
    }
  }, [initialCoopCode, roomCode, connectionState, onJoinRoom]);

  useEffect(() => { setCopiedInvite(false); setConfirmKickId(null); }, [roomCode]);
  useEffect(() => () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); }, []);

  const inviteUrl = useMemo(() => {
    if (!roomCode) return '';
    const opts = { code: roomCode, baseUrl: resolveInviteBaseUrl(), coopServer };
    return mode === 'lab' ? buildLabCoopShareUrl(opts) : buildSummitCoopShareUrl(opts);
  }, [roomCode, coopServer, mode]);

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    await copyToClipboard(inviteUrl);
    sfx('click');
    setCopiedInvite(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedInvite(false), 3000);
  };

  const normalizedInput = normalizeCoopRoomCode(joinInput);
  const hasAmbiguousCodeChar = /[01IO]/i.test(joinInput);
  const busyConnecting = connectionState === 'creating' || connectionState === 'connecting';
  const connStyle = CONNECTION_BADGE[connectionState];
  const localReady = Boolean(localPlayer?.ready);
  const alliesList = useMemo(() => (allyPlayers ? [...allyPlayers] : allyPlayer ? [allyPlayer] : []), [allyPlayers, allyPlayer]);
  const partySize = Math.max(1, Math.min(COOP_MAX_PLAYERS, 1 + alliesList.length)) as SpireCoopPartySize;
  const foeHpScale = scaleFoeHpForParty(100, partySize >= 2 ? partySize : 2) / 100;
  const displayLocalFighter = localPlayer?.fighter ?? selectedFighter;
  const allAlliesReady = alliesList.length >= 1 && alliesList.every(a => a.ready && a.connected);
  const effectiveCanStart = canStartClimb || Boolean(isHost && connectionState === 'connected' && allAlliesReady);
  const visibleAllySlots = Math.min(COOP_MAX_PLAYERS - 1, Math.max(3, alliesList.length + (alliesList.length < COOP_MAX_PLAYERS - 1 ? 1 : 0)));
  const isLargeParty = visibleAllySlots > 3;

  useEffect(() => {
    if (confirmKickId && !alliesList.some(a => a.playerId === confirmKickId)) setConfirmKickId(null);
  }, [alliesList, confirmKickId]);

  return (
    <View style={st.stack} testID="coop-lobby">
      <View style={st.cardWrap}>
        <WashiTape variant="cream" angle={-22} width={44} height={14} style={st.tapeTL} />
        <WashiTape variant="kraft" angle={20} width={44} height={14} style={st.tapeTR} />
        <PaperSurface tone="cream" stitched elevation="md" radius={14} borderWidth={2} borderColor={PAPER.kraftRim} contentStyle={st.cardInner}>
          <View style={st.headerRow}>
            <View style={st.headMeta}>
              <PaperRibbon tone="gold" size="xs" notches="right" stitched label={`2–${COOP_MAX_PLAYERS}P CO-OP PARTY`} />
              <Text style={st.title}>{title ?? 'Starfall Party Climb'}</Text>
              <Text style={st.sub}>
                {subtitle ?? `Shared boss HP & battle timer, 2×–${COOP_MAX_PLAYERS}× scaling, personal Counter-Parries, shared Synergy & survive-to-revive!`}
              </Text>
            </View>
            {(connectionState !== 'idle' || Boolean(roomCode)) && (
              <View testID="coop-connection-status" style={[st.connBadge, { backgroundColor: connStyle.bg, borderColor: connStyle.border }]}>
                <Icon name={connectionState === 'connected' ? 'lorc/linked-rings' : 'lorc/hourglass'} size={11} color={connStyle.fg} noShadow />
                <Text style={[st.connText, { color: connStyle.fg }]}>{connStyle.label}</Text>
              </View>
            )}
          </View>

          {(!rulesSummary || rulesSummary.length > 0) && (
            <View style={st.rulesBox} testID="coop-rules-summary">
              {rulesSummary ? (
                rulesSummary.map((rule, idx) => (
                  <View key={`${rule.icon}-${idx}`} style={st.ruleRow}>
                    <Icon name={rule.icon} size={13} color={rule.color} noShadow />
                    <Text style={st.ruleText}>{rule.text}</Text>
                  </View>
                ))
              ) : (
                <>
                  <View style={st.ruleRow}>
                    <Icon name="delapouite/present" size={13} color="#6D28D9" noShadow />
                    <Text style={st.ruleText}><Text style={st.ruleBold}>Quick-Gifts:</Text>{' Every 3 matches charges a partner gift (Send Wild or +1\u00A0♥).'}</Text>
                  </View>
                  <View style={st.ruleRow}>
                    <Icon name="delapouite/bird-cage" size={13} color="#9A4E16" noShadow />
                    <Text style={st.ruleText}>
                      <Text style={st.ruleBold}>Knockout &amp; Revive:</Text>{' If a climber hits 0\u00A0♥, they sit out the fight — win with any survivor and they return at 1\u00A0♥!'}
                    </Text>
                  </View>
                </>
              )}
            </View>
          )}

          <AnimatedDisclosure visible={Boolean(errorMessage)}>
            {errorMessage ? (
              <TornBanner tone="rose" icon="lorc/laser-warning" testID="coop-error-banner">
                <Text style={st.errorText}>{errorMessage}</Text>
              </TornBanner>
            ) : null}
          </AnimatedDisclosure>

          <SpireCrossfadeSwap swapKey={roomCode ? 'room' : 'entry'} fast>
          {!roomCode ? (
            <View style={st.entryWrap}>
              <StitchedButton
                testID="coop-create-btn"
                variant="gold"
                size="md"
                fullWidth
                staples
                label={connectionState === 'creating' ? 'Creating Room…' : 'Create Co-Op Room'}
                craftIcon="people"
                disabled={busyConnecting}
                onPress={() => { sfx('confirm'); onCreateRoom(); }}
              />
              <View style={st.dividerRow}>
                <View style={st.dividerLine} />
                <Text style={st.dividerText}>OR JOIN A PARTY</Text>
                <View style={st.dividerLine} />
              </View>
              <View style={st.joinRow}>
                <TextInput
                  testID="coop-join-input"
                  value={joinInput}
                  onChangeText={val => setJoinInput(val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))}
                  placeholder="K7NP"
                  placeholderTextColor={PAPER.inkSoft}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  style={st.codeInput}
                  accessibilityLabel="4-character room code"
                />
                <StitchedButton
                  testID="coop-join-btn"
                  variant="cream"
                  size="md"
                  fullWidth
                  label={connectionState === 'connecting' ? 'Joining…' : 'Join Room'}
                  disabled={!normalizedInput || busyConnecting}
                  onPress={() => { if (!normalizedInput) return; sfx('confirm'); onJoinRoom(normalizedInput); }}
                  style={spireUiStyles.flexOne}
                />
              </View>
              {hasAmbiguousCodeChar ? (
                <Text testID="coop-code-hint" style={st.codeHint}>Room codes never use 0, 1, I, or O.</Text>
              ) : null}
            </View>
          ) : (
            <View style={st.roomWrap}>
              <View style={st.codeTapeHost}>
                <WashiTape variant="gold" angle={-2} width={58} height={14} style={st.codeTape} />
                <PaperSurface tone="creamDeep" stitched stitchColor="rgba(169, 125, 22, 0.35)" borderColor={PAPER.goldDark} borderWidth={2} radius={12} elevation="sm" contentStyle={st.codeBannerInner}>
                  <View style={st.gap2}>
                    <Text style={st.codeEyebrow}>ROOM CODE</Text>
                    <SpireStatPop value={roomCode}><Text testID="coop-room-code" style={st.codeBig}>{roomCode}</Text></SpireStatPop>
                  </View>
                  <View style={st.codeActions}>
                    <StitchedButton testID="coop-copy-invite-btn" variant="gold" size="sm" icon="lorc/scroll-unfurled" label={copiedInvite ? 'Copied ✓' : 'Copy Invite Link'} onPress={() => void handleCopyInvite()} />
                    <StitchedButton testID="coop-leave-btn" variant="crimson" size="sm" label="Leave Party" onPress={() => { sfx('click'); onLeaveRoom(); }} />
                  </View>
                </PaperSurface>
              </View>

              <Text testID="coop-invite-url" style={st.invitePreview} numberOfLines={1} selectable>{inviteUrl}</Text>

              <View style={st.partyGrid} testID="coop-party-grid">
                <PartySlotCard
                  roleLabel={isHost ? 'HOST · YOU' : 'GUEST · YOU'}
                  fighter={displayLocalFighter}
                  ready={localReady}
                  isLocal
                  statusText={localReady ? 'Ready to climb ✓' : 'Tap Ready Up when set'}
                  compact={isLargeParty}
                />
                {Array.from({ length: visibleAllySlots }, (_, idx) => {
                  const ally = alliesList[idx] ?? null;
                  const slotNum = idx + 2;
                  const statusText = !ally
                    ? idx === 0 ? 'Waiting for ally to join…' : `Open slot (up to ${COOP_MAX_PLAYERS}P)`
                    : !ally.connected ? `${ally.name} · Reconnecting…` : ally.ready ? `${ally.name} · Ready ✓` : `${ally.name} · Choosing fighter…`;
                  return (
                    <PartySlotCard
                      key={ally?.playerId ?? `open-slot-${slotNum}`}
                      testID={`coop-party-slot-${slotNum}`}
                      roleLabel={ally ? (ally.role === 'host' ? 'HOST · ALLY' : `ALLY ${idx + 1}`) : slotNum === 2 ? 'PARTNER SLOT' : `OPEN ${slotNum}P`}
                      fighter={ally?.fighter}
                      ready={Boolean(ally?.ready && ally.connected)}
                      statusText={statusText}
                      statusTestID={idx === 0 ? 'coop-ally-status' : `coop-ally-status-${slotNum}`}
                      compact={isLargeParty}
                      playerId={ally?.playerId}
                      playerName={ally?.name}
                      canKick={Boolean(isHost && ally && onKickPlayer)}
                      confirmingKick={Boolean(isHost && ally && confirmKickId === ally.playerId)}
                      onRequestKick={ally ? () => setConfirmKickId(ally.playerId) : undefined}
                      onCancelKick={() => setConfirmKickId(null)}
                      onConfirmKick={ally ? () => { setConfirmKickId(null); onKickPlayer?.(ally.playerId); } : undefined}
                    />
                  );
                })}
              </View>

              <TornBanner tone="gold" icon="lorc/crossed-swords" testID="coop-scaling-pill" contentStyle={st.scalingBannerInner}>
                <Text style={st.scalingPillText}>
                  {partySize >= 2 ? `${partySize}P Party · ${foeHpScale}× Foe HP` : `Waiting for 1–${COOP_MAX_PLAYERS - 1} allies · 2×–${COOP_MAX_PLAYERS}× Foe HP`}
                </Text>
              </TornBanner>

              {partySettings}

              {!hideAscension && (
                <View style={st.ascMiniCard} testID="coop-asc-card">
                  <View style={st.ascMiniRow}>
                    <Text style={st.ascMiniLabel}>ASCENSION</Text>
                    {isHost && onChangeAscension && maxSelectableAsc > 0 ? (
                      <View style={st.ascMiniControls}>
                        <SpireTactilePressable
                          testID="coop-asc-down"
                          small
                          disabled={ascension <= 0}
                          onPress={() => { sfx('click'); onChangeAscension(Math.max(0, ascension - 1)); }}
                          style={[st.ascStepBtn, ascension <= 0 && { opacity: 0.35 }]}
                        >
                          <Text style={st.ascStepText}>−</Text>
                        </SpireTactilePressable>
                        <SpireStatPop value={ascension}>
                          <Text testID="coop-asc-value" style={st.ascMiniVal}>A{ascension}</Text>
                        </SpireStatPop>
                        <SpireTactilePressable
                          testID="coop-asc-up"
                          small
                          disabled={ascension >= maxSelectableAsc}
                          onPress={() => { sfx('click'); onChangeAscension(Math.min(maxSelectableAsc, ascension + 1)); }}
                          style={[st.ascStepBtn, ascension >= maxSelectableAsc && { opacity: 0.35 }]}
                        >
                          <Text style={st.ascStepText}>+</Text>
                        </SpireTactilePressable>
                      </View>
                    ) : (
                      <SpireStatPop value={ascension}>
                        <Text testID="coop-asc-value" style={st.ascMiniVal}>A{ascension}</Text>
                      </SpireStatPop>
                    )}
                  </View>
                  <Text testID="coop-asc-desc" style={st.ascMiniDesc}>
                    {ascension > 0 ? `A${ascension}: ${formatAscensionDescription(ascension)}` : formatAscensionDescription(0)}
                  </Text>
                  {ascension > 1 && <Text style={st.ascStackNote}>Cumulative: Ascensions 1–{ascension} all stack together.</Text>}
                </View>
              )}

              <View style={st.actionRow}>
                <StitchedButton
                  testID="coop-ready-btn"
                  variant={localReady ? 'teal' : 'cream'}
                  size="md"
                  fullWidth
                  label={localReady ? 'Ready ✓' : 'Ready Up'}
                  icon="lorc/checked-shield"
                  disabled={connectionState !== 'connected'}
                  onPress={() => { sfx('click'); onToggleReady(); }}
                  style={spireUiStyles.flexOne}
                />
                {isHost && (
                  <StitchedButton
                    testID="coop-start-btn"
                    variant="gold"
                    size="md"
                    fullWidth
                    label={startingClimb ? 'Launching…' : (startButtonLabel ?? (partySize >= 2 ? `Start ${partySize}P Climb` : 'Start Co-Op Climb'))}
                    icon="lorc/mountaintop"
                    disabled={!effectiveCanStart || startingClimb}
                    onPress={() => { sfx('confirm'); onStartClimb(); }}
                    style={spireUiStyles.flexOne}
                  />
                )}
              </View>

              {isHost && !effectiveCanStart && (
                <Text style={st.guestHint} testID="coop-host-hint">
                  {partySize < 2
                    ? 'Share your room code or invite link — once an ally joins & taps Ready Up, you can launch!'
                    : 'Waiting for all teammates to tap Ready Up before launching…'}
                </Text>
              )}

              {!isHost && (
                <Text style={st.guestHint}>
                  {localReady && allAlliesReady && partySize >= 2
                    ? `All ${partySize} climbers ready! Waiting for Host to launch…`
                    : localReady && !allAlliesReady
                      ? 'Waiting for allies to ready up…'
                      : 'Pick your climber and tap Ready Up when set.'}
                </Text>
              )}
            </View>
          )}
          </SpireCrossfadeSwap>
        </PaperSurface>
      </View>

      {renderFighterPicker ? (
        renderFighterPicker()
      ) : (
        <SpireFighterPicker
          selectedFighter={displayLocalFighter}
          fighterWins={fighterWins}
          onSelectFighter={next => { sfx('click'); onSelectFighter(next); }}
          testIdPrefix="coop-fighter"
          kitTestID="coop-fighter-kit"
          title="YOUR CO-OP CLIMBER"
          darkFrame
          compactTiles
          showSummitBonus={false}
        />
      )}
    </View>
  );
};

const st = StyleSheet.create({
  gap2: { gap: 2 },
  stack: { gap: 12 },
  cardWrap: { position: 'relative', paddingTop: 5 },
  tapeTL: { position: 'absolute', top: -1, left: 6, zIndex: 10 },
  tapeTR: { position: 'absolute', top: -1, right: 6, zIndex: 10 },
  cardInner: { padding: 15, gap: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  headMeta: { flex: 1, minWidth: 0, gap: 4 },
  title: { fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.ink, marginTop: 2 },
  sub: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '600', color: PAPER.inkMuted, lineHeight: 16 },
  rulesBox: { backgroundColor: PAPER.creamDeep, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: PAPER.kraftDark, paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  ruleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  ruleText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '600', color: PAPER.ink, lineHeight: 15 },
  ruleBold: { fontWeight: '900', color: PAPER.ink },
  connBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, borderWidth: 1.5, borderStyle: 'dashed', paddingHorizontal: 8, paddingVertical: 4 },
  connText: { fontFamily: BODY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  errorText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.crimsonDark },
  entryWrap: { gap: 10 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dividerLine: { flex: 1, height: 0, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: PAPER.kraftDark },
  dividerText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', letterSpacing: 1, color: PAPER.inkMuted },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  codeHint: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.crimsonDark, textAlign: 'center' },
  codeInput: { width: 108, height: 46, borderRadius: 9, borderWidth: 2, borderColor: PAPER.kraftRim, backgroundColor: PAPER.creamDeep, fontFamily: MONO_FONT, fontSize: 18, fontWeight: '900', letterSpacing: 3, color: PAPER.ink, textAlign: 'center', paddingHorizontal: 8 },
  roomWrap: { gap: 10 },
  codeTapeHost: { position: 'relative', paddingTop: 6 },
  codeTape: { position: 'absolute', top: 0, alignSelf: 'center', zIndex: 8 },
  codeBannerInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, paddingHorizontal: 13, paddingVertical: 10 },
  codeEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 1.2, color: '#7C510C' },
  codeBig: { fontFamily: MONO_FONT, fontSize: 26, fontWeight: '900', letterSpacing: 4, color: PAPER.ink },
  codeActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  invitePreview: { fontSize: 10, fontFamily: MONO_FONT, color: PAPER.inkMuted, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.kraftDark, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 4 },
  partyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  playerSlot: { flexBasis: '47%', flexGrow: 1, minWidth: 132, alignItems: 'center', gap: 4, backgroundColor: PAPER.creamDeep, borderRadius: 12, borderWidth: 2, borderBottomWidth: 3, borderColor: PAPER.kraftDark, padding: 9, ...PAPER_SHADOW.sm },
  playerSlotCompact: { padding: 7, gap: 3 },
  scalingBannerInner: { justifyContent: 'center', paddingVertical: 5 },
  scalingPillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: '#6D460A', fontVariant: ['tabular-nums'], flexShrink: 1 },
  playerSlotReady: { backgroundColor: '#EBF6F0', borderColor: PAPER.teal, borderWidth: 2, borderBottomWidth: 3.5 },
  playerSlotEmpty: { borderStyle: 'dashed', borderBottomWidth: 2 },
  roleRow: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  roleRight: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  roleTag: { fontFamily: DISPLAY_FONT, fontSize: 9, fontWeight: '900', letterSpacing: 0.7, color: PAPER.inkMuted },
  readyMiniBadge: { backgroundColor: PAPER.teal, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  readyMiniText: { fontFamily: BODY_FONT, fontSize: 8, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.4 },
  kickChipBtn: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson, borderWidth: 1, borderRadius: 999, paddingHorizontal: 5, paddingVertical: 1.5 },
  kickChipText: { fontFamily: DISPLAY_FONT, fontSize: 8.5, fontWeight: '900', color: PAPER.crimsonDark },
  kickConfirmBox: { width: '100%', backgroundColor: PAPER.roseBanner, borderColor: PAPER.crimson, borderWidth: 1.25, borderRadius: 8, padding: 6, gap: 4, marginTop: 2 },
  kickConfirmTitle: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '900', color: PAPER.crimsonDark, textAlign: 'center' },
  kickConfirmActions: { flexDirection: 'row', justifyContent: 'center', gap: 5 },
  kickCancelBtn: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftRim, borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2.5 },
  kickCancelText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: PAPER.ink },
  kickConfirmBtn: { backgroundColor: PAPER.crimson, borderColor: PAPER.crimsonDark, borderWidth: 1, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2.5 },
  kickConfirmText: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', color: '#FFFFFF' },
  emptyAvatar: { width: 54, height: 54, borderRadius: 27, borderWidth: 2, borderStyle: 'dashed', borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream, alignItems: 'center', justifyContent: 'center' },
  emptyAvatarCompact: { width: 46, height: 46, borderRadius: 23 },
  slotName: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  slotStatus: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '700', color: PAPER.inkMuted, textAlign: 'center' },
  ascMiniCard: { backgroundColor: PAPER.creamDeep, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: PAPER.kraftDark, paddingHorizontal: 10, paddingVertical: 8, gap: 4 },
  ascMiniRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  ascMiniDesc: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.ink, lineHeight: 15 },
  ascStackNote: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '800', color: '#8A5A10' },
  ascMiniLabel: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 1, color: PAPER.ink },
  ascMiniControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ascStepBtn: { width: 30, height: 30, borderRadius: 7, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.goldEdge, backgroundColor: PAPER.gold, alignItems: 'center', justifyContent: 'center' },
  ascStepText: { fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: PAPER.ink, lineHeight: 18 },
  ascMiniVal: { fontFamily: MONO_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink, minWidth: 28, textAlign: 'center' },
  actionRow: { flexDirection: 'row', gap: 8 },
  guestHint: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.inkMuted, textAlign: 'center' },
});

export default SpireCoopLobby;
