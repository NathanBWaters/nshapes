/**
 * Starfall Summit — 2P Co-Op Duo Lobby Card.
 *
 * Tactile tabletop storybook room creation & join flow:
 *  - Create Duo Room (4-char room code pill + 1-tap Copy Invite Link via expo-clipboard)
 *  - Join Room (4-char input + Join button; auto-joins if `initialCoopCode` came from URL)
 *  - Both players' live animated FighterAvatars, fighter picker, Ready toggle,
 *    connection status badge, and Host "Start Duo Climb" button once both are ready.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import Icon from '@/components/Icon';
import { copyToClipboard } from '@/utils/clipboard';
import { FighterAvatar } from '@/components/fighters';
import { COLORS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import type { CharacterName } from '@/types';
import {
  buildSummitCoopShareUrl,
  DEFAULT_SHARE_BASE_URL,
  normalizeCoopRoomCode,
} from '@/adventure/dailySeed';
import { sfx } from '@/audio';
import { Btn, Eyebrow, INK, TONE } from '@/adventure/components/ui';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { formatAscensionDescription } from '../data/displayCopy';
import { scaleFoeHpForParty } from '../engine/bridge';
import type { SpireCoopConnectionState, SpireCoopPartySize, SpireCoopPlayerView } from '../types';
import { SpireFighterPicker } from './SpireFighterPicker';
import {
  SpireStatPop,
  SpireTactilePressable,
} from './SpireMotion';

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
  ascension: number;
  maxSelectableAsc: number;
  initialCoopCode?: string;
  coopServer?: string;
  canStartClimb: boolean;
  onSelectFighter: (fighter: CharacterName) => void;
  onChangeAscension?: (next: number) => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onStartClimb: () => void;
}

const resolveInviteBaseUrl = (): string => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    const cleanPath = (window.location.pathname || '').replace(/\/+$/, '');
    return `${window.location.origin}${cleanPath}`;
  }
  return DEFAULT_SHARE_BASE_URL;
};

const CONNECTION_BADGE: Record<
  SpireCoopConnectionState,
  { label: string; bg: string; fg: string; border: string }
> = {
  idle: { label: 'OFFLINE', bg: COLORS.paperBeige, fg: TONE.spent, border: '#B8B0A4' },
  creating: { label: 'CREATING…', bg: '#FEF3C7', fg: '#92400E', border: '#D97706' },
  connecting: { label: 'CONNECTING…', bg: '#FEF3C7', fg: '#92400E', border: '#D97706' },
  connected: { label: 'CONNECTED', bg: '#CCFBF1', fg: '#0F766E', border: '#0F766E' },
  reconnecting: { label: 'RECONNECTING…', bg: '#FFEDD5', fg: '#C2410C', border: '#EA580C' },
  error: { label: 'OFFLINE', bg: '#FEE2E2', fg: '#991B1B', border: '#DC2626' },
};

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
  ascension,
  maxSelectableAsc,
  initialCoopCode,
  coopServer,
  canStartClimb,
  onSelectFighter,
  onChangeAscension,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onStartClimb,
}) => {
  const [joinInput, setJoinInput] = useState<string>(() => normalizeCoopRoomCode(initialCoopCode) ?? '');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const didAutoJoinRef = useRef<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const normalized = normalizeCoopRoomCode(initialCoopCode);
    if (normalized) {
      setJoinInput(normalized);
      if (!roomCode && connectionState === 'idle' && didAutoJoinRef.current !== normalized) {
        didAutoJoinRef.current = normalized;
        onJoinRoom(normalized);
      }
    }
  }, [initialCoopCode, roomCode, connectionState, onJoinRoom]);

  useEffect(() => {
    setCopiedInvite(false);
  }, [roomCode]);

  useEffect(
    () => () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    },
    []
  );

  const inviteUrl = useMemo(() => {
    if (!roomCode) return '';
    return buildSummitCoopShareUrl({
      code: roomCode,
      baseUrl: resolveInviteBaseUrl(),
      coopServer,
    });
  }, [roomCode, coopServer]);

  const handleCopyInvite = async () => {
    if (!inviteUrl) return;
    await copyToClipboard(inviteUrl);
    sfx('click');
    setCopiedInvite(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedInvite(false), 3000);
  };

  const normalizedInput = normalizeCoopRoomCode(joinInput);
  const busyConnecting = connectionState === 'creating' || connectionState === 'connecting';
  const connStyle = CONNECTION_BADGE[connectionState];

  const localReady = Boolean(localPlayer?.ready);
  const alliesList = useMemo(
    () => (allyPlayers ? [...allyPlayers] : allyPlayer ? [allyPlayer] : []),
    [allyPlayers, allyPlayer]
  );
  const partySize = Math.max(1, Math.min(COOP_MAX_PLAYERS, 1 + alliesList.length)) as SpireCoopPartySize;
  const foeHpScale = scaleFoeHpForParty(100, partySize >= 2 ? partySize : 2) / 100;
  const displayLocalFighter = localPlayer?.fighter ?? selectedFighter;
  const allAlliesReady = alliesList.length >= 1 && alliesList.every(a => a.ready && a.connected);
  const visibleAllySlots = Math.min(
    COOP_MAX_PLAYERS - 1,
    Math.max(3, alliesList.length + (alliesList.length < COOP_MAX_PLAYERS - 1 ? 1 : 0))
  );
  const isLargeParty = visibleAllySlots > 3;

  const renderAllyStatusText = (ally: SpireCoopPlayerView | null, slotIndex: number): string => {
    if (!ally) {
      return slotIndex === 1 ? 'Waiting for ally to join…' : `Open slot (up to ${COOP_MAX_PLAYERS}P)`;
    }
    if (!ally.connected) return `${ally.name} · Reconnecting…`;
    if (ally.ready) return `${ally.name} · Ready ✓`;
    return `${ally.name} · Choosing fighter…`;
  };

  return (
    <View style={st.stack} testID="coop-lobby">
      {/* Lobby Hero & Connection Header */}
      <View style={st.card}>
        <View style={st.headerRow}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Eyebrow text={`2–${COOP_MAX_PLAYERS}P CO-OP PARTY`} color={COLORS.actionYellow} />
            <Text style={st.title}>Starfall Party Climb</Text>
            <Text style={st.sub}>
              Shared boss HP &amp; battle timer, 2×–{COOP_MAX_PLAYERS}× scaling, personal Counter-Parries, shared Synergy &amp; survive-to-revive!
            </Text>
          </View>
          <View
            testID="coop-connection-status"
            style={[
              st.connBadge,
              { backgroundColor: connStyle.bg, borderColor: connStyle.border },
            ]}
          >
            <Icon
              name={connectionState === 'connected' ? 'lorc/linked-rings' : 'lorc/hourglass'}
              size={11}
              color={connStyle.fg}
              noShadow
            />
            <Text style={[st.connText, { color: connStyle.fg }]}>{connStyle.label}</Text>
          </View>
        </View>

        <View style={st.rulesBox} testID="coop-rules-summary">
          <View style={st.ruleRow}>
            <Icon name="delapouite/present" size={13} color="#6D28D9" noShadow />
            <Text style={st.ruleText}>
              <Text style={st.ruleBold}>Quick-Gifts:</Text> Every 3 matches charges a partner gift (Send Wild or +1 ♥).
            </Text>
          </View>
          <View style={st.ruleRow}>
            <Icon name="delapouite/bird-cage" size={13} color="#B45309" noShadow />
            <Text style={st.ruleText}>
              <Text style={st.ruleBold}>Knockout &amp; Revive:</Text> If a climber hits 0 ♥, they sit out the fight — win with any survivor and they return at 1 ♥!
            </Text>
          </View>
        </View>

        {errorMessage ? (
          <View style={st.errorBox} testID="coop-error-banner">
            <Icon name="lorc/laser-warning" size={14} color="#991B1B" noShadow />
            <Text style={st.errorText}>{errorMessage}</Text>
          </View>
        ) : null}

        {!roomCode ? (
          /* Entry state: Create or Join a Duo Room */
          <View style={st.entryWrap}>
            <Btn
              testID="coop-create-btn"
              label={connectionState === 'creating' ? 'Creating Room…' : 'Create Co-Op Room'}
              icon="lorc/two-shadows"
              disabled={busyConnecting}
              onPress={() => {
                sfx('confirm');
                onCreateRoom();
              }}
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
                onChangeText={val =>
                  setJoinInput(val.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4))
                }
                placeholder="FOX7"
                placeholderTextColor={TONE.spent}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={4}
                style={st.codeInput}
                accessibilityLabel="4-character room code"
              />
              <Btn
                testID="coop-join-btn"
                label={connectionState === 'connecting' ? 'Joining…' : 'Join Room'}
                variant="secondary"
                disabled={!normalizedInput || busyConnecting}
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
          /* Active Room State: Room Code Pill + Invite Link + Dual Fighter Stage */
          <View style={st.roomWrap}>
            <View style={st.codeBanner}>
              <View style={{ gap: 2 }}>
                <Text style={st.codeEyebrow}>ROOM CODE</Text>
                <SpireStatPop value={roomCode}>
                  <Text testID="coop-room-code" style={st.codeBig}>
                    {roomCode}
                  </Text>
                </SpireStatPop>
              </View>
              <View style={st.codeActions}>
                <SpireTactilePressable
                  testID="coop-copy-invite-btn"
                  small
                  onPress={handleCopyInvite}
                  style={st.copyBtn}
                >
                  <Icon name="lorc/scroll-unfurled" size={14} color={INK} noShadow />
                  <Text style={st.copyBtnText}>
                    {copiedInvite ? 'Copied ✓' : 'Copy Invite Link'}
                  </Text>
                </SpireTactilePressable>
                <SpireTactilePressable
                  testID="coop-leave-btn"
                  small
                  onPress={() => {
                    sfx('click');
                    onLeaveRoom();
                  }}
                  style={st.leaveBtn}
                >
                  <Text style={st.leaveBtnText}>Leave</Text>
                </SpireTactilePressable>
              </View>
            </View>

            <Text testID="coop-invite-url" style={st.invitePreview} numberOfLines={1} selectable>
              {inviteUrl}
            </Text>

            {/* 2–8 Player Party Grid */}
            <View style={st.partyGrid} testID="coop-party-grid">
              {/* Local Player Slot */}
              <View style={[st.playerSlot, isLargeParty && st.playerSlotCompact, localReady && st.playerSlotReady]}>
                <View style={st.roleRow}>
                  <Text style={st.roleTag}>{isHost ? 'HOST · YOU' : 'GUEST · YOU'}</Text>
                  {localReady && (
                    <View style={st.readyMiniBadge}>
                      <Text style={st.readyMiniText}>READY</Text>
                    </View>
                  )}
                </View>
                <FighterAvatar
                  character={displayLocalFighter}
                  size={isLargeParty ? 40 : 48}
                  mood={localReady ? 'victory' : 'anticipation'}
                  framed
                />
                <Text style={st.slotName} numberOfLines={1}>
                  {displayLocalFighter}
                </Text>
                <Text style={st.slotStatus}>
                  {localReady ? 'Ready to climb ✓' : 'Tap Ready Up when set'}
                </Text>
              </View>

              {/* Slots 2..8 (Joined allies + progressive open party slots) */}
              {Array.from({ length: visibleAllySlots }, (_, idx) => {
                const slotAlly = alliesList[idx] ?? null;
                const slotNum = idx + 2;
                const isFirstAlly = idx === 0;
                const statusTestID = isFirstAlly ? 'coop-ally-status' : `coop-ally-status-${slotNum}`;
                return (
                  <View
                    key={slotAlly?.playerId ?? `open-slot-${slotNum}`}
                    testID={`coop-party-slot-${slotNum}`}
                    style={[
                      st.playerSlot,
                      isLargeParty && st.playerSlotCompact,
                      slotAlly?.ready && slotAlly.connected && st.playerSlotReady,
                      !slotAlly && st.playerSlotEmpty,
                    ]}
                  >
                    <View style={st.roleRow}>
                      <Text style={st.roleTag}>
                        {slotAlly
                          ? slotAlly.role === 'host'
                            ? 'HOST · ALLY'
                            : `ALLY ${idx + 1}`
                          : slotNum === 2
                            ? 'PARTNER SLOT'
                            : `OPEN ${slotNum}P`}
                      </Text>
                      {slotAlly?.ready && slotAlly.connected && (
                        <View style={st.readyMiniBadge}>
                          <Text style={st.readyMiniText}>READY</Text>
                        </View>
                      )}
                    </View>
                    {slotAlly ? (
                      <>
                        <FighterAvatar
                          character={slotAlly.fighter}
                          size={isLargeParty ? 40 : 48}
                          mood={slotAlly.ready ? 'victory' : 'anticipation'}
                          framed
                        />
                        <Text style={st.slotName} numberOfLines={1}>
                          {slotAlly.fighter}
                        </Text>
                      </>
                    ) : (
                      <View style={[st.emptyAvatar, isLargeParty && st.emptyAvatarCompact]}>
                        <Icon name="lorc/two-shadows" size={isLargeParty ? 20 : 24} color={TONE.spent} noShadow />
                      </View>
                    )}
                    <Text testID={statusTestID} style={st.slotStatus} numberOfLines={2}>
                      {renderAllyStatusText(slotAlly, idx + 1)}
                    </Text>
                  </View>
                );
              })}
            </View>

            {/* Party Size & Enemy Scaling Pill */}
            <View style={st.scalingPill} testID="coop-scaling-pill">
              <Icon name="lorc/crossed-swords" size={12} color="#92400E" noShadow />
              <Text style={st.scalingPillText}>
                {partySize >= 2
                  ? `${partySize}P Party · ${foeHpScale}× Foe HP`
                  : `Waiting for 1–${COOP_MAX_PLAYERS - 1} allies · 2×–${COOP_MAX_PLAYERS}× Foe HP`}
              </Text>
            </View>

            {/* Ascension Selector (Host) / Read-Only Preview (Guest) with live description */}
            <View style={st.ascMiniCard} testID="coop-asc-card">
              <View style={st.ascMiniRow}>
                <Text style={st.ascMiniLabel}>ASCENSION</Text>
                {isHost && onChangeAscension && maxSelectableAsc > 0 ? (
                  <View style={st.ascMiniControls}>
                    <SpireTactilePressable
                      testID="coop-asc-down"
                      small
                      disabled={ascension <= 0}
                      onPress={() => {
                        sfx('click');
                        onChangeAscension(Math.max(0, ascension - 1));
                      }}
                      style={[st.ascStepBtn, ascension <= 0 && { opacity: 0.35 }]}
                    >
                      <Text style={st.ascStepText}>−</Text>
                    </SpireTactilePressable>
                    <Text testID="coop-asc-value" style={st.ascMiniVal}>A{ascension}</Text>
                    <SpireTactilePressable
                      testID="coop-asc-up"
                      small
                      disabled={ascension >= maxSelectableAsc}
                      onPress={() => {
                        sfx('click');
                        onChangeAscension(Math.min(maxSelectableAsc, ascension + 1));
                      }}
                      style={[st.ascStepBtn, ascension >= maxSelectableAsc && { opacity: 0.35 }]}
                    >
                      <Text style={st.ascStepText}>+</Text>
                    </SpireTactilePressable>
                  </View>
                ) : (
                  <Text testID="coop-asc-value" style={st.ascMiniVal}>A{ascension}</Text>
                )}
              </View>
              <Text testID="coop-asc-desc" style={st.ascMiniDesc}>
                {ascension > 0 ? `A${ascension}: ${formatAscensionDescription(ascension)}` : formatAscensionDescription(0)}
              </Text>
              {ascension > 1 && (
                <Text style={st.ascStackNote}>
                  Cumulative: Ascensions 1–{ascension} all stack together.
                </Text>
              )}
            </View>

            {/* Ready & Launch Controls */}
            <View style={st.actionRow}>
              <Btn
                testID="coop-ready-btn"
                variant={localReady ? 'dark' : 'secondary'}
                label={localReady ? 'Ready ✓' : 'Ready Up'}
                icon="lorc/checked-shield"
                disabled={connectionState !== 'connected'}
                onPress={() => {
                  sfx('click');
                  onToggleReady();
                }}
                style={{ flex: 1 }}
              />
              {isHost && (
                <Btn
                  testID="coop-start-btn"
                  label={partySize >= 2 ? `Start ${partySize}P Climb` : 'Start Co-Op Climb'}
                  icon="lorc/mountaintop"
                  disabled={!canStartClimb}
                  onPress={() => {
                    sfx('confirm');
                    onStartClimb();
                  }}
                  style={{ flex: 1 }}
                />
              )}
            </View>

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
      </View>

      {/* Fighter Picker & Live Stats/Kit Preview for Party Climb */}
      <SpireFighterPicker
        selectedFighter={displayLocalFighter}
        fighterWins={fighterWins}
        onSelectFighter={next => {
          sfx('click');
          onSelectFighter(next);
        }}
        testIdPrefix="coop-fighter"
        kitTestID="coop-fighter-kit"
        title="YOUR CO-OP CLIMBER"
        darkFrame
        compactTiles
        showSummitBonus={false}
      />
    </View>
  );
};

