/**
 * /dev/rig-studio — Visual Fit-Matrix, 23-Emotion Sheet & Emote/Silhouette Audit Studio.
 *
 * Strictly development-only (guarded by `app/dev/_layout.tsx` + Metro production blockList).
 * Gives developers and automated Playwright QA instant visual inspection across all 6
 * playable fighters × every cosmetic slot × all 23 gameplay emotions × all 8 emotes ×
 * solid-black `#121212` silhouettes!
 */
import React, { useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Icon from '@/components/Icon';
import { useWardrobe } from '@/context/WardrobeContext';
import { COLORS, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import {
  EMOTION_LIST,
  SkeletalRigRenderer,
  validateCharacterSockets,
  type CosmeticItemDef,
  type CosmeticSlot,
  type RigCharacterId,
} from '@/rig';
import { CHARACTERS, CHARACTERS_BY_ID } from '@/rig/characters';
import {
  CAPES,
  COSMETICS_BY_ID,
  EYEWEAR,
  HATS,
  OUTFITS,
  PROPS,
} from '@/rig/cosmetics';
import { EMOTES } from '@/rig/emotes';

type RigStudioTab = 'fit_matrix' | 'emotions' | 'emotes_silhouette';

const INK = COLORS.slateCharcoal;

const SCRUB_STOPS = [0, 0.25, 0.5, 0.75, 1] as const;

export default function DevRigStudioPage() {
  const { openStyleStore } = useWardrobe();
  const [tab, setTab] = useState<RigStudioTab>('fit_matrix');

  // Fit Matrix state — defaults to signature full combo (Sunglasses + Hat + Outfit + Cape)
  const [hatId, setHatId] = useState<string | null>(HATS[0]?.id ?? null);
  const [eyewearId, setEyewearId] = useState<string | null>(EYEWEAR[0]?.id ?? null);
  const [outfitId, setOutfitId] = useState<string | null>(OUTFITS[0]?.id ?? null);
  const [capeId, setCapeId] = useState<string | null>(CAPES[0]?.id ?? null);
  const [propId, setPropId] = useState<string | null>(PROPS[0]?.id ?? null);
  const [closeup, setCloseup] = useState<'full' | 'face'>('full');
  const [animateMatrix, setAnimateMatrix] = useState(false);

  // Emotion Sheet state
  const [emotionCharId, setEmotionCharId] = useState<RigCharacterId>('orange_tabby');
  const [emotionWearShades, setEmotionWearShades] = useState(false);

  // Emote & Silhouette Audit state
  const [emoteId, setEmoteId] = useState<string>(EMOTES[0]?.id ?? '');
  const [emoteScrub, setEmoteScrub] = useState<number | null>(0.35);
  const [emotePlayId, setEmotePlayId] = useState(1);
  const [silhouetteDressed, setSilhouetteDressed] = useState(false);

  const equippedCombo = useMemo<Partial<Record<CosmeticSlot, CosmeticItemDef | null>>>(
    () => ({
      hat: hatId ? COSMETICS_BY_ID[hatId] ?? null : null,
      eyewear: eyewearId ? COSMETICS_BY_ID[eyewearId] ?? null : null,
      outfit: outfitId ? COSMETICS_BY_ID[outfitId] ?? null : null,
      cape: capeId ? COSMETICS_BY_ID[capeId] ?? null : null,
      prop: propId ? COSMETICS_BY_ID[propId] ?? null : null,
    }),
    [hatId, eyewearId, outfitId, capeId, propId]
  );

  const activeEmote = useMemo(
    () => EMOTES.find((e) => e.id === emoteId) ?? EMOTES[0] ?? null,
    [emoteId]
  );

  const emotionCharacter = CHARACTERS_BY_ID[emotionCharId];
  const emotionEquipped = useMemo<Partial<Record<CosmeticSlot, CosmeticItemDef | null>>>(
    () =>
      emotionWearShades
        ? {
            hat: HATS[0] ?? null,
            eyewear: EYEWEAR[0] ?? null,
          }
        : {},
    [emotionWearShades]
  );

  const applyPreset = (preset: 'full' | 'shades' | 'hat_shades' | 'bare') => {
    switch (preset) {
      case 'full':
        setHatId(HATS[0]?.id ?? null);
        setEyewearId(EYEWEAR[0]?.id ?? null);
        setOutfitId(OUTFITS[0]?.id ?? null);
        setCapeId(CAPES[0]?.id ?? null);
        setPropId(PROPS[0]?.id ?? null);
        break;
      case 'shades':
        setHatId(null);
        setEyewearId(EYEWEAR[0]?.id ?? null);
        setOutfitId(null);
        setCapeId(null);
        setPropId(null);
        break;
      case 'hat_shades':
        setHatId(HATS[0]?.id ?? null);
        setEyewearId(EYEWEAR[0]?.id ?? null);
        setOutfitId(null);
        setCapeId(null);
        setPropId(null);
        break;
      case 'bare':
        setHatId(null);
        setEyewearId(null);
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
            SKELETAL RIG &amp; FIT-MATRIX STUDIO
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

      {/* Main Section Tabs */}
      <View style={st.tabRow}>
        {(
          [
            { id: 'fit_matrix', label: '1. 6x Fit Matrix' },
            { id: 'emotions', label: `2. Emotions (${EMOTION_LIST.length})` },
            { id: 'emotes_silhouette', label: '3. Emotes & Silhouettes' },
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
              <Text style={[st.tabBtnText, isOn && st.tabBtnTextActive]}>{t.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView contentContainerStyle={st.scrollBody}>
        {/* TAB 1: 6x COSMETIC FIT MATRIX */}
        {tab === 'fit_matrix' && (
          <>
            {/* Preset & Framing Bar */}
            <View style={st.panel}>
              <View style={st.panelHeadRow}>
                <Text style={st.panelTitle}>FIT-MATRIX PRESETS &amp; CONTROLS</Text>
                <View style={st.chipRow}>
                  <TouchableOpacity
                    testID="rig-studio-preset-full"
                    onPress={() => applyPreset('full')}
                    style={st.presetBtn}
                  >
                    <Text style={st.presetBtnText}>Full Outfit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    testID="rig-studio-preset-hat-shades"
                    onPress={() => applyPreset('hat_shades')}
                    style={st.presetBtn}
                  >
                    <Text style={st.presetBtnText}>Hat + Shades</Text>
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
                      eyes({char.sockets.eyes.eyeSpan}) · templeX({char.sockets.eyes.templeX}) · hatW({char.sockets.hat.bandWidth})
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

            {/* Per-Slot Cosmetic Pickers */}
            <SlotPickerPanel
              title={`EYEWEAR (${EYEWEAR.length})`}
              items={EYEWEAR}
              selectedId={eyewearId}
              onSelect={setEyewearId}
              testIdPrefix="rig-studio-pick-eyewear"
            />
            <SlotPickerPanel
              title={`HATS (${HATS.length})`}
              items={HATS}
              selectedId={hatId}
              onSelect={setHatId}
              testIdPrefix="rig-studio-pick-hat"
            />
            <SlotPickerPanel
              title={`OUTFITS (${OUTFITS.length})`}
              items={OUTFITS}
              selectedId={outfitId}
              onSelect={setOutfitId}
              testIdPrefix="rig-studio-pick-outfit"
            />
            <SlotPickerPanel
              title={`CAPES & BACK BLING (${CAPES.length})`}
              items={CAPES}
              selectedId={capeId}
              onSelect={setCapeId}
              testIdPrefix="rig-studio-pick-cape"
            />
            <SlotPickerPanel
              title={`HANDHELD PROPS (${PROPS.length})`}
              items={PROPS}
              selectedId={propId}
              onSelect={setPropId}
              testIdPrefix="rig-studio-pick-prop"
            />
          </>
        )}

        {/* TAB 2: FULL 23-GAMEPLAY EMOTION SHEET */}
        {tab === 'emotions' && (
          <>
            <View style={st.panel}>
              <Text style={st.panelTitle}>SELECT SPECIES FOR FULL 23-EMOTION SHEET</Text>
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
                  onPress={() => setEmotionWearShades((v) => !v)}
                  style={[st.chip, emotionWearShades && st.chipActive]}
                >
                  <Text style={[st.chipText, emotionWearShades && st.chipTextActive]}>
                    {emotionWearShades ? 'Hat + Shades ON' : 'Test With Hat + Shades'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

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
          </>
        )}

        {/* TAB 3: EMOTE & SILHOUETTE AUDIT */}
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
              </View>
            </View>

            <View style={st.fitMatrixGrid} testID="rig-studio-emote-matrix">
              {CHARACTERS.map((char) => (
                <View key={char.id} style={st.fitCard}>
                  <View style={st.fitStage}>
                    <SkeletalRigRenderer
                      character={char}
                      equipped={equippedCombo}
                      size={112}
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
              ))}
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
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: COLORS.ivoryCard,
    borderBottomWidth: 2,
    borderBottomColor: INK,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 7,
    paddingHorizontal: 6,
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
    fontSize: 12,
    fontWeight: '800',
    color: INK,
  },
  tabBtnTextActive: {
    color: COLORS.canvasWhite,
  },
  scrollBody: {
    padding: 14,
    gap: 12,
    maxWidth: 1120,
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
  fitMatrixGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  fitCard: {
    width: 170,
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
    width: 132,
    height: 132,
    borderRadius: 10,
    backgroundColor: COLORS.paperBeige,
    borderWidth: 1,
    borderColor: '#D6CFC4',
    alignItems: 'center',
    justifyContent: 'center',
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
  emotionRigBox: {
    width: 96,
    height: 96,
    borderRadius: 10,
    backgroundColor: COLORS.paperBeige,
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
  },
  emotionLabel: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '900',
    color: INK,
  },
  emotionIdText: {
    fontSize: 9.5,
    fontFamily: MONO_FONT,
    color: COLORS.tealSurface,
    fontWeight: '700',
  },
  emotionTriggerText: {
    fontSize: 10,
    lineHeight: 13,
    color: INK,
    opacity: 0.74,
    textAlign: 'center',
  },
  silhouetteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    justifyContent: 'center',
  },
  silhouetteCell: {
    width: 158,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: INK,
    padding: 8,
    alignItems: 'center',
    gap: 4,
  },
  silhouettePair: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
  },
});
