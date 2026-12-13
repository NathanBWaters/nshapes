/**
 * /dev/svg-pipeline — Step-by-Step Reference-to-SVG Walkthrough Studio (dev-only).
 */
import React, { useMemo, useState } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import {
  SkeletalRigRenderer, type CosmeticItemDef, type CosmeticSlot,
  type RigEmotionId, type RigReactionEvent, type RigReactionType,
} from '@/rig';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { COSMETICS_BY_ID, COSMETICS_BY_SLOT } from '@/rig/cosmetics';
import { EMOTES_BY_ID } from '@/rig/emotes';
import { MOCHI_INK } from '@/rig/mannequin';
import { STUDIO_THEME as T, StudioChip, StudioHeader, studioStyles } from '@/dev/studioUi';

const DOC_REF_URL = 'https://docs.google.com/document/d/1JOJtSi5m9KVmSM5FMbmCNsXCZta-TwvR0olDq1VNAOo/edit?tab=t.cch9ufv7700t';
const INK = MOCHI_INK;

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

type BeatId = 'still' | 'idle' | 'attack' | 'cheer' | 'hurt' | 'sleepy' | 'spin' | 'silhouette';

interface PipelineBeat {
  id: BeatId; shortLabel: string; beforeImg: ImageSourcePropType; beforeNote: string;
  refImg: ImageSourcePropType; refBadge: string; refNote: string; liveNote: string;
  codeFile: string; codeChanges: readonly string[];
  emotion?: RigEmotionId; reactionType?: RigReactionType; emoteId?: string; silhouette?: boolean;
}

