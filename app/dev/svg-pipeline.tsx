/**
 * /dev/svg-pipeline — Interactive Step-by-Step Reference-to-SVG Walkthrough Studio.
 *
 * Explains end-to-end how NShapes goes from the original Nano Banana Google Doc
 * concept art -> canonical `Pose0` chroma-key lock (`gemini-nano-banana-2.1`) ->
 * Gemini Omni 1.2 Flash 720p acting reference clips -> 100% programmatic vector
 * SVG (`SkeletalRigRenderer` + `src/rig/characters/*.ts`) -> automated 384-frame
 * continuity + fresh blind animation-critic verification.
 *
 * Strictly development-only (guarded by `app/dev/_layout.tsx` + Metro production
 * `blockList`, so `app/dev/assets/pipeline` WebP files add 0 KB to production
 * web/iOS/Android bundles).
 */
import React, { useMemo, useState } from 'react';
import {
  Image,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type ImageSourcePropType,
} from 'react-native';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { COLORS, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import {
  SkeletalRigRenderer,
  type CosmeticItemDef,
  type CosmeticSlot,
  type RigEmotionId,
  type RigReactionEvent,
  type RigReactionType,
} from '@/rig';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { COSMETICS_BY_ID, COSMETICS_BY_SLOT } from '@/rig/cosmetics';
import { EMOTES_BY_ID } from '@/rig/emotes';
import { MOCHI_INK } from '@/rig/mannequin';

const DOC_REF_URL =
  'https://docs.google.com/document/d/1JOJtSi5m9KVmSM5FMbmCNsXCZta-TwvR0olDq1VNAOo/edit?tab=t.cch9ufv7700t';

const INK = MOCHI_INK;
const PARCHMENT = '#F3E9D8';
const CORAL = '#DA6D78';
const TEAL = '#0F766E';
const AMBER = '#B45309';

// Dev-only reference comparison thumbnails (auto-stripped from prod builds by metro.config.js)
const ASSETS = {
  docRef: require('./assets/pipeline/axolotl-doc-ref.webp') as ImageSourcePropType,
  pose0: require('./assets/pipeline/axolotl-pose0.webp') as ImageSourcePropType,
  pose0Green: require('./assets/pipeline/axolotl-pose0-green.webp') as ImageSourcePropType,
  omniIdle: require('./assets/pipeline/axolotl-omni-idle.webp') as ImageSourcePropType,
  omniAttack: require('./assets/pipeline/axolotl-omni-attack.webp') as ImageSourcePropType,
  omniCheer: require('./assets/pipeline/axolotl-omni-cheer.webp') as ImageSourcePropType,
  omniHurt: require('./assets/pipeline/axolotl-omni-hurt.webp') as ImageSourcePropType,
  omniSleepy: require('./assets/pipeline/axolotl-omni-sleepy.webp') as ImageSourcePropType,
  beforeStill: require('./assets/pipeline/axolotl-before-still.webp') as ImageSourcePropType,
  beforeIdle: require('./assets/pipeline/axolotl-before-idle.webp') as ImageSourcePropType,
  beforeAttack: require('./assets/pipeline/axolotl-before-attack.webp') as ImageSourcePropType,
  beforeCheer: require('./assets/pipeline/axolotl-before-cheer.webp') as ImageSourcePropType,
  beforeHurt: require('./assets/pipeline/axolotl-before-hurt.webp') as ImageSourcePropType,
  beforeSleepy: require('./assets/pipeline/axolotl-before-sleepy.webp') as ImageSourcePropType,
} as const;

type BeatId =
  | 'still'
  | 'idle'
  | 'attack'
  | 'cheer'
  | 'hurt'
  | 'sleepy'
  | 'spin'
  | 'silhouette';

interface PipelineBeat {
  id: BeatId;
  shortLabel: string;
  title: string;
  beforeImg: ImageSourcePropType;
  beforeNote: string;
  refImg: ImageSourcePropType;
  refBadge: string;
  refNote: string;
  liveNote: string;
  codeFile: string;
  codeChanges: readonly string[];
  emotion?: RigEmotionId | null;
  reactionType?: RigReactionType;
  emoteId?: string;
  silhouette?: boolean;
}

const PIPELINE_BEATS: readonly PipelineBeat[] = [
  {
    id: 'still',
    shortLabel: '0. Neutral Still',
    title: 'Canonical Proportions, Coral Gills & Scalloped Tail',
    beforeImg: ASSETS.beforeStill,
    beforeNote: 'v0.1.242: Stubby pale-pink tail fin, cooler flat gills, single forehead highlight.',
    refImg: ASSETS.pose0,
    refBadge: 'Pose0 · Nano Banana 2.1',
    refNote: 'Locked 1:1 to Google Doc Ref #08 with lush scalloped coral tail & ivory gill stalks.',
    liveNote: '100% vector Bézier paths in axolotl.ts — infinitely crisp at 40px HUD or 4K!',
    codeFile: 'src/rig/characters/axolotl.ts',
    codeChanges: [
      'Upgraded TAIL from a small pale fin into an upward-sweeping scalloped coral-salmon tail with an open hip root and blush inner sheen.',
      'Boosted gill gradient warmth (#FFA8AA → #F2868D → #DA6D78) with creamy ivory central stalks (#FFEBF0) and a companion forehead specular dot.',
      'Softened salamander_3toe paw lobes in LiveArmLayer.tsx for clearer, plumper 3-fingered silhouettes.',
    ],
    emotion: 'neutral',
  },
  {
    id: 'idle',
    shortLabel: '1. Idle ^ ^ Blink',
    title: 'Happy Upward Blink & Aquatic Gill Float',
    beforeImg: ASSETS.beforeIdle,
    beforeNote: 'v0.1.242: Downward flat blink felt drowsy; secondary bubble grazed upper-left gill.',
    refImg: ASSETS.omniIdle,
    refBadge: 'Omni 1.2 Flash · idle/f037',
    refNote: 'Omni revealed a joyful upward ^ ^ smile-blink with gentle head tilt & fluttering gills.',
    liveNote: 'Live spiral eyes smoothly morph into curved ^ ^ happy blink arcs on every idle blink!',
    codeFile: 'src/rig/FaceRig.tsx · src/rig/RigVfxLayer.tsx',
    codeChanges: [
      'Added upward curved ^ ^ happy blink arcs specifically for eyeAnimMode === 1 (spiral_swirl) instead of downward flat lids.',
      'Shifted floating pearlescent bubbles further into clean open air (driftOut 50..52) so bubbles never cross the upper coral gills.',
    ],
    emotion: 'neutral',
  },
  {
    id: 'attack',
    shortLabel: '2. Attack / Throw',
    title: 'Clean Dry-Brush Throw Arc & Tail Counter-Dip',
    beforeImg: ASSETS.beforeAttack,
    beforeNote: 'v0.1.242: Blunt bordered orange rectangle smear looked pasted onto the throwing arm.',
    refImg: ASSETS.omniAttack,
    refBadge: 'Omni 1.2 Flash · attack_v2/f033',
    refNote: 'Omni lunged rightward with clean sweeping energy and zero boxy stroke overlays.',
    liveNote: 'Un-stroked razor-tapered dry-brush crescent speed arcs + automatic tail counter-dip!',
    codeFile: 'src/rig/RigVfxLayer.tsx · src/rig/SkeletalRigRenderer.tsx',
    codeChanges: [
      'Replaced the bordered rectangular smear box with clean un-stroked razor-tapered dry-brush crescent speed arcs.',
      'Added reactive downward tail counter-dip (+15°) whenever the viewer-right arm extends so paw and tail never collide in silhouette.',
    ],
    reactionType: 'throw',
  },
  {
    id: 'cheer',
    shortLabel: '3. Cheer / Joy',
    title: 'Sanrio Rounded Giggle Mouth & Asymmetric Hop',
    beforeImg: ASSETS.beforeCheer,
    beforeNote: 'v0.1.242: Rigid flat white upper-teeth bar + symmetrical mirrored hop pose.',
    refImg: ASSETS.omniCheer,
    refBadge: 'Omni 1.2 Flash · cheer_v2/f024',
    refNote: 'Omni showed a joyful open rounded giggle bowl with soft tongue and playful airborne kick.',
    liveNote: 'Rounded giggle bowl + coral tongue + staggered 115ms asymmetric arms & gill-cleared stars!',
    codeFile: 'src/rig/FaceRig.tsx · src/rig/SkeletalRigRenderer.tsx',
    codeChanges: [
      'Replaced the flat white teeth bar on ecstatic_joy / victory_proud / powerup_hype with a warm rounded giggle bowl + soft coral tongue.',
      'Added staggered 115ms L/R cheer arm timing + playful asymmetric C-curve head tilt & airborne kicking feet.',
      'Lifted joy sparkles into the open V-sky above the crown so stars never touch the wide lateral gills.',
    ],
    reactionType: 'joy',
  },
  {
    id: 'hurt',
    shortLabel: '4. Hurt / Pain',
    title: 'Puffed-Cheek > (w) < Comic Ouch & Drooping Gills',
    beforeImg: ASSETS.beforeHurt,
    beforeNote: 'v0.1.242: Jagged zig-zag mouth with stiff upward gills on impact recoil.',
    refImg: ASSETS.omniHurt,
    refBadge: 'Omni 1.2 Flash · hurt/f012',
    refNote: 'Omni delivered a heart-melting puffed-cheek > (w) < comic ouch with rosy cheeks & floppy gills!',
    liveNote: 'Puffed ( w ) mouth + 1.18× boosted rosy cheeks + floppy downward -16°/+16° gill droop!',
    codeFile: 'src/rig/FaceRig.tsx · src/rig/SkeletalRigRenderer.tsx',
    codeChanges: [
      'Swapped pain_wince zig-zag mouth for an expressive puffed-cheek ( w ) comic ouch with 1.18× boosted rosy cheek blush.',
      'Reversed pain ear/gill spring direction (-12°/-16° & +12°/+16°) so all 6 coral gills flop adorably downward on impact.',
    ],
    reactionType: 'pain',
  },
  {
    id: 'sleepy',
    shortLabel: '5. Sleepy Doze',
    title: 'Serene Closed - - Sleeping Lashes & Wave Smile',
    beforeImg: ASSETS.beforeSleepy,
    beforeNote: 'v0.1.242: Heavy tilted black half-lids + round O mouth looked grumpy instead of cozy.',
    refImg: ASSETS.omniSleepy,
    refBadge: 'Omni 1.2 Flash · sleepy/f037',
    refNote: 'Omni snoozed peacefully with gentle closed - - lash arcs and a soft wave smile.',
    liveNote: 'Calm closed - - lash arcs, zero angry brows, soft wave smile & floating Zzz!',
    codeFile: 'src/rig/FaceRig.tsx',
    codeChanges: [
      'Added sleepy_doze to isClosedArcEmotion with calm downward-curved - - lash arcs, hidden brows, and Axolotl’s gentle wave smile.',
    ],
    emotion: 'sleepy_doze',
  },
  {
    id: 'spin',
    shortLabel: '6. 360° Spin',
    title: '360° Turnaround with Soft-Blended Back Tail',
    beforeImg: ASSETS.beforeStill,
    beforeNote: 'Baked 2D raster sprites cannot turn 360° or keep dynamic cosmetics attached mid-spin.',
    refImg: ASSETS.pose0,
    refBadge: 'Programmatic 2.5D Rig',
    refNote: 'SkeletalRigRenderer orbits ears, face, torso, and scalloped tail continuously at 60 fps.',
    liveNote: 'Watch the seamless S-curved scalloped back tail sweep cleanly from left → center → right!',
    codeFile: 'src/rig/characters/axolotl.ts · src/rig/SkeletalRigRenderer.tsx',
    codeChanges: [
      'Authored a single-asset S-curved scalloped coral TAIL_BACK rooted cleanly inside the lower back (zero mid-spin mirror flip).',
      'Locked chin cast shadow and flank shading inside bodyFill so zero pink shading bleeds outside torso ink during turns.',
    ],
    emoteId: 'happy_zoomies_spin',
  },
  {
    id: 'silhouette',
    shortLabel: '7. #121212 Silhouette',
    title: 'Pure #121212 Silhouette Readability Test',
    beforeImg: ASSETS.beforeCheer,
    beforeNote: 'Any visual noise or overlapping paw/tail clump immediately shows up in solid black.',
    refImg: ASSETS.docRef,
    refBadge: 'Disney-12 Staging Test',
    refNote: 'A great character must read unmistakably as a solid #121212 silhouette at any size.',
    liveNote: 'Single unbroken silhouette (`0` detached islands across all 384 frames) with clear gills & tail!',
    codeFile: 'src/rig/characters/axolotl.ts · src/rig/SkeletalRigRenderer.tsx',
    codeChanges: [
      'Balanced gill angles, 3-fingered paw arcs, and right-arm tail counter-dip so every pose stays 100% readable in solid #121212.',
    ],
    emoteId: 'victory_boogie',
    silhouette: true,
  },
];

const OMNI_STUDY_CARDS: readonly {
  beatId: BeatId;
  clipName: string;
  label: string;
  img: ImageSourcePropType;
  takeaway: string;
}[] = [
  {
    beatId: 'idle',
    clipName: 'idle.mp4 · f037',
    label: 'Happy ^ ^ Blink',
    img: ASSETS.omniIdle,
    takeaway: 'Upward smile-blink + fluttering gills',
  },
  {
    beatId: 'attack',
    clipName: 'attack_v2.mp4 · f033',
    label: 'Rightward Lunge',
    img: ASSETS.omniAttack,
    takeaway: 'Clean sweeping momentum (no box smear)',
  },
  {
    beatId: 'cheer',
    clipName: 'cheer_v2.mp4 · f024',
    label: 'Airborne Cheer',
    img: ASSETS.omniCheer,
    takeaway: 'Rounded giggle bowl + kicking feet',
  },
  {
    beatId: 'hurt',
    clipName: 'hurt.mp4 · f012',
    label: 'Puffed-Cheek Ouch',
    img: ASSETS.omniHurt,
    takeaway: '> (w) < puff + rosy blush + drooping gills',
  },
  {
    beatId: 'sleepy',
    clipName: 'sleepy.mp4 · f037',
    label: 'Cozy - - Doze',
    img: ASSETS.omniSleepy,
    takeaway: 'Serene closed lashes + gentle wave smile',
  },
];

const CRITIC_SCORES: readonly { axis: string; score: string; note: string }[] = [
  { axis: 'Reference Fidelity & Appeal', score: '4.7 / 5.0', note: 'Faithful Ref #08 proportions, lush coral gills & scalloped tail' },
  { axis: 'Joint, Limb & Seam Integrity', score: '4.7 / 5.0', note: 'Seamless tucked ↔ raised arms, zero gaps, clean 3× crops' },
  { axis: 'Acting, Silhouette & Face', score: '4.7 / 5.0', note: 'Distinct 8 emotions, puff-cheek pain, clean #121212 silhouettes' },
  { axis: 'Disney-12 Motion & 360° Spin', score: '4.5 / 5.0', note: '0/384 telemetry flags, smooth orbital spin & asymmetric waves' },
  { axis: 'Cosmetic & Dressed Fit', score: '4.6 / 5.0', note: 'All 6 Style Store slots track cleanly with zero clipping' },
];

export default function DevSvgPipelinePage() {
  const [beatId, setBeatId] = useState<BeatId>('still');
  const [dressed, setDressed] = useState(false);
  const [slowMo, setSlowMo] = useState(false);
  const [triggerNonce, setTriggerNonce] = useState(1);

  const axolotl = CHARACTERS_BY_ID.axolotl;

  const beat = useMemo(
    () => PIPELINE_BEATS.find((b) => b.id === beatId) ?? PIPELINE_BEATS[0],
    [beatId]
  );

  const showcaseEquipped = useMemo<Partial<Record<CosmeticSlot, CosmeticItemDef | null>>>(() => {
    if (!dressed) return {};
    return {
      hat: COSMETICS_BY_ID.propeller_beanie ?? COSMETICS_BY_SLOT.hat?.[0] ?? null,
      eyewear: COSMETICS_BY_SLOT.eyewear?.[0] ?? null,
      neck: COSMETICS_BY_ID.explorer_neckerchief ?? COSMETICS_BY_SLOT.neck?.[0] ?? null,
      outfit: COSMETICS_BY_ID.explorer_vest ?? COSMETICS_BY_SLOT.outfit?.[0] ?? null,
      cape: COSMETICS_BY_SLOT.cape?.[0] ?? null,
      prop: COSMETICS_BY_SLOT.prop?.[0] ?? null,
    };
  }, [dressed]);

  const activeReaction = useMemo<RigReactionEvent | null>(() => {
    if (!beat.reactionType) return null;
    return {
      id: triggerNonce,
      type: beat.reactionType,
      intensity: 1,
    };
  }, [beat.reactionType, triggerNonce]);

  const activeEmote = useMemo(() => {
    if (!beat.emoteId) return null;
    return EMOTES_BY_ID[beat.emoteId] ?? null;
  }, [beat.emoteId]);

  const selectBeat = (nextId: BeatId) => {
    setBeatId(nextId);
    setTriggerNonce((n) => n + 1);
  };

  return (
    <View style={st.root} testID="dev-svg-pipeline">
      {/* Header */}
      <View style={st.header}>
        <TouchableOpacity
          testID="svg-pipeline-back"
          onPress={() => router.push('/dev' as never)}
          style={st.backBtn}
          accessibilityLabel="Back to Dev Hub"
        >
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        <View style={st.headerTitleCol}>
          <Text style={st.eyebrow}>NSHAPES · /DEV/SVG-PIPELINE</Text>
          <Text style={st.title} numberOfLines={1}>
            NANO BANANA → OMNI VIDEO → 100% SVG PIPELINE
          </Text>
        </View>
        <View style={st.headerActions}>
          <TouchableOpacity
            testID="svg-pipeline-open-doc"
            onPress={() => {
              void Linking.openURL(DOC_REF_URL);
            }}
            style={st.headerPill}
          >
            <Icon name="lorc/crystal-wand" size={14} color={INK} noShadow />
            <Text style={st.headerPillText}>Google Doc Ref</Text>
          </TouchableOpacity>
          <TouchableOpacity
            testID="svg-pipeline-open-rig"
            onPress={() => router.push('/dev/rig-studio' as never)}
            style={[st.headerPill, st.headerPillTeal]}
          >
            <Icon name="delapouite/jester-hat" size={14} color="#FFF" noShadow />
            <Text style={[st.headerPillText, { color: '#FFF' }]}>Rig Studio</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={st.scrollBody}>
        {/* Hero Overview Banner */}
        <View style={st.heroCard}>
          <View style={st.pipelineRibbon}>
            {[
              '1. Google Doc Art',
              '2. Nano Banana Pose0',
              '3. Omni 1.2 Flash Video',
              '4. 100% Pure Code SVG',
              '5. 384f + Blind Critic',
            ].map((stepLabel, idx) => (
              <View key={stepLabel} style={st.ribbonItem}>
                <View style={[st.ribbonPill, idx === 3 && st.ribbonPillHighlight]}>
                  <Text style={[st.ribbonText, idx === 3 && { color: '#FFF' }]}>{stepLabel}</Text>
                </View>
                {idx < 4 && <Text style={st.ribbonArrow}>→</Text>}
              </View>
            ))}
          </View>
          <Text style={st.heroLead}>
            How we use image &amp; video AI models as{' '}
            <Text style={st.bold}>art directors and acting references</Text>, while shipping{' '}
            <Text style={st.bold}>100% programmatic vector SVG fighters</Text>.
          </Text>
          <Text style={st.heroSub}>
            Playable characters NEVER ship baked video sprite sheets. Keeping fighters 100% pure-code
            SVG (SkeletalRigRenderer + src/rig/characters/*.ts) lets every character wear all 50
            free Style Store cosmetics, swap all 10 eye styles, act across 23 emotions &amp; 8
            emotes, spin 360°, and scale razor-sharp at any resolution with 0 KB of sprite bloat.
          </Text>
        </View>

        {/* STAGE 1 + STAGE 2 ROW */}
        <View style={st.twoColGrid}>
          {/* Stage 1: Original Google Doc Concept Art */}
          <View style={st.stageCard} testID="pipeline-stage-1">
            <View style={st.stageHead}>
              <View style={[st.stepBadge, { backgroundColor: '#5C4B43' }]}>
                <Text style={st.stepBadgeText}>STEP 1</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.stageTitle}>Original Nano Banana Art (Google Doc)</Text>
                <Text style={st.stageSub}>Source Ref #08 · Tab t.cch9ufv7700t</Text>
              </View>
            </View>
            <View style={st.singleImgWrap}>
              <Image source={ASSETS.docRef} style={st.squareImg} resizeMode="contain" />
            </View>
            <Text style={st.bodyText}>
              Everything starts with the original Google Doc concept drawing. We extract canonical
              proportions, warm #231815 calligraphic ink taper, creamy sakura pink (#FCD4DC),
              dreamy spiral eyes, 6 feathered coral gills, and a bare-body silhouette so all 6
              cosmetic slots fit cleanly.
            </Text>
          </View>

          {/* Stage 2: Canonical Pose0 Lock */}
          <View style={st.stageCard} testID="pipeline-stage-2">
            <View style={st.stageHead}>
              <View style={[st.stepBadge, { backgroundColor: TEAL }]}>
                <Text style={st.stepBadgeText}>STEP 2</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={st.stageTitle}>Canonical Pose0 Anchor (gemini-nano-banana-2.1)</Text>
                <Text style={st.stageSub}>1280×720 #00FF00 Chroma-Key Studio Lock</Text>
              </View>
            </View>
            <View style={st.pose0Pair}>
              <View style={st.pose0Tile}>
                <Image source={ASSETS.pose0Green} style={st.wideImg} resizeMode="contain" />
                <Text style={st.miniCaption}>Raw 16:9 #00FF00 Plate</Text>
              </View>
              <View style={st.pose0Tile}>
                <Image source={ASSETS.pose0} style={st.wideImg} resizeMode="contain" />
                <Text style={st.miniCaption}>Despilled Studio Anchor</Text>
              </View>
            </View>
            <Text style={st.bodyText}>
              Before generating any video, we render ONE locked Pose0 on a pure #00FF00 16:9
              canvas with generous headroom and the scalloped coral tail clearly visible. Passing
              this exact anchor as both first and last frame prevents camera drift, scale pops, or
              style wobble when generating motion studies.
            </Text>
          </View>
        </View>

        {/* STAGE 3: Gemini Omni 1.2 Flash Acting Studies */}
        <View style={st.stageCard} testID="pipeline-stage-3">
          <View style={st.stageHead}>
            <View style={[st.stepBadge, { backgroundColor: CORAL }]}>
              <Text style={st.stepBadgeText}>STEP 3</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={st.stageTitle}>
                Gemini Omni 1.2 Flash 720p Video Acting Studies (~$1.50 total API spend)
              </Text>
              <Text style={st.stageSub}>
                5 looping 3-second acting clips → 1-for-1 native frame extraction → Disney-12 cues
                (tap any card to compare live below!)
              </Text>
            </View>
          </View>

          <View style={st.omniStrip}>
            {OMNI_STUDY_CARDS.map((card) => {
              const active = beatId === card.beatId;
              return (
                <TouchableOpacity
                  key={card.clipName}
                  testID={`omni-study-card-${card.beatId}`}
                  onPress={() => selectBeat(card.beatId)}
                  style={[st.omniCard, active && st.omniCardActive]}
                  activeOpacity={0.85}
                >
                  <Image source={card.img} style={st.omniThumb} resizeMode="contain" />
                  <Text style={st.omniCardLabel} numberOfLines={1}>
                    {card.label}
                  </Text>
                  <Text style={st.omniCardClip} numberOfLines={1}>
                    {card.clipName}
                  </Text>
                  <Text style={st.omniCardTakeaway}>{card.takeaway}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* STAGE 4: LIVE INTERACTIVE COMPARISON LAB */}
        <View style={[st.stageCard, st.labCard]} testID="pipeline-stage-4">
          <View style={st.stageHead}>
            <View style={[st.stepBadge, { backgroundColor: INK }]}>
              <Text style={st.stepBadgeText}>STEP 4</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={st.stageTitle}>
                Interactive Comparison: Before SVG → AI Target → Live 60fps 100% SVG
              </Text>
              <Text style={st.stageSub}>
                Select any beat to compare the pre-Omni SVG, the Gemini reference, and the REAL
                programmatic SVG animating live in your browser.
              </Text>
            </View>
          </View>

          {/* Beat Selector Chips */}
          <View style={st.chipRow}>
            {PIPELINE_BEATS.map((item) => {
              const selected = item.id === beatId;
              return (
                <TouchableOpacity
                  key={item.id}
                  testID={`pipeline-beat-${item.id}`}
                  onPress={() => selectBeat(item.id)}
                  style={[st.beatChip, selected && st.beatChipActive]}
                >
                  <Text style={[st.beatChipText, selected && st.beatChipTextActive]}>
                    {item.shortLabel}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Controls Bar */}
          <View style={st.controlRow}>
            <TouchableOpacity
              testID="pipeline-toggle-dressed"
              onPress={() => setDressed((d) => !d)}
              style={[st.ctrlBtn, dressed && st.ctrlBtnActive]}
            >
              <Icon
                name="delapouite/jester-hat"
                size={14}
                color={dressed ? '#FFF' : INK}
                noShadow
              />
              <Text style={[st.ctrlBtnText, dressed && { color: '#FFF' }]}>
                {dressed ? 'Dressed: 6 Cosmetic Slots ON' : 'Try 6 Free Cosmetics (SVG Only!)'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              testID="pipeline-toggle-slowmo"
              onPress={() => setSlowMo((s) => !s)}
              style={[st.ctrlBtn, slowMo && st.ctrlBtnTeal]}
            >
              <Text style={[st.ctrlBtnText, slowMo && { color: '#FFF' }]}>
                {slowMo ? 'Speed: 0.45× Slow-Mo' : 'Speed: 1.0× Live'}
              </Text>
            </TouchableOpacity>

            {(beat.reactionType || beat.emoteId) && (
              <TouchableOpacity
                testID="pipeline-replay-beat"
                onPress={() => setTriggerNonce((n) => n + 1)}
                style={st.replayBtn}
              >
                <Icon name="delapouite/sparkles" size={14} color={INK} noShadow />
                <Text style={st.ctrlBtnText}>Replay Live Beat</Text>
              </TouchableOpacity>
            )}
          </View>

          {/* 3-Column Comparison Stage */}
          <View style={st.compareGrid}>
            {/* Col 1: Before SVG */}
            <View style={st.compareCol}>
              <View style={[st.colHeader, { backgroundColor: AMBER }]}>
                <Text style={st.colHeaderText}>BEFORE SVG (v0.1.242)</Text>
              </View>
              <View style={st.stageViewport}>
                <Image source={beat.beforeImg} style={st.stageImg} resizeMode="contain" />
              </View>
              <Text style={st.colCaption}>{beat.beforeNote}</Text>
            </View>

            {/* Col 2: Gemini Reference */}
            <View style={st.compareCol}>
              <View style={[st.colHeader, { backgroundColor: CORAL }]}>
                <Text style={st.colHeaderText}>{beat.refBadge.toUpperCase()}</Text>
              </View>
              <View style={st.stageViewport}>
                <Image source={beat.refImg} style={st.stageImg} resizeMode="contain" />
              </View>
              <Text style={st.colCaption}>{beat.refNote}</Text>
            </View>

            {/* Col 3: LIVE 60fps 100% Programmatic SVG */}
            <View style={[st.compareCol, st.compareColLive]}>
              <View style={[st.colHeader, { backgroundColor: TEAL }]}>
                <Text style={st.colHeaderText}>LIVE 60 FPS 100% SVG (v0.1.247)</Text>
              </View>
              <View style={st.stageViewport} testID="pipeline-live-svg-stage">
                <SkeletalRigRenderer
                  character={axolotl}
                  equipped={showcaseEquipped}
                  size={184}
                  emotion={beat.emotion ?? null}
                  reaction={activeReaction}
                  emote={activeEmote}
                  emotePlayId={triggerNonce}
                  silhouette={Boolean(beat.silhouette)}
                  showShadow
                  timeScale={slowMo ? 0.45 : 1}
                  testID="pipeline-live-axolotl"
                />
              </View>
              <Text style={st.colCaption}>{beat.liveNote}</Text>
            </View>
          </View>

          {/* Code Translation Box */}
          <View style={st.codeBox}>
            <View style={st.codeBoxHead}>
              <Text style={st.codeBoxLabel}>PROGRAMMATIC CODE TRANSLATION</Text>
              <Text style={st.codeFilePath}>{beat.codeFile}</Text>
            </View>
            {beat.codeChanges.map((bullet) => (
              <Text key={bullet} style={st.codeBullet}>
                • {bullet}
              </Text>
            ))}
          </View>
        </View>

        {/* STAGE 5: VERIFICATION & BLIND CRITIC GATE */}
        <View style={st.stageCard} testID="pipeline-stage-5">
          <View style={st.stageHead}>
            <View style={[st.stepBadge, { backgroundColor: TEAL }]}>
              <Text style={st.stepBadgeText}>STEP 5</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={st.stageTitle}>
                Automated 384-Frame Continuity + Fresh Blind Critic (VERDICT: SHIP)
              </Text>
              <Text style={st.stageSub}>
                Zero self-grading: every SVG update must pass Playwright pixel continuity + an
                independent blind animation critic across all 5 axes (≥ 4.2).
              </Text>
            </View>
            <View style={st.shipPill}>
              <Icon name="lorc/trophy" size={14} color="#FFF" noShadow />
              <Text style={st.shipPillText}>VERDICT: SHIP</Text>
            </View>
          </View>

          {/* Automated Telemetry Strip */}
          <View style={st.telemetryRow}>
            {[
              { k: 'Audited Frames', v: '384 / 384' },
              { k: 'Pixel Pops', v: '0' },
              { k: 'Detached Islands', v: '0' },
              { k: 'Centroid Jumps', v: '0' },
              { k: 'Floor Sinks', v: '0' },
              { k: 'Prod Raster Bloat', v: '0 KB' },
            ].map((m) => (
              <View key={m.k} style={st.metricBox}>
                <Text style={st.metricVal}>{m.v}</Text>
                <Text style={st.metricKey}>{m.k}</Text>
              </View>
            ))}
          </View>

          {/* 5-Axis Blind Critic Scorecard */}
          <View style={st.scoreList}>
            {CRITIC_SCORES.map((row) => (
              <View key={row.axis} style={st.scoreRow}>
                <View style={st.scoreAxisCol}>
                  <Text style={st.scoreAxis}>{row.axis}</Text>
                  <Text style={st.scoreNote}>{row.note}</Text>
                </View>
                <View style={st.scoreBadge}>
                  <Text style={st.scoreBadgeText}>{row.score}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={st.prodNote}>
            <Text style={st.prodNoteText}>
              Dev-Only Asset Guarantee: All 14 WebP comparison snapshots live strictly in{' '}
              <Text style={st.monoInline}>app/dev/assets/pipeline/</Text> and are 100% stripped from
              production web/iOS/Android builds via{' '}
              <Text style={st.monoInline}>metro.config.js</Text>.
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.paperBeige,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: COLORS.actionYellow,
    borderBottomWidth: 2,
    borderBottomColor: INK,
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
  headerTitleCol: {
    flex: 1,
    minWidth: 180,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: INK,
    opacity: 0.72,
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: INK,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  headerPillTeal: {
    backgroundColor: TEAL,
  },
  headerPillText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  scrollBody: {
    padding: 16,
    gap: 16,
    maxWidth: 1160,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 42,
  },
  heroCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: RADIUS.container,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 16,
    gap: 10,
  },
  pipelineRibbon: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  ribbonItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  ribbonPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: PARCHMENT,
  },
  ribbonPillHighlight: {
    backgroundColor: TEAL,
  },
  ribbonText: {
    fontSize: 11,
    fontWeight: '900',
    color: INK,
  },
  ribbonArrow: {
    fontSize: 13,
    fontWeight: '900',
    color: INK,
    opacity: 0.55,
  },
  heroLead: {
    fontSize: 16,
    lineHeight: 22,
    color: INK,
  },
  bold: {
    fontWeight: '900',
  },
  heroSub: {
    fontSize: 13,
    lineHeight: 19,
    color: INK,
    opacity: 0.82,
  },
  twoColGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 16,
  },
  stageCard: {
    flex: 1,
    minWidth: 310,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: RADIUS.container,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 16,
    gap: 12,
  },
  labCard: {
    borderColor: TEAL,
  },
  stageHead: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  stepBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
  },
  stepBadgeText: {
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: '#FFF',
  },
  stageTitle: {
    fontSize: 15.5,
    fontWeight: '900',
    color: INK,
  },
  stageSub: {
    fontSize: 12,
    color: INK,
    opacity: 0.72,
    marginTop: 1,
  },
  singleImgWrap: {
    backgroundColor: PARCHMENT,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D6C6B2',
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  squareImg: {
    width: 210,
    height: 210,
  },
  pose0Pair: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  pose0Tile: {
    flex: 1,
    minWidth: 140,
    backgroundColor: PARCHMENT,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#D6C6B2',
    padding: 8,
    alignItems: 'center',
    gap: 6,
  },
  wideImg: {
    width: '100%',
    height: 150,
  },
  miniCaption: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
    opacity: 0.78,
  },
  bodyText: {
    fontSize: 12.5,
    lineHeight: 18.5,
    color: INK,
    opacity: 0.86,
  },
  omniStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  omniCard: {
    flex: 1,
    minWidth: 170,
    backgroundColor: PARCHMENT,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#D6C6B2',
    padding: 10,
    alignItems: 'center',
    gap: 4,
  },
  omniCardActive: {
    borderColor: TEAL,
    backgroundColor: '#EAF6F4',
  },
  omniThumb: {
    width: 126,
    height: 126,
    borderRadius: 8,
  },
  omniCardLabel: {
    fontSize: 13,
    fontWeight: '900',
    color: INK,
    marginTop: 2,
  },
  omniCardClip: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    color: CORAL,
    fontWeight: '700',
  },
  omniCardTakeaway: {
    fontSize: 11.5,
    lineHeight: 15,
    color: INK,
    opacity: 0.78,
    textAlign: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  beatChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: PARCHMENT,
  },
  beatChipActive: {
    backgroundColor: INK,
  },
  beatChipText: {
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  beatChipTextActive: {
    color: COLORS.canvasWhite,
  },
  controlRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.canvasWhite,
  },
  ctrlBtnActive: {
    backgroundColor: CORAL,
  },
  ctrlBtnTeal: {
    backgroundColor: TEAL,
  },
  replayBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  ctrlBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  compareGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  compareCol: {
    flex: 1,
    minWidth: 250,
    backgroundColor: '#FFFDF9',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: INK,
    overflow: 'hidden',
  },
  compareColLive: {
    borderColor: TEAL,
    borderWidth: 2.5,
  },
  colHeader: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: 1.5,
    borderBottomColor: INK,
  },
  colHeaderText: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#FFF',
  },
  stageViewport: {
    backgroundColor: PARCHMENT,
    height: 248,
    paddingTop: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stageImg: {
    width: 222,
    height: 222,
  },
  colCaption: {
    padding: 10,
    fontSize: 12,
    lineHeight: 17,
    color: INK,
    opacity: 0.86,
  },
  codeBox: {
    backgroundColor: '#FAF6EE',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 12,
    gap: 6,
  },
  codeBoxHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
    marginBottom: 2,
  },
  codeBoxLabel: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
    color: TEAL,
  },
  codeFilePath: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: INK,
  },
  codeBullet: {
    fontSize: 12.5,
    lineHeight: 18,
    color: INK,
    opacity: 0.9,
  },
  shipPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 2,
    borderColor: INK,
    backgroundColor: TEAL,
  },
  shipPillText: {
    fontSize: 11.5,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: '#FFF',
  },
  telemetryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricBox: {
    flex: 1,
    minWidth: 115,
    backgroundColor: PARCHMENT,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: INK,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  metricVal: {
    fontSize: 16,
    fontWeight: '900',
    color: TEAL,
  },
  metricKey: {
    fontSize: 11,
    fontWeight: '800',
    color: INK,
    opacity: 0.78,
  },
  scoreList: {
    gap: 8,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#FAF6EE',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#D6C6B2',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  scoreAxisCol: {
    flex: 1,
  },
  scoreAxis: {
    fontSize: 13,
    fontWeight: '900',
    color: INK,
  },
  scoreNote: {
    fontSize: 11.5,
    color: INK,
    opacity: 0.78,
    marginTop: 1,
  },
  scoreBadge: {
    backgroundColor: TEAL,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  scoreBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: '#FFF',
  },
  prodNote: {
    backgroundColor: '#EAF6F4',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: TEAL,
    padding: 10,
  },
  prodNoteText: {
    fontSize: 12,
    lineHeight: 17,
    color: INK,
  },
  monoInline: {
    fontFamily: MONO_FONT,
    fontWeight: '800',
    color: TEAL,
  },
});
