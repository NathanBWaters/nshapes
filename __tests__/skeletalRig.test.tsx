import React from 'react';
import { render } from '@testing-library/react-native';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import {
  ALL_RIG_BONES, CHARACTER_NAME_TO_RIG_ID, COSMETIC_SLOTS, EMOTION_LIST, EMOTION_META,
  EYE_STYLES, EYE_STYLES_BY_ID, EYE_STYLE_IDS, MANNEQUIN, RIG_CHARACTER_IDS, RIG_EMOTION_IDS,
  RIG_ID_TO_CHARACTER_NAME, RIG_REACTION_HOLD_MS, SkeletalRigRenderer, VFX_CODE, WARDROBE_CATALOG,
  computeCapeFit, computeEyewearFit, computeHatFit, computeNeckFit, computeOutfitFit, computePropFit,
  evaluateEmoteEasing, getCharacterNameForRigId, getEyeStyleById, isEmotionBlinkable, isPlayableRigCharacter,
  isValidEyeStyleId, legacyExpressionToEmotion, migrateLegacyCharacterName, migrateLegacyRigCharacterId,
  resolveBonePivots, resolveEyeStyle, resolveLoadoutToRigProps, resolveMouthSocket, resolveRigCharacterId,
  resolveRigEmotion, sampleEmotePose, validateCharacterSockets,
} from '@/rig';
import type { CosmeticItemDef, CosmeticSlot, EyeStyleId, RigEmotionId, RigReactionType, RigShapeSpec } from '@/rig';
import { CHARACTERS, CHARACTERS_BY_ID, findCharacterAppearance, getCharacterAppearance } from '@/rig/characters';
import { cubicRibbonPath, splineRibbonPath, taperedSpiralPath, taperedWaveMouthPath, taperedWidth } from '@/rig/ink';
import { CAPES, COSMETICS, COSMETICS_BY_ID, COSMETICS_BY_SLOT, EYEWEAR, HATS, NECKWEAR, NECKWEAR_BY_ID, OUTFITS, PROPS, getCosmeticById, getCosmeticsForSlot, resolveCosmeticColors } from '@/rig/cosmetics';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { EMOTES, EMOTES_BY_ID, getEmoteById } from '@/rig/emotes';
import { CHARACTERS as GAME_CHARACTERS } from '@/utils/gameDefinitions';
import { walkJson, type JsonTreeNode } from './testUtils/audioFxTestHarness';

/** `memo` wraps the component; the test renderer finds the one inside. */
const PaintedImage = (Nb3Image as unknown as { type: typeof Nb3Image }).type;

const mockWithTiming = jest.fn();
const mockWithDelay = jest.fn();
const mockWithRepeat = jest.fn();
const mockWithSequence = jest.fn();
const mockWithSpring = jest.fn();
const mockCancelAnimation = jest.fn();

let mockAppActive = true;
let mockReducedMotion = false;
let mockFrameCallbackStates: boolean[] = [];
let mockCapturedFrameCallbacks: { cb: (info: { timeSincePreviousFrame: number | null }) => void; active: boolean; label: string }[] = [];

jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => mockAppActive }));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: (cb: (info: { timeSincePreviousFrame: number | null }) => void, autostart = true, label = '') => {
    const active = Boolean(autostart) && mockAppActive;
    mockFrameCallbackStates.push(active);
    mockCapturedFrameCallbacks.push({ cb, active, label });
    return { setActive: jest.fn(), callbackId: 0, isActive: active };
  },
}));
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true, ...actual, default: actual.default ?? actual,
    withTiming: (...a: unknown[]) => { mockWithTiming(...a); return actual.withTiming(...a); },
    withDelay: (...a: unknown[]) => { mockWithDelay(...a); return actual.withDelay(...a); },
    withRepeat: (...a: unknown[]) => { mockWithRepeat(...a); return actual.withRepeat(...a); },
    withSequence: (...a: unknown[]) => { mockWithSequence(...a); return actual.withSequence(...a); },
    withSpring: (...a: unknown[]) => { mockWithSpring(...a); return actual.withSpring(...a); },
    cancelAnimation: (...a: unknown[]) => { mockCancelAnimation(...a); return actual.cancelAnimation(...a); },
  };
});

const BAD_NUM_TOKEN_RE = /\b(NaN|Infinity|undefined)\b/;
const allFinite = (...nums: number[]) => nums.every(Number.isFinite);

function assertShapesValid(shapes: readonly RigShapeSpec[], context: string): number {
  let count = 0;
  for (const s of shapes) {
    count += 1;
    if ('transform' in s && s.transform !== undefined) expect(s.transform).not.toMatch(BAD_NUM_TOKEN_RE);
    if (s.kind === 'group') { count += assertShapesValid(s.children, `${context}>group`); continue; }
    if (s.kind === 'rim') { expect(s.d).not.toMatch(BAD_NUM_TOKEN_RE); continue; }
    const ok =
      s.kind === 'path' ? s.d.length > 0 && !BAD_NUM_TOKEN_RE.test(s.d)
      : s.kind === 'circle' ? allFinite(s.cx, s.cy, s.r) && s.r >= 0
      : s.kind === 'ellipse' ? allFinite(s.cx, s.cy, s.rx, s.ry) && s.rx >= 0 && s.ry >= 0
      : s.kind === 'rect' ? allFinite(s.x, s.y, s.width, s.height) && s.width >= 0 && s.height >= 0
      : s.kind === 'polygon' ? s.points.length > 0 && !BAD_NUM_TOKEN_RE.test(s.points)
      : s.kind === 'line' ? allFinite(s.x1, s.y1, s.x2, s.y2)
      : s.kind === 'star' ? allFinite(s.cx, s.cy, s.outer, s.inner) && s.outer > 0 && s.inner > 0
      : allFinite(s.cx, s.cy, s.r) && s.r > 0;
    expect({ context, kind: s.kind, ok }).toEqual({ context, kind: s.kind, ok: true });
  }
  return count;
}