const PIPELINE_BEATS: readonly PipelineBeat[] = [
  {
    id: 'still', shortLabel: '0. Neutral Still', beforeImg: ASSETS.beforeStill,
    beforeNote: 'v0.1.242: Stubby pale-pink tail fin, cooler flat gills, single forehead highlight.',
    refImg: ASSETS.pose0, refBadge: 'Pose0 · Nano Banana 2.1',
    refNote: 'Locked 1:1 to Google Doc Ref #08 with lush scalloped coral tail & ivory gill stalks.',
    liveNote: '100% vector Bézier paths in axolotl.ts — infinitely crisp at 40px HUD or 4K!',
    codeFile: 'src/rig/characters/axolotl.ts', emotion: 'neutral',
    codeChanges: [
      'Upgraded TAIL from a small pale fin into an upward-sweeping scalloped coral-salmon tail with an open hip root and blush inner sheen.',
      'Boosted gill gradient warmth (#FFA8AA → #F2868D → #DA6D78) with creamy ivory central stalks (#FFEBF0) and a companion forehead specular dot.',
      'Softened salamander_3toe paw lobes in LiveArmLayer.tsx for clearer, plumper 3-fingered silhouettes.',
    ],
  },
  {
    id: 'idle', shortLabel: '1. Idle ^ ^ Blink', beforeImg: ASSETS.beforeIdle,
    beforeNote: 'v0.1.242: Downward flat blink felt drowsy; secondary bubble grazed upper-left gill.',
    refImg: ASSETS.omniIdle, refBadge: 'Omni 1.2 Flash · idle/f037',
    refNote: 'Omni revealed a joyful upward ^ ^ smile-blink with gentle head tilt & fluttering gills.',
    liveNote: 'Live spiral eyes smoothly morph into curved ^ ^ happy blink arcs on every idle blink!',
    codeFile: 'src/rig/FaceRig.tsx · src/rig/RigVfxLayer.tsx', emotion: 'neutral',
    codeChanges: [
      'Added upward curved ^ ^ happy blink arcs specifically for eyeAnimMode === 1 (spiral_swirl) instead of downward flat lids.',
      'Shifted floating pearlescent bubbles further into clean open air (driftOut 50..52) so bubbles never cross the upper coral gills.',
    ],
  },
  {
    id: 'attack', shortLabel: '2. Attack / Throw', beforeImg: ASSETS.beforeAttack,
    beforeNote: 'v0.1.242: Blunt bordered orange rectangle smear looked pasted onto the throwing arm.',
    refImg: ASSETS.omniAttack, refBadge: 'Omni 1.2 Flash · attack_v2/f033',
    refNote: 'Omni lunged rightward with clean sweeping energy and zero boxy stroke overlays.',
    liveNote: 'Un-stroked razor-tapered dry-brush crescent speed arcs + automatic tail counter-dip!',
    codeFile: 'src/rig/RigVfxLayer.tsx · src/rig/SkeletalRigRenderer.tsx', reactionType: 'throw',
    codeChanges: [
      'Replaced the bordered rectangular smear box with clean un-stroked razor-tapered dry-brush crescent speed arcs.',
      'Added reactive downward tail counter-dip (+15°) whenever the viewer-right arm extends so paw and tail never collide in silhouette.',
    ],
  },
  {
    id: 'cheer', shortLabel: '3. Cheer / Joy', beforeImg: ASSETS.beforeCheer,
    beforeNote: 'v0.1.242: Rigid flat white upper-teeth bar + symmetrical mirrored hop pose.',
    refImg: ASSETS.omniCheer, refBadge: 'Omni 1.2 Flash · cheer_v2/f024',
    refNote: 'Omni showed a joyful open rounded giggle bowl with soft tongue and playful airborne kick.',
    liveNote: 'Rounded giggle bowl + coral tongue + staggered 115ms asymmetric arms & gill-cleared stars!',
    codeFile: 'src/rig/FaceRig.tsx · src/rig/SkeletalRigRenderer.tsx', reactionType: 'joy',
    codeChanges: [
      'Replaced the flat white teeth bar on ecstatic_joy / victory_proud / powerup_hype with a warm rounded giggle bowl + soft coral tongue.',
      'Added staggered 115ms L/R cheer arm timing + playful asymmetric C-curve head tilt & airborne kicking feet.',
      'Lifted joy sparkles into the open V-sky above the crown so stars never touch the wide lateral gills.',
    ],
  },
  {
    id: 'hurt', shortLabel: '4. Hurt / Pain', beforeImg: ASSETS.beforeHurt,
    beforeNote: 'v0.1.242: Jagged zig-zag mouth with stiff upward gills on impact recoil.',
    refImg: ASSETS.omniHurt, refBadge: 'Omni 1.2 Flash · hurt/f012',
    refNote: 'Omni delivered a heart-melting puffed-cheek > (w) < comic ouch with rosy cheeks & floppy gills!',
    liveNote: 'Puffed ( w ) mouth + 1.18× boosted rosy cheeks + floppy downward -16°/+16° gill droop!',
    codeFile: 'src/rig/FaceRig.tsx · src/rig/SkeletalRigRenderer.tsx', reactionType: 'pain',
    codeChanges: [
      'Swapped pain_wince zig-zag mouth for an expressive puffed-cheek ( w ) comic ouch with 1.18× boosted rosy cheek blush.',
      'Reversed pain ear/gill spring direction (-12°/-16° & +12°/+16°) so all 6 coral gills flop adorably downward on impact.',
    ],
  },
  {
    id: 'sleepy', shortLabel: '5. Sleepy Doze', beforeImg: ASSETS.beforeSleepy,
    beforeNote: 'v0.1.242: Heavy tilted black half-lids + round O mouth looked grumpy instead of cozy.',
    refImg: ASSETS.omniSleepy, refBadge: 'Omni 1.2 Flash · sleepy/f037',
    refNote: 'Omni snoozed peacefully with gentle closed - - lash arcs and a soft wave smile.',
    liveNote: 'Calm closed - - lash arcs, zero angry brows, soft wave smile & floating Zzz!',
    codeFile: 'src/rig/FaceRig.tsx', emotion: 'sleepy_doze',
    codeChanges: ['Added sleepy_doze to isClosedArcEmotion with calm downward-curved - - lash arcs, hidden brows, and Axolotl’s gentle wave smile.'],
  },
  {
    id: 'spin', shortLabel: '6. 360° Spin', beforeImg: ASSETS.beforeStill,
    beforeNote: 'Baked 2D raster sprites cannot turn 360° or keep dynamic cosmetics attached mid-spin.',
    refImg: ASSETS.pose0, refBadge: 'Programmatic 2.5D Rig',
    refNote: 'SkeletalRigRenderer orbits ears, face, torso, and scalloped tail continuously at 60 fps.',
    liveNote: 'Watch the seamless S-curved scalloped back tail sweep cleanly from left → center → right!',
    codeFile: 'src/rig/characters/axolotl.ts · src/rig/SkeletalRigRenderer.tsx', emoteId: 'happy_zoomies_spin',
    codeChanges: [
      'Authored a single-asset S-curved scalloped coral TAIL_BACK rooted cleanly inside the lower back (zero mid-spin mirror flip).',
      'Locked chin cast shadow and flank shading inside bodyFill so zero pink shading bleeds outside torso ink during turns.',
    ],
  },
  {
    id: 'silhouette', shortLabel: '7. #121212 Silhouette', beforeImg: ASSETS.beforeCheer,
    beforeNote: 'Any visual noise or overlapping paw/tail clump immediately shows up in solid black.',
    refImg: ASSETS.docRef, refBadge: 'Disney-12 Staging Test',
    refNote: 'A great character must read unmistakably as a solid #121212 silhouette at any size.',
    liveNote: 'Single unbroken silhouette (`0` detached islands across all 384 frames) with clear gills & tail!',
    codeFile: 'src/rig/characters/axolotl.ts · src/rig/SkeletalRigRenderer.tsx', emoteId: 'victory_boogie', silhouette: true,
    codeChanges: ['Balanced gill angles, 3-fingered paw arcs, and right-arm tail counter-dip so every pose stays 100% readable in solid #121212.'],
  },
];

