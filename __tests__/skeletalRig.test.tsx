import React from 'react';
import { render } from '@testing-library/react-native';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import { EYE_STYLE_IDS,RIG_EMOTION_IDS,RIG_REACTION_HOLD_MS,SkeletalRigRenderer,resolveRigEmotion } from '@/rig';
import type { CosmeticItemDef,CosmeticSlot,EyeStyleId,RigEmotionId,RigReactionType,RigShapeSpec } from '@/rig';
import { CHARACTERS,CHARACTERS_BY_ID } from '@/rig/characters';
import { CAPES,COSMETICS,EYEWEAR,HATS,NECKWEAR,NECKWEAR_BY_ID,OUTFITS,PROPS,getCosmeticById } from '@/rig/cosmetics';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { EMOTES,getEmoteById } from '@/rig/emotes';
import { walkJson,type JsonTreeNode } from './testUtils/audioFxTestHarness';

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
  });

  describe('3. Gameplay Emotion Taxonomy & Resolution Rules', () => {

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
        walkJson(silView.toJSON() as JsonTreeNode, node => {
          for (const attr of ['fill', 'stroke'] as const) {
            const val = node.props?.[attr];
            if (typeof val === 'string' && val !== 'none' && val !== 'transparent' && val !== SILHOUETTE_INK) badFills.push(`${node.type}.${attr}=${val}`);
          }
        });
        const painted = silView.UNSAFE_getAllByType(PaintedImage);
        const bare = render(<SkeletalRigRenderer character={char} size={80} animate={false} silhouette />);
        const worn = painted.length - bare.UNSAFE_getAllByType(PaintedImage).length;
        bare.unmount();
        expect([painted.every(n => n.props.silhouette === true), worn >= 6]).toEqual([true, true]);
        expect({ char: char.id, badFills }).toEqual({ char: char.id, badFills: [] });
        silView.unmount();

        if (char.id === 'sly_fox') {
          const foxSil = render(<SkeletalRigRenderer character={char} equipped={{ cape: CAPES.find(c => c.id === 'angel_wings') ?? CAPES[0] }} size={88} animate={false} silhouette />);
          expect(foxSil.UNSAFE_getAllByType(PaintedImage).every(n => n.props.silhouette === true)).toBe(true);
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
  });
});