function assertRenderedTreeHasNoNaN(tree: JsonTreeNode | JsonTreeNode[] | null, label: string) {
  const badProps: string[] = [];
  walkJson(tree, node => {
    for (const [k, v] of Object.entries(node.props ?? {})) {
      if ((typeof v === 'number' && !Number.isFinite(v)) || (typeof v === 'string' && BAD_NUM_TOKEN_RE.test(v))) {
        badProps.push(`${node.type}.${k}=${v}`);
      }
    }
  });
  expect({ label, badProps }).toEqual({ label, badProps: [] });
}

function checkRigRender(props: React.ComponentProps<typeof SkeletalRigRenderer>, label: string): JsonTreeNode {
  const view = render(<SkeletalRigRenderer {...props} />);
  if (props.testID) expect(view.getByTestId(props.testID)).toBeTruthy();
  const tree = view.toJSON() as JsonTreeNode;
  assertRenderedTreeHasNoNaN(tree, label);
  view.unmount();
  return tree;
}

describe('2D Vector Skeletal Rig System (Phase 2 Mochi Plush)', () => {
  beforeEach(() => {
    mockAppActive = true; mockReducedMotion = false; mockFrameCallbackStates = []; mockCapturedFrameCallbacks = [];
    for (const fn of [mockWithTiming, mockWithDelay, mockWithRepeat, mockWithSequence, mockWithSpring, mockCancelAnimation]) fn.mockClear();
  });

  describe('1. Character Schema, Legacy Migration & Unified Front-Facing Mochi Socket Invariants', () => {
    it('registers all 15 playable fighters (incl. Panda, Axolotl, 8 +/- trade-off critters & Monkey), resolves legacy Badger/Pelican aliases, and passes socket validation', () => {
      expect(CHARACTERS).toHaveLength(15);
      expect(RIG_CHARACTER_IDS).toEqual([
        'orange_tabby', 'sly_fox', 'panda', 'emperor_penguin', 'corgi', 'axolotl', 'cairn_turtle', 'ember_tiger',
        'plump_pig', 'bandit_raccoon', 'crafty_platypus', 'chill_capybara', 'sleepy_sloth', 'march_hare', 'monkey',
      ]);
      expect(CHARACTERS.map(c => c.id)).toEqual([...RIG_CHARACTER_IDS]);

      for (const gameChar of GAME_CHARACTERS) {
        const rigId = resolveRigCharacterId(gameChar.name);
        expect(rigId).not.toBeNull();
        expect([isPlayableRigCharacter(gameChar.name), getCharacterNameForRigId(rigId!), CHARACTER_NAME_TO_RIG_ID[gameChar.name], RIG_ID_TO_CHARACTER_NAME[rigId!], findCharacterAppearance(gameChar.name)?.id])
          .toEqual([true, gameChar.name, rigId, gameChar.name, rigId]);
      }

      for (const [oldName, oldId, newId, newName] of [
        ['Badger', 'badger', 'panda', 'Panda'], ['Pelican', 'pelican', 'axolotl', 'Axolotl'],
        ['Cinder Drake', 'cinder_drake', 'ember_tiger', 'Ember Tiger'], ['Prism Frog', 'prism_frog', 'plump_pig', 'Plump Pig'],
        ['Mimic Octopus', 'mimic_octopus', 'crafty_platypus', 'Crafty Platypus'],
        ['Storm Jellyfish', 'storm_jellyfish', 'chill_capybara', 'Chill Capybara'], ['Snap Viper', 'snap_viper', 'sleepy_sloth', 'Sleepy Sloth'],
      ]) {
        expect([resolveRigCharacterId(oldName), resolveRigCharacterId(oldId), migrateLegacyCharacterName(oldName)]).toEqual([newId, newId, newName]);
      }
      expect([
        migrateLegacyRigCharacterId('badger'), migrateLegacyRigCharacterId('pelican'), findCharacterAppearance('Badger')?.id, findCharacterAppearance('Pelican')?.id,
        resolveRigCharacterId('Dozy Bunny'), resolveRigCharacterId('Ancient Dragon'), isPlayableRigCharacter('Junk Rat'), findCharacterAppearance('Junk Rat'), getCharacterAppearance('Unknown').id,
      ]).toEqual(['panda', 'axolotl', 'panda', 'axolotl', null, null, false, null, 'orange_tabby']);

      for (const char of CHARACTERS) {
        const val = validateCharacterSockets(char);
        expect({ id: char.id, valid: val.valid, errors: val.errors }).toEqual({ id: char.id, valid: true, errors: [] });
        expect(CHARACTERS_BY_ID[char.id] === char && isValidEyeStyleId(char.defaultEyeStyle) && allFinite(char.faceCrop.cx, char.faceCrop.cy) && char.faceCrop.scale >= 1).toBe(true);
        for (const pt of Object.values(resolveBonePivots(char))) expect(allFinite(pt.x, pt.y) && pt.x >= 0 && pt.x <= MANNEQUIN.viewBoxSize && pt.y >= 0 && pt.y <= MANNEQUIN.viewBoxSize).toBe(true);
        const mouth = resolveMouthSocket(char.sockets);
        expect(allFinite(mouth.x, mouth.y) && mouth.x >= 46 && mouth.x <= 54 && mouth.y >= 42 && mouth.y <= 53).toBe(true);
      }

      expect([
        CHARACTERS_BY_ID.sly_fox.defaultEyeStyle, CHARACTERS_BY_ID.orange_tabby.defaultEyeStyle, CHARACTERS_BY_ID.panda.defaultEyeStyle,
        CHARACTERS_BY_ID.panda.cheekStyle, CHARACTERS_BY_ID.emperor_penguin.defaultEyeStyle, CHARACTERS_BY_ID.corgi.defaultEyeStyle, CHARACTERS_BY_ID.axolotl.defaultEyeStyle,
      ]).toEqual(['happy_arcs', 'chill_lines', 'diamond_gleam', 'hashes', 'googly_wide', 'star_eyes', 'spiral_swirl']);
    });

    it('enforces tight unified front-facing head, eye, and neck alignment across all 6 mochi characters', () => {
      const span = (vals: number[]) => Math.max(...vals) - Math.min(...vals);
      for (const [vals, max] of [
        [CHARACTERS.map(c => c.sockets.hat.x), 2], [CHARACTERS.map(c => c.sockets.hat.y), 2.5], [CHARACTERS.map(c => c.sockets.hat.bandWidth), 4],
        [CHARACTERS.map(c => c.sockets.eyes.x), 2], [CHARACTERS.map(c => c.sockets.eyes.y), 2], [CHARACTERS.map(c => c.sockets.eyes.eyeSpan), 3],
        [CHARACTERS.map(c => c.sockets.neck.y), 2.5], [CHARACTERS.map(c => c.sockets.neck.width), 4],
      ] as [number[], number][]) expect(span(vals)).toBeLessThanOrEqual(max);

      for (const c of CHARACTERS) {
        expect(c.sockets.hat.x >= 48 && c.sockets.hat.x <= 52 && c.sockets.hat.y >= 19.5 && c.sockets.hat.y <= 24.5 && c.sockets.eyes.y >= 39.5 && c.sockets.eyes.y <= 44.5 && c.sockets.neck.y >= 55 && c.sockets.neck.y <= 60).toBe(true);
      }
    });

    it('fits symmetric front-facing 9-slice eyewear cleanly across all 6 mochi heads (left + right temples)', () => {
      for (const char of CHARACTERS) {
        const fit = computeEyewearFit(char.sockets.eyes);
        expect(fit.lensWidth / fit.lensHeight).toBeCloseTo(10.6 / 7.6, 1);
        expect(fit.templeEndX).toBeCloseTo(char.sockets.eyes.templeX, 1);
        expect(fit.bridgeEndX >= fit.bridgeStartX - 0.65 && fit.templeEndX < fit.templeStartX && fit.rightTempleEndX > fit.rightTempleStartX && fit.frameLeftX > 15 && fit.frameRightX < 85).toBe(true);
      }
    });

    it('computes finite, NaN-free parametric fit transforms for hats, neckwear, outfits, capes, and props on all 6 species', () => {
      expect([MANNEQUIN.bones.hips.y >= 88, ALL_RIG_BONES.length, CHARACTERS_BY_ID.panda.sockets.mouth?.kind, Boolean(CHARACTERS_BY_ID.emperor_penguin.parts.beakUpper), Boolean(CHARACTERS_BY_ID.emperor_penguin.parts.beakLower)])
        .toEqual([true, 16, 'panda_smile', true, true]);
      for (const b of ['neckSway', 'forearmBack', 'forearmFront'] as const) expect(ALL_RIG_BONES).toContain(b);
      for (const char of CHARACTERS) {
        for (const p of ['forearmBack', 'forearmFront', 'headBack', 'pawGesturesBack', 'pawGesturesFront'] as const) expect(char.parts[p]).toBeDefined();
        const [hat, neck, outfit, cape, prop] = [
          computeHatFit(char.sockets.hat), computeNeckFit(char.sockets.neck), computeOutfitFit(char.sockets.torso, char.sockets.neck),
          computeCapeFit(char.sockets.back, char.sockets.torso), computePropFit(char.sockets.handR),
        ];
        for (const t of [hat.transform, neck.transform, outfit.torsoTransform, outfit.neckTransform, cape.transform, prop.transform]) expect(t).not.toMatch(BAD_NUM_TOKEN_RE);
        expect(hat.scaleX >= 0.78 && hat.scaleX <= 1.45 && neck.scaleX >= 0.8 && neck.scaleX <= 1.48).toBe(true);
      }
    });
  });

  describe('2. Exhaustive 6-Slot Cosmetic, 10 Eye Styles & 8 Emote Catalog Audit', () => {
    it('marks every cosmetic, eye style, and emote 100% free with unique IDs and expected Phase 2 counts', () => {
      expect([COSMETIC_SLOTS, EYE_STYLE_IDS.length, EYE_STYLES.length, NECKWEAR_BY_ID.star_bandana?.slot]).toEqual([['hat', 'eyewear', 'neck', 'outfit', 'cape', 'prop'], 10, 10, 'neck']);
      for (const [list, min] of [[HATS, 17], [EYEWEAR, 7], [NECKWEAR, 6], [OUTFITS, 9], [CAPES, 6], [PROPS, 5], [COSMETICS, 50], [EMOTES, 8]] as const) expect(list.length).toBeGreaterThanOrEqual(min);
      for (const id of ['propeller_beanie', 'ribbed_knit_beanie', 'explorer_cap', 'sleepy_nightcap', 'tiny_green_fedora', 'perched_tangerine', 'star_bandana', 'striped_fringe_scarf', 'explorer_neckerchief', 'red_bell_collar', 'explorer_vest']) {
        expect(getCosmeticById(id)).not.toBeNull();
      }

      const seenCosmetics = new Set<string>();
      for (const slot of COSMETIC_SLOTS) {
        expect(getCosmeticsForSlot(slot)).toBe(COSMETICS_BY_SLOT[slot]);
        for (const item of COSMETICS_BY_SLOT[slot]) {
          expect([item.slot, item.free, seenCosmetics.has(item.id), getCosmeticById(item.id), COSMETICS_BY_ID[item.id]]).toEqual([slot, true, false, item, item]);
          seenCosmetics.add(item.id);
        }
      }
      expect([seenCosmetics.size, getCosmeticById('does-not-exist')]).toEqual([COSMETICS.length, null]);

      for (const eye of EYE_STYLES) expect([eye.free, EYE_STYLES_BY_ID[eye.id], getEyeStyleById(eye.id), resolveEyeStyle(CHARACTERS_BY_ID.orange_tabby, eye.id)]).toEqual([true, eye, eye, eye.id]);
      expect([resolveEyeStyle(CHARACTERS_BY_ID.panda, 'default'), resolveEyeStyle(CHARACTERS_BY_ID.axolotl, null), getEyeStyleById('nonexistent')]).toEqual(['diamond_gleam', 'spiral_swirl', null]);

      const seenEmotes = new Set<string>();
      for (const emote of EMOTES) {
        expect(emote.free && emote.durationMs >= 300 && emote.keyframes.length >= 2 && !seenEmotes.has(emote.id)).toBe(true);
        expect(RIG_EMOTION_IDS).toContain(emote.defaultEmotion);
        expect([getEmoteById(emote.id), EMOTES_BY_ID[emote.id]]).toEqual([emote, emote]);
        seenEmotes.add(emote.id);
      }
      expect([seenEmotes.size, getEmoteById('nonexistent'), WARDROBE_CATALOG.characters, WARDROBE_CATALOG.cosmetics, WARDROBE_CATALOG.eyeStyles, WARDROBE_CATALOG.emotes])
        .toEqual([EMOTES.length, null, CHARACTERS, COSMETICS, EYE_STYLES, EMOTES]);

      const resolved = resolveLoadoutToRigProps({
        hat: 'explorer_cap', eyewear: EYEWEAR[0].id, neck: 'explorer_neckerchief', outfit: 'explorer_vest',
        eyeStyle: 'star_eyes', swatches: { neck: NECKWEAR_BY_ID.explorer_neckerchief.swatches?.[1]?.id },
      });
      expect([resolved.equipped.hat?.id, resolved.equipped.eyewear?.id, resolved.equipped.neck?.id, resolved.equipped.outfit?.id, resolved.equipped.cape, resolved.eyeStyle, resolved.colorOverrides.neck])
        .toEqual(['explorer_cap', EYEWEAR[0].id, 'explorer_neckerchief', 'explorer_vest', null, 'star_eyes', NECKWEAR_BY_ID.explorer_neckerchief.swatches?.[1]?.colors]);
    });

    it('generates zero-NaN vector geometry for every cosmetic × every swatch × all 6 characters', () => {
      let totalShapes = 0;
      for (const item of COSMETICS.filter(c => !c.living)) {
        const variants = [{ tag: 'default', colors: item.defaultColors }, ...(item.swatches ?? []).map(sw => ({ tag: sw.id, colors: resolveCosmeticColors(item, sw.id) }))];
        for (const char of CHARACTERS) {
          for (const v of variants) {
            const ctx = `${item.slot}:${item.id}@${char.id}[${v.tag}]`;
            const fns = [item.renderBack, item.renderFront, item.outfitLayers?.torso, item.outfitLayers?.neck, item.outfitLayers?.armBack, item.outfitLayers?.armFront];
            let itemShapes = 0;
            for (const fn of fns) if (fn) itemShapes += assertShapesValid(fn(char.sockets, v.colors, char.id), ctx);
            expect(itemShapes).toBeGreaterThan(0);
            totalShapes += itemShapes;
          }
        }
      }
      expect(totalShapes).toBeGreaterThan(4000);
    });

    it('samples all 8 emotes cleanly across [0..1] with zero NaN and seamless loop endpoints', () => {
      for (const easing of ['linear', 'easeInOut', 'easeOut', 'easeIn', 'pop', 'anticipate', 'snapBack', 'snap', 'bounceOut', 'arcHold', 'gravityUp', 'gravityDown', 'snapOut', 'overshootPop', 'stepHold'] as const) {
        expect(evaluateEmoteEasing(0, easing)).toBeCloseTo(0, 5);
        expect(evaluateEmoteEasing(1, easing)).toBeCloseTo(1, 5);
        expect(Number.isFinite(evaluateEmoteEasing(0.5, easing))).toBe(true);
      }
      for (const emote of EMOTES) {
        for (const t of [0, 0.15, 0.35, 0.5, 0.75, 0.99, 1]) {
          const sampled = sampleEmotePose(emote, t);
          expect(RIG_EMOTION_IDS).toContain(sampled.emotion);
          for (const bone of ALL_RIG_BONES) {
            const p = sampled.bones[bone];
            expect(allFinite(p.tx, p.ty, p.rot, p.scaleX, p.scaleY) && Math.abs(p.scaleX) <= 3 && p.scaleY > 0.2 && p.scaleY < 3).toBe(true);
          }
        }
        if (emote.loop) {
          const [start, end] = [sampleEmotePose(emote, 0), sampleEmotePose(emote, 0.9999)];
          for (const bone of ALL_RIG_BONES) {
            expect(Math.abs(start.bones[bone].tx - end.bones[bone].tx) < 1.5 && Math.abs(start.bones[bone].ty - end.bones[bone].ty) < 1.5 && Math.abs(start.bones[bone].rot - end.bones[bone].rot) < 4).toBe(true);
          }
        }
      }
    });
  });

  describe('3. Gameplay Emotion Taxonomy & Resolution Rules', () => {
    it('defines metadata for all 23 gameplay emotions and maps every legacy expression', () => {
      expect([RIG_EMOTION_IDS.length, EMOTION_LIST.length]).toEqual([23, 23]);
      for (const id of RIG_EMOTION_IDS) {
        const m = EMOTION_META[id];
        expect(m.id === id && m.label.length > 0 && m.shortLabel.length > 0 && m.gameplayTrigger.length > 0 && isEmotionBlinkable(id) === m.blinkable).toBe(true);
      }
      for (const [legacy, expected] of [
        ['happy', 'ecstatic_joy'], ['starry', 'powerup_hype'], ['wince', 'pain_wince'], ['relieved', 'phew_relief'],
        ['eager', 'focused'], ['panic', 'urgent_sweat'], ['sleepy', 'sleepy_doze'], ['determined', 'confident'],
        ['bruised_grit', 'battered_grit'], ['ko', 'dizzy_ko'], ['sad', 'defeat_slump'], ['blush', 'pet_blush'], ['aha', 'aha_hint'], ['normal', 'neutral'],
      ] as [Parameters<typeof legacyExpressionToEmotion>[0], RigEmotionId][]) expect(legacyExpressionToEmotion(legacy)).toBe(expected);
    });

    it('resolves every gameplay reaction, streak, parry window, shield, mood, and battle-wear state cleanly', () => {
      for (const [reaction, expected] of [
        ['mistake', 'mistake_oops'], ['parry', 'counter_parry'], ['perfect_parry', 'counter_parry'], ['block', 'shield_block'],
        ['throw', 'attack_fierce'], ['pain', 'pain_wince'], ['relief', 'phew_relief'], ['heal', 'heal_bliss'],
        ['powerup', 'powerup_hype'], ['hint', 'aha_hint'], ['pet', 'pet_blush'], ['joy', 'ecstatic_joy'], ['ecstatic', 'ecstatic_joy'],
        ['dizzy_joy', 'ecstatic_joy'], ['confident', 'confident'], ['entrance', 'confident'], ['cool', 'cool_shades'], ['silly', 'silly_blep'],
      ] as [RigReactionType, RigEmotionId][]) {
        expect([RIG_REACTION_HOLD_MS[reaction] > 0, resolveRigEmotion({ activeReaction: reaction })]).toEqual([true, expected]);
      }
      for (const [input, expected] of [
        [{ overrideEmotion: 'silly_blep', healthState: 'knocked_out', activeReaction: 'pain' }, 'silly_blep'],
        [{ healthState: 'knocked_out', activeReaction: 'joy' }, 'dizzy_ko'], [{ healthState: 'knocked_out', activeReaction: 'heal' }, 'heal_bliss'],
        [{ mood: 'victory' }, 'victory_proud'], [{ mood: 'defeat' }, 'defeat_slump'], [{ mood: 'urgent' }, 'urgent_sweat'],
        [{ mood: 'anticipation' }, 'focused'], [{ mood: 'sleepy' }, 'sleepy_doze'], [{ mood: 'curious' }, 'focused'],
        [{ isParryWindow: true, hasShield: true }, 'shield_block'], [{ isParryWindow: true, hasShield: false }, 'focused'],
        [{ streak: 3 }, 'fired_up'], [{ mood: 'streak' }, 'fired_up'], [{ streak: 2 }, 'confident'],
        [{ healthState: 'battered' }, 'battered_grit'], [{ healthState: 'critical' }, 'battered_grit'], [{ healthState: 'scuffed' }, 'confident'], [{}, 'neutral'],
      ] as [Parameters<typeof resolveRigEmotion>[0], RigEmotionId][]) expect(resolveRigEmotion(input)).toBe(expected);
    });
  });

  describe('4. Live SkeletalRigRenderer Matrix, 10 Eye Styles, Silhouette Audit, Closeup & Blinks', () => {
    it('renders every character equipped with full 6-slot cosmetics (incl. neck) cleanly with zero NaN attributes', () => {
      const equipped: Partial<Record<CosmeticSlot, CosmeticItemDef>> = {
        hat: HATS.find(h => h.id === 'explorer_cap') ?? HATS[0], eyewear: EYEWEAR[0],
        neck: NECKWEAR_BY_ID.explorer_neckerchief ?? NECKWEAR[0], outfit: OUTFITS.find(o => o.id === 'explorer_vest') ?? OUTFITS[0],
        cape: CAPES[0], prop: PROPS[0],
      };
      for (const char of CHARACTERS) checkRigRender({ character: char, equipped, size: 120, animate: false, showShadow: true, testID: `rig-${char.id}` }, `full-equip:${char.id}`);
    });

    it('renders all 10 swappable eyeStyle options cleanly with distinct SVG geometry and zero NaN', () => {
      const sigs = new Set<string>();
      for (const styleId of EYE_STYLE_IDS) {
        for (const char of [CHARACTERS_BY_ID.panda, CHARACTERS_BY_ID.axolotl]) {
          const tree = checkRigRender({ character: char, emotion: 'neutral', eyeStyle: styleId, size: 96, animate: false, testID: `eyes-${char.id}-${styleId}` }, `${char.id}:eye:${styleId}`);
          if (char.id === 'axolotl') sigs.add(JSON.stringify(tree));
        }
      }
      expect(sigs.size).toBe(EYE_STYLE_IDS.length);
    });

    it('renders every single cosmetic across Sly Fox, Panda, and Axolotl without errors', () => {
      const edgeSpecies = [CHARACTERS_BY_ID.sly_fox, CHARACTERS_BY_ID.panda, CHARACTERS_BY_ID.axolotl];
      for (const item of COSMETICS) for (const char of edgeSpecies) {
        checkRigRender({ character: char, equipped: { [item.slot]: item }, size: 96, animate: false, testID: `fit-${char.id}-${item.id}` }, `${char.id}+${item.id}`);
      }
    });

    it('renders all 23 emotions and all 8 scrubbed emotes cleanly across species', () => {
      for (const emotion of RIG_EMOTION_IDS) {
        for (const char of [CHARACTERS_BY_ID.panda, CHARACTERS_BY_ID.axolotl, CHARACTERS_BY_ID.orange_tabby]) {
          checkRigRender({ character: char, emotion, size: 80, animate: false, testID: `emo-${char.id}-${emotion}` }, `${char.id}:${emotion}`);
        }
      }
      for (const emote of EMOTES) checkRigRender({ character: CHARACTERS_BY_ID.corgi, emote, scrubEmoteProgress: 0.5, size: 120, animate: false, testID: `emote-${emote.id}` }, `emote:${emote.id}`);
    });

    it('flattens all 6 fully costumed characters (incl. neck slot) to solid #121212 silhouette mode and supports closeup="face"', () => {
      const fullGear: Partial<Record<CosmeticSlot, CosmeticItemDef>> = {
        hat: HATS[1], eyewear: EYEWEAR[0], neck: NECKWEAR_BY_ID.star_bandana ?? NECKWEAR[0], outfit: OUTFITS[1], cape: CAPES[0], prop: PROPS[1],
      };
      for (const char of CHARACTERS) {
        const silView = render(<SkeletalRigRenderer character={char} equipped={fullGear} size={80} animate={false} silhouette testID={`sil-${char.id}`} />);
        const badFills: string[] = [];
        let solidInk = 0;
        walkJson(silView.toJSON() as JsonTreeNode, node => {
          for (const attr of ['fill', 'stroke'] as const) {
            const val = node.props?.[attr];
            if (typeof val === 'string' && val !== 'none' && val !== 'transparent' && val !== SILHOUETTE_INK) badFills.push(`${node.type}.${attr}=${val}`);
            else if (attr === 'fill' && val === SILHOUETTE_INK) solidInk += 1;
          }
        });
        const painted = silView.UNSAFE_getAllByType(PaintedImage);
        expect([painted.length >= 6, painted.every(n => n.props.silhouette === true)]).toEqual([true, true]);
        expect({ char: char.id, badFills, ok: solidInk >= 5 }).toEqual({ char: char.id, badFills: [], ok: true });
        silView.unmount();

        if (char.id === 'sly_fox') {
          const foxSil = render(<SkeletalRigRenderer character={char} equipped={{ cape: CAPES.find(c => c.id === 'angel_wings') ?? CAPES[0] }} size={88} animate={false} silhouette />);
          let foxSolid = 0;
          walkJson(foxSil.toJSON() as JsonTreeNode, n => { if (n.props?.fill === SILHOUETTE_INK) foxSolid += 1; });
          expect(foxSolid).toBeGreaterThanOrEqual(2);
          foxSil.unmount();
        }

        const faceView = render(<SkeletalRigRenderer character={char} equipped={{ hat: HATS[0], eyewear: EYEWEAR[0], neck: NECKWEAR[0] }} size={48} closeup="face" animate={false} testID={`face-${char.id}`} />);
        const rootStyle = faceView.getByTestId(`face-${char.id}`).props.style;
        expect((Array.isArray(rootStyle) ? Object.assign({}, ...rootStyle.filter(Boolean)) : rootStyle).overflow).toBe('hidden');
        assertRenderedTreeHasNoNaN(faceView.toJSON() as JsonTreeNode, `face:${char.id}`);
        faceView.unmount();
      }
    });

    it('renders distinct 3-step organic blink geometry on blinkable emotions while respecting non-blinkable states', () => {
      const renderGeom = (emotion: RigEmotionId, blinkStageOverride: 0 | 1 | 2, eyeStyle: EyeStyleId = 'cozy_dots') => {
        const view = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.orange_tabby} emotion={emotion} eyeStyle={eyeStyle} blinkStageOverride={blinkStageOverride} size={96} animate={false} />);
        const tokens: string[] = [];
        walkJson(view.toJSON() as JsonTreeNode, n => {
          const p = n.props;
          if (!p) return;
          if (n.type === 'Path' && typeof p.d === 'string') tokens.push(`P:${p.d}`);
          else if (n.type === 'Circle') tokens.push(`C:${p.cx},${p.cy},${p.r}`);
          else if (n.type === 'Ellipse') tokens.push(`E:${p.cx},${p.cy},${p.rx},${p.ry}`);
          else if (n.type === 'Line') tokens.push(`L:${p.x1},${p.y1},${p.x2},${p.y2}`);
          else if (n.type === 'View') tokens.push(`V:${JSON.stringify(p.style)}`);
        });
        view.unmount();
        return tokens;
      };
      const [openN, halfN, shutN] = [renderGeom('neutral', 0, 'googly_wide'), renderGeom('neutral', 1, 'googly_wide'), renderGeom('neutral', 2, 'googly_wide')];
      expect(halfN).not.toEqual(openN);
      expect(shutN).not.toEqual(openN);
      expect(halfN).not.toEqual(shutN);
      expect(renderGeom('pain_wince', 2)).toEqual(renderGeom('pain_wince', 0));
    });
  });

  describe('5. Battery, Lightweight, Reduced Motion & Quiet Mode Compliance', () => {
    it('runs exactly 1 active guarded frame callback in full mode and steps emote/idle bones without NaN', () => {
      const view = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.sly_fox} emote={EMOTES[0]} size={120} animate />);
      const activeEntry = mockCapturedFrameCallbacks.find(c => c.active);
      expect([mockFrameCallbackStates.filter(Boolean).length, mockWithRepeat.mock.calls.length, activeEntry?.label]).toEqual([1, 0, 'PaperHero']);
      for (let i = 0; i < 20; i++) activeEntry!.cb({ timeSincePreviousFrame: 16 });
      view.unmount();
    });

    it('uses zero frame loops and GPU-only withRepeat breathing in lightweight mode, canceling on unmount', () => {
      const view = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.corgi} size={64} lightweight animate />);
      expect([mockFrameCallbackStates.every(a => !a), mockWithRepeat.mock.calls.length]).toEqual([true, 1]);
      mockCancelAnimation.mockClear();
      view.unmount();
      expect(mockCancelAnimation).toHaveBeenCalled();
    });

    it('halts all frame loops and infinite repeats under reducedMotion, backgrounded app, animate=false, or silhouette', () => {
      const assertHalted = (a: React.ReactElement, b: React.ReactElement) => {
        mockFrameCallbackStates = []; mockWithRepeat.mockClear();
        const [v1, v2] = [render(a), render(b)];
        expect([mockFrameCallbackStates.every(active => !active), mockWithRepeat.mock.calls.length]).toEqual([true, 0]);
        v1.unmount(); v2.unmount();
      };
      mockReducedMotion = true;
      assertHalted(<SkeletalRigRenderer character={CHARACTERS_BY_ID.panda} size={96} animate />, <SkeletalRigRenderer character={CHARACTERS_BY_ID.panda} size={64} lightweight animate />);
      mockReducedMotion = false; mockAppActive = false;
      assertHalted(<SkeletalRigRenderer character={CHARACTERS_BY_ID.axolotl} size={96} animate />, <SkeletalRigRenderer character={CHARACTERS_BY_ID.axolotl} size={64} lightweight animate />);
      mockAppActive = true;
      assertHalted(<SkeletalRigRenderer character={CHARACTERS_BY_ID.emperor_penguin} size={80} silhouette animate={false} />, <SkeletalRigRenderer character={CHARACTERS_BY_ID.emperor_penguin} size={80} animate={false} />);

      mockFrameCallbackStates = [];
      const silLive = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.emperor_penguin} size={80} silhouette animate />);
      expect(mockFrameCallbackStates.filter(Boolean)).toHaveLength(1);
      silLive.unmount();
    });

    it('keeps body calm in quiet mode while still supporting discrete reaction emotion changes', () => {
      const view = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.orange_tabby} size={80} quiet animate reaction={{ type: 'parry', id: 1 }} />);
      expect([mockWithSequence.mock.calls.length, mockWithSpring.mock.calls.length]).toEqual([0, 0]);
      view.unmount();
    });
  });

  describe('6. Phase 4 Articulated Rig, FaceRig, RigVfxLayer, 360° headBack, Beak, timeScale & Living Cosmetics', () => {
    it('renders cosmetic renderAnimated layers (Propeller Beanie spin & Cool Shades glint) with zero NaN across all 6 species', () => {
      const [propeller, shades] = [getCosmeticById('propeller_beanie'), getCosmeticById('cool_shades')];
      expect([Boolean(propeller?.renderAnimated), propeller?.animatedMode, Boolean(shades?.renderAnimated), shades?.animatedMode]).toEqual([true, 'spin_propeller', true, 'lens_glint']);
      for (const char of CHARACTERS) {
        expect(assertShapesValid(propeller!.renderAnimated!(char.sockets, propeller!.defaultColors, char.id), `propeller@${char.id}`)).toBeGreaterThan(0);
        expect(assertShapesValid(shades!.renderAnimated!(char.sockets, shades!.defaultColors, char.id), `shades@${char.id}`)).toBeGreaterThan(0);
      }
    });

    it('steps FaceRig, RigVfxLayer, headBack 360° spin, Penguin 2-part beak, gazeOffset & 0.25x timeScale without NaN', () => {
      const [zoomies, propeller, shades] = [getEmoteById('happy_zoomies_spin')!, getCosmeticById('propeller_beanie')!, getCosmeticById('cool_shades')!];
      checkRigRender({ character: CHARACTERS_BY_ID.emperor_penguin, equipped: { hat: propeller, eyewear: shades }, emote: zoomies, scrubEmoteProgress: 0.5, gazeOffset: { x: 0.6, y: -0.3 }, size: 120, animate: false, testID: 'p4-penguin-spin' }, 'p4-penguin-spin');

      mockCapturedFrameCallbacks = [];
      const slowMo = render(<SkeletalRigRenderer character={CHARACTERS_BY_ID.panda} equipped={{ hat: propeller, eyewear: shades }} reaction={{ type: 'parry', id: 1 }} gazeOffset={{ x: -0.5, y: 0.2 }} timeScale={0.25} size={120} animate testID="p4-panda-slowmo" />);
      const entry = mockCapturedFrameCallbacks.find(c => c.active);
      expect(entry).toBeDefined();
      for (let i = 0; i < 15; i++) entry!.cb({ timeSincePreviousFrame: 16 });
      slowMo.rerender(<SkeletalRigRenderer character={CHARACTERS_BY_ID.panda} equipped={{ hat: propeller, eyewear: shades }} reaction={{ type: 'pain', id: 2 }} gazeOffset={{ x: 0.4, y: 0.1 }} timeScale={0.25} size={120} animate testID="p4-panda-slowmo" />);
      for (let i = 0; i < 15; i++) entry!.cb({ timeSincePreviousFrame: 16 });
      assertRenderedTreeHasNoNaN(slowMo.toJSON() as JsonTreeNode, 'p4-panda-slowmo');
      slowMo.unmount();
    });

    it('generates valid NaN-free calligraphic ink ribbons, 6-frond Axolotl gills, bubble_float VFX, and bounded 360° spin', () => {
      for (const d of [
        cubicRibbonPath([[20, 40, 30, 20, 70, 20, 80, 40]], taperedWidth(0.8, 2.2, 0.8, 0.2), { samplesPerSeg: 12, startCap: 0.7, endCap: 0.7 }),
        splineRibbonPath([[10, 10], [25, 18], [40, 12], [55, 20]], taperedWidth(0.6, 1.8, 0.6), { samplesPerSeg: 8 }),
        taperedSpiralPath(38, 40, 5.2, 1, 2.05, 2.18), taperedWaveMouthPath(50, 47, 1, 1.75),
      ]) expect(d.startsWith('M ') && d.endsWith('Z') && !BAD_NUM_TOKEN_RE.test(d)).toBe(true);

      const axolotl = CHARACTERS_BY_ID.axolotl;
      expect([axolotl.parts.earFrondsBack?.length, axolotl.parts.earFrondsFront?.length, VFX_CODE.bubble_float]).toEqual([3, 3, 9]);
      for (const side of [axolotl.parts.earFrondsBack!, axolotl.parts.earFrondsFront!]) {
        expect(side[0].phaseLag < side[1].phaseLag && side[1].phaseLag < side[2].phaseLag).toBe(true);
        for (const frond of side) expect((frond.amplitude ?? 0) > 0 && allFinite(frond.pivot.x, frond.pivot.y) && assertShapesValid(frond.shapes, 'axolotl.frond') > 0).toBe(true);
      }

      mockCapturedFrameCallbacks = [];
      const axoLive = render(<SkeletalRigRenderer character={axolotl} size={140} animate testID="p5-axolotl-live" />);
      const entry = mockCapturedFrameCallbacks.find(c => c.active);
      expect(entry).toBeDefined();
      for (let i = 0; i < 60; i++) entry!.cb({ timeSincePreviousFrame: 16 });
      assertRenderedTreeHasNoNaN(axoLive.toJSON() as JsonTreeNode, 'p5-axolotl-live');
      axoLive.unmount();

      const zoomies = getEmoteById('happy_zoomies_spin')!;
      for (const p of [0, 0.25, 0.5, 0.75, 1]) checkRigRender({ character: axolotl, emote: zoomies, scrubEmoteProgress: p, size: 120, animate: false, testID: `p5-axolotl-spin-${p}` }, `p5-axolotl-spin-${p}`);
    });
  });
});
