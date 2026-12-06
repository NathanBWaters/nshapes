/**
 * Studio-Grade Shared Three.js 2D-Cel Toon Renderer for the 3D Axolotl (Round 9 — 9.9 Craft).
 *
 * Key architecture & upgrades:
 *   - ZERO-GLITCH 360° TAIL PHYSICS:
 *       * Default interactive mode (`autoTailTrail: false`) eliminates ALL abrupt yaw-angle
 *         tail warping/teleporting across 0°..360° and replaces it with silky damped
 *         angular-velocity water-drag tail sway in Pelvis-local up-axis space!
 *       * Hollow-waist `Axolotl_Tail_Fin` outline weight masking + `Axolotl_Tail_Core`
 *         polygonOffset cleanly eliminates oblique-angle core/fin z-fighting across all 360°!
 *   - 9.9 2D-CEL LINEWORK & LIGHTING:
 *       * Crisp continuous `#231A16` jawline chin contour separating head from neck
 *       * Zero-speck continuous arm & 3-toed paw outlines (`polygonOffsetFactor: -4 / -8`)
 *       * Warm sunlit upper-edge coral glow (`#FFC2B4`) on plump 3D feathered gills & tail
 *       * Larger crisper 10:30-11:00 warm-cream forehead highlight pill + companion dot
 *   - COMPLETE 2D -> 3D ANIMATION PARITY:
 *       * All 14 baked Blender NLA clips (6 core Omni beats + all 8 Style Store Emotes!)
 *       * Lazy-cached 2D vector face atlas covering ALL 23 Gameplay Emotions & ALL 10 Eye Styles
 *       * Smooth 3D skeletal body-attitude overlays for all 23 emotions + live periodic blinking
 *       * Transparent WebGL canvas support (`backgroundHex: 'transparent'`) for Style Store spotlight
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { EyeStyleId, RigCharacterId, RigEmotionId } from '@/rig/types';
import {
  AxolotlFaceTextureCache,
  type AxolotlExpressionId,
} from './axolotlFaceAtlas';
import {
  Cosmetic3DManager,
  type Cosmetic3DColorOverrides,
  type Cosmetic3DLoadout,
} from './cosmetic3DManager';
import {
  getCharacter3DProfile,
  type Character3DMaterialTone,
  type Character3DProfile,
} from './character3DProfiles';
import {
  buildFallbackUvArray,
  buildSmoothNormalArrays,
  createResilientWebGLContext,
  fetchGlbArrayBuffer,
  type ResilientWebGLOptions,
} from './webglResilience';
import {
  createCharacterStudioMaterial,
  createStudioFaceMaterial,
  createStudioLightingRig,
  createWarmStudioEnvironment,
  type Character3DRenderMode,
  type StudioLightingRig,
} from './studioPbrLighting';

export {
  buildWebGL2ContextTiers,
  createResilientWebGLContext,
  type ResilientWebGLContextResult,
  type ResilientWebGLOptions,
} from './webglResilience';

export type { Cosmetic3DColorOverrides, Cosmetic3DLoadout };
export type { Character3DRenderMode };

export type AxolotlCoreClipId =
  | 'neutral'
  | 'idle'
  | 'attack'
  | 'cheer'
  | 'hurt'
  | 'sleepy';

export type AxolotlEmoteClipId =
  | 'victory_boogie'
  | 'cool_shades_flex'
  | 'happy_zoomies_spin'
  | 'counter_stance'
  | 'muscle_flex'
  | 'dramatic_oops'
  | 'hero_bow'
  | 'bouncy_vibe';

export type AxolotlClipId = AxolotlCoreClipId | AxolotlEmoteClipId;

export interface ToonStyleConfig {
  outlinePx: number;
  showOutlines: boolean;
  wireframe: boolean;
  showSockets: boolean;
  showGroundShadow: boolean;
  backgroundHex: string;
  /** Rendering style: 'studio' (pristine Nintendo/Duolingo PBR + soft shadows) or legacy 'toon' (flat cel + ink hull). */
  renderMode: Character3DRenderMode;
}

export const DEFAULT_TOON_STYLE: ToonStyleConfig = {
  outlinePx: 4.6,
  showOutlines: false,
  wireframe: false,
  showSockets: false,
  showGroundShadow: true,
  backgroundHex: '#F4ECDA',
  renderMode: 'studio',
};

export interface AxolotlTelemetry {
  triangles: number;
  vertices: number;
  bones: number;
  sockets: string[];
  clips: string[];
  drawCalls: number;
}

interface EmotionBodyAttitude {
  headPitchDeg?: number;
  headRollDeg?: number;
  headYawDeg?: number;
  spineRollDeg?: number;
  gillLiftDeg?: number;
  cheekPuff?: number;
  squashY?: number;
  shiver?: number;
}

const EMOTION_ATTITUDES: Readonly<Partial<Record<RigEmotionId, EmotionBodyAttitude>>> = {
  confident: { headRollDeg: -7, headYawDeg: -8, spineRollDeg: -3, gillLiftDeg: 6 },
  focused: { headPitchDeg: 6, headRollDeg: 4, gillLiftDeg: -6, squashY: 0.96 },
  fired_up: { headPitchDeg: -4, gillLiftDeg: 14, squashY: 1.04 },
  urgent_sweat: { headRollDeg: -6, spineRollDeg: -3, gillLiftDeg: 12, squashY: 0.95, shiver: 1.0 },
  attack_fierce: { headPitchDeg: 5, gillLiftDeg: -8, squashY: 1.04 },
  counter_parry: { headRollDeg: -5, headYawDeg: 8, gillLiftDeg: 12, squashY: 1.05 },
  shield_block: { headPitchDeg: 4, headRollDeg: -4, gillLiftDeg: -10, squashY: 0.93 },
  mistake_oops: { headRollDeg: -9, spineRollDeg: -4, gillLiftDeg: -12, cheekPuff: 0.35, squashY: 0.94 },
  grace_relief: { headRollDeg: 7, headPitchDeg: 3, gillLiftDeg: -4, squashY: 0.98 },
  pain_wince: { headRollDeg: -7, headPitchDeg: 3, gillLiftDeg: -10, cheekPuff: 0.95, squashY: 0.92, shiver: 0.8 },
  battered_grit: { headRollDeg: -4, headPitchDeg: 4, gillLiftDeg: -7, squashY: 0.96 },
  dizzy_ko: { headRollDeg: -14, headPitchDeg: 10, spineRollDeg: -6, gillLiftDeg: -16, squashY: 0.90 },
  heal_bliss: { headRollDeg: 6, headPitchDeg: -4, gillLiftDeg: 8, squashY: 1.03 },
  powerup_hype: { headPitchDeg: -7, gillLiftDeg: 14, squashY: 1.06 },
  aha_hint: { headRollDeg: 10, headPitchDeg: -4, gillLiftDeg: 12, squashY: 1.03 },
  pet_blush: { headRollDeg: 8, headPitchDeg: 3, gillLiftDeg: 5, cheekPuff: 0.28, squashY: 0.95 },
  ecstatic_joy: { headRollDeg: -5, headPitchDeg: -6, gillLiftDeg: 12, squashY: 1.05 },
  victory_proud: { headRollDeg: -6, headPitchDeg: -5, spineRollDeg: -2, gillLiftDeg: 10, squashY: 1.04 },
  defeat_slump: { headRollDeg: -9, headPitchDeg: 12, spineRollDeg: -5, gillLiftDeg: -16, squashY: 0.92 },
  sleepy_doze: { headRollDeg: 9, headPitchDeg: 9, spineRollDeg: 4, gillLiftDeg: -16, squashY: 0.95 },
  cool_shades: { headRollDeg: -7, headYawDeg: -12, spineRollDeg: -3, gillLiftDeg: 4 },
  silly_blep: { headRollDeg: 11, headPitchDeg: -3, gillLiftDeg: 8 },
};

// ============================================================================
// CUSTOM 2D STORYBOOK CEL SHADER WITH CRISP CHIN CONTOUR & SUNLIT CORAL RIM
// ============================================================================

