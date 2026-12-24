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
import type { BiomeId } from '@/adventure/types';
import { StageAtmosphereOverlay } from '@/adventure/components/StageAtmosphereOverlay';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import { SILHOUETTE_INK } from '@/components/illustration/primitives';
import {
  BIOME_LIGHTING,
  DIE_CUT_CARDSTOCK,
  DIE_CUT_CAST_SHADOW,
  DIE_CUT_KRAFT_EDGE,
  STORYBOOK_BATTLE_WEAR,
  STORYBOOK_INK,
  STORYBOOK_INK_DEEP,
  STORYBOOK_VETO_RULES,
  gradeCharacterPaletteForBiome,
  gradeCosmeticColorsForBiome,
  gradeHexTowardBiome,
  lerpHexColor,
} from '@/theme/storybookArtTokens';
import {
  CHARACTERS,
  CHARACTERS_BY_ID,
  SkeletalRigRenderer,
  validateCharacterSockets,
} from '@/rig';
import { CAPES, EYEWEAR, HATS, NECKWEAR, OUTFITS, PROPS } from '@/rig/cosmetics';
import { makePlushOrb, makeTone, rim } from '@/rig/cosmetics/shading';
import { buildBoilRibbonPair, svgPathToTaperedRibbon } from '@/rig/ink';
import {
  RigFacePlastersSvg,
  RigHeadForeheadGauzeSvg,
  RigKoHaloSvg,
  RigSweatDropSvg,
  RigTorsoScuffsSvg,
  computeRigBattleWearLayout,
} from '@/rig/RigBattleWear';
import { walkJson, type JsonTreeNode } from './testUtils/audioFxTestHarness';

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

  describe('1. storybookArtTokens.ts — Art Bible, Hex Blending & Biome Grading', () => {
    it('exports canonical storybook ink, die-cut cardstock, battle-wear, veto rules, and all 5 calibrated BIOME_LIGHTING entries', () => {
      expect(STORYBOOK_INK).toBe('#342119');
      expect(STORYBOOK_INK_DEEP).toBe('#261710');
      expect(DIE_CUT_CARDSTOCK).toBe('#FDFBF7');
      expect(DIE_CUT_KRAFT_EDGE).toBe('#D4BE9B');
      expect(DIE_CUT_CAST_SHADOW).toContain('rgba(');
      expect(STORYBOOK_VETO_RULES.length).toBeGreaterThanOrEqual(5);
      for (const rule of STORYBOOK_VETO_RULES) {
        expect(typeof rule === 'string' && rule.trim().length > 10).toBe(true);
      }

      for (const biomeId of ALL_BIOMES) {
        const L = BIOME_LIGHTING[biomeId];
        expect(L).toBeDefined();
        expect(HEX6_RE.test(L.ambientHex)).toBe(true);
        expect(HEX6_RE.test(L.sunHex)).toBe(true);
        expect(HEX6_RE.test(L.bounceHex)).toBe(true);
        expect(L.ambientMix).toBeGreaterThanOrEqual(0.08);
        expect(L.ambientMix).toBeLessThanOrEqual(0.14);
        expect(L.sunOpacity).toBeGreaterThanOrEqual(0.05);
        expect(L.sunOpacity).toBeLessThanOrEqual(0.09);
        expect(L.bounceOpacity).toBeGreaterThanOrEqual(0.04);
        expect(L.bounceOpacity).toBeLessThanOrEqual(0.08);
        expect(L.paperGrainOpacity).toBeGreaterThanOrEqual(0.055);
        expect(L.paperGrainOpacity).toBeLessThanOrEqual(0.08);
        expect(L.shadowCore.startsWith('rgba(')).toBe(true);
        expect(L.shadowHalo.startsWith('rgba(')).toBe(true);
      }
    });

    it('lerpHexColor handles 6-digit & 3-digit hex, clamps t, and safely passes through non-hex strings untouched', () => {
      expect(lerpHexColor('#000000', '#FFFFFF', 0)).toBe('#000000');
      expect(lerpHexColor('#000000', '#FFFFFF', 1)).toBe('#FFFFFF');
      expect(lerpHexColor('#000000', '#FFFFFF', 0.5)).toBe('#808080');
      expect(lerpHexColor('#000', '#FFF', 0.5)).toBe('#808080');
      expect(lerpHexColor('#102030', '#FFFFFF', -0.5)).toBe('#102030');
      expect(lerpHexColor('#102030', '#FFFFFF', 2.5)).toBe('#FFFFFF');

      for (const passthrough of ['rgba(44, 30, 18, 0.24)', 'rgb(10, 20, 30)', 'none', 'transparent', 'url(#grad)', '']) {
        expect(lerpHexColor(passthrough, '#F7DC94', 0.5)).toBe(passthrough);
      }
      expect(lerpHexColor('#DFA96E', 'transparent', 0.5)).toBe('#DFA96E');
    });

    it('grades single hex swatches, CharacterPalette, and CosmeticColorSet per biome while preserving identity when biomeId is undefined', () => {
      const tabbyPal = CHARACTERS_BY_ID.orange_tabby.palette;
      const sampleCos = { primary: '#D45749', secondary: '#5B86B4', accent: '#EFC654', stroke: STORYBOOK_INK };

      expect(gradeHexTowardBiome('#DFA96E', undefined)).toBe('#DFA96E');
      expect(gradeCharacterPaletteForBiome(tabbyPal, undefined)).toBe(tabbyPal);
      expect(gradeCosmeticColorsForBiome(sampleCos, undefined)).toBe(sampleCos);

      const gradedBases = new Set<string>();
      for (const biomeId of ALL_BIOMES) {
        const gradedHex = gradeHexTowardBiome('#DFA96E', biomeId);
        expect(HEX6_RE.test(gradedHex)).toBe(true);
        expect(gradedHex).not.toBe('#DFA96E');

        const gp = gradeCharacterPaletteForBiome(tabbyPal, biomeId);
        expect(gp).not.toBe(tabbyPal);
        expect(HEX6_RE.test(gp.lit)).toBe(true);
        expect(HEX6_RE.test(gp.base)).toBe(true);
        expect(HEX6_RE.test(gp.shadow)).toBe(true);
        expect(HEX6_RE.test(gp.stroke)).toBe(true);
        gradedBases.add(gp.base);

        const gc = gradeCosmeticColorsForBiome(sampleCos, biomeId);
        expect(gc).not.toBe(sampleCos);
        expect(HEX6_RE.test(gc.primary)).toBe(true);
        expect(HEX6_RE.test(gc.secondary)).toBe(true);
        expect(HEX6_RE.test(gc.accent)).toBe(true);
        expect(HEX6_RE.test(gc.stroke!)).toBe(true);
      }
      expect(gradedBases.size).toBeGreaterThanOrEqual(4);
    });

    it('cosmetic matte gouache shading helpers produce soft 4-stop ramps and matte dry-brush rims', () => {
      const toneGrad = makeTone('#D45749');
      expect(toneGrad.stops).toHaveLength(4);
      expect(toneGrad.base).toBe('#D45749');
      expect(HEX6_RE.test(toneGrad.lit)).toBe(true);
      expect(HEX6_RE.test(toneGrad.shadow)).toBe(true);

      const orbGrad = makePlushOrb('#EFC654');
      expect(orbGrad.stops).toHaveLength(4);
      expect(Number(orbGrad.r)).toBeGreaterThanOrEqual(0.75);

      const softRim = rim('M 10 10 L 20 12', { strokeWidth: 2, opacity: 0.65 });
      expect(softRim.kind).toBe('rim');
      if (softRim.kind === 'rim') {
        expect(softRim.stroke).toBe('#FAF3E3');
        expect(softRim.opacity ?? 1).toBeLessThanOrEqual(0.45);
      }
    });
  });

  describe('2. ink.ts — Sunlit/Shadow Tapered Ribbons & Coherent Boil Pairs', () => {
    // Closed circle-like cubic contour in CW and reversed CCW winding around (50, 50)
    const CW_LOOP =
      'M 50 20 C 66.57 20, 80 33.43, 80 50 C 80 66.57, 66.57 80, 50 80 C 33.43 80, 20 66.57, 20 50 C 20 33.43, 33.43 20, 50 20 Z';
    const CCW_LOOP =
      'M 50 20 C 33.43 20, 20 33.43, 20 50 C 20 66.57, 33.43 80, 50 80 C 66.57 80, 80 66.57, 80 50 C 80 33.43, 66.57 20, 50 20 Z';

    const measureCornerWidths = (d: string) => {
      const { outer, inner } = parseClosedRibbonRings(d);
      expect(outer.length).toBe(inner.length);
      let sunSum = 0, sunCount = 0, shadeSum = 0, shadeCount = 0;
      for (let i = 0; i < outer.length; i++) {
        const mx = (outer[i][0] + inner[i][0]) * 0.5;
        const my = (outer[i][1] + inner[i][1]) * 0.5;
        const w = Math.hypot(outer[i][0] - inner[i][0], outer[i][1] - inner[i][1]);
        if (mx < 42 && my < 42) { sunSum += w; sunCount += 1; }
        if (mx > 58 && my > 58) { shadeSum += w; shadeCount += 1; }
      }
      expect(sunCount).toBeGreaterThan(0);
      expect(shadeCount).toBeGreaterThan(0);
      return { sunMean: sunSum / sunCount, shadeMean: shadeSum / shadeCount };
    };

    it('tapers sunlit upper-left edge thinner than bottom-right shadow underside on both CW and CCW paths', () => {
      for (const contour of [CW_LOOP, CCW_LOOP]) {
        const ribbon = svgPathToTaperedRibbon(contour, { baseWidth: 2.4, wobble: 0, samplesPerSeg: 8 });
        expect(ribbon).not.toBeNull();
        expect(ribbon!).not.toMatch(BAD_NUM_RE);
        const { sunMean, shadeMean } = measureCornerWidths(ribbon!);
        expect(sunMean).toBeLessThan(2.0);
        expect(shadeMean).toBeGreaterThan(2.6);
        expect(shadeMean).toBeGreaterThan(sunMean * 1.45);
      }
    });

    it('produces smooth coherent normal-displaced boil (no jagged spikes) and distinct deterministic boil pairs', () => {
      const clean = svgPathToTaperedRibbon(CW_LOOP, { baseWidth: 2.4, wobble: 0, samplesPerSeg: 8 })!;
      const pair = buildBoilRibbonPair(CW_LOOP, { baseWidth: 2.4, wobble: 0.28, seed: 11, samplesPerSeg: 8 });
      expect(pair).not.toBeNull();
      const [ribbonA, ribbonB] = pair!;
      expect(ribbonA).not.toBe(ribbonB);
      expect(ribbonA).not.toMatch(BAD_NUM_RE);
      expect(ribbonB).not.toMatch(BAD_NUM_RE);

      // Centerline displacement relative to wobble=0 must vary smoothly between adjacent vertices
      const baseRings = parseClosedRibbonRings(clean);
      const boilRings = parseClosedRibbonRings(ribbonA);
      const disps = baseRings.outer.map((_, i) => {
        const bx = (baseRings.outer[i][0] + baseRings.inner[i][0]) * 0.5;
        const by = (baseRings.outer[i][1] + baseRings.inner[i][1]) * 0.5;
        const wx = (boilRings.outer[i][0] + boilRings.inner[i][0]) * 0.5;
        const wy = (boilRings.outer[i][1] + boilRings.inner[i][1]) * 0.5;
        return Math.hypot(wx - bx, wy - by);
      });
      const maxDisp = Math.max(...disps);
      expect(maxDisp).toBeGreaterThan(0.05);
      expect(maxDisp).toBeLessThanOrEqual(0.35);
      for (let i = 1; i < disps.length; i++) {
        expect(Math.abs(disps[i] - disps[i - 1])).toBeLessThan(0.25);
      }
    });

    it('returns null safely on SVG arcs (A/a), multi-subpath contours, and malformed/empty paths', () => {
      expect(svgPathToTaperedRibbon('M 20 50 A 30 30 0 1 0 80 50 Z')).toBeNull();
      expect(svgPathToTaperedRibbon('M 10 10 L 30 10 L 30 30 Z M 50 50 L 70 50 L 70 70 Z')).toBeNull();
      expect(buildBoilRibbonPair('M 20 50 a 10 10 0 1 1 20 0')).toBeNull();
      expect(buildBoilRibbonPair('')).toBeNull();
    });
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