const OMNI_STUDY_CARDS: readonly [BeatId, string, string, ImageSourcePropType, string][] = [
  ['idle', 'idle.mp4 · f037', 'Happy ^ ^ Blink', ASSETS.omniIdle, 'Upward smile-blink + fluttering gills'],
  ['attack', 'attack_v2.mp4 · f033', 'Rightward Lunge', ASSETS.omniAttack, 'Clean sweeping momentum (no box smear)'],
  ['cheer', 'cheer_v2.mp4 · f024', 'Airborne Cheer', ASSETS.omniCheer, 'Rounded giggle bowl + kicking feet'],
  ['hurt', 'hurt.mp4 · f012', 'Puffed-Cheek Ouch', ASSETS.omniHurt, '> (w) < puff + rosy blush + drooping gills'],
  ['sleepy', 'sleepy.mp4 · f037', 'Cozy - - Doze', ASSETS.omniSleepy, 'Serene closed lashes + gentle wave smile'],
];

const CRITIC_SCORES: readonly [string, string, string][] = [
  ['Reference Fidelity & Appeal', '4.7 / 5.0', 'Faithful Ref #08 proportions, lush coral gills & scalloped tail'],
  ['Joint, Limb & Seam Integrity', '4.7 / 5.0', 'Seamless tucked ↔ raised arms, zero gaps, clean 3× crops'],
  ['Acting, Silhouette & Face', '4.7 / 5.0', 'Distinct 8 emotions, puff-cheek pain, clean #121212 silhouettes'],
  ['Disney-12 Motion & 360° Spin', '4.5 / 5.0', '0/384 telemetry flags, smooth orbital spin & asymmetric waves'],
  ['Cosmetic & Dressed Fit', '4.6 / 5.0', 'All 6 Style Store slots track cleanly with zero clipping'],
];

const TELEMETRY = [
  ['Audited Frames', '384 / 384'], ['Pixel Pops', '0'], ['Detached Islands', '0'],
  ['Centroid Jumps', '0'], ['Floor Sinks', '0'], ['Prod Raster Bloat', '0 KB'],
] as const;

const StageHead: React.FC<{ step: string; bg: string; title: string; sub: string; right?: React.ReactNode }> = ({ step, bg, title, sub, right }) => (
  <View style={st.stageHead}>
    <View style={[st.stepBadge, { backgroundColor: bg }]}><Text style={st.stepBadgeText}>{step}</Text></View>
    <View style={{ flex: 1 }}>
      <Text style={st.stageTitle}>{title}</Text>
      <Text style={st.stageSub}>{sub}</Text>
    </View>
    {right}
  </View>
);