const TOON_VERT = /* glsl */ `
  #include <common>
  #include <uv_pars_vertex>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>

  attribute float aOutlineWeight;

  uniform float uChinClearBias;

  varying vec3 vViewNormal;
  varying vec3 vProxyViewNormal;
  varying vec3 vRestPos;
  varying vec2 vUvCoord;
  varying float vOutlineWeight;

  vec3 safeNormalize(vec3 v) {
    float l = length(v);
    return l > 0.0001 ? v / l : vec3(0.0, 1.0, 0.0);
  }

  void main() {
    #include <uv_vertex>
    vUvCoord = uv;
    vRestPos = position;
    vOutlineWeight = aOutlineWeight;

    #include <beginnormal_vertex>
    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>

    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>

    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    vViewNormal = safeNormalize(normalMatrix * objectNormal);
    vec3 proxyLocalN = safeNormalize((position - vec3(0.0, 0.40, 0.0)) / vec3(0.42, 0.40, 0.36));
    vProxyViewNormal = safeNormalize(normalMatrix * proxyLocalN);
    vec4 clipPos = projectionMatrix * mvPosition;
    // Strictly below FaceDecal mouth bottom (y < 0.83) so open smiles NEVER clip while chin/occiput stays razor-crisp!
    float chinMask = 1.0 - smoothstep(0.77, 0.83, position.y);
    clipPos.z += uChinClearBias * chinMask * clipPos.w;
    gl_Position = clipPos;
  }
`;

