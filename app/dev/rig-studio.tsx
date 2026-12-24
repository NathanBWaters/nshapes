/**
 * /dev/rig-studio — Bare Roster, 6x Cosmetic Fit-Matrix, 10 Eye Styles + 23-Emotion Sheet,
 * Emote/Motion Lab, Silhouette Audit, 5-Biome Hero-vs-Alien Stage Coherence Studio,
 * and `?stage=1` headless video capture stage.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { heroSoul } from '@/heroes/acts';
import { BIOMES } from '@/adventure/data/biomes';
import StageBackdrop from '@/adventure/components/StageBackdrop';
import { StageAtmosphereOverlay } from '@/adventure/components/StageAtmosphereOverlay';
import type { BiomeId } from '@/adventure/types';
import { EnemyAvatar, type EnemyAvatarReactionEvent } from '@/components/enemies';
import { FighterAvatar, type FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import Icon from '@/components/Icon';
import { useWardrobe } from '@/context/WardrobeContext';
import {
  BIOME_LIGHTING, DIE_CUT_CARDSTOCK, STORYBOOK_INK, STORYBOOK_VETO_RULES,
} from '@/theme/storybookArtTokens';
import { COLORS, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import type { FighterAmbientMood } from '@/utils/fighterAnimations';
import {
  EMOTION_LIST, SkeletalRigRenderer, resolveRigCharacterId, validateCharacterSockets,
  type CosmeticColorSet, type CosmeticItemDef, type CosmeticSlot, type EyeStyleSelection,
  type Point2D, type RigCharacterId, type RigEmotionId, type RigReactionEvent, type RigReactionType,
  type WardrobeLoadout,
} from '@/rig';
import { EYE_STYLES, EYE_STYLES_BY_ID } from '@/rig/emotions';
import { MANNEQUIN, MOCHI_INK } from '@/rig/mannequin';
import { CHARACTERS, CHARACTERS_BY_ID } from '@/rig/characters';
import { COSMETICS_BY_ID, COSMETICS_BY_SLOT, resolveCosmeticColors } from '@/rig/cosmetics';
import { EMOTES, EMOTES_BY_ID } from '@/rig/emotes';
import { RIG_EMOTION_IDS } from '@/rig/types';
import { createEmptyLoadout } from '@/rig/wardrobeStore';
import {
  STUDIO_THEME as T, StudioChip, StudioHeader, StudioPanel,
  firstParam, parseBoolParam, parseFloatParam, studioStyles,
} from '@/dev/studioUi';

type RigStudioTab = 'bare_roster' | 'fit_matrix' | 'emotions' | 'emotes_silhouette' | 'stage_coherence';
type CoherenceLookMode = 'bare' | 'dressed' | 'battered';
type CoherenceFacing = 'right' | 'front';
type CoherenceCadence = 'storybook' | 'smooth';
type EquippedMap = Partial<Record<CosmeticSlot, CosmeticItemDef | null>>;
type ColorMap = Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>>;

interface CoherenceBiomeMatchup {
  readonly biomeId: BiomeId;
  readonly worldLabel: string;
  readonly enemyName: string;
  readonly enemySlug: string;
  readonly enemyRole: string;
  readonly tier: 1 | 2 | 3 | 4;
  readonly isBoss: boolean;
}

const COHERENCE_BIOME_MATCHUPS: readonly CoherenceBiomeMatchup[] = [
  { biomeId: 'meadow', worldLabel: 'World 1', enemyName: 'Gloop-Hop', enemySlug: 'gloop-hop', enemyRole: '1-3 · Bloop-Cadet', tier: 1, isBoss: false },
  { biomeId: 'woods', worldLabel: 'World 2', enemyName: 'Dr. Web-Plunger', enemySlug: 'dr-web-plunger', enemyRole: '2-10 · Woods Boss', tier: 2, isBoss: true },
  { biomeId: 'canyon', worldLabel: 'World 3', enemyName: 'DJ Ram-Toaster', enemySlug: 'dj-ram-toaster', enemyRole: '3-10 · Ship Boss', tier: 3, isBoss: true },
  { biomeId: 'peaks', worldLabel: 'World 4', enemyName: 'Cryo-Cortex', enemySlug: 'cryo-cortex', enemyRole: '4-8 · Cryo Titan', tier: 4, isBoss: false },
  { biomeId: 'summit', worldLabel: 'World 5', enemyName: 'Nebula Tri-Hydra', enemySlug: 'nebula-tri-hydra', enemyRole: '5-5B · Finale Overlord', tier: 4, isBoss: true },
] as const;

const COHERENCE_REACTIONS: readonly [RigReactionType, string][] = [
  ['throw', 'Throw Attack'],
  ['pain', 'Pain Hurt'],
  ['perfect_parry', 'Perfect Parry'],
  ['ecstatic', 'Ecstatic Cheer'],
] as const;

const EMPTY_COHERENCE_LOADOUT: WardrobeLoadout = createEmptyLoadout();

const INK = MOCHI_INK;
const SCRUB_STOPS = [0, 0.25, 0.5, 0.75, 1] as const;
const VALID_MOODS: readonly FighterAmbientMood[] = ['idle', 'anticipation', 'urgent', 'streak', 'victory', 'defeat', 'sleepy', 'curious'];
const STUDIO_REACTIONS: readonly [RigReactionType, string][] = [
  ['throw', 'Throw'], ['parry', 'Parry'], ['perfect_parry', 'Perfect Parry'], ['mistake', 'Mistake Oops'],
  ['pain', 'Pain Hit'], ['joy', 'Joy Hop'], ['ecstatic', 'Ecstatic'], ['block', 'Shield Block'],
  ['pet', 'Pet Blush'], ['dizzy_joy', '5x Zoomies'], ['heal', 'Heal Bliss'], ['powerup', 'Power-Up'],
];
const EXTRA_REACTIONS = new Set(['entrance', 'relief', 'hint', 'confident', 'cool', 'silly']);

const SLOTS: readonly { slot: CosmeticSlot; title: string; items: readonly CosmeticItemDef[] }[] = [
  { slot: 'hat', title: 'HATS', items: COSMETICS_BY_SLOT.hat ?? [] },
  { slot: 'eyewear', title: 'EYEWEAR', items: COSMETICS_BY_SLOT.eyewear ?? [] },
  { slot: 'neck', title: 'NECKWEAR — BANDANAS, SCARVES & COLLARS', items: COSMETICS_BY_SLOT.neck ?? [] },
  { slot: 'outfit', title: 'OUTFITS', items: COSMETICS_BY_SLOT.outfit ?? [] },
  { slot: 'cape', title: 'CAPES & BACK BLING', items: COSMETICS_BY_SLOT.cape ?? [] },
  { slot: 'prop', title: 'HANDHELD PROPS', items: COSMETICS_BY_SLOT.prop ?? [] },
];

const findByKw = (slot: CosmeticSlot, keywords: readonly string[]): CosmeticItemDef | null => {
  const items = COSMETICS_BY_SLOT[slot] ?? [];
  for (const kw of keywords) {
    const q = kw.toLowerCase();
    const hit = items.find(i => i.id.toLowerCase().includes(q)) ?? items.find(i => i.name.toLowerCase().includes(q));
    if (hit) return hit;
  }
  return null;
};

const findSwatch = (item: CosmeticItemDef | null, keywords?: readonly string[]): CosmeticColorSet | undefined => {
  if (!item?.swatches?.length || !keywords?.length) return undefined;
  for (const kw of keywords) {
    const q = kw.toLowerCase();
    const m = item.swatches.find(s => s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q));
    if (m) return resolveCosmeticColors(item, m.id);
  }
  return undefined;
};

type DocLookSpec = { label: string; pieces: readonly [CosmeticSlot, readonly string[], (readonly string[])?][] };
const DOC_LOOK_SPECS: Partial<Record<RigCharacterId, DocLookSpec>> = {
  sly_fox: { label: 'Doc #01 · Star Bandana', pieces: [['neck', ['star_bandana', 'bandana'], ['brown', 'espresso', 'cocoa', 'leather']]] },
  orange_tabby: { label: 'Doc #05 · Red Bell Collar', pieces: [['neck', ['bell_collar', 'collar']]] },
  panda: { label: 'Doc #07 · Explorer Kit', pieces: [['hat', ['explorer_cap', 'explorer']], ['outfit', ['explorer_vest', 'explorer']], ['neck', ['explorer_neckerchief', 'neckerchief']]] },
  emperor_penguin: { label: 'Doc #14 · Propeller Beanie', pieces: [['hat', ['propeller_beanie', 'propeller']]] },
  corgi: { label: 'Doc #09 · Slate Bandana', pieces: [['neck', ['star_bandana', 'bandana'], ['slate', 'blue', 'denim', 'sky']]] },
  cairn_turtle: { label: 'Wave 2 · Sprout & Muffler', pieces: [['hat', ['sprout_leaf', 'sprout']], ['neck', ['chunky_knit_muffler', 'muffler'], ['sage']]] },
  ember_tiger: { label: 'Doc Tiger · Cozy Scarf', pieces: [['neck', ['striped_fringe_scarf', 'scarf'], ['cocoa', 'brown', 'amber', 'cranberry']]] },
  plump_pig: { label: 'Doc Pig · Red Bandana', pieces: [['neck', ['star_bandana', 'bandana'], ['terracotta_red', 'red', 'crimson']]] },
  bandit_raccoon: { label: 'Wave 2 · Bandit Fedora', pieces: [['hat', ['tiny_green_fedora', 'fedora'], ['detective_umber', 'umber']], ['neck', ['star_bandana', 'bandana'], ['terracotta_red', 'red']]] },
  crafty_platypus: { label: 'Doc Platypus · Green Fedora', pieces: [['hat', ['tiny_green_fedora', 'fedora']]] },
  chill_capybara: { label: 'Doc Capybara · Zen Crown', pieces: [['hat', ['sprout_leaf', 'sprout', 'golden_halo']]] },
  sleepy_sloth: { label: 'Doc Sloth · Sleepy Nightcap', pieces: [['hat', ['sleepy_nightcap', 'nightcap', 'ribbed_knit_beanie']]] },
  march_hare: { label: 'Wave 2 · Conductor Bowtie', pieces: [['hat', ['ribbed_knit_beanie', 'beanie']], ['neck', ['dapper_bowtie', 'bowtie'], ['mustard_dandy', 'mustard']]] },
  monkey: { label: 'Canopy · Third-Card Crown', pieces: [['hat', ['royal_crown', 'crown'], ['sovereign_gold', 'gold']], ['neck', ['striped_fringe_scarf', 'star_bandana'], ['honey_ochre', 'amber', 'terracotta_red']]] },
};

function buildDocReferenceLook(charId: RigCharacterId): { equipped: EquippedMap; colorOverrides: ColorMap; label: string } {
  const spec = DOC_LOOK_SPECS[charId];
  if (!spec) return { equipped: {}, colorOverrides: {}, label: 'Doc #08 · Bare Plush' };
  const equipped: EquippedMap = {};
  const colorOverrides: ColorMap = {};
  for (const [slot, itemKw, swatchKw] of spec.pieces) {
    const item = findByKw(slot, itemKw);
    equipped[slot] = item;
    const sw = findSwatch(item, swatchKw);
    if (sw) colorOverrides[slot] = sw;
  }
  return { equipped, colorOverrides, label: spec.label };
}

function buildShowcaseWardrobeLoadout(charId: RigCharacterId): { loadout: WardrobeLoadout; label: string } {
  const loadout = createEmptyLoadout();
  const swatches: Partial<Record<CosmeticSlot, string>> = {};
  const spec = DOC_LOOK_SPECS[charId];
  if (spec) {
    for (const [slot, itemKw, swatchKw] of spec.pieces) {
      const item = findByKw(slot, itemKw);
      if (!item) continue;
      loadout[slot] = item.id;
      if (item.swatches?.length && swatchKw?.length) {
        for (const kw of swatchKw) {
          const q = kw.toLowerCase();
          const sw = item.swatches.find(s => s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q));
          if (sw) { swatches[slot] = sw.id; break; }
        }
      }
    }
    loadout.swatches = swatches;
    return { loadout, label: spec.label };
  }
  const sprout = findByKw('hat', ['sprout_leaf', 'sprout']);
  const bandana = findByKw('neck', ['star_bandana', 'bandana']);
  if (sprout) loadout.hat = sprout.id;
  if (bandana) loadout.neck = bandana.id;
  loadout.swatches = swatches;
  return { loadout, label: 'Showcase · Sprout & Bandana' };
}

const buildDressedProofKit = (): EquippedMap => ({
  hat: findByKw('hat', ['propeller_beanie', 'propeller']) ?? COSMETICS_BY_SLOT.hat?.[0] ?? null,
  eyewear: findByKw('eyewear', ['cool_shades', 'shades']) ?? COSMETICS_BY_SLOT.eyewear?.[0] ?? null,
  neck: findByKw('neck', ['explorer_neckerchief', 'star_bandana']) ?? COSMETICS_BY_SLOT.neck?.[0] ?? null,
  outfit: findByKw('outfit', ['explorer_vest', 'explorer']) ?? COSMETICS_BY_SLOT.outfit?.[0] ?? null,
  cape: findByKw('cape', ['hero_cape', 'cape']) ?? COSMETICS_BY_SLOT.cape?.[0] ?? null,
  prop: findByKw('prop', ['foam_finger', 'foam']) ?? COSMETICS_BY_SLOT.prop?.[0] ?? null,
});

const firstItemIds = (): Record<CosmeticSlot, string | null> => ({
  hat: COSMETICS_BY_SLOT.hat?.[0]?.id ?? null,
  eyewear: COSMETICS_BY_SLOT.eyewear?.[0]?.id ?? null,
  neck: COSMETICS_BY_SLOT.neck?.[0]?.id ?? null,
  outfit: COSMETICS_BY_SLOT.outfit?.[0]?.id ?? null,
  cape: COSMETICS_BY_SLOT.cape?.[0]?.id ?? null,
  prop: COSMETICS_BY_SLOT.prop?.[0]?.id ?? null,
});

type RigStudioParams = Record<
  'tab' | 'stage' | 'char' | 'mode' | 'clip' | 'bare' | 'outfit' | 'look' | 'facing' | 'cadence' | 'live' |
  'silhouette' | 'closeup' | 'speed' | 'size' | 'shadow' | 'mood' | 'gazeX' | 'gazeY' | 'autostart' | 'label' |
  'controls' | 'bg' | 'hat' | 'eyewear' | 'neck' | 'vest' | 'cape' | 'prop' | 'eyeStyle',
  string | string[] | undefined
>;

const isValidReaction = (raw?: string): raw is RigReactionType =>
  Boolean(raw && (STUDIO_REACTIONS.some(([t]) => t === raw) || EXTRA_REACTIONS.has(raw)));

const RigStudioCaptureStage: React.FC<{ params: RigStudioParams }> = ({ params }) => {
  const charId = resolveRigCharacterId(firstParam(params.char)) ?? 'orange_tabby';
  const character = CHARACTERS_BY_ID[charId] ?? CHARACTERS[0];
  const rawMode = (firstParam(params.mode) ?? 'idle').toLowerCase();
  const initialMode = rawMode === 'emote' || rawMode === 'reaction' || rawMode === 'emotion' ? rawMode : 'idle';
  const clipParam = firstParam(params.clip);
  const closeup: 'full' | 'face' = firstParam(params.closeup) === 'face' ? 'face' : 'full';
  const outfitParam = firstParam(params.outfit)?.toLowerCase();
  const initialSilhouette = parseBoolParam(firstParam(params.silhouette), false);
  const rigSize = Math.round(parseFloatParam(firstParam(params.size), closeup === 'face' ? 250 : 260, 80, 420));
  const boxSize = Math.max(rigSize + 120, 380);
  const showShadow = parseBoolParam(firstParam(params.shadow), closeup === 'full' && !initialSilhouette);
  const rawMood = firstParam(params.mood);
  const mood: FighterAmbientMood = rawMood && (VALID_MOODS as readonly string[]).includes(rawMood) ? (rawMood as FighterAmbientMood) : 'idle';
  const autostart = parseBoolParam(firstParam(params.autostart), true);
  const showLabel = parseBoolParam(firstParam(params.label), false);
  const showControls = parseBoolParam(firstParam(params.controls), true);
  const rawBg = firstParam(params.bg);
  const bgColor = rawBg ? (rawBg.startsWith('#') ? rawBg : `#${rawBg}`) : T.parchment;
  const eyeStyleParam = (firstParam(params.eyeStyle) as EyeStyleSelection | undefined) ?? 'default';

  const gazeOffset = useMemo<Point2D | undefined>(() => {
    const gx = firstParam(params.gazeX);
    const gy = firstParam(params.gazeY);
    return gx === undefined && gy === undefined ? undefined : { x: parseFloatParam(gx, 0, -1, 1), y: parseFloatParam(gy, 0, -1, 1) };
  }, [params.gazeX, params.gazeY]);

  const [mode, setMode] = useState<'idle' | 'emote' | 'reaction' | 'emotion'>(initialMode);
  const [bare, setBare] = useState(() => parseBoolParam(firstParam(params.bare), true));
  const [silhouette, setSilhouette] = useState(initialSilhouette);
  const [speed, setSpeed] = useState(() => parseFloatParam(firstParam(params.speed), 1, 0.1, 2));
  const [emotePlayId, setEmotePlayId] = useState(1);
  const [reaction, setReaction] = useState<RigReactionEvent | null>(null);
  const reactionSeqRef = useRef(0);

  const activeEmote = useMemo(() => (mode !== 'emote' ? null : (clipParam && (EMOTES_BY_ID[clipParam] ?? heroSoul(character.id).acts.find(a => a.id === clipParam))) || EMOTES[0] || null), [mode, clipParam, character.id]);
  const reactionType: RigReactionType = isValidReaction(clipParam) ? clipParam : 'throw';
  const explicitEmotion: RigEmotionId | null =
    mode !== 'emotion' ? null : clipParam && (RIG_EMOTION_IDS as readonly string[]).includes(clipParam) ? (clipParam as RigEmotionId) : 'ecstatic_joy';

  useEffect(() => {
    if (mode !== 'reaction' || !autostart) return;
    const t = setTimeout(() => setReaction({ type: reactionType, id: ++reactionSeqRef.current }), 150);
    return () => clearTimeout(t);
  }, [mode, autostart, reactionType]);

  const { equipped, colorOverrides } = useMemo(() => {
    let baseEq: EquippedMap = {};
    let baseCol: ColorMap = {};
    const resolved = outfitParam ?? (bare ? 'bare' : 'proof');
    if (resolved === 'doc') {
      const doc = buildDocReferenceLook(character.id);
      baseEq = { ...doc.equipped };
      baseCol = { ...doc.colorOverrides };
    } else if (resolved === 'proof') {
      baseEq = buildDressedProofKit();
    } else if (resolved === 'full') {
      for (const s of SLOTS) baseEq[s.slot] = s.items[0] ?? null;
    }
    const overrides: readonly [CosmeticSlot, string | undefined][] = [
      ['hat', firstParam(params.hat)], ['eyewear', firstParam(params.eyewear)], ['neck', firstParam(params.neck)],
      ['outfit', firstParam(params.vest)], ['cape', firstParam(params.cape)], ['prop', firstParam(params.prop)],
    ];
    for (const [slot, val] of overrides) {
      if (val === undefined) continue;
      if (val === 'none' || val === '') baseEq[slot] = null;
      else if (COSMETICS_BY_ID[val]) baseEq[slot] = COSMETICS_BY_ID[val];
    }
    return { equipped: baseEq, colorOverrides: baseCol };
  }, [outfitParam, bare, character.id, params.hat, params.eyewear, params.neck, params.vest, params.cape, params.prop]);

  const handleTrigger = () => {
    if (mode === 'emote') { setEmotePlayId(n => n + 1); return; }
    if (mode !== 'reaction') setMode('reaction');
    setReaction({ type: reactionType, id: ++reactionSeqRef.current });
  };

  return (
    <View testID="rig-studio-capture-stage" style={[st.captureRoot, { backgroundColor: bgColor }]}>
      <View testID="rig-studio-stage-box" style={[st.captureStageBox, { width: boxSize, height: boxSize, backgroundColor: bgColor }]}>
        {showLabel && (
          <View style={st.captureLabelPill} pointerEvents="none">
            <Text style={st.captureLabelText}>{character.name} · {mode}{clipParam ? `:${clipParam}` : ''} · {speed}x</Text>
          </View>
        )}
        <SkeletalRigRenderer
          character={character} equipped={equipped} colorOverrides={colorOverrides} eyeStyle={eyeStyleParam}
          size={rigSize} emotion={explicitEmotion} mood={mood} reaction={mode === 'reaction' ? reaction : null}
          emote={activeEmote} emotePlayId={emotePlayId} timeScale={speed} animate closeup={closeup}
          silhouette={silhouette} showShadow={showShadow} gazeOffset={gazeOffset} testID="rig-studio-stage-rig"
        />
      </View>
      {showControls && (
        <View style={st.captureControlBar}>
          <StudioChip testID="rig-studio-stage-trigger" tone="preset" label="Trigger" onPress={handleTrigger} />
          <StudioChip testID="rig-studio-stage-idle" label="Idle" active={mode === 'idle'} onPress={() => { setMode('idle'); setReaction(null); }} />
          <StudioChip testID="rig-studio-stage-speed" label={`${speed}x`} active={speed < 0.5} onPress={() => setSpeed(s => (s < 0.5 ? 1 : 0.25))} />
          <StudioChip testID="rig-studio-stage-cycle-bare" label={bare ? 'Bare' : 'Dressed'} active={!bare} onPress={() => setBare(b => !b)} />
          <StudioChip testID="rig-studio-stage-cycle-sil" label={silhouette ? 'Silhouette' : 'Color'} active={silhouette} onPress={() => setSilhouette(s => !s)} />
        </View>
      )}
    </View>
  );
};

interface InitialCoherenceParams {
  charId: RigCharacterId;
  look: CoherenceLookMode;
  facing: CoherenceFacing;
  cadence: CoherenceCadence;
  live: boolean;
}

export default function DevRigStudioPage() {
  const params = useLocalSearchParams() as unknown as RigStudioParams;
  if (parseBoolParam(firstParam(params.stage), false)) return <RigStudioCaptureStage params={params} />;
  const rawTab = firstParam(params.tab);
  const initialTab: RigStudioTab =
    rawTab === 'bare_roster' || rawTab === 'fit_matrix' || rawTab === 'emotions' || rawTab === 'emotes_silhouette' || rawTab === 'stage_coherence'
      ? rawTab
      : 'fit_matrix';
  const rawLook = (firstParam(params.look) ?? firstParam(params.outfit) ?? '').toLowerCase();
  const initialLook: CoherenceLookMode = rawLook === 'dressed' || rawLook === 'doc' ? 'dressed' : rawLook === 'battered' ? 'battered' : 'bare';
  const rawFacing = (firstParam(params.facing) ?? '').toLowerCase();
  const rawCadence = (firstParam(params.cadence) ?? '').toLowerCase();
  const initialCoherence: InitialCoherenceParams = {
    charId: resolveRigCharacterId(firstParam(params.char)) ?? 'orange_tabby',
    look: initialLook,
    facing: rawFacing === 'front' ? 'front' : 'right',
    cadence: rawCadence === 'smooth' ? 'smooth' : 'storybook',
    live: parseBoolParam(firstParam(params.live), true),
  };
  return <DevRigStudioWorkbench initialTab={initialTab} initialCoherence={initialCoherence} />;
}

const DevRigStudioWorkbench: React.FC<{ initialTab: RigStudioTab; initialCoherence: InitialCoherenceParams }> = ({ initialTab, initialCoherence }) => {
  const { openStyleStore } = useWardrobe();
  const [tab, setTab] = useState<RigStudioTab>(initialTab);
  const [rosterMode, setRosterMode] = useState<'bare' | 'doc'>('bare');
  const [showHeadGuides, setShowHeadGuides] = useState(true);
  const [animateBareRoster, setAnimateBareRoster] = useState(false);
  const [slotIds, setSlotIds] = useState<Record<CosmeticSlot, string | null>>(firstItemIds);
  const [closeup, setCloseup] = useState<'full' | 'face'>('full');
  const [animateMatrix, setAnimateMatrix] = useState(false);
  const [emotionCharId, setEmotionCharId] = useState<RigCharacterId>('orange_tabby');
  const [emotionWearCombo, setEmotionWearCombo] = useState(false);
  const [emoteId, setEmoteId] = useState<string>(EMOTES[0]?.id ?? '');
  const [emoteScrub, setEmoteScrub] = useState<number | null>(0.35);
  const [emotePlayId, setEmotePlayId] = useState(1);
  const [emoteOutfitMode, setEmoteOutfitMode] = useState<'full' | 'doc' | 'bare'>('full');
  const [motionCharScope, setMotionCharScope] = useState<RigCharacterId | 'all'>('all');
  const [motionOutfitMode, setMotionOutfitMode] = useState<'bare' | 'doc' | 'full'>('bare');
  const [motionReaction, setMotionReaction] = useState<RigReactionEvent | null>(null);
  const [motionTimeScale, setMotionTimeScale] = useState(1);
  const motionReactionSeqRef = useRef(0);
  const [silhouetteDressed, setSilhouetteDressed] = useState(false);
  const [coherenceCharId, setCoherenceCharId] = useState<RigCharacterId>(initialCoherence.charId);
  const [coherenceLook, setCoherenceLook] = useState<CoherenceLookMode>(initialCoherence.look);
  const [coherenceFacing, setCoherenceFacing] = useState<CoherenceFacing>(initialCoherence.facing);
  const [coherenceCadence, setCoherenceCadence] = useState<CoherenceCadence>(initialCoherence.cadence);
  const [coherenceLive, setCoherenceLive] = useState<boolean>(initialCoherence.live);
  const [coherenceHeroReaction, setCoherenceHeroReaction] = useState<FighterAvatarReactionEvent | null>(null);
  const [coherenceEnemyReaction, setCoherenceEnemyReaction] = useState<EnemyAvatarReactionEvent | null>(null);
  const coherenceReactionSeqRef = useRef(0);

  const triggerReaction = (type: RigReactionType | null) =>
    setMotionReaction(type ? { type, id: ++motionReactionSeqRef.current } : null);

  const triggerCoherenceReaction = (type: RigReactionType | null) => {
    if (!type) {
      setCoherenceHeroReaction(null);
      setCoherenceEnemyReaction(null);
      return;
    }
    const id = ++coherenceReactionSeqRef.current;
    setCoherenceHeroReaction({ type, id });
    if (type === 'throw' || type === 'perfect_parry') {
      setCoherenceEnemyReaction({ type: 'pain', id, damage: type === 'perfect_parry' ? 120 : 48, hitTier: type === 'perfect_parry' ? 2 : 1 });
    } else if (type === 'pain') {
      setCoherenceEnemyReaction({ type: 'attack', id });
    } else if (type === 'ecstatic') {
      setCoherenceEnemyReaction({ type: 'taunt', id });
    } else {
      setCoherenceEnemyReaction(null);
    }
  };

  const equippedCombo = useMemo<EquippedMap>(
    () => Object.fromEntries(SLOTS.map(({ slot }) => [slot, slotIds[slot] ? COSMETICS_BY_ID[slotIds[slot]!] ?? null : null])),
    [slotIds],
  );

  const alignmentStats = useMemo(() => {
    let maxCrownDelta = 0, maxEyeYDelta = 0, maxCenterXDelta = 0, allValid = true;
    for (const c of CHARACTERS) {
      if (!validateCharacterSockets(c).valid) allValid = false;
      maxCrownDelta = Math.max(maxCrownDelta, Math.abs(c.sockets.hat.y - MANNEQUIN.headCanonical.crownY));
      maxEyeYDelta = Math.max(maxEyeYDelta, Math.abs(c.sockets.eyes.y - MANNEQUIN.defaultSockets.eyes.y));
      maxCenterXDelta = Math.max(maxCenterXDelta, Math.abs(c.sockets.eyes.x - MANNEQUIN.headCanonical.centerX), Math.abs(c.sockets.hat.x - MANNEQUIN.headCanonical.centerX));
    }
    const r = (n: number) => Math.round(n * 10) / 10;
    return { allValid, maxCrownDelta: r(maxCrownDelta), maxEyeYDelta: r(maxEyeYDelta), maxCenterXDelta: r(maxCenterXDelta) };
  }, []);

  const activeEmote = useMemo(() => EMOTES.find(e => e.id === emoteId) ?? EMOTES[0] ?? null, [emoteId]);
  const emotionChar = CHARACTERS_BY_ID[emotionCharId] ?? CHARACTERS[0];
  const emotionEquipped = useMemo<EquippedMap>(
    () => emotionWearCombo ? { hat: COSMETICS_BY_SLOT.hat?.[0] ?? null, eyewear: COSMETICS_BY_SLOT.eyewear?.[0] ?? null, neck: COSMETICS_BY_SLOT.neck?.[0] ?? null } : {},
    [emotionWearCombo],
  );

  const applyPreset = (preset: 'full' | 'hat_shades' | 'neck_outfit' | 'shades' | 'bare') => {
    const empty: Record<CosmeticSlot, string | null> = { hat: null, eyewear: null, neck: null, outfit: null, cape: null, prop: null };
    if (preset === 'full') return setSlotIds(firstItemIds());
    if (preset === 'hat_shades') return setSlotIds({ ...empty, hat: COSMETICS_BY_SLOT.hat?.[0]?.id ?? null, eyewear: COSMETICS_BY_SLOT.eyewear?.[0]?.id ?? null });
    if (preset === 'shades') return setSlotIds({ ...empty, eyewear: COSMETICS_BY_SLOT.eyewear?.[0]?.id ?? null });
    if (preset === 'neck_outfit') {
      return setSlotIds({
        ...empty,
        outfit: (findByKw('outfit', ['explorer_vest', 'explorer']) ?? COSMETICS_BY_SLOT.outfit?.[0])?.id ?? null,
        neck: (findByKw('neck', ['explorer_neckerchief', 'star_bandana']) ?? COSMETICS_BY_SLOT.neck?.[0])?.id ?? null,
      });
    }
    setSlotIds(empty);
  };

  const resolveOutfit = (charId: RigCharacterId, mode: 'full' | 'doc' | 'bare') => {
    if (mode === 'full') return { equipped: equippedCombo, colorOverrides: undefined };
    if (mode === 'doc') return buildDocReferenceLook(charId);
    return { equipped: undefined, colorOverrides: undefined };
  };

  const tabs: readonly { id: RigStudioTab; label: string }[] = [
    { id: 'bare_roster', label: `1. Bare Roster (${CHARACTERS.length})` },
    { id: 'fit_matrix', label: `2. ${CHARACTERS.length}x Fit Matrix` },
    { id: 'emotions', label: `3. Eyes (${EYE_STYLES.length}) & Emotions (${EMOTION_LIST.length})` },
    { id: 'emotes_silhouette', label: '4. Motion, Emotes & Silhouettes' },
    { id: 'stage_coherence', label: '5. Stage Coherence (5 Biomes)' },
  ];

  const coherenceChar = CHARACTERS_BY_ID[coherenceCharId] ?? CHARACTERS[0];
  const coherenceShowcase = useMemo(() => buildShowcaseWardrobeLoadout(coherenceChar.id), [coherenceChar.id]);
  const coherenceLoadout: WardrobeLoadout = coherenceLook === 'dressed' ? coherenceShowcase.loadout : EMPTY_COHERENCE_LOADOUT;
  const coherenceHealth = coherenceLook === 'battered' ? 1 : 5;
  const coherenceMood: FighterAmbientMood = coherenceLook === 'battered' ? 'urgent' : 'idle';
  const biomeById = useMemo(() => Object.fromEntries(BIOMES.map(b => [b.id, b])), []);

  return (
    <View style={studioStyles.root} testID="rig-studio">
      <StudioHeader
        eyebrow="TRIOEVO · /DEV/RIG-STUDIO"
        title="MOCHI RIG, EYES & FIT-MATRIX STUDIO"
        onBack={() => router.push('/dev' as never)}
        backTestID="rig-studio-back"
        backLabel="Back to Dev Hub"
        right={
          <View style={studioStyles.chipRow}>
            <TouchableOpacity testID="rig-studio-open-pipeline" onPress={() => router.push('/dev/svg-pipeline' as never)} style={st.storeBtn}>
              <Icon name="caro-asercion/axolotl" size={15} color={INK} noShadow />
              <Text style={st.storeBtnText}>SVG Pipeline</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="rig-studio-open-store" onPress={() => openStyleStore('orange_tabby')} style={st.storeBtn}>
              <Icon name="delapouite/jester-hat" size={15} color={INK} noShadow />
              <Text style={st.storeBtnText}>Style Store</Text>
            </TouchableOpacity>
          </View>
        }
      />

      <View style={st.tabRow}>
        {tabs.map(t => (
          <TouchableOpacity key={t.id} testID={`rig-studio-tab-${t.id}`} onPress={() => setTab(t.id)} style={[st.tabBtn, tab === t.id && st.tabBtnActive]}>
            <Text style={[st.tabBtnText, tab === t.id && st.tabBtnTextActive]} numberOfLines={1}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <ScrollView contentContainerStyle={st.scrollBody}>
        {tab === 'bare_roster' && (
          <>
            <StudioPanel title="UNIFIED FRONT-FACING MOCHI ROSTER · HEAD ALIGNMENT & DOC LIKENESS">
              <View style={studioStyles.chipRow}>
                <StudioChip tone="preset" testID="rig-studio-roster-mode-bare" label={`Bare (Natural ${CHARACTERS.length})`} active={rosterMode === 'bare'} onPress={() => setRosterMode('bare')} />
                <StudioChip tone="preset" testID="rig-studio-roster-mode-doc" label="Showcase Looks" active={rosterMode === 'doc'} onPress={() => setRosterMode('doc')} />
                <StudioChip testID="rig-studio-toggle-guides" label={showHeadGuides ? 'Alignment Guides ON' : 'Alignment Guides OFF'} active={showHeadGuides} onPress={() => setShowHeadGuides(v => !v)} />
                <StudioChip testID="rig-studio-bare-live-toggle" label={animateBareRoster ? 'Live Idle ON' : 'Static (Crisp Audit)'} active={animateBareRoster} onPress={() => setAnimateBareRoster(v => !v)} />
                <View style={[st.socketPill, alignmentStats.allValid ? st.socketPillOk : st.socketPillErr]}>
                  <Text style={st.socketPillText}>
                    {alignmentStats.allValid ? `ALL ${CHARACTERS.length} ALIGNED` : 'SOCKET ERR'} · Δcrown {alignmentStats.maxCrownDelta}u · ΔeyeY {alignmentStats.maxEyeYDelta}u · Δcx {alignmentStats.maxCenterXDelta}u
                  </Text>
                </View>
              </View>
            </StudioPanel>

            <View style={st.grid} testID="rig-studio-bare-roster">
              {CHARACTERS.map(char => {
                const check = validateCharacterSockets(char);
                const docLook = buildDocReferenceLook(char.id);
                const sigEye = EYE_STYLES_BY_ID[char.defaultEyeStyle]?.name ?? char.defaultEyeStyle;
                return (
                  <View key={char.id} testID={`rig-studio-bare-${char.id}`} style={st.charCard}>
                    <View style={[st.stage, { width: 142, height: 148 }]}>
                      <View style={st.bareRigFrame}>
                        <SkeletalRigRenderer
                          character={char} equipped={rosterMode === 'doc' ? docLook.equipped : undefined}
                          colorOverrides={rosterMode === 'doc' ? docLook.colorOverrides : undefined}
                          eyeStyle="default" size={132} animate={animateBareRoster}
                          blinkStageOverride={animateBareRoster ? undefined : 0} showShadow testID={`rig-studio-bare-rig-${char.id}`}
                        />
                        {showHeadGuides && (
                          <View style={st.guideOverlay} pointerEvents="none">
                            <View style={[st.guideLine, { borderTopColor: '#D97706', top: `${MANNEQUIN.headCanonical.crownY}%` }]} />
                            <View style={[st.guideLine, { borderTopColor: '#0D9488', top: `${MANNEQUIN.defaultSockets.eyes.y}%` }]} />
                            <View style={[st.guideLine, { borderTopColor: '#DC2626', top: `${MANNEQUIN.neckReference.y}%` }]} />
                          </View>
                        )}
                      </View>
                    </View>
                    <Text style={st.charName}>{char.name}</Text>
                    <Text style={st.socketLine}>{rosterMode === 'doc' ? docLook.label : `Eyes: ${sigEye}`}</Text>
                    <Text style={st.socketLine}>crown({char.sockets.hat.x},{char.sockets.hat.y}) · eyeY({char.sockets.eyes.y}) · neck({char.sockets.neck.y})</Text>
                    <View style={[st.socketPill, check.valid ? st.socketPillOk : st.socketPillErr]}>
                      <Text style={st.socketPillText}>{check.valid ? `OK · w:${char.sockets.hat.bandWidth} · ${char.sockets.hat.earMode}` : `ERR (${check.errors.length})`}</Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}

        {tab === 'fit_matrix' && (
          <>
            <StudioPanel title="6-SLOT FIT-MATRIX PRESETS & CONTROLS">
              <View style={studioStyles.chipRow}>
                {([
                  ['full', 'Full 6-Slot', 'full'], ['hat_shades', 'Hat + Shades', 'hat-shades'],
                  ['neck_outfit', 'Neck + Vest', 'neck-outfit'], ['shades', 'Shades Only', 'shades'], ['bare', 'Bare', 'bare'],
                ] as const).map(([key, label, tid]) => (
                  <StudioChip key={key} tone="preset" testID={`rig-studio-preset-${tid}`} label={label} onPress={() => applyPreset(key)} />
                ))}
                <StudioChip testID="rig-studio-toggle-closeup" label={`View: ${closeup === 'face' ? 'Face Crop' : 'Full Body'}`} active={closeup === 'face'} onPress={() => setCloseup(c => (c === 'full' ? 'face' : 'full'))} />
                <StudioChip testID="rig-studio-toggle-animate" label={animateMatrix ? 'Live Motion ON' : 'Static (Crisp Audit)'} active={animateMatrix} onPress={() => setAnimateMatrix(a => !a)} />
              </View>
            </StudioPanel>

            <View style={st.grid} testID="rig-studio-fit-matrix">
              {CHARACTERS.map(char => {
                const check = validateCharacterSockets(char);
                return (
                  <View key={char.id} testID={`rig-studio-fit-${char.id}`} style={st.charCard}>
                    <View style={st.stage}>
                      <SkeletalRigRenderer character={char} equipped={equippedCombo} size={124} animate={animateMatrix} closeup={closeup} showShadow={closeup === 'full'} testID={`rig-studio-rig-${char.id}`} />
                    </View>
                    <Text style={st.charName}>{char.name}</Text>
                    <Text style={st.socketLine}>eyes({char.sockets.eyes.eyeSpan}) · neck({char.sockets.neck.width}) · hatW({char.sockets.hat.bandWidth})</Text>
                    <View style={[st.socketPill, check.valid ? st.socketPillOk : st.socketPillErr]}>
                      <Text style={st.socketPillText}>{check.valid ? `OK · ear:${char.sockets.hat.earMode}` : `ERR (${check.errors.length})`}</Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {SLOTS.map(({ slot, title, items }) => (
              <StudioPanel key={slot} title={`${title} (${items.length})`}>
                <View style={studioStyles.chipRow}>
                  <StudioChip testID={`rig-studio-pick-${slot}-none`} label="None" active={slotIds[slot] === null} onPress={() => setSlotIds(p => ({ ...p, [slot]: null }))} />
                  {items.map(item => (
                    <StudioChip key={item.id} testID={`rig-studio-pick-${slot}-${item.id}`} label={item.name} active={slotIds[slot] === item.id} onPress={() => setSlotIds(p => ({ ...p, [slot]: item.id }))} />
                  ))}
                </View>
              </StudioPanel>
            ))}
          </>
        )}

        {tab === 'emotions' && (
          <>
            <StudioPanel title="SELECT SPECIES FOR 10 EYE STYLES & 23-EMOTION SHEET">
              <View style={studioStyles.chipRow}>
                {CHARACTERS.map(c => (
                  <StudioChip key={c.id} testID={`rig-studio-emo-char-${c.id}`} label={c.name} active={c.id === emotionCharId} onPress={() => setEmotionCharId(c.id)} />
                ))}
                <StudioChip testID="rig-studio-emo-toggle-shades" label={emotionWearCombo ? 'Hat + Shades + Neck ON' : 'Test With Hat + Shades + Neck'} active={emotionWearCombo} onPress={() => setEmotionWearCombo(v => !v)} />
              </View>
            </StudioPanel>

            <StudioPanel title={`10 SWAPPABLE EYE STYLES ON ${emotionChar.name.toUpperCase()} (SIGNATURE: ${(EYE_STYLES_BY_ID[emotionChar.defaultEyeStyle]?.name ?? '').toUpperCase()})`}>
              <View style={st.grid} testID="rig-studio-eye-styles">
                {EYE_STYLES.map(eye => {
                  const isSig = emotionChar.defaultEyeStyle === eye.id;
                  return (
                    <View key={eye.id} testID={`rig-studio-eye-${eye.id}`} style={[st.emotionCell, isSig && st.signatureCell]}>
                      <View style={st.emotionRigBox}>
                        <SkeletalRigRenderer character={emotionChar} eyeStyle={eye.id} size={88} animate={false} blinkStageOverride={0} showShadow />
                      </View>
                      <Text style={st.emotionLabel} numberOfLines={1}>{eye.name}{isSig ? ' ★' : ''}</Text>
                      <Text style={st.emotionIdText}>{eye.id}</Text>
                      <Text style={st.emotionTriggerText} numberOfLines={2}>{eye.tagline}</Text>
                    </View>
                  );
                })}
              </View>
            </StudioPanel>

            <StudioPanel title={`ALL ${EMOTION_LIST.length} GAMEPLAY EMOTIONS ON ${emotionChar.name.toUpperCase()}`}>
              <View style={st.grid} testID="rig-studio-emotion-sheet">
                {EMOTION_LIST.map(meta => (
                  <View key={meta.id} testID={`rig-studio-emotion-${meta.id}`} style={st.emotionCell}>
                    <View style={st.emotionRigBox}>
                      <SkeletalRigRenderer character={emotionChar} equipped={emotionEquipped} size={88} emotion={meta.id} animate={false} blinkStageOverride={0} showShadow />
                    </View>
                    <View style={st.emotionLabelRow}>
                      <View style={[st.emoDot, { backgroundColor: meta.accentColor }]} />
                      <Text style={st.emotionLabel} numberOfLines={1}>{meta.label}</Text>
                    </View>
                    <Text style={st.emotionIdText}>{meta.id}</Text>
                    <Text style={st.emotionTriggerText} numberOfLines={2}>{meta.gameplayTrigger}</Text>
                  </View>
                ))}
              </View>
            </StudioPanel>
          </>
        )}

        {tab === 'emotes_silhouette' && (
          <>
            <StudioPanel title={`REUSABLE CROSS-CHARACTER EMOTES (${EMOTES.length})`}>
              <View style={studioStyles.chipRow}>
                {EMOTES.map(em => (
                  <StudioChip key={em.id} testID={`rig-studio-emote-${em.id}`} label={em.name} active={em.id === emoteId} onPress={() => { setEmoteId(em.id); setEmotePlayId(n => n + 1); }} />
                ))}
              </View>
              <View style={studioStyles.chipRow}>
                <StudioChip tone="preset" testID="rig-studio-emote-live" label="Play Live" active={emoteScrub === null} onPress={() => { setEmoteScrub(null); setEmotePlayId(n => n + 1); }} />
                {SCRUB_STOPS.map(stop => (
                  <StudioChip key={stop} testID={`rig-studio-scrub-${Math.round(stop * 100)}`} label={`Scrub ${Math.round(stop * 100)}%`} active={emoteScrub === stop} onPress={() => setEmoteScrub(stop)} />
                ))}
                {([['full', 'Full 6-Slot'], ['doc', 'Doc Look'], ['bare', 'Bare']] as const).map(([m, label]) => (
                  <StudioChip key={m} testID={`rig-studio-emote-outfit-${m}`} label={label} active={emoteOutfitMode === m} onPress={() => setEmoteOutfitMode(m)} />
                ))}
                <StudioChip testID="rig-studio-motion-speed-toggle" label={motionTimeScale < 0.5 ? '0.25x Slow-Mo ON' : 'Speed: 1x'} active={motionTimeScale < 0.5} onPress={() => setMotionTimeScale(s => (s < 0.5 ? 1 : 0.25))} />
              </View>
            </StudioPanel>

            <View style={st.grid} testID="rig-studio-emote-matrix">
              {CHARACTERS.map(char => {
                const { equipped, colorOverrides } = resolveOutfit(char.id, emoteOutfitMode);
                return (
                  <View key={char.id} style={st.charCard}>
                    <View style={st.stage}>
                      <SkeletalRigRenderer character={char} equipped={equipped} colorOverrides={colorOverrides} size={116} emote={activeEmote} emotePlayId={emotePlayId} scrubEmoteProgress={emoteScrub ?? undefined} timeScale={motionTimeScale} animate={emoteScrub === null} showShadow />
                    </View>
                    <Text style={st.charName}>{char.name}</Text>
                    <Text style={st.socketLine}>{activeEmote?.name} · {emoteScrub === null ? 'LIVE' : `${Math.round(emoteScrub * 100)}%`}</Text>
                  </View>
                );
              })}
            </View>

            <StudioPanel title="LIVING SPECIES IDLE & COMBAT REACTIONS LAB (SHOW SHADOW ON)" testID="rig-studio-motion-lab">
              <View style={studioStyles.chipRow}>
                <StudioChip testID="rig-studio-motion-char-all" label={`All ${CHARACTERS.length} Species`} active={motionCharScope === 'all'} onPress={() => setMotionCharScope('all')} />
                {CHARACTERS.map(c => (
                  <StudioChip key={c.id} testID={`rig-studio-motion-char-${c.id}`} label={c.name} active={motionCharScope === c.id} onPress={() => setMotionCharScope(c.id)} />
                ))}
                {([['bare', 'Bare'], ['doc', 'Doc Look'], ['full', 'Full 6-Slot']] as const).map(([m, label]) => (
                  <StudioChip key={m} testID={`rig-studio-motion-outfit-${m}`} label={label} active={motionOutfitMode === m} onPress={() => setMotionOutfitMode(m)} />
                ))}
              </View>
              <View style={studioStyles.chipRow}>
                <StudioChip tone="preset" testID="rig-studio-react-idle" label="Living Idle" active={motionReaction === null} onPress={() => triggerReaction(null)} />
                {STUDIO_REACTIONS.map(([type, label]) => (
                  <StudioChip key={type} tone="preset" testID={`rig-studio-react-${type}`} label={label} active={motionReaction?.type === type} onPress={() => triggerReaction(type)} />
                ))}
              </View>
              <View style={st.grid} testID="rig-studio-motion-stage">
                {(motionCharScope === 'all' ? CHARACTERS : [CHARACTERS_BY_ID[motionCharScope] ?? CHARACTERS[0]]).map(char => {
                  const { equipped, colorOverrides } = resolveOutfit(char.id, motionOutfitMode);
                  const isFocus = motionCharScope !== 'all';
                  return (
                    <View key={char.id} testID={`rig-studio-motion-card-${char.id}`} style={[st.charCard, isFocus && { width: 256 }]}>
                      <View style={[st.stage, isFocus && { width: 224, height: 226, paddingTop: 10 }]}>
                        <SkeletalRigRenderer character={char} equipped={equipped} colorOverrides={colorOverrides} size={isFocus ? 196 : 124} mood="idle" reaction={motionReaction} timeScale={motionTimeScale} animate showShadow testID={`rig-studio-motion-rig-${char.id}`} />
                      </View>
                      <Text style={st.charName}>{char.name}</Text>
                      <Text style={st.socketLine}>{motionReaction ? `Reaction: ${motionReaction.type} (#${motionReaction.id})` : 'Living Idle · Live'}</Text>
                    </View>
                  );
                })}
              </View>
            </StudioPanel>

            <StudioPanel
              title="SOLID-BLACK #121212 SILHOUETTE AUDIT (36PX HUD VS 88PX STUDIO)"
              testID="rig-studio-silhouette-audit"
              right={<StudioChip testID="rig-studio-silhouette-dressed-toggle" label={silhouetteDressed ? 'Dressed Silhouette' : 'Bare Silhouette'} active={silhouetteDressed} onPress={() => setSilhouetteDressed(v => !v)} />}
            >
              <View style={st.grid}>
                {CHARACTERS.map(char => (
                  <View key={char.id} testID={`rig-studio-sil-${char.id}`} style={st.silhouetteCell}>
                    <View style={st.silhouettePair}>
                      <SkeletalRigRenderer character={char} equipped={silhouetteDressed ? equippedCombo : undefined} size={36} animate={false} silhouette />
                      <SkeletalRigRenderer character={char} equipped={silhouetteDressed ? equippedCombo : undefined} size={88} animate={false} silhouette />
                    </View>
                    <Text style={st.charName}>{char.name}</Text>
                    <Text style={st.socketLine}>36px · 88px</Text>
                  </View>
                ))}
              </View>
            </StudioPanel>
          </>
        )}

        {tab === 'stage_coherence' && (
          <View style={st.coherenceWrap} testID="rig-studio-stage-coherence">
            <StudioPanel
              title="HERO VS. ALIEN STANDEE STAGE COHERENCE AUDIT (ALL 5 BIOMES · 48PX MOBILE & 124PX STUDIO)"
              testID="rig-coherence-controls"
            >
              <View style={studioStyles.chipRow}>
                {CHARACTERS.map(c => (
                  <StudioChip
                    key={c.id}
                    testID={`rig-coherence-char-${c.id}`}
                    label={c.name}
                    active={c.id === coherenceCharId}
                    onPress={() => setCoherenceCharId(c.id)}
                  />
                ))}
              </View>
              <View style={studioStyles.chipRow}>
                {([
                  ['bare', 'Bare'],
                  ['dressed', 'Dressed (Showcase)'],
                  ['battered', 'Battered (1♥)'],
                ] as const).map(([mode, label]) => (
                  <StudioChip
                    key={mode}
                    tone="preset"
                    testID={`rig-coherence-look-${mode}`}
                    label={label}
                    active={coherenceLook === mode}
                    onPress={() => setCoherenceLook(mode)}
                  />
                ))}
                <StudioChip
                  testID="rig-coherence-facing-right"
                  label="3/4 RIGHT"
                  active={coherenceFacing === 'right'}
                  onPress={() => setCoherenceFacing('right')}
                />
                <StudioChip
                  testID="rig-coherence-facing-front"
                  label="Front"
                  active={coherenceFacing === 'front'}
                  onPress={() => setCoherenceFacing('front')}
                />
                <StudioChip
                  testID="rig-coherence-cadence-storybook"
                  label="16fps Storybook"
                  active={coherenceCadence === 'storybook'}
                  onPress={() => setCoherenceCadence('storybook')}
                />
                <StudioChip
                  testID="rig-coherence-cadence-smooth"
                  label="60fps Smooth"
                  active={coherenceCadence === 'smooth'}
                  onPress={() => setCoherenceCadence('smooth')}
                />
                <StudioChip
                  testID="rig-coherence-live-toggle"
                  label={coherenceLive ? 'Live Stage ON' : 'Static Audit'}
                  active={coherenceLive}
                  onPress={() => setCoherenceLive(v => !v)}
                />
              </View>
              <View style={studioStyles.chipRow}>
                <StudioChip
                  tone="pill"
                  testID="rig-coherence-react-idle"
                  label="Combat Idle"
                  active={coherenceHeroReaction === null}
                  onPress={() => triggerCoherenceReaction(null)}
                />
                {COHERENCE_REACTIONS.map(([type, label]) => (
                  <StudioChip
                    key={type}
                    tone="pill"
                    testID={`rig-coherence-react-${type}`}
                    label={label}
                    active={coherenceHeroReaction?.type === type}
                    onPress={() => triggerCoherenceReaction(type)}
                  />
                ))}
              </View>
            </StudioPanel>

            <View style={st.coherenceGrid} testID="rig-coherence-biome-grid">
              {COHERENCE_BIOME_MATCHUPS.map(matchup => {
                const biome = biomeById[matchup.biomeId] ?? BIOMES[0];
                const light = BIOME_LIGHTING[matchup.biomeId];
                const mobileFoeSize = matchup.isBoss ? 60 : 52;
                const studioFoeSize = matchup.isBoss ? 142 : 130;
                return (
                  <View key={matchup.biomeId} testID={`rig-coherence-biome-${matchup.biomeId}`} style={st.coherenceCard}>
                    <View style={st.coherenceCardHead}>
                      <View style={st.coherenceTitleCol}>
                        <Text style={st.coherenceBiomeTitle} numberOfLines={1}>
                          {matchup.worldLabel} · {biome.name}
                        </Text>
                        <Text style={st.coherenceSubTitle} numberOfLines={1}>
                          {coherenceChar.name} vs {matchup.enemyName} ({matchup.enemyRole})
                        </Text>
                      </View>
                      <View style={st.coherenceTokenPills}>
                        <View style={st.tokenSwatchPill}>
                          <View style={[st.tokenDot, { backgroundColor: light.ambientHex }]} />
                          <Text style={st.tokenSwatchText}>{Math.round(light.ambientMix * 100)}% grade</Text>
                        </View>
                        <View style={st.tokenSwatchPill}>
                          <View style={[st.tokenDot, { backgroundColor: light.sunHex }]} />
                          <Text style={st.tokenSwatchText}>grain {Math.round(light.paperGrainOpacity * 100)}%</Text>
                        </View>
                      </View>
                    </View>

                    <View
                      testID={`rig-coherence-stage-mobile-${matchup.biomeId}`}
                      style={[st.coherenceStageMobile, { backgroundColor: biome.colors.sky }]}
                    >
                      <StageBackdrop
                        biomeId={matchup.biomeId}
                        skyColor={biome.colors.sky}
                        groundColor={biome.colors.ground}
                        inkColor={biome.colors.ink}
                        compact
                        isLive={coherenceLive}
                      />
                      <View style={st.coherenceFloorMobile}>
                        <FighterAvatar
                          testID={`rig-coherence-hero-mobile-${matchup.biomeId}`}
                          character={coherenceChar.name}
                          size={48}
                          health={coherenceHealth}
                          maxHealth={5}
                          mood={coherenceMood}
                          reaction={coherenceHeroReaction}
                          loadoutOverride={coherenceLoadout}
                          biomeId={matchup.biomeId}
                          restingFacing={coherenceFacing}
                          cadence={coherenceCadence}
                          animate={coherenceLive}
                          paperCutout
                          showStandeeBase
                        />
                        <EnemyAvatar
                          testID={`rig-coherence-enemy-mobile-${matchup.biomeId}`}
                          enemy={{ name: matchup.enemyName, tier: matchup.tier, alienSlug: matchup.enemySlug }}
                          size={mobileFoeSize}
                          hp={coherenceLook === 'battered' ? 1 : 3}
                          maxHp={3}
                          mood="menacing"
                          reaction={coherenceEnemyReaction}
                          animate={coherenceLive}
                          paperCutout
                          showStandeeBase
                        />
                      </View>
                      <StageAtmosphereOverlay biomeId={matchup.biomeId} compact isLive={coherenceLive} />
                      <View style={st.stageScalePill} pointerEvents="none">
                        <Text style={st.stageScaleText}>
                          48px MOBILE · {coherenceFacing === 'right' ? '3/4 R' : 'FRONT'} · {coherenceCadence === 'storybook' ? '16FPS' : '60FPS'}
                        </Text>
                      </View>
                    </View>

                    <View
                      testID={`rig-coherence-stage-closeup-${matchup.biomeId}`}
                      style={[st.coherenceStageCloseup, { backgroundColor: biome.colors.sky }]}
                    >
                      <StageBackdrop
                        biomeId={matchup.biomeId}
                        skyColor={biome.colors.sky}
                        groundColor={biome.colors.ground}
                        inkColor={biome.colors.ink}
                        isLive={coherenceLive}
                      />
                      <View style={st.coherenceFloorCloseup}>
                        <FighterAvatar
                          testID={`rig-coherence-hero-${matchup.biomeId}`}
                          character={coherenceChar.name}
                          size={124}
                          health={coherenceHealth}
                          maxHealth={5}
                          mood={coherenceMood}
                          reaction={coherenceHeroReaction}
                          loadoutOverride={coherenceLoadout}
                          biomeId={matchup.biomeId}
                          restingFacing={coherenceFacing}
                          cadence={coherenceCadence}
                          animate={coherenceLive}
                          paperCutout
                          showStandeeBase
                        />
                        <EnemyAvatar
                          testID={`rig-coherence-enemy-${matchup.biomeId}`}
                          enemy={{ name: matchup.enemyName, tier: matchup.tier, alienSlug: matchup.enemySlug }}
                          size={studioFoeSize}
                          hp={coherenceLook === 'battered' ? 1 : 3}
                          maxHp={3}
                          mood="menacing"
                          reaction={coherenceEnemyReaction}
                          animate={coherenceLive}
                          paperCutout
                          showStandeeBase
                        />
                      </View>
                      <StageAtmosphereOverlay biomeId={matchup.biomeId} isLive={coherenceLive} />
                      <View style={st.stageScalePill} pointerEvents="none">
                        <Text style={st.stageScaleText}>124px STUDIO CLOSE-UP</Text>
                      </View>
                    </View>

                    <View style={st.coherenceCardFoot}>
                      <Text style={st.socketLine} numberOfLines={1}>
                        Look: {coherenceLook === 'bare' ? 'Bare' : coherenceLook === 'dressed' ? coherenceShowcase.label : 'Battered (1♥)'}
                      </Text>
                      <Text style={st.socketLine} numberOfLines={1}>
                        Standee: {matchup.enemySlug}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>

            <StudioPanel
              title={`STORYBOOK ART BIBLE TOKENS & VETO CHECKLIST (${STORYBOOK_VETO_RULES.length} RULES)`}
              testID="rig-coherence-veto-rules"
            >
              <View style={studioStyles.chipRow}>
                <View style={st.tokenSwatchPill}>
                  <View style={[st.tokenDot, { backgroundColor: STORYBOOK_INK }]} />
                  <Text style={st.tokenSwatchText}>STORYBOOK_INK {STORYBOOK_INK}</Text>
                </View>
                <View style={st.tokenSwatchPill}>
                  <View style={[st.tokenDot, { backgroundColor: DIE_CUT_CARDSTOCK }]} />
                  <Text style={st.tokenSwatchText}>DIE_CUT_CARDSTOCK {DIE_CUT_CARDSTOCK}</Text>
                </View>
                {COHERENCE_BIOME_MATCHUPS.map(m => (
                  <View key={m.biomeId} style={st.tokenSwatchPill}>
                    <View style={[st.tokenDot, { backgroundColor: BIOME_LIGHTING[m.biomeId].ambientHex }]} />
                    <Text style={st.tokenSwatchText}>{m.biomeId} {BIOME_LIGHTING[m.biomeId].ambientHex}</Text>
                  </View>
                ))}
              </View>
              <View style={st.vetoList}>
                {STORYBOOK_VETO_RULES.map((rule, idx) => (
                  <View key={idx} style={st.vetoRow} testID={`rig-coherence-veto-${idx}`}>
                    <View style={st.vetoBadge}>
                      <Text style={st.vetoBadgeText}>V{idx + 1}</Text>
                    </View>
                    <Text style={st.vetoText}>{rule}</Text>
                  </View>
                ))}
              </View>
            </StudioPanel>
          </View>
        )}
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  captureRoot: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 16 },
  captureStageBox: { alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'visible' },
  captureLabelPill: { position: 'absolute', top: 8, left: 8, backgroundColor: 'rgba(255, 251, 242, 0.92)', borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 10, paddingVertical: 3, zIndex: 10 },
  captureLabelText: { fontSize: 11, fontWeight: '900', fontFamily: MONO_FONT, color: INK },
  captureControlBar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8 },
  storeBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: T.ivory, borderRadius: 8, borderWidth: 2, borderBottomWidth: 3.5, borderColor: INK, paddingHorizontal: 10, paddingVertical: 6 },
  storeBtnText: { fontSize: 12, fontWeight: '900', color: INK },
  tabRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: T.ivory, borderBottomWidth: 2, borderBottomColor: INK },
  tabBtn: { flexGrow: 1, minWidth: 140, paddingVertical: 7, paddingHorizontal: 8, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: INK, backgroundColor: T.paper, alignItems: 'center' },
  tabBtnActive: { backgroundColor: COLORS.tealSurface },
  tabBtnText: { fontSize: 11.5, fontWeight: '800', color: INK },
  tabBtnTextActive: { color: T.white },
  scrollBody: { padding: 14, gap: 12, maxWidth: 1220, width: '100%', alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  charCard: { width: 160, backgroundColor: T.ivory, borderRadius: RADIUS.module, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, padding: 8, alignItems: 'center', gap: 4 },
  stage: { width: 138, height: 140, paddingTop: 6, borderRadius: 10, backgroundColor: T.parchment, borderWidth: 1.5, borderColor: '#D6C8B4', alignItems: 'center', justifyContent: 'center', position: 'relative', overflow: 'visible' },
  bareRigFrame: { width: 132, height: 132, position: 'relative', overflow: 'visible' },
  guideOverlay: { position: 'absolute', top: 0, left: 0, width: 132, height: 132 },
  guideLine: { position: 'absolute', left: 0, right: 0, height: 1, borderTopWidth: 1, borderStyle: 'dashed', opacity: 0.6 },
  charName: { fontSize: 13, fontWeight: '900', color: INK, textAlign: 'center' },
  socketLine: { fontSize: 9.5, fontFamily: MONO_FONT, color: INK, opacity: 0.72, textAlign: 'center' },
  socketPill: { borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1.5, borderWidth: 1, borderColor: INK },
  socketPillOk: { backgroundColor: '#CCFBF1' },
  socketPillErr: { backgroundColor: '#FEE2E2' },
  socketPillText: { fontSize: 9.5, fontWeight: '900', color: INK },
  emotionCell: { width: 152, backgroundColor: T.ivory, borderRadius: RADIUS.module, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, padding: 8, alignItems: 'center', gap: 3 },
  signatureCell: { backgroundColor: '#FFFBEB', borderColor: COLORS.tealSurface },
  emotionRigBox: { width: 96, height: 96, borderRadius: 10, backgroundColor: T.parchment, alignItems: 'center', justifyContent: 'center' },
  emotionLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: '100%' },
  emoDot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1, borderColor: INK, flexShrink: 0 },
  emotionLabel: { flexShrink: 1, fontSize: 11.5, fontWeight: '900', color: INK, textAlign: 'center' },
  emotionIdText: { fontSize: 9.5, fontFamily: MONO_FONT, color: COLORS.tealSurface, fontWeight: '700' },
  emotionTriggerText: { fontSize: 9.5, lineHeight: 13, color: INK, opacity: 0.72, textAlign: 'center' },
  silhouetteCell: { width: 160, backgroundColor: T.paper, borderRadius: RADIUS.button, borderWidth: 1.5, borderColor: INK, padding: 8, alignItems: 'center', gap: 4 },
  silhouettePair: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 8, minHeight: 92 },
  coherenceWrap: { gap: 12 },
  coherenceGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  coherenceCard: {
    flexGrow: 1, flexShrink: 1, minWidth: 280, flexBasis: 340, maxWidth: 580, width: '100%',
    backgroundColor: T.ivory, borderRadius: RADIUS.module, borderWidth: 2, borderBottomWidth: 4, borderColor: STORYBOOK_INK,
    padding: 10, gap: 8,
  },
  coherenceCardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  coherenceTitleCol: { flex: 1, minWidth: 160 },
  coherenceBiomeTitle: { fontSize: 13.5, fontWeight: '900', color: STORYBOOK_INK },
  coherenceSubTitle: { fontSize: 10.5, fontWeight: '700', color: STORYBOOK_INK, opacity: 0.78 },
  coherenceTokenPills: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  tokenSwatchPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: T.paper, borderRadius: 999, borderWidth: 1, borderColor: STORYBOOK_INK,
    paddingHorizontal: 7, paddingVertical: 2.5,
  },
  tokenDot: { width: 9, height: 9, borderRadius: 4.5, borderWidth: 1, borderColor: STORYBOOK_INK, flexShrink: 0 },
  tokenSwatchText: { fontSize: 9.5, fontWeight: '800', fontFamily: MONO_FONT, color: STORYBOOK_INK },
  coherenceStageMobile: {
    width: '100%', height: 92, borderRadius: 10, borderWidth: 1.5, borderColor: STORYBOOK_INK,
    overflow: 'hidden', position: 'relative', justifyContent: 'flex-end',
  },
  coherenceFloorMobile: {
    flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around',
    paddingHorizontal: 14, paddingBottom: 12, zIndex: 2,
  },
  coherenceStageCloseup: {
    width: '100%', height: 188, borderRadius: 12, borderWidth: 2, borderColor: STORYBOOK_INK,
    overflow: 'hidden', position: 'relative', justifyContent: 'flex-end',
  },
  coherenceFloorCloseup: {
    flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around',
    paddingHorizontal: 10, paddingBottom: 15, zIndex: 2,
  },
  stageScalePill: {
    position: 'absolute', top: 6, left: 6, zIndex: 12,
    backgroundColor: 'rgba(253, 251, 247, 0.90)', borderRadius: 999, borderWidth: 1, borderColor: STORYBOOK_INK,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  stageScaleText: { fontSize: 9, fontWeight: '900', fontFamily: MONO_FONT, color: STORYBOOK_INK },
  coherenceCardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  vetoList: { gap: 6 },
  vetoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  vetoBadge: {
    backgroundColor: STORYBOOK_INK, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2,
    minWidth: 28, alignItems: 'center', flexShrink: 0,
  },
  vetoBadgeText: { fontSize: 9.5, fontWeight: '900', fontFamily: MONO_FONT, color: DIE_CUT_CARDSTOCK },
  vetoText: { flex: 1, flexShrink: 1, fontSize: 11.5, lineHeight: 16, fontWeight: '700', color: STORYBOOK_INK },
});
