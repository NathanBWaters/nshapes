/**
 * Global & Friends Leaderboards + Friends Manager Modal (`LeaderboardModal`).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Image, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity,
  View, useWindowDimensions, type StyleProp, type ViewStyle,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Path, Svg } from 'react-native-svg';
import type { CharacterName, Weapon } from '@/types';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { CorrugatedFrame, CraftIcon, PaperSurface, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
import { NB3_HUB_ASSETS } from '@/components/papercraft/nb3HubAssets';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useModalMotion } from '@/components/ScreenTransition';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { copyToClipboard } from '@/utils/clipboard';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, STAGGER, reducedStaggerDelay } from '@/utils/motion';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { sfx } from '@/audio';
import { formatBattleTitle } from '@/adventure/battleLabels';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { levelFoe } from '@/adventure/data/foes';
import { LEVELS, MAIN_LEVELS } from '@/adventure/data/levels';
import { getTodayUtcDate } from '@/adventure/dailySeed';
import { AnimatedDisclosure, INK, PopIn, TactilePressable } from '@/adventure/components/ui';
import type { AdventureSave } from '@/adventure/types';
import {
  blockSocialPlayer, ensureSocialProfile, fetchSocialFriendRequests, fetchSocialFriends,
  fetchSocialLeaderboard, fetchSocialReplay, pairSocialFriend, removeSocialFriend,
  respondSocialFriendRequest, submitSocialModerationReport, subscribeSocialInvalidation,
  unblockSocialPlayer,
} from '../client';
import { applyCopiedBuild, type CopyBuildResult } from '../copyBuild';
import { BlockedSocialPlayersStorage, buildLeaderboardReportUrl, type BlockedSocialPlayer } from '../moderation';
import { SocialProfileStorage, useSocialProfile } from '../profile';
import {
  EMPTY_FROZEN_WARDROBE, SOCIAL_METRICS, SOCIAL_METRIC_LABELS, adventureLeaderboardScope,
  formatClearTime, formatFriendCodeDisplay, resolveFrozenWardrobe, summitDailyLeaderboardScope,
  summitStandardLeaderboardScope, type SocialAudience, type SocialFriendEntry,
  type SocialFriendRequestEntry, type SocialLeaderboardEntry, type SocialMetric,
  type SocialProfileWithToken, type SocialReplayResponse,
} from '../protocol';
import { shareFriendInvite } from '../share';
import { findCollidingDisplayNames, formatDisambiguatedName, safeDisplayNameForViewer } from '../username';
import UsernameModal from './UsernameModal';
import {
  FaceAvatar, HubPlate, PaperPillBg, SocialSubModal, WeaponExplainerModal,
  safeBackdropPadding, socialStyles, type HubPlateKind,
} from './socialUi';

interface Props {
  visible: boolean;
  initialScope?: string;
  initialView?: SocialAudience;
  initialMetric?: SocialMetric;
  scopeLocked?: boolean;
  adventureSave?: AdventureSave | null;
  onApplyCopiedSave?: (nextSave: AdventureSave, result: CopyBuildResult) => void;
  onWatchReplay?: (replay: SocialReplayResponse) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  onClose: () => void;
  serverBaseUrl?: string | null;
  testID?: string;
}

const INITIAL_VISIBLE_ROWS = 4;
const ROW_BATCH_SIZE = 6;
const SLOP_V6 = { top: 6, bottom: 6, left: 2, right: 2 } as const;
const SLOP_V8 = { top: 8, bottom: 8, left: 2, right: 2 } as const;
const SLOP_SM = { top: 8, bottom: 8, left: 6, right: 6 } as const;
const MEDAL_ASSETS = [NB3_HUB_ASSETS.lbMedal1, NB3_HUB_ASSETS.lbMedal2, NB3_HUB_ASSETS.lbMedal3] as const;

function resolveSmartInitialView(explicitView?: SocialAudience): SocialAudience {
  if (explicitView) return explicitView;
  try { return SocialProfileStorage.loadFriends().length > 0 ? 'friends' : 'global'; } catch { return 'global'; }
}

const formatCompactWeapon = (name: string, level: number, total: number): string =>
  total >= 3 && name.length > 12 ? (name.split(' ')[0] ?? name) : level > 1 ? `${name} L${level}` : name;

const formatMetricVal = (entry: SocialLeaderboardEntry, metric: SocialMetric): string =>
  metric === 'fastest' ? formatClearTime(entry.stats.clearMs)
    : metric === 'biggest_hit' ? entry.stats.biggestHit.toLocaleString('en-US')
    : entry.stats.dpm.toLocaleString('en-US');

const RowActionBtn: React.FC<{
  testID: string; plate: HubPlateKind; icon: CraftIconName; label: string; isNarrow: boolean;
  lightText?: boolean; disabled?: boolean; flexStyle?: StyleProp<ViewStyle>; accessibilityLabel: string; onPress: () => void;
}> = ({ testID, plate, icon, label, isNarrow, lightText, disabled, flexStyle, accessibilityLabel, onPress }) => (
  <TactilePressable
    testID={testID} disabled={disabled} onPress={onPress} hitSlop={SLOP_V8}
    pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
    accessibilityRole="button" accessibilityLabel={accessibilityLabel}
    style={[st.rowBtn, isNarrow && st.rowBtnNarrow, flexStyle, disabled && st.disabled]}
  >
    <HubPlate kind={plate} />
    {!isNarrow && <CraftIcon name={icon} size={13} />}
    <Text style={[st.rowBtnText, isNarrow && st.rowBtnTextNarrow, lightText && socialStyles.lightText]} numberOfLines={1}>{label}</Text>
  </TactilePressable>
);

const AdventureLevelStrip: React.FC<{ activeLevelId: string; onSelectLevel: (id: string) => void }> = React.memo(
  function AdventureLevelStrip({ activeLevelId, onSelectLevel }) {
    const orderedLevels = useMemo(() => {
      const idx = MAIN_LEVELS.findIndex(l => l.id === activeLevelId);
      return idx >= 5 ? [MAIN_LEVELS[idx], ...MAIN_LEVELS.filter((_, i) => i !== idx)] : MAIN_LEVELS;
    }, [activeLevelId]);

    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.levelStrip} contentContainerStyle={st.levelStripContent}>
        {orderedLevels.map(lvl => {
          const selected = activeLevelId === lvl.id;
          return (
            <TouchableOpacity key={lvl.id} testID={`scope-level-${lvl.id}`} onPress={() => onSelectLevel(lvl.id)} style={[st.levelChip, selected && st.levelChipOn]} hitSlop={SLOP_V6}>
              <PaperPillBg opacity={0.28} stitchStyle={[st.levelChipStitch, selected && st.levelChipStitchOn]} />
              <Text style={[st.levelChipText, selected && st.levelChipTextOn]}>{lvl.id}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    );
  },
);

const SUMMIT_SCOPE_PRESETS: readonly { label: string; scope: string; testID: string }[] = [
  { label: 'All / A0', scope: summitStandardLeaderboardScope({ ascension: 0, endless: false }), testID: 'scope-summit-a0' },
  { label: 'A1', scope: summitStandardLeaderboardScope({ ascension: 1, endless: false }), testID: 'scope-summit-a1' },
  { label: 'A5', scope: summitStandardLeaderboardScope({ ascension: 5, endless: false }), testID: 'scope-summit-a5' },
  { label: 'A10', scope: summitStandardLeaderboardScope({ ascension: 10, endless: false }), testID: 'scope-summit-a10' },
  { label: 'A20', scope: summitStandardLeaderboardScope({ ascension: 20, endless: false }), testID: 'scope-summit-a20' },
  { label: 'Endless A0', scope: summitStandardLeaderboardScope({ ascension: 0, endless: true }), testID: 'scope-summit-endless-a0' },
  { label: 'Classic', scope: summitStandardLeaderboardScope(), testID: 'scope-summit-standard' },
];

const SummitTierStrip: React.FC<{ activeScope: string; onSelectScope: (scope: string) => void }> = React.memo(
  function SummitTierStrip({ activeScope, onSelectScope }) {
    return (
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.levelStrip} contentContainerStyle={st.levelStripContent}>
        {SUMMIT_SCOPE_PRESETS.map(preset => {
          const selected = activeScope === preset.scope;
          return (
            <TouchableOpacity key={preset.scope} testID={preset.testID} onPress={() => onSelectScope(preset.scope)} style={[st.levelChip, selected && st.levelChipOn]} hitSlop={SLOP_V6}>
              <PaperPillBg opacity={0.28} stitchStyle={[st.levelChipStitch, selected && st.levelChipStitchOn]} />
              <Text style={[st.levelChipText, selected && st.levelChipTextOn]}>{preset.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    );
  },
);

const LeaderboardEntryRow: React.FC<{
  entry: SocialLeaderboardEntry; metric: SocialMetric; disambiguateName: boolean; isNarrow: boolean;
  compactWeapons: boolean; hasWatchHandler: boolean; canCopyBuild: boolean; hasChallengeHandler: boolean;
  isLoadingReplay: boolean; onOpenUsername: () => void;
  onInspectWeapon: (weapon: Weapon, level: number, evoId?: string) => void;
  onWatchEntry: (entry: SocialLeaderboardEntry) => void; onCopyBuild: (entry: SocialLeaderboardEntry) => void;
  onChallengeEntry: (entry: SocialLeaderboardEntry) => void; onModerateEntry: (entry: SocialLeaderboardEntry) => void;
}> = React.memo(function LeaderboardEntryRow({
  entry, metric, disambiguateName, isNarrow, compactWeapons, hasWatchHandler, canCopyBuild,
  hasChallengeHandler, isLoadingReplay, onOpenUsername, onInspectWeapon, onWatchEntry, onCopyBuild, onChallengeEntry, onModerateEntry,
}) {
  const safeName = safeDisplayNameForViewer(entry.displayName);
  const displayNameLabel = formatDisambiguatedName(safeName, entry.friendCode, disambiguateName, entry.playerId);
  const clampedStars = entry.mode === 'adventure' ? Math.max(0, Math.min(3, Math.round(entry.stats.stars || 0))) : 0;
  const frozenWardrobe = useMemo(() => resolveFrozenWardrobe(entry.appearance), [entry.appearance]);
  const weapons = entry.build?.weapons ?? [];
  const shownWeapons = compactWeapons ? weapons.slice(0, 3) : weapons;
  const secondaryStat = metric === 'fastest'
    ? `${entry.stats.dpm.toLocaleString('en-US')} DPM`
    : entry.stats.victory ? formatClearTime(entry.stats.clearMs) : `${entry.stats.biggestHit.toLocaleString('en-US')} hit`;

  return (
    <View testID={`leaderboard-row-${entry.rank}`} style={[st.entryCard, entry.rank === 1 && st.entryCardFirst]}>
      <HubPlate kind={entry.isSelf ? 'cardEquipped' : 'cardCream'} />
      <View style={st.entryTop}>
        {entry.rank <= 3 ? (
          <View style={[st.nb3MedalWrap, entry.rank === 1 && st.nb3MedalWrapFirst]}>
            <Image source={MEDAL_ASSETS[entry.rank - 1]} resizeMode="contain" accessibilityIgnoresInvertColors style={socialStyles.fullImg} />
            <Text style={[st.rankText, st.nb3MedalText, entry.rank === 1 && st.nb3MedalTextFirst]}>#{entry.rank}</Text>
          </View>
        ) : (
          <View style={st.rankBadge}>
            <View pointerEvents="none" style={st.rankBadgeStitch} />
            <Text style={st.rankText}>#{entry.rank}</Text>
          </View>
        )}

        <FaceAvatar character={entry.fighter} size={34} lightweight loadoutOverride={frozenWardrobe} />

        <View style={st.entryMetaCol}>
          <View style={st.entryNameRow}>
            <Text style={st.entryName} numberOfLines={1}>{displayNameLabel}</Text>
            {entry.isSelf && (
              <>
                <View style={socialStyles.youPill} testID="leaderboard-self-badge"><Text style={socialStyles.youPillText}>YOU</Text></View>
                <TouchableOpacity testID="leaderboard-self-edit-name" onPress={onOpenUsername} hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }} style={st.inlineEditBtn} accessibilityRole="button" accessibilityLabel="Edit your username">
                  <CraftIcon name="pencil" size={11} />
                </TouchableOpacity>
              </>
            )}
          </View>
          <View style={st.entrySubRow}>
            {clampedStars > 0 && (
              <View style={st.starsRow} accessibilityLabel={`${clampedStars} stars`}>
                {Array.from({ length: clampedStars }).map((_, i) => <CraftIcon key={i} name="star" size={12} />)}
              </View>
            )}
            <Text style={st.entrySub} numberOfLines={1}>{entry.fighter}</Text>
            <Text style={st.entrySubTime}>{`·\u00A0${secondaryStat.replace(/ /g, '\u00A0')}`}</Text>
          </View>
        </View>

        <View style={st.scoreBox}>
          <Text style={st.scoreVal}>{formatMetricVal(entry, metric)}</Text>
          <Text style={st.scoreUnit}>{SOCIAL_METRIC_LABELS[metric].short}</Text>
        </View>
      </View>

      {weapons.length > 0 && (
        <ScrollView horizontal nestedScrollEnabled showsHorizontalScrollIndicator={false} style={st.buildStripScroll} contentContainerStyle={st.buildStrip}>
          {shownWeapons.map((bw, idx) => {
            const weapon = getArmoryWeapon(bw.id);
            if (!weapon) return null;
            return (
              <TouchableOpacity
                key={`${bw.id}-${idx}`} hitSlop={SLOP_V6} activeOpacity={0.8}
                accessibilityRole="button" accessibilityLabel={`Inspect ${weapon.name}`}
                style={[st.weaponBadge, bw.evolutionId && st.weaponBadgeEvo]}
                onPress={() => onInspectWeapon(weapon, bw.level, bw.evolutionId)}
              >
                <View pointerEvents="none" style={st.weaponBadgeStitch} />
                <WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={20} />
                <Text style={st.weaponBadgeText} numberOfLines={1}>{formatCompactWeapon(weapon.name, bw.level, weapons.length)}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <View style={st.entryActions}>
        {hasWatchHandler && (
          <RowActionBtn
            testID={`leaderboard-watch-${entry.rank}`} plate={entry.hasRecording ? 'pillTeal' : 'cardCream'} icon="eye"
            label={isLoadingReplay ? 'Loading…' : 'Watch'} isNarrow={isNarrow} lightText={entry.hasRecording}
            disabled={!entry.hasRecording || isLoadingReplay} flexStyle={st.rowBtnWatch}
            accessibilityLabel={`Watch ${safeName}'s replay and highlight clip`} onPress={() => onWatchEntry(entry)}
          />
        )}
        {entry.mode === 'adventure' && canCopyBuild && (
          <RowActionBtn
            testID={`leaderboard-copy-${entry.rank}`} plate="cardCream" icon="copy" label="Copy Build"
            isNarrow={isNarrow} flexStyle={st.rowBtnCopy} accessibilityLabel={`Copy ${safeName}'s build`}
            onPress={() => onCopyBuild(entry)}
          />
        )}
        {hasChallengeHandler && !entry.isSelf && (
          <RowActionBtn
            testID={`leaderboard-challenge-${entry.rank}`} plate="pillGold" icon="swords" label="Challenge"
            isNarrow={isNarrow} flexStyle={st.rowBtnChallenge} accessibilityLabel={`Challenge ${safeName}`}
            onPress={() => onChallengeEntry(entry)}
          />
        )}
        {!entry.isSelf && (
          <TouchableOpacity
            testID={`leaderboard-moderate-${entry.rank}`} onPress={() => onModerateEntry(entry)}
            style={st.moderateBtn} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} activeOpacity={0.85}
            accessibilityRole="button" accessibilityLabel={`Hide or report ${safeName}`}
          >
            <HubPlate kind="cardCream" />
            <CraftIcon name="warning-tri" size={13} />
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
});

type ModalMotionResult = ReturnType<typeof useModalMotion>;
type InnerProps = Props & Pick<ModalMotionResult, 'rendered' | 'closing' | 'backdropStyle' | 'panelStyle' | 'contentStyle'>;

/** Lightweight closed shell: zero hooks, subscriptions, or storage reads while closed. */
const LeaderboardModal: React.FC<Props> = props => {
  const motion = useModalMotion(props.visible, { travelY: 26 });
  if (!motion.rendered) return null;
  return <LeaderboardModalInner {...props} {...motion} />;
};

