/**
 * /dev/rig-studio — Visual Bare Roster, 6x Cosmetic Fit-Matrix, 10 Eye Styles +
 * 23-Emotion Sheet & Emote/Silhouette Audit Studio.
 *
 * Strictly development-only (guarded by `app/dev/_layout.tsx` + Metro production blockList).
 * Gives developers and automated Playwright QA instant visual inspection across all 6
 * playable fighters × unified head alignment × all 6 cosmetic slots × all 10 eye styles ×
 * all 23 gameplay emotions × all 8 emotes × solid-black `#121212` silhouettes!
 */
import React, { useMemo, useRef, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Icon from '@/components/Icon';
import { useWardrobe } from '@/context/WardrobeContext';
import { COLORS, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import {
  EMOTION_LIST,
  SkeletalRigRenderer,
  validateCharacterSockets,
  type CosmeticColorSet,
  type CosmeticItemDef,
  type CosmeticSlot,
  type RigCharacterId,
  type RigReactionEvent,
  type RigReactionType,
} from '@/rig';
import { EYE_STYLES, EYE_STYLES_BY_ID } from '@/rig/emotions';
import { MANNEQUIN, MOCHI_INK } from '@/rig/mannequin';
import { CHARACTERS, CHARACTERS_BY_ID } from '@/rig/characters';
import {
  COSMETICS_BY_ID,
  COSMETICS_BY_SLOT,
  resolveCosmeticColors,
} from '@/rig/cosmetics';
import { EMOTES } from '@/rig/emotes';

type RigStudioTab = 'bare_roster' | 'fit_matrix' | 'emotions' | 'emotes_silhouette';

const INK = MOCHI_INK;

const SCRUB_STOPS = [0, 0.25, 0.5, 0.75, 1] as const;

const STUDIO_REACTIONS: readonly { type: RigReactionType; label: string }[] = [
  { type: 'throw', label: 'Throw' },
  { type: 'parry', label: 'Parry' },
  { type: 'perfect_parry', label: 'Perfect Parry' },
  { type: 'mistake', label: 'Mistake Oops' },
  { type: 'pain', label: 'Pain Hit' },
  { type: 'joy', label: 'Joy Hop' },
  { type: 'ecstatic', label: 'Ecstatic' },
  { type: 'block', label: 'Shield Block' },
  { type: 'pet', label: 'Pet Blush' },
  { type: 'dizzy_joy', label: '5x Zoomies' },
  { type: 'heal', label: 'Heal Bliss' },
  { type: 'powerup', label: 'Power-Up' },
];

const STUDIO_HATS = COSMETICS_BY_SLOT.hat ?? [];
const STUDIO_EYEWEAR = COSMETICS_BY_SLOT.eyewear ?? [];
const STUDIO_NECK = COSMETICS_BY_SLOT.neck ?? [];
const STUDIO_OUTFITS = COSMETICS_BY_SLOT.outfit ?? [];
const STUDIO_CAPES = COSMETICS_BY_SLOT.cape ?? [];
const STUDIO_PROPS = COSMETICS_BY_SLOT.prop ?? [];

function parseInitialTab(raw?: string | string[]): RigStudioTab {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (
    val === 'bare_roster' ||
    val === 'fit_matrix' ||
    val === 'emotions' ||
    val === 'emotes_silhouette'
  ) {
    return val;
  }
  return 'fit_matrix';
}

function findCosmeticByKeywords(
  items: readonly CosmeticItemDef[],
  keywords: readonly string[]
): CosmeticItemDef | null {
  for (const kw of keywords) {
    const q = kw.toLowerCase();
    const byId = items.find((item) => item.id.toLowerCase().includes(q));
    if (byId) return byId;
    const byName = items.find((item) => item.name.toLowerCase().includes(q));
    if (byName) return byName;
  }
  return null;
}

function findSwatchColor(
  item: CosmeticItemDef | null,
  keywords: readonly string[]
): CosmeticColorSet | undefined {
  if (!item?.swatches?.length) return undefined;
  for (const kw of keywords) {
    const q = kw.toLowerCase();
    const match = item.swatches.find(
      (s) => s.id.toLowerCase().includes(q) || s.name.toLowerCase().includes(q)
    );
    if (match) return resolveCosmeticColors(item, match.id);
  }
  return undefined;
}

/**
 * Builds each character's exact Google Doc reference showcase outfit
 * (Panda: Explorer Cap + Vest + Neckerchief, Penguin: Propeller Beanie,
 * Fox: Brown Star Bandana, Tabby: Red Bell Collar, Corgi: Slate-Blue Star Bandana,
 * Axolotl: Natural Bare).
 */
function buildDocReferenceLook(charId: RigCharacterId): {
  equipped: Partial<Record<CosmeticSlot, CosmeticItemDef | null>>;
  colorOverrides: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>>;
  label: string;
} {
  const hats = COSMETICS_BY_SLOT.hat ?? [];
  const necks = COSMETICS_BY_SLOT.neck ?? [];
  const outfits = COSMETICS_BY_SLOT.outfit ?? [];

  switch (charId) {
    case 'sly_fox': {
      const bandana = findCosmeticByKeywords(necks, ['star_bandana', 'bandana']);
      const brown = findSwatchColor(bandana, ['brown', 'espresso', 'cocoa', 'leather']);
      return {
        equipped: { neck: bandana },
        colorOverrides: brown ? { neck: brown } : {},
        label: 'Doc #01 · Star Bandana',
      };
    }
    case 'orange_tabby': {
      const collar = findCosmeticByKeywords(necks, ['bell_collar', 'collar']);
      return {
        equipped: { neck: collar },
        colorOverrides: {},
        label: 'Doc #05 · Red Bell Collar',
      };
    }
    case 'panda': {
      const cap = findCosmeticByKeywords(hats, ['explorer_cap', 'explorer']);
      const vest = findCosmeticByKeywords(outfits, ['explorer_vest', 'explorer']);
      const neckerchief = findCosmeticByKeywords(necks, ['explorer_neckerchief', 'neckerchief']);
      return {
        equipped: { hat: cap, outfit: vest, neck: neckerchief },
        colorOverrides: {},
        label: 'Doc #07 · Explorer Kit',
      };
    }
    case 'emperor_penguin': {
      const propHat = findCosmeticByKeywords(hats, ['propeller_beanie', 'propeller']);
      return {
        equipped: { hat: propHat },
        colorOverrides: {},
        label: 'Doc #14 · Propeller Beanie',
      };
    }
    case 'corgi': {
      const bandana = findCosmeticByKeywords(necks, ['star_bandana', 'bandana']);
      const blue = findSwatchColor(bandana, ['slate', 'blue', 'denim', 'sky']);
      return {
        equipped: { neck: bandana },
        colorOverrides: blue ? { neck: blue } : {},
        label: 'Doc #09 · Slate Bandana',
      };
    }
    case 'axolotl':
    default:
      return {
        equipped: {},
        colorOverrides: {},
        label: 'Doc #08 · Bare Plush',
      };
  }
}

export default function DevRigStudioPage() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const { openStyleStore } = useWardrobe();
  const [tab, setTab] = useState<RigStudioTab>(() => parseInitialTab(params.tab));

  // Tab 1: Bare Roster & Doc Likeness state
  const [rosterMode, setRosterMode] = useState<'bare' | 'doc'>('bare');
  const [showHeadGuides, setShowHeadGuides] = useState(true);
  const [animateBareRoster, setAnimateBareRoster] = useState(false);

  // Tab 2: Fit Matrix state — defaults to signature full combo across all 6 slots
  const [hatId, setHatId] = useState<string | null>(STUDIO_HATS[0]?.id ?? null);
  const [eyewearId, setEyewearId] = useState<string | null>(STUDIO_EYEWEAR[0]?.id ?? null);
  const [neckId, setNeckId] = useState<string | null>(STUDIO_NECK[0]?.id ?? null);
  const [outfitId, setOutfitId] = useState<string | null>(STUDIO_OUTFITS[0]?.id ?? null);
  const [capeId, setCapeId] = useState<string | null>(STUDIO_CAPES[0]?.id ?? null);
  const [propId, setPropId] = useState<string | null>(STUDIO_PROPS[0]?.id ?? null);
  const [closeup, setCloseup] = useState<'full' | 'face'>('full');
  const [animateMatrix, setAnimateMatrix] = useState(false);

  // Tab 3: Eyes & Emotions Sheet state
  const [emotionCharId, setEmotionCharId] = useState<RigCharacterId>('orange_tabby');
  const [emotionWearCombo, setEmotionWearCombo] = useState(false);

  // Tab 4: Motion Lab, Emote & Silhouette Audit state
  const [emoteId, setEmoteId] = useState<string>(EMOTES[0]?.id ?? '');
  const [emoteScrub, setEmoteScrub] = useState<number | null>(0.35);
  const [emotePlayId, setEmotePlayId] = useState(1);
  const [emoteOutfitMode, setEmoteOutfitMode] = useState<'full' | 'doc' | 'bare'>('full');
  const [motionCharScope, setMotionCharScope] = useState<RigCharacterId | 'all'>('all');
  const [motionOutfitMode, setMotionOutfitMode] = useState<'bare' | 'doc' | 'full'>('bare');
  const [motionReaction, setMotionReaction] = useState<RigReactionEvent | null>(null);
  const motionReactionSeqRef = useRef(0);
  const [silhouetteDressed, setSilhouetteDressed] = useState(false);

  const triggerStudioReaction = (type: RigReactionType | null) => {
    if (!type) {
      setMotionReaction(null);
      return;
    }
    motionReactionSeqRef.current += 1;
    setMotionReaction({ type, id: motionReactionSeqRef.current });
  };

  const equippedCombo = useMemo<Partial<Record<CosmeticSlot, CosmeticItemDef | null>>>(
    () => ({
      hat: hatId ? COSMETICS_BY_ID[hatId] ?? null : null,
      eyewear: eyewearId ? COSMETICS_BY_ID[eyewearId] ?? null : null,
      neck: neckId ? COSMETICS_BY_ID[neckId] ?? null : null,
      outfit: outfitId ? COSMETICS_BY_ID[outfitId] ?? null : null,
      cape: capeId ? COSMETICS_BY_ID[capeId] ?? null : null,
      prop: propId ? COSMETICS_BY_ID[propId] ?? null : null,
    }),
    [hatId, eyewearId, neckId, outfitId, capeId, propId]
  );

  const alignmentStats = useMemo(() => {
    let maxCrownDelta = 0;
    let maxEyeYDelta = 0;
    let maxCenterXDelta = 0;
    let allValid = true;
    for (const char of CHARACTERS) {
      const check = validateCharacterSockets(char);
      if (!check.valid) allValid = false;
      maxCrownDelta = Math.max(
        maxCrownDelta,
        Math.abs(char.sockets.hat.y - MANNEQUIN.headCanonical.crownY)
      );
      maxEyeYDelta = Math.max(
        maxEyeYDelta,
        Math.abs(char.sockets.eyes.y - MANNEQUIN.defaultSockets.eyes.y)
      );
      maxCenterXDelta = Math.max(
        maxCenterXDelta,
        Math.abs(char.sockets.eyes.x - MANNEQUIN.headCanonical.centerX),
        Math.abs(char.sockets.hat.x - MANNEQUIN.headCanonical.centerX)
      );
    }
    return {
      allValid,
      maxCrownDelta: Math.round(maxCrownDelta * 10) / 10,
      maxEyeYDelta: Math.round(maxEyeYDelta * 10) / 10,
      maxCenterXDelta: Math.round(maxCenterXDelta * 10) / 10,
    };
  }, []);

  const activeEmote = useMemo(
    () => EMOTES.find((e) => e.id === emoteId) ?? EMOTES[0] ?? null,
    [emoteId]
  );

  const emotionCharacter = CHARACTERS_BY_ID[emotionCharId] ?? CHARACTERS[0];
  const emotionEquipped = useMemo<Partial<Record<CosmeticSlot, CosmeticItemDef | null>>>(
    () =>
      emotionWearCombo
        ? {
            hat: STUDIO_HATS[0] ?? null,
            eyewear: STUDIO_EYEWEAR[0] ?? null,
            neck: STUDIO_NECK[0] ?? null,
          }
        : {},
    [emotionWearCombo]
  );

  const applyPreset = (preset: 'full' | 'hat_shades' | 'neck_outfit' | 'shades' | 'bare') => {
    switch (preset) {
      case 'full':
        setHatId(STUDIO_HATS[0]?.id ?? null);
        setEyewearId(STUDIO_EYEWEAR[0]?.id ?? null);
        setNeckId(STUDIO_NECK[0]?.id ?? null);
        setOutfitId(STUDIO_OUTFITS[0]?.id ?? null);
        setCapeId(STUDIO_CAPES[0]?.id ?? null);
        setPropId(STUDIO_PROPS[0]?.id ?? null);
        break;
      case 'hat_shades':
        setHatId(STUDIO_HATS[0]?.id ?? null);
        setEyewearId(STUDIO_EYEWEAR[0]?.id ?? null);
        setNeckId(null);
        setOutfitId(null);
        setCapeId(null);
        setPropId(null);
        break;
      case 'neck_outfit': {
        const vest =
          findCosmeticByKeywords(STUDIO_OUTFITS, ['explorer_vest', 'explorer']) ??
          STUDIO_OUTFITS[0];
        const neck =
          findCosmeticByKeywords(STUDIO_NECK, ['explorer_neckerchief', 'star_bandana']) ??
          STUDIO_NECK[0];
        setHatId(null);
        setEyewearId(null);
        setNeckId(neck?.id ?? null);
        setOutfitId(vest?.id ?? null);
        setCapeId(null);
        setPropId(null);
        break;
      }
      case 'shades':
        setHatId(null);
        setEyewearId(STUDIO_EYEWEAR[0]?.id ?? null);
        setNeckId(null);
        setOutfitId(null);
        setCapeId(null);
        setPropId(null);
        break;
      case 'bare':
        setHatId(null);
        setEyewearId(null);
        setNeckId(null);
        setOutfitId(null);
        setCapeId(null);
        setPropId(null);
        break;
    }
  };

  return (
    <View style={st.root} testID="rig-studio">
      {/* Header Bar */}
      <View style={st.header}>
        <TouchableOpacity
          testID="rig-studio-back"
          onPress={() => router.push('/dev' as never)}
          style={st.backBtn}
          accessibilityLabel="Back to Dev Hub"
        >
          <Icon name="ui/back-arrow" size={18} color={INK} noShadow />
        </TouchableOpacity>
        <View style={st.headerTitleCol}>
          <Text style={st.eyebrow}>NSHAPES · /DEV/RIG-STUDIO</Text>
          <Text style={st.title} numberOfLines={1}>
            MOCHI RIG, EYES &amp; FIT-MATRIX STUDIO
          </Text>
        </View>
        <TouchableOpacity
          testID="rig-studio-open-store"
          onPress={() => openStyleStore('orange_tabby')}
          style={st.storeBtn}
        >
          <Icon name="delapouite/jester-hat" size={15} color={INK} noShadow />
          <Text style={st.storeBtnText}>Style Store</Text>
        </TouchableOpacity>
      </View>

      {/* Main 4 Section Tabs */}
      <View style={st.tabRow}>
        {(
          [
            { id: 'bare_roster', label: '1. Bare Roster (6)' },
            { id: 'fit_matrix', label: '2. 6x Fit Matrix' },
            { id: 'emotions', label: `3. Eyes (${EYE_STYLES.length}) & Emotions (${EMOTION_LIST.length})` },
            { id: 'emotes_silhouette', label: '4. Motion, Emotes & Silhouettes' },
          ] as const
        ).map((t) => {
          const isOn = tab === t.id;
          return (
            <TouchableOpacity
              key={t.id}
              testID={`rig-studio-tab-${t.id}`}
              onPress={() => setTab(t.id)}
              style={[st.tabBtn, isOn && st.tabBtnActive]}
            >
              <Text style={[st.tabBtnText, isOn && st.tabBtnTextActive]} numberOfLines={1}>
                {t.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={st.scrollBody}>
        {/* TAB 1: ALL 6 BARE CHARACTERS & DOC LIKENESS / UNIFIED HEAD ALIGNMENT */}
        {tab === 'bare_roster' && (
          <>
            <View style={st.panel}>
              <View style={st.panelHeadRow}>
                <Text style={st.panelTitle}>
                  UNIFIED FRONT-FACING MOCHI ROSTER · HEAD ALIGNMENT &amp; DOC LIKENESS
                </Text>
                <View style={st.chipRow}>
                  <TouchableOpacity
                    testID="rig-studio-roster-mode-bare"
                    onPress={() => setRosterMode('bare')}
                    style={[st.presetBtn, rosterMode === 'bare' && st.presetBtnActive]}
                  >
                    <Text
                      style={[
                        st.presetBtnText,
                        rosterMode === 'bare' && st.chipTextActive,
                      ]}
                    >
                      Bare (Natural 6)
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-roster-mode-doc"
                    onPress={() => setRosterMode('doc')}
                    style={[st.presetBtn, rosterMode === 'doc' && st.presetBtnActive]}
                  >
                    <Text
                      style={[
                        st.presetBtnText,
                        rosterMode === 'doc' && st.chipTextActive,
                      ]}
                    >
                      Doc Reference Looks
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-toggle-guides"
                    onPress={() => setShowHeadGuides((v) => !v)}
                    style={[st.chip, showHeadGuides && st.chipActive]}
                  >
                    <Text style={[st.chipText, showHeadGuides && st.chipTextActive]}>
                      {showHeadGuides ? 'Alignment Guides ON' : 'Alignment Guides OFF'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-bare-live-toggle"
                    onPress={() => setAnimateBareRoster((v) => !v)}
                    style={[st.chip, animateBareRoster && st.chipActive]}
                  >
                    <Text style={[st.chipText, animateBareRoster && st.chipTextActive]}>
                      {animateBareRoster ? 'Live Idle ON' : 'Static (Crisp Audit)'}
                    </Text>
                  </TouchableOpacity>
                  <View
                    style={[
                      st.socketPill,
                      alignmentStats.allValid ? st.socketPillOk : st.socketPillErr,
                    ]}
                  >
                    <Text style={st.socketPillText}>
                      {alignmentStats.allValid ? 'ALL 6 ALIGNED' : 'SOCKET ERR'} · Δcrown{' '}
                      {alignmentStats.maxCrownDelta}u · ΔeyeY {alignmentStats.maxEyeYDelta}u · Δcx{' '}
                      {alignmentStats.maxCenterXDelta}u
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={st.bareRosterGrid} testID="rig-studio-bare-roster">
              {CHARACTERS.map((char) => {
                const check = validateCharacterSockets(char);
                const docLook = buildDocReferenceLook(char.id);
                const sigEye = EYE_STYLES_BY_ID[char.defaultEyeStyle]?.name ?? char.defaultEyeStyle;
                return (
                  <View
                    key={char.id}
                    testID={`rig-studio-bare-${char.id}`}
                    style={st.bareCard}
                  >
                    <View style={st.bareStage}>
                      <View style={st.bareRigFrame}>
                        <SkeletalRigRenderer
                          character={char}
                          equipped={rosterMode === 'doc' ? docLook.equipped : undefined}
                          colorOverrides={rosterMode === 'doc' ? docLook.colorOverrides : undefined}
                          eyeStyle="default"
                          size={148}
                          animate={animateBareRoster}
                          blinkStageOverride={animateBareRoster ? undefined : 0}
                          showShadow
                          testID={`rig-studio-bare-rig-${char.id}`}
                        />
                        {showHeadGuides && (
                          <View style={st.guideOverlay} pointerEvents="none">
                            <View
                              style={[
                                st.guideLine,
                                st.guideCrown,
                                { top: `${MANNEQUIN.headCanonical.crownY}%` },
                              ]}
                            />
                            <View
                              style={[
                                st.guideLine,
                                st.guideEyes,
                                { top: `${MANNEQUIN.defaultSockets.eyes.y}%` },
                              ]}
                            />
                            <View
                              style={[
                                st.guideLine,
                                st.guideNeck,
                                { top: `${MANNEQUIN.neckReference.y}%` },
                              ]}
                            />
                          </View>
                        )}
                      </View>
                    </View>
                    <Text style={st.fitCharName}>{char.name}</Text>
                    <Text style={st.fitSocketLine}>
                      {rosterMode === 'doc' ? docLook.label : `Eyes: ${sigEye}`}
                    </Text>
                    <Text style={st.fitSocketLine}>
                      crown({char.sockets.hat.x},{char.sockets.hat.y}) · eyeY({char.sockets.eyes.y}) · neck({char.sockets.neck.y})
                    </Text>
                    <View
                      style={[
                        st.socketPill,
                        check.valid ? st.socketPillOk : st.socketPillErr,
                      ]}
                    >
                      <Text style={st.socketPillText}>
                        {check.valid
                          ? `OK · w:${char.sockets.hat.bandWidth} · ${char.sockets.hat.earMode}`
                          : `ERR (${check.errors.length})`}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}

        {/* TAB 2: 6x COSMETIC FIT MATRIX (ALL 6 SLOTS) */}
        {tab === 'fit_matrix' && (
          <>
            {/* Preset & Framing Bar */}
            <View style={st.panel}>
              <View style={st.panelHeadRow}>
                <Text style={st.panelTitle}>6-SLOT FIT-MATRIX PRESETS &amp; CONTROLS</Text>
                <View style={st.chipRow}>
                  <TouchableOpacity
                    testID="rig-studio-preset-full"
                    onPress={() => applyPreset('full')}
                    style={st.presetBtn}
                  >
                    <Text style={st.presetBtnText}>Full 6-Slot</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-preset-hat-shades"
                    onPress={() => applyPreset('hat_shades')}
                    style={st.presetBtn}
                  >
                    <Text style={st.presetBtnText}>Hat + Shades</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-preset-neck-outfit"
                    onPress={() => applyPreset('neck_outfit')}
                    style={st.presetBtn}
                  >
                    <Text style={st.presetBtnText}>Neck + Vest</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-preset-shades"
                    onPress={() => applyPreset('shades')}
                    style={st.presetBtn}
                  >
                    <Text style={st.presetBtnText}>Shades Only</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-preset-bare"
                    onPress={() => applyPreset('bare')}
                    style={st.presetBtn}
                  >
                    <Text style={st.presetBtnText}>Bare</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-toggle-closeup"
                    onPress={() => setCloseup((c) => (c === 'full' ? 'face' : 'full'))}
                    style={[st.chip, closeup === 'face' && st.chipActive]}
                  >
                    <Text style={[st.chipText, closeup === 'face' && st.chipTextActive]}>
                      View: {closeup === 'face' ? 'Face Crop' : 'Full Body'}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-toggle-animate"
                    onPress={() => setAnimateMatrix((a) => !a)}
                    style={[st.chip, animateMatrix && st.chipActive]}
                  >
                    <Text style={[st.chipText, animateMatrix && st.chipTextActive]}>
                      {animateMatrix ? 'Live Motion ON' : 'Static (Crisp Audit)'}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            {/* 6 Animals Side-by-Side Wearing Identical Combo */}
            <View style={st.fitMatrixGrid} testID="rig-studio-fit-matrix">
              {CHARACTERS.map((char) => {
                const check = validateCharacterSockets(char);
                return (
                  <View
                    key={char.id}
                    testID={`rig-studio-fit-${char.id}`}
                    style={st.fitCard}
                  >
                    <View style={st.fitStage}>
                      <SkeletalRigRenderer
                        character={char}
                        equipped={equippedCombo}
                        size={124}
                        animate={animateMatrix}
                        closeup={closeup}
                        showShadow={closeup === 'full'}
                        testID={`rig-studio-rig-${char.id}`}
                      />
                    </View>
                    <Text style={st.fitCharName}>{char.name}</Text>
                    <Text style={st.fitSocketLine}>
                      eyes({char.sockets.eyes.eyeSpan}) · neck({char.sockets.neck.width}) · hatW({char.sockets.hat.bandWidth})
                    </Text>
                    <View
                      style={[
                        st.socketPill,
                        check.valid ? st.socketPillOk : st.socketPillErr,
                      ]}
                    >
                      <Text style={st.socketPillText}>
                        {check.valid ? `OK · ear:${char.sockets.hat.earMode}` : `ERR (${check.errors.length})`}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* All 6 Per-Slot Cosmetic Pickers */}
            <SlotPickerPanel
              title={`HATS (${STUDIO_HATS.length})`}
              items={STUDIO_HATS}
              selectedId={hatId}
              onSelect={setHatId}
              testIdPrefix="rig-studio-pick-hat"
            />
            <SlotPickerPanel
              title={`EYEWEAR (${STUDIO_EYEWEAR.length})`}
              items={STUDIO_EYEWEAR}
              selectedId={eyewearId}
              onSelect={setEyewearId}
              testIdPrefix="rig-studio-pick-eyewear"
            />
            <SlotPickerPanel
              title={`NECKWEAR — BANDANAS, SCARVES & COLLARS (${STUDIO_NECK.length})`}
              items={STUDIO_NECK}
              selectedId={neckId}
              onSelect={setNeckId}
              testIdPrefix="rig-studio-pick-neck"
            />
            <SlotPickerPanel
              title={`OUTFITS (${STUDIO_OUTFITS.length})`}
              items={STUDIO_OUTFITS}
              selectedId={outfitId}
              onSelect={setOutfitId}
              testIdPrefix="rig-studio-pick-outfit"
            />
            <SlotPickerPanel
              title={`CAPES & BACK BLING (${STUDIO_CAPES.length})`}
              items={STUDIO_CAPES}
              selectedId={capeId}
              onSelect={setCapeId}
              testIdPrefix="rig-studio-pick-cape"
            />
            <SlotPickerPanel
              title={`HANDHELD PROPS (${STUDIO_PROPS.length})`}
              items={STUDIO_PROPS}
              selectedId={propId}
              onSelect={setPropId}
              testIdPrefix="rig-studio-pick-prop"
            />
          </>
        )}

        {/* TAB 3: ALL 10 SWAPPABLE EYE STYLES + FULL 23-GAMEPLAY EMOTION SHEET */}
        {tab === 'emotions' && (
          <>
            <View style={st.panel}>
              <Text style={st.panelTitle}>
                SELECT SPECIES FOR 10 EYE STYLES &amp; 23-EMOTION SHEET
              </Text>
              <View style={st.chipRow}>
                {CHARACTERS.map((char) => {
                  const isOn = char.id === emotionCharId;
                  return (
                    <TouchableOpacity
                      key={char.id}
                      testID={`rig-studio-emo-char-${char.id}`}
                      onPress={() => setEmotionCharId(char.id)}
                      style={[st.chip, isOn && st.chipActive]}
                    >
                      <Text style={[st.chipText, isOn && st.chipTextActive]}>{char.name}</Text>
                    </TouchableOpacity>
                  );
                })}
                <TouchableOpacity
                  testID="rig-studio-emo-toggle-shades"
                  onPress={() => setEmotionWearCombo((v) => !v)}
                  style={[st.chip, emotionWearCombo && st.chipActive]}
                >
                  <Text style={[st.chipText, emotionWearCombo && st.chipTextActive]}>
                    {emotionWearCombo ? 'Hat + Shades + Neck ON' : 'Test With Hat + Shades + Neck'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Section 3A: All 10 Swappable Mashimaro Eye Styles */}
            <View style={st.panel}>
              <Text style={st.panelTitle}>
                10 SWAPPABLE EYE STYLES ON {emotionCharacter.name.toUpperCase()} (SIGNATURE:{' '}
                {(EYE_STYLES_BY_ID[emotionCharacter.defaultEyeStyle]?.name ?? '').toUpperCase()})
              </Text>
              <View style={st.emotionSheetGrid} testID="rig-studio-eye-styles">
                {EYE_STYLES.map((eye) => {
                  const isSig = emotionCharacter.defaultEyeStyle === eye.id;
                  return (
                    <View
                      key={eye.id}
                      testID={`rig-studio-eye-${eye.id}`}
                      style={[st.emotionCell, isSig && st.signatureCell]}
                    >
                      <View style={st.emotionRigBox}>
                        <SkeletalRigRenderer
                          character={emotionCharacter}
                          eyeStyle={eye.id}
                          size={88}
                          animate={false}
                          blinkStageOverride={0}
                          showShadow
                        />
                      </View>
                      <Text style={st.emotionLabel} numberOfLines={1}>
                        {eye.name}
                        {isSig ? ' ★' : ''}
                      </Text>
                      <Text style={st.emotionIdText}>{eye.id}</Text>
                      <Text style={st.emotionTriggerText} numberOfLines={2}>
                        {eye.tagline}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Section 3B: Full 23 Gameplay Emotions */}
            <View style={st.panel}>
              <Text style={st.panelTitle}>
                ALL {EMOTION_LIST.length} GAMEPLAY EMOTIONS ON {emotionCharacter.name.toUpperCase()}
              </Text>
              <View style={st.emotionSheetGrid} testID="rig-studio-emotion-sheet">
                {EMOTION_LIST.map((meta) => (
                  <View
                    key={meta.id}
                    testID={`rig-studio-emotion-${meta.id}`}
                    style={st.emotionCell}
                  >
                    <View style={st.emotionRigBox}>
                      <SkeletalRigRenderer
                        character={emotionCharacter}
                        equipped={emotionEquipped}
                        size={88}
                        emotion={meta.id}
                        animate={false}
                        blinkStageOverride={0}
                        showShadow
                      />
                    </View>
                    <View style={st.emotionLabelRow}>
                      <View style={[st.emoDot, { backgroundColor: meta.accentColor }]} />
                      <Text style={st.emotionLabel} numberOfLines={1}>
                        {meta.label}
                      </Text>
                    </View>
                    <Text style={st.emotionIdText}>{meta.id}</Text>
                    <Text style={st.emotionTriggerText} numberOfLines={2}>
                      {meta.gameplayTrigger}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </>
        )}

        {/* TAB 4: EMOTE & SILHOUETTE AUDIT */}
        {tab === 'emotes_silhouette' && (
          <>
            <View style={st.panel}>
              <Text style={st.panelTitle}>REUSABLE CROSS-CHARACTER EMOTES ({EMOTES.length})</Text>
              <View style={st.chipRow}>
                {EMOTES.map((em) => {
                  const isOn = em.id === emoteId;
                  return (
                    <TouchableOpacity
                      key={em.id}
                      testID={`rig-studio-emote-${em.id}`}
                      onPress={() => {
                        setEmoteId(em.id);
                        setEmotePlayId((n) => n + 1);
                      }}
                      style={[st.chip, isOn && st.chipActive]}
                    >
                      <Text style={[st.chipText, isOn && st.chipTextActive]}>{em.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={st.chipRow}>
                <TouchableOpacity
                  testID="rig-studio-emote-live"
                  onPress={() => {
                    setEmoteScrub(null);
                    setEmotePlayId((n) => n + 1);
                  }}
                  style={[st.presetBtn, emoteScrub === null && st.presetBtnActive]}
                >
                  <Text
                    style={[
                      st.presetBtnText,
                      emoteScrub === null && st.chipTextActive,
                    ]}
                  >
                    Play Live
                  </Text>
                </TouchableOpacity>
                {SCRUB_STOPS.map((stop) => {
                  const isOn = emoteScrub === stop;
                  return (
                    <TouchableOpacity
                      key={stop}
                      testID={`rig-studio-scrub-${Math.round(stop * 100)}`}
                      onPress={() => setEmoteScrub(stop)}
                      style={[st.chip, isOn && st.chipActive]}
                    >
                      <Text style={[st.chipText, isOn && st.chipTextActive]}>
                        Scrub {Math.round(stop * 100)}%
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {(
                  [
                    { id: 'full', label: 'Full 6-Slot' },
                    { id: 'doc', label: 'Doc Look' },
                    { id: 'bare', label: 'Bare' },
                  ] as const
                ).map((mode) => (
                  <TouchableOpacity
                    key={mode.id}
                    testID={`rig-studio-emote-outfit-${mode.id}`}
                    onPress={() => setEmoteOutfitMode(mode.id)}
                    style={[st.chip, emoteOutfitMode === mode.id && st.chipActive]}
                  >
                    <Text
                      style={[
                        st.chipText,
                        emoteOutfitMode === mode.id && st.chipTextActive,
                      ]}
                    >
                      {mode.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={st.fitMatrixGrid} testID="rig-studio-emote-matrix">
              {CHARACTERS.map((char) => {
                const docLook = buildDocReferenceLook(char.id);
                const emoteEquipped =
                  emoteOutfitMode === 'full'
                    ? equippedCombo
                    : emoteOutfitMode === 'doc'
                      ? docLook.equipped
                      : undefined;
                const emoteColorOverrides =
                  emoteOutfitMode === 'doc' ? docLook.colorOverrides : undefined;
                return (
                  <View key={char.id} style={st.fitCard}>
                    <View style={st.fitStage}>
                      <SkeletalRigRenderer
                        character={char}
                        equipped={emoteEquipped}
                        colorOverrides={emoteColorOverrides}
                        size={116}
                        emote={activeEmote}
                        emotePlayId={emotePlayId}
                        scrubEmoteProgress={emoteScrub ?? undefined}
                        animate={emoteScrub === null}
                        showShadow
                      />
                    </View>
                    <Text style={st.fitCharName}>{char.name}</Text>
                    <Text style={st.fitSocketLine}>
                      {activeEmote?.name} · {emoteScrub === null ? 'LIVE' : `${Math.round(emoteScrub * 100)}%`}
                    </Text>
                  </View>
                );
              })}
            </View>

            {/* Section 4B: Living Idle & Multi-Beat Combat Reactions Lab (for Critic & Motion QA!) */}
            <View style={st.panel} testID="rig-studio-motion-lab">
              <Text style={st.panelTitle}>
                LIVING SPECIES IDLE &amp; COMBAT REACTIONS LAB (SHOW SHADOW ON)
              </Text>
              <View style={st.chipRow}>
                <TouchableOpacity
                  testID="rig-studio-motion-char-all"
                  onPress={() => setMotionCharScope('all')}
                  style={[st.chip, motionCharScope === 'all' && st.chipActive]}
                >
                  <Text style={[st.chipText, motionCharScope === 'all' && st.chipTextActive]}>
                    All 6 Species
                  </Text>
                </TouchableOpacity>
                {CHARACTERS.map((char) => {
                  const isOn = motionCharScope === char.id;
                  return (
                    <TouchableOpacity
                      key={char.id}
                      testID={`rig-studio-motion-char-${char.id}`}
                      onPress={() => setMotionCharScope(char.id)}
                      style={[st.chip, isOn && st.chipActive]}
                    >
                      <Text style={[st.chipText, isOn && st.chipTextActive]}>{char.name}</Text>
                    </TouchableOpacity>
                  );
                })}
                {(
                  [
                    { id: 'bare', label: 'Bare' },
                    { id: 'doc', label: 'Doc Look' },
                    { id: 'full', label: 'Full 6-Slot' },
                  ] as const
                ).map((mode) => (
                  <TouchableOpacity
                    key={mode.id}
                    testID={`rig-studio-motion-outfit-${mode.id}`}
                    onPress={() => setMotionOutfitMode(mode.id)}
                    style={[st.chip, motionOutfitMode === mode.id && st.chipActive]}
                  >
                    <Text
                      style={[
                        st.chipText,
                        motionOutfitMode === mode.id && st.chipTextActive,
                      ]}
                    >
                      {mode.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={st.chipRow}>
                <TouchableOpacity
                  testID="rig-studio-react-idle"
                  onPress={() => triggerStudioReaction(null)}
                  style={[st.presetBtn, motionReaction === null && st.presetBtnActive]}
                >
                  <Text
                    style={[
                      st.presetBtnText,
                      motionReaction === null && st.chipTextActive,
                    ]}
                  >
                    Living Idle
                  </Text>
                </TouchableOpacity>
                {STUDIO_REACTIONS.map((item) => {
                  const isOn = motionReaction?.type === item.type;
                  return (
                    <TouchableOpacity
                      key={item.type}
                      testID={`rig-studio-react-${item.type}`}
                      onPress={() => triggerStudioReaction(item.type)}
                      style={[st.presetBtn, isOn && st.presetBtnActive]}
                    >
                      <Text style={[st.presetBtnText, isOn && st.chipTextActive]}>
                        {item.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={st.fitMatrixGrid} testID="rig-studio-motion-stage">
                {(motionCharScope === 'all'
                  ? CHARACTERS
                  : [CHARACTERS_BY_ID[motionCharScope] ?? CHARACTERS[0]]
                ).map((char) => {
                  const docLook = buildDocReferenceLook(char.id);
                  const stageEquipped =
                    motionOutfitMode === 'full'
                      ? equippedCombo
                      : motionOutfitMode === 'doc'
                        ? docLook.equipped
                        : undefined;
                  const stageColors =
                    motionOutfitMode === 'doc' ? docLook.colorOverrides : undefined;
                  const isFocus = motionCharScope !== 'all';
                  return (
                    <View
                      key={char.id}
                      testID={`rig-studio-motion-card-${char.id}`}
                      style={[st.fitCard, isFocus && st.focusMotionCard]}
                    >
                      <View style={[st.fitStage, isFocus && st.focusMotionStage]}>
                        <SkeletalRigRenderer
                          character={char}
                          equipped={stageEquipped}
                          colorOverrides={stageColors}
                          size={isFocus ? 196 : 124}
                          mood="idle"
                          reaction={motionReaction}
                          animate
                          showShadow
                          testID={`rig-studio-motion-rig-${char.id}`}
                        />
                      </View>
                      <Text style={st.fitCharName}>{char.name}</Text>
                      <Text style={st.fitSocketLine}>
                        {motionReaction ? `Reaction: ${motionReaction.type} (#${motionReaction.id})` : 'Living Idle · Live'}
                      </Text>
                    </View>
                  );
                })}
              </View>
            </View>

            {/* Solid-Black #121212 Silhouette Audit (36px HUD vs 88px Studio) */}
            <View style={st.panel} testID="rig-studio-silhouette-audit">
              <View style={st.panelHeadRow}>
                <Text style={st.panelTitle}>
                  SOLID-BLACK #121212 SILHOUETTE AUDIT (36PX HUD VS 88PX STUDIO)
                </Text>
                <TouchableOpacity
                  testID="rig-studio-silhouette-dressed-toggle"
                  onPress={() => setSilhouetteDressed((v) => !v)}
                  style={[st.chip, silhouetteDressed && st.chipActive]}
                >
                  <Text style={[st.chipText, silhouetteDressed && st.chipTextActive]}>
                    {silhouetteDressed ? 'Dressed Silhouette' : 'Bare Silhouette'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={st.silhouetteRow}>
                {CHARACTERS.map((char) => (
                  <View
                    key={char.id}
                    testID={`rig-studio-sil-${char.id}`}
                    style={st.silhouetteCell}
                  >
                    <View style={st.silhouettePair}>
                      <SkeletalRigRenderer
                        character={char}
                        equipped={silhouetteDressed ? equippedCombo : undefined}
                        size={36}
                        animate={false}
                        silhouette
                      />
                      <SkeletalRigRenderer
                        character={char}
                        equipped={silhouetteDressed ? equippedCombo : undefined}
                        size={88}
                        animate={false}
                        silhouette
                      />
                    </View>
                    <Text style={st.fitCharName}>{char.name}</Text>
                    <Text style={st.fitSocketLine}>36px · 88px</Text>
                  </View>
                ))}
              </View>
            </View>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const SlotPickerPanel: React.FC<{
  title: string;
  items: readonly CosmeticItemDef[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  testIdPrefix: string;
}> = ({ title, items, selectedId, onSelect, testIdPrefix }) => (
  <View style={st.panel}>
    <Text style={st.panelTitle}>{title}</Text>
    <View style={st.chipRow}>
      <TouchableOpacity
        testID={`${testIdPrefix}-none`}
        onPress={() => onSelect(null)}
        style={[st.chip, selectedId === null && st.chipActive]}
      >
        <Text style={[st.chipText, selectedId === null && st.chipTextActive]}>None</Text>
      </TouchableOpacity>
      {items.map((item) => {
        const isOn = selectedId === item.id;
        return (
          <TouchableOpacity
            key={item.id}
            testID={`${testIdPrefix}-${item.id}`}
            onPress={() => onSelect(item.id)}
            style={[st.chip, isOn && st.chipActive]}
          >
            <Text style={[st.chipText, isOn && st.chipTextActive]}>{item.name}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  </View>
);

const st = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.paperBeige,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.actionYellow,
    borderBottomWidth: 2.5,
    borderBottomColor: INK,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.ivoryCard,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.3,
    color: INK,
    opacity: 0.72,
  },
  title: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1,
    color: INK,
  },
  storeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  storeBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  tabRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  tabBtn: {
    flexGrow: 1,
    minWidth: 140,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
  },
  tabBtnActive: {
    backgroundColor: COLORS.tealSurface,
  },
  tabBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: INK,
  },
  tabBtnTextActive: {
    color: COLORS.canvasWhite,
  },
  scrollBody: {
    padding: 14,
    gap: 12,
    maxWidth: 1160,
    width: '100%',
    alignSelf: 'center',
  },
  panel: {
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderColor: INK,
    padding: 12,
    gap: 8,
  },
  panelHeadRow: {
    gap: 8,
  },
  panelTitle: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: INK,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  chip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderColor: INK,
    backgroundColor: COLORS.paperBeige,
  },
  chipActive: {
    backgroundColor: COLORS.tealSurface,
  },
  chipText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: INK,
  },
  chipTextActive: {
    color: COLORS.canvasWhite,
  },
  presetBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: INK,
    backgroundColor: COLORS.actionYellow,
  },
  presetBtnActive: {
    backgroundColor: COLORS.tealSurface,
  },
  presetBtnText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
  },
  bareRosterGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  bareCard: {
    width: 178,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 10,
    alignItems: 'center',
    gap: 4,
  },
  bareStage: {
    width: 162,
    height: 166,
    paddingTop: 8,
    borderRadius: 10,
    backgroundColor: '#F3E9D8',
    borderWidth: 1.5,
    borderColor: '#D6C8B4',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'visible',
  },
  bareRigFrame: {
    width: 148,
    height: 148,
    position: 'relative',
    overflow: 'visible',
  },
  guideOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 148,
    height: 148,
  },
  guideLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    opacity: 0.6,
  },
  guideCrown: {
    borderTopColor: '#D97706',
  },
  guideEyes: {
    borderTopColor: '#0D9488',
  },
  guideNeck: {
    borderTopColor: '#DC2626',
  },
  fitMatrixGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  fitCard: {
    width: 172,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 10,
    alignItems: 'center',
    gap: 4,
  },
  fitStage: {
    width: 142,
    height: 144,
    paddingTop: 8,
    borderRadius: 10,
    backgroundColor: '#F3E9D8',
    borderWidth: 1,
    borderColor: '#D6C8B4',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  focusMotionCard: {
    width: 256,
  },
  focusMotionStage: {
    width: 224,
    height: 226,
    paddingTop: 10,
  },
  fitCharName: {
    fontSize: 13,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  fitSocketLine: {
    fontSize: 9.5,
    fontFamily: MONO_FONT,
    color: INK,
    opacity: 0.72,
    textAlign: 'center',
  },
  socketPill: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderWidth: 1,
    borderColor: INK,
  },
  socketPillOk: {
    backgroundColor: '#CCFBF1',
  },
  socketPillErr: {
    backgroundColor: '#FEE2E2',
  },
  socketPillText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: INK,
  },
  emotionSheetGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  emotionCell: {
    width: 152,
    backgroundColor: COLORS.ivoryCard,
    borderRadius: RADIUS.module,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    padding: 8,
    alignItems: 'center',
    gap: 3,
  },
  signatureCell: {
    backgroundColor: '#FFFBEB',
    borderColor: COLORS.tealSurface,
  },
  emotionRigBox: {
    width: 96,
    height: 96,
    borderRadius: 10,
    backgroundColor: '#F3E9D8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emotionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    maxWidth: '100%',
  },
  emoDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: INK,
    flexShrink: 0,
  },
  emotionLabel: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '900',
    color: INK,
    textAlign: 'center',
  },
  emotionIdText: {
    fontSize: 9.5,
    fontFamily: MONO_FONT,
    color: COLORS.tealSurface,
    fontWeight: '700',
  },
  emotionTriggerText: {
    fontSize: 9.5,
    lineHeight: 13,
    color: INK,
    opacity: 0.72,
    textAlign: 'center',
  },
  silhouetteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  silhouetteCell: {
    width: 162,
    backgroundColor: COLORS.paperBeige,
    borderRadius: RADIUS.button,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 8,
    alignItems: 'center',
    gap: 4,
  },
  silhouettePair: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 8,
    minHeight: 92,
  },
});