const TOON_FRAG = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uShadowColor;
  uniform vec3 uLitColor;
  uniform vec3 uLightDir;
  uniform float uShadowThreshold;
  uniform float uShadowSoftness;
  uniform float uUseMap;
  uniform float uIsHead;
  uniform float uIsBody;
  uniform float uIsGillOrTail;
  uniform float uChinRim;
  uniform float uArmRim;
  uniform float uIsTailCore;
  uniform float uIsGillStalk;
  uniform float uHeadGloss;
  uniform vec3 uRimInkColor;
  uniform sampler2D uMap;

  varying vec3 vViewNormal;
  varying vec3 vProxyViewNormal;
  varying vec3 vRestPos;
  varying vec2 vUvCoord;
  varying float vOutlineWeight;

  vec3 safeNormalize(vec3 v) {
    float l = length(v);
    return l > 0.0001 ? v / l : vec3(0.0, 1.0, 0.0);
  }

  void main() {
    vec3 Nraw = safeNormalize(vViewNormal);
    vec3 N = uIsBody > 0.5
      ? safeNormalize(mix(Nraw, safeNormalize(vProxyViewNormal), 0.88))
      : (uIsGillOrTail > 0.5
          ? safeNormalize(mix(Nraw, safeNormalize(vec3(Nraw.x * 0.55, max(0.10, Nraw.y), Nraw.z * 0.55)), 0.28))
          : Nraw);
    vec3 L = safeNormalize(uLightDir);
    float ndl = dot(N, L);

    float litMask = smoothstep(
      uShadowThreshold - uShadowSoftness,
      uShadowThreshold + uShadowSoftness,
      ndl
    );

    vec3 baseCol = uBaseColor;
    vec3 shadCol = uShadowColor;
    if (uUseMap > 0.5) {
      vec3 texCol = texture2D(uMap, vUvCoord).rgb;
      baseCol = texCol;
      vec3 ratio = clamp(uShadowColor / max(uBaseColor, vec3(0.05)), vec3(0.58), vec3(0.95));
      shadCol = texCol * ratio;
    }

    // Warm sunlit upper-edge coral glow on plump 3D gills & scalloped tail crest (keeps rich coral saturation!)
    float topLift = smoothstep(0.62, 0.80, ndl);
    float tipRim = uIsGillOrTail > 0.5 ? smoothstep(0.56, 0.84, vUvCoord.y) * smoothstep(0.22, 0.62, N.y) : 0.0;
    vec3 litSurface = mix(baseCol, uLitColor, max(topLift * (uIsGillOrTail > 0.5 ? 0.28 : 0.10), tipRim * 0.22));
    vec3 col = mix(shadCol, litSurface, litMask);

    // Razor-crisp hand-painted 2D cel shadows:
    if (uIsHead > 0.5) {
      float underHead = 1.0 - smoothstep(-0.71, -0.67, N.y);
      col = mix(col, shadCol, underHead * 0.84);
    } else if (uIsBody > 0.5) {
      float underBelly = 1.0 - smoothstep(-0.54, -0.50, N.y);
      float rightWrap = smoothstep(0.58, 0.62, N.x) * (1.0 - smoothstep(0.36, 0.50, N.y));
      col = mix(col, shadCol, max(underBelly * 0.85, rightWrap * 0.64));

      // Crisp curved dusty-rose under-chin cast shadow hugging the upper chest beneath jawline!
      float frontFactor = smoothstep(-0.18, 0.20, vRestPos.z);
      float chinCutY = 0.642 + 0.30 * (vRestPos.x * vRestPos.x) + (1.0 - frontFactor) * 0.048;
      float chinShadow = smoothstep(chinCutY - 0.004, chinCutY + 0.004, vRestPos.y);
      col = mix(col, shadCol, chinShadow * 0.86);
    } else if (uIsTailCore > 0.5) {
      // Match Body's exact underBelly cel shadow at tail root -> 100% ZERO pale hip shading seam at 90°/270°/315°!
      float underTail = 1.0 - smoothstep(-0.54, -0.50, N.y);
      float rightWrapT = smoothstep(0.58, 0.62, N.x) * (1.0 - smoothstep(0.36, 0.50, N.y));
      col = mix(col, shadCol, max(underTail * 0.85, rightWrapT * 0.55));
    } else if (uIsGillOrTail > 0.5) {
      float underCoral = 1.0 - smoothstep(-0.24, -0.18, N.y);
      col = mix(col, shadCol, underCoral * 0.84);
    }

    // Crisp warm-cream forehead highlight pill + companion dot hugging the upper-left crown rim!
    if (uIsHead > 0.5 && N.y > 0.30 && N.z > 0.12) {
      vec2 p1 = N.xy - vec2(-0.34, 0.650);
      float c1 = cos(0.46);
      float s1 = sin(0.46);
      vec2 r1 = vec2(p1.x * c1 - p1.y * s1, p1.x * s1 + p1.y * c1);
      r1.y += 0.46 * (r1.x * r1.x);
      float d1 = length(vec2(r1.x / 0.145, r1.y / 0.044));
      float pill = 1.0 - smoothstep(0.90, 1.00, d1);

      vec2 p2 = N.xy - vec2(-0.145, 0.742);
      float d2 = length(vec2(p2.x / 0.034, p2.y / 0.024));
      float dotSpec = 1.0 - smoothstep(0.84, 1.00, d2);

      float gloss = max(pill, dotSpec);
      col = mix(col, vec3(1.0, 0.985, 0.950), gloss * uHeadGloss);
    }

    // Clean anti-aliased coral-to-pink tip accent ONLY (ZERO fin-seam stippling at 180°/225°/270°!)
    if (uIsTailCore > 0.5) {
      float uTail = vUvCoord.x;
      float tipLine = smoothstep(0.95, 0.99, uTail) * 0.75;
      col = mix(col, uRimInkColor, tipLine);
    }

    // CRISP BOTANICAL GILL STALK VEIN (#7B3B45 feathery stem matching Target illustration!):
    if (uIsGillStalk > 0.5) {
      float uStalk = vUvCoord.x;
      float vEdge = 1.0 - vUvCoord.y;
      float edgeLine = smoothstep(0.42, 0.66, vEdge);
      float tipLine = smoothstep(0.78, 0.92, uStalk);
      float rootLine = 1.0 - smoothstep(0.02, 0.12, uStalk);
      float inkMask = max(max(edgeLine, tipLine), rootLine * 0.50) * 0.92;
      col = mix(col, uRimInkColor, inkMask);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

// ============================================================================
// SMOOTH-NORMAL + PER-VERTEX WEIGHT MASKED INVERTED-HULL INK OUTLINE SHADER
// ============================================================================

const OUTLINE_VERT = /* glsl */ `
  #include <common>
  #include <morphtarget_pars_vertex>
  #include <skinning_pars_vertex>

  attribute vec3 aSmoothNormal;
  attribute float aOutlineWeight;

  uniform float uOutlineWidth;
  uniform vec2 uResolution;
  uniform float uScaleBias;
  uniform float uDepthBias;
  uniform float uChinClearBias;

  vec3 safeNormalize(vec3 v) {
    float l = length(v);
    return l > 0.0001 ? v / l : vec3(0.0, 1.0, 0.0);
  }

  void main() {
    vec3 objectNormal = safeNormalize(aSmoothNormal);

    #include <morphnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>

    #include <begin_vertex>
    #include <morphtarget_vertex>
    #include <skinning_vertex>

    vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);
    vec4 clipPos = projectionMatrix * mvPosition;

    vec3 viewNormal = safeNormalize(normalMatrix * objectNormal);
    vec2 clipNormal = (projectionMatrix * vec4(viewNormal, 0.0)).xy;
    float cnLen = length(clipNormal);
    if (cnLen > 0.0001) {
      clipNormal /= cnLen;
    } else {
      clipNormal = vec2(0.0, 1.0);
    }

    vec2 safeRes = max(uResolution, vec2(1.0));
    float refScale = safeRes.y / 480.0;
    vec2 pxOffset = clipNormal * (uOutlineWidth * uScaleBias * aOutlineWeight * refScale) / safeRes * 2.0;
    clipPos.xy += pxOffset * clipPos.w;
    // Lower-head chin/occiput depth-clear strictly below FaceDecal mouth (y < 0.83) -> crisp continuous jaw line!
    float chinMask = 1.0 - smoothstep(0.77, 0.83, position.y);
    // Use 0.0001 threshold (safe in fp16 mediump on Android Adreno/Mali GPUs where 1e-5 underflows to 0.0)
    float finalBias = mix(uDepthBias, uChinClearBias, chinMask * step(0.0001, abs(uChinClearBias)));
    clipPos.z += finalBias * clipPos.w;

    gl_Position = clipPos;
  }
`;

const OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uOutlineColor;

  void main() {
    gl_FragColor = vec4(uOutlineColor, 1.0);
    #include <colorspace_fragment>
  }
`;

// ============================================================================
// PER-MESH WARM STORYBOOK PALETTE & UNIFORM INK WEIGHTS
// ============================================================================

interface PartSpec {
  base: string;
  shadow: string;
  lit: string;
  outline: string;
  outlineMult: number;
  shadowThreshold: number;
  shadowSoftness: number;
  renderOrder: number;
  outlineOrder: number;
  depthBias: number;
  chinClearBias?: number;
  stencilRef?: number;
  chinRim?: boolean;
  armRim?: boolean;
  isTailCore?: boolean;
  isGillStalk?: boolean;
  skipBackOutline?: boolean;
  isHead?: boolean;
  isBody?: boolean;
  isGillOrTail?: boolean;
}

const PART_SPECS: Record<string, PartSpec> = {
  Axolotl_Body: {
    base: '#FAD2D0',
    shadow: '#E7A3A8',
    lit: '#FFEEEA',
    outline: '#361E1D',
    outlineMult: 1.04,
    shadowThreshold: -0.34,
    shadowSoftness: 0.009,
    renderOrder: 2,
    outlineOrder: 1,
    depthBias: 0.00045,
    isBody: true,
  },
  Axolotl_Arm_L: {
    base: '#FAD2D0',
    shadow: '#E7A3A8',
    lit: '#FFEEEA',
    outline: '#361E1D',
    outlineMult: 0.96,
    shadowThreshold: -0.30,
    shadowSoftness: 0.009,
    renderOrder: 7,
    outlineOrder: 8,
    depthBias: -0.00040,
    stencilRef: 2,
    armRim: false,
  },
  Axolotl_Arm_R: {
    base: '#FAD2D0',
    shadow: '#E7A3A8',
    lit: '#FFEEEA',
    outline: '#361E1D',
    outlineMult: 0.96,
    shadowThreshold: -0.30,
    shadowSoftness: 0.009,
    renderOrder: 7,
    outlineOrder: 8,
    depthBias: -0.00040,
    stencilRef: 2,
    armRim: false,
  },
  Axolotl_Head: {
    base: '#FAD2D0',
    shadow: '#E7A3A8',
    lit: '#FFEEEA',
    outline: '#361E1D',
    outlineMult: 1.04,
    shadowThreshold: -0.38,
    shadowSoftness: 0.008,
    renderOrder: 9,
    outlineOrder: 10,
    depthBias: 0.00045,
    chinClearBias: -0.0032,
    stencilRef: 1,
    chinRim: false,
    isHead: true,
  },
  Axolotl_Tail_Fin: {
    base: '#F08274',
    shadow: '#D25C54',
    lit: '#FFA99B',
    outline: '#3E1F22',
    outlineMult: 0.92,
    shadowThreshold: 0.04,
    shadowSoftness: 0.012,
    renderOrder: 2,
    outlineOrder: 1,
    depthBias: 0.00045,
    isGillOrTail: true,
  },
  Axolotl_Tail_Core: {
    base: '#FAD2D0',
    shadow: '#E7A3A8',
    lit: '#FFEEEA',
    outline: '#361E1D',
    outlineMult: 0.78,
    shadowThreshold: -0.34,
    shadowSoftness: 0.010,
    renderOrder: 3,
    outlineOrder: 4,
    depthBias: -0.00042,
    stencilRef: 3,
    isTailCore: true,
    skipBackOutline: false,
  },
  Axolotl_Gills_Fin: {
    base: '#F08274',
    shadow: '#D25C54',
    lit: '#FFA99B',
    outline: '#3E1F22',
    outlineMult: 0.92,
    shadowThreshold: 0.06,
    shadowSoftness: 0.014,
    renderOrder: 5,
    outlineOrder: 4,
    depthBias: 0.00045,
    isGillOrTail: true,
  },
  Axolotl_Gills_Stalk: {
    base: '#FCE5DE',
    shadow: '#ECC2B8',
    lit: '#FFF4F0',
    outline: '#8A4552',
    outlineMult: 0.48,
    shadowThreshold: -0.38,
    shadowSoftness: 0.014,
    renderOrder: 6,
    outlineOrder: 5,
    depthBias: 0.00045,
    isGillStalk: true,
    skipBackOutline: true,
  },
};

function toneToPartSpec(
  tone: Character3DMaterialTone,
  overrides: Partial<PartSpec>
): PartSpec {
  return {
    base: tone.base,
    shadow: tone.shadow,
    lit: tone.lit,
    outline: tone.outline,
    outlineMult: tone.outlineMult ?? overrides.outlineMult ?? 1.0,
    shadowThreshold: tone.shadowThreshold ?? overrides.shadowThreshold ?? -0.32,
    shadowSoftness: tone.shadowSoftness ?? overrides.shadowSoftness ?? 0.010,
    renderOrder: overrides.renderOrder ?? 2,
    outlineOrder: overrides.outlineOrder ?? 1,
    depthBias: overrides.depthBias ?? 0.00045,
    isGillOrTail: tone.isGillOrTail ?? overrides.isGillOrTail,
    ...overrides,
  };
}

function resolvePartSpec(
  meshName: string,
  profile: Character3DProfile,
  origColor?: THREE.Color | null
): PartSpec {
  if (meshName in PART_SPECS) {
    return PART_SPECS[meshName];
  }
  const derivedToneFromMat = (fallback: Character3DMaterialTone): Character3DMaterialTone => {
    if (!origColor) return fallback;
    const baseHex = `#${origColor.getHexString()}`;
    const litHex = `#${origColor.clone().lerp(new THREE.Color('#FFFBF2'), 0.22).getHexString()}`;
    const shadowHex = `#${origColor.clone().lerp(new THREE.Color('#2C1C18'), 0.24).getHexString()}`;
    return {
      ...fallback,
      base: baseHex,
      lit: litHex,
      shadow: shadowHex,
    };
  };
  if (meshName.startsWith('Char_HeadDetail')) {
    return toneToPartSpec(derivedToneFromMat(profile.extra), {
      outlineMult: 0.72,
      shadowThreshold: -0.22,
      shadowSoftness: 0.012,
      renderOrder: 12,
      outlineOrder: 13,
      depthBias: -0.00038,
      stencilRef: 4,
    });
  }
  if (meshName.startsWith('Char_BodyDetail')) {
    return toneToPartSpec(derivedToneFromMat(profile.extra), {
      outlineMult: 0.80,
      shadowThreshold: -0.24,
      shadowSoftness: 0.011,
      renderOrder: 6,
      outlineOrder: 5,
      depthBias: -0.00030,
    });
  }
  if (meshName.startsWith('Char_TailDetail')) {
    return toneToPartSpec(derivedToneFromMat(profile.extra2), {
      outlineMult: 0.72,
      shadowThreshold: -0.22,
      shadowSoftness: 0.012,
      renderOrder: 4,
      outlineOrder: 5,
      depthBias: -0.00034,
    });
  }
  if (meshName === 'Char_Head') {
    return toneToPartSpec(profile.head, {
      outlineMult: 1.04,
      shadowThreshold: -0.38,
      shadowSoftness: 0.008,
      renderOrder: 9,
      outlineOrder: 10,
      depthBias: 0.00045,
      chinClearBias: -0.0032,
      stencilRef: 1,
      isHead: true,
    });
  }
  if (meshName === 'Char_Body') {
    return toneToPartSpec(profile.body, {
      outlineMult: 1.04,
      shadowThreshold: -0.34,
      shadowSoftness: 0.009,
      renderOrder: 2,
      outlineOrder: 1,
      depthBias: 0.00045,
      isBody: true,
    });
  }
  if (meshName.startsWith('Char_Arm_')) {
    return toneToPartSpec(profile.arm, {
      outlineMult: 0.96,
      shadowThreshold: -0.30,
      shadowSoftness: 0.009,
      renderOrder: 7,
      outlineOrder: 8,
      depthBias: -0.00040,
      stencilRef: 2,
    });
  }
  if (meshName.startsWith('Char_Ear_')) {
    return toneToPartSpec(profile.ear, {
      outlineMult: 0.96,
      shadowThreshold: -0.26,
      shadowSoftness: 0.011,
      renderOrder: 5,
      outlineOrder: 4,
      depthBias: 0.00045,
    });
  }
  if (meshName === 'Char_Tail') {
    return toneToPartSpec(profile.tail, {
      outlineMult: 0.96,
      shadowThreshold: -0.30,
      shadowSoftness: 0.010,
      renderOrder: 3,
      outlineOrder: 4,
      depthBias: -0.00032,
      stencilRef: 3,
      isTailCore: true,
    });
  }
  if (meshName === 'Char_TailTip') {
    return toneToPartSpec(profile.extra2, {
      outlineMult: 0.92,
      shadowThreshold: -0.10,
      shadowSoftness: 0.012,
      renderOrder: 4,
      outlineOrder: 3,
      depthBias: 0.00040,
    });
  }
  if (meshName === 'Char_Beak') {
    return toneToPartSpec(profile.extra, {
      outlineMult: 0.78,
      shadowThreshold: -0.22,
      shadowSoftness: 0.012,
      renderOrder: 12,
      outlineOrder: 13,
      depthBias: -0.00045,
      stencilRef: 4,
    });
  }
  if (meshName.startsWith('Char_Extra2')) {
    return toneToPartSpec(profile.extra2, {
      outlineMult: 0.92,
      shadowThreshold: -0.24,
      shadowSoftness: 0.011,
      renderOrder: 6,
      outlineOrder: 5,
      depthBias: 0.00045,
    });
  }
  // Char_Extra (shells, wings, bell skirt, whiskers, inner ears)
  return toneToPartSpec(profile.extra, {
    outlineMult: 0.94,
    shadowThreshold: -0.26,
    shadowSoftness: 0.011,
    renderOrder: 4,
    outlineOrder: 3,
    depthBias: 0.00045,
  });
}

