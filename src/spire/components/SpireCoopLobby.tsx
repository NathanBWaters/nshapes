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
import {
  PaperRibbon,
  PaperSticker,
  PaperSurface,
  StitchedButton,
  TornBanner,
  WashiTape,
} from '@/components/papercraft';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import type { CharacterName } from '@/types';
import {
  buildSummitCoopShareUrl,
  DEFAULT_SHARE_BASE_URL,
  normalizeCoopRoomCode,
} from '@/adventure/dailySeed';
import { sfx } from '@/audio';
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
  idle: { label: 'OFFLINE', bg: PAPER.creamMuted, fg: PAPER.inkMuted, border: PAPER.kraftDark },
  creating: { label: 'CREATING…', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark },
  connecting: { label: 'CONNECTING…', bg: PAPER.goldBanner, fg: '#6D460A', border: PAPER.goldDark },
  connected: { label: 'CONNECTED', bg: PAPER.sageHeader, fg: PAPER.tealDark, border: PAPER.teal },
  reconnecting: { label: 'RECONNECTING…', bg: PAPER.roseBanner, fg: '#9A3412', border: PAPER.terracotta },
  error: { label: 'OFFLINE', bg: PAPER.roseBanner, fg: PAPER.crimsonDark, border: PAPER.crimson },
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
      {/* Lobby Hero & Connection Header (Papercraft Cardstock Dossier with Corner Tape) */}
      <View style={st.cardWrap}>
        <WashiTape variant="cream" angle={-22} width={44} height={14} style={st.tapeTL} />
        <WashiTape variant="kraft" angle={20} width={44} height={14} style={st.tapeTR} />
        <PaperSurface
          tone="cream"
          stitched
          elevation="md"
          radius={14}
          borderWidth={2}
          borderColor={PAPER.kraftRim}
          contentStyle={st.cardInner}
        >
          <View style={st.headerRow}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <PaperRibbon
                tone="gold"
                size="xs"
                notches="right"
                stitched
                label={`2–${COOP_MAX_PLAYERS}P CO-OP PARTY`}
              />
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
              <Icon name="delapouite/bird-cage" size={13} color="#9A4E16" noShadow />
              <Text style={st.ruleText}>
                <Text style={st.ruleBold}>Knockout &amp; Revive:</Text> If a climber hits 0 ♥, they sit out the fight — win with any survivor and they return at 1 ♥!
              </Text>
            </View>
          </View>

          {errorMessage ? (
            <TornBanner tone="rose" icon="lorc/laser-warning" testID="coop-error-banner">
              <Text style={st.errorText}>{errorMessage}</Text>
            </TornBanner>
          ) : null}

          {!roomCode ? (
            /* Entry state: Create or Join a Duo Room */
            <View style={st.entryWrap}>
              <StitchedButton
                testID="coop-create-btn"
                variant="gold"
                size="md"
                fullWidth
                staples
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
                  placeholderTextColor={PAPER.inkSoft}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={4}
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
            /* Active Room State: Taped Room Code Pill + Invite Link + Party Stage */
            <View style={st.roomWrap}>
              <View style={st.codeTapeHost}>
                <WashiTape variant="gold" angle={-2} width={58} height={14} style={st.codeTape} />
                <PaperSurface
                  tone="creamDeep"
                  stitched
                  stitchColor="rgba(169, 125, 22, 0.35)"
                  borderColor={PAPER.goldDark}
                  borderWidth={2}
                  radius={12}
                  elevation="sm"
                  contentStyle={st.codeBannerInner}
                >
                  <View style={{ gap: 2 }}>
                    <Text style={st.codeEyebrow}>ROOM CODE</Text>
                    <SpireStatPop value={roomCode}>
                      <Text testID="coop-room-code" style={st.codeBig}>
                        {roomCode}
                      </Text>
                    </SpireStatPop>
                  </View>
                  <View style={st.codeActions}>
                    <StitchedButton
                      testID="coop-copy-invite-btn"
                      variant="gold"
                      size="sm"
                      icon="lorc/scroll-unfurled"
                      label={copiedInvite ? 'Copied ✓' : 'Copy Invite Link'}
                      onPress={() => void handleCopyInvite()}
                    />
                    <StitchedButton
                      testID="coop-leave-btn"
                      variant="cream"
                      size="sm"
                      label="Leave"
                      onPress={() => {
                        sfx('click');
                        onLeaveRoom();
                      }}
                    />
                  </View>
                </PaperSurface>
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
                  <PaperSticker borderPx={2}>
                    <FighterAvatar
                      character={displayLocalFighter}
                      size={isLargeParty ? 40 : 48}
                      mood={localReady ? 'victory' : 'anticipation'}
                      framed
                    />
                  </PaperSticker>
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
                          <PaperSticker borderPx={2}>
                            <FighterAvatar
                              character={slotAlly.fighter}
                              size={isLargeParty ? 40 : 48}
                              mood={slotAlly.ready ? 'victory' : 'anticipation'}
                              framed
                            />
                          </PaperSticker>
                          <Text style={st.slotName} numberOfLines={1}>
                            {slotAlly.fighter}
                          </Text>
                        </>
                      ) : (
                        <View style={[st.emptyAvatar, isLargeParty && st.emptyAvatarCompact]}>
                          <Icon name="lorc/two-shadows" size={isLargeParty ? 20 : 24} color={PAPER.inkSoft} noShadow />
                        </View>
                      )}
                      <Text testID={statusTestID} style={st.slotStatus} numberOfLines={2}>
                        {renderAllyStatusText(slotAlly, idx + 1)}
                      </Text>
                    </View>
                  );
                })}
              </View>

              {/* Party Size & Enemy Scaling Torn Paper Banner */}
              <TornBanner
                tone="gold"
                icon="lorc/crossed-swords"
                testID="coop-scaling-pill"
                contentStyle={st.scalingBannerInner}
              >
                <Text style={st.scalingPillText}>
                  {partySize >= 2
                    ? `${partySize}P Party · ${foeHpScale}× Foe HP`
                    : `Waiting for 1–${COOP_MAX_PLAYERS - 1} allies · 2×–${COOP_MAX_PLAYERS}× Foe HP`}
                </Text>
              </TornBanner>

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
                <StitchedButton
                  testID="coop-ready-btn"
                  variant={localReady ? 'teal' : 'cream'}
                  size="md"
                  fullWidth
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
                  <StitchedButton
                    testID="coop-start-btn"
                    variant="gold"
                    size="md"
                    fullWidth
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
        </PaperSurface>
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
  cardWrap: {
    position: 'relative',
    paddingTop: 5,
  },
  tapeTL: {
    position: 'absolute',
    top: -1,
    left: 6,
    zIndex: 10,
  },
  tapeTR: {
    position: 'absolute',
    top: -1,
    right: 6,
    zIndex: 10,
  },
  cardInner: {
    padding: 15,
    gap: 12,
  },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { fontFamily: DISPLAY_FONT, fontSize: 19, fontWeight: '900', color: PAPER.ink, marginTop: 2 },
  sub: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '600', color: PAPER.inkMuted, lineHeight: 16 },
  rulesBox: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  ruleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6 },
  ruleText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '600', color: PAPER.ink, lineHeight: 15 },
  ruleBold: { fontWeight: '900', color: PAPER.ink },
  connBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  connText: { fontFamily: BODY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.6 },
  errorText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.crimsonDark },
  entryWrap: { gap: 10 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dividerLine: { flex: 1, height: 0, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: PAPER.kraftDark },
  dividerText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 1, color: PAPER.inkMuted },
  joinRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  codeInput: {
    width: 108,
    height: 46,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.creamDeep,
    fontFamily: MONO_FONT,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 3,
    color: PAPER.ink,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  roomWrap: { gap: 10 },
  codeTapeHost: {
    position: 'relative',
    paddingTop: 6,
  },
  codeTape: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    zIndex: 8,
  },
  codeBannerInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  codeEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 1.2, color: '#7C510C' },
  codeBig: {
    fontFamily: MONO_FONT,
    fontSize: 26,
    fontWeight: '900',
    letterSpacing: 4,
    color: PAPER.ink,
  },
  codeActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  invitePreview: {
    fontSize: 10,
    fontFamily: MONO_FONT,
    color: PAPER.inkMuted,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    borderRadius: 7,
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
    backgroundColor: PAPER.creamDeep,
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftDark,
    padding: 9,
    ...PAPER_SHADOW.sm,
  },
  playerSlotCompact: {
    padding: 7,
    gap: 3,
  },
  scalingBannerInner: {
    justifyContent: 'center',
    paddingVertical: 5,
  },
  scalingPillText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#6D460A',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  playerSlotReady: {
    backgroundColor: '#EBF6F0',
    borderColor: PAPER.teal,
    borderWidth: 2,
    borderBottomWidth: 3.5,
  },
  playerSlotEmpty: { borderStyle: 'dashed', borderBottomWidth: 2 },
  roleRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  roleTag: { fontFamily: DISPLAY_FONT, fontSize: 9, fontWeight: '900', letterSpacing: 0.7, color: PAPER.inkMuted },
  readyMiniBadge: {
    backgroundColor: PAPER.teal,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  readyMiniText: { fontFamily: BODY_FONT, fontSize: 8, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.4 },
  emptyAvatar: {
    width: 54,
    height: 54,
    borderRadius: 27,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyAvatarCompact: {
    width: 46,
    height: 46,
    borderRadius: 23,
  },
  slotName: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  slotStatus: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '700', color: PAPER.inkMuted, textAlign: 'center' },
  ascMiniCard: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  ascMiniRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ascMiniDesc: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.ink, lineHeight: 15 },
  ascStackNote: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '800', color: '#8A5A10' },
  ascMiniLabel: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 1, color: PAPER.ink },
  ascMiniControls: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ascStepBtn: {
    width: 30,
    height: 30,
    borderRadius: 7,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ascStepText: { fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: PAPER.ink, lineHeight: 18 },
  ascMiniVal: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.ink,
    minWidth: 28,
    textAlign: 'center',
  },
  actionRow: { flexDirection: 'row', gap: 8 },
  guestHint: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
    textAlign: 'center',
  },
});

export default SpireCoopLobby;