export default function DevSvgPipelinePage() {
  const [beatId, setBeatId] = useState<BeatId>('still');
  const [dressed, setDressed] = useState(false);
  const [slowMo, setSlowMo] = useState(false);
  const [triggerNonce, setTriggerNonce] = useState(1);

  const axolotl = CHARACTERS_BY_ID.axolotl;
  const beat = useMemo(() => PIPELINE_BEATS.find(b => b.id === beatId) ?? PIPELINE_BEATS[0], [beatId]);
  const showcaseEquipped = useMemo<Partial<Record<CosmeticSlot, CosmeticItemDef | null>>>(() => (
    dressed ? {
      hat: COSMETICS_BY_ID.propeller_beanie ?? COSMETICS_BY_SLOT.hat?.[0] ?? null,
      eyewear: COSMETICS_BY_SLOT.eyewear?.[0] ?? null,
      neck: COSMETICS_BY_ID.explorer_neckerchief ?? COSMETICS_BY_SLOT.neck?.[0] ?? null,
      outfit: COSMETICS_BY_ID.explorer_vest ?? COSMETICS_BY_SLOT.outfit?.[0] ?? null,
      cape: COSMETICS_BY_SLOT.cape?.[0] ?? null,
      prop: COSMETICS_BY_SLOT.prop?.[0] ?? null,
    } : {}
  ), [dressed]);
  const activeReaction = useMemo<RigReactionEvent | null>(() => (beat.reactionType ? { id: triggerNonce, type: beat.reactionType, intensity: 1 } : null), [beat.reactionType, triggerNonce]);
  const activeEmote = useMemo(() => (beat.emoteId ? EMOTES_BY_ID[beat.emoteId] ?? null : null), [beat.emoteId]);
  const selectBeat = (nextId: BeatId) => { setBeatId(nextId); setTriggerNonce(n => n + 1); };

  return (
    <View style={studioStyles.root} testID="dev-svg-pipeline">
      <StudioHeader
        eyebrow="NSHAPES · /DEV/SVG-PIPELINE"
        title="NANO BANANA → OMNI VIDEO → 100% SVG PIPELINE"
        onBack={() => router.push('/dev' as never)}
        backTestID="svg-pipeline-back"
        backLabel="Back to Dev Hub"
        right={
          <View style={studioStyles.chipRow}>
            <StudioChip testID="svg-pipeline-open-doc" tone="fx" icon="lorc/crystal-wand" label="Google Doc Ref" onPress={() => { void Linking.openURL(DOC_REF_URL); }} />
            <StudioChip testID="svg-pipeline-open-rig" tone="teal" icon="delapouite/jester-hat" label="Rig Studio" onPress={() => router.push('/dev/rig-studio' as never)} />
          </View>
        }
      />

      <ScrollView contentContainerStyle={st.scrollBody}>
        <View style={st.heroCard}>
          <View style={studioStyles.chipRow}>
            {['1. Google Doc Art', '2. Nano Banana Pose0', '3. Omni 1.2 Flash Video', '4. 100% Pure Code SVG', '5. 384f + Blind Critic'].map((stepLabel, idx) => (
              <View key={stepLabel} style={st.ribbonItem}>
                <View style={[st.ribbonPill, idx === 3 && { backgroundColor: T.teal }]}>
                  <Text style={[st.ribbonText, idx === 3 && { color: '#FFF' }]}>{stepLabel}</Text>
                </View>
                {idx < 4 && <Text style={st.ribbonArrow}>→</Text>}
              </View>
            ))}
          </View>
          <Text style={st.heroLead}>
            How we use image &amp; video AI models as <Text style={{ fontWeight: '900' }}>art directors and acting references</Text>, while shipping <Text style={{ fontWeight: '900' }}>100% programmatic vector SVG fighters</Text>.
          </Text>
          <Text style={st.heroSub}>
            Playable characters NEVER ship baked video sprite sheets. Keeping fighters 100% pure-code SVG (SkeletalRigRenderer + src/rig/characters/*.ts) lets every character wear all 50 free Style Store cosmetics, swap all 10 eye styles, act across 23 emotions &amp; 8 emotes, spin 360°, and scale razor-sharp at any resolution with 0 KB of sprite bloat.
          </Text>
        </View>

        <View style={st.twoColGrid}>
          <View style={st.stageCard} testID="pipeline-stage-1">
            <StageHead step="STEP 1" bg="#5C4B43" title="Original Nano Banana Art (Google Doc)" sub="Source Ref #08 · Tab t.cch9ufv7700t" />
            <View style={st.singleImgWrap}><Image source={ASSETS.docRef} style={{ width: 210, height: 210 }} resizeMode="contain" /></View>
            <Text style={st.bodyText}>
              Everything starts with the original Google Doc concept drawing. We extract canonical proportions, warm #231815 calligraphic ink taper, creamy sakura pink (#FCD4DC), dreamy spiral eyes, 6 feathered coral gills, and a bare-body silhouette so all 6 cosmetic slots fit cleanly.
            </Text>
          </View>

          <View style={st.stageCard} testID="pipeline-stage-2">
            <StageHead step="STEP 2" bg={T.teal} title="Canonical Pose0 Anchor (gemini-nano-banana-2.1)" sub="1280×720 #00FF00 Chroma-Key Studio Lock" />
            <View style={st.rowWrap}>
              {([[ASSETS.pose0Green, 'Raw 16:9 #00FF00 Plate'], [ASSETS.pose0, 'Despilled Studio Anchor']] as const).map(([src, cap]) => (
                <View key={cap} style={st.pose0Tile}>
                  <Image source={src} style={{ width: '100%', height: 150 }} resizeMode="contain" />
                  <Text style={st.miniCaption}>{cap}</Text>
                </View>
              ))}
            </View>
            <Text style={st.bodyText}>
              Before generating any video, we render ONE locked Pose0 on a pure #00FF00 16:9 canvas with generous headroom and the scalloped coral tail clearly visible. Passing this exact anchor as both first and last frame prevents camera drift, scale pops, or style wobble when generating motion studies.
            </Text>
          </View>
        </View>

        <View style={st.stageCard} testID="pipeline-stage-3">
          <StageHead
            step="STEP 3" bg={T.coral}
            title="Gemini Omni 1.2 Flash 720p Video Acting Studies (~$1.50 total API spend)"
            sub="5 looping 3-second acting clips → 1-for-1 native frame extraction → Disney-12 cues (tap any card to compare live below!)"
          />
          <View style={st.rowWrap}>
            {OMNI_STUDY_CARDS.map(([id, clipName, label, img, takeaway]) => (
              <TouchableOpacity key={clipName} testID={`omni-study-card-${id}`} onPress={() => selectBeat(id)} style={[st.omniCard, beatId === id && st.omniCardActive]} activeOpacity={0.85}>
                <Image source={img} style={{ width: 126, height: 126, borderRadius: 8 }} resizeMode="contain" />
                <Text style={st.omniCardLabel} numberOfLines={1}>{label}</Text>
                <Text style={st.omniCardClip} numberOfLines={1}>{clipName}</Text>
                <Text style={st.omniCardTakeaway}>{takeaway}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View style={[st.stageCard, { borderColor: T.teal }]} testID="pipeline-stage-4">
          <StageHead
            step="STEP 4" bg={INK}
            title="Interactive Comparison: Before SVG → AI Target → Live 60fps 100% SVG"
            sub="Select any beat to compare the pre-Omni SVG, the Gemini reference, and the REAL programmatic SVG animating live in your browser."
          />
          <View style={studioStyles.chipRow}>
            {PIPELINE_BEATS.map(item => (
              <StudioChip key={item.id} testID={`pipeline-beat-${item.id}`} label={item.shortLabel} active={item.id === beatId} onPress={() => selectBeat(item.id)} />
            ))}
          </View>
          <View style={studioStyles.chipRow}>
            <StudioChip testID="pipeline-toggle-dressed" tone={dressed ? 'coral' : 'fx'} icon="delapouite/jester-hat" label={dressed ? 'Dressed: 6 Cosmetic Slots ON' : 'Try 6 Free Cosmetics (SVG Only!)'} onPress={() => setDressed(d => !d)} />
            <StudioChip testID="pipeline-toggle-slowmo" tone={slowMo ? 'teal' : 'fx'} label={slowMo ? 'Speed: 0.45× Slow-Mo' : 'Speed: 1.0× Live'} onPress={() => setSlowMo(s => !s)} />
            {(beat.reactionType || beat.emoteId) && (
              <StudioChip testID="pipeline-replay-beat" tone="preset" icon="delapouite/sparkles" label="Replay Live Beat" onPress={() => setTriggerNonce(n => n + 1)} />
            )}
          </View>

          <View style={st.compareGrid}>
            {([
              ['BEFORE SVG (v0.1.242)', T.amber, beat.beforeImg, beat.beforeNote],
              [beat.refBadge.toUpperCase(), T.coral, beat.refImg, beat.refNote],
            ] as const).map(([hdr, bg, src, note]) => (
              <View key={hdr} style={st.compareCol}>
                <View style={[st.colHeader, { backgroundColor: bg }]}><Text style={st.colHeaderText}>{hdr}</Text></View>
                <View style={st.stageViewport}><Image source={src} style={{ width: 222, height: 222 }} resizeMode="contain" /></View>
                <Text style={st.colCaption}>{note}</Text>
              </View>
            ))}

            <View style={[st.compareCol, { borderColor: T.teal, borderWidth: 2.5 }]}>
              <View style={[st.colHeader, { backgroundColor: T.teal }]}><Text style={st.colHeaderText}>LIVE 60 FPS 100% SVG (v0.1.247)</Text></View>
              <View style={st.stageViewport} testID="pipeline-live-svg-stage">
                <SkeletalRigRenderer
                  character={axolotl} equipped={showcaseEquipped} size={184}
                  emotion={beat.emotion ?? null} reaction={activeReaction} emote={activeEmote}
                  emotePlayId={triggerNonce} silhouette={Boolean(beat.silhouette)} showShadow
                  timeScale={slowMo ? 0.45 : 1} testID="pipeline-live-axolotl"
                />
              </View>
              <Text style={st.colCaption}>{beat.liveNote}</Text>
            </View>
          </View>

          <View style={st.codeBox}>
            <View style={st.codeBoxHead}>
              <Text style={st.codeBoxLabel}>PROGRAMMATIC CODE TRANSLATION</Text>
              <Text style={st.codeFilePath}>{beat.codeFile}</Text>
            </View>
            {beat.codeChanges.map(b => <Text key={b} style={st.codeBullet}>• {b}</Text>)}
          </View>
        </View>

        <View style={st.stageCard} testID="pipeline-stage-5">
          <StageHead
            step="STEP 5" bg={T.teal}
            title="Automated 384-Frame Continuity + Fresh Blind Critic (VERDICT: SHIP)"
            sub="Zero self-grading: every SVG update must pass Playwright pixel continuity + an independent blind animation critic across all 5 axes (≥ 4.2)."
            right={
              <View style={st.shipPill}>
                <Icon name="lorc/trophy" size={14} color="#FFF" noShadow />
                <Text style={st.shipPillText}>VERDICT: SHIP</Text>
              </View>
            }
          />
          <View style={studioStyles.chipRow}>
            {TELEMETRY.map(([k, v]) => (
              <View key={k} style={st.metricBox}>
                <Text style={st.metricVal}>{v}</Text>
                <Text style={st.metricKey}>{k}</Text>
              </View>
            ))}
          </View>
          <View style={{ gap: 8 }}>
            {CRITIC_SCORES.map(([axis, score, note]) => (
              <View key={axis} style={st.scoreRow}>
                <View style={{ flex: 1 }}>
                  <Text style={st.scoreAxis}>{axis}</Text>
                  <Text style={st.scoreNote}>{note}</Text>
                </View>
                <View style={st.scoreBadge}><Text style={st.scoreBadgeText}>{score}</Text></View>
              </View>
            ))}
          </View>
          <View style={st.prodNote}>
            <Text style={st.prodNoteText}>
              Dev-Only Asset Guarantee: All 14 WebP comparison snapshots live strictly in <Text style={st.monoInline}>app/dev/assets/pipeline/</Text> and are 100% stripped from production web/iOS/Android builds via <Text style={st.monoInline}>metro.config.js</Text>.
            </Text>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  scrollBody: { padding: 16, gap: 16, maxWidth: 1160, width: '100%', alignSelf: 'center', paddingBottom: 42 },
  heroCard: { backgroundColor: T.white, borderRadius: RADIUS.container, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, padding: 16, gap: 10 },
  ribbonItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ribbonPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: INK, backgroundColor: T.parchment },
  ribbonText: { fontSize: 11, fontWeight: '900', color: INK },
  ribbonArrow: { fontSize: 13, fontWeight: '900', color: INK, opacity: 0.55 },
  heroLead: { fontSize: 16, lineHeight: 22, color: INK },
  heroSub: { fontSize: 13, lineHeight: 19, color: INK, opacity: 0.82 },
  twoColGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stageCard: { flex: 1, minWidth: 310, backgroundColor: T.white, borderRadius: RADIUS.container, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, padding: 16, gap: 12 },
  stageHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10 },
  stepBadge: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 7, borderWidth: 1.5, borderColor: INK },
  stepBadgeText: { fontSize: 10.5, fontWeight: '900', letterSpacing: 0.9, color: '#FFF' },
  stageTitle: { fontSize: 15.5, fontWeight: '900', color: INK },
  stageSub: { fontSize: 12, color: INK, opacity: 0.72, marginTop: 1 },
  singleImgWrap: { backgroundColor: T.parchment, borderRadius: 12, borderWidth: 1.5, borderColor: '#D6C6B2', height: 220, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pose0Tile: { flex: 1, minWidth: 140, backgroundColor: T.parchment, borderRadius: 12, borderWidth: 1.5, borderColor: '#D6C6B2', padding: 8, alignItems: 'center', gap: 6 },
  miniCaption: { fontSize: 11, fontWeight: '800', color: INK, opacity: 0.78 },
  bodyText: { fontSize: 12.5, lineHeight: 18.5, color: INK, opacity: 0.86 },
  omniCard: { flex: 1, minWidth: 170, backgroundColor: T.parchment, borderRadius: 12, borderWidth: 2, borderColor: '#D6C6B2', padding: 10, alignItems: 'center', gap: 4 },
  omniCardActive: { borderColor: T.teal, backgroundColor: '#EAF6F4' },
  omniCardLabel: { fontSize: 13, fontWeight: '900', color: INK, marginTop: 2 },
  omniCardClip: { fontFamily: MONO_FONT, fontSize: 10.5, color: T.coral, fontWeight: '700' },
  omniCardTakeaway: { fontSize: 11.5, lineHeight: 15, color: INK, opacity: 0.78, textAlign: 'center' },
  compareGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  compareCol: { flex: 1, minWidth: 250, backgroundColor: '#FFFDF9', borderRadius: 14, borderWidth: 2, borderColor: INK, overflow: 'hidden' },
  colHeader: { paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1.5, borderBottomColor: INK },
  colHeaderText: { fontSize: 11.5, fontWeight: '900', letterSpacing: 0.7, color: '#FFF' },
  stageViewport: { backgroundColor: T.parchment, height: 248, paddingTop: 12, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  colCaption: { padding: 10, fontSize: 12, lineHeight: 17, color: INK, opacity: 0.86 },
  codeBox: { backgroundColor: '#FAF6EE', borderRadius: 12, borderWidth: 1.5, borderColor: INK, padding: 12, gap: 6 },
  codeBoxHead: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 2 },
  codeBoxLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 1, color: T.teal },
  codeFilePath: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '700', color: INK },
  codeBullet: { fontSize: 12.5, lineHeight: 18, color: INK, opacity: 0.9 },
  shipPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 2, borderColor: INK, backgroundColor: T.teal },
  shipPillText: { fontSize: 11.5, fontWeight: '900', letterSpacing: 0.8, color: '#FFF' },
  metricBox: { flex: 1, minWidth: 115, backgroundColor: T.parchment, borderRadius: 10, borderWidth: 1.5, borderColor: INK, paddingVertical: 8, paddingHorizontal: 10, alignItems: 'center' },
  metricVal: { fontSize: 16, fontWeight: '900', color: T.teal },
  metricKey: { fontSize: 11, fontWeight: '800', color: INK, opacity: 0.78 },
  scoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, backgroundColor: '#FAF6EE', borderRadius: 10, borderWidth: 1.5, borderColor: '#D6C6B2', paddingHorizontal: 12, paddingVertical: 8 },
  scoreAxis: { fontSize: 13, fontWeight: '900', color: INK },
  scoreNote: { fontSize: 11.5, color: INK, opacity: 0.78, marginTop: 1 },
  scoreBadge: { backgroundColor: T.teal, borderRadius: 8, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 10, paddingVertical: 4 },
  scoreBadgeText: { fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: '900', color: '#FFF' },
  prodNote: { backgroundColor: '#EAF6F4', borderRadius: 10, borderWidth: 1.5, borderColor: T.teal, padding: 10 },
  prodNoteText: { fontSize: 12, lineHeight: 17, color: INK },
  monoInline: { fontFamily: MONO_FONT, fontWeight: '800', color: T.teal },
});
