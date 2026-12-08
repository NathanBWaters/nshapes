/**
 * /dev/3d-sandbox — Phase 1 Axolotl 3D Toon Proof-of-Concept Studio (Track A: Blender 5.3 + Three.js).
 *
 * Interactive dev-only sandbox comparing a live 60fps Three.js 2D-cel shaded 3D Axolotl
 * (`app/dev/assets/3d/axolotl-blender.glb`, Dream Loop Pro Mode 8.2 / 10 PASS) side-by-side
 * with Gemini Omni 1.2 Flash acting beats and the 4-view Nano Banana Pro orthographic turnaround.
 *
 * Zero risk to the live game: strictly inside `app/dev/`, auto-stripped from ALL production
 * bundles by `metro.config.js` (`blockList` + dev-only `.glb` assetExt).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type ImageSourcePropType,
} from 'react-native';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import {
  Enemy3DPreview,
  getClipsForEnemy3D,
  getNextEnemy3DClip,
  type Enemy3DClipId,
  type Enemy3DTelemetry,
} from '@/components/enemies/Enemy3DPreview';
import { hasEnemySpriteAtlas } from '@/components/enemies/enemySpriteRegistry';
import { useAppActive } from '@/hooks/useAppActive';
import { COLORS, RADIUS } from '@/utils/colors';
import type { EnemyAmbientMood } from '@/utils/enemyAnimations';
import { MONO_FONT } from '@/utils/fonts';
import { MOCHI_INK } from '@/rig/mannequin';
import { CHARACTERS, CHARACTERS_BY_ID } from '@/rig/characters';
import { COSMETICS_BY_SLOT } from '@/rig/cosmetics';
import { EYE_STYLES } from '@/rig/emotions';
import type { CosmeticSlot, EyeStyleId, RigCharacterId } from '@/rig/types';
import { resolveCharacter3DGlbUrl } from '@/three/character3DAssets';
import {
  ALL_ENEMY_3D_NAMES,
  ENEMY_3D_PROFILES,
  getEnemy3DProfile,
  type Enemy3DFamily,
  type Enemy3DProfile,
} from '@/three/enemy3DProfiles';
import { getAvailableEnemy3DNames, hasEnemy3DAsset } from '@/three/enemy3DAssets';
import { DEFAULT_ENEMY_TOON_STYLE } from '@/three/enemyToonRenderer';
import {
  AxolotlToonController,
  DEFAULT_TOON_STYLE,
  type AxolotlClipId,
  type AxolotlCoreClipId,
  type AxolotlTelemetry,
  type Cosmetic3DLoadout,
} from '@/three/axolotlToonRenderer';
import type { AxolotlExpressionId } from '@/three/axolotlFaceAtlas';

const INK = MOCHI_INK;
const PARCHMENT = '#F4ECDA';
const CARD_BG = '#FFFDF8';
const CORAL = '#DA6D78';
const TEAL = '#0F766E';
const PASS_GREEN = '#15803D';

const REF_IMAGES = {
  turnaround: require('./assets/3d/axolotl-turnaround.webp') as ImageSourcePropType,
  neutral: require('./assets/pipeline/axolotl-pose0.webp') as ImageSourcePropType,
  idle: require('./assets/pipeline/axolotl-omni-idle.webp') as ImageSourcePropType,
  attack: require('./assets/pipeline/axolotl-omni-attack.webp') as ImageSourcePropType,
  cheer: require('./assets/pipeline/axolotl-omni-cheer.webp') as ImageSourcePropType,
  hurt: require('./assets/pipeline/axolotl-omni-hurt.webp') as ImageSourcePropType,
  sleepy: require('./assets/pipeline/axolotl-omni-sleepy.webp') as ImageSourcePropType,
  dlTurnR1: require('./assets/3d/dreamloop-turnaround-r1.webp') as ImageSourcePropType,
  dlTurnR4: require('./assets/3d/dreamloop-turnaround-r4.webp') as ImageSourcePropType,
  dlTurnR8: require('./assets/3d/dreamloop-turnaround-r8.webp') as ImageSourcePropType,
  dlTurnR20: require('./assets/3d/dreamloop-turnaround-r20.webp') as ImageSourcePropType,
  dlActR1: require('./assets/3d/dreamloop-acting-r1.webp') as ImageSourcePropType,
  dlActR8: require('./assets/3d/dreamloop-acting-r8.webp') as ImageSourcePropType,
  dlActR20: require('./assets/3d/dreamloop-acting-r20.webp') as ImageSourcePropType,
  dlSpinR20: require('./assets/3d/dreamloop-360-r20.webp') as ImageSourcePropType,
  dlEmotesR20: require('./assets/3d/dreamloop-emotes-r20.webp') as ImageSourcePropType,
} as const;

interface ClipDef {
  id: AxolotlClipId;
  label: string;
  refBadge: string;
  refKey: AxolotlCoreClipId;
  note: string;
  peakT: number;
}

const CLIPS: readonly ClipDef[] = [
  {
    id: 'neutral',
    label: 'Neutral',
    refBadge: 'Pose0 · Nano Banana 2.1',
    refKey: 'neutral',
    note: 'Canonical Ref #08 proportions, 3-toed salamander paws, rich coral gills & horizontal-first J-tail.',
    peakT: 0.0,
  },
  {
    id: 'idle',
    label: 'Idle',
    refBadge: 'Omni 1.2 Flash · Idle',
    refKey: 'idle',
    note: 'Cheerful counter-clockwise head tilt, rhythmic ^ ^ blink, aquatic gill float & gentle tail sway.',
    peakT: 0.25,
  },
  {
    id: 'attack',
    label: 'Attack',
    refBadge: 'Omni 1.2 Flash · Attack',
    refKey: 'attack',
    note: 'Forward-right lunge, parallel double-paw reach, rear kick, fierce >▽< roar & aerodynamic tail.',
    peakT: 0.5,
  },
  {
    id: 'cheer',
    label: 'Cheer',
    refBadge: 'Omni 1.2 Flash · Cheer',
    refKey: 'cheer',
    note: 'Joyful V-arms with stencil-crisp 3-toed outlines, wide planted feet & Sanrio giggle mouth.',
    peakT: 0.5,
  },
  {
    id: 'hurt',
    label: 'Hurt',
    refBadge: 'Omni 1.2 Flash · Hurt',
    refKey: 'hurt',
    note: 'True 3D CheekPuff Shape Key morph + rosy blush clouds + pinched )w( mouth + clutched paws.',
    peakT: 0.5,
  },
  {
    id: 'sleepy',
    label: 'Sleepy',
    refBadge: 'Omni 1.2 Flash · Sleepy',
    refKey: 'sleepy',
    note: 'Slow belly breathing, cozy hunched paws, drooping drowsy gills & peaceful closed-eye smile.',
    peakT: 0.5,
  },
  {
    id: 'victory_boogie',
    label: 'Boogie',
    refBadge: '3D Emote · Victory Boogie',
    refKey: 'cheer',
    note: 'Alternating left/right airborne cheer hops with joyful >▽< grin & rhythmic tail bounce.',
    peakT: 0.22,
  },
  {
    id: 'cool_shades_flex',
    label: 'Shades',
    refBadge: '3D Emote · Cool Shades Flex',
    refKey: 'neutral',
    note: 'Sleek 2D comic sunglasses with diagonal specular glint, 3/4 swagger lean & finger-gun pose.',
    peakT: 0.30,
  },
  {
    id: 'happy_zoomies_spin',
    label: '360° Spin',
    refBadge: '3D Emote · Happy Zoomies',
    refKey: 'cheer',
    note: 'Squash anticipation -> true 360° airborne 3D spin with wide flying arms -> mochi bounce landing!',
    peakT: 0.25,
  },
  {
    id: 'counter_stance',
    label: 'Parry',
    refBadge: '3D Emote · Counter Stance',
    refKey: 'attack',
    note: 'Coiled martial focus guard -> explosive golden star-eye parry slash.',
    peakT: 0.64,
  },
  {
    id: 'muscle_flex',
    label: 'Flex',
    refBadge: '3D Emote · Muscle Flex',
    refKey: 'cheer',
    note: 'Deep CheekPuff inhale -> proud double-bicep strongman curl with bright golden star eyes.',
    peakT: 0.56,
  },
  {
    id: 'dramatic_oops',
    label: 'Oops',
    refBadge: '3D Emote · Dramatic Oops',
    refKey: 'hurt',
    note: 'Startled O_O sweat-drop slip + windmill arm flail -> bashful blushing recovery wave.',
    peakT: 0.22,
  },
  {
    id: 'hero_bow',
    label: 'Hero Bow',
    refBadge: '3D Emote · Hero Bow',
    refKey: 'idle',
    note: 'Theatrical sweep flourish -> respectful 3/4 noble bow with golden sparkles -> proud wave.',
    peakT: 0.46,
  },
  {
    id: 'bouncy_vibe',
    label: 'Vibe ;P',
    refBadge: '3D Emote · Bouncy Vibe',
    refKey: 'idle',
    note: '100 BPM lo-fi knee bounces, side-to-side sway & cheeky ;P wink tongue-blep wave.',
    peakT: 0.68,
  },
];

const EXPRESSIONS: readonly { id: AxolotlExpressionId | 'auto'; label: string }[] = [
  { id: 'auto', label: 'Auto (Clip)' },
  { id: 'neutral', label: 'Calm' },
  { id: 'idle_blink', label: 'Happy ^ ^' },
  { id: 'attack', label: 'Roar >▽<' },
  { id: 'cheer', label: 'Giggle >D<' },
  { id: 'hurt', label: 'Puff )w(' },
  { id: 'sleepy', label: 'Sleepy - -' },
  { id: 'cool_shades', label: 'Shades' },
  { id: 'silly_blep', label: 'Blep ;P' },
  { id: 'urgent_sweat', label: 'Panic O_O' },
  { id: 'dizzy_ko', label: 'Dizzy X_X' },
  { id: 'powerup_hype', label: 'Star Hype' },
  { id: 'pet_blush', label: 'Pet Blush' },
  { id: 'shield_block', label: 'Grit Block' },
];

const CAMERA_PRESETS: readonly { label: string; yaw: number; pitch: number; zoom: number }[] = [
  { label: 'Front 0°', yaw: 0, pitch: 0, zoom: 0.94 },
  { label: '3/4 30°', yaw: 30, pitch: 0, zoom: 0.94 },
  { label: 'Profile 90°', yaw: 90, pitch: 0, zoom: 0.85 },
  { label: 'Back 180°', yaw: 180, pitch: 0, zoom: 0.94 },
  { label: 'Hero 3/4', yaw: -24, pitch: 8, zoom: 1.02 },
];

const DREAM_LOOP_HISTORY = [
  { round: 'R1', score: '3.1', note: 'Initial baseline (upside-down face, T-pose, skinny torso)' },
  { round: 'R2', score: '5.4', note: 'Fixed upright FaceDecal, world-space bones & warm palette' },
  { round: 'R4', score: '7.0', note: 'Plump pear body (0.82×), pink inner tail core, 3/4 view' },
  { round: 'R7', score: '7.8', note: 'Tapered feathered gills, surface-snapped arms, Cheer V-pose' },
  { round: 'R8', score: '8.2', note: 'First PASS >= 8.0 · 6 core clips & CheekPuff morph', pass: true },
  { round: 'R14', score: '8.2', note: 'PASS · Stencil chin/arm ink, 14 clips, 23 faces & 10 eyes', pass: true },
  { round: 'R20', score: '8.4', note: 'FINAL PASS · 9.0 cel shading, zero 360° tail glitch, all 8 emotes', pass: true },
] as const;

type ProgressionTab = 'r20_turn' | 'r20_act' | 'r20_360' | 'r20_emotes' | 'r8_turn' | 'r1_turn';

const PROGRESSION_TABS: readonly { id: ProgressionTab; label: string; img: ImageSourcePropType; caption: string }[] = [
  {
    id: 'r20_turn',
    label: 'R20 Turnaround (8.4 PASS)',
    img: REF_IMAGES.dlTurnR20,
    caption: 'Final Round 20 (8.4 / 10 PASS · 9.0/10 shading): Stencil chin contour, rich coral gills, organic spots & horizontal-first J-tail.',
  },
  {
    id: 'r20_act',
    label: 'R20 Acting Beats (8.4 PASS)',
    img: REF_IMAGES.dlActR20,
    caption: 'Final Round 20 (8.4 / 10 PASS): All 5 Omni beats with unclipped open smiles, crisp brows & chipmunk CheekPuff.',
  },
  {
    id: 'r20_360',
    label: 'R20 360° Tail Audit',
    img: REF_IMAGES.dlSpinR20,
    caption: 'Round 20 Neutral 360° Audit (0°..315°): Watertight geometry, top-4 bone weights & zero neutral rotation tail glitch.',
  },
  {
    id: 'r20_emotes',
    label: 'R20 All 8 Emotes',
    img: REF_IMAGES.dlEmotesR20,
    caption: 'Round 20 Style Store Emotes: Victory Boogie, Cool Shades Flex, Zoomies 360° Spin, Counter Stance, Muscle Flex, Oops, Hero Bow & Bouncy Vibe (;P).',
  },
  {
    id: 'r8_turn',
    label: 'R8 Earlier Pass (8.2)',
    img: REF_IMAGES.dlTurnR8,
    caption: 'Earlier Round 8 pass before stencil chin/arm contours, 360° tail overhaul & full 14-clip animation parity.',
  },
  {
    id: 'r1_turn',
    label: 'R1 Start Baseline (3.1)',
    img: REF_IMAGES.dlTurnR1,
    caption: 'Round 1 baseline (3.1 / 10): Shows how far automated Dream Loop fresh-judge iteration moved the 3D asset.',
  },
];

type SandboxMode = 'fighters' | 'enemies';
type EnemyFilterId = 'all' | 'bosses_only' | Enemy3DFamily;

const ENEMY_FILTER_TABS: readonly { id: EnemyFilterId; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'bosses_only', label: 'Bosses' },
  { id: 'rodents', label: 'Rodents' },
  { id: 'beasts', label: 'Beasts' },
  { id: 'winged', label: 'Winged' },
  { id: 'reptiles', label: 'Reptiles' },
  { id: 'bosses', label: 'Arcane & Aquatic' },
];

const ENEMY_CAMERA_PRESETS: readonly { label: string; yaw: number; pitch: number; zoom: number }[] = [
  { label: '0°', yaw: 0, pitch: 0, zoom: 1.0 },
  { label: '3/4', yaw: 32, pitch: 4, zoom: 1.0 },
  { label: 'Side', yaw: 90, pitch: 0, zoom: 0.92 },
  { label: 'Back', yaw: 180, pitch: 0, zoom: 1.0 },
  { label: 'Hero 3/4', yaw: -26, pitch: 8, zoom: 1.05 },
];

function clipToEnemy2DMood(clip: Enemy3DClipId): EnemyAmbientMood {
  switch (clip) {
    case 'sleepy':
      return 'sleepy';
    case 'hurt':
      return 'cornered';
    case 'defeat':
      return 'defeat';
    case 'windup':
    case 'attack':
      return 'enraged';
    default:
      return 'menacing';
  }
}

function matchesEnemyFilter(profile: Enemy3DProfile, filter: EnemyFilterId): boolean {
  if (filter === 'all') return true;
  if (filter === 'bosses_only') return profile.isBoss;
  return profile.family === filter;
}

export default function ThreeDSandboxScreen() {
  const [sandboxMode, setSandboxMode] = useState<SandboxMode>('fighters');
  const [headerSubject, setHeaderSubject] = useState<string>(
    (CHARACTERS_BY_ID.axolotl ?? CHARACTERS[0]).name
  );
  const availableEnemyCount = useMemo(() => getAvailableEnemy3DNames().length, []);

  return (
    <View style={st.root} testID="dev-3d-sandbox">
      {/* Shared Header + Mutual-Exclusion Fighters | Enemies (84) Mode Switch */}
      <View style={st.header}>
        <TouchableOpacity
          testID="sandbox3d-back"
          onPress={() => router.push('/dev')}
          style={st.backBtn}
          accessibilityLabel="Back to Dev Studio Hub"
        >
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Text style={st.eyebrow} numberOfLines={1}>
            {sandboxMode === 'enemies'
              ? `ALL ${ALL_ENEMY_3D_NAMES.length} ENEMIES · 3D TOON BESTIARY SANDBOX · SINGLE WEBGL2 CONTEXT`
              : `ALL ${CHARACTERS.length} FIGHTERS · 3D TOON SANDBOX · TRACK A (BLENDER 5.3 + THREE.JS)`}
          </Text>
          <Text style={st.title} numberOfLines={1}>
            {headerSubject.toUpperCase()} · 3D CEL STUDIO
          </Text>
        </View>
        <View style={st.modeSwitchBar} testID="sandbox3d-mode-bar">
          <TouchableOpacity
            testID="sandbox3d-tab-fighters"
            onPress={() => setSandboxMode('fighters')}
            style={[st.modeSwitchBtn, sandboxMode === 'fighters' && st.modeSwitchBtnActive]}
          >
            <Text
              style={[
                st.modeSwitchText,
                sandboxMode === 'fighters' && st.modeSwitchTextActive,
              ]}
            >
              Fighters ({CHARACTERS.length})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="sandbox3d-tab-enemies"
            onPress={() => setSandboxMode('enemies')}
            style={[st.modeSwitchBtn, sandboxMode === 'enemies' && st.modeSwitchBtnTeal]}
          >
            <Text
              style={[
                st.modeSwitchText,
                sandboxMode === 'enemies' && st.modeSwitchTextActive,
              ]}
            >
              Enemies ({ALL_ENEMY_3D_NAMES.length})
            </Text>
          </TouchableOpacity>
        </View>
        <View style={st.passPill}>
          <Text style={st.passPillText}>
            {sandboxMode === 'enemies'
              ? `${availableEnemyCount} / ${ALL_ENEMY_3D_NAMES.length} GLBS LIVE`
              : `${CHARACTERS.length} / ${CHARACTERS.length} ROSTER LIVE`}
          </Text>
        </View>
      </View>

      {/* Strictly mount ONLY one WebGL2 panel at a time so switching disposes the other context! */}
      {sandboxMode === 'enemies' ? (
        <EnemySandboxPanel onSubjectChange={setHeaderSubject} />
      ) : (
        <FighterSandboxPanel onSubjectChange={setHeaderSubject} />
      )}
    </View>
  );
}