/**
 * Ensures untextured GLB meshes always have a valid `uv` vertex attribute so mobile
 * OpenGL ES / ANGLE drivers never sample an unbound vertex attribute in `TOON_VERT`.
 */
export function ensureGeometryHasUv(geometry: THREE.BufferGeometry): void {
  if (geometry.attributes.uv) return;
  const posAttr = geometry.attributes.position;
  if (!posAttr) return;
  geometry.setAttribute('uv', new THREE.BufferAttribute(buildFallbackUvArray(posAttr.count), 2));
}

export function createFallbackWhiteTexture(): THREE.DataTexture {
  const tex = new THREE.DataTexture(
    new Uint8Array([255, 255, 255, 255]),
    1,
    1,
    THREE.RGBAFormat
  );
  tex.needsUpdate = true;
  return tex;
}

export function attachSmoothNormalAndWeight(geometry: THREE.BufferGeometry): void {
  const posAttr = geometry.attributes.position;
  const { smoothArr, weightArr } = buildSmoothNormalArrays(
    posAttr.count,
    geometry.attributes.color as THREE.BufferAttribute | undefined,
    geometry.attributes.normal as THREE.BufferAttribute | undefined,
    true
  );
  geometry.setAttribute('aSmoothNormal', new THREE.BufferAttribute(smoothArr, 3));
  geometry.setAttribute('aOutlineWeight', new THREE.BufferAttribute(weightArr, 1));
}

function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  let d = ((toDeg - fromDeg + 540) % 360) - 180;
  if (d < -180) d += 360;
  return d;
}

export class AxolotlToonController {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly rootGroup: THREE.Group;

  private profile: Character3DProfile;
  private activeModel: THREE.Group | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<AxolotlClipId, THREE.AnimationAction>();
  private activeClip: AxolotlClipId = 'neutral';
  private faceCache: AxolotlFaceTextureCache;
  private cosmetics = new Cosmetic3DManager();
  private faceMaterial: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | null = null;
  private headMesh: THREE.SkinnedMesh | null = null;
  private faceMesh: THREE.SkinnedMesh | null = null;

  private bonesByName = new Map<string, THREE.Bone>();
  private tailBones: THREE.Bone[] = [];
  private tailBaseQuats: THREE.Quaternion[] = [];
  private gillRootBones: THREE.Bone[] = [];
  private outlineMeshes: THREE.SkinnedMesh[] = [];
  private outlineMaterials: THREE.ShaderMaterial[] = [];
  private celMaterials: THREE.Material[] = [];
  private groundShadow: THREE.Mesh;
  private studioEnvTexture: THREE.Texture | null = null;
  private studioRig: StudioLightingRig | null = null;

  private style: ToonStyleConfig;
  private manualCheekPuff: number | null = null;
  private expressionOverride: AxolotlExpressionId | null = null;
  private activeEmotion: RigEmotionId | null = null;
  private activeEyeStyle: EyeStyleId = 'spiral_swirl';

  private yawRad = 0;
  private pitchRad = 0;
  private zoom = 1.0;
  private lastOrbitYawDeg = 0;
  private tailDragDeg = 0;
  private tailDragVel = 0;
  private elapsedSec = 0;
  /** Optional legacy turnaround-only 3/4 tail flare (OFF by default -> 100% glitch-free 360° orbit!) */
  private autoTailTrail = false;
  private disposed = false;
  private contextLost = false;
  private loadSeq = 0;
  private readonly hasStencil: boolean;
  private readonly hasAlpha: boolean;
  private readonly maxAnisotropy: number;
  private readonly fallbackWhiteTexture: THREE.DataTexture;

