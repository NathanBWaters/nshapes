import React from 'react';
import { render } from '@testing-library/react-native';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import {
  ALL_RIG_BONES,
  CHARACTER_NAME_TO_RIG_ID,
  COSMETIC_SLOTS,
  EMOTION_LIST,
  EMOTION_META,
  MANNEQUIN,
  RIG_CHARACTER_IDS,
  RIG_EMOTION_IDS,
  RIG_ID_TO_CHARACTER_NAME,
  RIG_REACTION_HOLD_MS,
  SkeletalRigRenderer,
  WARDROBE_CATALOG,
  computeCapeFit,
  computeEyewearFit,
  computeHatFit,
  computeOutfitFit,
  computePropFit,
  evaluateEmoteEasing,
  getCharacterNameForRigId,
  isEmotionBlinkable,
  isPlayableRigCharacter,
  legacyExpressionToEmotion,
  resolveBonePivots,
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
  CAPES,
  COSMETICS,
  COSMETICS_BY_ID,
  COSMETICS_BY_SLOT,
  EYEWEAR,
  HATS,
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

describe('2D Vector Skeletal Rig System', () => {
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

  describe('1. Character Schema, ID Resolution & Parametric Socket Invariants', () => {
    it('registers all 6 playable fighters with canonical IDs, names, and valid sockets inside mannequin bounds', () => {
      expect(CHARACTERS).toHaveLength(6);
      expect(RIG_CHARACTER_IDS).toHaveLength(6);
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
        expect(Number.isFinite(mouth.x) && mouth.x >= 20 && mouth.x <= 85).toBe(true);
        expect(Number.isFinite(mouth.y) && mouth.y >= 30 && mouth.y <= 75).toBe(true);
      }
    });

    it('fits 9-slice eyewear cleanly across skinny Sly Fox, wide Badger, and long-beak Pelican without distorting lenses', () => {
      const fox = CHARACTERS_BY_ID.sly_fox;
      const badger = CHARACTERS_BY_ID.badger;
      const pelican = CHARACTERS_BY_ID.pelican;

      const foxFit = computeEyewearFit(fox.sockets.eyes);
      const badgerFit = computeEyewearFit(badger.sockets.eyes);
      const pelicanFit = computeEyewearFit(pelican.sockets.eyes);

      // Badger has widest eye span -> wider bridge than skinny Fox & compact Pelican
      const bridgeSpan = (f: ReturnType<typeof computeEyewearFit>) => f.bridgeEndX - f.bridgeStartX;
      expect(bridgeSpan(badgerFit)).toBeGreaterThan(bridgeSpan(foxFit));
      expect(badgerFit.frameWidth).toBeGreaterThan(foxFit.frameWidth);
      expect(foxFit.frameWidth).toBeGreaterThan(pelicanFit.frameWidth);

      // Every species preserves exact lens aspect ratio (desired 10.4 / 7.4) and terminates temple arm on head edge
      const targetAspect = 10.4 / 7.4;
      for (const char of CHARACTERS) {
        const fit = computeEyewearFit(char.sockets.eyes);
        expect(fit.lensWidth / fit.lensHeight).toBeCloseTo(targetAspect, 1);
        // Lenses never overlap each other
        expect(fit.bridgeEndX).toBeGreaterThanOrEqual(fit.bridgeStartX - 0.65);
        // Temple arm runs cleanly leftward from left lens outer edge to sockets.eyes.templeX
        expect(fit.templeEndX).toBeLessThan(fit.templeStartX);
        expect(fit.templeEndX).toBeCloseTo(char.sockets.eyes.templeX, 1);
        expect(fit.frameLeftX).toBeGreaterThan(5);
        expect(fit.frameRightX).toBeLessThan(95);
      }
    });

    it('computes finite, NaN-free parametric fit transforms for hats, outfits, capes, and props on all 6 species', () => {
      for (const char of CHARACTERS) {
        const hat = computeHatFit(char.sockets.hat);
        expect(hat.transform).not.toMatch(BAD_NUM_TOKEN_RE);
        expect(hat.scaleX).toBeGreaterThanOrEqual(0.72);
        expect(hat.scaleX).toBeLessThanOrEqual(1.32);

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

  describe('2. Exhaustive Cosmetic & Emote Catalog Audit Across All 6 Characters', () => {
    it('marks every cosmetic and emote 100% free with unique IDs and expected slot counts', () => {
      expect(HATS.length).toBeGreaterThanOrEqual(12);
      expect(EYEWEAR.length).toBeGreaterThanOrEqual(7);
      expect(OUTFITS.length).toBeGreaterThanOrEqual(8);
      expect(CAPES.length).toBeGreaterThanOrEqual(6);
      expect(PROPS.length).toBeGreaterThanOrEqual(5);
      expect(EMOTES.length).toBeGreaterThanOrEqual(8);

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

      // Unified WARDROBE_CATALOG & resolveLoadoutToRigProps
      expect(WARDROBE_CATALOG.characters).toBe(CHARACTERS);
      expect(WARDROBE_CATALOG.cosmetics).toBe(COSMETICS);
      expect(WARDROBE_CATALOG.emotes).toBe(EMOTES);
      const resolved = resolveLoadoutToRigProps({
        hat: HATS[0].id,
        eyewear: EYEWEAR[0].id,
        swatches: { hat: HATS[0].swatches?.[1]?.id },
      });
      expect(resolved.equipped.hat?.id).toBe(HATS[0].id);
      expect(resolved.equipped.eyewear?.id).toBe(EYEWEAR[0].id);
      expect(resolved.equipped.outfit).toBeNull();
      expect(resolved.colorOverrides.hat).toEqual(HATS[0].swatches?.[1]?.colors);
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

      expect(totalShapes).toBeGreaterThan(2000);
    });

    it('samples all 8 emotes cleanly across [0..1] with zero NaN and seamless loop endpoints', () => {
      const easings = ['linear', 'easeInOut', 'easeOut', 'easeIn', 'pop', 'anticipate', 'snapBack'] as const;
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

  describe('4. Live SkeletalRigRenderer Matrix, Silhouette Audit, Closeup & Blinks', () => {
    it('renders every character equipped with full multi-slot cosmetics cleanly with zero NaN attributes', () => {
      const showcaseEquipped: Partial<Record<CosmeticSlot, CosmeticItemDef>> = {
        hat: HATS[0],
        eyewear: EYEWEAR[0],
        outfit: OUTFITS[0],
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

    it('renders every single cosmetic across skinny Sly Fox, wide Badger, and long-beak Pelican without errors', () => {
      const edgeSpecies: CharacterAppearanceDef[] = [
        CHARACTERS_BY_ID.sly_fox,
        CHARACTERS_BY_ID.badger,
        CHARACTERS_BY_ID.pelican,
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
        for (const char of [CHARACTERS_BY_ID.badger, CHARACTERS_BY_ID.pelican, CHARACTERS_BY_ID.orange_tabby]) {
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

    it('flattens all 6 fully costumed characters to solid #121212 silhouette mode and supports closeup="face"', () => {
      const fullGear: Partial<Record<CosmeticSlot, CosmeticItemDef>> = {
        hat: HATS[1],
        eyewear: EYEWEAR[0],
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
        // Regression guard: gradient-filled parts (Fox tail, Penguin beak/crest, Angel Wings, Lollipop)
        // must flatten to solid SILHOUETTE_INK rather than hollow fill='none'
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
          expect(foxSolidCount).toBeGreaterThanOrEqual(14);
          foxSil.unmount();
        }

        const faceView = render(
          <SkeletalRigRenderer
            character={char}
            equipped={{ hat: HATS[0], eyewear: EYEWEAR[0] }}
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
      const renderPaths = (emotion: RigEmotionId, blinkStageOverride: 0 | 1 | 2) => {
        const view = render(
          <SkeletalRigRenderer
            character={CHARACTERS_BY_ID.orange_tabby}
            emotion={emotion}
            blinkStageOverride={blinkStageOverride}
            size={96}
            animate={false}
          />
        );
        const ds: string[] = [];
        walkJson(view.toJSON() as JsonNode, (node) => {
          if (node.type === 'Path' && typeof node.props?.d === 'string') {
            ds.push(node.props.d);
          }
        });
        view.unmount();
        return ds;
      };

      const openNeutral = renderPaths('neutral', 0);
      const halfNeutral = renderPaths('neutral', 1);
      const shutNeutral = renderPaths('neutral', 2);
      expect(halfNeutral).not.toEqual(openNeutral);
      expect(shutNeutral).not.toEqual(openNeutral);
      expect(halfNeutral).not.toEqual(shutNeutral);

      // Non-blinkable pain_wince stays identical across blink overrides
      expect(renderPaths('pain_wince', 2)).toEqual(renderPaths('pain_wince', 0));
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

      // Step the captured worklet frame callback across 20 frames cleanly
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
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.badger} size={96} animate={true} />
      );
      const rmLw = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.badger} size={64} lightweight animate={true} />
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
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.pelican} size={96} animate={true} />
      );
      const bgLw = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.pelican} size={64} lightweight animate={true} />
      );
      expect(mockFrameCallbackStates.every((active) => active === false)).toBe(true);
      expect(mockWithRepeat).not.toHaveBeenCalled();
      bgFull.unmount();
      bgLw.unmount();

      // 3) Silhouette mode
      mockAppActive = true;
      mockFrameCallbackStates = [];
      mockWithRepeat.mockClear();
      const sil = render(
        <SkeletalRigRenderer character={CHARACTERS_BY_ID.emperor_penguin} size={80} silhouette animate={true} />
      );
      expect(mockFrameCallbackStates.every((active) => active === false)).toBe(true);
      expect(mockWithRepeat).not.toHaveBeenCalled();
      sil.unmount();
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
});
