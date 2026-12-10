/**
 * Global & Friends Leaderboards + Friends Manager Modal (`LeaderboardModal`).
 *
 * Tactile Tabletop Storybook overhaul:
 *  - Smart default tab: Friends when the player has friends, Global otherwise
 *  - Reactive global profile (`useSocialProfile`) + cache-invalidation refresh
 *  - Warm username onboarding prompt when still on an auto-generated name,
 *    plus 1-tap inline edit via shared `UsernameModal`
 *  - Frozen run appearance portraits (`resolveFrozenWardrobe`) so historical
 *    entries never leak the viewer's own local cosmetics
 *  - Distinct Gold/Silver/Bronze podium badges, collision-safe `#XXX` tags,
 *    dedicated `YOU` pill + inline quick-edit, tappable `WeaponExplainer` strip,
 *    unified Watch Replay trigger, and Apple Guideline 1.2 moderation controls
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Path, Svg } from 'react-native-svg';
import type { CharacterName, Weapon } from '@/types';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { MotionModal } from '@/components/MotionModal';
import {
  CorrugatedFrame,
  CraftIcon,
  PaperSurface,
  PaperTextureLayer,
  type CraftIconName,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useModalMotion } from '@/components/ScreenTransition';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { copyToClipboard } from '@/utils/clipboard';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { sfx } from '@/audio';
import { formatBattleTitle } from '@/adventure/battleLabels';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { levelFoe } from '@/adventure/data/foes';
import { LEVELS, MAIN_LEVELS } from '@/adventure/data/levels';
import { getTodayUtcDate } from '@/adventure/dailySeed';
import { INK } from '@/adventure/components/ui';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import type { AdventureSave } from '@/adventure/types';
import {
  ensureSocialProfile,
  fetchSocialFriends,
  fetchSocialLeaderboard,
  fetchSocialReplay,
  pairSocialFriend,
  removeSocialFriend,
  subscribeSocialInvalidation,
} from '../client';
import { applyCopiedBuild, type CopyBuildResult } from '../copyBuild';
import {
  BlockedSocialPlayersStorage,
  buildLeaderboardReportUrl,
  type BlockedSocialPlayer,
} from '../moderation';
import { SocialProfileStorage, useSocialProfile } from '../profile';
import {
  EMPTY_FROZEN_WARDROBE,
  SOCIAL_METRICS,
  SOCIAL_METRIC_LABELS,
  adventureLeaderboardScope,
  formatClearTime,
  formatFriendCodeDisplay,
  resolveFrozenWardrobe,
  summitDailyLeaderboardScope,
  summitStandardLeaderboardScope,
  type SocialAudience,
  type SocialFriendEntry,
  type SocialLeaderboardEntry,
  type SocialMetric,
  type SocialProfileWithToken,
  type SocialReplayResponse,
} from '../protocol';
import { shareFriendInvite } from '../share';
import {
  findCollidingDisplayNames,
  formatDisambiguatedName,
  safeDisplayNameForViewer,
} from '../username';
import UsernameModal from './UsernameModal';

interface Props {
  visible: boolean;
  initialScope?: string;
  initialView?: SocialAudience;
  initialMetric?: SocialMetric;
  /**
   * When true (opened from inside a specific level or Summit climb), locks the
   * modal strictly to `initialScope`: hides the generic multi-mode tabs and
   * Adventure level picker strip, and displays the level/mode identity clearly.
   * Keep false (default) when opened from Main Menu or Map for full browsing.
   */
  scopeLocked?: boolean;
  /** Current Adventure save (used for Copy Build + applying copied loadout). */
  adventureSave?: AdventureSave | null;
  onApplyCopiedSave?: (nextSave: AdventureSave, result: CopyBuildResult) => void;
  onWatchReplay?: (replay: SocialReplayResponse) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  onClose: () => void;
  serverBaseUrl?: string | null;
  testID?: string;
}

const ALL_ADVENTURE_LEVELS = MAIN_LEVELS;
const INITIAL_VISIBLE_ROWS = 4;
const ROW_BATCH_SIZE = 6;

function resolveSmartInitialView(explicitView?: SocialAudience): SocialAudience {
  if (explicitView) return explicitView;
  try {
    return SocialProfileStorage.loadFriends().length > 0 ? 'friends' : 'global';
  } catch {
    return 'global';
  }
}

function podiumStyleForRank(rank: number) {
  if (rank === 1) return st.rankBadgeGold;
  if (rank === 2) return st.rankBadgeSilver;
  if (rank === 3) return st.rankBadgeBronze;
  return null;
}

/** Compact weapon badge name so all 3 pills fit cleanly on one row without slicing digits (`t4_out_06.jpg`). */
function formatCompactWeaponPillLabel(name: string, level: number, totalWeapons: number): string {
  const lvl = level > 1 ? ` L${level}` : '';
  if (totalWeapons >= 3 && name.length > 12) {
    const firstWord = name.split(' ')[0] ?? name;
    return firstWord;
  }
  return `${name}${lvl}`;
}

function formatMetricValueFor(entry: SocialLeaderboardEntry, metric: SocialMetric): string {
  if (metric === 'fastest') return formatClearTime(entry.stats.clearMs);
  if (metric === 'biggest_hit') return entry.stats.biggestHit.toLocaleString('en-US');
  return `${entry.stats.dpm.toLocaleString('en-US')}`;
}

interface AdventureLevelStripProps {
  activeLevelId: string;
  onSelectLevel: (levelId: string) => void;
}

