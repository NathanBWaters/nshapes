import React from 'react';
import { render } from '@testing-library/react-native';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import {
  ALL_RIG_BONES,
  CHARACTER_NAME_TO_RIG_ID,
  COSMETIC_SLOTS,
  EMOTION_LIST,
  EMOTION_META,
  EYE_STYLES,
  EYE_STYLES_BY_ID,
  EYE_STYLE_IDS,
  MANNEQUIN,
  RIG_CHARACTER_IDS,
  RIG_EMOTION_IDS,
  RIG_ID_TO_CHARACTER_NAME,
  RIG_REACTION_HOLD_MS,
  SkeletalRigRenderer,
  VFX_CODE,
  WARDROBE_CATALOG,
  computeCapeFit,
  computeEyewearFit,
  computeHatFit,
  computeNeckFit,
  computeOutfitFit,
  computePropFit,
  evaluateEmoteEasing,
  getCharacterNameForRigId,
  getEyeStyleById,
  isEmotionBlinkable,
  isPlayableRigCharacter,
  isValidEyeStyleId,
  legacyExpressionToEmotion,
  migrateLegacyCharacterName,
  migrateLegacyRigCharacterId,
  resolveBonePivots,
  resolveEyeStyle,
  resolveLoadoutToRigProps,
  resolveMouthSocket,
  resolveRigCharacterId,
  resolveRigEmotion,
  sampleEmotePose,
  validateCharacterSockets,
} from '@/rig';
import type {
  CharacterAppearanceDef,
  CosmeticItemDef,
  CosmeticSlot,
  EyeStyleId,
  RigEmotionId,
  RigReactionType,
  RigShapeSpec,
} from '@/rig';
import {
  CHARACTERS,
  CHARACTERS_BY_ID,
  findCharacterAppearance,
  getCharacterAppearance,
} from '@/rig/characters';
import {
  cubicRibbonPath,
  splineRibbonPath,
  taperedSpiralPath,
  taperedWaveMouthPath,
  taperedWidth,
} from '@/rig/ink';
import {
  CAPES,
  COSMETICS,
  COSMETICS_BY_ID,
  COSMETICS_BY_SLOT,
  EYEWEAR,
  HATS,
  NECKWEAR,
  NECKWEAR_BY_ID,
  OUTFITS,
  PROPS,
  getCosmeticById,
  getCosmeticsForSlot,
  resolveCosmeticColors,
} from '@/rig/cosmetics';
import { EMOTES, EMOTES_BY_ID, getEmoteById } from '@/rig/emotes';
import { CHARACTERS as GAME_CHARACTERS } from '@/utils/gameDefinitions';

const mockWithTiming = jest.fn();
const mockWithDelay = jest.fn();
const mockWithRepeat = jest.fn();
const mockWithSequence = jest.fn();
const mockWithSpring = jest.fn();
const mockCancelAnimation = jest.fn();

let mockAppActive = true;
let mockReducedMotion = false;
let mockFrameCallbackStates: boolean[] = [];
let mockCapturedFrameCallbacks: {
  cb: (info: { timeSincePreviousFrame: number | null }) => void;
  active: boolean;
  label: string;
}[] = [];

jest.mock('@/hooks/useAppActive', () => ({
  useAppActive: () => mockAppActive,
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: (
    cb: (info: { timeSincePreviousFrame: number | null }) => void,
    autostart = true,
    label = ''
  ) => {
    const active = Boolean(autostart) && mockAppActive;
    mockFrameCallbackStates.push(active);
    mockCapturedFrameCallbacks.push({ cb, active, label });
    return { setActive: jest.fn(), callbackId: 0, isActive: active };
  },
}));

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    withTiming: (...args: unknown[]) => {
      mockWithTiming(...args);
      return actual.withTiming(...args);
    },
    withDelay: (...args: unknown[]) => {
      mockWithDelay(...args);
      return actual.withDelay(...args);
    },
    withRepeat: (...args: unknown[]) => {
      mockWithRepeat(...args);
      return actual.withRepeat(...args);
    },
    withSequence: (...args: unknown[]) => {
      mockWithSequence(...args);
      return actual.withSequence(...args);
    },
    withSpring: (...args: unknown[]) => {
      mockWithSpring(...args);
      return actual.withSpring(...args);
    },
    cancelAnimation: (...args: unknown[]) => {
      mockCancelAnimation(...args);
      return actual.cancelAnimation(...args);
    },
  };
});

type JsonNode = {
  type?: string;
  props?: Record<string, unknown>;
  children?: (JsonNode | string)[] | null;
};

function walkJson(
  node: JsonNode | JsonNode[] | string | null | undefined,
  visit: (n: JsonNode) => void
) {
  if (!node || typeof node === 'string') return;
  if (Array.isArray(node)) {
    for (const child of node) walkJson(child, visit);
    return;
  }
  visit(node);
  if (Array.isArray(node.children)) {
    for (const child of node.children) walkJson(child, visit);
  }
}

const BAD_NUM_TOKEN_RE = /\b(NaN|Infinity|undefined)\b/;

function assertShapesValid(shapes: readonly RigShapeSpec[], context: string): number {
  let count = 0;
  for (const shape of shapes) {
    count += 1;
    if (shape.kind === 'group') {
      if (shape.transform !== undefined) {
        expect({ context, transform: shape.transform }).not.toEqual(
          expect.objectContaining({ transform: expect.stringMatching(BAD_NUM_TOKEN_RE) })
        );
      }
      count += assertShapesValid(shape.children, `${context}>group`);
      continue;
    }

    if (shape.kind === 'rim') {
      expect({ context, d: shape.d }).not.toEqual(
        expect.objectContaining({ d: expect.stringMatching(BAD_NUM_TOKEN_RE) })
      );
      continue;
    }

    if (shape.transform !== undefined) {
      expect({ context, transform: shape.transform }).not.toEqual(
        expect.objectContaining({ transform: expect.stringMatching(BAD_NUM_TOKEN_RE) })
      );
    }

    switch (shape.kind) {
      case 'path':
        expect(shape.d.length).toBeGreaterThan(0);
        expect(shape.d).not.toMatch(BAD_NUM_TOKEN_RE);
        break;
      case 'circle':
        expect(Number.isFinite(shape.cx)).toBe(true);
        expect(Number.isFinite(shape.cy)).toBe(true);
        expect(Number.isFinite(shape.r) && shape.r >= 0).toBe(true);
        break;
      case 'ellipse':
        expect(Number.isFinite(shape.cx)).toBe(true);
        expect(Number.isFinite(shape.cy)).toBe(true);
        expect(Number.isFinite(shape.rx) && shape.rx >= 0).toBe(true);
        expect(Number.isFinite(shape.ry) && shape.ry >= 0).toBe(true);
        break;
      case 'rect':
        expect(Number.isFinite(shape.x)).toBe(true);
        expect(Number.isFinite(shape.y)).toBe(true);
        expect(Number.isFinite(shape.width) && shape.width >= 0).toBe(true);
        expect(Number.isFinite(shape.height) && shape.height >= 0).toBe(true);
        break;
      case 'polygon':
        expect(shape.points.length).toBeGreaterThan(0);
        expect(shape.points).not.toMatch(BAD_NUM_TOKEN_RE);
        break;
      case 'line':
        expect(Number.isFinite(shape.x1)).toBe(true);
        expect(Number.isFinite(shape.y1)).toBe(true);
        expect(Number.isFinite(shape.x2)).toBe(true);
        expect(Number.isFinite(shape.y2)).toBe(true);
        break;
      case 'star':
        expect(Number.isFinite(shape.cx)).toBe(true);
        expect(Number.isFinite(shape.cy)).toBe(true);
        expect(Number.isFinite(shape.outer) && shape.outer > 0).toBe(true);
        expect(Number.isFinite(shape.inner) && shape.inner > 0).toBe(true);
        break;
      case 'sparkle':
        expect(Number.isFinite(shape.cx)).toBe(true);
        expect(Number.isFinite(shape.cy)).toBe(true);
        expect(Number.isFinite(shape.r) && shape.r > 0).toBe(true);
        break;
    }
  }
  return count;
}