const LeaderboardModalInner: React.FC<InnerProps> = ({
  visible, initialScope, initialView, initialMetric = 'dpm', scopeLocked = false, adventureSave,
  onApplyCopiedSave, onWatchReplay, onChallengeEntry, onClose, serverBaseUrl,
  testID = 'leaderboard-modal', rendered, closing, backdropStyle, panelStyle, contentStyle,
}) => {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { width: winW, height: winH } = useWindowDimensions();
  const sheetInnerHeight = Math.max(320, Math.min(688, Math.floor((winH - insets.top - insets.bottom - 20) * 0.88) - 18));
  const isNarrow = winW < 360;
  const lastCopyResultRef = useRef<CopyBuildResult | null>(null);
  const lastModerationRef = useRef<SocialLeaderboardEntry | null>(null);
  const lastStatusRef = useRef<string | null>(null);
  const compactWeapons = winW < 500;
  const headerTitleMaxW = isNarrow ? Math.max(122, winW - 172) : Math.max(116, Math.min(220, winW - 210));
  const todayUtc = useMemo(() => getTodayUtcDate(), []);

  const liveProfile = useSocialProfile();
  const [bootProfile, setBootProfile] = useState<SocialProfileWithToken | null>(null);
  const profile = liveProfile ?? bootProfile;

  const [scope, setScope] = useState<string>(initialScope || adventureLeaderboardScope('1-1'));
  const [view, setView] = useState<SocialAudience>(() => resolveSmartInitialView(initialView));
  const [metric, setMetric] = useState<SocialMetric>(initialMetric);
  const [friends, setFriends] = useState<SocialFriendEntry[]>(() => SocialProfileStorage.loadFriends());
  const [incomingRequests, setIncomingRequests] = useState<SocialFriendRequestEntry[]>([]);
  const [entries, setEntries] = useState<SocialLeaderboardEntry[]>([]);
  const [visibleRowLimit, setVisibleRowLimit] = useState(INITIAL_VISIBLE_ROWS);
  const [selfEntry, setSelfEntry] = useState<SocialLeaderboardEntry | null>(null);
  const [friendCount, setFriendCount] = useState(friends.length);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [copyResultModal, setCopyResultModal] = useState<CopyBuildResult | null>(null);
  const [inspectedWeapon, setInspectedWeapon] = useState<{ weapon: Weapon; level: number; evoId?: string } | null>(null);
  const [friendsDrawerOpen, setFriendsDrawerOpen] = useState(false);
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [loadingReplayId, setLoadingReplayId] = useState<string | null>(null);
  const [blockedPlayers, setBlockedPlayers] = useState<BlockedSocialPlayer[]>(() => BlockedSocialPlayersStorage.load());
  const [moderationTarget, setModerationTarget] = useState<SocialLeaderboardEntry | null>(null);

  const loadReqIdRef = useRef(0);
  const lastLoadedKeyRef = useRef<string | null>(null);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const prevOpenPropsRef = useRef({ initialScope, initialView, initialMetric });

  useEffect(() => BlockedSocialPlayersStorage.subscribe(setBlockedPlayers), []);

  const blockedIdSet = useMemo(() => new Set(blockedPlayers.map(p => p.playerId)), [blockedPlayers]);
  const visibleEntries = useMemo(() => entries.filter(e => e.isSelf || !blockedIdSet.has(e.playerId)), [entries, blockedIdSet]);
  const collidingNames = useMemo(() => findCollidingDisplayNames(visibleEntries), [visibleEntries]);

  useEffect(() => {
    if (!visible) { loadReqIdRef.current += 1; return; }
    const prev = prevOpenPropsRef.current;
    if (prev.initialScope === initialScope && prev.initialView === initialView && prev.initialMetric === initialMetric) return;
    prevOpenPropsRef.current = { initialScope, initialView, initialMetric };
    if (initialScope) setScope(initialScope);
    setView(resolveSmartInitialView(initialView));
    setMetric(initialMetric);
  }, [visible, initialScope, initialView, initialMetric]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void (async () => {
      const p = await ensureSocialProfile(adventureSave?.selectedFighter ?? 'Orange Tabby', undefined, { serverBaseUrl });
      if (cancelled || !p) return;
      setBootProfile(p);
      const fRes = await fetchSocialFriends({ serverBaseUrl });
      if (!cancelled && fRes.ok) { setFriends(fRes.friends); setFriendCount(fRes.friends.length); }
      if (typeof fetchSocialFriendRequests === 'function') {
        const reqRes = await fetchSocialFriendRequests({ serverBaseUrl });
        if (!cancelled && reqRes.ok) setIncomingRequests(reqRes.incoming);
      }
    })();
    return () => { cancelled = true; };
  }, [visible, adventureSave?.selectedFighter, serverBaseUrl]);

  const loadBoard = useCallback(async () => {
    const reqId = ++loadReqIdRef.current;
    const queryKey = `${scope}|${metric}|${view}`;
    if (lastLoadedKeyRef.current !== queryKey) {
      lastLoadedKeyRef.current = queryKey;
      setEntries([]);
      setSelfEntry(null);
      setVisibleRowLimit(INITIAL_VISIBLE_ROWS);
    }
    setLoading(true);
    setErrorText(null);
    const res = await fetchSocialLeaderboard({ scope, metric, view, limit: 30 }, { serverBaseUrl });
    if (reqId !== loadReqIdRef.current || !visibleRef.current) return;
    setLoading(false);
    if (!res.ok) { setErrorText(res.error); return; }
    setEntries(res.data.entries);
    setSelfEntry(res.data.selfEntry);
    setFriendCount(res.data.friendCount);
  }, [scope, metric, view, serverBaseUrl]);

  useEffect(() => { if (visible) void loadBoard(); }, [visible, loadBoard]);
  useEffect(() => (visible && typeof subscribeSocialInvalidation === 'function' ? subscribeSocialInvalidation(() => void loadBoard()) : undefined), [visible, loadBoard]);

  const resolvedVisibleEntries = useMemo(
    () => (!profile ? visibleEntries : visibleEntries.map(e => (e.isSelf || e.playerId === profile.playerId ? { ...e, displayName: profile.displayName, isSelf: true } : e))),
    [visibleEntries, profile],
  );
  const resolvedSelfEntry = useMemo(
    () => (!selfEntry ? null : profile ? { ...selfEntry, displayName: profile.displayName, isSelf: true } : selfEntry),
    [selfEntry, profile],
  );

  const handleUsernameSaved = useCallback((saved: SocialProfileWithToken, synced: boolean) => {
    setBootProfile(saved);
    setStatusBanner(synced ? `Username updated to ${saved.displayName} across all leaderboards!` : `Username set to ${saved.displayName} — will sync once back online.`);
    void loadBoard();
  }, [loadBoard]);

  const handleAddFriend = useCallback(async () => {
    if (!friendCodeInput.trim()) return;
    const res = await pairSocialFriend(friendCodeInput, adventureSave?.selectedFighter ?? profile?.fighter ?? 'Orange Tabby', { serverBaseUrl });
    if (!res.ok) { setStatusBanner(res.error); return; }
    sfx('confirm');
    setFriendCodeInput('');
    const name = safeDisplayNameForViewer(res.data.friend.displayName);
    setStatusBanner(
      res.data.pending
        ? `Friend request sent to ${name}! They'll appear once they accept.`
        : res.data.alreadyFriends
          ? `Already friends with ${name}!`
          : `Added ${name} as a friend!`,
    );
    const fRes = await fetchSocialFriends({ serverBaseUrl });
    if (fRes.ok) { setFriends(fRes.friends); setFriendCount(fRes.friends.length); }
    if (typeof fetchSocialFriendRequests === 'function') {
      const reqRes = await fetchSocialFriendRequests({ serverBaseUrl });
      if (reqRes.ok) setIncomingRequests(reqRes.incoming);
    }
    void loadBoard();
  }, [friendCodeInput, adventureSave?.selectedFighter, profile?.fighter, serverBaseUrl, loadBoard]);

  const handleRespondFriendRequest = useCallback(async (req: SocialFriendRequestEntry, accept: boolean) => {
    if (typeof respondSocialFriendRequest !== 'function') return;
    sfx(accept ? 'confirm' : 'click');
    const res = await respondSocialFriendRequest(req.playerId, accept, { serverBaseUrl });
    if (!res.ok) { setStatusBanner(res.error); return; }
    setIncomingRequests(prev => prev.filter(r => r.playerId !== req.playerId));
    const name = safeDisplayNameForViewer(req.displayName);
    setStatusBanner(accept ? `Added ${name} as a friend!` : `Declined friend request from ${name}.`);
    if (accept) {
      const fRes = await fetchSocialFriends({ serverBaseUrl });
      if (fRes.ok) { setFriends(fRes.friends); setFriendCount(fRes.friends.length); }
      void loadBoard();
    }
  }, [serverBaseUrl, loadBoard]);

  const handleRemoveFriend = useCallback(async (friend: SocialFriendEntry) => {
    sfx('click');
    const res = await removeSocialFriend(friend.playerId, { serverBaseUrl });
    if (res.ok) {
      setFriends(prev => prev.filter(f => f.playerId !== friend.playerId));
      setFriendCount(c => Math.max(0, c - 1));
      setStatusBanner(`Removed ${safeDisplayNameForViewer(friend.displayName)}.`);
      void loadBoard();
    }
  }, [serverBaseUrl, loadBoard]);

  const handleInviteFriend = useCallback(async () => {
    sfx('click');
    const p = profile ?? (await ensureSocialProfile(adventureSave?.selectedFighter ?? 'Orange Tabby', undefined, { serverBaseUrl }));
    if (!p) { setStatusBanner('Connect online to generate your Friend Invite Link.'); return; }
    setBootProfile(p);
    setStatusBanner((await shareFriendInvite({ displayName: p.displayName, friendCode: p.friendCode })).message);
  }, [profile, adventureSave?.selectedFighter, serverBaseUrl]);

  const handleWatchEntry = useCallback(async (entry: SocialLeaderboardEntry) => {
    if (!onWatchReplay) return;
    sfx('click');
    setLoadingReplayId(entry.replayId);
    const res = await fetchSocialReplay(entry.replayId, { serverBaseUrl });
    setLoadingReplayId(null);
    if (!res.ok) setStatusBanner(res.error);
    else onWatchReplay(res.data);
  }, [onWatchReplay, serverBaseUrl]);

  const handleHidePlayer = useCallback((entry: SocialLeaderboardEntry) => {
    sfx('click');
    const safeName = safeDisplayNameForViewer(entry.displayName);
    BlockedSocialPlayersStorage.block(entry.playerId, safeName);
    if (typeof blockSocialPlayer === 'function') void blockSocialPlayer(entry.playerId, { serverBaseUrl });
    setModerationTarget(null);
    setStatusBanner(`Hidden ${safeName} from leaderboards.`);
  }, [serverBaseUrl]);

  const handleReportAndHidePlayer = useCallback(async (entry: SocialLeaderboardEntry) => {
    sfx('click');
    const safeName = safeDisplayNameForViewer(entry.displayName);
    BlockedSocialPlayersStorage.block(entry.playerId, safeName);
    if (typeof blockSocialPlayer === 'function') void blockSocialPlayer(entry.playerId, { serverBaseUrl });
    if (typeof submitSocialModerationReport === 'function') {
      void submitSocialModerationReport(
        { targetPlayerId: entry.playerId, targetDisplayName: entry.displayName, replayId: entry.replayId, scope: entry.scope, reason: 'leaderboard_name' },
        { serverBaseUrl },
      );
    }
    setModerationTarget(null);
    const url = buildLeaderboardReportUrl({ playerId: entry.playerId, displayName: entry.displayName, scope: entry.scope, replayId: entry.replayId });
    try {
      await Linking.openURL(url);
      setStatusBanner(`Reported and hidden ${safeName}.`);
    } catch {
      setStatusBanner((await copyToClipboard(url)) ? `Reported and hidden ${safeName}. Report link copied.` : `Reported and hidden ${safeName} from leaderboards.`);
    }
  }, [serverBaseUrl]);

  const handleCopyBuild = useCallback((entry: SocialLeaderboardEntry) => {
    if (!adventureSave) { setStatusBanner('Open Adventure Mode to equip copied builds.'); return; }
    sfx('confirm');
    const res = applyCopiedBuild(adventureSave, entry.build);
    onApplyCopiedSave?.(res.save, res);
    setCopyResultModal(res);
  }, [adventureSave, onApplyCopiedSave]);

  const scopeMode: 'adventure' | 'daily_summit' | 'summit' =
    scope.startsWith('adventure:') ? 'adventure' : scope.startsWith('summit:daily:') ? 'daily_summit' : 'summit';
  const activeAdventureLevelId = scopeMode === 'adventure' ? scope.slice('adventure:'.length) : '1-1';
  const activeAdventureLevel = useMemo(() => (scopeMode === 'adventure' ? LEVELS.find(l => l.id === activeAdventureLevelId) ?? null : null), [scopeMode, activeAdventureLevelId]);
  const activeFoeName = useMemo(() => (activeAdventureLevel ? levelFoe(activeAdventureLevel).name : null), [activeAdventureLevel]);

  const lockedScopeMeta = useMemo((): {
    eyebrow: string; title: string; bannerCraftIcon: CraftIconName; bannerLabel: string;
    bannerBadge: string; emptyFriendsTitle: string; emptyTitle: string; emptySubtitle: string;
  } => {
    if (scopeMode === 'adventure') {
      const battleTitle = formatBattleTitle(activeAdventureLevelId);
      const m = /^(\d+)-/.exec(activeAdventureLevelId);
      return {
        eyebrow: activeAdventureLevel?.isBoss ? 'BOSS HIGH SCORES' : 'LEVEL HIGH SCORES',
        title: `Battle ${activeAdventureLevelId}`, bannerCraftIcon: 'swords',
        bannerLabel: activeFoeName ? `${m ? `World ${m[1]}` : battleTitle} · vs ${activeFoeName}` : battleTitle,
        bannerBadge: 'THIS LEVEL',
        emptyFriendsTitle: `Challenge friends on ${activeAdventureLevelId}!`,
        emptyTitle: `No scores for ${activeAdventureLevelId} yet`,
        emptySubtitle: activeFoeName ? `Beat ${activeFoeName} on ${battleTitle} to claim #1!` : `Finish ${battleTitle} to claim the #1 spot!`,
      };
    }
    if (scopeMode === 'daily_summit') {
      return {
        eyebrow: 'DAILY CLIMB SCORES', title: 'Daily Summit', bannerCraftIcon: 'sun',
        bannerLabel: `Daily Starfall Summit · ${scope.slice('summit:daily:'.length) || todayUtc}`, bannerBadge: 'TODAY',
        emptyFriendsTitle: 'Challenge friends on Today’s Climb!', emptyTitle: 'No Daily Summit scores yet', emptySubtitle: 'Finish today’s climb to claim the #1 spot!',
      };
    }
    const endlessMatch = /^summit:endless(?::a(\d+))?$/.exec(scope);
    const ascMatch = /^summit:a(\d+)$/.exec(scope);
    const summitLabel = endlessMatch
      ? `Starfall Summit · Endless${endlessMatch[1] ? ` (A${endlessMatch[1]})` : ''}`
      : ascMatch
        ? `Starfall Summit · Ascension ${ascMatch[1]} Climb`
        : 'Starfall Summit · Full Climb';
    const summitBadge = endlessMatch
      ? `ENDLESS${endlessMatch[1] ? ` A${endlessMatch[1]}` : ''}`
      : ascMatch
        ? `A${ascMatch[1]}`
        : 'STANDARD';
    return {
      eyebrow: 'SUMMIT HIGH SCORES', title: 'Starfall Summit', bannerCraftIcon: 'mountain-comet',
      bannerLabel: summitLabel, bannerBadge: summitBadge,
      emptyFriendsTitle: 'Challenge friends on the Summit!', emptyTitle: 'No Summit scores yet', emptySubtitle: 'Complete a climb to claim the #1 spot!',
    };
  }, [scopeMode, activeAdventureLevelId, activeAdventureLevel, activeFoeName, scope, todayUtc]);

  const handleSelectAdventureLevel = useCallback((id: string) => { sfx('click'); setScope(adventureLeaderboardScope(id)); }, []);
  const handleOpenUsername = useCallback(() => { sfx('click'); setUsernameModalOpen(true); }, []);
  const handleInspectWeapon = useCallback((weapon: Weapon, level: number, evoId?: string) => { sfx('click'); setInspectedWeapon({ weapon, level, evoId }); }, []);
  const handleChallengeRow = useCallback((e: SocialLeaderboardEntry) => { if (onChallengeEntry) { sfx('confirm'); onChallengeEntry(e); } }, [onChallengeEntry]);
  const handleModerateRow = useCallback((e: SocialLeaderboardEntry) => { sfx('click'); setModerationTarget(e); }, []);

  const displayedEntries = useMemo(() => resolvedVisibleEntries.slice(0, visibleRowLimit), [resolvedVisibleEntries, visibleRowLimit]);
  const remainingRowCount = Math.max(0, resolvedVisibleEntries.length - displayedEntries.length);
  const loadMore = useCallback(() => setVisibleRowLimit(p => (p >= resolvedVisibleEntries.length ? p : p + ROW_BATCH_SIZE)), [resolvedVisibleEntries.length]);
  const handleListScroll = useCallback(
    (e: { nativeEvent: { contentOffset: { y: number }; layoutMeasurement: { height: number }; contentSize: { height: number } } }) => {
      if (remainingRowCount > 0 && e.nativeEvent.contentOffset.y + e.nativeEvent.layoutMeasurement.height >= e.nativeEvent.contentSize.height - 340) loadMore();
    },
    [remainingRowCount, loadMore],
  );

  const visibleSelfRow = useMemo(() => resolvedVisibleEntries.find(e => e.isSelf) ?? null, [resolvedVisibleEntries]);
  const footerSelfEntry = resolvedSelfEntry ?? visibleSelfRow;
  const selfVisibleInList = useMemo(() => displayedEntries.some(e => e.isSelf), [displayedEntries]);
  const footerSelfWardrobe = useMemo(() => (footerSelfEntry ? resolveFrozenWardrobe(footerSelfEntry.appearance) : undefined), [footerSelfEntry]);
  const selfFighter = (profile?.fighter ?? adventureSave?.selectedFighter ?? 'Orange Tabby') as CharacterName;
  const hasCustomName = Boolean(profile?.hasCustomName);
  const selfNameSafe = profile ? safeDisplayNameForViewer(profile.displayName) : 'Setting up profile…';

  const scopeTabs = [
    { key: 'adventure' as const, testID: 'scope-tab-adventure', label: 'Adventure', nextScope: adventureLeaderboardScope(activeAdventureLevelId) },
    { key: 'daily_summit' as const, testID: 'scope-tab-daily-summit', label: 'Daily Summit', nextScope: summitDailyLeaderboardScope(todayUtc) },
    { key: 'summit' as const, testID: 'scope-tab-summit', label: 'Starfall Summit', nextScope: summitStandardLeaderboardScope() },
  ];

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={usernameModalOpen ? undefined : onClose} testID={testID}>
      <View style={[socialStyles.backdrop, st.backdropOverride, safeBackdropPadding(insets, 10, 8)]} pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, socialStyles.scrim, backdropStyle]} />
        <Animated.View style={[st.sheetWrap, panelStyle]}>
          <CorrugatedFrame framePadding={3} corrugated={false} corrugatedDepth={0} radius={16} innerTone="creamDeep" showStackedPages={false} style={socialStyles.fullWidth} innerStyle={[st.frameInner, { height: sheetInnerHeight }]}>
            <PaperTextureLayer tone="cream" opacity={0.55} />

            <View style={st.nb3HeaderWrap}>
              <HubPlate kind="lbHeaderGold" style={StyleSheet.absoluteFillObject} />
              <View style={[st.nb3HeaderContent, isNarrow && { paddingHorizontal: 9, gap: 4 }]}>
                <View style={[st.headerLeftGroup, { maxWidth: headerTitleMaxW }]}>
                  <View style={{ width: isNarrow ? 28 : 36, height: isNarrow ? 28 : 36, flexShrink: 0 }}>
                    <Image source={NB3_HUB_ASSETS.lbTrophy} resizeMode="contain" accessibilityIgnoresInvertColors style={socialStyles.fullImg} />
                  </View>
                  <View style={st.headerTitleCol}>
                    <Text style={[st.eyebrow, isNarrow && { fontSize: 9, letterSpacing: 0.4 }]} numberOfLines={1}>{scopeLocked ? lockedScopeMeta.eyebrow : 'ALL MODES & LEVELS'}</Text>
                    <Text style={[st.title, isNarrow && { fontSize: 15 }]} numberOfLines={1} testID="leaderboard-modal-title">{scopeLocked ? lockedScopeMeta.title : 'Leaderboards'}</Text>
                  </View>
                </View>

                <View style={[st.nb3HeaderRight, isNarrow && { gap: 4 }]}>
                  <TactilePressable
                    testID="leaderboard-friends-btn" onPress={() => { sfx('click'); setFriendsDrawerOpen(o => !o); }}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                    accessibilityRole="button" accessibilityLabel={`Friends list (${friendCount})`}
                    style={[st.headerPill, isNarrow && { minHeight: 30, paddingHorizontal: 8, paddingVertical: 4 }, PAPER_SHADOW.sm, friendsDrawerOpen && { backgroundColor: 'transparent', borderWidth: 0 }]}
                  >
                    {friendsDrawerOpen ? <HubPlate kind="pillTeal" /> : <PaperPillBg opacity={0.32} />}
                    {!isNarrow && <CraftIcon name="people" size={14} />}
                    <Text style={[st.headerPillText, isNarrow && { fontSize: 10.5 }, friendsDrawerOpen && socialStyles.lightText]}>Friends ({friendCount})</Text>
                  </TactilePressable>

                  <TactilePressable
                    testID="leaderboard-close" onPress={() => { sfx('click'); onClose(); }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                    accessibilityRole="button" accessibilityLabel="Close leaderboards"
                    style={[st.headerCloseBtn, PAPER_SHADOW.sm]}
                  >
                    <PaperPillBg opacity={0.36} />
                    <Svg width={13} height={13} viewBox="0 0 16 16">
                      <Path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" stroke={PAPER.ink} strokeWidth={2.5} strokeLinecap="round" />
                    </Svg>
                  </TactilePressable>
                </View>
              </View>
            </View>

            <Animated.View style={[st.bodyWrap, contentStyle]}>
              <PaperSurface tone="cream" tornBottom radius={0} borderWidth={0} elevation="none" style={st.identityStripWrap}>
                {!hasCustomName ? (
                  <View style={st.identityBar} testID="leaderboard-username-prompt">
                    <TouchableOpacity testID="social-name-edit-trigger" onPress={handleOpenUsername} style={st.promptIdentityBtn} activeOpacity={0.85} hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }} accessibilityRole="button" accessibilityLabel="Set your custom leaderboard username">
                      <FaceAvatar character={selfFighter} size={32} lightweight />
                      <View style={socialStyles.flex1Min0}>
                        <Text style={st.promptHeadline} numberOfLines={1}>Playing as {selfNameSafe}</Text>
                        <Text style={st.promptSub} numberOfLines={1}>Set a username for all your scores</Text>
                      </View>
                      <View style={[st.hubChip, { gap: 5, paddingHorizontal: 13, paddingVertical: 7 }]}>
                        <HubPlate kind="pillGold" />
                        <CraftIcon name="pencil" size={13} />
                        <Text style={[st.hubChipText, { fontSize: 11.5 }]}>Set Name</Text>
                      </View>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={[st.identityBar, st.profileBar]}>
                    <TouchableOpacity testID="social-name-edit-trigger" onPress={handleOpenUsername} style={st.profileIdentity} activeOpacity={0.8} hitSlop={{ top: 8, bottom: 8, left: 4, right: 6 }} accessibilityRole="button" accessibilityLabel={`Edit username ${selfNameSafe}`}>
                      <FaceAvatar character={selfFighter} size={34} lightweight />
                      <Text style={st.profileName} numberOfLines={1}>{selfNameSafe}</Text>
                      <View style={[st.hubChip, { gap: 4, paddingHorizontal: 11, paddingVertical: 5 }]}>
                        <HubPlate kind="pillTeal" />
                        <CraftIcon name="pencil" size={12} />
                        <Text style={[st.hubChipText, socialStyles.lightText]}>Edit</Text>
                      </View>
                    </TouchableOpacity>
                    {profile && (
                      <TouchableOpacity testID="social-invite-top" onPress={handleInviteFriend} style={st.tapedCodeBtn} activeOpacity={0.85} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} accessibilityRole="button" accessibilityLabel={`Share friend code ${formatFriendCodeDisplay(profile.friendCode)}`}>
                        <HubPlate kind="lbCodeTape" />
                        <Text style={st.codeChipPrefix}>CODE</Text>
                        <Text style={st.codeChipLabel}>{formatFriendCodeDisplay(profile.friendCode)}</Text>
                        <CraftIcon name="copy" size={13} />
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </PaperSurface>

              {(() => { if (statusBanner) lastStatusRef.current = statusBanner; return null; })()}
              <AnimatedDisclosure visible={Boolean(statusBanner)}>
                <View style={st.banner} testID="leaderboard-status-banner">
                  <Text style={st.bannerText}>{statusBanner ?? lastStatusRef.current}</Text>
                  <TouchableOpacity onPress={() => setStatusBanner(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} accessibilityRole="button" accessibilityLabel="Dismiss notice">
                    <Icon name="lorc/cross-mark" size={14} color={INK} noShadow />
                  </TouchableOpacity>
                </View>
              </AnimatedDisclosure>

              <AnimatedDisclosure visible={friendsDrawerOpen}>
                <View style={st.friendsDrawer} testID="friends-manager-drawer">
                  {profile && !hasCustomName && (
                    <View style={st.drawerCodeRow}>
                      <Text style={st.drawerCodeText}>Your Friend Code: <Text style={st.drawerCodeMono}>{formatFriendCodeDisplay(profile.friendCode)}</Text></Text>
                      <TouchableOpacity testID="social-invite-top" onPress={handleInviteFriend} style={st.drawerShareChip} activeOpacity={0.85}>
                        <CraftIcon name="sparkles" size={13} />
                        <Text style={st.codeChipLabel}>Share</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  <View style={st.addFriendRow}>
                    <TextInput testID="friend-code-input" value={friendCodeInput} onChangeText={setFriendCodeInput} placeholder="Friend Code (e.g. FOX-942)" placeholderTextColor="#9A9186" autoCapitalize="characters" maxLength={8} style={[st.input, socialStyles.flex1]} onSubmitEditing={handleAddFriend} />
                    <TouchableOpacity testID="friend-code-add" onPress={handleAddFriend} style={[st.smallBtn, st.bgGold]} hitSlop={SLOP_V6}><Text style={st.smallBtnText}>Add</Text></TouchableOpacity>
                    <TouchableOpacity testID="friend-invite-share" onPress={handleInviteFriend} style={[st.smallBtn, st.bgTeal]} hitSlop={SLOP_V6}><Text style={[st.smallBtnText, socialStyles.lightText]}>Invite</Text></TouchableOpacity>
                  </View>

                  {friends.length === 0 ? (
                    <Text style={st.friendsEmptyNote}>No friends added yet — send your invite link so you and your friends can race scores together!</Text>
                  ) : (
                    <ScrollView style={{ maxHeight: 132 }} contentContainerStyle={{ gap: 6 }}>
                      {friends.map(f => (
                        <View key={f.playerId} style={st.friendRow}>
                          <FaceAvatar character={f.fighter} size={28} framed lightweight loadoutOverride={f.wardrobe ?? EMPTY_FROZEN_WARDROBE} />
                          <Text style={st.friendName} numberOfLines={1}>{safeDisplayNameForViewer(f.displayName)}</Text>
                          <Text style={st.friendCodeTag}>{formatFriendCodeDisplay(f.friendCode)}</Text>
                          <TouchableOpacity onPress={() => handleRemoveFriend(f)} style={st.removeBtn} hitSlop={SLOP_SM}><Text style={st.removeBtnText}>Remove</Text></TouchableOpacity>
                        </View>
                      ))}
                    </ScrollView>
                  )}

                  {incomingRequests.length > 0 && (
                    <View style={st.blockedSection} testID="friend-requests-section">
                      <Text style={st.blockedHeading}>FRIEND REQUESTS ({incomingRequests.length})</Text>
                      {incomingRequests.map(req => (
                        <View key={req.playerId} style={st.friendRow}>
                          <FaceAvatar character={req.fighter} size={26} framed lightweight loadoutOverride={req.wardrobe ?? EMPTY_FROZEN_WARDROBE} />
                          <Text style={st.friendName} numberOfLines={1}>{safeDisplayNameForViewer(req.displayName)}</Text>
                          <TouchableOpacity testID={`accept-friend-${req.playerId}`} onPress={() => void handleRespondFriendRequest(req, true)} style={[st.smallBtn, st.bgGold, { minHeight: 28, paddingVertical: 3, paddingHorizontal: 8 }]} hitSlop={SLOP_SM}>
                            <Text style={[st.smallBtnText, { fontSize: 11 }]}>Accept</Text>
                          </TouchableOpacity>
                          <TouchableOpacity testID={`decline-friend-${req.playerId}`} onPress={() => void handleRespondFriendRequest(req, false)} style={st.removeBtn} hitSlop={SLOP_SM}>
                            <Text style={st.removeBtnText}>Decline</Text>
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}

                  {blockedPlayers.length > 0 && (
                    <View style={st.blockedSection} testID="blocked-players-section">
                      <Text style={st.blockedHeading}>HIDDEN PLAYERS ({blockedPlayers.length})</Text>
                      {blockedPlayers.map(bp => (
                        <View key={bp.playerId} style={st.friendRow}>
                          <Text style={st.friendName} numberOfLines={1}>{bp.displayName}</Text>
                          <TouchableOpacity
                            testID={`unblock-player-${bp.playerId}`}
                            onPress={() => {
                              sfx('click');
                              BlockedSocialPlayersStorage.unblock(bp.playerId);
                              if (typeof unblockSocialPlayer === 'function') void unblockSocialPlayer(bp.playerId, { serverBaseUrl });
                              setStatusBanner(`Restored ${bp.displayName} to leaderboards.`);
                            }}
                            style={st.removeBtn}
                            hitSlop={SLOP_SM}
                          >
                            <Text style={st.removeBtnText}>Restore</Text>
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </AnimatedDisclosure>

              {scopeLocked ? (
                <View style={st.lockedScopeBanner} testID="leaderboard-locked-scope-banner">
                  <CraftIcon name={lockedScopeMeta.bannerCraftIcon} size={16} />
                  <Text style={st.lockedScopeText} numberOfLines={1}>{lockedScopeMeta.bannerLabel}</Text>
                  <View style={st.lockedScopeBadge}><Text style={st.lockedScopeBadgeText}>{lockedScopeMeta.bannerBadge}</Text></View>
                </View>
              ) : (
                <>
                  <View style={st.scopeRow}>
                    {scopeTabs.map(tab => {
                      const on = scopeMode === tab.key;
                      return (
                        <TactilePressable key={tab.key} testID={tab.testID} onPress={() => { sfx('click'); setScope(tab.nextScope); }}
                          pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                          style={[st.scopeBtn, on && st.scopeBtnOn]} hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}>
                          <HubPlate kind={on ? 'tabDark' : 'cardCream'} />
                          <Text style={[st.scopeText, on && st.scopeTextOn]} numberOfLines={1}>{tab.label}</Text>
                        </TactilePressable>
                      );
                    })}
                  </View>
                  {scopeMode === 'adventure' && <AdventureLevelStrip activeLevelId={activeAdventureLevelId} onSelectLevel={handleSelectAdventureLevel} />}
                  {scopeMode === 'summit' && <SummitTierStrip activeScope={scope} onSelectScope={next => { sfx('click'); setScope(next); }} />}
                </>
              )}

              <View style={st.filterRow}>
                <View style={st.segmented}>
                  {(['friends', 'global'] as const).map(tab => {
                    const isActive = view === tab;
                    return (
                      <TactilePressable key={tab} testID={`audience-tab-${tab}`} onPress={() => { sfx('click'); setView(tab); }}
                        pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                        style={st.segBtn} hitSlop={SLOP_V6} accessibilityRole="tab" accessibilityState={{ selected: isActive }}>
                        {isActive ? <HubPlate kind="pillTeal" /> : <PaperPillBg opacity={0.28} clipPill={false} stitchStyle={st.segStitch} />}
                        <Text style={[st.segText, isActive && socialStyles.lightText]}>
                          {tab === 'friends' ? `Friends${friendCount > 0 ? ` (${friendCount})` : ''}` : 'Global'}
                        </Text>
                      </TactilePressable>
                    );
                  })}
                </View>

                <View style={st.metricRow}>
                  {SOCIAL_METRICS.map(m => (
                    <TactilePressable key={m} testID={`metric-tab-${m}`} onPress={() => { sfx('click'); setMetric(m); }}
                      pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                      style={st.metricPill} hitSlop={SLOP_V6} accessibilityRole="button" accessibilityState={{ selected: metric === m }}>
                      <HubPlate kind={metric === m ? 'pillGold' : 'cardCream'} />
                      <Text style={st.metricText}>{SOCIAL_METRIC_LABELS[m].short}</Text>
                    </TactilePressable>
                  ))}
                </View>
              </View>

              <ScrollView style={socialStyles.flex1} contentContainerStyle={st.listContent} onScroll={handleListScroll} scrollEventThrottle={32}>
                {loading && resolvedVisibleEntries.length === 0 ? (
                  <View style={st.centerState}><ActivityIndicator size="small" color={INK} /><Text style={st.stateText}>Loading scores…</Text></View>
                ) : errorText ? (
                  <View style={st.centerState}>
                    <Text style={st.stateTitle}>Could not load leaderboard</Text>
                    <Text style={st.stateText}>{errorText}</Text>
                    <TouchableOpacity onPress={loadBoard} style={[st.smallBtn, st.bgGold]}><Text style={st.smallBtnText}>Retry</Text></TouchableOpacity>
                  </View>
                ) : view === 'friends' && friendCount === 0 ? (
                  <View style={st.emptyFriendsCard} testID="leaderboard-empty-friends">
                    <CraftIcon name="people" size={36} sticker />
                    <Text style={st.emptyFriendsTitle}>{scopeLocked ? lockedScopeMeta.emptyFriendsTitle : 'Challenge your friends!'}</Text>
                    <Text style={st.emptyFriendsBody}>Send TrioEvo to your friends or partner to compare DPM, Fastest Wins, Biggest Hits, and watch each other’s replays.</Text>
                    <TouchableOpacity testID="empty-friends-invite-btn" onPress={handleInviteFriend} style={st.inviteHeroBtn} activeOpacity={0.85}>
                      <CraftIcon name="sparkles" size={16} />
                      <Text style={st.inviteHeroText}>Send TrioEvo to Friends</Text>
                    </TouchableOpacity>
                    <View style={st.emptyCodeRow}>
                      <TextInput value={friendCodeInput} onChangeText={setFriendCodeInput} placeholder="Have a friend's code? (FOX-942)" placeholderTextColor="#9A9186" autoCapitalize="characters" maxLength={8} style={[st.input, socialStyles.flex1]} onSubmitEditing={handleAddFriend} />
                      <TouchableOpacity onPress={handleAddFriend} style={[st.smallBtn, st.bgTeal]}><Text style={[st.smallBtnText, socialStyles.lightText]}>Add</Text></TouchableOpacity>
                    </View>
                    <TouchableOpacity testID="empty-friends-view-global" onPress={() => { sfx('click'); setView('global'); }} style={st.browseGlobalBtn} activeOpacity={0.85}>
                      <CraftIcon name="trophy" size={14} />
                      <Text style={st.browseGlobalText}>Browse Global Leaderboard</Text>
                    </TouchableOpacity>
                  </View>
                ) : resolvedVisibleEntries.length === 0 ? (
                  <View style={st.centerState} testID="leaderboard-empty">
                    <CraftIcon name="trophy" size={34} sticker />
                    <Text style={st.stateTitle}>{scopeLocked ? lockedScopeMeta.emptyTitle : 'No scores posted yet'}</Text>
                    <Text style={st.stateText}>{scopeLocked ? lockedScopeMeta.emptySubtitle : 'Play a round and claim the #1 spot!'}</Text>
                  </View>
                ) : (
                  <>
                    {displayedEntries.map((entry, idx) => (
                      <PopIn
                        key={`${entry.replayId}-${entry.rank}`}
                        delay={idx < 8 ? reducedStaggerDelay(idx, Math.min(8, displayedEntries.length), STAGGER.item, reducedMotion) : 0}
                      >
                        <LeaderboardEntryRow
                          entry={entry} metric={metric}
                          disambiguateName={collidingNames.has(safeDisplayNameForViewer(entry.displayName).toLowerCase())}
                          isNarrow={isNarrow} compactWeapons={compactWeapons}
                          hasWatchHandler={Boolean(onWatchReplay)} canCopyBuild={Boolean(adventureSave)}
                          hasChallengeHandler={Boolean(onChallengeEntry)} isLoadingReplay={loadingReplayId === entry.replayId}
                          onOpenUsername={handleOpenUsername} onInspectWeapon={handleInspectWeapon}
                          onWatchEntry={handleWatchEntry} onCopyBuild={handleCopyBuild}
                          onChallengeEntry={handleChallengeRow} onModerateEntry={handleModerateRow}
                        />
                      </PopIn>
                    ))}
                    {remainingRowCount > 0 && (
                      <TactilePressable testID="leaderboard-load-more" onPress={loadMore} pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                        style={st.loadMoreBtn} accessibilityRole="button" accessibilityLabel={`Show ${Math.min(ROW_BATCH_SIZE, remainingRowCount)} more scores`}>
                        <HubPlate kind="cardCream" />
                        <Text style={st.loadMoreText}>{`Show more (${Math.min(ROW_BATCH_SIZE, remainingRowCount)} of ${remainingRowCount} more)`}</Text>
                      </TactilePressable>
                    )}
                  </>
                )}
              </ScrollView>

              {(footerSelfEntry || profile) && (
                <View style={st.selfBar} testID="leaderboard-self-bar">
                  <HubPlate kind="lbFooterRiveted" />
                  <FaceAvatar character={footerSelfEntry?.fighter ?? selfFighter} size={30} lightweight loadoutOverride={footerSelfWardrobe} />
                  <View style={socialStyles.flex1Min0}>
                    <Text style={st.selfBarName} numberOfLines={1}>
                      {footerSelfEntry ? `#${footerSelfEntry.rank} · ${safeDisplayNameForViewer(footerSelfEntry.displayName)}` : selfNameSafe}
                    </Text>
                    <Text style={st.selfBarEyebrow} numberOfLines={1}>
                      {footerSelfEntry ? `${formatMetricVal(footerSelfEntry, metric)} ${SOCIAL_METRIC_LABELS[metric].short}` : 'Unranked yet'}
                    </Text>
                  </View>
                  <TouchableOpacity testID={selfVisibleInList ? 'leaderboard-self-bar-edit-name' : 'leaderboard-self-edit-name'} onPress={handleOpenUsername} style={[st.hubChip, { gap: 5, paddingHorizontal: 12, paddingVertical: 7 }]} hitSlop={SLOP_SM} activeOpacity={0.85} accessibilityRole="button" accessibilityLabel="Edit your username">
                    <HubPlate kind="pillGold" />
                    <CraftIcon name="tag" size={13} />
                    <Text style={st.hubChipText}>Edit Name</Text>
                  </TouchableOpacity>
                </View>
              )}
            </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </View>

      <UsernameModal visible={usernameModalOpen} fighter={selfFighter} serverBaseUrl={serverBaseUrl} onSaved={handleUsernameSaved} onClose={() => setUsernameModalOpen(false)} testID="leaderboard-username-modal" />

      {(() => {
        if (copyResultModal) lastCopyResultRef.current = copyResultModal;
        if (moderationTarget) lastModerationRef.current = moderationTarget;
        return null;
      })()}

      <SocialSubModal visible={Boolean(copyResultModal)} insets={insets} onClose={() => setCopyResultModal(null)} testID="copy-build-result-modal">
        {(() => {
          const activeCopy = copyResultModal ?? lastCopyResultRef.current;
          if (!activeCopy) return null;
          return (
            <>
              <Text style={st.subTitle}>{activeCopy.summary}</Text>
              <ScrollView style={socialStyles.shrinkScroll} contentContainerStyle={{ gap: 6 }} bounces={false}>
                {activeCopy.missing.length > 0 ? (
                  <>
                    <Text style={st.subEyebrow}>{activeCopy.missing.length} NOT AVAILABLE YET:</Text>
                    {activeCopy.missing.map((m, idx) => (
                      <View key={`${m.kind}-${m.id}-${idx}`} style={st.missingRow}>
                        <CraftIcon name="lock" size={15} />
                        <View style={socialStyles.flex1}><Text style={st.missingLabel}>{m.label}</Text><Text style={st.missingReason}>{m.reason}</Text></View>
                      </View>
                    ))}
                  </>
                ) : (
                  <Text style={st.stateText}>Fighter, weapons, and evolutions are equipped and ready to fight!</Text>
                )}
              </ScrollView>
              <TactilePressable testID="copy-build-result-ok" pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                style={st.inviteHeroBtn} onPress={() => setCopyResultModal(null)} accessibilityRole="button">
                <Text style={st.inviteHeroText}>Got it!</Text>
              </TactilePressable>
            </>
          );
        })()}
      </SocialSubModal>

      <SocialSubModal visible={Boolean(moderationTarget)} insets={insets} onClose={() => setModerationTarget(null)} testID="leaderboard-moderation-modal">
        {(() => {
          const activeMod = moderationTarget ?? lastModerationRef.current;
          if (!activeMod) return null;
          return (
            <>
              <Text style={st.subTitle}>Hide or Report {safeDisplayNameForViewer(activeMod.displayName)}?</Text>
              <Text style={st.stateText}>Hiding removes this player&apos;s entries from your leaderboards immediately. You can restore hidden players anytime in Friends.</Text>
              <View style={st.moderationActions}>
                <TactilePressable testID="moderation-hide-btn" pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                  style={st.inviteHeroBtn} onPress={() => handleHidePlayer(activeMod)} accessibilityRole="button">
                  <Text style={st.inviteHeroText}>Hide Player</Text>
                </TactilePressable>
                <TactilePressable testID="moderation-report-btn" pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                  style={[st.inviteHeroBtn, st.reportDangerBtn]} onPress={() => void handleReportAndHidePlayer(activeMod)} accessibilityRole="button">
                  <Text style={[st.inviteHeroText, socialStyles.lightText]}>Report &amp; Hide</Text>
                </TactilePressable>
                <TactilePressable testID="moderation-cancel-btn" pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                  style={st.cancelModerationBtn} onPress={() => setModerationTarget(null)} accessibilityRole="button">
                  <Text style={st.rowBtnText}>Cancel</Text>
                </TactilePressable>
              </View>
            </>
          );
        })()}
      </SocialSubModal>

      <WeaponExplainerModal
        visible={Boolean(inspectedWeapon)}
        weapon={inspectedWeapon?.weapon ?? null}
        build={inspectedWeapon ? { level: inspectedWeapon.level, tuning: {} } : undefined}
        equippedEvolutionId={inspectedWeapon?.evoId ?? null}
        evolutionUnlockContext={scope.startsWith('summit:') || scope.startsWith('spire') ? 'summit' : 'adventure'}
        insets={insets} onClose={() => setInspectedWeapon(null)}
      />
    </MotionModal>
  );
};

const st = StyleSheet.create({
  backdropOverride: { paddingHorizontal: 10 },
  sheetWrap: { width: '100%', maxWidth: 496 },
  frameInner: { overflow: 'hidden', borderWidth: 0 },
  bodyWrap: { flex: 1, minHeight: 0 },
  disabled: { opacity: 0.45 },
  bgGold: { backgroundColor: COLORS.actionYellow },
  bgTeal: { backgroundColor: COLORS.tealSurface },
  hubChip: { position: 'relative', flexDirection: 'row', alignItems: 'center' },
  hubChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  nb3HeaderWrap: { position: 'relative', zIndex: 8, marginHorizontal: -2, marginTop: -2, paddingBottom: 9 },
  nb3HeaderContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 },
  nb3HeaderRight: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  headerCloseBtn: { position: 'relative', width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.goldEdge, backgroundColor: PAPER.cream, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  headerLeftGroup: { flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  headerTitleCol: { flexShrink: 1, minWidth: 0 },
  eyebrow: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '800', letterSpacing: 0.9, color: '#6E5015' },
  title: { fontFamily: DISPLAY_FONT, fontSize: 18, fontWeight: '900', color: PAPER.ink },
  headerPill: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 34, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.goldEdge, backgroundColor: PAPER.cream },
  headerPillText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  identityStripWrap: { position: 'relative', marginTop: -9, zIndex: 4 },
  identityBar: { paddingHorizontal: 12, paddingTop: 10, paddingBottom: 5 },
  promptIdentityBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 38 },
  promptHeadline: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink },
  promptSub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#7A5416' },
  profileBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  profileIdentity: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7, minWidth: 0, minHeight: 34 },
  profileName: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: PAPER.ink, flexShrink: 1 },
  tapedCodeBtn: { position: 'relative', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 32, paddingHorizontal: 18, paddingVertical: 5 },
  codeChipPrefix: { position: 'relative', zIndex: 2, fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '800', letterSpacing: 0.4, color: '#6E5538' },
  drawerShareChip: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: PAPER.kraftLight, borderWidth: 1.25, borderColor: PAPER.kraftDark, borderRadius: 6, paddingHorizontal: 10, paddingVertical: 5, ...PAPER_SHADOW.sm },
  codeChipLabel: { position: 'relative', zIndex: 2, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  banner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: '#CCFBF1', borderBottomWidth: 1.5, borderColor: INK },
  bannerText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: INK },
  friendsDrawer: { padding: 10, gap: 8, backgroundColor: COLORS.ivoryCard, borderBottomWidth: 2, borderColor: INK },
  drawerCodeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  drawerCodeText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: '#57534E' },
  drawerCodeMono: { fontFamily: MONO_FONT, fontWeight: '900', color: INK },
  addFriendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  input: { minHeight: 38, backgroundColor: COLORS.canvasWhite, borderWidth: 1.5, borderColor: INK, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700', color: INK, minWidth: 110 },
  friendsEmptyNote: { fontFamily: BODY_FONT, fontSize: 12, color: '#57534E', lineHeight: 17 },
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 8, paddingVertical: 6, backgroundColor: COLORS.paperBeige, borderRadius: 9, borderWidth: 1.5, borderColor: '#D6CFC5' },
  friendName: { flex: 1, fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '800', color: INK },
  friendCodeTag: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: '#57534E', fontVariant: ['tabular-nums'] },
  removeBtn: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, borderWidth: 1.5, borderColor: COLORS.redSurface },
  removeBtnText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: COLORS.redSurface },
  lockedScopeBanner: { flexDirection: 'row', alignItems: 'center', gap: 7, marginHorizontal: 10, marginTop: 8, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: '#FEF9C3', borderWidth: 1.5, borderColor: INK },
  lockedScopeText: { flex: 1, minWidth: 0, fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '900', color: INK },
  lockedScopeBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: INK },
  lockedScopeBadgeText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.5, color: COLORS.actionYellow },
  scopeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 5, paddingHorizontal: 10, paddingTop: 6, backgroundColor: '#DFCFAF', borderBottomWidth: 2, borderBottomColor: '#362E29' },
  scopeBtn: { position: 'relative', flex: 1, minHeight: 34, paddingHorizontal: 8, paddingVertical: 7, alignItems: 'center', justifyContent: 'center' },
  scopeBtnOn: { paddingVertical: 8, marginBottom: -2, zIndex: 2 },
  scopeText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: '#46382C' },
  scopeTextOn: { fontWeight: '900', color: PAPER.gold },
  levelStrip: { maxHeight: 42, marginTop: 7 },
  levelStripContent: { paddingHorizontal: 10, gap: 6, alignItems: 'center' },
  levelChip: { position: 'relative', minHeight: 30, paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, borderWidth: 1.25, borderBottomWidth: 2.5, borderColor: '#D0BD9F', backgroundColor: PAPER.cream, justifyContent: 'center', overflow: 'hidden', ...PAPER_SHADOW.sm },
  levelChipOn: { borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge, backgroundColor: PAPER.gold },
  levelChipStitch: { borderColor: '#B39776' },
  levelChipStitchOn: { borderColor: '#9A6914' },
  levelChipText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  levelChipTextOn: { color: PAPER.ink, fontWeight: '900' },
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 6, paddingHorizontal: 10, paddingVertical: 8 },
  segmented: { flexDirection: 'row', borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#CBB89A', overflow: 'hidden', backgroundColor: PAPER.cream, ...PAPER_SHADOW.sm },
  segBtn: { position: 'relative', minHeight: 32, paddingHorizontal: 11, paddingVertical: 5, justifyContent: 'center', overflow: 'hidden' },
  segStitch: { borderRadius: 5.5, borderWidth: 1.05, borderColor: '#A98C68' },
  segText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink },
  metricRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  metricPill: { position: 'relative', minHeight: 33, paddingHorizontal: 11, paddingVertical: 6, justifyContent: 'center' },
  metricText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  listContent: { paddingHorizontal: 10, paddingBottom: 14, gap: 7 },
  centerState: { paddingVertical: 34, alignItems: 'center', gap: 8 },
  stateTitle: { fontFamily: DISPLAY_FONT, fontSize: 15, fontWeight: '900', color: INK },
  stateText: { fontFamily: BODY_FONT, fontSize: 12.5, color: '#57534E', textAlign: 'center', lineHeight: 18 },
  emptyFriendsCard: { backgroundColor: COLORS.ivoryCard, borderRadius: 14, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, padding: 16, alignItems: 'center', gap: 10, marginTop: 6 },
  emptyFriendsTitle: { fontFamily: DISPLAY_FONT, fontSize: 17, fontWeight: '900', color: INK, textAlign: 'center' },
  emptyFriendsBody: { fontFamily: BODY_FONT, fontSize: 13, color: '#57534E', textAlign: 'center', lineHeight: 19 },
  inviteHeroBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, backgroundColor: COLORS.actionYellow, alignSelf: 'stretch' },
  inviteHeroText: { fontFamily: BODY_FONT, fontSize: 13.5, fontWeight: '900', color: INK },
  emptyCodeRow: { flexDirection: 'row', gap: 6, alignSelf: 'stretch', marginTop: 2 },
  browseGlobalBtn: { minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, borderWidth: 1.5, borderColor: COLORS.tealSurface, backgroundColor: '#F0FDFA' },
  browseGlobalText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '900', color: COLORS.tealSurface },
  smallBtn: { minHeight: 38, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 3, borderColor: INK, justifyContent: 'center', alignItems: 'center' },
  smallBtnText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '900', color: INK },
  entryCard: { position: 'relative', paddingHorizontal: 13, paddingVertical: 11, gap: 6 },
  entryCardFirst: { paddingTop: 12 },
  entryTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  entryMetaCol: { flex: 1, minWidth: 0, gap: 2 },
  nb3MedalWrap: { position: 'relative', width: 36, height: 36, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  nb3MedalWrapFirst: { width: 40, height: 40 },
  nb3MedalText: { position: 'absolute', textAlign: 'center' },
  nb3MedalTextFirst: { top: 17, fontSize: 11 },
  rankBadge: { position: 'relative', minWidth: 34, minHeight: 32, borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#C5B49A', backgroundColor: PAPER.creamDeep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 2 },
  rankBadgeStitch: { position: 'absolute', top: 2, right: 2, bottom: 2, left: 2, borderRadius: 6, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.stitchDark },
  rankText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  entryNameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 },
  entryName: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '900', color: INK, flexShrink: 1 },
  inlineEditBtn: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.25, borderColor: COLORS.tealSurface, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  entrySubRow: { flexDirection: 'row', alignItems: 'center', gap: 3, minWidth: 0 },
  starsRow: { flexDirection: 'row', alignItems: 'center', gap: 1, flexShrink: 0 },
  entrySub: { flexShrink: 1, minWidth: 0, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#57534E', letterSpacing: -0.15 },
  entrySubTime: { flexShrink: 0, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#57534E', fontVariant: ['tabular-nums'] },
  scoreBox: { alignItems: 'flex-end', flexShrink: 0 },
  scoreVal: { fontFamily: DISPLAY_FONT, fontSize: 16.5, fontWeight: '900', letterSpacing: 0.25, color: '#2A1E15', fontVariant: ['tabular-nums'] },
  scoreUnit: { fontFamily: BODY_FONT, fontSize: 10, fontWeight: '900', color: '#78716C', textTransform: 'uppercase' },
  buildStripScroll: { flexGrow: 0, flexShrink: 0 },
  buildStrip: { flexDirection: 'row', alignItems: 'center', gap: 3.5, paddingVertical: 1, paddingRight: 4 },
  weaponBadge: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 25, paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 999, borderWidth: 1, borderBottomWidth: 2, borderColor: '#CEBB9E', backgroundColor: PAPER.cream, ...PAPER_SHADOW.sm },
  weaponBadgeStitch: { position: 'absolute', top: 2, right: 2, bottom: 2, left: 2, borderRadius: 999, borderWidth: 0.85, borderStyle: 'dashed', borderColor: '#B89E7E' },
  weaponBadgeEvo: { borderColor: PAPER.goldDark, backgroundColor: '#FAF1DA' },
  weaponBadgeText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '800', color: PAPER.ink },
  entryActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowBtn: { position: 'relative', flex: 1, minWidth: 0, minHeight: 32, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 5 },
  rowBtnNarrow: { paddingHorizontal: 4, gap: 2 },
  rowBtnWatch: { flex: 0.9 },
  rowBtnCopy: { flex: 1.24 },
  rowBtnChallenge: { flex: 1.12 },
  rowBtnText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.ink },
  rowBtnTextNarrow: { fontSize: 9.5 },
  moderateBtn: { position: 'relative', width: 32, height: 32, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  blockedSection: { marginTop: 4, paddingTop: 6, borderTopWidth: 1, borderColor: '#E5DDD0', gap: 4 },
  blockedHeading: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: '#78716C' },
  moderationActions: { gap: 8, marginTop: 4 },
  reportDangerBtn: { backgroundColor: COLORS.redSurface, borderColor: INK },
  cancelModerationBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingVertical: 9, borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CFC4', backgroundColor: COLORS.paperBeige },
  selfBar: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 16, paddingVertical: 11, marginHorizontal: -2, marginBottom: -2 },
  selfBarEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', letterSpacing: 0.3, color: '#E6C988', fontVariant: ['tabular-nums'] },
  selfBarName: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.cream, fontVariant: ['tabular-nums'] },
  subTitle: { fontFamily: DISPLAY_FONT, fontSize: 16, fontWeight: '900', color: INK, textAlign: 'center' },
  subEyebrow: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.9, color: COLORS.redSurface },
  missingRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 7, padding: 8, borderRadius: 8, backgroundColor: '#FEF2F2', borderWidth: 1.5, borderColor: '#FECACA' },
  missingLabel: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '900', color: INK },
  missingReason: { fontFamily: BODY_FONT, fontSize: 11.5, color: '#57534E' },
  loadMoreBtn: { position: 'relative', alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 10, marginTop: 4, marginBottom: 8, minHeight: 38, alignItems: 'center', justifyContent: 'center' },
  loadMoreText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: INK },
});

export default LeaderboardModal;