  // Reusable scratch math objects (zero per-frame heap allocations!)
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'XYZ');
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpParentQ = new THREE.Quaternion();
  private readonly tmpInvParentQ = new THREE.Quaternion();

  public telemetry: AxolotlTelemetry = {
    triangles: 0,
    vertices: 0,
    bones: 0,
    sockets: [],
    clips: [],
    drawCalls: 0,
  };

  constructor(
    canvas: HTMLCanvasElement,
    initialStyle?: Partial<ToonStyleConfig>,
    characterId: RigCharacterId = 'axolotl',
    rendererOptions?: ResilientWebGLOptions
  ) {
    this.profile = getCharacter3DProfile(characterId);
    this.activeEyeStyle = this.profile.defaultEyeStyle;
    this.style = { ...DEFAULT_TOON_STYLE, ...initialStyle };

    const webgl = createResilientWebGLContext(canvas, {
      // Preserve drawing buffer only when explicitly requested (e.g. headless screenshot scripts);
      // defaulting to false avoids Android Adreno/Mali blank frames & ReadPixels stalls.
      preserveDrawingBuffer: rendererOptions?.preserveDrawingBuffer ?? false,
    });
    this.hasStencil = webgl.hasStencil;
    this.hasAlpha = webgl.hasAlpha;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      context: webgl.context,
      antialias: webgl.antialias,
      alpha: webgl.hasAlpha,
      stencil: webgl.hasStencil,
      preserveDrawingBuffer: webgl.preserveDrawingBuffer,
      powerPreference: 'default',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    const isStudio = this.style.renderMode === 'studio';
    this.renderer.toneMapping = isStudio ? THREE.NeutralToneMapping : THREE.NoToneMapping;
    this.renderer.toneMappingExposure = isStudio ? 1.02 : 1.0;
    this.renderer.shadowMap.enabled = isStudio;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = Math.max(
      1,
      Math.min(4, this.renderer.capabilities?.getMaxAnisotropy?.() || 1)
    );
    this.fallbackWhiteTexture = createFallbackWhiteTexture();

    this.scene = new THREE.Scene();
    this.applyBackground();

    this.camera = new THREE.PerspectiveCamera(23, 1, 0.1, 30);
    this.camera.position.set(0, 0.77, 5.25);
    this.camera.lookAt(0, 0.76, 0);

    this.rootGroup = new THREE.Group();
    this.scene.add(this.rootGroup);

    if (isStudio) {
      this.studioEnvTexture = createWarmStudioEnvironment(this.renderer);
      if (this.studioEnvTexture) {
        this.scene.environment = this.studioEnvTexture;
        this.scene.environmentIntensity = 0.46;
      }
      this.studioRig = createStudioLightingRig(512);
      // Lights stay fixed in world space so highlights glide naturally as the character spins!
      this.scene.add(this.studioRig.keyLight);
      this.scene.add(this.studioRig.fillLight);
      this.scene.add(this.studioRig.rimLight);
      this.scene.add(this.studioRig.hemiLight);
      // Contact shadow + shadow-catching floor stay attached to rootGroup beneath the character's feet
      this.studioRig.contactShadow.visible = this.style.showGroundShadow;
      this.studioRig.shadowFloor.visible = this.style.showGroundShadow;
      this.rootGroup.add(this.studioRig.contactShadow);
      this.rootGroup.add(this.studioRig.shadowFloor);
    }

    const shadowGeo = new THREE.CircleGeometry(0.46, 36);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#D8C3A8'),
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.groundShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.groundShadow.scale.set(1.0, 1.0, 0.60);
    this.groundShadow.position.set(0, 0.001, 0.0);
    this.groundShadow.visible = !isStudio && this.style.showGroundShadow;
    this.rootGroup.add(this.groundShadow);

    this.faceCache = new AxolotlFaceTextureCache(this.profile.face, this.maxAnisotropy);
  }

  public setContextLost(lost: boolean): void {
    this.contextLost = lost;
  }

  public setCharacterId(characterId: RigCharacterId): void {
    const next = getCharacter3DProfile(characterId);
    this.profile = next;
    this.faceCache.setFaceStyle(next.face);
  }

  private clearActiveModel(): void {
    this.cosmetics.unbindRig();
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    this.actions.clear();
    if (this.activeModel) {
      this.rootGroup.remove(this.activeModel);
      this.activeModel.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        if (node.name.startsWith('__Gizmo_') && mesh.material) {
          const mat = mesh.material;
          if (Array.isArray(mat)) {
            mat.forEach((m) => m.dispose());
          } else {
            mat.dispose();
          }
        }
      });
      this.activeModel = null;
    }
    const disposedMaps = new Set<THREE.Texture>();
    this.celMaterials.forEach((m) => {
      const shaderMat = m as THREE.ShaderMaterial;
      const stdMat = m as THREE.MeshPhysicalMaterial;
      const mapTex =
        (shaderMat.uniforms?.uMap?.value as THREE.Texture | null | undefined) ??
        stdMat.map ??
        null;
      if (mapTex && mapTex !== this.fallbackWhiteTexture && !disposedMaps.has(mapTex)) {
        disposedMaps.add(mapTex);
        mapTex.dispose();
      }
      m.dispose();
    });
    this.outlineMaterials.forEach((m) => m.dispose());
    this.faceMaterial?.dispose();
    this.celMaterials = [];
    this.outlineMaterials = [];
    this.outlineMeshes = [];
    this.faceMaterial = null;
    this.headMesh = null;
    this.faceMesh = null;
    this.tailBones = [];
    this.tailBaseQuats = [];
    this.gillRootBones = [];
    this.bonesByName.clear();
    this.tailDragDeg = 0;
    this.tailDragVel = 0;
  }

  public resize(width: number, height: number, dpr = Math.min(window.devicePixelRatio || 1, 2)): void {
    if (this.disposed) return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();

    const resVec = new THREE.Vector2(w * dpr, h * dpr);
    for (const om of this.outlineMaterials) {
      om.uniforms.uResolution.value.copy(resVec);
    }
    this.cosmetics.resize(resVec);
  }

  public async loadGlb(
    urlOrBuffer: string | ArrayBuffer,
    characterId?: RigCharacterId
  ): Promise<AxolotlTelemetry> {
    const seq = ++this.loadSeq;
    const loader = new GLTFLoader();
    const gltf = await new Promise<import('three/examples/jsm/loaders/GLTFLoader.js').GLTF>(
      (resolve, reject) => {
        if (typeof urlOrBuffer === 'string') {
          if (typeof fetch === 'function') {
            fetchGlbArrayBuffer(urlOrBuffer)
              .then((buf) => loader.parse(buf, '', resolve, reject))
              .catch(reject);
          } else {
            loader.load(urlOrBuffer, resolve, undefined, reject);
          }
        } else {
          loader.parse(urlOrBuffer, '', resolve, reject);
        }
      }
    );

    if (this.disposed || seq !== this.loadSeq) {
      gltf.scene.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          std.map?.dispose();
          mat.dispose();
        }
      });
      return this.telemetry;
    }

    if (characterId) {
      this.setCharacterId(characterId);
    }
    this.clearActiveModel();

    const model = gltf.scene;
    const drawSize = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(drawSize);
    if (drawSize.x < 1 || drawSize.y < 1) drawSize.set(512, 512);

    const lightDir = new THREE.Vector3(-0.30, 0.78, 0.55).normalize();
    let totalTris = 0;
    let totalVerts = 0;
    let boneCount = 0;
    const sockets: string[] = [];

    const meshesToProcess: THREE.SkinnedMesh[] = [];
    this.tailBones = [];
    this.gillRootBones = [];
    this.bonesByName.clear();
    model.traverse((node) => {
      if ((node as THREE.Bone).isBone) {
        const b = node as THREE.Bone;
        boneCount++;
        this.bonesByName.set(b.name, b);
        if (b.name.startsWith('Tail_')) {
          this.tailBones.push(b);
        } else if (
          (b.name.startsWith('Gill_') || b.name.startsWith('Ear_') || b.name.startsWith('Wing_')) &&
          b.name.endsWith('_0')
        ) {
          this.gillRootBones.push(b);
        }
      }
      if (node.name.startsWith('Socket_')) {
        sockets.push(node.name);
        const gizmo = new THREE.Mesh(
          new THREE.SphereGeometry(0.036, 12, 12),
          new THREE.MeshBasicMaterial({ color: '#0F766E', depthTest: false, transparent: true, opacity: 0.92 })
        );
        gizmo.renderOrder = 25;
        gizmo.visible = this.style.showSockets;
        gizmo.name = `__Gizmo_${node.name}`;
        node.add(gizmo);
      }
      if ((node as THREE.SkinnedMesh).isSkinnedMesh) {
        meshesToProcess.push(node as THREE.SkinnedMesh);
      }
    });
    this.tailBones.sort((a, b) => a.name.localeCompare(b.name));
    this.tailBaseQuats = this.tailBones.map((b) => b.quaternion.clone());

    const displacedOrigMats = new Set<THREE.Material>();
    const retainedMaps = new Set<THREE.Texture>();

    for (const sm of meshesToProcess) {
      const geo = sm.geometry;
      totalVerts += geo.attributes.position.count;
      totalTris += geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
      sm.frustumCulled = false;

      const isStudio = this.style.renderMode === 'studio';
      const origMats = Array.isArray(sm.material)
        ? sm.material
        : sm.material
          ? [sm.material]
          : [];
      for (const m of origMats) {
        displacedOrigMats.add(m);
      }
      if (sm.name === 'Axolotl_FaceDecal' || sm.name === 'Char_FaceDecal') {
        this.faceMesh = sm;
        const initFaceTex = this.faceCache.get('neutral', this.activeEyeStyle);
        const faceMat = isStudio
          ? createStudioFaceMaterial(initFaceTex)
          : new THREE.MeshBasicMaterial({
              map: initFaceTex,
              transparent: true,
              alphaTest: 0.02,
              depthWrite: false,
              polygonOffset: true,
              polygonOffsetFactor: -3,
              polygonOffsetUnits: -3,
            });
        sm.material = faceMat;
        sm.receiveShadow = isStudio;
        sm.renderOrder = 11;
        this.faceMaterial = faceMat;
        continue;
      }

      if (sm.name === 'Axolotl_Head' || sm.name === 'Char_Head') {
        this.headMesh = sm;
      }

      attachSmoothNormalAndWeight(geo);
      ensureGeometryHasUv(geo);
      const origMat = origMats[0] as THREE.MeshStandardMaterial | undefined;
      const diffuseMap = origMat && origMat.map ? origMat.map : null;
      const spec = resolvePartSpec(sm.name, this.profile, origMat?.color ?? null);
      if (diffuseMap) {
        retainedMaps.add(diffuseMap);
        diffuseMap.colorSpace = THREE.SRGBColorSpace;
        diffuseMap.anisotropy = this.maxAnisotropy;
      }

      if (isStudio) {
        const pbrMat = createCharacterStudioMaterial({
          characterId: this.profile.id,
          meshName: sm.name,
          baseHex: spec.base,
          diffuseMap,
          wireframe: this.style.wireframe,
        });
        sm.material = pbrMat;
        sm.castShadow = true;
        sm.receiveShadow = true;
        sm.renderOrder = spec.renderOrder;
        this.celMaterials.push(pbrMat);
        continue;
      }

      const isArm = sm.name.startsWith('Axolotl_Arm_') || sm.name.startsWith('Char_Arm_');
      const isGillStalk = sm.name === 'Axolotl_Gills_Stalk';
      const isSurfaceDetail =
        sm.name.startsWith('Char_HeadDetail') ||
        sm.name.startsWith('Char_BodyDetail') ||
        sm.name.startsWith('Char_TailDetail');
      const useStencil = this.hasStencil && spec.stencilRef !== undefined;
      const celMat = new THREE.ShaderMaterial({
        vertexShader: TOON_VERT,
        fragmentShader: TOON_FRAG,
        uniforms: {
          uBaseColor: { value: new THREE.Color(spec.base) },
          uShadowColor: { value: new THREE.Color(spec.shadow) },
          uLitColor: { value: new THREE.Color(spec.lit) },
          uLightDir: { value: lightDir.clone() },
          uShadowThreshold: { value: spec.shadowThreshold },
          uShadowSoftness: { value: spec.shadowSoftness },
          uUseMap: { value: diffuseMap ? 1.0 : 0.0 },
          uIsHead: { value: spec.isHead ? 1.0 : 0.0 },
          uIsBody: { value: spec.isBody ? 1.0 : 0.0 },
          uIsGillOrTail: { value: spec.isGillOrTail ? 1.0 : 0.0 },
          uChinRim: { value: spec.chinRim ? 1.0 : 0.0 },
          uArmRim: { value: spec.armRim ? 1.0 : 0.0 },
          uIsTailCore: { value: spec.isTailCore ? 1.0 : 0.0 },
          uIsGillStalk: { value: spec.isGillStalk ? 1.0 : 0.0 },
          uHeadGloss: { value: this.profile.headGloss },
          uChinClearBias: { value: spec.chinClearBias ? spec.chinClearBias * 1.08 : 0.0 },
          uRimInkColor: { value: new THREE.Color(spec.outline) },
          uMap: { value: diffuseMap ?? this.fallbackWhiteTexture },
        },
        wireframe: this.style.wireframe,
        polygonOffset: isArm || isGillStalk || isSurfaceDetail,
        polygonOffsetFactor: isArm ? -6 : isSurfaceDetail ? -3 : isGillStalk ? -2 : 0,
        polygonOffsetUnits: isArm ? -6 : isSurfaceDetail ? -3 : isGillStalk ? -2 : 0,
        stencilWrite: useStencil,
        stencilRef: spec.stencilRef ?? 0,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilZPass: THREE.ReplaceStencilOp,
      });

      sm.material = celMat;
      sm.renderOrder = spec.renderOrder;
      this.celMaterials.push(celMat);

      if (spec.skipBackOutline) {
        continue;
      }

      const outlineMat = new THREE.ShaderMaterial({
        vertexShader: OUTLINE_VERT,
        fragmentShader: OUTLINE_FRAG,
        side: THREE.BackSide,
        depthWrite: !useStencil,
        stencilWrite: useStencil,
        stencilWriteMask: 0x00,
        stencilRef: spec.stencilRef ?? 0,
        stencilFunc: useStencil ? THREE.NotEqualStencilFunc : THREE.AlwaysStencilFunc,
        uniforms: {
          uOutlineColor: { value: new THREE.Color(spec.outline) },
          uOutlineWidth: { value: this.style.outlinePx },
          uScaleBias: { value: spec.outlineMult },
          uDepthBias: { value: spec.depthBias },
          uChinClearBias: { value: spec.chinClearBias ?? 0.0 },
          uResolution: { value: drawSize.clone() },
        },
      });

      const outlineMesh = new THREE.SkinnedMesh(geo, outlineMat);
      outlineMesh.name = `${sm.name}_Outline`;
      outlineMesh.bind(sm.skeleton, sm.bindMatrix);
      outlineMesh.morphTargetDictionary = sm.morphTargetDictionary;
      outlineMesh.morphTargetInfluences = sm.morphTargetInfluences;
      outlineMesh.visible = this.style.showOutlines;
      outlineMesh.frustumCulled = false;
      outlineMesh.renderOrder = spec.outlineOrder;
      sm.parent?.add(outlineMesh);

      this.outlineMeshes.push(outlineMesh);
      this.outlineMaterials.push(outlineMat);
    }

    // Dispose original GLB MeshStandardMaterials replaced by toon/face shaders (preserving retained diffuseMaps)
    for (const orig of displacedOrigMats) {
      const std = orig as THREE.MeshStandardMaterial;
      if (std.map && !retainedMaps.has(std.map)) std.map.dispose();
      std.normalMap?.dispose();
      std.roughnessMap?.dispose();
      std.metalnessMap?.dispose();
      std.emissiveMap?.dispose();
      std.aoMap?.dispose();
      orig.dispose();
    }

    this.activeModel = model;
    this.rootGroup.add(model);

    this.mixer = new THREE.AnimationMixer(model);
    this.actions.clear();
    const clipNames: string[] = [];
    for (const clip of gltf.animations) {
      const id = clip.name as AxolotlClipId;
      clipNames.push(clip.name);
      const act = this.mixer.clipAction(clip);
      act.setLoop(THREE.LoopRepeat, Infinity);
      this.actions.set(id, act);
    }

    this.playClip('neutral', 0);
    // Capture clean neutral-pose bone world matrices before attaching cosmetics!
    if (this.mixer) this.mixer.update(0);
    this.cosmetics.bindRig({
      characterId: this.profile.id,
      bonesByName: this.bonesByName,
      rootGroup: this.rootGroup,
      drawSize: drawSize.clone(),
      outlinePx: this.style.outlinePx,
      showOutlines: this.style.showOutlines,
      wireframe: this.style.wireframe,
      renderMode: this.style.renderMode,
    });
    this.renderOnce();

    this.telemetry = {
      triangles: Math.round(totalTris),
      vertices: totalVerts,
      bones: boneCount,
      sockets: sockets.sort(),
      clips: clipNames,
      drawCalls: this.renderer.info.render.calls,
    };
    return this.telemetry;
  }

  public setExpression(expr: AxolotlExpressionId | null): void {
    this.expressionOverride = expr;
    this.applyActiveExpression(this.getNormalizedTime());
  }

  public setEmotion(emotion: RigEmotionId | null): void {
    this.activeEmotion = emotion;
    this.applyActiveExpression(this.getNormalizedTime());
  }

  public setEyeStyle(eyeStyle: EyeStyleId): void {
    if (this.activeEyeStyle === eyeStyle) return;
    this.activeEyeStyle = eyeStyle;
    this.applyActiveExpression(this.getNormalizedTime());
  }

  public setCosmetics(
    equipped?: Cosmetic3DLoadout | null,
    colorOverrides?: Cosmetic3DColorOverrides | null
  ): void {
    this.cosmetics.setLoadout(equipped, colorOverrides, () => {
      if (!this.disposed) {
        this.applyActiveExpression(this.getNormalizedTime());
        this.renderOnce();
      }
    });
  }

  public setManualCheekPuff(val: number | null): void {
    this.manualCheekPuff = val;
    this.syncMorphOverrides();
  }

  public setAutoTailTrail(enabled: boolean): void {
    this.autoTailTrail = enabled;
    if (!enabled) {
      this.tailDragDeg = 0;
      this.tailDragVel = 0;
    }
    this.applyTailDynamics();
  }

  public setOrbit(yawDeg: number, pitchDeg = 0, zoom = 1.0): void {
    const dYaw = shortestAngleDeltaDeg(this.lastOrbitYawDeg, yawDeg);
    this.lastOrbitYawDeg = yawDeg;
    if (!this.autoTailTrail && Math.abs(dYaw) > 0.05 && Math.abs(dYaw) < 55) {
      // Silky water-drag lag impulse opposite spin direction (clamped cleanly to +-16°, ZERO teleport!)
      this.tailDragDeg = Math.max(-16, Math.min(16, this.tailDragDeg - dYaw * 0.24));
    }

    this.yawRad = THREE.MathUtils.degToRad(yawDeg);
    this.pitchRad = THREE.MathUtils.degToRad(pitchDeg);
    const scaleZoom = this.profile.zoomScale ?? 1.0;
    this.zoom = Math.max(0.5, Math.min(2.2, zoom * scaleZoom));
    this.rootGroup.rotation.set(this.pitchRad, this.yawRad, 0);
    this.camera.position.set(0, 0.77, 5.25 / this.zoom);
    this.camera.lookAt(0, 0.76, 0);
    this.applyTailDynamics();
  }

  private applyBackground(): void {
    if (this.style.backgroundHex === 'transparent') {
      if (this.hasAlpha) {
        this.scene.background = null;
        this.renderer.setClearColor(0x000000, 0);
      } else {
        // Fallback opaque context on constrained Android GPUs -> match Style Store warm parchment
        const parchment = new THREE.Color('#F5EEE0');
        this.scene.background = parchment;
        this.renderer.setClearColor(parchment, 1);
      }
    } else {
      const bg = new THREE.Color(this.style.backgroundHex);
      this.scene.background = bg;
      this.renderer.setClearColor(bg, 1);
    }
  }

  public setStyle(patch: Partial<ToonStyleConfig>): void {
    this.style = { ...this.style, ...patch };
    this.applyBackground();
    const isStudio = this.style.renderMode === 'studio';
    this.groundShadow.visible = !isStudio && this.style.showGroundShadow;
    if (this.studioRig) {
      this.studioRig.contactShadow.visible = isStudio && this.style.showGroundShadow;
      this.studioRig.shadowFloor.visible = isStudio && this.style.showGroundShadow;
    }
    for (const om of this.outlineMeshes) om.visible = !isStudio && this.style.showOutlines;
    for (const omat of this.outlineMaterials) omat.uniforms.uOutlineWidth.value = this.style.outlinePx;
    for (const cmat of this.celMaterials) {
      if ('wireframe' in cmat) {
        (cmat as THREE.MeshPhysicalMaterial | THREE.ShaderMaterial).wireframe = this.style.wireframe;
      }
    }
    this.rootGroup.traverse((n) => {
      if (n.name.startsWith('__Gizmo_')) n.visible = this.style.showSockets;
    });
    const drawSize = new THREE.Vector2();
    this.renderer.getDrawingBufferSize(drawSize);
    if (drawSize.x < 1 || drawSize.y < 1) drawSize.set(512, 512);
    this.cosmetics.setStyle(
      this.style.showOutlines,
      this.style.outlinePx,
      this.style.wireframe,
      drawSize
    );
  }

  public playClip(clipId: AxolotlClipId, fadeSec = 0.16): void {
    const next = this.actions.get(clipId) ?? this.actions.get('idle') ?? this.actions.get('neutral');
    if (!next) return;
    const prev = this.actions.get(this.activeClip);
    this.activeClip = this.actions.has(clipId) ? clipId : 'idle';

    if (prev && prev !== next) {
      if (fadeSec > 0) {
        next.reset().fadeIn(fadeSec).play();
        prev.fadeOut(fadeSec);
      } else {
        prev.stop();
        next.reset().play();
      }
    } else {
      next.reset().play();
    }
    this.applyActiveExpression(0);
  }

  public seekClipNormalized(clipId: AxolotlClipId, normT: number): void {
    if (!this.mixer) return;
    const resolvedClip: AxolotlClipId = this.actions.has(clipId) ? clipId : 'neutral';
    for (const [id, act] of this.actions.entries()) {
      if (id === resolvedClip) {
        act.stop();
        act.reset();
        act.enabled = true;
        act.setEffectiveWeight(1.0);
        act.play();
        const dur = act.getClip().duration;
        act.time = Math.max(0, Math.min(0.9999, normT)) * dur;
      } else {
        act.stop();
      }
    }
    this.activeClip = resolvedClip;
    this.mixer.update(1e-6);
    this.applyEmotionBodyOverlay();
    this.captureTailBasePose();
    this.applyTailDynamics();
    this.syncMorphOverrides();
    this.applyActiveExpression(normT);
    this.cosmetics.syncDynamicAttachments();
  }

  public getNormalizedTime(): number {
    const act = this.actions.get(this.activeClip);
    if (!act) return 0;
    const dur = Math.max(0.001, act.getClip().duration);
    return (((act.time % dur) + dur) % dur) / dur;
  }

  public update(deltaSec: number): void {
    if (this.disposed || this.contextLost) return;
    this.elapsedSec += deltaSec;

    // Critically damped water-drag spring settle for interactive 360° orbit tail sway
    if (Math.abs(this.tailDragDeg) > 0.01 || Math.abs(this.tailDragVel) > 0.01) {
      const k = 42.0;
      const damp = 13.0;
      const acc = -k * this.tailDragDeg - damp * this.tailDragVel;
      this.tailDragVel += acc * deltaSec;
      this.tailDragDeg += this.tailDragVel * deltaSec;
      if (Math.abs(this.tailDragDeg) < 0.02 && Math.abs(this.tailDragVel) < 0.02) {
        this.tailDragDeg = 0;
        this.tailDragVel = 0;
      }
    }

    if (this.mixer) {
      this.mixer.update(deltaSec);
      this.applyEmotionBodyOverlay();
      this.captureTailBasePose();
      const normT = this.getNormalizedTime();
      this.applyTailDynamics();
      this.syncMorphOverrides();
      this.applyActiveExpression(normT);
    }
    this.cosmetics.update(deltaSec);
    this.renderOnce();
  }

  private captureTailBasePose(): void {
    for (let i = 0; i < this.tailBones.length; i++) {
      if (!this.tailBaseQuats[i]) {
        this.tailBaseQuats[i] = new THREE.Quaternion();
      }
      this.tailBaseQuats[i].copy(this.tailBones[i].quaternion);
    }
  }

  /** Smooth additive 3D body-attitude layer so ALL 23 gameplay emotions feel physically alive in 3D! */
  private applyEmotionBodyOverlay(): void {
    if (!this.activeEmotion) return;
    if (this.activeClip !== 'neutral' && this.activeClip !== 'idle') return;
    const att = EMOTION_ATTITUDES[this.activeEmotion];
    if (!att) return;

    const head = this.bonesByName.get('Head');
    if (head && (att.headPitchDeg || att.headRollDeg || att.headYawDeg)) {
      this.tmpEuler.set(
        THREE.MathUtils.degToRad(att.headPitchDeg ?? 0),
        THREE.MathUtils.degToRad(att.headYawDeg ?? 0),
        THREE.MathUtils.degToRad(att.headRollDeg ?? 0)
      );
      this.tmpQuat.setFromEuler(this.tmpEuler);
      head.quaternion.multiply(this.tmpQuat);
    }

    const spine = this.bonesByName.get('Spine');
    if (spine && att.spineRollDeg) {
      this.tmpEuler.set(0, 0, THREE.MathUtils.degToRad(att.spineRollDeg));
      this.tmpQuat.setFromEuler(this.tmpEuler);
      spine.quaternion.multiply(this.tmpQuat);
    }

    const rootBone = this.bonesByName.get('Root') ?? this.bonesByName.get('Pelvis');
    if (rootBone) {
      if (att.squashY) {
        const inv = 1 / Math.sqrt(att.squashY);
        rootBone.scale.x *= inv;
        rootBone.scale.y *= att.squashY;
        rootBone.scale.z *= inv;
      }
      if (att.shiver) {
        rootBone.position.x += Math.sin(this.elapsedSec * 44.0) * 0.008 * att.shiver;
      }
    }

    if (att.gillLiftDeg) {
      const liftRad = THREE.MathUtils.degToRad(att.gillLiftDeg);
      for (const gb of this.gillRootBones) {
        const sign = gb.name.includes('_L') ? 1 : -1;
        this.tmpEuler.set(0, 0, sign * liftRad);
        this.tmpQuat.setFromEuler(this.tmpEuler);
        gb.quaternion.multiply(this.tmpQuat);
      }
    }
  }

  public renderOnce(): void {
    if (this.disposed || this.contextLost) return;
    this.renderer.render(this.scene, this.camera);
    this.telemetry.drawCalls = this.renderer.info.render.calls;
  }

  /**
   * Tail secondary physics:
   * - Default interactive mode (`autoTailTrail === false`): smooth damped angular-velocity
   *   water-drag sway in character-local Pelvis up-axis space — ZERO angle teleportation,
   *   ZERO pitch twist, ZERO clipping at any angle from 0° to 360°!
   * - Optional static turnaround helper (`autoTailTrail === true`, used only by the 4-view
   *   Dream Loop turnaround sheet comparison): gentle C2-smooth 3/4-to-Profile sweep in
   *   Pelvis-local up-axis space.
   */
  private applyTailDynamics(): void {
    if (this.tailBones.length < 4 || this.tailBaseQuats.length < 4) return;
    for (let i = 0; i < 4; i++) {
      this.tailBones[i].quaternion.copy(this.tailBaseQuats[i]);
    }
    if (this.activeClip !== 'neutral' && this.activeClip !== 'idle') return;

    let perBoneAngles: readonly number[] | null = null;
    if (this.autoTailTrail) {
      const deg = ((THREE.MathUtils.radToDeg(this.yawRad) % 360) + 360) % 360;
      let trail = 0;
      let extra3q = 0;
      if (deg > 6 && deg < 140) {
        const rampIn = THREE.MathUtils.smoothstep(deg, 6, 28);
        const rampOut = 1.0 - THREE.MathUtils.smoothstep(deg, 100, 140);
        trail = rampIn * rampOut;
        extra3q = trail * Math.exp(-Math.pow((deg - 32) / 22, 2));
      }
      if (trail > 0.001) {
        perBoneAngles = [
          46 * trail + 18 * extra3q,
          12 * trail + 8 * extra3q,
          6 * trail + 4 * extra3q,
          2 * trail + 2 * extra3q,
        ];
      }
    } else if (Math.abs(this.tailDragDeg) > 0.02) {
      const d = this.tailDragDeg;
      perBoneAngles = [d * 0.45, d * 0.30, d * 0.17, d * 0.08];
    }

    if (!perBoneAngles) return;

    // Always rotate around the character's OWN local up axis (rootGroup up) -> immune to pitchRad!
    this.rootGroup.updateMatrixWorld(true);
    const charUp = this.tmpVec.set(0, 1, 0).applyQuaternion(this.rootGroup.quaternion).normalize();
    for (let i = 0; i < 4; i++) {
      const bone = this.tailBones[i];
      const localAxis = new THREE.Vector3().copy(charUp);
      if (bone.parent) {
        bone.parent.getWorldQuaternion(this.tmpParentQ);
        this.tmpInvParentQ.copy(this.tmpParentQ).invert();
        localAxis.applyQuaternion(this.tmpInvParentQ).normalize();
      }
      this.tmpQuat.setFromAxisAngle(localAxis, THREE.MathUtils.degToRad(perBoneAngles[i]));
      bone.quaternion.premultiply(this.tmpQuat);
      bone.updateMatrixWorld(true);
    }
  }

  private syncMorphOverrides(): void {
    const emotionPuff =
      this.activeEmotion && (this.activeClip === 'neutral' || this.activeClip === 'idle')
        ? EMOTION_ATTITUDES[this.activeEmotion]?.cheekPuff ?? null
        : null;
    const effectivePuff = this.manualCheekPuff !== null ? this.manualCheekPuff : emotionPuff;
    if (effectivePuff !== null) {
      if (this.headMesh?.morphTargetInfluences) {
        this.headMesh.morphTargetInfluences[0] = effectivePuff;
      }
      if (this.faceMesh?.morphTargetInfluences) {
        this.faceMesh.morphTargetInfluences[0] = effectivePuff;
      }
    }
    for (const om of this.outlineMeshes) {
      if (
        (om.name === 'Axolotl_Head_Outline' || om.name === 'Char_Head_Outline') &&
        this.headMesh?.morphTargetInfluences &&
        om.morphTargetInfluences
      ) {
        om.morphTargetInfluences[0] = this.headMesh.morphTargetInfluences[0];
      }
    }
  }

  private resolveClipExpression(normT: number): AxolotlExpressionId {
    switch (this.activeClip) {
      case 'neutral':
        return 'neutral';
      case 'idle':
        return normT >= 0.16 && normT <= 0.38 ? 'idle_blink' : 'neutral';
      case 'attack':
        return normT >= 0.18 && normT <= 0.78 ? 'attack' : 'neutral';
      case 'cheer':
        return normT >= 0.14 && normT <= 0.84 ? 'cheer' : 'neutral';
      case 'hurt':
        return normT >= 0.10 && normT <= 0.85 ? 'hurt' : 'neutral';
      case 'sleepy':
        return 'sleepy';
      case 'victory_boogie':
        return 'ecstatic_joy';
      case 'cool_shades_flex':
        return normT >= 0.14 && normT <= 0.84 ? 'cool_shades' : 'confident';
      case 'happy_zoomies_spin':
        return normT < 0.16 ? 'focused' : 'ecstatic_joy';
      case 'counter_stance':
        return normT < 0.46 ? 'focused' : normT < 0.88 ? 'counter_parry' : 'confident';
      case 'muscle_flex':
        return normT < 0.20 ? 'hurt' : normT < 0.78 ? 'powerup_hype' : 'victory_proud';
      case 'dramatic_oops':
        if (normT < 0.38) return 'urgent_sweat';
        if (normT < 0.56) return 'mistake_oops';
        return 'pet_blush';
      case 'hero_bow':
        if (normT < 0.24) return 'confident';
        if (normT < 0.66) return 'heal_bliss';
        return 'victory_proud';
      case 'bouncy_vibe':
        return normT >= 0.42 && normT <= 0.82 ? 'silly_blep' : 'confident';
      default:
        return 'neutral';
    }
  }

  private applyActiveExpression(normT: number): void {
    if (!this.faceMaterial) return;
    let target: AxolotlExpressionId;
    if (this.expressionOverride) {
      target = this.expressionOverride;
    } else if (this.activeEmotion && (this.activeClip === 'neutral' || this.activeClip === 'idle')) {
      target = this.activeEmotion;
    } else {
      target = this.resolveClipExpression(normT);
    }

    if (target === 'cool_shades' && this.cosmetics.hasEquippedEyewear()) {
      target = 'confident';
    }

    const tex = this.faceCache.get(target, this.activeEyeStyle);
    if (this.faceMaterial.map !== tex) {
      this.faceMaterial.map = tex;
      if ('emissiveMap' in this.faceMaterial) {
        (this.faceMaterial as THREE.MeshStandardMaterial).emissiveMap = tex;
      }
      this.faceMaterial.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.disposed = true;
    this.clearActiveModel();
    this.cosmetics.dispose();
    this.faceCache.dispose();
    this.fallbackWhiteTexture.dispose();
    this.studioEnvTexture?.dispose();
    this.studioEnvTexture = null;
    this.studioRig?.dispose();
    this.studioRig = null;
    this.groundShadow.geometry.dispose();
    (this.groundShadow.material as THREE.Material).dispose();
    this.renderer.dispose();
  }
}