const EnemySandboxPanel: React.FC<{ onSubjectChange: (name: string) => void }> = ({
  onSubjectChange,
}) => {
  const appActive = useAppActive();
  const { width: viewportW } = useWindowDimensions();
  const preview3DSize = Math.min(340, Math.max(240, Math.round(viewportW - 76)));
  const initialEnemy = useMemo(
    () => getAvailableEnemy3DNames()[0] ?? 'Training Dummy',
    []
  );
  const [activeEnemyName, setActiveEnemyName] = useState<string>(initialEnemy);
  const [familyFilter, setFamilyFilter] = useState<EnemyFilterId>('all');
  const [tierFilter, setTierFilter] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [enemyFacing, setEnemyFacing] = useState<'left' | 'front'>('left');

  // Playback & Pose state
  const [activeClip, setActiveClip] = useState<Enemy3DClipId>('idle');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [scrubT, setScrubT] = useState<number>(0.25);

  // Camera & Style state
  const [yawDeg, setYawDeg] = useState<number>(0);
  const [pitchDeg, setPitchDeg] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(1.0);
  const [autoSpin, setAutoSpin] = useState<boolean>(false);
  const [showOutlines, setShowOutlines] = useState<boolean>(DEFAULT_ENEMY_TOON_STYLE.showOutlines);
  const [outlinePx, setOutlinePx] = useState<number>(DEFAULT_ENEMY_TOON_STYLE.outlinePx);
  const [wireframe, setWireframe] = useState<boolean>(false);
  const [showGroundShadow, setShowGroundShadow] = useState<boolean>(true);
  const [paperCutout, setPaperCutout] = useState<boolean>(true);

  // Telemetry state
  const [telemetry, setTelemetry] = useState<Enemy3DTelemetry | null>(null);
  const [liveFps, setLiveFps] = useState<number>(60);
  const [liveFrameMs, setLiveFrameMs] = useState<number>(0);

  useEffect(() => {
    onSubjectChange(activeEnemyName);
  }, [activeEnemyName, onSubjectChange]);

  const activeProfile = getEnemy3DProfile(activeEnemyName);
  const activeClips = useMemo(
    () => getClipsForEnemy3D(activeProfile.naturallySleepy),
    [activeProfile.naturallySleepy]
  );
  const effectiveClip: Enemy3DClipId =
    activeClip === 'sleepy' && !activeProfile.naturallySleepy ? 'idle' : activeClip;
  const activeClipMeta =
    activeClips.find((c) => c.id === effectiveClip) ?? activeClips[0];
  const has3DAsset = hasEnemy3DAsset(activeEnemyName);
  const has2DAtlas = hasEnemySpriteAtlas(activeEnemyName);
  const syncedMood = clipToEnemy2DMood(effectiveClip);

  const filterCounts = useMemo(() => {
    const out: Record<EnemyFilterId, number> = {
      all: ALL_ENEMY_3D_NAMES.length,
      bosses_only: 0,
      rodents: 0,
      beasts: 0,
      winged: 0,
      reptiles: 0,
      bosses: 0,
    };
    for (const name of ALL_ENEMY_3D_NAMES) {
      const p = ENEMY_3D_PROFILES[name];
      if (!p) continue;
      if (p.isBoss) out.bosses_only += 1;
      out[p.family] += 1;
    }
    return out;
  }, []);

  const filteredEnemies = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_ENEMY_3D_NAMES.filter((name) => {
      const p = getEnemy3DProfile(name);
      if (!matchesEnemyFilter(p, familyFilter)) return false;
      if (tierFilter !== 0 && p.defaultTier !== tierFilter) return false;
      if (!q) return true;
      return (
        p.enemyName.toLowerCase().includes(q) ||
        p.glbSlug.toLowerCase().includes(q) ||
        p.bodyPlan.toLowerCase().includes(q) ||
        p.family.toLowerCase().includes(q)
      );
    });
  }, [familyFilter, tierFilter, searchQuery]);

  const handleSelectEnemy = useCallback((enemyName: string) => {
    setActiveEnemyName(enemyName);
    const p = getEnemy3DProfile(enemyName);
    if (!p.naturallySleepy) {
      setActiveClip((prev) => (prev === 'sleepy' ? 'idle' : prev));
    }
  }, []);

  const handleSelectClip = useCallback(
    (clipId: Enemy3DClipId) => {
      setActiveClip(clipId);
      if (!isPlaying) {
        const meta = activeClips.find((c) => c.id === clipId);
        setScrubT(meta ? meta.peakT : 0.5);
      }
    },
    [activeClips, isPlaying]
  );

  const handleOrbitChange = useCallback((yaw: number, pitch: number) => {
    setAutoSpin(false);
    setYawDeg(yaw);
    setPitchDeg(pitch);
  }, []);

  const handleTap3D = useCallback(() => {
    setActiveClip((prev) => getNextEnemy3DClip(prev, activeProfile.naturallySleepy));
  }, [activeProfile.naturallySleepy]);

  const handleFrameMetrics = useCallback((fps: number, frameMs: number, normT: number) => {
    setLiveFps(fps);
    setLiveFrameMs(frameMs);
    setScrubT(normT);
  }, []);

  const overrideEntries = useMemo(
    () =>
      activeProfile.paletteOverrides
        ? Object.entries(activeProfile.paletteOverrides)
        : [],
    [activeProfile.paletteOverrides]
  );

  return (
    <ScrollView contentContainerStyle={st.body} testID="sandbox3d-enemies-panel">
      {/* Enemy Roster Filter & Picker Card */}
      <View style={st.bannerCard}>
        <Text style={st.bannerLead}>
          All 84 NShapes 3D Enemies (67 Bespoke GLBs + 17 Palette-Override Siblings)
        </Text>
        <Text style={st.bannerSub}>
          Single reused WebGL2 context (`EnemyToonController`) comparing live 2D-cel 3D enemies side-by-side
          with their 2D `EnemyAvatar` (Wave 1 `8×8` WebP atlas or procedural SVG rig).
        </Text>

        {/* Family / Boss Filter Chips */}
        <View style={st.chipRow} testID="sandbox3d-enemy-family-bar">
          {ENEMY_FILTER_TABS.map((tab) => {
            const isOn = familyFilter === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                testID={`sandbox3d-enemy-filter-${tab.id}`}
                onPress={() => setFamilyFilter(tab.id)}
                style={[st.smallChip, isOn && st.smallChipActive]}
              >
                <Text style={[st.smallChipText, isOn && st.smallChipTextActive]}>
                  {tab.label} ({filterCounts[tab.id]})
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Search + Tier Filter Row */}
        <View style={st.enemySearchRow}>
          <TextInput
            testID="sandbox3d-enemy-search"
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Filter 84 enemies (name, slug, bodyPlan)…"
            placeholderTextColor="rgba(35, 26, 22, 0.45)"
            style={st.enemySearchInput}
          />
          <View style={st.chipRow}>
            {([0, 1, 2, 3, 4] as const).map((tier) => (
              <TouchableOpacity
                key={tier}
                testID={`sandbox3d-enemy-tier-${tier}`}
                onPress={() => setTierFilter(tier)}
                style={[st.smallChip, tierFilter === tier && st.smallChipTeal]}
              >
                <Text style={[st.smallChipText, tierFilter === tier && st.smallChipTextActive]}>
                  {tier === 0 ? 'All Tiers' : `T${tier}`}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Scrollable 84-Enemy Picker */}
        <ScrollView
          nestedScrollEnabled
          style={st.enemyPickerScroll}
          contentContainerStyle={st.chipRow}
          testID="sandbox3d-enemy-picker"
        >
          {filteredEnemies.map((name) => {
            const p = getEnemy3DProfile(name);
            const isOn = activeEnemyName === name;
            const ready = hasEnemy3DAsset(name);
            return (
              <TouchableOpacity
                key={name}
                testID={`sandbox3d-enemy-${name}`}
                onPress={() => handleSelectEnemy(name)}
                style={[
                  st.smallChip,
                  st.enemyChip,
                  isOn && st.smallChipActive,
                  !isOn && ready && st.enemyChipReady,
                ]}
              >
                {ready && <View style={st.liveDot} />}
                <Text style={[st.smallChipText, isOn && st.smallChipTextActive]}>
                  {name}
                </Text>
                {p.isBoss && (
                  <Text style={[st.enemyChipTag, st.enemyChipBossTag]}>BOSS</Text>
                )}
                {!p.isBespoke && (
                  <Text style={[st.enemyChipTag, st.enemyChipVarTag]}>VAR</Text>
                )}
              </TouchableOpacity>
            );
          })}
          {filteredEnemies.length === 0 && (
            <Text style={st.clipNote}>No enemies match “{searchQuery}”.</Text>
          )}
        </ScrollView>
      </View>

      {/* Primary Side-by-Side Comparison Stage: Live 3D Enemy3DPreview vs Live 2D EnemyAvatar */}
      <View style={st.stageGrid}>
        {/* LEFT: Live Interactive 3D Enemy Viewport */}
        <View style={st.stageCard}>
          <View style={st.stageCardHead}>
            <Text style={st.stageCardTitle}>LIVE THREE.JS 2D-CEL (60 FPS)</Text>
            <Text style={st.stageCardBadge} testID="sandbox3d-enemy-telemetry-pill">
              {has3DAsset && telemetry
                ? `${liveFps} FPS · ${liveFrameMs}ms · ${telemetry.drawCalls} draws`
                : has3DAsset
                  ? 'Loading GLB…'
                  : 'GLB Pending'}
            </Text>
          </View>

          <View style={[st.viewportFrame, st.enemyViewportCenter]}>
            <Enemy3DPreview
              enemyName={activeEnemyName}
              clip={effectiveClip}
              active={appActive}
              yawDeg={yawDeg}
              pitchDeg={pitchDeg}
              autoSpin={autoSpin}
              size={preview3DSize}
              zoom={zoom}
              backgroundHex={PARCHMENT}
              showStageBackdrop={false}
              showOutlines={showOutlines}
              outlinePx={outlinePx}
              wireframe={wireframe}
              showGroundShadow={showGroundShadow}
              paperCutout={paperCutout}
              paused={!isPlaying}
              seekNormT={isPlaying ? null : scrubT}
              onOrbitChange={handleOrbitChange}
              onTap={handleTap3D}
              onTelemetry={setTelemetry}
              onFrameMetrics={handleFrameMetrics}
              onZoomChange={setZoom}
              testID="sandbox3d-enemy-preview"
            />
            <View style={st.orbitHintPill} pointerEvents="none">
              <Text style={st.orbitHintText}>
                Drag 360° · Tap to act · Yaw {yawDeg}° · Pitch {pitchDeg}° · {Math.round(zoom * 100)}%
              </Text>
            </View>
          </View>

          {/* Camera Angle Presets */}
          <View style={st.chipRow}>
            {ENEMY_CAMERA_PRESETS.map((preset) => {
              const isOn = !autoSpin && yawDeg === preset.yaw && pitchDeg === preset.pitch;
              return (
                <TouchableOpacity
                  key={preset.label}
                  testID={`sandbox3d-enemy-cam-${preset.label.toLowerCase().replace(/[^a-z0-9]/g, '')}`}
                  onPress={() => {
                    setAutoSpin(false);
                    setYawDeg(preset.yaw);
                    setPitchDeg(preset.pitch);
                    setZoom(preset.zoom);
                  }}
                  style={[st.smallChip, isOn && st.smallChipActive]}
                >
                  <Text style={[st.smallChipText, isOn && st.smallChipTextActive]}>
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              testID="sandbox3d-enemy-autospin"
              onPress={() => setAutoSpin((s) => !s)}
              style={[st.smallChip, autoSpin && st.smallChipTeal]}
            >
              <Text style={[st.smallChipText, autoSpin && st.smallChipTextActive]}>
                {autoSpin ? 'Spinning 360°' : 'Auto-Spin'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* RIGHT: Live 2D EnemyAvatar Target (WebP Atlas or Multi-Part SVG Rig) */}
        <View style={st.stageCard}>
          <View style={st.stageCardHead}>
            <Text style={st.stageCardTitle}>
              2D TARGET · {has2DAtlas ? '8×8 WEBP ATLAS' : '2D SVG RIG'}
            </Text>
            <View style={st.inlineToggle}>
              <TouchableOpacity
                testID="sandbox3d-enemy-facing-left"
                onPress={() => setEnemyFacing('left')}
                style={[st.miniTab, enemyFacing === 'left' && st.miniTabActive]}
              >
                <Text style={[st.miniTabText, enemyFacing === 'left' && st.miniTabTextActive]}>
                  3/4 Left
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID="sandbox3d-enemy-facing-front"
                onPress={() => setEnemyFacing('front')}
                style={[st.miniTab, enemyFacing === 'front' && st.miniTabActive]}
              >
                <Text style={[st.miniTabText, enemyFacing === 'front' && st.miniTabTextActive]}>
                  Front
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={[st.viewportFrame, st.enemyViewportCenter]}>
            <EnemyAvatar
              enemy={activeEnemyName}
              size={220}
              facing={enemyFacing}
              mood={syncedMood}
              framed
              interactive
              testID="sandbox3d-enemy-2d-avatar"
            />
            <View style={st.orbitHintPill} pointerEvents="none">
              <Text style={st.orbitHintText}>
                {has2DAtlas ? 'Wave 1 8×8 WebP Atlas' : 'Procedural SVG Rig'} · Mood: {syncedMood}
              </Text>
            </View>
          </View>

          <Text style={st.clipNote}>
            <Text style={st.codeInline}>{activeProfile.glbSlug}.glb</Text> · plan{' '}
            <Text style={st.codeInline}>{activeProfile.bodyPlan}</Text> · family{' '}
            <Text style={st.codeInline}>{activeProfile.family}</Text> · Tier{' '}
            {activeProfile.defaultTier}
            {activeProfile.hover ? ' · hover' : ''}
            {activeProfile.isBoss ? ' · BOSS' : ''}
            {activeProfile.naturallySleepy ? ' · naturallySleepy' : ''}
          </Text>

          {overrideEntries.length > 0 && (
            <View style={st.chipRow} testID="sandbox3d-enemy-palette-overrides">
              {overrideEntries.map(([role, hex]) => (
                <View key={role} style={st.swatchChip}>
                  <View style={[st.swatchDot, { backgroundColor: hex }]} />
                  <Text style={st.swatchLabel}>
                    {role.replace(/^Mat_/, '')} {hex}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>

      {/* Enemy Animation Clips & 2D-Cel Shader Controls */}
      <View style={st.card}>
        <Text style={st.sectionTitle}>ENEMY CLIPS, TIMELINE &amp; 2D-CEL SHADER</Text>

        <View style={st.controlGroup}>
          <View style={st.controlRowHead}>
            <Text style={st.controlLabel}>
              Animation Clips ({activeClips.length} Baked Tracks
              {activeProfile.naturallySleepy ? ' · Includes Sleepy' : ''})
            </Text>
            <TouchableOpacity
              testID="sandbox3d-enemy-play-toggle"
              onPress={() => setIsPlaying((p) => !p)}
              style={[st.smallChip, isPlaying ? st.smallChipTeal : st.smallChipActive]}
            >
              <Text style={[st.smallChipText, st.smallChipTextActive]}>
                {isPlaying ? 'Pause' : 'Play Loop'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={st.chipRow}>
            {activeClips.map((c) => (
              <TouchableOpacity
                key={c.id}
                testID={`sandbox3d-enemy-clip-${c.id}`}
                onPress={() => handleSelectClip(c.id)}
                style={[st.chip, effectiveClip === c.id && st.chipActive]}
              >
                <Text style={[st.chipText, effectiveClip === c.id && st.chipTextActive]}>
                  {c.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={st.sliderRow}>
            <Text style={st.sliderLabel}>Timeline: {Math.round(scrubT * 100)}%</Text>
            {Platform.OS === 'web' && (
              <input
                type="range"
                min={0}
                max={0.99}
                step={0.01}
                value={scrubT}
                onChange={(e) => {
                  setIsPlaying(false);
                  setScrubT(parseFloat(e.target.value));
                }}
                style={{ flex: 1, accentColor: CORAL }}
                aria-label="Enemy animation timeline scrubber"
              />
            )}
            <TouchableOpacity
              testID="sandbox3d-enemy-peak-pose"
              onPress={() => {
                setIsPlaying(false);
                setScrubT(activeClipMeta.peakT);
              }}
              style={st.smallChip}
            >
              <Text style={st.smallChipText}>Freeze Peak</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={st.dualSliders}>
          <View style={st.sliderBox}>
            <Text style={st.controlLabel}>Inverted-Hull Ink Width: {outlinePx.toFixed(1)} px</Text>
            {Platform.OS === 'web' && (
              <input
                type="range"
                min={0}
                max={8}
                step={0.5}
                value={outlinePx}
                onChange={(e) => setOutlinePx(parseFloat(e.target.value))}
                style={{ width: '100%', accentColor: INK }}
                aria-label="Enemy inverted-hull outline thickness"
              />
            )}
          </View>
        </View>

        <View style={st.chipRow}>
          <TouchableOpacity
            testID="sandbox3d-enemy-toggle-outlines"
            onPress={() => setShowOutlines((v) => !v)}
            style={[st.smallChip, showOutlines && st.smallChipActive]}
          >
            <Text style={[st.smallChipText, showOutlines && st.smallChipTextActive]}>
              Ink Outlines: {showOutlines ? 'ON' : 'OFF'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="sandbox3d-enemy-toggle-wireframe"
            onPress={() => setWireframe((v) => !v)}
            style={[st.smallChip, wireframe && st.smallChipTeal]}
          >
            <Text style={[st.smallChipText, wireframe && st.smallChipTextActive]}>
              Wireframe: {wireframe ? 'ON' : 'OFF'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="sandbox3d-enemy-toggle-shadow"
            onPress={() => setShowGroundShadow((v) => !v)}
            style={[st.smallChip, showGroundShadow && st.smallChipActive]}
          >
            <Text style={[st.smallChipText, showGroundShadow && st.smallChipTextActive]}>
              Ground Shadow: {showGroundShadow ? 'ON' : 'OFF'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="sandbox3d-enemy-toggle-papercutout"
            onPress={() => setPaperCutout((v) => !v)}
            style={[st.smallChip, paperCutout && st.smallChipTeal]}
          >
            <Text style={[st.smallChipText, paperCutout && st.smallChipTextActive]}>
              Paper Cutout (12fps): {paperCutout ? 'ON' : 'OFF'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Live Geometry, Bone & Clip Telemetry */}
      <View style={st.card} testID="sandbox3d-enemy-telemetry-card">
        <Text style={st.sectionTitle}>ENEMY 3D TELEMETRY &amp; PROFILE METADATA</Text>
        <View style={st.statGrid}>
          <View style={st.statCell}>
            <Text style={st.statLabel}>TRIANGLES</Text>
            <Text style={st.statValue}>
              {telemetry ? telemetry.triangles.toLocaleString() : '—'}
            </Text>
          </View>
          <View style={st.statCell}>
            <Text style={st.statLabel}>VERTICES</Text>
            <Text style={st.statValue}>
              {telemetry ? telemetry.vertices.toLocaleString() : '—'}
            </Text>
          </View>
          <View style={st.statCell}>
            <Text style={st.statLabel}>BONES</Text>
            <Text style={st.statValue}>{telemetry ? telemetry.bones : '—'}</Text>
          </View>
          <View style={st.statCell}>
            <Text style={st.statLabel}>DRAW CALLS</Text>
            <Text style={st.statValue}>{telemetry ? telemetry.drawCalls : '—'}</Text>
          </View>
          <View style={st.statCell}>
            <Text style={st.statLabel}>CLIPS</Text>
            <Text style={st.statValue}>{telemetry ? telemetry.clips.length : '—'}</Text>
          </View>
          <View style={st.statCell}>
            <Text style={st.statLabel}>GLB STATUS</Text>
            <Text style={[st.statValue, { color: has3DAsset ? PASS_GREEN : '#B45309' }]}>
              {has3DAsset ? 'LIVE' : 'PENDING'}
            </Text>
          </View>
        </View>
        <Text style={st.socketList}>
          Loaded Clips:{' '}
          {telemetry && telemetry.clips.length > 0
            ? telemetry.clips.join(' · ')
            : 'Pending GLB load'}
        </Text>
      </View>
    </ScrollView>
  );
};

const FighterSandboxPanel: React.FC<{ onSubjectChange: (name: string) => void }> = ({
  onSubjectChange,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const ctrlRef = useRef<AxolotlToonController | null>(null);

  const [activeCharId, setActiveCharId] = useState<RigCharacterId>('axolotl');
  const [ctrlReady, setCtrlReady] = useState<boolean>(false);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<AxolotlTelemetry | null>(null);
  const [liveFps, setLiveFps] = useState<number>(60);
  const [liveFrameMs, setLiveFrameMs] = useState<number>(0);

  // Playback & Pose state
  const [activeClip, setActiveClip] = useState<AxolotlClipId>('idle');
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [scrubT, setScrubT] = useState<number>(0.25);
  const [exprOverride, setExprOverride] = useState<AxolotlExpressionId | 'auto'>('auto');
  const [eyeStyle, setEyeStyle] = useState<EyeStyleId>('spiral_swirl');
  const [manualCheekPuff, setManualCheekPuff] = useState<number | null>(null);
  const [equippedCosmetics, setEquippedCosmetics] = useState<Cosmetic3DLoadout>({});

  // Camera & Style state
  const [yawDeg, setYawDeg] = useState<number>(0);
  const [pitchDeg, setPitchDeg] = useState<number>(0);
  const [zoom, setZoom] = useState<number>(0.94);
  const [autoSpin, setAutoSpin] = useState<boolean>(false);
  const [showOutlines, setShowOutlines] = useState<boolean>(true);
  const [outlinePx, setOutlinePx] = useState<number>(DEFAULT_TOON_STYLE.outlinePx);
  const [wireframe, setWireframe] = useState<boolean>(false);
  const [showSockets, setShowSockets] = useState<boolean>(false);
  const [showGroundShadow, setShowGroundShadow] = useState<boolean>(false);
  const [paperCutout, setPaperCutout] = useState<boolean>(true);
  const [autoTailTrail, setAutoTailTrail] = useState<boolean>(false);

  // Reference & Progression tabs
  const [refMode, setRefMode] = useState<'omni' | 'turnaround'>('omni');
  const [progTab, setProgTab] = useState<ProgressionTab>('r20_turn');

  // Mutable refs for animation loop (zero effect restarts or React re-renders during 120Hz drag!)
  const playRef = useRef(isPlaying);
  const spinRef = useRef(autoSpin);
  const activeClipRef = useRef(activeClip);
  const exprOverrideRef = useRef(exprOverride);
  const eyeStyleRef = useRef(eyeStyle);
  const manualCheekPuffRef = useRef(manualCheekPuff);
  const equippedRef = useRef<Cosmetic3DLoadout>(equippedCosmetics);
  const styleRef = useRef({ showOutlines, outlinePx, wireframe, showSockets, showGroundShadow, paperCutout });
  const yawRef = useRef(yawDeg);
  const pitchRef = useRef(pitchDeg);
  const targetYawRef = useRef(yawDeg);
  const targetPitchRef = useRef(pitchDeg);
  const lastCommittedYawRef = useRef(yawDeg);
  const lastCommittedPitchRef = useRef(pitchDeg);
  const zoomRef = useRef(zoom);
  const dragRef = useRef<{ active: boolean; touchId: number | null; lastX: number; lastY: number }>({
    active: false,
    touchId: null,
    lastX: 0,
    lastY: 0,
  });

  useEffect(() => {
    playRef.current = isPlaying;
  }, [isPlaying]);
  useEffect(() => {
    spinRef.current = autoSpin;
  }, [autoSpin]);
  useEffect(() => {
    activeClipRef.current = activeClip;
  }, [activeClip]);
  useEffect(() => {
    exprOverrideRef.current = exprOverride;
  }, [exprOverride]);
  useEffect(() => {
    eyeStyleRef.current = eyeStyle;
  }, [eyeStyle]);
  useEffect(() => {
    manualCheekPuffRef.current = manualCheekPuff;
  }, [manualCheekPuff]);
  useEffect(() => {
    equippedRef.current = equippedCosmetics;
    ctrlRef.current?.setCosmetics(equippedCosmetics);
  }, [equippedCosmetics]);
  useEffect(() => {
    styleRef.current = { showOutlines, outlinePx, wireframe, showSockets, showGroundShadow, paperCutout };
  }, [showOutlines, outlinePx, wireframe, showSockets, showGroundShadow, paperCutout]);
  useEffect(() => {
    zoomRef.current = zoom;
    if (yawDeg !== lastCommittedYawRef.current || pitchDeg !== lastCommittedPitchRef.current) {
      lastCommittedYawRef.current = yawDeg;
      lastCommittedPitchRef.current = pitchDeg;
      const curNorm = ((targetYawRef.current % 360) + 360) % 360;
      let delta = ((yawDeg - curNorm + 540) % 360) - 180;
      if (delta < -180) delta += 360;
      targetYawRef.current += delta;
      targetPitchRef.current = pitchDeg;
      yawRef.current = targetYawRef.current;
      pitchRef.current = targetPitchRef.current;
    }
    ctrlRef.current?.setOrbit(yawRef.current, pitchRef.current, zoom);
    ctrlRef.current?.renderOnce();
  }, [yawDeg, pitchDeg, zoom]);

  // Initialize ONE shared Three.js WebGL controller + 60fps loop on Web
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let rafId = 0;

    const ctrl = new AxolotlToonController(
      canvas,
      {
        ...DEFAULT_TOON_STYLE,
        backgroundHex: PARCHMENT,
        paperCutout: styleRef.current.paperCutout,
      },
      'axolotl'
    );
    ctrlRef.current = ctrl;

    const handleResize = () => {
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(260, Math.round(rect.width || 380));
      const h = Math.max(260, Math.round(rect.height || 380));
      ctrl.resize(w, h);
      ctrl.renderOnce();
    };
    handleResize();
    setCtrlReady(true);

    let lastTs = performance.now();
    let fpsFrames = 0;
    let fpsAccumMs = 0;
    let renderAccumMs = 0;

    const tick = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      if (spinRef.current && !dragRef.current.active) {
        targetYawRef.current += dt * 42;
      }
      const smooth = 1 - Math.exp(-28 * dt);
      yawRef.current += (targetYawRef.current - yawRef.current) * smooth;
      pitchRef.current += (targetPitchRef.current - pitchRef.current) * smooth;
      ctrl.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);

      const t0 = performance.now();
      if (playRef.current) {
        ctrl.update(dt);
      } else {
        ctrl.renderOnce();
      }
      renderAccumMs += performance.now() - t0;

      fpsFrames++;
      fpsAccumMs += dt * 1000;
      if (fpsAccumMs >= 450) {
        setLiveFps(Math.round((fpsFrames * 1000) / fpsAccumMs));
        setLiveFrameMs(Number((renderAccumMs / Math.max(1, fpsFrames)).toFixed(2)));
        if (playRef.current) {
          setScrubT(ctrl.getNormalizedTime());
        }
        if (spinRef.current) {
          const normYaw = Math.round(((yawRef.current % 360) + 360) % 360);
          lastCommittedYawRef.current = normYaw;
          setYawDeg(normYaw);
        }
        fpsFrames = 0;
        fpsAccumMs = 0;
        renderAccumMs = 0;
      }

      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    window.addEventListener('resize', handleResize);
    return () => {
      cancelled = true;
      setCtrlReady(false);
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      ctrl.dispose();
      ctrlRef.current = null;
    };
  }, []);

  // Swap any of the 14 fighters on the SAME WebGL context cleanly
  useEffect(() => {
    if (Platform.OS !== 'web' || !ctrlReady) return;
    const ctrl = ctrlRef.current;
    if (!ctrl) return;
    let cancelled = false;

    setLoadState('loading');
    setErrorMsg(null);

    resolveCharacter3DGlbUrl(activeCharId)
      .then((url) => ctrl.loadGlb(url, activeCharId))
      .then((info) => {
        if (cancelled) return;
        setTelemetry(info);
        ctrl.setStyle({ ...styleRef.current, backgroundHex: PARCHMENT });
        ctrl.setEyeStyle(eyeStyleRef.current);
        ctrl.setExpression(exprOverrideRef.current === 'auto' ? null : exprOverrideRef.current);
        ctrl.setManualCheekPuff(manualCheekPuffRef.current);
        ctrl.setCosmetics(equippedRef.current);
        ctrl.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
        if (playRef.current) {
          ctrl.playClip(activeClipRef.current, 0);
        } else {
          ctrl.seekClipNormalized(activeClipRef.current, 0.25);
        }
        ctrl.renderOnce();
        setLoadState('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setErrorMsg(err instanceof Error ? err.message : String(err));
        setLoadState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [ctrlReady, activeCharId]);

  // Sync shader / display toggles to Three.js controller
  useEffect(() => {
    ctrlRef.current?.setStyle({
      showOutlines,
      outlinePx,
      wireframe,
      showSockets,
      showGroundShadow,
      paperCutout,
      backgroundHex: PARCHMENT,
    });
    ctrlRef.current?.renderOnce();
  }, [showOutlines, outlinePx, wireframe, showSockets, showGroundShadow, paperCutout]);

  useEffect(() => {
    ctrlRef.current?.setAutoTailTrail(autoTailTrail);
    ctrlRef.current?.setOrbit(yawRef.current, pitchRef.current, zoomRef.current);
    ctrlRef.current?.renderOnce();
  }, [autoTailTrail]);

  useEffect(() => {
    ctrlRef.current?.setExpression(exprOverride === 'auto' ? null : exprOverride);
    ctrlRef.current?.renderOnce();
  }, [exprOverride]);

  useEffect(() => {
    ctrlRef.current?.setEyeStyle(eyeStyle);
    ctrlRef.current?.renderOnce();
  }, [eyeStyle]);

  useEffect(() => {
    ctrlRef.current?.setManualCheekPuff(manualCheekPuff);
    ctrlRef.current?.renderOnce();
  }, [manualCheekPuff]);

  const handleSelectClip = useCallback((clipId: AxolotlClipId) => {
    setActiveClip(clipId);
    setExprOverride('auto');
    setManualCheekPuff(null);
    if (playRef.current) {
      ctrlRef.current?.playClip(clipId, 0.14);
    } else {
      const def = CLIPS.find((c) => c.id === clipId);
      const t = def ? def.peakT : 0.5;
      setScrubT(t);
      ctrlRef.current?.seekClipNormalized(clipId, t);
      ctrlRef.current?.renderOnce();
    }
  }, []);

  const handleScrub = useCallback(
    (normT: number) => {
      const clamped = Math.max(0, Math.min(0.999, normT));
      setIsPlaying(false);
      setScrubT(clamped);
      ctrlRef.current?.seekClipNormalized(activeClip, clamped);
      ctrlRef.current?.renderOnce();
    },
    [activeClip]
  );

  const handleTogglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next) {
        ctrlRef.current?.playClip(activeClip, 0.08);
      }
      return next;
    });
  }, [activeClip]);

  const commitSandboxOrbit = useCallback(() => {
    const normYaw = Math.round(((targetYawRef.current % 360) + 360) % 360);
    const normPitch = Math.round(Math.max(-35, Math.min(35, targetPitchRef.current)));
    lastCommittedYawRef.current = normYaw;
    lastCommittedPitchRef.current = normPitch;
    setYawDeg(normYaw);
    setPitchDeg(normPitch);
  }, []);

  // Native non-passive iOS Safari touch handlers -> zero scroll fighting & zero 120Hz React re-renders!
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 0) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const t = e.changedTouches[0] ?? e.touches[0];
      if (!t) return;
      if (spinRef.current) {
        spinRef.current = false;
        setAutoSpin(false);
      }
      dragRef.current = { active: true, touchId: t.identifier, lastX: t.clientX, lastY: t.clientY };
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!dragRef.current.active) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      const targetId = dragRef.current.touchId;
      let t: Touch | null = null;
      for (let i = 0; i < e.touches.length; i++) {
        if (e.touches[i].identifier === targetId) {
          t = e.touches[i];
          break;
        }
      }
      if (!t) return;
      const dx = t.clientX - dragRef.current.lastX;
      const dy = t.clientY - dragRef.current.lastY;
      dragRef.current.lastX = t.clientX;
      dragRef.current.lastY = t.clientY;
      targetYawRef.current += dx * 0.72;
      targetPitchRef.current = Math.max(-35, Math.min(35, targetPitchRef.current + dy * 0.42));
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!dragRef.current.active) return;
      if (e.cancelable) e.preventDefault();
      dragRef.current.active = false;
      dragRef.current.touchId = null;
      commitSandboxOrbit();
    };

    canvas.addEventListener('touchstart', handleTouchStart, { passive: false });
    canvas.addEventListener('touchmove', handleTouchMove, { passive: false });
    canvas.addEventListener('touchend', handleTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', handleTouchEnd, { passive: false });
    return () => {
      canvas.removeEventListener('touchstart', handleTouchStart);
      canvas.removeEventListener('touchmove', handleTouchMove);
      canvas.removeEventListener('touchend', handleTouchEnd);
      canvas.removeEventListener('touchcancel', handleTouchEnd);
    };
  }, [commitSandboxOrbit]);

  // Desktop mouse / pen drag-to-orbit on Web canvas (skips touch -> uses native non-passive path!)
  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    setAutoSpin(false);
    dragRef.current = { active: true, touchId: null, lastX: e.clientX, lastY: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch' || !dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.lastX;
    const dy = e.clientY - dragRef.current.lastY;
    dragRef.current.lastX = e.clientX;
    dragRef.current.lastY = e.clientY;
    targetYawRef.current += dx * 0.65;
    targetPitchRef.current = Math.max(-35, Math.min(35, targetPitchRef.current + dy * 0.45));
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch') return;
    dragRef.current.active = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    commitSandboxOrbit();
  }, [commitSandboxOrbit]);

  const onWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    setZoom((prev) => Number(Math.max(0.65, Math.min(1.65, prev - e.deltaY * 0.001)).toFixed(2)));
  }, []);

  const handleSelectCharacter = useCallback((charId: RigCharacterId) => {
    const def = CHARACTERS_BY_ID[charId];
    setActiveCharId(charId);
    if (def) {
      setEyeStyle(def.defaultEyeStyle);
    }
  }, []);

  const activeCharDef = CHARACTERS_BY_ID[activeCharId] ?? CHARACTERS[0];
  const activeClipDef = CLIPS.find((c) => c.id === activeClip) ?? CLIPS[0];
  const activeProgDef = PROGRESSION_TABS.find((t) => t.id === progTab) ?? PROGRESSION_TABS[0];

  useEffect(() => {
    onSubjectChange(activeCharDef.name);
  }, [activeCharDef.name, onSubjectChange]);

  return (
      <ScrollView contentContainerStyle={st.body}>
        {/* Intro Strip + 14-Fighter Roster Switcher */}
        <View style={st.bannerCard}>
          <Text style={st.bannerLead}>
            Full 14-Fighter Track A 3D Roster: procedural Blender 5.3 rigs + custom Three.js 2D-cel shader
          </Text>
          <Text style={st.bannerSub}>
            Switch between all 14 NShapes fighters on a single reused WebGL context, orbit 360°, test all 14
            Omni-grounded animations, 23 live faces, 10 swappable eye styles, CheekPuff morph &amp; 6 cosmetic sockets.
          </Text>
          <View style={st.chipRow}>
            {CHARACTERS.map((c) => {
              const isOn = activeCharId === c.id;
              return (
                <TouchableOpacity
                  key={c.id}
                  testID={`sandbox3d-char-${c.id}`}
                  onPress={() => handleSelectCharacter(c.id)}
                  style={[st.smallChip, isOn && st.smallChipActive]}
                >
                  <Text style={[st.smallChipText, isOn && st.smallChipTextActive]}>{c.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <View style={st.chipRow}>
            {(
              [
                { label: 'Bare', eq: {} as Cosmetic3DLoadout },
                {
                  label: 'Explorer Scout',
                  eq: { hat: 'explorer_cap', neck: 'explorer_neckerchief', outfit: 'explorer_vest', cape: 'star_backpack', prop: 'champion_trophy' } as Cosmetic3DLoadout,
                },
                {
                  label: 'Royal Wizard',
                  eq: { hat: 'wizard_hat', eyewear: 'scholar_glasses', outfit: 'wizard_robe', cape: 'hero_cape', prop: 'magic_wand' } as Cosmetic3DLoadout,
                },
                {
                  label: 'Space Knight',
                  eq: { hat: 'viking_helm', eyewear: 'cyber_visor', outfit: 'knight_tunic', cape: 'jet_pack', prop: 'foam_finger' } as Cosmetic3DLoadout,
                },
                {
                  label: 'Silly Party',
                  eq: { hat: 'rubber_duck_perch', eyewear: 'starburst_shades', neck: 'dapper_bowtie', outfit: 'rainbow_sweater', cape: 'fairy_wings', prop: 'rubber_chicken' } as Cosmetic3DLoadout,
                },
              ] as const
            ).map((preset) => (
              <TouchableOpacity
                key={preset.label}
                testID={`sandbox3d-cosmetic-${preset.label.toLowerCase().replace(/[^a-z0-9]/g, '')}`}
                onPress={() => setEquippedCosmetics(preset.eq)}
                style={st.smallChip}
              >
                <Text style={st.smallChipText}>{preset.label}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              testID="sandbox3d-cosmetic-random"
              onPress={() => {
                const slots: readonly CosmeticSlot[] = ['hat', 'eyewear', 'neck', 'outfit', 'cape', 'prop'];
                const rolled: Cosmetic3DLoadout = {};
                for (const s of slots) {
                  const list = COSMETICS_BY_SLOT[s];
                  rolled[s] = list[Math.floor(Math.random() * list.length)].id;
                }
                setEquippedCosmetics(rolled);
              }}
              style={[st.smallChip, st.smallChipTeal]}
            >
              <Text style={[st.smallChipText, st.smallChipTextActive]}>Randomize 3D Fit</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Primary Side-by-Side Comparison Stage */}
        <View style={st.stageGrid}>
          {/* LEFT: Live Interactive 3D Toon WebGL Viewport */}
          <View style={st.stageCard}>
            <View style={st.stageCardHead}>
              <Text style={st.stageCardTitle}>LIVE THREE.JS 2D-CEL (60 FPS)</Text>
              <Text style={st.stageCardBadge} testID="sandbox3d-telemetry-pill">
                {loadState === 'ready'
                  ? `${liveFps} FPS · ${liveFrameMs}ms · ${telemetry?.drawCalls ?? 15} draws`
                  : loadState === 'error'
                    ? 'WebGL Error'
                    : 'Loading GLB…'}
              </Text>
            </View>

            <View style={st.viewportFrame}>
              {Platform.OS === 'web' ? (
                <canvas
                  ref={canvasRef}
                  data-testid="sandbox3d-canvas"
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerCancel={onPointerUp}
                  onWheel={onWheel}
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'block',
                    cursor: 'grab',
                    touchAction: 'none',
                    userSelect: 'none',
                    WebkitUserSelect: 'none',
                    WebkitTouchCallout: 'none',
                  }}
                />
              ) : (
                <View style={st.nativeFallback}>
                  <Text style={st.nativeFallbackTitle}>WebGL Canvas Available on Expo Web</Text>
                  <Text style={st.nativeFallbackText}>
                    Open /dev/3d-sandbox in Chrome/Safari to interactively orbit the live Three.js 2D-cel Axolotl.
                  </Text>
                </View>
              )}

              {loadState === 'error' && (
                <View style={st.errorOverlay}>
                  <Text style={st.errorTitle}>Failed to load {activeCharDef.name} 3D GLB</Text>
                  <Text style={st.errorBody}>{errorMsg}</Text>
                </View>
              )}

              <View style={st.orbitHintPill} pointerEvents="none">
                <Text style={st.orbitHintText}>
                  Drag to orbit · Yaw {yawDeg}° · Pitch {pitchDeg}° · {Math.round(zoom * 100)}%
                </Text>
              </View>
            </View>

            {/* Camera Angle Presets */}
            <View style={st.chipRow}>
              {CAMERA_PRESETS.map((preset) => (
                <TouchableOpacity
                  key={preset.label}
                  testID={`sandbox3d-cam-${preset.label.toLowerCase().replace(/[^a-z0-9]/g, '')}`}
                  onPress={() => {
                    setAutoSpin(false);
                    setYawDeg(preset.yaw);
                    setPitchDeg(preset.pitch);
                    setZoom(preset.zoom);
                  }}
                  style={[
                    st.smallChip,
                    !autoSpin && yawDeg === preset.yaw && pitchDeg === preset.pitch && st.smallChipActive,
                  ]}
                >
                  <Text
                    style={[
                      st.smallChipText,
                      !autoSpin && yawDeg === preset.yaw && pitchDeg === preset.pitch && st.smallChipTextActive,
                    ]}
                  >
                    {preset.label}
                  </Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                testID="sandbox3d-autospin"
                onPress={() => setAutoSpin((s) => !s)}
                style={[st.smallChip, autoSpin && st.smallChipTeal]}
              >
                <Text style={[st.smallChipText, autoSpin && st.smallChipTextActive]}>
                  {autoSpin ? 'Spinning 360°' : 'Auto-Spin'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* RIGHT: Synced Omni 1.2 Flash / 4-View Turnaround Reference */}
          <View style={st.stageCard}>
            <View style={st.stageCardHead}>
              <Text style={st.stageCardTitle}>
                {refMode === 'omni' ? '2D TARGET · OMNI / POSE0' : '2D TARGET · 4-VIEW TURNAROUND'}
              </Text>
              <View style={st.inlineToggle}>
                <TouchableOpacity
                  testID="sandbox3d-ref-omni"
                  onPress={() => setRefMode('omni')}
                  style={[st.miniTab, refMode === 'omni' && st.miniTabActive]}
                >
                  <Text style={[st.miniTabText, refMode === 'omni' && st.miniTabTextActive]}>Omni Beat</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  testID="sandbox3d-ref-turnaround"
                  onPress={() => setRefMode('turnaround')}
                  style={[st.miniTab, refMode === 'turnaround' && st.miniTabActive]}
                >
                  <Text style={[st.miniTabText, refMode === 'turnaround' && st.miniTabTextActive]}>Turnaround</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={st.viewportFrame}>
              <Image
                source={refMode === 'omni' ? REF_IMAGES[activeClipDef.refKey] : REF_IMAGES.turnaround}
                style={st.refImage}
                resizeMode="contain"
              />
              <View style={st.orbitHintPill} pointerEvents="none">
                <Text style={st.orbitHintText}>
                  {refMode === 'omni' ? activeClipDef.refBadge : 'Nano Banana Pro · 4-View Orthographic Lock'}
                </Text>
              </View>
            </View>

            <Text style={st.clipNote}>{activeClipDef.note}</Text>
          </View>
        </View>

        {/* Animation, Expression & Shader Controls */}
        <View style={st.card}>
          <Text style={st.sectionTitle}>ACTING CLIPS, 3D BLENDSHAPE & 2D-CEL SHADER</Text>

          {/* 6 Acting Clips */}
          <View style={st.controlGroup}>
            <View style={st.controlRowHead}>
              <Text style={st.controlLabel}>Animation Clip (14 Baked NLA Tracks · 6 Core + 8 Emotes)</Text>
              <TouchableOpacity
                testID="sandbox3d-play-toggle"
                onPress={handleTogglePlay}
                style={[st.smallChip, isPlaying ? st.smallChipTeal : st.smallChipActive]}
              >
                <Text style={[st.smallChipText, st.smallChipTextActive]}>
                  {isPlaying ? 'Pause' : 'Play Loop'}
                </Text>
              </TouchableOpacity>
            </View>
            <View style={st.chipRow}>
              {CLIPS.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  testID={`sandbox3d-clip-${c.id}`}
                  onPress={() => handleSelectClip(c.id)}
                  style={[st.chip, activeClip === c.id && st.chipActive]}
                >
                  <Text style={[st.chipText, activeClip === c.id && st.chipTextActive]}>{c.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Timeline Scrubber (Web range slider + quick-beat buttons) */}
            <View style={st.sliderRow}>
              <Text style={st.sliderLabel}>Timeline: {Math.round(scrubT * 100)}%</Text>
              {Platform.OS === 'web' && (
                <input
                  type="range"
                  min={0}
                  max={0.99}
                  step={0.01}
                  value={scrubT}
                  onChange={(e) => handleScrub(parseFloat(e.target.value))}
                  style={{ flex: 1, accentColor: CORAL }}
                  aria-label="Animation timeline scrubber"
                />
              )}
              <TouchableOpacity
                testID="sandbox3d-peak-pose"
                onPress={() => handleScrub(activeClipDef.peakT)}
                style={st.smallChip}
              >
                <Text style={st.smallChipText}>Freeze Peak</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 2D Canvas Face Expression Override */}
          <View style={st.controlGroup}>
            <Text style={st.controlLabel}>2D Canvas Face Overlay (Axolotl_FaceDecal · 23 Emotions Supported)</Text>
            <View style={st.chipRow}>
              {EXPRESSIONS.map((e) => (
                <TouchableOpacity
                  key={e.id}
                  testID={`sandbox3d-expr-${e.id}`}
                  onPress={() => setExprOverride(e.id)}
                  style={[st.smallChip, exprOverride === e.id && st.smallChipActive]}
                >
                  <Text style={[st.smallChipText, exprOverride === e.id && st.smallChipTextActive]}>{e.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* 10 Swappable Eye Styles */}
          <View style={st.controlGroup}>
            <Text style={st.controlLabel}>Swappable Eye Style (All 10 Mashimaro Styles Live on 3D Face)</Text>
            <View style={st.chipRow}>
              {EYE_STYLES.map((es) => (
                <TouchableOpacity
                  key={es.id}
                  testID={`sandbox3d-eye-${es.id}`}
                  onPress={() => {
                    setEyeStyle(es.id);
                    setExprOverride('neutral');
                  }}
                  style={[st.smallChip, eyeStyle === es.id && st.smallChipTeal]}
                >
                  <Text style={[st.smallChipText, eyeStyle === es.id && st.smallChipTextActive]}>{es.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* CheekPuff 3D Shape Key Slider + Outline Width Slider */}
          <View style={st.dualSliders}>
            <View style={st.sliderBox}>
              <View style={st.controlRowHead}>
                <Text style={st.controlLabel}>
                  3D CheekPuff Shape Key: {manualCheekPuff === null ? 'Auto' : `${Math.round(manualCheekPuff * 100)}%`}
                </Text>
                {manualCheekPuff !== null && (
                  <TouchableOpacity onPress={() => setManualCheekPuff(null)} style={st.smallChip}>
                    <Text style={st.smallChipText}>Auto</Text>
                  </TouchableOpacity>
                )}
              </View>
              {Platform.OS === 'web' && (
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={manualCheekPuff ?? 0}
                  onChange={(e) => setManualCheekPuff(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: CORAL }}
                  aria-label="CheekPuff 3D morph weight"
                />
              )}
            </View>

            <View style={st.sliderBox}>
              <Text style={st.controlLabel}>Inverted-Hull Ink Width: {outlinePx.toFixed(1)} px</Text>
              {Platform.OS === 'web' && (
                <input
                  type="range"
                  min={0}
                  max={8}
                  step={0.5}
                  value={outlinePx}
                  onChange={(e) => setOutlinePx(parseFloat(e.target.value))}
                  style={{ width: '100%', accentColor: INK }}
                  aria-label="Inverted-hull outline thickness"
                />
              )}
            </View>
          </View>

          {/* Shader & Rig Inspection Toggles */}
          <View style={st.chipRow}>
            <TouchableOpacity
              testID="sandbox3d-toggle-outlines"
              onPress={() => setShowOutlines((v) => !v)}
              style={[st.smallChip, showOutlines && st.smallChipActive]}
            >
              <Text style={[st.smallChipText, showOutlines && st.smallChipTextActive]}>
                Ink Outlines: {showOutlines ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox3d-toggle-sockets"
              onPress={() => setShowSockets((v) => !v)}
              style={[st.smallChip, showSockets && st.smallChipTeal]}
            >
              <Text style={[st.smallChipText, showSockets && st.smallChipTextActive]}>
                6 Cosmetic Sockets: {showSockets ? 'VISIBLE' : 'HIDDEN'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox3d-toggle-wireframe"
              onPress={() => setWireframe((v) => !v)}
              style={[st.smallChip, wireframe && st.smallChipTeal]}
            >
              <Text style={[st.smallChipText, wireframe && st.smallChipTextActive]}>
                Wireframe: {wireframe ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox3d-toggle-shadow"
              onPress={() => setShowGroundShadow((v) => !v)}
              style={[st.smallChip, showGroundShadow && st.smallChipActive]}
            >
              <Text style={[st.smallChipText, showGroundShadow && st.smallChipTextActive]}>
                Ground Shadow: {showGroundShadow ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox3d-toggle-papercutout"
              onPress={() => setPaperCutout((v) => !v)}
              style={[st.smallChip, paperCutout && st.smallChipTeal]}
            >
              <Text style={[st.smallChipText, paperCutout && st.smallChipTextActive]}>
                Paper Cutout (12fps): {paperCutout ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              testID="sandbox3d-toggle-tailtrail"
              onPress={() => setAutoTailTrail((v) => !v)}
              style={[st.smallChip, autoTailTrail && st.smallChipActive]}
            >
              <Text style={[st.smallChipText, autoTailTrail && st.smallChipTextActive]}>
                3/4 Tail Trail: {autoTailTrail ? 'ON' : 'OFF'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Dream Loop Pro Mode Progression */}
        <View style={st.card}>
          <View style={st.controlRowHead}>
            <Text style={st.sectionTitle}>DREAM LOOP PRO MODE PROGRESSION (3.1 → 8.2 / 10 PASS)</Text>
          </View>
          <Text style={st.bodyCopy}>
            Eight fresh-context visual judge rounds compared live Three.js WebGL renders against both the 4-view
            orthographic turnaround and all 5 Gemini Omni 1.2 Flash acting beats (0–10 rubric; pass &gt;= 8.0).
          </Text>

          <View style={st.scoreRibbon}>
            {DREAM_LOOP_HISTORY.map((item) => {
              const isPass = 'pass' in item && item.pass;
              return (
                <View key={item.round} style={[st.scoreBadge, isPass && st.scoreBadgePass]}>
                  <Text style={[st.scoreRound, isPass && st.scorePassText]}>{item.round}</Text>
                  <Text style={[st.scoreVal, isPass && st.scorePassText]}>{item.score}</Text>
                </View>
              );
            })}
          </View>

          <View style={st.chipRow}>
            {PROGRESSION_TABS.map((t) => (
              <TouchableOpacity
                key={t.id}
                testID={`sandbox3d-prog-${t.id}`}
                onPress={() => setProgTab(t.id)}
                style={[st.smallChip, progTab === t.id && st.smallChipActive]}
              >
                <Text style={[st.smallChipText, progTab === t.id && st.smallChipTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={st.sheetFrame}>
            <Image source={activeProgDef.img} style={st.sheetImage} resizeMode="contain" />
          </View>
          <Text style={st.clipNote}>{activeProgDef.caption}</Text>
        </View>

        {/* Technical Telemetry & Track A/B/C Readiness */}
        <View style={st.card}>
          <Text style={st.sectionTitle}>GLB TELEMETRY &amp; TRACK A / B / C BAKE-OFF STATUS</Text>

          <View style={st.statGrid}>
            <View style={st.statCell}>
              <Text style={st.statLabel}>TRIANGLES</Text>
              <Text style={st.statValue}>{telemetry ? telemetry.triangles.toLocaleString() : '22,777'}</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>BONES</Text>
              <Text style={st.statValue}>{telemetry ? telemetry.bones : 24}</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>DRAW CALLS</Text>
              <Text style={st.statValue}>{telemetry ? telemetry.drawCalls : 15}</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>DEV GLB SIZE</Text>
              <Text style={st.statValue}>1.01 MB</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>PROD IMPACT</Text>
              <Text style={[st.statValue, { color: PASS_GREEN }]}>0 KB</Text>
            </View>
            <View style={st.statCell}>
              <Text style={st.statLabel}>SOCKETS</Text>
              <Text style={st.statValue}>{telemetry ? telemetry.sockets.length : 6}</Text>
            </View>
          </View>

          <Text style={st.socketList}>
            Named Cosmetic Sockets:{' '}
            {(telemetry?.sockets ?? [
              'Socket_Back',
              'Socket_Eyewear',
              'Socket_HandR',
              'Socket_Hat',
              'Socket_Neck',
              'Socket_Torso',
            ]).join(' · ')}
          </Text>

          <View style={st.trackList}>
            <View style={[st.trackRow, st.trackRowActive]}>
              <Text style={st.trackName}>Track A — Headless Blender 5.3 Python (build_axolotl_3d.py)</Text>
              <Text style={[st.trackStatus, { color: PASS_GREEN }]}>ACTIVE · 8.2 / 10 PASS · $0 API cost</Text>
            </View>
            <View style={st.trackRow}>
              <Text style={st.trackName}>Track B — Tripo3D Image-to-3D + Auto-Rig</Text>
              <Text style={st.trackStatus}>READY FOR BAKE-OFF (drop GLB into app/dev/assets/3d/)</Text>
            </View>
            <View style={st.trackRow}>
              <Text style={st.trackName}>Track C — Meshy Image-to-3D + Auto-Rig</Text>
              <Text style={st.trackStatus}>READY FOR BAKE-OFF (drop GLB into app/dev/assets/3d/)</Text>
            </View>
          </View>
        </View>
      </ScrollView>
  );
};

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.paperBeige,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: COLORS.actionYellow,
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  modeSwitchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: INK,
    padding: 2,
    gap: 2,
  },
  modeSwitchBtn: {
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 999,
  },
  modeSwitchBtnActive: {
    backgroundColor: INK,
  },
  modeSwitchBtnTeal: {
    backgroundColor: TEAL,
  },
  modeSwitchText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  modeSwitchTextActive: {
    color: '#FFFFFF',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: INK,
    opacity: 0.72,
  },
  title: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: INK,
  },
  passPill: {
    backgroundColor: PASS_GREEN,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  passPillText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.6,
  },
  body: {
    padding: 14,
    gap: 14,
    maxWidth: 1100,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 42,
  },
  bannerCard: {
    backgroundColor: CARD_BG,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 14,
    gap: 6,
  },
  bannerLead: {
    fontSize: 14.5,
    fontWeight: '900',
    color: INK,
  },
  bannerSub: {
    fontSize: 12.5,
    lineHeight: 18,
    color: INK,
    opacity: 0.85,
  },
  codeInline: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: TEAL,
  },
  stageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
  },
  stageCard: {
    flex: 1,
    minWidth: 310,
    backgroundColor: CARD_BG,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 12,
    gap: 10,
  },
  stageCardHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  stageCardTitle: {
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: INK,
  },
  stageCardBadge: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: TEAL,
    backgroundColor: '#E6F4F1',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: TEAL,
  },
  viewportFrame: {
    width: '100%',
    height: 360,
    backgroundColor: PARCHMENT,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: INK,
    overflow: 'hidden',
    position: 'relative',
  },
  refImage: {
    width: '100%',
    height: '100%',
  },
  orbitHintPill: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    backgroundColor: 'rgba(35, 26, 22, 0.82)',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  orbitHintText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: '#FFFDF8',
  },
  nativeFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 6,
  },
  nativeFallbackTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: INK,
  },
  nativeFallbackText: {
    fontSize: 12,
    textAlign: 'center',
    color: INK,
    opacity: 0.78,
  },
  errorOverlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(255,253,248,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    gap: 6,
  },
  errorTitle: {
    fontSize: 14,
    fontWeight: '900',
    color: '#B91C1C',
  },
  errorBody: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    color: INK,
    textAlign: 'center',
  },
  inlineToggle: {
    flexDirection: 'row',
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    overflow: 'hidden',
  },
  miniTab: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: COLORS.paperBeige,
  },
  miniTabActive: {
    backgroundColor: INK,
  },
  miniTabText: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
  },
  miniTabTextActive: {
    color: '#FFFFFF',
  },
  clipNote: {
    fontSize: 12,
    lineHeight: 17,
    color: INK,
    opacity: 0.82,
  },
  card: {
    backgroundColor: CARD_BG,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 14,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 1.0,
    color: INK,
  },
  bodyCopy: {
    fontSize: 12.5,
    lineHeight: 18,
    color: INK,
    opacity: 0.85,
  },
  controlGroup: {
    gap: 8,
  },
  controlRowHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  controlLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  chip: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: {
    backgroundColor: CORAL,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '900',
    color: INK,
  },
  chipTextActive: {
    color: '#FFFFFF',
  },
  smallChip: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  smallChipActive: {
    backgroundColor: INK,
  },
  smallChipTeal: {
    backgroundColor: TEAL,
  },
  smallChipText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: INK,
  },
  smallChipTextActive: {
    color: '#FFFFFF',
  },
  sliderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 2,
  },
  sliderLabel: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: INK,
    minWidth: 102,
  },
  dualSliders: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  sliderBox: {
    flex: 1,
    minWidth: 240,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 10,
    gap: 6,
  },
  scoreRibbon: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  scoreBadge: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
    minWidth: 56,
  },
  scoreBadgePass: {
    backgroundColor: PASS_GREEN,
  },
  scoreRound: {
    fontSize: 10,
    fontWeight: '900',
    color: INK,
    opacity: 0.72,
  },
  scoreVal: {
    fontFamily: MONO_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: INK,
  },
  scorePassText: {
    color: '#FFFFFF',
    opacity: 1,
  },
  sheetFrame: {
    width: '100%',
    height: 290,
    backgroundColor: PARCHMENT,
    borderRadius: RADIUS.button,
    borderWidth: 2,
    borderColor: INK,
    overflow: 'hidden',
  },
  sheetImage: {
    width: '100%',
    height: '100%',
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  statCell: {
    flex: 1,
    minWidth: 118,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 10,
    gap: 2,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: INK,
    opacity: 0.65,
  },
  statValue: {
    fontFamily: MONO_FONT,
    fontSize: 15,
    fontWeight: '900',
    color: INK,
  },
  socketList: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    color: TEAL,
    lineHeight: 17,
  },
  trackList: {
    gap: 6,
  },
  trackRow: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 6,
  },
  trackRowActive: {
    backgroundColor: '#ECFDF5',
    borderColor: PASS_GREEN,
  },
  trackName: {
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  trackStatus: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: INK,
    opacity: 0.78,
  },
  enemySearchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  enemySearchInput: {
    flex: 1,
    minWidth: 200,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 12.5,
    fontWeight: '700',
    color: INK,
  },
  enemyPickerScroll: {
    maxHeight: 168,
    marginTop: 2,
  },
  enemyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  enemyChipReady: {
    borderColor: PASS_GREEN,
    backgroundColor: '#ECFDF5',
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PASS_GREEN,
  },
  enemyChipTag: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '900',
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    overflow: 'hidden',
    color: '#FFFFFF',
  },
  enemyChipBossTag: {
    backgroundColor: '#B91C1C',
  },
  enemyChipVarTag: {
    backgroundColor: TEAL,
  },
  enemyViewportCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: INK,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  swatchDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: INK,
  },
  swatchLabel: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    color: INK,
  },
});