const st = StyleSheet.create({
  stack: { gap: 12 },
  card: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 14,
    borderWidth: 3,
    borderBottomWidth: 6,
    borderColor: INK,
    padding: 14,
    gap: 12,
  },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { fontSize: 19, fontWeight: '900', color: INK, marginTop: 2 },
  sub: { fontSize: 11.5, fontWeight: '600', color: TONE.spent, lineHeight: 16 },
  rulesBox: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 5,
  },
  ruleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  ruleText: { flex: 1, fontSize: 11, fontWeight: '600', color: INK, lineHeight: 15 },
  ruleBold: { fontWeight: '900', color: INK },
  connBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  connText: { fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  errorText: { flex: 1, fontSize: 11.5, fontWeight: '800', color: '#991B1B' },
  entryWrap: { gap: 10 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dividerLine: { flex: 1, height: 1.5, backgroundColor: '#E5E0D8' },
  dividerText: { fontSize: 10, fontWeight: '900', letterSpacing: 1, color: TONE.spent },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  codeInput: {
    width: 110,
    height: 46,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    fontFamily: MONO_FONT,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 3,
    color: INK,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  roomWrap: { gap: 10 },
  codeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#D97706',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  codeEyebrow: { fontSize: 9, fontWeight: '900', letterSpacing: 1.2, color: '#92400E' },
  codeBig: {
    fontFamily: MONO_FONT,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 4,
    color: INK,
  },
  codeActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.actionYellow,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  copyBtnText: { fontSize: 11.5, fontWeight: '900', color: INK },
  leaveBtn: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  leaveBtnText: { fontSize: 11, fontWeight: '800', color: INK },
  invitePreview: {
    fontSize: 10,
    fontFamily: MONO_FONT,
    color: TONE.spent,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  partyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  playerSlot: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: 132,
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#D6CFC4',
    padding: 9,
  },
  playerSlotCompact: {
    padding: 7,
    gap: 3,
  },
  scalingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D97706',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  scalingPillText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#92400E',
    fontVariant: ['tabular-nums'],
  },
  playerSlotReady: {
    backgroundColor: '#F0FDFA',
    borderColor: '#0F766E',
    borderWidth: 2.5,
  },
  playerSlotEmpty: { borderStyle: 'dashed' },
  roleRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  roleTag: { fontSize: 9, fontWeight: '900', letterSpacing: 0.7, color: TONE.spent },
  readyMiniBadge: {
    backgroundColor: '#0F766E',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  readyMiniText: { fontSize: 8, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  emptyAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: '#B8B0A4',
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyAvatarCompact: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  slotName: { fontSize: 13, fontWeight: '900', color: INK, textAlign: 'center' },
  slotStatus: { fontSize: 10.5, fontWeight: '700', color: TONE.spent, textAlign: 'center' },
  ascMiniCard: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 4,
  },
  ascMiniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ascMiniDesc: { fontSize: 11, fontWeight: '700', color: INK, lineHeight: 15 },
  ascStackNote: { fontSize: 10, fontWeight: '800', color: '#92400E' },
  ascMiniLabel: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1, color: INK },
  ascMiniControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ascStepBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ascStepText: { fontSize: 16, fontWeight: '900', color: INK, lineHeight: 18 },
  ascMiniVal: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: INK,
    minWidth: 28,
    textAlign: 'center',
  },
  actionRow: { flexDirection: 'row', gap: 8 },
  guestHint: {
    fontSize: 11.5,
    fontWeight: '700',
    color: TONE.spent,
    textAlign: 'center',
  },
});

export default SpireCoopLobby;