const AdventureLevelStrip: React.FC<AdventureLevelStripProps> = React.memo(
  function AdventureLevelStrip({ activeLevelId, onSelectLevel }) {
    const orderedLevels = useMemo(() => {
      const activeIdx = ALL_ADVENTURE_LEVELS.findIndex(l => l.id === activeLevelId);
      if (activeIdx >= 5) {
        return [
          ALL_ADVENTURE_LEVELS[activeIdx],
          ...ALL_ADVENTURE_LEVELS.filter((_, i) => i !== activeIdx),
        ];
      }
      return ALL_ADVENTURE_LEVELS;
    }, [activeLevelId]);

    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={st.levelStrip}
        contentContainerStyle={st.levelStripContent}
      >
        {orderedLevels.map(lvl => {
          const selected = activeLevelId === lvl.id;
          return (
            <TouchableOpacity
              key={lvl.id}
              testID={`scope-level-${lvl.id}`}
              onPress={() => onSelectLevel(lvl.id)}
              style={[st.levelChip, selected && st.levelChipOn]}
              hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
            >
              <View pointerEvents="none" style={st.pillTexClip}>
                <PaperTextureLayer tone="cream" opacity={0.28} blendMode="multiply" />
              </View>
              <View
                pointerEvents="none"
                style={[st.levelChipStitch, selected && st.levelChipStitchOn]}
              />
              <Text style={[st.levelChipText, selected && st.levelChipTextOn]}>{lvl.id}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    );
  },
);

interface LeaderboardEntryRowProps {
  entry: SocialLeaderboardEntry;
  metric: SocialMetric;
  disambiguateName: boolean;
  isNarrow: boolean;
  compactWeapons: boolean;
  hasWatchHandler: boolean;
  canCopyBuild: boolean;
  hasChallengeHandler: boolean;
  isLoadingReplay: boolean;
  onOpenUsername: () => void;
  onInspectWeapon: (weapon: Weapon, level: number, evoId?: string) => void;
  onWatchEntry: (entry: SocialLeaderboardEntry) => void;
  onCopyBuild: (entry: SocialLeaderboardEntry) => void;
  onChallengeEntry: (entry: SocialLeaderboardEntry) => void;
  onModerateEntry: (entry: SocialLeaderboardEntry) => void;
}

const LeaderboardEntryRow: React.FC<LeaderboardEntryRowProps> = React.memo(
  function LeaderboardEntryRow({
    entry,
    metric,
    disambiguateName,
    isNarrow,
    compactWeapons,
    hasWatchHandler,
    canCopyBuild,
    hasChallengeHandler,
    isLoadingReplay,
    onOpenUsername,
    onInspectWeapon,
    onWatchEntry,
    onCopyBuild,
    onChallengeEntry,
    onModerateEntry,
  }) {
    const safeName = safeDisplayNameForViewer(entry.displayName);
    const displayNameLabel = formatDisambiguatedName(safeName, entry.friendCode, disambiguateName);
    const clampedStars =
      entry.mode === 'adventure'
        ? Math.max(0, Math.min(3, Math.round(entry.stats.stars || 0)))
        : 0;
    const frozenWardrobe = useMemo(
      () => resolveFrozenWardrobe(entry.appearance),
      [entry.appearance],
    );
    const podiumStyle = podiumStyleForRank(entry.rank);
    const weapons = entry.build?.weapons ?? [];
    const shownWeapons = compactWeapons ? weapons.slice(0, 3) : weapons;
    const skillCount = entry.build?.skillNodes?.length ?? 0;
    const secondaryStat =
      metric === 'fastest'
        ? `${entry.stats.dpm.toLocaleString('en-US')} DPM`
        : entry.stats.victory
          ? formatClearTime(entry.stats.clearMs)
          : `${entry.stats.biggestHit.toLocaleString('en-US')} hit`;

    return (
      <View
        testID={`leaderboard-row-${entry.rank}`}
        style={[
          st.entryCard,
          entry.rank === 1 && st.entryCardFirst,
          entry.isSelf && st.entryCardSelf,
        ]}
      >
        <NineSlicePlate
          source={entry.isSelf ? NB3_HUB_ASSETS.cardEquipped : NB3_HUB_ASSETS.cardCream}
          slice={entry.isSelf ? NB3_HUB_SLICES.cardEquipped.slice : NB3_HUB_SLICES.cardCream.slice}
          edgeWidth={entry.isSelf ? NB3_HUB_SLICES.cardEquipped.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
        />
        <View style={st.entryTop}>
          {/* Nano Banana 3 Gold/Silver/Bronze Craft Podium Rank Plaques */}
          {entry.rank <= 3 ? (
            <View style={[st.nb3MedalWrap, entry.rank === 1 && st.nb3MedalWrapFirst]}>
              <Image
                source={
                  entry.rank === 1
                    ? NB3_HUB_ASSETS.lbMedal1
                    : entry.rank === 2
                      ? NB3_HUB_ASSETS.lbMedal2
                      : NB3_HUB_ASSETS.lbMedal3
                }
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={st.fullImg}
              />
              <Text style={[st.rankText, st.nb3MedalText, entry.rank === 1 && st.nb3MedalTextFirst]}>
                #{entry.rank}
              </Text>
            </View>
          ) : (
            <View style={[st.rankBadge, podiumStyle]}>
              <View pointerEvents="none" style={st.rankBadgeStitch} />
              <Text style={st.rankText}>#{entry.rank}</Text>
            </View>
          )}

          {/* Frozen Run Appearance Die-Cut Sticker Avatar (never leaks viewer cosmetics!) */}
          <FighterAvatar
            character={entry.fighter as CharacterName}
            size={34}
            animate={false}
            lightweight
            closeup="face"
            showStandeeBase={false}
            loadoutOverride={frozenWardrobe}
          />

          {/* Player Username + Dedicated YOU Pill + Unclipped Secondary Stats */}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={st.entryNameRow}>
              <Text style={st.entryName} numberOfLines={1}>
                {displayNameLabel}
              </Text>
              {entry.isSelf && (
                <View style={st.youPill} testID="leaderboard-self-badge">
                  <Text style={st.youPillText}>YOU</Text>
                </View>
              )}
              {entry.isSelf && (
                <TouchableOpacity
                  testID="leaderboard-self-edit-name"
                  onPress={onOpenUsername}
                  hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                  style={st.inlineEditBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Edit your username"
                >
                  <CraftIcon name="pencil" size={11} />
                </TouchableOpacity>
              )}
            </View>
            <View style={st.entrySubRow}>
              {clampedStars > 0 && (
                <View style={st.starsRow} accessibilityLabel={`${clampedStars} stars`}>
                  {Array.from({ length: clampedStars }).map((_, starIdx) => (
                    <CraftIcon key={starIdx} name="star" size={12} />
                  ))}
                </View>
              )}
              <Text style={st.entrySub} numberOfLines={1}>
                {entry.fighter}
              </Text>
              <Text style={st.entrySubTime}>
                {`·\u00A0${secondaryStat.replace(/ /g, '\u00A0')}`}
              </Text>
            </View>
          </View>

          {/* Primary Metric Readout */}
          <View style={st.scoreBox}>
            <Text style={st.scoreVal}>{formatMetricValueFor(entry, metric)}</Text>
            <Text style={st.scoreUnit}>{SOCIAL_METRIC_LABELS[metric].short}</Text>
          </View>
        </View>

        {/* Player Build Strip — crisp single-row stitched weapon pills with NB3 die-cut weapon stickers */}
        {weapons.length > 0 && (
          <ScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            style={st.buildStripScroll}
            contentContainerStyle={st.buildStrip}
          >
            {shownWeapons.map((bw, idx) => {
              const weapon = getArmoryWeapon(bw.id);
              if (!weapon) return null;
              return (
                <TouchableOpacity
                  key={`${bw.id}-${idx}`}
                  style={[st.weaponBadge, bw.evolutionId && st.weaponBadgeEvo]}
                  onPress={() => onInspectWeapon(weapon, bw.level, bw.evolutionId)}
                  hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Inspect ${weapon.name}`}
                >
                  <View pointerEvents="none" style={st.weaponBadgeStitch} />
                  <WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={20} />
                  <Text style={st.weaponBadgeText} numberOfLines={1}>
                    {formatCompactWeaponPillLabel(weapon.name, bw.level, weapons.length)}
                  </Text>
                </TouchableOpacity>
              );
            })}
            {!compactWeapons && skillCount > 0 && (
              <View style={st.skillCountPill}>
                <CraftIcon name="star" size={11} />
                <Text style={st.skillCountText}>{skillCount} skills</Text>
              </View>
            )}
          </ScrollView>
        )}

        {/* Unified 1-Tap Actions: crisp stitched construction-paper badges with cel-shaded CraftIcons */}
        <View style={st.entryActions}>
          {hasWatchHandler && (
            <TouchableOpacity
              testID={`leaderboard-watch-${entry.rank}`}
              disabled={!entry.hasRecording || isLoadingReplay}
              onPress={() => onWatchEntry(entry)}
              style={[
                st.rowBtn,
                isNarrow && st.rowBtnNarrow,
                st.rowBtnWatch,
                entry.hasRecording && st.rowBtnTeal,
                (!entry.hasRecording || isLoadingReplay) && st.rowBtnDisabled,
              ]}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Watch ${safeName}'s replay and highlight clip`}
            >
              <NineSlicePlate
                source={entry.hasRecording ? NB3_HUB_ASSETS.pillTeal : NB3_HUB_ASSETS.cardCream}
                slice={entry.hasRecording ? NB3_HUB_SLICES.pillTeal.slice : NB3_HUB_SLICES.cardCream.slice}
                edgeWidth={entry.hasRecording ? NB3_HUB_SLICES.pillTeal.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
              />
              {!isNarrow && <CraftIcon name="eye" size={13} />}
              <Text
                style={[
                  st.rowBtnText,
                  isNarrow && st.rowBtnTextNarrow,
                  entry.hasRecording && st.rowBtnTextLight,
                ]}
                numberOfLines={1}
              >
                {isLoadingReplay ? 'Loading…' : 'Watch'}
              </Text>
            </TouchableOpacity>
          )}
          {entry.mode === 'adventure' && canCopyBuild && (
            <TouchableOpacity
              testID={`leaderboard-copy-${entry.rank}`}
              onPress={() => onCopyBuild(entry)}
              style={[st.rowBtn, isNarrow && st.rowBtnNarrow, st.rowBtnCopy]}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Copy ${safeName}'s build`}
            >
              <NineSlicePlate
                source={NB3_HUB_ASSETS.cardCream}
                slice={NB3_HUB_SLICES.cardCream.slice}
                edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth}
              />
              {!isNarrow && <CraftIcon name="copy" size={13} />}
              <Text style={[st.rowBtnText, isNarrow && st.rowBtnTextNarrow]} numberOfLines={1}>Copy Build</Text>
            </TouchableOpacity>
          )}
          {hasChallengeHandler && !entry.isSelf && (
            <TouchableOpacity
              testID={`leaderboard-challenge-${entry.rank}`}
              onPress={() => onChallengeEntry(entry)}
              style={[st.rowBtn, isNarrow && st.rowBtnNarrow, st.rowBtnChallenge, st.rowBtnGold]}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Challenge ${safeName}`}
            >
              <NineSlicePlate
                source={NB3_HUB_ASSETS.pillGold}
                slice={NB3_HUB_SLICES.pillGold.slice}
                edgeWidth={NB3_HUB_SLICES.pillGold.edgeWidth}
              />
              {!isNarrow && <CraftIcon name="swords" size={13} />}
              <Text style={[st.rowBtnText, isNarrow && st.rowBtnTextNarrow]} numberOfLines={1}>Challenge</Text>
            </TouchableOpacity>
          )}
          {!entry.isSelf && (
            <TouchableOpacity
              testID={`leaderboard-moderate-${entry.rank}`}
              onPress={() => onModerateEntry(entry)}
              style={st.moderateBtn}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Hide or report ${safeName}`}
            >
              <NineSlicePlate
                source={NB3_HUB_ASSETS.cardCream}
                slice={NB3_HUB_SLICES.cardCream.slice}
                edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth}
              />
              <CraftIcon name="warning-tri" size={13} />
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  },
);

type ModalMotionResult = ReturnType<typeof useModalMotion>;

interface InnerProps extends Props {
  rendered: boolean;
  closing: boolean;
  backdropStyle: ModalMotionResult['backdropStyle'];
  panelStyle: ModalMotionResult['panelStyle'];
  contentStyle: ModalMotionResult['contentStyle'];
}

/**
 * Lightweight closed shell: zero hooks, subscriptions, or storage reads while closed.
 * Only mounts `LeaderboardModalInner` while open or playing its exit transition.
 */
const LeaderboardModal: React.FC<Props> = props => {
  const motion = useModalMotion(props.visible, { travelY: 26 });
  if (!motion.rendered) return null;
  return (
    <LeaderboardModalInner
      {...props}
      rendered={motion.rendered}
      closing={motion.closing}
      backdropStyle={motion.backdropStyle}
      panelStyle={motion.panelStyle}
      contentStyle={motion.contentStyle}
    />
  );
};

const LeaderboardModalInner: React.FC<InnerProps> = ({
  visible,
  initialScope,
  initialView,
  initialMetric = 'dpm',
  scopeLocked = false,
  adventureSave,
  onApplyCopiedSave,
  onWatchReplay,
  onChallengeEntry,
  onClose,
  serverBaseUrl,
  testID = 'leaderboard-modal',
  rendered,
  closing,
  backdropStyle,
  panelStyle,
  contentStyle,
}) => {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const sheetInnerHeight = Math.max(
    320,
    Math.min(688, Math.floor((winH - insets.top - insets.bottom - 20) * 0.88) - 18),
  );
  const isNarrow = winW < 360;
  const compactWeapons = winW < 500;
  const headerTitleMaxW = isNarrow
    ? Math.max(122, winW - 172)
    : Math.max(116, Math.min(220, winW - 210));
  const todayUtc = useMemo(() => getTodayUtcDate(), []);
  const defaultScope = initialScope || adventureLeaderboardScope('1-1');

  const liveProfile = useSocialProfile();
  const [bootProfile, setBootProfile] = useState<SocialProfileWithToken | null>(null);
  const profile = liveProfile ?? bootProfile;

  const [scope, setScope] = useState<string>(defaultScope);
  const [view, setView] = useState<SocialAudience>(() => resolveSmartInitialView(initialView));
  const [metric, setMetric] = useState<SocialMetric>(initialMetric);
  const [friends, setFriends] = useState<SocialFriendEntry[]>(() => SocialProfileStorage.loadFriends());
  const [entries, setEntries] = useState<SocialLeaderboardEntry[]>([]);
  const [visibleRowLimit, setVisibleRowLimit] = useState<number>(INITIAL_VISIBLE_ROWS);
  const [selfEntry, setSelfEntry] = useState<SocialLeaderboardEntry | null>(null);
  const [friendCount, setFriendCount] = useState<number>(friends.length);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [copyResultModal, setCopyResultModal] = useState<CopyBuildResult | null>(null);
  const [inspectedWeapon, setInspectedWeapon] = useState<{ weapon: Weapon; level: number; evoId?: string } | null>(null);
  const [friendsDrawerOpen, setFriendsDrawerOpen] = useState(false);
  const [friendCodeInput, setFriendCodeInput] = useState('');
  const [usernameModalOpen, setUsernameModalOpen] = useState(false);
  const [loadingReplayId, setLoadingReplayId] = useState<string | null>(null);
  const [blockedPlayers, setBlockedPlayers] = useState<BlockedSocialPlayer[]>(() =>
    BlockedSocialPlayersStorage.load(),
  );
  const [moderationTarget, setModerationTarget] = useState<SocialLeaderboardEntry | null>(null);
  const loadReqIdRef = useRef(0);
  const lastLoadedQueryKeyRef = useRef<string | null>(null);
  const visibleRef = useRef(visible);
  visibleRef.current = visible;
  const prevOpenPropsRef = useRef({ initialScope, initialView, initialMetric });

  useEffect(() => BlockedSocialPlayersStorage.subscribe(setBlockedPlayers), []);

  const blockedIdSet = useMemo(() => new Set(blockedPlayers.map(p => p.playerId)), [blockedPlayers]);
  const visibleEntries = useMemo(
    () => entries.filter(e => e.isSelf || !blockedIdSet.has(e.playerId)),
    [entries, blockedIdSet],
  );
  const collidingNames = useMemo(() => findCollidingDisplayNames(visibleEntries), [visibleEntries]);

  useEffect(() => {
    if (!visible) {
      // Cancel any in-flight leaderboard fetch immediately when closing so late
      // responses never mount rows mid-exit transition.
      loadReqIdRef.current += 1;
      return;
    }
    const prev = prevOpenPropsRef.current;
    if (
      prev.initialScope === initialScope &&
      prev.initialView === initialView &&
      prev.initialMetric === initialMetric
    ) {
      return;
    }
    prevOpenPropsRef.current = { initialScope, initialView, initialMetric };
    if (initialScope) setScope(initialScope);
    setView(resolveSmartInitialView(initialView));
    setMetric(initialMetric);
  }, [visible, initialScope, initialView, initialMetric]);

  // Bootstrap zero-login profile + friend list when opened
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      const p = await ensureSocialProfile(adventureSave?.selectedFighter ?? 'Orange Tabby', undefined, { serverBaseUrl });
      if (cancelled || !p) return;
      setBootProfile(p);
      const fRes = await fetchSocialFriends({ serverBaseUrl });
      if (!cancelled && fRes.ok) {
        setFriends(fRes.friends);
        setFriendCount(fRes.friends.length);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, adventureSave?.selectedFighter, serverBaseUrl]);

  const loadBoard = useCallback(async () => {
    const reqId = ++loadReqIdRef.current;
    const queryKey = `${scope}|${metric}|${view}`;
    if (lastLoadedQueryKeyRef.current !== queryKey) {
      lastLoadedQueryKeyRef.current = queryKey;
      setEntries([]);
      setSelfEntry(null);
      setVisibleRowLimit(INITIAL_VISIBLE_ROWS);
    }
    setLoading(true);
    setErrorText(null);
    const res = await fetchSocialLeaderboard({ scope, metric, view, limit: 30 }, { serverBaseUrl });
    if (reqId !== loadReqIdRef.current || !visibleRef.current) return;
    setLoading(false);
    if (!res.ok) {
      setErrorText(res.error);
      return;
    }
    setEntries(res.data.entries);
    setSelfEntry(res.data.selfEntry);
    setFriendCount(res.data.friendCount);
  }, [scope, metric, view, serverBaseUrl]);

  useEffect(() => {
    if (!visible) return;
    void loadBoard();
  }, [visible, loadBoard]);

  // Auto-refresh mounted leaderboard whenever username/friends/runs invalidate caches
  useEffect(() => {
    if (!visible || typeof subscribeSocialInvalidation !== 'function') return;
    return subscribeSocialInvalidation(() => {
      void loadBoard();
    });
  }, [visible, loadBoard]);

  // Keep visible self row & sticky selfBar immediately synced with live profile displayName
  const resolvedVisibleEntries = useMemo(() => {
    if (!profile) return visibleEntries;
    return visibleEntries.map(entry =>
      entry.isSelf || entry.playerId === profile.playerId
        ? { ...entry, displayName: profile.displayName, isSelf: true }
        : entry,
    );
  }, [visibleEntries, profile]);

  const resolvedSelfEntry = useMemo(() => {
    if (!selfEntry) return null;
    if (!profile) return selfEntry;
    return { ...selfEntry, displayName: profile.displayName, isSelf: true };
  }, [selfEntry, profile]);

  const handleUsernameSaved = useCallback(
    (saved: SocialProfileWithToken, synced: boolean) => {
      setBootProfile(saved);
      setStatusBanner(
        synced
          ? `Username updated to ${saved.displayName} across all leaderboards!`
          : `Username set to ${saved.displayName} — will sync once back online.`,
      );
      void loadBoard();
    },
    [loadBoard],
  );

  const handleAddFriend = useCallback(async () => {
    if (!friendCodeInput.trim()) return;
    const res = await pairSocialFriend(
      friendCodeInput,
      adventureSave?.selectedFighter ?? profile?.fighter ?? 'Orange Tabby',
      { serverBaseUrl },
    );
    if (res.ok) {
      sfx('confirm');
      setFriendCodeInput('');
      const safeFriendName = safeDisplayNameForViewer(res.data.friend.displayName);
      setStatusBanner(
        res.data.alreadyFriends
          ? `Already friends with ${safeFriendName}!`
          : `Added ${safeFriendName} as a friend!`,
      );
      const fRes = await fetchSocialFriends({ serverBaseUrl });
      if (fRes.ok) {
        setFriends(fRes.friends);
        setFriendCount(fRes.friends.length);
      }
      void loadBoard();
    } else {
      setStatusBanner(res.error);
    }
  }, [friendCodeInput, adventureSave?.selectedFighter, profile?.fighter, serverBaseUrl, loadBoard]);

  const handleRemoveFriend = useCallback(
    async (friend: SocialFriendEntry) => {
      sfx('click');
      const res = await removeSocialFriend(friend.playerId, { serverBaseUrl });
      if (res.ok) {
        setFriends(prev => prev.filter(f => f.playerId !== friend.playerId));
        setFriendCount(c => Math.max(0, c - 1));
        setStatusBanner(`Removed ${safeDisplayNameForViewer(friend.displayName)}.`);
        void loadBoard();
      }
    },
    [serverBaseUrl, loadBoard],
  );

  const handleInviteFriend = useCallback(async () => {
    sfx('click');
    const p = profile ?? (await ensureSocialProfile(adventureSave?.selectedFighter ?? 'Orange Tabby', undefined, { serverBaseUrl }));
    if (!p) {
      setStatusBanner('Connect online to generate your Friend Invite Link.');
      return;
    }
    setBootProfile(p);
    const out = await shareFriendInvite({ displayName: p.displayName, friendCode: p.friendCode });
    setStatusBanner(out.message);
  }, [profile, adventureSave?.selectedFighter, serverBaseUrl]);

  const handleWatchEntry = useCallback(
    async (entry: SocialLeaderboardEntry) => {
      if (!onWatchReplay) return;
      sfx('click');
      setLoadingReplayId(entry.replayId);
      const res = await fetchSocialReplay(entry.replayId, { serverBaseUrl });
      setLoadingReplayId(null);
      if (!res.ok) {
        setStatusBanner(res.error);
        return;
      }
      onWatchReplay(res.data);
    },
    [onWatchReplay, serverBaseUrl],
  );

  const handleHidePlayer = useCallback((entry: SocialLeaderboardEntry) => {
    sfx('click');
    const safeName = safeDisplayNameForViewer(entry.displayName);
    BlockedSocialPlayersStorage.block(entry.playerId, safeName);
    setModerationTarget(null);
    setStatusBanner(`Hidden ${safeName} from leaderboards.`);
  }, []);

  const handleReportAndHidePlayer = useCallback(async (entry: SocialLeaderboardEntry) => {
    sfx('click');
    const safeName = safeDisplayNameForViewer(entry.displayName);
    BlockedSocialPlayersStorage.block(entry.playerId, safeName);
    setModerationTarget(null);
    const reportUrl = buildLeaderboardReportUrl({
      playerId: entry.playerId,
      displayName: entry.displayName,
      scope: entry.scope,
      replayId: entry.replayId,
    });
    try {
      await Linking.openURL(reportUrl);
      setStatusBanner(`Hidden ${safeName} and opened support report page.`);
    } catch {
      const copied = await copyToClipboard(reportUrl);
      setStatusBanner(
        copied
          ? `Hidden ${safeName}. Report link copied to clipboard.`
          : `Hidden ${safeName} from leaderboards.`,
      );
    }
  }, []);

  const handleUnblockPlayer = useCallback((player: BlockedSocialPlayer) => {
    sfx('click');
    BlockedSocialPlayersStorage.unblock(player.playerId);
    setStatusBanner(`Restored ${player.displayName} to leaderboards.`);
  }, []);

  const handleCopyBuild = useCallback(
    (entry: SocialLeaderboardEntry) => {
      if (!adventureSave) {
        setStatusBanner('Open Adventure Mode to equip copied builds.');
        return;
      }
      sfx('confirm');
      const res = applyCopiedBuild(adventureSave, entry.build);
      onApplyCopiedSave?.(res.save, res);
      setCopyResultModal(res);
    },
    [adventureSave, onApplyCopiedSave],
  );

  const scopeMode: 'adventure' | 'daily_summit' | 'summit' = scope.startsWith('adventure:')
    ? 'adventure'
    : scope.startsWith('summit:daily:')
      ? 'daily_summit'
      : 'summit';

  const activeAdventureLevelId = scopeMode === 'adventure' ? scope.slice('adventure:'.length) : '1-1';
  const activeAdventureLevel = useMemo(
    () => (scopeMode === 'adventure' ? LEVELS.find(l => l.id === activeAdventureLevelId) ?? null : null),
    [scopeMode, activeAdventureLevelId],
  );
  const activeFoeName = useMemo(
    () => (activeAdventureLevel ? levelFoe(activeAdventureLevel).name : null),
    [activeAdventureLevel],
  );
  const lockedScopeMeta = useMemo((): {
    eyebrow: string;
    title: string;
    bannerCraftIcon: CraftIconName;
    bannerLabel: string;
    bannerBadge: string;
    emptyFriendsTitle: string;
    emptyTitle: string;
    emptySubtitle: string;
  } => {
    if (scopeMode === 'adventure') {
      const battleTitle = formatBattleTitle(activeAdventureLevelId);
      const worldMatch = /^(\d+)-/.exec(activeAdventureLevelId);
      const worldLabel = worldMatch ? `World ${worldMatch[1]}` : battleTitle;
      const bannerLabel = activeFoeName ? `${worldLabel} · vs ${activeFoeName}` : battleTitle;
      return {
        eyebrow: activeAdventureLevel?.isBoss ? 'BOSS HIGH SCORES' : 'LEVEL HIGH SCORES',
        title: `Battle ${activeAdventureLevelId}`,
        bannerCraftIcon: 'swords',
        bannerLabel,
        bannerBadge: 'THIS LEVEL',
        emptyFriendsTitle: `Challenge friends on ${activeAdventureLevelId}!`,
        emptyTitle: `No scores for ${activeAdventureLevelId} yet`,
        emptySubtitle: activeFoeName
          ? `Beat ${activeFoeName} on ${battleTitle} to claim #1!`
          : `Finish ${battleTitle} to claim the #1 spot!`,
      };
    }
    if (scopeMode === 'daily_summit') {
      const dateStr = scope.slice('summit:daily:'.length) || todayUtc;
      return {
        eyebrow: 'DAILY CLIMB SCORES',
        title: 'Daily Summit',
        bannerCraftIcon: 'sun',
        bannerLabel: `Daily Starfall Summit · ${dateStr}`,
        bannerBadge: 'TODAY',
        emptyFriendsTitle: 'Challenge friends on Today’s Climb!',
        emptyTitle: 'No Daily Summit scores yet',
        emptySubtitle: 'Finish today’s climb to claim the #1 spot!',
      };
    }
    return {
      eyebrow: 'SUMMIT HIGH SCORES',
      title: 'Starfall Summit',
      bannerCraftIcon: 'mountain-comet',
      bannerLabel: 'Starfall Summit · 3-Act Climb',
      bannerBadge: 'STANDARD',
      emptyFriendsTitle: 'Challenge friends on the Summit!',
      emptyTitle: 'No Summit scores yet',
      emptySubtitle: 'Complete a climb to claim the #1 spot!',
    };
  }, [scopeMode, activeAdventureLevelId, activeAdventureLevel, activeFoeName, scope, todayUtc]);

  const handleSelectAdventureLevel = useCallback((levelId: string) => {
    sfx('click');
    setScope(adventureLeaderboardScope(levelId));
  }, []);

  const handleOpenUsername = useCallback(() => {
    sfx('click');
    setUsernameModalOpen(true);
  }, []);

  const handleInspectWeapon = useCallback((weapon: Weapon, level: number, evoId?: string) => {
    sfx('click');
    setInspectedWeapon({ weapon, level, evoId });
  }, []);

  const handleChallengeRow = useCallback(
    (entry: SocialLeaderboardEntry) => {
      if (!onChallengeEntry) return;
      sfx('confirm');
      onChallengeEntry(entry);
    },
    [onChallengeEntry],
  );

  const handleModerateRow = useCallback((entry: SocialLeaderboardEntry) => {
    sfx('click');
    setModerationTarget(entry);
  }, []);

  const displayedEntries = useMemo(
    () => resolvedVisibleEntries.slice(0, visibleRowLimit),
    [resolvedVisibleEntries, visibleRowLimit],
  );
  const remainingRowCount = Math.max(0, resolvedVisibleEntries.length - displayedEntries.length);

  const handleLoadMoreRows = useCallback(() => {
    setVisibleRowLimit(prev =>
      prev >= resolvedVisibleEntries.length ? prev : prev + ROW_BATCH_SIZE,
    );
  }, [resolvedVisibleEntries.length]);

  const handleListScroll = useCallback(
    (e: {
      nativeEvent: {
        contentOffset: { y: number };
        layoutMeasurement: { height: number };
        contentSize: { height: number };
      };
    }) => {
      if (remainingRowCount <= 0) return;
      const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
      if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 340) {
        setVisibleRowLimit(prev =>
          prev >= resolvedVisibleEntries.length ? prev : prev + ROW_BATCH_SIZE,
        );
      }
    },
    [remainingRowCount, resolvedVisibleEntries.length],
  );

  const visibleSelfRow = useMemo(
    () => resolvedVisibleEntries.find(e => e.isSelf) ?? null,
    [resolvedVisibleEntries],
  );
  const footerSelfEntry = resolvedSelfEntry ?? visibleSelfRow;
  const selfVisibleInList = useMemo(
    () => displayedEntries.some(e => e.isSelf),
    [displayedEntries],
  );
  const footerSelfWardrobe = useMemo(
    () => (footerSelfEntry ? resolveFrozenWardrobe(footerSelfEntry.appearance) : undefined),
    [footerSelfEntry],
  );

  const selfFighter = (profile?.fighter ?? adventureSave?.selectedFighter ?? 'Orange Tabby') as CharacterName;
  const hasCustomName = Boolean(profile?.hasCustomName);
  const selfNameSafe = profile ? safeDisplayNameForViewer(profile.displayName) : 'Setting up profile…';

  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={usernameModalOpen ? undefined : onClose}
      testID={testID}
    >
      <View
        style={[
          st.backdrop,
          {
            paddingTop: insets.top + 8,
            paddingBottom: insets.bottom + 8,
            paddingLeft: Math.max(10, insets.left),
            paddingRight: Math.max(10, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrim, backdropStyle]} />
        <Animated.View style={[st.sheetWrap, panelStyle]}>
          <CorrugatedFrame
            framePadding={3}
            corrugated={false}
            corrugatedDepth={0}
            radius={16}
            innerTone="creamDeep"
            showStackedPages={false}
            style={st.frameOuter}
            innerStyle={[st.frameInner, { height: sheetInnerHeight }]}
          >
            <PaperTextureLayer tone="cream" opacity={0.55} />

            {/* Nano Banana 3 Scalloped Sunlit-Gold Construction-Paper Header Banner */}
            <View style={st.nb3HeaderWrap}>
              <NineSlicePlate
                source={NB3_HUB_ASSETS.lbHeaderGold}
                slice={NB3_HUB_SLICES.lbHeaderGold.slice}
                edgeWidth={NB3_HUB_SLICES.lbHeaderGold.edgeWidth}
                style={st.nb3HeaderPlate}
              />
              <View style={[st.nb3HeaderContent, isNarrow && st.nb3HeaderContentNarrow]}>
                <View style={[st.headerLeftGroup, { maxWidth: headerTitleMaxW }]}>
                  <View style={[st.headerTrophyBox, isNarrow && st.headerTrophyBoxNarrow]}>
                    <Image
                      source={NB3_HUB_ASSETS.lbTrophy}
                      resizeMode="contain"
                      accessibilityIgnoresInvertColors
                      style={st.fullImg}
                    />
                  </View>
                  <View style={st.headerTitleCol}>
                    <Text style={[st.eyebrow, isNarrow && st.eyebrowNarrow]} numberOfLines={1}>
                      {scopeLocked ? lockedScopeMeta.eyebrow : 'ALL MODES & LEVELS'}
                    </Text>
                    <Text style={[st.title, isNarrow && st.titleNarrow]} numberOfLines={1} testID="leaderboard-modal-title">
                      {scopeLocked ? lockedScopeMeta.title : 'Leaderboards'}
                    </Text>
                  </View>
                </View>

                <View style={[st.nb3HeaderRight, isNarrow && st.nb3HeaderRightNarrow]}>
                  <TouchableOpacity
                    testID="leaderboard-friends-btn"
                    onPress={() => {
                      sfx('click');
                      setFriendsDrawerOpen(o => !o);
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    style={[st.headerPill, isNarrow && st.headerPillNarrow, PAPER_SHADOW.sm, friendsDrawerOpen && st.headerPillActive]}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={`Friends list (${friendCount})`}
                  >
                    {friendsDrawerOpen ? (
                      <NineSlicePlate
                        source={NB3_HUB_ASSETS.pillTeal}
                        slice={NB3_HUB_SLICES.pillTeal.slice}
                        edgeWidth={NB3_HUB_SLICES.pillTeal.edgeWidth}
                      />
                    ) : (
                      <>
                        <View pointerEvents="none" style={st.pillTexClip}>
                          <PaperTextureLayer tone="cream" opacity={0.32} blendMode="multiply" />
                        </View>
                        <View pointerEvents="none" style={st.pillStitch} />
                      </>
                    )}
                    {!isNarrow && <CraftIcon name="people" size={14} />}
                    <Text style={[st.headerPillText, isNarrow && st.headerPillTextNarrow, friendsDrawerOpen && st.headerPillTextActive]}>
                      Friends ({friendCount})
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    testID="leaderboard-close"
                    onPress={() => {
                      sfx('click');
                      onClose();
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    style={[st.headerCloseBtn, PAPER_SHADOW.sm]}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="Close leaderboards"
                  >
                    <View pointerEvents="none" style={st.pillTexClip}>
                      <PaperTextureLayer tone="cream" opacity={0.36} blendMode="multiply" />
                    </View>
                    <View pointerEvents="none" style={st.headerCloseStitch} />
                    <Svg width={13} height={13} viewBox="0 0 16 16">
                      <Path
                        d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5"
                        stroke={PAPER.ink}
                        strokeWidth={2.5}
                        strokeLinecap="round"
                      />
                    </Svg>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

          <Animated.View style={[{ flex: 1, minHeight: 0 }, contentStyle]}>
            {/* Torn-Edge Cream Player Identity Strip + Translucent Kraft Masking Tape Friend Code */}
            {!hasCustomName ? (
              <PaperSurface
                tone="cream"
                tornBottom
                radius={0}
                borderWidth={0}
                elevation="none"
                style={st.identityStripWrap}
              >
                <View style={st.usernamePromptBar} testID="leaderboard-username-prompt">
                  <TouchableOpacity
                    testID="social-name-edit-trigger"
                    onPress={() => {
                      sfx('click');
                      setUsernameModalOpen(true);
                    }}
                    style={st.promptIdentityBtn}
                    activeOpacity={0.85}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel="Set your custom leaderboard username"
                  >
                    <FighterAvatar
                      character={selfFighter}
                      size={32}
                      animate={false}
                      lightweight
                      closeup="face"
                      showStandeeBase={false}
                    />
                    <View style={st.promptTextCol}>
                      <Text style={st.promptHeadline} numberOfLines={1}>
                        Playing as {selfNameSafe}
                      </Text>
                      <Text style={st.promptSub} numberOfLines={1}>
                        Set a username for all your scores
                      </Text>
                    </View>
                    <View style={st.setNameChip}>
                      <NineSlicePlate
                        source={NB3_HUB_ASSETS.pillGold}
                        slice={NB3_HUB_SLICES.pillGold.slice}
                        edgeWidth={NB3_HUB_SLICES.pillGold.edgeWidth}
                      />
                      <CraftIcon name="pencil" size={13} />
                      <Text style={st.setNameChipText}>Set Name</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              </PaperSurface>
            ) : (
              <PaperSurface
                tone="cream"
                tornBottom
                radius={0}
                borderWidth={0}
                elevation="none"
                style={st.identityStripWrap}
              >
                <View style={st.profileBar}>
                  <TouchableOpacity
                    testID="social-name-edit-trigger"
                    onPress={() => {
                      sfx('click');
                      setUsernameModalOpen(true);
                    }}
                    style={st.profileIdentity}
                    activeOpacity={0.8}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit username ${selfNameSafe}`}
                  >
                    <FighterAvatar
                      character={selfFighter}
                      size={34}
                      animate={false}
                      lightweight
                      closeup="face"
                      showStandeeBase={false}
                    />
                    <Text style={st.profileName} numberOfLines={1}>
                      {selfNameSafe}
                    </Text>
                    <View style={st.editPill}>
                      <NineSlicePlate
                        source={NB3_HUB_ASSETS.pillTeal}
                        slice={NB3_HUB_SLICES.pillTeal.slice}
                        edgeWidth={NB3_HUB_SLICES.pillTeal.edgeWidth}
                      />
                      <CraftIcon name="pencil" size={12} />
                      <Text style={st.editHint}>Edit</Text>
                    </View>
                  </TouchableOpacity>

                  {profile && (
                    <TouchableOpacity
                      testID="social-invite-top"
                      onPress={handleInviteFriend}
                      style={st.tapedCodeBtn}
                      activeOpacity={0.85}
                      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Share friend code ${formatFriendCodeDisplay(profile.friendCode)}`}
                    >
                      <NineSlicePlate
                        source={NB3_HUB_ASSETS.lbCodeTape}
                        slice={NB3_HUB_SLICES.lbCodeTape.slice}
                        edgeWidth={NB3_HUB_SLICES.lbCodeTape.edgeWidth}
                      />
                      <Text style={st.codeChipPrefix}>CODE</Text>
                      <Text style={st.codeChipLabel}>{formatFriendCodeDisplay(profile.friendCode)}</Text>
                      <CraftIcon name="copy" size={13} />
                    </TouchableOpacity>
                  )}
                </View>
              </PaperSurface>
            )}

            {statusBanner && (
              <View style={st.banner} testID="leaderboard-status-banner">
                <Text style={st.bannerText}>{statusBanner}</Text>
                <TouchableOpacity
                  onPress={() => setStatusBanner(null)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss notice"
                >
                  <Icon name="lorc/cross-mark" size={14} color={INK} noShadow />
                </TouchableOpacity>
              </View>
            )}

            {/* Collapsible Friends Manager Drawer */}
            {friendsDrawerOpen && (
              <View style={st.friendsDrawer} testID="friends-manager-drawer">
                {profile && !hasCustomName && (
                  <View style={st.drawerCodeRow}>
                    <Text style={st.drawerCodeText}>
                      Your Friend Code: <Text style={st.drawerCodeMono}>{formatFriendCodeDisplay(profile.friendCode)}</Text>
                    </Text>
                    <TouchableOpacity
                      testID="social-invite-top"
                      onPress={handleInviteFriend}
                      style={st.drawerShareChip}
                      activeOpacity={0.85}
                    >
                      <CraftIcon name="sparkles" size={13} />
                      <Text style={st.codeChipLabel}>Share</Text>
                    </TouchableOpacity>
                  </View>
                )}

                <View style={st.addFriendRow}>
                  <TextInput
                    testID="friend-code-input"
                    value={friendCodeInput}
                    onChangeText={setFriendCodeInput}
                    placeholder="Friend Code (e.g. FOX-942)"
                    placeholderTextColor="#9A9186"
                    autoCapitalize="characters"
                    maxLength={8}
                    style={[st.input, { flex: 1 }]}
                    onSubmitEditing={handleAddFriend}
                  />
                  <TouchableOpacity
                    testID="friend-code-add"
                    onPress={handleAddFriend}
                    style={st.smallGoldBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                  >
                    <Text style={st.smallBtnText}>Add</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="friend-invite-share"
                    onPress={handleInviteFriend}
                    style={st.smallTealBtn}
                    hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                  >
                    <Text style={[st.smallBtnText, { color: COLORS.canvasWhite }]}>Invite</Text>
                  </TouchableOpacity>
                </View>

                {friends.length === 0 ? (
                  <Text style={st.friendsEmptyNote}>
                    No friends added yet — send your invite link so you and your friends can race scores together!
                  </Text>
                ) : (
                  <ScrollView style={{ maxHeight: 132 }} contentContainerStyle={{ gap: 6 }}>
                    {friends.map(f => (
                      <View key={f.playerId} style={st.friendRow}>
                        <FighterAvatar
                          character={f.fighter as CharacterName}
                          size={28}
                          framed
                          animate={false}
                          lightweight
                          closeup="face"
                          loadoutOverride={f.wardrobe ?? EMPTY_FROZEN_WARDROBE}
                        />
                        <Text style={st.friendName} numberOfLines={1}>
                          {safeDisplayNameForViewer(f.displayName)}
                        </Text>
                        <Text style={st.friendCodeTag}>{formatFriendCodeDisplay(f.friendCode)}</Text>
                        <TouchableOpacity
                          onPress={() => handleRemoveFriend(f)}
                          style={st.removeBtn}
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        >
                          <Text style={st.removeBtnText}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                )}

                {blockedPlayers.length > 0 && (
                  <View style={st.blockedSection} testID="blocked-players-section">
                    <Text style={st.blockedHeading}>HIDDEN PLAYERS ({blockedPlayers.length})</Text>
                    {blockedPlayers.map(bp => (
                      <View key={bp.playerId} style={st.friendRow}>
                        <Text style={st.friendName} numberOfLines={1}>{bp.displayName}</Text>
                        <TouchableOpacity
                          testID={`unblock-player-${bp.playerId}`}
                          onPress={() => handleUnblockPlayer(bp)}
                          style={st.removeBtn}
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                        >
                          <Text style={st.removeBtnText}>Restore</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}

            {/* Focused Level/Mode Banner (in-level view) OR Full Mode/Level Switcher (Main Menu view) */}
            {scopeLocked ? (
              <View style={st.lockedScopeBanner} testID="leaderboard-locked-scope-banner">
                <CraftIcon name={lockedScopeMeta.bannerCraftIcon} size={16} />
                <Text style={st.lockedScopeText} numberOfLines={1}>
                  {lockedScopeMeta.bannerLabel}
                </Text>
                <View style={st.lockedScopeBadge}>
                  <Text style={st.lockedScopeBadgeText}>{lockedScopeMeta.bannerBadge}</Text>
                </View>
              </View>
            ) : (
              <>
                <View style={st.scopeRow}>
                  <TouchableOpacity
                    testID="scope-tab-adventure"
                    onPress={() => {
                      sfx('click');
                      setScope(adventureLeaderboardScope(activeAdventureLevelId));
                    }}
                    style={[st.scopeBtn, scopeMode === 'adventure' && st.scopeBtnOn]}
                    hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  >
                    <NineSlicePlate
                      source={scopeMode === 'adventure' ? NB3_HUB_ASSETS.tabDark : NB3_HUB_ASSETS.cardCream}
                      slice={scopeMode === 'adventure' ? NB3_HUB_SLICES.tabDark.slice : NB3_HUB_SLICES.cardCream.slice}
                      edgeWidth={scopeMode === 'adventure' ? NB3_HUB_SLICES.tabDark.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
                    />
                    <Text style={[st.scopeText, scopeMode === 'adventure' && st.scopeTextOn]} numberOfLines={1}>
                      Adventure
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="scope-tab-daily-summit"
                    onPress={() => {
                      sfx('click');
                      setScope(summitDailyLeaderboardScope(todayUtc));
                    }}
                    style={[st.scopeBtn, scopeMode === 'daily_summit' && st.scopeBtnOn]}
                    hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  >
                    <NineSlicePlate
                      source={scopeMode === 'daily_summit' ? NB3_HUB_ASSETS.tabDark : NB3_HUB_ASSETS.cardCream}
                      slice={scopeMode === 'daily_summit' ? NB3_HUB_SLICES.tabDark.slice : NB3_HUB_SLICES.cardCream.slice}
                      edgeWidth={scopeMode === 'daily_summit' ? NB3_HUB_SLICES.tabDark.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
                    />
                    <Text style={[st.scopeText, scopeMode === 'daily_summit' && st.scopeTextOn]} numberOfLines={1}>
                      Daily Summit
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="scope-tab-summit"
                    onPress={() => {
                      sfx('click');
                      setScope(summitStandardLeaderboardScope());
                    }}
                    style={[st.scopeBtn, scopeMode === 'summit' && st.scopeBtnOn]}
                    hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  >
                    <NineSlicePlate
                      source={scopeMode === 'summit' ? NB3_HUB_ASSETS.tabDark : NB3_HUB_ASSETS.cardCream}
                      slice={scopeMode === 'summit' ? NB3_HUB_SLICES.tabDark.slice : NB3_HUB_SLICES.cardCream.slice}
                      edgeWidth={scopeMode === 'summit' ? NB3_HUB_SLICES.tabDark.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
                    />
                    <Text style={[st.scopeText, scopeMode === 'summit' && st.scopeTextOn]} numberOfLines={1}>
                      Starfall Summit
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Quick Adventure Level Picker Strip (pins active level first if beyond 1-5) */}
                {scopeMode === 'adventure' && (
                  <AdventureLevelStrip
                    activeLevelId={activeAdventureLevelId}
                    onSelectLevel={handleSelectAdventureLevel}
                  />
                )}
              </>
            )}

            {/* Audience Tabs (Friends / Global) + 3 Metric Pills — wraps cleanly on 320px */}
            <View style={st.filterRow}>
              <View style={st.segmented}>
                {(['friends', 'global'] as const).map(tab => {
                  const isActive = view === tab;
                  return (
                      <TouchableOpacity
                        key={tab}
                        testID={`audience-tab-${tab}`}
                        onPress={() => {
                          sfx('click');
                          setView(tab);
                        }}
                        style={[st.segBtn, isActive && st.segBtnOn]}
                        hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: isActive }}
                      >
                        {isActive ? (
                          <NineSlicePlate
                            source={NB3_HUB_ASSETS.pillTeal}
                            slice={NB3_HUB_SLICES.pillTeal.slice}
                            edgeWidth={NB3_HUB_SLICES.pillTeal.edgeWidth}
                          />
                        ) : (
                          <>
                            <PaperTextureLayer
                              tone="cream"
                              opacity={0.28}
                              blendMode="multiply"
                            />
                            <View pointerEvents="none" style={st.segStitch} />
                          </>
                        )}
                        <Text style={[st.segText, isActive && st.segTextOn]}>
                          {tab === 'friends' ? `Friends${friendCount > 0 ? ` (${friendCount})` : ''}` : 'Global'}
                        </Text>
                      </TouchableOpacity>
                  );
                })}
              </View>

              <View style={st.metricRow}>
                {SOCIAL_METRICS.map(m => {
                  const isActive = metric === m;
                  return (
                    <TouchableOpacity
                      key={m}
                      testID={`metric-tab-${m}`}
                      onPress={() => {
                        sfx('click');
                        setMetric(m);
                      }}
                      style={[st.metricPill, isActive && st.metricPillOn]}
                      hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isActive }}
                    >
                      <NineSlicePlate
                        source={isActive ? NB3_HUB_ASSETS.pillGold : NB3_HUB_ASSETS.cardCream}
                        slice={isActive ? NB3_HUB_SLICES.pillGold.slice : NB3_HUB_SLICES.cardCream.slice}
                        edgeWidth={isActive ? NB3_HUB_SLICES.pillGold.edgeWidth : NB3_HUB_SLICES.cardCream.edgeWidth}
                      />
                      <Text style={[st.metricText, isActive && st.metricTextOn]}>
                        {SOCIAL_METRIC_LABELS[m].short}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Leaderboard Body */}
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={st.listContent}
              onScroll={handleListScroll}
              scrollEventThrottle={32}
            >
              {loading && resolvedVisibleEntries.length === 0 ? (
                <View style={st.centerState}>
                  <ActivityIndicator size="small" color={INK} />
                  <Text style={st.stateText}>Loading scores…</Text>
                </View>
              ) : errorText ? (
                <View style={st.centerState}>
                  <Text style={st.stateTitle}>Could not load leaderboard</Text>
                  <Text style={st.stateText}>{errorText}</Text>
                  <TouchableOpacity onPress={loadBoard} style={st.smallGoldBtn}>
                    <Text style={st.smallBtnText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              ) : view === 'friends' && friendCount === 0 ? (
                <View style={st.emptyFriendsCard} testID="leaderboard-empty-friends">
                  <CraftIcon name="people" size={36} sticker />
                  <Text style={st.emptyFriendsTitle}>
                    {scopeLocked ? lockedScopeMeta.emptyFriendsTitle : 'Challenge your friends!'}
                  </Text>
                  <Text style={st.emptyFriendsBody}>
                    Send TrioEvo to your friends or partner to compare DPM, Fastest Wins, Biggest Hits, and watch each other’s replays.
                  </Text>
                  <TouchableOpacity
                    testID="empty-friends-invite-btn"
                    onPress={handleInviteFriend}
                    style={st.inviteHeroBtn}
                    activeOpacity={0.85}
                  >
                    <CraftIcon name="sparkles" size={16} />
                    <Text style={st.inviteHeroText}>Send TrioEvo to Friends</Text>
                  </TouchableOpacity>
                  <View style={st.emptyCodeRow}>
                    <TextInput
                      value={friendCodeInput}
                      onChangeText={setFriendCodeInput}
                      placeholder="Have a friend's code? (FOX-942)"
                      placeholderTextColor="#9A9186"
                      autoCapitalize="characters"
                      maxLength={8}
                      style={[st.input, { flex: 1 }]}
                      onSubmitEditing={handleAddFriend}
                    />
                    <TouchableOpacity onPress={handleAddFriend} style={st.smallTealBtn}>
                      <Text style={[st.smallBtnText, { color: COLORS.canvasWhite }]}>Add</Text>
                    </TouchableOpacity>
                  </View>
                  <TouchableOpacity
                    testID="empty-friends-view-global"
                    onPress={() => {
                      sfx('click');
                      setView('global');
                    }}
                    style={st.browseGlobalBtn}
                    activeOpacity={0.85}
                  >
                    <CraftIcon name="trophy" size={14} />
                    <Text style={st.browseGlobalText}>Browse Global Leaderboard</Text>
                  </TouchableOpacity>
                </View>
              ) : resolvedVisibleEntries.length === 0 ? (
                <View style={st.centerState} testID="leaderboard-empty">
                  <CraftIcon name="trophy" size={34} sticker />
                  <Text style={st.stateTitle}>
                    {scopeLocked ? lockedScopeMeta.emptyTitle : 'No scores posted yet'}
                  </Text>
                  <Text style={st.stateText}>
                    {scopeLocked ? lockedScopeMeta.emptySubtitle : 'Play a round and claim the #1 spot!'}
                  </Text>
                </View>
              ) : (
                <>
                  {displayedEntries.map(entry => {
                    const safeName = safeDisplayNameForViewer(entry.displayName);
                    return (
                      <LeaderboardEntryRow
                        key={`${entry.replayId}-${entry.rank}`}
                        entry={entry}
                        metric={metric}
                        disambiguateName={collidingNames.has(safeName.toLowerCase())}
                        isNarrow={isNarrow}
                        compactWeapons={compactWeapons}
                        hasWatchHandler={Boolean(onWatchReplay)}
                        canCopyBuild={Boolean(adventureSave)}
                        hasChallengeHandler={Boolean(onChallengeEntry)}
                        isLoadingReplay={loadingReplayId === entry.replayId}
                        onOpenUsername={handleOpenUsername}
                        onInspectWeapon={handleInspectWeapon}
                        onWatchEntry={handleWatchEntry}
                        onCopyBuild={handleCopyBuild}
                        onChallengeEntry={handleChallengeRow}
                        onModerateEntry={handleModerateRow}
                      />
                    );
                  })}
                  {remainingRowCount > 0 && (
                    <TouchableOpacity
                      testID="leaderboard-load-more"
                      onPress={handleLoadMoreRows}
                      activeOpacity={0.85}
                      style={st.loadMoreBtn}
                      accessibilityRole="button"
                      accessibilityLabel={`Show ${Math.min(ROW_BATCH_SIZE, remainingRowCount)} more scores`}
                    >
                      <NineSlicePlate
                        source={NB3_HUB_ASSETS.cardCream}
                        slice={NB3_HUB_SLICES.cardCream.slice}
                        edgeWidth={NB3_HUB_SLICES.cardCream.edgeWidth}
                      />
                      <Text style={st.loadMoreText}>
                        {`Show more (${Math.min(ROW_BATCH_SIZE, remainingRowCount)} of ${remainingRowCount} more)`}
                      </Text>
                    </TouchableOpacity>
                  )}
                </>
              )}
            </ScrollView>

            {/* Sticky Espresso-Charcoal NB3 4-Brass-Rivet Self-Rank Footer Bar */}
            {(footerSelfEntry || profile) && (
              <View style={st.selfBar} testID="leaderboard-self-bar">
                <NineSlicePlate
                  source={NB3_HUB_ASSETS.lbFooterRiveted}
                  slice={NB3_HUB_SLICES.lbFooterRiveted.slice}
                  edgeWidth={NB3_HUB_SLICES.lbFooterRiveted.edgeWidth}
                />
                <FighterAvatar
                  character={(footerSelfEntry?.fighter ?? selfFighter) as CharacterName}
                  size={30}
                  animate={false}
                  lightweight
                  closeup="face"
                  showStandeeBase={false}
                  loadoutOverride={footerSelfWardrobe}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={st.selfBarName} numberOfLines={1}>
                    {footerSelfEntry
                      ? `#${footerSelfEntry.rank} · ${safeDisplayNameForViewer(footerSelfEntry.displayName)}`
                      : selfNameSafe}
                  </Text>
                  <Text style={st.selfBarEyebrow} numberOfLines={1}>
                    {footerSelfEntry
                      ? `${formatMetricValueFor(footerSelfEntry, metric)} ${SOCIAL_METRIC_LABELS[metric].short}`
                      : 'Unranked yet'}
                  </Text>
                </View>
                <TouchableOpacity
                  testID={selfVisibleInList ? 'leaderboard-self-bar-edit-name' : 'leaderboard-self-edit-name'}
                  onPress={handleOpenUsername}
                  style={st.selfBarEditBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Edit your username"
                >
                  <NineSlicePlate
                    source={NB3_HUB_ASSETS.pillGold}
                    slice={NB3_HUB_SLICES.pillGold.slice}
                    edgeWidth={NB3_HUB_SLICES.pillGold.edgeWidth}
                  />
                  <CraftIcon name="tag" size={13} />
                  <Text style={st.selfBarEditText}>Edit Name</Text>
                </TouchableOpacity>
              </View>
            )}
          </Animated.View>
          </CorrugatedFrame>
        </Animated.View>
      </View>

      {/* Shared Global Username Onboarding & Edit Modal */}
      <UsernameModal
        visible={usernameModalOpen}
        fighter={selfFighter}
        serverBaseUrl={serverBaseUrl}
        onSaved={handleUsernameSaved}
        onClose={() => setUsernameModalOpen(false)}
        testID="leaderboard-username-modal"
      />

      {/* Copy Build Feedback Modal (shows exact missing items/skills + unlock hints) */}
      {copyResultModal && (
        <MotionModal visible interactive transparent onRequestClose={() => setCopyResultModal(null)} testID="copy-build-result-modal">
          <View
            style={[
              st.subOverlay,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <View style={st.subCard}>
              <Text style={st.subTitle}>{copyResultModal.summary}</Text>
              <ScrollView style={st.subScroll} contentContainerStyle={{ gap: 6 }} bounces={false}>
                {copyResultModal.missing.length > 0 ? (
                  <>
                    <Text style={st.subEyebrow}>
                      {copyResultModal.missing.length} NOT AVAILABLE YET:
                    </Text>
                    {copyResultModal.missing.map((m, idx) => (
                      <View key={`${m.kind}-${m.id}-${idx}`} style={st.missingRow}>
                        <CraftIcon name="lock" size={15} />
                        <View style={{ flex: 1 }}>
                          <Text style={st.missingLabel}>{m.label}</Text>
                          <Text style={st.missingReason}>{m.reason}</Text>
                        </View>
                      </View>
                    ))}
                  </>
                ) : (
                  <Text style={st.stateText}>
                    Fighter, weapons, evolutions, and skill tree nodes are equipped and ready to fight!
                  </Text>
                )}
              </ScrollView>
              <TouchableOpacity
                testID="copy-build-result-ok"
                style={st.inviteHeroBtn}
                onPress={() => setCopyResultModal(null)}
              >
                <Text style={st.inviteHeroText}>Got it!</Text>
              </TouchableOpacity>
            </View>
          </View>
        </MotionModal>
      )}

      {/* Hide / Report Player Confirmation Modal (Apple Guideline 1.2 UGC compliance) */}
      {moderationTarget && (
        <MotionModal
          visible
          interactive
          transparent
          onRequestClose={() => setModerationTarget(null)}
          testID="leaderboard-moderation-modal"
        >
          <View
            style={[
              st.subOverlay,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <View style={st.subCard}>
              <Text style={st.subTitle}>
                Hide or Report {safeDisplayNameForViewer(moderationTarget.displayName)}?
              </Text>
              <Text style={st.stateText}>
                Hiding removes this player&apos;s entries from your leaderboards immediately. You can restore hidden players anytime in Friends.
              </Text>
              <View style={st.moderationActions}>
                <TouchableOpacity
                  testID="moderation-hide-btn"
                  style={st.inviteHeroBtn}
                  onPress={() => handleHidePlayer(moderationTarget)}
                  accessibilityRole="button"
                >
                  <Text style={st.inviteHeroText}>Hide Player</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="moderation-report-btn"
                  style={[st.inviteHeroBtn, st.reportDangerBtn]}
                  onPress={() => void handleReportAndHidePlayer(moderationTarget)}
                  accessibilityRole="button"
                >
                  <Text style={[st.inviteHeroText, { color: COLORS.canvasWhite }]}>
                    Report &amp; Hide
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="moderation-cancel-btn"
                  style={st.cancelModerationBtn}
                  onPress={() => setModerationTarget(null)}
                  accessibilityRole="button"
                >
                  <Text style={st.rowBtnText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </MotionModal>
      )}

      {/* Single WeaponExplainer Modal for inspecting build weapons */}
      {inspectedWeapon && (
        <MotionModal visible interactive transparent onRequestClose={() => setInspectedWeapon(null)}>
          <View
            style={[
              st.subOverlay,
              {
                paddingTop: Math.max(16, insets.top + 8),
                paddingBottom: Math.max(16, insets.bottom + 8),
                paddingLeft: Math.max(16, insets.left),
                paddingRight: Math.max(16, insets.right),
              },
            ]}
          >
            <View style={st.subCard}>
              <ScrollView style={st.subScroll} bounces={false}>
                <WeaponExplainer
                  weapon={inspectedWeapon.weapon}
                  build={{ level: inspectedWeapon.level, tuning: {} }}
                  evolutionMode="preview"
                  equippedEvolutionId={inspectedWeapon.evoId ?? null}
                  evolutionUnlockContext={
                    scope.startsWith('summit:') || scope.startsWith('spire') ? 'summit' : 'adventure'
                  }
                  defaultOpen
                />
              </ScrollView>
              <TouchableOpacity style={st.inviteHeroBtn} onPress={() => setInspectedWeapon(null)}>
                <Text style={st.inviteHeroText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </MotionModal>
      )}
    </MotionModal>
  );
};

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  backdropScrim: {
    backgroundColor: 'rgba(24, 18, 14, 0.74)',
  },
  sheetWrap: {
    width: '100%',
    maxWidth: 496,
  },
  frameOuter: {
    width: '100%',
  },
  frameInner: {
    overflow: 'hidden',
    borderWidth: 0,
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  nb3HeaderWrap: {
    position: 'relative',
    zIndex: 8,
    marginHorizontal: -2,
    marginTop: -2,
    paddingBottom: 9,
  },
  nb3HeaderPlate: {
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  nb3HeaderContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
  },
  nb3HeaderContentNarrow: {
    paddingHorizontal: 9,
    gap: 4,
  },
  headerTrophyBox: {
    width: 36,
    height: 36,
    flexShrink: 0,
  },
  headerTrophyBoxNarrow: {
    width: 28,
    height: 28,
  },
  nb3HeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  nb3HeaderRightNarrow: {
    gap: 4,
  },
  headerCloseBtn: {
    position: 'relative',
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  headerCloseStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 13.5,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  pillTexClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 999,
    overflow: 'hidden',
  },
  rectTexClip: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 7.5,
    overflow: 'hidden',
  },
  headerLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 0,
  },
  headerTitleCol: {
    flexShrink: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: '#6E5015',
  },
  eyebrowNarrow: {
    fontSize: 9,
    letterSpacing: 0.4,
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontSize: 18,
    fontWeight: '900',
    color: PAPER.ink,
  },
  titleNarrow: {
    fontSize: 15,
  },
  headerPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.cream,
  },
  headerPillNarrow: {
    minHeight: 30,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  headerPillActive: {
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  headerPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  headerPillTextNarrow: {
    fontSize: 10.5,
  },
  headerPillTextActive: {
    color: COLORS.canvasWhite,
  },
  pillStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  pillStitchLight: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchLight,
  },
  identityStripWrap: {
    position: 'relative',
    marginTop: -9,
    zIndex: 4,
  },
  usernamePromptBar: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 5,
  },
  promptIdentityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 38,
  },
  promptTextCol: {
    flex: 1,
    minWidth: 0,
  },
  promptHeadline: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.ink,
  },
  promptSub: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: '#7A5416',
  },
  setNameChip: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  setNameChipText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  profileBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 5,
  },
  profileIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
    minHeight: 34,
  },
  profileName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: PAPER.ink,
    flexShrink: 1,
  },
  editPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  editHint: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
  tapedCodeBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 32,
    paddingHorizontal: 18,
    paddingVertical: 5,
  },
  codeChipPrefix: {
    position: 'relative',
    zIndex: 2,
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: '#6E5538',
  },
  drawerShareChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.kraftLight,
    borderWidth: 1.25,
    borderColor: PAPER.kraftDark,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    ...PAPER_SHADOW.sm,
  },
  codeChipLabel: {
    position: 'relative',
    zIndex: 2,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#CCFBF1',
    borderBottomWidth: 1.5,
    borderColor: INK,
  },
  bannerText: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  friendsDrawer: {
    padding: 10,
    gap: 8,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 2,
    borderColor: INK,
  },
  drawerCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  drawerCodeText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: '#57534E',
  },
  drawerCodeMono: {
    fontFamily: MONO_FONT,
    fontWeight: '900',
    color: INK,
  },
  addFriendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  input: {
    minHeight: 38,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.5,
    borderColor: INK,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: INK,
    minWidth: 110,
  },
  friendsEmptyNote: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    color: '#57534E',
    lineHeight: 17,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#D6CFC5',
  },
  friendName: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '800',
    color: INK,
  },
  friendCodeTag: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: '#57534E',
    fontVariant: ['tabular-nums'],
  },
  removeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: COLORS.redSurface,
  },
  removeBtnText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.redSurface,
  },
  lockedScopeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 10,
    marginTop: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FEF9C3',
    borderWidth: 1.5,
    borderColor: INK,
  },
  lockedScopeText: {
    flex: 1,
    minWidth: 0,
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  lockedScopeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: INK,
  },
  lockedScopeBadgeText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: COLORS.actionYellow,
  },
  scopeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 5,
    paddingHorizontal: 10,
    paddingTop: 6,
    backgroundColor: '#DFCFAF',
    borderBottomWidth: 2,
    borderBottomColor: '#362E29',
  },
  scopeBtn: {
    position: 'relative',
    flex: 1,
    minHeight: 34,
    paddingHorizontal: 8,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scopeBtnOn: {
    paddingVertical: 8,
    marginBottom: -2,
    zIndex: 2,
  },
  scopeText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#46382C',
  },
  scopeTextOn: {
    fontWeight: '900',
    color: PAPER.gold,
  },
  levelStrip: {
    maxHeight: 42,
    marginTop: 7,
  },
  levelStripContent: {
    paddingHorizontal: 10,
    gap: 6,
    alignItems: 'center',
  },
  levelChip: {
    position: 'relative',
    minHeight: 30,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: '#D0BD9F',
    backgroundColor: PAPER.cream,
    justifyContent: 'center',
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  levelChipOn: {
    borderColor: PAPER.goldDark,
    borderBottomColor: PAPER.goldEdge,
    backgroundColor: PAPER.gold,
  },
  levelChipStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#B39776',
  },
  levelChipStitchOn: {
    borderColor: '#9A6914',
  },
  levelChipText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  levelChipTextOn: {
    color: PAPER.ink,
    fontWeight: '900',
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#CBB89A',
    overflow: 'hidden',
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
  },
  segBtn: {
    position: 'relative',
    minHeight: 32,
    paddingHorizontal: 11,
    paddingVertical: 5,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  segBtnOn: {
    backgroundColor: 'transparent',
  },
  segStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 5.5,
    borderWidth: 1.05,
    borderStyle: 'dashed',
    borderColor: '#A98C68',
  },
  segStitchOn: {
    borderColor: PAPER.stitchLight,
  },
  segText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  segTextOn: {
    color: COLORS.canvasWhite,
  },
  metricRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  metricPill: {
    position: 'relative',
    minHeight: 33,
    paddingHorizontal: 11,
    paddingVertical: 6,
    justifyContent: 'center',
  },
  metricPillOn: {
    backgroundColor: 'transparent',
  },
  metricText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  metricTextOn: {
    color: PAPER.ink,
  },
  listContent: {
    paddingHorizontal: 10,
    paddingBottom: 14,
    gap: 7,
  },
  centerState: {
    paddingVertical: 34,
    alignItems: 'center',
    gap: 8,
  },
  stateTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: INK,
  },
  stateText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    color: '#57534E',
    textAlign: 'center',
    lineHeight: 18,
  },
  emptyFriendsCard: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 16,
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  emptyFriendsTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 17,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  emptyFriendsBody: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    color: '#57534E',
    textAlign: 'center',
    lineHeight: 19,
  },
  inviteHeroBtn: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
    alignSelf: 'stretch',
  },
  inviteHeroText: {
    fontFamily: BODY_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
  },
  emptyCodeRow: {
    flexDirection: 'row',
    gap: 6,
    alignSelf: 'stretch',
    marginTop: 2,
  },
  browseGlobalBtn: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: COLORS.tealSurface,
    backgroundColor: '#F0FDFA',
  },
  browseGlobalText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.tealSurface,
  },
  smallGoldBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallTealBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.tealSurface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  smallBtnText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  entryCard: {
    position: 'relative',
    paddingHorizontal: 13,
    paddingVertical: 11,
    gap: 6,
  },
  entryCardFirst: {
    paddingTop: 12,
  },
  entryCardSelf: {
    paddingTop: 11,
  },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  nb3MedalWrap: {
    position: 'relative',
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  nb3MedalWrapFirst: {
    width: 40,
    height: 40,
  },
  nb3MedalText: {
    position: 'absolute',
    textAlign: 'center',
  },
  nb3MedalTextFirst: {
    top: 17,
    fontSize: 11,
  },
  rankBadge: {
    position: 'relative',
    minWidth: 34,
    minHeight: 32,
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#C5B49A',
    backgroundColor: PAPER.creamDeep,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 2,
    gap: 1,
    overflow: 'visible',
  },
  rankFloatingStar: {
    position: 'absolute',
    top: -6,
    right: -6,
    zIndex: 6,
  },
  rankBadgeStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  rankBadgeGold: {
    backgroundColor: PAPER.gold,
    borderColor: PAPER.goldEdge,
  },
  rankBadgeSilver: {
    backgroundColor: '#E5E1D8',
    borderColor: '#A8A298',
  },
  rankBadgeBronze: {
    backgroundColor: '#E2B07E',
    borderColor: '#A87443',
  },
  rankText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  entryNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
  },
  entryName: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: INK,
    flexShrink: 1,
  },
  youPill: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 999,
    backgroundColor: COLORS.tealSurface,
    borderWidth: 1.25,
    borderColor: INK,
    flexShrink: 0,
  },
  youPillText: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    letterSpacing: 0.3,
  },
  inlineEditBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.25,
    borderColor: COLORS.tealSurface,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  entrySubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minWidth: 0,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1,
    flexShrink: 0,
  },
  entrySub: {
    flexShrink: 1,
    minWidth: 0,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: '#57534E',
    letterSpacing: -0.15,
  },
  entrySubTime: {
    flexShrink: 0,
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: '#57534E',
    fontVariant: ['tabular-nums'],
  },
  scoreBox: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  scoreVal: {
    fontFamily: DISPLAY_FONT,
    fontSize: 16.5,
    fontWeight: '900',
    letterSpacing: 0.25,
    color: '#2A1E15',
    fontVariant: ['tabular-nums'],
  },
  scoreUnit: {
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: '#78716C',
    textTransform: 'uppercase',
  },
  buildStripScroll: {
    flexGrow: 0,
    flexShrink: 0,
  },
  buildStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    paddingVertical: 1,
    paddingRight: 4,
  },
  weaponBadge: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 25,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: '#CEBB9E',
    backgroundColor: PAPER.cream,
    ...PAPER_SHADOW.sm,
  },
  weaponBadgeStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 999,
    borderWidth: 0.85,
    borderStyle: 'dashed',
    borderColor: '#B89E7E',
  },
  weaponBadgeEvo: {
    borderColor: PAPER.goldDark,
    backgroundColor: '#FAF1DA',
  },
  weaponBadgeText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  skillCountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    minHeight: 24,
    paddingHorizontal: 6.5,
    paddingVertical: 2.5,
    borderRadius: 999,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
  },
  skillCountText: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  entryActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  rowBtn: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  rowBtnNarrow: {
    paddingHorizontal: 4,
    gap: 2,
  },
  rowBtnWatch: {
    flex: 0.9,
  },
  rowBtnCopy: {
    flex: 1.24,
  },
  rowBtnChallenge: {
    flex: 1.12,
  },
  rowBtnTeal: {
    backgroundColor: 'transparent',
  },
  rowBtnGold: {
    backgroundColor: 'transparent',
  },
  rowBtnDisabled: {
    opacity: 0.45,
  },
  rowBtnText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  rowBtnTextNarrow: {
    fontSize: 9.5,
  },
  rowBtnTextLight: {
    color: COLORS.canvasWhite,
  },
  moderateBtn: {
    position: 'relative',
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  blockedSection: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderColor: '#E5DDD0',
    gap: 4,
  },
  blockedHeading: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#78716C',
  },
  moderationActions: {
    gap: 8,
    marginTop: 4,
  },
  reportDangerBtn: {
    backgroundColor: COLORS.redSurface,
    borderColor: INK,
  },
  cancelModerationBtn: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    backgroundColor: COLORS.paperBeige,
  },
  selfBar: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 16,
    paddingVertical: 11,
    marginHorizontal: -2,
    marginBottom: -2,
  },
  selfBarEyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.3,
    color: '#E6C988',
    fontVariant: ['tabular-nums'],
  },
  selfBarName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: PAPER.cream,
    fontVariant: ['tabular-nums'],
  },
  selfBarEditBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  selfBarEditText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  subOverlay: {
    flex: 1,
    backgroundColor: 'rgba(24, 18, 14, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  subCard: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '90%',
    backgroundColor: PAPER.cream,
    borderRadius: 16,
    borderWidth: 3,
    borderBottomWidth: 5,
    borderColor: PAPER.kraftRim,
    padding: 14,
    gap: 10,
    overflow: 'hidden',
    ...PAPER_SHADOW.lg,
  },
  subScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  subTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 16,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  subEyebrow: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: COLORS.redSurface,
  },
  missingRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FECACA',
  },
  missingLabel: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  missingReason: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    color: '#57534E',
  },
  loadMoreBtn: {
    position: 'relative',
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginTop: 4,
    marginBottom: 8,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
});

export default LeaderboardModal;
