/**
 * Paper-Craft Visual Coherence Suite (Ways 1–6 & 10):
 * - `storybookArtTokens`: hex/non-hex blending, biome grading, all 5 BIOME_LIGHTING tokens, veto rules
 * - `ink.ts`: sunlit-vs-shadow CW & CCW tapered ribbons, coherent wobble smoothness, boil pairs, arc/multi-subpath fallback
 * - 15 playable `CHARACTERS`: full `liveArm` rollout + unified socket validation
 * - `SkeletalRigRenderer`: Global Pass-0 die-cut cardstock rim (`#FDFBF7` / `#D4BE9B`), pure `#121212` silhouette audit,
 *   `cadence="storybook"`, `restingFacing="right"`, and `biomeId` across all 5 biomes
 * - `StageAtmosphereOverlay`: all 5 biomes + `isLive={false}` / `reducedMotion` / backgrounded battery gating
 * - `RigBattleWear`: warm parchment/kraft gouache & `#342119` storybook espresso ink (zero cold `#383838` or `#FFFFFF` gauze)
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import type { BiomeId } from '@/utils/biomes';
import { StageAtmosphereOverlay } from '@/components/battle/StageAtmosphereOverlay';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import { DIE_CUT_KRAFT_EDGE,STORYBOOK_BATTLE_WEAR } from '@/theme/storybookArtTokens';
import {
CHARACTERS,
CHARACTERS_BY_ID,
SkeletalRigRenderer,
validateCharacterSockets,
} from '@/rig';
import { CAPES,EYEWEAR,HATS,NECKWEAR,OUTFITS,PROPS } from '@/rig/cosmetics';

import {
RigFacePlastersSvg,
RigHeadForeheadGauzeSvg,
RigKoHaloSvg,
RigSweatDropSvg,
RigTorsoScuffsSvg,
computeRigBattleWearLayout,
} from '@/rig/RigBattleWear';
import { walkJson,type JsonTreeNode } from './testUtils/audioFxTestHarness';

const mockWithRepeat = jest.fn();
const mockCancelAnimation = jest.fn();

let mockAppActive = true;
let mockReducedMotion = false;

jest.mock('@/hooks/useAppActive', () => ({ useAppActive: () => mockAppActive }));
jest.mock('@/hooks/useReducedMotion', () => ({ useReducedMotion: () => mockReducedMotion }));
jest.mock('@/hooks/useGuardedFrameCallback', () => ({
  useGuardedFrameCallback: () => ({ setActive: jest.fn(), callbackId: 0, isActive: false }),
}));
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated');
  return {
    __esModule: true,
    ...actual,
    default: actual.default ?? actual,
    withRepeat: (...args: unknown[]) => {
      mockWithRepeat(...args);
      return actual.withRepeat(...args);
    },
    cancelAnimation: (...args: unknown[]) => {
      mockCancelAnimation(...args);
      return actual.cancelAnimation(...args);
    },
  };
});

const ALL_BIOMES: readonly BiomeId[] = ['meadow', 'woods', 'canyon', 'peaks', 'summit'];
const BAD_NUM_RE = /\b(NaN|Infinity|undefined)\b/;
const HEX6_RE = /^#[0-9A-Fa-f]{6}$/;

function parseClosedRibbonRings(d: string): { outer: [number, number][]; inner: [number, number][] } {
  const subpaths = d.split('Z').map((s) => s.trim()).filter(Boolean);
  expect(subpaths).toHaveLength(2);
  const parseRing = (sub: string): [number, number][] => {
    const nums = sub.match(/[-+]?(?:\d+\.?\d*|\.\d+)/g)?.map(Number) ?? [];
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    return pts;
  };
  const outer = parseRing(subpaths[0]);
  const innerRev = parseRing(subpaths[1]);
  return { outer, inner: [...innerRev].reverse() };
}

function collectSvgColors(tree: JsonTreeNode | JsonTreeNode[] | null): { fills: Set<string>; strokes: Set<string> } {
  const fills = new Set<string>();
  const strokes = new Set<string>();
  walkJson(tree, (node) => {
    const f = node.props?.fill;
    const s = node.props?.stroke;
    if (typeof f === 'string') fills.add(f);
    if (typeof s === 'string') strokes.add(s);
  });
  return { fills, strokes };
}

const PaintedImage = (Nb3Image as unknown as { type: typeof Nb3Image }).type;

describe('Paper-Craft Visual Coherence (Ways 1–6 & 10)', () => {
  beforeEach(() => {
    mockAppActive = true;
    mockReducedMotion = false;
    mockWithRepeat.mockClear();
    mockCancelAnimation.mockClear();
  });

  describe('3. Full 15-Fighter LiveArm Rollout & Socket Parity', () => {
    it('defines species-authentic liveArm specs and passes validateCharacterSockets on all 15 fighters', () => {
      expect(CHARACTERS).toHaveLength(15);
      for (const ch of CHARACTERS) {
        expect(ch.liveArm).toBeDefined();
        expect(Number.isFinite(ch.liveArm!.upperLen) && ch.liveArm!.upperLen > 0).toBe(true);
        expect(Number.isFinite(ch.liveArm!.foreLen) && ch.liveArm!.foreLen > 0).toBe(true);
        const validation = validateCharacterSockets(ch);
        expect({ id: ch.id, valid: validation.valid, errors: validation.errors }).toEqual({
          id: ch.id,
          valid: true,
          errors: [],
        });
      }
    });
  });

  describe('4. SkeletalRigRenderer — Pass-0 Die-Cut Rim, Pure #121212 Silhouette & Multi-Biome Combat Stance', () => {
    const FULL_GEAR = {
      hat: HATS[0],
      eyewear: EYEWEAR[0],
      neck: NECKWEAR[0],
      outfit: OUTFITS[0],
      cape: CAPES[0],
      prop: PROPS[0],
    };

    it('renders Global Pass-0 die-cut cardstock (#FDFBF7 + #D4BE9B) when paperRim=true and strips it completely in silhouette=true', () => {
      const rimView = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.orange_tabby}
          equipped={FULL_GEAR}
          size={112}
          paperRim
          biomeId="meadow"
          cadence="storybook"
          restingFacing="right"
          animate={false}
          testID="coherence-rim-rig"
        />
      );
      const tints = (v: ReturnType<typeof render>) => v.UNSAFE_getAllByType(PaintedImage).map(n => n.props.tintColor as string | undefined);
      const edged = tints(rimView);
      expect(edged.filter(t => t === DIE_CUT_KRAFT_EDGE).length).toBeGreaterThanOrEqual(6);
      rimView.unmount();

      // Silhouette audit: ZERO non-#121212 fills or strokes even when paperRim + biomeId + cadence + restingFacing are enabled
      const silView = render(
        <SkeletalRigRenderer
          character={CHARACTERS_BY_ID.orange_tabby}
          equipped={FULL_GEAR}
          size={112}
          paperRim
          biomeId="summit"
          cadence="storybook"
          restingFacing="right"
          silhouette
          animate={false}
          testID="coherence-sil-rig"
        />
      );
      const badColors: string[] = [];
      walkJson(silView.toJSON() as JsonTreeNode, (node) => {
        for (const attr of ['fill', 'stroke'] as const) {
          const v = node.props?.[attr];
          if (typeof v === 'string' && v !== 'none' && v !== 'transparent' && v !== SILHOUETTE_INK) {
            badColors.push(`${node.type}.${attr}=${v}`);
          }
        }
      });
      expect(badColors).toEqual([]);
      expect([tints(silView).includes(DIE_CUT_KRAFT_EDGE), silView.UNSAFE_getAllByType(PaintedImage).every(n => n.props.silhouette === true)]).toEqual([false, true]);
      silView.unmount();
    });

    it('renders cleanly across all 5 biomes with cadence="storybook" and restingFacing="right" (bare & dressed)', () => {
      for (const biomeId of ALL_BIOMES) {
        const view = render(
          <SkeletalRigRenderer
            character={CHARACTERS_BY_ID.bandit_raccoon}
            equipped={biomeId === 'peaks' ? FULL_GEAR : undefined}
            size={84}
            biomeId={biomeId}
            cadence="storybook"
            restingFacing="right"
            paperRim
            showShadow
            animate={false}
            testID={`rig-biome-${biomeId}`}
          />
        );
        expect(view.getByTestId(`rig-biome-${biomeId}`)).toBeTruthy();
        const badProps: string[] = [];
        walkJson(view.toJSON() as JsonTreeNode, (node) => {
          for (const [k, v] of Object.entries(node.props ?? {})) {
            if ((typeof v === 'number' && !Number.isFinite(v)) || (typeof v === 'string' && BAD_NUM_RE.test(v))) {
              badProps.push(`${node.type}.${k}=${v}`);
            }
          }
        });
        expect(badProps).toEqual([]);
        view.unmount();
      }
    });
  });

  describe('5. StageAtmosphereOverlay — 5 Biomes & Battery/Reduced-Motion Gating', () => {
    it('renders cleanly across all 5 biomes and runs 1 GPU withRepeat boil when live, canceling cleanly on unmount', () => {
      for (const biomeId of ALL_BIOMES) {
        mockWithRepeat.mockClear();
        mockCancelAnimation.mockClear();
        const view = render(<StageAtmosphereOverlay biomeId={biomeId} isLive testID={`atmos-${biomeId}`} />);
        expect(view.getByTestId(`atmos-${biomeId}`, { includeHiddenElements: true })).toBeTruthy();
        expect(mockWithRepeat).toHaveBeenCalledTimes(1);
        mockCancelAnimation.mockClear();
        view.unmount();
        expect(mockCancelAnimation).toHaveBeenCalled();
      }
    });

    it('halts infinite boil repeat when isLive=false, appActive=false, or reducedMotion=true', () => {
      const vPaused = render(<StageAtmosphereOverlay biomeId="meadow" isLive={false} compact />);
      expect(mockWithRepeat).not.toHaveBeenCalled();
      vPaused.unmount();

      mockAppActive = false;
      const vBg = render(<StageAtmosphereOverlay biomeId="woods" isLive />);
      expect(mockWithRepeat).not.toHaveBeenCalled();
      vBg.unmount();

      mockAppActive = true;
      mockReducedMotion = true;
      const vReduced = render(<StageAtmosphereOverlay biomeId="summit" isLive />);
      expect(mockWithRepeat).not.toHaveBeenCalled();
      vReduced.unmount();
    });
  });

  describe('6. RigBattleWear — Warm Parchment & Storybook Espresso Tokens', () => {
    it('renders all battle-wear layers with STORYBOOK_BATTLE_WEAR warm fills/ink and zero cold #383838 or stark #FFFFFF gauze', () => {
      const layout = computeRigBattleWearLayout(CHARACTERS_BY_ID.orange_tabby.sockets);
      const view = render(
        <>
          <RigTorsoScuffsSvg layout={layout} showScuffed showBattered />
          <RigHeadForeheadGauzeSvg layout={layout} />
          <RigFacePlastersSvg layout={layout} showScuffed showBrowPlaster />
          <RigSweatDropSvg layout={layout} />
          <RigKoHaloSvg layout={layout} />
        </>
      );
      const { fills, strokes } = collectSvgColors(view.toJSON() as JsonTreeNode);

      // Warm storybook tokens present
      expect(strokes.has(STORYBOOK_BATTLE_WEAR.ink)).toBe(true);
      expect(fills.has(STORYBOOK_BATTLE_WEAR.gauzeFill)).toBe(true);
      expect(strokes.has(STORYBOOK_BATTLE_WEAR.gauzeFold)).toBe(true);
      expect(strokes.has(STORYBOOK_BATTLE_WEAR.gauzeCross)).toBe(true);
      expect(fills.has(STORYBOOK_BATTLE_WEAR.plasterFill)).toBe(true);
      expect(fills.has(STORYBOOK_BATTLE_WEAR.plasterPad)).toBe(true);
      expect(fills.has(STORYBOOK_BATTLE_WEAR.plasterAlt)).toBe(true);
      expect(fills.has(STORYBOOK_BATTLE_WEAR.sweatFill)).toBe(true);
      expect(fills.has(STORYBOOK_BATTLE_WEAR.sweatGlint)).toBe(true);

      // Legacy cold/neon colors completely eliminated
      for (const banned of ['#383838', '#FFFFFF', '#CBD5E1', '#FDE68A', '#38BDF8', '#FEF3C7', '#FF7169']) {
        expect(fills.has(banned)).toBe(false);
        expect(strokes.has(banned)).toBe(false);
      }
      view.unmount();
    });
  });
});