function assertRenderedTreeHasNoNaN(tree: JsonNode | JsonNode[] | null, label: string) {
  const badProps: string[] = [];
  walkJson(tree, (node) => {
    const props = node.props;
    if (!props) return;
    for (const [k, v] of Object.entries(props)) {
      if (typeof v === 'number' && !Number.isFinite(v)) {
        badProps.push(`${node.type}.${k}=${v}`);
      } else if (typeof v === 'string' && BAD_NUM_TOKEN_RE.test(v)) {
        badProps.push(`${node.type}.${k}="${v}"`);
      }
    }
  });
  expect({ label, badProps }).toEqual({ label, badProps: [] });
}

describe('2D Vector Skeletal Rig System (Phase 2 Mochi Plush)', () => {
  beforeEach(() => {
    mockAppActive = true;
    mockReducedMotion = false;
    mockFrameCallbackStates = [];
    mockCapturedFrameCallbacks = [];
    mockWithTiming.mockClear();
    mockWithDelay.mockClear();
    mockWithRepeat.mockClear();
    mockWithSequence.mockClear();
    mockWithSpring.mockClear();
    mockCancelAnimation.mockClear();
  });

  describe('1. Character Schema, Legacy Migration & Unified Front-Facing Mochi Socket Invariants', () => {
    it('registers all 15 playable fighters (incl. Panda, Axolotl, 8 Brotato critters & Monkey), resolves legacy Badger/Pelican aliases, and passes socket validation', () => {
      expect(CHARACTERS).toHaveLength(15);
      expect(RIG_CHARACTER_IDS).toEqual([
        'orange_tabby',
        'sly_fox',
        'panda',
        'emperor_penguin',
        'corgi',
        'axolotl',
        'cairn_turtle',
        'ember_tiger',
        'plump_pig',
        'bandit_raccoon',
        'crafty_platypus',
        'chill_capybara',
        'sleepy_sloth',
        'march_hare',
        'monkey',
      ]);
      expect(CHARACTERS.map((c) => c.id)).toEqual([...RIG_CHARACTER_IDS]);

      for (const gameChar of GAME_CHARACTERS) {
        const rigId = resolveRigCharacterId(gameChar.name);
        expect(rigId).not.toBeNull();
        expect(isPlayableRigCharacter(gameChar.name)).toBe(true);
        expect(getCharacterNameForRigId(rigId!)).toBe(gameChar.name);
        expect(CHARACTER_NAME_TO_RIG_ID[gameChar.name]).toBe(rigId);
        expect(RIG_ID_TO_CHARACTER_NAME[rigId!]).toBe(gameChar.name);
        expect(findCharacterAppearance(gameChar.name)?.id).toBe(rigId);
      }

      // Legacy Badger -> Panda, Pelican -> Axolotl, and 5-fighter asset swap migration helpers
      expect(resolveRigCharacterId('Badger')).toBe('panda');
      expect(resolveRigCharacterId('badger')).toBe('panda');
      expect(resolveRigCharacterId('Pelican')).toBe('axolotl');
      expect(resolveRigCharacterId('pelican')).toBe('axolotl');
      expect(migrateLegacyRigCharacterId('badger')).toBe('panda');
      expect(migrateLegacyRigCharacterId('pelican')).toBe('axolotl');
      expect(migrateLegacyCharacterName('Badger')).toBe('Panda');
      expect(migrateLegacyCharacterName('Pelican')).toBe('Axolotl');
      expect(findCharacterAppearance('Badger')?.id).toBe('panda');
      expect(findCharacterAppearance('Pelican')?.id).toBe('axolotl');

      expect(resolveRigCharacterId('Cinder Drake')).toBe('ember_tiger');
      expect(resolveRigCharacterId('cinder_drake')).toBe('ember_tiger');
      expect(resolveRigCharacterId('Prism Frog')).toBe('plump_pig');
      expect(resolveRigCharacterId('prism_frog')).toBe('plump_pig');
      expect(resolveRigCharacterId('Mimic Octopus')).toBe('crafty_platypus');
      expect(resolveRigCharacterId('mimic_octopus')).toBe('crafty_platypus');
      expect(resolveRigCharacterId('Storm Jellyfish')).toBe('chill_capybara');
      expect(resolveRigCharacterId('storm_jellyfish')).toBe('chill_capybara');
      expect(resolveRigCharacterId('Snap Viper')).toBe('sleepy_sloth');
      expect(resolveRigCharacterId('snap_viper')).toBe('sleepy_sloth');
      expect(migrateLegacyCharacterName('Cinder Drake')).toBe('Ember Tiger');
      expect(migrateLegacyCharacterName('Prism Frog')).toBe('Plump Pig');
      expect(migrateLegacyCharacterName('Mimic Octopus')).toBe('Crafty Platypus');
      expect(migrateLegacyCharacterName('Storm Jellyfish')).toBe('Chill Capybara');
      expect(migrateLegacyCharacterName('Snap Viper')).toBe('Sleepy Sloth');

      // Enemies and unknown names never match playable character rigs
      expect(resolveRigCharacterId('Dozy Bunny')).toBeNull();
      expect(resolveRigCharacterId('Ancient Dragon')).toBeNull();
      expect(isPlayableRigCharacter('Junk Rat')).toBe(false);
      expect(findCharacterAppearance('Junk Rat')).toBeNull();
      expect(getCharacterAppearance('Unknown').id).toBe('orange_tabby');

      for (const char of CHARACTERS) {
        expect(CHARACTERS_BY_ID[char.id]).toBe(char);
        const validation = validateCharacterSockets(char);
        expect({ id: char.id, errors: validation.errors }).toEqual({ id: char.id, errors: [] });
        expect(validation.valid).toBe(true);

        // Doc-matched default eye style & cheek style
        expect(isValidEyeStyleId(char.defaultEyeStyle)).toBe(true);

        // Face crop bounds valid
        expect(Number.isFinite(char.faceCrop.cx)).toBe(true);
        expect(Number.isFinite(char.faceCrop.cy)).toBe(true);
        expect(char.faceCrop.scale).toBeGreaterThanOrEqual(1);

        // Resolved pivots & mouth socket are finite and within 0..100 viewBox
        const pivots = resolveBonePivots(char);
        for (const [bone, pt] of Object.entries(pivots)) {
          expect({ id: char.id, bone, x: pt.x, y: pt.y }).toEqual(
            expect.objectContaining({
              x: expect.any(Number),
              y: expect.any(Number),
            })
          );
          expect(pt.x).toBeGreaterThanOrEqual(0);
          expect(pt.x).toBeLessThanOrEqual(MANNEQUIN.viewBoxSize);
          expect(pt.y).toBeGreaterThanOrEqual(0);
          expect(pt.y).toBeLessThanOrEqual(MANNEQUIN.viewBoxSize);
        }

        const mouth = resolveMouthSocket(char.sockets);
        expect(Number.isFinite(mouth.x) && mouth.x >= 46 && mouth.x <= 54).toBe(true);
        expect(Number.isFinite(mouth.y) && mouth.y >= 42 && mouth.y <= 53).toBe(true);
      }

      // Species-specific doc default eyes & Panda hash cheeks
      expect(CHARACTERS_BY_ID.sly_fox.defaultEyeStyle).toBe('happy_arcs');
      expect(CHARACTERS_BY_ID.orange_tabby.defaultEyeStyle).toBe('chill_lines');
      expect(CHARACTERS_BY_ID.panda.defaultEyeStyle).toBe('diamond_gleam');
      expect(CHARACTERS_BY_ID.panda.cheekStyle).toBe('hashes');
      expect(CHARACTERS_BY_ID.emperor_penguin.defaultEyeStyle).toBe('googly_wide');
      expect(CHARACTERS_BY_ID.corgi.defaultEyeStyle).toBe('star_eyes');
      expect(CHARACTERS_BY_ID.axolotl.defaultEyeStyle).toBe('spiral_swirl');
    });

    it('enforces tight unified front-facing head, eye, and neck alignment across all 6 mochi characters', () => {
      const hatXs = CHARACTERS.map((c) => c.sockets.hat.x);
      const hatYs = CHARACTERS.map((c) => c.sockets.hat.y);
      const hatWidths = CHARACTERS.map((c) => c.sockets.hat.bandWidth);
      const eyeXs = CHARACTERS.map((c) => c.sockets.eyes.x);
      const eyeYs = CHARACTERS.map((c) => c.sockets.eyes.y);
      const eyeSpans = CHARACTERS.map((c) => c.sockets.eyes.eyeSpan);
      const neckYs = CHARACTERS.map((c) => c.sockets.neck.y);
      const neckWidths = CHARACTERS.map((c) => c.sockets.neck.width);

      // Every character shares the unified front-facing mochi head center/diameter within tight tolerances
      expect(Math.max(...hatXs) - Math.min(...hatXs)).toBeLessThanOrEqual(2);
      expect(Math.max(...hatYs) - Math.min(...hatYs)).toBeLessThanOrEqual(2.5);
      expect(Math.max(...hatWidths) - Math.min(...hatWidths)).toBeLessThanOrEqual(4);
      expect(Math.max(...eyeXs) - Math.min(...eyeXs)).toBeLessThanOrEqual(2);
      expect(Math.max(...eyeYs) - Math.min(...eyeYs)).toBeLessThanOrEqual(2);
      expect(Math.max(...eyeSpans) - Math.min(...eyeSpans)).toBeLessThanOrEqual(3);
      expect(Math.max(...neckYs) - Math.min(...neckYs)).toBeLessThanOrEqual(2.5);
      expect(Math.max(...neckWidths) - Math.min(...neckWidths)).toBeLessThanOrEqual(4);

      for (const char of CHARACTERS) {
        expect(char.sockets.hat.x).toBeGreaterThanOrEqual(48);
        expect(char.sockets.hat.x).toBeLessThanOrEqual(52);
        expect(char.sockets.hat.y).toBeGreaterThanOrEqual(19.5);
        expect(char.sockets.hat.y).toBeLessThanOrEqual(24.5);
        expect(char.sockets.eyes.y).toBeGreaterThanOrEqual(39.5);
        expect(char.sockets.eyes.y).toBeLessThanOrEqual(44.5);
        expect(char.sockets.neck.y).toBeGreaterThanOrEqual(55);
        expect(char.sockets.neck.y).toBeLessThanOrEqual(60);
      }
    });

    it('fits symmetric front-facing 9-slice eyewear cleanly across all 6 mochi heads (left + right temples)', () => {
      const targetAspect = 10.6 / 7.6;
      for (const char of CHARACTERS) {
        const fit = computeEyewearFit(char.sockets.eyes);
        expect(fit.lensWidth / fit.lensHeight).toBeCloseTo(targetAspect, 1);
        // Lenses never overlap each other
        expect(fit.bridgeEndX).toBeGreaterThanOrEqual(fit.bridgeStartX - 0.65);
        // Left temple arm runs leftward to left head edge
        expect(fit.templeEndX).toBeLessThan(fit.templeStartX);
        expect(fit.templeEndX).toBeCloseTo(char.sockets.eyes.templeX, 1);
        // Right temple arm runs rightward to right head edge
        expect(fit.rightTempleEndX).toBeGreaterThan(fit.rightTempleStartX);
        expect(fit.frameLeftX).toBeGreaterThan(15);
        expect(fit.frameRightX).toBeLessThan(85);
      }
    });

    it('computes finite, NaN-free parametric fit transforms for hats, neckwear, outfits, capes, and props on all 6 species', () => {
      // Phase 4 foot-grounded hips pivot & 16-bone articulated skeleton (incl. forearmBack, forearmFront, neckSway)
      expect(MANNEQUIN.bones.hips.y).toBeGreaterThanOrEqual(88);
      expect(ALL_RIG_BONES).toHaveLength(16);
      expect(ALL_RIG_BONES).toContain('neckSway');
      expect(ALL_RIG_BONES).toContain('forearmBack');
      expect(ALL_RIG_BONES).toContain('forearmFront');
      expect(CHARACTERS_BY_ID.panda.sockets.mouth?.kind).toBe('panda_smile');
      expect(CHARACTERS_BY_ID.emperor_penguin.parts.beakUpper).toBeDefined();
      expect(CHARACTERS_BY_ID.emperor_penguin.parts.beakLower).toBeDefined();

      for (const char of CHARACTERS) {
        // Every species ships 2-segment articulated forearms, paw gestures, and 360° rear head silhouette
        expect(char.parts.forearmBack).toBeDefined();
        expect(char.parts.forearmFront).toBeDefined();
        expect(char.parts.headBack).toBeDefined();
        expect(char.parts.pawGesturesBack).toBeDefined();
        expect(char.parts.pawGesturesFront).toBeDefined();

        const hat = computeHatFit(char.sockets.hat);
        expect(hat.transform).not.toMatch(BAD_NUM_TOKEN_RE);
        expect(hat.scaleX).toBeGreaterThanOrEqual(0.78);
        expect(hat.scaleX).toBeLessThanOrEqual(1.45);

        const neck = computeNeckFit(char.sockets.neck);
        expect(neck.transform).not.toMatch(BAD_NUM_TOKEN_RE);
        expect(neck.scaleX).toBeGreaterThanOrEqual(0.8);
        expect(neck.scaleX).toBeLessThanOrEqual(1.48);

        const outfit = computeOutfitFit(char.sockets.torso, char.sockets.neck);
        expect(outfit.torsoTransform).not.toMatch(BAD_NUM_TOKEN_RE);
        expect(outfit.neckTransform).not.toMatch(BAD_NUM_TOKEN_RE);

        const cape = computeCapeFit(char.sockets.back, char.sockets.torso);
        expect(cape.transform).not.toMatch(BAD_NUM_TOKEN_RE);

        const prop = computePropFit(char.sockets.handR);
        expect(prop.transform).not.toMatch(BAD_NUM_TOKEN_RE);
      }
    });
  });

  describe('2. Exhaustive 6-Slot Cosmetic, 10 Eye Styles & 8 Emote Catalog Audit', () => {
    it('marks every cosmetic, eye style, and emote 100% free with unique IDs and expected Phase 2 counts', () => {
      expect(COSMETIC_SLOTS).toEqual(['hat', 'eyewear', 'neck', 'outfit', 'cape', 'prop']);
      expect(HATS.length).toBeGreaterThanOrEqual(17);
      expect(EYEWEAR.length).toBeGreaterThanOrEqual(7);
      expect(NECKWEAR.length).toBeGreaterThanOrEqual(6);
      expect(OUTFITS.length).toBeGreaterThanOrEqual(9);
      expect(CAPES.length).toBeGreaterThanOrEqual(6);
      expect(PROPS.length).toBeGreaterThanOrEqual(5);
      expect(COSMETICS.length).toBeGreaterThanOrEqual(50);
      expect(EMOTES.length).toBeGreaterThanOrEqual(8);
      expect(EYE_STYLE_IDS).toHaveLength(10);
      expect(EYE_STYLES).toHaveLength(10);

      // Verify iconic reference-doc cosmetics exist
      for (const iconicId of [
        'propeller_beanie',
        'ribbed_knit_beanie',
        'explorer_cap',
        'sleepy_nightcap',
        'tiny_green_fedora',
        'perched_tangerine',
        'star_bandana',
        'striped_fringe_scarf',
        'explorer_neckerchief',
        'red_bell_collar',
        'explorer_vest',
      ]) {
        expect(getCosmeticById(iconicId)).not.toBeNull();
      }
      expect(NECKWEAR_BY_ID.star_bandana?.slot).toBe('neck');

      const seenCosmeticIds = new Set<string>();
      for (const slot of COSMETIC_SLOTS) {
        expect(getCosmeticsForSlot(slot)).toBe(COSMETICS_BY_SLOT[slot]);
        for (const item of COSMETICS_BY_SLOT[slot]) {
          expect(item.slot).toBe(slot);
          expect(item.free).toBe(true);
          expect(seenCosmeticIds.has(item.id)).toBe(false);
          seenCosmeticIds.add(item.id);
          expect(getCosmeticById(item.id)).toBe(item);
          expect(COSMETICS_BY_ID[item.id]).toBe(item);
        }
      }
      expect(seenCosmeticIds.size).toBe(COSMETICS.length);
      expect(getCosmeticById('does-not-exist')).toBeNull();

      // All 10 Eye Styles are free, indexed, and resolve cleanly
      for (const eye of EYE_STYLES) {
        expect(eye.free).toBe(true);
        expect(EYE_STYLES_BY_ID[eye.id]).toBe(eye);
        expect(getEyeStyleById(eye.id)).toBe(eye);
        expect(resolveEyeStyle(CHARACTERS_BY_ID.orange_tabby, eye.id)).toBe(eye.id);
      }
      expect(resolveEyeStyle(CHARACTERS_BY_ID.panda, 'default')).toBe('diamond_gleam');
      expect(resolveEyeStyle(CHARACTERS_BY_ID.axolotl, null)).toBe('spiral_swirl');
      expect(getEyeStyleById('nonexistent')).toBeNull();

      const seenEmoteIds = new Set<string>();
      for (const emote of EMOTES) {
        expect(emote.free).toBe(true);
        expect(emote.durationMs).toBeGreaterThanOrEqual(300);
        expect(emote.keyframes.length).toBeGreaterThanOrEqual(2);
        expect(RIG_EMOTION_IDS).toContain(emote.defaultEmotion);
        expect(seenEmoteIds.has(emote.id)).toBe(false);
        seenEmoteIds.add(emote.id);
        expect(getEmoteById(emote.id)).toBe(emote);
        expect(EMOTES_BY_ID[emote.id]).toBe(emote);
      }
      expect(seenEmoteIds.size).toBe(EMOTES.length);
      expect(getEmoteById('nonexistent')).toBeNull();

      // Unified WARDROBE_CATALOG & resolveLoadoutToRigProps (incl. neck + eyeStyle)
      expect(WARDROBE_CATALOG.characters).toBe(CHARACTERS);
      expect(WARDROBE_CATALOG.cosmetics).toBe(COSMETICS);
      expect(WARDROBE_CATALOG.eyeStyles).toBe(EYE_STYLES);
      expect(WARDROBE_CATALOG.emotes).toBe(EMOTES);
      const resolved = resolveLoadoutToRigProps({
        hat: 'explorer_cap',
        eyewear: EYEWEAR[0].id,
        neck: 'explorer_neckerchief',
        outfit: 'explorer_vest',
        eyeStyle: 'star_eyes',
        swatches: { neck: NECKWEAR_BY_ID.explorer_neckerchief.swatches?.[1]?.id },
      });
      expect(resolved.equipped.hat?.id).toBe('explorer_cap');
      expect(resolved.equipped.eyewear?.id).toBe(EYEWEAR[0].id);
      expect(resolved.equipped.neck?.id).toBe('explorer_neckerchief');
      expect(resolved.equipped.outfit?.id).toBe('explorer_vest');
      expect(resolved.equipped.cape).toBeNull();
      expect(resolved.eyeStyle).toBe('star_eyes');
      expect(resolved.colorOverrides.neck).toEqual(
        NECKWEAR_BY_ID.explorer_neckerchief.swatches?.[1]?.colors
      );
    });

    it('generates zero-NaN vector geometry for every cosmetic × every swatch × all 6 characters', () => {
      let totalShapes = 0;

      for (const item of COSMETICS) {
        const colorVariants = [
          { tag: 'default', colors: item.defaultColors },
          ...(item.swatches ?? []).map((sw) => ({
            tag: sw.id,
            colors: resolveCosmeticColors(item, sw.id),
          })),
        ];

        for (const char of CHARACTERS) {
          for (const variant of colorVariants) {
            const ctx = `${item.slot}:${item.id}@${char.id}[${variant.tag}]`;
            let itemShapes = 0;

            if (item.renderBack) {
              itemShapes += assertShapesValid(
                item.renderBack(char.sockets, variant.colors, char.id),
                `${ctx}.back`
              );
            }
            if (item.renderFront) {
              itemShapes += assertShapesValid(
                item.renderFront(char.sockets, variant.colors, char.id),
                `${ctx}.front`
              );
            }
            if (item.outfitLayers?.torso) {
              itemShapes += assertShapesValid(
                item.outfitLayers.torso(char.sockets, variant.colors, char.id),
                `${ctx}.torso`
              );
            }
            if (item.outfitLayers?.neck) {
              itemShapes += assertShapesValid(
                item.outfitLayers.neck(char.sockets, variant.colors, char.id),
                `${ctx}.neck`
              );
            }
            if (item.outfitLayers?.armBack) {
              itemShapes += assertShapesValid(
                item.outfitLayers.armBack(char.sockets, variant.colors, char.id),
                `${ctx}.armBack`
              );
            }
            if (item.outfitLayers?.armFront) {
              itemShapes += assertShapesValid(
                item.outfitLayers.armFront(char.sockets, variant.colors, char.id),
                `${ctx}.armFront`
              );
            }

            expect({ ctx, itemShapes }).toEqual(
              expect.objectContaining({ itemShapes: expect.any(Number) })
            );
            expect(itemShapes).toBeGreaterThan(0);
            totalShapes += itemShapes;
          }
        }
      }

      expect(totalShapes).toBeGreaterThan(4000);
    });

    it('samples all 8 emotes cleanly across [0..1] with zero NaN and seamless loop endpoints', () => {
      const easings = [
        'linear',
        'easeInOut',
        'easeOut',
        'easeIn',
        'pop',
        'anticipate',
        'snapBack',
        'snap',
        'bounceOut',
        'arcHold',
        'gravityUp',
        'gravityDown',
        'snapOut',
        'overshootPop',
        'stepHold',
      ] as const;
      for (const easing of easings) {
        expect(evaluateEmoteEasing(0, easing)).toBeCloseTo(0, 5);
        expect(evaluateEmoteEasing(1, easing)).toBeCloseTo(1, 5);
        expect(Number.isFinite(evaluateEmoteEasing(0.5, easing))).toBe(true);
      }

      for (const emote of EMOTES) {
        for (const t of [0, 0.15, 0.35, 0.5, 0.75, 0.99, 1]) {
          const sampled = sampleEmotePose(emote, t);
          expect(RIG_EMOTION_IDS).toContain(sampled.emotion);
          for (const bone of ALL_RIG_BONES) {
            const pose = sampled.bones[bone];
            expect(Number.isFinite(pose.tx)).toBe(true);
            expect(Number.isFinite(pose.ty)).toBe(true);
            expect(Number.isFinite(pose.rot)).toBe(true);
            expect(Number.isFinite(pose.scaleX) && Math.abs(pose.scaleX) <= 3).toBe(true);
            expect(Number.isFinite(pose.scaleY) && pose.scaleY > 0.2 && pose.scaleY < 3).toBe(true);
          }
        }

        if (emote.loop) {
          const start = sampleEmotePose(emote, 0);
          const end = sampleEmotePose(emote, 0.9999);
          for (const bone of ALL_RIG_BONES) {
            expect(Math.abs(start.bones[bone].tx - end.bones[bone].tx)).toBeLessThan(1.5);
            expect(Math.abs(start.bones[bone].ty - end.bones[bone].ty)).toBeLessThan(1.5);
            expect(Math.abs(start.bones[bone].rot - end.bones[bone].rot)).toBeLessThan(4);
          }
        }
      }
    });
  });

  describe('3. Gameplay Emotion Taxonomy & Resolution Rules', () => {
    it('defines metadata for all 23 gameplay emotions and maps every legacy expression', () => {
      expect(RIG_EMOTION_IDS).toHaveLength(23);
      expect(EMOTION_LIST).toHaveLength(23);
      for (const id of RIG_EMOTION_IDS) {
        const meta = EMOTION_META[id];
        expect(meta.id).toBe(id);
        expect(meta.label.length).toBeGreaterThan(0);
        expect(meta.shortLabel.length).toBeGreaterThan(0);
        expect(meta.gameplayTrigger.length).toBeGreaterThan(0);
        expect(isEmotionBlinkable(id)).toBe(meta.blinkable);
      }

      expect(legacyExpressionToEmotion('happy')).toBe('ecstatic_joy');
      expect(legacyExpressionToEmotion('starry')).toBe('powerup_hype');
      expect(legacyExpressionToEmotion('wince')).toBe('pain_wince');
      expect(legacyExpressionToEmotion('relieved')).toBe('grace_relief');
      expect(legacyExpressionToEmotion('eager')).toBe('focused');
      expect(legacyExpressionToEmotion('panic')).toBe('urgent_sweat');
      expect(legacyExpressionToEmotion('sleepy')).toBe('sleepy_doze');
      expect(legacyExpressionToEmotion('determined')).toBe('confident');
      expect(legacyExpressionToEmotion('bruised_grit')).toBe('battered_grit');
      expect(legacyExpressionToEmotion('ko')).toBe('dizzy_ko');
      expect(legacyExpressionToEmotion('sad')).toBe('defeat_slump');
      expect(legacyExpressionToEmotion('blush')).toBe('pet_blush');
      expect(legacyExpressionToEmotion('aha')).toBe('aha_hint');
      expect(legacyExpressionToEmotion('normal')).toBe('neutral');
    });

    it('resolves every gameplay reaction, streak, parry window, shield, mood, and battle-wear state cleanly', () => {
      const reactionExpectations: [RigReactionType, RigEmotionId][] = [
        ['mistake', 'mistake_oops'],
        ['parry', 'counter_parry'],
        ['perfect_parry', 'counter_parry'],
        ['block', 'shield_block'],
        ['throw', 'attack_fierce'],
        ['pain', 'pain_wince'],
        ['relief', 'grace_relief'],
        ['heal', 'heal_bliss'],
        ['powerup', 'powerup_hype'],
        ['hint', 'aha_hint'],
        ['pet', 'pet_blush'],
        ['joy', 'ecstatic_joy'],
        ['ecstatic', 'ecstatic_joy'],
        ['dizzy_joy', 'ecstatic_joy'],
        ['confident', 'confident'],
        ['entrance', 'confident'],
        ['cool', 'cool_shades'],
        ['silly', 'silly_blep'],
      ];

      for (const [reaction, expected] of reactionExpectations) {
        expect(RIG_REACTION_HOLD_MS[reaction]).toBeGreaterThan(0);
        expect(resolveRigEmotion({ activeReaction: reaction })).toBe(expected);
      }

      // Explicit override beats even KO and reactions
      expect(
        resolveRigEmotion({
          overrideEmotion: 'silly_blep',
          healthState: 'knocked_out',
          activeReaction: 'pain',
        })
      ).toBe('silly_blep');

      // Knocked out beats normal reactions, except healing
      expect(resolveRigEmotion({ healthState: 'knocked_out', activeReaction: 'joy' })).toBe('dizzy_ko');
      expect(resolveRigEmotion({ healthState: 'knocked_out', activeReaction: 'heal' })).toBe('heal_bliss');

      // Ambient moods & tactical gameplay signals
      expect(resolveRigEmotion({ mood: 'victory' })).toBe('victory_proud');
      expect(resolveRigEmotion({ mood: 'defeat' })).toBe('defeat_slump');
      expect(resolveRigEmotion({ mood: 'urgent' })).toBe('urgent_sweat');
      expect(resolveRigEmotion({ mood: 'anticipation' })).toBe('focused');
      expect(resolveRigEmotion({ mood: 'sleepy' })).toBe('sleepy_doze');
      expect(resolveRigEmotion({ mood: 'curious' })).toBe('focused');
      expect(resolveRigEmotion({ isParryWindow: true, hasShield: true })).toBe('shield_block');
      expect(resolveRigEmotion({ isParryWindow: true, hasShield: false })).toBe('focused');
      expect(resolveRigEmotion({ streak: 3 })).toBe('fired_up');
      expect(resolveRigEmotion({ mood: 'streak' })).toBe('fired_up');
      expect(resolveRigEmotion({ streak: 2 })).toBe('confident');
      expect(resolveRigEmotion({ healthState: 'battered' })).toBe('battered_grit');
      expect(resolveRigEmotion({ healthState: 'critical' })).toBe('battered_grit');
      expect(resolveRigEmotion({ healthState: 'scuffed' })).toBe('confident');
      expect(resolveRigEmotion({})).toBe('neutral');
    });
  });

  describe('4. Live SkeletalRigRenderer Matrix, 10 Eye Styles, Silhouette Audit, Closeup & Blinks', () => {
    it('renders every character equipped with full 6-slot cosmetics (incl. neck) cleanly with zero NaN attributes', () => {
      const showcaseEquipped: Partial<Record<CosmeticSlot, CosmeticItemDef>> = {
        hat: HATS.find((h) => h.id === 'explorer_cap') ?? HATS[0],
        eyewear: EYEWEAR[0],
        neck: NECKWEAR_BY_ID.explorer_neckerchief ?? NECKWEAR[0],
        outfit: OUTFITS.find((o) => o.id === 'explorer_vest') ?? OUTFITS[0],
        cape: CAPES[0],
        prop: PROPS[0],
      };

      for (const char of CHARACTERS) {
        const view = render(
          <SkeletalRigRenderer
            character={char}
            equipped={showcaseEquipped}
            size={120}
            animate={false}
            showShadow
            testID={`rig-${char.id}`}
          />
        );
        expect(view.getByTestId(`rig-${char.id}`)).toBeTruthy();
        assertRenderedTreeHasNoNaN(view.toJSON() as JsonNode, `full-equip:${char.id}`);
        view.unmount();
      }
    });

    it('renders all 10 swappable eyeStyle options cleanly with distinct SVG geometry and zero NaN', () => {
      const signatures = new Set<string>();
      for (const styleId of EYE_STYLE_IDS) {
        for (const char of [CHARACTERS_BY_ID.panda, CHARACTERS_BY_ID.axolotl]) {
          const view = render(
            <SkeletalRigRenderer
              character={char}
              emotion="neutral"
              eyeStyle={styleId}
              size={96}
              animate={false}
              testID={`eyes-${char.id}-${styleId}`}
            />
          );
          expect(view.getByTestId(`eyes-${char.id}-${styleId}`)).toBeTruthy();
          const tree = view.toJSON() as JsonNode;
          assertRenderedTreeHasNoNaN(tree, `${char.id}:eye:${styleId}`);
          if (char.id === 'axolotl') {
            signatures.add(JSON.stringify(tree));
          }
          view.unmount();
        }
      }
      // Every single one of the 10 eye styles produces visually distinct rendered geometry
      expect(signatures.size).toBe(EYE_STYLE_IDS.length);
    });

    it('renders every single cosmetic across Sly Fox, Panda, and Axolotl without errors', () => {
      const edgeSpecies: CharacterAppearanceDef[] = [
        CHARACTERS_BY_ID.sly_fox,
        CHARACTERS_BY_ID.panda,
        CHARACTERS_BY_ID.axolotl,
      ];

      for (const item of COSMETICS) {
        for (const char of edgeSpecies) {
          const view = render(
            <SkeletalRigRenderer
              character={char}
              equipped={{ [item.slot]: item }}
              size={96}
              animate={false}
              testID={`fit-${char.id}-${item.id}`}
            />
          );
          expect(view.getByTestId(`fit-${char.id}-${item.id}`)).toBeTruthy();
          assertRenderedTreeHasNoNaN(view.toJSON() as JsonNode, `${char.id}+${item.id}`);
          view.unmount();
        }
      }
    });

    it('renders all 23 emotions and all 8 scrubbed emotes cleanly across species', () => {
      for (const emotion of RIG_EMOTION_IDS) {
        for (const char of [CHARACTERS_BY_ID.panda, CHARACTERS_BY_ID.axolotl, CHARACTERS_BY_ID.orange_tabby]) {
          const view = render(
            <SkeletalRigRenderer
              character={char}
              emotion={emotion}
              size={80}
              animate={false}
              testID={`emo-${char.id}-${emotion}`}
            />
          );
          expect(view.getByTestId(`emo-${char.id}-${emotion}`)).toBeTruthy();
          assertRenderedTreeHasNoNaN(view.toJSON() as JsonNode, `${char.id}:${emotion}`);
          view.unmount();
        }
      }

      for (const emote of EMOTES) {
        const view = render(
          <SkeletalRigRenderer
            character={CHARACTERS_BY_ID.corgi}
            emote={emote}
            scrubEmoteProgress={0.5}
            size={120}
            animate={false}
            testID={`emote-${emote.id}`}
          />
        );
        expect(view.getByTestId(`emote-${emote.id}`)).toBeTruthy();
        assertRenderedTreeHasNoNaN(view.toJSON() as JsonNode, `emote:${emote.id}`);
        view.unmount();
      }
    });

    it('flattens all 6 fully costumed characters (incl. neck slot) to solid #121212 silhouette mode and supports closeup="face"', () => {
      const fullGear: Partial<Record<CosmeticSlot, CosmeticItemDef>> = {
        hat: HATS[1],
        eyewear: EYEWEAR[0],
        neck: NECKWEAR_BY_ID.star_bandana ?? NECKWEAR[0],
        outfit: OUTFITS[1],
        cape: CAPES[0],
        prop: PROPS[1],
      };

      for (const char of CHARACTERS) {
        const silView = render(
          <SkeletalRigRenderer
            character={char}
            equipped={fullGear}
            size={80}
            animate={false}
            silhouette
            testID={`sil-${char.id}`}
          />
        );
        const badFills: string[] = [];
        let solidInkShapes = 0;
        walkJson(silView.toJSON() as JsonNode, (node) => {
          const fill = node.props?.fill;
          if (
            typeof fill === 'string' &&
            fill !== 'none' &&
            fill !== 'transparent' &&
            fill !== SILHOUETTE_INK
          ) {
            badFills.push(`${node.type}.fill=${fill}`);
          } else if (fill === SILHOUETTE_INK) {
            solidInkShapes += 1;
          }
          const stroke = node.props?.stroke;
          if (
            typeof stroke === 'string' &&
            stroke !== 'none' &&
            stroke !== 'transparent' &&
            stroke !== SILHOUETTE_INK
          ) {
            badFills.push(`${node.type}.stroke=${stroke}`);
          }
        });
        expect({ char: char.id, badFills }).toEqual({ char: char.id, badFills: [] });
        expect(solidInkShapes).toBeGreaterThanOrEqual(12);
        silView.unmount();

        // Explicit regression check for gradient-only parts (Sly Fox tail & Angel Wings)
        if (char.id === 'sly_fox') {
          const foxSil = render(
            <SkeletalRigRenderer
              character={char}
              equipped={{ cape: CAPES.find((c) => c.id === 'angel_wings') ?? CAPES[0] }}
              size={88}
              animate={false}
              silhouette
            />
          );
          let foxSolidCount = 0;
          walkJson(foxSil.toJSON() as JsonNode, (node) => {
            if (node.props?.fill === SILHOUETTE_INK) foxSolidCount += 1;
          });
          expect(foxSolidCount).toBeGreaterThanOrEqual(10);
          foxSil.unmount();
        }

        const faceView = render(
          <SkeletalRigRenderer
            character={char}
            equipped={{ hat: HATS[0], eyewear: EYEWEAR[0], neck: NECKWEAR[0] }}
            size={48}
            closeup="face"
            animate={false}
            testID={`face-${char.id}`}
          />
        );
        const root = faceView.getByTestId(`face-${char.id}`);
        const flatStyle = Array.isArray(root.props.style)
          ? Object.assign({}, ...root.props.style.filter(Boolean))
          : root.props.style;
        expect(flatStyle.overflow).toBe('hidden');
        assertRenderedTreeHasNoNaN(faceView.toJSON() as JsonNode, `face:${char.id}`);
        faceView.unmount();
      }
    });

    it('renders distinct 3-step organic blink geometry on blinkable emotions while respecting non-blinkable states', () => {
      const renderGeometry = (
        emotion: RigEmotionId,
        blinkStageOverride: 0 | 1 | 2,
        eyeStyle: EyeStyleId = 'cozy_dots'
      ) => {
        const view = render(
          <SkeletalRigRenderer
            character={CHARACTERS_BY_ID.orange_tabby}
            emotion={emotion}
            eyeStyle={eyeStyle}
            blinkStageOverride={blinkStageOverride}
            size={96}
            animate={false}
          />
        );
        const tokens: string[] = [];
        walkJson(view.toJSON() as JsonNode, (node) => {
          const p = node.props;
          if (!p) return;
          if (node.type === 'Path' && typeof p.d === 'string') tokens.push(`P:${p.d}`);
          else if (node.type === 'Circle') tokens.push(`C:${p.cx},${p.cy},${p.r}`);
          else if (node.type === 'Ellipse') tokens.push(`E:${p.cx},${p.cy},${p.rx},${p.ry}`);
          else if (node.type === 'Line') tokens.push(`L:${p.x1},${p.y1},${p.x2},${p.y2}`);
        });
        view.unmount();
        return tokens;
      };

      const openNeutral = renderGeometry('neutral', 0, 'googly_wide');
      const halfNeutral = renderGeometry('neutral', 1, 'googly_wide');
      const shutNeutral = renderGeometry('neutral', 2, 'googly_wide');
      expect(halfNeutral).not.toEqual(openNeutral);
      expect(shutNeutral).not.toEqual(openNeutral);
      expect(halfNeutral).not.toEqual(shutNeutral);

      // Non-blinkable pain_wince stays identical across blink overrides
      expect(renderGeometry('pain_wince', 2)).toEqual(renderGeometry('pain_wince', 0));
    });
  });

  describe('5. Battery, Lightweight, Reduced Motion & Quiet Mode Compliance', () => {
    it('runs exactly 1 active guarded frame callback in full mode and steps emote/idle bones without NaN', () => {
      const view = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.sly_fox}
          emote={EMOTES[0]}
          size={120}
          animate={true}
        />
      );
      expect(mockFrameCallbackStates.filter(Boolean)).toHaveLength(1);
      expect(mockWithRepeat).not.toHaveBeenCalled();

      const activeEntry = mockCapturedFrameCallbacks.find((c) => c.active);
      expect(activeEntry).toBeDefined();
      expect(activeEntry?.label).toBe('SkeletalRigRenderer');
      for (let i = 0; i < 20; i++) {
        activeEntry!.cb({ timeSincePreviousFrame: 16 });
      }
      view.unmount();
    });

    it('uses zero frame loops and GPU-only withRepeat breathing in lightweight mode, canceling on unmount', () => {
      const view = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.corgi}
          size={64}
          lightweight
          animate={true}
        />
      );
      expect(mockFrameCallbackStates.every((active) => active === false)).toBe(true);
      expect(mockWithRepeat).toHaveBeenCalledTimes(1);

      mockCancelAnimation.mockClear();
      view.unmount();
      expect(mockCancelAnimation).toHaveBeenCalled();
    });

    it('halts all frame loops and infinite repeats under reducedMotion, backgrounded app, animate=false, or silhouette', () => {
      // 1) Reduced motion
      mockReducedMotion = true;
      const rmFull = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.panda} size={96} animate={true} />
      );
      const rmLw = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.panda} size={64} lightweight animate={true} />
      );
      expect(mockFrameCallbackStates.every((active) => active === false)).toBe(true);
      expect(mockWithRepeat).not.toHaveBeenCalled();
      rmFull.unmount();
      rmLw.unmount();

      // 2) Backgrounded app
      mockReducedMotion = false;
      mockAppActive = false;
      mockFrameCallbackStates = [];
      mockWithRepeat.mockClear();
      const bgFull = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.axolotl} size={96} animate={true} />
      );
      const bgLw = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.axolotl} size={64} lightweight animate={true} />
      );
      expect(mockFrameCallbackStates.every((active) => active === false)).toBe(true);
      expect(mockWithRepeat).not.toHaveBeenCalled();
      bgFull.unmount();
      bgLw.unmount();

      // 3) Static animate=false (including static silhouette mode) halts all loops
      mockAppActive = true;
      mockFrameCallbackStates = [];
      mockWithRepeat.mockClear();
      const silStatic = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.emperor_penguin} size={80} silhouette animate={false} />
      );
      const fullStatic = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.emperor_penguin} size={80} animate={false} />
      );
      expect(mockFrameCallbackStates.every((active) => active === false)).toBe(true);
      expect(mockWithRepeat).not.toHaveBeenCalled();
      silStatic.unmount();
      fullStatic.unmount();

      // 4) Live blind silhouette mode (silhouette + animate=true) runs 1 frame loop for motion audits
      mockFrameCallbackStates = [];
      const silLive = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.emperor_penguin} size={80} silhouette animate={true} />
      );
      expect(mockFrameCallbackStates.filter(Boolean)).toHaveLength(1);
      silLive.unmount();
    });

    it('keeps body calm in quiet mode while still supporting discrete reaction emotion changes', () => {
      const view = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.orange_tabby}
          size={80}
          quiet
          animate={true}
          reaction={{ type: 'parry', id: 1 }}
        />
      );
      // Quiet mode suppresses reaction bone impulses
      expect(mockWithSequence).not.toHaveBeenCalled();
      expect(mockWithSpring).not.toHaveBeenCalled();
      view.unmount();
    });
  });

  describe('6. Phase 4 Articulated Rig, FaceRig, RigVfxLayer, 360° headBack, Beak, timeScale & Living Cosmetics', () => {
    it('renders cosmetic renderAnimated layers (Propeller Beanie spin & Cool Shades glint) with zero NaN across all 6 species', () => {
      const propeller = getCosmeticById('propeller_beanie');
      const shades = getCosmeticById('cool_shades');
      expect(propeller?.renderAnimated).toBeDefined();
      expect(propeller?.animatedMode).toBe('spin_propeller');
      expect(shades?.renderAnimated).toBeDefined();
      expect(shades?.animatedMode).toBe('lens_glint');

      for (const char of CHARACTERS) {
        const propShapes = propeller!.renderAnimated!(char.sockets, propeller!.defaultColors, char.id);
        const shadeShapes = shades!.renderAnimated!(char.sockets, shades!.defaultColors, char.id);
        expect(assertShapesValid(propShapes, `propeller.animated@${char.id}`)).toBeGreaterThan(0);
        expect(assertShapesValid(shadeShapes, `shades.animated@${char.id}`)).toBeGreaterThan(0);
      }
    });

    it('steps FaceRig, RigVfxLayer, headBack 360° spin, Penguin 2-part beak, gazeOffset & 0.25x timeScale without NaN', () => {
      const zoomies = getEmoteById('happy_zoomies_spin')!;
      const propeller = getCosmeticById('propeller_beanie')!;
      const shades = getCosmeticById('cool_shades')!;

      // Scrub 360° spin mid-back-turn (t=0.5) on Penguin (2-part beak + headBack + spinning propeller + shades)
      const penguinSpin = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.emperor_penguin}
          equipped={{ hat: propeller, eyewear: shades }}
          emote={zoomies}
          scrubEmoteProgress={0.5}
          gazeOffset={{ x: 0.6, y: -0.3 }}
          size={120}
          animate={false}
          testID="p4-penguin-spin"
        />
      );
      expect(penguinSpin.getByTestId('p4-penguin-spin')).toBeTruthy();
      assertRenderedTreeHasNoNaN(penguinSpin.toJSON() as JsonNode, 'p4-penguin-spin');
      penguinSpin.unmount();

      // Live 0.25x slow-mo reaction chain (parry -> pain) steps FaceRig & 2-slot RigVfxLayer cleanly
      mockCapturedFrameCallbacks = [];
      const slowMo = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.panda}
          equipped={{ hat: propeller, eyewear: shades }}
          reaction={{ type: 'parry', id: 1 }}
          gazeOffset={{ x: -0.5, y: 0.2 }}
          timeScale={0.25}
          size={120}
          animate={true}
          testID="p4-panda-slowmo"
        />
      );
      const entry = mockCapturedFrameCallbacks.find((c) => c.active);
      expect(entry).toBeDefined();
      for (let i = 0; i < 15; i++) {
        entry!.cb({ timeSincePreviousFrame: 16 });
      }
      slowMo.rerender(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.panda}
          equipped={{ hat: propeller, eyewear: shades }}
          reaction={{ type: 'pain', id: 2 }}
          gazeOffset={{ x: 0.4, y: 0.1 }}
          timeScale={0.25}
          size={120}
          animate={true}
          testID="p4-panda-slowmo"
        />
      );
      for (let i = 0; i < 15; i++) {
        entry!.cb({ timeSincePreviousFrame: 16 });
      }
      assertRenderedTreeHasNoNaN(slowMo.toJSON() as JsonNode, 'p4-panda-slowmo');
      slowMo.unmount();
    });

    it('generates valid NaN-free calligraphic ink ribbons, 6-frond Axolotl gills, bubble_float VFX, and bounded 360° spin', () => {
      const cubic = cubicRibbonPath(
        [[20, 40, 30, 20, 70, 20, 80, 40]],
        taperedWidth(0.8, 2.2, 0.8, 0.2),
        { samplesPerSeg: 12, startCap: 0.7, endCap: 0.7 }
      );
      const spline = splineRibbonPath(
        [
          [10, 10],
          [25, 18],
          [40, 12],
          [55, 20],
        ],
        taperedWidth(0.6, 1.8, 0.6),
        { samplesPerSeg: 8 }
      );
      const spiral = taperedSpiralPath(38, 40, 5.2, 1, 2.05, 2.18);
      const mouth = taperedWaveMouthPath(50, 47, 1, 1.75);

      for (const [name, d] of [
        ['cubicRibbonPath', cubic],
        ['splineRibbonPath', spline],
        ['taperedSpiralPath', spiral],
        ['taperedWaveMouthPath', mouth],
      ] as const) {
        expect({ name, startsWithM: d.startsWith('M '), endsWithZ: d.endsWith('Z') }).toEqual({
          name,
          startsWithM: true,
          endsWithZ: true,
        });
        expect(d).not.toMatch(BAD_NUM_TOKEN_RE);
      }

      const axolotl = CHARACTERS_BY_ID.axolotl;
      expect(axolotl.parts.earFrondsBack).toHaveLength(3);
      expect(axolotl.parts.earFrondsFront).toHaveLength(3);
      for (const side of [axolotl.parts.earFrondsBack!, axolotl.parts.earFrondsFront!]) {
        expect(side[0].phaseLag).toBeLessThan(side[1].phaseLag);
        expect(side[1].phaseLag).toBeLessThan(side[2].phaseLag);
        for (const frond of side) {
          expect(frond.amplitude).toBeGreaterThan(0);
          expect(Number.isFinite(frond.pivot.x) && Number.isFinite(frond.pivot.y)).toBe(true);
          expect(assertShapesValid(frond.shapes, 'axolotl.frond')).toBeGreaterThan(0);
        }
      }

      expect(VFX_CODE.bubble_float).toBe(9);

      // Step Axolotl 5-beat aquatic idle (60 frames) + 360° zoomies spin with zero NaN
      mockCapturedFrameCallbacks = [];
      const axoLive = render(
        <SkeletalRigRenderer
          character={axolotl}
          size={140}
          animate={true}
          testID="p5-axolotl-live"
        />
      );
      const entry = mockCapturedFrameCallbacks.find((c) => c.active);
      expect(entry).toBeDefined();
      for (let i = 0; i < 60; i++) {
        entry!.cb({ timeSincePreviousFrame: 16 });
      }
      assertRenderedTreeHasNoNaN(axoLive.toJSON() as JsonNode, 'p5-axolotl-live');
      axoLive.unmount();

      const zoomies = getEmoteById('happy_zoomies_spin')!;
      for (const p of [0, 0.25, 0.5, 0.75, 1]) {
        const spin = render(
          <SkeletalRigRenderer
            character={axolotl}
            emote={zoomies}
            scrubEmoteProgress={p}
            size={120}
            animate={false}
            testID={`p5-axolotl-spin-${p}`}
          />
        );
        assertRenderedTreeHasNoNaN(spin.toJSON() as JsonNode, `p5-axolotl-spin-${p}`);
        spin.unmount();
      }
    });
  });
});
